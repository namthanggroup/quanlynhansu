import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { verifyToken } from '@/lib/auth';
import { prisma } from '@/lib/prisma';

export async function GET(req: Request) {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get('token')?.value;
    const payload = token ? verifyToken(token) : null;

    const companyId = payload?.activeCompanyId;
    if (!companyId) return NextResponse.json({ periods: [], currentItems: [] });

    const { searchParams } = new URL(req.url);
    const requestedPeriodId = searchParams.get('periodId');

    const periods = await prisma.payrollPeriod.findMany({
      where: { companyId },
      orderBy: [{ year: 'desc' }, { month: 'desc' }],
    });

    const activePeriod = requestedPeriodId
      ? periods.find((p) => p.id === requestedPeriodId) || periods[0]
      : periods[0];

    const currentItems = activePeriod
      ? await prisma.payrollItem.findMany({
          where: { payrollPeriodId: activePeriod.id },
          include: {
            employee: {
              include: {
                branch: true,
              },
            },
          },
          orderBy: { employee: { employeeCode: 'asc' } },
        })
      : [];

    return NextResponse.json({ periods, activePeriod, currentItems });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get('token')?.value;
    const payload = token ? verifyToken(token) : null;

    if (!payload?.activeCompanyId) {
      return NextResponse.json({ error: 'Chưa đăng nhập' }, { status: 401 });
    }

    const companyId = payload.activeCompanyId;
    const { month, year } = await req.json();

    const m = parseInt(month || new Date().getMonth() + 1);
    const y = parseInt(year || new Date().getFullYear());

    // 1. Find or create payroll period
    let period = await prisma.payrollPeriod.findUnique({
      where: {
        companyId_month_year: {
          companyId,
          month: m,
          year: y,
        },
      },
    });

    if (period && period.status === 'LOCKED') {
      return NextResponse.json(
        { error: `Kỳ lương tháng ${m}/${y} đã bị khóa, không thể tính lại.` },
        { status: 400 }
      );
    }

    if (!period) {
      period = await prisma.payrollPeriod.create({
        data: {
          companyId,
          month: m,
          year: y,
          name: `Bảng lương tháng ${m.toString().padStart(2, '0')}/${y}`,
          status: 'DRAFT',
        },
      });
    }

    // 2. Fetch active employees of this company
    const employees = await prisma.employee.findMany({
      where: {
        companyId,
        status: { in: ['PROBATION', 'LABOR', 'BUSINESS_COOPERATION', 'NO_CONTRACT'] },
      },
      include: {
        contracts: {
          where: { status: 'ACTIVE' },
          orderBy: { startDate: 'desc' },
          take: 1,
        },
        socialInsurance: true,
      },
    });

    // 3. For each employee, calculate payroll item
    const monthPrefix = `${y}-${m.toString().padStart(2, '0')}`;
    const standardDays = 26.0;

    for (const emp of employees) {
      const activeContract = emp.contracts[0];
      const baseSalary = activeContract?.baseSalary || 5000000;
      const allowance = activeContract?.allowance || 0;

      // Query attendances for the month
      const attendances = await prisma.attendance.findMany({
        where: {
          companyId,
          employeeId: emp.id,
          workDate: { startsWith: monthPrefix },
        },
      });

      let actualWorkDays = 0;
      let overtimeHours = 0;

      if (attendances.length > 0) {
        actualWorkDays = attendances.reduce((acc, curr) => acc + (curr.workDays || 1), 0);
        overtimeHours = attendances.reduce((acc, curr) => acc + (curr.overtimeHours || 0), 0);
      } else {
        // Fallback default full standard days if no electronic attendances logged
        actualWorkDays = standardDays;
      }

      // Overtime Pay formula: (baseSalary / 26 / 8) * 1.5 * overtimeHours
      const hourlyRate = baseSalary / standardDays / 8;
      const overtimePay = Math.round(hourlyRate * 1.5 * overtimeHours);

      // Social Insurance deduction (10.5% if participating)
      const hasBHXH = emp.socialInsurance?.status === 'ACTIVE';
      const bhxhDeduction = hasBHXH ? Math.round(baseSalary * 0.105) : 0;

      // Net Salary formula: (baseSalary / standardDays * actualWorkDays) + allowance + overtimePay - bhxhDeduction
      const salaryByWorkDays = Math.round((baseSalary / standardDays) * actualWorkDays);
      const netSalary = Math.max(0, salaryByWorkDays + allowance + overtimePay - bhxhDeduction);

      const allowancesJson = JSON.stringify([{ name: 'Phụ cấp hợp đồng', amount: allowance }]);
      const deductionsJson = JSON.stringify([{ name: 'Trừ BHXH (10.5%)', amount: bhxhDeduction }]);

      await prisma.payrollItem.upsert({
        where: {
          payrollPeriodId_employeeId: {
            payrollPeriodId: period.id,
            employeeId: emp.id,
          },
        },
        create: {
          payrollPeriodId: period.id,
          companyId,
          employeeId: emp.id,
          baseSalary,
          standardDays,
          actualWorkDays,
          overtimeHours,
          overtimePay,
          allowancesJson,
          deductionsJson,
          netSalary,
          status: 'DRAFT',
        },
        update: {
          baseSalary,
          standardDays,
          actualWorkDays,
          overtimeHours,
          overtimePay,
          allowancesJson,
          deductionsJson,
          netSalary,
        },
      });
    }

    return NextResponse.json({
      message: `Đã tính toán bảng lương tháng ${m}/${y} thành công cho ${employees.length} nhân viên`,
      periodId: period.id,
    });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

export async function PATCH(req: Request) {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get('token')?.value;
    const payload = token ? verifyToken(token) : null;

    if (!payload?.activeCompanyId) {
      return NextResponse.json({ error: 'Chưa đăng nhập' }, { status: 401 });
    }

    const { periodId, lock } = await req.json();
    if (!periodId) {
      return NextResponse.json({ error: 'Thiếu mã kỳ lương' }, { status: 400 });
    }

    const period = await prisma.payrollPeriod.findUnique({ where: { id: periodId } });
    if (!period || period.companyId !== payload.activeCompanyId) {
      return NextResponse.json({ error: 'Không tìm thấy kỳ lương' }, { status: 404 });
    }

    const updated = await prisma.payrollPeriod.update({
      where: { id: periodId },
      data: {
        status: lock ? 'LOCKED' : 'APPROVED',
        lockedAt: lock ? new Date() : null,
        lockedBy: lock ? payload.userId : null,
      },
    });

    return NextResponse.json(updated);
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
