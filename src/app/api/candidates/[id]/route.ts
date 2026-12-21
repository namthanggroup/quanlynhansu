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
import { writeAuditLog } from '@/lib/audit-log';
import { formatPersonName } from '@/lib/date-format';
import {
  cleanPhoneNumber,
  getCandidateStatusLabel,
  isCandidateCreatedTodayVN,
  normalizeCandidateStatus,
  notifyAreaHrOnCandidateUpdate,
} from '@/lib/candidates';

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

    await notifyAreaHrOnCandidateUpdate(prisma, {
      actorUserId: payload.userId,
      actorName: payload.fullName || 'Hệ thống',
      prevCandidate: existing,
      nextCandidate: updated,
    });

    writeAuditLog({
      userId: payload.userId,
      companyId: updated.companyId,
      action: 'UPDATE',
      module: 'CANDIDATE',
      recordId: updated.id,
      details: {
        message: statusChanged
          ? `Chuyển trạng thái ứng viên ${updated.fullName} (${updated.phone}): ${getCandidateStatusLabel(
              prevStatus
            )} → ${getCandidateStatusLabel(finalStatus)}`
          : `Cập nhật thông tin ứng viên: ${updated.fullName} (${updated.phone})`,
        prevStatus,
        nextStatus: finalStatus,
        hrNotes: updated.hrNotes,
      },
      req,
    });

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
