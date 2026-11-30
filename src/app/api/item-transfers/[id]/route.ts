import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { prisma } from '@/lib/prisma';
import { verifyToken } from '@/lib/auth';
import { writeAuditLog } from '@/lib/audit-log';

async function getUserSession() {
  const tokenCookie = (await cookies()).get('token');
  if (!tokenCookie) return null;
  const payload = verifyToken(tokenCookie.value);
  if (!payload) return null;
  const user = await prisma.user.findUnique({ where: { id: payload.userId } });
  return user;
}

export async function PUT(request: Request, context: { params: Promise<{ id: string }> }) {
  const user = await getUserSession();
  if (!user) return NextResponse.json({ error: 'Chưa đăng nhập' }, { status: 401 });

  const { id } = await context.params;

  try {
    const transfer = await prisma.itemTransfer.findUnique({ where: { id } });
    if (!transfer) return NextResponse.json({ error: 'Không tìm thấy phiếu điều chuyển' }, { status: 404 });
    if (transfer.status !== 'PENDING') {
      return NextResponse.json(
        { error: `Phiếu điều chuyển đã ở trạng thái "${transfer.status}", không thể thay đổi` },
        { status: 400 }
      );
    }

    const body = await request.json();
    const { action, rejectionReason } = body;

    if (!['ACCEPT', 'REJECT', 'CANCEL'].includes(action)) {
      return NextResponse.json({ error: 'Hành động không hợp lệ' }, { status: 400 });
    }

    const dateStr = new Date().toISOString().slice(0, 10);

    if (action === 'ACCEPT') {
      const [fromCompanyObj, fromBranchObj] = await Promise.all([
        prisma.company.findUnique({ where: { id: transfer.fromCompanyId }, select: { name: true } }),
        transfer.fromBranchId ? prisma.branch.findUnique({ where: { id: transfer.fromBranchId }, select: { name: true } }) : Promise.resolve(null),
      ]);
      const sourceLabel = `${fromCompanyObj?.name || transfer.fromCompanyId}${fromBranchObj?.name ? ` — CN: ${fromBranchObj.name}` : ''}`;

      await prisma.$transaction(async (tx) => {
        if (transfer.transferType === 'UNIFORM') {
          const sourceItem = await tx.uniformItem.findUnique({
            where: { id: transfer.uniformItemId || '' },
          });

          // Check if target company/branch already has matching uniform item
          const targetItem = await tx.uniformItem.findFirst({
            where: {
              companyId: transfer.toCompanyId,
              branchId: transfer.toBranchId || null,
              OR: [
                { itemCode: transfer.itemCode },
                {
                  itemName: sourceItem?.itemName || transfer.itemName,
                  size: sourceItem?.size || null,
                },
              ],
            },
          });

          let finalTargetItemId = targetItem?.id;

          if (targetItem) {
            // Recalculate & Increase stock in target
            await tx.uniformItem.update({
              where: { id: targetItem.id },
              data: { currentStock: { increment: transfer.quantity } },
            });
          } else {
            // Auto-create new item in target company/branch
            const newItem = await tx.uniformItem.create({
              data: {
                companyId: transfer.toCompanyId,
                branchId: transfer.toBranchId || null,
                itemCode: transfer.itemCode,
                itemName: sourceItem?.itemName || transfer.itemName,
                categoryId: sourceItem?.categoryId || null,
                size: sourceItem?.size || null,
                color: sourceItem?.color || null,
                unit: sourceItem?.unit || 'Bộ',
                minStock: sourceItem?.minStock || 5,
                currentStock: transfer.quantity,
              },
            });
            finalTargetItemId = newItem.id;
          }

          // Record import transaction in target company
          await tx.uniformTransaction.create({
            data: {
              companyId: transfer.toCompanyId,
              itemId: finalTargetItemId!,
              type: 'IMPORT',
              quantity: transfer.quantity,
              date: dateStr,
              handlerId: user.id,
              notes: `Nhận điều chuyển từ ${sourceLabel} (Người gửi: ${transfer.senderName || 'Hệ thống'})`,
            },
          });
        } else if (transfer.transferType === 'ASSET') {
          // Transfer asset to target company & branch
          await tx.asset.update({
            where: { id: transfer.assetId || '' },
            data: {
              companyId: transfer.toCompanyId,
              branchId: transfer.toBranchId || null,
              status: 'IN_STOCK',
              currentHolderId: null,
              location: `Nhận điều chuyển về kho ${transfer.toBranchId ? `Chi nhánh ${transfer.toBranchId}` : 'Công ty'}`,
            },
          });

          // Find an employee of the user or first employee to link handover transaction
          const emp = await tx.employee.findFirst({
            where: { companyId: transfer.toCompanyId },
          });

          if (emp) {
            await tx.assetHandover.create({
              data: {
                companyId: transfer.toCompanyId,
                assetId: transfer.assetId!,
                employeeId: emp.id,
                type: 'TRANSFER',
                date: dateStr,
                handlerId: user.id,
                conditionNotes: `Xác nhận nhận điều chuyển tài sản từ ${transfer.fromCompanyId}`,
              },
            });
          }
        }

        // Update transfer status
        await tx.itemTransfer.update({
          where: { id },
          data: {
            status: 'ACCEPTED',
            receiverId: user.id,
            receiverName: user.fullName,
          },
        });
      });

      writeAuditLog({
        userId: user.id,
        companyId: transfer.toCompanyId,
        action: 'APPROVE',
        module: 'ITEM_TRANSFER',
        recordId: id,
        details: {
          message: `[${user.fullName}] Xác nhận nhận phiếu điều chuyển kho: ${transfer.itemName} (SL: ${transfer.quantity})`,
          actorName: user.fullName,
          itemName: transfer.itemName,
          quantity: transfer.quantity,
        },
        req: request,
      });

      return NextResponse.json({ success: true, message: 'Đã xác nhận nhận vật tư/tài sản thành công' });
    } else if (action === 'REJECT') {
      if (!rejectionReason || !rejectionReason.trim()) {
        return NextResponse.json({ error: 'Vui lòng nhập lý do từ chối nhận vật tư/tài sản' }, { status: 400 });
      }

      await prisma.$transaction(async (tx) => {
        // Return inventory back to source
        if (transfer.transferType === 'UNIFORM' && transfer.uniformItemId) {
          await tx.uniformItem.update({
            where: { id: transfer.uniformItemId },
            data: { currentStock: { increment: transfer.quantity } },
          });

          await tx.uniformTransaction.create({
            data: {
              companyId: transfer.fromCompanyId,
              itemId: transfer.uniformItemId,
              type: 'RETURN',
              quantity: transfer.quantity,
              date: dateStr,
              handlerId: user.id,
              notes: `Hoàn nhập kho do từ chối nhận điều chuyển: "${rejectionReason.trim()}"`,
            },
          });
        } else if (transfer.transferType === 'ASSET' && transfer.assetId) {
          await tx.asset.update({
            where: { id: transfer.assetId },
            data: { status: 'IN_STOCK' },
          });
        }

        // Update transfer status
        await tx.itemTransfer.update({
          where: { id },
          data: {
            status: 'REJECTED',
            rejectionReason: rejectionReason.trim(),
            receiverId: user.id,
            receiverName: user.fullName,
          },
        });
      });

      writeAuditLog({
        userId: user.id,
        companyId: transfer.toCompanyId,
        action: 'UPDATE',
        module: 'ITEM_TRANSFER',
        recordId: id,
        details: {
          message: `[${user.fullName}] Từ chối nhận phiếu điều chuyển kho: ${transfer.itemName} - Lý do: ${rejectionReason.trim()}`,
          actorName: user.fullName,
          itemName: transfer.itemName,
          rejectionReason: rejectionReason.trim(),
        },
        req: request,
      });

      return NextResponse.json({ success: true, message: 'Đã từ chối nhận phiếu điều chuyển' });
    } else if (action === 'CANCEL') {
      await prisma.$transaction(async (tx) => {
        // Restore inventory back to source
        if (transfer.transferType === 'UNIFORM' && transfer.uniformItemId) {
          await tx.uniformItem.update({
            where: { id: transfer.uniformItemId },
            data: { currentStock: { increment: transfer.quantity } },
          });

          await tx.uniformTransaction.create({
            data: {
              companyId: transfer.fromCompanyId,
              itemId: transfer.uniformItemId,
              type: 'RETURN',
              quantity: transfer.quantity,
              date: dateStr,
              handlerId: user.id,
              notes: `Hoàn nhập kho do hủy phiếu điều chuyển (${transfer.itemName})`,
            },
          });
        } else if (transfer.transferType === 'ASSET' && transfer.assetId) {
          await tx.asset.update({
            where: { id: transfer.assetId },
            data: { status: 'IN_STOCK' },
          });
        }

        await tx.itemTransfer.update({
          where: { id },
          data: {
            status: 'CANCELLED',
            receiverId: user.id,
            receiverName: user.fullName,
          },
        });
      });

      writeAuditLog({
        userId: user.id,
        companyId: transfer.fromCompanyId,
        action: 'UPDATE',
        module: 'ITEM_TRANSFER',
        recordId: id,
        details: {
          message: `[${user.fullName}] Hủy phiếu điều chuyển kho: ${transfer.itemName} (SL: ${transfer.quantity})`,
          actorName: user.fullName,
          itemName: transfer.itemName,
          quantity: transfer.quantity,
        },
        req: request,
      });

      return NextResponse.json({ success: true, message: 'Đã hủy phiếu điều chuyển' });
    }
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  const user = await getUserSession();
  if (!user) return NextResponse.json({ error: 'Chưa đăng nhập' }, { status: 401 });

  const { id } = await context.params;

  try {
    const roles = await prisma.userCompanyRole.findMany({
      where: { userId: user.id },
      select: { role: true, companyId: true },
    });
    const isAdmin = Boolean(
      user.isSystemAdmin || roles.some((r) => r.role === 'COMPANY_ADMIN')
    );

    if (!isAdmin) {
      return NextResponse.json(
        { error: 'Chỉ Quản trị viên (Admin) mới có quyền xóa lệnh điều chuyển.' },
        { status: 403 }
      );
    }

    const transfer = await prisma.itemTransfer.findUnique({ where: { id } });
    if (!transfer) {
      return NextResponse.json({ error: 'Không tìm thấy phiếu điều chuyển' }, { status: 404 });
    }

    const qty = Number(transfer.quantity) || 0;

    await prisma.$transaction(async (tx) => {
      if (transfer.transferType === 'UNIFORM') {
        const sourceItem = transfer.uniformItemId
          ? await tx.uniformItem.findUnique({ where: { id: transfer.uniformItemId } })
          : null;

        if (transfer.status === 'PENDING' || transfer.status === 'ACCEPTED') {
          if (sourceItem) {
            await tx.uniformItem.update({
              where: { id: sourceItem.id },
              data: { currentStock: { increment: qty } },
            });

            const exportTx = await tx.uniformTransaction.findFirst({
              where: {
                itemId: sourceItem.id,
                type: 'EXPORT',
                quantity: qty,
              },
              orderBy: { createdAt: 'desc' },
            });
            if (exportTx) {
              await tx.uniformTransaction.delete({ where: { id: exportTx.id } });
            }
          }
        } else if (transfer.status === 'REJECTED' || transfer.status === 'CANCELLED') {
          if (sourceItem) {
            const exportTx = await tx.uniformTransaction.findFirst({
              where: {
                itemId: sourceItem.id,
                type: 'EXPORT',
                quantity: qty,
              },
              orderBy: { createdAt: 'desc' },
            });
            if (exportTx) {
              await tx.uniformTransaction.delete({ where: { id: exportTx.id } });
            }
            const returnTx = await tx.uniformTransaction.findFirst({
              where: {
                itemId: sourceItem.id,
                type: 'RETURN',
                quantity: qty,
              },
              orderBy: { createdAt: 'desc' },
            });
            if (returnTx) {
              await tx.uniformTransaction.delete({ where: { id: returnTx.id } });
            }
          }
        }

        if (transfer.status === 'ACCEPTED') {
          const targetItem = await tx.uniformItem.findFirst({
            where: {
              companyId: transfer.toCompanyId,
              branchId: transfer.toBranchId || null,
              OR: [
                { itemCode: transfer.itemCode },
                ...(sourceItem
                  ? [
                      {
                        itemName: sourceItem.itemName,
                        size: sourceItem.size || null,
                      },
                    ]
                  : []),
              ],
            },
          });

          if (targetItem) {
            const nextTargetStock = Math.max(0, (Number(targetItem.currentStock) || 0) - qty);
            await tx.uniformItem.update({
              where: { id: targetItem.id },
              data: { currentStock: nextTargetStock },
            });

            const importTx = await tx.uniformTransaction.findFirst({
              where: {
                itemId: targetItem.id,
                type: 'IMPORT',
                quantity: qty,
                notes: { contains: 'Nhận điều chuyển' },
              },
              orderBy: { createdAt: 'desc' },
            });
            if (importTx) {
              await tx.uniformTransaction.delete({ where: { id: importTx.id } });
            }
          }
        }
      } else if (transfer.transferType === 'ASSET' && transfer.assetId) {
        if (transfer.status === 'PENDING') {
          await tx.asset.update({
            where: { id: transfer.assetId },
            data: { status: 'IN_STOCK' },
          });
        }
      }

      await tx.itemTransfer.delete({ where: { id } });
    });

    writeAuditLog({
      userId: user.id,
      companyId: transfer.fromCompanyId,
      action: 'DELETE',
      module: 'ITEM_TRANSFER',
      recordId: id,
      details: {
        message: `[${user.fullName}] Xóa phiếu điều chuyển kho: ${transfer.itemName} (SL: ${transfer.quantity}, Trạng thái: ${transfer.status})`,
        actorName: user.fullName,
        itemName: transfer.itemName,
        quantity: transfer.quantity,
        status: transfer.status,
      },
      req: request,
    });

    return NextResponse.json({
      success: true,
      message: 'Đã xóa lệnh điều chuyển và cập nhật lại số lượng tồn kho.',
    });
  } catch (error: any) {
    return NextResponse.json({ error: error.message || 'Lỗi khi xóa phiếu điều chuyển' }, { status: 500 });
  }
}
