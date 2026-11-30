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

    let fileName = '';
    let driveFileId = '';
    let mimeType = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
    let companyId = payload.activeCompanyId || 'GLOBAL';

    const tpl = await prisma.contractTemplate.findUnique({ where: { id: params.id } });
    if (tpl) {
      fileName = tpl.fileName;
      driveFileId = tpl.driveFileId;
      mimeType = tpl.mimeType;
    } else {
      const metadata = await prisma.fileMetadata.findUnique({ where: { id: params.id } });
      if (metadata && metadata.moduleName === 'CONTRACT_TEMPLATE') {
        fileName = metadata.fileName;
        driveFileId = metadata.driveFileId;
        mimeType = metadata.mimeType;
        companyId = metadata.companyId;
      }
    }

    if (!driveFileId) {
      return NextResponse.json({ error: 'Không tìm thấy tệp mẫu hợp đồng' }, { status: 404 });
    }

    const buffer = await StorageProvider.downloadFile(driveFileId, companyId, 'CONTRACT_TEMPLATE', fileName);
    return new NextResponse(Uint8Array.from(buffer), {
      headers: {
        'Content-Type': mimeType,
        'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(fileName)}`,
      },
    });
  } catch (error: any) {
    return NextResponse.json({ error: error.message || 'Không thể tải mẫu' }, { status: 500 });
  }
}
