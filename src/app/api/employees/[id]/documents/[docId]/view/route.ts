import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { verifyToken, isDirectorRole } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { StorageProvider } from '@/lib/storage';
import { convertDocxToPdf } from '@/lib/docx';

function getMimeType(fileName: string, mimeType?: string) {
  if (mimeType && mimeType !== 'application/octet-stream') return mimeType;
  const ext = fileName.split('.').pop()?.toLowerCase();
  switch (ext) {
    case 'pdf': return 'application/pdf';
    case 'png': return 'image/png';
    case 'jpg':
    case 'jpeg': return 'image/jpeg';
    case 'gif': return 'image/gif';
    case 'webp': return 'image/webp';
    case 'svg': return 'image/svg+xml';
    case 'txt': return 'text/plain; charset=utf-8';
    case 'html': return 'text/html; charset=utf-8';
    case 'json': return 'application/json';
    case 'docx': return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
    case 'xlsx': return 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
    case 'pptx': return 'application/vnd.openxmlformats-officedocument.presentationml.presentation';
    default: return mimeType || 'application/octet-stream';
  }
}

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
      if (/\.docx?$/i.test(fileName)) {
        try {
          const pdfBuf = await convertDocxToPdf(buffer);
          const pdfName = fileName.replace(/\.docx?$/i, '.pdf');
          return new NextResponse(Uint8Array.from(pdfBuf), {
            headers: {
              'Content-Type': 'application/pdf',
              'Content-Disposition': `inline; filename*=UTF-8''${encodeURIComponent(pdfName)}`,
            },
          });
        } catch {}
      }
      const mimeType = getMimeType(fileName);
      return new NextResponse(Uint8Array.from(buffer), {
        headers: {
          'Content-Type': mimeType,
          'Content-Disposition': `inline; filename*=UTF-8''${encodeURIComponent(fileName)}`,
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
      if (/\.docx?$/i.test(fileName)) {
        try {
          const pdfBuf = await convertDocxToPdf(buffer);
          const pdfName = fileName.replace(/\.docx?$/i, '.pdf');
          return new NextResponse(Uint8Array.from(pdfBuf), {
            headers: {
              'Content-Type': 'application/pdf',
              'Content-Disposition': `inline; filename*=UTF-8''${encodeURIComponent(pdfName)}`,
            },
          });
        } catch {}
      }
      const mimeType = getMimeType(fileName);
      return new NextResponse(Uint8Array.from(buffer), {
        headers: {
          'Content-Type': mimeType,
          'Content-Disposition': `inline; filename*=UTF-8''${encodeURIComponent(fileName)}`,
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
    if (/\.docx?$/i.test(doc.fileName)) {
      try {
        const pdfBuf = await convertDocxToPdf(buffer);
        const pdfName = doc.fileName.replace(/\.docx?$/i, '.pdf');
        return new NextResponse(Uint8Array.from(pdfBuf), {
          headers: {
            'Content-Type': 'application/pdf',
            'Content-Disposition': `inline; filename*=UTF-8''${encodeURIComponent(pdfName)}`,
          },
        });
      } catch {}
    }
    const mimeType = getMimeType(doc.fileName, doc.mimeType);

    return new NextResponse(Uint8Array.from(buffer), {
      headers: {
        'Content-Type': mimeType,
        'Content-Disposition': `inline; filename*=UTF-8''${encodeURIComponent(doc.fileName)}`,
      },
    });
  } catch (error: any) {
    return NextResponse.json({ error: error.message || 'Không thể xem tài liệu' }, { status: 500 });
  }
}
