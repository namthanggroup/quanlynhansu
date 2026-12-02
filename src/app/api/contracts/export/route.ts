import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import {
  verifyToken,
  isDirectorRole,
  isSystemAdminAllScope,
  getEffectiveBranchFilter,
} from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { formatVNDate } from '@/lib/date-format';
import { formatStaffSubGroupLabel, normalizeStaffGroupToCode } from '@/lib/db-value-map';
import {
  getVietnamTodayIso,
  resolveEffectiveContractStatus,
  syncExpiredContracts,
} from '@/lib/contract-expiry';
import ExcelJS from 'exceljs';

async function resolveCompanyId(payload: ReturnType<typeof verifyToken>) {
  if (!payload) return null;
  if (isSystemAdminAllScope(payload)) return 'ALL';
  if (payload.activeCompanyId) return payload.activeCompanyId;
  if (!payload.isSystemAdmin) return null;

  const firstCompany = await prisma.company.findFirst({
    orderBy: { createdAt: 'asc' },
    select: { id: true },
  });
  return firstCompany?.id || null;
}

function cleanTextField(val: unknown): string {
  if (val === null || val === undefined) return '';
  const s = String(val).trim();
  if (!s || s === '—' || s === '-') return '';
  return s;
}

function formatContractTypeLabel(rawType: string | null | undefined, mappedName?: string): string {
  if (mappedName) return mappedName;
  const code = String(rawType || '').trim().toUpperCase();
  if (code === 'PROBATION' || code === 'THỬ VIỆC') return 'Hợp đồng thử việc';
  if (code === 'DEFINITE_TERM' || code === 'INDEFINITE_TERM' || code === 'LAO ĐỘNG' || code === 'LABOR') {
    return 'Hợp đồng lao động';
  }
  if (code === 'HDHTKD' || code === 'BUSINESS_COOPERATION' || code === 'HỢP TÁC KINH DOANH') {
    return 'Hợp đồng hợp tác kinh doanh';
  }
  return cleanTextField(rawType);
}

function formatContractStatusLabel(
  status: string | null | undefined,
  endDate?: string | null,
  todayVN = getVietnamTodayIso()
): string {
  const effective = resolveEffectiveContractStatus(status, endDate, todayVN);
  if (effective === 'ACTIVE' || effective === 'HOẠT ĐỘNG') return 'Còn hiệu lực';
  if (effective === 'EXPIRED' || effective === 'HẾT HẠN') return 'Đã hết hạn';
  return 'Đã chấm dứt';
}

