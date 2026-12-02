import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { verifyToken } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { convertDocxToPdf, generateContractDocx } from '@/lib/docx';
import { StorageProvider } from '@/lib/storage';
import {
  normalizeStaffGroupToCode,
  formatCombinedPositionTitle,
  formatStaffSubGroupLabel,
} from '@/lib/db-value-map';
import {
  formatContractDuration,
  formatContractDurationYear,
  formatVietnameseDateLong,
  formatVietnameseDateShort,
  numberToVietnameseCurrency,
} from '@/lib/vietnamese-format';
import mammoth from 'mammoth';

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

    const { searchParams } = new URL(req.url);
    const templateId = searchParams.get('templateId');

    const catalogIds = [
      contract.employee.departmentId,
      contract.employee.positionId,
      contract.employee.jobTitleId,
      contract.typeId,
    ].filter((id): id is string => Boolean(id));
    const catalogs = catalogIds.length ? await prisma.catalog.findMany({ where: { id: { in: catalogIds } } }) : [];
    const catalogNames = new Map(catalogs.map((item) => [item.id, item.name]));

    let templateBuffer: Buffer | undefined = undefined;
    let templateName = 'Mẫu tiêu chuẩn hệ thống';

    if (templateId) {
      const tpl = await prisma.contractTemplate.findUnique({ where: { id: templateId } });
      if (tpl) {
        templateName = tpl.name;
        templateBuffer = await StorageProvider.downloadFile(tpl.driveFileId, contract.companyId, 'CONTRACT_TEMPLATE', tpl.fileName);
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
        templateName = matched.name;
        templateBuffer = await StorageProvider.downloadFile(matched.driveFileId, contract.companyId, 'CONTRACT_TEMPLATE', matched.fileName);
      }
    }

    const signerBranch = contract.employee.branch;
    const rawPositionName = contract.employee.positionId ? catalogNames.get(contract.employee.positionId) || '' : '';
    const jobTitleName = contract.employee.jobTitleId ? catalogNames.get(contract.employee.jobTitleId) || '' : '';
    const positionName = formatCombinedPositionTitle(rawPositionName, jobTitleName);
    const departmentName = contract.employee.departmentId ? catalogNames.get(contract.employee.departmentId) || '' : '';
    const contractTypeName = contract.typeId
      ? catalogNames.get(contract.typeId) || contract.contractType || 'Hợp đồng lao động'
      : contract.contractType || 'Hợp đồng lao động';
    const durationMonths = formatContractDuration(contract.startDate, contract.endDate, contract.docxTemplatePath);
    const durationYears = formatContractDurationYear(contract.startDate, contract.endDate, contract.docxTemplatePath);

    const data = {
      companyCode: contract.company.code || '',
      maCongTy: contract.company.code || '',
      companyName: contract.company.name,
      taxCode: contract.company.taxCode || '0101234567',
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
      signerName: signerBranch?.representativeName || signerBranch?.authorizedSignerName || contract.company.representativeName || 'Đại diện Công ty',
      signerTitle: signerBranch?.representativeName
        ? signerBranch.representativeTitle || ''
        : signerBranch?.authorizedSignerTitle || contract.company.representativeTitle || 'Giám đốc',
      signerBasis: signerBranch?.representativeName
        ? 'Người đại diện theo pháp luật'
        : `Theo văn bản ủy quyền số ${signerBranch?.authorizationDocument || '...'}` ,
      employeeName: contract.employee.fullName,
      hoTen: contract.employee.fullName,
      employeeCode: contract.employee.employeeCode,
      maNhanVien: contract.employee.employeeCode,
      dob: formatVietnameseDateLong(contract.employee.dob),
      ngaySinh: formatVietnameseDateLong(contract.employee.dob),
      dobShort: formatVietnameseDateShort(contract.employee.dob),
      ngaySinhNgan: formatVietnameseDateShort(contract.employee.dob),
      gioiTinh: contract.employee.gender || '',
      danToc: contract.employee.ethnicity || '',
      tonGiao: contract.employee.religion || '',
      quocTich: contract.employee.nationality || 'Việt Nam',
      soDienThoai: contract.employee.phone || '',
      email: contract.employee.email || '',
      cccdNumber: contract.employee.cccdNumber || '',
      soCccd: contract.employee.cccdNumber || '',
      cccdDate: formatVietnameseDateShort(contract.employee.cccdDate),
      ngayCapCccd: formatVietnameseDateShort(contract.employee.cccdDate),
      ngayCapCccdNgan: formatVietnameseDateShort(contract.employee.cccdDate),
      ngayCapCccdShort: formatVietnameseDateShort(contract.employee.cccdDate),
      cccdDateShort: formatVietnameseDateShort(contract.employee.cccdDate),
      ngayCapCccdChu: formatVietnameseDateLong(contract.employee.cccdDate),
      cccdExpiry: formatVietnameseDateShort(contract.employee.cccdExpiry),
      ngayHetHanCccd: formatVietnameseDateShort(contract.employee.cccdExpiry),
      ngayHetHanCccdNgan: formatVietnameseDateShort(contract.employee.cccdExpiry),
      ngayHetHanCccdShort: formatVietnameseDateShort(contract.employee.cccdExpiry),
      cccdExpiryShort: formatVietnameseDateShort(contract.employee.cccdExpiry),
      ngayHetHanCccdChu: formatVietnameseDateLong(contract.employee.cccdExpiry),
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
      positionName,
      chucVu: rawPositionName,
      viTriCongViec: jobTitleName,
      jobTitle: jobTitleName,
      khuVucCongTac: contract.employee.workArea || '',
      workArea: contract.employee.workArea || '',
      khoiNhanSuChiTiet: formatStaffSubGroupLabel(contract.employee.staffSubGroup, contract.employee.staffGroup),
      departmentName,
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
    };

    const docxBuffer = generateContractDocx(contract.docxTemplatePath, data, templateBuffer);
    const [pdfBuffer, converted] = await Promise.all([
      convertDocxToPdf(docxBuffer).catch(() => null),
      mammoth.convertToHtml({ buffer: docxBuffer }).catch(() => ({ value: '' })),
    ]);

    return NextResponse.json({
      pdfBase64: pdfBuffer ? pdfBuffer.toString('base64') : '',
      html: converted.value,
      templateName,
      hasTemplate: Boolean(templateBuffer),
      data,
    });
  } catch (error: any) {
    return NextResponse.json({ error: error.message || 'Không thể tạo bản xem trước' }, { status: 500 });
  }
}
