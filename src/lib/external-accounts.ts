import crypto from 'crypto';
import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import {
  hashPassword,
  parseAllowedBranchIds,
  serializeAllowedBranchIds,
} from '@/lib/auth';
import { writeAuditLog } from '@/lib/audit-log';
import { formatPersonName } from '@/lib/date-format';
import { invalidateDeviceSessionCache } from '@/lib/device-guard';
import { isEmployeeOffboardedStatus } from '@/lib/user-employee-link';

export const EXTERNAL_ALLOWED_ROLES = [
  'SYSTEM_ADMIN',
  'SUPERVISORY_BOARD',
  'DIRECTOR',
  'MARKETING_MANAGER',
  'MARKETING',
  'COMPANY_ADMIN',
  'HR',
  'DEPT_MANAGER',
  'ACCOUNTANT',
  'EMPLOYEE',
] as const;

export const EXTERNAL_ROLE_DESCRIPTIONS: Array<{ code: string; name: string; scope: string }> = [
  { code: 'SYSTEM_ADMIN', name: 'Quản trị hệ thống', scope: 'Toàn Tập đoàn (Full quyền)' },
  { code: 'SUPERVISORY_BOARD', name: 'Ban kiểm soát', scope: 'Xem đa công ty (Chỉ đọc)' },
  { code: 'DIRECTOR', name: 'Ban Giám đốc', scope: 'Xem dữ liệu đơn vị (Chỉ đọc)' },
  { code: 'MARKETING_MANAGER', name: 'Trưởng phòng Marketing', scope: 'Toàn Tập đoàn (Quản lý & sửa trạng thái Ứng cử viên)' },
  { code: 'MARKETING', name: 'Marketing', scope: 'Toàn Tập đoàn (Nhập Ứng cử viên)' },
  { code: 'COMPANY_ADMIN', name: 'Quản trị đơn vị', scope: 'Theo Công ty / Chi nhánh được gán' },
  { code: 'HR', name: 'Nhân sự', scope: 'Theo Công ty / Chi nhánh được gán' },
  { code: 'DEPT_MANAGER', name: 'Trưởng bộ phận', scope: 'Theo Công ty / Chi nhánh được gán' },
  { code: 'ACCOUNTANT', name: 'Kế toán', scope: 'Theo Công ty / Chi nhánh được gán' },
  { code: 'EMPLOYEE', name: 'Nhân viên', scope: 'Theo Công ty / Chi nhánh được gán' },
];

const ROLE_VI_TO_CODE: Record<string, string> = {
  'QUẢN TRỊ HỆ THỐNG': 'SYSTEM_ADMIN',
  'BAN KIỂM SOÁT': 'SUPERVISORY_BOARD',
  'GIÁM ĐỐC': 'DIRECTOR',
  'BAN GIÁM ĐỐC': 'DIRECTOR',
  'TRƯỞNG PHÒNG MARKETING': 'MARKETING_MANAGER',
  'MARKETING': 'MARKETING',
  'QUẢN TRỊ CÔNG TY': 'COMPANY_ADMIN',
  'QUẢN TRỊ ĐƠN VỊ': 'COMPANY_ADMIN',
  'NHÂN SỰ': 'HR',
  'TRƯỞNG PHÒNG': 'DEPT_MANAGER',
  'TRƯỞNG BỘ PHẬN': 'DEPT_MANAGER',
  'KẾ TOÁN': 'ACCOUNTANT',
  'NHÂN VIÊN': 'EMPLOYEE',
};

export function normalizeExternalRole(rawRole: unknown, fallback = ''): string {
  if (typeof rawRole !== 'string' || !rawRole.trim()) return fallback;
  const upper = rawRole.trim().toLocaleUpperCase('vi-VN');
  if ((EXTERNAL_ALLOWED_ROLES as readonly string[]).includes(upper)) return upper;
  if (ROLE_VI_TO_CODE[upper]) return ROLE_VI_TO_CODE[upper];
  return upper;
}

export function verifyExternalApiKey(req: Request): NextResponse | null {
  const configuredKey = (process.env.EXTERNAL_API_KEY || '').trim();
  if (!configuredKey) {
    return NextResponse.json(
      {
        success: false,
        error: 'Máy chủ chưa cấu hình EXTERNAL_API_KEY.',
        code: 'API_KEY_NOT_CONFIGURED',
      },
      { status: 500 }
    );
  }

  let providedKey = (req.headers.get('x-api-key') || '').trim();
  if (!providedKey) {
    const authHeader = (req.headers.get('authorization') || '').trim();
    if (authHeader.toLowerCase().startsWith('bearer ')) {
      providedKey = authHeader.slice(7).trim();
    }
  }

  if (!providedKey) {
    return NextResponse.json(
      {
        success: false,
        error: 'Thiếu khóa xác thực API (Truyền qua header "x-api-key" hoặc "Authorization: Bearer <API_KEY>").',
        code: 'MISSING_API_KEY',
      },
      { status: 401 }
    );
  }

  const expectedBuf = Buffer.from(configuredKey, 'utf8');
  const providedBuf = Buffer.from(providedKey, 'utf8');
  if (
    expectedBuf.length !== providedBuf.length ||
    !crypto.timingSafeEqual(expectedBuf, providedBuf)
  ) {
    return NextResponse.json(
      {
        success: false,
        error: 'Khóa xác thực API (API Key) không hợp lệ.',
        code: 'INVALID_API_KEY',
      },
      { status: 401 }
    );
  }

  return null;
}

let cachedSystemActorId: string | null = null;

async function getSystemAuditActorId(): Promise<string | null> {
  if (cachedSystemActorId) return cachedSystemActorId;
  const sysUser = await prisma.user.findFirst({
    where: { isSystemAdmin: true },
    orderBy: { createdAt: 'asc' },
    select: { id: true },
  });
  cachedSystemActorId = sysUser?.id || null;
  return cachedSystemActorId;
}

