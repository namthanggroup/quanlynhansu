import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';

export async function POST(req: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  try {
    const { status, rejectionReason } = await req.json();

    const updated = await prisma.leaveRequest.update({
      where: { id: params.id },
      data: {
        approvalStatus: status, // APPROVED or REJECTED
        rejectionReason,
      },
    });

    return NextResponse.json(updated);
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
