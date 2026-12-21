import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { prisma } from '@/lib/prisma';
import { hashPassword, verifyToken, parseAllowedBranchIds, serializeAllowedBranchIds } from '@/lib/auth';
import { writeAuditLog } from '@/lib/audit-log';
import { formatPersonName } from '@/lib/date-format';
import { isEmployeeOffboardedStatus } from '@/lib/user-employee-link';
import { invalidateDeviceSessionCache } from '@/lib/device-guard';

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

export async function GET(request: Request) {
  const payload = await requireSystemAdmin();
  if (!payload) return NextResponse.json({ error: 'Chỉ Quản trị Hệ thống được quản lý tài khoản' }, { status: 403 });

  const { searchParams } = new URL(request.url);
  if (searchParams.get('mode') === 'employees') {
    const employees = await prisma.employee.findMany({
      select: {
        id: true,
        employeeCode: true,
        fullName: true,
        phone: true,
        staffGroup: true,
        status: true,
        companyId: true,
        branchId: true,
        company: { select: { code: true, name: true } },
        branch: { select: { code: true, name: true } },
      },
    });

    const formatted = employees
      .map((e) => {
        const isOffboarded = isEmployeeOffboardedStatus(e.status);
        const sgUpper = String(e.staffGroup || '').trim().toLocaleUpperCase('vi-VN');
        const isOffice = sgUpper === 'OFFICE' || sgUpper === 'VĂN PHÒNG';
        return {
          id: e.id,
          employeeCode: e.employeeCode,
          fullName: e.fullName,
          phone: e.phone || '',
          staffGroup: e.staffGroup || '',
          status: e.status || '',
          isOffboarded,
          isOffice,
          companyId: e.companyId,
          companyCode: e.company?.code || '',
          companyName: e.company?.name || '',
          branchId: e.branchId || '',
          branchCode: e.branch?.code || '',
          branchName: e.branch?.name || '',
        };
      })
      .sort((a, b) => {
        if (a.isOffboarded !== b.isOffboarded) return a.isOffboarded ? 1 : -1;
        if (a.isOffice !== b.isOffice) return a.isOffice ? -1 : 1;
        return a.employeeCode.localeCompare(b.employeeCode, 'vi');
      });

    return NextResponse.json(formatted);
  }

  const users = await prisma.user.findMany({
    include: {
      companyRoles: {
        include: {
          company: {
            select: {
              id: true,
              code: true,
              name: true,
              branches: { select: { id: true, code: true, name: true }, orderBy: { name: 'asc' } },
            },
          },
        },
      },
      devices: {
        where: { deviceStatus: 'APPROVED' },
        select: { id: true, expiresAt: true },
      },
      employee: {
        select: {
          id: true,
          employeeCode: true,
          fullName: true,
          status: true,
          companyId: true,
          branchId: true,
        },
      },
    },
    orderBy: [{ isSystemAdmin: 'desc' }, { fullName: 'asc' }],
  });

  const linkedIds = Array.from(
    new Set(users.map((u) => u.linkedEmployeeId).filter((v): v is string => Boolean(v)))
  );
  const linkedEmpList =
    linkedIds.length > 0
      ? await prisma.employee.findMany({
          where: { id: { in: linkedIds } },
          select: {
            id: true,
            employeeCode: true,
            fullName: true,
            status: true,
            companyId: true,
            branchId: true,
          },
        })
      : [];
  const linkedEmpMap = new Map(linkedEmpList.map((e) => [e.id, e]));

  const autoLockUserIds: string[] = [];
  for (const u of users) {
    if (u.isSystemAdmin) continue;
    const emp = (u.linkedEmployeeId ? linkedEmpMap.get(u.linkedEmployeeId) : null) || u.employee || null;
    if (emp && isEmployeeOffboardedStatus(emp.status) && u.isActive !== false) {
      autoLockUserIds.push(u.id);
    }
  }
  if (autoLockUserIds.length > 0) {
    await prisma.user.updateMany({
      where: { id: { in: autoLockUserIds } },
      data: { isActive: false },
    });
    for (const uid of autoLockUserIds) {
      invalidateDeviceSessionCache(uid);
    }
  }
  const autoLockedSet = new Set(autoLockUserIds);

  const now = new Date();
  return NextResponse.json(
    users.map(({ passwordHash: _passwordHash, totpSecret: _totpSecret, recoveryCode: _recoveryCode, devices, employee, ...user }) => {
      const emp = (user.linkedEmployeeId ? linkedEmpMap.get(user.linkedEmployeeId) : null) || employee || null;
      const isLinkedOffboarded = Boolean(emp && isEmployeeOffboardedStatus(emp.status));
      const effectiveIsActive = autoLockedSet.has(user.id) ? false : user.isActive !== false;
      return {
        ...user,
        isActive: effectiveIsActive,
        maxDevices: user.maxDevices ?? 1,
        approvedDeviceCount: (devices || []).filter((d) => !d.expiresAt || d.expiresAt > now).length,
        linkedEmployeeId: emp?.id || user.linkedEmployeeId || null,
        employeeCode: emp?.employeeCode || user.employeeCode || null,
        linkedEmployeeName: emp?.fullName || null,
        linkedEmployeeStatus: emp?.status || null,
        isLinkedEmployeeOffboarded: isLinkedOffboarded,
        companyRoles: user.companyRoles.map((r) => ({
          ...r,
          allowedBranchIds: parseAllowedBranchIds(r.permissions),
        })),
      };
    })
  );
}

