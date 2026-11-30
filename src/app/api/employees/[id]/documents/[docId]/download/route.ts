import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { verifyToken, isDirectorRole } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { StorageProvider } from '@/lib/storage';

export async function GET(_: Request, props: { params: Promise<{ id: string; docId: string }> }) {
  const params = await props.params;
  try {
    const token = (await cookies()).get('token')?.value;
    const payload = token ? verifyToken(token) : null;
    if (!payload) return NextResponse.json({ error: 'Phiên đăng nhập đã hết hạn' }, { status: 401 });

    if (params.docId.startsWith('uniform_')) {
      const txId = params.docId.slice('uniform_'.length);
      const tx = await prisma.uniformTransaction.findUnique({ where: { id: txId } });
      if (!tx || tx.employeeId !== params.id || !tx.docFileId) {
        return NextResponse.json({ error: 'Không tìm thấy tài liệu đồng phục' }, { status: 404 });
      }
      let fileName = `Bien_ban_dong_phuc_${tx.date || 'file'}.pdf`;
      if (tx.notes) {
        try {
          const parsed = JSON.parse(tx.notes);
          if (parsed.fileName) fileName = parsed.fileName;
        } catch {}
      }
      const buffer = await StorageProvider.downloadFile(tx.docFileId, tx.companyId, 'UNIFORM_ISSUE', fileName);
      return new NextResponse(Uint8Array.from(buffer), {
        headers: {
          'Content-Type': 'application/octet-stream',
          'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(fileName)}`,
        },
      });
    }

    if (params.docId.startsWith('asset_')) {
      const ahId = params.docId.slice('asset_'.length);
      const ah = await prisma.assetHandover.findUnique({ where: { id: ahId } });
      if (!ah || ah.employeeId !== params.id || !ah.docFileId) {
        return NextResponse.json({ error: 'Không tìm thấy tài liệu bàn giao tài sản' }, { status: 404 });
      }
      let fileName = `Bien_ban_tai_san_${ah.date || 'file'}.pdf`;
      if (ah.conditionNotes) {
        try {
          const parsed = JSON.parse(ah.conditionNotes);
          if (parsed.fileName) fileName = parsed.fileName;
        } catch {}
      }
      const buffer = await StorageProvider.downloadFile(ah.docFileId, ah.companyId, 'ASSET_HANDOVER', fileName);
      return new NextResponse(Uint8Array.from(buffer), {
        headers: {
          'Content-Type': 'application/octet-stream',
          'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(fileName)}`,
        },
      });
    }

    const doc = await prisma.fileMetadata.findUnique({ where: { id: params.docId } });
    if (!doc || doc.recordId !== params.id || doc.moduleName !== 'EMPLOYEE_DOCUMENT') {
      return NextResponse.json({ error: 'Không tìm thấy tài liệu' }, { status: 404 });
    }
    if (isDirectorRole(payload) && doc.notes) {
      try {
        const parsed = JSON.parse(doc.notes);
        if (parsed?.category === 'CONTRACT') {
          return NextResponse.json({ error: 'Tài khoản không được phép xem tài liệu hợp đồng' }, { status: 403 });
        }
      } catch {}
    }

    const buffer = await StorageProvider.downloadFile(doc.driveFileId, doc.companyId, 'EMPLOYEE_DOCUMENT', doc.fileName);

    return new NextResponse(Uint8Array.from(buffer), {
      headers: {
        'Content-Type': doc.mimeType || 'application/octet-stream',
        'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(doc.fileName)}`,
      },
    });
  } catch (error: any) {
    return NextResponse.json({ error: error.message || 'Không thể tải tệp' }, { status: 500 });
  }
}
