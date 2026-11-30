import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { prisma } from '@/lib/prisma';
import { comparePassword, hashPassword, verifyToken } from '@/lib/auth';
import { writeAuditLog } from '@/lib/audit-log';

export async function POST(req: Request) {
  try {
    const token = (await cookies()).get('token')?.value;
    const payload = token ? verifyToken(token) : null;
    if (!payload) {
      return NextResponse.json({ error: 'Phiên đăng nhập đã hết hạn, vui lòng đăng nhập lại' }, { status: 401 });
    }

    const body = await req.json().catch(() => ({}));
    const currentPassword = String(body.currentPassword || '');
    const newPassword = String(body.newPassword || '');
    const confirmPassword = String(body.confirmPassword || '');

    if (!currentPassword || !newPassword) {
      return NextResponse.json({ error: 'Vui lòng nhập đầy đủ mật khẩu hiện tại và mật khẩu mới' }, { status: 400 });
    }

    if (newPassword.length < 6) {
      return NextResponse.json({ error: 'Mật khẩu mới phải có ít nhất 6 ký tự' }, { status: 400 });
    }

    if (confirmPassword && newPassword !== confirmPassword) {
      return NextResponse.json({ error: 'Mật khẩu xác nhận không khớp với mật khẩu mới' }, { status: 400 });
    }

    const user = await prisma.user.findUnique({
      where: { id: payload.userId },
      select: { id: true, email: true, fullName: true, passwordHash: true, isActive: true },
    });

    if (!user || user.isActive === false) {
      return NextResponse.json({ error: 'Tài khoản không tồn tại hoặc đã bị vô hiệu hóa' }, { status: 403 });
    }

    if (!comparePassword(currentPassword, user.passwordHash)) {
      return NextResponse.json({ error: 'Mật khẩu hiện tại không chính xác' }, { status: 400 });
    }

    await prisma.user.update({
      where: { id: user.id },
      data: { passwordHash: hashPassword(newPassword) },
    });

    writeAuditLog({
      userId: user.id,
      companyId: payload.activeCompanyId || null,
      action: 'UPDATE',
      module: 'USER',
      recordId: user.id,
      details: {
        message: `Đổi mật khẩu cá nhân (${user.email})`,
        email: user.email,
        fullName: user.fullName,
      },
      req,
    });

    return NextResponse.json({ success: true });
  } catch (error: any) {
    return NextResponse.json({ error: error.message || 'Không thể đổi mật khẩu' }, { status: 500 });
  }
}

