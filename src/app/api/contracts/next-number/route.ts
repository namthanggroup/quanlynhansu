import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { verifyToken } from '@/lib/auth';
import { prisma } from '@/lib/prisma';

export async function getNextContractNumber(
  companyId: string,
  contractTypeId: string,
  startDate?: string
): Promise<string> {
  const [company, contractTypeCatalog] = await Promise.all([
    prisma.company.findUnique({ where: { id: companyId }, select: { code: true } }),
    prisma.catalog.findUnique({ where: { id: contractTypeId }, select: { code: true } }),
  ]);

  if (!company || !contractTypeCatalog) {
    throw new Error('Không tìm thấy công ty hoặc loại hợp đồng tương ứng');
  }

  const companyCode = company.code.trim();
  const contractTypeCode = contractTypeCatalog.code.trim();

  let targetYear = new Date().getFullYear();
  if (startDate && /^\d{4}/.test(String(startDate).trim())) {
    const parsedYear = parseInt(String(startDate).trim().slice(0, 4), 10);
    if (!isNaN(parsedYear) && parsedYear >= 1990 && parsedYear <= 2100) {
      targetYear = parsedYear;
    }
  }
  const targetYearStr = String(targetYear);

  // Tìm tất cả hợp đồng của công ty và loại hợp đồng này để lấy STT lớn nhất trong năm tương ứng
  const existingContracts = await prisma.contract.findMany({
    where: {
      companyId,
      OR: [
        { typeId: contractTypeId },
        { contractType: contractTypeCode },
        { contractNumber: { contains: `/${targetYearStr}/${contractTypeCode}/` } },
      ],
    },
    select: { contractNumber: true },
  });

  let maxSTT = 0;
  for (const c of existingContracts) {
    // Khớp với số thứ tự ở đầu chuỗi theo quy tắc number/năm/mã hợp đồng/mã công ty (xét theo năm)
    const rawNum = String(c.contractNumber || '').trim();
    const parts = rawNum.split('/');
    if (parts.length >= 2) {
      const numPart = parts[0].trim();
      const yearPart = parts[1].trim();
      if (yearPart === targetYearStr && /^\d+$/.test(numPart)) {
        const num = parseInt(numPart, 10);
        if (!isNaN(num) && num > maxSTT) {
          maxSTT = num;
        }
      }
    }
  }

  // Nếu trong năm chưa có hợp đồng nào (hoặc sang năm mới như 2027) thì reset về 0001
  let nextSTT = maxSTT + 1;

  // Đảm bảo định dạng 4 chữ số (0001, 0002...) và không trùng với số hợp đồng đã có trong công ty
  let candidate = `${String(nextSTT).padStart(4, '0')}/${targetYearStr}/${contractTypeCode}/${companyCode}`;
  while (await prisma.contract.findFirst({ where: { companyId, contractNumber: candidate } })) {
    nextSTT++;
    candidate = `${String(nextSTT).padStart(4, '0')}/${targetYearStr}/${contractTypeCode}/${companyCode}`;
  }

  return candidate;
}

export async function GET(req: Request) {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get('token')?.value;
    const payload = token ? verifyToken(token) : null;

    if (!payload) {
      return NextResponse.json({ error: 'Phiên đăng nhập đã hết hạn' }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const contractTypeId = searchParams.get('contractTypeId');
    const startDate = searchParams.get('startDate') || undefined;
    const employeeId = searchParams.get('employeeId') || undefined;
    const queryCompanyId = searchParams.get('companyId') || undefined;

    if (!contractTypeId) {
      return NextResponse.json({ error: 'Vui lòng cung cấp mã loại hợp đồng (contractTypeId)' }, { status: 400 });
    }

    let companyId: string | undefined;
    if (employeeId) {
      const emp = await prisma.employee.findUnique({ where: { id: employeeId }, select: { companyId: true } });
      if (emp?.companyId) companyId = emp.companyId;
    }
    if (!companyId && queryCompanyId && queryCompanyId !== 'ALL') {
      companyId = queryCompanyId;
    }
    if (!companyId && payload.activeCompanyId && payload.activeCompanyId !== 'ALL') {
      companyId = payload.activeCompanyId;
    }
    if (!companyId) {
      companyId = (await prisma.company.findFirst({ orderBy: { createdAt: 'asc' }, select: { id: true } }))?.id;
    }

    if (!companyId) {
      return NextResponse.json({ error: 'Chưa chọn công ty' }, { status: 400 });
    }

    const contractNumber = await getNextContractNumber(companyId, contractTypeId, startDate);
    return NextResponse.json({ contractNumber });
  } catch (error: any) {
    return NextResponse.json({ error: error.message || 'Không thể sinh số hợp đồng' }, { status: 500 });
  }
}
