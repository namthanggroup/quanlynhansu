import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { verifyToken } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { getOrSetServerCache } from '@/lib/server-cache';
import { writeAuditLog } from '@/lib/audit-log';

export async function GET(req: Request) {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get('token')?.value;
    const payload = token ? verifyToken(token) : null;

    if (!payload) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const all = searchParams.get('all') === 'true';

    const companies = await getOrSetServerCache(
      JSON.stringify(['companies', payload.isSystemAdmin || all ? 'ALL' : payload.userId]),
      120000,
      async () =>
        payload.isSystemAdmin || all
          ? prisma.company.findMany({ include: { _count: { select: { employees: true } } }, orderBy: { name: 'asc' } })
          : prisma.company.findMany({
              where: { userRoles: { some: { userId: payload.userId } } },
              include: { _count: { select: { employees: true } } },
              orderBy: { name: 'asc' },
            })
    );

    return NextResponse.json(companies);
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get('token')?.value;
    const payload = token ? verifyToken(token) : null;

    if (!payload?.isSystemAdmin) {
      return NextResponse.json({ error: 'Chỉ Quản trị Hệ thống mới có quyền tạo Công ty mới' }, { status: 403 });
    }

    const { code, name, taxCode, address, phone, email } = await req.json();

    if (!code || !name) {
      return NextResponse.json({ error: 'Mã công ty và Tên công ty không được để trống' }, { status: 400 });
    }

    const normalizedName = name
      .trim()
      .replace(/^CN[-_]\s*/i, 'CHI NHÁNH ')
      .toUpperCase();

    const company = await prisma.company.create({
      data: {
        code: code.toUpperCase().trim(),
        name: normalizedName,
        taxCode,
        address,
        phone,
        email,
        codePrefix: code.toUpperCase().trim(),
      },
    });

    writeAuditLog({
      userId: payload.userId,
      companyId: company.id,
      action: 'CREATE',
      module: 'COMPANY',
      recordId: company.id,
      details: {
        message: `Thêm mới công ty: ${company.name} (${company.code})`,
        code: company.code,
        name: company.name,
      },
      req,
    });

    return NextResponse.json(company);
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
