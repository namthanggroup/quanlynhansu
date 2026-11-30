import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { verifyToken } from '@/lib/auth';
import { prisma } from '@/lib/prisma';

export async function GET(req: Request) {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get('token')?.value;
    const payload = token ? verifyToken(token) : null;

    if (!payload) {
      return NextResponse.json({ error: 'Phiên đăng nhập đã hết hạn' }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const search = searchParams.get('search')?.trim() || '';
    const moduleFilter = searchParams.get('module')?.trim() || '';
    const actionFilter = searchParams.get('action')?.trim() || '';
    const userIdFilter = searchParams.get('userId')?.trim() || '';
    const companyIdFilter = searchParams.get('companyId')?.trim() || '';
    const fromDate = searchParams.get('fromDate')?.trim() || '';
    const toDate = searchParams.get('toDate')?.trim() || '';
    const page = Math.max(1, Number(searchParams.get('page') || 1));
    const limit = Math.min(200, Math.max(10, Number(searchParams.get('limit') || 50)));
    const skip = (page - 1) * limit;

    const where: any = {};

    if (!payload.isSystemAdmin) {
      if (payload.activeCompanyId) {
        where.companyId = payload.activeCompanyId;
      } else {
        where.userId = payload.userId;
      }
    } else if (companyIdFilter && companyIdFilter !== 'ALL') {
      where.companyId = companyIdFilter;
    }

    if (moduleFilter && moduleFilter !== 'ALL') {
      where.module = moduleFilter;
    }

    if (actionFilter && actionFilter !== 'ALL') {
      where.action = actionFilter;
    }

    if (userIdFilter && userIdFilter !== 'ALL') {
      where.userId = userIdFilter;
    }

    if (fromDate || toDate) {
      where.createdAt = {};
      if (fromDate) {
        where.createdAt.gte = new Date(`${fromDate}T00:00:00.000Z`);
      }
      if (toDate) {
        where.createdAt.lte = new Date(`${toDate}T23:59:59.999Z`);
      }
    }

    if (search) {
      where.OR = [
        { detailsJson: { contains: search } },
        { module: { contains: search } },
        { action: { contains: search } },
        { user: { fullName: { contains: search } } },
        { user: { email: { contains: search } } },
      ];
    }

    const [logs, total, users, companies] = await Promise.all([
      prisma.auditLog.findMany({
        where,
        include: {
          user: {
            select: {
              id: true,
              fullName: true,
              email: true,
              isSystemAdmin: true,
            },
          },
          company: {
            select: {
              id: true,
              code: true,
              name: true,
            },
          },
        },
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
      }),
      prisma.auditLog.count({ where }),
      prisma.user.findMany({
        select: { id: true, fullName: true, email: true },
        orderBy: { fullName: 'asc' },
      }),
      prisma.company.findMany({
        select: { id: true, code: true, name: true },
        orderBy: { name: 'asc' },
      }),
    ]);

    const formattedLogs = logs.map((log) => {
      let details: any = null;
      let summary = '';
      if (log.detailsJson) {
        try {
          details = JSON.parse(log.detailsJson);
          summary = details?.message || log.detailsJson;
        } catch {
          summary = log.detailsJson;
        }
      }
      return {
        ...log,
        details,
        summary,
      };
    });

    return NextResponse.json({
      logs: formattedLogs,
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
      users,
      companies,
    });
  } catch (error: any) {
    return NextResponse.json({ error: error.message || 'Lỗi tải nhật ký hệ thống' }, { status: 500 });
  }
}

