import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { verifyToken } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { StorageProvider } from '@/lib/storage';
import { writeAuditLog } from '@/lib/audit-log';

export async function PUT(req: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get('token')?.value;
    const payload = token ? verifyToken(token) : null;

    if (!payload?.activeCompanyId) {
      return NextResponse.json({ error: 'Phiên đăng nhập không hợp lệ' }, { status: 401 });
    }

    const document = await prisma.issuedDocument.findUnique({ where: { id: params.id } });
    if (!document) {
      return NextResponse.json({ error: 'Không tìm thấy văn bản' }, { status: 404 });
    }

    if (document.companyId !== payload.activeCompanyId && !payload.isSystemAdmin) {
      return NextResponse.json({ error: 'Chỉ công ty ban hành hoặc Quản trị hệ thống mới có quyền chỉnh sửa văn bản này' }, { status: 403 });
    }

    const formData = await req.formData();
    const docNumber = String(formData.get('docNumber') || '').trim();
    const title = String(formData.get('title') || '').trim();
    const issuedDate = String(formData.get('issuedDate') || '');
    const effectiveDate = String(formData.get('effectiveDate') || '');
    const version = String(formData.get('version') || '1.0').trim();
    const isIndefinite = formData.get('isIndefinite') === 'true';
    const expiryDate = isIndefinite ? null : String(formData.get('expiryDate') || '') || null;
    const statusOverride = String(formData.get('status') || '');
    const file = formData.get('file');

    let meta: any = {};
    try {
      meta = document.targetScopeJson ? JSON.parse(document.targetScopeJson) : {};
    } catch {
      meta = {};
    }

    if ((meta.scopeType === 'ALL_GROUP' || meta.isAllGroup) && !payload.isSystemAdmin) {
      return NextResponse.json({ error: 'Chỉ Quản trị hệ thống (Admin) mới có quyền chỉnh sửa văn bản Toàn tập đoàn' }, { status: 403 });
    }

    const scopeTypeRaw = formData.get('scopeType');
    if (scopeTypeRaw) {
      meta.scopeType = String(scopeTypeRaw);
      meta.isAllGroup = meta.scopeType === 'ALL_GROUP';
    }

    const idsVal = formData.get('applicableCompanyIds');
    if (idsVal) {
      try {
        meta.applicableCompanyIds = JSON.parse(String(idsVal));
      } catch {
        // noop
      }
    }

    const namesVal = formData.get('applicableCompanyNames');
    if (namesVal) {
      try {
        meta.applicableCompanyNames = JSON.parse(String(namesVal));
      } catch {
        // noop
      }
    }

    // Công ty nào chỉ được đăng công ty đó; chỉ System Admin mới được đăng Toàn tập đoàn
    if (!payload.isSystemAdmin) {
      meta.scopeType = 'SPECIFIC_COMPANIES';
      meta.isAllGroup = false;
      meta.applicableCompanyIds = [document.companyId];
      const ownComp = await prisma.company.findUnique({ where: { id: document.companyId }, select: { name: true } });
      meta.applicableCompanyNames = ownComp?.name ? [ownComp.name] : [];
    }

    let fileDriveId = document.fileDriveId;
    if (file instanceof File) {
      const buffer = Buffer.from(await file.arrayBuffer());
      const saved = await StorageProvider.uploadFile(
        document.companyId,
        'ISSUED_DOCUMENT',
        file.name,
        buffer,
        file.type || 'application/pdf'
      );
      fileDriveId = saved.driveFileId;
      meta.fileName = file.name;
      meta.fileSize = saved.fileSize;
      meta.mimeType = file.type || 'application/pdf';
    }

    meta.isIndefinite = isIndefinite;
    meta.expiryDate = expiryDate;

    const todayStr = new Date().toISOString().slice(0, 10);
    let computedStatus = statusOverride || document.status;
    if (statusOverride !== 'REPLACED') {
      if (effectiveDate > todayStr) {
        computedStatus = 'PENDING';
      } else if (!isIndefinite && expiryDate && todayStr > expiryDate) {
        computedStatus = 'EXPIRED';
      } else {
        computedStatus = 'EFFECTIVE';
      }
    }

    const updated = await prisma.issuedDocument.update({
      where: { id: params.id },
      data: {
        ...(docNumber && { docNumber }),
        ...(title && { title }),
        ...(issuedDate && { issuedDate }),
        ...(effectiveDate && { effectiveDate }),
        ...(version && { version }),
        status: computedStatus,
        fileDriveId,
        targetScopeJson: JSON.stringify(meta),
      },
    });

    writeAuditLog({
      userId: payload.userId,
      companyId: document.companyId,
      action: 'UPDATE',
      module: 'ISSUED_DOCUMENT',
      recordId: updated.id,
      details: {
        message: `Cập nhật văn bản ban hành số "${updated.docNumber}": ${updated.title}`,
        docNumber: updated.docNumber,
        title: updated.title,
      },
      req,
    });

    return NextResponse.json(updated);
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

export async function DELETE(req: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get('token')?.value;
    const payload = token ? verifyToken(token) : null;

    if (!payload?.activeCompanyId) {
      return NextResponse.json({ error: 'Phiên đăng nhập không hợp lệ' }, { status: 401 });
    }

    const document = await prisma.issuedDocument.findUnique({ where: { id: params.id } });
    if (!document) {
      return NextResponse.json({ error: 'Không tìm thấy văn bản' }, { status: 404 });
    }

    if (document.companyId !== payload.activeCompanyId && !payload.isSystemAdmin) {
      return NextResponse.json({ error: 'Chỉ công ty ban hành hoặc Quản trị hệ thống mới có quyền xóa văn bản này' }, { status: 403 });
    }

    let meta: any = {};
    try {
      meta = document.targetScopeJson ? JSON.parse(document.targetScopeJson) : {};
    } catch {
      meta = {};
    }
    if ((meta.scopeType === 'ALL_GROUP' || meta.isAllGroup) && !payload.isSystemAdmin) {
      return NextResponse.json({ error: 'Chỉ Quản trị hệ thống (Admin) mới có quyền xóa văn bản Toàn tập đoàn' }, { status: 403 });
    }

    await prisma.documentReadReceipt.deleteMany({ where: { documentId: params.id } });
    await prisma.issuedDocument.delete({ where: { id: params.id } });

    writeAuditLog({
      userId: payload.userId,
      companyId: document.companyId,
      action: 'DELETE',
      module: 'ISSUED_DOCUMENT',
      recordId: params.id,
      details: {
        message: `Xóa văn bản ban hành số "${document.docNumber}": ${document.title}`,
        docNumber: document.docNumber,
        title: document.title,
      },
      req,
    });

    return NextResponse.json({ success: true });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
