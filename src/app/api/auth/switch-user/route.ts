import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { prisma } from '@/lib/prisma';
import { verifyToken, parseAllowedBranchIds, type UserSessionPayload } from '@/lib/auth';
import { buildApprovedUserSession } from '@/lib/device-guard';
import { writeAuditLog } from '@/lib/audit-log';

const ROLE_META: Record<
  string,
  { badge: string; subtitle: string; priority: number }
> = {
  SYSTEM_ADMIN: {
    badge: 'Quản trị Hệ thống',
    subtitle: 'Quản trị viên Hệ thống',
    priority: 1,
  },
  SUPERVISORY_BOARD: {
    badge: 'Ban kiểm soát',
    subtitle: 'Ban kiểm soát Tập đoàn',
    priority: 2,
  },
  DIRECTOR: {
    badge: 'Giám đốc',
    subtitle: 'Giám đốc Đơn vị',
    priority: 3,
  },
  COMPANY_ADMIN: {
    badge: 'QT Công ty',
    subtitle: 'Quản trị viên Công ty',
    priority: 4,
  },
  HR: {
    badge: 'Nhân sự',
    subtitle: 'Chuyên viên Nhân sự (HR)',
    priority: 5,
  },
  DEPT_MANAGER: {
    badge: 'QL Phòng',
    subtitle: 'Quản lý Phòng ban',
    priority: 6,
  },
  ACCOUNTANT: {
    badge: 'Kế toán',
    subtitle: 'Kế toán Tiền lương',
    priority: 7,
  },
  MARKETING_MANAGER: {
    badge: 'TP Marketing',
    subtitle: 'Trưởng phòng Marketing',
    priority: 7.5,
  },
  MARKETING: {
    badge: 'Marketing',
    subtitle: 'Chuyên viên Marketing',
    priority: 8,
  },
  EMPLOYEE: {
    badge: 'Nhân viên',
    subtitle: 'Tài khoản Nhân viên',
    priority: 9,
  },
};

async function resolveAuthorizedOriginAdmin(payload: UserSessionPayload | null) {
  if (!payload) return null;
  const adminId = payload.isSystemAdmin ? payload.userId : payload.impersonatedByAdminId;
  if (!adminId) return null;

  const admin = await prisma.user.findUnique({
    where: { id: adminId },
    select: {
      id: true,
      email: true,
      fullName: true,
      isSystemAdmin: true,
      isActive: true,
    },
  });

  if (!admin || admin.isActive === false || !admin.isSystemAdmin) {
    return null;
  }
  return admin;
}

