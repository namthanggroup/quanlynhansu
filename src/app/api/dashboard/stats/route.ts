import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import {
  verifyToken,
  getEffectiveBranchFilter,
  getAllowedBranchIdsForUser,
  filterNotebookTasksByBranch,
  isSystemAdminAllScope,
  isDirectorRole,
} from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { getOrSetServerCache } from '@/lib/server-cache';
import { formatStaffSubGroupLabel } from '@/lib/db-value-map';
import { syncExpiredContracts } from '@/lib/contract-expiry';
import ExcelJS from 'exceljs';

function resolveDriverVehicleInfo(
  emp: { staffGroup?: string | null; staffSubGroup?: string | null },
  contract: { vehicleCategory?: string | null; licensePlate?: string | null } | null | undefined,
  jobTitleName?: string
) {
  const isDriver =
    emp.staffGroup === 'DRIVER' ||
    emp.staffGroup === 'LÁI XE' ||
    String(emp.staffSubGroup || '').toUpperCase().startsWith('LÁI XE') ||
    String(jobTitleName || '').toLowerCase().includes('lái xe');

  if (!isDriver) {
    return { isDriver: false, vehicleCategory: '', licensePlate: '' };
  }

  const rawCat = String(contract?.vehicleCategory || '').trim();
  const rawLower = rawCat.toLowerCase();
  let vehicleCategory = '';

  if (rawLower === 'xe công ty') {
    vehicleCategory = 'Xe Công ty';
  } else if (rawLower === 'xe thương quyền trả góp' || rawLower === 'xe thương quyền góp') {
    vehicleCategory = 'Xe thương quyền trả góp';
  } else if (rawLower === 'xe thương quyền hợp tác') {
    vehicleCategory = 'Xe thương quyền hợp tác';
  } else if (rawLower === 'xe platform' || rawLower === 'platform') {
    vehicleCategory = 'Xe Platform';
  } else if (rawCat) {
    vehicleCategory = rawCat;
  } else if (contract) {
    // Hợp đồng Lái xe (HĐLĐ / HĐTV / HĐHTKD cũ không khai biển số thương quyền) mặc định là Xe Công ty
    vehicleCategory = 'Xe Công ty';
  } else {
    vehicleCategory = 'Chưa ký HĐ';
  }

  const licensePlate = String(contract?.licensePlate || '').trim();
  return { isDriver: true, vehicleCategory, licensePlate };
}

function normalizeDateToYMD(raw: string | null | undefined): string {
  if (!raw) return '';
  const s = String(raw).trim();
  if (!s) return '';
  // YYYY-MM-DD
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) {
    return s.slice(0, 10);
  }
  // DD/MM/YYYY or D/M/YYYY
  const dmy = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
  if (dmy) {
    const dd = dmy[1].padStart(2, '0');
    const mm = dmy[2].padStart(2, '0');
    const yyyy = dmy[3];
    return `${yyyy}-${mm}-${dd}`;
  }
  return s;
}

function formatDateDMY(raw: string | null | undefined): string {
  const ymd = normalizeDateToYMD(raw);
  if (/^\d{4}-\d{2}-\d{2}$/.test(ymd)) {
    const [y, m, d] = ymd.split('-');
    return `${d}/${m}/${y}`;
  }
  return raw || '';
}

function addOneYearYMD(ymd: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return '';
  const [y, m, d] = ymd.split('-').map(Number);
  const nextYear = y + 1;
  const maxDay = new Date(nextYear, m, 0).getDate();
  const safeDay = Math.min(d, maxDay);
  return `${nextYear}-${String(m).padStart(2, '0')}-${String(safeDay).padStart(2, '0')}`;
}

const SIZE_RANK_MAP: Record<string, number> = {
  XS: 1,
  S: 2,
  M: 3,
  L: 4,
  XL: 5,
  XXL: 6,
  '2XL': 6,
  '3XL': 7,
  '4XL': 8,
  '5XL': 9,
  '6XL': 10,
  '7XL': 11,
  '8XL': 12,
  '9XL': 13,
  '10XL': 14,
  NC1: 15,
  NC2: 16,
  NC3: 17,
  FREESIZE: 99,
};

function compareUniformSize(a: string, b: string): number {
  const ua = String(a || 'Freesize').trim().toUpperCase();
  const ub = String(b || 'Freesize').trim().toUpperCase();
  const ra = SIZE_RANK_MAP[ua];
  const rb = SIZE_RANK_MAP[ub];
  if (ra !== undefined && rb !== undefined) return ra - rb;
  if (ra !== undefined) return -1;
  if (rb !== undefined) return 1;
  const na = Number(ua);
  const nb = Number(ub);
  if (!Number.isNaN(na) && !Number.isNaN(nb)) return na - nb;
  return ua.localeCompare(ub, 'vi', { numeric: true });
}

function isApparelUniformItem(itemName?: string | null): boolean {
  const s = String(itemName || '').trim().toLowerCase();
  return (
    s.includes('áo') ||
    s.includes('ao ') ||
    s.includes('quần') ||
    s.includes('quan ') ||
    s.includes('váy') ||
    s.includes('vải') ||
    s.includes('đồng phục')
  );
}

function getStatusLabel(status: string | null | undefined): string {
  switch (String(status || '').trim().toUpperCase()) {
    case 'PROBATION':
    case 'HDTV':
    case 'THỬ VIỆC':
    case 'HỢP ĐỒNG THỬ VIỆC':
      return 'Thử việc';
    case 'LABOR':
    case 'HDLD':
    case 'FIXED':
    case 'INDET':
    case 'LAO ĐỘNG':
    case 'HỢP ĐỒNG LAO ĐỘNG':
      return 'Hợp đồng lao động';
    case 'HDDV':
    case 'HỢP ĐỒNG DỊCH VỤ':
      return 'Hợp đồng dịch vụ';
    case 'BUSINESS_COOPERATION':
    case 'HDHTKD':
    case 'HỢP TÁC KINH DOANH':
    case 'HỢP ĐỒNG HỢP TÁC KINH DOANH':
      return 'Hợp tác kinh doanh';
    case 'NO_CONTRACT':
    case 'CHƯA CÓ HỢP ĐỒNG':
      return 'Chưa có hợp đồng';
    case 'DEBT_CHECKING':
    case 'ĐANG XÁC NHẬN CÔNG NỢ':
      return 'Đang xác nhận công nợ';
    case 'DEBT_CLEARED':
    case 'HOÀN THÀNH XÁC NHẬN CÔNG NỢ':
      return 'Hoàn thành xác nhận công nợ';
    case 'RESIGNED':
    case 'NGHỈ VIỆC':
    case 'ĐÃ NGHỈ VIỆC':
      return 'Đã nghỉ việc';
    case 'TERMINATED':
    case 'ĐÃ CHẤM DỨT':
      return 'Chấm dứt HĐ';
    default:
      return status || 'Đang làm việc';
  }
}

