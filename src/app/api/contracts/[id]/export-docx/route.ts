import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { generateContractDocx, convertDocxToPdf } from '@/lib/docx';
import { StorageProvider } from '@/lib/storage';
import {
  normalizeStaffGroupToCode,
  formatCombinedPositionTitle,
  formatStaffSubGroupLabel,
} from '@/lib/db-value-map';
import { cookies } from 'next/headers';
import { verifyToken } from '@/lib/auth';
import {
  formatContractDuration,
  formatContractDurationYear,
  formatVietnameseDateLong,
  formatVietnameseDateShort,
  numberToVietnameseCurrency,
} from '@/lib/vietnamese-format';
import { writeAuditLog } from '@/lib/audit-log';

export async function GET(req: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  try {
    const token = (await cookies()).get('token')?.value;
    const payload = token ? verifyToken(token) : null;
    if (!payload) return NextResponse.json({ error: 'Phiên đăng nhập đã hết hạn' }, { status: 401 });
    const contract = await prisma.contract.findUnique({
      where: { id: params.id },
      include: {
        company: true,
        employee: { include: { branch: true } },
      },
    });

    if (!contract) {
      return NextResponse.json({ error: 'Không tìm thấy hợp đồng' }, { status: 404 });
    }
    if (!payload.isSystemAdmin && payload.activeCompanyId !== contract.companyId) {
      return NextResponse.json({ error: 'Bạn không có quyền xuất hợp đồng này' }, { status: 403 });
    }

    const catalogIds = [
      contract.employee.departmentId,
      contract.employee.positionId,
      contract.employee.jobTitleId,
      contract.typeId,
    ].filter((id): id is string => Boolean(id));
    const catalogs = catalogIds.length ? await prisma.catalog.findMany({ where: { id: { in: catalogIds } } }) : [];
    const catalogNames = new Map(catalogs.map((item) => [item.id, item.name]));

    const { searchParams } = new URL(req.url);
    const templateId = searchParams.get('templateId');
    const outputFormat = (searchParams.get('format') || 'docx').toLowerCase();

    let templateBuffer: Buffer | undefined = undefined;
    let resolvedTemplateName = '';
    if (templateId) {
      const tpl = await prisma.contractTemplate.findUnique({ where: { id: templateId } });
      if (tpl) {
        resolvedTemplateName = tpl.name || tpl.fileName.replace(/\.docx$/i, '');
        templateBuffer = await StorageProvider.downloadFile(tpl.driveFileId, contract.companyId, 'CONTRACT_TEMPLATE', tpl.fileName);
      } else {
        const fileMeta = await prisma.fileMetadata.findFirst({
          where: { id: templateId, companyId: contract.companyId, moduleName: 'CONTRACT_TEMPLATE' },
        });
        if (fileMeta) {
          resolvedTemplateName = fileMeta.fileName.replace(/\.docx$/i, '');
          templateBuffer = await StorageProvider.downloadFile(fileMeta.driveFileId, fileMeta.companyId, fileMeta.moduleName, fileMeta.fileName);
        }
      }
    }

    if (!templateBuffer) {
      const targetTypeIds = contract.typeId ? [contract.typeId, 'ALL'] : ['ALL'];
      const empStaffGroup = normalizeStaffGroupToCode(contract.employee.staffGroup, contract.employee.employeeCode);
      const allTemplates = await prisma.contractTemplate.findMany({
        where: { contractTypeId: { in: targetTypeIds }, status: 'ACTIVE' },
        orderBy: { createdAt: 'desc' },
      });
      const empBranchId = contract.employee.branchId || '';
      const checkTemplateMatch = (
        t: (typeof allTemplates)[number],
        requireExactType: boolean,
        requireExactBranch: boolean
      ) => {
        if (requireExactType && contract.typeId && t.contractTypeId !== contract.typeId) return false;
        try {
          const rawList: string[] = JSON.parse(t.companyIdsJson || '[]');
          const staffToken = rawList.find((item) => typeof item === 'string' && item.startsWith('__STAFF_GROUP:'));
          const tplStaffGroup = staffToken ? staffToken.replace('__STAFF_GROUP:', '') : 'ALL';
          const branchTokens = rawList.filter((item) => typeof item === 'string' && item.startsWith('__BRANCH:'));
          const rawBranchIds = branchTokens.map((tok) => tok.replace('__BRANCH:', '')).filter(Boolean);
          const tplBranchIds = rawBranchIds.length > 0 ? rawBranchIds : ['ALL'];
          const cIds = rawList.filter(
            (item) => typeof item === 'string' && !item.startsWith('__STAFF_GROUP:') && !item.startsWith('__BRANCH:')
          );
          const companyOk = cIds.includes('ALL') || cIds.includes(contract.companyId);
          const staffOk = tplStaffGroup === 'ALL' || tplStaffGroup === empStaffGroup;
          const branchOk = requireExactBranch
            ? Boolean(empBranchId) && !tplBranchIds.includes('ALL') && tplBranchIds.includes(empBranchId)
            : tplBranchIds.includes('ALL') || !empBranchId || tplBranchIds.includes(empBranchId);
          return companyOk && staffOk && branchOk;
        } catch {
          return !requireExactBranch;
        }
      };
      const matched =
        allTemplates.find((t) => checkTemplateMatch(t, true, true)) ||
        allTemplates.find((t) => checkTemplateMatch(t, true, false)) ||
        allTemplates.find((t) => checkTemplateMatch(t, false, true)) ||
        allTemplates.find((t) => checkTemplateMatch(t, false, false));
      if (matched) {
        resolvedTemplateName = matched.name || matched.fileName.replace(/\.docx$/i, '');
        templateBuffer = await StorageProvider.downloadFile(matched.driveFileId, contract.companyId, 'CONTRACT_TEMPLATE', matched.fileName);
      } else if (contract.typeId) {
        const fallbackMeta = await prisma.fileMetadata.findFirst({
          where: { companyId: contract.companyId, moduleName: 'CONTRACT_TEMPLATE', recordId: contract.typeId },
          orderBy: { createdAt: 'desc' },
        });
        if (fallbackMeta) {
          resolvedTemplateName = fallbackMeta.fileName.replace(/\.docx$/i, '');
          templateBuffer = await StorageProvider.downloadFile(fallbackMeta.driveFileId, fallbackMeta.companyId, fallbackMeta.moduleName, fallbackMeta.fileName);
        }
      }
    }

    const signerBranch = contract.employee.branch;
    const contractTypeName = contract.typeId
      ? catalogNames.get(contract.typeId) || contract.contractType || 'Hợp đồng lao động'
      : contract.contractType || 'Hợp đồng lao động';
    const durationMonths = formatContractDuration(contract.startDate, contract.endDate, contract.docxTemplatePath);
    const durationYears = formatContractDurationYear(contract.startDate, contract.endDate, contract.docxTemplatePath);

    const docxBuffer = generateContractDocx(contract.docxTemplatePath, {
      companyCode: contract.company.code || '',
      maCongTy: contract.company.code || '',
      companyName: contract.company.name,
      tenCongTy: contract.company.name,
      ten_congty: contract.company.name,
      taxCode: contract.company.taxCode || '',
      companyAddress: contract.company.address || '',
      branchCode: signerBranch?.code || '',
      maChiNhanh: signerBranch?.code || '',
      branchName: signerBranch?.name || '',
      branchAddress: signerBranch?.address || '',
      branchPhone: signerBranch?.phone || '',
      branchEmail: signerBranch?.email || '',
      representativeName: signerBranch?.representativeName || contract.company.representativeName || '',
      representativeTitle: signerBranch?.representativeTitle || contract.company.representativeTitle || '',
      authorizedSignerName: signerBranch?.authorizedSignerName || '',
      authorizedSignerTitle: signerBranch?.authorizedSignerTitle || '',
      authorizationDocument: signerBranch?.authorizationDocument || '',
      signerName:
        signerBranch?.representativeName ||
        signerBranch?.authorizedSignerName ||
        contract.company.representativeName ||
        '',
      signerTitle: signerBranch?.representativeName
        ? signerBranch.representativeTitle || ''
        : signerBranch?.authorizedSignerTitle || contract.company.representativeTitle || '',
      signerBasis: signerBranch?.representativeName
        ? 'Người đại diện theo pháp luật'
        : `Theo văn bản ủy quyền số ${signerBranch?.authorizationDocument || ''}`,
      employeeName: contract.employee.fullName,
      hoTen: contract.employee.fullName,
      employeeCode: contract.employee.employeeCode,
      maNhanVien: contract.employee.employeeCode,
      dob: formatVietnameseDateLong(contract.employee.dob),
      ngaySinh: formatVietnameseDateLong(contract.employee.dob),
      dobShort: formatVietnameseDateShort(contract.employee.dob),
      ngaySinhNgan: formatVietnameseDateShort(contract.employee.dob),
      ngaySinhShort: formatVietnameseDateShort(contract.employee.dob),
      gioiTinh: contract.employee.gender || '',
      danToc: contract.employee.ethnicity || '',
      tonGiao: contract.employee.religion || '',
      quocTich: contract.employee.nationality || '',
      soDienThoai: contract.employee.phone || '',
      email: contract.employee.email || '',
      cccdNumber: contract.employee.cccdNumber || '',
      soCccd: contract.employee.cccdNumber || '',
      cccdDate: formatVietnameseDateShort(contract.employee.cccdDate),
      ngayCapCccd: formatVietnameseDateShort(contract.employee.cccdDate),
      ngayCapCccdNgan: formatVietnameseDateShort(contract.employee.cccdDate),
      ngayCapCccdShort: formatVietnameseDateShort(contract.employee.cccdDate),
      ngayCapCccdChu: formatVietnameseDateLong(contract.employee.cccdDate),
      cccdDateShort: formatVietnameseDateShort(contract.employee.cccdDate),
      cccdExpiry: formatVietnameseDateShort(contract.employee.cccdExpiry),
      ngayHetHanCccd: formatVietnameseDateShort(contract.employee.cccdExpiry),
      ngayHetHanCccdNgan: formatVietnameseDateShort(contract.employee.cccdExpiry),
      ngayHetHanCccdShort: formatVietnameseDateShort(contract.employee.cccdExpiry),
      ngayHetHanCccdChu: formatVietnameseDateLong(contract.employee.cccdExpiry),
      cccdExpiryShort: formatVietnameseDateShort(contract.employee.cccdExpiry),
      cccdPlace: contract.employee.cccdPlace || '',
      noiCapCccd: contract.employee.cccdPlace || '',
      addressPermanent: contract.employee.addressPermanent || '',
      diaChiThuongTru: contract.employee.addressPermanent || '',
      diaChiTamTru: contract.employee.addressCurrent || '',
      soGiayPhepLaiXe: contract.employee.driverLicenseNumber || '',
      hangGiayPhepLaiXe: contract.employee.driverLicenseClass || '',
      ngayCapGiayPhepLaiXe: formatVietnameseDateShort(contract.employee.driverLicenseDate),
      ngayHetHanGiayPhepLaiXe: formatVietnameseDateShort(contract.employee.driverLicenseExpiry),
      noiCapGiayPhepLaiXe: contract.employee.driverLicensePlace || '',
      trinhDoVanHoa: contract.employee.educationLevel || '',
      trinhDoDaoTao: contract.employee.trainingLevel || '',
      noiDaoTao: contract.employee.trainingPlace || '',
      namTotNghiep: contract.employee.graduationYear?.toString() || '',
      loaiTotNghiep: contract.employee.graduationType || '',
      tinhTrangHonNhan: contract.employee.maritalStatus || '',
      joinDate: formatVietnameseDateLong(contract.employee.joinDate),
      joinDateShort: formatVietnameseDateShort(contract.employee.joinDate),
      driverLicenseDate: formatVietnameseDateLong(contract.employee.driverLicenseDate),
      driverLicenseDateShort: formatVietnameseDateShort(contract.employee.driverLicenseDate),
      driverLicenseExpiry: formatVietnameseDateLong(contract.employee.driverLicenseExpiry),
      driverLicenseExpiryShort: formatVietnameseDateShort(contract.employee.driverLicenseExpiry),
      positionName: formatCombinedPositionTitle(
        contract.employee.positionId ? catalogNames.get(contract.employee.positionId) || '' : '',
        contract.employee.jobTitleId ? catalogNames.get(contract.employee.jobTitleId) || '' : ''
      ),
      chucVu: contract.employee.positionId ? catalogNames.get(contract.employee.positionId) || '' : '',
      viTriCongViec: contract.employee.jobTitleId ? catalogNames.get(contract.employee.jobTitleId) || '' : '',
      jobTitle: contract.employee.jobTitleId ? catalogNames.get(contract.employee.jobTitleId) || '' : '',
      khuVucCongTac: contract.employee.workArea || '',
      workArea: contract.employee.workArea || '',
      khoiNhanSuChiTiet: formatStaffSubGroupLabel(contract.employee.staffSubGroup, contract.employee.staffGroup),
      departmentName: contract.employee.departmentId ? catalogNames.get(contract.employee.departmentId) || '' : '',
      contractNumber: contract.contractNumber,
      loaiHopDong: contractTypeName,
      contractTypeName,
      thoiHanHopDong: durationMonths,
      thoiHanHopDongNam: durationYears,
      contractDuration: durationMonths,
      startDate: formatVietnameseDateLong(contract.startDate),
      startDateShort: formatVietnameseDateShort(contract.startDate),
      endDate: contract.endDate ? formatVietnameseDateLong(contract.endDate) : 'Không thời hạn',
      endDateShort: contract.endDate ? formatVietnameseDateShort(contract.endDate) : 'Không thời hạn',
      signDate: formatVietnameseDateLong(contract.signDate),
      signDateShort: formatVietnameseDateShort(contract.signDate),
      baseSalary: new Intl.NumberFormat('vi-VN').format(contract.baseSalary),
      baseSalaryText: numberToVietnameseCurrency(contract.baseSalary),
      responsibilitySalary: new Intl.NumberFormat('vi-VN').format(Math.round(contract.responsibilitySalary || 0)),
      responsibilitySalaryText: numberToVietnameseCurrency(Math.round(contract.responsibilitySalary || 0)),
      luongTrachNhiem: new Intl.NumberFormat('vi-VN').format(Math.round(contract.responsibilitySalary || 0)),
      luongTrachNhiemText: numberToVietnameseCurrency(Math.round(contract.responsibilitySalary || 0)),
      luongTrachNhiemChu: numberToVietnameseCurrency(Math.round(contract.responsibilitySalary || 0)),
      luongHeSo107: new Intl.NumberFormat('vi-VN').format(Math.round(contract.baseSalary * 1.07)),
      luongHeSo107Text: numberToVietnameseCurrency(Math.round(contract.baseSalary * 1.07)),
      baseSalary107: new Intl.NumberFormat('vi-VN').format(Math.round(contract.baseSalary * 1.07)),
      baseSalary107Text: numberToVietnameseCurrency(Math.round(contract.baseSalary * 1.07)),
      allowance: new Intl.NumberFormat('vi-VN').format(contract.allowance),
      allowanceText: numberToVietnameseCurrency(contract.allowance),
      tongLuong: new Intl.NumberFormat('vi-VN').format(
        Math.round(contract.baseSalary + (contract.responsibilitySalary || 0) + contract.allowance)
      ),
      tongLuongText: numberToVietnameseCurrency(
        Math.round(contract.baseSalary + (contract.responsibilitySalary || 0) + contract.allowance)
      ),
      phiQuanLy: new Intl.NumberFormat('vi-VN').format(Math.round(contract.managementFee || 0)),
      managementFee: new Intl.NumberFormat('vi-VN').format(Math.round(contract.managementFee || 0)),
      phiQuanLyText: (() => {
        const raw = numberToVietnameseCurrency(Math.round(contract.managementFee || 0));
        return raw ? raw.charAt(0).toLocaleUpperCase('vi-VN') + raw.slice(1) : '';
      })(),
      phiQuanLyChu: (() => {
        const raw = numberToVietnameseCurrency(Math.round(contract.managementFee || 0));
        return raw ? raw.charAt(0).toLocaleUpperCase('vi-VN') + raw.slice(1) : '';
      })(),
      managementFeeText: (() => {
        const raw = numberToVietnameseCurrency(Math.round(contract.managementFee || 0));
        return raw ? raw.charAt(0).toLocaleUpperCase('vi-VN') + raw.slice(1) : '';
      })(),
      phanLoaiXe: contract.vehicleCategory || '',
      hinhThucXe: contract.vehicleCategory || '',
      vehicleCategory: contract.vehicleCategory || '',
      loaiXe: contract.vehicleType || '',
      vehicleType: contract.vehicleType || '',
      bienKiemSoat: contract.licensePlate || '',
      bienSoXe: contract.licensePlate || '',
      licensePlate: contract.licensePlate || '',
      soKhung: contract.chassisNumber || '',
      chassisNumber: contract.chassisNumber || '',
      soMay: contract.engineNumber || '',
      engineNumber: contract.engineNumber || '',
      namSanXuat: contract.manufactureYear || '',
      namSx: contract.manufactureYear || '',
      manufactureYear: contract.manufactureYear || '',
      ghiChuXe: contract.vehicleNotes || '',
      vehicleNotes: contract.vehicleNotes || '',
      ghiChuHopDong: contract.notes || '',
      notes: contract.notes || '',
    }, templateBuffer);

    const isPdf = outputFormat === 'pdf';
    const finalBuffer = isPdf ? await convertDocxToPdf(docxBuffer) : docxBuffer;

    writeAuditLog({
      userId: payload.userId,
      companyId: contract.companyId,
      action: 'EXPORT',
      module: 'CONTRACT',
      recordId: contract.id,
      details: {
        message: `Xuất file ${isPdf ? 'PDF' : 'DOCX'} hợp đồng số ${contract.contractNumber} của nhân viên ${contract.employee.fullName} (${contract.employee.employeeCode})`,
        employeeId: contract.employeeId,
        employeeCode: contract.employee.employeeCode,
        contractNumber: contract.contractNumber,
        employeeName: contract.employee.fullName,
        format: isPdf ? 'PDF' : 'DOCX',
      },
      req,
    });

    const ext = isPdf ? 'pdf' : 'docx';
    const contentType = isPdf
      ? 'application/pdf'
      : 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

    const docLabel = resolvedTemplateName || contractTypeName || 'HopDong';
    const rawFileName = `${contract.employee.employeeCode}_${contract.employee.fullName}_${docLabel}.${ext}`.replace(
      /[/\\?%*:|"<>]/g,
      '_'
    );
    const asciiFileName = rawFileName
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/đ/g, 'd')
      .replace(/Đ/g, 'D')
      .replace(/[^\x20-\x7E]/g, '_');

    return new NextResponse(Uint8Array.from(finalBuffer), {
      headers: {
        'Content-Type': contentType,
        'Content-Disposition': `attachment; filename="${asciiFileName}"; filename*=UTF-8''${encodeURIComponent(rawFileName)}`,
      },
    });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
