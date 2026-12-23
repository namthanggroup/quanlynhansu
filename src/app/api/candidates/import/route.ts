import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import ExcelJS from 'exceljs';
import { prisma } from '@/lib/prisma';
import { verifyToken, isMarketingRole } from '@/lib/auth';
import { extractIpAddress, writeAuditLog } from '@/lib/audit-log';
import { formatPersonName } from '@/lib/date-format';
import {
  cleanPhoneNumber,
  getAvailableUnitsForCandidateUser,
  normalizeCandidateStatus,
} from '@/lib/candidates';

function stripAccents(str: string): string {
  return String(str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .trim();
}

function extractCellString(val: ExcelJS.CellValue): string {
  if (val === null || val === undefined) return '';
  if (typeof val === 'string') return val.trim();
  if (typeof val === 'number' || typeof val === 'boolean') return String(val).trim();
  if (val instanceof Date) return val.toISOString();
  if (typeof val === 'object') {
    if ('richText' in val && Array.isArray(val.richText)) {
      return val.richText.map((rt) => rt.text || '').join('').trim();
    }
    if ('text' in val && typeof val.text === 'string') {
      return val.text.trim();
    }
    if ('result' in val && val.result !== undefined && val.result !== null) {
      return String(val.result).trim();
    }
  }
  return String(val).trim();
}

function normalizeImportedPhone(raw: string): string {
  let cleaned = cleanPhoneNumber(raw).replace(/[.\-()]/g, '');
  if (/^\+84\d{8,10}$/.test(cleaned)) {
    cleaned = '0' + cleaned.slice(3);
  } else if (/^84\d{9}$/.test(cleaned)) {
    cleaned = '0' + cleaned.slice(2);
  } else if (/^[35789]\d{8}$/.test(cleaned)) {
    // Trường hợp Excel tự bỏ số 0 đầu ở cột kiểu Number (VD: 901234567 -> 0901234567)
    cleaned = '0' + cleaned;
  }
  return cleaned;
}

export async function POST(req: Request) {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get('token')?.value;
    const payload = token ? verifyToken(token) : null;

    if (!payload) {
      return NextResponse.json({ error: 'Phiên đăng nhập đã hết hạn' }, { status: 401 });
    }
    if (!payload.isSystemAdmin && !isMarketingRole(payload)) {
      return NextResponse.json(
        { error: 'Chỉ tài khoản Marketing và Quản trị Hệ thống mới có quyền Import ứng cử viên từ Excel.' },
        { status: 403 }
      );
    }

    const formData = await req.formData();
    const file = formData.get('file') as File | null;
    if (!file) {
      return NextResponse.json({ error: 'Vui lòng chọn file Excel (.xlsx) cần Import' }, { status: 400 });
    }

    const arrayBuffer = await file.arrayBuffer();
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(arrayBuffer);

    const sheet =
      workbook.getWorksheet('Nhap_Ung_Cu_Vien') ||
      workbook.worksheets.find((ws) => ws.name !== 'Danh_Muc_Don_Vi') ||
      workbook.worksheets[0];

    if (!sheet) {
      return NextResponse.json({ error: 'Không tìm thấy sheet dữ liệu trong file Excel' }, { status: 400 });
    }

    const availableUnits = await getAvailableUnitsForCandidateUser(prisma, payload);
    const branches = availableUnits.branches;
    const companies = availableUnits.companies;

    const resolveUnit = (
      rawUnitText: string
    ): { companyId: string; branchId: string | null; unitLabel: string } | null => {
      const raw = rawUnitText.trim();
      if (!raw) return null;
      const norm = stripAccents(raw);

      // 1. Khớp chính xác chuỗi đầy đủ từ Dropdown mẫu: "CN Cần Thơ (CT) - CÔNG TY..."
      for (const b of branches) {
        const fullLabel = stripAccents(`CN ${b.name} (${b.code}) - ${b.companyName}`);
        if (norm === fullLabel) {
          return { companyId: b.companyId, branchId: b.id, unitLabel: `CN ${b.name}` };
        }
      }

      // 2. Khớp theo mã nằm trong ngoặc đơn (VD: "(CT)", "(RG)", "(VL)")
      const parenMatch = raw.match(/\(([A-Za-z0-9_-]{2,12})\)/);
      if (parenMatch) {
        const codeUpper = parenMatch[1].trim().toUpperCase();
        const byBranchCode = branches.find((b) => b.code.toUpperCase() === codeUpper);
        if (byBranchCode) {
          return {
            companyId: byBranchCode.companyId,
            branchId: byBranchCode.id,
            unitLabel: `CN ${byBranchCode.name}`,
          };
        }
        const byCompCode = companies.find((c) => c.code.toUpperCase() === codeUpper);
        if (byCompCode) {
          const singleBr = branches.filter((b) => b.companyId === byCompCode.id);
          return {
            companyId: byCompCode.id,
            branchId: singleBr.length === 1 ? singleBr[0].id : null,
            unitLabel: singleBr.length === 1 ? `CN ${singleBr[0].name}` : byCompCode.name,
          };
        }
      }

      // 3. Khớp theo Mã CN, Tên CN ("CN Cần Thơ" hoặc "Cần Thơ")
      for (const b of branches) {
        const bCode = stripAccents(b.code);
        const bName = stripAccents(b.name);
        const cnName = `cn ${bName}`;
        if (norm === bCode || norm === bName || norm === cnName || norm.startsWith(`${cnName} `)) {
          return { companyId: b.companyId, branchId: b.id, unitLabel: `CN ${b.name}` };
        }
      }

      // 4. Khớp theo Mã Công ty / Tên Công ty
      for (const c of companies) {
        if (norm === stripAccents(c.code) || norm === stripAccents(c.name)) {
          const singleBr = branches.filter((b) => b.companyId === c.id);
          return {
            companyId: c.id,
            branchId: singleBr.length === 1 ? singleBr[0].id : null,
            unitLabel: singleBr.length === 1 ? `CN ${singleBr[0].name}` : c.name,
          };
        }
      }

      return null;
    };

    // Tự động nhận diện vị trí cột từ dòng tiêu đề (dòng 1)
    let colUnit = 1;
    let colName = 2;
    let colPhone = 3;
    let colSource = 4;
    let colNotes = 5;

    const headerRow = sheet.getRow(1);
    headerRow.eachCell((cell, colNumber) => {
      const h = stripAccents(extractCellString(cell.value));
      if (h.includes('don vi') || h.includes('chi nhanh')) colUnit = colNumber;
      else if (h.includes('ho va ten') || h.includes('ho ten') || h === 'ten') colName = colNumber;
      else if (h.includes('dien thoai') || h.includes('sdt') || h === 'phone') colPhone = colNumber;
      else if (h.includes('nguon')) colSource = colNumber;
      else if (h.includes('ghi chu')) colNotes = colNumber;
    });

    // Tải sẵn danh sách ứng viên đang ở trạng thái Chưa nộp hồ sơ để chống trùng
    const existingPending = await prisma.candidate.findMany({
      select: {
        phone: true,
        companyId: true,
        branchId: true,
        status: true,
      },
    });
    const pendingKeySet = new Set<string>();
    for (const c of existingPending) {
      if (normalizeCandidateStatus(c.status) === 'CANDIDATE_PENDING') {
        pendingKeySet.add(`${c.phone}|${c.companyId}|${c.branchId || ''}`);
      }
    }

    const toInsert: Array<{
      rowNumber: number;
      companyId: string;
      branchId: string | null;
      unitLabel: string;
      fullName: string;
      phone: string;
      source: string | null;
      marketingNotes: string | null;
    }> = [];

    const skippedDuplicates: Array<{
      rowNumber: number;
      fullName: string;
      phone: string;
      unitLabel: string;
      reason: string;
    }> = [];

    const errors: Array<{
      rowNumber: number;
      fullName: string;
      phone: string;
      reason: string;
    }> = [];

    const maxRow = sheet.rowCount;
    for (let r = 2; r <= maxRow; r++) {
      const row = sheet.getRow(r);
      const rawUnit = extractCellString(row.getCell(colUnit).value);
      const rawName = extractCellString(row.getCell(colName).value);
      const rawPhone = extractCellString(row.getCell(colPhone).value);
      const rawSource = extractCellString(row.getCell(colSource).value);
      const rawNotes = extractCellString(row.getCell(colNotes).value);

      // Bỏ qua dòng trống hoàn toàn
      if (!rawUnit && !rawName && !rawPhone && !rawSource && !rawNotes) {
        continue;
      }

      const fullName = formatPersonName(rawName);
      const phone = normalizeImportedPhone(rawPhone);

      if (!rawUnit) {
        errors.push({
          rowNumber: r,
          fullName: fullName || rawName,
          phone,
          reason: 'Chưa chọn Đơn vị tiếp nhận',
        });
        continue;
      }

      const resolvedUnit = resolveUnit(rawUnit);
      if (!resolvedUnit) {
        errors.push({
          rowNumber: r,
          fullName: fullName || rawName,
          phone,
          reason: `Đơn vị "${rawUnit}" không khớp danh mục chi nhánh/công ty`,
        });
        continue;
      }

      if (!fullName) {
        errors.push({
          rowNumber: r,
          fullName: '',
          phone,
          reason: 'Thiếu Họ và tên ứng viên',
        });
        continue;
      }

      if (!phone || phone.replace(/\D/g, '').length < 8) {
        errors.push({
          rowNumber: r,
          fullName,
          phone: rawPhone,
          reason: 'Số điện thoại không hợp lệ (cần ít nhất 8 chữ số)',
        });
        continue;
      }

      const dedupKey = `${phone}|${resolvedUnit.companyId}|${resolvedUnit.branchId || ''}`;
      if (pendingKeySet.has(dedupKey)) {
        skippedDuplicates.push({
          rowNumber: r,
          fullName,
          phone,
          unitLabel: resolvedUnit.unitLabel,
          reason: 'Trùng SĐT đang ở trạng thái "Chưa nộp hồ sơ" tại cùng đơn vị',
        });
        continue;
      }

      pendingKeySet.add(dedupKey);
      toInsert.push({
        rowNumber: r,
        companyId: resolvedUnit.companyId,
        branchId: resolvedUnit.branchId,
        unitLabel: resolvedUnit.unitLabel,
        fullName,
        phone,
        source: rawSource || null,
        marketingNotes: rawNotes || null,
      });
    }

    if (toInsert.length === 0 && errors.length === 0 && skippedDuplicates.length === 0) {
      return NextResponse.json(
        { error: 'File Excel chưa có dòng dữ liệu ứng cử viên nào (từ dòng số 2).' },
        { status: 400 }
      );
    }

    if (toInsert.length > 0) {
      const createdCandidates = await prisma.$transaction(
        toInsert.map((item) =>
          prisma.candidate.create({
            data: {
              companyId: item.companyId,
              branchId: item.branchId,
              fullName: item.fullName,
              phone: item.phone,
              source: item.source,
              marketingNotes: item.marketingNotes,
              status: 'CANDIDATE_PENDING',
              createdById: payload.userId,
              createdByName: payload.fullName,
            },
          })
        )
      );

      const clientIp = extractIpAddress(req);
      try {
        await prisma.auditLog.createMany({
          data: createdCandidates.map((created, idx) => {
            const meta = toInsert[idx];
            return {
              userId: payload.userId,
              companyId: created.companyId,
              action: 'IMPORT',
              module: 'CANDIDATE',
              recordId: created.id,
              ipAddress: clientIp,
              detailsJson: JSON.stringify({
                message: `Import ứng cử viên từ file Excel (${file.name}) — Đơn vị: ${meta.unitLabel}`,
                fileName: file.name,
                nextStatus: 'CANDIDATE_PENDING',
                changes: [
                  { label: 'Đơn vị tiếp nhận', to: meta.unitLabel },
                  ...(meta.source ? [{ label: 'Nguồn ứng viên', to: meta.source }] : []),
                  ...(meta.marketingNotes
                    ? [{ label: 'Ghi chú (Marketing)', to: meta.marketingNotes }]
                    : []),
                ],
              }),
            };
          }),
        });
      } catch (logErr) {
        console.error('[Candidate Import Per-Record AuditLog Error]:', logErr);
      }

      writeAuditLog({
        userId: payload.userId,
        companyId: toInsert[0].companyId,
        action: 'IMPORT',
        module: 'CANDIDATE',
        recordId: payload.userId,
        details: {
          message: `Import Excel thành công ${toInsert.length} ứng cử viên mới (Bỏ qua trùng: ${skippedDuplicates.length}, Lỗi dòng: ${errors.length})`,
          importedCount: toInsert.length,
          skippedCount: skippedDuplicates.length,
          errorCount: errors.length,
          fileName: file.name,
        },
        req,
      });
    }

    return NextResponse.json({
      success: true,
      importedCount: toInsert.length,
      totalProcessed: toInsert.length + skippedDuplicates.length + errors.length,
      skippedDuplicates,
      errors,
    });
  } catch (error: any) {
    return NextResponse.json(
      { error: error.message || 'Lỗi khi Import danh sách ứng cử viên từ Excel' },
      { status: 500 }
    );
  }
}
