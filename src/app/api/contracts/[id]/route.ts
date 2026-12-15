import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { verifyToken, isDirectorRole, isSystemAdminAllScope } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { bumpServerCacheVersion } from '@/lib/server-cache';
import {
  formatContractDuration,
  formatContractDurationYear,
  formatVietnameseDateLong,
  formatVietnameseDateShort,
  numberToVietnameseCurrency,
} from '@/lib/vietnamese-format';
import { writeAuditLog } from '@/lib/audit-log';
import { formatVNDate } from '@/lib/date-format';
import { formatCombinedPositionTitle, formatStaffSubGroupLabel } from '@/lib/db-value-map';
import { resolveEffectiveContractStatus, syncExpiredContracts } from '@/lib/contract-expiry';

export async function GET(req: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  try {
    const token = (await cookies()).get('token')?.value;
    const payload = token ? verifyToken(token) : null;
    if (!payload) return NextResponse.json({ error: 'Phiên đăng nhập đã hết hạn' }, { status: 401 });

    await syncExpiredContracts();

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

    const catalogIds = [
      contract.employee.departmentId,
      contract.employee.positionId,
      contract.employee.jobTitleId,
      contract.typeId,
    ].filter((id): id is string => Boolean(id));
    const catalogs = catalogIds.length ? await prisma.catalog.findMany({ where: { id: { in: catalogIds } } }) : [];
    const catalogNames = new Map(catalogs.map((item) => [item.id, item.name]));

    const signerBranch = contract.employee.branch;
    const rawPositionName = contract.employee.positionId ? catalogNames.get(contract.employee.positionId) || '' : '';
    const jobTitleName = contract.employee.jobTitleId ? catalogNames.get(contract.employee.jobTitleId) || '' : '';
    const positionName = formatCombinedPositionTitle(rawPositionName, jobTitleName);
    const departmentName = contract.employee.departmentId ? catalogNames.get(contract.employee.departmentId) || '' : '';
    const contractTypeName = contract.typeId ? catalogNames.get(contract.typeId) || 'Hợp đồng lao động' : 'Hợp đồng lao động';

    const nowVN = new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Ho_Chi_Minh' }));
    const todayIso = `${nowVN.getFullYear()}-${String(nowVN.getMonth() + 1).padStart(2, '0')}-${String(nowVN.getDate()).padStart(2, '0')}`;

    const formattedData = {
      companyCode: contract.company.code || '',
      maCongTy: contract.company.code || '',
      companyName: contract.company.name,
      taxCode: contract.company.taxCode || '0101234567',
      companyAddress: contract.company.address || '',
      branchCode: signerBranch?.code || '',
      maChiNhanh: signerBranch?.code || '',
      branchName: signerBranch?.name || '',
      branchAddress: signerBranch?.address || '',
      TODAY: formatVietnameseDateLong(todayIso),
      TODAY_Short: formatVietnameseDateShort(todayIso),
      signerName: signerBranch?.representativeName || signerBranch?.authorizedSignerName || contract.company.representativeName || 'Đại diện Công ty',
      signerTitle: signerBranch?.representativeName
        ? signerBranch.representativeTitle || ''
        : signerBranch?.authorizedSignerTitle || contract.company.representativeTitle || 'Giám đốc',
      signerBasis: signerBranch?.representativeName
        ? 'Người đại diện theo pháp luật'
        : `Theo văn bản ủy quyền số ${signerBranch?.authorizationDocument || '...'}` ,
      hoTen: contract.employee.fullName,
      maNhanVien: contract.employee.employeeCode,
      ngaySinh: formatVietnameseDateLong(contract.employee.dob),
      ngaySinhNgan: formatVietnameseDateShort(contract.employee.dob),
      gioiTinh: contract.employee.gender || '',
      quocTich: contract.employee.nationality || 'Việt Nam',
      soDienThoai: contract.employee.phone || '',
      email: contract.employee.email || '',
      soCccd: contract.employee.cccdNumber || '',
      ngayCapCccd: formatVietnameseDateShort(contract.employee.cccdDate),
      ngayCapCccdNgan: formatVietnameseDateShort(contract.employee.cccdDate),
      ngayCapCccdChu: formatVietnameseDateLong(contract.employee.cccdDate),
      noiCapCccd: contract.employee.cccdPlace || '',
      diaChiThuongTru: contract.employee.addressPermanent || '',
      diaChiTamTru: contract.employee.addressCurrent || '',
      positionName,
      chucVu: rawPositionName,
      viTriCongViec: jobTitleName,
      jobTitle: jobTitleName,
      khuVucCongTac: contract.employee.workArea || '',
      workArea: contract.employee.workArea || '',
      khoiNhanSuChiTiet: formatStaffSubGroupLabel(contract.employee.staffSubGroup, contract.employee.staffGroup),
      departmentName,
      contractNumber: contract.contractNumber,
      contractTypeName,
      loaiHopDong: contractTypeName,
      thoiHanHopDong: formatContractDuration(contract.startDate, contract.endDate, contract.docxTemplatePath),
      thoiHanHopDongNam: formatContractDurationYear(contract.startDate, contract.endDate, contract.docxTemplatePath),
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
      allowance: new Intl.NumberFormat('vi-VN').format(contract.allowance),
      allowanceText: numberToVietnameseCurrency(contract.allowance),
      tongLuong: new Intl.NumberFormat('vi-VN').format(
        Math.round(contract.baseSalary + (contract.responsibilitySalary || 0) + contract.allowance)
      ),
      tongLuongText: numberToVietnameseCurrency(
        Math.round(contract.baseSalary + (contract.responsibilitySalary || 0) + contract.allowance)
      ),
      phiQuanLy: new Intl.NumberFormat('vi-VN').format(Math.round(contract.managementFee || 0)),
      phiQuanLyText: (() => {
        const raw = numberToVietnameseCurrency(Math.round(contract.managementFee || 0));
        return raw ? raw.charAt(0).toLocaleUpperCase('vi-VN') + raw.slice(1) : '';
      })(),
      phanLoaiXe: contract.vehicleCategory || '',
      hinhThucXe: contract.vehicleCategory || '',
      vehicleCategory: contract.vehicleCategory || '',
      loaiXe: contract.vehicleType || '',
      bienKiemSoat: contract.licensePlate || '',
      soKhung: contract.chassisNumber || '',
      soMay: contract.engineNumber || '',
      namSanXuat: contract.manufactureYear || '',
      ghiChuXe: contract.vehicleNotes || '',
      ghiChuHopDong: contract.notes || '',
      notes: contract.notes || '',
    };

    return NextResponse.json({
      contract: {
        ...contract,
        status: resolveEffectiveContractStatus(contract.status, contract.endDate),
      },
      formattedData,
    });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

export async function PATCH(req: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  try {
    const token = (await cookies()).get('token')?.value;
    const payload = token ? verifyToken(token) : null;
    if (!payload) {
      return NextResponse.json({ error: 'Phiên đăng nhập đã hết hạn' }, { status: 401 });
    }
    if (isDirectorRole(payload)) {
      return NextResponse.json(
        { error: 'Tài khoản Giám đốc / Ban kiểm soát không có quyền chỉnh sửa hợp đồng.' },
        { status: 403 }
      );
    }

    const contract = await prisma.contract.findUnique({
      where: { id: params.id },
      include: { employee: true },
    });
    if (!contract) {
      return NextResponse.json({ error: 'Không tìm thấy hợp đồng' }, { status: 404 });
    }
    if (!payload.isSystemAdmin && !isSystemAdminAllScope(payload) && payload.activeCompanyId !== contract.companyId) {
      return NextResponse.json({ error: 'Bạn không có quyền chỉnh sửa hợp đồng này' }, { status: 403 });
    }

    const body = await req.json();
    const isEditingSalaryFields =
      body.baseSalary !== undefined ||
      body.responsibilitySalary !== undefined ||
      body.allowance !== undefined;

    if (isEditingSalaryFields && !payload.isSystemAdmin) {
      return NextResponse.json(
        { error: 'Chỉ Quản trị hệ thống mới có quyền điều chỉnh Lương & Phụ cấp trên hợp đồng.' },
        { status: 403 }
      );
    }

    const updateData: Record<string, any> = {};

    if (body.baseSalary !== undefined) {
      const sal = Number(String(body.baseSalary).replace(/\D/g, '') || 0);
      if (!Number.isFinite(sal) || sal < 0) {
        return NextResponse.json({ error: 'Lương cơ bản phải là số không âm' }, { status: 400 });
      }
      updateData.baseSalary = sal;
    }

    if (body.responsibilitySalary !== undefined) {
      const respSal = Number(String(body.responsibilitySalary).replace(/\D/g, '') || 0);
      if (!Number.isFinite(respSal) || respSal < 0) {
        return NextResponse.json({ error: 'Lương trách nhiệm phải là số không âm' }, { status: 400 });
      }
      updateData.responsibilitySalary = respSal;
    }

    if (body.allowance !== undefined) {
      const allow = Number(String(body.allowance).replace(/\D/g, '') || 0);
      if (!Number.isFinite(allow) || allow < 0) {
        return NextResponse.json({ error: 'Phụ cấp phải là số không âm' }, { status: 400 });
      }
      updateData.allowance = allow;
    }

    if (body.vehicleCategory !== undefined) {
      updateData.vehicleCategory = body.vehicleCategory ? String(body.vehicleCategory).trim() : null;
    }
    const isSwitchingToCompanyCar = updateData.vehicleCategory === 'Xe Công ty';
    if (isSwitchingToCompanyCar) {
      updateData.vehicleType = null;
      updateData.licensePlate = null;
      updateData.chassisNumber = null;
      updateData.engineNumber = null;
      updateData.manufactureYear = null;
      updateData.vehicleNotes = null;
      updateData.managementFee = 0;
    } else {
      if (body.vehicleType !== undefined) updateData.vehicleType = body.vehicleType ? String(body.vehicleType).trim() : null;
      if (body.licensePlate !== undefined) updateData.licensePlate = body.licensePlate ? String(body.licensePlate).trim() : null;
      if (body.chassisNumber !== undefined) updateData.chassisNumber = body.chassisNumber ? String(body.chassisNumber).trim() : null;
      if (body.engineNumber !== undefined) updateData.engineNumber = body.engineNumber ? String(body.engineNumber).trim() : null;
      if (body.manufactureYear !== undefined) updateData.manufactureYear = body.manufactureYear ? String(body.manufactureYear).trim() : null;
      if (body.vehicleNotes !== undefined) updateData.vehicleNotes = body.vehicleNotes ? String(body.vehicleNotes).trim() : null;
      if (body.managementFee !== undefined) {
        const fee = Number(String(body.managementFee).replace(/\D/g, '') || 0);
        updateData.managementFee = Number.isFinite(fee) && fee >= 0 ? fee : 0;
      }
    }
    if (body.notes !== undefined) updateData.notes = body.notes;

    const updated = await prisma.contract.update({
      where: { id: contract.id },
      data: updateData,
    });

    bumpServerCacheVersion();

    const changedParts: string[] = [];
    if (updateData.baseSalary !== undefined && updateData.baseSalary !== contract.baseSalary) {
      changedParts.push(
        `Lương cơ bản: ${new Intl.NumberFormat('vi-VN').format(contract.baseSalary || 0)}đ → ${new Intl.NumberFormat('vi-VN').format(updateData.baseSalary)}đ`
      );
    }
    if (
      updateData.responsibilitySalary !== undefined &&
      updateData.responsibilitySalary !== (contract.responsibilitySalary || 0)
    ) {
      changedParts.push(
        `Lương trách nhiệm: ${new Intl.NumberFormat('vi-VN').format(contract.responsibilitySalary || 0)}đ → ${new Intl.NumberFormat('vi-VN').format(updateData.responsibilitySalary)}đ`
      );
    }
    if (updateData.allowance !== undefined && updateData.allowance !== contract.allowance) {
      changedParts.push(
        `Phụ cấp: ${new Intl.NumberFormat('vi-VN').format(contract.allowance || 0)}đ → ${new Intl.NumberFormat('vi-VN').format(updateData.allowance)}đ`
      );
    }

    writeAuditLog({
      userId: payload.userId,
      companyId: contract.companyId,
      action: 'UPDATE',
      module: 'CONTRACT',
      recordId: contract.id,
      details: {
        message:
          changedParts.length > 0
            ? `Cập nhật ${changedParts.join(', ')} trên hợp đồng ${contract.contractNumber} của nhân viên ${contract.employee.fullName} (${contract.employee.employeeCode})`
            : `Cập nhật thông tin hợp đồng ${contract.contractNumber} của nhân viên ${contract.employee.fullName} (${contract.employee.employeeCode})`,
        employeeId: contract.employeeId,
        employeeCode: contract.employee.employeeCode,
        contractNumber: contract.contractNumber,
        ...(updateData.baseSalary !== undefined ? { oldBaseSalary: contract.baseSalary, newBaseSalary: updateData.baseSalary } : {}),
        ...(updateData.responsibilitySalary !== undefined
          ? {
              oldResponsibilitySalary: contract.responsibilitySalary || 0,
              newResponsibilitySalary: updateData.responsibilitySalary,
            }
          : {}),
        ...(updateData.allowance !== undefined ? { oldAllowance: contract.allowance, newAllowance: updateData.allowance } : {}),
      },
      req,
    });

    return NextResponse.json(updated);
  } catch (error: any) {
    return NextResponse.json({ error: error.message || 'Không thể cập nhật hợp đồng' }, { status: 500 });
  }
}

export async function PUT(req: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  try {
    const token = (await cookies()).get('token')?.value;
    const payload = token ? verifyToken(token) : null;
    if (!payload) {
      return NextResponse.json({ error: 'Phiên đăng nhập đã hết hạn' }, { status: 401 });
    }

    const { endDate } = await req.json();
    if (!endDate) {
      return NextResponse.json({ error: 'Vui lòng chọn ngày kết thúc hợp đồng' }, { status: 400 });
    }

    const contract = await prisma.contract.findUnique({ where: { id: params.id } });
    if (!contract) {
      return NextResponse.json({ error: 'Không tìm thấy hợp đồng' }, { status: 404 });
    }
    if (!payload.isSystemAdmin && payload.activeCompanyId !== contract.companyId) {
      return NextResponse.json({ error: 'Bạn không có quyền kết thúc hợp đồng này' }, { status: 403 });
    }
    if (contract.status !== 'ACTIVE') {
      return NextResponse.json({ error: 'Hợp đồng này đã kết thúc' }, { status: 400 });
    }
    if (endDate < contract.startDate) {
      return NextResponse.json({ error: 'Ngày kết thúc không được trước ngày bắt đầu' }, { status: 400 });
    }

    const updated = await prisma.$transaction(async (tx) => {
      const result = await tx.contract.update({
        where: { id: contract.id },
        data: { status: 'TERMINATED', endDate },
      });

      const anotherActiveContract = await tx.contract.findFirst({
        where: {
          employeeId: contract.employeeId,
          status: 'ACTIVE',
          id: { not: contract.id },
          OR: [{ endDate: null }, { endDate: { gte: endDate } }],
        },
        orderBy: { startDate: 'desc' },
      });

      await tx.employee.update({
        where: { id: contract.employeeId },
        data: { status: anotherActiveContract?.contractType || 'NO_CONTRACT' },
      });

      return result;
    });

    writeAuditLog({
      userId: payload.userId,
      companyId: contract.companyId,
      action: 'UPDATE',
      module: 'CONTRACT',
      recordId: contract.id,
      details: {
        message: `Chấm dứt hiệu lực hợp đồng số ${contract.contractNumber} từ ngày ${formatVNDate(endDate)}`,
        employeeId: contract.employeeId,
        contractNumber: contract.contractNumber,
        endDate,
      },
      req,
    });

    return NextResponse.json(updated);
  } catch (error: any) {
    return NextResponse.json({ error: error.message || 'Không thể kết thúc hợp đồng' }, { status: 500 });
  }
}

export async function DELETE(req: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  try {
    const token = (await cookies()).get('token')?.value;
    const payload = token ? verifyToken(token) : null;
    if (!payload) {
      return NextResponse.json({ error: 'Phiên đăng nhập đã hết hạn' }, { status: 401 });
    }

    const contract = await prisma.contract.findUnique({
      where: { id: params.id },
      include: { employee: true },
    });
    if (!contract) {
      return NextResponse.json({ error: 'Không tìm thấy hợp đồng' }, { status: 404 });
    }
    if (!payload.isSystemAdmin && payload.activeCompanyId !== contract.companyId) {
      return NextResponse.json({ error: 'Bạn không có quyền xóa hợp đồng này' }, { status: 403 });
    }

    await prisma.$transaction(async (tx) => {
      await tx.contractAppendix.deleteMany({ where: { contractId: contract.id } });
      await tx.contract.delete({ where: { id: contract.id } });

      if (contract.employee && contract.employee.status !== 'RESIGNED') {
        const [anotherActiveContract, earliestContract] = await Promise.all([
          tx.contract.findFirst({
            where: {
              employeeId: contract.employeeId,
              status: 'ACTIVE',
            },
            orderBy: { startDate: 'desc' },
          }),
          tx.contract.findFirst({
            where: { employeeId: contract.employeeId },
            orderBy: [{ startDate: 'asc' }, { signDate: 'asc' }, { createdAt: 'asc' }],
            select: { startDate: true, signDate: true },
          }),
        ]);

        await tx.employee.update({
          where: { id: contract.employeeId },
          data: {
            status: anotherActiveContract?.contractType || 'NO_CONTRACT',
            ...(earliestContract?.startDate || earliestContract?.signDate
              ? { joinDate: earliestContract.startDate || earliestContract.signDate }
              : {}),
          },
        });
      }
    });

    writeAuditLog({
      userId: payload.userId,
      companyId: contract.companyId,
      action: 'DELETE',
      module: 'CONTRACT',
      recordId: contract.id,
      details: {
        message: `Xóa hợp đồng số ${contract.contractNumber} của nhân viên ${contract.employee?.fullName || ''} (${contract.employee?.employeeCode || ''})`,
        contractNumber: contract.contractNumber,
        employeeId: contract.employeeId,
        employeeName: contract.employee?.fullName,
        employeeCode: contract.employee?.employeeCode,
      },
      req,
    });

    return NextResponse.json({ success: true });
  } catch (error: any) {
    return NextResponse.json({ error: error.message || 'Không thể xóa hợp đồng' }, { status: 500 });
  }
}