export async function GET(req: Request) {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get('token')?.value;
    const payload = token ? verifyToken(token) : null;

    if (!payload) {
      return NextResponse.json({ error: 'Phiên đăng nhập đã hết hạn' }, { status: 401 });
    }
    await syncExpiredContracts();
    const isDirector = isDirectorRole(payload);

    const { searchParams } = new URL(req.url);
    const now = new Date();
    const month = Math.min(12, Math.max(1, Number(searchParams.get('month')) || now.getMonth() + 1));
    const year = Number(searchParams.get('year')) || now.getFullYear();
    const rawBranchParam = searchParams.get('branchId');
    const branchId =
      rawBranchParam === 'ALL'
        ? ''
        : rawBranchParam !== null
        ? rawBranchParam
        : payload.activeBranchId || '';
    const isExportExcel = searchParams.get('export') === 'excel';

    const isAllCompanies = isSystemAdminAllScope(payload);
    let companyId = isAllCompanies ? 'ALL' : payload.activeCompanyId;

    const company = isAllCompanies
      ? { id: 'ALL', name: 'TẤT CẢ KHU VỰC — TOÀN TẬP ĐOÀN', code: 'ALL' }
      : companyId
      ? await prisma.company.findUnique({ where: { id: companyId }, select: { id: true, name: true, code: true } })
      : await prisma.company.findFirst({ select: { id: true, name: true, code: true } });

    if (!company) {
      return NextResponse.json({
        companyName: '',
        month,
        year,
        branches: [],
        summary: {
          workingCount: 0,
          newHiresCount: 0,
          resignedCount: 0,
          bhxhJoinedCount: 0,
          bhxhStoppedCount: 0,
          dlExpiringCount: 0,
          contractExpiringCount: 0,
        },
        lists: {
          workingEmployees: [],
          newHires: [],
          resignedEmployees: [],
          bhxhJoined: [],
          bhxhStopped: [],
          dlExpiring: [],
          contractExpiring: [],
        },
      });
    }

    companyId = company.id;
    const companyName = company.name;

    const monthPrefix = `${year}-${String(month).padStart(2, '0')}`;
    const lastDay = new Date(year, month, 0).getDate();
    const monthStart = `${monthPrefix}-01`;
    const monthEnd = `${monthPrefix}-${String(lastDay).padStart(2, '0')}`;

    const [branchFilter, allowedBranchIds] = await Promise.all([
      getEffectiveBranchFilter(prisma, payload, companyId, rawBranchParam),
      isAllCompanies ? Promise.resolve([]) : getAllowedBranchIdsForUser(prisma, payload, companyId),
    ]);

    const runDashboard = async (): Promise<any> => {
    const empWhere: any = isAllCompanies ? {} : { companyId };
    if (branchFilter) {
      empWhere.branchId = branchFilter;
    }

    const branchListWhere: any = isAllCompanies ? {} : { companyId };
    if (!payload.isSystemAdmin && allowedBranchIds.length > 0) {
      branchListWhere.id = { in: allowedBranchIds };
    }

    const uniformWhere: any = isAllCompanies ? {} : { companyId };
    if (branchFilter) {
      uniformWhere.branchId = branchFilter;
    }

    const pendingCandidatesWhere: any = {
      ...(isAllCompanies ? {} : { companyId }),
      ...(branchFilter ? { OR: [{ branchId: branchFilter }, { branchId: null }] } : {}),
      status: 'CANDIDATE_PENDING',
    };

    const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);

    const [
      branches,
      allCompanies,
      allBranches,
      catalogs,
      employees,
      activeContracts,
      offboardingHistories,
      socialInsurances,
      socialInsuranceLogs,
      uniformItems,
      uniformIssueTxs,
      companyTransfers,
      pendingCandidatesRaw,
    ] = await Promise.all([
      prisma.branch.findMany({
        where: branchListWhere,
        select: { id: true, name: true, code: true },
        orderBy: { name: 'asc' },
      }),
      prisma.company.findMany({
        select: { id: true, name: true, code: true },
      }),
      prisma.branch.findMany({
        select: { id: true, name: true, code: true, companyId: true },
      }),
      prisma.catalog.findMany({
        where: isAllCompanies ? {} : { OR: [{ companyId }, { companyId: null }] },
        select: { id: true, name: true, type: true },
      }),
      prisma.employee.findMany({
        where: empWhere,
        select: {
          id: true,
          branchId: true,
          departmentId: true,
          positionId: true,
          jobTitleId: true,
          workArea: true,
          staffGroup: true,
          staffSubGroup: true,
          employeeCode: true,
          fullName: true,
          dob: true,
          gender: true,
          phone: true,
          cccdNumber: true,
          driverLicenseNumber: true,
          driverLicenseClass: true,
          driverLicenseDate: true,
          driverLicenseExpiry: true,
          driverLicensePlace: true,
          joinDate: true,
          status: true,
          resignationDate: true,
          resignationType: true,
          resignationReason: true,
          updatedAt: true,
        },
        orderBy: { employeeCode: 'asc' },
      }),
      prisma.contract.findMany({
        where: isAllCompanies ? {} : { companyId },
        select: {
          id: true,
          employeeId: true,
          contractNumber: true,
          contractType: true,
          typeId: true,
          vehicleCategory: true,
          licensePlate: true,
          startDate: true,
          endDate: true,
          status: true,
        },
        orderBy: { startDate: 'desc' },
      }),
      prisma.employmentHistory.findMany({
        where: isAllCompanies ? { type: 'OFFBOARDING' } : { companyId, type: 'OFFBOARDING' },
        select: { employeeId: true, effectiveDate: true, notes: true },
        orderBy: { effectiveDate: 'desc' },
      }),
      prisma.socialInsurance.findMany({
        where: isAllCompanies ? {} : { companyId },
        orderBy: { createdAt: 'desc' },
      }),
      prisma.socialInsuranceLog.findMany({
        where: isAllCompanies ? {} : { companyId },
        orderBy: { effectiveDate: 'desc' },
      }),
      prisma.uniformItem.findMany({
        where: uniformWhere,
        select: {
          id: true,
          itemName: true,
          size: true,
          unit: true,
          currentStock: true,
          minStock: true,
          branchId: true,
        },
      }),
      prisma.uniformTransaction.findMany({
        where: {
          ...(isAllCompanies ? {} : { companyId }),
          type: { in: ['ISSUE', 'LEGACY_ISSUE'] },
          employeeId: { not: null },
        },
        select: {
          id: true,
          employeeId: true,
          quantity: true,
          date: true,
          item: {
            select: {
              itemName: true,
              size: true,
              unit: true,
            },
          },
        },
      }),
      prisma.itemTransfer.findMany({
        where: isAllCompanies
          ? {}
          : {
              OR: [{ toCompanyId: companyId }, { fromCompanyId: companyId }],
            },
        select: {
          id: true,
          transferType: true,
          itemName: true,
          quantity: true,
          status: true,
          transferDate: true,
          fromCompanyId: true,
          fromBranchId: true,
          toCompanyId: true,
          toBranchId: true,
          senderName: true,
          receiverName: true,
          rejectionReason: true,
          notes: true,
          createdAt: true,
          updatedAt: true,
        },
        orderBy: { createdAt: 'desc' },
        take: 30,
      }),
      prisma.candidate.findMany({
        where: pendingCandidatesWhere,
        select: {
          id: true,
          fullName: true,
          phone: true,
          source: true,
          marketingNotes: true,
          createdByName: true,
          createdAt: true,
          updatedAt: true,
          companyId: true,
          branchId: true,
          branch: { select: { id: true, code: true, name: true } },
          company: { select: { id: true, code: true, name: true } },
        },
        orderBy: { createdAt: 'desc' },
      }),
    ]);

    const branchMap = new Map(branches.map((b) => [b.id, b.name]));
    const allCompanyMap = new Map(allCompanies.map((c) => [c.id, c]));
    const allBranchMap = new Map(allBranches.map((b) => [b.id, b]));
    const companyBranchIds = new Set(branches.map((b) => b.id));

    const transferNotifications = companyTransfers
      .filter((t) => {
        const isIncoming = t.toCompanyId === companyId || (t.toBranchId && companyBranchIds.has(t.toBranchId));
        const isOutgoing = t.fromCompanyId === companyId || (t.fromBranchId && companyBranchIds.has(t.fromBranchId));
        const isPending = t.status === 'PENDING' || t.status === 'CHỜ XỬ LÝ';
        const isAccepted = t.status === 'ACCEPTED' || t.status === 'ĐÃ TIẾP NHẬN';
        const isRejected = t.status === 'REJECTED' || t.status === 'ĐÃ TỪ CHỐI';
        const updatedTime = t.updatedAt ? new Date(t.updatedAt).getTime() : 0;
        const isRecent = updatedTime >= sevenDaysAgo.getTime();

        if (isIncoming && (isPending || (isAccepted && isRecent))) return true;
        if (isOutgoing && (isPending || (isRejected && isRecent))) return true;
        return false;
      })
      .map((t) => {
        const isIncoming = t.toCompanyId === companyId || (t.toBranchId && companyBranchIds.has(t.toBranchId));
        const fromBranchObj = t.fromBranchId ? allBranchMap.get(t.fromBranchId) : null;
        const toBranchObj = t.toBranchId ? allBranchMap.get(t.toBranchId) : null;
        const fromCompObj = allCompanyMap.get(t.fromCompanyId);
        const toCompObj = allCompanyMap.get(t.toCompanyId);

        const normStatus =
          t.status === 'PENDING' || t.status === 'CHỜ XỬ LÝ'
            ? 'PENDING'
            : t.status === 'ACCEPTED' || t.status === 'ĐÃ TIẾP NHẬN'
            ? 'ACCEPTED'
            : t.status === 'REJECTED' || t.status === 'ĐÃ TỪ CHỐI'
            ? 'REJECTED'
            : t.status;

        return {
          id: t.id,
          itemName: t.itemName,
          quantity: t.quantity,
          status: normStatus,
          direction: isIncoming ? 'INCOMING' : 'OUTGOING',
          fromCompanyId: t.fromCompanyId,
          fromCompanyName: fromCompObj?.name || '',
          fromBranchId: t.fromBranchId || '',
          fromBranchName: fromBranchObj?.name || fromCompObj?.name || 'Kho gửi',
          toCompanyId: t.toCompanyId,
          toCompanyName: toCompObj?.name || '',
          toBranchId: t.toBranchId || '',
          toBranchName: toBranchObj?.name || toCompObj?.name || 'Kho nhận',
          senderName: t.senderName || 'Hệ thống',
          receiverName: t.receiverName || '',
          rejectionReason: t.rejectionReason || '',
          transferDate: t.transferDate,
          transferDateFormatted: formatDateDMY(t.transferDate),
        };
      });
    const catalogMap = new Map(catalogs.map((c) => [c.id, c.name]));

    // Map active contract, latest valid contract, earliest contract and offboarding history by employeeId in memory (avoids SQL Server 2100 param limit)
    const activeContractByEmp = new Map<string, any>();
    const latestContractByEmp = new Map<string, any>();
    const anyMostRecentContractByEmp = new Map<string, any>();
    const firstContractByEmp = new Map<string, any>();
    const getContractSortKey = (c: any) => {
      const isActive = c.status === 'ACTIVE' || c.status === 'HOẠT ĐỘNG' ? '1' : '0';
      const endKey = normalizeDateToYMD(c.endDate) || '9999-12-31';
      const startKey = normalizeDateToYMD(c.startDate) || '0000-00-00';
      return `${isActive}|${endKey}|${startKey}`;
    };
    for (const c of activeContracts) {
      if (c.status === 'ACTIVE' || c.status === 'HOẠT ĐỘNG') {
        const existingActive = activeContractByEmp.get(c.employeeId);
        if (!existingActive || getContractSortKey(c) > getContractSortKey(existingActive)) {
          activeContractByEmp.set(c.employeeId, c);
        }
      }
      if (c.status !== 'TERMINATED' && c.status !== 'CANCELLED') {
        const existingLatest = latestContractByEmp.get(c.employeeId);
        if (!existingLatest || getContractSortKey(c) > getContractSortKey(existingLatest)) {
          latestContractByEmp.set(c.employeeId, c);
        }
      }
      const existingAny = anyMostRecentContractByEmp.get(c.employeeId);
      if (!existingAny || getContractSortKey(c) > getContractSortKey(existingAny)) {
        anyMostRecentContractByEmp.set(c.employeeId, c);
      }
      const existingFirst = firstContractByEmp.get(c.employeeId);
      const cStart = normalizeDateToYMD(c.startDate);
      const exStart = existingFirst ? normalizeDateToYMD(existingFirst.startDate) : '';
      if (!existingFirst || (cStart && (!exStart || cStart < exStart))) {
        firstContractByEmp.set(c.employeeId, c);
      }
    }

    const todayYMD = new Date().toISOString().slice(0, 10);
    const calcExpiryWarning = (targetYMD: string) => {
      if (!targetYMD || !/^\d{4}-\d{2}-\d{2}$/.test(targetYMD)) {
        return { daysDiff: null, warningLabel: 'Hết hạn trong tháng', isExpired: false };
      }
      const targetTime = new Date(`${targetYMD}T00:00:00`).getTime();
      const todayTime = new Date(`${todayYMD}T00:00:00`).getTime();
      const diffDays = Math.round((targetTime - todayTime) / (1000 * 60 * 60 * 24));
      if (diffDays < 0) {
        return {
          daysDiff: diffDays,
          warningLabel: `Đã quá hạn ${Math.abs(diffDays)} ngày`,
          isExpired: true,
        };
      }
      if (diffDays === 0) {
        return {
          daysDiff: 0,
          warningLabel: 'Hết hạn hôm nay',
          isExpired: false,
        };
      }
      return {
        daysDiff: diffDays,
        warningLabel: `Còn ${diffDays} ngày`,
        isExpired: false,
      };
    };

    const offboardingByEmp = new Map<string, any>();
    for (const h of offboardingHistories) {
      if (!offboardingByEmp.has(h.employeeId)) {
        offboardingByEmp.set(h.employeeId, h);
      }
    }

    const employeeById = new Map(employees.map((e) => [e.id, e]));
    const logsBySiId = new Map<string, any[]>();
    for (const l of socialInsuranceLogs) {
      const arr = logsBySiId.get(l.socialInsuranceId) || [];
      arr.push(l);
      logsBySiId.set(l.socialInsuranceId, arr);
    }

    const workingEmployees: any[] = [];
    const newHires: any[] = [];
    const resignedEmployees: any[] = [];
    const dlExpiring: any[] = [];
    const contractExpiring: any[] = [];

    for (const emp of employees) {
      const firstContract = firstContractByEmp.get(emp.id) || null;
      const effectiveJoinRaw = firstContract?.startDate || emp.joinDate;
      const normJoin = normalizeDateToYMD(effectiveJoinRaw);
      const offboarding = offboardingByEmp.get(emp.id);
      const offboardingDate = offboarding?.effectiveDate
        ? normalizeDateToYMD(offboarding.effectiveDate)
        : '';
      const normResign = normalizeDateToYMD(emp.resignationDate) || offboardingDate;
      const isResignedStatus = ['RESIGNED', 'TERMINATED', 'NGHỈ VIỆC'].includes(emp.status);

      const activeContract = activeContractByEmp.get(emp.id) || null;
      const fallbackContract =
        activeContract || latestContractByEmp.get(emp.id) || anyMostRecentContractByEmp.get(emp.id) || null;
      const nonWorkingStatuses = ['RESIGNED', 'TERMINATED', 'NGHỈ VIỆC', 'DEBT_CHECKING', 'DEBT_CLEARED'];
      const effectiveEmpStatus =
        isDirector && !nonWorkingStatuses.includes(emp.status)
          ? 'WORKING'
          : !nonWorkingStatuses.includes(emp.status) && activeContract
          ? activeContract.contractType || emp.status
          : emp.status;
      const activeContractLabel = activeContract
        ? getStatusLabel(
            (activeContract.typeId ? catalogMap.get(activeContract.typeId) : null) ||
              activeContract.contractType
          )
        : null;
      const rawPosName = emp.positionId ? catalogMap.get(emp.positionId) || '' : '';
      const rawJobName = emp.jobTitleId ? catalogMap.get(emp.jobTitleId) || '' : '';
      const vehicleInfo = resolveDriverVehicleInfo(
        emp,
        isResignedStatus ? fallbackContract : activeContract || latestContractByEmp.get(emp.id) || null,
        rawJobName
      );
      const staffSubGroupLabel = formatStaffSubGroupLabel(emp.staffSubGroup, emp.staffGroup);

      const rowBase = {
        id: emp.id,
        employeeCode: emp.employeeCode,
        fullName: emp.fullName,
        gender: emp.gender || '',
        dob: formatDateDMY(emp.dob),
        cccdNumber: emp.cccdNumber || '',
        phone: emp.phone || '',
        branchName: emp.branchId ? branchMap.get(emp.branchId) || '' : '',
        workArea: emp.workArea || '',
        staffGroup: emp.staffGroup || '',
        staffSubGroup: emp.staffSubGroup || '',
        staffSubGroupLabel,
        departmentName: emp.departmentId ? catalogMap.get(emp.departmentId) || '' : '',
        positionName: rawPosName,
        jobTitleName: rawJobName,
        isDriver: vehicleInfo.isDriver,
        vehicleCategory: vehicleInfo.vehicleCategory,
        licensePlate: isDirector ? '' : vehicleInfo.licensePlate,
        joinDate: formatDateDMY(effectiveJoinRaw),
        resignationDate: formatDateDMY(emp.resignationDate || offboardingDate),
        resignationType:
          emp.resignationType === 'TERMINATED'
            ? 'Sa thải / Chấm dứt HĐ'
            : emp.resignationType === 'RESIGNED'
            ? 'Xin nghỉ việc'
            : isResignedStatus
            ? 'Nghỉ việc'
            : '',
        resignationReason: emp.resignationReason || offboarding?.notes || '',
        status: effectiveEmpStatus,
        statusLabel:
          isDirector && effectiveEmpStatus === 'WORKING'
            ? 'Đang làm việc'
            : !nonWorkingStatuses.includes(emp.status) && activeContractLabel
            ? activeContractLabel
            : getStatusLabel(emp.status),
        contractNumber: isDirector ? '' : activeContract?.contractNumber || '',
      };

      // 1. Tuyển mới trong tháng/năm
      if (normJoin && normJoin.startsWith(monthPrefix)) {
        newHires.push(rowBase);
      }

      // 2. Nghỉ việc trong tháng/năm
      const resignedInMonthByDate = normResign && normResign.startsWith(monthPrefix);
      const resignedInMonthByUpdatedAt =
        !normResign &&
        isResignedStatus &&
        emp.updatedAt &&
        emp.updatedAt.toISOString().slice(0, 7) === monthPrefix;

      if (resignedInMonthByDate || resignedInMonthByUpdatedAt) {
        resignedEmployees.push({
          ...rowBase,
          resignationDate:
            rowBase.resignationDate ||
            (emp.updatedAt ? formatDateDMY(emp.updatedAt.toISOString().slice(0, 10)) : ''),
        });
      }

      // 3. Đang làm việc trong tháng/năm
      const joinedOnOrBeforeMonthEnd = !normJoin || normJoin <= monthEnd;
      const stillWorkingInMonth =
        !isResignedStatus || (normResign && normResign > monthEnd);

      if (joinedOnOrBeforeMonthEnd && stillWorkingInMonth) {
        workingEmployees.push(rowBase);
      }

      // 6. Cảnh báo GPLX hết hạn trong tháng/năm (đối với nhân sự chưa nghỉ việc)
      if (!isResignedStatus && emp.driverLicenseExpiry) {
        const normDlExpiry = normalizeDateToYMD(emp.driverLicenseExpiry);
        if (normDlExpiry && normDlExpiry.startsWith(monthPrefix)) {
          const warn = calcExpiryWarning(normDlExpiry);
          dlExpiring.push({
            ...rowBase,
            driverLicenseNumber: emp.driverLicenseNumber || '',
            driverLicenseClass: emp.driverLicenseClass || '',
            driverLicenseDate: formatDateDMY(emp.driverLicenseDate),
            driverLicenseExpiry: formatDateDMY(emp.driverLicenseExpiry),
            driverLicensePlace: emp.driverLicensePlace || '',
            expiryDateRaw: normDlExpiry,
            daysDiff: warn.daysDiff,
            warningLabel: warn.warningLabel,
            isExpired: warn.isExpired,
          });
        }
      }
    }

    // 7. Cảnh báo Hợp đồng hết hạn trong tháng/năm (chỉ xét hợp đồng mới nhất của từng nhân viên)
    if (!isDirector) {
      for (const c of latestContractByEmp.values()) {
        if (!c.endDate) continue;
        if (c.status === 'TERMINATED' || c.status === 'CANCELLED') continue;
        const emp = employeeById.get(c.employeeId);
        if (!emp) continue;
        const isResignedStatus = ['RESIGNED', 'TERMINATED', 'NGHỈ VIỆC'].includes(emp.status);
        if (isResignedStatus) continue;

        const normEndDate = normalizeDateToYMD(c.endDate);
        if (normEndDate && normEndDate.startsWith(monthPrefix)) {
          const warn = calcExpiryWarning(normEndDate);
          const contractTypeName = c.typeId
            ? catalogMap.get(c.typeId) || getStatusLabel(c.contractType)
            : getStatusLabel(c.contractType);

          const empJobName = emp.jobTitleId ? catalogMap.get(emp.jobTitleId) || '' : '';
          const cVehicle = resolveDriverVehicleInfo(emp, c, empJobName);

          contractExpiring.push({
            id: c.id,
            employeeId: emp.id,
            employeeCode: emp.employeeCode,
            fullName: emp.fullName,
            phone: emp.phone || '',
            branchName: emp.branchId ? branchMap.get(emp.branchId) || '' : '',
            workArea: emp.workArea || '',
            departmentName: emp.departmentId ? catalogMap.get(emp.departmentId) || '' : '',
            positionName: emp.positionId ? catalogMap.get(emp.positionId) || '' : '',
            jobTitleName: empJobName,
            vehicleCategory: cVehicle.vehicleCategory,
            licensePlate: cVehicle.licensePlate,
            contractNumber: c.contractNumber,
            contractType: c.contractType,
            contractTypeName,
            startDate: formatDateDMY(c.startDate),
            endDate: formatDateDMY(c.endDate),
            expiryDateRaw: normEndDate,
            daysDiff: warn.daysDiff,
            warningLabel: warn.warningLabel,
            isExpired: warn.isExpired,
          });
        }
      }
    }

    dlExpiring.sort((a, b) => String(a.expiryDateRaw).localeCompare(String(b.expiryDateRaw)));
    contractExpiring.sort((a, b) => String(a.expiryDateRaw).localeCompare(String(b.expiryDateRaw)));

    // 4. Vào BHXH & 5. Ngưng BHXH trong tháng/năm
    const bhxhJoined: any[] = [];
    const bhxhStopped: any[] = [];

    for (const si of socialInsurances) {
      const emp = employeeById.get(si.employeeId);
      if (!emp) continue;

      const normSiJoin = normalizeDateToYMD(si.joinDate);
      const logs = logsBySiId.get(si.id) || [];

      // Check INCREASE in selected month
      const increaseLogInMonth = logs.find(
        (l) => l.type === 'INCREASE' && normalizeDateToYMD(l.effectiveDate).startsWith(monthPrefix)
      );
      const joinedByJoinDate = normSiJoin && normSiJoin.startsWith(monthPrefix);

      if (joinedByJoinDate || increaseLogInMonth) {
        const effectiveJoinDate = increaseLogInMonth?.effectiveDate || si.joinDate || '';
        const appliedSalary =
          increaseLogInMonth?.appliedSalary ??
          logs.find((l) => l.type === 'INCREASE')?.appliedSalary ??
          logs[0]?.appliedSalary ??
          0;

        const empJobName = emp.jobTitleId ? catalogMap.get(emp.jobTitleId) || '' : '';
        const empContract =
          activeContractByEmp.get(emp.id) ||
          latestContractByEmp.get(emp.id) ||
          anyMostRecentContractByEmp.get(emp.id) ||
          null;
        const empVehicle = resolveDriverVehicleInfo(emp, empContract, empJobName);

        bhxhJoined.push({
          id: si.id,
          employeeId: emp.id,
          employeeCode: emp.employeeCode,
          fullName: emp.fullName,
          branchName: emp.branchId ? branchMap.get(emp.branchId) || '' : '',
          workArea: emp.workArea || '',
          departmentName: emp.departmentId ? catalogMap.get(emp.departmentId) || '' : '',
          positionName: emp.positionId ? catalogMap.get(emp.positionId) || '' : '',
          jobTitleName: empJobName,
          vehicleCategory: empVehicle.vehicleCategory,
          bhxhCode: si.bhxhCode,
          effectiveDate: formatDateDMY(effectiveJoinDate),
          appliedSalary,
          statusLabel:
            si.status === 'ACTIVE' || si.status === 'HOẠT ĐỘNG'
              ? 'Đang đóng BHXH'
              : si.status === 'SUSPENDED'
              ? 'Tạm dừng'
              : 'Đã báo giảm',
          notes: si.notes || '',
        });
      }

      // Check DECREASE / SUSPEND in selected month
      const stopLogInMonth = logs.find(
        (l) =>
          (l.type === 'DECREASE' || l.type === 'SUSPEND') &&
          normalizeDateToYMD(l.effectiveDate).startsWith(monthPrefix)
      );
      const isStoppedStatus = si.status === 'DECREASED' || si.status === 'SUSPENDED';
      const stoppedByFallback =
        !stopLogInMonth &&
        isStoppedStatus &&
        logs.every((l) => l.type !== 'DECREASE' && l.type !== 'SUSPEND') &&
        ((emp.resignationDate && normalizeDateToYMD(emp.resignationDate).startsWith(monthPrefix)) ||
          (si.updatedAt && si.updatedAt.toISOString().slice(0, 7) === monthPrefix));

      if (stopLogInMonth || stoppedByFallback) {
        const stopDate =
          stopLogInMonth?.effectiveDate ||
          emp.resignationDate ||
          (si.updatedAt ? si.updatedAt.toISOString().slice(0, 10) : '');
        const stopSalary = stopLogInMonth?.appliedSalary ?? logs[0]?.appliedSalary ?? 0;
        const stopTypeLabel =
          stopLogInMonth?.type === 'SUSPEND' || si.status === 'SUSPENDED'
            ? 'Tạm dừng đóng BHXH'
            : 'Báo giảm / Ngưng BHXH';

        const empJobName = emp.jobTitleId ? catalogMap.get(emp.jobTitleId) || '' : '';
        const empContract =
          activeContractByEmp.get(emp.id) ||
          latestContractByEmp.get(emp.id) ||
          anyMostRecentContractByEmp.get(emp.id) ||
          null;
        const empVehicle = resolveDriverVehicleInfo(emp, empContract, empJobName);

        bhxhStopped.push({
          id: si.id,
          employeeId: emp.id,
          employeeCode: emp.employeeCode,
          fullName: emp.fullName,
          branchName: emp.branchId ? branchMap.get(emp.branchId) || '' : '',
          workArea: emp.workArea || '',
          departmentName: emp.departmentId ? catalogMap.get(emp.departmentId) || '' : '',
          positionName: emp.positionId ? catalogMap.get(emp.positionId) || '' : '',
          jobTitleName: empJobName,
          vehicleCategory: empVehicle.vehicleCategory,
          bhxhCode: si.bhxhCode,
          stopTypeLabel,
          effectiveDate: formatDateDMY(stopDate),
          appliedSalary: stopSalary,
          notes: si.notes || '',
        });
      }
    }

    // =========================================================================
    // 8. TÀI XẾ SẮP ĐẾN KỲ CẤP MỚI ĐỒNG PHỤC (CHU KỲ 1 NĂM KỂ TỪ LẦN NHẬN GẦN NHẤT)
    // =========================================================================
    type EmpUniformAgg = {
      apparelLatestDate: string;
      apparelItemsOnLatest: Array<{ itemName: string; size: string; quantity: number }>;
      anyLatestDate: string;
      anyItemsOnLatest: Array<{ itemName: string; size: string; quantity: number }>;
    };
    const uniformByEmp = new Map<string, EmpUniformAgg>();
    for (const tx of uniformIssueTxs) {
      if (!tx.employeeId) continue;
      const d = normalizeDateToYMD(tx.date);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || d < '2018-01-01') continue;
      const itemName = tx.item?.itemName || 'Đồng phục';
      const size = tx.item?.size || 'Freesize';
      const qty = Number(tx.quantity || 1);
      const isApparel = isApparelUniformItem(itemName);

      let agg = uniformByEmp.get(tx.employeeId);
      if (!agg) {
        agg = {
          apparelLatestDate: '',
          apparelItemsOnLatest: [],
          anyLatestDate: '',
          anyItemsOnLatest: [],
        };
        uniformByEmp.set(tx.employeeId, agg);
      }

      if (d > agg.anyLatestDate) {
        agg.anyLatestDate = d;
        agg.anyItemsOnLatest = [{ itemName, size, quantity: qty }];
      } else if (d === agg.anyLatestDate) {
        agg.anyItemsOnLatest.push({ itemName, size, quantity: qty });
      }

      if (isApparel) {
        if (d > agg.apparelLatestDate) {
          agg.apparelLatestDate = d;
          agg.apparelItemsOnLatest = [{ itemName, size, quantity: qty }];
        } else if (d === agg.apparelLatestDate) {
          agg.apparelItemsOnLatest.push({ itemName, size, quantity: qty });
        }
      }
    }

    const uniformDueDrivers: any[] = [];
    const uniformOverdueDrivers: any[] = [];
    const demandBySizeMap = new Map<string, number>();

    for (const empRow of workingEmployees) {
      if (!empRow.isDriver) continue;
      const agg = uniformByEmp.get(empRow.id);
      if (!agg) continue;

      const baseDate = agg.apparelLatestDate || agg.anyLatestDate;
      if (!baseDate) continue;
      const itemsList =
        agg.apparelLatestDate && agg.apparelItemsOnLatest.length > 0
          ? agg.apparelItemsOnLatest
          : agg.anyItemsOnLatest;

      const nextDueYMD = addOneYearYMD(baseDate);
      if (!nextDueYMD) continue;

      const primaryShirt = itemsList.find((i) => i.itemName.toLowerCase().includes('áo')) || itemsList[0];
      const primarySize = primaryShirt?.size || 'Freesize';
      const itemsSummary = itemsList
        .map((i) => `${i.itemName} (${i.size} x${i.quantity})`)
        .join(', ');

      const warn = calcExpiryWarning(nextDueYMD);
      const record = {
        ...empRow,
        lastUniformDate: formatDateDMY(baseDate),
        lastUniformDateRaw: baseDate,
        nextUniformDueDate: formatDateDMY(nextDueYMD),
        expiryDateRaw: nextDueYMD,
        primarySize,
        lastUniformItems: itemsSummary,
        daysDiff: warn.daysDiff,
        warningLabel:
          warn.daysDiff !== null && warn.daysDiff < 0
            ? `Quá hạn cấp ${Math.abs(warn.daysDiff)} ngày`
            : warn.daysDiff === 0
            ? 'Đến hạn cấp hôm nay'
            : warn.daysDiff !== null
            ? `Còn ${warn.daysDiff} ngày đến kỳ`
            : 'Đến kỳ trong tháng',
        isExpired: warn.isExpired,
      };

      if (nextDueYMD.startsWith(monthPrefix)) {
        uniformDueDrivers.push(record);
        demandBySizeMap.set(primarySize, (demandBySizeMap.get(primarySize) || 0) + 1);
      } else if (nextDueYMD < monthStart) {
        uniformOverdueDrivers.push(record);
      }
    }

    uniformDueDrivers.sort((a, b) => String(a.expiryDateRaw).localeCompare(String(b.expiryDateRaw)));
    uniformOverdueDrivers.sort((a, b) => String(b.expiryDateRaw).localeCompare(String(a.expiryDateRaw)));

    const uniformDemandBySize = Array.from(demandBySizeMap.entries())
      .map(([size, count]) => ({ size, count }))
      .sort((a, b) => compareUniformSize(a.size, b.size));

    // =========================================================================
    // 9. TỒN KHO ĐỒNG PHỤC THEO MẶT HÀNG & SIZE + BIẾN ĐỘNG RA/VÀO 6 THÁNG + VỊ TRÍ
    // =========================================================================
    const uniformItemGroupMap = new Map<
      string,
      {
        itemName: string;
        unit: string;
        totalStock: number;
        sizeMap: Map<string, { size: string; stock: number; minStock: number }>;
      }
    >();
    let totalUniformStock = 0;

    for (const u of uniformItems) {
      const name = String(u.itemName || 'Đồng phục').trim();
      const size = String(u.size || 'Freesize').trim() || 'Freesize';
      const stock = Number(u.currentStock || 0);
      const minSt = Number(u.minStock || 0);
      totalUniformStock += stock;

      let grp = uniformItemGroupMap.get(name);
      if (!grp) {
        grp = {
          itemName: name,
          unit: u.unit || 'Bộ',
          totalStock: 0,
          sizeMap: new Map(),
        };
        uniformItemGroupMap.set(name, grp);
      }
      grp.totalStock += stock;
      const exSize = grp.sizeMap.get(size);
      if (exSize) {
        exSize.stock += stock;
        exSize.minStock = Math.max(exSize.minStock, minSt);
      } else {
        grp.sizeMap.set(size, { size, stock, minStock: minSt });
      }
    }

    const uniformStockByItem = Array.from(uniformItemGroupMap.values())
      .map((grp) => {
        const sizes = Array.from(grp.sizeMap.values())
          .sort((a, b) => compareUniformSize(a.size, b.size))
          .map((s) => ({
            ...s,
            isLow: s.stock <= 0 || (s.minStock > 0 && s.stock < s.minStock),
          }));
        return {
          itemName: grp.itemName,
          unit: grp.unit,
          totalStock: grp.totalStock,
          lowStockSizesCount: sizes.filter((s) => s.isLow).length,
          sizes,
        };
      })
      .sort((a, b) => {
        if (b.totalStock !== a.totalStock) return b.totalStock - a.totalStock;
        return a.itemName.localeCompare(b.itemName, 'vi');
      });

    // Biểu đồ Ra / Vào 6 tháng gần nhất tính tới Tháng/Năm đang chọn
    const trendMonths: Array<{
      month: number;
      year: number;
      prefix: string;
      label: string;
      newHires: number;
      resigned: number;
      net: number;
    }> = [];
    for (let offset = 5; offset >= 0; offset--) {
      const d = new Date(year, month - 1 - offset, 1);
      const m = d.getMonth() + 1;
      const y = d.getFullYear();
      const pfx = `${y}-${String(m).padStart(2, '0')}`;
      trendMonths.push({
        month: m,
        year: y,
        prefix: pfx,
        label: `T${String(m).padStart(2, '0')}/${String(y).slice(-2)}`,
        newHires: 0,
        resigned: 0,
        net: 0,
      });
    }
    const trendByPrefix = new Map(trendMonths.map((t) => [t.prefix, t]));
    for (const emp of employees) {
      const firstC = firstContractByEmp.get(emp.id) || null;
      const jYmd = normalizeDateToYMD(firstC?.startDate || emp.joinDate);
      if (jYmd && jYmd.length >= 7) {
        const bucket = trendByPrefix.get(jYmd.slice(0, 7));
        if (bucket) bucket.newHires++;
      }
      const offb = offboardingByEmp.get(emp.id);
      const rYmd =
        normalizeDateToYMD(emp.resignationDate) ||
        (offb?.effectiveDate ? normalizeDateToYMD(offb.effectiveDate) : '');
      const isRes = ['RESIGNED', 'TERMINATED', 'NGHỈ VIỆC'].includes(emp.status);
      const rPrefix =
        rYmd && rYmd.length >= 7
          ? rYmd.slice(0, 7)
          : isRes && emp.updatedAt
          ? emp.updatedAt.toISOString().slice(0, 7)
          : '';
      if (rPrefix) {
        const bucket = trendByPrefix.get(rPrefix);
        if (bucket) bucket.resigned++;
      }
    }
    for (const t of trendMonths) {
      t.net = t.newHires - t.resigned;
    }

    // Thống kê nhân sự đang làm việc theo Vị trí công việc, Phòng ban, Khối nhân sự & Hình thức xe
    const totalActive = workingEmployees.length;
    const jobCountMap = new Map<string, { name: string; count: number; driverCount: number; officeCount: number }>();
    const deptCountMap = new Map<string, number>();
    const subGroupCountMap = new Map<string, number>();
    const vehCountMap = new Map<string, number>();
    let activeDriverCount = 0;
    let activeOfficeCount = 0;

    for (const e of workingEmployees) {
      if (e.isDriver) {
        activeDriverCount++;
        const vc = e.vehicleCategory || 'Chưa ký HĐ';
        vehCountMap.set(vc, (vehCountMap.get(vc) || 0) + 1);
      } else {
        activeOfficeCount++;
      }

      const jobLabel = e.jobTitleName || e.positionName || 'Chưa gán vị trí';
      const jCur = jobCountMap.get(jobLabel) || { name: jobLabel, count: 0, driverCount: 0, officeCount: 0 };
      jCur.count++;
      if (e.isDriver) jCur.driverCount++;
      else jCur.officeCount++;
      jobCountMap.set(jobLabel, jCur);

      const dName = e.departmentName || 'Chưa phân phòng ban';
      deptCountMap.set(dName, (deptCountMap.get(dName) || 0) + 1);

      const sgLabel = e.staffSubGroupLabel || (e.isDriver ? 'Lái xe' : 'Văn phòng');
      subGroupCountMap.set(sgLabel, (subGroupCountMap.get(sgLabel) || 0) + 1);
    }

    const pctOf = (n: number, denom: number) => (denom > 0 ? Number(((n / denom) * 100).toFixed(1)) : 0);

    const workforceBreakdowns = {
      officeCount: activeOfficeCount,
      driverCount: activeDriverCount,
      byJobTitle: Array.from(jobCountMap.values())
        .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'vi'))
        .map((item) => ({ ...item, pct: pctOf(item.count, totalActive) })),
      byDepartment: Array.from(deptCountMap.entries())
        .map(([name, count]) => ({ name, count, pct: pctOf(count, totalActive) }))
        .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'vi')),
      byStaffSubGroup: Array.from(subGroupCountMap.entries())
        .map(([name, count]) => ({ name, count, pct: pctOf(count, totalActive) }))
        .sort((a, b) => b.count - a.count),
      byVehicleCategory: [
        'Xe Công ty',
        'Xe thương quyền trả góp',
        'Xe thương quyền hợp tác',
        'Xe Platform',
        'Chưa ký HĐ',
      ]
        .map((name) => ({
          name,
          count: vehCountMap.get(name) || 0,
          pct: pctOf(vehCountMap.get(name) || 0, activeDriverCount),
        }))
        .filter((x) => x.name !== 'Chưa ký HĐ' || x.count > 0),
    };

    if (isExportExcel) {
      const workbook = new ExcelJS.Workbook();
      workbook.creator = 'HRMS Nam Thắng';
      workbook.created = new Date();

      const periodLabel = `Tháng ${String(month).padStart(2, '0')}/${year}`;
      const selectedBranchName = branchId ? branchMap.get(branchId) || 'Chi nhánh' : 'Tất cả chi nhánh';

      const thinBorder: Partial<ExcelJS.Borders> = {
        top: { style: 'thin', color: { argb: 'FFCBD5E1' } },
        left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
        bottom: { style: 'thin', color: { argb: 'FFCBD5E1' } },
        right: { style: 'thin', color: { argb: 'FFCBD5E1' } },
      };

      const styleHeaderRow = (row: ExcelJS.Row, maxCol?: number) => {
        const colLimit = maxCol || row.cellCount;
        for (let c = 1; c <= colLimit; c++) {
          const cell = row.getCell(c);
          cell.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 10.5, name: 'Arial' };
          cell.fill = {
            type: 'pattern',
            pattern: 'solid',
            fgColor: { argb: 'FF33691E' },
          };
          cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
          cell.border = thinBorder;
        }
        row.height = 26;
      };

      const styleVehicleBadgeCell = (cell: ExcelJS.Cell, val: string) => {
        if (!val) return;
        cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
        if (val === 'Xe Công ty') {
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF1F8E9' } };
          cell.font = { bold: true, size: 10, name: 'Arial', color: { argb: 'FF2E7D32' } };
        } else if (val === 'Xe thương quyền trả góp') {
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFFBEB' } };
          cell.font = { bold: true, size: 10, name: 'Arial', color: { argb: 'FFB45309' } };
        } else if (val === 'Xe thương quyền hợp tác') {
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF0F9FF' } };
          cell.font = { bold: true, size: 10, name: 'Arial', color: { argb: 'FF0369A1' } };
        } else if (val === 'Xe Platform') {
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEEF2FF' } };
          cell.font = { bold: true, size: 10, name: 'Arial', color: { argb: 'FF4338CA' } };
        } else {
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF8FAFC' } };
          cell.font = { italic: true, size: 10, name: 'Arial', color: { argb: 'FF64748B' } };
        }
      };

      const styleDataRows = (
        sheet: ExcelJS.Worksheet,
        startRow: number,
        centerCols: number[] = [1, 2],
        vehicleCol?: number
      ) => {
        const colCount = sheet.getRow(1).cellCount;
        for (let i = startRow; i <= sheet.rowCount; i++) {
          const r = sheet.getRow(i);
          r.height = 21;
          for (let c = 1; c <= colCount; c++) {
            const cell = r.getCell(c);
            cell.font = { size: 10, name: 'Arial', ...(c === 2 ? { bold: true, color: { argb: 'FF33691E' } } : {}) };
            cell.alignment = {
              vertical: 'middle',
              horizontal: centerCols.includes(c) ? 'center' : 'left',
              wrapText: true,
            };
            cell.border = {
              top: { style: 'thin', color: { argb: 'FFE2E8F0' } },
              left: { style: 'thin', color: { argb: 'FFE2E8F0' } },
              bottom: { style: 'thin', color: { argb: 'FFE2E8F0' } },
              right: { style: 'thin', color: { argb: 'FFE2E8F0' } },
            };
            if (vehicleCol && c === vehicleCol) {
              styleVehicleBadgeCell(cell, String(cell.value || '').trim());
            }
          }
        }
        if (colCount > 0) {
          sheet.autoFilter = {
            from: { row: 1, column: 1 },
            to: { row: 1, column: colCount },
          };
        }
      };

      // =========================================================================
      // SHEET 1: TỔNG HỢP TRỰC QUAN (BIẾN ĐỘNG, LOẠI XE LÁI XE & CƠ CẤU PHÒNG BAN)
      // =========================================================================
      const summarySheet = workbook.addWorksheet('Tong_Hop');
      summarySheet.columns = [
        { width: 7 },  // A: STT
        { width: 32 }, // B: Phòng ban / Hạng mục
        { width: 20 }, // C: Chức vụ
        { width: 26 }, // D: Vị trí công việc
        { width: 14 }, // E: Tổng nhân sự
        { width: 14 }, // F: Khối Văn phòng
        { width: 15 }, // G: Xe Công ty
        { width: 21 }, // H: Xe thương quyền trả góp
        { width: 21 }, // I: Xe thương quyền hợp tác
        { width: 15 }, // J: Xe Platform
        { width: 16 }, // K: Lái xe chưa ký HĐ
      ];

      summarySheet.mergeCells('A1:K1');
      summarySheet.getCell('A1').value = `BÁO CÁO TỔNG QUAN NHÂN SỰ, CƠ CẤU TỔ CHỨC & PHƯƠNG TIỆN LÁI XE — ${periodLabel.toUpperCase()}`;
      summarySheet.getCell('A1').font = { bold: true, size: 14, name: 'Arial', color: { argb: 'FF1B5E20' } };
      summarySheet.getRow(1).height = 26;

      summarySheet.mergeCells('A2:K2');
      summarySheet.getCell('A2').value = `Đơn vị: ${companyName} (${selectedBranchName}) — Xuất ngày ${formatDateDMY(new Date().toISOString().slice(0, 10))}`;
      summarySheet.getCell('A2').font = { italic: true, size: 10.5, name: 'Arial', color: { argb: 'FF475569' } };
      summarySheet.getRow(2).height = 20;

      const addSectionTitle = (titleText: string) => {
        summarySheet.addRow([]);
        const r = summarySheet.addRow([titleText]);
        const rIdx = r.number;
        summarySheet.mergeCells(`A${rIdx}:K${rIdx}`);
        const cell = r.getCell(1);
        cell.font = { bold: true, size: 11.5, name: 'Arial', color: { argb: 'FF0F172A' } };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE2E8F0' } };
        cell.alignment = { vertical: 'middle', horizontal: 'left' };
        r.height = 24;
      };

      // --- BẢNG I: CHỈ TIÊU BIẾN ĐỘNG NHÂN SỰ & BHXH ---
      addSectionTitle(`I. TỔNG HỢP BIẾN ĐỘNG NHÂN SỰ & BẢO HIỂM XÃ HỘI (${periodLabel.toUpperCase()})`);
      const kpiHeader = summarySheet.addRow(['STT', 'Chỉ tiêu thống kê trong tháng', '', 'Số lượng (Nhân sự)', 'Ghi chú']);
      summarySheet.mergeCells(`B${kpiHeader.number}:C${kpiHeader.number}`);
      summarySheet.mergeCells(`E${kpiHeader.number}:K${kpiHeader.number}`);
      styleHeaderRow(kpiHeader, 11);

      const summaryRows: Array<[number, string, number, string]> = [
        [1, `Nhân viên đang làm việc (${periodLabel})`, workingEmployees.length, 'Xem chi tiết tại Sheet 1_Dang_Lam_Viec'],
        [2, `Nhân viên tuyển mới (${periodLabel})`, newHires.length, 'Xem chi tiết tại Sheet 2_Tuyen_Moi'],
        [3, `Nhân viên nghỉ việc / sa thải (${periodLabel})`, resignedEmployees.length, 'Xem chi tiết tại Sheet 3_Nghi_Viec'],
        [4, `Nhân viên vào Bảo hiểm xã hội (${periodLabel})`, bhxhJoined.length, 'Xem chi tiết tại Sheet 4_Vao_BHXH'],
        [5, `Nhân viên ngưng Bảo hiểm xã hội (${periodLabel})`, bhxhStopped.length, 'Xem chi tiết tại Sheet 5_Ngung_BHXH'],
        [6, `Cảnh báo GPLX hết hạn (${periodLabel})`, dlExpiring.length, 'Xem chi tiết tại Sheet 6_GPLX_Het_Han'],
      ];
      if (!isDirector) {
        summaryRows.push([
          7,
          `Cảnh báo Hợp đồng hết hạn (${periodLabel})`,
          contractExpiring.length,
          'Xem chi tiết tại Sheet 7_Hop_Dong_Het_Han',
        ]);
      }
      summaryRows.push([
        summaryRows.length + 1,
        `Tài xế đến kỳ phát đồng phục mới — chu kỳ 1 năm (${periodLabel})`,
        uniformDueDrivers.length,
        'Xem chi tiết tại Sheet 8_Dong_Phuc_Den_Han',
      ]);

      for (const [stt, title, countVal, noteText] of summaryRows) {
        const r = summarySheet.addRow([stt, title, '', countVal, noteText]);
        summarySheet.mergeCells(`B${r.number}:C${r.number}`);
        summarySheet.mergeCells(`E${r.number}:K${r.number}`);
        r.height = 21;
        for (let c = 1; c <= 11; c++) {
          const cell = r.getCell(c);
          cell.font = {
            size: 10,
            name: 'Arial',
            ...(c === 4 ? { bold: true, color: { argb: 'FF1B5E20' } } : {}),
            ...(c >= 5 ? { italic: true, color: { argb: 'FF64748B' } } : {}),
          };
          cell.alignment = {
            vertical: 'middle',
            horizontal: c === 1 || c === 4 ? 'center' : 'left',
          };
          cell.border = thinBorder;
        }
      }

      // --- BẢNG II: CƠ CẤU LÁI XE ĐANG LÀM VIỆC THEO HÌNH THỨC XE ---
      const workingDrivers = workingEmployees.filter((e) => e.isDriver);
      const countCompanyCar = workingDrivers.filter((e) => e.vehicleCategory === 'Xe Công ty').length;
      const countInstallment = workingDrivers.filter((e) => e.vehicleCategory === 'Xe thương quyền trả góp').length;
      const countCoop = workingDrivers.filter((e) => e.vehicleCategory === 'Xe thương quyền hợp tác').length;
      const countPlatform = workingDrivers.filter((e) => e.vehicleCategory === 'Xe Platform').length;
      const countDriverNoContract = workingDrivers.filter(
        (e) =>
          !['Xe Công ty', 'Xe thương quyền trả góp', 'Xe thương quyền hợp tác', 'Xe Platform'].includes(
            e.vehicleCategory
          )
      ).length;

      addSectionTitle(`II. CƠ CẤU LÁI XE ĐANG LÀM VIỆC THEO HÌNH THỨC PHƯƠNG TIỆN (TỔNG: ${workingDrivers.length} LÁI XE)`);
      const vehHeader = summarySheet.addRow([
        'STT',
        'Hình thức phương tiện (Khối Lái xe)',
        '',
        'Số lượng (Lái xe)',
        'Tỷ lệ (%)',
        'Diễn giải',
      ]);
      summarySheet.mergeCells(`B${vehHeader.number}:C${vehHeader.number}`);
      summarySheet.mergeCells(`F${vehHeader.number}:K${vehHeader.number}`);
      styleHeaderRow(vehHeader, 11);

      const vehicleSummaryItems: Array<{ label: string; count: number; desc: string }> = [
        { label: 'Xe Công ty', count: countCompanyCar, desc: 'Lái xe vận hành phương tiện thuộc sở hữu Công ty' },
        {
          label: 'Xe thương quyền trả góp',
          count: countInstallment,
          desc: 'Lái xe hợp tác kinh doanh theo hình thức xe thương quyền trả góp',
        },
        {
          label: 'Xe thương quyền hợp tác',
          count: countCoop,
          desc: 'Lái xe hợp tác kinh doanh đưa xe thương quyền ngoài vào khai thác',
        },
        { label: 'Xe Platform', count: countPlatform, desc: 'Lái xe khai thác theo mô hình đối tác Platform' },
      ];
      if (countDriverNoContract > 0) {
        vehicleSummaryItems.push({
          label: 'Chưa ký HĐ',
          count: countDriverNoContract,
          desc: 'Lái xe mới tiếp nhận đang chờ ký hợp đồng & phân bổ phương tiện',
        });
      }

      vehicleSummaryItems.forEach((item, idx) => {
        const pct = workingDrivers.length > 0 ? `${((item.count / workingDrivers.length) * 100).toFixed(1)}%` : '0.0%';
        const r = summarySheet.addRow([idx + 1, item.label, '', item.count, pct, item.desc]);
        summarySheet.mergeCells(`B${r.number}:C${r.number}`);
        summarySheet.mergeCells(`F${r.number}:K${r.number}`);
        r.height = 22;
        for (let c = 1; c <= 11; c++) {
          const cell = r.getCell(c);
          cell.font = { size: 10, name: 'Arial', ...(c === 4 ? { bold: true } : {}) };
          cell.alignment = {
            vertical: 'middle',
            horizontal: c === 1 || c === 4 || c === 5 ? 'center' : 'left',
          };
          cell.border = thinBorder;
        }
        styleVehicleBadgeCell(r.getCell(2), item.label);
        r.getCell(2).alignment = { vertical: 'middle', horizontal: 'left' };
      });

      const vehTotalRow = summarySheet.addRow([
        '',
        'TỔNG CỘNG KHỐI LÁI XE ĐANG LÀM VIỆC',
        '',
        workingDrivers.length,
        workingDrivers.length > 0 ? '100.0%' : '0.0%',
        '',
      ]);
      summarySheet.mergeCells(`B${vehTotalRow.number}:C${vehTotalRow.number}`);
      summarySheet.mergeCells(`F${vehTotalRow.number}:K${vehTotalRow.number}`);
      vehTotalRow.height = 23;
      for (let c = 1; c <= 11; c++) {
        const cell = vehTotalRow.getCell(c);
        cell.font = { bold: true, size: 10.5, name: 'Arial', color: { argb: 'FF1B5E20' } };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE8F5E9' } };
        cell.alignment = {
          vertical: 'middle',
          horizontal: c === 4 || c === 5 ? 'center' : 'left',
        };
        cell.border = thinBorder;
      }

      // --- BẢNG III: THỐNG KÊ TRỰC QUAN PHÒNG BAN — CHỨC VỤ — VỊ TRÍ CÔNG VIỆC & LOẠI XE ---
      addSectionTitle(
        `III. CƠ CẤU TRỰC QUAN THEO PHÒNG BAN — CHỨC VỤ — VỊ TRÍ CÔNG VIỆC & HÌNH THỨC XE (TỔNG: ${workingEmployees.length} NHÂN SỰ)`
      );
      const orgHeader = summarySheet.addRow([
        'STT',
        'Phòng ban',
        'Chức vụ',
        'Vị trí công việc',
        'Tổng nhân sự',
        'Khối Văn phòng',
        'Xe Công ty',
        'Xe thương quyền trả góp',
        'Xe thương quyền hợp tác',
        'Xe Platform',
        'Lái xe chưa ký HĐ',
      ]);
      styleHeaderRow(orgHeader, 11);

      const POS_RANK_ORDER: Record<string, number> = {
        'Tổng Giám Đốc': 1,
        'Phó Tổng Giám Đốc': 2,
        'Giám Đốc': 3,
        'Phó Giám Đốc': 4,
        'Trưởng Phòng': 5,
        'Phó Phòng': 6,
        'Cửa Hàng Trưởng': 7,
        'Tổ Trưởng': 8,
        'Trợ Lý': 9,
        'Nhân Viên': 10,
      };

      type OrgBucket = {
        positionName: string;
        jobTitleName: string;
        total: number;
        office: number;
        companyCar: number;
        installment: number;
        coop: number;
        platform: number;
        driverNoContract: number;
      };
      type DeptGroup = {
        deptName: string;
        total: number;
        office: number;
        companyCar: number;
        installment: number;
        coop: number;
        platform: number;
        driverNoContract: number;
        buckets: Map<string, OrgBucket>;
      };

      const deptMap = new Map<string, DeptGroup>();
      for (const e of workingEmployees) {
        const deptName = e.departmentName || 'Chưa phân phòng ban';
        const posName = e.positionName || 'Chưa gán chức vụ';
        const jobName = e.jobTitleName || '—';

        let dGroup = deptMap.get(deptName);
        if (!dGroup) {
          dGroup = {
            deptName,
            total: 0,
            office: 0,
            companyCar: 0,
            installment: 0,
            coop: 0,
            platform: 0,
            driverNoContract: 0,
            buckets: new Map(),
          };
          deptMap.set(deptName, dGroup);
        }

        const bKey = `${posName}|||${jobName}`;
        let bucket = dGroup.buckets.get(bKey);
        if (!bucket) {
          bucket = {
            positionName: posName,
            jobTitleName: jobName,
            total: 0,
            office: 0,
            companyCar: 0,
            installment: 0,
            coop: 0,
            platform: 0,
            driverNoContract: 0,
          };
          dGroup.buckets.set(bKey, bucket);
        }

        dGroup.total++;
        bucket.total++;

        if (!e.isDriver) {
          dGroup.office++;
          bucket.office++;
        } else if (e.vehicleCategory === 'Xe Công ty') {
          dGroup.companyCar++;
          bucket.companyCar++;
        } else if (e.vehicleCategory === 'Xe thương quyền trả góp') {
          dGroup.installment++;
          bucket.installment++;
        } else if (e.vehicleCategory === 'Xe thương quyền hợp tác') {
          dGroup.coop++;
          bucket.coop++;
        } else if (e.vehicleCategory === 'Xe Platform') {
          dGroup.platform++;
          bucket.platform++;
        } else {
          dGroup.driverNoContract++;
          bucket.driverNoContract++;
        }
      }

      const sortedDepts = Array.from(deptMap.values()).sort((a, b) => {
        if (a.deptName === 'Ban Tổng Giám Đốc') return -1;
        if (b.deptName === 'Ban Tổng Giám Đốc') return 1;
        if (a.deptName === 'Ban Giám Đốc') return -1;
        if (b.deptName === 'Ban Giám Đốc') return 1;
        if (b.total !== a.total) return b.total - a.total;
        return a.deptName.localeCompare(b.deptName, 'vi');
      });

      const zeroDash = (n: number) => (n > 0 ? n : '');

      sortedDepts.forEach((dept, dIdx) => {
        // Dòng tổng nhóm theo Phòng ban
        const deptRow = summarySheet.addRow([
          dIdx + 1,
          dept.deptName.toLocaleUpperCase('vi-VN'),
          `(${dept.buckets.size} nhóm vị trí)`,
          '',
          dept.total,
          zeroDash(dept.office),
          zeroDash(dept.companyCar),
          zeroDash(dept.installment),
          zeroDash(dept.coop),
          zeroDash(dept.platform),
          zeroDash(dept.driverNoContract),
        ]);
        deptRow.height = 23;
        for (let c = 1; c <= 11; c++) {
          const cell = deptRow.getCell(c);
          cell.font = { bold: true, size: 10, name: 'Arial', color: { argb: 'FF1B5E20' } };
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF1F8E9' } };
          cell.alignment = {
            vertical: 'middle',
            horizontal: c === 1 || c >= 5 ? 'center' : 'left',
          };
          cell.border = thinBorder;
        }

        // Các dòng chi tiết Chức vụ & Vị trí công việc trong Phòng ban
        const sortedBuckets = Array.from(dept.buckets.values()).sort((a, b) => {
          const rA = POS_RANK_ORDER[a.positionName] ?? 99;
          const rB = POS_RANK_ORDER[b.positionName] ?? 99;
          if (rA !== rB) return rA - rB;
          if (b.total !== a.total) return b.total - a.total;
          return a.jobTitleName.localeCompare(b.jobTitleName, 'vi');
        });

        sortedBuckets.forEach((b, bIdx) => {
          const itemRow = summarySheet.addRow([
            `${dIdx + 1}.${bIdx + 1}`,
            `   └─ ${dept.deptName}`,
            b.positionName,
            b.jobTitleName,
            b.total,
            zeroDash(b.office),
            zeroDash(b.companyCar),
            zeroDash(b.installment),
            zeroDash(b.coop),
            zeroDash(b.platform),
            zeroDash(b.driverNoContract),
          ]);
          itemRow.height = 20;
          for (let c = 1; c <= 11; c++) {
            const cell = itemRow.getCell(c);
            cell.font = {
              size: 9.5,
              name: 'Arial',
              ...(c === 2 ? { color: { argb: 'FF64748B' } } : {}),
              ...(c === 3 ? { bold: true, color: { argb: 'FF0F172A' } } : {}),
              ...(c === 4 && b.jobTitleName !== '—' ? { bold: true, color: { argb: 'FF0369A1' } } : {}),
              ...(c === 5 ? { bold: true } : {}),
            };
            cell.alignment = {
              vertical: 'middle',
              horizontal: c === 1 || c >= 5 ? 'center' : 'left',
            };
            if (c === 7 && b.companyCar > 0) {
              cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF1F8E9' } };
              cell.font = { bold: true, size: 9.5, name: 'Arial', color: { argb: 'FF2E7D32' } };
            } else if (c === 8 && b.installment > 0) {
              cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFFBEB' } };
              cell.font = { bold: true, size: 9.5, name: 'Arial', color: { argb: 'FFB45309' } };
            } else if (c === 9 && b.coop > 0) {
              cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF0F9FF' } };
              cell.font = { bold: true, size: 9.5, name: 'Arial', color: { argb: 'FF0369A1' } };
            } else if (c === 10 && b.platform > 0) {
              cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEEF2FF' } };
              cell.font = { bold: true, size: 9.5, name: 'Arial', color: { argb: 'FF4338CA' } };
            }
            cell.border = {
              top: { style: 'thin', color: { argb: 'FFE2E8F0' } },
              left: { style: 'thin', color: { argb: 'FFE2E8F0' } },
              bottom: { style: 'thin', color: { argb: 'FFE2E8F0' } },
              right: { style: 'thin', color: { argb: 'FFE2E8F0' } },
            };
          }
        });
      });

      const totalOfficeWorking = workingEmployees.length - workingDrivers.length;
      const grandTotalRow = summarySheet.addRow([
        '',
        'TỔNG CỘNG TOÀN ĐƠN VỊ',
        '',
        '',
        workingEmployees.length,
        totalOfficeWorking,
        countCompanyCar,
        countInstallment,
        countCoop,
        countPlatform,
        countDriverNoContract,
      ]);
      summarySheet.mergeCells(`B${grandTotalRow.number}:D${grandTotalRow.number}`);
      grandTotalRow.height = 25;
      for (let c = 1; c <= 11; c++) {
        const cell = grandTotalRow.getCell(c);
        cell.font = { bold: true, size: 11, name: 'Arial', color: { argb: 'FFFFFFFF' } };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF2E7D32' } };
        cell.alignment = {
          vertical: 'middle',
          horizontal: c >= 5 ? 'center' : 'left',
        };
        cell.border = thinBorder;
      }

      // =========================================================================
      // SHEET 2: ĐANG LÀM VIỆC (CHI TIẾT PHÒNG BAN, CHỨC VỤ, VỊ TRÍ & LOẠI XE)
      // =========================================================================
      const workingSheet = workbook.addWorksheet('1_Dang_Lam_Viec', {
        views: [{ state: 'frozen', ySplit: 1 }],
      });
      workingSheet.getRow(1).values = isDirector
        ? [
            'STT',
            'Mã NV',
            'Họ và tên',
            'Giới tính',
            'Ngày sinh',
            'Số CCCD',
            'Số điện thoại',
            'Chi nhánh',
            'Khu vực công tác',
            'Khối nhân sự',
            'Phòng ban',
            'Chức vụ',
            'Vị trí công việc',
            'Hình thức xe (Lái xe)',
            'Ngày vào làm',
            'Trạng thái',
          ]
        : [
            'STT',
            'Mã NV',
            'Họ và tên',
            'Giới tính',
            'Ngày sinh',
            'Số CCCD',
            'Số điện thoại',
            'Chi nhánh',
            'Khu vực công tác',
            'Khối nhân sự',
            'Phòng ban',
            'Chức vụ',
            'Vị trí công việc',
            'Hình thức xe (Lái xe)',
            'Biển số xe',
            'Ngày vào làm',
            'Số HĐ đang hiệu lực',
            'Trạng thái',
          ];
      styleHeaderRow(workingSheet.getRow(1));
      workingEmployees.forEach((e, idx) => {
        workingSheet.addRow(
          isDirector
            ? [
                idx + 1,
                e.employeeCode ? String(e.employeeCode).trim().toUpperCase() : '',
                e.fullName ? String(e.fullName).trim().toUpperCase() : '',
                e.gender,
                e.dob,
                e.cccdNumber,
                e.phone,
                e.branchName,
                e.workArea,
                e.staffSubGroupLabel,
                e.departmentName,
                e.positionName,
                e.jobTitleName,
                e.vehicleCategory,
                e.joinDate,
                e.statusLabel,
              ]
            : [
                idx + 1,
                e.employeeCode ? String(e.employeeCode).trim().toUpperCase() : '',
                e.fullName ? String(e.fullName).trim().toUpperCase() : '',
                e.gender,
                e.dob,
                e.cccdNumber,
                e.phone,
                e.branchName,
                e.workArea,
                e.staffSubGroupLabel,
                e.departmentName,
                e.positionName,
                e.jobTitleName,
                e.vehicleCategory,
                e.licensePlate,
                e.joinDate,
                e.contractNumber,
                e.statusLabel,
              ]
        );
      });
      styleDataRows(workingSheet, 2, isDirector ? [1, 2, 4, 5, 6, 7, 15] : [1, 2, 4, 5, 6, 7, 15, 16], 14);
      workingSheet.columns = isDirector
        ? [
            { width: 6 },
            { width: 14 },
            { width: 26 },
            { width: 10 },
            { width: 13 },
            { width: 16 },
            { width: 14 },
            { width: 18 },
            { width: 18 },
            { width: 22 },
            { width: 25 },
            { width: 17 },
            { width: 22 },
            { width: 22 },
            { width: 14 },
            { width: 18 },
          ]
        : [
            { width: 6 },
            { width: 14 },
            { width: 26 },
            { width: 10 },
            { width: 13 },
            { width: 16 },
            { width: 14 },
            { width: 18 },
            { width: 18 },
            { width: 22 },
            { width: 25 },
            { width: 17 },
            { width: 22 },
            { width: 22 },
            { width: 15 },
            { width: 14 },
            { width: 22 },
            { width: 20 },
          ];

      // =========================================================================
      // SHEET 3: TUYỂN MỚI
      // =========================================================================
      const newHiresSheet = workbook.addWorksheet('2_Tuyen_Moi', {
        views: [{ state: 'frozen', ySplit: 1 }],
      });
      newHiresSheet.getRow(1).values = [
        'STT',
        'Mã NV',
        'Họ và tên',
        'Giới tính',
        'Ngày sinh',
        'Số CCCD',
        'Số điện thoại',
        'Chi nhánh',
        'Khu vực công tác',
        'Khối nhân sự',
        'Phòng ban',
        'Chức vụ',
        'Vị trí công việc',
        'Hình thức xe (Lái xe)',
        'Ngày vào làm',
        'Trạng thái hiện tại',
      ];
      styleHeaderRow(newHiresSheet.getRow(1));
      newHires.forEach((e, idx) => {
        newHiresSheet.addRow([
          idx + 1,
          e.employeeCode ? String(e.employeeCode).trim().toUpperCase() : '',
          e.fullName ? String(e.fullName).trim().toUpperCase() : '',
          e.gender,
          e.dob,
          e.cccdNumber,
          e.phone,
          e.branchName,
          e.workArea,
          e.staffSubGroupLabel,
          e.departmentName,
          e.positionName,
          e.jobTitleName,
          e.vehicleCategory,
          e.joinDate,
          e.statusLabel,
        ]);
      });
      styleDataRows(newHiresSheet, 2, [1, 2, 4, 5, 6, 7, 15], 14);
      newHiresSheet.columns = [
        { width: 6 },
        { width: 14 },
        { width: 26 },
        { width: 10 },
        { width: 13 },
        { width: 16 },
        { width: 14 },
        { width: 18 },
        { width: 18 },
        { width: 22 },
        { width: 25 },
        { width: 17 },
        { width: 22 },
        { width: 22 },
        { width: 14 },
        { width: 20 },
      ];

      // =========================================================================
      // SHEET 4: NGHỈ VIỆC
      // =========================================================================
      const resignedSheet = workbook.addWorksheet('3_Nghi_Viec', {
        views: [{ state: 'frozen', ySplit: 1 }],
      });
      resignedSheet.getRow(1).values = [
        'STT',
        'Mã NV',
        'Họ và tên',
        'Giới tính',
        'Số điện thoại',
        'Chi nhánh',
        'Khu vực công tác',
        'Khối nhân sự',
        'Phòng ban',
        'Chức vụ',
        'Vị trí công việc',
        'Hình thức xe (Lái xe)',
        'Ngày vào làm',
        'Ngày nghỉ việc',
        'Hình thức nghỉ',
        'Lý do nghỉ việc',
      ];
      styleHeaderRow(resignedSheet.getRow(1));
      resignedEmployees.forEach((e, idx) => {
        resignedSheet.addRow([
          idx + 1,
          e.employeeCode ? String(e.employeeCode).trim().toUpperCase() : '',
          e.fullName ? String(e.fullName).trim().toUpperCase() : '',
          e.gender,
          e.phone,
          e.branchName,
          e.workArea,
          e.staffSubGroupLabel,
          e.departmentName,
          e.positionName,
          e.jobTitleName,
          e.vehicleCategory,
          e.joinDate,
          e.resignationDate,
          e.resignationType,
          e.resignationReason,
        ]);
      });
      styleDataRows(resignedSheet, 2, [1, 2, 4, 5, 13, 14], 12);
      resignedSheet.columns = [
        { width: 6 },
        { width: 14 },
        { width: 26 },
        { width: 10 },
        { width: 14 },
        { width: 18 },
        { width: 18 },
        { width: 22 },
        { width: 25 },
        { width: 17 },
        { width: 22 },
        { width: 22 },
        { width: 14 },
        { width: 14 },
        { width: 20 },
        { width: 28 },
      ];

      // =========================================================================
      // SHEET 5: VÀO BHXH
      // =========================================================================
      const bhxhJoinedSheet = workbook.addWorksheet('4_Vao_BHXH', {
        views: [{ state: 'frozen', ySplit: 1 }],
      });
      bhxhJoinedSheet.getRow(1).values = [
        'STT',
        'Mã NV',
        'Họ và tên',
        'Chi nhánh',
        'Khu vực công tác',
        'Phòng ban',
        'Chức vụ',
        'Vị trí công việc',
        'Hình thức xe (Lái xe)',
        'Mã số BHXH',
        'Ngày tham gia / Báo tăng',
        'Mức lương đóng BHXH',
        'Trạng thái BHXH',
        'Ghi chú',
      ];
      styleHeaderRow(bhxhJoinedSheet.getRow(1));
      bhxhJoined.forEach((b, idx) => {
        bhxhJoinedSheet.addRow([
          idx + 1,
          b.employeeCode ? String(b.employeeCode).trim().toUpperCase() : '',
          b.fullName ? String(b.fullName).trim().toUpperCase() : '',
          b.branchName,
          b.workArea,
          b.departmentName,
          b.positionName,
          b.jobTitleName,
          b.vehicleCategory,
          b.bhxhCode,
          b.effectiveDate,
          b.appliedSalary,
          b.statusLabel,
          b.notes,
        ]);
      });
      styleDataRows(bhxhJoinedSheet, 2, [1, 2, 10, 11], 9);
      bhxhJoinedSheet.columns = [
        { width: 6 },
        { width: 14 },
        { width: 26 },
        { width: 18 },
        { width: 18 },
        { width: 25 },
        { width: 17 },
        { width: 22 },
        { width: 22 },
        { width: 16 },
        { width: 20 },
        { width: 20 },
        { width: 18 },
        { width: 25 },
      ];
      for (let i = 2; i <= bhxhJoinedSheet.rowCount; i++) {
        const salCell = bhxhJoinedSheet.getRow(i).getCell(12);
        salCell.numFmt = '#,##0';
        salCell.alignment = { vertical: 'middle', horizontal: 'right' };
      }

      // =========================================================================
      // SHEET 6: NGƯNG BHXH
      // =========================================================================
      const bhxhStoppedSheet = workbook.addWorksheet('5_Ngung_BHXH', {
        views: [{ state: 'frozen', ySplit: 1 }],
      });
      bhxhStoppedSheet.getRow(1).values = [
        'STT',
        'Mã NV',
        'Họ và tên',
        'Chi nhánh',
        'Khu vực công tác',
        'Phòng ban',
        'Chức vụ',
        'Vị trí công việc',
        'Hình thức xe (Lái xe)',
        'Mã số BHXH',
        'Hình thức ngưng',
        'Ngày hiệu lực ngưng',
        'Mức lương đóng BHXH',
        'Ghi chú',
      ];
      styleHeaderRow(bhxhStoppedSheet.getRow(1));
      bhxhStopped.forEach((b, idx) => {
        bhxhStoppedSheet.addRow([
          idx + 1,
          b.employeeCode ? String(b.employeeCode).trim().toUpperCase() : '',
          b.fullName ? String(b.fullName).trim().toUpperCase() : '',
          b.branchName,
          b.workArea,
          b.departmentName,
          b.positionName,
          b.jobTitleName,
          b.vehicleCategory,
          b.bhxhCode,
          b.stopTypeLabel,
          b.effectiveDate,
          b.appliedSalary,
          b.notes,
        ]);
      });
      styleDataRows(bhxhStoppedSheet, 2, [1, 2, 10, 12], 9);
      bhxhStoppedSheet.columns = [
        { width: 6 },
        { width: 14 },
        { width: 26 },
        { width: 18 },
        { width: 18 },
        { width: 25 },
        { width: 17 },
        { width: 22 },
        { width: 22 },
        { width: 16 },
        { width: 22 },
        { width: 18 },
        { width: 20 },
        { width: 25 },
      ];
      for (let i = 2; i <= bhxhStoppedSheet.rowCount; i++) {
        const salCell = bhxhStoppedSheet.getRow(i).getCell(13);
        salCell.numFmt = '#,##0';
        salCell.alignment = { vertical: 'middle', horizontal: 'right' };
      }

      // =========================================================================
      // SHEET 7: CẢNH BÁO GPLX HẾT HẠN
      // =========================================================================
      const dlExpiringSheet = workbook.addWorksheet('6_GPLX_Het_Han', {
        views: [{ state: 'frozen', ySplit: 1 }],
      });
      dlExpiringSheet.getRow(1).values = [
        'STT',
        'Mã NV',
        'Họ và tên',
        'Số điện thoại',
        'Chi nhánh',
        'Khu vực công tác',
        'Phòng ban',
        'Chức vụ',
        'Vị trí công việc',
        'Hình thức xe (Lái xe)',
        'Số GPLX',
        'Hạng GPLX',
        'Ngày cấp',
        'Ngày hết hạn GPLX',
        'Cảnh báo',
      ];
      styleHeaderRow(dlExpiringSheet.getRow(1));
      dlExpiring.forEach((e, idx) => {
        dlExpiringSheet.addRow([
          idx + 1,
          e.employeeCode ? String(e.employeeCode).trim().toUpperCase() : '',
          e.fullName ? String(e.fullName).trim().toUpperCase() : '',
          e.phone,
          e.branchName,
          e.workArea,
          e.departmentName,
          e.positionName,
          e.jobTitleName,
          e.vehicleCategory,
          e.driverLicenseNumber,
          e.driverLicenseClass,
          e.driverLicenseDate,
          e.driverLicenseExpiry,
          e.warningLabel,
        ]);
      });
      styleDataRows(dlExpiringSheet, 2, [1, 2, 4, 11, 12, 13, 14], 10);
      dlExpiringSheet.columns = [
        { width: 6 },
        { width: 14 },
        { width: 26 },
        { width: 14 },
        { width: 18 },
        { width: 18 },
        { width: 25 },
        { width: 17 },
        { width: 22 },
        { width: 22 },
        { width: 18 },
        { width: 12 },
        { width: 14 },
        { width: 18 },
        { width: 20 },
      ];

      // =========================================================================
      // SHEET 8: CẢNH BÁO HỢP ĐỒNG HẾT HẠN
      // =========================================================================
      if (!isDirector) {
        const contractExpiringSheet = workbook.addWorksheet('7_Hop_Dong_Het_Han', {
          views: [{ state: 'frozen', ySplit: 1 }],
        });
        contractExpiringSheet.getRow(1).values = [
          'STT',
          'Mã NV',
          'Họ và tên',
          'Số điện thoại',
          'Chi nhánh',
          'Khu vực công tác',
          'Phòng ban',
          'Chức vụ',
          'Vị trí công việc',
          'Hình thức xe (Lái xe)',
          'Biển số xe',
          'Số Hợp đồng',
          'Loại Hợp đồng',
          'Ngày bắt đầu',
          'Ngày hết hạn HĐ',
          'Cảnh báo',
        ];
        styleHeaderRow(contractExpiringSheet.getRow(1));
        contractExpiring.forEach((c, idx) => {
          contractExpiringSheet.addRow([
            idx + 1,
            c.employeeCode ? String(c.employeeCode).trim().toUpperCase() : '',
            c.fullName ? String(c.fullName).trim().toUpperCase() : '',
            c.phone,
            c.branchName,
            c.workArea,
            c.departmentName,
            c.positionName,
            c.jobTitleName,
            c.vehicleCategory,
            c.licensePlate,
            c.contractNumber,
            c.contractTypeName,
            c.startDate,
            c.endDate,
            c.warningLabel,
          ]);
        });
        styleDataRows(contractExpiringSheet, 2, [1, 2, 4, 11, 14, 15], 10);
        contractExpiringSheet.columns = [
          { width: 6 },
          { width: 14 },
          { width: 26 },
          { width: 14 },
          { width: 18 },
          { width: 18 },
          { width: 25 },
          { width: 17 },
          { width: 22 },
          { width: 22 },
          { width: 15 },
          { width: 22 },
          { width: 24 },
          { width: 14 },
          { width: 16 },
          { width: 20 },
        ];
      }

      // --- BẢNG IV TRÊN SHEET TONG_HOP: TỒN KHO ĐỒNG PHỤC THEO SIZE ---
      addSectionTitle(`IV. THỐNG KÊ TỒN KHO ĐỒNG PHỤC THEO MẶT HÀNG & SIZE (TỔNG TỒN: ${totalUniformStock})`);
      const uniSummaryHeader = summarySheet.addRow([
        'STT',
        'Tên mặt hàng đồng phục',
        'Đơn vị tính',
        'Tổng tồn kho',
        'Chi tiết số lượng tồn theo từng Size',
      ]);
      summarySheet.mergeCells(`E${uniSummaryHeader.number}:K${uniSummaryHeader.number}`);
      styleHeaderRow(uniSummaryHeader, 11);

      uniformStockByItem.forEach((item, uIdx) => {
        const sizeDetailStr = item.sizes.map((s) => `Size ${s.size}: ${s.stock}`).join('  |  ');
        const r = summarySheet.addRow([uIdx + 1, item.itemName, item.unit, item.totalStock, sizeDetailStr]);
        summarySheet.mergeCells(`E${r.number}:K${r.number}`);
        r.height = 21;
        for (let c = 1; c <= 11; c++) {
          const cell = r.getCell(c);
          cell.font = {
            size: 9.5,
            name: 'Arial',
            ...(c === 2 || c === 4 ? { bold: true } : {}),
            ...(c === 4 && item.totalStock > 0 ? { color: { argb: 'FF1B5E20' } } : {}),
          };
          cell.alignment = {
            vertical: 'middle',
            horizontal: c === 1 || c === 3 || c === 4 ? 'center' : 'left',
            wrapText: true,
          };
          cell.border = thinBorder;
        }
      });

      // =========================================================================
      // SHEET 9: TÀI XẾ SẮP PHÁT ĐỒNG PHỤC MỚI TRONG KỲ (CHU KỲ 1 NĂM)
      // =========================================================================
      const uniformDueSheet = workbook.addWorksheet('8_Dong_Phuc_Den_Han', {
        views: [{ state: 'frozen', ySplit: 1 }],
      });
      uniformDueSheet.getRow(1).values = [
        'STT',
        'Mã NV',
        'Họ và tên',
        'Số điện thoại',
        'Chi nhánh',
        'Khu vực công tác',
        'Phòng ban',
        'Vị trí công việc',
        'Hình thức xe (Lái xe)',
        'Size áo gần nhất',
        'Đồng phục nhận lần trước',
        'Ngày nhận gần nhất',
        'Ngày đến hạn cấp mới (+1 năm)',
        'Trạng thái kỳ hạn',
      ];
      styleHeaderRow(uniformDueSheet.getRow(1));
      uniformDueDrivers.forEach((d, idx) => {
        uniformDueSheet.addRow([
          idx + 1,
          d.employeeCode ? String(d.employeeCode).trim().toUpperCase() : '',
          d.fullName ? String(d.fullName).trim().toUpperCase() : '',
          d.phone,
          d.branchName,
          d.workArea,
          d.departmentName,
          d.jobTitleName,
          d.vehicleCategory,
          d.primarySize,
          d.lastUniformItems,
          d.lastUniformDate,
          d.nextUniformDueDate,
          d.warningLabel,
        ]);
      });
      styleDataRows(uniformDueSheet, 2, [1, 2, 4, 10, 12, 13], 9);
      uniformDueSheet.columns = [
        { width: 6 },
        { width: 14 },
        { width: 26 },
        { width: 14 },
        { width: 18 },
        { width: 18 },
        { width: 22 },
        { width: 20 },
        { width: 22 },
        { width: 15 },
        { width: 34 },
        { width: 16 },
        { width: 20 },
        { width: 22 },
      ];

      const buffer = await workbook.xlsx.writeBuffer();
      const fileName = `Thong_Ke_Nhan_Su_Thang_${String(month).padStart(2, '0')}_${year}.xlsx`;

      return new NextResponse(buffer as BodyInit, {
        status: 200,
        headers: {
          'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          'Content-Disposition': `attachment; filename="${fileName}"`,
        },
      });
    }

    const lowStockItems = uniformItems
      .filter((u) => (u.currentStock ?? 0) < (u.minStock ?? 5))
      .map((u) => ({
        id: u.id,
        itemName: u.itemName,
        size: u.size || 'Freesize',
        unit: u.unit || 'Bộ',
        currentStock: u.currentStock ?? 0,
        minStock: u.minStock ?? 5,
        branchName: u.branchId ? branchMap.get(u.branchId) || '' : '',
      }));

    const noContractEmployees = isDirector
      ? []
      : employees.filter(
          (e) =>
            !['RESIGNED', 'TERMINATED', 'NGHỈ VIỆC'].includes(e.status) &&
            (e.status === 'NO_CONTRACT' || e.status === 'CHƯA CÓ HỢP ĐỒNG')
        );

    const vnParts = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Ho_Chi_Minh',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(new Date());
    const vnMap: Record<string, string> = {};
    for (const p of vnParts) {
      if (p.type !== 'literal') vnMap[p.type] = p.value;
    }
    const todayVNYMD = `${vnMap.year}-${vnMap.month}-${vnMap.day}`;

    let dueNotebookTasks: any[] = [];
    try {
      const rawTasks = await (prisma as any).hrNotebookTask.findMany({
        where: {
          ...(isAllCompanies ? {} : { companyId }),
          isCompleted: false,
          dueDate: { lte: todayVNYMD },
        },
        orderBy: [{ dueDate: 'asc' }, { createdAt: 'desc' }],
      });
      const filteredTasks = isAllCompanies
        ? rawTasks
        : await filterNotebookTasksByBranch(
            prisma,
            payload,
            companyId,
            rawTasks,
            rawBranchParam
          );
      dueNotebookTasks = filteredTasks.map((t: any) => ({
        id: t.id,
        title: t.title,
        description: t.description || '',
        dueDate: t.dueDate,
        dueDateFormatted: formatDateDMY(t.dueDate),
        priority: t.priority || 'NORMAL',
      }));
    } catch {}

    return {
      isDirector,
      companyName,
      activeBranchId: branchId,
      month,
      year,
      branches,
      summary: {
        workingCount: workingEmployees.length,
        officeCount: activeOfficeCount,
        driverCount: activeDriverCount,
        newHiresCount: newHires.length,
        resignedCount: resignedEmployees.length,
        netChangeCount: newHires.length - resignedEmployees.length,
        bhxhJoinedCount: bhxhJoined.length,
        bhxhStoppedCount: bhxhStopped.length,
        dlExpiringCount: dlExpiring.length,
        contractExpiringCount: contractExpiring.length,
        uniformDueCount: uniformDueDrivers.length,
        uniformOverdueCount: uniformOverdueDrivers.length,
        totalUniformStock,
        lowStockUniformsCount: lowStockItems.length,
        pendingTransfersCount: transferNotifications.length,
        noContractCount: noContractEmployees.length,
        dueNotebookTasksCount: dueNotebookTasks.length,
        pendingCandidatesCount: pendingCandidatesRaw.length,
      },
      analytics: {
        monthlyTrend: trendMonths,
        workforceBreakdowns,
        uniformStockByItem,
        uniformDemandBySize,
      },
      notifications: {
        dlExpiringCount: dlExpiring.length,
        contractExpiringCount: contractExpiring.length,
        uniformDueCount: uniformDueDrivers.length,
        lowStockUniformsCount: lowStockItems.length,
        lowStockItems: lowStockItems.slice(0, 5),
        pendingTransfersCount: transferNotifications.length,
        transferNotifications: transferNotifications.slice(0, 8),
        noContractCount: noContractEmployees.length,
        dueNotebookTasksCount: dueNotebookTasks.length,
        dueNotebookTasks: dueNotebookTasks.slice(0, 10),
        pendingCandidatesCount: pendingCandidatesRaw.length,
        pendingCandidates: pendingCandidatesRaw.slice(0, 6).map((c) => ({
          id: c.id,
          fullName: c.fullName,
          phone: c.phone,
          source: c.source,
          marketingNotes: c.marketingNotes,
          createdByName: c.createdByName,
          createdAt: c.createdAt,
          updatedAt: c.updatedAt,
          branchName: c.branch?.name ? `CN ${c.branch.name}` : c.company?.name || '',
          branchCode: c.branch?.code || c.company?.code || '',
        })),
      },
      lists: {
        workingEmployees,
        newHires,
        resignedEmployees,
        bhxhJoined,
        bhxhStopped,
        dlExpiring,
        contractExpiring,
        uniformDueDrivers,
        uniformOverdueDrivers,
      },
    };
    };

    if (isExportExcel) {
      return await runDashboard();
    }

    const statsCacheKey = JSON.stringify([
      'dashboard-stats',
      companyId,
      branchId || 'ALL',
      branchFilter || null,
      allowedBranchIds,
      isDirector,
      month,
      year,
    ]);
    const data = await getOrSetServerCache(statsCacheKey, 45000, runDashboard);

    const recentCutoff = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
    const userNotifWhere: any = {
      userId: payload.userId,
      ...(isAllCompanies ? {} : { companyId }),
      OR: [{ isRead: false }, { createdAt: { gte: recentCutoff } }],
    };

    const rawUserNotifs = isDirector
      ? []
      : await prisma.appNotification.findMany({
          where: userNotifWhere,
          orderBy: { createdAt: 'desc' },
          take: 12,
        });

    const unreadUserNotificationsCount = rawUserNotifs.filter((n) => !n.isRead).length;

    return NextResponse.json({
      ...data,
      notifications: {
        ...(data?.notifications || {}),
        userNotifications: rawUserNotifs,
        unreadUserNotificationsCount,
      },
    });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
