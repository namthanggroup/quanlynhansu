import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { verifyToken } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { StorageProvider } from '@/lib/storage';
import { writeAuditLog } from '@/lib/audit-log';

export async function PUT(req: Request, props: { params: Promise<{ id: string }> }) {
  try {
    const params = await props.params;
    const token = (await cookies()).get('token')?.value;
    const payload = token ? verifyToken(token) : null;
    if (!payload) return NextResponse.json({ error: 'Phiên đăng nhập đã hết hạn' }, { status: 401 });

    const existing = await prisma.contractTemplate.findUnique({ where: { id: params.id } });
    if (!existing) return NextResponse.json({ error: 'Không tìm thấy mẫu hợp đồng' }, { status: 404 });

    const formData = await req.formData();
    const name = String(formData.get('name') || '').trim();
    const contractTypeId = String(formData.get('contractTypeId') || '');
    const companyIdsRaw = String(formData.get('companyIds') || '[]');
    const branchIdsRaw = String(formData.get('branchIds') || '["ALL"]');
    const staffGroup = String(formData.get('staffGroup') || 'ALL');
    const description = String(formData.get('description') || '');
    const status = String(formData.get('status') || 'ACTIVE');
    const file = formData.get('file');

    if (!name) return NextResponse.json({ error: 'Vui lòng nhập tên mẫu hợp đồng' }, { status: 400 });
    if (!contractTypeId) return NextResponse.json({ error: 'Vui lòng chọn loại hợp đồng' }, { status: 400 });

    let companyIds: string[] = [];
    try {
      companyIds = JSON.parse(companyIdsRaw);
    } catch {
      companyIds = ['ALL'];
    }
    companyIds = companyIds.filter(
      (item) => typeof item === 'string' && !item.startsWith('__STAFF_GROUP:') && !item.startsWith('__BRANCH:')
    );

    let branchIds: string[] = [];
    try {
      branchIds = JSON.parse(branchIdsRaw);
    } catch {
      branchIds = ['ALL'];
    }
    branchIds = branchIds
      .filter((item) => typeof item === 'string' && !item.startsWith('__STAFF_GROUP:') && !item.startsWith('__BRANCH:'))
      .filter(Boolean);
    if (branchIds.length === 0 || branchIds.includes('ALL')) {
      branchIds = ['ALL'];
    }
    const branchTokens = branchIds.map((id) => `__BRANCH:${id}`);

    const storedJsonList = [
      ...companyIds,
      `__STAFF_GROUP:${['DRIVER', 'OFFICE', 'ALL'].includes(staffGroup) ? staffGroup : 'ALL'}`,
      ...branchTokens,
    ];

    let updateData: any = {
      name,
      contractTypeId,
      companyIdsJson: JSON.stringify(storedJsonList),
      description,
      status,
    };

    if (file instanceof File && file.name) {
      if (!file.name.toLowerCase().endsWith('.docx')) {
        return NextResponse.json({ error: 'Chỉ chấp nhận tệp Word định dạng .docx' }, { status: 400 });
      }
      const companyIdForStorage = payload.activeCompanyId || (await prisma.company.findFirst({ orderBy: { createdAt: 'asc' } }))?.id || 'GLOBAL';
      const buffer = Buffer.from(await file.arrayBuffer());
      const saved = await StorageProvider.uploadFile(
        companyIdForStorage,
        'CONTRACT_TEMPLATE',
        file.name,
        buffer,
        file.type || 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
      );
      updateData.fileName = file.name;
      updateData.fileSize = saved.fileSize;
      updateData.mimeType = file.type || 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
      updateData.driveFileId = saved.driveFileId;
    }

    const updated = await prisma.contractTemplate.update({
      where: { id: params.id },
      data: updateData,
    });

    writeAuditLog({
      userId: payload.userId,
      companyId: payload.activeCompanyId,
      action: 'UPDATE',
      module: 'CONTRACT_TEMPLATE',
      recordId: updated.id,
      details: {
        message: `Cập nhật mẫu hợp đồng: "${updated.name}"`,
        name: updated.name,
      },
      req,
    });

    return NextResponse.json(updated);
  } catch (error: any) {
    return NextResponse.json({ error: error.message || 'Không thể cập nhật mẫu hợp đồng' }, { status: 500 });
  }
}

export async function DELETE(req: Request, props: { params: Promise<{ id: string }> }) {
  try {
    const params = await props.params;
    const token = (await cookies()).get('token')?.value;
    const payload = token ? verifyToken(token) : null;
    if (!payload) return NextResponse.json({ error: 'Phiên đăng nhập đã hết hạn' }, { status: 401 });

    const existing = await prisma.contractTemplate.findUnique({ where: { id: params.id } });
    if (!existing) return NextResponse.json({ error: 'Không tìm thấy mẫu hợp đồng' }, { status: 404 });

    await prisma.contractTemplate.delete({ where: { id: params.id } });

    writeAuditLog({
      userId: payload.userId,
      companyId: payload.activeCompanyId,
      action: 'DELETE',
      module: 'CONTRACT_TEMPLATE',
      recordId: params.id,
      details: {
        message: `Xóa mẫu hợp đồng: "${existing.name}"`,
        name: existing.name,
      },
      req,
    });

    return NextResponse.json({ message: 'Đã xóa mẫu hợp đồng thành công' });
  } catch (error: any) {
    return NextResponse.json({ error: error.message || 'Không thể xóa mẫu hợp đồng' }, { status: 500 });
  }
}
