import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { verifyToken } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { StorageProvider } from '@/lib/storage';
import { writeAuditLog } from '@/lib/audit-log';

function variantCode(baseCode: string, size: string, color: string) {
  const suffix = `${size}-${color}`.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-|-$/g, '').toUpperCase();
  return `${baseCode}-${suffix || 'SIZE'}`;
}

function getVNDateYMD(input?: Date | string | null): string {
  const d = input ? new Date(input) : new Date();
  if (Number.isNaN(d.getTime())) return '';
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(d);
  const map: Record<string, string> = {};
  for (const p of parts) {
    if (p.type !== 'literal') map[p.type] = p.value;
  }
  return `${map.year}-${map.month}-${map.day}`;
}

export async function POST(req: Request) {
  try {
    const token = (await cookies()).get('token')?.value;
    const payload = token ? verifyToken(token) : null;
    if (!payload) return NextResponse.json({ error: 'Phiên đăng nhập đã hết hạn' }, { status: 401 });
    const isAllCompanies = payload.isSystemAdmin && (!payload.explicitCompanyScope || payload.activeCompanyId === 'ALL');
    const sessionCompanyId = payload.activeCompanyId;

    const contentType = req.headers.get('content-type') || '';
    let body: any = {};
    let file: File | null = null;

    if (contentType.includes('multipart/form-data')) {
      const formData = await req.formData();
      body = {
        type: String(formData.get('type') || ''),
        branchId: String(formData.get('branchId') || ''),
        baseItemId: String(formData.get('baseItemId') || ''),
        itemId: String(formData.get('itemId') || ''),
        employeeId: String(formData.get('employeeId') || ''),
        itemsJson: String(formData.get('items') || ''),
        size: String(formData.get('size') || ''),
        color: String(formData.get('color') || ''),
        quantity: String(formData.get('quantity') || '1'),
        date: String(formData.get('date') || ''),
        notes: String(formData.get('notes') || ''),
      };
      const uploaded = formData.get('file');
      if (uploaded instanceof File) {
        file = uploaded;
      }
    } else {
      body = await req.json();
    }

    const quantity = Number.parseInt(body.quantity || '1', 10);
    const date = body.date || new Date().toISOString().slice(0, 10);

    if (body.type === 'IMPORT') {
      if (!Number.isInteger(quantity) || quantity <= 0) {
        return NextResponse.json({ error: 'Số lượng phải lớn hơn 0' }, { status: 400 });
      }
      const baseItem = await prisma.uniformItem.findFirst({
        where: isAllCompanies || payload.isSystemAdmin
          ? { id: body.baseItemId }
          : { id: body.baseItemId, companyId: sessionCompanyId, branchId: body.branchId },
      });
      if (!baseItem) return NextResponse.json({ error: 'Không tìm thấy loại đồng phục' }, { status: 404 });
      const companyId = baseItem.companyId;
      const size = String(body.size || '').trim().toUpperCase();
      const color = String(body.color || baseItem.color || '').trim();
      if (!size) return NextResponse.json({ error: 'Vui lòng nhập size' }, { status: 400 });

      const result = await prisma.$transaction(async (tx) => {
        let item = await tx.uniformItem.findFirst({ where: { companyId, branchId: baseItem.branchId, itemName: baseItem.itemName, size, color } });
        if (!item) {
          item = await tx.uniformItem.create({ data: {
            companyId, branchId: baseItem.branchId, itemCode: variantCode(baseItem.itemCode, size, color), itemName: baseItem.itemName,
            size, color, unit: baseItem.unit, minStock: baseItem.minStock, currentStock: 0,
          } });
        }
        item = await tx.uniformItem.update({ where: { id: item.id }, data: { currentStock: { increment: quantity } } });
        await tx.uniformTransaction.create({ data: {
          companyId, itemId: item.id, type: 'IMPORT', quantity, date, handlerId: payload.userId, notes: body.notes || null,
        } });
        return item;
      });
      writeAuditLog({
        userId: payload.userId,
        companyId,
        action: 'IMPORT',
        module: 'UNIFORM',
        recordId: result.id,
        details: {
          message: `[${payload.fullName}] Nhập kho đồng phục: ${baseItem.itemName} (Size ${size}) - SL: +${quantity}`,
          actorName: payload.fullName,
          itemName: baseItem.itemName,
          size,
          quantity,
        },
        req,
      });
      return NextResponse.json(result);
    }

    if (body.type === 'ISSUE') {
      if (!file) {
        return NextResponse.json({ error: 'Khi cấp phát đồng phục BẮT BUỘC phải đính kèm biên bản xác nhận bàn giao' }, { status: 400 });
      }

      // Normalize multi-item / multi-employee rows
      let rawRows: Array<{ itemId: string; employeeId: string; quantity: number; notes?: string }> = [];
      if (body.itemsJson) {
        try {
          const parsed = JSON.parse(body.itemsJson);
          if (Array.isArray(parsed)) rawRows = parsed;
        } catch {}
      } else if (Array.isArray(body.items)) {
        rawRows = body.items;
      }

      if (rawRows.length === 0 && body.itemId && body.employeeId) {
        rawRows = [{ itemId: String(body.itemId), employeeId: String(body.employeeId), quantity, notes: String(body.notes || '') }];
      }

      const validRows = rawRows
        .map((r) => ({
          itemId: String(r?.itemId || '').trim(),
          employeeId: String(r?.employeeId || '').trim(),
          quantity: Number.parseInt(String(r?.quantity || '0'), 10),
          notes: String(r?.notes || '').trim(),
        }))
        .filter((r) => r.itemId && r.employeeId && Number.isInteger(r.quantity) && r.quantity > 0);

      if (validRows.length === 0) {
        return NextResponse.json(
          { error: 'Vui lòng chọn ít nhất 1 nhân viên, loại đồng phục / kích cỡ và số lượng lớn hơn 0' },
          { status: 400 }
        );
      }

      // Aggregate requested quantity per itemId to check stock
      const stockNeededMap = new Map<string, number>();
      const uniqueEmployeeIds = new Set<string>();
      for (const r of validRows) {
        stockNeededMap.set(r.itemId, (stockNeededMap.get(r.itemId) || 0) + r.quantity);
        uniqueEmployeeIds.add(r.employeeId);
      }

      const uniqueItemIds = Array.from(stockNeededMap.keys());
      const itemsList = await prisma.uniformItem.findMany({
        where: isAllCompanies || payload.isSystemAdmin
          ? { id: { in: uniqueItemIds } }
          : { id: { in: uniqueItemIds }, companyId: sessionCompanyId },
      });
      const itemMap = new Map(itemsList.map((i) => [i.id, i]));

      for (const [itemId, totalNeeded] of stockNeededMap.entries()) {
        const itemObj = itemMap.get(itemId);
        if (!itemObj) {
          return NextResponse.json({ error: 'Không tìm thấy mặt hàng / size đồng phục trong kho' }, { status: 404 });
        }
        if (itemObj.currentStock < totalNeeded) {
          return NextResponse.json(
            {
              error: `Mặt hàng "${itemObj.itemName}" (Size ${itemObj.size || 'Freesize'}) không đủ tồn kho. Hiện tồn: ${itemObj.currentStock}, tổng yêu cầu cấp: ${totalNeeded}`,
            },
            { status: 400 }
          );
        }
      }

      const empIdsArr = Array.from(uniqueEmployeeIds);
      const employeesList = await prisma.employee.findMany({
        where: isAllCompanies || payload.isSystemAdmin
          ? { id: { in: empIdsArr } }
          : { id: { in: empIdsArr }, companyId: sessionCompanyId },
      });
      const empMap = new Map(employeesList.map((e) => [e.id, e]));
      const companyId: string = itemsList[0]?.companyId || employeesList[0]?.companyId || sessionCompanyId || '';
      if (!companyId) {
        return NextResponse.json({ error: 'Không xác định được công ty của kho đồng phục' }, { status: 400 });
      }

      for (const empId of empIdsArr) {
        const employee = empMap.get(empId);
        if (!employee) {
          return NextResponse.json({ error: 'Không tìm thấy thông tin nhân viên trong công ty' }, { status: 400 });
        }
        const empStatusUpper = String(employee.status || '').trim().toUpperCase();
        if (
          [
            'DEBT_CHECKING',
            'DEBT_CLEARED',
            'PENDING_DEBT',
            'RESIGNED',
            'TERMINATED',
            'NGHỈ VIỆC',
            'ĐANG XÁC NHẬN CÔNG NỢ',
          ].includes(empStatusUpper)
        ) {
          return NextResponse.json(
            {
              error: `Nhân viên ${employee.fullName} (${employee.employeeCode}) đang xác nhận công nợ hoặc đã nghỉ việc nên không thể cấp phát đồng phục.`,
            },
            { status: 400 }
          );
        }
      }

      // Save handover document file once and share across all rows in this batch
      const buffer = Buffer.from(await file.arrayBuffer());
      const saved = await StorageProvider.uploadFile(
        companyId,
        'UNIFORM_ISSUE',
        file.name,
        buffer,
        file.type || 'application/pdf'
      );

      const notesObj = JSON.stringify({
        notes: body.notes || '',
        fileName: file.name,
        fileSize: saved.fileSize,
      });

      await prisma.$transaction(async (tx) => {
        for (const [itemId, totalNeeded] of stockNeededMap.entries()) {
          const itemObj = itemMap.get(itemId)!;
          const updated = await tx.uniformItem.updateMany({
            where: { id: itemId, companyId, currentStock: { gte: totalNeeded } },
            data: { currentStock: { decrement: totalNeeded } },
          });
          if (updated.count !== 1) {
            throw new Error(`Mặt hàng ${itemObj.itemName} (Size ${itemObj.size || 'Freesize'}) không đủ tồn kho`);
          }
        }

        for (const r of validRows) {
          const rowNotesObj = JSON.stringify({
            notes: r.notes || body.notes || '',
            fileName: file.name,
            fileSize: saved.fileSize,
          });
          await tx.uniformTransaction.create({
            data: {
              companyId,
              itemId: r.itemId,
              type: 'ISSUE',
              quantity: r.quantity,
              date,
              handlerId: payload.userId,
              employeeId: r.employeeId,
              notes: rowNotesObj,
              docFileId: saved.driveFileId,
            },
          });
        }
      });

      for (const r of validRows) {
        const item = itemMap.get(r.itemId)!;
        const employee = empMap.get(r.employeeId)!;
        writeAuditLog({
          userId: payload.userId,
          companyId,
          action: 'ISSUE',
          module: 'UNIFORM',
          recordId: item.id,
          details: {
            message: `[${payload.fullName}] Xuất kho / Cấp phát đồng phục ${item.itemName} (Size ${item.size || 'Freesize'}, SL: ${r.quantity}) cho nhân viên ${employee.fullName} (${employee.employeeCode})`,
            actorName: payload.fullName,
            itemName: item.itemName,
            size: item.size,
            quantity: r.quantity,
            employeeId: employee.id,
            employeeName: employee.fullName,
            employeeCode: employee.employeeCode,
          },
          req,
        });
      }

      return NextResponse.json({ success: true, count: validRows.length });
    }

    return NextResponse.json({ error: 'Loại giao dịch không hợp lệ' }, { status: 400 });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  try {
    const token = (await cookies()).get('token')?.value;
    const payload = token ? verifyToken(token) : null;
    if (!payload?.activeCompanyId) {
      return NextResponse.json({ error: 'Phiên đăng nhập đã hết hạn' }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    let txId = searchParams.get('id') || '';
    if (!txId) {
      const body = await req.json().catch(() => ({}));
      txId = body?.id || '';
    }

    if (!txId) {
      return NextResponse.json(
        { error: 'Mã giao dịch không hợp lệ.' },
        { status: 400 }
      );
    }

    const dbUser = await prisma.user.findUnique({
      where: { id: payload.userId },
      include: { companyRoles: true },
    });
    const isAdmin = Boolean(
      payload.isSystemAdmin ||
      dbUser?.isSystemAdmin ||
      payload.roleInCompany === 'COMPANY_ADMIN' ||
      dbUser?.companyRoles?.some((r) => r.role === 'COMPANY_ADMIN')
    );

    if (txId.startsWith('init-')) {
      if (!isAdmin) {
        return NextResponse.json(
          { error: 'Không thể xóa dữ liệu tồn đầu kỳ hoặc mã giao dịch không hợp lệ.' },
          { status: 400 }
        );
      }
      const rawItemId = txId.slice(5);
      const itemObj = await prisma.uniformItem.findUnique({
        where: { id: rawItemId },
        include: {
          transactions: {
            where: { type: { not: 'LEGACY_ISSUE' } },
          },
        },
      });
      if (!itemObj) {
        return NextResponse.json({ error: 'Không tìm thấy mặt hàng đồng phục.' }, { status: 404 });
      }
      const outgoing = itemObj.transactions
        .filter((t) => t.type === 'EXPORT' || t.type === 'ISSUE')
        .reduce((s, t) => s + (Number(t.quantity) || 0), 0);
      const incoming = itemObj.transactions
        .filter((t) => t.type === 'IMPORT' || t.type === 'RETURN')
        .reduce((s, t) => s + (Number(t.quantity) || 0), 0);
      const initialStock = Math.max(0, (Number(itemObj.currentStock) || 0) + outgoing - incoming);
      const nextStock = Math.max(0, (Number(itemObj.currentStock) || 0) - initialStock);

      await prisma.uniformItem.update({
        where: { id: itemObj.id },
        data: { currentStock: nextStock },
      });

      writeAuditLog({
        userId: payload.userId,
        companyId: itemObj.companyId || payload.activeCompanyId,
        action: 'DELETE',
        module: 'UNIFORM',
        recordId: itemObj.id,
        details: {
          message: `[${payload.fullName}] Xóa dữ liệu nhập kho đợt đầu: ${itemObj.itemName} (Size ${itemObj.size || 'Freesize'}) - Hoàn trừ: -${initialStock}`,
          actorName: payload.fullName,
          itemName: itemObj.itemName,
          size: itemObj.size,
          quantity: initialStock,
        },
        req,
      });

      return NextResponse.json({
        success: true,
        message: 'Đã xóa dòng nhập kho đợt đầu và cập nhật lại số lượng tồn kho.',
      });
    }

    const txRecord = await prisma.uniformTransaction.findUnique({
      where: { id: txId },
      include: {
        item: true,
        employee: true,
      },
    });

    if (!txRecord || !txRecord.item) {
      return NextResponse.json({ error: 'Không tìm thấy dòng lịch sử giao dịch này.' }, { status: 404 });
    }

    if (!isAdmin) {
      if (txRecord.type !== 'IMPORT' && txRecord.type !== 'ISSUE') {
        return NextResponse.json(
          { error: 'Chỉ cho phép xóa dòng Lịch sử Nhập kho hoặc Lịch sử Cấp phát.' },
          { status: 400 }
        );
      }

      if (
        txRecord.type === 'IMPORT' &&
        String(txRecord.notes || '').toLowerCase().includes('nhận điều chuyển')
      ) {
        return NextResponse.json(
          { error: 'Không thể xóa dòng nhập kho tự động từ phiếu điều chuyển.' },
          { status: 400 }
        );
      }

      // Kiểm tra điều kiện trong ngày (theo múi giờ Việt Nam Asia/Ho_Chi_Minh)
      const todayVN = getVNDateYMD(new Date());
      const txCreatedVN = getVNDateYMD(txRecord.createdAt);
      const txDateClean = String(txRecord.date || '').trim().slice(0, 10);

      const isSameDay = txCreatedVN === todayVN || txDateClean === todayVN;
      if (!isSameDay) {
        return NextResponse.json(
          { error: 'Chỉ được phép xóa lịch sử nhập kho / cấp phát phát sinh trong ngày hôm nay.' },
          { status: 400 }
        );
      }
    }

    const qty = Number(txRecord.quantity) || 0;
    const currentStock = Number(txRecord.item.currentStock) || 0;

    if (!isAdmin && txRecord.type === 'IMPORT' && currentStock < qty) {
      return NextResponse.json(
        {
          error: `Không thể xóa phiếu nhập kho này vì số lượng tồn kho hiện tại (${currentStock} ${txRecord.item.unit || 'Bộ'}) nhỏ hơn số lượng cần hoàn trừ (${qty} ${txRecord.item.unit || 'Bộ'}).`,
        },
        { status: 400 }
      );
    }

    await prisma.$transaction(async (tx) => {
      if (txRecord.type === 'IMPORT' || txRecord.type === 'RETURN') {
        const nextStock = Math.max(0, currentStock - qty);
        await tx.uniformItem.update({
          where: { id: txRecord.itemId },
          data: { currentStock: nextStock },
        });
      } else if (txRecord.type === 'ISSUE' || txRecord.type === 'EXPORT') {
        await tx.uniformItem.update({
          where: { id: txRecord.itemId },
          data: { currentStock: { increment: qty } },
        });
        if (txRecord.type === 'EXPORT') {
          const matchedTransfer = await tx.itemTransfer.findFirst({
            where: {
              uniformItemId: txRecord.itemId,
              quantity: qty,
              transferDate: txRecord.date,
            },
            orderBy: { createdAt: 'desc' },
          });
          if (matchedTransfer) {
            if (matchedTransfer.status === 'ACCEPTED') {
              const targetItem = await tx.uniformItem.findFirst({
                where: {
                  companyId: matchedTransfer.toCompanyId,
                  branchId: matchedTransfer.toBranchId || null,
                  OR: [
                    { itemCode: matchedTransfer.itemCode },
                    {
                      itemName: txRecord.item.itemName,
                      size: txRecord.item.size || null,
                    },
                  ],
                },
              });
              if (targetItem) {
                await tx.uniformItem.update({
                  where: { id: targetItem.id },
                  data: { currentStock: Math.max(0, (Number(targetItem.currentStock) || 0) - qty) },
                });
                const targetImportTx = await tx.uniformTransaction.findFirst({
                  where: {
                    itemId: targetItem.id,
                    type: 'IMPORT',
                    quantity: qty,
                    notes: { contains: 'Nhận điều chuyển' },
                  },
                  orderBy: { createdAt: 'desc' },
                });
                if (targetImportTx) {
                  await tx.uniformTransaction.delete({ where: { id: targetImportTx.id } });
                }
              }
            }
            await tx.itemTransfer.delete({ where: { id: matchedTransfer.id } });
          }
        }
      }

      await tx.uniformTransaction.delete({
        where: { id: txRecord.id },
      });
    });

    writeAuditLog({
      userId: payload.userId,
      companyId: txRecord.companyId || payload.activeCompanyId,
      action: 'DELETE',
      module: 'UNIFORM',
      recordId: txRecord.itemId,
      details: {
        message:
          txRecord.type === 'IMPORT'
            ? `[${payload.fullName}] Xóa phiếu nhập kho: ${txRecord.item.itemName} (Size ${txRecord.item.size || 'Freesize'}) - Hoàn trừ: -${qty}`
            : txRecord.type === 'EXPORT'
            ? `[${payload.fullName}] Xóa phiếu xuất điều chuyển: ${txRecord.item.itemName} (Size ${txRecord.item.size || 'Freesize'}) - Hoàn kho: +${qty}`
            : `[${payload.fullName}] Xóa phiếu cấp phát: ${txRecord.item.itemName} (Size ${txRecord.item.size || 'Freesize'}) - Hoàn kho: +${qty}${
                txRecord.employee ? ` (NV: ${txRecord.employee.fullName})` : ''
              }`,
        actorName: payload.fullName,
        transactionId: txRecord.id,
        transactionType: txRecord.type,
        itemName: txRecord.item.itemName,
        size: txRecord.item.size,
        quantity: qty,
        employeeId: txRecord.employeeId || null,
        employeeName: txRecord.employee?.fullName || null,
        employeeCode: txRecord.employee?.employeeCode || null,
      },
      req,
    });

    return NextResponse.json({
      success: true,
      message:
        txRecord.type === 'IMPORT' || txRecord.type === 'RETURN'
          ? 'Đã xóa dòng lịch sử nhập kho và trừ lại số lượng tồn kho.'
          : txRecord.type === 'LEGACY_ISSUE'
          ? 'Đã xóa dòng lịch sử cấp phát cũ.'
          : 'Đã xóa dòng lịch sử và hoàn lại số lượng vào tồn kho.',
    });
  } catch (error: any) {
    return NextResponse.json({ error: error.message || 'Lỗi khi xóa giao dịch' }, { status: 500 });
  }
}
