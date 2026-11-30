import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { verifyToken } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import ExcelJS from 'exceljs';
import { formatVNDateTime, formatVNDate } from '@/lib/date-format';

function parseTransactionNotes(rawNotes: string | null | undefined): string {
  if (!rawNotes) return '';
  const trimmed = String(rawNotes).trim();
  if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
    try {
      const parsed = JSON.parse(trimmed);
      if (typeof parsed === 'object' && parsed !== null) {
        return parsed.notes ? String(parsed.notes) : '';
      }
    } catch {}
  }
  return trimmed;
}

function getRecordVNDateYMD(dateStr?: string | null, createdAt?: Date | string | null): string {
  if (dateStr && /^\d{4}-\d{2}-\d{2}/.test(String(dateStr).trim())) {
    return String(dateStr).trim().slice(0, 10);
  }
  if (createdAt) {
    const d = new Date(createdAt);
    if (!Number.isNaN(d.getTime())) {
      const parts = new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Asia/Ho_Chi_Minh',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).formatToParts(d);
      const map: Record<string, string> = {};
      for (const p of parts) {
        if (p.type !== 'literal') map[p.type] = p.value;
      }
      return `${map.year}-${map.month}-${map.day}`;
    }
  }
  return '';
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
    let branchId = searchParams.get('branchId') || '';
    const mode = (searchParams.get('mode') || '').trim().toLowerCase();
    const itemNameFilter = (searchParams.get('itemName') || '').trim().toLowerCase();
    const fromDate = (searchParams.get('fromDate') || '').trim();
    const toDate = (searchParams.get('toDate') || '').trim();

    if (!branchId && payload.activeCompanyId) {
      const firstBranch = await prisma.branch.findFirst({
        where: { companyId: payload.activeCompanyId },
        select: { id: true },
        orderBy: { createdAt: 'asc' },
      });
      if (firstBranch) branchId = firstBranch.id;
    }

    if (!branchId) {
      return NextResponse.json({ error: 'Vui lòng chọn chi nhánh để xuất Excel' }, { status: 400 });
    }

    const [branch, rawUniforms, transfers] = await Promise.all([
      prisma.branch.findUnique({
        where: { id: branchId },
        include: { company: true },
      }),
      prisma.uniformItem.findMany({
        where: { branchId },
        include: {
          transactions: {
            where: { type: { not: 'LEGACY_ISSUE' } },
            include: { employee: true },
            orderBy: { createdAt: 'desc' },
          },
        },
        orderBy: [{ itemName: 'asc' }, { size: 'asc' }],
      }),
      prisma.itemTransfer.findMany({
        where: {
          transferType: 'UNIFORM',
          OR: [{ fromBranchId: branchId }, { toBranchId: branchId }],
        },
        orderBy: { createdAt: 'desc' },
      }),
    ]);

    const uniforms = rawUniforms.filter(
      (u) => u.currentStock > 0 || u.minStock > 0 || u.transactions.length > 0
    );

    const allBranches = await prisma.branch.findMany({
      select: { id: true, name: true, code: true },
    });
    const branchNameMap = new Map(allBranches.map((b) => [b.id, `${b.name} (${b.code})`]));

    const handlerIds = Array.from(
      new Set(
        uniforms
          .flatMap((u) => u.transactions.map((t) => t.handlerId))
          .filter((id): id is string => Boolean(id))
      )
    );

    const handlers =
      handlerIds.length > 0
        ? await prisma.user.findMany({
            where: { id: { in: handlerIds } },
            select: { id: true, fullName: true },
          })
        : [];
    const handlerMap = new Map(handlers.map((h) => [h.id, h.fullName]));

    const filteredUniforms = itemNameFilter
      ? uniforms.filter((u) => String(u.itemName || '').trim().toLowerCase() === itemNameFilter)
      : uniforms;

    const inDateRange = (ymd: string) => {
      if (!ymd) return true;
      if (fromDate && ymd < fromDate) return false;
      if (toDate && ymd > toDate) return false;
      return true;
    };

    const importRows: any[] = [];
    const issueRows: any[] = [];

    for (const u of filteredUniforms) {
      for (const tx of u.transactions) {
        const ymd = getRecordVNDateYMD(tx.date, tx.createdAt);
        if (!inDateRange(ymd)) continue;

        const handlerName = tx.handlerId ? handlerMap.get(tx.handlerId) || 'Quản trị viên' : 'Quản trị viên';
        const noteText = parseTransactionNotes(tx.notes);
        const isTransferImport =
          tx.type === 'IMPORT' && String(tx.notes || '').toLowerCase().includes('nhận điều chuyển');

        if (tx.type === 'IMPORT' && !isTransferImport) {
          importRows.push({
            dateTime: formatVNDateTime(tx.date, tx.createdAt),
            sortTime: new Date(tx.createdAt || tx.date).getTime(),
            itemName: u.itemName,
            size: u.size || 'Freesize',
            unit: u.unit || 'Bộ',
            quantity: tx.quantity,
            handlerName,
            notes: noteText || 'Nhập kho đồng phục',
            hasDoc: tx.docFileId ? 'Có đính kèm' : 'Không',
          });
        } else if (tx.type === 'ISSUE') {
          issueRows.push({
            dateTime: formatVNDateTime(tx.date, tx.createdAt),
            sortTime: new Date(tx.createdAt || tx.date).getTime(),
            itemName: u.itemName,
            size: u.size || 'Freesize',
            unit: u.unit || 'Bộ',
            quantity: tx.quantity,
            employeeCode: tx.employee?.employeeCode ? String(tx.employee.employeeCode).trim().toUpperCase() : '',
            employeeName: tx.employee?.fullName ? String(tx.employee.fullName).trim().toUpperCase() : '',
            handlerName,
            notes: noteText || '',
            hasDoc: tx.docFileId ? 'Có đính kèm' : 'Không',
          });
        }
      }
    }

    importRows.sort((a, b) => b.sortTime - a.sortTime);
    issueRows.sort((a, b) => b.sortTime - a.sortTime);

    const variantIds = new Set(filteredUniforms.map((u) => u.id));
    const variantCodes = new Set(filteredUniforms.map((u) => u.itemCode));

    const transferRows = transfers
      .filter((t) => {
        if (itemNameFilter) {
          const matchesId = t.uniformItemId && variantIds.has(t.uniformItemId);
          const matchesCode = t.itemCode && variantCodes.has(t.itemCode);
          const matchesName = String(t.itemName || '').toLowerCase().includes(itemNameFilter);
          if (!matchesId && !matchesCode && !matchesName) return false;
        }
        const ymd = getRecordVNDateYMD(t.transferDate, t.createdAt);
        return inDateRange(ymd);
      })
      .map((t) => ({
        dateTime: formatVNDateTime(t.transferDate, t.createdAt),
        itemName: t.itemName,
        quantity: t.quantity,
        fromBranch: t.fromBranchId ? branchNameMap.get(t.fromBranchId) || t.fromBranchId : '',
        toBranch: t.toBranchId ? branchNameMap.get(t.toBranchId) || t.toBranchId : '',
        senderName: t.senderName || 'Hệ thống',
        receiverName: t.receiverName || '',
        status:
          t.status === 'PENDING' || t.status === 'CHỜ XỬ LÝ'
            ? 'Chờ nhận'
            : t.status === 'ACCEPTED'
            ? 'Đã nhận'
            : t.status === 'REJECTED'
            ? 'Đã từ chối'
            : 'Đã hủy',
        notes: t.notes || '',
      }));

    const workbook = new ExcelJS.Workbook();
    workbook.creator = 'HRMS Nam Thắng';
    workbook.created = new Date();

    const styleHeaderRow = (row: ExcelJS.Row) => {
      row.eachCell((cell) => {
        cell.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 11 };
        cell.fill = {
          type: 'pattern',
          pattern: 'solid',
          fgColor: { argb: 'FF33691E' },
        };
        cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
        cell.border = {
          top: { style: 'thin', color: { argb: 'FFCBD5E1' } },
          left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
          bottom: { style: 'thin', color: { argb: 'FFCBD5E1' } },
          right: { style: 'thin', color: { argb: 'FFCBD5E1' } },
        };
      });
      row.height = 24;
    };

    const styleDataRows = (sheet: ExcelJS.Worksheet, startRow: number) => {
      for (let i = startRow; i <= sheet.rowCount; i++) {
        const r = sheet.getRow(i);
        r.eachCell({ includeEmpty: true }, (cell) => {
          cell.font = { size: 10 };
          cell.alignment = { vertical: 'middle', wrapText: true };
          cell.border = {
            top: { style: 'thin', color: { argb: 'FFE2E8F0' } },
            left: { style: 'thin', color: { argb: 'FFE2E8F0' } },
            bottom: { style: 'thin', color: { argb: 'FFE2E8F0' } },
            right: { style: 'thin', color: { argb: 'FFE2E8F0' } },
          };
        });
      }
    };

    const periodLabel =
      fromDate || toDate
        ? `Từ ngày ${fromDate ? formatVNDate(fromDate) : 'Đầu kỳ'} đến ngày ${toDate ? formatVNDate(toDate) : 'Hiện tại'}`
        : 'Toàn bộ thời gian';
    const branchTitle = branch ? `${branch.name} (${branch.code})` : 'Chi nhánh';
    const companyTitle = branch?.company?.name
      ? `TẬP ĐOÀN NAM THẮNG - ${branch.company.name.toUpperCase()}`
      : 'TẬP ĐOÀN NAM THẮNG';

    const nowVN = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Ho_Chi_Minh',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(new Date());
    const vnDay = nowVN.find((p) => p.type === 'day')?.value || '01';
    const vnMonth = nowVN.find((p) => p.type === 'month')?.value || '01';
    const vnYear = nowVN.find((p) => p.type === 'year')?.value || '2026';

    const addChecklistSheet = (
      wb: ExcelJS.Workbook,
      sheetName: string,
      rowsData: Array<{
        groupName: string;
        itemName: string;
        size: string;
        unit: string;
        bookQty?: number | string;
        notes?: string;
        isBoldItem?: boolean;
      }>
    ) => {
      const sheet = wb.addWorksheet(sheetName, {
        pageSetup: {
          paperSize: 9,
          orientation: 'portrait',
          fitToPage: true,
          fitToWidth: 1,
          fitToHeight: 0,
          margins: { left: 0.4, right: 0.4, top: 0.5, bottom: 0.5, header: 0.2, footer: 0.2 },
        },
      });

      sheet.columns = [
        { key: 'stt', width: 6 },
        { key: 'groupName', width: 18 },
        { key: 'itemName', width: 28 },
        { key: 'size', width: 14 },
        { key: 'unit', width: 11 },
        { key: 'bookQty', width: 15 },
        { key: 'actualQty', width: 15 },
        { key: 'diffQty', width: 15 },
        { key: 'notes', width: 26 },
      ];

      sheet.mergeCells('A1:D1');
      sheet.getCell('A1').value = 'TẬP ĐOÀN NAM THẮNG';
      sheet.getCell('A1').font = { name: 'Times New Roman', bold: true, size: 12, color: { argb: 'FF1B5E20' } };
      sheet.getCell('A1').alignment = { horizontal: 'center', vertical: 'middle' };

      sheet.mergeCells('E1:I1');
      sheet.getCell('E1').value = 'CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM';
      sheet.getCell('E1').font = { name: 'Times New Roman', bold: true, size: 12 };
      sheet.getCell('E1').alignment = { horizontal: 'center', vertical: 'middle' };

      sheet.mergeCells('A2:D2');
      sheet.getCell('A2').value = `Chi nhánh / Đơn vị: ${branchTitle}`;
      sheet.getCell('A2').font = { name: 'Times New Roman', bold: true, size: 11 };
      sheet.getCell('A2').alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };

      sheet.mergeCells('E2:I2');
      sheet.getCell('E2').value = 'Độc lập - Tự do - Hạnh phúc';
      sheet.getCell('E2').font = { name: 'Times New Roman', bold: true, underline: true, size: 11 };
      sheet.getCell('E2').alignment = { horizontal: 'center', vertical: 'middle' };

      sheet.getRow(1).height = 20;
      sheet.getRow(2).height = 20;

      sheet.mergeCells('A4:I4');
      sheet.getCell('A4').value = 'BIÊN BẢN KIỂM KÊ SỐ LƯỢNG TỒN KHO ĐỒNG PHỤC VÀ PHỤ KIỆN';
      sheet.getCell('A4').font = { name: 'Times New Roman', bold: true, size: 15, color: { argb: 'FF1E293B' } };
      sheet.getCell('A4').alignment = { horizontal: 'center', vertical: 'middle' };
      sheet.getRow(4).height = 28;

      const metaRows = [
        `1. Ngày kiểm kê: ...... giờ ...... phút, ngày ${vnDay} tháng ${vnMonth} năm ${vnYear}`,
        `2. Đơn vị / Chi nhánh kiểm kê: ${branchTitle}${branch?.company?.name ? ` (${branch.company.name})` : ''}`,
        '3. Thành phần tham gia kiểm kê gồm có:',
        '   - Người kiểm kê: Ông/Bà .................................................................... — Chức vụ: .....................................................',
        '   - Đại diện Ban Giám đốc: Ông/Bà ........................................................ — Chức vụ: Giám đốc Chi nhánh / Đơn vị',
        '4. Nội dung: Tiến hành kiểm kê thực tế số lượng tồn kho các mặt hàng đồng phục và phụ kiện tại đơn vị như sau:',
      ];

      let currentRowIdx = 6;
      for (const text of metaRows) {
        sheet.mergeCells(`A${currentRowIdx}:I${currentRowIdx}`);
        const cell = sheet.getCell(`A${currentRowIdx}`);
        cell.value = text;
        cell.font = {
          name: 'Times New Roman',
          size: 11,
          bold: text.startsWith('1.') || text.startsWith('2.') || text.startsWith('3.') || text.startsWith('4.'),
        };
        cell.alignment = { horizontal: 'left', vertical: 'middle' };
        sheet.getRow(currentRowIdx).height = 20;
        currentRowIdx++;
      }

      currentRowIdx++;
      const headerRowIdx = currentRowIdx;
      const headerRow = sheet.getRow(headerRowIdx);
      headerRow.values = [
        'STT',
        'Nhóm danh mục',
        'Tên đồng phục / Phụ kiện',
        'Kích cỡ\n(Size)',
        'Đơn vị\ntính',
        'Tồn sổ sách\n(Phần mềm)',
        'Tồn thực tế\nkiểm kê',
        'Chênh lệch\n(Thừa / Thiếu)',
        'Tình trạng / Ghi chú\n(Mới, cũ, hư hỏng...)',
      ];
      headerRow.height = 32;
      headerRow.eachCell((cell) => {
        cell.font = { name: 'Times New Roman', bold: true, size: 11, color: { argb: 'FFFFFFFF' } };
        cell.fill = {
          type: 'pattern',
          pattern: 'solid',
          fgColor: { argb: 'FF33691E' },
        };
        cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
        cell.border = {
          top: { style: 'thin', color: { argb: 'FF1B5E20' } },
          left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
          bottom: { style: 'thin', color: { argb: 'FF1B5E20' } },
          right: { style: 'thin', color: { argb: 'FFCBD5E1' } },
        };
      });

      const firstDataRowIdx = headerRowIdx + 1;
      let rIdx = firstDataRowIdx;

      rowsData.forEach((item, idx) => {
        const row = sheet.getRow(rIdx);
        const bookVal = Number(item.bookQty) || 0;
        const actualVal = 0;
        row.values = [
          idx + 1,
          item.groupName || '',
          item.itemName || '',
          item.size || '',
          item.unit || 'Bộ',
          bookVal,
          actualVal,
          { formula: `G${rIdx}-F${rIdx}`, result: actualVal - bookVal },
          item.notes || '',
        ];
        row.height = 22;

        row.eachCell({ includeEmpty: true }, (cell, colNumber) => {
          cell.font = {
            name: 'Times New Roman',
            size: 11,
            bold: colNumber === 3 && Boolean(item.isBoldItem),
          };
          cell.alignment = {
            vertical: 'middle',
            horizontal:
              colNumber === 1 || colNumber === 4 || colNumber === 5
                ? 'center'
                : colNumber >= 6 && colNumber <= 8
                ? 'right'
                : 'left',
            wrapText: true,
          };
          if (colNumber >= 6 && colNumber <= 8) {
            cell.numFmt = '#,##0';
          }
          cell.border = {
            top: { style: 'thin', color: { argb: 'FFCBD5E1' } },
            left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
            bottom: { style: 'thin', color: { argb: 'FFCBD5E1' } },
            right: { style: 'thin', color: { argb: 'FFCBD5E1' } },
          };
        });
        rIdx++;
      });

      const lastDataRowIdx = rIdx - 1;
      const totalRow = sheet.getRow(rIdx);
      sheet.mergeCells(`A${rIdx}:E${rIdx}`);
      totalRow.getCell(1).value = 'TỔNG CỘNG';
      totalRow.getCell(6).value = { formula: `SUM(F${firstDataRowIdx}:F${lastDataRowIdx})` };
      totalRow.getCell(7).value = { formula: `SUM(G${firstDataRowIdx}:G${lastDataRowIdx})` };
      totalRow.getCell(8).value = { formula: `SUM(H${firstDataRowIdx}:H${lastDataRowIdx})` };
      totalRow.getCell(9).value = '';
      totalRow.height = 25;

      for (let c = 1; c <= 9; c++) {
        const cell = totalRow.getCell(c);
        cell.font = { name: 'Times New Roman', bold: true, size: 11, color: { argb: 'FF1E293B' } };
        cell.fill = {
          type: 'pattern',
          pattern: 'solid',
          fgColor: { argb: 'FFF1F8E9' },
        };
        cell.alignment = {
          vertical: 'middle',
          horizontal: c <= 5 ? 'center' : c <= 8 ? 'right' : 'left',
        };
        if (c >= 6 && c <= 8) {
          cell.numFmt = '#,##0';
        }
        cell.border = {
          top: { style: 'thin', color: { argb: 'FF689F38' } },
          left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
          bottom: { style: 'double', color: { argb: 'FF33691E' } },
          right: { style: 'thin', color: { argb: 'FFCBD5E1' } },
        };
      }

      rIdx += 2;
      sheet.mergeCells(`A${rIdx}:I${rIdx}`);
      sheet.getCell(`A${rIdx}`).value =
        'Ý kiến / Kiến nghị của Tổ kiểm kê (nếu có chênh lệch hoặc đồng phục hư hỏng): .............................................................................................';
      sheet.getCell(`A${rIdx}`).font = { name: 'Times New Roman', italic: true, size: 11 };
      sheet.getRow(rIdx).height = 20;
      rIdx++;

      sheet.mergeCells(`A${rIdx}:I${rIdx}`);
      sheet.getCell(`A${rIdx}`).value =
        '..................................................................................................................................................................................................................................';
      sheet.getCell(`A${rIdx}`).font = { name: 'Times New Roman', italic: true, size: 11 };
      sheet.getRow(rIdx).height = 20;
      rIdx += 2;

      sheet.mergeCells(`E${rIdx}:I${rIdx}`);
      sheet.getCell(`E${rIdx}`).value = `${branch?.name || '.............'}, ngày ${vnDay} tháng ${vnMonth} năm ${vnYear}`;
      sheet.getCell(`E${rIdx}`).font = { name: 'Times New Roman', italic: true, size: 11 };
      sheet.getCell(`E${rIdx}`).alignment = { horizontal: 'center', vertical: 'middle' };
      sheet.getRow(rIdx).height = 20;
      rIdx++;

      sheet.mergeCells(`A${rIdx}:D${rIdx}`);
      sheet.getCell(`A${rIdx}`).value = 'NGƯỜI KIỂM KÊ';
      sheet.getCell(`A${rIdx}`).font = { name: 'Times New Roman', bold: true, size: 12 };
      sheet.getCell(`A${rIdx}`).alignment = { horizontal: 'center', vertical: 'middle' };

      sheet.mergeCells(`E${rIdx}:I${rIdx}`);
      sheet.getCell(`E${rIdx}`).value = 'GIÁM ĐỐC CHI NHÁNH ĐƠN VỊ';
      sheet.getCell(`E${rIdx}`).font = { name: 'Times New Roman', bold: true, size: 12 };
      sheet.getCell(`E${rIdx}`).alignment = { horizontal: 'center', vertical: 'middle' };
      sheet.getRow(rIdx).height = 22;
      rIdx++;

      sheet.mergeCells(`A${rIdx}:D${rIdx}`);
      sheet.getCell(`A${rIdx}`).value = '(Ký, ghi rõ họ tên)';
      sheet.getCell(`A${rIdx}`).font = { name: 'Times New Roman', italic: true, size: 10 };
      sheet.getCell(`A${rIdx}`).alignment = { horizontal: 'center', vertical: 'middle' };

      sheet.mergeCells(`E${rIdx}:I${rIdx}`);
      sheet.getCell(`E${rIdx}`).value = '(Ký, đóng dấu và ghi rõ họ tên)';
      sheet.getCell(`E${rIdx}`).font = { name: 'Times New Roman', italic: true, size: 10 };
      sheet.getCell(`E${rIdx}`).alignment = { horizontal: 'center', vertical: 'middle' };
      sheet.getRow(rIdx).height = 18;

      rIdx += 5;
      sheet.mergeCells(`A${rIdx}:D${rIdx}`);
      sheet.getCell(`A${rIdx}`).value = 'Họ và tên: .............................................................';
      sheet.getCell(`A${rIdx}`).font = { name: 'Times New Roman', size: 11 };
      sheet.getCell(`A${rIdx}`).alignment = { horizontal: 'center', vertical: 'middle' };

      sheet.mergeCells(`E${rIdx}:I${rIdx}`);
      sheet.getCell(`E${rIdx}`).value = 'Họ và tên: .............................................................';
      sheet.getCell(`E${rIdx}`).font = { name: 'Times New Roman', size: 11 };
      sheet.getCell(`E${rIdx}`).alignment = { horizontal: 'center', vertical: 'middle' };
      sheet.getRow(rIdx).height = 22;
    };

    if (mode === 'checklist') {
      const stockByItemSize = new Map<string, number>();
      const stockByItemTotal = new Map<string, number>();
      for (const u of filteredUniforms) {
        const iName = String(u.itemName || '').trim().toLowerCase();
        const sz = String(u.size || 'Freesize').trim().toUpperCase();
        const qty = Number(u.currentStock) || 0;
        stockByItemSize.set(`${iName}|${sz}`, (stockByItemSize.get(`${iName}|${sz}`) || 0) + qty);
        stockByItemTotal.set(iName, (stockByItemTotal.get(iName) || 0) + qty);
      }

      const getBookQty = (itemName: string, size: string) => {
        const key = `${itemName.toLowerCase()}|${size.toUpperCase()}`;
        return stockByItemSize.has(key) ? stockByItemSize.get(key)! : 0;
      };

      const detailedRows = [
        ...['S', 'M', 'L', 'XL', 'XXL', '3XL', '4XL', 'NC1', 'NC2', 'NC3'].map((sz) => ({
          groupName: 'Áo',
          itemName: 'Áo thun Nam Thắng',
          size: sz,
          unit: 'Cái',
          bookQty: getBookQty('Áo thun Nam Thắng', sz),
        })),
        ...['S', 'M', 'L', 'XL', 'XXL', '3XL', 'NC1', 'NC2', 'NC3'].map((sz) => ({
          groupName: 'Áo',
          itemName: 'Áo sơ mi nam',
          size: sz,
          unit: 'Cái',
          bookQty: getBookQty('Áo sơ mi nam', sz),
        })),
        ...['S', 'M', 'L', 'XL', 'XXL', '3XL'].map((sz) => ({
          groupName: 'Áo',
          itemName: 'Áo sơ mi nữ',
          size: sz,
          unit: 'Cái',
          bookQty: getBookQty('Áo sơ mi nữ', sz),
        })),
        ...['S', 'M', 'L', 'XL', 'XXL', '3XL'].map((sz) => ({
          groupName: 'Áo',
          itemName: 'Áo quần bảo hộ kỹ thuật',
          size: sz,
          unit: 'Bộ',
          bookQty: getBookQty('Áo quần bảo hộ kỹ thuật', sz),
        })),
        ...['27', '28', '29', '30', '31', '32', '33', '34', '36', 'S', 'M', 'L', 'XL', 'XXL'].map((sz) => ({
          groupName: 'Quần',
          itemName: 'Quần tây',
          size: sz,
          unit: 'Cái',
          bookQty: getBookQty('Quần tây', sz),
        })),
        { groupName: 'Phụ kiện khác', itemName: 'Nón kết Nam Thắng', size: 'Freesize', unit: 'Cái', bookQty: getBookQty('Nón kết Nam Thắng', 'Freesize') },
        { groupName: 'Phụ kiện khác', itemName: 'Cavat', size: 'Freesize', unit: 'Cái', bookQty: getBookQty('Cavat', 'Freesize') },
        { groupName: 'Phụ kiện khác', itemName: 'Bộ bảng tên', size: 'Freesize', unit: 'Bộ', bookQty: getBookQty('Bộ bảng tên', 'Freesize') },
        { groupName: 'Phụ kiện khác', itemName: 'Vải áo trắng + váy đỏ', size: 'Freesize', unit: 'Bộ', bookQty: getBookQty('Vải áo trắng + váy đỏ', 'Freesize') },
        { groupName: 'Phụ kiện khác', itemName: 'Khăn lau xe', size: 'Freesize', unit: 'Cái', bookQty: getBookQty('Khăn lau xe', 'Freesize') },
        { groupName: 'Phụ kiện khác', itemName: 'Dù', size: 'Freesize', unit: 'Cái', bookQty: getBookQty('Dù', 'Freesize') },
        { groupName: 'Phụ kiện khác', itemName: 'Card', size: 'Freesize', unit: 'Hộp', bookQty: getBookQty('Card', 'Freesize') },
        { groupName: 'Phụ kiện khác', itemName: 'Túi Nam Thắng', size: 'Freesize', unit: 'Cái', bookQty: getBookQty('Túi Nam Thắng', 'Freesize') },
        { groupName: 'Phụ kiện khác', itemName: 'Nón bảo hiểm', size: 'Freesize', unit: 'Cái', bookQty: getBookQty('Nón bảo hiểm', 'Freesize') },
        { groupName: 'Phụ kiện khác', itemName: 'Áo mưa', size: 'Freesize', unit: 'Cái', bookQty: getBookQty('Áo mưa', 'Freesize') },
        { groupName: 'Khác (nếu có)', itemName: '', size: '', unit: '', bookQty: '' },
        { groupName: 'Khác (nếu có)', itemName: '', size: '', unit: '', bookQty: '' },
      ];

      const compactRows = [
        { groupName: 'Áo', itemName: 'Áo thun Nam Thắng', size: 'Tất cả size', unit: 'Cái', isBoldItem: true, bookQty: stockByItemTotal.get('áo thun nam thắng') || 0 },
        { groupName: 'Áo', itemName: 'Áo sơ mi nam', size: 'Tất cả size', unit: 'Cái', isBoldItem: true, bookQty: stockByItemTotal.get('áo sơ mi nam') || 0 },
        { groupName: 'Áo', itemName: 'Áo sơ mi nữ', size: 'Tất cả size', unit: 'Cái', isBoldItem: true, bookQty: stockByItemTotal.get('áo sơ mi nữ') || 0 },
        { groupName: 'Áo', itemName: 'Áo quần bảo hộ kỹ thuật', size: 'Tất cả size', unit: 'Bộ', isBoldItem: true, bookQty: stockByItemTotal.get('áo quần bảo hộ kỹ thuật') || 0 },
        { groupName: 'Quần', itemName: 'Quần tây', size: 'Tất cả size', unit: 'Cái', isBoldItem: true, bookQty: stockByItemTotal.get('quần tây') || 0 },
        { groupName: 'Phụ kiện khác', itemName: 'Nón kết Nam Thắng', size: 'Freesize', unit: 'Cái', isBoldItem: true, bookQty: stockByItemTotal.get('nón kết nam thắng') || 0 },
        { groupName: 'Phụ kiện khác', itemName: 'Cavat', size: 'Freesize', unit: 'Cái', isBoldItem: true, bookQty: stockByItemTotal.get('cavat') || 0 },
        { groupName: 'Phụ kiện khác', itemName: 'Bộ bảng tên', size: 'Freesize', unit: 'Bộ', isBoldItem: true, bookQty: stockByItemTotal.get('bộ bảng tên') || 0 },
        { groupName: 'Phụ kiện khác', itemName: 'Vải áo trắng + váy đỏ', size: 'Freesize', unit: 'Bộ', isBoldItem: true, bookQty: stockByItemTotal.get('vải áo trắng + váy đỏ') || 0 },
        { groupName: 'Phụ kiện khác', itemName: 'Khăn lau xe', size: 'Freesize', unit: 'Cái', isBoldItem: true, bookQty: stockByItemTotal.get('khăn lau xe') || 0 },
        { groupName: 'Phụ kiện khác', itemName: 'Dù', size: 'Freesize', unit: 'Cái', isBoldItem: true, bookQty: stockByItemTotal.get('dù') || 0 },
        { groupName: 'Phụ kiện khác', itemName: 'Card', size: 'Freesize', unit: 'Hộp', isBoldItem: true, bookQty: stockByItemTotal.get('card') || 0 },
        { groupName: 'Phụ kiện khác', itemName: 'Túi Nam Thắng', size: 'Freesize', unit: 'Cái', isBoldItem: true, bookQty: stockByItemTotal.get('túi nam thắng') || 0 },
        { groupName: 'Phụ kiện khác', itemName: 'Nón bảo hiểm', size: 'Freesize', unit: 'Cái', isBoldItem: true, bookQty: stockByItemTotal.get('nón bảo hiểm') || 0 },
        { groupName: 'Phụ kiện khác', itemName: 'Áo mưa', size: 'Freesize', unit: 'Cái', isBoldItem: true, bookQty: stockByItemTotal.get('áo mưa') || 0 },
        { groupName: 'Khác (nếu có)', itemName: '', size: '', unit: '', bookQty: '' },
        { groupName: 'Khác (nếu có)', itemName: '', size: '', unit: '', bookQty: '' },
      ];

      addChecklistSheet(workbook, '1_Kiem_Ke_Chi_Tiet_Theo_Size', detailedRows);
      addChecklistSheet(workbook, '2_Mau_Kiem_Ke_Tong_Hop_1_Trang', compactRows);

      const checklistBuffer = await workbook.xlsx.writeBuffer();
      const checklistFileName = `Bien_Ban_Kiem_Ke_Dong_Phuc_${branch?.code || 'ChiNhanh'}_${vnDay}${vnMonth}${vnYear}.xlsx`;

      return new NextResponse(checklistBuffer as BodyInit, {
        status: 200,
        headers: {
          'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          'Content-Disposition': `attachment; filename="${checklistFileName}"`,
        },
      });
    }

    if (mode === 'import-minutes') {
      const importDateParam = (searchParams.get('date') || '').trim();
      const notesParam = (searchParams.get('notes') || '').trim();
      const rawItemsParam = (searchParams.get('items') || '').trim();

      let impDay = vnDay;
      let impMonth = vnMonth;
      let impYear = vnYear;
      if (/^\d{4}-\d{2}-\d{2}$/.test(importDateParam)) {
        const [y, m, d] = importDateParam.split('-');
        impYear = y;
        impMonth = m;
        impDay = d;
      }

      let parsedRows: Array<{
        groupName?: string;
        itemName: string;
        size: string;
        unit?: string;
        quantity: number;
        notes?: string;
      }> = [];
      if (rawItemsParam) {
        try {
          const arr = JSON.parse(rawItemsParam);
          if (Array.isArray(arr)) {
            parsedRows = arr.filter((r) => r && r.itemName);
          }
        } catch {}
      }

      if (parsedRows.length === 0) {
        parsedRows = [
          { groupName: 'Áo', itemName: 'Áo thun Nam Thắng', size: 'L', unit: 'Cái', quantity: 0 },
          { groupName: 'Áo', itemName: 'Áo sơ mi nam', size: 'L', unit: 'Cái', quantity: 0 },
          { groupName: 'Quần', itemName: 'Quần tây', size: '30', unit: 'Cái', quantity: 0 },
          { groupName: 'Phụ kiện khác', itemName: 'Nón kết Nam Thắng', size: 'Freesize', unit: 'Cái', quantity: 0 },
          { groupName: '', itemName: '', size: '', unit: '', quantity: 0 },
        ];
      }

      const sheet = workbook.addWorksheet('Bien_Ban_Nhap_Kho', {
        pageSetup: {
          paperSize: 9,
          orientation: 'portrait',
          fitToPage: true,
          fitToWidth: 1,
          fitToHeight: 0,
          margins: { left: 0.4, right: 0.4, top: 0.5, bottom: 0.5, header: 0.2, footer: 0.2 },
        },
      });

      sheet.columns = [
        { key: 'stt', width: 7 },
        { key: 'groupName', width: 20 },
        { key: 'itemName', width: 32 },
        { key: 'size', width: 15 },
        { key: 'unit', width: 13 },
        { key: 'quantity', width: 18 },
        { key: 'notes', width: 30 },
      ];

      sheet.mergeCells('A1:C1');
      sheet.getCell('A1').value = 'TẬP ĐOÀN NAM THẮNG';
      sheet.getCell('A1').font = { name: 'Times New Roman', bold: true, size: 12, color: { argb: 'FF1B5E20' } };
      sheet.getCell('A1').alignment = { horizontal: 'center', vertical: 'middle' };

      sheet.mergeCells('D1:G1');
      sheet.getCell('D1').value = 'CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM';
      sheet.getCell('D1').font = { name: 'Times New Roman', bold: true, size: 12 };
      sheet.getCell('D1').alignment = { horizontal: 'center', vertical: 'middle' };

      sheet.mergeCells('A2:C2');
      sheet.getCell('A2').value = `Chi nhánh / Đơn vị: ${branchTitle}`;
      sheet.getCell('A2').font = { name: 'Times New Roman', bold: true, size: 11 };
      sheet.getCell('A2').alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };

      sheet.mergeCells('D2:G2');
      sheet.getCell('D2').value = 'Độc lập - Tự do - Hạnh phúc';
      sheet.getCell('D2').font = { name: 'Times New Roman', bold: true, underline: true, size: 11 };
      sheet.getCell('D2').alignment = { horizontal: 'center', vertical: 'middle' };

      sheet.getRow(1).height = 20;
      sheet.getRow(2).height = 20;

      sheet.mergeCells('A4:G4');
      sheet.getCell('A4').value = 'BIÊN BẢN NHẬP KHO ĐỒNG PHỤC VÀ PHỤ KIỆN';
      sheet.getCell('A4').font = { name: 'Times New Roman', bold: true, size: 15, color: { argb: 'FF1E293B' } };
      sheet.getCell('A4').alignment = { horizontal: 'center', vertical: 'middle' };
      sheet.getRow(4).height = 28;

      const metaRows = [
        `1. Ngày nhập kho: ...... giờ ...... phút, ngày ${impDay} tháng ${impMonth} năm ${impYear}`,
        `2. Đơn vị / Chi nhánh nhập kho: ${branchTitle}${branch?.company?.name ? ` (${branch.company.name})` : ''}`,
        '3. Thành phần tham gia nhận bàn giao và nhập kho gồm có:',
        `   - Người nhập kho: Ông/Bà ${payload.fullName || '....................................................................'} — Chức vụ: .....................................................`,
        '   - Đại diện Ban Giám đốc: Ông/Bà ........................................................ — Chức vụ: Giám đốc Chi nhánh / Đơn vị',
        `4. Nội dung nhập kho: Tiến hành kiểm nhận và nhập kho các mặt hàng đồng phục, phụ kiện tại đơn vị${notesParam ? ` (${notesParam})` : ''} như sau:`,
      ];

      let currentRowIdx = 6;
      for (const text of metaRows) {
        sheet.mergeCells(`A${currentRowIdx}:G${currentRowIdx}`);
        const cell = sheet.getCell(`A${currentRowIdx}`);
        cell.value = text;
        cell.font = {
          name: 'Times New Roman',
          size: 11,
          bold: text.startsWith('1.') || text.startsWith('2.') || text.startsWith('3.') || text.startsWith('4.'),
        };
        cell.alignment = { horizontal: 'left', vertical: 'middle', wrapText: true };
        sheet.getRow(currentRowIdx).height = 20;
        currentRowIdx++;
      }

      currentRowIdx++;
      const headerRowIdx = currentRowIdx;
      const headerRow = sheet.getRow(headerRowIdx);
      headerRow.values = [
        'STT',
        'Nhóm danh mục',
        'Tên đồng phục / Phụ kiện',
        'Kích cỡ\n(Size)',
        'Đơn vị\ntính',
        'Số lượng\nnhập kho',
        'Ghi chú',
      ];
      headerRow.height = 30;
      headerRow.eachCell((cell) => {
        cell.font = { name: 'Times New Roman', bold: true, size: 11, color: { argb: 'FFFFFFFF' } };
        cell.fill = {
          type: 'pattern',
          pattern: 'solid',
          fgColor: { argb: 'FF33691E' },
        };
        cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
        cell.border = {
          top: { style: 'thin', color: { argb: 'FF1B5E20' } },
          left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
          bottom: { style: 'thin', color: { argb: 'FF1B5E20' } },
          right: { style: 'thin', color: { argb: 'FFCBD5E1' } },
        };
      });

      const firstDataRowIdx = headerRowIdx + 1;
      let rIdx = firstDataRowIdx;

      parsedRows.forEach((item, idx) => {
        const row = sheet.getRow(rIdx);
        const qtyVal = Number(item.quantity) || 0;
        row.values = [
          idx + 1,
          item.groupName || '',
          item.itemName || '',
          item.size || 'Freesize',
          item.unit || 'Cái',
          qtyVal,
          item.notes || notesParam || '',
        ];
        row.height = 22;

        row.eachCell({ includeEmpty: true }, (cell, colNumber) => {
          cell.font = {
            name: 'Times New Roman',
            size: 11,
            bold: colNumber === 3 || colNumber === 6,
          };
          cell.alignment = {
            vertical: 'middle',
            horizontal:
              colNumber === 1 || colNumber === 4 || colNumber === 5
                ? 'center'
                : colNumber === 6
                ? 'right'
                : 'left',
            wrapText: true,
          };
          if (colNumber === 6) {
            cell.numFmt = '#,##0';
          }
          cell.border = {
            top: { style: 'thin', color: { argb: 'FFCBD5E1' } },
            left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
            bottom: { style: 'thin', color: { argb: 'FFCBD5E1' } },
            right: { style: 'thin', color: { argb: 'FFCBD5E1' } },
          };
        });
        rIdx++;
      });

      const lastDataRowIdx = rIdx - 1;
      const totalRow = sheet.getRow(rIdx);
      sheet.mergeCells(`A${rIdx}:E${rIdx}`);
      totalRow.getCell(1).value = 'TỔNG CỘNG SỐ LƯỢNG NHẬP KHO';
      totalRow.getCell(6).value = { formula: `SUM(F${firstDataRowIdx}:F${lastDataRowIdx})` };
      totalRow.getCell(7).value = '';
      totalRow.height = 25;

      for (let c = 1; c <= 7; c++) {
        const cell = totalRow.getCell(c);
        cell.font = { name: 'Times New Roman', bold: true, size: 11, color: { argb: 'FF1E293B' } };
        cell.fill = {
          type: 'pattern',
          pattern: 'solid',
          fgColor: { argb: 'FFF1F8E9' },
        };
        cell.alignment = {
          vertical: 'middle',
          horizontal: c <= 5 ? 'center' : c === 6 ? 'right' : 'left',
        };
        if (c === 6) {
          cell.numFmt = '#,##0';
        }
        cell.border = {
          top: { style: 'thin', color: { argb: 'FF689F38' } },
          left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
          bottom: { style: 'double', color: { argb: 'FF33691E' } },
          right: { style: 'thin', color: { argb: 'FFCBD5E1' } },
        };
      }

      rIdx += 2;
      sheet.mergeCells(`A${rIdx}:G${rIdx}`);
      sheet.getCell(`A${rIdx}`).value =
        'Biên bản được lập thành 02 bản có giá trị pháp lý như nhau, đã kiểm đếm thực tế đúng chủng loại, kích cỡ và số lượng nêu trên.';
      sheet.getCell(`A${rIdx}`).font = { name: 'Times New Roman', italic: true, size: 11 };
      sheet.getRow(rIdx).height = 20;
      rIdx += 2;

      sheet.mergeCells(`D${rIdx}:G${rIdx}`);
      sheet.getCell(`D${rIdx}`).value = `${branch?.name || '.............'}, ngày ${impDay} tháng ${impMonth} năm ${impYear}`;
      sheet.getCell(`D${rIdx}`).font = { name: 'Times New Roman', italic: true, size: 11 };
      sheet.getCell(`D${rIdx}`).alignment = { horizontal: 'center', vertical: 'middle' };
      sheet.getRow(rIdx).height = 20;
      rIdx++;

      sheet.mergeCells(`A${rIdx}:C${rIdx}`);
      sheet.getCell(`A${rIdx}`).value = 'NGƯỜI NHẬP KHO';
      sheet.getCell(`A${rIdx}`).font = { name: 'Times New Roman', bold: true, size: 12 };
      sheet.getCell(`A${rIdx}`).alignment = { horizontal: 'center', vertical: 'middle' };

      sheet.mergeCells(`D${rIdx}:G${rIdx}`);
      sheet.getCell(`D${rIdx}`).value = 'GIÁM ĐỐC CHI NHÁNH ĐƠN VỊ';
      sheet.getCell(`D${rIdx}`).font = { name: 'Times New Roman', bold: true, size: 12 };
      sheet.getCell(`D${rIdx}`).alignment = { horizontal: 'center', vertical: 'middle' };
      sheet.getRow(rIdx).height = 22;
      rIdx++;

      sheet.mergeCells(`A${rIdx}:C${rIdx}`);
      sheet.getCell(`A${rIdx}`).value = '(Ký, ghi rõ họ tên)';
      sheet.getCell(`A${rIdx}`).font = { name: 'Times New Roman', italic: true, size: 10 };
      sheet.getCell(`A${rIdx}`).alignment = { horizontal: 'center', vertical: 'middle' };

      sheet.mergeCells(`D${rIdx}:G${rIdx}`);
      sheet.getCell(`D${rIdx}`).value = '(Ký, đóng dấu và ghi rõ họ tên)';
      sheet.getCell(`D${rIdx}`).font = { name: 'Times New Roman', italic: true, size: 10 };
      sheet.getCell(`D${rIdx}`).alignment = { horizontal: 'center', vertical: 'middle' };
      sheet.getRow(rIdx).height = 18;

      rIdx += 5;
      sheet.mergeCells(`A${rIdx}:C${rIdx}`);
      sheet.getCell(`A${rIdx}`).value = `Họ và tên: ${payload.fullName || '.............................................................'}`;
      sheet.getCell(`A${rIdx}`).font = { name: 'Times New Roman', bold: Boolean(payload.fullName), size: 11 };
      sheet.getCell(`A${rIdx}`).alignment = { horizontal: 'center', vertical: 'middle' };

      sheet.mergeCells(`D${rIdx}:G${rIdx}`);
      sheet.getCell(`D${rIdx}`).value = 'Họ và tên: .............................................................';
      sheet.getCell(`D${rIdx}`).font = { name: 'Times New Roman', size: 11 };
      sheet.getCell(`D${rIdx}`).alignment = { horizontal: 'center', vertical: 'middle' };
      sheet.getRow(rIdx).height = 22;

      const importMinutesBuffer = await workbook.xlsx.writeBuffer();
      const importMinutesFileName = `Bien_Ban_Nhap_Kho_Dong_Phuc_${branch?.code || 'ChiNhanh'}_${impDay}${impMonth}${impYear}.xlsx`;

      return new NextResponse(importMinutesBuffer as BodyInit, {
        status: 200,
        headers: {
          'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          'Content-Disposition': `attachment; filename="${importMinutesFileName}"`,
        },
      });
    }

    if (mode === 'issue-minutes') {
      const issueDateParam = (searchParams.get('date') || '').trim();
      const notesParam = (searchParams.get('notes') || '').trim();
      const rawItemsParam = (searchParams.get('items') || '').trim();

      let issDay = vnDay;
      let issMonth = vnMonth;
      let issYear = vnYear;
      if (/^\d{4}-\d{2}-\d{2}$/.test(issueDateParam)) {
        const [y, m, d] = issueDateParam.split('-');
        issYear = y;
        issMonth = m;
        issDay = d;
      }

      let parsedRows: Array<{
        employeeCode?: string;
        employeeName?: string;
        itemName: string;
        size: string;
        unit?: string;
        quantity: number;
        notes?: string;
      }> = [];
      if (rawItemsParam) {
        try {
          const arr = JSON.parse(rawItemsParam);
          if (Array.isArray(arr)) {
            parsedRows = arr
              .filter((r) => r && (r.itemName || r.employeeName))
              .map((r) => ({
                ...r,
                employeeCode: r.employeeCode ? String(r.employeeCode).trim().toUpperCase() : '',
                employeeName: r.employeeName ? String(r.employeeName).trim().toUpperCase() : '',
              }));
          }
        } catch {}
      }

      if (parsedRows.length === 0) {
        parsedRows = [
          { employeeCode: '', employeeName: '', itemName: 'Áo thun Nam Thắng', size: 'L', unit: 'Cái', quantity: 1 },
          { employeeCode: '', employeeName: '', itemName: 'Quần tây', size: '30', unit: 'Cái', quantity: 1 },
          { employeeCode: '', employeeName: '', itemName: 'Nón kết Nam Thắng', size: 'Freesize', unit: 'Cái', quantity: 1 },
          { employeeCode: '', employeeName: '', itemName: '', size: '', unit: '', quantity: 0 },
        ];
      }

      const sheet = workbook.addWorksheet('Bien_Ban_Cap_Phat', {
        pageSetup: {
          paperSize: 9,
          orientation: 'portrait',
          fitToPage: true,
          fitToWidth: 1,
          fitToHeight: 0,
          margins: { left: 0.4, right: 0.4, top: 0.5, bottom: 0.5, header: 0.2, footer: 0.2 },
        },
      });

      sheet.columns = [
        { key: 'stt', width: 6 },
        { key: 'employeeCode', width: 14 },
        { key: 'employeeName', width: 26 },
        { key: 'itemName', width: 28 },
        { key: 'size', width: 13 },
        { key: 'unit', width: 11 },
        { key: 'quantity', width: 14 },
        { key: 'signature', width: 22 },
        { key: 'notes', width: 22 },
      ];

      sheet.mergeCells('A1:D1');
      sheet.getCell('A1').value = 'TẬP ĐOÀN NAM THẮNG';
      sheet.getCell('A1').font = { name: 'Times New Roman', bold: true, size: 12, color: { argb: 'FF1B5E20' } };
      sheet.getCell('A1').alignment = { horizontal: 'center', vertical: 'middle' };

      sheet.mergeCells('E1:I1');
      sheet.getCell('E1').value = 'CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM';
      sheet.getCell('E1').font = { name: 'Times New Roman', bold: true, size: 12 };
      sheet.getCell('E1').alignment = { horizontal: 'center', vertical: 'middle' };

      sheet.mergeCells('A2:D2');
      sheet.getCell('A2').value = `Chi nhánh / Đơn vị: ${branchTitle}`;
      sheet.getCell('A2').font = { name: 'Times New Roman', bold: true, size: 11 };
      sheet.getCell('A2').alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };

      sheet.mergeCells('E2:I2');
      sheet.getCell('E2').value = 'Độc lập - Tự do - Hạnh phúc';
      sheet.getCell('E2').font = { name: 'Times New Roman', bold: true, underline: true, size: 11 };
      sheet.getCell('E2').alignment = { horizontal: 'center', vertical: 'middle' };

      sheet.getRow(1).height = 20;
      sheet.getRow(2).height = 20;

      sheet.mergeCells('A4:I4');
      sheet.getCell('A4').value = 'BIÊN BẢN CẤP PHÁT ĐỒNG PHỤC VÀ PHỤ KIỆN';
      sheet.getCell('A4').font = { name: 'Times New Roman', bold: true, size: 15, color: { argb: 'FF1E293B' } };
      sheet.getCell('A4').alignment = { horizontal: 'center', vertical: 'middle' };
      sheet.getRow(4).height = 28;

      const metaRows = [
        `1. Ngày cấp phát: ...... giờ ...... phút, ngày ${issDay} tháng ${issMonth} năm ${issYear}`,
        `2. Đơn vị / Chi nhánh cấp phát: ${branchTitle}${branch?.company?.name ? ` (${branch.company.name})` : ''}`,
        '3. Thành phần tham gia bàn giao và cấp phát gồm có:',
        `   - Người cấp phát: Ông/Bà ${payload.fullName || '....................................................................'} — Chức vụ: .....................................................`,
        '   - Đại diện Ban Giám đốc: Ông/Bà ........................................................ — Chức vụ: Giám đốc Chi nhánh / Đơn vị',
        `4. Nội dung cấp phát: Tiến hành xuất kho và bàn giao cấp phát các mặt hàng đồng phục, phụ kiện cho cán bộ nhân viên tại đơn vị${notesParam ? ` (${notesParam})` : ''} theo danh sách chi tiết dưới đây:`,
      ];

      let currentRowIdx = 6;
      for (const text of metaRows) {
        sheet.mergeCells(`A${currentRowIdx}:I${currentRowIdx}`);
        const cell = sheet.getCell(`A${currentRowIdx}`);
        cell.value = text;
        cell.font = {
          name: 'Times New Roman',
          size: 11,
          bold: text.startsWith('1.') || text.startsWith('2.') || text.startsWith('3.') || text.startsWith('4.'),
        };
        cell.alignment = { horizontal: 'left', vertical: 'middle', wrapText: true };
        sheet.getRow(currentRowIdx).height = 20;
        currentRowIdx++;
      }

      currentRowIdx++;
      const headerRowIdx = currentRowIdx;
      const headerRow = sheet.getRow(headerRowIdx);
      headerRow.values = [
        'STT',
        'Mã nhân viên',
        'Họ và tên người nhận',
        'Tên đồng phục / Phụ kiện\nđược cấp phát',
        'Kích cỡ\n(Size)',
        'Đơn vị\ntính',
        'Số lượng\ncấp phát',
        'Ký tên xác nhận\n(Đã nhận đủ)',
        'Ghi chú',
      ];
      headerRow.height = 32;
      headerRow.eachCell((cell) => {
        cell.font = { name: 'Times New Roman', bold: true, size: 11, color: { argb: 'FFFFFFFF' } };
        cell.fill = {
          type: 'pattern',
          pattern: 'solid',
          fgColor: { argb: 'FF33691E' },
        };
        cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
        cell.border = {
          top: { style: 'thin', color: { argb: 'FF1B5E20' } },
          left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
          bottom: { style: 'thin', color: { argb: 'FF1B5E20' } },
          right: { style: 'thin', color: { argb: 'FFCBD5E1' } },
        };
      });

      const firstDataRowIdx = headerRowIdx + 1;
      let rIdx = firstDataRowIdx;

      parsedRows.forEach((item, idx) => {
        const row = sheet.getRow(rIdx);
        const qtyVal = Number(item.quantity) || 0;
        row.values = [
          idx + 1,
          item.employeeCode ? String(item.employeeCode).trim().toUpperCase() : '',
          item.employeeName ? String(item.employeeName).trim().toUpperCase() : '',
          item.itemName || '',
          item.size || 'Freesize',
          item.unit || 'Bộ',
          qtyVal,
          '',
          item.notes || notesParam || '',
        ];
        row.height = 28;

        row.eachCell({ includeEmpty: true }, (cell, colNumber) => {
          cell.font = {
            name: 'Times New Roman',
            size: 11,
            bold: colNumber === 3 || colNumber === 7,
          };
          cell.alignment = {
            vertical: 'middle',
            horizontal:
              colNumber === 1 || colNumber === 2 || colNumber === 5 || colNumber === 6 || colNumber === 8
                ? 'center'
                : colNumber === 7
                ? 'right'
                : 'left',
            wrapText: true,
          };
          if (colNumber === 7) {
            cell.numFmt = '#,##0';
          }
          cell.border = {
            top: { style: 'thin', color: { argb: 'FFCBD5E1' } },
            left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
            bottom: { style: 'thin', color: { argb: 'FFCBD5E1' } },
            right: { style: 'thin', color: { argb: 'FFCBD5E1' } },
          };
        });
        rIdx++;
      });

      const lastDataRowIdx = rIdx - 1;
      const totalRow = sheet.getRow(rIdx);
      sheet.mergeCells(`A${rIdx}:F${rIdx}`);
      totalRow.getCell(1).value = 'TỔNG CỘNG SỐ LƯỢNG CẤP PHÁT';
      totalRow.getCell(7).value = { formula: `SUM(G${firstDataRowIdx}:G${lastDataRowIdx})` };
      totalRow.getCell(8).value = '';
      totalRow.getCell(9).value = '';
      totalRow.height = 25;

      for (let c = 1; c <= 9; c++) {
        const cell = totalRow.getCell(c);
        cell.font = { name: 'Times New Roman', bold: true, size: 11, color: { argb: 'FF1E293B' } };
        cell.fill = {
          type: 'pattern',
          pattern: 'solid',
          fgColor: { argb: 'FFF1F8E9' },
        };
        cell.alignment = {
          vertical: 'middle',
          horizontal: c <= 6 ? 'center' : c === 7 ? 'right' : 'left',
        };
        if (c === 7) {
          cell.numFmt = '#,##0';
        }
        cell.border = {
          top: { style: 'thin', color: { argb: 'FF689F38' } },
          left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
          bottom: { style: 'double', color: { argb: 'FF33691E' } },
          right: { style: 'thin', color: { argb: 'FFCBD5E1' } },
        };
      }

      rIdx += 2;
      sheet.mergeCells(`A${rIdx}:I${rIdx}`);
      sheet.getCell(`A${rIdx}`).value =
        'Người nhận đã kiểm tra đúng chủng loại, kích cỡ (Size), nhận đủ số lượng nêu trên và cam kết sử dụng, bảo quản đồng phục đúng quy định của Tập đoàn.';
      sheet.getCell(`A${rIdx}`).font = { name: 'Times New Roman', italic: true, size: 11 };
      sheet.getRow(rIdx).height = 20;
      rIdx += 2;

      sheet.mergeCells(`E${rIdx}:I${rIdx}`);
      sheet.getCell(`E${rIdx}`).value = `${branch?.name || '.............'}, ngày ${issDay} tháng ${issMonth} năm ${issYear}`;
      sheet.getCell(`E${rIdx}`).font = { name: 'Times New Roman', italic: true, size: 11 };
      sheet.getCell(`E${rIdx}`).alignment = { horizontal: 'center', vertical: 'middle' };
      sheet.getRow(rIdx).height = 20;
      rIdx++;

      sheet.mergeCells(`A${rIdx}:D${rIdx}`);
      sheet.getCell(`A${rIdx}`).value = 'NGƯỜI CẤP';
      sheet.getCell(`A${rIdx}`).font = { name: 'Times New Roman', bold: true, size: 12 };
      sheet.getCell(`A${rIdx}`).alignment = { horizontal: 'center', vertical: 'middle' };

      sheet.mergeCells(`E${rIdx}:I${rIdx}`);
      sheet.getCell(`E${rIdx}`).value = 'GIÁM ĐỐC CHI NHÁNH';
      sheet.getCell(`E${rIdx}`).font = { name: 'Times New Roman', bold: true, size: 12 };
      sheet.getCell(`E${rIdx}`).alignment = { horizontal: 'center', vertical: 'middle' };
      sheet.getRow(rIdx).height = 22;
      rIdx++;

      sheet.mergeCells(`A${rIdx}:D${rIdx}`);
      sheet.getCell(`A${rIdx}`).value = '(Ký, ghi rõ họ tên)';
      sheet.getCell(`A${rIdx}`).font = { name: 'Times New Roman', italic: true, size: 10 };
      sheet.getCell(`A${rIdx}`).alignment = { horizontal: 'center', vertical: 'middle' };

      sheet.mergeCells(`E${rIdx}:I${rIdx}`);
      sheet.getCell(`E${rIdx}`).value = '(Ký, đóng dấu và ghi rõ họ tên)';
      sheet.getCell(`E${rIdx}`).font = { name: 'Times New Roman', italic: true, size: 10 };
      sheet.getCell(`E${rIdx}`).alignment = { horizontal: 'center', vertical: 'middle' };
      sheet.getRow(rIdx).height = 18;

      rIdx += 5;
      sheet.mergeCells(`A${rIdx}:D${rIdx}`);
      sheet.getCell(`A${rIdx}`).value = `Họ và tên: ${payload.fullName || '.............................................................'}`;
      sheet.getCell(`A${rIdx}`).font = { name: 'Times New Roman', bold: Boolean(payload.fullName), size: 11 };
      sheet.getCell(`A${rIdx}`).alignment = { horizontal: 'center', vertical: 'middle' };

      sheet.mergeCells(`E${rIdx}:I${rIdx}`);
      sheet.getCell(`E${rIdx}`).value = 'Họ và tên: .............................................................';
      sheet.getCell(`E${rIdx}`).font = { name: 'Times New Roman', size: 11 };
      sheet.getCell(`E${rIdx}`).alignment = { horizontal: 'center', vertical: 'middle' };
      sheet.getRow(rIdx).height = 22;

      const issueMinutesBuffer = await workbook.xlsx.writeBuffer();
      const issueMinutesFileName = `Bien_Ban_Cap_Phat_Dong_Phuc_${branch?.code || 'ChiNhanh'}_${issDay}${issMonth}${issYear}.xlsx`;

      return new NextResponse(issueMinutesBuffer as BodyInit, {
        status: 200,
        headers: {
          'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          'Content-Disposition': `attachment; filename="${issueMinutesFileName}"`,
        },
      });
    }

    // Sheet 1: Lịch sử Nhập kho
    const importSheet = workbook.addWorksheet('1_Lich_Su_Nhap_Kho');
    importSheet.mergeCells('A1:H1');
    importSheet.getCell('A1').value = `BÁO CÁO LỊCH SỬ NHẬP KHO ĐỒNG PHỤC - ${branchTitle.toUpperCase()}`;
    importSheet.getCell('A1').font = { bold: true, size: 13, color: { argb: 'FF1E293B' } };
    importSheet.mergeCells('A2:H2');
    importSheet.getCell('A2').value = `Kỳ dữ liệu: ${periodLabel}`;
    importSheet.getCell('A2').font = { italic: true, size: 10, color: { argb: 'FF475569' } };

    importSheet.getRow(4).values = [
      'STT',
      'Ngày / Giờ nhập',
      'Tên đồng phục',
      'Kích cỡ (Size)',
      'Số lượng nhập',
      'Đơn vị tính',
      'Người thao tác nhập',
      'Ghi chú nhập kho',
    ];
    styleHeaderRow(importSheet.getRow(4));
    importRows.forEach((r, idx) => {
      importSheet.addRow([
        idx + 1,
        r.dateTime,
        r.itemName,
        r.size,
        r.quantity,
        r.unit,
        r.handlerName,
        r.notes,
      ]);
    });
    styleDataRows(importSheet, 5);
    importSheet.columns = [
      { width: 6 },
      { width: 22 },
      { width: 28 },
      { width: 14 },
      { width: 16 },
      { width: 12 },
      { width: 24 },
      { width: 36 },
    ];

    // Sheet 2: Lịch sử Điều chuyển
    const transferSheet = workbook.addWorksheet('2_Lich_Su_Dieu_Chuyen');
    transferSheet.mergeCells('A1:I1');
    transferSheet.getCell('A1').value = `BÁO CÁO LỊCH SỬ ĐIỀU CHUYỂN ĐỒNG PHỤC - ${branchTitle.toUpperCase()}`;
    transferSheet.getCell('A1').font = { bold: true, size: 13, color: { argb: 'FF1E293B' } };
    transferSheet.mergeCells('A2:I2');
    transferSheet.getCell('A2').value = `Kỳ dữ liệu: ${periodLabel}`;
    transferSheet.getCell('A2').font = { italic: true, size: 10, color: { argb: 'FF475569' } };

    transferSheet.getRow(4).values = [
      'STT',
      'Ngày / Giờ chuyển',
      'Tên đồng phục',
      'Số lượng',
      'Kho gửi',
      'Kho nhận',
      'Người tạo phiếu',
      'Người xử lý nhận',
      'Trạng thái / Ghi chú',
    ];
    styleHeaderRow(transferSheet.getRow(4));
    transferRows.forEach((r, idx) => {
      transferSheet.addRow([
        idx + 1,
        r.dateTime,
        r.itemName,
        r.quantity,
        r.fromBranch,
        r.toBranch,
        r.senderName,
        r.receiverName,
        r.notes ? `${r.status} (${r.notes})` : r.status,
      ]);
    });
    styleDataRows(transferSheet, 5);
    transferSheet.columns = [
      { width: 6 },
      { width: 22 },
      { width: 28 },
      { width: 12 },
      { width: 24 },
      { width: 24 },
      { width: 22 },
      { width: 22 },
      { width: 28 },
    ];

    // Sheet 3: Lịch sử Cấp phát
    const issueSheet = workbook.addWorksheet('3_Lich_Su_Cap_Phat');
    issueSheet.mergeCells('A1:I1');
    issueSheet.getCell('A1').value = `BÁO CÁO LỊCH SỬ CẤP PHÁT ĐỒNG PHỤC - ${branchTitle.toUpperCase()}`;
    issueSheet.getCell('A1').font = { bold: true, size: 13, color: { argb: 'FF1E293B' } };
    issueSheet.mergeCells('A2:I2');
    issueSheet.getCell('A2').value = `Kỳ dữ liệu: ${periodLabel}`;
    issueSheet.getCell('A2').font = { italic: true, size: 10, color: { argb: 'FF475569' } };

    issueSheet.getRow(4).values = [
      'STT',
      'Ngày / Giờ cấp phát',
      'Mã NV nhận',
      'Họ tên nhân viên nhận',
      'Tên đồng phục',
      'Kích cỡ (Size)',
      'Số lượng cấp',
      'Người thực hiện cấp',
      'Ghi chú',
    ];
    styleHeaderRow(issueSheet.getRow(4));
    issueRows.forEach((r, idx) => {
      issueSheet.addRow([
        idx + 1,
        r.dateTime,
        r.employeeCode ? String(r.employeeCode).trim().toUpperCase() : '',
        r.employeeName ? String(r.employeeName).trim().toUpperCase() : '',
        r.itemName,
        r.size,
        r.quantity,
        r.handlerName,
        r.notes,
      ]);
    });
    styleDataRows(issueSheet, 5);
    issueSheet.columns = [
      { width: 6 },
      { width: 22 },
      { width: 14 },
      { width: 26 },
      { width: 26 },
      { width: 14 },
      { width: 14 },
      { width: 22 },
      { width: 32 },
    ];

    // Sheet 4: Tồn kho hiện tại
    const stockSheet = workbook.addWorksheet('4_Ton_Kho_Hien_Tai');
    stockSheet.mergeCells('A1:F1');
    stockSheet.getCell('A1').value = `BÁO CÁO TỒN KHO ĐỒNG PHỤC HIỆN TẠI - ${branchTitle.toUpperCase()}`;
    stockSheet.getCell('A1').font = { bold: true, size: 13, color: { argb: 'FF1E293B' } };
    stockSheet.getRow(3).values = [
      'STT',
      'Tên đồng phục',
      'Kích cỡ (Size)',
      'Tồn kho hiện tại',
      'Mức tối thiểu quy định',
      'Đơn vị tính',
    ];
    styleHeaderRow(stockSheet.getRow(3));
    filteredUniforms.forEach((u, idx) => {
      stockSheet.addRow([
        idx + 1,
        u.itemName,
        u.size || 'Freesize',
        u.currentStock ?? 0,
        u.minStock ?? 5,
        u.unit || 'Bộ',
      ]);
    });
    styleDataRows(stockSheet, 4);
    stockSheet.columns = [
      { width: 6 },
      { width: 30 },
      { width: 16 },
      { width: 18 },
      { width: 22 },
      { width: 14 },
    ];

    const buffer = await workbook.xlsx.writeBuffer();
    const fileName = `Bao_Cao_Kho_Dong_Phuc_${branch?.code || 'ChiNhanh'}.xlsx`;

    return new NextResponse(buffer as BodyInit, {
      status: 200,
      headers: {
        'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'Content-Disposition': `attachment; filename="${fileName}"`,
      },
    });
  } catch (error: any) {
    return NextResponse.json({ error: error.message || 'Lỗi xuất Excel kho đồng phục' }, { status: 500 });
  }
}

