import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { verifyToken } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { StorageProvider } from '@/lib/storage';
import { convertDocxToPdf } from '@/lib/docx';
import mammoth from 'mammoth';
import ExcelJS from 'exceljs';

function getMimeType(fileName: string): string {
  const ext = fileName.split('.').pop()?.toLowerCase();
  switch (ext) {
    case 'pdf':
      return 'application/pdf';
    case 'png':
      return 'image/png';
    case 'jpg':
    case 'jpeg':
      return 'image/jpeg';
    case 'gif':
      return 'image/gif';
    case 'webp':
      return 'image/webp';
    case 'svg':
      return 'image/svg+xml';
    case 'txt':
      return 'text/plain; charset=utf-8';
    case 'html':
      return 'text/html; charset=utf-8';
    default:
      return 'application/octet-stream';
  }
}

function escapeHtml(str: string): string {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export async function GET(req: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  try {
    const token = (await cookies()).get('token')?.value;
    const payload = token ? verifyToken(token) : null;
    if (!payload) return NextResponse.json({ error: 'Phiên đăng nhập đã hết hạn' }, { status: 401 });

    const tx = await prisma.uniformTransaction.findUnique({ where: { id: params.id } });
    if (!tx || (!payload.isSystemAdmin && !payload.canViewAllCompanies && tx.companyId !== payload.activeCompanyId)) {
      return NextResponse.json({ error: 'Không tìm thấy giao dịch' }, { status: 404 });
    }

    if (!tx.docFileId) {
      return NextResponse.json({ error: 'Giao dịch này không có chứng từ / biên bản đính kèm' }, { status: 404 });
    }

    let fileName = 'BienBanDongPhuc.pdf';
    try {
      if (tx.notes?.startsWith('{')) {
        const meta = JSON.parse(tx.notes);
        if (meta.fileName) fileName = meta.fileName;
      }
    } catch {}

    const buffer = await StorageProvider.downloadFile(tx.docFileId, tx.companyId, 'UNIFORM_ISSUE', fileName);
    const { searchParams } = new URL(req.url);
    const isInline = searchParams.get('inline') === '1' || searchParams.get('preview') === '1';

    if (isInline) {
      const ext = fileName.split('.').pop()?.toLowerCase() || '';

      if (ext === 'docx' || ext === 'doc') {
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
        try {
          const result = await mammoth.convertToHtml({ buffer });
          const html = `<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(fileName)}</title>
  <style>
    body { font-family: "Times New Roman", Times, serif; background: #f1f5f9; margin: 0; padding: 24px; color: #0f172a; }
    .page { max-width: 820px; margin: 0 auto; background: #fff; padding: 40px 48px; border-radius: 12px; box-shadow: 0 4px 20px rgba(0,0,0,0.08); line-height: 1.6; font-size: 15px; }
    table { width: 100%; border-collapse: collapse; margin: 12px 0; }
    th, td { border: 1px solid #cbd5e1; padding: 8px 10px; text-align: left; }
    img { max-width: 100%; height: auto; }
  </style>
</head>
<body>
  <div class="page">${result.value || '<p>Không có nội dung hiển thị.</p>'}</div>
</body>
</html>`;
          return new NextResponse(html, {
            headers: {
              'Content-Type': 'text/html; charset=utf-8',
              'Content-Disposition': `inline; filename*=UTF-8''${encodeURIComponent(fileName)}.html`,
            },
          });
        } catch {}
      }

      if (ext === 'xlsx') {
        try {
          const wb = new ExcelJS.Workbook();
          await wb.xlsx.load(buffer as any);
          let tablesHtml = '';
          wb.eachSheet((sheet) => {
            tablesHtml += `<h3 style="margin:18px 0 8px;color:#1e293b;font-family:sans-serif;">Sheet: ${escapeHtml(sheet.name)}</h3><table>`;
            sheet.eachRow({ includeEmpty: false }, (row) => {
              tablesHtml += '<tr>';
              row.eachCell({ includeEmpty: true }, (cell) => {
                const val = cell.text || (cell.value !== null && cell.value !== undefined ? String(cell.value) : '');
                tablesHtml += `<td>${escapeHtml(val)}</td>`;
              });
              tablesHtml += '</tr>';
            });
            tablesHtml += '</table>';
          });
          const html = `<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(fileName)}</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; background: #f8fafc; margin: 0; padding: 20px; color: #0f172a; font-size: 13px; }
    .container { background: #fff; padding: 20px; border-radius: 12px; box-shadow: 0 2px 12px rgba(0,0,0,0.06); overflow-x: auto; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 16px; }
    td, th { border: 1px solid #cbd5e1; padding: 6px 10px; }
    tr:first-child td { font-weight: 700; background: #f1f8e9; }
  </style>
</head>
<body>
  <div class="container">${tablesHtml || '<p>File Excel trống.</p>'}</div>
</body>
</html>`;
          return new NextResponse(html, {
            headers: {
              'Content-Type': 'text/html; charset=utf-8',
              'Content-Disposition': `inline; filename*=UTF-8''${encodeURIComponent(fileName)}.html`,
            },
          });
        } catch {}
      }

      const mimeType = getMimeType(fileName);
      if (mimeType.startsWith('image/')) {
        const b64 = Buffer.from(buffer).toString('base64');
        const html = `<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(fileName)}</title>
  <style>
    body { margin: 0; padding: 16px; background: #0f172a; display: flex; align-items: center; justify-content: center; min-height: 100vh; box-sizing: border-box; }
    img { max-width: 100%; max-height: 92vh; object-fit: contain; border-radius: 8px; box-shadow: 0 8px 30px rgba(0,0,0,0.4); background: #fff; }
  </style>
</head>
<body>
  <img src="data:${mimeType};base64,${b64}" alt="${escapeHtml(fileName)}" />
</body>
</html>`;
        return new NextResponse(html, {
          headers: {
            'Content-Type': 'text/html; charset=utf-8',
          },
        });
      }

      return new NextResponse(Uint8Array.from(buffer), {
        headers: {
          'Content-Type': mimeType,
          'Content-Disposition': `inline; filename*=UTF-8''${encodeURIComponent(fileName)}`,
        },
      });
    }

    return new NextResponse(Uint8Array.from(buffer), {
      headers: {
        'Content-Type': 'application/octet-stream',
        'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(fileName)}`,
      },
    });
  } catch (error: any) {
    return NextResponse.json({ error: error.message || 'Không thể tải biên bản bàn giao' }, { status: 500 });
  }
}
