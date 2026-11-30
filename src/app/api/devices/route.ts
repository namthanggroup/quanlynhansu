import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { verifyToken } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { writeAuditLog } from '@/lib/audit-log';
import {
  getEightHoursFromNow,
  invalidateDeviceSessionCache,
  runDeviceLifecycleSweep,
} from '@/lib/device-guard';

async function requireSystemAdmin() {
  const token = (await cookies()).get('token')?.value;
  const payload = token ? verifyToken(token) : null;
  return payload?.isSystemAdmin ? payload : null;
}

export async function GET() {
  const payload = await requireSystemAdmin();
  if (!payload) {
    return NextResponse.json({ error: 'Chỉ Quản trị Hệ thống được quản lý thiết bị' }, { status: 403 });
  }

  await runDeviceLifecycleSweep();

  const devices = await prisma.userDevice.findMany({
    include: {
      user: {
        select: {
          id: true,
          email: true,
          fullName: true,
          isSystemAdmin: true,
          isActive: true,
          maxDevices: true,
          companyRoles: {
            include: {
              company: { select: { id: true, name: true, code: true } },
            },
          },
        },
      },
    },
    orderBy: [{ lastSeenAt: 'desc' }, { createdAt: 'desc' }],
  });

  // Count approved permanent devices per user
  const approvedCountByUser = new Map<string, number>();
  const now = new Date();
  for (const d of devices) {
    if (d.deviceStatus === 'APPROVED' && (!d.expiresAt || d.expiresAt > now)) {
      approvedCountByUser.set(d.userId, (approvedCountByUser.get(d.userId) || 0) + 1);
    }
  }

  const formatted = devices.map((d) => {
    const roleObj = d.user?.companyRoles?.[0];
    return {
      id: d.id,
      userId: d.userId,
      username: d.username,
      fullName: d.user?.fullName || d.username,
      isSystemAdmin: Boolean(d.user?.isSystemAdmin),
      userActive: d.user?.isActive !== false,
      maxDevices: d.user?.maxDevices ?? 1,
      approvedCount: approvedCountByUser.get(d.userId) || 0,
      companyName: d.user?.isSystemAdmin ? 'Toàn Tập đoàn' : roleObj?.company?.name || 'Chưa gán',
      role: d.user?.isSystemAdmin ? 'SYSTEM_ADMIN' : roleObj?.role || 'EMPLOYEE',
      deviceId: d.deviceId,
      verifyCode: d.verifyCode,
      deviceName: d.deviceName,
      browserInfo: d.browserInfo,
      osInfo: d.osInfo,
      gpuInfo: d.gpuInfo,
      screenInfo: d.screenInfo,
      hwFingerprint: d.hwFingerprint,
      keyMode: d.keyMode,
      ipAddress: d.ipAddress,
      deviceStatus: d.deviceStatus,
      createdAt: d.createdAt,
      lastSeenAt: d.lastSeenAt,
      approvedAt: d.approvedAt,
      approvedBy: d.approvedBy,
      note: d.note || '',
      expiresAt: d.expiresAt,
      revokeReason: d.revokeReason || '',
    };
  });

  // Strict separation per SKILL.md Section 5.4:
  // 1. Yellow table ONLY shows status === 'PENDING' of non-admin staff
  // 2. Bottom table ONLY shows status !== 'PENDING' (APPROVED & REVOKED)
  const pendingDevices = formatted.filter(
    (d) => d.deviceStatus === 'PENDING' && !d.isSystemAdmin
  );
  const recordedDevices = formatted.filter(
    (d) => d.deviceStatus !== 'PENDING' && !d.isSystemAdmin
  );

  return NextResponse.json({
    pendingDevices,
    recordedDevices,
  });
}

