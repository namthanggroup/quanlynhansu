import {
  UserSessionPayload,
  getAllowedBranchIdsForUser,
  getEffectiveBranchFilter,
  isMarketingRole,
  isSystemAdminAllScope,
  parseAllowedBranchIds,
} from '@/lib/auth';
import { formatVNDate } from '@/lib/date-format';

export function isCandidateCreatedTodayVN(createdAt?: string | Date | null): boolean {
  if (!createdAt) return false;
  const createdDay = formatVNDate(createdAt, '');
  const todayVN = formatVNDate(new Date(), '');
  return Boolean(createdDay && todayVN && createdDay === todayVN);
}

export type CandidateStatusCode =
  | 'CANDIDATE_PENDING'
  | 'CANDIDATE_CONTACTED'
  | 'CANDIDATE_SUBMITTED'
  | 'CANDIDATE_INTERVIEW_FAILED'
  | 'CANDIDATE_REJECTED';

export const CANDIDATE_STATUS_OPTIONS: Array<{
  value: CandidateStatusCode;
  label: string;
  shortLabel: string;
  description: string;
}> = [
  {
    value: 'CANDIDATE_PENDING',
    label: 'Chưa nộp hồ sơ',
    shortLabel: 'Chưa nộp hồ sơ',
    description: 'Mới tiếp nhận từ Marketing, chờ Nhân sự đơn vị liên hệ',
  },
  {
    value: 'CANDIDATE_CONTACTED',
    label: 'Đã liên hệ / Hẹn nộp',
    shortLabel: 'Đã liên hệ / Hẹn nộp',
    description: 'Nhân sự đơn vị đã gọi điện trao đổi hoặc hẹn ngày nộp hồ sơ',
  },
  {
    value: 'CANDIDATE_SUBMITTED',
    label: 'Đã nộp hồ sơ',
    shortLabel: 'Đã nộp hồ sơ',
    description: 'Ứng viên đã nộp hồ sơ thành công tại đơn vị (Tính tỉ lệ thành công)',
  },
  {
    value: 'CANDIDATE_INTERVIEW_FAILED',
    label: 'Đã phỏng vấn - Không đạt',
    shortLabel: 'Đã phỏng vấn - Không đạt',
    description: 'Ứng viên đã đến phỏng vấn / kiểm tra tay lái nhưng chưa đạt yêu cầu',
  },
  {
    value: 'CANDIDATE_REJECTED',
    label: 'Không nộp / Từ chối',
    shortLabel: 'Không nộp / Từ chối',
    description: 'Không liên lạc được hoặc ứng viên từ chối / không đến nộp hồ sơ',
  },
];

export function normalizeCandidateStatus(raw?: string | null): CandidateStatusCode {
  const s = String(raw || '').trim().toLocaleUpperCase('vi-VN');
  if (s === 'CANDIDATE_CONTACTED' || s === 'ĐÃ LIÊN HỆ / HẸN NỘP' || s === 'DA LIEN HE / HEN NOP') {
    return 'CANDIDATE_CONTACTED';
  }
  if (s === 'CANDIDATE_SUBMITTED' || s === 'ĐÃ NỘP HỒ SƠ' || s === 'DA NOP HO SO') {
    return 'CANDIDATE_SUBMITTED';
  }
  if (
    s === 'CANDIDATE_INTERVIEW_FAILED' ||
    s === 'ĐÃ PHỎNG VẤN - KHÔNG ĐẠT' ||
    s === 'DA PHONG VAN - KHONG DAT' ||
    s === 'ĐÃ PHỎNG VẤN – KHÔNG ĐẠT'
  ) {
    return 'CANDIDATE_INTERVIEW_FAILED';
  }
  if (s === 'CANDIDATE_REJECTED' || s === 'KHÔNG NỘP / TỪ CHỐI' || s === 'KHONG NOP / TU CHOI') {
    return 'CANDIDATE_REJECTED';
  }
  return 'CANDIDATE_PENDING';
}

export function getCandidateStatusLabel(raw?: string | null): string {
  const code = normalizeCandidateStatus(raw);
  const found = CANDIDATE_STATUS_OPTIONS.find((o) => o.value === code);
  return found ? found.label : 'Chưa nộp hồ sơ';
}

export function cleanPhoneNumber(raw?: string | null): string {
  return String(raw || '')
    .trim()
    .replace(/\s+/g, '');
}