export function extractExternalActorLabel(body?: Record<string, any> | null): string {
  const raw =
    body?.actor ||
    body?.nguoiThucHien ||
    body?.nguoiTao ||
    body?.updatedBy ||
    body?.createdBy ||
    '';
  const cleaned = String(raw || '').trim();
  return cleaned ? `External API (${cleaned})` : 'External API';
}

const USER_INCLUDE = {
  companyRoles: {
    include: {
      company: {
        select: {
          id: true,
          code: true,
          name: true,
          branches: {
            select: { id: true, code: true, name: true },
            orderBy: { name: 'asc' as const },
          },
        },
      },
    },
  },
  devices: {
    where: { deviceStatus: 'APPROVED' },
    select: { id: true, expiresAt: true, deviceName: true, lastSeenAt: true },
  },
  employee: {
    select: {
      id: true,
      employeeCode: true,
      fullName: true,
      phone: true,
      status: true,
      companyId: true,
      branchId: true,
    },
  },
};

export async function formatExternalAccount(user: any) {
  let linkedEmp = user.employee || null;
  if (!linkedEmp && user.linkedEmployeeId) {
    linkedEmp = await prisma.employee.findUnique({
      where: { id: user.linkedEmployeeId },
      select: {
        id: true,
        employeeCode: true,
        fullName: true,
        phone: true,
        status: true,
        companyId: true,
        branchId: true,
      },
    });
  }

  const now = new Date();
  const activeDevices = Array.isArray(user.devices)
    ? user.devices.filter((d: any) => !d.expiresAt || new Date(d.expiresAt) > now)
    : [];

  const isLinkedOffboarded = Boolean(linkedEmp && isEmployeeOffboardedStatus(linkedEmp.status));
  const effectiveIsActive =
    !user.isSystemAdmin && isLinkedOffboarded ? false : user.isActive !== false;

  const roles = Array.isArray(user.companyRoles)
    ? user.companyRoles.map((cr: any) => {
        const allowedBranchIds = parseAllowedBranchIds(cr.permissions);
        const companyBranches: Array<{ id: string; code: string; name: string }> =
          cr.company?.branches || [];
        const allowedBranches = companyBranches.filter((b) => allowedBranchIds.includes(b.id));
        return {
          companyId: cr.companyId,
          companyCode: cr.company?.code || '',
          companyName: cr.company?.name || '',
          role: cr.role,
          allBranches: allowedBranchIds.length === 0,
          allowedBranchIds,
          allowedBranchCodes: allowedBranches.map((b) => b.code),
        };
      })
    : [];

  const primaryRole = user.isSystemAdmin
    ? 'SYSTEM_ADMIN'
    : roles[0]?.role || 'EMPLOYEE';

  return {
    id: user.id,
    username: user.email,
    email: user.email,
    fullName: user.fullName,
    phone: user.phone || linkedEmp?.phone || null,
    isActive: effectiveIsActive,
    isLocked: !effectiveIsActive,
    isSystemAdmin: Boolean(user.isSystemAdmin),
    primaryRole,
    maxDevices: user.maxDevices ?? 1,
    approvedDeviceCount: activeDevices.length,
    linkedEmployeeId: linkedEmp?.id || user.linkedEmployeeId || null,
    employeeCode: linkedEmp?.employeeCode || user.employeeCode || null,
    linkedEmployeeName: linkedEmp?.fullName || null,
    linkedEmployeeStatus: linkedEmp?.status || null,
    isLinkedEmployeeOffboarded: isLinkedOffboarded,
    roles,
    lastLoginAt: user.lastLoginAt || null,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}

export async function findUserByIdentifier(params: {
  identifier?: string | null;
  id?: string | null;
  username?: string | null;
  email?: string | null;
  employeeCode?: string | null;
}): Promise<any | null> {
  const idVal = String(params.id || '').trim();
  const userVal = String(params.username || params.email || '').trim().toLowerCase();
  const empCodeVal = String(params.employeeCode || '').trim().toUpperCase();
  const rawIdent = String(params.identifier || '').trim();

  if (idVal) {
    const byId = await prisma.user.findUnique({ where: { id: idVal }, include: USER_INCLUDE });
    if (byId) return byId;
  }

  if (userVal) {
    const byEmail = await prisma.user.findUnique({ where: { email: userVal }, include: USER_INCLUDE });
    if (byEmail) return byEmail;
  }

  if (empCodeVal) {
    const byEmpCode = await prisma.user.findFirst({
      where: {
        OR: [
          { employeeCode: empCodeVal },
          { employee: { employeeCode: empCodeVal } },
        ],
      },
      include: USER_INCLUDE,
    });
    if (byEmpCode) return byEmpCode;

    const emp = await prisma.employee.findFirst({
      where: { employeeCode: empCodeVal },
      select: { id: true },
    });
    if (emp) {
      const byLinkedId = await prisma.user.findFirst({
        where: { linkedEmployeeId: emp.id },
        include: USER_INCLUDE,
      });
      if (byLinkedId) return byLinkedId;
    }
  }

  if (rawIdent) {
    // 1. Try UUID id
    const byId = await prisma.user.findUnique({ where: { id: rawIdent }, include: USER_INCLUDE });
    if (byId) return byId;

    // 2. Try username / email (lowercase)
    const lowerIdent = rawIdent.toLowerCase();
    const byEmail = await prisma.user.findUnique({
      where: { email: lowerIdent },
      include: USER_INCLUDE,
    });
    if (byEmail) return byEmail;

    // 3. Try employeeCode (uppercase)
    const upperIdent = rawIdent.toUpperCase();
    const byCode = await prisma.user.findFirst({
      where: {
        OR: [
          { employeeCode: upperIdent },
          { employee: { employeeCode: upperIdent } },
        ],
      },
      include: USER_INCLUDE,
    });
    if (byCode) return byCode;

    const emp = await prisma.employee.findFirst({
      where: { employeeCode: upperIdent },
      select: { id: true },
    });
    if (emp) {
      const byLinked = await prisma.user.findFirst({
        where: { linkedEmployeeId: emp.id },
        include: USER_INCLUDE,
      });
      if (byLinked) return byLinked;
    }
  }

  return null;
}

async function resolveLinkedEmployee(body: Record<string, any>, fallbackEmpId?: string | null) {
  const explicitLinkedId =
    body.linkedEmployeeId !== undefined ? String(body.linkedEmployeeId || '').trim() : undefined;
  const rawEmpCode =
    body.employeeCode !== undefined
      ? String(body.employeeCode || '').trim().toUpperCase()
      : body.maNhanVien !== undefined
      ? String(body.maNhanVien || '').trim().toUpperCase()
      : body.msnv !== undefined
      ? String(body.msnv || '').trim().toUpperCase()
      : undefined;

  if (explicitLinkedId === '' || rawEmpCode === '') {
    // Explicitly unlinking employee
    if (!explicitLinkedId && !rawEmpCode) {
      return { emp: null, error: null };
    }
  }

  if (explicitLinkedId) {
    const emp = await prisma.employee.findUnique({
      where: { id: explicitLinkedId },
      select: {
        id: true,
        employeeCode: true,
        fullName: true,
        phone: true,
        email: true,
        status: true,
        companyId: true,
        branchId: true,
      },
    });
    if (!emp) return { emp: null, error: `Không tìm thấy nhân viên với ID "${explicitLinkedId}".` };
    return { emp, error: null };
  }

  if (rawEmpCode) {
    const emp = await prisma.employee.findFirst({
      where: { employeeCode: rawEmpCode },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        employeeCode: true,
        fullName: true,
        phone: true,
        email: true,
        status: true,
        companyId: true,
        branchId: true,
      },
    });
    if (!emp) {
      return { emp: null, error: `Không tìm thấy hồ sơ nhân viên có mã "${rawEmpCode}" trên hệ thống Nhân sự.` };
    }
    return { emp, error: null };
  }

  if (fallbackEmpId) {
    const emp = await prisma.employee.findUnique({
      where: { id: fallbackEmpId },
      select: {
        id: true,
        employeeCode: true,
        fullName: true,
        phone: true,
        email: true,
        status: true,
        companyId: true,
        branchId: true,
      },
    });
    return { emp, error: null };
  }

  return { emp: null, error: null };
}