export async function POST(request: Request) {
  const payload = await requireSystemAdmin();
  if (!payload) return NextResponse.json({ error: 'Chỉ Quản trị Hệ thống được tạo tài khoản' }, { status: 403 });
  try {
    const body = await request.json();
    const email = body.email?.trim().toLowerCase();
    const isTargetSystemAdmin = body.role === 'SYSTEM_ADMIN' || body.isSystemAdmin === true;
    const isTargetSupervisory = body.role === 'SUPERVISORY_BOARD';
    const isTargetMarketing = body.role === 'MARKETING' || body.role === 'MARKETING_MANAGER';

    const rawLinkedEmpId = String(body.linkedEmployeeId || '').trim() || null;
    const linkedEmp = rawLinkedEmpId
      ? await prisma.employee.findUnique({
          where: { id: rawLinkedEmpId },
          select: { id: true, employeeCode: true, fullName: true, phone: true, status: true },
        })
      : null;
    if (rawLinkedEmpId && !linkedEmp) {
      return NextResponse.json({ error: 'Mã nhân viên đã chọn không tồn tại' }, { status: 400 });
    }

    const resolvedFullName = formatPersonName((body.fullName?.trim() || linkedEmp?.fullName || '').trim());
    if (!email || !resolvedFullName || !body.password || !allowedRoles.includes(body.role)) {
      return NextResponse.json({ error: 'Vui lòng nhập đầy đủ họ tên, tên tài khoản, mật khẩu và vai trò' }, { status: 400 });
    }
    if (!isTargetSystemAdmin && !isTargetSupervisory && !isTargetMarketing && !body.companyId) {
      return NextResponse.json({ error: 'Vui lòng chọn công ty cho tài khoản' }, { status: 400 });
    }
    if (body.password.length < 6) return NextResponse.json({ error: 'Mật khẩu phải có ít nhất 6 ký tự' }, { status: 400 });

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
    } else if (!isTargetSystemAdmin) {
      const company = await prisma.company.findUnique({
        where: { id: body.companyId },
        include: { branches: { select: { id: true } } },
      });
      if (!company) return NextResponse.json({ error: 'Công ty không tồn tại' }, { status: 400 });
      const validBranchIds = Array.isArray(body.branchIds)
        ? body.branchIds.filter((bid: string) => company.branches.some((b) => b.id === bid))
        : [];
      permissions = serializeAllowedBranchIds(validBranchIds);
    }

    const maxDevices = Math.min(20, Math.max(1, Number(body.maxDevices) || 1));
    const isLinkedOffboarded = Boolean(linkedEmp && isEmployeeOffboardedStatus(linkedEmp.status));
    const initialIsActive = !isTargetSystemAdmin && isLinkedOffboarded ? false : true;

    const user = await prisma.user.create({
      data: {
        email,
        fullName: resolvedFullName,
        phone: body.phone?.trim() || linkedEmp?.phone || null,
        passwordHash: hashPassword(body.password),
        isActive: initialIsActive,
        isSystemAdmin: isTargetSystemAdmin,
        maxDevices,
        linkedEmployeeId: linkedEmp?.id || null,
        employeeCode: linkedEmp?.employeeCode || null,
        ...(isTargetMarketing
          ? {
              companyRoles: {
                create: marketingCompanyIds.map((cid) => ({
                  companyId: cid,
                  role: body.role,
                  permissions: null,
                })),
              },
            }
          : isTargetSupervisory
          ? {
              companyRoles: {
                create: supervisoryCompanyIds.map((cid) => ({
                  companyId: cid,
                  role: 'SUPERVISORY_BOARD',
                  permissions: null,
                })),
              },
            }
          : !isTargetSystemAdmin && body.companyId
          ? { companyRoles: { create: { companyId: body.companyId, role: body.role, permissions } } }
          : {}),
      },
      include: { companyRoles: { include: { company: true } } },
    });
    const { passwordHash: _passwordHash, totpSecret: _totpSecret, recoveryCode: _recoveryCode, ...safeUser } = user;
    writeAuditLog({
      userId: payload.userId,
      companyId: isTargetMarketing
        ? marketingCompanyIds[0] || null
        : isTargetSupervisory
        ? supervisoryCompanyIds[0] || null
        : body.companyId || null,
      action: 'CREATE',
      module: 'USER',
      recordId: user.id,
      details: {
        message: `Tạo tài khoản mới: ${user.fullName} (${user.email})${
          linkedEmp ? ` [Mã NV: ${linkedEmp.employeeCode}]` : ''
        } - Vai trò: ${body.role}${
          isTargetMarketing
            ? ' (Toàn Tập đoàn - Chỉ truy cập Ứng cử viên)'
            : isTargetSupervisory
            ? ` (${supervisoryCompanyIds.length} công ty)`
            : ''
        }${!initialIsActive ? ' — Tự động khóa do nhân viên đã nghỉ việc' : ''}`,
        email: user.email,
        fullName: user.fullName,
        employeeCode: linkedEmp?.employeeCode || null,
        role: body.role,
        ...(isTargetSupervisory ? { companyCount: supervisoryCompanyIds.length } : {}),
      },
      req: request,
    });
    return NextResponse.json(safeUser, { status: 201 });
  } catch (error: any) {
    return NextResponse.json({ error: error.code === 'P2002' ? 'Tên tài khoản / Email này đã được sử dụng' : error.message }, { status: error.code === 'P2002' ? 409 : 500 });
  }
}
