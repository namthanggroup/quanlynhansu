import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { prisma } from '@/lib/prisma';
import { hashPassword, verifyToken, parseAllowedBranchIds, serializeAllowedBranchIds } from '@/lib/auth';
import { writeAuditLog } from '@/lib/audit-log';
import { formatPersonName } from '@/lib/date-format';

const allowedRoles = [
  'SYSTEM_ADMIN',
  'SUPERVISORY_BOARD',
  'DIRECTOR',
  'MARKETING',
  'COMPANY_ADMIN',
  'HR',
  'DEPT_MANAGER',
  'ACCOUNTANT',
  'EMPLOYEE',
];

async function requireSystemAdmin() {
  const token = (await cookies()).get('token')?.value;
  const payload = token ? verifyToken(token) : null;
  return payload?.isSystemAdmin ? payload : null;
}

export async function GET() {
  const payload = await requireSystemAdmin();
  if (!payload) return NextResponse.json({ error: 'Chỉ Quản trị Hệ thống được quản lý tài khoản' }, { status: 403 });
  const users = await prisma.user.findMany({
    include: {
      companyRoles: {
        include: {
          company: {
            select: {
              id: true,
              code: true,
              name: true,
              branches: { select: { id: true, code: true, name: true }, orderBy: { name: 'asc' } },
            },
          },
        },
      },
      devices: {
        where: { deviceStatus: 'APPROVED' },
        select: { id: true, expiresAt: true },
      },
    },
    orderBy: [{ isSystemAdmin: 'desc' }, { fullName: 'asc' }],
  });
  const now = new Date();
  return NextResponse.json(
    users.map(({ passwordHash: _passwordHash, totpSecret: _totpSecret, recoveryCode: _recoveryCode, devices, ...user }) => ({
      ...user,
      isActive: user.isActive !== false,
      maxDevices: user.maxDevices ?? 1,
      approvedDeviceCount: (devices || []).filter((d) => !d.expiresAt || d.expiresAt > now).length,
      companyRoles: user.companyRoles.map((r) => ({
        ...r,
        allowedBranchIds: parseAllowedBranchIds(r.permissions),
      })),
    }))
  );
}

export async function POST(request: Request) {
  const payload = await requireSystemAdmin();
  if (!payload) return NextResponse.json({ error: 'Chỉ Quản trị Hệ thống được tạo tài khoản' }, { status: 403 });
  try {
    const body = await request.json();
    const email = body.email?.trim().toLowerCase();
    const isTargetSystemAdmin = body.role === 'SYSTEM_ADMIN' || body.isSystemAdmin === true;
    const isTargetSupervisory = body.role === 'SUPERVISORY_BOARD';
    const isTargetMarketing = body.role === 'MARKETING';
    if (!email || !body.fullName?.trim() || !body.password || !allowedRoles.includes(body.role)) {
      return NextResponse.json({ error: 'Vui lòng nhập đầy đủ họ tên, tên tài khoản, mật khẩu và vai trò' }, { status: 400 });
    }
    if (!isTargetSystemAdmin && !isTargetSupervisory && !isTargetMarketing && !body.companyId) {
      return NextResponse.json({ error: 'Vui lòng chọn công ty cho tài khoản' }, { status: 400 });
    }
    if (body.password.length < 6) return NextResponse.json({ error: 'Mật khẩu phải có ít nhất 6 ký tự' }, { status: 400 });

    let permissions: string | null = null;
    let supervisoryCompanyIds: string[] = [];
    let marketingCompanyIds: string[] = [];

    if (isTargetMarketing) {
      const allDbCompanies = await prisma.company.findMany({ select: { id: true } });
      marketingCompanyIds = allDbCompanies.map((c) => c.id);
    } else if (isTargetSupervisory) {
      const allDbCompanies = await prisma.company.findMany({ select: { id: true } });
      if (body.allCompanies === true) {
        supervisoryCompanyIds = allDbCompanies.map((c) => c.id);
      } else {
        const rawIds: string[] = Array.isArray(body.companyIds)
          ? body.companyIds.map((x: any) => String(x || '').trim()).filter(Boolean)
          : body.companyId
          ? [String(body.companyId).trim()]
          : [];
        const validSet = new Set(allDbCompanies.map((c) => c.id));
        supervisoryCompanyIds = Array.from(new Set(rawIds.filter((cid) => validSet.has(cid))));
      }
      if (supervisoryCompanyIds.length === 0) {
        return NextResponse.json(
          { error: 'Vui lòng chọn ít nhất 1 công ty cho tài khoản Ban kiểm soát' },
          { status: 400 }
        );
      }
    } else if (!isTargetSystemAdmin) {
      const company = await prisma.company.findUnique({
        where: { id: body.companyId },
        include: { branches: { select: { id: true } } },
      });
      if (!company) return NextResponse.json({ error: 'Công ty không tồn tại' }, { status: 400 });
      const validBranchIds = Array.isArray(body.branchIds)
        ? body.branchIds.filter((bid: string) => company.branches.some((b) => b.id === bid))
        : [];
      permissions = serializeAllowedBranchIds(validBranchIds);
    }

    const maxDevices = Math.min(20, Math.max(1, Number(body.maxDevices) || 1));

    const user = await prisma.user.create({
      data: {
        email,
        fullName: formatPersonName(body.fullName),
        phone: body.phone?.trim() || null,
        passwordHash: hashPassword(body.password),
        isSystemAdmin: isTargetSystemAdmin,
        maxDevices,
        ...(isTargetMarketing
          ? {
              companyRoles: {
                create: marketingCompanyIds.map((cid) => ({
                  companyId: cid,
                  role: 'MARKETING',
                  permissions: null,
                })),
              },
            }
          : isTargetSupervisory
          ? {
              companyRoles: {
                create: supervisoryCompanyIds.map((cid) => ({
                  companyId: cid,
                  role: 'SUPERVISORY_BOARD',
                  permissions: null,
                })),
              },
            }
          : !isTargetSystemAdmin && body.companyId
          ? { companyRoles: { create: { companyId: body.companyId, role: body.role, permissions } } }
          : {}),
      },
      include: { companyRoles: { include: { company: true } } },
    });
    const { passwordHash: _passwordHash, totpSecret: _totpSecret, recoveryCode: _recoveryCode, ...safeUser } = user;
    writeAuditLog({
      userId: payload.userId,
      companyId: isTargetMarketing
        ? marketingCompanyIds[0] || null
        : isTargetSupervisory
        ? supervisoryCompanyIds[0] || null
        : body.companyId || null,
      action: 'CREATE',
      module: 'USER',
      recordId: user.id,
      details: {
        message: `Tạo tài khoản mới: ${user.fullName} (${user.email}) - Vai trò: ${body.role}${
          isTargetMarketing
            ? ' (Toàn Tập đoàn - Chỉ truy cập Ứng cử viên)'
            : isTargetSupervisory
            ? ` (${supervisoryCompanyIds.length} công ty)`
            : ''
        }`,
        email: user.email,
        fullName: user.fullName,
        role: body.role,
        ...(isTargetSupervisory ? { companyCount: supervisoryCompanyIds.length } : {}),
      },
      req: request,
    });
    return NextResponse.json(safeUser, { status: 201 });
  } catch (error: any) {
    return NextResponse.json({ error: error.code === 'P2002' ? 'Tên tài khoản / Email này đã được sử dụng' : error.message }, { status: error.code === 'P2002' ? 409 : 500 });
  }
}
