import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { verifyToken } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { StorageProvider } from '@/lib/storage';

export async function POST(req: Request) {
  try {
    const token = (await cookies()).get('token')?.value;
    const payload = token ? verifyToken(token) : null;
    const companyId = payload?.activeCompanyId;
    if (!payload || !companyId) return NextResponse.json({ error: 'Phiên đăng nhập đã hết hạn' }, { status: 401 });

    const formData = await req.formData();
    const assetId = String(formData.get('assetId') || '');
    const employeeId = String(formData.get('employeeId') || '');
    const date = String(formData.get('date') || new Date().toISOString().slice(0, 10));
    const conditionNotes = String(formData.get('conditionNotes') || '');
    const file = formData.get('file');

    if (!assetId || !employeeId) {
      return NextResponse.json({ error: 'Vui lòng chọn tài sản và nhân viên bàn giao' }, { status: 400 });
    }

    if (!(file instanceof File)) {
      return NextResponse.json({ error: 'Khi bàn giao tài sản BẮT BUỘC phải đính kèm biên bản xác nhận bàn giao' }, { status: 400 });
    }

    const asset = await prisma.asset.findFirst({ where: { id: assetId, companyId } });
    if (!asset) return NextResponse.json({ error: 'Không tìm thấy tài sản' }, { status: 404 });

    const employee = await prisma.employee.findFirst({ where: { id: employeeId, companyId } });
    if (!employee) return NextResponse.json({ error: 'Không tìm thấy nhân viên' }, { status: 404 });

    const buffer = Buffer.from(await file.arrayBuffer());
    const saved = await StorageProvider.uploadFile(
      companyId,
      'ASSET_HANDOVER',
      file.name,
      buffer,
      file.type || 'application/pdf'
    );

    const conditionWithMeta = JSON.stringify({
      notes: conditionNotes,
      fileName: file.name,
      fileSize: saved.fileSize,
    });

    const result = await prisma.$transaction(async (tx) => {
      const handover = await tx.assetHandover.create({
        data: {
          companyId,
          assetId,
          employeeId,
          type: 'HANDOVER',
          date,
          handlerId: payload.userId,
          conditionNotes: conditionWithMeta,
          docFileId: saved.driveFileId,
        },
      });

      await tx.asset.update({
        where: { id: assetId },
        data: {
          status: 'IN_USE',
          currentHolderId: employeeId,
        },
      });

      return handover;
    });

    return NextResponse.json(result);
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
