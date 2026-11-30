import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { verifyToken } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import PizZip from 'pizzip';
import mammoth from 'mammoth';
import { generateContractDocx, convertDocxToPdf } from '@/lib/docx';
import { StorageProvider } from '@/lib/storage';
import {
  formatContractDuration,
  formatContractDurationYear,
  formatVietnameseDateLong,
  formatVietnameseDateShort,
  numberToVietnameseCurrency,
} from '@/lib/vietnamese-format';
import { writeAuditLog } from '@/lib/audit-log';
import { formatCombinedPositionTitle, formatStaffSubGroupLabel } from '@/lib/db-value-map';

function escapeXml(unsafe: string | null | undefined): string {
  if (!unsafe) return '';
  return String(unsafe)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function formatDateParts(dateStr: string | null | undefined) {
  if (!dateStr) {
    const now = new Date();
    return {
      dd: String(now.getDate()).padStart(2, '0'),
      mm: String(now.getMonth() + 1).padStart(2, '0'),
      yyyy: String(now.getFullYear()),
      short: `${String(now.getDate()).padStart(2, '0')}/${String(now.getMonth() + 1).padStart(2, '0')}/${now.getFullYear()}`,
    };
  }
  const s = String(dateStr).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) {
    const [yyyy, mm, dd] = s.slice(0, 10).split('-');
    return { dd, mm, yyyy, short: `${dd}/${mm}/${yyyy}` };
  }
  const dmy = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
  if (dmy) {
    const dd = dmy[1].padStart(2, '0');
    const mm = dmy[2].padStart(2, '0');
    const yyyy = dmy[3];
    return { dd, mm, yyyy, short: `${dd}/${mm}/${yyyy}` };
  }
  const now = new Date();
  return {
    dd: String(now.getDate()).padStart(2, '0'),
    mm: String(now.getMonth() + 1).padStart(2, '0'),
    yyyy: String(now.getFullYear()),
    short: s,
  };
}

interface DecisionDocxParams {
  companyName: string;
  companyAddress: string;
  decisionNumber: string;
  issueDate: string;
  signerName: string;
  signerTitle: string;
  employeeName: string;
  employeeCode: string;
  dob: string;
  gender: string;
  cccdNumber: string;
  cccdDate: string;
  cccdPlace: string;
  addressPermanent: string;
  departmentName: string;
  positionName: string;
  branchName: string;
  joinDate: string;
  resignationDate: string;
  resignationType: string;
  resignationReason: string;
  contractNumber: string;
  contractSignDate: string;
  handoverDepartment: string;
  debtStatus?: string;
  debtAmount?: string;
  debtAmountText?: string;
  debtNotes?: string;
}

function wrapXmlInDocxBuffer(docXml: string): Buffer {
  const zip = new PizZip();
  zip.file('word/document.xml', docXml);
  zip.file(
    '[Content_Types].xml',
    `<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="xml" ContentType="application/xml"/><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>`
  );
  zip.file(
    '_rels/.rels',
    `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`
  );
  return zip.generate({ type: 'nodebuffer' });
}

/**
 * MẪU 1: QUYẾT ĐỊNH NGHỈ VIỆC (Trạng thái: Nghỉ việc - RESIGNED)
 */
