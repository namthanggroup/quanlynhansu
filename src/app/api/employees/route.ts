import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { verifyToken, getEffectiveBranchFilter, isSystemAdminAllScope, isDirectorRole } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { getOrSetServerCache, bumpServerCacheVersion } from '@/lib/server-cache';
import { Prisma } from '@prisma/client';
import { writeAuditLog } from '@/lib/audit-log';
import { formatPersonName } from '@/lib/date-format';
import { deriveBaseStaffGroup, normalizeStaffGroupToCode } from '@/lib/db-value-map';
import { syncExpiredContracts } from '@/lib/contract-expiry';

async function resolveCompanyId(payload: ReturnType<typeof verifyToken>) {
  if (!payload) return null;
  if (isSystemAdminAllScope(payload)) return 'ALL';
  if (payload.activeCompanyId) return payload.activeCompanyId;
  if (!payload.isSystemAdmin) return null;

  const firstCompany = await prisma.company.findFirst({ orderBy: { createdAt: 'asc' } });
  return firstCompany?.id || null;
}

async function getNextEmployeeCode(db: any, branchId: string, staffGroup: string = 'DRIVER') {
  const branch = await db.branch.findUnique({
    where: { id: branchId },
    select: { id: true, code: true, companyId: true, status: true },
  });

  if (!branch || (branch.status !== 'ACTIVE' && branch.status !== 'HOẠT ĐỘNG')) {
    throw new Error('Chi nhánh không tồn tại hoặc không còn hoạt động');
  }

  const companyId = branch.companyId;
  const prefix = branch.code.trim().toUpperCase();
  const isOffice =
    staffGroup === 'OFFICE' ||
    String(staffGroup || '').trim().toUpperCase() === 'VĂN PHÒNG';
  const groupPrefix = isOffice ? `${prefix}A` : `${prefix}B`;

  const groupPrefixRegex = new RegExp(`^${groupPrefix}(\\d+)$`, 'i');
  const legacyPrefixRegex = new RegExp(`^${prefix}(\\d+)$`, 'i');

  // Lấy toàn bộ mã nhân viên thuộc chi nhánh (cả mã cũ lẫn mã A/B mới) và toàn bộ mã A/B trong công ty để tránh trùng
  const [branchEmployees, companyGroupCodes] = await Promise.all([
    db.employee.findMany({
      where: { branchId: branch.id },
      select: { employeeCode: true, staffGroup: true },
    }),
    db.employee.findMany({
      where: { companyId, employeeCode: { startsWith: groupPrefix } },
      select: { employeeCode: true },
    }),
  ]);

  const existingCodeSet = new Set<string>(
    companyGroupCodes.map((e: { employeeCode: string }) => String(e.employeeCode || '').trim().toUpperCase())
  );

  let maxNum = 0;
  let detectedPadLen = 0;

  for (const emp of branchEmployees) {
    const rawCode = String(emp.employeeCode || '').trim().toUpperCase();
    existingCodeSet.add(rawCode);

    const empGroupUpper = String(emp.staffGroup || '').trim().toUpperCase();
    const empIsOffice = empGroupUpper === 'OFFICE' || empGroupUpper === 'VĂN PHÒNG';

    // 1. Khớp mã chuẩn mới <MãCN>A / <MãCN>B (VD: VLA9043, PQB3130, PQA241)
    const mGroup = rawCode.match(groupPrefixRegex);
    if (mGroup) {
      const numStr = mGroup[1];
      const num = Number.parseInt(numStr, 10);
      if (!Number.isFinite(num)) continue;

      if (!isOffice) {
        if (numStr.length > 4 || num >= 9000) continue;
      } else if (prefix === 'RG') {
        if (num >= 1000) continue;
      }

      if (num > maxNum) {
        maxNum = num;
        detectedPadLen = numStr.length;
      }
      continue;
    }

    // 2. Khớp mã cũ <MãCN><Số> của cùng khối nhân sự (VD: VL9042 -> VLA9043, VL0598 -> VLB0599, ST0398 -> STB0399, RG4171 -> RGB4172)
    if (empIsOffice !== isOffice) continue;

    const mLegacy = rawCode.match(legacyPrefixRegex);
    if (mLegacy) {
      const numStr = mLegacy[1];
      const num = Number.parseInt(numStr, 10);
      if (!Number.isFinite(num)) continue;

      if (!isOffice) {
        // Đối với Lái xe mã cũ: bỏ qua các mã gõ dư 5 chữ số (VD: HG01480) hoặc mã đầu 9xxx của Văn phòng chuyển sang
        if (numStr.length > 4 || num >= 9000) continue;
      } else if (prefix === 'RG') {
        // Tại Rạch Giá mã cũ: Văn phòng đánh dãy 0xxx (RG0001..RG0385), dãy 1xxx là xe Bus
        if (num >= 1000) continue;
      }

      if (num > maxNum) {
        maxNum = num;
        detectedPadLen = numStr.length;
      }
    }
  }

  // Mặc định pad 4 chữ số; riêng PQA đang dùng 3 chữ số (PQA241 -> PQA242) thì giữ 3 chữ số
  const padLen = detectedPadLen > 0 ? Math.max(detectedPadLen, prefix === 'PQ' && isOffice ? 3 : 4) : 4;

  let nextSeq = maxNum + 1;
  let candidate = `${groupPrefix}${String(nextSeq).padStart(padLen, '0')}`;
  while (existingCodeSet.has(candidate)) {
    nextSeq++;
    candidate = `${groupPrefix}${String(nextSeq).padStart(padLen, '0')}`;
  }

  return {
    employeeCode: candidate,
    companyId,
  };
}

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const search = searchParams.get('search');
    const departmentId = searchParams.get('departmentId');
    const status = searchParams.get('status');
    const nextCodeOnly = searchParams.get('nextCode') === 'true';
    const checkCccd = searchParams.get('checkCccd')?.trim() || '';
    const excludeId = searchParams.get('excludeId')?.trim() || '';
    const targetStaffGroupParam = searchParams.get('targetStaffGroup')?.trim() || '';
    const targetStaffSubGroupParam = searchParams.get('targetStaffSubGroup')?.trim() || '';
    const branchId = searchParams.get('branchId');
    const staffGroup = searchParams.get('staffGroup') || 'DRIVER';
    const staffSubGroupParam = searchParams.get('staffSubGroup');
    const staffGroupFilter = searchParams.get('staffGroupFilter');
    const workAreaFilter = searchParams.get('workArea')?.trim() || '';
    const hasActiveContractOnly = searchParams.get('hasActiveContract') === 'true';
    const onlyResigned = searchParams.get('onlyResigned') === 'true';
    const compact = searchParams.get('compact') === 'true';
    const paginated = searchParams.get('paginated') === 'true';
    const page = Math.max(1, Number.parseInt(searchParams.get('page') || '1', 10) || 1);
    const pageSize = Math.min(200, Math.max(10, Number.parseInt(searchParams.get('pageSize') || '50', 10) || 50));
    const sortBy = (searchParams.get('sortBy') || 'employeeCode').trim();
    const sortDir: 'asc' | 'desc' = searchParams.get('sortDir') === 'asc' ? 'asc' : 'desc';
    const resignationTypeFilter = (searchParams.get('resignationType') || 'ALL').trim().toUpperCase();

    const cookieStore = await cookies();
    const token = cookieStore.get('token')?.value;
    const payload = token ? verifyToken(token) : null;

    if (!payload) {
      return NextResponse.json({ error: 'Phiên đăng nhập đã hết hạn' }, { status: 401 });
    }

    await syncExpiredContracts();

    if (checkCccd) {
      if (checkCccd.length < 6) {
        return NextResponse.json({ cccdNumber: checkCccd, hasActiveBlocking: false, matches: [] });
      }
      const isDirector = isDirectorRole(payload);
      const matchedEmployees = await prisma.employee.findMany({
        where: {
          cccdNumber: checkCccd,
          ...(excludeId ? { id: { not: excludeId } } : {}),
        },
        include: {
          company: { select: { id: true, code: true, name: true } },
          branch: { select: { id: true, code: true, name: true } },
          contracts: {
            orderBy: [{ startDate: 'asc' }, { createdAt: 'asc' }],
          },
          histories: {
            orderBy: [{ effectiveDate: 'asc' }, { createdAt: 'asc' }],
          },
        },
        orderBy: { createdAt: 'desc' },
      });

      if (matchedEmployees.length === 0) {
        return NextResponse.json({ cccdNumber: checkCccd, hasActiveBlocking: false, matches: [] });
      }

      const catIds = Array.from(
        new Set(
          matchedEmployees
            .flatMap((e) => [
              e.departmentId,
              e.positionId,
              e.jobTitleId,
              ...e.contracts.map((c) => c.typeId),
              ...e.histories.flatMap((h) => [
                h.oldDeptId,
                h.newDeptId,
                h.oldPositionId,
                h.newPositionId,
                h.oldJobTitleId,
                h.newJobTitleId,
              ]),
            ])
            .filter((id): id is string => Boolean(id))
        )
      );
      const cats = catIds.length
        ? await prisma.catalog.findMany({ where: { id: { in: catIds } }, select: { id: true, name: true } })
        : [];
      const catMap = new Map(cats.map((c) => [c.id, c.name]));

      const nonBlockingStatuses = new Set([
        'RESIGNED',
        'TERMINATED',
        'NGHỈ VIỆC',
        'DEBT_CHECKING',
        'DEBT_CLEARED',
        'PENDING_DEBT',
        'ĐANG XÁC NHẬN CÔNG NỢ',
        'HOÀN THÀNH XÁC NHẬN CÔNG NỢ',
      ]);

      const targetBaseGroup =
        targetStaffGroupParam || targetStaffSubGroupParam
          ? deriveBaseStaffGroup(targetStaffSubGroupParam || null, targetStaffGroupParam || 'DRIVER')
          : null;

      const matches = matchedEmployees.map((emp) => {
        const statusUpper = String(emp.status || '').trim().toUpperCase();
        const empBaseGroup = normalizeStaffGroupToCode(emp.staffGroup, emp.employeeCode);
        const isWorkingNow = !nonBlockingStatuses.has(statusUpper);
        const isConcurrentOtherGroup =
          isWorkingNow && Boolean(targetBaseGroup) && empBaseGroup !== targetBaseGroup;
        const isBlocking = isWorkingNow && !isConcurrentOtherGroup;
        const offboardingHistories = emp.histories.filter((h) => h.type === 'OFFBOARDING');
        const latestOffboarding = offboardingHistories[offboardingHistories.length - 1] || null;
        const debtHistories = emp.histories.filter((h) => h.type === 'DEBT_CHECKING' || h.type === 'DEBT_CLEARED');
        const latestDebt = debtHistories[debtHistories.length - 1] || null;

        const isTerminated =
          statusUpper === 'TERMINATED' ||
          emp.resignationType === 'TERMINATED' ||
          String(latestOffboarding?.notes || '').toLowerCase().startsWith('sa thải');
        const isResigned = ['RESIGNED', 'TERMINATED', 'NGHỈ VIỆC'].includes(statusUpper);
        const isDebtStatus = [
          'DEBT_CHECKING',
          'DEBT_CLEARED',
          'PENDING_DEBT',
          'ĐANG XÁC NHẬN CÔNG NỢ',
          'HOÀN THÀNH XÁC NHẬN CÔNG NỢ',
        ].includes(statusUpper);

        const rawOffboardingNote = latestOffboarding?.notes
          ? String(latestOffboarding.notes).replace(/^(Nghỉ việc|Sa thải)\s*:\s*/i, '').trim()
          : '';
        const resignationReason =
          (emp.resignationReason && emp.resignationReason.trim()) ||
          rawOffboardingNote ||
          (isResigned ? 'Chưa ghi nhận lý do chi tiết' : '');

        const earliestContract = emp.contracts[0] || null;
        const effectiveJoinDate = earliestContract?.startDate || earliestContract?.signDate || emp.joinDate || '';

        return {
          id: emp.id,
          employeeCode: emp.employeeCode,
          fullName: emp.fullName,
          phone: emp.phone || '',
          email: emp.email || '',
          dob: emp.dob || '',
          gender: emp.gender || '',
          ethnicity: emp.ethnicity || '',
          religion: emp.religion || '',
          nationality: emp.nationality || '',
          maritalStatus: emp.maritalStatus || '',
          addressPermanent: emp.addressPermanent || '',
          addressCurrent: emp.addressCurrent || '',
          cccdDate: emp.cccdDate || '',
          cccdPlace: emp.cccdPlace || '',
          cccdExpiry: emp.cccdExpiry || '',
          driverLicenseNumber: emp.driverLicenseNumber || '',
          driverLicenseClass: emp.driverLicenseClass || '',
          driverLicenseDate: emp.driverLicenseDate || '',
          driverLicenseExpiry: emp.driverLicenseExpiry || '',
          driverLicensePlace: emp.driverLicensePlace || '',
          educationLevel: emp.educationLevel || '',
          trainingLevel: emp.trainingLevel || '',
          trainingPlace: emp.trainingPlace || '',
          graduationYear: emp.graduationYear ?? null,
          graduationType: emp.graduationType || '',
          staffGroup: empBaseGroup || 'DRIVER',
          staffSubGroup: emp.staffSubGroup || '',
          workArea: emp.workArea || '',
          companyName: emp.company?.name || '',
          companyCode: emp.company?.code || '',
          branchName: emp.branch?.name || '',
          branchCode: emp.branch?.code || '',
          departmentName: emp.departmentId ? catMap.get(emp.departmentId) || '' : '',
          positionName: emp.positionId ? catMap.get(emp.positionId) || '' : '',
          jobTitleName: emp.jobTitleId ? catMap.get(emp.jobTitleId) || '' : '',
          joinDate: effectiveJoinDate,
          onboardingDate: emp.joinDate || '',
          status: emp.status,
          isBlocking,
          isConcurrentOtherGroup,
          isResigned,
          isTerminated,
          isDebtStatus,
          resignationCategoryLabel: isTerminated
            ? 'Bị sa thải / Chấm dứt HĐ'
            : isResigned
            ? 'Đã nghỉ việc'
            : statusUpper === 'DEBT_CLEARED' || statusUpper === 'HOÀN THÀNH XÁC NHẬN CÔNG NỢ'
            ? 'Hoàn thành xác nhận công nợ (Chờ nghỉ việc)'
            : isDebtStatus
            ? 'Đang xác nhận công nợ'
            : 'Đang làm việc',
          resignationDate: emp.resignationDate || latestOffboarding?.effectiveDate || '',
          resignationReason,
          debtNotes: latestDebt?.notes || '',
          contracts: isDirector
            ? []
            : emp.contracts.map((c) => ({
                id: c.id,
                contractNumber: c.contractNumber,
                contractType: c.typeId ? catMap.get(c.typeId) || c.contractType : c.contractType,
                startDate: c.startDate || '',
                endDate: c.endDate || '',
                status: c.status,
              })),
          histories: emp.histories.map((h) => ({
            id: h.id,
            effectiveDate: h.effectiveDate || '',
            type: h.type,
            oldDeptName: h.oldDeptId ? catMap.get(h.oldDeptId) || '' : '',
            newDeptName: h.newDeptId ? catMap.get(h.newDeptId) || '' : '',
            oldPositionName: h.oldPositionId ? catMap.get(h.oldPositionId) || '' : '',
            newPositionName: h.newPositionId ? catMap.get(h.newPositionId) || '' : '',
            oldJobTitleName: h.oldJobTitleId ? catMap.get(h.oldJobTitleId) || '' : '',
            newJobTitleName: h.newJobTitleId ? catMap.get(h.newJobTitleId) || '' : '',
            notes: h.notes || '',
          })),
        };
      });

      return NextResponse.json({
        cccdNumber: checkCccd,
        hasActiveBlocking: matches.some((m) => m.isBlocking),
        hasConcurrentOtherGroup: matches.some((m) => m.isConcurrentOtherGroup),
        matches,
      });
    }

    const companyId = await resolveCompanyId(payload);
    if (!companyId) {
      return NextResponse.json({ error: 'Vui lòng tạo hoặc chọn công ty trước' }, { status: 400 });
    }

    if (nextCodeOnly) {
      if (!branchId) return NextResponse.json({ error: 'Vui lòng chọn chi nhánh trước' }, { status: 400 });
      const effectiveBaseGroup = deriveBaseStaffGroup(staffSubGroupParam, staffGroup);
      const { employeeCode } = await getNextEmployeeCode(prisma, branchId, effectiveBaseGroup);
      return NextResponse.json({ employeeCode });
    }

    const isAllCompanies = companyId === 'ALL';
    const branchFilter = await getEffectiveBranchFilter(prisma, payload, companyId, branchId);
    const isDirector = isDirectorRole(payload);

    // Chế độ compact siêu nhẹ cho dropdown chọn nhân viên (Tạo hợp đồng, Cấp phát đồng phục...)
    if (compact) {
      const compactKey = JSON.stringify(['employees-compact', companyId, branchFilter || null, isDirector]);
      const compactRows = await getOrSetServerCache(compactKey, 60000, async () => {
        const compactWhere: any = isAllCompanies ? {} : { companyId };
        if (branchFilter) compactWhere.branchId = branchFilter;
        const [emps, catalogs] = await Promise.all([
          prisma.employee.findMany({
            where: compactWhere,
            select: {
              id: true,
              companyId: true,
              branchId: true,
              departmentId: true,
              positionId: true,
              jobTitleId: true,
              employeeCode: true,
              fullName: true,
              staffGroup: true,
              staffSubGroup: true,
              workArea: true,
              status: true,
            },
            orderBy: { employeeCode: 'desc' },
          }),
          prisma.catalog.findMany({
            where: isAllCompanies ? {} : { OR: [{ companyId: null }, { companyId }] },
            select: { id: true, name: true, companyId: true },
          }),
        ]);
        const catMap = new Map(
          catalogs
            .sort((a, b) => Number(a.companyId !== null) - Number(b.companyId !== null))
            .map((c) => [c.id, c.name])
        );
        return emps.map((e) => ({
          ...e,
          departmentName: e.departmentId ? catMap.get(e.departmentId) || '' : '',
          positionName: e.positionId ? catMap.get(e.positionId) || '' : '',
          jobTitleName: e.jobTitleId ? catMap.get(e.jobTitleId) || '' : '',
        }));
      });
      return NextResponse.json(compactRows);
    }

    const buildBaseWhere = () => {
      const where: any = isAllCompanies ? {} : { companyId };
      if (departmentId) where.departmentId = departmentId;
      if (staffGroupFilter) {
        const cleanFilter = staffGroupFilter.trim();
        if (cleanFilter === 'DRIVER' || cleanFilter === 'OFFICE') {
          where.staffGroup = cleanFilter;
        } else {
          where.staffSubGroup = cleanFilter;
        }
      }
      if (workAreaFilter) where.workArea = workAreaFilter;
      if (branchFilter && !nextCodeOnly) where.branchId = branchFilter;
      if (status) where.status = status;

      if (onlyResigned && !status) {
        where.status = { in: ['RESIGNED', 'TERMINATED', 'NGHỈ VIỆC'] };
      }

      if (hasActiveContractOnly) {
        where.status = { notIn: ['NO_CONTRACT', 'RESIGNED', 'TERMINATED'] };
        where.contracts = {
          some: {
            status: 'ACTIVE',
          },
        };
      }

      if (search && search.trim()) {
        const s = search.trim();
        where.OR = [
          { fullName: { contains: s } },
          { employeeCode: { contains: s } },
          { phone: { contains: s } },
          { email: { contains: s } },
          { cccdNumber: { contains: s } },
          { workArea: { contains: s } },
          { staffSubGroup: { contains: s } },
        ];
      }
      return where;
    };

    // Chế độ phân trang & sắp xếp phía Server (chỉ kéo đúng 50 dòng/trang + HĐ của đúng 50 NV này)
    if (paginated) {
      const pageCacheKey = JSON.stringify([
        'employees-page',
        companyId,
        branchFilter || null,
        isDirector,
        (search || '').trim().toLowerCase(),
        departmentId || '',
        staffGroupFilter || '',
        workAreaFilter || '',
        status || '',
        onlyResigned,
        resignationTypeFilter,
        hasActiveContractOnly,
        page,
        pageSize,
        sortBy,
        sortDir,
      ]);

      const pageResult = await getOrSetServerCache(pageCacheKey, 60000, async () => {
        const baseWhere = buildBaseWhere();

        const voluntaryCondition = {
          OR: [
            { resignationType: 'RESIGNED' },
            {
              status: 'RESIGNED',
              OR: [{ resignationType: null }, { resignationType: { not: 'TERMINATED' } }],
            },
          ],
        };
        const terminatedCondition = {
          OR: [{ resignationType: 'TERMINATED' }, { status: 'TERMINATED' }],
        };

        const effectiveWhere: any =
          onlyResigned && resignationTypeFilter === 'RESIGNED'
            ? { AND: [baseWhere, voluntaryCondition] }
            : onlyResigned && resignationTypeFilter === 'TERMINATED'
            ? { AND: [baseWhere, terminatedCondition] }
            : baseWhere;

        const employeeSelect = onlyResigned
          ? {
              id: true,
              companyId: true,
              employeeCode: true,
              fullName: true,
              dob: true,
              gender: true,
              phone: true,
              email: true,
              addressPermanent: true,
              cccdNumber: true,
              cccdDate: true,
              cccdPlace: true,
              cccdExpiry: true,
              driverLicenseNumber: true,
              driverLicenseClass: true,
              driverLicenseExpiry: true,
              educationLevel: true,
              trainingLevel: true,
              staffGroup: true,
              staffSubGroup: true,
              branchId: true,
              departmentId: true,
              positionId: true,
              jobTitleId: true,
              workArea: true,
              joinDate: true,
              status: true,
              resignationDate: true,
              resignationType: true,
              resignationReason: true,
            }
          : {
              id: true,
              companyId: true,
              employeeCode: true,
              fullName: true,
              phone: true,
              email: true,
              cccdNumber: true,
              driverLicenseExpiry: true,
              staffGroup: true,
              staffSubGroup: true,
              branchId: true,
              departmentId: true,
              positionId: true,
              jobTitleId: true,
              workArea: true,
              joinDate: true,
              status: true,
              resignationDate: true,
              resignationType: true,
            };

        const DIRECT_DB_SORT_MAP: Record<string, string> = {
          employeeCode: 'employeeCode',
          fullName: 'fullName',
          staffGroup: 'staffGroup',
          staffSubGroup: 'staffSubGroup',
          workArea: 'workArea',
          phone: 'phone',
          cccdNumber: 'cccdNumber',
          driverLicenseExpiry: 'driverLicenseExpiry',
          status: 'status',
          joinDate: 'joinDate',
          resignationDate: 'resignationDate',
          resignationType: 'resignationType',
          resignationReason: 'resignationReason',
        };

        const directDbField = DIRECT_DB_SORT_MAP[sortBy];
        const skip = (page - 1) * pageSize;
        const currentMonthPrefix = new Date().toISOString().slice(0, 7);

        const [companiesList, catalogs, branches, statsTuple] = await Promise.all([
          onlyResigned
            ? prisma.company.findMany({ where: isAllCompanies ? {} : { id: companyId } })
            : Promise.resolve([]),
          prisma.catalog.findMany({
            where: isAllCompanies ? {} : { OR: [{ companyId: null }, { companyId }] },
            select: { id: true, name: true, companyId: true },
          }),
          prisma.branch.findMany({
            where: isAllCompanies ? {} : { companyId },
            select: {
              id: true,
              name: true,
              code: true,
              ...(onlyResigned
                ? {
                    representativeName: true,
                    representativeTitle: true,
                    authorizedSignerName: true,
                    authorizedSignerTitle: true,
                  }
                : {}),
            },
          }),
          onlyResigned
            ? Promise.all([
                prisma.employee.count({ where: baseWhere }),
                prisma.employee.count({ where: { AND: [baseWhere, voluntaryCondition] } }),
                prisma.employee.count({ where: { AND: [baseWhere, terminatedCondition] } }),
                prisma.employee.count({
                  where: { AND: [baseWhere, { resignationDate: { startsWith: currentMonthPrefix } }] },
                }),
              ])
            : Promise.resolve(null),
        ]);

        const companyMap = new Map(companiesList.map((c: any) => [c.id, c]));
        const branchMap = new Map(branches.map((branch: any) => [branch.id, branch.name]));
        const branchObjMap = new Map(branches.map((branch: any) => [branch.id, branch]));
        const catMap = new Map(
          catalogs
            .sort((a, b) => Number(a.companyId !== null) - Number(b.companyId !== null))
            .map((catalog) => [catalog.id, catalog.name])
        );

        let total = 0;
        let pageEmployees: any[] = [];

        if (directDbField) {
          const [cnt, rows] = await Promise.all([
            prisma.employee.count({ where: effectiveWhere }),
            prisma.employee.findMany({
              where: effectiveWhere,
              select: employeeSelect,
              orderBy:
                directDbField === 'employeeCode'
                  ? [{ employeeCode: sortDir }]
                  : [{ [directDbField]: sortDir }, { employeeCode: 'desc' }],
              skip,
              take: pageSize,
            }),
          ]);
          total = cnt;
          pageEmployees = rows;
        } else {
          // Sort theo tên phòng ban / chức vụ / chi nhánh: kéo siêu nhẹ 4 ID cột để sort bằng Collator rồi mới lấy 50 dòng chi tiết
          const lightRows = await prisma.employee.findMany({
            where: effectiveWhere,
            select: {
              id: true,
              departmentId: true,
              positionId: true,
              jobTitleId: true,
              branchId: true,
              employeeCode: true,
            },
          });
          total = lightRows.length;
          const collator = new Intl.Collator('vi', { numeric: true, sensitivity: 'base' });
          const getSortVal = (r: any) => {
            if (sortBy === 'departmentName') return r.departmentId ? catMap.get(r.departmentId) || '' : '';
            if (sortBy === 'positionName') return r.positionId ? catMap.get(r.positionId) || '' : '';
            if (sortBy === 'jobTitleName') return r.jobTitleId ? catMap.get(r.jobTitleId) || '' : '';
            if (sortBy === 'branchName') return r.branchId ? branchMap.get(r.branchId) || '' : '';
            return r.employeeCode || '';
          };
          lightRows.sort((a, b) => {
            const cmp = collator.compare(getSortVal(a), getSortVal(b));
            return sortDir === 'asc' ? cmp : -cmp;
          });
          const slicedIds = lightRows.slice(skip, skip + pageSize).map((r) => r.id);
          if (slicedIds.length > 0) {
            const fetched = await prisma.employee.findMany({
              where: { id: { in: slicedIds } },
              select: employeeSelect,
            });
            const byId = new Map(fetched.map((e: any) => [e.id, e]));
            pageEmployees = slicedIds.map((id) => byId.get(id)).filter(Boolean);
          }
        }

        const pageEmpIds = pageEmployees.map((e) => e.id);
        const [contracts, histories, socialInsurances] =
          pageEmpIds.length > 0
            ? await Promise.all([
                prisma.contract.findMany({
                  where: { employeeId: { in: pageEmpIds } },
                  select: {
                    id: true,
                    employeeId: true,
                    contractNumber: true,
                    signDate: true,
                    status: true,
                    startDate: true,
                    endDate: true,
                    ...(onlyResigned ? { baseSalary: true, allowance: true } : {}),
                    typeId: true,
                    contractType: true,
                    vehicleCategory: true,
                    licensePlate: true,
                  },
                  orderBy: { startDate: 'desc' },
                }),
                onlyResigned
                  ? prisma.employmentHistory.findMany({
                      where: { employeeId: { in: pageEmpIds } },
                      orderBy: { effectiveDate: 'desc' },
                    })
                  : Promise.resolve([]),
                onlyResigned
                  ? prisma.socialInsurance.findMany({
                      where: { employeeId: { in: pageEmpIds } },
                    })
                  : Promise.resolve([]),
              ])
            : [[], [], []];

        const contractsByEmp = new Map<string, any[]>();
        for (const c of contracts) {
          const list = contractsByEmp.get(c.employeeId) || [];
          list.push(c);
          contractsByEmp.set(c.employeeId, list);
        }
        const historiesByEmp = new Map<string, any[]>();
        for (const h of histories) {
          const list = historiesByEmp.get(h.employeeId) || [];
          list.push(h);
          historiesByEmp.set(h.employeeId, list);
        }
        const siByEmp = new Map(socialInsurances.map((si) => [si.employeeId, si]));

        const nonWorkingStatuses = ['RESIGNED', 'TERMINATED', 'NGHỈ VIỆC', 'DEBT_CHECKING', 'DEBT_CLEARED'];
        const items = pageEmployees.map((emp: any) => {
          const empContracts = contractsByEmp.get(emp.id) || [];
          let firstContractDate: string | null = null;
          for (let i = 0; i < empContracts.length; i++) {
            const d = empContracts[i].startDate || empContracts[i].signDate || '';
            if (d && (!firstContractDate || d < firstContractDate)) {
              firstContractDate = d;
            }
          }
          const maskedStatus =
            isDirector && !nonWorkingStatuses.includes(emp.status) ? 'WORKING' : emp.status;

          let currentContractTypeName: string | null = null;
          if (!isDirector && empContracts.length > 0) {
            for (let i = 0; i < empContracts.length; i++) {
              const c = empContracts[i];
              if (c.status === 'ACTIVE') {
                currentContractTypeName = c.typeId ? catMap.get(c.typeId) || c.contractType : c.contractType;
                break;
              }
            }
          }

          return {
            ...emp,
            status: maskedStatus,
            joinDate: firstContractDate || emp.joinDate,
            firstContractDate,
            onboardingDate: emp.joinDate,
            ...(onlyResigned
              ? {
                  company: companyMap.get(emp.companyId) || null,
                  branch: emp.branchId ? branchObjMap.get(emp.branchId) || null : null,
                  contracts: isDirector ? [] : empContracts,
                  histories: historiesByEmp.get(emp.id) || [],
                  socialInsurance: siByEmp.get(emp.id) || null,
                }
              : {}),
            departmentName: emp.departmentId ? catMap.get(emp.departmentId) || '' : '',
            positionName: emp.positionId ? catMap.get(emp.positionId) || '' : '',
            jobTitleName: emp.jobTitleId ? catMap.get(emp.jobTitleId) || '' : '',
            branchName: emp.branchId ? branchMap.get(emp.branchId) || '' : '',
            currentContractTypeName,
          };
        });

        return {
          items,
          total,
          page,
          pageSize,
          totalPages: Math.max(1, Math.ceil(total / pageSize)),
          ...(statsTuple
            ? {
                stats: {
                  total: statsTuple[0],
                  voluntary: statsTuple[1],
                  terminated: statsTuple[2],
                  thisMonth: statsTuple[3],
                },
              }
            : {}),
        };
      });

      return NextResponse.json(pageResult);
    }

    const cacheKey = JSON.stringify([
      'employees',
      companyId,
      branchFilter || null,
      isDirector,
      (search || '').trim().toLowerCase(),
      departmentId || '',
      staffGroupFilter || '',
      workAreaFilter || '',
      status || '',
      onlyResigned,
      hasActiveContractOnly,
    ]);

    const formatted = await getOrSetServerCache(cacheKey, 60000, async () => {
      const where = buildBaseWhere();

      const employeeSelect = onlyResigned
        ? {
            id: true,
            companyId: true,
            employeeCode: true,
            fullName: true,
            dob: true,
            gender: true,
            phone: true,
            email: true,
            addressPermanent: true,
            cccdNumber: true,
            cccdDate: true,
            cccdPlace: true,
            cccdExpiry: true,
            driverLicenseNumber: true,
            driverLicenseClass: true,
            driverLicenseExpiry: true,
            educationLevel: true,
            trainingLevel: true,
            staffGroup: true,
            staffSubGroup: true,
            branchId: true,
            departmentId: true,
            positionId: true,
            jobTitleId: true,
            workArea: true,
            joinDate: true,
            status: true,
            resignationDate: true,
            resignationType: true,
            resignationReason: true,
          }
        : {
            id: true,
            companyId: true,
            employeeCode: true,
            fullName: true,
            phone: true,
            email: true,
            cccdNumber: true,
            driverLicenseExpiry: true,
            staffGroup: true,
            staffSubGroup: true,
            branchId: true,
            departmentId: true,
            positionId: true,
            jobTitleId: true,
            workArea: true,
            joinDate: true,
            status: true,
            resignationDate: true,
            resignationType: true,
          };

      const [employees, companiesList, catalogs, branches] = await Promise.all([
        prisma.employee.findMany({
          where,
          select: employeeSelect,
          orderBy: { employeeCode: 'desc' },
        }),
        onlyResigned
          ? prisma.company.findMany({ where: isAllCompanies ? {} : { id: companyId } })
          : Promise.resolve([]),
        prisma.catalog.findMany({
          where: isAllCompanies
            ? {}
            : {
                OR: [{ companyId: null }, { companyId }],
              },
          select: { id: true, name: true, companyId: true },
        }),
        prisma.branch.findMany({
          where: isAllCompanies ? {} : { companyId },
          select: {
            id: true,
            name: true,
            code: true,
            representativeName: true,
            representativeTitle: true,
            authorizedSignerName: true,
            authorizedSignerTitle: true,
          },
        }),
      ]);

      const empIds = employees.map((e) => e.id);
      const narrowByIds = empIds.length > 0 && empIds.length <= 500;
      const relatedWhere =
        empIds.length === 0
          ? null
          : narrowByIds
          ? { employeeId: { in: empIds } }
          : isAllCompanies
          ? {}
          : { companyId };

      const [contracts, histories, socialInsurances] = relatedWhere
        ? await Promise.all([
            prisma.contract.findMany({
              where: relatedWhere,
              select: {
                id: true,
                employeeId: true,
                contractNumber: true,
                signDate: true,
                status: true,
                startDate: true,
                endDate: true,
                ...(onlyResigned ? { baseSalary: true, allowance: true } : {}),
                typeId: true,
                contractType: true,
                vehicleCategory: true,
                licensePlate: true,
              },
              orderBy: { startDate: 'desc' },
            }),
            onlyResigned
              ? prisma.employmentHistory.findMany({
                  where: relatedWhere,
                  orderBy: { effectiveDate: 'desc' },
                })
              : Promise.resolve([]),
            onlyResigned
              ? prisma.socialInsurance.findMany({
                  where: relatedWhere,
                })
              : Promise.resolve([]),
          ])
        : [[], [], []];

      const companyMap = new Map(companiesList.map((c: any) => [c.id, c]));
      const branchMap = new Map(branches.map((branch) => [branch.id, branch.name]));
      const branchObjMap = new Map(branches.map((branch) => [branch.id, branch]));
      const catMap = new Map(
        catalogs
          .sort((a, b) => Number(a.companyId !== null) - Number(b.companyId !== null))
          .map((catalog) => [catalog.id, catalog.name])
      );

      const contractsByEmp = new Map<string, any[]>();
      for (const c of contracts) {
        const list = contractsByEmp.get(c.employeeId) || [];
        list.push(c);
        contractsByEmp.set(c.employeeId, list);
      }

      const historiesByEmp = new Map<string, any[]>();
      for (const h of histories) {
        const list = historiesByEmp.get(h.employeeId) || [];
        list.push(h);
        historiesByEmp.set(h.employeeId, list);
      }

      const siByEmp = new Map(socialInsurances.map((si) => [si.employeeId, si]));

      const rows = employees.map((emp: any) => {
        const empContracts = contractsByEmp.get(emp.id) || [];
        let firstContractDate: string | null = null;
        for (let i = 0; i < empContracts.length; i++) {
          const d = empContracts[i].startDate || empContracts[i].signDate || '';
          if (d && (!firstContractDate || d < firstContractDate)) {
            firstContractDate = d;
          }
        }
        const nonWorkingStatuses = ['RESIGNED', 'TERMINATED', 'NGHỈ VIỆC', 'DEBT_CHECKING', 'DEBT_CLEARED'];
        const maskedStatus =
          isDirector && !nonWorkingStatuses.includes(emp.status) ? 'WORKING' : emp.status;

        let currentContractTypeName: string | null = null;
        if (!isDirector && empContracts.length > 0) {
          // empContracts đã được sắp xếp theo startDate giảm dần từ SQL
          for (let i = 0; i < empContracts.length; i++) {
            const c = empContracts[i];
            if (c.status === 'ACTIVE') {
              currentContractTypeName = c.typeId ? catMap.get(c.typeId) || c.contractType : c.contractType;
              break;
            }
          }
        }

        return {
          ...emp,
          status: maskedStatus,
          joinDate: firstContractDate || emp.joinDate,
          firstContractDate,
          onboardingDate: emp.joinDate,
          ...(onlyResigned ? { company: companyMap.get(emp.companyId) || null } : {}),
          branch: emp.branchId ? branchObjMap.get(emp.branchId) || null : null,
          contracts: isDirector ? [] : onlyResigned ? empContracts : empContracts.slice(0, 2),
          histories: onlyResigned ? historiesByEmp.get(emp.id) || [] : [],
          socialInsurance: onlyResigned ? siByEmp.get(emp.id) || null : null,
          departmentName: emp.departmentId ? catMap.get(emp.departmentId) : '',
          positionName: emp.positionId ? catMap.get(emp.positionId) : '',
          jobTitleName: emp.jobTitleId ? catMap.get(emp.jobTitleId) : '',
          branchName: emp.branchId ? branchMap.get(emp.branchId) || '' : '',
          currentContractTypeName,
        };
      });

      const collator = new Intl.Collator('vi', { numeric: true, sensitivity: 'base' });
      rows.sort((a, b) => collator.compare(String(b.employeeCode || ''), String(a.employeeCode || '')));

      return rows;
    });

    return NextResponse.json(formatted);
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get('token')?.value;
    const payload = token ? verifyToken(token) : null;

    if (!payload) {
      return NextResponse.json({ error: 'Phiên đăng nhập đã hết hạn' }, { status: 401 });
    }

    await syncExpiredContracts();
    if (isDirectorRole(payload)) {
      return NextResponse.json(
        { error: 'Tài khoản Giám đốc chỉ có quyền xem dữ liệu, không được phép thực hiện thao tác chỉnh sửa.' },
        { status: 403 }
      );
    }

    const companyId = await resolveCompanyId(payload);
    if (!companyId) {
      return NextResponse.json({ error: 'Vui lòng tạo hoặc chọn công ty trước' }, { status: 400 });
    }
    const body = await req.json();
    const {
      fullName,
      dob,
      gender,
      ethnicity,
      religion,
      nationality,
      phone,
      email,
      addressPermanent,
      addressCurrent,
      cccdNumber,
      cccdDate,
      cccdPlace,
      cccdExpiry,
      driverLicenseNumber,
      driverLicenseClass,
      driverLicenseDate,
      driverLicenseExpiry,
      educationLevel,
      trainingLevel,
      trainingPlace,
      graduationYear,
      graduationType,
      maritalStatus,
      branchId,
      employeeCode: requestedEmployeeCode,
      staffGroup = 'DRIVER',
      staffSubGroup,
      departmentId,
      positionId,
      jobTitleId,
      workArea,
      managerId,
      joinDate,
      status = 'NO_CONTRACT',
    } = body;

    if (!fullName || !joinDate || !branchId) {
      return NextResponse.json({ error: 'Vui lòng điền Họ tên, Chi nhánh và Ngày nhập lên app' }, { status: 400 });
    }

    const trimmedWorkArea = String(workArea || '').trim();
    if (!trimmedWorkArea) {
      return NextResponse.json(
        { error: 'Vui lòng nhập Khu vực công tác (bắt buộc khi thêm mới nhân viên).' },
        { status: 400 }
      );
    }

    const trimmedPhone = String(phone || '').trim();
    if (!trimmedPhone || trimmedPhone.replace(/\D/g, '').length < 8) {
      return NextResponse.json(
        { error: 'Vui lòng nhập Số điện thoại hợp lệ của nhân viên (bắt buộc khi tạo mới).' },
        { status: 400 }
      );
    }

    const finalStaffSubGroup =
      typeof staffSubGroup === 'string' && staffSubGroup.trim()
        ? staffSubGroup.trim().toLocaleUpperCase('vi-VN')
        : null;
    let finalStaffGroup = deriveBaseStaffGroup(finalStaffSubGroup, staffGroup);
    let finalDepartmentId = departmentId || null;

    if (!finalStaffSubGroup && (positionId || jobTitleId)) {
      const checkIds = [positionId, jobTitleId].filter(Boolean) as string[];
      if (checkIds.length > 0) {
        const selectedCats = await prisma.catalog.findMany({
          where: { id: { in: checkIds } },
          select: { name: true },
        });
        if (selectedCats.some((c) => c.name && c.name.toLowerCase().includes('lái xe'))) {
          finalStaffGroup = 'DRIVER';
        }
      }
    }

    if (finalStaffGroup === 'DRIVER' && !finalDepartmentId) {
      const targetDeptCode =
        finalStaffSubGroup === 'LÁI XE BUS'
          ? 'PB_PHONG_VAN_TAI_HANH_KHACH_CONG_CONG'
          : 'PB_PHONG_DIEU_HANH';
      const defaultDriverDept = await prisma.catalog.findFirst({
        where: { type: 'DEPARTMENT', code: targetDeptCode },
        select: { id: true },
      });
      if (defaultDriverDept) {
        finalDepartmentId = defaultDriverDept.id;
      }
    }

    if (!String(cccdNumber || '').trim() || !String(cccdDate || '').trim() || !String(cccdPlace || '').trim()) {
      return NextResponse.json(
        {
          error: 'Bắt buộc phải nhập đầy đủ Số CCCD, Ngày cấp CCCD và Nơi cấp CCCD đối với tất cả nhân viên khi tạo mới.',
        },
        { status: 400 }
      );
    }

    if (finalStaffGroup !== 'OFFICE') {
      const missingCccd = !String(cccdExpiry || '').trim();
      const missingGplx =
        !String(driverLicenseNumber || '').trim() ||
        !String(driverLicenseClass || '').trim() ||
        !String(driverLicenseDate || '').trim() ||
        !String(driverLicenseExpiry || '').trim();

      if (missingCccd || missingGplx) {
        return NextResponse.json(
          {
            error:
              'Đối với Khối Lái xe (Tài xế), bắt buộc phải nhập thêm Ngày hết hạn CCCD và đầy đủ thông tin Mục V. Giấy phép Lái xe (GPLX).',
          },
          { status: 400 }
        );
      }
    }

    if (cccdNumber && typeof cccdNumber === 'string' && cccdNumber.trim()) {
      const trimmedCccd = cccdNumber.trim();
      const existingActiveList = await prisma.employee.findMany({
        where: {
          cccdNumber: trimmedCccd,
          status: {
            notIn: [
              'RESIGNED',
              'TERMINATED',
              'NGHỈ VIỆC',
              'DEBT_CHECKING',
              'DEBT_CLEARED',
              'PENDING_DEBT',
              'ĐANG XÁC NHẬN CÔNG NỢ',
              'HOÀN THÀNH XÁC NHẬN CÔNG NỢ',
            ],
          },
        },
        include: {
          company: true,
        },
      });

      const sameGroupActive = existingActiveList.find(
        (emp) => normalizeStaffGroupToCode(emp.staffGroup, emp.employeeCode) === finalStaffGroup
      );

      if (sameGroupActive) {
        const compName = sameGroupActive.company?.name ? ` (thuộc ${sameGroupActive.company.name})` : '';
        const groupLabel = finalStaffGroup === 'OFFICE' ? 'Khối Văn phòng' : 'Khối Lái xe';
        return NextResponse.json(
          {
            error: `CẢNH BÁO TRÙNG CCCD CÙNG KHỐI (${groupLabel}): Số CCCD "${trimmedCccd}" đã được khai báo cho nhân viên ${sameGroupActive.fullName} [Mã NV: ${sameGroupActive.employeeCode}]${compName} đang làm việc ở cùng ${groupLabel}. Hệ thống chỉ cho phép tạo thêm mã kiêm nhiệm khi khác khối nhân sự (Văn phòng ↔ Lái xe) hoặc khi hồ sơ cũ đang xác nhận công nợ / đã nghỉ việc.`,
          },
          { status: 400 }
        );
      }
    }

    const customEmployeeCode =
      typeof requestedEmployeeCode === 'string' && requestedEmployeeCode.trim()
        ? requestedEmployeeCode.trim().toUpperCase()
        : null;

    for (let attempt = 0; attempt < 3; attempt += 1) {
      try {
        const employee = await prisma.$transaction(
          async (tx) => {
            const { employeeCode: autoCode, companyId: targetCompanyId } = await getNextEmployeeCode(
              tx,
              branchId,
              finalStaffGroup
            );
            const finalEmployeeCode = customEmployeeCode || autoCode;

            if (customEmployeeCode) {
              const existingEmp = await tx.employee.findFirst({
                where: {
                  companyId: targetCompanyId,
                  employeeCode: customEmployeeCode,
                },
                select: { fullName: true, employeeCode: true },
              });
              if (existingEmp) {
                throw new Error(
                  `Mã nhân viên "${customEmployeeCode}" đã được sử dụng cho nhân viên ${existingEmp.fullName}. Vui lòng nhập mã khác.`
                );
              }
            }

            const created = await tx.employee.create({
              data: {
                companyId: targetCompanyId,
                employeeCode: finalEmployeeCode,
                fullName: formatPersonName(fullName),
                dob,
                gender,
                ethnicity,
                religion,
                nationality,
                phone: trimmedPhone,
                email,
                addressPermanent,
                addressCurrent,
                cccdNumber,
                cccdDate,
                cccdPlace,
                cccdExpiry,
                driverLicenseNumber,
                driverLicenseClass,
                driverLicenseDate,
                driverLicenseExpiry,
                educationLevel,
                trainingLevel,
                trainingPlace,
                graduationYear: graduationYear ? Number(graduationYear) : null,
                graduationType,
                maritalStatus,
                staffGroup: finalStaffGroup,
                staffSubGroup: finalStaffSubGroup,
                branchId,
                departmentId: finalDepartmentId,
                positionId: positionId || null,
                jobTitleId: jobTitleId || null,
                workArea: trimmedWorkArea,
                managerId,
                joinDate,
                status,
              },
            });

            await tx.employmentHistory.create({
              data: {
                employeeId: created.id,
                companyId: targetCompanyId,
                effectiveDate: joinDate,
                type: 'ONBOARDING',
                newDeptId: finalDepartmentId,
                newPositionId: positionId || null,
                newJobTitleId: jobTitleId || null,
                notes: 'Tiếp nhận nhân viên mới',
              },
            });

            return created;
          },
          { isolationLevel: Prisma.TransactionIsolationLevel.Serializable }
        );

        bumpServerCacheVersion();

        writeAuditLog({
          userId: payload.userId,
          companyId: employee.companyId,
          action: 'CREATE',
          module: 'EMPLOYEE',
          recordId: employee.id,
          details: {
            message: `Tiếp nhận nhân viên mới: ${employee.fullName} (${employee.employeeCode})`,
            employeeCode: employee.employeeCode,
            fullName: employee.fullName,
            joinDate: employee.joinDate,
          },
          req,
        });

        return NextResponse.json(employee);
      } catch (error: any) {
        if (attempt < 2 && (error?.code === 'P2002' || error?.code === 'P2034')) continue;
        if (error?.code === 'P2002') {
          return NextResponse.json({ error: 'Mã nhân viên hoặc dữ liệu trùng lặp đã tồn tại trong công ty này' }, { status: 409 });
        }
        throw error;
      }
    }

    return NextResponse.json({ error: 'Không thể tạo mã nhân viên mới' }, { status: 409 });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
