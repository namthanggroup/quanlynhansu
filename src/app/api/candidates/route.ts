import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { prisma } from '@/lib/prisma';
import {
  verifyToken,
  isDirectorRole,
  isMarketingRole,
  getAllowedBranchIdsForUser,
} from '@/lib/auth';
import { extractIpAddress } from '@/lib/audit-log';
import { formatPersonName } from '@/lib/date-format';
import {
  buildCandidateWhereClause,
  cleanPhoneNumber,
  computeCandidateAnalytics,
  getAvailableUnitsForCandidateUser,
  normalizeCandidateStatus,
} from '@/lib/candidates';

export async function GET(req: Request) {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get('token')?.value;
    const payload = token ? verifyToken(token) : null;

    if (!payload) {
      return NextResponse.json({ error: 'Phiên đăng nhập đã hết hạn' }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const filters = {
      search: searchParams.get('search'),
      status: searchParams.get('status'),
      source: searchParams.get('source'),
      companyId: searchParams.get('companyId'),
      branchId: searchParams.get('branchId'),
      fromDate: searchParams.get('fromDate'),
      toDate: searchParams.get('toDate'),
    };

    const [baseWhere, scopeWithoutSourceWhere] = await Promise.all([
      buildCandidateWhereClause(prisma, payload, filters, false),
      buildCandidateWhereClause(prisma, payload, { ...filters, source: null }, false),
    ]);

    const [allMatchingRows, availableUnits, sourceRows] = await Promise.all([
      prisma.candidate.findMany({
        where: baseWhere,
        include: {
          company: { select: { id: true, code: true, name: true } },
          branch: { select: { id: true, code: true, name: true } },
        },
        orderBy: { createdAt: 'desc' },
      }),
      getAvailableUnitsForCandidateUser(prisma, payload),
      prisma.candidate.findMany({
        where: scopeWithoutSourceWhere,
        select: { source: true },
      }),
    ]);

    const distinctSources = Array.from(
      new Set(
        sourceRows
          .map((r) => String(r.source || '').trim())
          .filter(Boolean)
      )
    ).sort((a, b) => a.localeCompare(b, 'vi'));

    const normalizedRows = allMatchingRows.map((row) => ({
      ...row,
      status: normalizeCandidateStatus(row.status),
    }));

    const { summary, unitBreakdown } = computeCandidateAnalytics(normalizedRows);

    const statusFilter = String(filters.status || '').trim();
    const targetStatus =
      statusFilter && statusFilter !== 'ALL' ? normalizeCandidateStatus(statusFilter) : null;

    const items = targetStatus
      ? normalizedRows.filter((r) => r.status === targetStatus)
      : normalizedRows;

    return NextResponse.json({
      items,
      summary,
      unitBreakdown,
      availableUnits,
      distinctSources,
    });
  } catch (error: any) {
    return NextResponse.json(
      { error: error.message || 'Lỗi tải danh sách ứng cử viên' },
      { status: 500 }
    );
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

    if (isDirectorRole(payload)) {
      return NextResponse.json(
        { error: 'Tài khoản Giám đốc / Ban kiểm soát chỉ có quyền xem dữ liệu' },
        { status: 403 }
      );
    }

    if (!payload.isSystemAdmin && !isMarketingRole(payload)) {
      return NextResponse.json(
        { error: 'Tài khoản Nhân sự chỉ có quyền cập nhật trạng thái ứng cử viên, không có quyền tạo mới.' },
        { status: 403 }
      );
    }

    const body = await req.json();
    const fullName = formatPersonName(String(body.fullName || '').trim());
    const phone = cleanPhoneNumber(body.phone);
    const source = String(body.source || '').trim() || null;
    const marketingNotes = String(body.marketingNotes ?? body.notes ?? '').trim() || null;
    const rawBranchId = String(body.branchId || '').trim();
    const rawCompanyId = String(body.companyId || '').trim();

    if (!fullName) {
      return NextResponse.json({ error: 'Vui lòng nhập họ và tên ứng cử viên' }, { status: 400 });
    }
    if (!phone || phone.replace(/\D/g, '').length < 8) {
      return NextResponse.json({ error: 'Vui lòng nhập số điện thoại hợp lệ (ít nhất 8 chữ số)' }, { status: 400 });
    }
    if (!rawBranchId && !rawCompanyId) {
      return NextResponse.json({ error: 'Vui lòng chọn Đơn vị (Chi nhánh / Công ty) tiếp nhận ứng viên' }, { status: 400 });
    }

    let resolvedCompanyId = '';
    let resolvedCompanyName = '';
    let resolvedBranchId: string | null = null;
    let resolvedBranchName: string | null = null;

    if (rawBranchId) {
      const branch = await prisma.branch.findUnique({
        where: { id: rawBranchId },
        include: { company: { select: { id: true, name: true } } },
      });
      if (!branch || !branch.company) {
        return NextResponse.json({ error: 'Chi nhánh được chọn không tồn tại' }, { status: 400 });
      }
      resolvedCompanyId = branch.companyId;
      resolvedCompanyName = branch.company.name;
      resolvedBranchId = branch.id;
      resolvedBranchName = branch.name;
    } else {
      const company = await prisma.company.findUnique({
        where: { id: rawCompanyId },
        select: {
          id: true,
          name: true,
          branches: { select: { id: true, name: true } },
        },
      });
      if (!company) {
        return NextResponse.json({ error: 'Công ty được chọn không tồn tại' }, { status: 400 });
      }
      resolvedCompanyId = company.id;
      resolvedCompanyName = company.name;
      if (company.branches.length === 1) {
        resolvedBranchId = company.branches[0].id;
        resolvedBranchName = company.branches[0].name;
      }
    }

    // Kiểm tra phạm vi đơn vị cho tài khoản không phải Admin / Marketing
    if (!payload.isSystemAdmin && !isMarketingRole(payload)) {
      if (resolvedCompanyId !== payload.activeCompanyId) {
        return NextResponse.json(
          { error: 'Bạn chỉ được thêm ứng cử viên thuộc công ty mình đang phụ trách' },
          { status: 403 }
        );
      }
      const allowedBranchIds = await getAllowedBranchIdsForUser(prisma, payload, resolvedCompanyId);
      if (allowedBranchIds.length > 0 && (!resolvedBranchId || !allowedBranchIds.includes(resolvedBranchId))) {
        return NextResponse.json(
          { error: 'Bạn không có quyền thêm ứng cử viên cho chi nhánh này' },
          { status: 403 }
        );
      }
    }

    // Kiểm tra trùng SĐT đang chờ xử lý tại cùng đơn vị để chống bấm nhầm 2 lần
    const existingSamePhone = await prisma.candidate.findMany({
      where: { phone },
      select: {
        id: true,
        fullName: true,
        companyId: true,
        branchId: true,
        status: true,
        branch: { select: { name: true } },
        company: { select: { name: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 5,
    });

    const exactPendingDuplicate = existingSamePhone.find(
      (c) =>
        c.companyId === resolvedCompanyId &&
        (c.branchId || null) === resolvedBranchId &&
        normalizeCandidateStatus(c.status) === 'CANDIDATE_PENDING'
    );

    if (exactPendingDuplicate && !body.allowDuplicate) {
      return NextResponse.json(
        {
          error: `Số điện thoại ${phone} (${exactPendingDuplicate.fullName}) đang ở trạng thái "Chưa nộp hồ sơ" tại đơn vị này.`,
        },
        { status: 409 }
      );
    }

    const created = await prisma.candidate.create({
      data: {
        companyId: resolvedCompanyId,
        branchId: resolvedBranchId,
        fullName,
        phone,
        source,
        marketingNotes,
        status: 'CANDIDATE_PENDING',
        createdById: payload.userId,
        createdByName: payload.fullName,
      },
      include: {
        company: { select: { id: true, code: true, name: true } },
        branch: { select: { id: true, code: true, name: true } },
      },
    });

    const unitLabel = resolvedBranchName ? `CN ${resolvedBranchName}` : resolvedCompanyName;
    try {
      await prisma.auditLog.create({
        data: {
          userId: payload.userId,
          companyId: resolvedCompanyId,
          action: 'CREATE',
          module: 'CANDIDATE',
          recordId: created.id,
          ipAddress: extractIpAddress(req),
          detailsJson: JSON.stringify({
            message: `Thêm ứng cử viên mới: ${created.fullName} (${created.phone}) — Đơn vị: ${unitLabel}`,
            fullName: created.fullName,
            phone: created.phone,
            companyId: resolvedCompanyId,
            branchId: resolvedBranchId,
            nextStatus: 'CANDIDATE_PENDING',
            changes: [
              { label: 'Đơn vị tiếp nhận', to: unitLabel },
              ...(source ? [{ label: 'Nguồn ứng viên', to: source }] : []),
              ...(marketingNotes ? [{ label: 'Ghi chú (Marketing)', to: marketingNotes }] : []),
            ],
          }),
        },
      });
    } catch (logErr) {
      console.error('[Candidate Create AuditLog Error]:', logErr);
    }

    return NextResponse.json(
      {
        candidate: {
          ...created,
          status: normalizeCandidateStatus(created.status),
        },
        duplicateHistoryCount: existingSamePhone.length,
      },
      { status: 201 }
    );
  } catch (error: any) {
    return NextResponse.json(
      { error: error.message || 'Không thể tạo ứng cử viên' },
      { status: 500 }
    );
  }
}
