import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { verifyToken, getEffectiveBranchFilter, isSystemAdminAllScope } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { getOrSetServerCache } from '@/lib/server-cache';
import { writeAuditLog } from '@/lib/audit-log';

export async function GET(req: Request) {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get('token')?.value;
    const payload = token ? verifyToken(token) : null;

    if (!payload) return NextResponse.json({ records: [], employees: [] });
    const isAllCompanies = isSystemAdminAllScope(payload);
    const companyId = isAllCompanies ? 'ALL' : payload?.activeCompanyId;
    if (!companyId) return NextResponse.json({ records: [], employees: [] });
    const branchFilter = isAllCompanies ? null : await getEffectiveBranchFilter(prisma, payload, companyId);

    const data = await getOrSetServerCache(
      JSON.stringify(['social-insurance', companyId, branchFilter || null]),
      60000,
      async () => {
        const [rawRecords, rawLogs, rawEmployees] = await Promise.all([
          prisma.socialInsurance.findMany({
            where: isAllCompanies ? {} : { companyId },
            orderBy: { createdAt: 'desc' },
          }),
          prisma.socialInsuranceLog.findMany({
            where: isAllCompanies ? {} : { companyId },
            orderBy: { createdAt: 'desc' },
          }),
          prisma.employee.findMany({
            where: isAllCompanies
              ? {}
              : branchFilter
              ? { companyId, branchId: branchFilter }
              : { companyId },
            select: {
              id: true,
              employeeCode: true,
              fullName: true,
              phone: true,
              departmentId: true,
              positionId: true,
            },
            orderBy: { fullName: 'asc' },
          }),
        ]);

        const empMap = new Map(rawEmployees.map((e) => [e.id, e]));
        const siByEmpId = new Map(rawRecords.map((r) => [r.employeeId, { id: r.id }]));
        const logsBySiId = new Map<string, any[]>();
        for (const l of rawLogs) {
          const list = logsBySiId.get(l.socialInsuranceId) || [];
          list.push(l);
          logsBySiId.set(l.socialInsuranceId, list);
        }

        const filteredRawRecords = branchFilter
          ? rawRecords.filter((r) => empMap.has(r.employeeId))
          : rawRecords;

        const records = filteredRawRecords.map((r) => {
          const logs = logsBySiId.get(r.id) || [];
          const decreaseLog = logs.find((l) => l.type === 'DECREASE' || l.type === 'SUSPEND');
          const normalizedStatus = r.status === 'ACTIVE' || r.status === 'HOẠT ĐỘNG' ? 'ACTIVE' : 'DECREASED';
          return {
            ...r,
            status: normalizedStatus,
            decreaseDate: normalizedStatus === 'DECREASED' ? decreaseLog?.effectiveDate || '' : '',
            employee: empMap.get(r.employeeId) || null,
            logs,
          };
        });

        const employees = rawEmployees.map((e) => ({
          id: e.id,
          employeeCode: e.employeeCode,
          fullName: e.fullName,
          socialInsurance: siByEmpId.get(e.id) || null,
        }));

        return { records, employees };
      }
    );

    return NextResponse.json(data);
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get('token')?.value;
    const payload = token ? verifyToken(token) : null;

    if (!payload) {
      return NextResponse.json({ error: 'Phiên đăng nhập không hợp lệ' }, { status: 401 });
    }

    const body = await req.json();
    const { employeeId, bhxhCode, joinDate, status = 'ACTIVE', notes, initialSalary } = body;

    if (!employeeId || !bhxhCode?.trim()) {
      return NextResponse.json({ error: 'Vui lòng chọn nhân viên và nhập Mã số BHXH' }, { status: 400 });
    }

    const emp = await prisma.employee.findUnique({
      where: { id: employeeId },
      select: { id: true, companyId: true },
    });
    if (!emp) {
      return NextResponse.json({ error: 'Nhân viên không tồn tại' }, { status: 400 });
    }
    const companyId: string = emp.companyId || payload.activeCompanyId || '';
    if (!companyId) {
      return NextResponse.json({ error: 'Không xác định được công ty của nhân viên' }, { status: 400 });
    }

    const existing = await prisma.socialInsurance.findUnique({
      where: { employeeId },
    });

    if (existing) {
      return NextResponse.json({ error: 'Nhân viên này đã có mã số BHXH trên hệ thống' }, { status: 400 });
    }

    const record = await prisma.$transaction(async (tx) => {
      const created = await tx.socialInsurance.create({
        data: {
          companyId,
          employeeId,
          bhxhCode: bhxhCode.trim(),
          joinDate: joinDate || new Date().toISOString().slice(0, 10),
          status,
          notes: notes?.trim() || null,
        },
      });

      if (initialSalary && Number(initialSalary) > 0) {
        await tx.socialInsuranceLog.create({
          data: {
            socialInsuranceId: created.id,
            companyId,
            type: 'INCREASE',
            effectiveDate: joinDate || new Date().toISOString().slice(0, 10),
            appliedSalary: Number(initialSalary),
            status: 'DONE',
          },
        });
      }

      return created;
    });

    writeAuditLog({
      userId: payload.userId,
      companyId,
      action: 'CREATE',
      module: 'BHXH',
      recordId: record.id,
      details: {
        message: `Đăng ký mã số BHXH mới: ${record.bhxhCode}`,
        bhxhCode: record.bhxhCode,
        employeeId,
        initialSalary: initialSalary || 0,
      },
      req,
    });

    return NextResponse.json(record);
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
