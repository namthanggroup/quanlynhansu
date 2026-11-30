import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { verifyToken, filterNotebookTasksByBranch, isSystemAdminAllScope } from '@/lib/auth';
import { prisma } from '@/lib/prisma';

export async function GET(req: Request) {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get('token')?.value;
    const payload = token ? verifyToken(token) : null;

    if (!payload) {
      return NextResponse.json({ error: 'Phiên đăng nhập đã hết hạn' }, { status: 401 });
    }

    const isAllCompanies = isSystemAdminAllScope(payload);
    let companyId = isAllCompanies ? 'ALL' : payload.activeCompanyId;
    if (!companyId) {
      const firstCompany = await prisma.company.findFirst({ select: { id: true } });
      companyId = firstCompany?.id;
    }

    if (!companyId) {
      return NextResponse.json([]);
    }

    const { searchParams } = new URL(req.url);
    const fromDate = (searchParams.get('fromDate') || '').trim();
    const toDate = (searchParams.get('toDate') || '').trim();

    const where: any = isAllCompanies ? {} : { companyId };
    if (fromDate || toDate) {
      where.dueDate = {};
      if (fromDate) where.dueDate.gte = fromDate;
      if (toDate) where.dueDate.lte = toDate;
    }

    const rawTasks = await (prisma as any).hrNotebookTask.findMany({
      where,
      orderBy: [
        { isCompleted: 'asc' },
        { dueDate: 'asc' },
        { createdAt: 'desc' },
      ],
    });

    const tasks = isAllCompanies ? rawTasks : await filterNotebookTasksByBranch(prisma, payload, companyId, rawTasks);

    return NextResponse.json(tasks);
  } catch (error: any) {
    return NextResponse.json({ error: error.message || 'Lỗi tải sổ tay nhân sự' }, { status: 500 });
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

    let companyId = payload.activeCompanyId;
    if (!companyId || companyId === 'ALL') {
      const firstCompany = await prisma.company.findFirst({ select: { id: true } });
      companyId = firstCompany?.id;
    }
    if (!companyId) {
      return NextResponse.json({ error: 'Chưa chọn công ty làm việc' }, { status: 400 });
    }

    const body = await req.json();
    const title = String(body.title || '').trim();
    const description = body.description ? String(body.description).trim() : null;
    const dueDate = String(body.dueDate || '').trim().slice(0, 10);
    const priority = ['HIGH', 'NORMAL', 'LOW'].includes(body.priority) ? body.priority : 'NORMAL';

    if (!title) {
      return NextResponse.json({ error: 'Vui lòng nhập nội dung công việc cần làm' }, { status: 400 });
    }
    if (!dueDate || !/^\d{4}-\d{2}-\d{2}$/.test(dueDate)) {
      return NextResponse.json({ error: 'Vui lòng chọn ngày thực hiện hợp lệ' }, { status: 400 });
    }

    const created = await (prisma as any).hrNotebookTask.create({
      data: {
        companyId,
        title,
        description,
        dueDate,
        priority,
        isCompleted: false,
        createdBy: payload.fullName || payload.email || 'Nhân sự',
        createdById: payload.userId,
      },
    });

    return NextResponse.json(created, { status: 201 });
  } catch (error: any) {
    return NextResponse.json({ error: error.message || 'Lỗi tạo công việc sổ tay nhân sự' }, { status: 500 });
  }
}

export async function PATCH(req: Request) {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get('token')?.value;
    const payload = token ? verifyToken(token) : null;

    if (!payload) {
      return NextResponse.json({ error: 'Phiên đăng nhập đã hết hạn' }, { status: 401 });
    }

    const body = await req.json();
    const id = String(body.id || '').trim();
    if (!id) {
      return NextResponse.json({ error: 'Thiếu mã công việc cần cập nhật' }, { status: 400 });
    }

    const existing = await (prisma as any).hrNotebookTask.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: 'Công việc không tồn tại' }, { status: 404 });
    }

    if (!payload.isSystemAdmin && payload.activeCompanyId && existing.companyId !== payload.activeCompanyId) {
      return NextResponse.json({ error: 'Không có quyền cập nhật công việc của công ty khác' }, { status: 403 });
    }

    const visibleCheck = await filterNotebookTasksByBranch(prisma, payload, existing.companyId, [existing]);
    if (visibleCheck.length === 0) {
      return NextResponse.json({ error: 'Không có quyền cập nhật công việc thuộc chi nhánh khác' }, { status: 403 });
    }

    const updateData: any = {};

    if (typeof body.isCompleted === 'boolean') {
      updateData.isCompleted = body.isCompleted;
      if (body.isCompleted) {
        updateData.completedAt = new Date();
        updateData.completedBy = payload.fullName || payload.email || 'Nhân sự';
      } else {
        updateData.completedAt = null;
        updateData.completedBy = null;
      }
    }

    if (typeof body.title === 'string' && body.title.trim()) {
      updateData.title = body.title.trim();
    }
    if (body.description !== undefined) {
      updateData.description = body.description ? String(body.description).trim() : null;
    }
    if (typeof body.dueDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.dueDate.trim())) {
      updateData.dueDate = body.dueDate.trim();
    }
    if (typeof body.priority === 'string' && ['HIGH', 'NORMAL', 'LOW'].includes(body.priority)) {
      updateData.priority = body.priority;
    }

    const updated = await (prisma as any).hrNotebookTask.update({
      where: { id },
      data: updateData,
    });

    return NextResponse.json(updated);
  } catch (error: any) {
    return NextResponse.json({ error: error.message || 'Lỗi cập nhật công việc' }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get('token')?.value;
    const payload = token ? verifyToken(token) : null;

    if (!payload) {
      return NextResponse.json({ error: 'Phiên đăng nhập đã hết hạn' }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const id = (searchParams.get('id') || '').trim();
    if (!id) {
      return NextResponse.json({ error: 'Thiếu mã công việc cần xóa' }, { status: 400 });
    }

    const existing = await (prisma as any).hrNotebookTask.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: 'Công việc không tồn tại' }, { status: 404 });
    }

    if (!payload.isSystemAdmin && payload.activeCompanyId && existing.companyId !== payload.activeCompanyId) {
      return NextResponse.json({ error: 'Không có quyền xóa công việc của công ty khác' }, { status: 403 });
    }

    const visibleCheck = await filterNotebookTasksByBranch(prisma, payload, existing.companyId, [existing]);
    if (visibleCheck.length === 0) {
      return NextResponse.json({ error: 'Không có quyền xóa công việc thuộc chi nhánh khác' }, { status: 403 });
    }

    await (prisma as any).hrNotebookTask.delete({ where: { id } });
    return NextResponse.json({ success: true });
  } catch (error: any) {
    return NextResponse.json({ error: error.message || 'Lỗi xóa công việc' }, { status: 500 });
  }
}

