import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { verifyToken, isDirectorRole } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { writeAuditLog } from '@/lib/audit-log';
import { formatPersonName, formatVNDate } from '@/lib/date-format';
import { bumpServerCacheVersion } from '@/lib/server-cache';
import { deriveBaseStaffGroup, normalizeStaffGroupToCode } from '@/lib/db-value-map';
import { resolveEffectiveContractStatus, syncExpiredContracts } from '@/lib/contract-expiry';
import { autoLockAccountsForEmployee, isEmployeeOffboardedStatus } from '@/lib/user-employee-link';

function getRestoredStatusLabel(status: string): string {
  switch (String(status || '').trim().toUpperCase()) {
    case 'DEBT_CHECKING':
      return 'Đang xác nhận công nợ';
    case 'DEBT_CLEARED':
      return 'Hoàn thành xác nhận công nợ';
    case 'BUSINESS_COOPERATION':
      return 'Hợp tác kinh doanh (Đang làm việc)';
    case 'LABOR':
      return 'Lao động (Đang làm việc)';
    case 'PROBATION':
      return 'Thử việc (Đang làm việc)';
    case 'NO_CONTRACT':
      return 'Chưa có hợp đồng (Đang làm việc)';
    default:
      return status || 'Đang làm việc';
  }
}

function resolveAdminPreviousStatus(
  contracts: Array<{ status: string; endDate: string | null; startDate: string; contractType: string }>,
  histories: Array<{ type: string; createdAt: Date }>,
  rawAuditLogs: Array<{ module: string; detailsJson: string | null; createdAt: Date }>
) {
  const sortedContracts = [...contracts].sort((a, b) =>
    String(b.startDate || '').localeCompare(String(a.startDate || ''))
  );
  const activeContract = sortedContracts.find(
    (c) => resolveEffectiveContractStatus(c.status, c.endDate) === 'ACTIVE'
  );
  const latestValidContract = sortedContracts.find(
    (c) => c.status !== 'TERMINATED' && c.status !== 'CANCELLED'
  );
  const workingStatus =
    activeContract?.contractType || latestValidContract?.contractType || 'NO_CONTRACT';

  const sortedHistories = [...histories].sort(
    (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
  );
  const offboardingIdx = (() => {
    for (let i = sortedHistories.length - 1; i >= 0; i--) {
      if (sortedHistories[i].type === 'OFFBOARDING' || sortedHistories[i].type === 'NHÂN SỰ NGHỈ VIỆC') {
        return i;
      }
    }
    return -1;
  })();

  const offboardingTime =
    offboardingIdx >= 0 ? new Date(sortedHistories[offboardingIdx].createdAt).getTime() : Infinity;

  // 1. Ưu tiên tra cứu trạng thái liền trước trong AuditLog (ghi nhận cả thao tác CANCEL_DEBT_CHECK)
  const validPrevSet = new Set([
    'DEBT_CHECKING',
    'DEBT_CLEARED',
    'BUSINESS_COOPERATION',
    'LABOR',
    'PROBATION',
    'NO_CONTRACT',
  ]);
  const empLogsAsc = [...rawAuditLogs]
    .filter((l) => l.module === 'EMPLOYEE' && new Date(l.createdAt).getTime() < offboardingTime - 200)
    .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());

  for (let i = empLogsAsc.length - 1; i >= 0; i--) {
    try {
      const parsed = empLogsAsc[i].detailsJson ? JSON.parse(empLogsAsc[i].detailsJson!) : null;
      const st = String(parsed?.status || '').trim().toUpperCase();
      if (validPrevSet.has(st)) {
        return {
          autoPreviousStatus: st,
          autoPreviousStatusLabel: getRestoredStatusLabel(st),
          workingStatus,
          workingStatusLabel: getRestoredStatusLabel(workingStatus),
        };
      }
    } catch {
      // ignore malformed json
    }
  }

  // 2. Dự phòng tra cứu từ bảng lichSuCongTac ngay trước bước OFFBOARDING
  const prevHistory = offboardingIdx > 0 ? sortedHistories[offboardingIdx - 1] : null;
  let autoPreviousStatus = workingStatus;
  if (prevHistory?.type === 'DEBT_CLEARED') {
    autoPreviousStatus = 'DEBT_CLEARED';
  } else if (prevHistory?.type === 'DEBT_CHECKING') {
    autoPreviousStatus = 'DEBT_CHECKING';
  }

  return {
    autoPreviousStatus,
    autoPreviousStatusLabel: getRestoredStatusLabel(autoPreviousStatus),
    workingStatus,
    workingStatusLabel: getRestoredStatusLabel(workingStatus),
  };
}

