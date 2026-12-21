import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import ExcelJS from 'exceljs';
import { prisma } from '@/lib/prisma';
import { verifyToken } from '@/lib/auth';
import { formatVNDateTime } from '@/lib/date-format';
import {
  buildCandidateWhereClause,
  computeCandidateAnalytics,
  getCandidateStatusLabel,
  normalizeCandidateStatus,
} from '@/lib/candidates';

export async function POST(req: Request) {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get('token')?.value;
    const payload = token ? verifyToken(token) : null;

    if (!payload) {
      return NextResponse.json({ error: 'Phiên đăng nhập đã hết hạn' }, { status: 401 });
    }

    const body = await req.json().catch(() => ({}));
    const filters = body?.filters || {};

    const baseWhere = await buildCandidateWhereClause(prisma, payload, filters, false);
    const allRows = await prisma.candidate.findMany({
      where: baseWhere,
      include: {
        company: { select: { id: true, code: true, name: true } },
        branch: { select: { id: true, code: true, name: true } },
      },
      orderBy: { createdAt: 'desc' },
    });

    const normalizedRows = allRows.map((r) => ({
      ...r,
      status: normalizeCandidateStatus(r.status),
    }));

    const { summary, unitBreakdown } = computeCandidateAnalytics(normalizedRows);

    const statusFilter = String(filters.status || '').trim();
    const targetStatus =
      statusFilter && statusFilter !== 'ALL' ? normalizeCandidateStatus(statusFilter) : null;
    const exportItems = targetStatus
      ? normalizedRows.filter((r) => r.status === targetStatus)
      : normalizedRows;

    const workbook = new ExcelJS.Workbook();
    workbook.creator = 'Nam Thang Group HRMS';
    workbook.created = new Date();

    // =========================================================================
    // SHEET 1: TỈ LỆ THÀNH CÔNG THEO ĐƠN VỊ
    // =========================================================================
    const summarySheet = workbook.addWorksheet('1_Ti_Le_Thanh_Cong', {
      views: [{ state: 'frozen', ySplit: 1 }],
    });

    const summaryCols = [
      { header: 'STT', key: 'stt', width: 7 },
      { header: 'Đơn vị / Chi nhánh', key: 'unitLabel', width: 28 },
      { header: 'Công ty pháp nhân', key: 'companyName', width: 38 },
      { header: 'Tổng ứng viên', key: 'total', width: 16 },
      { header: 'Chưa nộp hồ sơ', key: 'pending', width: 18 },
      { header: 'Đã liên hệ / Hẹn nộp', key: 'contacted', width: 22 },
      { header: 'Đã nộp hồ sơ (Thành công)', key: 'submitted', width: 26 },
      { header: 'Đã phỏng vấn - Không đạt', key: 'interviewFailed', width: 24 },
      { header: 'Không nộp / Từ chối', key: 'rejected', width: 20 },
      { header: 'Tỉ lệ thành công (%)', key: 'successRateText', width: 22 },
    ];
    summarySheet.columns = summaryCols;

    const sumHeader = summarySheet.getRow(1);
    sumHeader.height = 26;
    sumHeader.eachCell((cell) => {
      cell.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 10, name: 'Arial' };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF558B2F' } };
      cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
      cell.border = {
        top: { style: 'thin', color: { argb: 'FF33691E' } },
        left: { style: 'thin', color: { argb: 'FF33691E' } },
        bottom: { style: 'thin', color: { argb: 'FF33691E' } },
        right: { style: 'thin', color: { argb: 'FF33691E' } },
      };
    });

    unitBreakdown.forEach((u, idx) => {
      const row = summarySheet.addRow({
        stt: idx + 1,
        unitLabel: u.unitLabel,
        companyName: u.companyName,
        total: u.total,
        pending: u.pending,
        contacted: u.contacted,
        submitted: u.submitted,
        interviewFailed: u.interviewFailed,
        rejected: u.rejected,
        successRateText: `${u.successRate}%`,
      });
      row.height = 21;
      row.eachCell({ includeEmpty: true }, (cell, colNumber) => {
        cell.font = {
          size: 10,
          name: 'Arial',
          bold: colNumber === 7 || colNumber === 10,
          color: colNumber === 10 ? { argb: 'FF2E7D32' } : undefined,
        };
        cell.alignment = {
          vertical: 'middle',
          horizontal: colNumber === 2 || colNumber === 3 ? 'left' : 'center',
        };
        cell.border = {
          top: { style: 'thin', color: { argb: 'FFE2E8F0' } },
          left: { style: 'thin', color: { argb: 'FFE2E8F0' } },
          bottom: { style: 'thin', color: { argb: 'FFE2E8F0' } },
          right: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        };
      });
    });

    const totalRow = summarySheet.addRow({
      stt: '',
      unitLabel: 'TỔNG CỘNG TOÀN PHẠM VI',
      companyName: '',
      total: summary.total,
      pending: summary.pending,
      contacted: summary.contacted,
      submitted: summary.submitted,
      interviewFailed: summary.interviewFailed,
      rejected: summary.rejected,
      successRateText: `${summary.successRate}%`,
    });
    totalRow.height = 24;
    totalRow.eachCell({ includeEmpty: true }, (cell, colNumber) => {
      cell.font = { bold: true, size: 10, name: 'Arial', color: { argb: 'FF0F1F0E' } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF1F8E9' } };
      cell.alignment = {
        vertical: 'middle',
        horizontal: colNumber === 2 || colNumber === 3 ? 'left' : 'center',
      };
      cell.border = {
        top: { style: 'medium', color: { argb: 'FF8BC34A' } },
        left: { style: 'thin', color: { argb: 'FFC5E1A5' } },
        bottom: { style: 'medium', color: { argb: 'FF8BC34A' } },
        right: { style: 'thin', color: { argb: 'FFC5E1A5' } },
      };
    });

    // =========================================================================
    // SHEET 2: DANH SÁCH CHI TIẾT ỨNG CỬ VIÊN
    // =========================================================================
    const detailSheet = workbook.addWorksheet('2_Danh_Sach_Ung_Vien', {
      views: [{ state: 'frozen', ySplit: 1 }],
    });

    const detailCols = [
      { header: 'STT', key: 'stt', width: 7 },
      { header: 'Họ và tên ứng viên', key: 'fullName', width: 26 },
      { header: 'Số điện thoại', key: 'phone', width: 16 },
      { header: 'Chi nhánh / Đơn vị', key: 'branchName', width: 22 },
      { header: 'Công ty', key: 'companyName', width: 34 },
      { header: 'Trạng thái hồ sơ', key: 'statusLabel', width: 22 },
      { header: 'Tính thành công', key: 'isSuccess', width: 16 },
      { header: 'Nguồn ứng viên', key: 'source', width: 30 },
      { header: 'Ghi chú (Marketing)', key: 'marketingNotes', width: 34 },
      { header: 'Ghi chú liên hệ (Nhân sự)', key: 'hrNotes', width: 34 },
      { header: 'Người nhập (Marketing)', key: 'createdByName', width: 22 },
      { header: 'Thời gian nhập', key: 'createdAt', width: 19 },
      { header: 'Nhân sự xử lý', key: 'handledByName', width: 22 },
      { header: 'Thời gian liên hệ', key: 'contactedAt', width: 19 },
      { header: 'Thời gian nộp hồ sơ', key: 'submittedAt', width: 19 },
    ];
    detailSheet.columns = detailCols;

    const detailHeader = detailSheet.getRow(1);
    detailHeader.height = 26;
    detailHeader.eachCell((cell) => {
      cell.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 10, name: 'Arial' };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF558B2F' } };
      cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
      cell.border = {
        top: { style: 'thin', color: { argb: 'FF33691E' } },
        left: { style: 'thin', color: { argb: 'FF33691E' } },
        bottom: { style: 'thin', color: { argb: 'FF33691E' } },
        right: { style: 'thin', color: { argb: 'FF33691E' } },
      };
    });

    const centeredDetailCols = new Set([1, 3, 6, 7, 12, 14, 15]);

    exportItems.forEach((c, idx) => {
      const isSubmitted = c.status === 'CANDIDATE_SUBMITTED';
      const row = detailSheet.addRow({
        stt: idx + 1,
        fullName: c.fullName || '',
        phone: c.phone || '',
        branchName: c.branch?.name ? `CN ${c.branch.name}` : '',
        companyName: c.company?.name || '',
        statusLabel: getCandidateStatusLabel(c.status),
        isSuccess: isSubmitted ? 'Đạt (Đã nộp HS)' : '',
        source: c.source || '',
        marketingNotes: c.marketingNotes || '',
        hrNotes: c.hrNotes || '',
        createdByName: c.createdByName || '',
        createdAt: c.createdAt ? formatVNDateTime(c.createdAt) : '',
        handledByName: c.handledByName || '',
        contactedAt: c.contactedAt ? formatVNDateTime(c.contactedAt) : '',
        submittedAt: c.submittedAt ? formatVNDateTime(c.submittedAt) : '',
      });

      row.height = 20;
      row.eachCell({ includeEmpty: true }, (cell, colNumber) => {
        cell.font = {
          size: 10,
          name: 'Arial',
          bold: colNumber === 2 || (colNumber === 7 && isSubmitted),
          color: colNumber === 7 && isSubmitted ? { argb: 'FF2E7D32' } : undefined,
        };
        if (colNumber !== 1) {
          cell.numFmt = '@';
        }
        cell.alignment = {
          vertical: 'middle',
          horizontal: centeredDetailCols.has(colNumber) ? 'center' : 'left',
        };
        cell.border = {
          top: { style: 'thin', color: { argb: 'FFE2E8F0' } },
          left: { style: 'thin', color: { argb: 'FFE2E8F0' } },
          bottom: { style: 'thin', color: { argb: 'FFE2E8F0' } },
          right: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        };
      });
    });

    detailSheet.autoFilter = {
      from: { row: 1, column: 1 },
      to: { row: 1, column: detailCols.length },
    };

    const buffer = await workbook.xlsx.writeBuffer();
    const dateStr = new Date().toISOString().slice(0, 10).split('-').reverse().join('-');

    return new NextResponse(buffer as ArrayBuffer, {
      status: 200,
      headers: {
        'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'Content-Disposition': `attachment; filename="Danh_Sach_Ung_Cu_Vien_${dateStr}.xlsx"`,
      },
    });
  } catch (error: any) {
    return NextResponse.json(
      { error: error.message || 'Lỗi xuất Excel danh sách ứng cử viên' },
      { status: 500 }
    );
  }
}
