import ExcelJS from 'exceljs';

export async function createEmployeeExportWorkbook(employees: any[]) {
  const workbook = new ExcelJS.Workbook();
  const worksheet = workbook.addWorksheet('Danh sách Nhân viên');

  worksheet.columns = [
    { header: 'STT', key: 'stt', width: 6 },
    { header: 'Mã NV', key: 'employeeCode', width: 15 },
    { header: 'Họ và tên', key: 'fullName', width: 25 },
    { header: 'Giới tính', key: 'gender', width: 10 },
    { header: 'Ngày sinh', key: 'dob', width: 12 },
    { header: 'Số điện thoại', key: 'phone', width: 15 },
    { header: 'Email', key: 'email', width: 25 },
    { header: 'Số CCCD', key: 'cccdNumber', width: 18 },
    { header: 'Khối nhân sự', key: 'staffSubGroup', width: 22 },
    { header: 'Khu vực công tác', key: 'workArea', width: 18 },
    { header: 'Phòng ban', key: 'department', width: 24 },
    { header: 'Chức vụ', key: 'position', width: 18 },
    { header: 'Vị trí công việc', key: 'jobTitle', width: 22 },
    { header: 'Trạng thái', key: 'status', width: 15 },
  ];

  // Header style
  worksheet.getRow(1).font = { bold: true, color: { argb: 'FFFFFF' } };
  worksheet.getRow(1).fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: '0284C7' },
  };

  employees.forEach((emp, index) => {
    worksheet.addRow({
      stt: index + 1,
      employeeCode: emp.employeeCode ? String(emp.employeeCode).trim().toUpperCase() : '',
      fullName: emp.fullName ? String(emp.fullName).trim().toUpperCase() : '',
      gender: emp.gender || '',
      dob: emp.dob || '',
      phone: emp.phone || '',
      email: emp.email || '',
      cccdNumber: emp.cccdNumber || '',
      staffSubGroup: emp.staffSubGroup || (emp.staffGroup === 'OFFICE' ? 'VĂN PHÒNG' : 'LÁI XE'),
      workArea: emp.workArea || '',
      department: emp.departmentName || '',
      position: emp.positionName || '',
      jobTitle: emp.jobTitleName || '',
      status:
        emp.status === 'NO_CONTRACT'
          ? 'Chưa có hợp đồng'
          : emp.status === 'PROBATION'
            ? 'Thử việc'
            : emp.status === 'LABOR'
              ? 'Lao động'
              : emp.status === 'BUSINESS_COOPERATION'
                ? 'Hợp tác kinh doanh'
                : 'Đã nghỉ việc',
    });
  });

  return await workbook.xlsx.writeBuffer();
}

export async function parseEmployeeImportExcel(buffer: Buffer) {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer as any);
  const worksheet = workbook.worksheets[0];

  const rows: any[] = [];
  const errors: { row: number; field: string; message: string }[] = [];

  worksheet.eachRow((row, rowNumber) => {
    if (rowNumber === 1) return; // Skip header

    const employeeCode = row.getCell(2).value?.toString().trim();
    const fullName = row.getCell(3).value?.toString().trim();
    const gender = row.getCell(4).value?.toString().trim();
    const dob = row.getCell(5).value?.toString().trim();
    const phone = row.getCell(6).value?.toString().trim();
    const email = row.getCell(7).value?.toString().trim();
    const cccdNumber = row.getCell(8).value?.toString().trim();

    if (!fullName) {
      errors.push({ row: rowNumber, field: 'fullName', message: 'Họ và tên không được để trống' });
    }

    rows.push({
      rowNumber,
      employeeCode,
      fullName,
      gender,
      dob,
      phone,
      email,
      cccdNumber,
    });
  });

  return { rows, errors };
}
