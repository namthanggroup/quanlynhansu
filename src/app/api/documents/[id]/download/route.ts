import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { verifyToken } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { StorageProvider } from '@/lib/storage';

export async function GET(_: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  try {
    const token = (await cookies()).get('token')?.value;
    const payload = token ? verifyToken(token) : null;
    if (!payload) return NextResponse.json({ error: 'Phiên đăng nhập đã hết hạn' }, { status: 401 });

    const doc = await prisma.issuedDocument.findUnique({ where: { id: params.id } });
    if (!doc) {
      return NextResponse.json({ error: 'Không tìm thấy văn bản' }, { status: 404 });
    }

    let meta: any = {};
    try {
      meta = doc.targetScopeJson ? JSON.parse(doc.targetScopeJson) : {};
    } catch {
      meta = {};
    }

    const isAllGroup = meta.scopeType === 'ALL_GROUP' || meta.isAllGroup === true;
    const canAccess =
      payload.isSystemAdmin ||
      payload.canViewAllCompanies ||
      isAllGroup ||
      doc.companyId === payload.activeCompanyId ||
      (Array.isArray(meta.applicableCompanyIds) && meta.applicableCompanyIds.includes(payload.activeCompanyId));

    if (!canAccess) {
      return NextResponse.json({ error: 'Bạn không có quyền truy cập hoặc tải văn bản này' }, { status: 403 });
    }

    if (!doc.fileDriveId) {
      return NextResponse.json({ error: 'Văn bản này không có tệp đính kèm' }, { status: 404 });
    }

    const fileName = meta.fileName || `${doc.docNumber}.pdf`;
    const mimeType = meta.mimeType || 'application/pdf';

    const buffer = await StorageProvider.downloadFile(doc.fileDriveId, doc.companyId, 'ISSUED_DOCUMENT', fileName);

    return new NextResponse(Uint8Array.from(buffer), {
      headers: {
        'Content-Type': mimeType,
        'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(fileName)}`,
      },
    });
  } catch (error: any) {
    return NextResponse.json({ error: error.message || 'Không thể tải tệp văn bản' }, { status: 500 });
  }
}