export async function POST(req: Request) {
  const payload = await requireSystemAdmin();
  if (!payload) {
    return NextResponse.json({ error: 'Chỉ Quản trị Hệ thống được phê duyệt thiết bị' }, { status: 403 });
  }

  try {
    const body = await req.json();
    const deviceRecordId = String(body.id || '').trim();
    const action = String(body.action || '').trim().toUpperCase();
    const note = body.note !== undefined ? String(body.note || '').trim().slice(0, 250) : undefined;
    const reason = String(body.reason || '').trim();

    if (!deviceRecordId || !action) {
      return NextResponse.json({ error: 'Thiếu ID thiết bị hoặc hành động xử lý' }, { status: 400 });
    }

    const device = await prisma.userDevice.findUnique({
      where: { id: deviceRecordId },
      include: { user: true },
    });
    if (!device) {
      return NextResponse.json({ error: 'Không tìm thấy bản ghi thiết bị' }, { status: 404 });
    }

    await runDeviceLifecycleSweep(device.userId);
    const now = new Date();

    // Mode 1: Permanent Approve (check maxDevices quota)
    if (action === 'APPROVE') {
      const permanentApprovedCount = await prisma.userDevice.count({
        where: {
          userId: device.userId,
          deviceStatus: 'APPROVED',
          id: { not: device.id },
          OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
        },
      });
      const maxDevices = device.user.maxDevices || 1;
      if (!device.user.isSystemAdmin && permanentApprovedCount >= maxDevices) {
        return NextResponse.json(
          {
            error: `Tài khoản ${device.username} đã đạt tối đa ${maxDevices}/${maxDevices} thiết bị. Vui lòng chọn "Duyệt & Thay máy cũ", "Duyệt 8h" hoặc "Duyệt thêm (+1 hạn mức)".`,
            code: 'QUOTA_EXCEEDED',
          },
          { status: 400 }
        );
      }

      await prisma.userDevice.update({
        where: { id: device.id },
        data: {
          deviceStatus: 'APPROVED',
          approvedAt: now,
          approvedBy: payload.email,
          expiresAt: null,
          revokeReason: null,
          ...(note !== undefined ? { note: note || null } : {}),
        },
      });
      invalidateDeviceSessionCache(device.userId);

      writeAuditLog({
        userId: payload.userId,
        companyId: null,
        action: 'APPROVE',
        module: 'DEVICE_GUARD',
        recordId: device.id,
        details: {
          message: `Phê duyệt thiết bị vĩnh viễn [${device.verifyCode}] cho tài khoản ${device.username}`,
        },
        req,
      });

      return NextResponse.json({ success: true });
    }

    // Mode 2: 8-Hour Shift Temporary Approval (auto-relaxes quota during 8h)
    if (action === 'APPROVE_8H') {
      const expiresAt = getEightHoursFromNow();
      await prisma.userDevice.update({
        where: { id: device.id },
        data: {
          deviceStatus: 'APPROVED',
          approvedAt: now,
          approvedBy: payload.email,
          expiresAt,
          revokeReason: null,
          ...(note !== undefined ? { note: note || 'Ca trực tạm thời (8h)' } : {}),
        },
      });
      invalidateDeviceSessionCache(device.userId);

      writeAuditLog({
        userId: payload.userId,
        companyId: null,
        action: 'APPROVE',
        module: 'DEVICE_GUARD',
        recordId: device.id,
        details: {
          message: `Duyệt ca trực 8 giờ thiết bị [${device.verifyCode}] cho ${device.username} (Hết hạn: ${expiresAt.toISOString()})`,
        },
        req,
      });

      return NextResponse.json({ success: true, expiresAt });
    }

    // Mode 3: Approve & Replace Old Devices
    if (action === 'APPROVE_REPLACE') {
      await prisma.$transaction([
        prisma.userDevice.updateMany({
          where: {
            userId: device.userId,
            id: { not: device.id },
            deviceStatus: 'APPROVED',
          },
          data: {
            deviceStatus: 'REVOKED',
            revokeReason: `Thay thế bởi thiết bị mới [${device.verifyCode}]`,
          },
        }),
        prisma.userDevice.update({
          where: { id: device.id },
          data: {
            deviceStatus: 'APPROVED',
            approvedAt: now,
            approvedBy: payload.email,
            expiresAt: null,
            revokeReason: null,
            ...(note !== undefined ? { note: note || null } : {}),
          },
        }),
      ]);
      invalidateDeviceSessionCache(device.userId);

      writeAuditLog({
        userId: payload.userId,
        companyId: null,
        action: 'APPROVE',
        module: 'DEVICE_GUARD',
        recordId: device.id,
        details: {
          message: `Duyệt & thay thế thiết bị cũ bằng [${device.verifyCode}] cho ${device.username}`,
        },
        req,
      });

      return NextResponse.json({ success: true });
    }

    // Mode 4: Increase Quota (+1 maxDevices) & Approve
    if (action === 'APPROVE_ADD_QUOTA') {
      const currentApproved = await prisma.userDevice.count({
        where: {
          userId: device.userId,
          deviceStatus: 'APPROVED',
          id: { not: device.id },
        },
      });
      const nextQuota = Math.max((device.user.maxDevices || 1) + 1, currentApproved + 1);

      await prisma.$transaction([
        prisma.user.update({
          where: { id: device.userId },
          data: { maxDevices: nextQuota },
        }),
        prisma.userDevice.update({
          where: { id: device.id },
          data: {
            deviceStatus: 'APPROVED',
            approvedAt: now,
            approvedBy: payload.email,
            expiresAt: null,
            revokeReason: null,
            ...(note !== undefined ? { note: note || null } : {}),
          },
        }),
      ]);
      invalidateDeviceSessionCache(device.userId);

      writeAuditLog({
        userId: payload.userId,
        companyId: null,
        action: 'APPROVE',
        module: 'DEVICE_GUARD',
        recordId: device.id,
        details: {
          message: `Tăng hạn mức lên ${nextQuota} máy và phê duyệt thiết bị [${device.verifyCode}] cho ${device.username}`,
        },
        req,
      });

      return NextResponse.json({ success: true, maxDevices: nextQuota });
    }

    // Reject or Instant Revoke
    if (action === 'REVOKE' || action === 'REJECT') {
      const finalReason =
        reason ||
        (action === 'REJECT'
          ? 'Quản trị viên từ chối phê duyệt thiết bị mới'
          : 'Thu hồi quyền truy cập bởi Quản trị viên');
      await prisma.userDevice.update({
        where: { id: device.id },
        data: {
          deviceStatus: 'REVOKED',
          revokeReason: finalReason,
          expiresAt: null,
        },
      });
      invalidateDeviceSessionCache(device.userId);

      writeAuditLog({
        userId: payload.userId,
        companyId: null,
        action: 'UPDATE',
        module: 'DEVICE_GUARD',
        recordId: device.id,
        details: {
          message: `Thu hồi / Từ chối thiết bị [${device.verifyCode}] của ${device.username}: ${finalReason}`,
        },
        req,
      });

      return NextResponse.json({ success: true });
    }

    // Rename memorable note
    if (action === 'RENAME') {
      await prisma.userDevice.update({
        where: { id: device.id },
        data: { note: note || null },
      });
      return NextResponse.json({ success: true });
    }

    // Delete revoked record
    if (action === 'DELETE') {
      await prisma.userDevice.delete({ where: { id: device.id } });
      invalidateDeviceSessionCache(device.userId);
      return NextResponse.json({ success: true });
    }

    return NextResponse.json({ error: 'Hành động không được hỗ trợ' }, { status: 400 });
  } catch (error: any) {
    return NextResponse.json({ error: error.message || 'Lỗi xử lý thiết bị' }, { status: 500 });
  }
}
