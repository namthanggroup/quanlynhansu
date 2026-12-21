import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { prisma } from '@/lib/prisma';
import { hashPassword, verifyToken, serializeAllowedBranchIds } from '@/lib/auth';
import { writeAuditLog } from '@/lib/audit-log';
import { formatPersonName } from '@/lib/date-format';
import { invalidateDeviceSessionCache } from '@/lib/device-guard';
import { isEmployeeOffboardedStatus } from '@/lib/user-employee-link';

const allowedRoles = [
  'SYSTEM_ADMIN',
  'SUPERVISORY_BOARD',
  'DIRECTOR',
  'MARKETING_MANAGER',
  'MARKETING',
  'COMPANY_ADMIN',
  'HR',
  'DEPT_MANAGER',
  'ACCOUNTANT',
  'EMPLOYEE',
];

async function requireSystemAdmin() {
  const token = (await cookies()).get('token')?.value;
  const payload = token ? verifyToken(token) : null;
  return payload?.isSystemAdmin ? payload : null;
}

export async function PUT(request: Request, context: { params: Promise<{ id: string }> }) {
  const payload = await requireSystemAdmin();
  if (!payload) return NextResponse.json({ error: 'Chỉ Quản trị Hệ thống được sửa tài khoản' }, { status: 403 });
  const { id } = await context.params;
  try {
    const current = await prisma.user.findUnique({
      where: { id },
      include: {
        employee: { select: { id: true, employeeCode: true, fullName: true, status: true } },
      },
    });
    if (!current) return NextResponse.json({ error: 'Không tìm thấy tài khoản' }, { status: 404 });
    const body = await request.json();
    const email = body.email?.trim().toLowerCase();
    const isTargetSystemAdmin = body.role === 'SYSTEM_ADMIN' || (body.role === undefined && current.isSystemAdmin);
    const isTargetSupervisory = body.role === 'SUPERVISORY_BOARD';
    const isTargetMarketing = body.role === 'MARKETING' || body.role === 'MARKETING_MANAGER';

    const nextLinkedEmployeeId =
      body.linkedEmployeeId !== undefined
        ? String(body.linkedEmployeeId || '').trim() || null
        : current.linkedEmployeeId || current.employee?.id || null;

    const linkedEmp = nextLinkedEmployeeId
      ? await prisma.employee.findUnique({
          where: { id: nextLinkedEmployeeId },
          select: { id: true, employeeCode: true, fullName: true, phone: true, status: true },
        })
      : null;

    if (nextLinkedEmployeeId && !linkedEmp) {
      return NextResponse.json({ error: 'Mã nhân viên đã chọn không tồn tại' }, { status: 400 });
    }

    const resolvedFullName = formatPersonName((body.fullName?.trim() || linkedEmp?.fullName || '').trim());
    if (!email || !resolvedFullName) return NextResponse.json({ error: 'Họ tên và tên tài khoản không được để trống' }, { status: 400 });
    if (!isTargetSystemAdmin && !allowedRoles.includes(body.role)) {
      return NextResponse.json({ error: 'Vui lòng chọn vai trò hợp lệ' }, { status: 400 });
    }
    if (!isTargetSystemAdmin && !isTargetSupervisory && !isTargetMarketing && !body.companyId) {
      return NextResponse.json({ error: 'Vui lòng chọn công ty cho tài khoản' }, { status: 400 });
    }
    if (body.password && body.password.length < 6) return NextResponse.json({ error: 'Mật khẩu mới phải có ít nhất 6 ký tự' }, { status: 400 });

    let permissions: string | null = null;
    let supervisoryCompanyIds: string[] = [];
    let marketingCompanyIds: string[] = [];

    if (isTargetMarketing) {
      const allDbCompanies = await prisma.company.findMany({ select: { id: true } });
      marketingCompanyIds = allDbCompanies.map((c) => c.id);
    } else if (isTargetSupervisory) {
      const allDbCompanies = await prisma.company.findMany({ select: { id: true } });
      if (body.allCompanies === true) {
        supervisoryCompanyIds = allDbCompanies.map((c) => c.id);
      } else {
        const rawIds: string[] = Array.isArray(body.companyIds)
          ? body.companyIds.map((x: any) => String(x || '').trim()).filter(Boolean)
          : body.companyId
          ? [String(body.companyId).trim()]
          : [];
        const validSet = new Set(allDbCompanies.map((c) => c.id));
        supervisoryCompanyIds = Array.from(new Set(rawIds.filter((cid) => validSet.has(cid))));
      }
      if (supervisoryCompanyIds.length === 0) {
        return NextResponse.json(
          { error: 'Vui lòng chọn ít nhất 1 công ty cho tài khoản Ban kiểm soát' },
          { status: 400 }
        );
      }
    } else if (!isTargetSystemAdmin && body.companyId) {
      const company = await prisma.company.findUnique({
        where: { id: body.companyId },
        include: { branches: { select: { id: true } } },
      });
      const validBranchIds = Array.isArray(body.branchIds) && company
        ? body.branchIds.filter((bid: string) => company.branches.some((b) => b.id === bid))
        : [];
      permissions = serializeAllowedBranchIds(validBranchIds);
    }

    const nextMaxDevices =
      body.maxDevices !== undefined
        ? Math.min(20, Math.max(1, Number(body.maxDevices) || 1))
        : current.maxDevices ?? 1;

    const isLinkedOffboarded = Boolean(linkedEmp && isEmployeeOffboardedStatus(linkedEmp.status));
    const nextIsActive = !isTargetSystemAdmin && isLinkedOffboarded ? false : body.isActive !== false;

    await prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id },
        data: {
          email,
          fullName: resolvedFullName,
          phone: body.phone?.trim() || null,
          isActive: nextIsActive,
          isSystemAdmin: isTargetSystemAdmin,
          maxDevices: nextMaxDevices,
          linkedEmployeeId: linkedEmp ? linkedEmp.id : null,
          employeeCode: linkedEmp ? linkedEmp.employeeCode : null,
          ...(body.password ? { passwordHash: hashPassword(body.password) } : {}),
        },
      });
      if (email !== current.email) {
        await tx.userDevice.updateMany({
          where: { userId: id },
          data: { username: email },
        });
      }
      await tx.userCompanyRole.deleteMany({ where: { userId: id } });
      if (isTargetMarketing) {
        for (const cid of marketingCompanyIds) {
          await tx.userCompanyRole.create({
            data: { userId: id, companyId: cid, role: body.role, permissions: null },
          });
        }
      } else if (isTargetSupervisory) {
        for (const cid of supervisoryCompanyIds) {
          await tx.userCompanyRole.create({
            data: { userId: id, companyId: cid, role: 'SUPERVISORY_BOARD', permissions: null },
          });
        }
      } else if (!isTargetSystemAdmin && body.companyId) {
        await tx.userCompanyRole.create({
          data: { userId: id, companyId: body.companyId, role: body.role, permissions },
        });
      }
    });

    invalidateDeviceSessionCache(id);

    writeAuditLog({
      userId: payload.userId,
      companyId: isTargetMarketing
        ? marketingCompanyIds[0] || null
        : isTargetSupervisory
        ? supervisoryCompanyIds[0] || null
        : !isTargetSystemAdmin && body.companyId
        ? body.companyId
        : null,
      action: 'UPDATE',
      module: 'USER',
      recordId: id,
      details: {
        message: `Cập nhật tài khoản: ${resolvedFullName} (${email})${
          linkedEmp ? ` [Mã NV: ${linkedEmp.employeeCode}]` : ''
        } — Vai trò: ${body.role}${
          isTargetMarketing
            ? ' (Toàn Tập đoàn - Chỉ truy cập Ứng cử viên)'
            : isTargetSupervisory
            ? ` (${supervisoryCompanyIds.length} công ty)`
            : ''
        } — Hạn mức: ${nextMaxDevices} thiết bị${
          !nextIsActive && isLinkedOffboarded ? ' — Tự động khóa do nhân viên đã nghỉ việc' : ''
        }`,
        email,
        fullName: resolvedFullName,
        employeeCode: linkedEmp?.employeeCode || null,
        role: body.role,
        maxDevices: nextMaxDevices,
        ...(isTargetSupervisory ? { companyCount: supervisoryCompanyIds.length } : {}),
      },
      req: request,
    });
    return NextResponse.json({ success: true });
  } catch (error: any) {
    return NextResponse.json({ error: error.code === 'P2002' ? 'Tên tài khoản / Email này đã được sử dụng' : error.message }, { status: error.code === 'P2002' ? 409 : 500 });
  }
}

