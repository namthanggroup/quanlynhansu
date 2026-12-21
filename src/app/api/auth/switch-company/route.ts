import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { verifyToken, generateToken, parseAllowedBranchIds } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { writeAuditLog } from '@/lib/audit-log';

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const companyId = body.companyId;
    const requestedBranchId = body.branchId !== undefined ? (body.branchId ? String(body.branchId).trim() : null) : undefined;
    const cookieStore = await cookies();
    const token = cookieStore.get('token')?.value;

    if (!token) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const payload = verifyToken(token);
    if (!payload) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const [totalCompaniesCount, userRoles] = payload.isSystemAdmin
      ? [0, []]
      : await Promise.all([
          prisma.company.count(),
          prisma.userCompanyRole.findMany({
            where: { userId: payload.userId },
            select: { companyId: true, role: true },
          }),
        ]);

    const marketingRoleObj = !payload.isSystemAdmin
      ? userRoles.find((r) => r.role === 'MARKETING_MANAGER') ||
        userRoles.find((r) => r.role === 'MARKETING')
      : null;
    const isMarketingUser = Boolean(marketingRoleObj);

    const canViewAllCompanies = Boolean(
      payload.isSystemAdmin ||
        isMarketingUser ||
        (userRoles.some((r) => r.role === 'SUPERVISORY_BOARD') &&
          totalCompaniesCount > 0 &&
          userRoles.length >= totalCompaniesCount)
    );

    if ((payload.isSystemAdmin || canViewAllCompanies) && (!companyId || companyId === 'ALL')) {
      const allBranches = await prisma.branch.findMany({
        select: { id: true, code: true, name: true, companyId: true },
        orderBy: { name: 'asc' },
      });

      const resolvedBranch =
        requestedBranchId && requestedBranchId !== 'ALL'
          ? allBranches.find((b) => b.id === requestedBranchId) || null
          : null;

      const newToken = generateToken({
        userId: payload.userId,
        email: payload.email,
        fullName: payload.fullName,
        isSystemAdmin: payload.isSystemAdmin,
        canViewAllCompanies: true,
        activeCompanyId: 'ALL',
        activeBranchId: resolvedBranch ? resolvedBranch.id : null,
        explicitCompanyScope: Boolean(resolvedBranch),
        roleInCompany: payload.isSystemAdmin
          ? 'SYSTEM_ADMIN'
          : marketingRoleObj
          ? marketingRoleObj.role
          : 'SUPERVISORY_BOARD',
        permissions: payload.permissions,
        deviceId: payload.deviceId,
        hwFingerprint: payload.hwFingerprint,
        ...(payload.impersonatedByAdminId
          ? {
              impersonatedByAdminId: payload.impersonatedByAdminId,
              impersonatedByAdminEmail: payload.impersonatedByAdminEmail,
              impersonatedByAdminName: payload.impersonatedByAdminName,
            }
          : {}),
      });

      const response = NextResponse.json({
        success: true,
        activeCompany: {
          id: 'ALL',
          code: 'ALL',
          name: 'TẤT CẢ KHU VỰC — TOÀN TẬP ĐOÀN',
          branches: allBranches,
          allowAllBranches: true,
          isAllCompanies: true,
        },
        activeBranch: resolvedBranch,
      });
      response.cookies.set('token', newToken, {
        httpOnly: true,
        path: '/',
        maxAge: 60 * 60 * 24 * 7,
      });
      return response;
    }

    const [company, assignment] = await Promise.all([
      prisma.company.findUnique({
        where: { id: companyId },
        include: {
          branches: {
            select: { id: true, code: true, name: true },
            orderBy: { name: 'asc' },
          },
        },
      }),
      payload.isSystemAdmin
        ? Promise.resolve(null)
        : prisma.userCompanyRole.findFirst({
            where: { userId: payload.userId, companyId },
          }),
    ]);

    if (!company) {
      return NextResponse.json({ error: 'Công ty không tồn tại' }, { status: 404 });
    }

    if (!payload.isSystemAdmin && !assignment) {
      return NextResponse.json({ error: 'Bạn không được cấp quyền tại công ty này' }, { status: 403 });
    }
    const role = payload.isSystemAdmin ? 'SYSTEM_ADMIN' : assignment!.role;

    const allowedBranchIds = payload.isSystemAdmin ? [] : parseAllowedBranchIds(assignment?.permissions);
    const availableBranches = (company.branches || []).filter(
      (b) => allowedBranchIds.length === 0 || allowedBranchIds.includes(b.id)
    );

    let resolvedBranchId: string | null = null;
    if (availableBranches.length === 1) {
      resolvedBranchId = availableBranches[0].id;
    } else if (requestedBranchId) {
      const targetBranch = availableBranches.find((b) => b.id === requestedBranchId);
      if (!targetBranch) {
        return NextResponse.json({ error: 'Bạn không có quyền truy cập chi nhánh này' }, { status: 403 });
      }
      resolvedBranchId = targetBranch.id;
    } else {
      resolvedBranchId = null;
    }

    const activeBranch = resolvedBranchId
      ? availableBranches.find((b) => b.id === resolvedBranchId) || null
      : null;

    const newToken = generateToken({
      userId: payload.userId,
      email: payload.email,
      fullName: payload.fullName,
      isSystemAdmin: payload.isSystemAdmin,
      ...(canViewAllCompanies ? { canViewAllCompanies: true } : {}),
      activeCompanyId: companyId,
      activeBranchId: resolvedBranchId,
      explicitCompanyScope: true,
      roleInCompany: role,
      permissions: payload.permissions,
      deviceId: payload.deviceId,
      hwFingerprint: payload.hwFingerprint,
      ...(payload.impersonatedByAdminId
        ? {
            impersonatedByAdminId: payload.impersonatedByAdminId,
            impersonatedByAdminEmail: payload.impersonatedByAdminEmail,
            impersonatedByAdminName: payload.impersonatedByAdminName,
          }
        : {}),
    });

    writeAuditLog({
      userId: payload.userId,
      companyId,
      action: 'SWITCH_COMPANY',
      module: 'AUTH',
      recordId: resolvedBranchId || companyId,
      details: {
        message: `Chuyển đơn vị làm việc sang: ${company.name} (${company.code})${
          activeBranch ? ` — Chi nhánh ${activeBranch.name} (${activeBranch.code})` : ' — Tất cả chi nhánh'
        }`,
        companyName: company.name,
        companyCode: company.code,
        branchId: resolvedBranchId,
        branchName: activeBranch?.name || 'Tất cả chi nhánh',
      },
      req,
    });

    const response = NextResponse.json({
      success: true,
      activeCompany: {
        ...company,
        branches: availableBranches,
        allowAllBranches: allowedBranchIds.length === 0 || allowedBranchIds.length > 1,
      },
      activeBranch,
    });
    response.cookies.set('token', newToken, {
      httpOnly: true,
      path: '/',
      maxAge: 60 * 60 * 24 * 7,
    });

    return response;
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
