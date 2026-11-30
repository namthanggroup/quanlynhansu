import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { verifyToken, parseAllowedBranchIds } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { writeAuditLog } from '@/lib/audit-log';
import { formatPersonName } from '@/lib/date-format';

export async function PUT(req: Request, props: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await props.params;
    const token = (await cookies()).get('token')?.value;
    const payload = token ? verifyToken(token) : null;
    if (!payload) return NextResponse.json({ error: 'Phiên đăng nhập đã hết hạn' }, { status: 401 });
    const current = await prisma.branch.findUnique({ where: { id } });
    if (!current) return NextResponse.json({ error: 'Không tìm thấy chi nhánh' }, { status: 404 });
    if (!payload.isSystemAdmin) {
      if (payload.activeCompanyId !== current.companyId) {
        return NextResponse.json({ error: 'Bạn không có quyền sửa chi nhánh này' }, { status: 403 });
      }
      const assignment = await prisma.userCompanyRole.findFirst({
        where: { userId: payload.userId, companyId: current.companyId },
        select: { permissions: true },
      });
      const allowedBranchIds = parseAllowedBranchIds(assignment?.permissions);
      if (allowedBranchIds.length > 0 && !allowedBranchIds.includes(current.id)) {
        return NextResponse.json({ error: 'Tài khoản của bạn không được phân quyền quản lý chi nhánh này' }, { status: 403 });
      }
    }
    const body = await req.json();
    const companyId = payload.isSystemAdmin ? body.companyId || current.companyId : current.companyId;
    const nextCode = payload.isSystemAdmin ? body.code?.toUpperCase().trim() : current.code;
    const nextName = payload.isSystemAdmin ? body.name?.trim() : current.name;
    if (!nextCode || !nextName) return NextResponse.json({ error: 'Mã và tên chi nhánh không được để trống' }, { status: 400 });
    if (!body.representativeName?.trim() && (!body.authorizedSignerName?.trim() || !body.authorizationDocument?.trim())) return NextResponse.json({ error: 'Nếu không có người đại diện, bắt buộc nhập người được ủy quyền và số văn bản ủy quyền' }, { status: 400 });
    const branch = await prisma.branch.update({ where: { id }, data: {
      companyId, code: nextCode, name: nextName, address: body.address?.trim() || null,
      phone: body.phone?.trim() || null, email: body.email?.trim() || null,
      representativeName: formatPersonName(body.representativeName) || null, representativeTitle: body.representativeTitle?.trim() || null,
      authorizedSignerName: formatPersonName(body.authorizedSignerName) || null, authorizedSignerTitle: body.authorizedSignerTitle?.trim() || null,
      authorizationDocument: body.authorizationDocument?.trim() || null,
    } });
    writeAuditLog({
      userId: payload.userId,
      companyId,
      action: 'UPDATE',
      module: 'BRANCH',
      recordId: branch.id,
      details: {
        message: `Cập nhật thông tin chi nhánh: ${branch.name} (${branch.code})`,
        code: branch.code,
        name: branch.name,
      },
      req,
    });
    return NextResponse.json(branch);
  } catch (error: any) {
    return NextResponse.json({ error: error.code === 'P2002' ? 'Mã chi nhánh đã tồn tại trong công ty' : error.message }, { status: error.code === 'P2002' ? 409 : 500 });
  }
}
