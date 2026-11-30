import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { verifyToken } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { writeAuditLog } from '@/lib/audit-log';
import { formatPersonName } from '@/lib/date-format';

export async function PUT(req: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  try {
    const token = (await cookies()).get('token')?.value;
    const payload = token ? verifyToken(token) : null;
    if (!payload?.isSystemAdmin) {
      return NextResponse.json({ error: 'Chỉ Quản trị Hệ thống mới có quyền sửa thông tin công ty' }, { status: 403 });
    }
    const body = await req.json();
    if (!body.code?.trim() || !body.name?.trim()) {
      return NextResponse.json({ error: 'Mã công ty và tên công ty không được để trống' }, { status: 400 });
    }
    const normalizedName = body.name
      .trim()
      .replace(/^CN[-_]\s*/i, 'CHI NHÁNH ')
      .toUpperCase();

    const company = await prisma.company.update({
      where: { id: params.id },
      data: {
        code: body.code.toUpperCase().trim(),
        name: normalizedName,
        taxCode: body.taxCode?.trim() || null,
        address: body.address?.trim() || null,
        phone: body.phone?.trim() || null,
        email: body.email?.trim() || null,
        representativeName: body.representativeName !== undefined ? (formatPersonName(body.representativeName) || null) : undefined,
        codePrefix: body.code.toUpperCase().trim(),
      },
    });

    writeAuditLog({
      userId: payload.userId,
      companyId: company.id,
      action: 'UPDATE',
      module: 'COMPANY',
      recordId: company.id,
      details: {
        message: `Cập nhật thông tin công ty: ${company.name} (${company.code})`,
        code: company.code,
        name: company.name,
      },
      req,
    });

    return NextResponse.json(company);
  } catch (error: any) {
    return NextResponse.json({ error: error.message || 'Không thể cập nhật công ty' }, { status: 500 });
  }
}
