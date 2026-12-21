import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { prisma } from '@/lib/prisma';
import { comparePassword } from '@/lib/auth';
import { writeAuditLog } from '@/lib/audit-log';
import {
  COOKIE_ADMIN_2FA_CHALLENGE,
  COOKIE_DEVICE_BIND,
  COOKIE_PENDING_DEVICE,
  TEN_YEARS_SECONDS,
  buildApprovedUserSession,
  checkRateLimit,
  clearFailedAttempts,
  createSignedPayload,
  generateVerifyCode,
  getClientIp,
  getDeviceBindEntry,
  invalidateDeviceSessionCache,
  isDirectLocalhost,
  recordFailedAttempt,
  runDeviceLifecycleSweep,
  verifyDeviceBindCookie,
  verifyDeviceSignature,
  type ClientDevicePayload,
} from '@/lib/device-guard';

export async function POST(req: Request) {
  const ip = getClientIp(req);
  try {
    // Brute-force Rate Limit (6 attempts -> 5 min IP lock)
    const rate = checkRateLimit(ip);
    if (!rate.allowed) {
      return NextResponse.json(
        {
          error: `Địa chỉ IP tạm thời bị khóa do đăng nhập sai quá nhiều lần. Vui lòng thử lại sau ${rate.retryAfterSec} giây.`,
        },
        { status: 429 }
      );
    }

    const body = await req.json();
    const { email, password } = body;
    const device: ClientDevicePayload = body.device || {};
    const loginId = String(email || '').trim().toLowerCase();

    if (!loginId || !password) {
      return NextResponse.json({ error: 'Vui lòng nhập Tên tài khoản và Mật khẩu' }, { status: 400 });
    }

    const user = await prisma.user.findUnique({
      where: { email: loginId },
      include: {
        employee: { select: { id: true, status: true } },
      },
    });

    if (user && !user.isSystemAdmin && (user.linkedEmployeeId || user.employee?.id)) {
      const linkedEmp =
        user.linkedEmployeeId && user.linkedEmployeeId !== user.employee?.id
          ? await prisma.employee.findUnique({
              where: { id: user.linkedEmployeeId },
              select: { status: true },
            })
          : user.employee;
      const empStatusUpper = String(linkedEmp?.status || '')
        .trim()
        .toLocaleUpperCase('vi-VN');
      if (
        [
          'RESIGNED',
          'TERMINATED',
          'NGHỈ VIỆC',
          'ĐÃ NGHỈ VIỆC',
          'ĐÃ SA THẢI',
          'ĐÃ CHẤM DỨT',
        ].includes(empStatusUpper)
      ) {
        if (user.isActive !== false) {
          await prisma.user.update({ where: { id: user.id }, data: { isActive: false } }).catch(() => {});
        }
        return NextResponse.json(
          { error: 'Tài khoản này đã tự động khóa do nhân sự đã nghỉ việc.' },
          { status: 403 }
        );
      }
    }

    if (!user || user.isActive === false || !comparePassword(password, user.passwordHash)) {
      const fail = recordFailedAttempt(ip);
      if (fail.locked) {
        return NextResponse.json(
          {
            error: 'Nhập sai quá số lần quy định. Tạm khóa đăng nhập từ IP này trong 5 phút.',
          },
          { status: 429 }
        );
      }
      return NextResponse.json({ error: 'Tên tài khoản hoặc mật khẩu không chính xác' }, { status: 401 });
    }

    clearFailedAttempts(ip);

    // =========================================================================
    // TÀI KHOẢN QUẢN TRỊ HỆ THỐNG (ADMIN): KHÔNG CẦN XÉT DUYỆT THIẾT BỊ
    // =========================================================================
    if (user.isSystemAdmin) {
      const deviceId = String(device.device_id || '').trim();
      const hwFingerprint = String(device.hw_fingerprint || '').trim();
      const deviceName = String(device.device_name || 'Trình duyệt Quản trị').trim().slice(0, 250);
      const cookieStore = await cookies();
      const incomingBindCookie = cookieStore.get(COOKIE_DEVICE_BIND)?.value;
      const directLocal = isDirectLocalhost(req);

      const isAlreadyBound2faBrowser =
        Boolean(deviceId && hwFingerprint) &&
        verifyDeviceBindCookie(incomingBindCookie, user.email, deviceId, hwFingerprint);

      if (user.totpEnabled && !isAlreadyBound2faBrowser && !directLocal) {
        const challengeCookie = createSignedPayload({
          userId: user.id,
          email: user.email,
          deviceId: deviceId || `admin_${Date.now()}`,
          hwFingerprint: hwFingerprint || 'admin_hw',
          keyMode: device.key_mode === 'FALLBACK_TOKEN' ? 'FALLBACK_TOKEN' : 'WEBCRYPTO',
          publicKey: String(device.public_key || ''),
          deviceName,
          browserInfo: device.browser_info || null,
          osInfo: device.os_info || null,
          gpuInfo: device.gpu_info || null,
          screenInfo: device.screen_info || null,
          ipAddress: ip,
          exp: Date.now() + 5 * 60 * 1000,
        });

        const res2fa = NextResponse.json({
          status: 'REQUIRE_ADMIN_2FA',
          redirectTo: '/admin/verify-2fa',
          email: user.email,
        });
        res2fa.cookies.set(COOKIE_ADMIN_2FA_CHALLENGE, challengeCookie, {
          httpOnly: true,
          sameSite: 'lax',
          path: '/',
          maxAge: 5 * 60,
        });
        return res2fa;
      }

      const session = await buildApprovedUserSession(
        user.id,
        deviceId || undefined,
        hwFingerprint || undefined,
        null,
        incomingBindCookie
      );
      if (!session) {
        return NextResponse.json({ error: 'Không thể khởi tạo phiên đăng nhập' }, { status: 500 });
      }

      const response = NextResponse.json({
        success: true,
        redirectTo:
          session.firstRole === 'MARKETING' || session.firstRole === 'MARKETING_MANAGER'
            ? '/candidates'
            : '/',
        user: {
          id: user.id,
          email: user.email,
          fullName: user.fullName,
          isSystemAdmin: user.isSystemAdmin,
        },
        activeCompany: session.activeCompany,
      });

      response.cookies.set('token', session.token, {
        httpOnly: true,
        sameSite: 'lax',
        path: '/',
        maxAge: 60 * 60 * 24 * 7,
      });
      if (session.bindCookie) {
        response.cookies.set(COOKIE_DEVICE_BIND, session.bindCookie, {
          httpOnly: true,
          sameSite: 'lax',
          path: '/',
          maxAge: TEN_YEARS_SECONDS,
        });
      }
      response.cookies.delete(COOKIE_ADMIN_2FA_CHALLENGE);
      response.cookies.delete(COOKIE_PENDING_DEVICE);

      writeAuditLog({
        userId: user.id,
        companyId: null,
        action: 'LOGIN',
        module: 'AUTH',
        recordId: user.id,
        details: {
          message: `Quản trị viên đăng nhập hệ thống (${user.email})`,
          email: user.email,
        },
        req,
      });

      return response;
    }

    // =========================================================================
    // TÀI KHOẢN NHÂN VIÊN / NGƯỜI DÙNG: BẮT BUỘC KIỂM TRA & XÉT DUYỆT THIẾT BỊ
    // =========================================================================
    if (device.is_incognito === true) {
      return NextResponse.json(
        {
          error:
            'Hệ thống không cho phép đăng nhập bằng cửa sổ Ẩn danh (Incognito / Private). Vui lòng sử dụng cửa sổ trình duyệt thông thường để cố định định danh thiết bị.',
        },
        { status: 403 }
      );
    }

    const deviceId = String(device.device_id || '').trim();
    const hwFingerprint = String(device.hw_fingerprint || '').trim();
    const keyMode = device.key_mode === 'FALLBACK_TOKEN' ? 'FALLBACK_TOKEN' : 'WEBCRYPTO';
    const publicKey = String(device.public_key || '').trim();
    const signature = String(device.signature || '').trim();
    const timestamp = Number(device.timestamp || 0);
    const deviceName = String(device.device_name || 'Trình duyệt Web').trim().slice(0, 250);
    const browserInfo = String(device.browser_info || '').trim().slice(0, 250) || null;
    const osInfo = String(device.os_info || '').trim().slice(0, 250) || null;
    const gpuInfo = String(device.gpu_info || '').trim().slice(0, 490) || null;
    const screenInfo = String(device.screen_info || '').trim().slice(0, 120) || null;

    if (!deviceId || !hwFingerprint) {
      return NextResponse.json(
        { error: 'Không thể khởi tạo định danh bảo mật thiết bị trên trình duyệt này. Vui lòng tải lại trang và thử lại.' },
        { status: 400 }
      );
    }

    const sigCheckFresh = verifyDeviceSignature({
      username: user.email,
      deviceId,
      hwFingerprint,
      timestamp,
      signature,
      publicKey,
      keyMode,
    });
    if (!sigCheckFresh.ok) {
      return NextResponse.json({ error: sigCheckFresh.error || 'Chữ ký thiết bị không hợp lệ' }, { status: 403 });
    }

    await runDeviceLifecycleSweep(user.id);

    const cookieStore = await cookies();
    const incomingBindCookie = cookieStore.get(COOKIE_DEVICE_BIND)?.value;
    const now = new Date();

    let existingDevice = await prisma.userDevice.findUnique({
      where: {
        username_deviceId: {
          username: user.email,
          deviceId,
        },
      },
    });

    let recoveredViaBindCookie = false;

    // Tự động khôi phục thiết bị đã duyệt trên cùng trình duyệt (VD: Safari ITP xóa IndexedDB làm đổi deviceId,
    // nhưng trình duyệt vẫn giữ Cookie bảo mật HttpOnly 10 năm do Server ký cho đúng tài khoản này).
    if (!existingDevice || existingDevice.deviceStatus !== 'APPROVED') {
      const boundEntry = getDeviceBindEntry(incomingBindCookie, user.email);
      if (boundEntry?.d && boundEntry.d !== deviceId) {
        const boundApprovedDevice = await prisma.userDevice.findUnique({
          where: {
            username_deviceId: {
              username: user.email,
              deviceId: boundEntry.d,
            },
          },
        });

        if (
          boundApprovedDevice &&
          boundApprovedDevice.deviceStatus === 'APPROVED' &&
          (!boundApprovedDevice.expiresAt || boundApprovedDevice.expiresAt > now)
        ) {
          if (existingDevice && existingDevice.id !== boundApprovedDevice.id) {
            await prisma.userDevice.delete({ where: { id: existingDevice.id } }).catch(() => {});
          }
          existingDevice = await prisma.userDevice.update({
            where: { id: boundApprovedDevice.id },
            data: {
              deviceId,
              publicKey,
              keyMode,
              hwFingerprint,
              lastSeenAt: now,
              ipAddress: ip,
              deviceName,
              browserInfo,
              osInfo,
              gpuInfo,
              screenInfo,
            },
          });
          recoveredViaBindCookie = true;
        }
      }
    }

    if (existingDevice && existingDevice.deviceStatus === 'APPROVED') {
      const activeDeviceId = existingDevice.deviceId;
      const hasValidBindCookie =
        recoveredViaBindCookie ||
        verifyDeviceBindCookie(incomingBindCookie, user.email, activeDeviceId);

      let shouldRotatePublicKey = false;
      if (!recoveredViaBindCookie && existingDevice.publicKey) {
        const storedSigOk = verifyDeviceSignature({
          username: user.email,
          deviceId: activeDeviceId,
          hwFingerprint,
          timestamp,
          signature,
          publicKey: existingDevice.publicKey,
          keyMode: existingDevice.keyMode || keyMode,
        });
        if (!storedSigOk.ok) {
          if (hasValidBindCookie) {
            // Khóa IndexedDB vừa được khởi tạo lại trên đúng trình duyệt có HttpOnly Cookie đã duyệt
            shouldRotatePublicKey = true;
          } else {
            return NextResponse.json(
              { error: 'Khóa bảo mật trình duyệt không khớp với thiết bị đã đăng ký.' },
              { status: 403 }
            );
          }
        }
      }

      if (
        existingDevice.hwFingerprint !== hwFingerprint &&
        existingDevice.keyMode === 'FALLBACK_TOKEN' &&
        !hasValidBindCookie
      ) {
        await prisma.userDevice.update({
          where: { id: existingDevice.id },
          data: {
            deviceStatus: 'REVOKED',
            revokeReason: 'Phát hiện thay đổi phần cứng bất thường (Anti-Clone)',
          },
        });
        invalidateDeviceSessionCache(user.id);
        return NextResponse.json(
          {
            error:
              'Phát hiện thông số phần cứng không khớp với thiết bị gốc đã phê duyệt. Thiết bị đã bị khóa tự động để bảo mật.',
          },
          { status: 403 }
        );
      }

      if (!recoveredViaBindCookie) {
        await prisma.userDevice.update({
          where: { id: existingDevice.id },
          data: {
            lastSeenAt: now,
            ipAddress: ip,
            hwFingerprint,
            deviceName,
            browserInfo,
            osInfo,
            gpuInfo,
            screenInfo,
            ...(shouldRotatePublicKey ? { publicKey, keyMode } : {}),
          },
        });
      }
      invalidateDeviceSessionCache(user.id);

      const session = await buildApprovedUserSession(
        user.id,
        activeDeviceId,
        hwFingerprint,
        null,
        incomingBindCookie
      );
      if (!session) {
        return NextResponse.json({ error: 'Tài khoản không khả dụng' }, { status: 403 });
      }

      const response = NextResponse.json({
        success: true,
        redirectTo:
          session.firstRole === 'MARKETING' || session.firstRole === 'MARKETING_MANAGER'
            ? '/candidates'
            : '/',
        user: {
          id: user.id,
          email: user.email,
          fullName: user.fullName,
          isSystemAdmin: user.isSystemAdmin,
        },
        activeCompany: session.activeCompany,
      });

      response.cookies.set('token', session.token, {
        httpOnly: true,
        sameSite: 'lax',
        path: '/',
        maxAge: 60 * 60 * 24 * 7,
      });
      if (session.bindCookie) {
        response.cookies.set(COOKIE_DEVICE_BIND, session.bindCookie, {
          httpOnly: true,
          sameSite: 'lax',
          path: '/',
          maxAge: TEN_YEARS_SECONDS,
        });
      }
      response.cookies.delete(COOKIE_PENDING_DEVICE);

      writeAuditLog({
        userId: user.id,
        companyId: session.activeCompany?.id || null,
        action: 'LOGIN',
        module: 'AUTH',
        recordId: user.id,
        details: {
          message: `Đăng nhập thành công (${user.email}) trên thiết bị đã duyệt [${existingDevice.verifyCode}]`,
          email: user.email,
          fullName: user.fullName,
          role: session.firstRole,
          deviceId,
          verifyCode: existingDevice.verifyCode,
        },
        req,
      });

      return response;
    }

    const verifyCode = existingDevice?.verifyCode || generateVerifyCode(user.email, deviceId);
    const pendingDevice = await prisma.userDevice.upsert({
      where: {
        username_deviceId: {
          username: user.email,
          deviceId,
        },
      },
      update: {
        userId: user.id,
        verifyCode,
        deviceName,
        browserInfo,
        osInfo,
        gpuInfo,
        screenInfo,
        hwFingerprint,
        publicKey,
        keyMode,
        ipAddress: ip,
        deviceStatus: 'PENDING',
        lastSeenAt: now,
        expiresAt: null,
        revokeReason: null,
      },
      create: {
        userId: user.id,
        username: user.email,
        deviceId,
        verifyCode,
        deviceName,
        browserInfo,
        osInfo,
        gpuInfo,
        screenInfo,
        hwFingerprint,
        publicKey,
        keyMode,
        ipAddress: ip,
        deviceStatus: 'PENDING',
        createdAt: now,
        lastSeenAt: now,
      },
    });
    invalidateDeviceSessionCache(user.id);

    const pendingCookie = createSignedPayload({
      userId: user.id,
      email: user.email,
      fullName: user.fullName,
      deviceId: pendingDevice.deviceId,
      verifyCode: pendingDevice.verifyCode,
      exp: Date.now() + 24 * 60 * 60 * 1000,
    });

    const pendingRes = NextResponse.json({
      status: 'DEVICE_PENDING',
      redirectTo: '/device-pending',
      verifyCode: pendingDevice.verifyCode,
      username: user.email,
      fullName: user.fullName,
      deviceName: pendingDevice.deviceName,
    });
    pendingRes.cookies.delete('token');
    pendingRes.cookies.set(COOKIE_PENDING_DEVICE, pendingCookie, {
      httpOnly: true,
      sameSite: 'lax',
      path: '/',
      maxAge: 24 * 60 * 60,
    });

    return pendingRes;
  } catch (error: any) {
    return NextResponse.json({ error: error.message || 'Lỗi đăng nhập hệ thống' }, { status: 500 });
  }
}
