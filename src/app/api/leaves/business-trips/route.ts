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

    const trips = await prisma.businessTrip.findMany({
      where: { companyId },
      include: { employee: true },
      orderBy: { createdAt: 'desc' },
    });

    return NextResponse.json(trips);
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
    const { employeeId, title, destination, startDate, endDate, purpose, reason, participants, session } = await req.json();

    if (!employeeId || !startDate || !endDate) {
      return NextResponse.json({ error: 'Vui lòng chọn nhân viên và thời gian công tác' }, { status: 400 });
    }

    const mainReason = (reason || purpose || 'Công tác theo kế hoạch').trim();

    let sessionTag = '';
    if (session === 'MORNING') {
      sessionTag = '[Nửa ngày - Buổi sáng] ';
    } else if (session === 'AFTERNOON') {
      sessionTag = '[Nửa ngày - Buổi chiều] ';
    }

    const finalTitle = title?.trim() || `${sessionTag}Công tác: ${mainReason.substring(0, 50)}`;
    const finalDestination = destination?.trim() || 'Theo điều động công việc';
    const finalPurpose = `${sessionTag}${mainReason}`;

    const trip = await prisma.businessTrip.create({
      data: {
        companyId,
        employeeId,
        title: finalTitle.substring(0, 255),
        destination: finalDestination.substring(0, 255),
        startDate,
        endDate: session === 'MORNING' || session === 'AFTERNOON' ? startDate : endDate,
        purpose: finalPurpose,
        participantsJson: participants ? JSON.stringify(participants) : null,
        approvalStatus: 'PENDING',
      },
      include: {
        employee: true,
      },
    });

    return NextResponse.json(trip);
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