async function resolveCompanyAndBranches(params: {
  role: string;
  body: Record<string, any>;
  inferredCompanyId?: string | null;
  inferredBranchId?: string | null;
  existingCompanyId?: string | null;
  existingPermissions?: string | null;
}) {
  const { role, body, inferredCompanyId, inferredBranchId, existingCompanyId, existingPermissions } = params;
  const isTargetSystemAdmin = role === 'SYSTEM_ADMIN';
  const isTargetSupervisory = role === 'SUPERVISORY_BOARD';
  const isTargetMarketing = role === 'MARKETING' || role === 'MARKETING_MANAGER';

  if (isTargetSystemAdmin) {
    return {
      isTargetSystemAdmin: true,
      isTargetSupervisory: false,
      isTargetMarketing: false,
      targetCompanyId: null as string | null,
      multiCompanyIds: [] as string[],
      permissions: null as string | null,
      error: null as string | null,
    };
  }

  const allCompanies = await prisma.company.findMany({
    include: { branches: { select: { id: true, code: true, name: true } } },
  });

  if (isTargetMarketing) {
    return {
      isTargetSystemAdmin: false,
      isTargetSupervisory: false,
      isTargetMarketing: true,
      targetCompanyId: allCompanies[0]?.id || null,
      multiCompanyIds: allCompanies.map((c) => c.id),
      permissions: null,
      error: null,
    };
  }

  if (isTargetSupervisory) {
    let selectedIds: string[] = [];
    if (body.allCompanies === true) {
      selectedIds = allCompanies.map((c) => c.id);
    } else {
      const rawRefs: string[] = Array.isArray(body.companyIds)
        ? body.companyIds.map((x: any) => String(x || '').trim()).filter(Boolean)
        : Array.isArray(body.companyCodes)
        ? body.companyCodes.map((x: any) => String(x || '').trim()).filter(Boolean)
        : body.companyId || body.companyCode || body.maCongTy
        ? [String(body.companyId || body.companyCode || body.maCongTy).trim()]
        : [];

      if (rawRefs.length === 0 && existingCompanyId) {
        selectedIds = [existingCompanyId];
      } else if (rawRefs.length === 0) {
        selectedIds = allCompanies.map((c) => c.id);
      } else {
        for (const ref of rawRefs) {
          const found = allCompanies.find(
            (c) => c.id === ref || c.code.toUpperCase() === ref.toUpperCase()
          );
          if (found && !selectedIds.includes(found.id)) {
            selectedIds.push(found.id);
          }
        }
      }
    }

    if (selectedIds.length === 0) {
      return {
        isTargetSystemAdmin: false,
        isTargetSupervisory: true,
        isTargetMarketing: false,
        targetCompanyId: null,
        multiCompanyIds: [],
        permissions: null,
        error: 'Không tìm thấy công ty hợp lệ cho vai trò Ban kiểm soát (SUPERVISORY_BOARD).',
      };
    }

    return {
      isTargetSystemAdmin: false,
      isTargetSupervisory: true,
      isTargetMarketing: false,
      targetCompanyId: selectedIds[0],
      multiCompanyIds: selectedIds,
      permissions: null,
      error: null,
    };
  }

  // Standard single-company scoped roles (COMPANY_ADMIN, HR, DIRECTOR, DEPT_MANAGER, ACCOUNTANT, EMPLOYEE)
  const rawCompRef = String(
    body.companyId ?? body.companyCode ?? body.maCongTy ?? ''
  ).trim();

  let company = null as (typeof allCompanies)[number] | null;
  if (rawCompRef) {
    company =
      allCompanies.find(
        (c) => c.id === rawCompRef || c.code.toUpperCase() === rawCompRef.toUpperCase()
      ) || null;
    if (!company) {
      return {
        isTargetSystemAdmin: false,
        isTargetSupervisory: false,
        isTargetMarketing: false,
        targetCompanyId: null,
        multiCompanyIds: [],
        permissions: null,
        error: `Không tìm thấy công ty có ID hoặc mã "${rawCompRef}". Gọi GET /api/external/accounts?meta=true để xem danh sách mã công ty.`,
      };
    }
  } else if (inferredCompanyId) {
    company = allCompanies.find((c) => c.id === inferredCompanyId) || null;
  } else if (existingCompanyId) {
    company = allCompanies.find((c) => c.id === existingCompanyId) || null;
  }

  if (!company) {
    return {
      isTargetSystemAdmin: false,
      isTargetSupervisory: false,
      isTargetMarketing: false,
      targetCompanyId: null,
      multiCompanyIds: [],
      permissions: null,
      error:
        'Thiếu thông tin Công ty (truyền "companyCode" hoặc "companyId", hoặc truyền "maNhanVien" để hệ thống tự suy ra công ty).',
    };
  }

  // Branch scope resolution
  const hasExplicitBranchInput =
    body.branchIds !== undefined ||
    body.branchCodes !== undefined ||
    body.maChiNhanh !== undefined ||
    body.allBranches !== undefined;

  let permissions: string | null = null;
  if (body.allBranches === true) {
    permissions = null;
  } else if (hasExplicitBranchInput) {
    const rawBranches: string[] = Array.isArray(body.branchIds)
      ? body.branchIds.map((x: any) => String(x || '').trim()).filter(Boolean)
      : Array.isArray(body.branchCodes)
      ? body.branchCodes.map((x: any) => String(x || '').trim()).filter(Boolean)
      : Array.isArray(body.maChiNhanh)
      ? body.maChiNhanh.map((x: any) => String(x || '').trim()).filter(Boolean)
      : body.maChiNhanh
      ? [String(body.maChiNhanh).trim()]
      : [];

    const matchedBranchIds: string[] = [];
    for (const bref of rawBranches) {
      const bFound = company.branches.find(
        (b) => b.id === bref || b.code.toUpperCase() === bref.toUpperCase()
      );
      if (!bFound) {
        return {
          isTargetSystemAdmin: false,
          isTargetSupervisory: false,
          isTargetMarketing: false,
          targetCompanyId: null,
          multiCompanyIds: [],
          permissions: null,
          error: `Chi nhánh "${bref}" không tồn tại hoặc không thuộc công ty ${company.code} (${company.name}).`,
        };
      }
      if (!matchedBranchIds.includes(bFound.id)) {
        matchedBranchIds.push(bFound.id);
      }
    }
    permissions = serializeAllowedBranchIds(matchedBranchIds);
  } else if (existingCompanyId && existingCompanyId === company.id && existingPermissions !== undefined) {
    permissions = existingPermissions;
  } else if (inferredBranchId && company.branches.some((b) => b.id === inferredBranchId)) {
    permissions = serializeAllowedBranchIds([inferredBranchId]);
  }

  return {
    isTargetSystemAdmin: false,
    isTargetSupervisory: false,
    isTargetMarketing: false,
    targetCompanyId: company.id,
    multiCompanyIds: [company.id],
    permissions,
    error: null,
  };
}

