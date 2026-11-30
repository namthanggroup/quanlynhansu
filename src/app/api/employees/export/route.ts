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
import { formatStaffSubGroupLabel } from '@/lib/db-value-map';
import ExcelJS from 'exceljs';

function getReadableStatus(emp: any, isDirector = false): string {
  if (emp.status === 'TERMINATED' || emp.status === 'ĐÃ SA THẢI' || emp.status === 'ĐÃ CHẤM DỨT') {
    return 'Đã sa thải';
  }
  if (emp.status === 'RESIGNED' || emp.status === 'ĐÃ NGHỈ VIỆC' || emp.status === 'NGHỈ VIỆC') {
    return 'Đã nghỉ việc';
  }
  if (emp.status === 'DEBT_CHECKING' || emp.status === 'ĐANG XÁC NHẬN CÔNG NỢ') {
    return 'Đang xác nhận công nợ';
  }
  if (emp.status === 'DEBT_CLEARED' || emp.status === 'HOÀN THÀNH XÁC NHẬN CÔNG NỢ') {
    return 'Hoàn thành xác nhận công nợ';
  }
  if (isDirector || emp.status === 'WORKING') return 'Đang làm việc';
  if (emp.currentContractTypeName) return emp.currentContractTypeName;
  if (emp.status === 'NO_CONTRACT' || emp.status === 'CHƯA CÓ HỢP ĐỒNG') return 'Chưa có hợp đồng';
  if (emp.status === 'PROBATION' || emp.status === 'THỬ VIỆC') return 'Thử việc';
  if (emp.status === 'LABOR' || emp.status === 'LAO ĐỘNG') return 'Lao động';
  if (emp.status === 'BUSINESS_COOPERATION' || emp.status === 'HỢP TÁC KINH DOANH') {
    return 'Hợp tác kinh doanh';
  }
  return emp.status || '';
}

function cleanTextField(val: unknown): string {
  if (val === null || val === undefined) return '';
  const s = String(val).trim();
  if (!s || s === '—' || s === '-') return '';
  return s;
}