function buildVoluntaryResignationDocx(params: DecisionDocxParams): Buffer {
  const resignParts = formatDateParts(params.resignationDate || params.issueDate);

  const companyUpper = escapeXml(params.companyName.toLocaleUpperCase('vi-VN'));
  const employeeUpper = escapeXml(params.employeeName.toLocaleUpperCase('vi-VN'));
  const signerTitleUpper = escapeXml((params.signerTitle || 'GIÁM ĐỐC').toLocaleUpperCase('vi-VN'));
  const signerNameUpper = escapeXml((params.signerName || '').toLocaleUpperCase('vi-VN'));

  const docXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    <w:tbl>
      <w:tblPr>
        <w:tblW w:w="5000" w:type="pct"/>
        <w:tblBorders>
          <w:top w:val="none" w:sz="0" w:space="0" w:color="auto"/>
          <w:left w:val="none" w:sz="0" w:space="0" w:color="auto"/>
          <w:bottom w:val="none" w:sz="0" w:space="0" w:color="auto"/>
          <w:right w:val="none" w:sz="0" w:space="0" w:color="auto"/>
          <w:insideH w:val="none" w:sz="0" w:space="0" w:color="auto"/>
          <w:insideV w:val="none" w:sz="0" w:space="0" w:color="auto"/>
        </w:tblBorders>
      </w:tblPr>
      <w:tr>
        <w:tc>
          <w:tcPr><w:tcW w:w="2100" w:type="pct"/></w:tcPr>
          <w:p>
            <w:pPr><w:jc w:val="center"/><w:spacing w:after="40"/></w:pPr>
            <w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman"/><w:b/><w:sz w:val="24"/></w:rPr><w:t>${companyUpper}</w:t></w:r>
          </w:p>
          <w:p>
            <w:pPr><w:jc w:val="center"/><w:spacing w:after="200"/></w:pPr>
            <w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman"/><w:sz w:val="24"/></w:rPr><w:t>-----***-----</w:t></w:r>
          </w:p>
          <w:p>
            <w:pPr><w:jc w:val="left"/><w:spacing w:after="40"/></w:pPr>
            <w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman"/><w:sz w:val="24"/></w:rPr><w:t>Số:</w:t></w:r>
          </w:p>
        </w:tc>
        <w:tc>
          <w:tcPr><w:tcW w:w="2900" w:type="pct"/></w:tcPr>
          <w:p>
            <w:pPr><w:jc w:val="center"/><w:spacing w:after="40"/></w:pPr>
            <w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman"/><w:b/><w:sz w:val="24"/></w:rPr><w:t>CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM</w:t></w:r>
          </w:p>
          <w:p>
            <w:pPr><w:jc w:val="center"/><w:spacing w:after="40"/></w:pPr>
            <w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman"/><w:b/><w:sz w:val="24"/></w:rPr><w:t>Độc lập – Tự do – Hạnh phúc</w:t></w:r>
          </w:p>
          <w:p>
            <w:pPr><w:jc w:val="center"/><w:spacing w:after="200"/></w:pPr>
            <w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman"/><w:sz w:val="24"/></w:rPr><w:t>-----***-----</w:t></w:r>
          </w:p>
          <w:p>
            <w:pPr><w:jc w:val="center"/><w:spacing w:after="40"/></w:pPr>
            <w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman"/><w:i/><w:sz w:val="24"/></w:rPr><w:t>Ngày ${resignParts.dd} Tháng ${resignParts.mm} Năm ${resignParts.yyyy}</w:t></w:r>
          </w:p>
        </w:tc>
      </w:tr>
    </w:tbl>

    <w:p><w:pPr><w:spacing w:before="80" w:after="80"/><w:jc w:val="center"/></w:pPr>
      <w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman"/><w:b/><w:sz w:val="26"/></w:rPr><w:t>QUYẾT ĐỊNH</w:t></w:r>
    </w:p>
    <w:p><w:pPr><w:spacing w:after="80"/><w:jc w:val="center"/></w:pPr>
      <w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman"/><w:b/><w:sz w:val="24"/></w:rPr><w:t>Chấm dứt Hợp đồng với Ông/Bà: ${employeeUpper}</w:t></w:r>
    </w:p>
    <w:p><w:pPr><w:spacing w:after="160"/><w:jc w:val="center"/></w:pPr>
      <w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman"/><w:b/><w:sz w:val="24"/></w:rPr><w:t>BAN GIÁM ĐỐC ${companyUpper}</w:t></w:r>
    </w:p>

    <w:p><w:pPr><w:spacing w:after="100"/></w:pPr>
      <w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman"/><w:i/><w:sz w:val="23"/></w:rPr><w:t>Căn cứ Bộ luật Lao động Việt Nam;</w:t></w:r>
    </w:p>
    <w:p><w:pPr><w:spacing w:after="100"/></w:pPr>
      <w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman"/><w:i/><w:sz w:val="23"/></w:rPr><w:t>Căn cứ nhiệm vụ và quyền hạn của Giám đốc Công ty;</w:t></w:r>
    </w:p>
    <w:p><w:pPr><w:spacing w:after="240"/></w:pPr>
      <w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman"/><w:i/><w:sz w:val="23"/></w:rPr><w:t>Căn cứ Hợp đồng giữa ${companyUpper} và ông/bà: ${employeeUpper}</w:t></w:r>
    </w:p>

    <w:p><w:pPr><w:spacing w:before="80" w:after="140"/><w:jc w:val="center"/></w:pPr>
      <w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman"/><w:b/><w:sz w:val="24"/></w:rPr><w:t>QUYẾT ĐỊNH</w:t></w:r>
    </w:p>

    <w:p><w:pPr><w:spacing w:after="120" w:line="276" w:lineRule="auto"/></w:pPr>
      <w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman"/><w:sz w:val="23"/></w:rPr><w:t>Điều 1: Nay quyết định chấm dứt hiệu lực Hợp đồng giữa ${companyUpper} và Ông/bà: ${employeeUpper} - MNV: ${escapeXml(params.employeeCode)}</w:t></w:r>
    </w:p>

    <w:p><w:pPr><w:spacing w:after="120"/></w:pPr>
      <w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman"/><w:sz w:val="23"/></w:rPr><w:t>Chức vụ: ${escapeXml(params.positionName || 'Nhân viên')}</w:t></w:r>
    </w:p>

    <w:p><w:pPr><w:spacing w:after="120"/></w:pPr>
      <w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman"/><w:sz w:val="23"/></w:rPr><w:t>Lý do: Ông/bà ${employeeUpper} có đơn xin thôi việc</w:t></w:r>
    </w:p>

    <w:p><w:pPr><w:spacing w:after="120" w:line="276" w:lineRule="auto"/></w:pPr>
      <w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman"/><w:sz w:val="23"/></w:rPr><w:t>Điều 2: Ông/bà ${employeeUpper} có trách nhiệm bàn giao công việc cho Phòng quản lý trực tiếp và toàn bộ trang thiết bị cấp phát (nếu có) cho Phòng Hành chính – Nhân sự trước khi nghỉ việc.</w:t></w:r>
    </w:p>

    <w:p><w:pPr><w:spacing w:after="120" w:line="276" w:lineRule="auto"/></w:pPr>
      <w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman"/><w:sz w:val="23"/></w:rPr><w:t>Điều 3: Ông/bà ${employeeUpper} sẽ được thanh toán tiền công cho thời gian làm việc tại Công ty.</w:t></w:r>
    </w:p>

    <w:p><w:pPr><w:spacing w:after="120"/></w:pPr>
      <w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman"/><w:sz w:val="23"/></w:rPr><w:t>Điều 4: Quyết định này có hiệu lực kể từ ngày: ${resignParts.short}</w:t></w:r>
    </w:p>

    <w:p><w:pPr><w:spacing w:after="360" w:line="276" w:lineRule="auto"/></w:pPr>
      <w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman"/><w:sz w:val="23"/></w:rPr><w:t>Trưởng phòng hành chính nhân sự, các phòng ban liên quan và Ông/bà ${employeeUpper} có trách nhiệm thi hành quyết định này.</w:t></w:r>
    </w:p>

    <w:tbl>
      <w:tblPr>
        <w:tblW w:w="5000" w:type="pct"/>
        <w:tblBorders>
          <w:top w:val="none" w:sz="0" w:space="0" w:color="auto"/>
          <w:left w:val="none" w:sz="0" w:space="0" w:color="auto"/>
          <w:bottom w:val="none" w:sz="0" w:space="0" w:color="auto"/>
          <w:right w:val="none" w:sz="0" w:space="0" w:color="auto"/>
          <w:insideH w:val="none" w:sz="0" w:space="0" w:color="auto"/>
          <w:insideV w:val="none" w:sz="0" w:space="0" w:color="auto"/>
        </w:tblBorders>
      </w:tblPr>
      <w:tr>
        <w:tc>
          <w:tcPr><w:tcW w:w="1900" w:type="pct"/></w:tcPr>
          <w:p><w:pPr><w:spacing w:before="640" w:after="80"/></w:pPr>
            <w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman"/><w:b/><w:sz w:val="20"/></w:rPr><w:t>Nơi nhận:</w:t></w:r>
          </w:p>
          <w:p><w:pPr><w:spacing w:after="80"/></w:pPr>
            <w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman"/><w:i/><w:sz w:val="20"/></w:rPr><w:t>- Như điều 4;</w:t></w:r>
          </w:p>
          <w:p><w:pPr><w:spacing w:after="80"/></w:pPr>
            <w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman"/><w:i/><w:sz w:val="20"/></w:rPr><w:t>- Lưu P.HCNS</w:t></w:r>
          </w:p>
        </w:tc>
        <w:tc>
          <w:tcPr><w:tcW w:w="3100" w:type="pct"/></w:tcPr>
          <w:p>
            <w:pPr><w:jc w:val="center"/><w:spacing w:after="80"/></w:pPr>
            <w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman"/><w:b/><w:sz w:val="24"/></w:rPr><w:t>${companyUpper}</w:t></w:r>
          </w:p>
          <w:p>
            <w:pPr><w:jc w:val="center"/><w:spacing w:after="1400"/></w:pPr>
            <w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman"/><w:b/><w:sz w:val="24"/></w:rPr><w:t>${signerTitleUpper}</w:t></w:r>
          </w:p>
          <w:p>
            <w:pPr><w:jc w:val="center"/></w:pPr>
            <w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman"/><w:b/><w:sz w:val="24"/></w:rPr><w:t>${signerNameUpper}</w:t></w:r>
          </w:p>
        </w:tc>
      </w:tr>
    </w:tbl>
    <w:sectPr>
      <w:pgSz w:w="11906" w:h="16838"/>
      <w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="708" w:footer="708" w:gutter="0"/>
    </w:sectPr>
  </w:body>
</w:document>`;

  return wrapXmlInDocxBuffer(docXml);
}

/**
 * MẪU 2: QUYẾT ĐỊNH KỶ LUẬT SA THẢI (Trạng thái: Sa thải - TERMINATED, bỏ Điều 2 bàn giao)
 */
function buildTerminationDecisionDocx(params: DecisionDocxParams): Buffer {
  const resignParts = formatDateParts(params.resignationDate || params.issueDate);

  const companyUpper = escapeXml(params.companyName.toLocaleUpperCase('vi-VN'));
  const employeeUpper = escapeXml(params.employeeName.toLocaleUpperCase('vi-VN'));
  const signerTitleUpper = escapeXml((params.signerTitle || 'GIÁM ĐỐC').toLocaleUpperCase('vi-VN'));
  const signerNameUpper = escapeXml((params.signerName || '').toLocaleUpperCase('vi-VN'));

  const docXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    <w:tbl>
      <w:tblPr>
        <w:tblW w:w="5000" w:type="pct"/>
        <w:tblBorders>
          <w:top w:val="none" w:sz="0" w:space="0" w:color="auto"/>
          <w:left w:val="none" w:sz="0" w:space="0" w:color="auto"/>
          <w:bottom w:val="none" w:sz="0" w:space="0" w:color="auto"/>
          <w:right w:val="none" w:sz="0" w:space="0" w:color="auto"/>
          <w:insideH w:val="none" w:sz="0" w:space="0" w:color="auto"/>
          <w:insideV w:val="none" w:sz="0" w:space="0" w:color="auto"/>
        </w:tblBorders>
      </w:tblPr>
      <w:tr>
        <w:tc>
          <w:tcPr><w:tcW w:w="2100" w:type="pct"/></w:tcPr>
          <w:p>
            <w:pPr><w:jc w:val="center"/><w:spacing w:after="40"/></w:pPr>
            <w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman"/><w:b/><w:sz w:val="24"/></w:rPr><w:t>${companyUpper}</w:t></w:r>
          </w:p>
          <w:p>
            <w:pPr><w:jc w:val="center"/><w:spacing w:after="200"/></w:pPr>
            <w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman"/><w:sz w:val="24"/></w:rPr><w:t>-----***-----</w:t></w:r>
          </w:p>
          <w:p>
            <w:pPr><w:jc w:val="left"/><w:spacing w:after="40"/></w:pPr>
            <w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman"/><w:sz w:val="24"/></w:rPr><w:t>Số:</w:t></w:r>
          </w:p>
        </w:tc>
        <w:tc>
          <w:tcPr><w:tcW w:w="2900" w:type="pct"/></w:tcPr>
          <w:p>
            <w:pPr><w:jc w:val="center"/><w:spacing w:after="40"/></w:pPr>
            <w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman"/><w:b/><w:sz w:val="24"/></w:rPr><w:t>CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM</w:t></w:r>
          </w:p>
          <w:p>
            <w:pPr><w:jc w:val="center"/><w:spacing w:after="40"/></w:pPr>
            <w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman"/><w:b/><w:sz w:val="24"/></w:rPr><w:t>Độc lập – Tự do – Hạnh phúc</w:t></w:r>
          </w:p>
          <w:p>
            <w:pPr><w:jc w:val="center"/><w:spacing w:after="200"/></w:pPr>
            <w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman"/><w:sz w:val="24"/></w:rPr><w:t>-----***-----</w:t></w:r>
          </w:p>
          <w:p>
            <w:pPr><w:jc w:val="center"/><w:spacing w:after="40"/></w:pPr>
            <w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman"/><w:i/><w:sz w:val="24"/></w:rPr><w:t>Ngày ${resignParts.dd} Tháng ${resignParts.mm} Năm ${resignParts.yyyy}</w:t></w:r>
          </w:p>
        </w:tc>
      </w:tr>
    </w:tbl>

    <w:p><w:pPr><w:spacing w:before="80" w:after="80"/><w:jc w:val="center"/></w:pPr>
      <w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman"/><w:b/><w:sz w:val="26"/></w:rPr><w:t>QUYẾT ĐỊNH</w:t></w:r>
    </w:p>
    <w:p><w:pPr><w:spacing w:after="80"/><w:jc w:val="center"/></w:pPr>
      <w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman"/><w:b/><w:sz w:val="24"/></w:rPr><w:t>Chấm dứt Hợp đồng với Ông/Bà: ${employeeUpper}</w:t></w:r>
    </w:p>
    <w:p><w:pPr><w:spacing w:after="160"/><w:jc w:val="center"/></w:pPr>
      <w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman"/><w:b/><w:sz w:val="24"/></w:rPr><w:t>BAN GIÁM ĐỐC ${companyUpper}</w:t></w:r>
    </w:p>

    <w:p><w:pPr><w:spacing w:after="100"/></w:pPr>
      <w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman"/><w:i/><w:sz w:val="23"/></w:rPr><w:t>Căn cứ Bộ luật Lao động Việt Nam;</w:t></w:r>
    </w:p>
    <w:p><w:pPr><w:spacing w:after="100"/></w:pPr>
      <w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman"/><w:i/><w:sz w:val="23"/></w:rPr><w:t>Căn cứ nhiệm vụ và quyền hạn của Giám đốc Công ty;</w:t></w:r>
    </w:p>
    <w:p><w:pPr><w:spacing w:after="240"/></w:pPr>
      <w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman"/><w:i/><w:sz w:val="23"/></w:rPr><w:t>Căn cứ Hợp đồng giữa ${companyUpper} và ông/bà: ${employeeUpper}</w:t></w:r>
    </w:p>

    <w:p><w:pPr><w:spacing w:before="80" w:after="140"/><w:jc w:val="center"/></w:pPr>
      <w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman"/><w:b/><w:sz w:val="24"/></w:rPr><w:t>QUYẾT ĐỊNH</w:t></w:r>
    </w:p>

    <w:p><w:pPr><w:spacing w:after="120" w:line="276" w:lineRule="auto"/></w:pPr>
      <w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman"/><w:sz w:val="23"/></w:rPr><w:t>Điều 1: Nay quyết định chấm dứt hiệu lực Hợp đồng giữa ${companyUpper} và Ông/bà: ${employeeUpper} - MNV: ${escapeXml(params.employeeCode)}</w:t></w:r>
    </w:p>

    <w:p><w:pPr><w:spacing w:after="120"/></w:pPr>
      <w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman"/><w:sz w:val="23"/></w:rPr><w:t>Chức vụ: ${escapeXml(params.positionName || 'Nhân viên')}</w:t></w:r>
    </w:p>

    <w:p><w:pPr><w:spacing w:after="120"/></w:pPr>
      <w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman"/><w:sz w:val="23"/></w:rPr><w:t>Lý do: Ông/bà ${employeeUpper} có đơn xin thôi việc</w:t></w:r>
    </w:p>

    <w:p><w:pPr><w:spacing w:after="120" w:line="276" w:lineRule="auto"/></w:pPr>
      <w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman"/><w:sz w:val="23"/></w:rPr><w:t>Điều 2: Ông/bà ${employeeUpper} sẽ được thanh toán tiền công cho thời gian làm việc tại Công ty.</w:t></w:r>
    </w:p>

    <w:p><w:pPr><w:spacing w:after="120"/></w:pPr>
      <w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman"/><w:sz w:val="23"/></w:rPr><w:t>Điều 3: Quyết định này có hiệu lực kể từ ngày: ${resignParts.short}</w:t></w:r>
    </w:p>

    <w:p><w:pPr><w:spacing w:after="360" w:line="276" w:lineRule="auto"/></w:pPr>
      <w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman"/><w:sz w:val="23"/></w:rPr><w:t>Trưởng phòng hành chính nhân sự, các phòng ban liên quan và Ông/bà ${employeeUpper} có trách nhiệm thi hành quyết định này.</w:t></w:r>
    </w:p>

    <w:tbl>
      <w:tblPr>
        <w:tblW w:w="5000" w:type="pct"/>
        <w:tblBorders>
          <w:top w:val="none" w:sz="0" w:space="0" w:color="auto"/>
          <w:left w:val="none" w:sz="0" w:space="0" w:color="auto"/>
          <w:bottom w:val="none" w:sz="0" w:space="0" w:color="auto"/>
          <w:right w:val="none" w:sz="0" w:space="0" w:color="auto"/>
          <w:insideH w:val="none" w:sz="0" w:space="0" w:color="auto"/>
          <w:insideV w:val="none" w:sz="0" w:space="0" w:color="auto"/>
        </w:tblBorders>
      </w:tblPr>
      <w:tr>
        <w:tc>
          <w:tcPr><w:tcW w:w="1900" w:type="pct"/></w:tcPr>
          <w:p><w:pPr><w:spacing w:before="640" w:after="80"/></w:pPr>
            <w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman"/><w:b/><w:sz w:val="20"/></w:rPr><w:t>Nơi nhận:</w:t></w:r>
          </w:p>
          <w:p><w:pPr><w:spacing w:after="80"/></w:pPr>
            <w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman"/><w:i/><w:sz w:val="20"/></w:rPr><w:t>- Như điều 3;</w:t></w:r>
          </w:p>
          <w:p><w:pPr><w:spacing w:after="80"/></w:pPr>
            <w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman"/><w:i/><w:sz w:val="20"/></w:rPr><w:t>- Lưu P.HCNS</w:t></w:r>
          </w:p>
        </w:tc>
        <w:tc>
          <w:tcPr><w:tcW w:w="3100" w:type="pct"/></w:tcPr>
          <w:p>
            <w:pPr><w:jc w:val="center"/><w:spacing w:after="80"/></w:pPr>
            <w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman"/><w:b/><w:sz w:val="24"/></w:rPr><w:t>${companyUpper}</w:t></w:r>
          </w:p>
          <w:p>
            <w:pPr><w:jc w:val="center"/><w:spacing w:after="1400"/></w:pPr>
            <w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman"/><w:b/><w:sz w:val="24"/></w:rPr><w:t>${signerTitleUpper}</w:t></w:r>
          </w:p>
          <w:p>
            <w:pPr><w:jc w:val="center"/></w:pPr>
            <w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman"/><w:b/><w:sz w:val="24"/></w:rPr><w:t>${signerNameUpper}</w:t></w:r>
          </w:p>
        </w:tc>
      </w:tr>
    </w:tbl>
    <w:sectPr>
      <w:pgSz w:w="11906" w:h="16838"/>
      <w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="708" w:footer="708" w:gutter="0"/>
    </w:sectPr>
  </w:body>
</w:document>`;

  return wrapXmlInDocxBuffer(docXml);
}