export async function handleExternalGetAccounts(req: Request) {
  const { searchParams } = new URL(req.url);

  if (searchParams.get('meta') === 'true') {
    const companies = await prisma.company.findMany({
      select: {
        id: true,
        code: true,
        name: true,
        branches: {
          select: { id: true, code: true, name: true, status: true },
          orderBy: { code: 'asc' },
        },
      },
      orderBy: { code: 'asc' },
    });

    return NextResponse.json({
      success: true,
      roles: EXTERNAL_ROLE_DESCRIPTIONS,
      companies,
    });
  }

  const singleId = searchParams.get('id');
  const singleUsername =
    searchParams.get('username') || searchParams.get('email') || searchParams.get('tenDangNhap');
  const singleEmpCode =
    searchParams.get('maNhanVien') ||
    searchParams.get('employeeCode') ||
    searchParams.get('msnv');

  if (singleId || singleUsername || singleEmpCode) {
    const user = await findUserByIdentifier({
      id: singleId,
      username: singleUsername,
      employeeCode: singleEmpCode,
    });
    if (!user) {
      return NextResponse.json({
        success: true,
        exists: false,
        account: null,
      });
    }
    return NextResponse.json({
      success: true,
      exists: true,
      account: await formatExternalAccount(user),
    });
  }

  // Paginated list & search
  const search = (searchParams.get('search') || '').trim();
  const roleFilter = normalizeExternalRole(searchParams.get('role') || searchParams.get('vaiTro'));
  const companyFilter = (
    searchParams.get('companyCode') ||
    searchParams.get('companyId') ||
    searchParams.get('maCongTy') ||
    ''
  ).trim();
  const isActiveParam = searchParams.get('isActive');
  const page = Math.max(1, Number(searchParams.get('page')) || 1);
  const pageSize = Math.min(200, Math.max(1, Number(searchParams.get('pageSize')) || 50));

  const where: any = {};
  if (search) {
    where.OR = [
      { email: { contains: search.toLowerCase() } },
      { fullName: { contains: search } },
      { phone: { contains: search } },
      { employeeCode: { contains: search.toUpperCase() } },
    ];
  }
  if (isActiveParam === 'true') where.isActive = true;
  if (isActiveParam === 'false') where.isActive = false;
  if (roleFilter === 'SYSTEM_ADMIN') {
    where.isSystemAdmin = true;
  } else if (roleFilter) {
    where.companyRoles = { some: { role: roleFilter } };
  }
  if (companyFilter) {
    where.companyRoles = {
      some: {
        ...(roleFilter && roleFilter !== 'SYSTEM_ADMIN' ? { role: roleFilter } : {}),
        OR: [
          { companyId: companyFilter },
          { company: { code: companyFilter.toUpperCase() } },
        ],
      },
    };
  }

  const [total, users] = await Promise.all([
    prisma.user.count({ where }),
    prisma.user.findMany({
      where,
      include: USER_INCLUDE,
      orderBy: [{ isSystemAdmin: 'desc' }, { createdAt: 'desc' }],
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
  ]);

  const items = await Promise.all(users.map((u) => formatExternalAccount(u)));

  return NextResponse.json({
    success: true,
    total,
    page,
    pageSize,
    totalPages: Math.max(1, Math.ceil(total / pageSize)),
    items,
  });
}

export async function handleExternalCreateAccount(req: Request, body: Record<string, any>) {
  const { emp: linkedEmp, error: empErr } = await resolveLinkedEmployee(body);
  if (empErr) {
    return NextResponse.json({ success: false, error: empErr }, { status: 400 });
  }

  const rawUsername = String(
    body.username ??
      body.email ??
      body.tenDangNhap ??
      (linkedEmp?.employeeCode ? linkedEmp.employeeCode.toLowerCase() : '')
  )
    .trim()
    .toLowerCase();

  if (!rawUsername) {
    return NextResponse.json(
      {
        success: false,
        error: 'Bắt buộc truyền tên đăng nhập ("username" / "email") hoặc mã nhân viên ("maNhanVien").',
      },
      { status: 400 }
    );
  }

  const existingByUsername = await prisma.user.findUnique({
    where: { email: rawUsername },
    include: USER_INCLUDE,
  });
  if (existingByUsername) {
    return NextResponse.json(
      {
        success: false,
        alreadyExists: true,
        error: `Tài khoản "${rawUsername}" đã tồn tại trên hệ thống Nhân sự.`,
        account: await formatExternalAccount(existingByUsername),
      },
      { status: 409 }
    );
  }

  if (linkedEmp) {
    const existingByEmp = await prisma.user.findFirst({
      where: {
        OR: [
          { linkedEmployeeId: linkedEmp.id },
          { employeeCode: linkedEmp.employeeCode },
        ],
      },
      include: USER_INCLUDE,
    });
    if (existingByEmp) {
      return NextResponse.json(
        {
          success: false,
          alreadyExists: true,
          error: `Nhân viên "${linkedEmp.employeeCode}" đã được cấp tài khoản "${existingByEmp.email}" trước đó.`,
          account: await formatExternalAccount(existingByEmp),
        },
        { status: 409 }
      );
    }
  }

  const resolvedFullName = formatPersonName(
    String(body.fullName ?? body.hoTen ?? linkedEmp?.fullName ?? '').trim()
  );
  if (!resolvedFullName) {
    return NextResponse.json(
      {
        success: false,
        error: 'Bắt buộc truyền họ tên ("fullName" / "hoTen") hoặc mã nhân viên hợp lệ ("maNhanVien").',
      },
      { status: 400 }
    );
  }

  const role = normalizeExternalRole(body.role ?? body.vaiTro, 'EMPLOYEE');
  if (!(EXTERNAL_ALLOWED_ROLES as readonly string[]).includes(role)) {
    return NextResponse.json(
      {
        success: false,
        error: `Vai trò "${role}" không hợp lệ. Các vai trò hợp lệ: ${EXTERNAL_ALLOWED_ROLES.join(', ')}.`,
      },
      { status: 400 }
    );
  }

  const rawPassword = String(body.password ?? body.matKhau ?? '123123');
  if (rawPassword.length < 6) {
    return NextResponse.json(
      { success: false, error: 'Mật khẩu phải có ít nhất 6 ký tự.' },
      { status: 400 }
    );
  }

  const scope = await resolveCompanyAndBranches({
    role,
    body,
    inferredCompanyId: linkedEmp?.companyId || null,
    inferredBranchId: linkedEmp?.branchId || null,
  });
  if (scope.error) {
    return NextResponse.json({ success: false, error: scope.error }, { status: 400 });
  }

  const maxDevices = Math.min(
    20,
    Math.max(1, Number(body.maxDevices ?? body.soThietBiToiDa) || 1)
  );
  const isLinkedOffboarded = Boolean(linkedEmp && isEmployeeOffboardedStatus(linkedEmp.status));
  const initialIsActive =
    !scope.isTargetSystemAdmin && isLinkedOffboarded
      ? false
      : body.isActive !== undefined
      ? Boolean(body.isActive)
      : true;

  const created = await prisma.user.create({
    data: {
      email: rawUsername,
      fullName: resolvedFullName,
      phone: String(body.phone ?? body.soDienThoai ?? linkedEmp?.phone ?? '').trim() || null,
      passwordHash: hashPassword(rawPassword),
      isActive: initialIsActive,
      isSystemAdmin: scope.isTargetSystemAdmin,
      maxDevices,
      linkedEmployeeId: linkedEmp?.id || null,
      employeeCode: linkedEmp?.employeeCode || null,
      ...(scope.isTargetMarketing || scope.isTargetSupervisory
        ? {
            companyRoles: {
              create: scope.multiCompanyIds.map((cid) => ({
                companyId: cid,
                role,
                permissions: null,
              })),
            },
          }
        : !scope.isTargetSystemAdmin && scope.targetCompanyId
        ? {
            companyRoles: {
              create: {
                companyId: scope.targetCompanyId,
                role,
                permissions: scope.permissions,
              },
            },
          }
        : {}),
    },
    include: USER_INCLUDE,
  });

  const actorUserId = await getSystemAuditActorId();
  const actorLabel = extractExternalActorLabel(body);
  writeAuditLog({
    userId: actorUserId,
    companyId: scope.targetCompanyId,
    action: 'CREATE',
    module: 'USER',
    recordId: created.id,
    details: {
      source: 'EXTERNAL_API',
      actorName: actorLabel,
      message: `[${actorLabel}] Tạo tài khoản mới: ${created.fullName} (${created.email})${
        linkedEmp ? ` [Mã NV: ${linkedEmp.employeeCode}]` : ''
      } — Vai trò: ${role}`,
      username: created.email,
      fullName: created.fullName,
      employeeCode: linkedEmp?.employeeCode || null,
      role,
    },
    req,
  });

  return NextResponse.json(
    {
      success: true,
      alreadyExists: false,
      message: 'Tạo tài khoản trên hệ thống Nhân sự thành công.',
      defaultPassword: rawPassword,
      account: await formatExternalAccount(created),
    },
    { status: 201 }
  );
}

export async function handleExternalUpdateAccount(
  req: Request,
  targetUser: any,
  body: Record<string, any>
) {
  const { emp: linkedEmp, error: empErr } = await resolveLinkedEmployee(
    body,
    body.linkedEmployeeId === undefined &&
      body.employeeCode === undefined &&
      body.maNhanVien === undefined &&
      body.msnv === undefined
      ? targetUser.linkedEmployeeId || targetUser.employee?.id || null
      : null
  );
  if (empErr) {
    return NextResponse.json({ success: false, error: empErr }, { status: 400 });
  }

  const nextUsername =
    body.username !== undefined || body.email !== undefined || body.tenDangNhap !== undefined
      ? String(body.username ?? body.email ?? body.tenDangNhap ?? '')
          .trim()
          .toLowerCase()
      : targetUser.email;

  if (!nextUsername) {
    return NextResponse.json(
      { success: false, error: 'Tên tài khoản ("username" / "email") không được để trống.' },
      { status: 400 }
    );
  }

  if (nextUsername !== targetUser.email) {
    const dup = await prisma.user.findUnique({ where: { email: nextUsername } });
    if (dup && dup.id !== targetUser.id) {
      return NextResponse.json(
        { success: false, error: `Tên tài khoản "${nextUsername}" đã được sử dụng.` },
        { status: 409 }
      );
    }
  }

  const nextFullName = formatPersonName(
    String(
      body.fullName ?? body.hoTen ?? targetUser.fullName ?? linkedEmp?.fullName ?? ''
    ).trim()
  );
  if (!nextFullName) {
    return NextResponse.json(
      { success: false, error: 'Họ tên không được để trống.' },
      { status: 400 }
    );
  }

  const existingPrimaryRole = targetUser.isSystemAdmin
    ? 'SYSTEM_ADMIN'
    : targetUser.companyRoles?.[0]?.role || 'EMPLOYEE';
  const nextRole = normalizeExternalRole(body.role ?? body.vaiTro, existingPrimaryRole);
  if (!(EXTERNAL_ALLOWED_ROLES as readonly string[]).includes(nextRole)) {
    return NextResponse.json(
      {
        success: false,
        error: `Vai trò "${nextRole}" không hợp lệ. Các vai trò hợp lệ: ${EXTERNAL_ALLOWED_ROLES.join(', ')}.`,
      },
      { status: 400 }
    );
  }

  const rawNewPwd =
    body.password !== undefined || body.matKhau !== undefined
      ? String(body.password ?? body.matKhau ?? '')
      : '';
  if (rawNewPwd && rawNewPwd.length < 6) {
    return NextResponse.json(
      { success: false, error: 'Mật khẩu mới phải có ít nhất 6 ký tự.' },
      { status: 400 }
    );
  }

  const existingCompRole = targetUser.companyRoles?.[0] || null;
  const scope = await resolveCompanyAndBranches({
    role: nextRole,
    body,
    inferredCompanyId: linkedEmp?.companyId || null,
    inferredBranchId: linkedEmp?.branchId || null,
    existingCompanyId: existingCompRole?.companyId || null,
    existingPermissions: existingCompRole ? existingCompRole.permissions : undefined,
  });
  if (scope.error) {
    return NextResponse.json({ success: false, error: scope.error }, { status: 400 });
  }

  const nextMaxDevices =
    body.maxDevices !== undefined || body.soThietBiToiDa !== undefined
      ? Math.min(20, Math.max(1, Number(body.maxDevices ?? body.soThietBiToiDa) || 1))
      : targetUser.maxDevices ?? 1;

  const isLinkedOffboarded = Boolean(linkedEmp && isEmployeeOffboardedStatus(linkedEmp.status));
  const nextIsActive =
    !scope.isTargetSystemAdmin && isLinkedOffboarded
      ? false
      : body.isActive !== undefined
      ? Boolean(body.isActive)
      : targetUser.isActive !== false;

  const nextPhone =
    body.phone !== undefined || body.soDienThoai !== undefined
      ? String(body.phone ?? body.soDienThoai ?? '').trim() || null
      : targetUser.phone;

  await prisma.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: targetUser.id },
      data: {
        email: nextUsername,
        fullName: nextFullName,
        phone: nextPhone,
        isActive: nextIsActive,
        isSystemAdmin: scope.isTargetSystemAdmin,
        maxDevices: nextMaxDevices,
        linkedEmployeeId: linkedEmp ? linkedEmp.id : null,
        employeeCode: linkedEmp ? linkedEmp.employeeCode : null,
        ...(rawNewPwd ? { passwordHash: hashPassword(rawNewPwd) } : {}),
      },
    });

    if (nextUsername !== targetUser.email) {
      await tx.userDevice.updateMany({
        where: { userId: targetUser.id },
        data: { username: nextUsername },
      });
    }

    await tx.userCompanyRole.deleteMany({ where: { userId: targetUser.id } });
    if (scope.isTargetMarketing || scope.isTargetSupervisory) {
      for (const cid of scope.multiCompanyIds) {
        await tx.userCompanyRole.create({
          data: {
            userId: targetUser.id,
            companyId: cid,
            role: nextRole,
            permissions: null,
          },
        });
      }
    } else if (!scope.isTargetSystemAdmin && scope.targetCompanyId) {
      await tx.userCompanyRole.create({
        data: {
          userId: targetUser.id,
          companyId: scope.targetCompanyId,
          role: nextRole,
          permissions: scope.permissions,
        },
      });
    }
  });

  invalidateDeviceSessionCache(targetUser.id);

  const refreshed = await prisma.user.findUnique({
    where: { id: targetUser.id },
    include: USER_INCLUDE,
  });

  const actorUserId = await getSystemAuditActorId();
  const actorLabel = extractExternalActorLabel(body);
  writeAuditLog({
    userId: actorUserId,
    companyId: scope.targetCompanyId,
    action: 'UPDATE',
    module: 'USER',
    recordId: targetUser.id,
    details: {
      source: 'EXTERNAL_API',
      actorName: actorLabel,
      message: `[${actorLabel}] Cập nhật tài khoản: ${nextFullName} (${nextUsername}) — Vai trò: ${nextRole}`,
      username: nextUsername,
      fullName: nextFullName,
      role: nextRole,
      maxDevices: nextMaxDevices,
      isActive: nextIsActive,
    },
    req,
  });

  return NextResponse.json({
    success: true,
    message: 'Cập nhật thông tin tài khoản thành công.',
    account: refreshed ? await formatExternalAccount(refreshed) : null,
  });
}

