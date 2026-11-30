import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { verifyToken } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { StorageProvider } from '@/lib/storage';

function parseFormNotes(rawNotes: string | null | undefined): Record<string, any> {
  if (!rawNotes) return {};
  try {
    const parsed = JSON.parse(rawNotes);
    return typeof parsed === 'object' && parsed !== null ? parsed : {};
  } catch {
    return {};
  }
}

export async function GET(_: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  try {
    const token = (await cookies()).get('token')?.value;
    const payload = token ? verifyToken(token) : null;
    if (!payload) {
      return NextResponse.json({ error: 'Phiên đăng nhập đã hết hạn' }, { status: 401 });
    }

    const record = await prisma.fileMetadata.findUnique({ where: { id: params.id } });
    if (!record || record.moduleName !== 'FORM_TEMPLATE') {
      return NextResponse.json({ error: 'Không tìm thấy biểu mẫu' }, { status: 404 });
    }

    if (record.companyId !== payload.activeCompanyId && !payload.isSystemAdmin && !payload.canViewAllCompanies) {
      return NextResponse.json({ error: 'Bạn không có quyền tải biểu mẫu của công ty khác' }, { status: 403 });
    }

    const meta = parseFormNotes(record.notes);
    const actualDriveFileId = meta.fullDriveFileId || record.driveFileId;
    const buffer = await StorageProvider.downloadFile(
      actualDriveFileId,
      record.companyId,
      'FORM_TEMPLATE',
      record.fileName
    );

    const nextCount = Number(meta.downloadCount || 0) + 1;
    prisma.fileMetadata
      .update({
        where: { id: record.id },
        data: {
          notes: JSON.stringify({
            ...meta,
            downloadCount: nextCount,
          }),
        },
      })
      .catch(() => {});

    return new NextResponse(Uint8Array.from(buffer), {
      headers: {
        'Content-Type': record.mimeType || 'application/octet-stream',
        'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(record.fileName)}`,
      },
    });
  } catch (error: any) {
    return NextResponse.json({ error: error.message || 'Không thể tải tệp biểu mẫu' }, { status: 500 });
  }
}
