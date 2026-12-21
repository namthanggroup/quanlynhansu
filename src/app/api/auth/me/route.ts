import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { verifyToken, parseAllowedBranchIds, isSystemAdminAllScope } from '@/lib/auth';
import { prisma } from '@/lib/prisma';

export async function GET() {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get('token')?.value;

    if (!token) {
      return NextResponse.json({ user: null }, { status: 401 });
    }

    const payload = verifyToken(token);
    if (!payload) {
      return NextResponse.json({ user: null }, { status: 401 });
    }

    const [user, allCompanies, totalCompaniesCount] = await Promise.all([
      prisma.user.findUnique({
        where: { id: payload.userId },
        include: {
          companyRoles: {
            include: {
              company: {
                select: {
                  id: true,
                  code: true,
                  name: true,
                  taxCode: true,
                  phone: true,
                  email: true,
                  branches: {
                    select: { id: true, code: true, name: true },
                    orderBy: { name: 'asc' },
                  },
                },
              },
            },
          },
        },
      }),
      payload.isSystemAdmin ||
      payload.roleInCompany === 'MARKETING' ||
      payload.roleInCompany === 'MARKETING_MANAGER'
        ? prisma.company.findMany({
            select: {
              id: true,
              code: true,
              name: true,
              taxCode: true,
              phone: true,
              email: true,
              branches: {
                select: { id: true, code: true, name: true },
                orderBy: { name: 'asc' },
              },
            },
            orderBy: { name: 'asc' },
          })
        : Promise.resolve(null),
      payload.isSystemAdmin ? Promise.resolve(0) : prisma.company.count(),
    ]);

    if (!user) {
      return NextResponse.json({ user: null }, { status: 401 });
    }

    const marketingRoleObj = !user.isSystemAdmin
      ? user.companyRoles.find((r) => r.role === 'MARKETING_MANAGER') ||
        user.companyRoles.find((r) => r.role === 'MARKETING')
      : null;
    const isMarketingUser = Boolean(marketingRoleObj);

    const fullCompaniesForMarketing =
      isMarketingUser && !allCompanies
        ? await prisma.company.findMany({
            select: {
              id: true,
              code: true,
              name: true,
              taxCode: true,
              phone: true,
              email: true,
              branches: {
                select: { id: true, code: true, name: true },
                orderBy: { name: 'asc' },
              },
            },
            orderBy: { name: 'asc' },
          })
        : allCompanies;

    const canViewAllCompanies = Boolean(
      user.isSystemAdmin ||
        isMarketingUser ||
        (user.companyRoles.some((r) => r.role === 'SUPERVISORY_BOARD') &&
          totalCompaniesCount > 0 &&
          user.companyRoles.length >= totalCompaniesCount)
    );

    const companies =
      user.isSystemAdmin || isMarketingUser
        ? (fullCompaniesForMarketing || []).map((c) => ({
            ...c,
            branches: c.branches || [],
            allowAllBranches: true,
          }))
      : user.companyRoles.map((r) => {
          const allowedBranchIds = parseAllowedBranchIds(r.permissions);
          const allCompanyBranches = r.company.branches || [];
          const branches =
            allowedBranchIds.length > 0
              ? allCompanyBranches.filter((b) => allowedBranchIds.includes(b.id))
              : allCompanyBranches;
          return {
            ...r.company,
            branches,
            allowAllBranches: allowedBranchIds.length === 0 || allowedBranchIds.length > 1,
          };
        });

    const allBranchesAcrossCompanies =
      user.isSystemAdmin || canViewAllCompanies
        ? companies.flatMap((c) =>
            (c.branches || []).map((b: any) => ({
              ...b,
              companyId: c.id,
              companyCode: c.code,
              companyName: c.name,
            }))
          )
        : [];

    const allGroupCompany = {
      id: 'ALL',
      code: 'ALL',
      name: 'TẤT CẢ KHU VỰC — TOÀN TẬP ĐOÀN',
      branches: allBranchesAcrossCompanies,
      allowAllBranches: true,
      isAllCompanies: true,
    };

    const isAllScope =
      (user.isSystemAdmin || canViewAllCompanies) &&
      isSystemAdminAllScope({ ...payload, canViewAllCompanies });
    const activeCompanyId = isAllScope ? 'ALL' : payload.activeCompanyId || companies[0]?.id;
    const activeCompany = isAllScope
      ? allGroupCompany
      : companies.find((c) => c.id === activeCompanyId) ||
        (user.isSystemAdmin || canViewAllCompanies ? allGroupCompany : companies[0]);

    const availableBranches = activeCompany?.branches || [];
    let activeBranch: any = null;
    if (!isAllScope) {
      if (availableBranches.length === 1) {
        activeBranch = availableBranches[0];
      } else if (payload.activeBranchId) {
        activeBranch = availableBranches.find((b: any) => b.id === payload.activeBranchId) || null;
      }
    } else if (payload.explicitCompanyScope && payload.activeBranchId) {
      activeBranch = availableBranches.find((b: any) => b.id === payload.activeBranchId) || null;
    }

    const currentRole = user.isSystemAdmin
      ? 'SYSTEM_ADMIN'
      : marketingRoleObj
      ? marketingRoleObj.role
      : isAllScope && user.companyRoles.some((r) => r.role === 'SUPERVISORY_BOARD')
      ? 'SUPERVISORY_BOARD'
      : user.companyRoles.find((r) => r.companyId === activeCompany?.id)?.role ||
        user.companyRoles[0]?.role ||
        'EMPLOYEE';

    return NextResponse.json({
      user: {
        id: user.id,
        email: user.email,
        fullName: user.fullName,
        isSystemAdmin: user.isSystemAdmin,
        canViewAllCompanies,
        roleInCompany: currentRole,
        canSwitchAccount: Boolean(user.isSystemAdmin || payload.impersonatedByAdminId),
        impersonatorAdmin: payload.impersonatedByAdminId
          ? {
              id: payload.impersonatedByAdminId,
              email: payload.impersonatedByAdminEmail || '',
              fullName: payload.impersonatedByAdminName || 'Quản trị Hệ thống',
            }
          : null,
      },
      companies,
      activeCompany,
      activeBranch,
    });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
