import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { verifyToken } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { format } from 'date-fns';

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const workDate = searchParams.get('workDate') || format(new Date(), 'yyyy-MM-dd');

    const cookieStore = await cookies();
    const token = cookieStore.get('token')?.value;
    const payload = token ? verifyToken(token) : null;

    const companyId = payload?.activeCompanyId;
    if (!companyId) return NextResponse.json([]);

    const attendances = await prisma.attendance.findMany({
      where: { companyId, workDate },
      include: { employee: true },
      orderBy: { employee: { employeeCode: 'asc' } },
    });

    return NextResponse.json(attendances);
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
    const { employeeId, workDate, checkIn, checkOut, status = 'NORMAL' } = await req.json();

    const attendance = await prisma.attendance.upsert({
      where: {
        companyId_employeeId_workDate: {
          companyId,
          employeeId,
          workDate,
        },
      },
      update: { checkIn, checkOut, status },
      create: {
        companyId,
        employeeId,
        workDate,
        checkIn,
        checkOut,
        status,
      },
    });

    return NextResponse.json(attendance);
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
