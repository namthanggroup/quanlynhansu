import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { verifyToken, parseAllowedBranchIds, isSystemAdminAllScope } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { getOrSetServerCache } from '@/lib/server-cache';
import { writeAuditLog } from '@/lib/audit-log';

export async function GET(req: Request) {
  try {
    const token = (await cookies()).get('token')?.value;
    const payload = token ? verifyToken(token) : null;
    if (!payload) return NextResponse.json({ error: 'Phiên đăng nhập đã hết hạn' }, { status: 401 });
    const searchParams = new URL(req.url).searchParams;
    const requestedCompanyId = searchParams.get('companyId');
    const explicitAllParam = searchParams.get('all') === 'true';
    const hasGlobalScope = Boolean(payload.isSystemAdmin || payload.canViewAllCompanies);
    const all = explicitAllParam || isSystemAdminAllScope(payload);
    const forTransfer = searchParams.get('forTransfer') === 'true';
    const cacheKey = JSON.stringify([
      'branches',
      payload.userId,
      payload.isSystemAdmin,
      Boolean(payload.canViewAllCompanies),
      payload.activeCompanyId || null,
      payload.activeBranchId || null,
      requestedCompanyId || null,
      all,
      forTransfer,
    ]);
    const branches = await getOrSetServerCache(cacheKey, 120000, async () => {
      const where: any = {};
      if (forTransfer) {
        if (requestedCompanyId && requestedCompanyId !== 'ALL') {
          where.companyId = requestedCompanyId;
        }
      } else if (!hasGlobalScope) {
        if (explicitAllParam && (!requestedCompanyId || requestedCompanyId === 'ALL')) {
          const roles = await prisma.userCompanyRole.findMany({
            where: { userId: payload.userId },
            select: { companyId: true },
          });
          const assignedIds = roles.map((r) => r.companyId);
          where.companyId = { in: assignedIds.length > 0 ? assignedIds : ['__NONE__'] };
        } else {
          const companyIdFilter = requestedCompanyId || payload.activeCompanyId;
          if (companyIdFilter && companyIdFilter !== 'ALL') {
            where.companyId = companyIdFilter;
          }
          if (!all && !requestedCompanyId && payload.activeBranchId) {
            where.id = payload.activeBranchId;
          } else if (companyIdFilter && companyIdFilter !== 'ALL') {
            const assignment = await prisma.userCompanyRole.findFirst({
              where: { userId: payload.userId, companyId: companyIdFilter },
              select: { permissions: true },
            });
            const allowedBranchIds = parseAllowedBranchIds(assignment?.permissions);
            if (allowedBranchIds.length > 0) {
              where.id = { in: allowedBranchIds };
            }
          }
        }
      } else if (!all) {
        const companyIdFilter = requestedCompanyId || payload.activeCompanyId;
        if (companyIdFilter && companyIdFilter !== 'ALL') {
          where.companyId = companyIdFilter;
        }
        if (!requestedCompanyId && payload.activeBranchId) {
          where.id = payload.activeBranchId;
        }
      } else if (requestedCompanyId && requestedCompanyId !== 'ALL') {
        where.companyId = requestedCompanyId;
      }
      return prisma.branch.findMany({ where, include: { company: { select: { id: true, code: true, name: true } }, _count: { select: { employees: true, uniformItems: true, assets: true } } }, orderBy: [{ companyId: 'asc' }, { name: 'asc' }] });
    });
    return NextResponse.json(branches);
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const token = (await cookies()).get('token')?.value;
    const payload = token ? verifyToken(token) : null;
    if (!payload) return NextResponse.json({ error: 'Phiên đăng nhập đã hết hạn' }, { status: 401 });
    if (!payload.isSystemAdmin) {
      return NextResponse.json({ error: 'Chỉ Quản trị hệ thống mới có quyền thêm chi nhánh mới' }, { status: 403 });
    }
    const body = await req.json();
    const companyId = body.companyId || payload.activeCompanyId;
    if (!companyId || !body.code?.trim() || !body.name?.trim()) return NextResponse.json({ error: 'Vui lòng chọn công ty, nhập mã và tên chi nhánh' }, { status: 400 });
    const company = await prisma.company.findUnique({ where: { id: companyId }, select: { id: true } });
    if (!company) return NextResponse.json({ error: 'Công ty không tồn tại' }, { status: 400 });
    if (!body.representativeName?.trim() && (!body.authorizedSignerName?.trim() || !body.authorizationDocument?.trim())) {
      return NextResponse.json({ error: 'Nếu không có người đại diện, bắt buộc nhập người được ủy quyền và số văn bản ủy quyền' }, { status: 400 });
    }
    const branch = await prisma.branch.create({ data: {
      companyId, code: body.code.toUpperCase().trim(), name: body.name.trim(), address: body.address?.trim() || null,
      phone: body.phone?.trim() || null, email: body.email?.trim() || null,
      representativeName: body.representativeName?.trim() || null, representativeTitle: body.representativeTitle?.trim() || null,
      authorizedSignerName: body.authorizedSignerName?.trim() || null, authorizedSignerTitle: body.authorizedSignerTitle?.trim() || null,
      authorizationDocument: body.authorizationDocument?.trim() || null,
    } });
    writeAuditLog({
      userId: payload.userId,
      companyId,
      action: 'CREATE',
      module: 'BRANCH',
      recordId: branch.id,
      details: {
        message: `Thêm chi nhánh mới: ${branch.name} (${branch.code})`,
        code: branch.code,
        name: branch.name,
      },
      req,
    });
    return NextResponse.json(branch);
  } catch (error: any) {
    return NextResponse.json({ error: error.code === 'P2002' ? 'Mã chi nhánh đã tồn tại trong công ty' : error.message }, { status: error.code === 'P2002' ? 409 : 500 });
  }
}
