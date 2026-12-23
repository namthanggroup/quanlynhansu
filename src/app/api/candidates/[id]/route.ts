import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { prisma } from '@/lib/prisma';
import {
  verifyToken,
  isDirectorRole,
  isMarketingRole,
  isMarketingManagerRole,
  getAllowedBranchIdsForUser,
} from '@/lib/auth';
import { extractIpAddress, writeAuditLog } from '@/lib/audit-log';
import { formatPersonName } from '@/lib/date-format';
import {
  cleanPhoneNumber,
  getCandidateStatusLabel,
  isCandidateCreatedTodayVN,
  normalizeCandidateStatus,
  notifyAreaHrOnCandidateUpdate,
} from '@/lib/candidates';

function resolveActorRoleLabel(
  actor: {
    isSystemAdmin?: boolean | null;
    companyRoles?: Array<{ companyId: string; role: string }>;
  } | null,
  candidateCompanyId: string
): string {
  if (!actor) return 'Hệ thống';
  if (actor.isSystemAdmin) return 'Quản trị hệ thống';
  const roles = actor.companyRoles || [];
  if (roles.some((r) => r.role === 'MARKETING_MANAGER')) return 'Trưởng phòng Marketing';
  if (roles.some((r) => r.role === 'MARKETING')) return 'Marketing';
  if (roles.some((r) => r.role === 'SUPERVISORY_BOARD')) return 'Ban kiểm soát';
  if (roles.some((r) => r.role === 'DIRECTOR')) return 'Giám đốc';

  const matched = roles.find((r) => r.companyId === candidateCompanyId)?.role || roles[0]?.role || '';
  switch (matched) {
    case 'COMPANY_ADMIN':
      return 'Quản trị công ty';
    case 'HR':
      return 'Nhân sự đơn vị';
    case 'DEPT_MANAGER':
      return 'Quản lý phòng';
    case 'ACCOUNTANT':
      return 'Kế toán';
    default:
      return 'Nhân sự';
  }
}

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get('token')?.value;
    const payload = token ? verifyToken(token) : null;

    if (!payload) {
      return NextResponse.json({ error: 'Phiên đăng nhập đã hết hạn' }, { status: 401 });
    }

    const { id } = await context.params;
    const candidate = await prisma.candidate.findUnique({
      where: { id },
      include: {
        company: { select: { id: true, code: true, name: true } },
        branch: { select: { id: true, code: true, name: true } },
      },
    });

    if (!candidate) {
      return NextResponse.json({ error: 'Không tìm thấy ứng cử viên' }, { status: 404 });
    }

    const isGlobal = Boolean(payload.isSystemAdmin || isMarketingRole(payload));
    if (!isGlobal) {
      if (payload.canViewAllCompanies) {
        const assigned = await prisma.userCompanyRole.findMany({
          where: { userId: payload.userId },
          select: { companyId: true },
        });
        const assignedSet = new Set(assigned.map((r) => r.companyId));
        if (!assignedSet.has(candidate.companyId)) {
          return NextResponse.json(
            { error: 'Bạn không có quyền xem ứng cử viên thuộc đơn vị này' },
            { status: 403 }
          );
        }
      } else {
        if (candidate.companyId !== payload.activeCompanyId) {
          return NextResponse.json(
            { error: 'Ứng cử viên này không thuộc đơn vị bạn đang phụ trách' },
            { status: 403 }
          );
        }
        const allowedBranchIds = await getAllowedBranchIdsForUser(
          prisma,
          payload,
          candidate.companyId
        );
        if (
          allowedBranchIds.length > 0 &&
          candidate.branchId &&
          !allowedBranchIds.includes(candidate.branchId)
        ) {
          return NextResponse.json(
            { error: 'Bạn không có quyền xem ứng cử viên thuộc chi nhánh này' },
            { status: 403 }
          );
        }
      }
    }

    const rawLogs = await prisma.auditLog.findMany({
      where: { recordId: id },
      include: {
        user: {
          select: {
            id: true,
            email: true,
            fullName: true,
            isSystemAdmin: true,
            companyRoles: {
              select: { companyId: true, role: true },
            },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: 150,
    });

    const formattedLogs = rawLogs.map((log) => {
      let parsed: Record<string, any> = {};
      if (log.detailsJson) {
        try {
          parsed = JSON.parse(log.detailsJson);
        } catch {
          parsed = { message: log.detailsJson };
        }
      }

      const rawAction = String(log.action || '').trim().toUpperCase();
      const normAction =
        rawAction === 'CREATE' || rawAction === 'TẠO MỚI' || rawAction === 'TẠO'
          ? 'CREATE'
          : rawAction === 'IMPORT'
          ? 'IMPORT'
          : rawAction === 'DELETE' || rawAction === 'XÓA'
          ? 'DELETE'
          : 'UPDATE';

      const prevSt = parsed.prevStatus ? normalizeCandidateStatus(parsed.prevStatus) : null;
      const nextSt = parsed.nextStatus ? normalizeCandidateStatus(parsed.nextStatus) : null;
      const hasStatusChange = Boolean(prevSt && nextSt && prevSt !== nextSt);

      const eventType =
        normAction === 'CREATE'
          ? 'CREATE'
          : normAction === 'IMPORT'
          ? 'IMPORT'
          : hasStatusChange
          ? 'STATUS_CHANGE'
          : parsed.hrNotes !== undefined && (!Array.isArray(parsed.changes) || parsed.changes.length <= 1)
          ? 'HR_NOTE_UPDATE'
          : 'INFO_UPDATE';

      return {
        id: log.id,
        action: normAction,
        eventType,
        createdAt: log.createdAt,
        actorName: log.user?.fullName || 'Hệ thống',
        actorUsername: log.user?.email || '',
        actorRoleLabel: resolveActorRoleLabel(log.user, candidate.companyId),
        message: String(parsed.message || ''),
        prevStatus: prevSt,
        prevStatusLabel: prevSt ? getCandidateStatusLabel(prevSt) : null,
        nextStatus: nextSt,
        nextStatusLabel: nextSt ? getCandidateStatusLabel(nextSt) : null,
        hrNotes: parsed.hrNotes ?? null,
        changes: Array.isArray(parsed.changes) ? parsed.changes : [],
      };
    });

    const hasInitialCreationLog = formattedLogs.some(
      (l) => l.action === 'CREATE' || l.action === 'IMPORT'
    );

    if (!hasInitialCreationLog) {
      const unitLabel = candidate.branch?.name
        ? `CN ${candidate.branch.name}`
        : candidate.company?.name || '—';
      formattedLogs.push({
        id: `init-${candidate.id}`,
        action: 'CREATE',
        eventType: 'CREATE',
        createdAt: candidate.createdAt,
        actorName: candidate.createdByName || 'Marketing',
        actorUsername: '',
        actorRoleLabel: 'Marketing',
        message: `Tiếp nhận hồ sơ ứng cử viên lên hệ thống — Đơn vị: ${unitLabel}`,
        prevStatus: null,
        prevStatusLabel: null,
        nextStatus: 'CANDIDATE_PENDING',
        nextStatusLabel: 'Chưa nộp hồ sơ',
        hrNotes: null,
        changes: [
          { label: 'Đơn vị tiếp nhận', to: unitLabel },
          ...(candidate.source ? [{ label: 'Nguồn ứng viên', to: candidate.source }] : []),
          ...(candidate.marketingNotes
            ? [{ label: 'Ghi chú ban đầu', to: candidate.marketingNotes }]
            : []),
        ],
      });
    }

    return NextResponse.json({
      candidate: {
        ...candidate,
        status: normalizeCandidateStatus(candidate.status),
      },
      logs: formattedLogs,
    });
  } catch (error: any) {
    return NextResponse.json(
      { error: error.message || 'Không thể tải chi tiết ứng cử viên' },
      { status: 500 }
    );
  }
}

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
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

    const { id } = await context.params;
    const existing = await prisma.candidate.findUnique({
      where: { id },
      include: {
        company: { select: { id: true, code: true, name: true } },
        branch: { select: { id: true, code: true, name: true } },
      },
    });

    if (!existing) {
      return NextResponse.json({ error: 'Không tìm thấy ứng cử viên' }, { status: 404 });
    }

    const prevStatus = normalizeCandidateStatus(existing.status);
    const isMarketing = isMarketingRole(payload);
    const isMarketingManager = isMarketingManagerRole(payload);
    const isMarketingStaffOnly = isMarketing && !isMarketingManager;
    const body = await req.json();

    if (isMarketingStaffOnly) {
      if (body.status !== undefined && normalizeCandidateStatus(body.status) !== prevStatus) {
        return NextResponse.json(
          {
            error:
              'Tài khoản Chuyên viên Marketing chỉ tạo và cập nhật thông tin ứng viên ban đầu. Việc chuyển trạng thái do Trưởng phòng Marketing hoặc Nhân sự đơn vị thực hiện.',
          },
          { status: 403 }
        );
      }
      if (body.hrNotes !== undefined) {
        return NextResponse.json(
          { error: 'Ghi chú liên hệ tuyển dụng chỉ dành cho Nhân sự đơn vị hoặc Trưởng phòng Marketing.' },
          { status: 403 }
        );
      }
      if (prevStatus !== 'CANDIDATE_PENDING') {
        return NextResponse.json(
          {
            error:
              'Ứng viên này đã được tiếp nhận xử lý nên tài khoản Chuyên viên Marketing không thể chỉnh sửa thông tin gốc.',
          },
          { status: 403 }
        );
      }
    } else if (!payload.isSystemAdmin && !isMarketingManager) {
      if (existing.companyId !== payload.activeCompanyId) {
        return NextResponse.json(
          { error: 'Ứng cử viên này không thuộc đơn vị bạn đang phụ trách' },
          { status: 403 }
        );
      }
      const allowedBranchIds = await getAllowedBranchIdsForUser(prisma, payload, existing.companyId);
      if (
        allowedBranchIds.length > 0 &&
        existing.branchId &&
        !allowedBranchIds.includes(existing.branchId)
      ) {
        return NextResponse.json(
          { error: 'Bạn không có quyền xử lý ứng cử viên thuộc chi nhánh này' },
          { status: 403 }
        );
      }
      if (
        body.fullName !== undefined ||
        body.phone !== undefined ||
        body.source !== undefined ||
        body.marketingNotes !== undefined ||
        body.branchId !== undefined ||
        body.companyId !== undefined
      ) {
        return NextResponse.json(
          {
            error:
              'Tài khoản Nhân sự không có quyền chỉnh sửa thông tin ứng cử viên, chỉ được phép đổi trạng thái và ghi chú kết quả liên hệ.',
          },
          { status: 403 }
        );
      }
    }

    const updateData: any = {};

    // Cập nhật thông tin cơ bản (nếu truyền lên)
    if (body.fullName !== undefined) {
      const nextName = formatPersonName(String(body.fullName || '').trim());
      if (!nextName) {
        return NextResponse.json({ error: 'Họ và tên ứng cử viên không được để trống' }, { status: 400 });
      }
      updateData.fullName = nextName;
    }

    if (body.phone !== undefined) {
      const nextPhone = cleanPhoneNumber(body.phone);
      if (!nextPhone || nextPhone.replace(/\D/g, '').length < 8) {
        return NextResponse.json({ error: 'Số điện thoại không hợp lệ' }, { status: 400 });
      }
      updateData.phone = nextPhone;
    }

    if (body.source !== undefined) {
      updateData.source = String(body.source || '').trim() || null;
    }

    if (body.marketingNotes !== undefined) {
      updateData.marketingNotes = String(body.marketingNotes || '').trim() || null;
    }

    // Cho phép đổi đơn vị (Marketing khi còn PENDING hoặc Admin / HR trong phạm vi công ty)
    if (body.branchId !== undefined || body.companyId !== undefined) {
      const rawBranchId = String(body.branchId || '').trim();
      const rawCompanyId = String(body.companyId || '').trim();

      if (rawBranchId) {
        const branch = await prisma.branch.findUnique({
          where: { id: rawBranchId },
          select: { id: true, companyId: true },
        });
        if (!branch) {
          return NextResponse.json({ error: 'Chi nhánh không tồn tại' }, { status: 400 });
        }
        if (!payload.isSystemAdmin && !isMarketing) {
          if (branch.companyId !== payload.activeCompanyId) {
            return NextResponse.json({ error: 'Không thể chuyển sang công ty khác' }, { status: 403 });
          }
          const allowedBranchIds = await getAllowedBranchIdsForUser(prisma, payload, branch.companyId);
          if (allowedBranchIds.length > 0 && !allowedBranchIds.includes(branch.id)) {
            return NextResponse.json({ error: 'Không có quyền chuyển sang chi nhánh này' }, { status: 403 });
          }
        }
        updateData.companyId = branch.companyId;
        updateData.branchId = branch.id;
      } else if (rawCompanyId) {
        const company = await prisma.company.findUnique({
          where: { id: rawCompanyId },
          select: { id: true, branches: { select: { id: true } } },
        });
        if (!company) {
          return NextResponse.json({ error: 'Công ty không tồn tại' }, { status: 400 });
        }
        if (!payload.isSystemAdmin && !isMarketing && company.id !== payload.activeCompanyId) {
          return NextResponse.json({ error: 'Không thể chuyển sang công ty khác' }, { status: 403 });
        }
        updateData.companyId = company.id;
        updateData.branchId = company.branches.length === 1 ? company.branches[0].id : null;
      }
    }

    // Cập nhật trạng thái & ghi chú nhân sự (cho HR, Quản trị Công ty, Admin & Trưởng phòng Marketing)
    if (!isMarketingStaffOnly) {
      if (body.hrNotes !== undefined) {
        updateData.hrNotes = String(body.hrNotes || '').trim() || null;
        updateData.handledById = payload.userId;
        updateData.handledByName = payload.fullName;
      }

      if (body.status !== undefined) {
        const nextStatus = normalizeCandidateStatus(body.status);
        updateData.status = nextStatus;
        updateData.handledById = payload.userId;
        updateData.handledByName = payload.fullName;

        const now = new Date();
        if (nextStatus === 'CANDIDATE_PENDING') {
          updateData.contactedAt = null;
          updateData.submittedAt = null;
        } else if (nextStatus === 'CANDIDATE_CONTACTED') {
          updateData.contactedAt = existing.contactedAt || now;
          updateData.submittedAt = null;
        } else if (nextStatus === 'CANDIDATE_SUBMITTED') {
          updateData.contactedAt = existing.contactedAt || now;
          updateData.submittedAt = existing.submittedAt || now;
        } else if (nextStatus === 'CANDIDATE_INTERVIEW_FAILED' || nextStatus === 'CANDIDATE_REJECTED') {
          updateData.contactedAt = existing.contactedAt || now;
          updateData.submittedAt = null;
        }
      }
    }

    const updated = await prisma.candidate.update({
      where: { id },
      data: updateData,
      include: {
        company: { select: { id: true, code: true, name: true } },
        branch: { select: { id: true, code: true, name: true } },
      },
    });

    const finalStatus = normalizeCandidateStatus(updated.status);
    const statusChanged = finalStatus !== prevStatus;

    const prevUnitLabel = existing.branch?.name
      ? `CN ${existing.branch.name}`
      : existing.company?.name || '—';
    const nextUnitLabel = updated.branch?.name
      ? `CN ${updated.branch.name}`
      : updated.company?.name || '—';

    const fieldChanges: Array<{ label: string; from?: string; to?: string }> = [];
    if (
      existing.companyId !== updated.companyId ||
      (existing.branchId || null) !== (updated.branchId || null)
    ) {
      fieldChanges.push({ label: 'Đơn vị tiếp nhận', from: prevUnitLabel, to: nextUnitLabel });
    }
    if (existing.fullName !== updated.fullName) {
      fieldChanges.push({ label: 'Họ và tên', from: existing.fullName, to: updated.fullName });
    }
    if (existing.phone !== updated.phone) {
      fieldChanges.push({ label: 'Số điện thoại', from: existing.phone, to: updated.phone });
    }
    if (String(existing.source || '').trim() !== String(updated.source || '').trim()) {
      fieldChanges.push({
        label: 'Nguồn ứng viên',
        from: existing.source || '(Trống)',
        to: updated.source || '(Trống)',
      });
    }
    if (
      String(existing.marketingNotes || '').trim() !==
      String(updated.marketingNotes || '').trim()
    ) {
      fieldChanges.push({
        label: 'Ghi chú (Marketing)',
        from: existing.marketingNotes || '(Trống)',
        to: updated.marketingNotes || '(Trống)',
      });
    }
    if (statusChanged) {
      fieldChanges.push({
        label: 'Trạng thái hồ sơ',
        from: getCandidateStatusLabel(prevStatus),
        to: getCandidateStatusLabel(finalStatus),
      });
    }
    if (String(existing.hrNotes || '').trim() !== String(updated.hrNotes || '').trim()) {
      fieldChanges.push({
        label: 'Ghi chú liên hệ (NS)',
        from: existing.hrNotes || '(Chưa có)',
        to: updated.hrNotes || '(Trống)',
      });
    }

    await notifyAreaHrOnCandidateUpdate(prisma, {
      actorUserId: payload.userId,
      actorName: payload.fullName || 'Hệ thống',
      prevCandidate: existing,
      nextCandidate: updated,
    });

    try {
      await prisma.auditLog.create({
        data: {
          userId: payload.userId,
          companyId: updated.companyId,
          action: 'UPDATE',
          module: 'CANDIDATE',
          recordId: updated.id,
          ipAddress: extractIpAddress(req),
          detailsJson: JSON.stringify({
            message: statusChanged
              ? `Chuyển trạng thái ứng viên ${updated.fullName} (${updated.phone}): ${getCandidateStatusLabel(
                  prevStatus
                )} → ${getCandidateStatusLabel(finalStatus)}`
              : fieldChanges.length > 0
              ? `Cập nhật ${fieldChanges.map((c) => c.label).join(', ')} cho ứng viên ${updated.fullName} (${updated.phone})`
              : `Cập nhật thông tin ứng viên: ${updated.fullName} (${updated.phone})`,
            prevStatus,
            nextStatus: finalStatus,
            hrNotes: updated.hrNotes,
            changes: fieldChanges,
          }),
        },
      });
    } catch (logErr) {
      console.error('[Candidate AuditLog Error]:', logErr);
    }

    return NextResponse.json({
      candidate: {
        ...updated,
        status: finalStatus,
      },
    });
  } catch (error: any) {
    return NextResponse.json(
      { error: error.message || 'Không thể cập nhật ứng cử viên' },
      { status: 500 }
    );
  }
}

