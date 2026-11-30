import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { verifyToken } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { StorageProvider } from '@/lib/storage';
import { writeAuditLog } from '@/lib/audit-log';

function parseFormNotes(rawNotes: string | null | undefined): Record<string, any> {
  if (!rawNotes) return {};
  try {
    const parsed = JSON.parse(rawNotes);
    return typeof parsed === 'object' && parsed !== null ? parsed : {};
  } catch {
    return { description: rawNotes };
  }
}

export async function PUT(req: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get('token')?.value;
    const payload = token ? verifyToken(token) : null;

    if (!payload?.activeCompanyId || !payload?.userId) {
      return NextResponse.json({ error: 'Phiên đăng nhập không hợp lệ' }, { status: 401 });
    }

    const record = await prisma.fileMetadata.findUnique({ where: { id: params.id } });
    if (!record || record.moduleName !== 'FORM_TEMPLATE') {
      return NextResponse.json({ error: 'Không tìm thấy biểu mẫu' }, { status: 404 });
    }

    if (record.companyId !== payload.activeCompanyId && !payload.isSystemAdmin) {
      return NextResponse.json({ error: 'Bạn không có quyền chỉnh sửa biểu mẫu của công ty khác' }, { status: 403 });
    }

    const formData = await req.formData();
    const meta = parseFormNotes(record.notes);

    const title = String(formData.get('title') || meta.title || '').trim();
    const category = String(formData.get('category') || meta.category || 'NHAN_SU').trim();
    const description = String(formData.get('description') ?? meta.description ?? '').trim();
    const file = formData.get('file');

    if (!title) {
      return NextResponse.json({ error: 'Vui lòng nhập Tên biểu mẫu' }, { status: 400 });
    }

    let fileName = record.fileName;
    let mimeType = record.mimeType;
    let fileSize = record.fileSize;
    let driveFileId = meta.fullDriveFileId || record.driveFileId;

    if (file instanceof File) {
      const buffer = Buffer.from(await file.arrayBuffer());
      const saved = await StorageProvider.uploadFile(
        record.companyId,
        'FORM_TEMPLATE',
        file.name,
        buffer,
        file.type || 'application/octet-stream'
      );
      fileName = file.name.slice(0, 255);
      mimeType = (file.type || 'application/octet-stream').slice(0, 255);
      fileSize = saved.fileSize;
      driveFileId = saved.driveFileId;
    }

    const updatedNotes = JSON.stringify({
      ...meta,
      title,
      category,
      description,
      fullDriveFileId: driveFileId,
      updatedAt: new Date().toISOString(),
    });

    const updated = await prisma.fileMetadata.update({
      where: { id: params.id },
      data: {
        recordId: category.slice(0, 36),
        fileName,
        mimeType,
        fileSize,
        driveFileId: driveFileId.slice(0, 36),
        notes: updatedNotes,
      },
    });

    writeAuditLog({
      userId: payload.userId,
      companyId: record.companyId,
      action: 'UPDATE',
      module: 'FORM_TEMPLATE',
      recordId: updated.id,
      details: {
        message: `Cập nhật biểu mẫu "${title}"`,
        title,
        category,
        fileName,
      },
      req,
    });

    return NextResponse.json(updated);
  } catch (error: any) {
    return NextResponse.json({ error: error.message || 'Không thể cập nhật biểu mẫu' }, { status: 500 });
  }
}

export async function DELETE(req: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get('token')?.value;
    const payload = token ? verifyToken(token) : null;

    if (!payload?.activeCompanyId || !payload?.userId) {
      return NextResponse.json({ error: 'Phiên đăng nhập không hợp lệ' }, { status: 401 });
    }

    const record = await prisma.fileMetadata.findUnique({ where: { id: params.id } });
    if (!record || record.moduleName !== 'FORM_TEMPLATE') {
      return NextResponse.json({ error: 'Không tìm thấy biểu mẫu' }, { status: 404 });
    }

    if (record.companyId !== payload.activeCompanyId && !payload.isSystemAdmin) {
      return NextResponse.json({ error: 'Bạn không có quyền xóa biểu mẫu của công ty khác' }, { status: 403 });
    }

    const meta = parseFormNotes(record.notes);
    await prisma.fileMetadata.delete({ where: { id: params.id } });

    writeAuditLog({
      userId: payload.userId,
      companyId: record.companyId,
      action: 'DELETE',
      module: 'FORM_TEMPLATE',
      recordId: params.id,
      details: {
        message: `Xóa biểu mẫu "${meta.title || record.fileName}"`,
        title: meta.title || record.fileName,
      },
      req,
    });

    return NextResponse.json({ success: true });
  } catch (error: any) {
    return NextResponse.json({ error: error.message || 'Không thể xóa biểu mẫu' }, { status: 500 });
  }
}
