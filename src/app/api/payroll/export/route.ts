import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { verifyToken } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import ExcelJS from 'exceljs';

export async function GET(req: Request) {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get('token')?.value;
    const payload = token ? verifyToken(token) : null;

    const companyId = payload?.activeCompanyId;
    if (!companyId) return NextResponse.json({ error: 'Chưa đăng nhập' }, { status: 401 });

    const { searchParams } = new URL(req.url);
    const periodId = searchParams.get('periodId');

    const period = periodId
      ? await prisma.payrollPeriod.findUnique({ where: { id: periodId } })
      : await prisma.payrollPeriod.findFirst({ where: { companyId }, orderBy: { year: 'desc' } });

    if (!period || period.companyId !== companyId) {
      return NextResponse.json({ error: 'Không tìm thấy kỳ lương' }, { status: 404 });
    }

    const items = await prisma.payrollItem.findMany({
      where: { payrollPeriodId: period.id },
      include: {
        employee: {
          include: { branch: true },
        },
      },
      orderBy: { employee: { employeeCode: 'asc' } },
    });

    const company = await prisma.company.findUnique({ where: { id: companyId } });

    // Build Excel Workbook
    const workbook = new ExcelJS.Workbook();
    const worksheet = workbook.addWorksheet(period.name.replace(/[\/\\?*:[\]]/g, '_'));

    worksheet.columns = [
      { header: 'STT', key: 'stt', width: 6 },
      { header: 'Mã NV', key: 'code', width: 14 },
      { header: 'Họ và tên', key: 'fullName', width: 26 },
      { header: 'Chi nhánh', key: 'branch', width: 22 },
      { header: 'Lương cơ bản (đ)', key: 'baseSalary', width: 18 },
      { header: 'Công chuẩn', key: 'standardDays', width: 12 },
      { header: 'Công thực tế', key: 'actualWorkDays', width: 14 },
      { header: 'Giờ OT', key: 'overtimeHours', width: 10 },
      { header: 'Tiền OT (đ)', key: 'overtimePay', width: 16 },
      { header: 'Lương NET thực nhận (đ)', key: 'netSalary', width: 22 },
      { header: 'Trạng thái', key: 'status', width: 14 },
    ];

    // Style Header Row
    const headerRow = worksheet.getRow(1);
    headerRow.font = { bold: true, color: { argb: 'FFFFFF' }, size: 11 };
    headerRow.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: '1B4D2E' }, // Forest Green
    };
    headerRow.alignment = { vertical: 'middle', horizontal: 'center' };

    items.forEach((item, idx) => {
      const row = worksheet.addRow({
        stt: idx + 1,
        code: item.employee?.employeeCode ? String(item.employee.employeeCode).trim().toUpperCase() : '',
        fullName: item.employee?.fullName ? String(item.employee.fullName).trim().toUpperCase() : '',
        branch: item.employee?.branch?.name || 'Trụ sở chính',
        baseSalary: item.baseSalary,
        standardDays: item.standardDays,
        actualWorkDays: item.actualWorkDays,
        overtimeHours: item.overtimeHours,
        overtimePay: item.overtimePay,
        netSalary: item.netSalary,
        status: period.status === 'LOCKED' ? 'Đã khóa' : 'Dự thảo',
      });

      // Format number columns
      row.getCell('baseSalary').numFmt = '#,##0';
      row.getCell('overtimePay').numFmt = '#,##0';
      row.getCell('netSalary').numFmt = '#,##0';
    });

    const buffer = await workbook.xlsx.writeBuffer();
    const fileName = `BangLuong_${period.month}_${period.year}_${company?.code || 'HRMS'}.xlsx`;

    return new NextResponse(buffer as any, {
      headers: {
        'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'Content-Disposition': `attachment; filename="${fileName}"`,
      },
    });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
