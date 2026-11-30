import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { verifyToken } from '@/lib/auth';
import { prisma } from '@/lib/prisma';

export async function POST(req: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get('token')?.value;
    const payload = token ? verifyToken(token) : null;

    if (!payload?.userId || !payload?.activeCompanyId) {
      return NextResponse.json({ error: 'Phiên đăng nhập không hợp lệ' }, { status: 401 });
    }

    const employee = await prisma.employee.findFirst({
      where: { userId: payload.userId, companyId: payload.activeCompanyId },
    });

    if (!employee) {
      return NextResponse.json({ error: 'Tài khoản của bạn chưa được liên kết với hồ sơ Nhân viên' }, { status: 400 });
    }

    const receipt = await prisma.documentReadReceipt.upsert({
      where: {
        documentId_employeeId: {
          documentId: params.id,
          employeeId: employee.id,
        },
      },
      update: { readAt: new Date() },
      create: {
        documentId: params.id,
        employeeId: employee.id,
      },
    });

    return NextResponse.json(receipt);
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
