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

    const handover = await prisma.assetHandover.findUnique({ where: { id: params.id } });
    if (!handover || handover.companyId !== payload.activeCompanyId) {
      return NextResponse.json({ error: 'Không tìm thấy biên bản bàn giao' }, { status: 404 });
    }

    if (!handover.docFileId) {
      return NextResponse.json({ error: 'Lượt bàn giao này không có biên bản đính kèm' }, { status: 404 });
    }

    let fileName = 'BienBanBanGiaoTaiSan.pdf';
    try {
      if (handover.conditionNotes?.startsWith('{')) {
        const meta = JSON.parse(handover.conditionNotes);
        if (meta.fileName) fileName = meta.fileName;
      }
    } catch {}

    const buffer = await StorageProvider.downloadFile(handover.docFileId, handover.companyId, 'ASSET_HANDOVER', fileName);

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