export async function POST(req: Request) {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get('token')?.value;
    const payload = token ? verifyToken(token) : null;

    if (!payload) {
      return NextResponse.json({ error: 'Phiên đăng nhập đã hết hạn' }, { status: 401 });
    }
    const isDirector = isDirectorRole(payload);

    const body = await req.json().catch(() => ({}));
    const filters = body?.filters || null;
    const rawEmployees: any[] = Array.isArray(body?.employees) ? body.employees : [];

    const isAllCompanies = isSystemAdminAllScope(payload);
    const companyId = isAllCompanies ? 'ALL' : payload.activeCompanyId || null;
    if (!companyId) {
      return NextResponse.json({ error: 'Chưa xác định đơn vị làm việc' }, { status: 400 });
    }

    const requestedBranchId = filters?.branchId || '';
    const branchFilter = await getEffectiveBranchFilter(
      prisma,
      payload,
      companyId,
      requestedBranchId || undefined
    );

    const where: any = isAllCompanies ? {} : { companyId };
    if (branchFilter) {
      where.branchId = branchFilter;
    }

    if (filters) {
      if (filters.departmentId) {
        where.departmentId = filters.departmentId;
      }
      if (filters.staffGroupFilter) {
        const cleanFilter = String(filters.staffGroupFilter).trim();
        if (cleanFilter === 'DRIVER' || cleanFilter === 'OFFICE') {
          where.staffGroup = cleanFilter;
        } else if (cleanFilter) {
          where.staffSubGroup = cleanFilter;
        }
      }
      if (filters.status) {
        where.status = filters.status;
      }
      if (filters.search && String(filters.search).trim()) {
        const s = String(filters.search).trim();
        where.OR = [
          { fullName: { contains: s } },
          { employeeCode: { contains: s } },
          { phone: { contains: s } },
          { email: { contains: s } },
          { cccdNumber: { contains: s } },
          { workArea: { contains: s } },
          { staffSubGroup: { contains: s } },
        ];
      }
    }

    // Truy vấn trực tiếp đầy đủ 100% trường dữ liệu từ SQL Server (tránh bị thiếu cột do chế độ danh sách rút gọn)
    const [dbEmployees, branches, companies, catalogs, contracts, socialInsurances] =
      await Promise.all([
        prisma.employee.findMany({
          where,
        }),
        prisma.branch.findMany({
          where: isAllCompanies ? {} : { companyId },
          select: { id: true, name: true, code: true },
        }),
        prisma.company.findMany({
          where: isAllCompanies ? {} : { id: companyId },
          select: { id: true, name: true, code: true },
        }),
        prisma.catalog.findMany({
          where: isAllCompanies ? {} : { OR: [{ companyId: null }, { companyId }] },
          select: { id: true, name: true, companyId: true },
        }),
        isDirector
          ? Promise.resolve([])
          : prisma.contract.findMany({
              where: isAllCompanies ? {} : { companyId },
              select: {
                id: true,
                employeeId: true,
                contractNumber: true,
                contractType: true,
                typeId: true,
                signDate: true,
                startDate: true,
                endDate: true,
                status: true,
                vehicleCategory: true,
                licensePlate: true,
              },
              orderBy: [{ startDate: 'desc' }, { createdAt: 'desc' }],
            }),
        prisma.socialInsurance.findMany({
          where: isAllCompanies ? {} : { companyId },
          select: { employeeId: true, bhxhCode: true },
        }),
      ]);

    let targetEmployees = dbEmployees;
    if (!filters && rawEmployees.length > 0) {
      const idSet = new Set(rawEmployees.map((e: any) => e?.id).filter(Boolean));
      if (idSet.size > 0) {
        targetEmployees = dbEmployees.filter((e) => idSet.has(e.id));
      }
    }

    const branchMap = new Map(branches.map((b) => [b.id, b.name]));
    const companyMap = new Map(companies.map((c) => [c.id, c.name]));
    const catMap = new Map(
      catalogs
        .sort((a, b) => Number(a.companyId !== null) - Number(b.companyId !== null))
        .map((c) => [c.id, c.name])
    );
    const bhxhMap = new Map(socialInsurances.map((s) => [s.employeeId, s.bhxhCode || '']));

    const contractsByEmp = new Map<string, any[]>();
    for (const c of contracts) {
      const list = contractsByEmp.get(c.employeeId) || [];
      list.push(c);
      contractsByEmp.set(c.employeeId, list);
    }

    const collator = new Intl.Collator('vi', { numeric: true, sensitivity: 'base' });
    const employees = [...targetEmployees].sort((a, b) =>
      collator.compare(String(a?.employeeCode || ''), String(b?.employeeCode || ''))
    );

    const workbook = new ExcelJS.Workbook();
    workbook.creator = 'Nam Thắng HR System';
    workbook.created = new Date();

    const sheet = workbook.addWorksheet('Danh sách Nhân viên', {
      views: [{ state: 'frozen', ySplit: 1 }],
    });

    const columns = [
      { header: 'STT', key: 'stt', width: 7 },
      { header: 'Mã NV', key: 'employeeCode', width: 14 },
      { header: 'Họ và tên', key: 'fullName', width: 26 },
      ...(isAllCompanies ? [{ header: 'Công ty', key: 'companyName', width: 32 }] : []),
      { header: 'Chi nhánh', key: 'branchName', width: 20 },
      { header: 'Khu vực công tác', key: 'workArea', width: 18 },
      { header: 'Khối nhân sự', key: 'staffGroup', width: 15 },
      { header: 'Khối nhân sự chi tiết', key: 'staffSubGroup', width: 24 },
      { header: 'Phòng ban', key: 'departmentName', width: 26 },
      { header: 'Chức vụ', key: 'positionName', width: 18 },
      { header: 'Vị trí công việc', key: 'jobTitleName', width: 24 },
      { header: 'Hình thức xe (Lái xe)', key: 'vehicleCategory', width: 24 },
      ...(!isDirector ? [{ header: 'Biển số xe', key: 'licensePlate', width: 15 }] : []),
      { header: 'Trạng thái', key: 'statusText', width: 26 },
      { header: 'Ngày vào làm', key: 'joinDate', width: 15 },
      { header: 'Số điện thoại', key: 'phone', width: 16 },
      { header: 'Email', key: 'email', width: 24 },
      { header: 'Ngày sinh', key: 'dob', width: 14 },
      { header: 'Giới tính', key: 'gender', width: 12 },
      { header: 'Số CCCD', key: 'cccdNumber', width: 18 },
      { header: 'Ngày cấp CCCD', key: 'cccdDate', width: 15 },
      { header: 'Nơi cấp CCCD', key: 'cccdPlace', width: 32 },
      { header: 'Hạn CCCD', key: 'cccdExpiry', width: 15 },
      { header: 'Số GPLX', key: 'driverLicenseNumber', width: 18 },
      { header: 'Hạng GPLX', key: 'driverLicenseClass', width: 12 },
      { header: 'Ngày cấp GPLX', key: 'driverLicenseDate', width: 15 },
      { header: 'Hạn GPLX', key: 'driverLicenseExpiry', width: 15 },
      { header: 'Nơi cấp GPLX', key: 'driverLicensePlace', width: 24 },
      ...(!isDirector
        ? [
            { header: 'Số hợp đồng', key: 'contractNumber', width: 22 },
            { header: 'Loại hợp đồng', key: 'contractTypeName', width: 24 },
            { header: 'Ngày ký HĐ', key: 'contractSignDate', width: 15 },
            { header: 'Ngày hiệu lực HĐ', key: 'contractStartDate', width: 16 },
            { header: 'Ngày hết hạn HĐ', key: 'contractEndDate', width: 16 },
          ]
        : []),
      { header: 'Mã số BHXH', key: 'bhxhCode', width: 16 },
      { header: 'Dân tộc', key: 'ethnicity', width: 12 },
      { header: 'Tôn giáo', key: 'religion', width: 14 },
      { header: 'Trình độ văn hóa', key: 'educationLevel', width: 16 },
      { header: 'Trình độ đào tạo', key: 'trainingLevel', width: 20 },
      { header: 'Nơi đào tạo', key: 'trainingPlace', width: 24 },
      { header: 'Tình trạng hôn nhân', key: 'maritalStatus', width: 18 },
      { header: 'Địa chỉ thường trú', key: 'addressPermanent', width: 38 },
      { header: 'Địa chỉ hiện tại', key: 'addressCurrent', width: 38 },
      { header: 'Ngày nghỉ việc', key: 'resignationDate', width: 15 },
      { header: 'Lý do nghỉ việc', key: 'resignationReason', width: 26 },
      { header: 'Ghi chú', key: 'notes', width: 28 },
    ];

    sheet.columns = columns;

    const headerRow = sheet.getRow(1);
    headerRow.height = 26;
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
      'employeeCode',
      'staffGroup',
      'licensePlate',
      'joinDate',
      'phone',
      'dob',
      'gender',
      'cccdNumber',
      'cccdDate',
      'cccdExpiry',
      'driverLicenseNumber',
      'driverLicenseClass',
      'driverLicenseDate',
      'driverLicenseExpiry',
      'contractSignDate',
      'contractStartDate',
      'contractEndDate',
      'bhxhCode',
      'educationLevel',
      'resignationDate',
    ]);
    const centeredColNumbers = new Set<number>();
    columns.forEach((col, idx) => {
      if (centeredKeys.has(col.key)) centeredColNumbers.add(idx + 1);
    });

    employees.forEach((emp, idx) => {
      const empContracts = isDirector ? [] : contractsByEmp.get(emp.id) || [];
      const activeContract =
        empContracts.find((c: any) => c.status === 'ACTIVE' || c.status === 'HOẠT ĐỘNG') || null;
      const latestContract = activeContract || empContracts[0] || null;

      let firstContractDate: string | null = null;
      for (const c of empContracts) {
        const d = c.startDate || c.signDate || '';
        if (d && (!firstContractDate || d < firstContractDate)) {
          firstContractDate = d;
        }
      }

      const currentContractTypeName = activeContract
        ? (activeContract.typeId ? catMap.get(activeContract.typeId) : null) ||
          activeContract.contractType ||
          null
        : null;

      const latestContractTypeName = latestContract
        ? (latestContract.typeId ? catMap.get(latestContract.typeId) : null) ||
          latestContract.contractType ||
          ''
        : '';

      const departmentName = emp.departmentId ? catMap.get(emp.departmentId) || '' : '';
      const positionName = emp.positionId ? catMap.get(emp.positionId) || '' : '';
      const jobTitleName = emp.jobTitleId ? catMap.get(emp.jobTitleId) || '' : '';

      const isDriver =
        emp.staffGroup === 'DRIVER' ||
        emp.staffGroup === 'LÁI XE' ||
        String(emp.staffSubGroup || '').toUpperCase().startsWith('LÁI XE') ||
        jobTitleName.toLowerCase().includes('lái xe');

      const rawVehicleCat = String(latestContract?.vehicleCategory || '').trim();
      const rawVehicleLower = rawVehicleCat.toLowerCase();
      const driverVehicleCategory = !isDriver
        ? ''
        : rawVehicleLower === 'xe công ty'
        ? 'Xe Công ty'
        : rawVehicleLower === 'xe thương quyền trả góp' || rawVehicleLower === 'xe thương quyền góp'
        ? 'Xe thương quyền trả góp'
        : rawVehicleLower === 'xe thương quyền hợp tác'
        ? 'Xe thương quyền hợp tác'
        : rawVehicleLower === 'xe platform' || rawVehicleLower === 'platform'
        ? 'Xe Platform'
        : rawVehicleCat
        ? rawVehicleCat
        : latestContract
        ? 'Xe Công ty'
        : 'Chưa ký HĐ';

      const rawDlNum = cleanTextField(emp.driverLicenseNumber);
      const cleanDlNum = rawDlNum === '0' ? '' : rawDlNum;

      const row = sheet.addRow({
        stt: idx + 1,
        employeeCode: emp.employeeCode ? String(emp.employeeCode).trim().toUpperCase() : '',
        fullName: emp.fullName ? String(emp.fullName).trim().toUpperCase() : '',
        companyName: emp.companyId ? companyMap.get(emp.companyId) || '' : '',
        branchName: emp.branchId ? branchMap.get(emp.branchId) || '' : '',
        workArea: cleanTextField(emp.workArea),
        staffGroup: emp.staffGroup === 'OFFICE' || emp.staffGroup === 'VĂN PHÒNG' ? 'Văn phòng' : 'Lái xe',
        staffSubGroup: formatStaffSubGroupLabel(emp.staffSubGroup, emp.staffGroup),
        departmentName,
        positionName,
        jobTitleName,
        vehicleCategory: driverVehicleCategory,
        licensePlate: isDriver && !isDirector ? cleanTextField(latestContract?.licensePlate) : '',
        statusText: getReadableStatus({ ...emp, currentContractTypeName }, isDirector),
        joinDate: formatVNDate(firstContractDate || emp.joinDate, ''),
        phone: cleanTextField(emp.phone),
        email: cleanTextField(emp.email),
        dob: formatVNDate(emp.dob, ''),
        gender: cleanTextField(emp.gender),
        cccdNumber: cleanTextField(emp.cccdNumber),
        cccdDate: formatVNDate(emp.cccdDate, ''),
        cccdPlace: cleanTextField(emp.cccdPlace),
        cccdExpiry: formatVNDate(emp.cccdExpiry, ''),
        driverLicenseNumber: cleanDlNum,
        driverLicenseClass: cleanTextField(emp.driverLicenseClass),
        driverLicenseDate: formatVNDate(emp.driverLicenseDate, ''),
        driverLicenseExpiry: formatVNDate(emp.driverLicenseExpiry, ''),
        driverLicensePlace: cleanTextField(emp.driverLicensePlace),
        contractNumber: cleanTextField(latestContract?.contractNumber),
        contractTypeName: cleanTextField(latestContractTypeName),
        contractSignDate: formatVNDate(latestContract?.signDate, ''),
        contractStartDate: formatVNDate(latestContract?.startDate, ''),
        contractEndDate: formatVNDate(latestContract?.endDate, ''),
        bhxhCode: bhxhMap.get(emp.id) || '',
        ethnicity: cleanTextField(emp.ethnicity),
        religion: cleanTextField(emp.religion),
        educationLevel: cleanTextField(emp.educationLevel),
        trainingLevel: cleanTextField(emp.trainingLevel),
        trainingPlace: cleanTextField(emp.trainingPlace),
        maritalStatus: cleanTextField(emp.maritalStatus),
        addressPermanent: cleanTextField(emp.addressPermanent),
        addressCurrent: cleanTextField(emp.addressCurrent),
        resignationDate: formatVNDate(emp.resignationDate, ''),
        resignationReason: cleanTextField(emp.resignationReason),
        notes: cleanTextField(emp.notes),
      });

      row.height = 20;
      row.eachCell({ includeEmpty: true }, (cell, colNumber) => {
        cell.font = { size: 10, name: 'Arial' };
        cell.numFmt = '@';
        cell.alignment = {
          vertical: 'middle',
          horizontal: centeredColNumbers.has(colNumber) ? 'center' : 'left',
        };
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
        'Content-Disposition': `attachment; filename="Danh_Sach_Nhan_Vien_${dateStr}.xlsx"`,
      },
    });
  } catch (error: any) {
    return NextResponse.json({ error: error.message || 'Lỗi khi xuất file Excel' }, { status: 500 });
  }
}
