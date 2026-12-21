import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';

const JWT_SECRET = process.env.JWT_SECRET || 'nhansu_multicompany_secret_key_2026';

export interface UserSessionPayload {
  userId: string;
  email: string;
  fullName: string;
  isSystemAdmin: boolean;
  canViewAllCompanies?: boolean;
  activeCompanyId?: string;
  activeBranchId?: string | null;
  explicitCompanyScope?: boolean;
  roleInCompany?: string;
  permissions?: string[];
  deviceId?: string;
  hwFingerprint?: string;
  impersonatedByAdminId?: string;
  impersonatedByAdminEmail?: string;
  impersonatedByAdminName?: string;
}

export function isReadOnlyNoContractRole(role?: string | null): boolean {
  return role === 'DIRECTOR' || role === 'SUPERVISORY_BOARD';
}

export function isSystemAdminAllScope(payload: UserSessionPayload | null | undefined): boolean {
  if (!payload) return false;
  if (!payload.isSystemAdmin && !payload.canViewAllCompanies) return false;
  if (payload.activeCompanyId === 'ALL') return true;
  if (!payload.explicitCompanyScope) return true;
  return false;
}

export function isDirectorRole(payload: UserSessionPayload | null | undefined): boolean {
  return Boolean(payload && !payload.isSystemAdmin && isReadOnlyNoContractRole(payload.roleInCompany));
}

export function isMarketingRoleCode(role?: string | null): boolean {
  return role === 'MARKETING' || role === 'MARKETING_MANAGER';
}

export function isMarketingManagerRole(payload: UserSessionPayload | null | undefined): boolean {
  return Boolean(payload && !payload.isSystemAdmin && payload.roleInCompany === 'MARKETING_MANAGER');
}

export function isMarketingRole(payload: UserSessionPayload | null | undefined): boolean {
  return Boolean(payload && !payload.isSystemAdmin && isMarketingRoleCode(payload.roleInCompany));
}

export function getEffectiveCompanyId(payload: UserSessionPayload | null | undefined): string | null {
  if (!payload) return null;
  if (isSystemAdminAllScope(payload)) return 'ALL';
  return payload.activeCompanyId || null;
}

export function parseAllowedBranchIds(permissionsRaw: string | null | undefined): string[] {
  if (!permissionsRaw) return [];
  try {
    const parsed = JSON.parse(permissionsRaw);
    if (Array.isArray(parsed)) {
      return parsed
        .filter((x) => typeof x === 'string' && x.startsWith('branch:'))
        .map((x) => x.slice(7).trim())
        .filter(Boolean);
    }
    if (parsed && typeof parsed === 'object' && Array.isArray(parsed.branchIds)) {
      return parsed.branchIds.map((x: any) => String(x || '').trim()).filter(Boolean);
    }
  } catch {}
  return [];
}

export function serializeAllowedBranchIds(branchIds: string[] | null | undefined): string | null {
  if (!Array.isArray(branchIds) || branchIds.length === 0) return null;
  const cleaned = Array.from(new Set(branchIds.map((x) => String(x || '').trim()).filter(Boolean)));
  if (cleaned.length === 0) return null;
  return JSON.stringify({ branchIds: cleaned });
}

export function hashPassword(password: string): string {
  return bcrypt.hashSync(password, 10);
}

export function comparePassword(password: string, hash: string): boolean {
  return bcrypt.compareSync(password, hash);
}

export function generateToken(payload: UserSessionPayload): string {
  return jwt.sign(payload, JWT_SECRET, { expiresIn: '7d' });
}

export function verifyToken(token: string): UserSessionPayload | null {
  try {
    return jwt.verify(token, JWT_SECRET) as UserSessionPayload;
  } catch (error) {
    return null;
  }
}

export async function getAllowedBranchIdsForUser(
  prisma: any,
  payload: UserSessionPayload | null | undefined,
  companyId: string | null | undefined
): Promise<string[]> {
  if (!payload || payload.isSystemAdmin || !companyId || companyId === 'ALL') return [];
  const assignment = await prisma.userCompanyRole.findFirst({
    where: { userId: payload.userId, companyId },
    select: { permissions: true },
  });
  return parseAllowedBranchIds(assignment?.permissions);
}

export async function getEffectiveBranchFilter(
  prisma: any,
  payload: UserSessionPayload | null | undefined,
  companyId: string | null | undefined,
  requestedBranchId?: string | null
): Promise<string | { in: string[] } | undefined> {
  if (!payload || !companyId) return undefined;
  const isAllScope = isSystemAdminAllScope(payload) || companyId === 'ALL';
  const targetBranchId =
    requestedBranchId === 'ALL'
      ? ''
      : requestedBranchId || (!isAllScope ? payload.activeBranchId || '' : '');

  if (payload.isSystemAdmin || (payload.canViewAllCompanies && isAllScope)) {
    return targetBranchId || undefined;
  }

  const allowedBranchIds = await getAllowedBranchIdsForUser(prisma, payload, companyId);
  if (targetBranchId) {
    if (allowedBranchIds.length > 0 && !allowedBranchIds.includes(targetBranchId)) {
      return { in: allowedBranchIds };
    }
    return targetBranchId;
  }

  if (allowedBranchIds.length > 0) {
    return { in: allowedBranchIds };
  }

  return undefined;
}

export async function filterNotebookTasksByBranch<T extends { createdById?: string | null }>(
  prisma: any,
  payload: UserSessionPayload | null | undefined,
  companyId: string | null | undefined,
  tasks: T[],
  requestedBranchId?: string | null
): Promise<T[]> {
  if (!payload || !companyId || tasks.length === 0) return tasks;
  const branchFilter = await getEffectiveBranchFilter(prisma, payload, companyId, requestedBranchId);
  if (!branchFilter) return tasks;

  const targetBranches = new Set(
    typeof branchFilter === 'string' ? [branchFilter] : branchFilter.in
  );

  const roles = await prisma.userCompanyRole.findMany({
    where: { companyId },
    select: { userId: true, permissions: true },
  });

  const userBranchMap = new Map<string, string[]>();
  for (const r of roles) {
    userBranchMap.set(r.userId, parseAllowedBranchIds(r.permissions));
  }

  return tasks.filter((t) => {
    if (!t.createdById) return true;
    const creatorBranches = userBranchMap.get(t.createdById);
    if (!creatorBranches || creatorBranches.length === 0) {
      return true;
    }
    return creatorBranches.some((b) => targetBranches.has(b));
  });
}