export async function handleExternalPatchAccount(
  req: Request,
  targetUser: any,
  body: Record<string, any>
) {
  let action = String(body.action || '').trim().toUpperCase();
  if (!action) {
    if (
      body.newPassword !== undefined ||
      body.matKhauMoi !== undefined ||
      body.password !== undefined ||
      body.matKhau !== undefined
    ) {
      action = 'RESET_PASSWORD';
    } else if (body.isActive === false || body.locked === true) {
      action = 'LOCK';
    } else if (body.isActive === true || body.locked === false) {
      action = 'UNLOCK';
    }
  }

  const actorUserId = await getSystemAuditActorId();
  const actorLabel = extractExternalActorLabel(body);

  if (action === 'LOCK') {
    if (targetUser.isSystemAdmin) {
      return NextResponse.json(
        { success: false, error: 'Không được phép khóa tài khoản Quản trị Hệ thống (SYSTEM_ADMIN) qua External API.' },
        { status: 403 }
      );
    }

    const revokeDevices = Boolean(body.revokeDevices);
    await prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: targetUser.id },
        data: { isActive: false },
      });
      if (revokeDevices) {
        await tx.userDevice.updateMany({
          where: { userId: targetUser.id, deviceStatus: 'APPROVED' },
          data: {
            deviceStatus: 'REVOKED',
            revokeReason: `[${actorLabel}] Thu hồi thiết bị khi khóa tài khoản`,
            expiresAt: null,
          },
        });
      }
    });

    invalidateDeviceSessionCache(targetUser.id);

    const refreshed = await prisma.user.findUnique({
      where: { id: targetUser.id },
      include: USER_INCLUDE,
    });

    writeAuditLog({
      userId: actorUserId,
      companyId: targetUser.companyRoles?.[0]?.companyId || null,
      action: 'UPDATE',
      module: 'USER',
      recordId: targetUser.id,
      details: {
        source: 'EXTERNAL_API',
        actorName: actorLabel,
        message: `[${actorLabel}] Khóa tài khoản ${targetUser.fullName} (${targetUser.email})`,
        username: targetUser.email,
        isActive: false,
      },
      req,
    });

    return NextResponse.json({
      success: true,
      action: 'LOCK',
      message: `Đã khóa tài khoản "${targetUser.email}" thành công.`,
      account: refreshed ? await formatExternalAccount(refreshed) : null,
    });
  }

  if (action === 'UNLOCK') {
    const linkedEmp = targetUser.linkedEmployeeId
      ? await prisma.employee.findUnique({
          where: { id: targetUser.linkedEmployeeId },
          select: { id: true, employeeCode: true, fullName: true, status: true },
        })
      : targetUser.employee;

    if (linkedEmp && isEmployeeOffboardedStatus(linkedEmp.status)) {
      return NextResponse.json(
        {
          success: false,
          error: `Không thể mở khóa tài khoản: Nhân viên liên kết [${linkedEmp.employeeCode} - ${linkedEmp.fullName}] đang ở trạng thái Đã nghỉ việc / Sa thải.`,
        },
        { status: 400 }
      );
    }

    await prisma.user.update({
      where: { id: targetUser.id },
      data: { isActive: true },
    });

    invalidateDeviceSessionCache(targetUser.id);

    const refreshed = await prisma.user.findUnique({
      where: { id: targetUser.id },
      include: USER_INCLUDE,
    });

    writeAuditLog({
      userId: actorUserId,
      companyId: targetUser.companyRoles?.[0]?.companyId || null,
      action: 'UPDATE',
      module: 'USER',
      recordId: targetUser.id,
      details: {
        source: 'EXTERNAL_API',
        actorName: actorLabel,
        message: `[${actorLabel}] Mở khóa tài khoản ${targetUser.fullName} (${targetUser.email})`,
        username: targetUser.email,
        isActive: true,
      },
      req,
    });

    return NextResponse.json({
      success: true,
      action: 'UNLOCK',
      message: `Đã mở khóa tài khoản "${targetUser.email}" thành công.`,
      account: refreshed ? await formatExternalAccount(refreshed) : null,
    });
  }

  if (action === 'RESET_PASSWORD') {
    if (targetUser.isSystemAdmin && body.allowSystemAdminReset !== true) {
      return NextResponse.json(
        {
          success: false,
          error: 'Tài khoản Quản trị Hệ thống được bảo vệ; truyền thêm "allowSystemAdminReset": true nếu chắc chắn muốn đặt lại mật khẩu.',
        },
        { status: 403 }
      );
    }

    const newPassword = String(
      body.newPassword ?? body.matKhauMoi ?? body.password ?? body.matKhau ?? '123123'
    );
    if (newPassword.length < 6) {
      return NextResponse.json(
        { success: false, error: 'Mật khẩu mới phải có ít nhất 6 ký tự.' },
        { status: 400 }
      );
    }

    const revokeDevices = Boolean(body.revokeDevices);
    await prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: targetUser.id },
        data: { passwordHash: hashPassword(newPassword) },
      });
      if (revokeDevices) {
        await tx.userDevice.updateMany({
          where: { userId: targetUser.id, deviceStatus: 'APPROVED' },
          data: {
            deviceStatus: 'REVOKED',
            revokeReason: `[${actorLabel}] Thu hồi thiết bị khi reset mật khẩu`,
            expiresAt: null,
          },
        });
      }
    });

    invalidateDeviceSessionCache(targetUser.id);

    writeAuditLog({
      userId: actorUserId,
      companyId: targetUser.companyRoles?.[0]?.companyId || null,
      action: 'UPDATE',
      module: 'USER',
      recordId: targetUser.id,
      details: {
        source: 'EXTERNAL_API',
        actorName: actorLabel,
        message: `[${actorLabel}] Đặt lại mật khẩu cho tài khoản ${targetUser.fullName} (${targetUser.email})${
          revokeDevices ? ' — Đồng thời thu hồi toàn bộ thiết bị đang đăng nhập' : ''
        }`,
        username: targetUser.email,
        revokeDevices,
      },
      req,
    });

    return NextResponse.json({
      success: true,
      action: 'RESET_PASSWORD',
      username: targetUser.email,
      newPassword,
      revokedDevices: revokeDevices,
      message: `Đã đặt lại mật khẩu cho tài khoản "${targetUser.email}" thành công.`,
    });
  }

  if (action === 'REVOKE_DEVICES') {
    const res = await prisma.userDevice.updateMany({
      where: { userId: targetUser.id, deviceStatus: 'APPROVED' },
      data: {
        deviceStatus: 'REVOKED',
        revokeReason: `[${actorLabel}] Thu hồi toàn bộ thiết bị qua External API`,
        expiresAt: null,
      },
    });
    invalidateDeviceSessionCache(targetUser.id);

    writeAuditLog({
      userId: actorUserId,
      companyId: targetUser.companyRoles?.[0]?.companyId || null,
      action: 'UPDATE',
      module: 'USER',
      recordId: targetUser.id,
      details: {
        source: 'EXTERNAL_API',
        actorName: actorLabel,
        message: `[${actorLabel}] Thu hồi ${res.count} thiết bị đã cấp phép của tài khoản ${targetUser.fullName} (${targetUser.email})`,
        username: targetUser.email,
        revokedCount: res.count,
      },
      req,
    });

    return NextResponse.json({
      success: true,
      action: 'REVOKE_DEVICES',
      revokedCount: res.count,
      message: `Đã đăng xuất từ xa & thu hồi ${res.count} thiết bị của tài khoản "${targetUser.email}".`,
    });
  }

  return NextResponse.json(
    {
      success: false,
      error:
        'Thiếu hoặc sai trường "action". Các giá trị hợp lệ: "LOCK", "UNLOCK", "RESET_PASSWORD", "REVOKE_DEVICES".',
    },
    { status: 400 }
  );
}

