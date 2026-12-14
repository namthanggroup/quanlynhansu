import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { verifyToken } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { writeAuditLog } from '@/lib/audit-log';
import {
  COOKIE_DEVICE_BIND,
  TEN_YEARS_SECONDS,
  buildApprovedUserSession,
  generateAdminRecoveryCode,
  generateBase32Secret,
  generateTotpQrSvg,
  generateVerifyCode,
  getClientIp,
  invalidateDeviceSessionCache,
  isDirectLocalhost,
  saveRecoveryCodeBackupFile,
  verifyTotpCode,
  type ClientDevicePayload,
} from '@/lib/device-guard';

async function requireAdminSession() {
  const token = (await cookies()).get('token')?.value;
  const payload = token ? verifyToken(token) : null;
  if (!payload?.isSystemAdmin) return null;
  return payload;
}

export async function GET(req: Request) {
  const payload = await requireAdminSession();
  if (!payload) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

  const user = await prisma.user.findUnique({
    where: { id: payload.userId },
    select: {
      id: true,
      email: true,
      totpEnabled: true,
      recoveryCode: true,
    },
  });
  if (!user) return NextResponse.json({ error: 'Not found' }, { status: 404 });

  return NextResponse.json({
    totpEnabled: Boolean(user.totpEnabled),
    recoveryCode: user.totpEnabled ? user.recoveryCode || '' : '',
    isDirectLocalhost: isDirectLocalhost(req),
  });
}

export async function POST(req: Request) {
  const payload = await requireAdminSession();
  if (!payload) return NextResponse.json({ error: 'Chỉ Quản trị Hệ thống được cấu hình 2FA' }, { status: 403 });

  try {
    const body = await req.json();
    const action = String(body.action || '').toUpperCase();

    const user = await prisma.user.findUnique({ where: { id: payload.userId } });
    if (!user || !user.isSystemAdmin) {
      return NextResponse.json({ error: 'Tài khoản không hợp lệ' }, { status: 404 });
    }

    if (action === 'SETUP_INIT') {
      const secret = generateBase32Secret(20);
      const { qrSvg, otpauthUrl } = await generateTotpQrSvg(user.email, secret);
      return NextResponse.json({
        secret,
        qrSvg,
        otpauthUrl,
      });
    }

    if (action === 'SETUP_CONFIRM') {
      const secret = String(body.secret || '').trim().toUpperCase();
      const code = String(body.code || '').trim();
      const currentDevice: ClientDevicePayload | undefined = body.currentDevice;

      if (!secret || !verifyTotpCode(secret, code)) {
        return NextResponse.json(
          { error: 'Mã 6 số không chính xác. Vui lòng quét mã QR trên Google Authenticator và nhập đúng 6 số hiện tại.' },
          { status: 400 }
        );
      }

      const recoveryCode = generateAdminRecoveryCode();
      await prisma.user.update({
        where: { id: user.id },
        data: {
          totpSecret: secret,
          totpEnabled: true,
          recoveryCode,
        },
      });
      saveRecoveryCodeBackupFile(user.email, recoveryCode);

      // Trust & bind the current Admin browser immediately via signed cookie
      let updatedSession: Awaited<ReturnType<typeof buildApprovedUserSession>> = null;
      if (currentDevice?.device_id && currentDevice?.hw_fingerprint) {
        const incomingBindCookie = (await cookies()).get(COOKIE_DEVICE_BIND)?.value;
        updatedSession = await buildApprovedUserSession(
          user.id,
          currentDevice.device_id,
          currentDevice.hw_fingerprint,
          null,
          incomingBindCookie
        );
      }

      invalidateDeviceSessionCache(user.id);

      writeAuditLog({
        userId: user.id,
        companyId: null,
        action: 'UPDATE',
        module: 'AUTH',
        recordId: user.id,
        details: {
          message: `Bật xác thực 2 lớp Google Authenticator (2FA) cho tài khoản Admin (${user.email})`,
        },
        req,
      });

      const res = NextResponse.json({
        success: true,
        totpEnabled: true,
        recoveryCode,
      });

      if (updatedSession) {
        res.cookies.set('token', updatedSession.token, {
          httpOnly: true,
          sameSite: 'lax',
          path: '/',
          maxAge: 60 * 60 * 24 * 7,
        });
        res.cookies.set(COOKIE_DEVICE_BIND, updatedSession.bindCookie, {
          httpOnly: true,
          sameSite: 'lax',
          path: '/',
          maxAge: TEN_YEARS_SECONDS,
        });
      }

      return res;
    }

    if (action === 'DISABLE') {
      const code = String(body.code || '').trim().toUpperCase();
      const directLocal = isDirectLocalhost(req);
      const validTotp = user.totpSecret ? verifyTotpCode(user.totpSecret, code) : false;
      const validRecovery =
        Boolean(user.recoveryCode) && code === String(user.recoveryCode).trim().toUpperCase();

      if (!directLocal && !validTotp && !validRecovery) {
        return NextResponse.json(
          { error: 'Vui lòng nhập đúng mã 6 số Google Authenticator hoặc Mã khôi phục để tắt 2FA.' },
          { status: 400 }
        );
      }

      await prisma.user.update({
        where: { id: user.id },
        data: {
          totpEnabled: false,
          totpSecret: null,
          recoveryCode: null,
        },
      });
      invalidateDeviceSessionCache(user.id);

      writeAuditLog({
        userId: user.id,
        companyId: null,
        action: 'UPDATE',
        module: 'AUTH',
        recordId: user.id,
        details: {
          message: `Tắt xác thực 2 lớp Google Authenticator (2FA) cho tài khoản Admin (${user.email})`,
        },
        req,
      });

      return NextResponse.json({ success: true, totpEnabled: false });
    }

    return NextResponse.json({ error: 'Hành động không hợp lệ' }, { status: 400 });
  } catch (error: any) {
    return NextResponse.json({ error: error.message || 'Lỗi cấu hình 2FA' }, { status: 500 });
  }
}
