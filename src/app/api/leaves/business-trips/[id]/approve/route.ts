import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { verifyToken } from '@/lib/auth';
import { prisma } from '@/lib/prisma';

export async function POST(req: Request, props: { params: Promise<{ id: string }> }) {
  try {
    const params = await props.params;
    const cookieStore = await cookies();
    const token = cookieStore.get('token')?.value;
    const payload = token ? verifyToken(token) : null;

    if (!payload?.activeCompanyId) {
      return NextResponse.json({ error: 'Chưa đăng nhập' }, { status: 401 });
    }

    const { status } = await req.json();
    if (!['APPROVED', 'REJECTED'].includes(status)) {
      return NextResponse.json({ error: 'Trạng thái duyệt không hợp lệ' }, { status: 400 });
    }

    const trip = await prisma.businessTrip.findUnique({
      where: { id: params.id },
    });

    if (!trip || trip.companyId !== payload.activeCompanyId) {
      return NextResponse.json({ error: 'Không tìm thấy đề xuất công tác' }, { status: 404 });
    }

    const updated = await prisma.businessTrip.update({
      where: { id: params.id },
      data: {
        approvalStatus: status,
        approverId: payload.userId,
      },
    });

    return NextResponse.json(updated);
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
