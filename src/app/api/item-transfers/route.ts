import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { prisma } from '@/lib/prisma';
import { verifyToken, parseAllowedBranchIds } from '@/lib/auth';
import { writeAuditLog } from '@/lib/audit-log';

async function getUserSession() {
  const tokenCookie = (await cookies()).get('token');
  if (!tokenCookie) return null;
  const payload = verifyToken(tokenCookie.value);
  if (!payload) return null;
  const user = await prisma.user.findUnique({ where: { id: payload.userId } });
  return user;
}

export async function GET(request: Request) {
  const user = await getUserSession();
  if (!user) return NextResponse.json({ error: 'Chưa đăng nhập' }, { status: 401 });

  const { searchParams } = new URL(request.url);
  const companyId = searchParams.get('companyId');
  const branchId = searchParams.get('branchId');
  const type = searchParams.get('type'); // UNIFORM | ASSET
  const status = searchParams.get('status'); // PENDING | ACCEPTED | REJECTED | CANCELLED
  const direction = searchParams.get('direction'); // INCOMING | OUTGOING | ALL

  try {
    const where: any = {};
    const andConditions: any[] = [];
    if (type) where.transferType = type;
    if (status && status !== 'ALL') where.status = status;

    if (companyId && companyId !== 'ALL') {
      if (direction === 'INCOMING') {
        where.toCompanyId = companyId;
      } else if (direction === 'OUTGOING') {
        where.fromCompanyId = companyId;
      } else {
        andConditions.push({ OR: [{ fromCompanyId: companyId }, { toCompanyId: companyId }] });
      }
    }

    if (branchId && branchId !== 'ALL') {
      if (direction === 'INCOMING') {
        where.toBranchId = branchId;
      } else if (direction === 'OUTGOING') {
        where.fromBranchId = branchId;
      } else {
        andConditions.push({ OR: [{ fromBranchId: branchId }, { toBranchId: branchId }] });
      }
    }

    if (andConditions.length > 0) {
      where.AND = andConditions;
    }

    const transfers = await prisma.itemTransfer.findMany({
      where,
      orderBy: { createdAt: 'desc' },
    });

    // Fetch related company and branch names for display
    const [companies, branches] = await Promise.all([
      prisma.company.findMany({ select: { id: true, name: true, code: true } }),
      prisma.branch.findMany({ select: { id: true, name: true, code: true, companyId: true } }),
    ]);

    const companyMap = new Map(companies.map((c) => [c.id, c]));
    const branchMap = new Map(branches.map((b) => [b.id, b]));

    const enrichedTransfers = transfers.map((t) => ({
      ...t,
      fromCompany: companyMap.get(t.fromCompanyId) || null,
      fromBranch: t.fromBranchId ? branchMap.get(t.fromBranchId) || null : null,
      toCompany: companyMap.get(t.toCompanyId) || null,
      toBranch: t.toBranchId ? branchMap.get(t.toBranchId) || null : null,
    }));

    return NextResponse.json(enrichedTransfers);
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const user = await getUserSession();
  if (!user) return NextResponse.json({ error: 'Chưa đăng nhập' }, { status: 401 });

  try {
    const body = await request.json();
    let {
      transferType,
      fromCompanyId,
      fromBranchId,
      toCompanyId,
      toBranchId,
      itemId,
      quantity = 1,
      items,
      transferDate,
      notes,
    } = body;

    if (!transferType || !['UNIFORM', 'ASSET'].includes(transferType)) {
      return NextResponse.json({ error: 'Loại điều chuyển không hợp lệ' }, { status: 400 });
    }

    if (fromBranchId) {
      const fb = await prisma.branch.findUnique({ where: { id: fromBranchId }, select: { companyId: true } });
      if (fb?.companyId) fromCompanyId = fb.companyId;
    }
    if (toBranchId) {
      const tb = await prisma.branch.findUnique({ where: { id: toBranchId }, select: { companyId: true } });
      if (tb?.companyId) toCompanyId = tb.companyId;
    }

    if (!fromCompanyId || !toCompanyId) {
      return NextResponse.json({ error: 'Vui lòng chọn Công ty gửi và Công ty nhận' }, { status: 400 });
    }
    if (!user.isSystemAdmin) {
      const assignment = await prisma.userCompanyRole.findFirst({
        where: { userId: user.id, companyId: fromCompanyId },
        select: { permissions: true },
      });
      if (!assignment) {
        return NextResponse.json({ error: 'Bạn không có quyền xuất kho từ công ty này' }, { status: 403 });
      }
      const allowedBranchIds = parseAllowedBranchIds(assignment.permissions);
      if (allowedBranchIds.length > 0 && fromBranchId && !allowedBranchIds.includes(fromBranchId)) {
        return NextResponse.json({ error: 'Bạn không có quyền xuất kho từ chi nhánh này' }, { status: 403 });
      }
    }
    if (fromCompanyId === toCompanyId && (fromBranchId || '') === (toBranchId || '')) {
      return NextResponse.json({ error: 'Công ty/Chi nhánh nhận phải khác Công ty/Chi nhánh gửi' }, { status: 400 });
    }

    const rawEntries: Array<{ itemId: string; quantity: number }> =
      Array.isArray(items) && items.length > 0
        ? items.map((r: any) => ({ itemId: String(r.itemId || '').trim(), quantity: Number(r.quantity) || 0 }))
        : itemId
        ? [{ itemId: String(itemId).trim(), quantity: Number(quantity) || 0 }]
        : [];

    const validEntries = rawEntries.filter((r) => r.itemId && r.quantity > 0);
    if (validEntries.length === 0) {
      return NextResponse.json({ error: 'Vui lòng chọn ít nhất 1 mặt hàng và nhập số lượng điều chuyển lớn hơn 0' }, { status: 400 });
    }

    const todayStr = new Date().toISOString().slice(0, 10);
    const dateStr = transferDate || todayStr;

    const createdTransfers: any[] = [];

    if (transferType === 'UNIFORM') {
      // Aggregate duplicate itemIds in the same batch if any
      const aggregatedMap = new Map<string, number>();
      for (const entry of validEntries) {
        aggregatedMap.set(entry.itemId, (aggregatedMap.get(entry.itemId) || 0) + entry.quantity);
      }
      const uniqueItemIds = Array.from(aggregatedMap.keys());

      const [uniformItems, toCompanyObj, toBranchObj] = await Promise.all([
        prisma.uniformItem.findMany({
          where: { id: { in: uniqueItemIds } },
          include: { company: true },
        }),
        prisma.company.findUnique({ where: { id: toCompanyId }, select: { name: true } }),
        toBranchId ? prisma.branch.findUnique({ where: { id: toBranchId }, select: { name: true } }) : Promise.resolve(null),
      ]);

      const itemMap = new Map(uniformItems.map((u) => [u.id, u]));
      for (const [uId, totalQty] of aggregatedMap.entries()) {
        const uItem = itemMap.get(uId);
        if (!uItem) {
          return NextResponse.json({ error: 'Không tìm thấy mẫu đồng phục cần điều chuyển' }, { status: 404 });
        }
        if (uItem.currentStock < totalQty) {
          return NextResponse.json(
            {
              error: `Mặt hàng "${uItem.itemName}${uItem.size ? ` - Size ${uItem.size}` : ''}" không đủ tồn kho (${uItem.currentStock} < ${totalQty})`,
            },
            { status: 400 }
          );
        }
      }

      const targetDestLabel = `${toCompanyObj?.name || toCompanyId}${toBranchObj?.name ? ` — CN: ${toBranchObj.name}` : ''}`;

      await prisma.$transaction(async (tx) => {
        for (const [uId, totalQty] of aggregatedMap.entries()) {
          const uniformItem = itemMap.get(uId)!;

          await tx.uniformItem.update({
            where: { id: uId },
            data: { currentStock: { decrement: totalQty } },
          });

          await tx.uniformTransaction.create({
            data: {
              companyId: fromCompanyId,
              itemId: uId,
              type: 'EXPORT',
              quantity: totalQty,
              date: dateStr,
              handlerId: user.id,
              notes: `Xuất điều chuyển kho sang ${targetDestLabel}${notes ? ` (${notes})` : ''}`,
            },
          });

          const created = await tx.itemTransfer.create({
            data: {
              transferType: 'UNIFORM',
              fromCompanyId,
              fromBranchId: fromBranchId || null,
              toCompanyId,
              toBranchId: toBranchId || null,
              uniformItemId: uId,
              itemCode: uniformItem.itemCode,
              itemName: `${uniformItem.itemName}${uniformItem.size ? ` (Size ${uniformItem.size})` : ''}`,
              quantity: Number(totalQty),
              status: 'PENDING',
              transferDate: dateStr,
              senderId: user.id,
              senderName: user.fullName,
              notes: notes || null,
            },
          });
          createdTransfers.push(created);
        }
      });
    } else if (transferType === 'ASSET') {
      const targetId = validEntries[0].itemId;
      const asset = await prisma.asset.findUnique({
        where: { id: targetId },
      });
      if (!asset) return NextResponse.json({ error: 'Không tìm thấy tài sản' }, { status: 404 });
      if (asset.status !== 'IN_STOCK') {
        return NextResponse.json(
          { error: `Tài sản đang ở trạng thái "${asset.status}", không thể điều chuyển` },
          { status: 400 }
        );
      }

      await prisma.$transaction(async (tx) => {
        await tx.asset.update({
          where: { id: targetId },
          data: { status: 'TRANSFERRING' },
        });

        const created = await tx.itemTransfer.create({
          data: {
            transferType: 'ASSET',
            fromCompanyId,
            fromBranchId: fromBranchId || null,
            toCompanyId,
            toBranchId: toBranchId || null,
            assetId: targetId,
            itemCode: asset.assetCode,
            itemName: asset.assetName,
            quantity: 1,
            status: 'PENDING',
            transferDate: dateStr,
            senderId: user.id,
            senderName: user.fullName,
            notes: notes || null,
          },
        });
        createdTransfers.push(created);
      });
    }

    for (const ct of createdTransfers) {
      writeAuditLog({
        userId: user.id,
        companyId: fromCompanyId,
        action: 'CREATE',
        module: 'ITEM_TRANSFER',
        recordId: ct.id,
        details: {
          message: `[${user.fullName}] Tạo phiếu điều chuyển kho [${transferType}]: ${ct.itemName} (SL: ${ct.quantity})`,
          actorName: user.fullName,
          transferType,
          itemName: ct.itemName,
          quantity: ct.quantity,
          fromCompanyId,
          toCompanyId,
        },
        req: request,
      });
    }

    return NextResponse.json({
      success: true,
      transfer: createdTransfers[0] || null,
      transfers: createdTransfers,
    });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
