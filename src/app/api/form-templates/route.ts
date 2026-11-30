import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { verifyToken, isSystemAdminAllScope } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { getOrSetServerCache } from '@/lib/server-cache';
import { StorageProvider } from '@/lib/storage';
import { writeAuditLog } from '@/lib/audit-log';

function parseFormNotes(rawNotes: string | null | undefined) {
  if (!rawNotes) return {};
  try {
    const parsed = JSON.parse(rawNotes);
    return typeof parsed === 'object' && parsed !== null ? parsed : {};
  } catch {
    return { description: rawNotes };
  }
}

export async function GET() {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get('token')?.value;
    const payload = token ? verifyToken(token) : null;

    if (!payload) return NextResponse.json([]);
    const isAllCompanies = isSystemAdminAllScope(payload);
    const companyId = isAllCompanies ? 'ALL' : payload?.activeCompanyId;
    if (!companyId) return NextResponse.json([]);

    const formatted = await getOrSetServerCache(
      JSON.stringify(['form-templates', companyId]),
      60000,
      async () => {
        const records = await prisma.fileMetadata.findMany({
          where: {
            moduleName: 'FORM_TEMPLATE',
            ...(isAllCompanies ? {} : { companyId }),
          },
          orderBy: { createdAt: 'desc' },
        });

        const uploaderIds = Array.from(new Set(records.map((r) => r.uploadedBy).filter(Boolean)));
        const users =
          uploaderIds.length > 0
            ? await prisma.user.findMany({
                where: { id: { in: uploaderIds } },
                select: { id: true, fullName: true, email: true },
              })
            : [];
        const userMap = new Map(users.map((u) => [u.id, u]));

        return records.map((rec) => {
          const meta = parseFormNotes(rec.notes);
          const uploader = userMap.get(rec.uploadedBy);

          return {
            id: rec.id,
            companyId: rec.companyId,
            title: meta.title || rec.fileName,
            category: meta.category || 'NHAN_SU',
            description: meta.description || '',
            fileName: rec.fileName,
            mimeType: rec.mimeType,
            fileSize: rec.fileSize,
            driveFileId: meta.fullDriveFileId || rec.driveFileId,
            uploadedBy: rec.uploadedBy,
            uploaderName: meta.uploaderName || uploader?.fullName || 'Quản trị viên',
            downloadCount: Number(meta.downloadCount || 0),
            createdAt: rec.createdAt,
            updatedAt: meta.updatedAt || rec.createdAt,
          };
        });
      }
    );

    return NextResponse.json(formatted);
  } catch (error: any) {
    return NextResponse.json({ error: error.message || 'Lỗi tải danh sách biểu mẫu' }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get('token')?.value;
    const payload = token ? verifyToken(token) : null;

    if (!payload?.userId) {
      return NextResponse.json({ error: 'Phiên đăng nhập không hợp lệ' }, { status: 401 });
    }

    let companyId = payload.activeCompanyId;
    if (!companyId || companyId === 'ALL') {
      const firstComp = await prisma.company.findFirst({ orderBy: { createdAt: 'asc' }, select: { id: true } });
      companyId = firstComp?.id || '';
    }
    if (!companyId) {
      return NextResponse.json({ error: 'Vui lòng tạo công ty trước' }, { status: 400 });
    }
    const formData = await req.formData();

    const title = String(formData.get('title') || '').trim();
    const category = String(formData.get('category') || 'NHAN_SU').trim();
    const description = String(formData.get('description') || '').trim();
    const file = formData.get('file');

    if (!title) {
      return NextResponse.json({ error: 'Vui lòng nhập Tên biểu mẫu' }, { status: 400 });
    }

    if (!(file instanceof File)) {
      return NextResponse.json({ error: 'Vui lòng chọn tệp biểu mẫu cần tải lên' }, { status: 400 });
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const saved = await StorageProvider.uploadFile(
      companyId,
      'FORM_TEMPLATE',
      file.name,
      buffer,
      file.type || 'application/octet-stream'
    );

    const user = await prisma.user.findUnique({
      where: { id: payload.userId },
      select: { fullName: true },
    });

    const notesJson = JSON.stringify({
      title,
      category,
      description,
      uploaderName: user?.fullName || 'Người dùng',
      downloadCount: 0,
      fullDriveFileId: saved.driveFileId,
      updatedAt: new Date().toISOString(),
    });

    const created = await prisma.fileMetadata.create({
      data: {
        companyId,
        moduleName: 'FORM_TEMPLATE',
        recordId: category.slice(0, 36),
        fileName: file.name.slice(0, 255),
        mimeType: (file.type || 'application/octet-stream').slice(0, 255),
        fileSize: saved.fileSize,
        driveFileId: saved.driveFileId.slice(0, 36),
        uploadedBy: payload.userId,
        notes: notesJson,
      },
    });

    writeAuditLog({
      userId: payload.userId,
      companyId,
      action: 'CREATE',
      module: 'FORM_TEMPLATE',
      recordId: created.id,
      details: {
        message: `Tải lên biểu mẫu "${title}" - Tệp: ${file.name}`,
        title,
        category,
        fileName: file.name,
      },
      req,
    });

    return NextResponse.json(created);
  } catch (error: any) {
    return NextResponse.json({ error: error.message || 'Không thể tải lên biểu mẫu' }, { status: 500 });
  }
}