export async function DELETE(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get('token')?.value;
    const payload = token ? verifyToken(token) : null;

    if (!payload) {
      return NextResponse.json({ error: 'Phiên đăng nhập đã hết hạn' }, { status: 401 });
    }
    if (isDirectorRole(payload)) {
      return NextResponse.json(
        { error: 'Tài khoản Giám đốc / Ban kiểm soát không có quyền xóa dữ liệu' },
        { status: 403 }
      );
    }

    const { id } = await context.params;
    const existing = await prisma.candidate.findUnique({
      where: { id },
      include: {
        company: { select: { name: true } },
        branch: { select: { name: true } },
      },
    });

    if (!existing) {
      return NextResponse.json({ error: 'Không tìm thấy ứng cử viên' }, { status: 404 });
    }

    const currentStatus = normalizeCandidateStatus(existing.status);
    const isMarketing = isMarketingRole(payload);
    const isMarketingManager = isMarketingManagerRole(payload);

    if (!payload.isSystemAdmin) {
      if (isMarketing) {
        if (!isCandidateCreatedTodayVN(existing.createdAt)) {
          return NextResponse.json(
            { error: 'Tài khoản Marketing chỉ được xóa ứng cử viên trong ngày nhập, qua ngày khác không thể xóa.' },
            { status: 403 }
          );
        }
        if (currentStatus !== 'CANDIDATE_PENDING') {
          return NextResponse.json(
            { error: 'Chỉ được xóa ứng viên khi đang ở trạng thái "Chưa nộp hồ sơ"' },
            { status: 403 }
          );
        }
        if (!isMarketingManager && existing.createdById && existing.createdById !== payload.userId) {
          return NextResponse.json(
            { error: 'Bạn chỉ có thể xóa ứng viên do chính mình tạo' },
            { status: 403 }
          );
        }
      } else {
        return NextResponse.json(
          { error: 'Tài khoản Nhân sự không có quyền xóa ứng cử viên.' },
          { status: 403 }
        );
      }
    }

    await prisma.candidate.delete({ where: { id } });

    writeAuditLog({
      userId: payload.userId,
      companyId: existing.companyId,
      action: 'DELETE',
      module: 'CANDIDATE',
      recordId: id,
      details: {
        message: `Xóa ứng cử viên: ${existing.fullName} (${existing.phone}) — Đơn vị: ${
          existing.branch?.name ? `CN ${existing.branch.name}` : existing.company?.name || ''
        }`,
        fullName: existing.fullName,
        phone: existing.phone,
      },
      req,
    });

    return NextResponse.json({ success: true });
  } catch (error: any) {
    return NextResponse.json(
      { error: error.message || 'Không thể xóa ứng cử viên' },
      { status: 500 }
    );
  }
}
