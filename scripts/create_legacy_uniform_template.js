const ExcelJS = require('exceljs');
const path = require('path');

async function generateTemplate() {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Nam Thắng HR System';
  workbook.created = new Date();

  const sheet = workbook.addWorksheet('Lich_Su_Dong_Phuc_Cu', {
    views: [{ state: 'frozen', ySplit: 2 }],
  });

  // Dòng 1: Hướng dẫn
  sheet.mergeCells('A1:G1');
  const guideCell = sheet.getCell('A1');
  guideCell.value =
    'MẪU NHẬP LỊCH SỬ CẤP PHÁT ĐỒNG PHỤC CŨ (DỮ LIỆU LỊCH SỬ - KHÔNG TRỪ TỒN KHO HIỆN TẠI). Điền từ dòng 3 trở đi. Có thể xóa 2 dòng ví dụ mẫu trước khi lưu.';
  guideCell.font = { bold: true, size: 10, color: { argb: 'FF33691E' }, name: 'Arial' };
  guideCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF1F8E9' } };
  guideCell.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true };
  sheet.getRow(1).height = 24;

  const headers = [
    { header: 'Mã nhân viên (*)', key: 'employeeCode', width: 18 },
    { header: 'Họ và tên (Tham khảo)', key: 'fullName', width: 26 },
    { header: 'Tên đồng phục (*)', key: 'itemName', width: 26 },
    { header: 'Kích cỡ / Size (*)', key: 'size', width: 16 },
    { header: 'Số lượng (*)', key: 'quantity', width: 14 },
    { header: 'Ngày cấp phát (DD/MM/YYYY)', key: 'date', width: 24 },
    { header: 'Ghi chú', key: 'notes', width: 36 },
  ];

  sheet.columns = headers.map((h) => ({ key: h.key, width: h.width }));

  const headerRow = sheet.getRow(2);
  headers.forEach((h, i) => {
    headerRow.getCell(i + 1).value = h.header;
  });
  headerRow.height = 26;
  headerRow.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 11, name: 'Arial' };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF558B2F' } };
    cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    cell.border = {
      top: { style: 'thin', color: { argb: 'FF33691E' } },
      left: { style: 'thin', color: { argb: 'FF33691E' } },
      bottom: { style: 'thin', color: { argb: 'FF33691E' } },
      right: { style: 'thin', color: { argb: 'FF33691E' } },
    };
  });

  // 2 dòng ví dụ mẫu
  const sampleRows = [
    {
      employeeCode: 'RG4170',
      fullName: 'NGUYỄN THANH PHƯƠNG',
      itemName: 'Áo thun Nam Thắng',
      size: 'XL',
      quantity: 2,
      date: '15/01/2025',
      notes: 'Dữ liệu cũ (Cấp phát đợt 1)',
    },
    {
      employeeCode: 'RG4170',
      fullName: 'NGUYỄN THANH PHƯƠNG',
      itemName: 'Nón nam thắng',
      size: 'Freesize',
      quantity: 1,
      date: '15/01/2025',
      notes: 'Dữ liệu cũ',
    },
  ];

  sampleRows.forEach((r) => {
    const row = sheet.addRow(r);
    row.height = 20;
    row.eachCell({ includeEmpty: true }, (cell, colNumber) => {
      cell.font = { size: 10, name: 'Arial' };
      cell.alignment = {
        vertical: 'middle',
        horizontal: [1, 4, 5, 6].includes(colNumber) ? 'center' : 'left',
      };
    });
  });

  // Sheet 2: Danh mục đồng phục chuẩn trên hệ thống
  const refSheet = workbook.addWorksheet('Danh_Muc_Dong_Phuc_Chuan');
  refSheet.columns = [
    { header: 'Mã loại đồng phục', key: 'code', width: 22 },
    { header: 'Tên đồng phục chuẩn', key: 'name', width: 28 },
    { header: 'Các Size hợp lệ', key: 'sizes', width: 38 },
  ];
  const refHeader = refSheet.getRow(1);
  refHeader.height = 24;
  refHeader.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 11, name: 'Arial' };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF33691E' } };
  });

  const standardTypes = [
    { code: 'AOTHUNNAMTHANG', name: 'Áo thun Nam Thắng', sizes: 'S, M, L, XL, XXL, 3XL, NC1, NC2, NC3' },
    { code: 'AOSOMI', name: 'Áo sơ mi', sizes: 'S, M, L, XL, XXL, 3XL, NC1, NC2, NC3' },
    { code: 'AO', name: 'Áo', sizes: 'S, M, L, XL, XXL, 3XL, NC1, NC2, NC3' },
    { code: 'NONNAMTHANG', name: 'Nón nam thắng', sizes: 'Freesize' },
    { code: 'QUAN', name: 'Quần', sizes: '28, 29, 30, 31, 32, 33, 34' },
    { code: 'QUANTAY', name: 'Quần tây', sizes: 'S, M, L, XL, XXL, 3XL' },
  ];
  standardTypes.forEach((t) => refSheet.addRow(t));

  const outPath = path.join(__dirname, '..', 'Mau_Nhap_Lich_Su_Cap_Phat_Dong_Phuc_Cu.xlsx');
  await workbook.xlsx.writeFile(outPath);
  console.log('Created template at:', outPath);
}

generateTemplate().catch((e) => {
  console.error(e);
  process.exit(1);
});