export interface CandidateFilterInput {
  search?: string | null;
  status?: string | null;
  source?: string | null;
  companyId?: string | null;
  branchId?: string | null;
  fromDate?: string | null;
  toDate?: string | null;
}

export async function buildCandidateWhereClause(
  prisma: any,
  payload: UserSessionPayload,
  filters: CandidateFilterInput,
  includeStatusFilter = true
): Promise<any> {
  const andClauses: any[] = [];
  const isGlobal = Boolean(payload.isSystemAdmin || isMarketingRole(payload));

  const reqCompanyId = String(filters.companyId || '').trim();
  const reqBranchId = String(filters.branchId || '').trim();

  if (isGlobal) {
    let targetCompanyId = reqCompanyId;
    if (!targetCompanyId) {
      targetCompanyId = isSystemAdminAllScope(payload) ? 'ALL' : payload.activeCompanyId || 'ALL';
    }
    if (targetCompanyId && targetCompanyId !== 'ALL') {
      andClauses.push({ companyId: targetCompanyId });
    }

    let targetBranchId = reqBranchId;
    if (!targetBranchId && !reqCompanyId && !isSystemAdminAllScope(payload) && payload.activeBranchId) {
      targetBranchId = payload.activeBranchId;
    }
    if (targetBranchId && targetBranchId !== 'ALL') {
      andClauses.push({ branchId: targetBranchId });
    }
  } else if (payload.canViewAllCompanies) {
    // Ban kiểm soát đa công ty
    const roles = await prisma.userCompanyRole.findMany({
      where: { userId: payload.userId },
      select: { companyId: true },
    });
    const assignedCompanyIds: string[] = roles.map((r: any) => r.companyId);

    let targetCompanyId = reqCompanyId;
    if (!targetCompanyId) {
      targetCompanyId = isSystemAdminAllScope(payload) ? 'ALL' : payload.activeCompanyId || 'ALL';
    }

    if (targetCompanyId && targetCompanyId !== 'ALL' && assignedCompanyIds.includes(targetCompanyId)) {
      andClauses.push({ companyId: targetCompanyId });
    } else {
      andClauses.push({
        companyId: { in: assignedCompanyIds.length > 0 ? assignedCompanyIds : ['__NONE__'] },
      });
    }

    let targetBranchId = reqBranchId;
    if (!targetBranchId && !reqCompanyId && !isSystemAdminAllScope(payload) && payload.activeBranchId) {
      targetBranchId = payload.activeBranchId;
    }
    if (targetBranchId && targetBranchId !== 'ALL') {
      andClauses.push({ branchId: targetBranchId });
    }
  } else {
    // Nhân sự đơn vị / Quản trị công ty / Giám đốc đơn vị
    const effectiveCompanyId = payload.activeCompanyId;
    if (!effectiveCompanyId || effectiveCompanyId === 'ALL') {
      andClauses.push({ companyId: '__NONE__' });
    } else {
      andClauses.push({ companyId: effectiveCompanyId });
      const branchFilter = await getEffectiveBranchFilter(
        prisma,
        payload,
        effectiveCompanyId,
        reqBranchId || undefined
      );
      if (branchFilter) {
        andClauses.push({ branchId: branchFilter });
      }
    }
  }

  const fromDateRaw = String(filters.fromDate || '').trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(fromDateRaw)) {
    andClauses.push({
      createdAt: { gte: new Date(`${fromDateRaw}T00:00:00.000+07:00`) },
    });
  }

  const toDateRaw = String(filters.toDate || '').trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(toDateRaw)) {
    andClauses.push({
      createdAt: { lte: new Date(`${toDateRaw}T23:59:59.999+07:00`) },
    });
  }

  const search = String(filters.search || '').trim();
  if (search) {
    andClauses.push({
      OR: [
        { fullName: { contains: search } },
        { phone: { contains: search } },
        { source: { contains: search } },
        { marketingNotes: { contains: search } },
        { hrNotes: { contains: search } },
        { createdByName: { contains: search } },
        { handledByName: { contains: search } },
      ],
    });
  }

  const sourceRaw = String(filters.source || '').trim();
  if (sourceRaw && sourceRaw !== 'ALL') {
    andClauses.push({ source: sourceRaw });
  }

  if (includeStatusFilter) {
    const statusRaw = String(filters.status || '').trim();
    if (statusRaw && statusRaw !== 'ALL') {
      andClauses.push({ status: normalizeCandidateStatus(statusRaw) });
    }
  }

  return andClauses.length > 0 ? { AND: andClauses } : {};
}