export async function handleExternalDeleteAccount(
  req: Request,
  targetUser: any,
  opts?: { soft?: boolean; body?: Record<string, any> | null }
) {
  if (targetUser.isSystemAdmin) {
    return NextResponse.json(
      {
        success: false,
        error: 'Không được phép xóa hoặc vô hiệu hóa tài khoản Quản trị Hệ thống (SYSTEM_ADMIN) qua External API.',
      },
      { status: 403 }
    );
  }

  const actorUserId = await getSystemAuditActorId();
  const actorLabel = extractExternalActorLabel(opts?.body);

  if (opts?.soft) {
    await prisma.user.update({
      where: { id: targetUser.id },
      data: { isActive: false },
    });
    invalidateDeviceSessionCache(targetUser.id);

    writeAuditLog({
      userId: actorUserId,
      companyId: targetUser.companyRoles?.[0]?.companyId || null,
      action: 'UPDATE',
      module: 'USER',
      recordId: targetUser.id,
      details: {
        source: 'EXTERNAL_API',
        actorName: actorLabel,
        message: `[${actorLabel}] Vô hiệu hóa (khóa mềm) tài khoản ${targetUser.fullName} (${targetUser.email})`,
        username: targetUser.email,
        isActive: false,
      },
      req,
    });

    return NextResponse.json({
      success: true,
      deleted: false,
      locked: true,
      username: targetUser.email,
      message: `Đã khóa mềm (vô hiệu hóa) tài khoản "${targetUser.email}".`,
    });
  }

  await prisma.$transaction(async (tx) => {
    await tx.userDevice.deleteMany({ where: { userId: targetUser.id } });
    await tx.userCompanyRole.deleteMany({ where: { userId: targetUser.id } });
    await tx.appNotification.deleteMany({ where: { userId: targetUser.id } });
    await tx.auditLog.deleteMany({ where: { userId: targetUser.id } });
    await tx.employee.updateMany({ where: { userId: targetUser.id }, data: { userId: null } });
    await tx.user.delete({ where: { id: targetUser.id } });
  });

  invalidateDeviceSessionCache(targetUser.id);

  writeAuditLog({
    userId: actorUserId,
    companyId: targetUser.companyRoles?.[0]?.companyId || null,
    action: 'DELETE',
    module: 'USER',
    recordId: targetUser.id,
    details: {
      source: 'EXTERNAL_API',
      actorName: actorLabel,
      message: `[${actorLabel}] Xóa vĩnh viễn tài khoản ${targetUser.fullName} (${targetUser.email})`,
      username: targetUser.email,
      fullName: targetUser.fullName,
      employeeCode: targetUser.employeeCode || null,
    },
    req,
  });

  return NextResponse.json({
    success: true,
    deleted: true,
    username: targetUser.email,
    message: `Đã xóa vĩnh viễn tài khoản "${targetUser.email}" khỏi hệ thống Nhân sự.`,
  });
}