export async function POST(req: Request) {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get('token')?.value;
    const payload = token ? verifyToken(token) : null;

    if (!payload) {
      return NextResponse.json({ error: 'Phiên đăng nhập đã hết hạn' }, { status: 401 });
    }
    if (isDirectorRole(payload)) {
      return NextResponse.json(
        { error: 'Tài khoản Giám đốc / Ban kiểm soát không có quyền xuất dữ liệu hợp đồng' },
        { status: 403 }
      );
    }

    await syncExpiredContracts();
    const todayVN = getVietnamTodayIso();

    const companyId = await resolveCompanyId(payload);
    if (!companyId) {
      return NextResponse.json({ error: 'Vui lòng tạo hoặc chọn công ty trước' }, { status: 400 });
    }

    const body = await req.json().catch(() => ({}));
    const filters = body?.filters || {};
    const contractIds: string[] = Array.isArray(body?.contractIds)
      ? body.contractIds.map((id: any) => String(id || '').trim()).filter(Boolean)
      : [];

    const search = String(filters.search || '').trim();
    const filterStatus = String(filters.status || 'ALL').trim().toUpperCase();
    const filterType = String(filters.typeId || 'ALL').trim();
    const sortBy = String(filters.sortBy || 'createdAt').trim();
    const sortDir: 'asc' | 'desc' = filters.sortDir === 'asc' ? 'asc' : 'desc';

    const isAllCompanies = companyId === 'ALL';
    const branchFilter = isAllCompanies
      ? null
      : await getEffectiveBranchFilter(prisma, payload, companyId);

    const andClauses: any[] = [];
    if (!isAllCompanies) andClauses.push({ companyId });
    if (branchFilter) andClauses.push({ employee: { branchId: branchFilter } });

    if (contractIds.length > 0) {
      andClauses.push({ id: { in: contractIds } });
    } else {
      if (filterStatus === 'ACTIVE') {
        andClauses.push({ status: 'ACTIVE' });
      } else if (filterStatus === 'EXPIRED') {
        andClauses.push({ status: 'EXPIRED' });
      } else if (filterStatus === 'TERMINATED') {
        andClauses.push({ status: 'TERMINATED' });
      } else if (filterStatus === 'INACTIVE') {
        andClauses.push({ status: { not: 'ACTIVE' } });
      }
      if (filterType && filterType !== 'ALL') {
        andClauses.push({
          OR: [{ typeId: filterType }, { contractType: filterType }],
        });
      }
      if (search) {
        andClauses.push({
          OR: [
            { contractNumber: { contains: search } },
            { employee: { fullName: { contains: search } } },
            { employee: { employeeCode: { contains: search } } },
          ],
        });
      }
    }

    const where = andClauses.length > 0 ? { AND: andClauses } : {};

    let orderBy: any = [{ createdAt: 'desc' }];
    switch (sortBy) {
      case 'contractNumber':
        orderBy = [{ contractNumber: sortDir }, { createdAt: 'desc' }];
        break;
      case 'employeeName':
        orderBy = [{ employee: { fullName: sortDir } }, { createdAt: 'desc' }];
        break;
      case 'employeeCode':
        orderBy = [{ employee: { employeeCode: sortDir } }, { createdAt: 'desc' }];
        break;
      case 'contractType':
        orderBy = [{ contractType: sortDir }, { createdAt: 'desc' }];
        break;
      case 'startDate':
        orderBy = [{ startDate: sortDir }, { createdAt: 'desc' }];
        break;
      case 'endDate':
        orderBy = [{ endDate: sortDir }, { createdAt: 'desc' }];
        break;
      case 'baseSalary':
        orderBy = [{ baseSalary: sortDir }, { createdAt: 'desc' }];
        break;
      case 'status':
        orderBy = [{ status: sortDir }, { createdAt: 'desc' }];
        break;
      case 'notes':
        orderBy = [{ notes: sortDir }, { createdAt: 'desc' }];
        break;
      default:
        orderBy = [{ createdAt: sortDir }];
    }

    const [rows, companies, branches, catalogs] = await Promise.all([
      prisma.contract.findMany({
        where,
        include: {
          employee: {
            select: {
              id: true,
              companyId: true,
              employeeCode: true,
              fullName: true,
              phone: true,
              email: true,
              cccdNumber: true,
              staffGroup: true,
              staffSubGroup: true,
              workArea: true,
              branchId: true,
              departmentId: true,
              positionId: true,
              jobTitleId: true,
            },
          },
        },
        orderBy,
      }),
      prisma.company.findMany({
        where: isAllCompanies ? {} : { id: companyId },
        select: { id: true, name: true, code: true },
      }),
      prisma.branch.findMany({
        where: isAllCompanies ? {} : { companyId },
        select: { id: true, name: true, code: true },
      }),
      prisma.catalog.findMany({
        where: isAllCompanies ? {} : { OR: [{ companyId: null }, { companyId }] },
        select: { id: true, name: true, type: true, companyId: true },
      }),
    ]);

    const companyMap = new Map(companies.map((c) => [c.id, c.name]));
    const branchMap = new Map(branches.map((b) => [b.id, b.name]));
    const catMap = new Map(
      catalogs
        .sort((a, b) => Number(a.companyId !== null) - Number(b.companyId !== null))
        .map((c) => [c.id, c.name])
    );

    const workbook = new ExcelJS.Workbook();
    workbook.creator = 'Nam Thắng HR System';
    workbook.created = new Date();

    const sheet = workbook.addWorksheet('Danh sách Hợp đồng', {
      views: [{ state: 'frozen', ySplit: 1 }],
    });

    const columns = [
      { header: 'STT', key: 'stt', width: 7 },
      { header: 'Số hợp đồng', key: 'contractNumber', width: 24 },
      { header: 'Loại hợp đồng', key: 'contractTypeName', width: 28 },
      { header: 'Trạng thái HĐ', key: 'statusText', width: 16 },
      { header: 'Mã NV', key: 'employeeCode', width: 14 },
      { header: 'Họ và tên', key: 'fullName', width: 26 },
      { header: 'Công ty ký kết', key: 'companyName', width: 34 },
      { header: 'Chi nhánh', key: 'branchName', width: 20 },
      { header: 'Khu vực công tác', key: 'workArea', width: 18 },
      { header: 'Khối nhân sự', key: 'staffGroup', width: 15 },
      { header: 'Khối nhân sự chi tiết', key: 'staffSubGroup', width: 24 },
      { header: 'Phòng ban', key: 'departmentName', width: 24 },
      { header: 'Chức vụ', key: 'positionName', width: 18 },
      { header: 'Vị trí công việc', key: 'jobTitleName', width: 22 },
      { header: 'Số điện thoại', key: 'phone', width: 15 },
      { header: 'Số CCCD', key: 'cccdNumber', width: 17 },
      { header: 'Ngày ký HĐ', key: 'signDate', width: 14 },
      { header: 'Ngày bắt đầu', key: 'startDate', width: 14 },
      { header: 'Ngày hết hạn', key: 'endDate', width: 16 },
      { header: 'Lương cơ bản (VNĐ)', key: 'baseSalary', width: 18 },
      { header: 'Lương trách nhiệm (VNĐ)', key: 'responsibilitySalary', width: 20 },
      { header: 'Phụ cấp (VNĐ)', key: 'allowance', width: 16 },
      { header: 'Tổng lương & phụ cấp (VNĐ)', key: 'totalSalary', width: 22 },
      { header: 'Phí quản lý HTKD (VNĐ/ngày)', key: 'managementFee', width: 22 },
      { header: 'Hình thức xe (Loại xe)', key: 'vehicleCategory', width: 24 },
      { header: 'Dòng xe', key: 'vehicleType', width: 18 },
      { header: 'Biển kiểm soát', key: 'licensePlate', width: 16 },
      { header: 'Số khung', key: 'chassisNumber', width: 22 },
      { header: 'Số máy', key: 'engineNumber', width: 20 },
      { header: 'Năm SX', key: 'manufactureYear', width: 11 },
      { header: 'Ghi chú xe', key: 'vehicleNotes', width: 26 },
      { header: 'Ghi chú hợp đồng', key: 'notes', width: 28 },
    ];

    sheet.columns = columns;

    const headerRow = sheet.getRow(1);
    headerRow.height = 28;
    headerRow.eachCell((cell) => {
      cell.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 11, name: 'Arial' };
      cell.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: 'FF558B2F' },
      };
      cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
      cell.border = {
        top: { style: 'thin', color: { argb: 'FF33691E' } },
        left: { style: 'thin', color: { argb: 'FF33691E' } },
        bottom: { style: 'thin', color: { argb: 'FF33691E' } },
        right: { style: 'thin', color: { argb: 'FF33691E' } },
      };
    });

    const centeredKeys = new Set([
      'stt',
      'statusText',
      'employeeCode',
      'staffGroup',
      'phone',
      'cccdNumber',
      'signDate',
      'startDate',
      'endDate',
      'licensePlate',
      'manufactureYear',
    ]);
    const moneyKeys = new Set([
      'baseSalary',
      'responsibilitySalary',
      'allowance',
      'totalSalary',
      'managementFee',
    ]);

    const centeredColNumbers = new Set<number>();
    const moneyColNumbers = new Set<number>();
    columns.forEach((col, idx) => {
      if (centeredKeys.has(col.key)) centeredColNumbers.add(idx + 1);
      if (moneyKeys.has(col.key)) moneyColNumbers.add(idx + 1);
    });

    rows.forEach((c, idx) => {
      const emp = c.employee;
      const normalizedStaffGroup = emp
        ? normalizeStaffGroupToCode(emp.staffGroup, emp.employeeCode)
        : '';
      const staffGroupLabel =
        normalizedStaffGroup === 'OFFICE'
          ? 'Văn phòng'
          : normalizedStaffGroup === 'DRIVER'
          ? 'Lái xe'
          : cleanTextField(emp?.staffGroup);

      const baseSalaryNum = Math.round(Number(c.baseSalary) || 0);
      const responsibilitySalaryNum = Math.round(Number(c.responsibilitySalary) || 0);
      const allowanceNum = Math.round(Number(c.allowance) || 0);
      const totalSalaryNum = baseSalaryNum + responsibilitySalaryNum + allowanceNum;
      const managementFeeNum = Math.round(Number(c.managementFee) || 0);

      const mappedTypeName = c.typeId ? catMap.get(c.typeId) : undefined;
      const contractTypeName = formatContractTypeLabel(c.contractType, mappedTypeName);

      const row = sheet.addRow({
        stt: idx + 1,
        contractNumber: cleanTextField(c.contractNumber),
        contractTypeName,
        statusText: formatContractStatusLabel(c.status, c.endDate, todayVN),
        employeeCode: cleanTextField(emp?.employeeCode).toUpperCase(),
        fullName: cleanTextField(emp?.fullName).toLocaleUpperCase('vi-VN'),
        companyName: companyMap.get(c.companyId) || (emp?.companyId ? companyMap.get(emp.companyId) || '' : ''),
        branchName: emp?.branchId ? branchMap.get(emp.branchId) || '' : '',
        workArea: cleanTextField(emp?.workArea),
        staffGroup: staffGroupLabel,
        staffSubGroup: emp?.staffSubGroup ? formatStaffSubGroupLabel(emp.staffSubGroup) : '',
        departmentName: emp?.departmentId ? catMap.get(emp.departmentId) || '' : '',
        positionName: emp?.positionId ? catMap.get(emp.positionId) || '' : '',
        jobTitleName: emp?.jobTitleId ? catMap.get(emp.jobTitleId) || '' : '',
        phone: cleanTextField(emp?.phone),
        cccdNumber: cleanTextField(emp?.cccdNumber),
        signDate: formatVNDate(c.signDate, ''),
        startDate: formatVNDate(c.startDate, ''),
        endDate: c.endDate ? formatVNDate(c.endDate, '') : 'Không thời hạn',
        baseSalary: baseSalaryNum,
        responsibilitySalary: responsibilitySalaryNum,
        allowance: allowanceNum,
        totalSalary: totalSalaryNum,
        managementFee: managementFeeNum,
        vehicleCategory: cleanTextField(c.vehicleCategory),
        vehicleType: cleanTextField(c.vehicleType),
        licensePlate: cleanTextField(c.licensePlate),
        chassisNumber: cleanTextField(c.chassisNumber),
        engineNumber: cleanTextField(c.engineNumber),
        manufactureYear: cleanTextField(c.manufactureYear),
        vehicleNotes: cleanTextField(c.vehicleNotes),
        notes: cleanTextField(c.notes),
      });

      row.height = 20;
      row.eachCell({ includeEmpty: true }, (cell, colNumber) => {
        cell.font = { size: 10, name: 'Arial' };
        if (moneyColNumbers.has(colNumber)) {
          cell.numFmt = '#,##0';
          cell.alignment = { vertical: 'middle', horizontal: 'right' };
        } else {
          if (colNumber !== 1) {
            cell.numFmt = '@';
          }
          cell.alignment = {
            vertical: 'middle',
            horizontal: centeredColNumbers.has(colNumber) ? 'center' : 'left',
          };
        }
        cell.border = {
          top: { style: 'thin', color: { argb: 'FFE2E8F0' } },
          left: { style: 'thin', color: { argb: 'FFE2E8F0' } },
          bottom: { style: 'thin', color: { argb: 'FFE2E8F0' } },
          right: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        };
      });
    });

    sheet.autoFilter = {
      from: { row: 1, column: 1 },
      to: { row: 1, column: columns.length },
    };

    const buffer = await workbook.xlsx.writeBuffer();
    const dateStr = new Date().toISOString().slice(0, 10).split('-').reverse().join('-');

    return new NextResponse(buffer as ArrayBuffer, {
      status: 200,
      headers: {
        'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'Content-Disposition': `attachment; filename="Danh_Sach_Hop_Dong_${dateStr}.xlsx"`,
      },
    });
  } catch (error: any) {
    return NextResponse.json(
      { error: error.message || 'Lỗi khi xuất danh sách hợp đồng ra Excel' },
      { status: 500 }
    );
  }
}