export interface CandidateSummaryStats {
  total: number;
  pending: number;
  contacted: number;
  submitted: number;
  interviewFailed: number;
  rejected: number;
  successRate: number;
}

export interface CandidateUnitBreakdownItem extends CandidateSummaryStats {
  key: string;
  companyId: string;
  companyCode: string;
  companyName: string;
  branchId: string | null;
  branchCode: string | null;
  branchName: string | null;
  unitLabel: string;
}

export function computeCandidateAnalytics(rows: any[]): {
  summary: CandidateSummaryStats;
  unitBreakdown: CandidateUnitBreakdownItem[];
} {
  let pending = 0;
  let contacted = 0;
  let submitted = 0;
  let interviewFailed = 0;
  let rejected = 0;

  const unitMap = new Map<string, CandidateUnitBreakdownItem>();

  for (const row of rows) {
    const st = normalizeCandidateStatus(row.status);
    if (st === 'CANDIDATE_PENDING') pending++;
    else if (st === 'CANDIDATE_CONTACTED') contacted++;
    else if (st === 'CANDIDATE_SUBMITTED') submitted++;
    else if (st === 'CANDIDATE_INTERVIEW_FAILED') interviewFailed++;
    else if (st === 'CANDIDATE_REJECTED') rejected++;

    const companyId = row.companyId || '';
    const companyCode = row.company?.code || '';
    const companyName = row.company?.name || 'Chưa xác định';
    const branchId = row.branchId || null;
    const branchCode = row.branch?.code || null;
    const branchName = row.branch?.name || null;

    const key = branchId ? `BR:${branchId}` : `CO:${companyId}`;
    let item = unitMap.get(key);
    if (!item) {
      item = {
        key,
        companyId,
        companyCode,
        companyName,
        branchId,
        branchCode,
        branchName,
        unitLabel: branchName ? `CN ${branchName}` : companyName,
        total: 0,
        pending: 0,
        contacted: 0,
        submitted: 0,
        interviewFailed: 0,
        rejected: 0,
        successRate: 0,
      };
      unitMap.set(key, item);
    }

    item.total++;
    if (st === 'CANDIDATE_PENDING') item.pending++;
    else if (st === 'CANDIDATE_CONTACTED') item.contacted++;
    else if (st === 'CANDIDATE_SUBMITTED') item.submitted++;
    else if (st === 'CANDIDATE_INTERVIEW_FAILED') item.interviewFailed++;
    else if (st === 'CANDIDATE_REJECTED') item.rejected++;
  }

  const total = rows.length;
  const successRate = total > 0 ? Number(((submitted / total) * 100).toFixed(1)) : 0;

  const unitBreakdown = Array.from(unitMap.values())
    .map((u) => ({
      ...u,
      successRate: u.total > 0 ? Number(((u.submitted / u.total) * 100).toFixed(1)) : 0,
    }))
    .sort((a, b) => {
      if (b.total !== a.total) return b.total - a.total;
      return b.submitted - a.submitted;
    });

  return {
    summary: {
      total,
      pending,
      contacted,
      submitted,
      interviewFailed,
      rejected,
      successRate,
    },
    unitBreakdown,
  };
}