/**
 * MẪU 3: BIÊN BẢN ĐỐI CHIẾU VÀ XÁC NHẬN CÔNG NỢ (DEBT_CONFIRMATION)
 */
function buildDebtConfirmationDocx(params: DecisionDocxParams): Buffer {
  const issueParts = formatDateParts(params.issueDate);
  const resignParts = formatDateParts(params.resignationDate);
  const joinParts = params.joinDate ? formatDateParts(params.joinDate) : null;
  const dobParts = params.dob ? formatDateParts(params.dob) : null;
  const cccdDateParts = params.cccdDate ? formatDateParts(params.cccdDate) : null;

  const companyUpper = escapeXml(params.companyName.toLocaleUpperCase('vi-VN'));
  const signerTitleUpper = escapeXml((params.signerTitle || 'GIÁM ĐỐC').toLocaleUpperCase('vi-VN'));
  const debtStatusStr = escapeXml(params.debtStatus || 'Đã hoàn thành đối chiếu — Không còn công nợ tồn đọng');
  const debtAmountStr = escapeXml(params.debtAmount || '0');
  const debtAmountTextStr = escapeXml(params.debtAmountText || 'Không đồng');
  const debtNotesStr = escapeXml(
    params.debtNotes || 'Đã bàn giao đầy đủ phương tiện, trang thiết bị, đồng phục và thanh toán dứt điểm các khoản doanh thu / tạm ứng.'
  );

  const docXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    <w:tbl>
      <w:tblPr>
        <w:tblW w:w="5000" w:type="pct"/>
        <w:tblBorders>
          <w:top w:val="none"/><w:left w:val="none"/><w:bottom w:val="none"/><w:right w:val="none"/>
          <w:insideH w:val="none"/><w:insideV w:val="none"/>
        </w:tblBorders>
      </w:tblPr>
      <w:tr>
        <w:tc>
          <w:tcPr><w:tcW w:w="2200" w:type="pct"/></w:tcPr>
          <w:p>
            <w:pPr><w:jc w:val="center"/><w:spacing w:after="60"/></w:pPr>
            <w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman"/><w:b/><w:sz w:val="22"/></w:rPr><w:t>${companyUpper}</w:t></w:r>
          </w:p>
          <w:p>
            <w:pPr><w:jc w:val="center"/><w:spacing w:after="60"/></w:pPr>
            <w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman"/><w:sz w:val="22"/></w:rPr><w:t>Số: ${escapeXml(params.decisionNumber)}</w:t></w:r>
          </w:p>
        </w:tc>
        <w:tc>
          <w:tcPr><w:tcW w:w="2800" w:type="pct"/></w:tcPr>
          <w:p>
            <w:pPr><w:jc w:val="center"/><w:spacing w:after="60"/></w:pPr>
            <w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman"/><w:b/><w:sz w:val="22"/></w:rPr><w:t>CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM</w:t></w:r>
          </w:p>
          <w:p>
            <w:pPr><w:jc w:val="center"/><w:spacing w:after="100"/></w:pPr>
            <w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman"/><w:b/><w:u w:val="single"/><w:sz w:val="24"/></w:rPr><w:t>Độc lập - Tự do - Hạnh phúc</w:t></w:r>
          </w:p>
          <w:p>
            <w:pPr><w:jc w:val="center"/><w:spacing w:after="60"/></w:pPr>
            <w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman"/><w:i/><w:sz w:val="22"/></w:rPr><w:t>Ngày ${issueParts.dd} tháng ${issueParts.mm} năm ${issueParts.yyyy}</w:t></w:r>
          </w:p>
        </w:tc>
      </w:tr>
    </w:tbl>

    <w:p>
      <w:pPr><w:jc w:val="center"/><w:spacing w:before="260" w:after="80"/></w:pPr>
      <w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman"/><w:b/><w:sz w:val="32"/></w:rPr><w:t>BIÊN BẢN XÁC NHẬN CÔNG NỢ</w:t></w:r>
    </w:p>
    <w:p>
      <w:pPr><w:jc w:val="center"/><w:spacing w:after="220"/></w:pPr>
      <w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman"/><w:b/><w:sz w:val="24"/></w:rPr><w:t>V/v: Đối chiếu bàn giao tài sản, đồng phục và nghĩa vụ tài chính khi nghỉ việc</w:t></w:r>
    </w:p>

    <w:p>
      <w:pPr><w:spacing w:before="120" w:after="100"/></w:pPr>
      <w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman"/><w:b/><w:sz w:val="26"/></w:rPr><w:t>I. THÔNG TIN NHÂN SỰ ĐỐI CHIẾU:</w:t></w:r>
    </w:p>

    <w:p>
      <w:pPr><w:ind w:left="360"/><w:spacing w:after="80"/></w:pPr>
      <w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman"/><w:sz w:val="26"/></w:rPr><w:t>- Họ và tên nhân sự: </w:t></w:r>
      <w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman"/><w:b/><w:sz w:val="26"/></w:rPr><w:t>${escapeXml(params.employeeName)}</w:t></w:r>
      <w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman"/><w:sz w:val="26"/></w:rPr><w:t>    — Mã nhân viên: </w:t></w:r>
      <w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman"/><w:b/><w:sz w:val="26"/></w:rPr><w:t>${escapeXml(params.employeeCode)}</w:t></w:r>
    </w:p>
    <w:p>
      <w:pPr><w:ind w:left="360"/><w:spacing w:after="80"/></w:pPr>
      <w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman"/><w:sz w:val="26"/></w:rPr><w:t>- Ngày sinh: ${dobParts ? dobParts.short : '................'}    — Giới tính: ${escapeXml(params.gender || '........')}</w:t></w:r>
    </w:p>
    <w:p>
      <w:pPr><w:ind w:left="360"/><w:spacing w:after="80"/></w:pPr>
      <w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman"/><w:sz w:val="26"/></w:rPr><w:t>- Số CCCD/CMND: ${escapeXml(params.cccdNumber || '................')}   Cấp ngày: ${cccdDateParts ? cccdDateParts.short : '................'}   Tại: ${escapeXml(params.cccdPlace || '................')}</w:t></w:r>
    </w:p>
    <w:p>
      <w:pPr><w:ind w:left="360"/><w:spacing w:after="80"/></w:pPr>
      <w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman"/><w:sz w:val="26"/></w:rPr><w:t>- Đơn vị / Chi nhánh: ${escapeXml(params.branchName || params.companyName)}</w:t></w:r>
    </w:p>
    <w:p>
      <w:pPr><w:ind w:left="360"/><w:spacing w:after="80"/></w:pPr>
      <w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman"/><w:sz w:val="26"/></w:rPr><w:t>- Phòng ban: ${escapeXml(params.departmentName || '................')}    — Chức vụ: ${escapeXml(params.positionName || 'Nhân viên')}</w:t></w:r>
    </w:p>
    <w:p>
      <w:pPr><w:ind w:left="360"/><w:spacing w:after="140"/></w:pPr>
      <w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman"/><w:sz w:val="26"/></w:rPr><w:t>- Ngày vào làm: ${joinParts ? joinParts.short : '................'}    — Ngày chốt công nợ / nghỉ việc: </w:t></w:r>
      <w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman"/><w:b/><w:sz w:val="26"/></w:rPr><w:t>${resignParts.short}</w:t></w:r>
    </w:p>

    <w:p>
      <w:pPr><w:spacing w:before="120" w:after="100"/></w:pPr>
      <w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman"/><w:b/><w:sz w:val="26"/></w:rPr><w:t>II. KẾT QUẢ ĐỐI CHIẾU &amp; XÁC NHẬN CÔNG NỢ:</w:t></w:r>
    </w:p>

    <w:p>
      <w:pPr><w:ind w:left="360"/><w:spacing w:after="90"/></w:pPr>
      <w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman"/><w:sz w:val="26"/></w:rPr><w:t>1. Bộ phận phối hợp đối chiếu: ${escapeXml(params.handoverDepartment)}</w:t></w:r>
    </w:p>
    <w:p>
      <w:pPr><w:ind w:left="360"/><w:spacing w:after="90"/></w:pPr>
      <w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman"/><w:sz w:val="26"/></w:rPr><w:t>2. Tình trạng công nợ: </w:t></w:r>
      <w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman"/><w:b/><w:sz w:val="26"/></w:rPr><w:t>${debtStatusStr}</w:t></w:r>
    </w:p>
    <w:p>
      <w:pPr><w:ind w:left="360"/><w:spacing w:after="90"/></w:pPr>
      <w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman"/><w:sz w:val="26"/></w:rPr><w:t>3. Tổng số tiền công nợ tồn đọng: </w:t></w:r>
      <w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman"/><w:b/><w:sz w:val="26"/></w:rPr><w:t>${debtAmountStr} VNĐ</w:t></w:r>
      <w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman"/><w:i/><w:sz w:val="24"/></w:rPr><w:t> (Bằng chữ: ${debtAmountTextStr})</w:t></w:r>
    </w:p>
    <w:p>
      <w:pPr><w:ind w:left="360"/><w:jc w:val="both"/><w:spacing w:after="160"/></w:pPr>
      <w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman"/><w:sz w:val="26"/></w:rPr><w:t>4. Nội dung ghi nhận chi tiết: ${debtNotesStr}</w:t></w:r>
    </w:p>

    <w:p>
      <w:pPr><w:jc w:val="both"/><w:spacing w:after="240"/></w:pPr>
      <w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman"/><w:sz w:val="26"/></w:rPr><w:t>Biên bản này được lập thành 02 (hai) bản có giá trị pháp lý như nhau làm căn cứ giải quyết chế độ chấm dứt Hợp đồng và lưu hồ sơ nhân sự tại Công ty.</w:t></w:r>
    </w:p>

    <w:tbl>
      <w:tblPr>
        <w:tblW w:w="5000" w:type="pct"/>
        <w:tblBorders>
          <w:top w:val="none"/><w:left w:val="none"/><w:bottom w:val="none"/><w:right w:val="none"/>
          <w:insideH w:val="none"/><w:insideV w:val="none"/>
        </w:tblBorders>
      </w:tblPr>
      <w:tr>
        <w:tc>
          <w:tcPr><w:tcW w:w="1666" w:type="pct"/></w:tcPr>
          <w:p>
            <w:pPr><w:jc w:val="center"/><w:spacing w:after="60"/></w:pPr>
            <w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman"/><w:b/><w:sz w:val="22"/></w:rPr><w:t>NGƯỜI LAO ĐỘNG</w:t></w:r>
          </w:p>
          <w:p>
            <w:pPr><w:jc w:val="center"/><w:spacing w:after="1200"/></w:pPr>
            <w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman"/><w:i/><w:sz w:val="20"/></w:rPr><w:t>(Ký và ghi rõ họ tên)</w:t></w:r>
          </w:p>
          <w:p>
            <w:pPr><w:jc w:val="center"/></w:pPr>
            <w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman"/><w:b/><w:sz w:val="22"/></w:rPr><w:t>${escapeXml(params.employeeName)}</w:t></w:r>
          </w:p>
        </w:tc>
        <w:tc>
          <w:tcPr><w:tcW w:w="1666" w:type="pct"/></w:tcPr>
          <w:p>
            <w:pPr><w:jc w:val="center"/><w:spacing w:after="60"/></w:pPr>
            <w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman"/><w:b/><w:sz w:val="22"/></w:rPr><w:t>PHÒNG KẾ TOÁN / HCNS</w:t></w:r>
          </w:p>
          <w:p>
            <w:pPr><w:jc w:val="center"/><w:spacing w:after="1200"/></w:pPr>
            <w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman"/><w:i/><w:sz w:val="20"/></w:rPr><w:t>(Ký xác nhận đối chiếu)</w:t></w:r>
          </w:p>
        </w:tc>
        <w:tc>
          <w:tcPr><w:tcW w:w="1668" w:type="pct"/></w:tcPr>
          <w:p>
            <w:pPr><w:jc w:val="center"/><w:spacing w:after="60"/></w:pPr>
            <w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman"/><w:b/><w:sz w:val="22"/></w:rPr><w:t>ĐẠI DIỆN CÔNG TY</w:t></w:r>
          </w:p>
          <w:p>
            <w:pPr><w:jc w:val="center"/><w:spacing w:after="1200"/></w:pPr>
            <w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman"/><w:b/><w:sz w:val="20"/></w:rPr><w:t>${signerTitleUpper}</w:t></w:r>
          </w:p>
          <w:p>
            <w:pPr><w:jc w:val="center"/></w:pPr>
            <w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman"/><w:b/><w:sz w:val="22"/></w:rPr><w:t>${escapeXml(params.signerName)}</w:t></w:r>
          </w:p>
        </w:tc>
      </w:tr>
    </w:tbl>
  </w:body>
</w:document>`;

  return wrapXmlInDocxBuffer(docXml);
}

export async function POST(req: Request, props: { params: Promise<{ id: string }> }) {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get('token')?.value;
    const payload = token ? verifyToken(token) : null;

    if (!payload) {
      return NextResponse.json({ error: 'Phiên đăng nhập đã hết hạn' }, { status: 401 });
    }

    const { id } = await props.params;
    const body = await req.json().catch(() => ({}));

    const employee = await prisma.employee.findUnique({
      where: { id },
      include: {
        company: true,
        branch: true,
        contracts: {
          orderBy: { startDate: 'desc' },
          take: 1,
        },
        histories: {
          where: { type: 'OFFBOARDING' },
          orderBy: { effectiveDate: 'desc' },
          take: 1,
        },
      },
    });

    if (!employee) {
      return NextResponse.json({ error: 'Không tìm thấy hồ sơ nhân viên' }, { status: 404 });
    }

    const latestContract = employee.contracts?.[0] || null;
    const offboardingHistory = employee.histories?.[0] || null;

    const catalogIds = [
      employee.departmentId,
      employee.positionId,
      employee.jobTitleId,
      latestContract?.typeId,
    ].filter((x): x is string => Boolean(x));
    const catalogs = catalogIds.length
      ? await prisma.catalog.findMany({ where: { id: { in: catalogIds } }, select: { id: true, name: true } })
      : [];
    const catMap = new Map(catalogs.map((c) => [c.id, c.name]));

    // Xác định trạng thái: RESIGNED (Nghỉ việc), TERMINATED (Sa thải), hoặc DEBT_CONFIRMATION (Xác nhận công nợ)
    const rawType =
      body.resignationType ||
      employee.resignationType ||
      (employee.status === 'TERMINATED' ? 'TERMINATED' : 'RESIGNED');
    const isDebtConfirmation = rawType === 'DEBT_CONFIRMATION' || body.docCategory === 'DEBT_CONFIRMATION';
    const isTerminated = !isDebtConfirmation && rawType === 'TERMINATED';
    const effectiveType = isDebtConfirmation ? 'DEBT_CONFIRMATION' : isTerminated ? 'TERMINATED' : 'RESIGNED';
    const targetTemplateTypeId = isDebtConfirmation
      ? 'DEBT_CONFIRMATION'
      : isTerminated
      ? 'DECISION_TERMINATED'
      : 'DECISION_RESIGNED';

    const companyName = employee.company?.name || 'CÔNG TY CỔ PHẦN NAM THẮNG';
    const companyAddress = employee.branch?.address || employee.company?.address || '';
    const defaultSignerName =
      employee.branch?.authorizedSignerName ||
      employee.branch?.representativeName ||
      employee.company?.authorizedSignerName ||
      employee.company?.representativeName ||
      '';
    const defaultSignerTitle =
      employee.branch?.authorizedSignerTitle ||
      employee.branch?.representativeTitle ||
      employee.company?.authorizedSignerTitle ||
      employee.company?.representativeTitle ||
      'GIÁM ĐỐC';

    const yearNow = new Date().getFullYear();
    const docPrefix = isDebtConfirmation ? 'XNCN' : isTerminated ? 'QĐST' : 'QĐNV';
    const decisionNumber =
      body.decisionNumber?.trim() ||
      `${employee.employeeCode}/${yearNow}/${docPrefix}-${employee.company?.code || 'NT'}`;
    const issueDate = body.issueDate || employee.resignationDate || new Date().toISOString().slice(0, 10);
    const resignationDate =
      body.resignationDate ||
      employee.resignationDate ||
      offboardingHistory?.effectiveDate ||
      new Date().toISOString().slice(0, 10);
    const defaultReasonText = isTerminated
      ? 'Vi phạm kỷ luật lao động và Nội quy Công ty'
      : 'Theo nguyện vọng cá nhân';
    const resignationReason =
      body.resignationReason?.trim() ||
      employee.resignationReason ||
      offboardingHistory?.notes ||
      defaultReasonText;
    const signerName = defaultSignerName || body.signerName || '';
    const signerTitle = defaultSignerTitle || body.signerTitle?.trim() || 'GIÁM ĐỐC';
    const resignPartsForVar = formatDateParts(resignationDate || issueDate);
    const resignationDateTitle = `Ngày ${resignPartsForVar.dd} Tháng ${resignPartsForVar.mm} Năm ${resignPartsForVar.yyyy}`;
    const handoverDepartment =
      body.handoverDepartment?.trim() || 'Bộ phận Quản lý trực tiếp, Phòng Kế toán & Phòng Hành chính - Nhân sự';
    const departmentName = employee.departmentId ? catMap.get(employee.departmentId) || '' : '';
    const rawPositionName = employee.positionId ? catMap.get(employee.positionId) || '' : '';
    const jobTitleName = employee.jobTitleId ? catMap.get(employee.jobTitleId) || '' : '';
    const positionName = formatCombinedPositionTitle(rawPositionName, jobTitleName);
    const contractNumber =
      body.contractNumber !== undefined ? body.contractNumber : latestContract?.contractNumber || '';
    const contractSignDate = latestContract?.signDate || latestContract?.startDate || '';

    const rawDebtAmount = Number(String(body.debtAmount || '0').replace(/\D/g, '')) || 0;
    const formattedDebtAmount = new Intl.NumberFormat('vi-VN').format(rawDebtAmount);
    const debtAmountText = rawDebtAmount > 0 ? numberToVietnameseCurrency(rawDebtAmount) : 'Không đồng';
    const debtStatus =
      body.debtStatus?.trim() ||
      (rawDebtAmount > 0
        ? 'Còn công nợ cần thanh toán / khấu trừ'
        : 'Đã hoàn thành đối chiếu — Không còn công nợ tồn đọng');
    const debtNotes =
      body.debtNotes?.trim() ||
      'Đã bàn giao đầy đủ phương tiện, trang thiết bị, đồng phục và thanh toán dứt điểm các khoản doanh thu / tạm ứng.';

    // Tìm mẫu DOCX tùy chỉnh theo trạng thái (DECISION_RESIGNED, DECISION_TERMINATED, DEBT_CONFIRMATION) nếu có
    let customTemplateBuffer: Buffer | undefined = undefined;
    let usedTemplateName = isDebtConfirmation
      ? 'Biên bản Xác nhận Công nợ'
      : isTerminated
      ? 'Quyết định Kỷ luật Sa thải'
      : 'Quyết định Nghỉ việc';

    if (body.templateId && body.templateId !== 'BUILTIN') {
      const selectedTpl = await prisma.contractTemplate.findUnique({ where: { id: body.templateId } });
      if (selectedTpl) {
        try {
          customTemplateBuffer = await StorageProvider.downloadFile(
            selectedTpl.driveFileId,
            employee.companyId,
            'CONTRACT_TEMPLATE',
            selectedTpl.fileName
          );
          usedTemplateName = selectedTpl.name;
        } catch {
          customTemplateBuffer = undefined;
        }
      }
    } else if (body.templateId !== 'BUILTIN') {
      const candidateTemplates = await prisma.contractTemplate.findMany({
        where: { contractTypeId: targetTemplateTypeId, status: { in: ['ACTIVE', 'HOẠT ĐỘNG'] } },
        orderBy: { createdAt: 'desc' },
      });
      const matchedTpl = candidateTemplates.find((t) => {
        try {
          const cIds = JSON.parse(t.companyIdsJson || '[]');
          return cIds.includes('ALL') || cIds.includes(employee.companyId);
        } catch {
          return true;
        }
      });
      if (matchedTpl) {
        try {
          customTemplateBuffer = await StorageProvider.downloadFile(
            matchedTpl.driveFileId,
            employee.companyId,
            'CONTRACT_TEMPLATE',
            matchedTpl.fileName
          );
          usedTemplateName = matchedTpl.name;
        } catch {
          customTemplateBuffer = undefined;
        }
      }
    }

    let docxBuffer: Buffer;

    if (customTemplateBuffer) {
      const signerBranch = employee.branch;
      const baseSalaryNum = latestContract?.baseSalary || 0;
      const allowanceNum = latestContract?.allowance || 0;
      const contractTypeName = latestContract?.typeId
        ? catMap.get(latestContract.typeId) || latestContract.contractType || 'Hợp đồng lao động'
        : latestContract?.contractType || 'Hợp đồng lao động';
      const durationMonths = latestContract
        ? formatContractDuration(latestContract.startDate, latestContract.endDate, latestContract.docxTemplatePath)
        : '';
      const durationYears = latestContract
        ? formatContractDurationYear(latestContract.startDate, latestContract.endDate, latestContract.docxTemplatePath)
        : '';

      const templateVariables = {
        companyCode: employee.company?.code || '',
        maCongTy: employee.company?.code || '',
        companyName,
        taxCode: employee.company?.taxCode || '',
        companyAddress,
        branchCode: signerBranch?.code || '',
        maChiNhanh: signerBranch?.code || '',
        branchName: signerBranch?.name || '',
        branchAddress: signerBranch?.address || '',
        branchPhone: signerBranch?.phone || '',
        branchEmail: signerBranch?.email || '',
        representativeName: signerBranch?.representativeName || employee.company?.representativeName || '',
        representativeTitle: signerBranch?.representativeTitle || employee.company?.representativeTitle || '',
        authorizedSignerName: signerBranch?.authorizedSignerName || employee.company?.authorizedSignerName || '',
        authorizedSignerTitle: signerBranch?.authorizedSignerTitle || employee.company?.authorizedSignerTitle || '',
        authorizationDocument: signerBranch?.authorizationDocument || employee.company?.authorizationDocument || '',
        signerName,
        signerTitle,
        signerBasis: signerBranch?.representativeName
          ? 'Người đại diện theo pháp luật'
          : `Theo văn bản ủy quyền số ${signerBranch?.authorizationDocument || ''}`,
        decisionNumber,
        soQuyetDinh: decisionNumber,
        issueDate: formatVietnameseDateLong(issueDate),
        issueDateShort: formatVietnameseDateShort(issueDate),
        ngayBanHanh: formatVietnameseDateShort(issueDate),
        ngayBanHanhChu: formatVietnameseDateLong(issueDate),
        resignationDate: formatVietnameseDateLong(resignationDate),
        resignationDateShort: formatVietnameseDateShort(resignationDate),
        resignationDateTitle,
        ngayNghiViec: formatVietnameseDateShort(resignationDate),
        ngayNghiViecChu: formatVietnameseDateLong(resignationDate),
        ngayNghiViecTitle: resignationDateTitle,
        resignationType: isTerminated ? 'Sa thải' : 'Nghỉ việc',
        trangThaiNghiViec: isTerminated ? 'Sa thải' : 'Nghỉ việc',
        resignationReason,
        lyDoNghiViec: resignationReason,
        handoverDepartment,
        boPhanBanGiao: handoverDepartment,
        boPhanDoiChieu: handoverDepartment,
        soPhieuCongNo: decisionNumber,
        debtNumber: decisionNumber,
        ngayXacNhan: formatVietnameseDateShort(issueDate),
        ngayXacNhanChu: formatVietnameseDateLong(issueDate),
        tinhTrangCongNo: debtStatus,
        debtStatus,
        soTienCongNo: formattedDebtAmount,
        debtAmount: formattedDebtAmount,
        soTienCongNoChu: debtAmountText,
        debtAmountText,
        noiDungCongNo: debtNotes,
        debtNotes,
        employeeName: employee.fullName,
        hoTen: employee.fullName,
        employeeCode: employee.employeeCode,
        maNhanVien: employee.employeeCode,
        dob: formatVietnameseDateLong(employee.dob),
        ngaySinh: formatVietnameseDateLong(employee.dob),
        dobShort: formatVietnameseDateShort(employee.dob),
        ngaySinhNgan: formatVietnameseDateShort(employee.dob),
        gioiTinh: employee.gender || '',
        danToc: employee.ethnicity || '',
        tonGiao: employee.religion || '',
        quocTich: employee.nationality || 'Việt Nam',
        soDienThoai: employee.phone || '',
        email: employee.email || '',
        cccdNumber: employee.cccdNumber || '',
        soCccd: employee.cccdNumber || '',
        cccdDate: formatVietnameseDateShort(employee.cccdDate),
        ngayCapCccd: formatVietnameseDateShort(employee.cccdDate),
        ngayCapCccdNgan: formatVietnameseDateShort(employee.cccdDate),
        ngayCapCccdChu: formatVietnameseDateLong(employee.cccdDate),
        cccdExpiry: formatVietnameseDateShort(employee.cccdExpiry),
        ngayHetHanCccd: formatVietnameseDateShort(employee.cccdExpiry),
        cccdPlace: employee.cccdPlace || '',
        noiCapCccd: employee.cccdPlace || '',
        addressPermanent: employee.addressPermanent || '',
        diaChiThuongTru: employee.addressPermanent || '',
        diaChiTamTru: employee.addressCurrent || '',
        soGiayPhepLaiXe: employee.driverLicenseNumber || '',
        hangGiayPhepLaiXe: employee.driverLicenseClass || '',
        ngayCapGiayPhepLaiXe: formatVietnameseDateShort(employee.driverLicenseDate),
        ngayHetHanGiayPhepLaiXe: formatVietnameseDateShort(employee.driverLicenseExpiry),
        noiCapGiayPhepLaiXe: employee.driverLicensePlace || '',
        trinhDoVanHoa: employee.educationLevel || '',
        trinhDoDaoTao: employee.trainingLevel || '',
        noiDaoTao: employee.trainingPlace || '',
        namTotNghiep: employee.graduationYear?.toString() || '',
        loaiTotNghiep: employee.graduationType || '',
        tinhTrangHonNhan: employee.maritalStatus || '',
        joinDate: formatVietnameseDateLong(employee.joinDate),
        joinDateShort: formatVietnameseDateShort(employee.joinDate),
        ngayVaoLam: formatVietnameseDateShort(employee.joinDate),
        positionName,
        chucVu: rawPositionName,
        viTriCongViec: jobTitleName,
        jobTitle: jobTitleName,
        khuVucCongTac: employee.workArea || '',
        workArea: employee.workArea || '',
        khoiNhanSuChiTiet: formatStaffSubGroupLabel(employee.staffSubGroup, employee.staffGroup),
        departmentName,
        contractNumber,
        loaiHopDong: contractTypeName,
        contractTypeName,
        thoiHanHopDong: durationMonths,
        thoiHanHopDongNam: durationYears,
        startDate: latestContract?.startDate ? formatVietnameseDateLong(latestContract.startDate) : '',
        startDateShort: latestContract?.startDate ? formatVietnameseDateShort(latestContract.startDate) : '',
        endDate: latestContract?.endDate ? formatVietnameseDateLong(latestContract.endDate) : 'Không thời hạn',
        endDateShort: latestContract?.endDate ? formatVietnameseDateShort(latestContract.endDate) : 'Không thời hạn',
        signDate: contractSignDate ? formatVietnameseDateLong(contractSignDate) : '',
        signDateShort: contractSignDate ? formatVietnameseDateShort(contractSignDate) : '',
        baseSalary: new Intl.NumberFormat('vi-VN').format(baseSalaryNum),
        baseSalaryText: numberToVietnameseCurrency(baseSalaryNum),
        luongHeSo107: new Intl.NumberFormat('vi-VN').format(Math.round(baseSalaryNum * 1.07)),
        luongHeSo107Text: numberToVietnameseCurrency(Math.round(baseSalaryNum * 1.07)),
        allowance: new Intl.NumberFormat('vi-VN').format(allowanceNum),
        allowanceText: numberToVietnameseCurrency(allowanceNum),
        tongLuong: new Intl.NumberFormat('vi-VN').format(Math.round(baseSalaryNum + allowanceNum)),
        tongLuongText: numberToVietnameseCurrency(Math.round(baseSalaryNum + allowanceNum)),
        ghiChuHopDong: latestContract?.notes || '',
        notes: latestContract?.notes || '',
      };

      docxBuffer = generateContractDocx(null, templateVariables, customTemplateBuffer);
    } else {
      const decisionParams: DecisionDocxParams = {
        companyName,
        companyAddress,
        decisionNumber,
        issueDate,
        signerName,
        signerTitle,
        employeeName: employee.fullName,
        employeeCode: employee.employeeCode,
        dob: employee.dob || '',
        gender: employee.gender || '',
        cccdNumber: employee.cccdNumber || '',
        cccdDate: employee.cccdDate || '',
        cccdPlace: employee.cccdPlace || '',
        addressPermanent: employee.addressPermanent || '',
        departmentName,
        positionName,
        branchName: employee.branch?.name || '',
        joinDate: employee.joinDate || '',
        resignationDate,
        resignationType: effectiveType,
        resignationReason,
        contractNumber,
        contractSignDate,
        handoverDepartment,
        debtStatus,
        debtAmount: formattedDebtAmount,
        debtAmountText,
        debtNotes,
      };

      docxBuffer = isDebtConfirmation
        ? buildDebtConfirmationDocx(decisionParams)
        : isTerminated
        ? buildTerminationDecisionDocx(decisionParams)
        : buildVoluntaryResignationDocx(decisionParams);
    }

    if (body.previewOnly) {
      const [pdfBuffer, converted] = await Promise.all([
        convertDocxToPdf(docxBuffer).catch(() => null),
        mammoth.convertToHtml({ buffer: docxBuffer }).catch(() => ({ value: '' })),
      ]);
      return NextResponse.json({
        pdfBase64: pdfBuffer ? pdfBuffer.toString('base64') : '',
        html: converted.value,
        templateName: usedTemplateName,
        isCustomTemplate: Boolean(customTemplateBuffer),
        effectiveType,
      });
    }

    const isPdf = String(body.format || '').toLowerCase() === 'pdf';
    const finalBuffer = isPdf ? await convertDocxToPdf(docxBuffer) : docxBuffer;
    const ext = isPdf ? 'pdf' : 'docx';

    writeAuditLog({
      userId: payload.userId,
      companyId: employee.companyId,
      action: 'EXPORT',
      module: 'EMPLOYEE',
      recordId: employee.id,
      details: {
        message: `[${payload.fullName}] Xuất ${
          isDebtConfirmation ? 'Xác nhận Công nợ' : isTerminated ? 'Quyết định Sa thải' : 'Quyết định Nghỉ việc'
        } (${ext.toUpperCase()}, Số: ${decisionNumber}, Mẫu: ${usedTemplateName}) cho nhân viên ${employee.fullName} (${employee.employeeCode})`,
        actorName: payload.fullName,
        decisionNumber,
        resignationType: effectiveType,
        templateName: usedTemplateName,
        employeeCode: employee.employeeCode,
        fullName: employee.fullName,
        format: ext.toUpperCase(),
      },
      req,
    });

    const rawFileName = `${employee.employeeCode}_${employee.fullName}_${usedTemplateName}.${ext}`.replace(
      /[/\\?%*:|"<>]/g,
      '_'
    );
    const asciiFileName = rawFileName
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/đ/g, 'd')
      .replace(/Đ/g, 'D')
      .replace(/[^\x20-\x7E]/g, '_');

    return new NextResponse(finalBuffer as unknown as BodyInit, {
      status: 200,
      headers: {
        'Content-Type': isPdf
          ? 'application/pdf'
          : 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        'Content-Disposition': `attachment; filename="${asciiFileName}"; filename*=UTF-8''${encodeURIComponent(rawFileName)}`,
      },
    });
  } catch (error: any) {
    return NextResponse.json({ error: error.message || 'Lỗi khi xuất quyết định nghỉ việc / sa thải' }, { status: 500 });
  }
}
