import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { verifyToken } from '@/lib/auth';
import { prisma } from '@/lib/prisma';

export async function GET() {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get('token')?.value;
    const payload = token ? verifyToken(token) : null;

    const companyId = payload?.activeCompanyId;
    if (!companyId) return NextResponse.json([]);

    const leaves = await prisma.leaveRequest.findMany({
      where: { companyId },
      include: { employee: true },
      orderBy: { createdAt: 'desc' },
    });

    return NextResponse.json(leaves);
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
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const companyId = payload.activeCompanyId;
    const { employeeId, leaveTypeId, startDate, endDate, totalDays, reason, session } = await req.json();

    if (!employeeId || !startDate || !endDate) {
      return NextResponse.json({ error: 'Vui lòng chọn nhân viên và thời gian nghỉ phép' }, { status: 400 });
    }

    // Tự động tìm loại nghỉ phép mặc định nếu không truyền
    let finalLeaveTypeId = leaveTypeId;
    if (!finalLeaveTypeId) {
      const defaultCatalog = await prisma.catalog.findFirst({
        where: {
          type: 'LEAVE_TYPE',
          status: 'ACTIVE',
          OR: [{ companyId }, { companyId: null }],
        },
        orderBy: { sortOrder: 'asc' },
      });
      finalLeaveTypeId = defaultCatalog ? defaultCatalog.id : 'ANNUAL';
    }

    // Tính toán số ngày nghỉ và buổi nghỉ
    let calculatedDays = 1.0;
    let sessionTag = '';
    if (session === 'MORNING') {
      calculatedDays = 0.5;
      sessionTag = '[Nửa ngày - Buổi sáng] ';
    } else if (session === 'AFTERNOON') {
      calculatedDays = 0.5;
      sessionTag = '[Nửa ngày - Buổi chiều] ';
    } else if (totalDays !== undefined && totalDays !== null && !isNaN(Number(totalDays))) {
      calculatedDays = Number(totalDays);
    } else {
      const start = new Date(startDate);
      const end = new Date(endDate);
      const diffTime = end.getTime() - start.getTime();
      const diffDays = Math.round(diffTime / (1000 * 60 * 60 * 24)) + 1;
      calculatedDays = Math.max(1, diffDays);
    }

    const cleanReason = reason ? `${sessionTag}${reason.trim()}` : (sessionTag ? `${sessionTag}Nghỉ việc cá nhân` : 'Nghỉ việc cá nhân');

    const leave = await prisma.leaveRequest.create({
      data: {
        companyId,
        employeeId,
        leaveTypeId: finalLeaveTypeId,
        startDate,
        endDate: session === 'MORNING' || session === 'AFTERNOON' ? startDate : endDate,
        totalDays: calculatedDays,
        reason: cleanReason,
        approvalStatus: 'PENDING',
      },
      include: {
        employee: true,
      },
    });

    return NextResponse.json(leave);
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
