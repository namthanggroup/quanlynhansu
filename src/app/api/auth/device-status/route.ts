import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { prisma } from '@/lib/prisma';
import { writeAuditLog } from '@/lib/audit-log';
import {
  COOKIE_DEVICE_BIND,
  COOKIE_PENDING_DEVICE,
  TEN_YEARS_SECONDS,
  buildApprovedUserSession,
  runDeviceLifecycleSweep,
  verifySignedPayload,
} from '@/lib/device-guard';

export async function GET(req: Request) {
  try {
    const cookieStore = await cookies();
    const rawPending = cookieStore.get(COOKIE_PENDING_DEVICE)?.value;
    const incomingBindCookie = cookieStore.get(COOKIE_DEVICE_BIND)?.value;
    const pending = verifySignedPayload<{
      userId: string;
      email: string;
      fullName: string;
      deviceId: string;
      verifyCode: string;
    }>(rawPending);

    if (!pending?.userId || !pending?.email || !pending?.deviceId) {
      return NextResponse.json({ status: 'NO_PENDING_SESSION' }, { status: 401 });
    }

    await runDeviceLifecycleSweep(pending.userId);

    const device = await prisma.userDevice.findUnique({
      where: {
        username_deviceId: {
          username: pending.email,
          deviceId: pending.deviceId,
        },
      },
    });

    if (!device) {
      return NextResponse.json({ status: 'NOT_FOUND' }, { status: 404 });
    }

    if (device.deviceStatus === 'APPROVED') {
      const session = await buildApprovedUserSession(
        pending.userId,
        device.deviceId,
        device.hwFingerprint,
        null,
        incomingBindCookie
      );
      if (!session) {
        return NextResponse.json({ status: 'REVOKED', revokeReason: 'Tài khoản đã bị khóa.' });
      }

      const res = NextResponse.json({
        status: 'APPROVED',
        redirectTo:
          session.firstRole === 'MARKETING' || session.firstRole === 'MARKETING_MANAGER'
            ? '/candidates'
            : '/',
        user: {
          id: session.user.id,
          email: session.user.email,
          fullName: session.user.fullName,
          isSystemAdmin: session.user.isSystemAdmin,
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
      res.cookies.delete(COOKIE_PENDING_DEVICE);

      writeAuditLog({
        userId: session.user.id,
        companyId: session.activeCompany?.id || null,
        action: 'LOGIN',
        module: 'AUTH',
        recordId: session.user.id,
        details: {
          message: `Thiết bị [${device.verifyCode}] vừa được phê duyệt — Tự động đăng nhập (${session.user.email})`,
          email: session.user.email,
          verifyCode: device.verifyCode,
          deviceId: device.deviceId,
        },
        req,
      });

      return res;
    }

    if (device.deviceStatus === 'REVOKED') {
      return NextResponse.json({
        status: 'REVOKED',
        verifyCode: device.verifyCode,
        username: device.username,
        fullName: pending.fullName,
        deviceName: device.deviceName,
        revokeReason: device.revokeReason || 'Quản trị viên đã từ chối yêu cầu phê duyệt thiết bị này.',
      });
    }

    // Still PENDING -> touch lastSeenAt gently
    await prisma.userDevice
      .update({
        where: { id: device.id },
        data: { lastSeenAt: new Date() },
      })
      .catch(() => {});

    return NextResponse.json({
      status: 'PENDING',
      verifyCode: device.verifyCode,
      username: device.username,
      fullName: pending.fullName,
      deviceName: device.deviceName,
      browserInfo: device.browserInfo,
      osInfo: device.osInfo,
      gpuInfo: device.gpuInfo,
      ipAddress: device.ipAddress,
      createdAt: device.createdAt,
    });
  } catch (error: any) {
    return NextResponse.json({ error: error.message || 'Lỗi kiểm tra trạng thái thiết bị' }, { status: 500 });
  }
}
