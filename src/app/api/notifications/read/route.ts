import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { prisma } from '@/lib/prisma';
import { verifyToken } from '@/lib/auth';

export async function PATCH(req: Request) {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get('token')?.value;
    const payload = token ? verifyToken(token) : null;

    if (!payload) {
      return NextResponse.json({ error: 'Phiên đăng nhập đã hết hạn' }, { status: 401 });
    }

    const body = await req.json().catch(() => ({}));
    const ids: string[] = Array.isArray(body?.ids)
      ? body.ids.map((x: any) => String(x || '').trim()).filter(Boolean)
      : [];
    const markAll = Boolean(body?.markAll);
    const unread = Boolean(body?.unread);

    if (markAll) {
      await prisma.appNotification.updateMany({
        where: { userId: payload.userId, isRead: !unread },
        data: { isRead: !unread },
      });
    } else if (ids.length > 0) {
      await prisma.appNotification.updateMany({
        where: {
          userId: payload.userId,
          id: { in: ids },
        },
        data: { isRead: !unread },
      });
    }

    return NextResponse.json({ success: true });
  } catch (error: any) {
    return NextResponse.json(
      { error: error.message || 'Không thể cập nhật trạng thái thông báo' },
      { status: 500 }
    );
  }
}