export async function getAvailableUnitsForCandidateUser(
  prisma: any,
  payload: UserSessionPayload
): Promise<{
  companies: Array<{ id: string; code: string; name: string }>;
  branches: Array<{ id: string; code: string; name: string; companyId: string; companyCode: string; companyName: string }>;
}> {
  const isGlobal = Boolean(payload.isSystemAdmin || isMarketingRole(payload));

  if (isGlobal) {
    const companies = await prisma.company.findMany({
      select: {
        id: true,
        code: true,
        name: true,
        branches: {
          select: { id: true, code: true, name: true },
          orderBy: { name: 'asc' },
        },
      },
      orderBy: { name: 'asc' },
    });

    const flatBranches: Array<{
      id: string;
      code: string;
      name: string;
      companyId: string;
      companyCode: string;
      companyName: string;
    }> = [];

    for (const c of companies) {
      for (const b of c.branches || []) {
        flatBranches.push({
          id: b.id,
          code: b.code,
          name: b.name,
          companyId: c.id,
          companyCode: c.code,
          companyName: c.name,
        });
      }
    }

    return {
      companies: companies.map((c: any) => ({ id: c.id, code: c.code, name: c.name })),
      branches: flatBranches,
    };
  }

  if (payload.canViewAllCompanies) {
    const roles = await prisma.userCompanyRole.findMany({
      where: { userId: payload.userId },
      select: { companyId: true },
    });
    const assignedIds = roles.map((r: any) => r.companyId);
    const companies = await prisma.company.findMany({
      where: { id: { in: assignedIds.length > 0 ? assignedIds : ['__NONE__'] } },
      select: {
        id: true,
        code: true,
        name: true,
        branches: {
          select: { id: true, code: true, name: true },
          orderBy: { name: 'asc' },
        },
      },
      orderBy: { name: 'asc' },
    });
    const flatBranches: any[] = [];
    for (const c of companies) {
      for (const b of c.branches || []) {
        flatBranches.push({
          id: b.id,
          code: b.code,
          name: b.name,
          companyId: c.id,
          companyCode: c.code,
          companyName: c.name,
        });
      }
    }
    return {
      companies: companies.map((c: any) => ({ id: c.id, code: c.code, name: c.name })),
      branches: flatBranches,
    };
  }

  // Unit HR / Company Admin / Director
  const companyId = payload.activeCompanyId;
  if (!companyId || companyId === 'ALL') {
    return { companies: [], branches: [] };
  }

  const company = await prisma.company.findUnique({
    where: { id: companyId },
    select: {
      id: true,
      code: true,
      name: true,
      branches: {
        select: { id: true, code: true, name: true },
        orderBy: { name: 'asc' },
      },
    },
  });

  if (!company) {
    return { companies: [], branches: [] };
  }

  const allowedBranchIds = await getAllowedBranchIdsForUser(prisma, payload, companyId);
  const filteredBranches =
    allowedBranchIds.length > 0
      ? (company.branches || []).filter((b: any) => allowedBranchIds.includes(b.id))
      : company.branches || [];

  return {
    companies: [{ id: company.id, code: company.code, name: company.name }],
    branches: filteredBranches.map((b: any) => ({
      id: b.id,
      code: b.code,
      name: b.name,
      companyId: company.id,
      companyCode: company.code,
      companyName: company.name,
    })),
  };
}

