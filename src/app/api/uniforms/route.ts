import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { verifyToken, getAllowedBranchIdsForUser } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { getOrSetServerCache } from '@/lib/server-cache';
import { StorageProvider } from '@/lib/storage';
import { writeAuditLog } from '@/lib/audit-log';

export async function GET(req: Request) {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get('token')?.value;
    const payload = token ? verifyToken(token) : null;
    if (!payload) {
      return NextResponse.json({ error: 'Phiên đăng nhập đã hết hạn' }, { status: 401 });
    }

    const branchId = new URL(req.url).searchParams.get('branchId');
    if (!branchId) return NextResponse.json([]);

    if (branchId === 'ALL') {
      if (!payload.isSystemAdmin && !payload.canViewAllCompanies) {
        return NextResponse.json({ error: 'Chỉ Quản trị hệ thống hoặc Ban kiểm soát toàn Tập đoàn được xem toàn bộ kho đồng phục' }, { status: 403 });
      }
    } else if (!payload.isSystemAdmin && !payload.canViewAllCompanies) {
      const branch = await prisma.branch.findUnique({
        where: { id: branchId },
        select: { companyId: true },
      });
      if (!branch || (payload.activeCompanyId && branch.companyId !== payload.activeCompanyId)) {
        return NextResponse.json({ error: 'Bạn không có quyền truy cập kho chi nhánh này' }, { status: 403 });
      }
      const allowedBranchIds = await getAllowedBranchIdsForUser(prisma, payload, branch.companyId);
      if (allowedBranchIds.length > 0 && !allowedBranchIds.includes(branchId)) {
        return NextResponse.json({ error: 'Tài khoản không được phân quyền chi nhánh này' }, { status: 403 });
      }
    }

    const enrichedUniforms = await getOrSetServerCache(
      JSON.stringify(['uniforms', branchId]),
      60000,
      async () => {
        const rawUniforms = await prisma.uniformItem.findMany({
          where: branchId === 'ALL' ? {} : { branchId },
          include: {
            transactions: {
              where: { type: { not: 'LEGACY_ISSUE' } },
              include: {
                employee: {
                  select: {
                    id: true,
                    employeeCode: true,
                    fullName: true,
                    branchId: true,
                    departmentId: true,
                  },
                },
              },
              orderBy: { createdAt: 'desc' },
            },
          },
          orderBy: { itemCode: 'asc' },
        });

        // Exclude placeholder items created solely for historical LEGACY_ISSUE records that have never been stocked in warehouse
        const uniforms = rawUniforms.filter(
          (u) => u.currentStock > 0 || u.minStock > 0 || u.transactions.length > 0
        );

        // Resolve handlerId -> handlerName for all transactions
        const handlerIds = Array.from(
          new Set(
            uniforms
              .flatMap((u) => u.transactions.map((t) => t.handlerId))
              .filter((id): id is string => Boolean(id))
          )
        );

        const handlers = handlerIds.length > 0
          ? await prisma.user.findMany({
              where: { id: { in: handlerIds } },
              select: { id: true, fullName: true, email: true },
            })
          : [];
        const handlerMap = new Map(handlers.map((h) => [h.id, h]));

        return uniforms.map((u) => ({
          ...u,
          transactions: u.transactions.map((t) => ({
            ...t,
            handlerName: t.handlerId ? handlerMap.get(t.handlerId)?.fullName || null : null,
            handlerEmail: t.handlerId ? handlerMap.get(t.handlerId)?.email || null : null,
          })),
        }));
      }
    );

    return NextResponse.json(enrichedUniforms);
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get('token')?.value;
    const payload = token ? verifyToken(token) : null;

    if (!payload?.activeCompanyId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const companyId = payload.activeCompanyId;
    const contentType = req.headers.get('content-type') || '';

    let categoryId = '';
    let itemName = '';
    let size = '';
    let color = '';
    let quantity = 0;
    let minStock = 10;
    let branchId = '';
    let customItemCode = '';
    let notes = '';
    let date = new Date().toISOString().slice(0, 10);
    let file: File | null = null;
    let batchItemsRaw: any[] = [];

    if (contentType.includes('multipart/form-data')) {
      const formData = await req.formData();
      categoryId = String(formData.get('categoryId') || '');
      itemName = String(formData.get('itemName') || '').trim();
      size = String(formData.get('size') || '');
      color = String(formData.get('color') || '');
      quantity = Number(formData.get('quantity') || 0);
      minStock = Number(formData.get('minStock') || 10);
      branchId = String(formData.get('branchId') || '');
      customItemCode = String(formData.get('customItemCode') || '');
      notes = String(formData.get('notes') || '');
      date = String(formData.get('date') || new Date().toISOString().slice(0, 10));
      const itemsJsonStr = formData.get('items');
      if (typeof itemsJsonStr === 'string' && itemsJsonStr.trim()) {
        try {
          const parsed = JSON.parse(itemsJsonStr);
          if (Array.isArray(parsed)) batchItemsRaw = parsed;
        } catch {}
      }
      const f = formData.get('file');
      if (f instanceof File && f.size > 0) {
        file = f;
      }
    } else {
      const body = await req.json();
      categoryId = body.categoryId || '';
      itemName = body.itemName ? body.itemName.trim() : '';
      size = body.size || '';
      color = body.color || '';
      quantity = Number(body.quantity || 0);
      minStock = Number(body.minStock || 10);
      branchId = body.branchId || '';
      customItemCode = body.customItemCode || '';
      notes = body.notes || '';
      date = body.date || new Date().toISOString().slice(0, 10);
      if (Array.isArray(body.items)) {
        batchItemsRaw = body.items;
      }
    }

    if (!file) {
      return NextResponse.json(
        { error: 'Khi nhập kho đồng phục BẮT BUỘC phải đính kèm chứng từ / biên bản nhập kho.' },
        { status: 400 }
      );
    }

    const branch = await prisma.branch.findUnique({ where: { id: branchId } }) || await prisma.branch.findFirst({ where: { id: branchId } });
    if (!branch) return NextResponse.json({ error: 'Vui lòng chọn chi nhánh hợp lệ' }, { status: 400 });
    const targetCompanyId = branch.companyId || companyId;

    const itemsToProcess =
      batchItemsRaw.length > 0
        ? batchItemsRaw
        : [{ categoryId, itemName, size, color, quantity, minStock, customItemCode }];

    const buffer = Buffer.from(await file.arrayBuffer());
    const savedFile = await StorageProvider.uploadFile(
      targetCompanyId,
      'UNIFORM_ISSUE',
      file.name,
      buffer,
      file.type || 'application/pdf'
    );

    const processedItems: any[] = [];

    for (const rawEntry of itemsToProcess) {
      const entryCatId = String(rawEntry.categoryId || '').trim();
      let entryItemName = String(rawEntry.itemName || '').trim();
      const entrySize = String(rawEntry.size || '').trim();
      const entryColor = rawEntry.color ? String(rawEntry.color).trim() : null;
      const entryQty = Math.max(0, Number(rawEntry.quantity) || 0);
      const entryMinStock = Math.max(0, Number(rawEntry.minStock ?? minStock) || 5);
      const entryCustomCode = String(rawEntry.customItemCode || '').trim();
      const entryNotes = String(rawEntry.notes || '').trim();

      if (entryQty <= 0) continue;

      let finalCategory = null;
      if (entryCatId) {
        finalCategory = await prisma.catalog.findUnique({ where: { id: entryCatId } });
        if (!finalCategory) {
          return NextResponse.json({ error: 'Danh mục đồng phục không tồn tại trong cấu hình Admin' }, { status: 400 });
        }
        entryItemName = finalCategory.name;
      } else if (entryItemName) {
        finalCategory = await prisma.catalog.findFirst({
          where: { type: 'UNIFORM_TYPE', name: entryItemName, companyId: null },
        });
      } else {
        return NextResponse.json({ error: 'Vui lòng chọn Loại đồng phục do Admin khai báo' }, { status: 400 });
      }

      let hasSizes = true;
      let allowedSizes: string[] = [];
      if (finalCategory?.description) {
        try {
          const meta = JSON.parse(finalCategory.description);
          if (typeof meta === 'object' && meta !== null && 'hasSizes' in meta) {
            hasSizes = Boolean(meta.hasSizes);
            allowedSizes = Array.isArray(meta.allowedSizes) ? meta.allowedSizes : [];
          }
        } catch {}
      }

      let cleanSize: string | null = entrySize ? entrySize.toUpperCase() : null;
      if (!hasSizes || cleanSize === 'FREESIZE') {
        cleanSize = 'Freesize';
      } else if (!cleanSize && allowedSizes.length > 0) {
        cleanSize = allowedSizes[0].toUpperCase();
      }

      const catCode = finalCategory?.code || 'UNIF';
      const generatedCode = entryCustomCode
        ? entryCustomCode.toUpperCase()
        : `${catCode}${cleanSize && cleanSize !== 'Freesize' ? `-${cleanSize}` : ''}`;

      const existingVariant = await prisma.uniformItem.findFirst({
        where: {
          OR: [
            { branchId, itemName: entryItemName, size: cleanSize },
            { companyId: targetCompanyId, branchId, itemCode: generatedCode },
          ],
        },
      });

      if (existingVariant) {
        const updated = await prisma.uniformItem.update({
          where: { id: existingVariant.id },
          data: {
            itemName: entryItemName,
            size: cleanSize,
            currentStock: existingVariant.currentStock + entryQty,
            minStock: entryMinStock || existingVariant.minStock || 5,
            categoryId: finalCategory?.id || existingVariant.categoryId,
          },
        });

        const defaultNote = `Nhập thêm kho đồng phục (${entryItemName} - Size ${cleanSize})`;
        const finalRowNote = entryNotes || notes?.trim() || defaultNote;
        const notesObj = JSON.stringify({
          notes: finalRowNote,
          fileName: file.name,
          fileSize: savedFile.fileSize,
        });
        await prisma.uniformTransaction.create({
          data: {
            companyId: targetCompanyId,
            itemId: updated.id,
            type: 'IMPORT',
            quantity: entryQty,
            date,
            handlerId: payload.userId,
            docFileId: savedFile.driveFileId.slice(0, 36),
            notes: notesObj,
          },
        });

        writeAuditLog({
          userId: payload.userId,
          companyId: targetCompanyId,
          action: 'IMPORT',
          module: 'UNIFORM',
          recordId: updated.id,
          details: {
            message: `[${payload.fullName}] Nhập thêm kho đồng phục: ${entryItemName} (${cleanSize}) - Số lượng: +${entryQty}`,
            actorName: payload.fullName,
            itemName: entryItemName,
            size: cleanSize,
            quantity: entryQty,
            fileName: file.name,
          },
          req,
        });

        processedItems.push(updated);
      } else {
        const newItem = await prisma.uniformItem.create({
          data: {
            companyId: targetCompanyId,
            branchId,
            itemCode: generatedCode,
            itemName: entryItemName,
            categoryId: finalCategory?.id || null,
            size: cleanSize,
            color: entryColor,
            currentStock: entryQty,
            minStock: entryMinStock,
          },
        });

        const defaultNote = `Nhập kho đồng phục mới (${entryItemName} - Size ${cleanSize})`;
        const finalRowNote = entryNotes || notes?.trim() || defaultNote;
        const notesObj = JSON.stringify({
          notes: finalRowNote,
          fileName: file.name,
          fileSize: savedFile.fileSize,
        });
        await prisma.uniformTransaction.create({
          data: {
            companyId: targetCompanyId,
            itemId: newItem.id,
            type: 'IMPORT',
            quantity: entryQty,
            date,
            handlerId: payload.userId,
            docFileId: savedFile.driveFileId.slice(0, 36),
            notes: notesObj,
          },
        });

        writeAuditLog({
          userId: payload.userId,
          companyId: targetCompanyId,
          action: 'CREATE',
          module: 'UNIFORM',
          recordId: newItem.id,
          details: {
            message: `[${payload.fullName}] Khai báo & nhập kho đồng phục mới: ${entryItemName} (${cleanSize}) - SL: +${entryQty}`,
            actorName: payload.fullName,
            itemCode: generatedCode,
            itemName: entryItemName,
            size: cleanSize,
            quantity: entryQty,
            fileName: file.name,
          },
          req,
        });

        processedItems.push(newItem);
      }
    }

    if (processedItems.length === 0) {
      return NextResponse.json({ error: 'Vui lòng nhập ít nhất 1 mặt hàng đồng phục với số lượng lớn hơn 0.' }, { status: 400 });
    }

    return NextResponse.json(processedItems.length === 1 ? processedItems[0] : { items: processedItems });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

export async function PATCH(req: Request) {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get('token')?.value;
    const payload = token ? verifyToken(token) : null;

    if (!payload?.activeCompanyId) {
      return NextResponse.json({ error: 'Phiên đăng nhập đã hết hạn' }, { status: 401 });
    }

    const body = await req.json();
    const variantsInput: Array<{ id: string; minStock: number }> = Array.isArray(body?.variants)
      ? body.variants
      : body?.id
      ? [{ id: String(body.id), minStock: Number(body.minStock) }]
      : [];

    if (variantsInput.length === 0) {
      return NextResponse.json({ error: 'Dữ liệu cập nhật định mức cảnh báo không hợp lệ' }, { status: 400 });
    }

    const updatedItems = await prisma.$transaction(
      variantsInput.map((v) =>
        prisma.uniformItem.update({
          where: { id: String(v.id) },
          data: {
            minStock: Math.max(0, Math.floor(Number(v.minStock) || 0)),
          },
        })
      )
    );

    if (updatedItems.length > 0) {
      const first = updatedItems[0];
      const summaryText = updatedItems
        .map((u) => `Size ${u.size || 'Freesize'}: ≥ ${u.minStock}`)
        .join(', ');

      writeAuditLog({
        userId: payload.userId,
        companyId: first.companyId || payload.activeCompanyId,
        action: 'UPDATE',
        module: 'UNIFORM',
        recordId: first.id,
        details: {
          message: `[${payload.fullName}] Cập nhật mức cảnh báo tồn kho tối thiểu cho ${first.itemName} (${summaryText})`,
          actorName: payload.fullName,
          itemName: first.itemName,
          updates: updatedItems.map((u) => ({
            id: u.id,
            size: u.size,
            minStock: u.minStock,
          })),
        },
        req,
      });
    }

    return NextResponse.json({ success: true, items: updatedItems });
  } catch (error: any) {
    return NextResponse.json({ error: error.message || 'Lỗi cập nhật mức cảnh báo tồn kho' }, { status: 500 });
  }
}