// Admin Quick Password Reset (+ Optional Revoke All Active Devices)
export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const payload = await requireSystemAdmin();
  if (!payload) {
    return NextResponse.json({ error: 'Chỉ Quản trị Hệ thống được đặt lại mật khẩu nhân viên' }, { status: 403 });
  }
  const { id } = await context.params;
  try {
    const target = await prisma.user.findUnique({ where: { id } });
    if (!target) return NextResponse.json({ error: 'Không tìm thấy tài khoản' }, { status: 404 });

    const body = await request.json();
    const newPassword = String(body.newPassword || '');
    const revokeDevices = Boolean(body.revokeDevices);

    if (newPassword.length < 6) {
      return NextResponse.json({ error: 'Mật khẩu mới phải có ít nhất 6 ký tự' }, { status: 400 });
    }

    await prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id },
        data: { passwordHash: hashPassword(newPassword) },
      });
      if (revokeDevices) {
        await tx.userDevice.updateMany({
          where: { userId: id, deviceStatus: 'APPROVED' },
          data: {
            deviceStatus: 'REVOKED',
            revokeReason: 'Thu hồi thiết bị khi Quản trị viên đặt lại mật khẩu',
            expiresAt: null,
          },
        });
      }
    });

    invalidateDeviceSessionCache(id);

    writeAuditLog({
      userId: payload.userId,
      companyId: null,
      action: 'UPDATE',
      module: 'USER',
      recordId: id,
      details: {
        message: `Admin đặt lại mật khẩu cho tài khoản ${target.fullName} (${target.email})${
          revokeDevices ? ' — Đồng thời thu hồi toàn bộ thiết bị đang đăng nhập' : ''
        }`,
        email: target.email,
        revokeDevices,
      },
      req: request,
    });

    return NextResponse.json({ success: true });
  } catch (error: any) {
    return NextResponse.json({ error: error.message || 'Không thể đặt lại mật khẩu' }, { status: 500 });
  }
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  const payload = await requireSystemAdmin();
  if (!payload) return NextResponse.json({ error: 'Chỉ Quản trị Hệ thống được thay đổi tài khoản' }, { status: 403 });
  const { id } = await context.params;
  const { searchParams } = new URL(request.url);
  const isPermanentDelete = searchParams.get('permanent') === 'true';

  if (id === payload.userId) {
    return NextResponse.json(
      { error: isPermanentDelete ? 'Không thể xóa tài khoản đang đăng nhập' : 'Không thể vô hiệu hóa tài khoản đang đăng nhập' },
      { status: 400 }
    );
  }

  const current = await prisma.user.findUnique({
    where: { id },
    include: {
      employee: { select: { id: true, employeeCode: true, fullName: true, status: true } },
    },
  });
  if (!current) return NextResponse.json({ error: 'Không tìm thấy tài khoản' }, { status: 404 });
  if (current.isSystemAdmin) {
    return NextResponse.json(
      { error: isPermanentDelete ? 'Không thể xóa tài khoản Quản trị Hệ thống' : 'Không thể vô hiệu hóa tài khoản Quản trị Hệ thống' },
      { status: 400 }
    );
  }

  if (isPermanentDelete) {
    try {
      await prisma.$transaction(async (tx) => {
        await tx.userDevice.deleteMany({ where: { userId: id } });
        await tx.userCompanyRole.deleteMany({ where: { userId: id } });
        await tx.appNotification.deleteMany({ where: { userId: id } });
        await tx.auditLog.deleteMany({ where: { userId: id } });
        await tx.employee.updateMany({ where: { userId: id }, data: { userId: null } });
        await tx.user.delete({ where: { id } });
      });

      invalidateDeviceSessionCache(id);

      writeAuditLog({
        userId: payload.userId,
        companyId: payload.activeCompanyId,
        action: 'DELETE',
        module: 'USER',
        recordId: id,
        details: {
          message: `Xóa vĩnh viễn tài khoản ${current.fullName} (${current.email})`,
          email: current.email,
          fullName: current.fullName,
        },
        req: request,
      });

      return NextResponse.json({ success: true, deleted: true });
    } catch (error: any) {
      return NextResponse.json({ error: error.message || 'Không thể xóa tài khoản' }, { status: 500 });
    }
  }

  const newStatus = !current.isActive;
  if (newStatus === true) {
    const linkedEmp = current.linkedEmployeeId
      ? await prisma.employee.findUnique({
          where: { id: current.linkedEmployeeId },
          select: { id: true, employeeCode: true, fullName: true, status: true },
        })
      : current.employee;
    if (linkedEmp && isEmployeeOffboardedStatus(linkedEmp.status)) {
      return NextResponse.json(
        {
          error: `Không thể mở khóa tài khoản: Nhân viên [${linkedEmp.employeeCode} - ${linkedEmp.fullName}] đang ở trạng thái Đã nghỉ việc / Sa thải.`,
        },
        { status: 400 }
      );
    }
  }
  const updated = await prisma.user.update({
    where: { id },
    data: { isActive: newStatus },
  });
  invalidateDeviceSessionCache(id);

  writeAuditLog({
    userId: payload.userId,
    companyId: payload.activeCompanyId,
    action: 'UPDATE',
    module: 'USER',
    recordId: id,
    details: {
      message: `${newStatus ? 'Mở khóa' : 'Khóa'} tài khoản ${current.fullName} (${current.email})`,
      email: current.email,
      isActive: newStatus,
    },
    req: request,
  });

  return NextResponse.json({ success: true, isActive: updated.isActive });
}