export async function GET(req: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get('token')?.value;
    const payload = token ? verifyToken(token) : null;
    const isDirector = isDirectorRole(payload);

    await syncExpiredContracts();

    const employee = await prisma.employee.findUnique({
      where: { id: params.id },
      include: {
        company: {
          include: {
            branches: {
              select: { id: true, code: true, name: true },
              orderBy: { name: 'asc' },
            },
          },
        },
        branch: true,
        contracts: true,
        histories: true,
        heldAssets: true,
        uniformTransactions: {
          include: { item: true },
          orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
        },
        socialInsurance: {
          include: {
            logs: {
              orderBy: [{ effectiveDate: 'desc' }, { createdAt: 'desc' }],
            },
          },
        },
      },
    });

    if (!employee) {
      return NextResponse.json({ error: 'Không tìm thấy nhân viên' }, { status: 404 });
    }

    const activeContract = employee.contracts
      .filter((contract) => contract.status === 'ACTIVE')
      .sort((a, b) => b.startDate.localeCompare(a.startDate))[0];

    const earliestContract = [...employee.contracts].sort((a, b) =>
      String(a.startDate || a.signDate || '').localeCompare(String(b.startDate || b.signDate || ''))
    )[0];
    const firstContractDate = earliestContract?.startDate || earliestContract?.signDate || null;

    const catalogIds = Array.from(
      new Set(
        [
          activeContract?.typeId,
          employee.departmentId,
          employee.positionId,
          employee.jobTitleId,
          ...employee.contracts.map((c) => c.typeId),
          ...employee.histories.flatMap((h) => [
            h.oldDeptId,
            h.newDeptId,
            h.oldPositionId,
            h.newPositionId,
            h.oldJobTitleId,
            h.newJobTitleId,
          ]),
        ].filter((id): id is string => Boolean(id))
      )
    );

    const catalogs = catalogIds.length
      ? await prisma.catalog.findMany({ where: { id: { in: catalogIds } }, select: { id: true, name: true, code: true } })
      : [];
    const catMap = new Map(catalogs.map((c) => [c.id, c.name]));

    // Fetch all AuditLogs related to this employee
    const relatedRecordIds = [
      employee.id,
      ...employee.contracts.map((c) => c.id),
      ...(employee.socialInsurance ? [employee.socialInsurance.id] : []),
    ];

    const rawAuditLogs = await prisma.auditLog.findMany({
      where: {
        OR: [
          { recordId: { in: relatedRecordIds } },
          { detailsJson: { contains: employee.id } },
          ...(employee.employeeCode
            ? [
                {
                  companyId: employee.companyId,
                  detailsJson: { contains: employee.employeeCode },
                },
              ]
            : []),
          ...(employee.socialInsurance?.bhxhCode
            ? [
                {
                  companyId: employee.companyId,
                  detailsJson: { contains: employee.socialInsurance.bhxhCode },
                },
              ]
            : []),
        ],
      },
      include: {
        user: {
          select: { id: true, fullName: true, email: true },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: 250,
    });

    // Resolve handler users for uniformTransactions if needed
    const handlerIds = Array.from(
      new Set(
        employee.uniformTransactions
          .map((t) => t.handlerId)
          .filter((id): id is string => Boolean(id))
      )
    );
    const handlerUsers = handlerIds.length
      ? await prisma.user.findMany({
          where: { id: { in: handlerIds } },
          select: { id: true, fullName: true, email: true },
        })
      : [];
    const handlerMap = new Map(handlerUsers.map((u) => [u.id, u]));

    const formattedAuditLogs = rawAuditLogs.map((log) => {
      let parsedDetails: Record<string, any> = {};
      if (log.detailsJson) {
        try {
          parsedDetails = JSON.parse(log.detailsJson);
        } catch {
          parsedDetails = { message: log.detailsJson };
        }
      }
      return {
        id: log.id,
        createdAt: log.createdAt,
        action: log.action,
        module: log.module,
        recordId: log.recordId,
        userName: log.user?.fullName || parsedDetails.actorName || 'Hệ thống',
        userEmail: log.user?.email || '',
        summary: parsedDetails.message || `${log.action} - ${log.module}`,
        details: parsedDetails,
        ipAddress: log.ipAddress || null,
      };
    });

    // Synthesize fallback entries for records created before AuditLog or via batch import
    const hasCreateEmployeeLog = formattedAuditLogs.some(
      (l) => l.module === 'EMPLOYEE' && l.action === 'CREATE'
    );
    if (!hasCreateEmployeeLog) {
      formattedAuditLogs.push({
        id: `synth-create-${employee.id}`,
        createdAt: employee.createdAt,
        action: 'CREATE',
        module: 'EMPLOYEE',
        recordId: employee.id,
        userName: 'Hệ thống / Quản trị viên',
        userEmail: '',
        summary: `Tiếp nhận & khởi tạo hồ sơ nhân viên ${employee.fullName} (${employee.employeeCode})`,
        details: {
          employeeCode: employee.employeeCode,
          fullName: employee.fullName,
          joinDate: firstContractDate || employee.joinDate,
        },
        ipAddress: null,
      });
    }

    for (const c of employee.contracts) {
      const hasContractLog = formattedAuditLogs.some(
        (l) =>
          l.module === 'CONTRACT' &&
          (l.recordId === c.id || (l.summary && l.summary.includes(c.contractNumber)))
      );
      if (!hasContractLog) {
        formattedAuditLogs.push({
          id: `synth-contract-${c.id}`,
          createdAt: c.createdAt,
          action: 'CREATE',
          module: 'CONTRACT',
          recordId: c.id,
          userName: 'Hệ thống / Quản trị viên',
          userEmail: '',
          summary: `Tạo hợp đồng số ${c.contractNumber} (${c.contractType}) — Hiệu lực từ ${formatVNDate(c.startDate)}`,
          details: {
            contractNumber: c.contractNumber,
            contractType: c.contractType,
            startDate: c.startDate,
            endDate: c.endDate,
          },
          ipAddress: null,
        });
      }
    }

    for (const ut of employee.uniformTransactions) {
      if (ut.type === 'LEGACY_ISSUE') continue;
      const hasUniformLog = formattedAuditLogs.some(
        (l) =>
          l.module === 'UNIFORM' &&
          l.action === 'ISSUE' &&
          l.details?.itemName === ut.item?.itemName &&
          String(l.createdAt).slice(0, 10) === String(ut.createdAt).slice(0, 10)
      );
      if (!hasUniformLog) {
        const handler = ut.handlerId ? handlerMap.get(ut.handlerId) : null;
        formattedAuditLogs.push({
          id: `synth-uniform-${ut.id}`,
          createdAt: ut.createdAt,
          action: 'ISSUE',
          module: 'UNIFORM',
          recordId: ut.id,
          userName: handler?.fullName || 'Nhân sự cấp phát',
          userEmail: handler?.email || '',
          summary: `Cấp phát đồng phục: ${ut.item?.itemName || 'Đồng phục'} (Size ${ut.item?.size || 'Freesize'}, SL: ${ut.quantity})`,
          details: {
            itemName: ut.item?.itemName,
            size: ut.item?.size,
            quantity: ut.quantity,
            date: ut.date,
          },
          ipAddress: null,
        });
      }
    }

    formattedAuditLogs.sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );

    // Build workProcess (Quá trình công tác) based on contract milestones & transfer histories
    const sortedContractsAsc = [...employee.contracts].sort((a, b) => {
      const da = a.startDate || a.signDate || '';
      const db = b.startDate || b.signDate || '';
      if (da !== db) return da.localeCompare(db);
      return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
    });

    const transferHistoriesAsc = [...employee.histories]
      .filter((h) => h.type === 'TRANSFER' || h.type === 'PROMOTION')
      .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());

    const currentDeptName = employee.departmentId ? catMap.get(employee.departmentId) || '' : '';
    const currentPosName = employee.positionId ? catMap.get(employee.positionId) || '' : '';
    const currentJobTitleName = employee.jobTitleId ? catMap.get(employee.jobTitleId) || '' : '';

    const workProcess = sortedContractsAsc.map((c, idx) => {
      const nextContract = sortedContractsAsc[idx + 1] || null;
      const cCreatedTime = new Date(c.createdAt).getTime();

      // Determine department, position & jobTitle at the time of this contract
      let deptIdForPeriod: string | null = employee.departmentId || null;
      let posIdForPeriod: string | null = employee.positionId || null;
      let jobIdForPeriod: string | null = employee.jobTitleId || null;

      // Check if a transfer happened after this contract was created
      const subsequentTransfer = transferHistoriesAsc.find(
        (h) => new Date(h.createdAt).getTime() > cCreatedTime + 1000
      );
      const precedingTransfer = [...transferHistoriesAsc]
        .reverse()
        .find((h) => new Date(h.createdAt).getTime() <= cCreatedTime + 1000);

      if (
        subsequentTransfer &&
        (subsequentTransfer.oldDeptId || subsequentTransfer.oldPositionId || subsequentTransfer.oldJobTitleId)
      ) {
        deptIdForPeriod = subsequentTransfer.oldDeptId || deptIdForPeriod;
        posIdForPeriod = subsequentTransfer.oldPositionId || posIdForPeriod;
        jobIdForPeriod = subsequentTransfer.oldJobTitleId || jobIdForPeriod;
      } else if (
        precedingTransfer &&
        (precedingTransfer.newDeptId || precedingTransfer.newPositionId || precedingTransfer.newJobTitleId)
      ) {
        deptIdForPeriod = precedingTransfer.newDeptId || deptIdForPeriod;
        posIdForPeriod = precedingTransfer.newPositionId || posIdForPeriod;
        jobIdForPeriod = precedingTransfer.newJobTitleId || jobIdForPeriod;
      }

      const deptName = (deptIdForPeriod ? catMap.get(deptIdForPeriod) : null) || currentDeptName || '—';
      const posName = (posIdForPeriod ? catMap.get(posIdForPeriod) : null) || currentPosName || '—';
      const jobTitleName = (jobIdForPeriod ? catMap.get(jobIdForPeriod) : null) || currentJobTitleName || '';
      const contractTypeName = (c.typeId ? catMap.get(c.typeId) : null) || c.contractType || 'Hợp đồng lao động';

      const fromDate = c.startDate || c.signDate || employee.joinDate;
      const toDate =
        c.status === 'ACTIVE'
          ? c.endDate || 'Hiện tại'
          : c.endDate || nextContract?.startDate || '—';

      return {
        id: `wp-contract-${c.id}`,
        fromDate,
        toDate,
        isCurrent: c.status === 'ACTIVE',
        positionName: posName,
        jobTitleName,
        departmentName: deptName,
        branchName: employee.branch?.name || '',
        workArea: employee.workArea || '',
        contractNumber: c.contractNumber,
        contractTypeName,
        status: c.status,
        notes: c.notes || '',
      };
    });

    // If employee currently has no active contract (e.g. awaiting new contract after transfer or onboarding)
    if (sortedContractsAsc.length === 0 || (!activeContract && employee.status === 'NO_CONTRACT')) {
      const latestTransfer = transferHistoriesAsc[transferHistoriesAsc.length - 1];
      const fromDate = latestTransfer?.effectiveDate || employee.joinDate;
      workProcess.push({
        id: `wp-current-${employee.id}`,
        fromDate,
        toDate: 'Hiện tại',
        isCurrent: true,
        positionName: currentPosName || '—',
        jobTitleName: currentJobTitleName || '',
        departmentName: currentDeptName || '—',
        branchName: employee.branch?.name || '',
        workArea: employee.workArea || '',
        contractNumber: '',
        contractTypeName: 'Chờ ký hợp đồng',
        status: 'NO_CONTRACT',
        notes: latestTransfer?.notes || 'Đang công tác (chưa ký hợp đồng mới)',
      });
    }

    // Reverse so newest period is on top (or keep chronological order - let's sort newest first like contracts/histories)
    const workProcessSorted = [...workProcess].reverse();
    const nonWorkingStatuses = ['RESIGNED', 'TERMINATED', 'NGHỈ VIỆC', 'DEBT_CHECKING', 'DEBT_CLEARED'];
    const maskedStatus =
      isDirector && !nonWorkingStatuses.includes(employee.status) ? 'WORKING' : employee.status;

    return NextResponse.json({
      ...employee,
      status: maskedStatus,
      histories: employee.histories.map((h) => ({
        ...h,
        oldDeptName: h.oldDeptId ? catMap.get(h.oldDeptId) || '' : '',
        newDeptName: h.newDeptId ? catMap.get(h.newDeptId) || '' : '',
        oldPositionName: h.oldPositionId ? catMap.get(h.oldPositionId) || '' : '',
        newPositionName: h.newPositionId ? catMap.get(h.newPositionId) || '' : '',
        oldJobTitleName: h.oldJobTitleId ? catMap.get(h.oldJobTitleId) || '' : '',
        newJobTitleName: h.newJobTitleId ? catMap.get(h.newJobTitleId) || '' : '',
      })),
      contracts: isDirector
        ? []
        : employee.contracts.map((c) => ({
            ...c,
            status: resolveEffectiveContractStatus(c.status, c.endDate),
            contractTypeName: (c.typeId ? catMap.get(c.typeId) : null) || c.contractType,
          })),
      joinDate: firstContractDate || employee.joinDate,
      firstContractDate,
      onboardingDate: employee.joinDate,
      departmentName: currentDeptName,
      positionName: currentPosName,
      jobTitleName: currentJobTitleName,
      currentContractTypeName: isDirector
        ? null
        : activeContract
        ? (activeContract.typeId ? catMap.get(activeContract.typeId) : null) || activeContract.contractType
        : null,
      workProcess: isDirector
        ? workProcessSorted.map((wp) => ({
            ...wp,
            contractNumber: '',
            contractTypeName: 'Đang công tác',
          }))
        : workProcessSorted,
      activityLogs: isDirector
        ? formattedAuditLogs.filter((l) => l.module !== 'CONTRACT')
        : formattedAuditLogs,
      adminRestoreInfo: payload?.isSystemAdmin
        ? resolveAdminPreviousStatus(employee.contracts, employee.histories, rawAuditLogs)
        : null,
    });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

export async function PUT(req: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  try {
    const body = await req.json();
    const cookieStore = await cookies();
    const token = cookieStore.get('token')?.value;
    const payload = token ? verifyToken(token) : null;

    if (!payload) {
      return NextResponse.json({ error: 'Phiên đăng nhập đã hết hạn' }, { status: 401 });
    }
    if (isDirectorRole(payload)) {
      return NextResponse.json(
        { error: 'Tài khoản Giám đốc chỉ có quyền xem dữ liệu, không được phép thực hiện thao tác chỉnh sửa.' },
        { status: 403 }
      );
    }

    const employee = await prisma.employee.findUnique({ where: { id: params.id } });
    if (!employee) {
      return NextResponse.json({ error: 'Không tìm thấy nhân viên' }, { status: 404 });
    }

    if (body.status === 'DEBT_CHECKING') {
      if (['RESIGNED', 'TERMINATED'].includes(employee.status)) {
        return NextResponse.json({ error: 'Nhân viên này đã nghỉ việc' }, { status: 400 });
      }
      const today = new Date().toISOString().split('T')[0];
      const noteText = body.notes?.trim()
        ? `Đang xác nhận công nợ: ${body.notes.trim()}`
        : 'Chuyển trạng thái: Đang xác nhận công nợ trước khi xử lý thủ tục nghỉ việc';

      const updated = await prisma.$transaction(async (tx) => {
        const result = await tx.employee.update({
          where: { id: params.id },
          data: { status: 'DEBT_CHECKING' },
        });

        await tx.employmentHistory.create({
          data: {
            employeeId: employee.id,
            companyId: employee.companyId,
            effectiveDate: today,
            type: 'DEBT_CHECKING',
            notes: noteText,
          },
        });

        return result;
      });

      writeAuditLog({
        userId: payload.userId,
        companyId: employee.companyId,
        action: 'UPDATE',
        module: 'EMPLOYEE',
        recordId: employee.id,
        details: {
          message: `Chuyển trạng thái Đang xác nhận công nợ cho nhân viên ${employee.fullName} (${employee.employeeCode})`,
          employeeCode: employee.employeeCode,
          fullName: employee.fullName,
          status: 'DEBT_CHECKING',
          notes: body.notes?.trim() || '',
        },
        req,
      });

      bumpServerCacheVersion();
    return NextResponse.json(updated);
    }

    if (body.status === 'DEBT_CLEARED') {
      if (employee.status !== 'DEBT_CHECKING') {
        return NextResponse.json(
          { error: 'Nhân viên phải ở trạng thái "Đang xác nhận công nợ" trước khi bấm hoàn thành xác nhận công nợ' },
          { status: 400 }
        );
      }
      if (!body.fileName && !body.docId) {
        return NextResponse.json(
          { error: 'Bắt buộc phải đính kèm tệp xác nhận công nợ trước khi hoàn thành xác nhận công nợ' },
          { status: 400 }
        );
      }
      const today = new Date().toISOString().split('T')[0];
      const fileTag = body.fileName ? ` [Tệp đính kèm: ${body.fileName}]` : '';
      const noteText = body.notes?.trim()
        ? `Hoàn thành xác nhận công nợ: ${body.notes.trim()}${fileTag}`
        : `Hoàn thành xác nhận công nợ, đủ điều kiện xử lý thủ tục nghỉ việc${fileTag}`;

      const updated = await prisma.$transaction(async (tx) => {
        const result = await tx.employee.update({
          where: { id: params.id },
          data: { status: 'DEBT_CLEARED' },
        });

        await tx.employmentHistory.create({
          data: {
            employeeId: employee.id,
            companyId: employee.companyId,
            effectiveDate: today,
            type: 'DEBT_CLEARED',
            notes: noteText,
          },
        });

        return result;
      });

      writeAuditLog({
        userId: payload.userId,
        companyId: employee.companyId,
        action: 'UPDATE',
        module: 'EMPLOYEE',
        recordId: employee.id,
        details: {
          message: `Hoàn thành xác nhận công nợ cho nhân viên ${employee.fullName} (${employee.employeeCode})`,
          employeeCode: employee.employeeCode,
          fullName: employee.fullName,
          status: 'DEBT_CLEARED',
          notes: body.notes?.trim() || '',
        },
        req,
      });

      bumpServerCacheVersion();
    return NextResponse.json(updated);
    }

    if (body.status === 'CANCEL_DEBT_CHECK') {
      if (employee.status !== 'DEBT_CHECKING' && employee.status !== 'ĐANG XÁC NHẬN CÔNG NỢ') {
        return NextResponse.json(
          { error: 'Chỉ nhân viên đang xác nhận công nợ mới được hủy xác nhận công nợ để khôi phục làm lại.' },
          { status: 400 }
        );
      }
      const activeContract = await prisma.contract.findFirst({
        where: { employeeId: params.id, status: 'ACTIVE' },
        orderBy: { startDate: 'desc' },
      });
      const restoredStatus = activeContract?.contractType || 'NO_CONTRACT';
      const updated = await prisma.$transaction(async (tx) => {
        const res = await tx.employee.update({
          where: { id: params.id },
          data: { status: restoredStatus },
        });
        await tx.employmentHistory.deleteMany({
          where: { employeeId: params.id, type: 'DEBT_CHECKING' },
        });
        return res;
      });
      writeAuditLog({
        userId: payload.userId,
        companyId: employee.companyId,
        action: 'UPDATE',
        module: 'EMPLOYEE',
        recordId: employee.id,
        details: {
          message: `Hủy trạng thái xác nhận công nợ, khôi phục làm việc cho nhân viên ${employee.fullName} (${employee.employeeCode})`,
          employeeId: employee.id,
          employeeCode: employee.employeeCode,
          fullName: employee.fullName,
          status: restoredStatus,
        },
        req,
      });
      bumpServerCacheVersion();
      return NextResponse.json(updated);
    }

    if (
      body.status === 'ADMIN_RESTORE_PREVIOUS' ||
      body.status === 'CANCEL_RESIGNATION' ||
      body.status === 'RESTORE_WORKING'
    ) {
      if (!payload.isSystemAdmin) {
        return NextResponse.json(
          {
            error:
              'Chỉ Quản trị hệ thống (Admin) mới có quyền chuyển nhân viên đã nghỉ việc về trạng thái trước đó.',
          },
          { status: 403 }
        );
      }

      const [empContracts, empHistories, empLogs] = await Promise.all([
        prisma.contract.findMany({
          where: { employeeId: employee.id },
          select: { status: true, endDate: true, startDate: true, contractType: true },
        }),
        prisma.employmentHistory.findMany({
          where: { employeeId: employee.id },
          orderBy: { createdAt: 'asc' },
        }),
        prisma.auditLog.findMany({
          where: { recordId: employee.id },
          orderBy: { createdAt: 'asc' },
          select: { module: true, detailsJson: true, createdAt: true },
        }),
      ]);

      const { autoPreviousStatus, workingStatus } = resolveAdminPreviousStatus(
        empContracts,
        empHistories,
        empLogs
      );

      const requestedTarget = String(body.targetStatus || 'AUTO').trim().toUpperCase();
      const restoredStatus =
        requestedTarget === 'WORKING'
          ? workingStatus
          : requestedTarget === 'DEBT_CHECKING'
          ? 'DEBT_CHECKING'
          : requestedTarget === 'DEBT_CLEARED'
          ? 'DEBT_CLEARED'
          : requestedTarget === 'NO_CONTRACT'
          ? 'NO_CONTRACT'
          : autoPreviousStatus;

      const restoredLabel = getRestoredStatusLabel(restoredStatus);
      const todayIso = new Date().toISOString().slice(0, 10);

      const updated = await prisma.$transaction(async (tx) => {
        const result = await tx.employee.update({
          where: { id: employee.id },
          data: {
            status: restoredStatus,
            resignationDate: null,
            resignationType: null,
            resignationReason: null,
          },
        });

        await tx.employmentHistory.deleteMany({
          where: { employeeId: employee.id, type: 'OFFBOARDING' },
        });

        if (restoredStatus === 'DEBT_CHECKING') {
          await tx.employmentHistory.deleteMany({
            where: { employeeId: employee.id, type: 'DEBT_CLEARED' },
          });
          const hasDebtCheck = empHistories.some((h) => h.type === 'DEBT_CHECKING');
          if (!hasDebtCheck) {
            await tx.employmentHistory.create({
              data: {
                employeeId: employee.id,
                companyId: employee.companyId,
                effectiveDate: todayIso,
                type: 'DEBT_CHECKING',
                notes: 'Admin khôi phục từ trạng thái nghỉ việc về Đang xác nhận công nợ',
              },
            });
          }
        } else if (restoredStatus !== 'DEBT_CLEARED') {
          await tx.employmentHistory.deleteMany({
            where: {
              employeeId: employee.id,
              type: { in: ['DEBT_CHECKING', 'DEBT_CLEARED'] },
            },
          });
        }

        return result;
      });

      writeAuditLog({
        userId: payload.userId,
        companyId: employee.companyId,
        action: 'UPDATE',
        module: 'EMPLOYEE',
        recordId: employee.id,
        details: {
          message: `Admin chuyển nhân viên ${employee.fullName} (${employee.employeeCode}) từ trạng thái nghỉ việc về trạng thái trước đó: ${restoredLabel}`,
          employeeId: employee.id,
          employeeCode: employee.employeeCode,
          fullName: employee.fullName,
          previousResignationStatus: employee.status,
          previousResignationDate: employee.resignationDate,
          previousResignationReason: employee.resignationReason,
          status: restoredStatus,
          restoredLabel,
        },
        req,
      });

      bumpServerCacheVersion();
      return NextResponse.json({
        ...updated,
        restoredStatus,
        restoredStatusLabel: restoredLabel,
      });
    }

    if (body.status === 'RESIGNED' || body.status === 'TERMINATED') {
      const isAlreadyResigned = ['RESIGNED', 'TERMINATED', 'NGHỈ VIỆC'].includes(employee.status);
      const isTerminated = body.status === 'TERMINATED' || body.resignationType === 'TERMINATED';
      const skipDebtConfirmation = Boolean(body.skipDebtConfirmation);
      if (employee.status !== 'DEBT_CLEARED' && !isAlreadyResigned && !isTerminated && !skipDebtConfirmation) {
        return NextResponse.json(
          {
            error:
              'Chưa thể xử lý thủ tục nghỉ việc: Phải hoàn thành xác nhận công nợ hoặc tích chọn "Trường hợp không cần xác nhận công nợ" trước khi xử lý thủ tục nghỉ việc.',
          },
          { status: 400 }
        );
      }
      const { resignationDate, resignationType, resignationReason, confirmUnreturnedAssets } = body;
      const finalType = ['RESIGNED', 'TERMINATED'].includes(resignationType) ? resignationType : body.status;
      const finalReason =
        (resignationReason ?? employee.resignationReason ?? '').trim() ||
        (finalType === 'TERMINATED' ? 'Sa thải' : 'Nghỉ việc');
      if (!resignationDate || !['RESIGNED', 'TERMINATED'].includes(finalType)) {
        return NextResponse.json(
          { error: 'Vui lòng chọn ngày nghỉ việc và phân loại (Nghỉ việc / Sa thải)' },
          { status: 400 }
        );
      }
      if (!isAlreadyResigned) {
        const unreturnedAssets = await prisma.asset.findMany({
          where: { currentHolderId: params.id, status: 'IN_USE' },
          select: { id: true, assetCode: true, assetName: true, serialNumber: true },
        });
        if (unreturnedAssets.length > 0 && !confirmUnreturnedAssets) {
          return NextResponse.json(
            {
              error: `Nhân viên còn đang nắm giữ ${unreturnedAssets.length} tài sản chưa thu hồi (${unreturnedAssets.map((a) => `${a.assetName} - ${a.assetCode}`).join(', ')}). Vui lòng xác nhận hoặc thu hồi tài sản trước khi chốt nghỉ việc.`,
              unreturnedAssets,
            },
            { status: 400 }
          );
        }
      }

      const updated = await prisma.$transaction(async (tx) => {
        const result = await tx.employee.update({
          where: { id: params.id },
          data: {
            status: finalType,
            resignationDate,
            resignationType: finalType,
            resignationReason: finalReason,
          },
        });

        const existingOffboarding = await tx.employmentHistory.findFirst({
          where: { employeeId: employee.id, type: 'OFFBOARDING' },
          orderBy: { createdAt: 'desc' },
        });

        if (isAlreadyResigned && existingOffboarding) {
          await tx.employmentHistory.update({
            where: { id: existingOffboarding.id },
            data: {
              effectiveDate: resignationDate,
              notes: `${finalType === 'TERMINATED' ? 'Sa thải' : 'Nghỉ việc'}: ${finalReason}`,
            },
          });
        } else {
          await tx.employmentHistory.create({
            data: {
              employeeId: employee.id,
              companyId: employee.companyId,
              effectiveDate: resignationDate,
              type: 'OFFBOARDING',
              notes: `${finalType === 'TERMINATED' ? 'Sa thải' : 'Nghỉ việc'}: ${finalReason}`,
            },
          });
        }

        return result;
      });

      writeAuditLog({
        userId: payload.userId,
        companyId: employee.companyId,
        action: 'UPDATE',
        module: 'EMPLOYEE',
        recordId: employee.id,
        details: {
          message: `${isAlreadyResigned ? 'Cập nhật ngày nghỉ việc / phân loại' : 'Xử lý thủ tục'} ${finalType === 'TERMINATED' ? 'sa thải' : 'nghỉ việc'} nhân viên ${employee.fullName} (${employee.employeeCode})`,
          employeeCode: employee.employeeCode,
          fullName: employee.fullName,
          resignationType: finalType,
          resignationDate,
          resignationReason: finalReason,
        },
        req,
      });

      await autoLockAccountsForEmployee(employee.id, payload.userId, req);

      bumpServerCacheVersion();
    return NextResponse.json(updated);
    }

    if (body.isTransfer) {
      const {
        effectiveDate,
        type,
        newBranchId,
        newDeptId,
        newPositionId,
        newJobTitleId,
        newWorkArea,
        notes,
        staffGroup: transferStaffGroup,
        staffSubGroup: transferStaffSubGroup,
      } = body;
      if (!effectiveDate) {
        return NextResponse.json({ error: 'Vui lòng chọn ngày hiệu lực điều chuyển' }, { status: 400 });
      }

      let resolvedBranchId = employee.branchId || null;
      let branchChangeNote = '';
      if (typeof newBranchId === 'string' && newBranchId.trim() && newBranchId.trim() !== employee.branchId) {
        const targetBranch = await prisma.branch.findUnique({
          where: { id: newBranchId.trim() },
          select: { id: true, name: true, code: true, companyId: true },
        });
        if (!targetBranch || targetBranch.companyId !== employee.companyId) {
          return NextResponse.json(
            { error: 'Chi nhánh điều chuyển không hợp lệ hoặc không thuộc cùng công ty' },
            { status: 400 }
          );
        }
        resolvedBranchId = targetBranch.id;
        branchChangeNote = `Chuyển chi nhánh sang CN ${targetBranch.name} (${targetBranch.code})`;
      }

      let resolvedDeptId = newDeptId !== undefined ? newDeptId || null : employee.departmentId || null;
      const normalizedSubGroup =
        typeof transferStaffSubGroup === 'string' && transferStaffSubGroup.trim()
          ? transferStaffSubGroup.trim().toLocaleUpperCase('vi-VN')
          : transferStaffSubGroup === ''
          ? null
          : undefined;
      let resolvedStaffGroup = deriveBaseStaffGroup(
        normalizedSubGroup !== undefined ? normalizedSubGroup : employee.staffSubGroup,
        transferStaffGroup || employee.staffGroup || 'DRIVER'
      );

      if (normalizedSubGroup === undefined && !transferStaffGroup && (newPositionId || newJobTitleId)) {
        const checkIds = [newPositionId, newJobTitleId].filter(Boolean) as string[];
        if (checkIds.length > 0) {
          const cats = await prisma.catalog.findMany({ where: { id: { in: checkIds } }, select: { name: true } });
          if (cats.some((c) => c.name && c.name.toLowerCase().includes('lái xe'))) {
            resolvedStaffGroup = 'DRIVER';
          } else {
            resolvedStaffGroup = 'OFFICE';
          }
        }
      }

      if (resolvedStaffGroup === 'DRIVER' && !resolvedDeptId) {
        const phongDieuHanh = await prisma.catalog.findFirst({
          where: { type: 'DEPARTMENT', code: 'PB_PHONG_DIEU_HANH' },
          select: { id: true },
        });
        if (phongDieuHanh) {
          resolvedDeptId = phongDieuHanh.id;
        }
      }

      const resolvedJobTitleId =
        newJobTitleId !== undefined ? newJobTitleId || null : employee.jobTitleId || null;
      const resolvedWorkArea =
        typeof newWorkArea === 'string' && newWorkArea.trim()
          ? newWorkArea.trim()
          : employee.workArea || null;

      if (employee.cccdNumber && employee.cccdNumber.trim()) {
        const trimmedCccd = employee.cccdNumber.trim();
        const existingActiveList = await prisma.employee.findMany({
          where: {
            cccdNumber: trimmedCccd,
            id: { not: params.id },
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
          include: { company: true },
        });
        const sameGroupActive = existingActiveList.find(
          (emp) => normalizeStaffGroupToCode(emp.staffGroup, emp.employeeCode) === resolvedStaffGroup
        );
        if (sameGroupActive) {
          const groupLabel = resolvedStaffGroup === 'OFFICE' ? 'Khối Văn phòng' : 'Khối Lái xe';
          return NextResponse.json(
            {
              error: `Không thể điều chuyển sang ${groupLabel}: Nhân sự này đã có một mã đang làm việc ở ${groupLabel} [${sameGroupActive.employeeCode} - ${sameGroupActive.fullName}].`,
            },
            { status: 400 }
          );
        }
      }

      const updated = await prisma.$transaction(async (tx) => {
        await tx.contract.updateMany({
          where: { employeeId: params.id, status: 'ACTIVE' },
          data: {
            status: 'TERMINATED',
            endDate: effectiveDate,
            notes: `Tự động chấm dứt hợp đồng do điều chuyển / bổ nhiệm ngày ${effectiveDate}`,
          },
        });

        const res = await tx.employee.update({
          where: { id: params.id },
          data: {
            branchId: resolvedBranchId,
            staffGroup: resolvedStaffGroup,
            ...(normalizedSubGroup !== undefined ? { staffSubGroup: normalizedSubGroup } : {}),
            departmentId: resolvedDeptId,
            positionId: newPositionId || null,
            jobTitleId: resolvedJobTitleId,
            workArea: resolvedWorkArea,
            status: 'NO_CONTRACT',
          },
        });

        const baseTransferNote = notes?.trim()
          ? notes.trim()
          : type === 'PROMOTION'
          ? 'Bổ nhiệm / Thăng chức vị trí mới'
          : 'Điều chuyển công tác / phòng ban mới';
        const combinedTransferNote = branchChangeNote
          ? `${baseTransferNote} (${branchChangeNote})`
          : baseTransferNote;

        await tx.employmentHistory.create({
          data: {
            employeeId: employee.id,
            companyId: employee.companyId,
            effectiveDate,
            type: type || 'TRANSFER',
            oldDeptId: employee.departmentId || null,
            newDeptId: resolvedDeptId,
            oldPositionId: employee.positionId || null,
            newPositionId: newPositionId || null,
            oldJobTitleId: employee.jobTitleId || null,
            newJobTitleId: resolvedJobTitleId,
            notes: combinedTransferNote,
          },
        });

        return res;
      });

      bumpServerCacheVersion();

      writeAuditLog({
        userId: payload.userId,
        companyId: employee.companyId,
        action: 'UPDATE',
        module: 'EMPLOYEE',
        recordId: employee.id,
        details: {
          message: `Quyết định ${type === 'PROMOTION' ? 'bổ nhiệm' : 'điều chuyển'} nhân viên ${employee.fullName} (${employee.employeeCode}) hiệu lực ${effectiveDate}`,
          employeeCode: employee.employeeCode,
          fullName: employee.fullName,
          type: type || 'TRANSFER',
          effectiveDate,
          notes: notes?.trim() || '',
        },
        req,
      });

      bumpServerCacheVersion();
    return NextResponse.json(updated);
    }

    if (!payload.isSystemAdmin && payload.activeCompanyId !== employee.companyId) {
      return NextResponse.json({ error: 'Bạn không có quyền sửa nhân viên này' }, { status: 403 });
    }

    const adminOnlyProfileFields = new Set<string>([
      'employeeCode',
      'fullName',
      'staffGroup',
      'staffSubGroup',
      'branchId',
      'departmentId',
      'positionId',
      'jobTitleId',
      'workArea',
    ]);

    const editableFields = [
      'employeeCode', 'fullName', 'dob', 'gender', 'ethnicity', 'religion', 'nationality', 'phone', 'email',
      'addressPermanent', 'addressCurrent', 'emergencyContact', 'cccdNumber', 'cccdDate',
      'cccdPlace', 'cccdExpiry', 'driverLicenseNumber', 'driverLicenseClass',
      'driverLicenseDate', 'driverLicenseExpiry', 'driverLicensePlace', 'staffGroup', 'staffSubGroup', 'branchId',
      'departmentId', 'positionId', 'jobTitleId', 'workArea', 'managerId', 'educationLevel', 'trainingLevel',
      'trainingPlace', 'graduationYear', 'graduationType', 'maritalStatus', 'notes',
      'resignationDate', 'resignationType', 'resignationReason',
    ] as const;
    const updateData: Record<string, unknown> = {};
    for (const field of editableFields) {
      if (!payload.isSystemAdmin && adminOnlyProfileFields.has(field)) {
        continue;
      }
      if (Object.prototype.hasOwnProperty.call(body, field)) {
        updateData[field] = body[field] === '' ? null : body[field];
      }
    }

    if ('workArea' in updateData) {
      const trimmedArea = typeof body.workArea === 'string' ? body.workArea.trim() : '';
      if (!trimmedArea) {
        return NextResponse.json({ error: 'Khu vực công tác không được để trống' }, { status: 400 });
      }
      updateData.workArea = trimmedArea;
    }

    if ('staffSubGroup' in updateData) {
      if (typeof updateData.staffSubGroup === 'string' && updateData.staffSubGroup.trim()) {
        updateData.staffSubGroup = updateData.staffSubGroup.trim().toLocaleUpperCase('vi-VN');
      } else {
        updateData.staffSubGroup = null;
      }
      updateData.staffGroup = deriveBaseStaffGroup(
        updateData.staffSubGroup as string | null,
        (updateData.staffGroup || employee.staffGroup || 'DRIVER') as string
      );
    } else if ('staffGroup' in updateData && typeof updateData.staffGroup === 'string') {
      updateData.staffGroup = deriveBaseStaffGroup(null, updateData.staffGroup);
    }
    if (
      typeof updateData.resignationType === 'string' &&
      ['RESIGNED', 'TERMINATED'].includes(updateData.resignationType) &&
      ['RESIGNED', 'TERMINATED', 'NGHỈ VIỆC'].includes(employee.status)
    ) {
      updateData.status = updateData.resignationType;
    }
    if ('employeeCode' in updateData) {
      const nextCode = typeof updateData.employeeCode === 'string' ? updateData.employeeCode.trim().toUpperCase() : '';
      if (!nextCode) {
        return NextResponse.json({ error: 'Mã nhân viên không được để trống' }, { status: 400 });
      }
      if (nextCode !== employee.employeeCode) {
        const existingCodeEmp = await prisma.employee.findFirst({
          where: {
            companyId: employee.companyId,
            employeeCode: nextCode,
            id: { not: params.id },
          },
          select: { fullName: true },
        });
        if (existingCodeEmp) {
          return NextResponse.json(
            { error: `Mã nhân viên "${nextCode}" đã được sử dụng cho nhân viên ${existingCodeEmp.fullName}. Vui lòng chọn mã khác.` },
            { status: 400 }
          );
        }
      }
      updateData.employeeCode = nextCode;
    }
    if ('fullName' in updateData && typeof updateData.fullName === 'string') {
      updateData.fullName = formatPersonName(updateData.fullName);
    }

    const effectiveStaffGroup = (updateData.staffGroup || employee.staffGroup || 'DRIVER') as string;
    const effectiveDeptId = ('departmentId' in updateData ? updateData.departmentId : employee.departmentId) as
      | string
      | null;
    if (effectiveStaffGroup === 'DRIVER' && !effectiveDeptId) {
      const phongDieuHanh = await prisma.catalog.findFirst({
        where: { type: 'DEPARTMENT', code: 'PB_PHONG_DIEU_HANH' },
        select: { id: true },
      });
      if (phongDieuHanh) {
        updateData.departmentId = phongDieuHanh.id;
      }
    }

    if ('graduationYear' in updateData && updateData.graduationYear !== null) {
      const year = Number(updateData.graduationYear);
      if (!Number.isInteger(year) || year < 1900 || year > new Date().getFullYear() + 10) {
        return NextResponse.json({ error: 'Năm tốt nghiệp không hợp lệ' }, { status: 400 });
      }
      updateData.graduationYear = year;
    }

    const effectiveCccd = (
      'cccdNumber' in updateData ? updateData.cccdNumber : employee.cccdNumber
    ) as string | null;

    if (
      ('cccdNumber' in updateData || 'staffGroup' in updateData || 'staffSubGroup' in updateData) &&
      typeof effectiveCccd === 'string' &&
      effectiveCccd.trim()
    ) {
      const trimmedCccd = effectiveCccd.trim();
      const targetBaseGroup = normalizeStaffGroupToCode(effectiveStaffGroup, (updateData.employeeCode as string) || employee.employeeCode);
      const existingActiveList = await prisma.employee.findMany({
        where: {
          cccdNumber: trimmedCccd,
          id: { not: params.id },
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
        (emp) => normalizeStaffGroupToCode(emp.staffGroup, emp.employeeCode) === targetBaseGroup
      );

      if (sameGroupActive) {
        const compName = sameGroupActive.company?.name ? ` (thuộc ${sameGroupActive.company.name})` : '';
        const groupLabel = targetBaseGroup === 'OFFICE' ? 'Khối Văn phòng' : 'Khối Lái xe';
        return NextResponse.json(
          {
            error: `CẢNH BÁO TRÙNG CCCD CÙNG KHỐI (${groupLabel}): Số CCCD "${trimmedCccd}" đã được khai báo cho nhân viên ${sameGroupActive.fullName} [Mã NV: ${sameGroupActive.employeeCode}]${compName} đang làm việc ở cùng ${groupLabel}. Không thể lưu trùng khối nhân sự.`,
          },
          { status: 400 }
        );
      }
    }

    if (!Object.keys(updateData).length) {
      return NextResponse.json({ error: 'Không có thông tin hợp lệ để cập nhật' }, { status: 400 });
    }

    const updated = await prisma.employee.update({ where: { id: params.id }, data: updateData });
    if ('employeeCode' in updateData && updated.employeeCode !== employee.employeeCode) {
      await prisma.user.updateMany({
        where: { linkedEmployeeId: employee.id },
        data: { employeeCode: updated.employeeCode },
      });
    }
    if (isEmployeeOffboardedStatus(updated.status)) {
      await autoLockAccountsForEmployee(employee.id, payload.userId, req);
    }
    bumpServerCacheVersion();

    if ('resignationDate' in updateData || 'resignationType' in updateData || 'resignationReason' in updateData) {
      const existingOffboarding = await prisma.employmentHistory.findFirst({
        where: { employeeId: employee.id, type: 'OFFBOARDING' },
        orderBy: { createdAt: 'desc' },
      });
      if (existingOffboarding) {
        const nextEffDate = (updateData.resignationDate as string) || existingOffboarding.effectiveDate;
        const nextType = (updateData.resignationType as string) || employee.resignationType || employee.status;
        const nextReason =
          typeof updateData.resignationReason === 'string'
            ? updateData.resignationReason
            : employee.resignationReason || '';
        await prisma.employmentHistory.update({
          where: { id: existingOffboarding.id },
          data: {
            effectiveDate: nextEffDate,
            notes: nextReason
              ? `${nextType === 'TERMINATED' ? 'Sa thải' : 'Nghỉ việc'}: ${nextReason}`
              : existingOffboarding.notes,
          },
        });
      }
    }

    writeAuditLog({
      userId: payload.userId,
      companyId: employee.companyId,
      action: 'UPDATE',
      module: 'EMPLOYEE',
      recordId: employee.id,
      details: {
        message: `Cập nhật thông tin hồ sơ nhân viên ${updated.fullName} (${updated.employeeCode})`,
        employeeCode: updated.employeeCode,
        fullName: updated.fullName,
      },
      req,
    });

    bumpServerCacheVersion();
    return NextResponse.json(updated);
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