export async function GET() {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get('token')?.value;
    const payload = token ? verifyToken(token) : null;

    const originAdmin = await resolveAuthorizedOriginAdmin(payload);
    if (!payload || !originAdmin) {
      return NextResponse.json(
        { error: 'Chỉ Quản trị Hệ thống mới được sử dụng tính năng chuyển đổi tài khoản.' },
        { status: 403 }
      );
    }

    const [users, totalCompaniesCount] = await Promise.all([
      prisma.user.findMany({
        where: { isActive: { not: false } },
        select: {
          id: true,
          email: true,
          fullName: true,
          phone: true,
          isSystemAdmin: true,
          isActive: true,
          companyRoles: {
            include: {
              company: {
                select: {
                  id: true,
                  code: true,
                  name: true,
                  branches: {
                    select: { id: true, code: true, name: true },
                    orderBy: { name: 'asc' },
                  },
                },
              },
            },
          },
        },
        orderBy: [{ isSystemAdmin: 'desc' }, { fullName: 'asc' }],
      }),
      prisma.company.count(),
    ]);

    const accounts = users
      .map((u) => {
        const roles = u.companyRoles || [];
        const marketingRoleObj = !u.isSystemAdmin
          ? roles.find((r) => r.role === 'MARKETING_MANAGER') ||
            roles.find((r) => r.role === 'MARKETING')
          : null;
        const isMarketing = Boolean(marketingRoleObj);
        const isSupervisory = !u.isSystemAdmin && roles.some((r) => r.role === 'SUPERVISORY_BOARD');

        const roleCode = u.isSystemAdmin
          ? 'SYSTEM_ADMIN'
          : marketingRoleObj
          ? marketingRoleObj.role
          : isSupervisory
          ? 'SUPERVISORY_BOARD'
          : roles[0]?.role || 'EMPLOYEE';

        const meta = ROLE_META[roleCode] || {
          badge: roleCode,
          subtitle: roleCode,
          priority: 10,
        };

        let scopeTag = '[Chưa gán]';
        let scopeSearchExtra = '';

        if (
          u.isSystemAdmin ||
          isMarketing ||
          (isSupervisory && totalCompaniesCount > 0 && roles.length >= totalCompaniesCount)
        ) {
          scopeTag = '[ALL]';
          scopeSearchExtra = 'Toàn Tập đoàn ALL';
        } else if (roles.length > 1) {
          const codes = roles.map((r) => r.company?.code || r.company?.name || '').filter(Boolean);
          scopeTag = `[${codes.join(', ')}]`;
          scopeSearchExtra = roles.map((r) => `${r.company?.code || ''} ${r.company?.name || ''}`).join(' ');
        } else if (roles.length === 1 && roles[0].company) {
          const comp = roles[0].company;
          const allowedBranchIds = parseAllowedBranchIds(roles[0].permissions);
          const allBranches = comp.branches || [];
          const matchedBranches =
            allowedBranchIds.length > 0
              ? allBranches.filter((b) => allowedBranchIds.includes(b.id))
              : [];

          if (matchedBranches.length > 0 && matchedBranches.length < allBranches.length) {
            const branchShort = matchedBranches.map((b) => `CN ${b.name}`).join(', ');
            scopeTag = `[${comp.code} · ${branchShort}]`;
          } else {
            scopeTag = `[${comp.code}]`;
          }
          scopeSearchExtra = `${comp.code} ${comp.name} ${allBranches
            .map((b) => `${b.code} ${b.name}`)
            .join(' ')}`;
        }

        return {
          id: u.id,
          fullName: u.fullName,
          username: u.email,
          isSystemAdmin: Boolean(u.isSystemAdmin),
          roleCode,
          roleBadge: meta.badge,
          roleSubtitle: meta.subtitle,
          priority: meta.priority,
          scopeTag,
          searchText: `${u.fullName} ${u.email} ${meta.badge} ${meta.subtitle} ${scopeTag} ${scopeSearchExtra}`,
          isCurrent: u.id === payload.userId,
          isOriginAdmin: u.id === originAdmin.id,
        };
      })
      .sort((a, b) => {
        if (a.isOriginAdmin !== b.isOriginAdmin) return a.isOriginAdmin ? -1 : 1;
        if (a.isCurrent !== b.isCurrent) return a.isCurrent ? -1 : 1;
        if (a.priority !== b.priority) return a.priority - b.priority;
        return a.fullName.localeCompare(b.fullName, 'vi');
      });

    return NextResponse.json({
      accounts,
      currentUserId: payload.userId,
      originAdmin: {
        id: originAdmin.id,
        email: originAdmin.email,
        fullName: originAdmin.fullName,
      },
      isImpersonating: payload.userId !== originAdmin.id,
    });
  } catch (error: any) {
    return NextResponse.json(
      { error: error.message || 'Không thể tải danh sách tài khoản chuyển đổi' },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get('token')?.value;
    const payload = token ? verifyToken(token) : null;

    const originAdmin = await resolveAuthorizedOriginAdmin(payload);
    if (!payload || !originAdmin) {
      return NextResponse.json(
        { error: 'Chỉ Quản trị Hệ thống mới được sử dụng tính năng chuyển đổi tài khoản.' },
        { status: 403 }
      );
    }

    const body = await req.json().catch(() => ({}));
    const targetUserId = String(body.targetUserId || '').trim();
    if (!targetUserId) {
      return NextResponse.json({ error: 'Vui lòng chọn tài khoản cần chuyển đổi' }, { status: 400 });
    }

    const targetUser = await prisma.user.findUnique({
      where: { id: targetUserId },
      select: {
        id: true,
        email: true,
        fullName: true,
        isActive: true,
        isSystemAdmin: true,
      },
    });

    if (!targetUser) {
      return NextResponse.json({ error: 'Không tìm thấy tài khoản đích' }, { status: 404 });
    }
    if (targetUser.isActive === false) {
      return NextResponse.json(
        { error: 'Tài khoản này đang bị khóa, không thể chuyển đổi vào.' },
        { status: 400 }
      );
    }

    const isReturningToOrigin = targetUser.id === originAdmin.id;
    const impersonator = isReturningToOrigin
      ? null
      : {
          id: originAdmin.id,
          email: originAdmin.email,
          fullName: originAdmin.fullName,
        };

    const session = await buildApprovedUserSession(
      targetUser.id,
      payload.deviceId,
      payload.hwFingerprint,
      impersonator
    );

    if (!session) {
      return NextResponse.json({ error: 'Không thể khởi tạo phiên cho tài khoản này' }, { status: 500 });
    }

    const response = NextResponse.json({
      success: true,
      targetRole: session.firstRole,
      redirectTo:
        session.firstRole === 'MARKETING' || session.firstRole === 'MARKETING_MANAGER'
          ? '/candidates'
          : '/',
      targetUser: {
        id: targetUser.id,
        email: targetUser.email,
        fullName: targetUser.fullName,
        isSystemAdmin: targetUser.isSystemAdmin,
        roleInCompany: session.firstRole,
      },
    });

    response.cookies.set('token', session.token, {
      httpOnly: true,
      sameSite: 'lax',
      path: '/',
      maxAge: 60 * 60 * 24 * 7,
    });

    writeAuditLog({
      userId: originAdmin.id,
      companyId: session.activeCompany?.id !== 'ALL' ? session.activeCompany?.id || null : null,
      action: 'SWITCH_USER',
      module: 'AUTH',
      recordId: targetUser.id,
      details: {
        message: isReturningToOrigin
          ? `Quản trị viên ${originAdmin.fullName} (${originAdmin.email}) quay về tài khoản gốc`
          : `Quản trị viên ${originAdmin.fullName} (${originAdmin.email}) chuyển đổi sang tài khoản ${targetUser.fullName} (${targetUser.email})`,
        adminId: originAdmin.id,
        adminEmail: originAdmin.email,
        targetUserId: targetUser.id,
        targetEmail: targetUser.email,
        targetRole: session.firstRole,
      },
      req,
    });

    return response;
  } catch (error: any) {
    return NextResponse.json(
      { error: error.message || 'Không thể chuyển đổi tài khoản' },
      { status: 500 }
    );
  }
}
