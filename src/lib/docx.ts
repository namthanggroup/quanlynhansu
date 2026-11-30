import PizZip from 'pizzip';
import Docxtemplater from 'docxtemplater';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { execFile } from 'child_process';
import { promisify } from 'util';
import { numberToVietnameseCurrency } from '@/lib/vietnamese-format';

const execFileAsync = promisify(execFile);

export interface ContractData {
  companyName: string;
  taxCode: string;
  companyAddress: string;
  employeeName: string;
  employeeCode: string;
  dob: string;
  cccdNumber: string;
  cccdDate: string;
  cccdPlace: string;
  addressPermanent: string;
  positionName: string;
  departmentName: string;
  contractNumber: string;
  startDate: string;
  endDate: string;
  signDate: string;
  baseSalary: string;
  allowance: string;
  [key: string]: string;
}

/**
 * Chuẩn hóa các cặp dấu ngoặc nhọn bị lặp `{{biến}}` hoặc biểu thức lồng `{1,07 * {baseSalary}}`
 * về dạng chuẩn `{...}` để Docxtemplater không báo lỗi Duplicate open/close tag.
 */
function normalizeDocxBraces(zip: PizZip) {
  const xmlFileNames = Object.keys(zip.files).filter(
    (name) => name.startsWith('word/') && name.endsWith('.xml')
  );

  const dupOpenRegex = /\{((?:<[^>]+>)*)\{/g;
  const dupCloseRegex = /\}((?:<[^>]+>)*)\}/g;
  // Trường hợp viết lồng ngoặc nhọn trong công thức: {1,07 * {baseSalary}} -> {1,07 * baseSalary}
  const nestedFormulaRegex = /(\{[^{}<>]*?[+\-*/×xX]\s*)((?:<[^>]+>)*)\{([a-zA-Z0-9_]+)\}/g;

  for (const fileName of xmlFileNames) {
    const fileObj = zip.file(fileName);
    if (!fileObj) continue;
    let xml = fileObj.asText();
    let prev = '';
    while (xml !== prev) {
      prev = xml;
      xml = xml
        .replace(nestedFormulaRegex, '$1$2$3')
        .replace(dupOpenRegex, '$1{')
        .replace(dupCloseRegex, '}$1');
    }
    if (xml !== fileObj.asText()) {
      zip.file(fileName, xml);
    }
  }

  // Tự động chuyển đổi tiêu đề đầu trang dạng đoạn văn bản dùng Tab (như Mẫu xác nhận công nợ)
  // sang bảng 3 cột không viền để tên công ty dài tự động xuống dòng trong cột trái, không tràn sang Tiêu ngữ.
  const docFile = zip.file('word/document.xml');
  if (docFile) {
    const docXml = docFile.asText();
    const firstTblIdx = docXml.indexOf('<w:tbl');
    const firstPIdx = docXml.indexOf('<w:p');
    if (firstPIdx > 0 && (firstTblIdx === -1 || firstPIdx < firstTblIdx)) {
      const paragraphs = docXml.match(/<w:p[ >][\s\S]*?<\/w:p>/g) || [];
      if (paragraphs.length >= 4) {
        const getPlainText = (p: string) =>
          (p.match(/<w:t[^>]*>([\s\S]*?)<\/w:t>/g) || [])
            .map((x) => x.replace(/<[^>]+>/g, ''))
            .join('');
        const p0 = paragraphs[0] || '';
        const p1 = paragraphs[1] || '';
        const p2 = paragraphs[2] || '';
        const p3 = paragraphs[3] || '';
        const t0 = getPlainText(p0);
        const t1 = getPlainText(p1);
        const t2 = getPlainText(p2);
        const t3 = getPlainText(p3);
        if (
          /companyName|tenCongTy|ten_cong_ty/i.test(t0) &&
          /CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM/i.test(t1) &&
          /Độc lập/i.test(t2)
        ) {
          const drawingMatch = p0.match(/<w:r>[\s\S]*?<w:drawing>[\s\S]*?<\/w:drawing><\/w:r>/);
          let drawingRun = drawingMatch ? drawingMatch[0] : '';
          drawingRun = drawingRun
            .replace('behindDoc="0"', 'behindDoc="1"')
            .replace(
              '<wp:positionH relativeFrom="page"><wp:posOffset>160655</wp:posOffset></wp:positionH>',
              '<wp:positionH relativeFrom="column"><wp:posOffset>-95250</wp:posOffset></wp:positionH>'
            );
          const dateText = t3.trim() || '…………., ngày ... ... tháng ... ... năm 20….';
          const headerTableXml = `<w:tbl><w:tblPr><w:tblW w:w="9757" w:type="dxa"/><w:tblLayout w:type="fixed"/><w:tblBorders><w:top w:val="none" w:sz="0" w:space="0" w:color="auto"/><w:left w:val="none" w:sz="0" w:space="0" w:color="auto"/><w:bottom w:val="none" w:sz="0" w:space="0" w:color="auto"/><w:right w:val="none" w:sz="0" w:space="0" w:color="auto"/><w:insideH w:val="none" w:sz="0" w:space="0" w:color="auto"/><w:insideV w:val="none" w:sz="0" w:space="0" w:color="auto"/></w:tblBorders><w:tblCellMar><w:top w:w="0" w:type="dxa"/><w:left w:w="10" w:type="dxa"/><w:bottom w:w="0" w:type="dxa"/><w:right w:w="10" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid><w:gridCol w:w="1500"/><w:gridCol w:w="3450"/><w:gridCol w:w="4807"/></w:tblGrid><w:tr><w:tc><w:tcPr><w:tcW w:w="1500" w:type="dxa"/></w:tcPr><w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="240" w:lineRule="auto"/></w:pPr>${drawingRun}</w:p></w:tc><w:tc><w:tcPr><w:tcW w:w="3450" w:type="dxa"/></w:tcPr><w:p><w:pPr><w:spacing w:before="0" w:after="40" w:line="240" w:lineRule="auto"/><w:jc w:val="center"/></w:pPr><w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman"/><w:b/><w:sz w:val="22"/><w:szCs w:val="22"/></w:rPr><w:t>{companyName}</w:t></w:r></w:p><w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="240" w:lineRule="auto"/><w:jc w:val="left"/><w:ind w:left="120"/></w:pPr><w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman"/><w:sz w:val="23"/><w:szCs w:val="23"/></w:rPr><w:t>Số: </w:t></w:r></w:p></w:tc><w:tc><w:tcPr><w:tcW w:w="4807" w:type="dxa"/></w:tcPr><w:p><w:pPr><w:spacing w:before="0" w:after="20" w:line="240" w:lineRule="auto"/><w:jc w:val="center"/></w:pPr><w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman"/><w:b/><w:sz w:val="22"/><w:szCs w:val="22"/></w:rPr><w:t>CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM</w:t></w:r></w:p><w:p><w:pPr><w:spacing w:before="0" w:after="40" w:line="240" w:lineRule="auto"/><w:jc w:val="center"/></w:pPr><w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman"/><w:b/><w:u w:val="single"/><w:sz w:val="23"/><w:szCs w:val="23"/></w:rPr><w:t>Độc lập - Tự do – Hạnh phúc</w:t></w:r></w:p><w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="240" w:lineRule="auto"/><w:jc w:val="center"/></w:pPr><w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman"/><w:i/><w:sz w:val="22"/><w:szCs w:val="22"/></w:rPr><w:t>${dateText}</w:t></w:r></w:p></w:tc></w:tr></w:tbl>`;
          const oldHeaderBlock = p0 + p1 + p2 + p3;
          if (docXml.includes(oldHeaderBlock)) {
            zip.file('word/document.xml', docXml.replace(oldHeaderBlock, headerTableXml));
          }
        }
      }
    }
  }
}

function parseVietnameseFormattedNumber(raw: unknown): number | null {
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : null;
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const normalized = trimmed.replace(/\./g, '').replace(/,/g, '.');
  const num = Number(normalized);
  return Number.isFinite(num) ? num : null;
}

/**
 * Tính toán biểu thức toán học trực tiếp trong tag (Cách 2):
 * Hỗ trợ:
 * - {1,07 * baseSalary}, {1.07 * baseSalary}, {1,07 x baseSalary}, {1,07 × baseSalary}, {1,07xbaseSalary}
 * - {baseSalary * 1,07}, {baseSalary + allowance}, {0,85 * baseSalary}...
 */
function evaluateMathExpression(expr: string, scope: Record<string, any>): number | null {
  // Chuẩn hóa phép nhân: '×', hoặc 'x'/'X' nằm giữa số và biến/số
  let normalizedExpr = expr
    .replace(/×/g, '*')
    .replace(/(\d),(\d)/g, '$1.$2')
    .replace(/(\d)\s*[xX]\s*([a-zA-Z0-9_])/g, '$1 * $2')
    .replace(/([a-zA-Z0-9_])\s+[xX]\s+([a-zA-Z0-9_])/g, '$1 * $2')
    .replace(/([a-zA-Z_][a-zA-Z0-9_]*)\s*[xX]\s*(\d)/g, '$1 * $2');

  if (!/[+\-*/]/.test(normalizedExpr)) {
    return null;
  }

  // Thay thế tên biến bằng giá trị số từ scope
  normalizedExpr = normalizedExpr.replace(/[a-zA-Z_][a-zA-Z0-9_]*/g, (varName) => {
    const rawVal = scope[varName];
    const numVal = parseVietnameseFormattedNumber(rawVal);
    if (numVal !== null) return String(numVal);

    // Thử tìm không phân biệt hoa thường
    const foundKey = Object.keys(scope).find((k) => k.toLowerCase() === varName.toLowerCase());
    if (foundKey) {
      const fallbackNum = parseVietnameseFormattedNumber(scope[foundKey]);
      if (fallbackNum !== null) return String(fallbackNum);
    }
    return 'NaN';
  });

  // Chỉ cho phép số, dấu chấm thập phân, khoảng trắng và các toán tử + - * / ( )
  if (!/^[0-9.+\-*/()\s]+$/.test(normalizedExpr)) {
    return null;
  }

  try {
    const result = Function(`"use strict"; return (${normalizedExpr});`)();
    if (typeof result === 'number' && Number.isFinite(result)) {
      return result;
    }
    return null;
  } catch {
    return null;
  }
}

function applyPipes(value: string, pipes: string[], numericValue?: number | null): string {
  let current = value;
  for (const pipe of pipes) {
    const p = pipe.toLowerCase();
    if (p === 'text' || p === 'chu') {
      const num = numericValue ?? parseVietnameseFormattedNumber(current);
      if (num !== null) {
        current = numberToVietnameseCurrency(Math.round(num));
      }
    } else if (p === 'upper' || p === 'uppercase') {
      current = String(current).toLocaleUpperCase('vi-VN');
    } else if (p === 'lower' || p === 'lowercase') {
      current = String(current).toLocaleLowerCase('vi-VN');
    }
  }
  return current;
}

export function generateContractDocx(templatePath: string | null, data: ContractData, templateBuffer?: Buffer): Buffer {
  if (data.companyName) {
    data.companyName = String(data.companyName)
      .trim()
      .replace(/^CN\s*[-_]\s*/i, 'CHI NHÁNH ')
      .toLocaleUpperCase('vi-VN');
  }

  // Bổ sung đầy đủ các bí danh (alias) phổ biến trong các file mẫu Word (.docx)
  const nowVN = new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Ho_Chi_Minh' }));
  const todayDd = String(nowVN.getDate()).padStart(2, '0');
  const todayMm = String(nowVN.getMonth() + 1).padStart(2, '0');
  const todayYyyy = String(nowVN.getFullYear());
  const todayLongStr = `ngày ${todayDd} tháng ${todayMm} năm ${todayYyyy}`;
  const todayShortStr = `${todayDd}/${todayMm}/${todayYyyy}`;

  data.TODAY = data.TODAY || todayLongStr;
  data.today = data.today || data.TODAY;
  data.ngayHienTai = data.ngayHienTai || data.TODAY;
  data.TODAY_Short = data.TODAY_Short || todayShortStr;
  data.TODAY_SHORT = data.TODAY_SHORT || data.TODAY_Short;
  data.todayShort = data.todayShort || data.TODAY_Short;
  data.today_short = data.today_short || data.TODAY_Short;
  data.ngayHienTaiShort = data.ngayHienTaiShort || data.TODAY_Short;
  data.ngayHienTaiNgan = data.ngayHienTaiNgan || data.TODAY_Short;

  data.companyCode = data.companyCode || data.maCongTy || '';
  data.maCongTy = data.maCongTy || data.companyCode || '';
  data.ma_cong_ty = data.ma_cong_ty || data.companyCode || '';
  data.tenCongTy = data.tenCongTy || data.companyName || '';
  data.ten_congty = data.ten_congty || data.companyName || '';
  data.ten_cong_ty = data.ten_cong_ty || data.companyName || '';
  data.diaChiCongTy = data.diaChiCongTy || data.companyAddress || '';
  data.maSoThue = data.maSoThue || data.taxCode || '';
  data.ngayCapCccdShort =
    data.ngayCapCccdShort || data.ngayCapCccdNgan || data.cccdDateShort || data.ngayCapCccd || data.cccdDate || '';
  data.ngayHetHanCccdShort =
    data.ngayHetHanCccdShort ||
    data.ngayHetHanCccdNgan ||
    data.cccdExpiryShort ||
    data.ngayHetHanCccd ||
    data.cccdExpiry ||
    '';
  data.ngaySinhShort = data.ngaySinhShort || data.ngaySinhNgan || data.dobShort || '';
  data.ngayVaoLamShort = data.ngayVaoLamShort || data.joinDateShort || data.ngayVaoLam || '';
  data.ngayCapGiayPhepLaiXeShort =
    data.ngayCapGiayPhepLaiXeShort || data.driverLicenseDateShort || data.ngayCapGiayPhepLaiXe || '';
  data.ngayHetHanGiayPhepLaiXeShort =
    data.ngayHetHanGiayPhepLaiXeShort || data.driverLicenseExpiryShort || data.ngayHetHanGiayPhepLaiXe || '';
  let content: Buffer;

  if (templateBuffer) {
    content = templateBuffer;
  } else if (templatePath && fs.existsSync(templatePath)) {
    content = fs.readFileSync(templatePath);
  } else {
    const defaultTemplateDir = path.join(process.cwd(), 'templates');
    if (!fs.existsSync(defaultTemplateDir)) {
      fs.mkdirSync(defaultTemplateDir, { recursive: true });
    }
    const fallbackPath = path.join(defaultTemplateDir, 'sample_contract.docx');
    if (fs.existsSync(fallbackPath)) {
      content = fs.readFileSync(fallbackPath);
    } else {
      const zip = new PizZip();
      const docXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
<w:body>
<w:p><w:r><w:t>CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM</w:t></w:r></w:p>
<w:p><w:r><w:t>Độc lập - Tự do - Hạnh phúc</w:t></w:r></w:p>
<w:p><w:r><w:t>HỢP ĐỒNG LAO ĐỘNG SỐ: {contractNumber}</w:t></w:r></w:p>
<w:p><w:r><w:t>Công ty: {companyName} - MST: {taxCode}</w:t></w:r></w:p>
<w:p><w:r><w:t>Người lao động: {employeeName} - Mã NV: {employeeCode}</w:t></w:r></w:p>
<w:p><w:r><w:t>Ngày sinh: {dob} - CCCD: {cccdNumber} cấp ngày {cccdDate} tại {cccdPlace}</w:t></w:r></w:p>
<w:p><w:r><w:t>Phòng ban: {departmentName} - Chức danh: {positionName}</w:t></w:r></w:p>
<w:p><w:r><w:t>Mức lương chính: {baseSalary} VNĐ/tháng</w:t></w:r></w:p>
<w:p><w:r><w:t>Phụ cấp: {allowance} VNĐ/tháng</w:t></w:r></w:p>
<w:p><w:r><w:t>Thời hạn: {thoiHanHopDong} (từ {startDate} đến {endDate})</w:t></w:r></w:p>
</w:body></w:document>`;
      zip.file("word/document.xml", docXml);
      zip.file("[Content_Types].xml", `<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="xml" ContentType="application/xml"/><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>`);
      zip.file("_rels/.rels", `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"/>`);
      content = zip.generate({ type: 'nodebuffer' });
    }
  }

  const zip = new PizZip(content);
  normalizeDocxBraces(zip);

  const doc = new Docxtemplater(zip, {
    paragraphLoop: true,
    linebreaks: true,
    nullGetter: () => '',
    parser: (tag: string) => {
      const cleanTag = tag.trim();
      return {
        get: (scope: any) => {
          if (cleanTag === '.') return scope;
          if (!scope) return '';

          const parts = cleanTag.split('|').map((s) => s.trim());
          const mainExpr = parts[0];
          const pipes = parts.slice(1);

          // 1. Khớp chính xác tên biến
          if (scope[mainExpr] !== undefined && scope[mainExpr] !== null) {
            return applyPipes(String(scope[mainExpr]), pipes);
          }

          // 2. Biểu thức tính toán trực tiếp (Cách 2): VD {1,07 * baseSalary}, {1,07 x baseSalary}, {baseSalary + allowance}
          const mathResult = evaluateMathExpression(mainExpr, scope);
          if (mathResult !== null) {
            const formatted = new Intl.NumberFormat('vi-VN').format(Math.round(mathResult));
            return applyPipes(formatted, pipes, mathResult);
          }

          // 3. Cú pháp hậu tố: {tenBien_UPPER} hoặc {tenBienUpper}
          const upperMatch = mainExpr.match(/^(.+?)(?:_UPPER|_upper|Upper|UPPER)$/);
          if (upperMatch) {
            const baseKey = upperMatch[1];
            const val = scope[baseKey];
            if (val !== undefined && val !== null) {
              return applyPipes(String(val).toLocaleUpperCase('vi-VN'), pipes);
            }
          }

          const lowerMatch = mainExpr.match(/^(.+?)(?:_LOWER|_lower|Lower|LOWER)$/);
          if (lowerMatch) {
            const baseKey = lowerMatch[1];
            const val = scope[baseKey];
            if (val !== undefined && val !== null) {
              return applyPipes(String(val).toLocaleLowerCase('vi-VN'), pipes);
            }
          }

          // 4. Viết IN HOA toàn bộ tên biến: VD {HOTEN}, {LOAIHOPDONG}, {COMPANYNAME}
          if (mainExpr === mainExpr.toUpperCase() && mainExpr !== mainExpr.toLowerCase()) {
            const normalized = mainExpr.replace(/_/g, '').toLowerCase();
            const foundKey = Object.keys(scope).find((k) => k.replace(/_/g, '').toLowerCase() === normalized);
            if (foundKey && scope[foundKey] !== undefined && scope[foundKey] !== null) {
              return applyPipes(String(scope[foundKey]).toLocaleUpperCase('vi-VN'), pipes);
            }
          }

          // 5. Khớp linh hoạt không phân biệt hoa thường & dấu gạch dưới: VD {ten_congty}, {ngaycapcccdshort}
          const normalizedAny = mainExpr.replace(/_/g, '').toLowerCase();
          const ciKey = Object.keys(scope).find((k) => k.replace(/_/g, '').toLowerCase() === normalizedAny);
          if (ciKey && scope[ciKey] !== undefined && scope[ciKey] !== null) {
            return applyPipes(String(scope[ciKey]), pipes);
          }

          return '';
        },
      };
    },
  });

  doc.render(data);
  return doc.getZip().generate({ type: 'nodebuffer' });
}

export async function convertDocxToPdf(docxBuffer: Buffer): Promise<Buffer> {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nt-docx2pdf-'));
  const inputDocxPath = path.join(tmpDir, 'document.docx');
  const outputPdfPath = path.join(tmpDir, 'document.pdf');
  const profileDir = path.join(tmpDir, 'lo-profile');

  try {
    fs.writeFileSync(inputDocxPath, docxBuffer);
    fs.mkdirSync(profileDir, { recursive: true });

    const profileUri =
      process.platform === 'win32'
        ? `file:///${profileDir.replace(/\\/g, '/')}`
        : `file://${profileDir}`;

    const candidates =
      process.platform === 'win32'
        ? [
            'soffice',
            'libreoffice',
            'C:\\Program Files\\LibreOffice\\program\\soffice.exe',
            'C:\\Program Files (x86)\\LibreOffice\\program\\soffice.exe',
          ]
        : ['libreoffice', 'soffice', '/usr/bin/libreoffice', '/usr/bin/soffice'];

    let lastError: any = null;
    for (const bin of candidates) {
      try {
        await execFileAsync(
          bin,
          [
            `-env:UserInstallation=${profileUri}`,
            '--headless',
            '--nologo',
            '--nofirststartwizard',
            '--convert-to',
            'pdf:writer_pdf_Export',
            '--outdir',
            tmpDir,
            inputDocxPath,
          ],
          { timeout: 30000 }
        );
        if (fs.existsSync(outputPdfPath)) {
          return fs.readFileSync(outputPdfPath);
        }
      } catch (err) {
        lastError = err;
      }
    }

    if (process.platform === 'win32') {
      try {
        const psScript = `
          $word = New-Object -ComObject Word.Application
          $word.Visible = $false
          $word.DisplayAlerts = 0
          try {
            $doc = $word.Documents.Open('${inputDocxPath.replace(/'/g, "''")}', $false, $true)
            $doc.SaveAs([ref]'${outputPdfPath.replace(/'/g, "''")}', [ref]17)
            $doc.Close($false)
          } finally {
            $word.Quit()
          }
        `;
        await execFileAsync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', psScript], {
          timeout: 30000,
        });
        if (fs.existsSync(outputPdfPath)) {
          return fs.readFileSync(outputPdfPath);
        }
      } catch (err) {
        lastError = err;
      }
    }

    throw new Error(
      `Không thể chuyển đổi DOCX sang PDF: ${lastError?.message || 'Chưa cài đặt bộ chuyển đổi LibreOffice'}`
    );
  } finally {
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch {}
  }
}
