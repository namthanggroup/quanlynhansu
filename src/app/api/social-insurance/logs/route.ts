import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { verifyToken } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { writeAuditLog } from '@/lib/audit-log';

export async function POST(req: Request) {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get('token')?.value;
    const payload = token ? verifyToken(token) : null;

    if (!payload?.activeCompanyId) {
      return NextResponse.json({ error: 'Phiên đăng nhập không hợp lệ' }, { status: 401 });
    }

    const companyId = payload.activeCompanyId;
    const body = await req.json();
    const { socialInsuranceId, type, effectiveDate, appliedSalary, status = 'DONE' } = body;

    if (!socialInsuranceId || !type || !effectiveDate || appliedSalary === undefined) {
      return NextResponse.json({ error: 'Vui lòng điền đầy đủ loại biến động, ngày hiệu lực và mức lương đóng BHXH' }, { status: 400 });
    }

    const record = await prisma.socialInsurance.findUnique({ where: { id: socialInsuranceId } });
    if (!record || record.companyId !== companyId) {
      return NextResponse.json({ error: 'Không tìm thấy hồ sơ BHXH' }, { status: 404 });
    }

    const log = await prisma.$transaction(async (tx) => {
      const createdLog = await tx.socialInsuranceLog.create({
        data: {
          socialInsuranceId,
          companyId,
          type,
          effectiveDate,
          appliedSalary: Number(appliedSalary),
          status,
        },
      });

      // Update social insurance main status if type changes status
      if (type === 'DECREASE' || type === 'SUSPEND') {
        await tx.socialInsurance.update({
          where: { id: socialInsuranceId },
          data: { status: type === 'DECREASE' ? 'DECREASED' : 'SUSPENDED' },
        });
      } else if (type === 'INCREASE') {
        await tx.socialInsurance.update({
          where: { id: socialInsuranceId },
          data: { status: 'ACTIVE' },
        });
      }

      return createdLog;
    });

    writeAuditLog({
      userId: payload.userId,
      companyId,
      action: 'CREATE',
      module: 'BHXH',
      recordId: log.id,
      details: {
        message: `Ghi nhận biến động BHXH (${type}) cho sổ ${record.bhxhCode} hiệu lực ${effectiveDate}`,
        employeeId: record.employeeId,
        bhxhCode: record.bhxhCode,
        type,
        effectiveDate,
        appliedSalary: Number(appliedSalary),
      },
      req,
    });

    return NextResponse.json(log);
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
