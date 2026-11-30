import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { verifyToken } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { writeAuditLog } from '@/lib/audit-log';

export async function DELETE(req: Request, props: { params: Promise<{ id: string; docId: string }> }) {
  const params = await props.params;
  try {
    const token = (await cookies()).get('token')?.value;
    const payload = token ? verifyToken(token) : null;
    if (!payload) return NextResponse.json({ error: 'Phiên đăng nhập đã hết hạn' }, { status: 401 });

    const doc = await prisma.fileMetadata.findUnique({ where: { id: params.docId } });
    if (!doc || doc.recordId !== params.id || doc.moduleName !== 'EMPLOYEE_DOCUMENT') {
      return NextResponse.json({ error: 'Không tìm thấy tài liệu' }, { status: 404 });
    }

    await prisma.fileMetadata.delete({ where: { id: params.docId } });

    writeAuditLog({
      userId: payload.userId,
      companyId: doc.companyId || payload.activeCompanyId,
      action: 'DELETE',
      module: 'EMPLOYEE_DOCUMENT',
      recordId: params.docId,
      details: {
        message: `Xóa tài liệu đính kèm "${doc.fileName}" của nhân viên (ID: ${params.id})`,
        employeeId: params.id,
        fileName: doc.fileName,
      },
      req,
    });

    return NextResponse.json({ success: true });
  } catch (error: any) {
    return NextResponse.json({ error: error.message || 'Không thể xóa tài liệu' }, { status: 500 });
  }
}
