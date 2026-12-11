import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import ExcelJS from 'exceljs';
import { prisma } from '@/lib/prisma';
import { verifyToken, isMarketingRole } from '@/lib/auth';
import { getAvailableUnitsForCandidateUser } from '@/lib/candidates';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get('token')?.value;
    const payload = token ? verifyToken(token) : null;

    if (!payload) {
      return NextResponse.json({ error: 'Phiên đăng nhập đã hết hạn' }, { status: 401 });
    }
    if (!payload.isSystemAdmin && !isMarketingRole(payload)) {
      return NextResponse.json(
        { error: 'Chỉ tài khoản Marketing và Quản trị Hệ thống mới sử dụng tính năng tải biểu mẫu Import.' },
        { status: 403 }
      );
    }

    const availableUnits = await getAvailableUnitsForCandidateUser(prisma, payload);

    const unitList: Array<{ label: string; code: string; companyName: string }> = [];
    const companiesWithBranches = new Set<string>();

    for (const b of availableUnits.branches) {
      companiesWithBranches.add(b.companyId);
      unitList.push({
        label: `CN ${b.name} (${b.code}) - ${b.companyName}`,
        code: b.code,
        companyName: b.companyName,
      });
    }

    for (const c of availableUnits.companies) {
      if (!companiesWithBranches.has(c.id)) {
        unitList.push({
          label: `${c.name} (${c.code})`,
          code: c.code,
          companyName: c.name,
        });
      }
    }

    const workbook = new ExcelJS.Workbook();
    workbook.creator = 'Nam Thang Group HRMS';
    workbook.created = new Date();

    // =========================================================================
    // SHEET 1: BIỂU MẪU NHẬP ỨNG CỬ VIÊN (CÓ DROPDOWN CHỌN ĐƠN VỊ)
    // =========================================================================
    const inputSheet = workbook.addWorksheet('Nhap_Ung_Cu_Vien', {
      views: [{ state: 'frozen', ySplit: 1 }],
    });

    inputSheet.columns = [
      { header: 'Đơn vị tiếp nhận *', key: 'unit', width: 54 },
      { header: 'Họ và tên *', key: 'fullName', width: 28 },
      { header: 'Số điện thoại *', key: 'phone', width: 19 },
      { header: 'Nguồn ứng viên', key: 'source', width: 36 },
      { header: 'Ghi chú', key: 'marketingNotes', width: 40 },
    ];

    const headerRow = inputSheet.getRow(1);
    headerRow.height = 28;
    headerRow.eachCell((cell) => {
      cell.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 10.5, name: 'Arial' };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF558B2F' } };
      cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
      cell.border = {
        top: { style: 'thin', color: { argb: 'FF33691E' } },
        left: { style: 'thin', color: { argb: 'FF33691E' } },
        bottom: { style: 'thin', color: { argb: 'FF33691E' } },
        right: { style: 'thin', color: { argb: 'FF33691E' } },
      };
    });

    // =========================================================================
    // SHEET 2: DANH MỤC ĐƠN VỊ (NGUỒN CHO DROPDOWN) & HƯỚNG DẪN
    // =========================================================================
    const defaultSources = [
      'Facebook Tập đoàn Nam Thắng',
      'Facebook Bác tài Xanh Taxi Nam Thắng',
      'Tiktok Taxi điện Nam Thắng',
      'Tiktok Bác tài Xanh Nam Thắng',
      'Fanpage Tuyển dụng Nam Thắng',
      'Zalo',
      'TikTok',
      'Website',
      'Giới thiệu nội bộ',
      'Tuyển trực tiếp',
    ];

    const existingSourceRows = await prisma.candidate.findMany({
      where: { source: { not: null } },
      select: { source: true },
      distinct: ['source'],
    });
    const dbSources = existingSourceRows
      .map((r) => String(r.source || '').trim())
      .filter(Boolean);
    const sourceList = Array.from(new Set([...defaultSources, ...dbSources]));

    const refSheet = workbook.addWorksheet('Danh_Muc_Don_Vi', {
      views: [{ state: 'frozen', ySplit: 1 }],
    });

    refSheet.columns = [
      { header: 'Đơn vị tiếp nhận (Danh sách Dropdown)', key: 'label', width: 56 },
      { header: 'Mã đơn vị', key: 'code', width: 14 },
      { header: 'Công ty pháp nhân', key: 'companyName', width: 40 },
      { header: '', key: 'spacer', width: 4 },
      { header: 'Nguồn ứng viên (Gợi ý Dropdown)', key: 'sourceRef', width: 38 },
      { header: 'Hướng dẫn nhập File Excel', key: 'guide', width: 58 },
    ];

    const refHeader = refSheet.getRow(1);
    refHeader.height = 26;
    refHeader.eachCell((cell, colNumber) => {
      if (colNumber === 4) return;
      cell.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 10, name: 'Arial' };
      cell.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: colNumber === 6 ? 'FF0288D1' : 'FF558B2F' },
      };
      cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    });

    const guides = [
      '1. Nhập dữ liệu tại Sheet "Nhap_Ung_Cu_Vien" bắt đầu từ dòng số 2.',
      '2. Cột A (Đơn vị tiếp nhận *): Bấm mũi tên Dropdown bên phải ô để chọn đúng Chi nhánh / Đơn vị.',
      '3. Cột B (Họ và tên *): Nhập họ và tên ứng viên (hệ thống tự động chuẩn hóa IN HOA).',
      '4. Cột C (Số điện thoại *): Nhập số điện thoại (VD: 0901234567). Ô đã định dạng Text giữ số 0 đầu.',
      '5. Cột D (Nguồn ứng viên): Bấm mũi tên Dropdown bên phải ô để chọn Nguồn ứng viên từ danh mục.',
      '6. Cột E (Ghi chú): Ghi chú bổ sung nếu có (VD: Có bằng B2, kinh nghiệm 2 năm...).',
      '7. Trạng thái mặc định sau khi Import là "Chưa nộp hồ sơ" và tự động báo chuông cho Nhân sự đơn vị.',
    ];

    const maxRefRows = Math.max(unitList.length, sourceList.length, guides.length, 1);
    for (let i = 0; i < maxRefRows; i++) {
      const u = unitList[i];
      const s = sourceList[i];
      const g = guides[i];
      const row = refSheet.addRow({
        label: u ? u.label : '',
        code: u ? u.code : '',
        companyName: u ? u.companyName : '',
        spacer: '',
        sourceRef: s || '',
        guide: g || '',
      });
      row.height = 21;
      row.eachCell({ includeEmpty: true }, (cell, colNumber) => {
        cell.font = {
          size: 10,
          name: 'Arial',
          bold: colNumber === 2,
        };
        cell.alignment = {
          vertical: 'middle',
          horizontal: colNumber === 2 ? 'center' : 'left',
        };
        if ((colNumber <= 3 && u) || (colNumber === 5 && s)) {
          cell.border = {
            top: { style: 'thin', color: { argb: 'FFE2E8F0' } },
            left: { style: 'thin', color: { argb: 'FFE2E8F0' } },
            bottom: { style: 'thin', color: { argb: 'FFE2E8F0' } },
            right: { style: 'thin', color: { argb: 'FFE2E8F0' } },
          };
        }
      });
    }

    const lastUnitRow = Math.max(2, unitList.length + 1);
    const lastSourceRow = Math.max(2, sourceList.length + 1);

    // Áp dụng định dạng Text (@) cho 500 dòng nhập liệu trên Sheet 1
    for (let r = 2; r <= 501; r++) {
      const row = inputSheet.getRow(r);
      row.height = 21;
      for (let c = 1; c <= 5; c++) {
        const cell = row.getCell(c);
        cell.numFmt = '@';
        cell.font = { size: 10, name: 'Arial' };
        cell.alignment = {
          vertical: 'middle',
          horizontal: c === 3 ? 'center' : 'left',
        };
        cell.border = {
          top: { style: 'thin', color: { argb: 'FFE2E8F0' } },
          left: { style: 'thin', color: { argb: 'FFE2E8F0' } },
          bottom: { style: 'thin', color: { argb: 'FFE2E8F0' } },
          right: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        };
      }
    }

    // Khai báo Data Validation theo dải liền mạch (tránh lỗi tách trùng sqref A10:A501 / D10:D501 của ExcelJS)
    const dvModel = (inputSheet as any).dataValidations?.model;
    if (dvModel) {
      if (unitList.length > 0) {
        dvModel['A2:A501'] = {
          type: 'list',
          allowBlank: true,
          formulae: [`Danh_Muc_Don_Vi!$A$2:$A$${lastUnitRow}`],
          showInputMessage: true,
          promptTitle: 'Chọn Đơn vị tiếp nhận',
          prompt: 'Bấm mũi tên bên phải ô để chọn Chi nhánh / Đơn vị tiếp nhận ứng viên.',
          showErrorMessage: true,
          errorStyle: 'stop',
          errorTitle: 'Đơn vị không nằm trong danh mục',
          error: 'Vui lòng bấm mũi tên xổ xuống để chọn Đơn vị tiếp nhận hợp lệ.',
        };
      }

      if (sourceList.length > 0) {
        dvModel['D2:D501'] = {
          type: 'list',
          allowBlank: true,
          formulae: [`Danh_Muc_Don_Vi!$E$2:$E$${lastSourceRow}`],
          showInputMessage: true,
          promptTitle: 'Chọn Nguồn ứng viên',
          prompt: 'Bấm mũi tên bên phải ô để chọn Nguồn ứng viên từ danh sách.',
          showErrorMessage: true,
          errorStyle: 'warning',
          errorTitle: 'Nguồn ngoài danh mục gợi ý',
          error: 'Nguồn này chưa có trong danh mục mặc định. Bấm Yes nếu bạn vẫn muốn dùng nguồn tự nhập này, hoặc No để chọn lại từ Dropdown.',
        };
      }
    }

    const buffer = await workbook.xlsx.writeBuffer();

    return new NextResponse(buffer as ArrayBuffer, {
      status: 200,
      headers: {
        'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'Content-Disposition': 'attachment; filename="Mau_Import_Ung_Cu_Vien.xlsx"',
        'Cache-Control': 'no-store, no-cache, must-revalidate',
      },
    });
  } catch (error: any) {
    return NextResponse.json(
      { error: error.message || 'Không thể tạo file Excel mẫu' },
      { status: 500 }
    );
  }
}
