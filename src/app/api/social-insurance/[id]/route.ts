import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { verifyToken } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { writeAuditLog } from '@/lib/audit-log';

export async function PUT(req: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get('token')?.value;
    const payload = token ? verifyToken(token) : null;

    if (!payload?.activeCompanyId) {
      return NextResponse.json({ error: 'Phiên đăng nhập không hợp lệ' }, { status: 401 });
    }

    const body = await req.json();
    const { bhxhCode, joinDate, status, decreaseDate, notes } = body;

    const record = await prisma.socialInsurance.findUnique({ where: { id: params.id } });
    if (!record || record.companyId !== payload.activeCompanyId) {
      return NextResponse.json({ error: 'Không tìm thấy hồ sơ BHXH' }, { status: 404 });
    }

    if (status === 'DECREASED' && !decreaseDate?.trim()) {
      return NextResponse.json({ error: 'Vui lòng chọn Ngày báo giảm BHXH' }, { status: 400 });
    }

    const updated = await prisma.$transaction(async (tx) => {
      const rec = await tx.socialInsurance.update({
        where: { id: params.id },
        data: {
          ...(bhxhCode && { bhxhCode: bhxhCode.trim() }),
          ...(joinDate && { joinDate }),
          ...(status && { status }),
          ...(notes !== undefined && { notes: notes?.trim() || null }),
        },
      });

      if (status === 'DECREASED' && decreaseDate?.trim()) {
        const existingLogs = await tx.socialInsuranceLog.findMany({
          where: { socialInsuranceId: params.id },
          orderBy: { createdAt: 'desc' },
        });
        const lastSalary = existingLogs[0]?.appliedSalary || 0;
        const latestDecreaseLog = existingLogs.find((l) => l.type === 'DECREASE');

        if (latestDecreaseLog) {
          await tx.socialInsuranceLog.update({
            where: { id: latestDecreaseLog.id },
            data: { effectiveDate: decreaseDate.trim() },
          });
        } else {
          await tx.socialInsuranceLog.create({
            data: {
              socialInsuranceId: params.id,
              companyId: rec.companyId,
              type: 'DECREASE',
              effectiveDate: decreaseDate.trim(),
              appliedSalary: lastSalary,
              status: 'DONE',
            },
          });
        }
      }

      return rec;
    });

    writeAuditLog({
      userId: payload.userId,
      companyId: payload.activeCompanyId,
      action: 'UPDATE',
      module: 'BHXH',
      recordId: updated.id,
      details: {
        message: `Cập nhật hồ sơ BHXH mã số: ${updated.bhxhCode} (${updated.status === 'DECREASED' ? `Đã báo giảm ngày ${decreaseDate}` : 'Đang tham gia'})`,
        employeeId: updated.employeeId,
        bhxhCode: updated.bhxhCode,
        status: updated.status,
        decreaseDate: status === 'DECREASED' ? decreaseDate : null,
      },
      req,
    });

    return NextResponse.json(updated);
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

export async function DELETE(req: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get('token')?.value;
    const payload = token ? verifyToken(token) : null;

    if (!payload?.activeCompanyId) {
      return NextResponse.json({ error: 'Phiên đăng nhập không hợp lệ' }, { status: 401 });
    }

    const record = await prisma.socialInsurance.findUnique({ where: { id: params.id } });
    if (!record || record.companyId !== payload.activeCompanyId) {
      return NextResponse.json({ error: 'Không tìm thấy hồ sơ BHXH' }, { status: 404 });
    }

    await prisma.socialInsuranceLog.deleteMany({ where: { socialInsuranceId: params.id } });
    await prisma.socialInsurance.delete({ where: { id: params.id } });

    writeAuditLog({
      userId: payload.userId,
      companyId: payload.activeCompanyId,
      action: 'DELETE',
      module: 'BHXH',
      recordId: params.id,
      details: {
        message: `Xóa hồ sơ BHXH mã số: ${record.bhxhCode}`,
        employeeId: record.employeeId,
        bhxhCode: record.bhxhCode,
      },
      req,
    });

    return NextResponse.json({ success: true });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
