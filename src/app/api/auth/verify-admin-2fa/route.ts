import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { prisma } from '@/lib/prisma';
import { writeAuditLog } from '@/lib/audit-log';
import {
  COOKIE_ADMIN_2FA_CHALLENGE,
  COOKIE_DEVICE_BIND,
  TEN_YEARS_SECONDS,
  buildApprovedUserSession,
  checkRateLimit,
  clearFailedAttempts,
  generateVerifyCode,
  getClientIp,
  invalidateDeviceSessionCache,
  recordFailedAttempt,
  verifySignedPayload,
  verifyTotpCode,
} from '@/lib/device-guard';

type AdminChallengePayload = {
  userId: string;
  email: string;
  deviceId: string;
  hwFingerprint: string;
  keyMode: string;
  publicKey: string;
  deviceName: string;
  browserInfo: string | null;
  osInfo: string | null;
  gpuInfo: string | null;
  screenInfo: string | null;
  ipAddress: string;
};

export async function GET() {
  const cookieStore = await cookies();
  const raw = cookieStore.get(COOKIE_ADMIN_2FA_CHALLENGE)?.value;
  const challenge = verifySignedPayload<AdminChallengePayload>(raw);
  if (!challenge?.userId || !challenge?.email) {
    return NextResponse.json({ pending: false }, { status: 401 });
  }
  return NextResponse.json({
    pending: true,
    email: challenge.email,
    deviceName: challenge.deviceName,
  });
}

export async function POST(req: Request) {
  const ip = getClientIp(req);
  try {
    const rate = checkRateLimit(ip);
    if (!rate.allowed) {
      return NextResponse.json(
        {
          error: `Tạm khóa xác thực do nhập sai quá nhiều lần. Vui lòng thử lại sau ${rate.retryAfterSec} giây.`,
        },
        { status: 429 }
      );
    }

    const cookieStore = await cookies();
    const raw = cookieStore.get(COOKIE_ADMIN_2FA_CHALLENGE)?.value;
    const challenge = verifySignedPayload<AdminChallengePayload>(raw);
    if (!challenge?.userId || !challenge?.deviceId) {
      return NextResponse.json(
        { error: 'Phiên xác thực 2 lớp đã hết hạn (5 phút). Vui lòng quay lại màn hình đăng nhập.' },
        { status: 401 }
      );
    }

    const { code } = await req.json();
    const inputCode = String(code || '').trim().toUpperCase();
    if (!inputCode) {
      return NextResponse.json({ error: 'Vui lòng nhập mã xác thực 6 số từ Google Authenticator' }, { status: 400 });
    }

    const user = await prisma.user.findUnique({ where: { id: challenge.userId } });
    if (!user || !user.isSystemAdmin || user.isActive === false) {
      return NextResponse.json({ error: 'Tài khoản Quản trị không hợp lệ' }, { status: 403 });
    }

    const validTotp = user.totpSecret ? verifyTotpCode(user.totpSecret, inputCode) : false;
    const validRecovery =
      Boolean(user.recoveryCode) &&
      inputCode === String(user.recoveryCode).trim().toUpperCase();

    if (!validTotp && !validRecovery) {
      recordFailedAttempt(ip);
      return NextResponse.json(
        { error: 'Mã xác thực Google Authenticator không chính xác hoặc đã hết hạn.' },
        { status: 401 }
      );
    }

    clearFailedAttempts(ip);
    invalidateDeviceSessionCache(user.id);

    const incomingBindCookie = cookieStore.get(COOKIE_DEVICE_BIND)?.value;
    const session = await buildApprovedUserSession(
      user.id,
      challenge.deviceId,
      challenge.hwFingerprint,
      null,
      incomingBindCookie
    );
    if (!session) {
      return NextResponse.json({ error: 'Không thể khởi tạo phiên làm việc' }, { status: 500 });
    }

    const res = NextResponse.json({
      success: true,
      redirectTo: '/',
      user: {
        id: user.id,
        email: user.email,
        fullName: user.fullName,
        isSystemAdmin: user.isSystemAdmin,
      },
      activeCompany: session.activeCompany,
    });

    res.cookies.set('token', session.token, {
      httpOnly: true,
      sameSite: 'lax',
      path: '/',
      maxAge: 60 * 60 * 24 * 7,
    });
    res.cookies.set(COOKIE_DEVICE_BIND, session.bindCookie, {
      httpOnly: true,
      sameSite: 'lax',
      path: '/',
      maxAge: TEN_YEARS_SECONDS,
    });
    res.cookies.delete(COOKIE_ADMIN_2FA_CHALLENGE);

    writeAuditLog({
      userId: user.id,
      companyId: null,
      action: 'LOGIN',
      module: 'AUTH',
      recordId: user.id,
      details: {
        message: `Quản trị viên xác thực 2FA thành công (${
          validRecovery ? 'Mã khôi phục khẩn cấp' : 'Google Authenticator 6 số'
        }) — Thiết bị: ${challenge.deviceName}`,
        email: user.email,
      },
      req,
    });

    return res;
  } catch (error: any) {
    return NextResponse.json({ error: error.message || 'Lỗi xác thực 2FA' }, { status: 500 });
  }
}