export async function notifyAreaHrOnCandidateUpdate(
  prisma: any,
  params: {
    actorUserId: string;
    actorName: string;
    prevCandidate: {
      id: string;
      companyId: string;
      branchId: string | null;
      fullName: string;
      phone: string;
      source?: string | null;
      marketingNotes?: string | null;
      hrNotes?: string | null;
      status?: string | null;
      company?: { name?: string | null } | null;
      branch?: { name?: string | null } | null;
    };
    nextCandidate: {
      id: string;
      companyId: string;
      branchId: string | null;
      fullName: string;
      phone: string;
      source?: string | null;
      marketingNotes?: string | null;
      hrNotes?: string | null;
      status?: string | null;
      company?: { name?: string | null } | null;
      branch?: { name?: string | null } | null;
    };
  }
): Promise<void> {
  try {
    const { actorUserId, actorName, prevCandidate, nextCandidate } = params;
    const prevStatus = normalizeCandidateStatus(prevCandidate.status);
    const nextStatus = normalizeCandidateStatus(nextCandidate.status);

    const prevUnitLabel = prevCandidate.branch?.name
      ? `CN ${prevCandidate.branch.name}`
      : prevCandidate.company?.name || 'Đơn vị cũ';
    const nextUnitLabel = nextCandidate.branch?.name
      ? `CN ${nextCandidate.branch.name}`
      : nextCandidate.company?.name || 'Đơn vị tiếp nhận';

    const unitChanged =
      prevCandidate.companyId !== nextCandidate.companyId ||
      (prevCandidate.branchId || null) !== (nextCandidate.branchId || null);

    const changes: string[] = [];
    if (unitChanged) {
      changes.push(`Đơn vị: ${prevUnitLabel} → ${nextUnitLabel}`);
    }
    if (prevCandidate.fullName !== nextCandidate.fullName) {
      changes.push(`Họ tên: ${prevCandidate.fullName} → ${nextCandidate.fullName}`);
    }
    if (prevCandidate.phone !== nextCandidate.phone) {
      changes.push(`SĐT: ${prevCandidate.phone} → ${nextCandidate.phone}`);
    }
    if (String(prevCandidate.source || '').trim() !== String(nextCandidate.source || '').trim()) {
      changes.push(`Nguồn: ${nextCandidate.source || 'Đã xóa'}`);
    }
    if (
      String(prevCandidate.marketingNotes || '').trim() !==
      String(nextCandidate.marketingNotes || '').trim()
    ) {
      const notePreview = String(nextCandidate.marketingNotes || '').trim();
      changes.push(
        notePreview
          ? `Ghi chú: "${notePreview.length > 70 ? `${notePreview.slice(0, 70)}...` : notePreview}"`
          : 'Đã cập nhật ghi chú'
      );
    }
    if (prevStatus !== nextStatus) {
      changes.push(
        `Trạng thái: ${getCandidateStatusLabel(prevStatus)} → ${getCandidateStatusLabel(nextStatus)}`
      );
    }
    if (String(prevCandidate.hrNotes || '').trim() !== String(nextCandidate.hrNotes || '').trim()) {
      const hrPreview = String(nextCandidate.hrNotes || '').trim();
      if (hrPreview) {
        changes.push(
          `Ghi chú NS: "${hrPreview.length > 70 ? `${hrPreview.slice(0, 70)}...` : hrPreview}"`
        );
      }
    }

    if (changes.length === 0) return;

    const targetAreas: Array<{ companyId: string; branchId: string | null }> = [
      { companyId: nextCandidate.companyId, branchId: nextCandidate.branchId || null },
    ];
    if (unitChanged && prevCandidate.companyId) {
      targetAreas.push({
        companyId: prevCandidate.companyId,
        branchId: prevCandidate.branchId || null,
      });
    }

    const companyIds = Array.from(new Set(targetAreas.map((a) => a.companyId).filter(Boolean)));
    if (companyIds.length === 0) return;

    const [areaRoles, sysAdmins] = await Promise.all([
      prisma.userCompanyRole.findMany({
        where: {
          companyId: { in: companyIds },
          role: { in: ['HR', 'COMPANY_ADMIN'] },
          user: { isActive: true },
        },
        select: {
          userId: true,
          companyId: true,
          permissions: true,
        },
      }),
      prisma.user.findMany({
        where: { isSystemAdmin: true, isActive: true },
        select: { id: true },
      }),
    ]);

    // Map userId -> primary notification companyId
    const recipientCompanyMap = new Map<string, string>();

    for (const area of targetAreas) {
      for (const r of areaRoles) {
        if (r.companyId !== area.companyId) continue;
        if (r.userId === actorUserId) continue;
        const allowedBranches = parseAllowedBranchIds(r.permissions);
        const matchesBranch =
          allowedBranches.length === 0 ||
          !area.branchId ||
          allowedBranches.includes(area.branchId);
        if (matchesBranch && !recipientCompanyMap.has(r.userId)) {
          recipientCompanyMap.set(r.userId, nextCandidate.companyId);
        }
      }
    }

    for (const adm of sysAdmins) {
      if (adm.id !== actorUserId && !recipientCompanyMap.has(adm.id)) {
        recipientCompanyMap.set(adm.id, nextCandidate.companyId);
      }
    }

    if (recipientCompanyMap.size === 0) return;

    const title = unitChanged
      ? `Chuyển đơn vị ứng viên: ${nextCandidate.fullName}`
      : `Cập nhật ứng viên: ${nextCandidate.fullName} (${nextUnitLabel})`;
    const message = `${actorName} vừa cập nhật ứng viên ${nextCandidate.fullName} (${nextCandidate.phone}) · ${nextUnitLabel}: ${changes.join(' | ')}`;
    const link = `/candidates?search=${encodeURIComponent(nextCandidate.phone)}`;

    const notifRows = Array.from(recipientCompanyMap.entries()).map(([uid, compId]) => ({
      userId: uid,
      companyId: compId,
      title,
      message,
      link,
      isRead: false,
    }));

    await prisma.appNotification.createMany({
      data: notifRows,
    });
  } catch (err) {
    console.error('[notifyAreaHrOnCandidateUpdate] Failed:', err);
  }
}
