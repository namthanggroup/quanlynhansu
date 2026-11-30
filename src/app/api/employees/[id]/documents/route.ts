import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { verifyToken, isDirectorRole } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { StorageProvider } from '@/lib/storage';
import { writeAuditLog } from '@/lib/audit-log';

export const EMPLOYEE_DOC_CATEGORIES: Record<string, string> = {
  DRIVER_LICENSE: 'Bằng lái xe (GPLX)',
  CONTRACT: 'Hợp đồng & Phụ lục',
  CCCD: 'Căn cước công dân (CCCD/CMND)',
  DEBT_CONFIRMATION: 'Xác nhận công nợ',
  UNIFORM_HANDOVER: 'Biên bản cấp phát đồng phục',
  ASSET_HANDOVER: 'Biên bản bàn giao tài sản',
  RESUME: 'Sơ yếu lý lịch / CV',
  DEGREE: 'Bằng cấp & Chứng chỉ',
  HEALTH_CERT: 'Giấy khám sức khỏe',
  DECISION: 'Quyết định nhân sự',
  BHXH: 'Hồ sơ Bảo hiểm xã hội',
  COMMITMENT: 'Bản cam kết / Nội quy',
  OTHER: 'Tài liệu khác',
};

function parseDocMetadata(doc: any) {
  let category = 'OTHER';
  let categoryName = 'Tài liệu khác';
  let plainNotes = doc.notes || '';

  if (doc.notes) {
    try {
      const parsed = JSON.parse(doc.notes);
      if (parsed && typeof parsed === 'object' && ('category' in parsed || 'categoryName' in parsed)) {
        category = parsed.category || 'OTHER';
        categoryName = parsed.categoryName || EMPLOYEE_DOC_CATEGORIES[category] || 'Tài liệu khác';
        plainNotes = parsed.notes ?? '';
      }
    } catch {
      // Legacy plain text notes
      plainNotes = doc.notes;
    }
  }

  return {
    ...doc,
    category,
    categoryName,
    notes: plainNotes || null,
  };
}

export async function GET(_: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get('token')?.value;
    const payload = token ? verifyToken(token) : null;
    if (!payload) return NextResponse.json({ error: 'Phiên đăng nhập đã hết hạn' }, { status: 401 });

    const [docs, uniformTxs, assetHandovers] = await Promise.all([
      prisma.fileMetadata.findMany({
        where: {
          recordId: params.id,
          moduleName: 'EMPLOYEE_DOCUMENT',
        },
        orderBy: { createdAt: 'desc' },
      }),
      prisma.uniformTransaction.findMany({
        where: {
          employeeId: params.id,
          docFileId: { not: null },
        },
        include: { item: true },
        orderBy: { createdAt: 'desc' },
      }),
      prisma.assetHandover.findMany({
        where: {
          employeeId: params.id,
          docFileId: { not: null },
        },
        include: { asset: true },
        orderBy: { createdAt: 'desc' },
      }),
    ]);

    const parsedDocs = docs.map(parseDocMetadata);
    const existingDriveIds = new Set(parsedDocs.map((d) => d.driveFileId).filter(Boolean));

    const uniformDocs = uniformTxs
      .filter((tx) => tx.docFileId && !existingDriveIds.has(tx.docFileId))
      .map((tx) => {
        let fileName = `Bien_ban_dong_phuc_${tx.date || 'file'}.pdf`;
        let fileSize = 0;
        let noteText = '';
        if (tx.notes) {
          try {
            const parsed = JSON.parse(tx.notes);
            if (parsed.fileName) fileName = parsed.fileName;
            if (parsed.fileSize) fileSize = Number(parsed.fileSize) || 0;
            if (parsed.notes) noteText = parsed.notes;
          } catch {
            noteText = tx.notes;
          }
        }
        const itemSummary = tx.item
          ? `Cấp phát ${tx.item.itemName} (Size ${tx.item.size || '-'}, SL: ${tx.quantity})`
          : `Cấp phát đồng phục (SL: ${tx.quantity})`;
        return {
          id: `uniform_${tx.id}`,
          companyId: tx.companyId,
          moduleName: 'UNIFORM_ISSUE',
          recordId: params.id,
          fileName,
          mimeType: 'application/octet-stream',
          fileSize,
          driveFileId: tx.docFileId,
          uploadedBy: 'Kho Đồng phục',
          category: 'UNIFORM_HANDOVER',
          categoryName: EMPLOYEE_DOC_CATEGORIES.UNIFORM_HANDOVER,
          notes: noteText ? `${itemSummary} - ${noteText}` : itemSummary,
          createdAt: tx.createdAt,
        };
      });

    const assetDocs = assetHandovers
      .filter((ah) => ah.docFileId && !existingDriveIds.has(ah.docFileId))
      .map((ah) => {
        let fileName = `Bien_ban_tai_san_${ah.date || 'file'}.pdf`;
        let fileSize = 0;
        let noteText = '';
        if (ah.conditionNotes) {
          try {
            const parsed = JSON.parse(ah.conditionNotes);
            if (parsed.fileName) fileName = parsed.fileName;
            if (parsed.fileSize) fileSize = Number(parsed.fileSize) || 0;
            if (parsed.notes) noteText = parsed.notes;
          } catch {
            noteText = ah.conditionNotes;
          }
        }
        const assetSummary = ah.asset
          ? `Bàn giao ${ah.asset.assetName} (${ah.asset.assetCode})`
          : 'Bàn giao tài sản';
        return {
          id: `asset_${ah.id}`,
          companyId: ah.companyId,
          moduleName: 'ASSET_HANDOVER',
          recordId: params.id,
          fileName,
          mimeType: 'application/octet-stream',
          fileSize,
          driveFileId: ah.docFileId,
          uploadedBy: 'Quản lý Tài sản',
          category: 'ASSET_HANDOVER',
          categoryName: EMPLOYEE_DOC_CATEGORIES.ASSET_HANDOVER,
          notes: noteText ? `${assetSummary} - ${noteText}` : assetSummary,
          createdAt: ah.createdAt,
        };
      });

    const isDirector = isDirectorRole(payload);
    const visibleDocs = isDirector
      ? parsedDocs.filter((d) => d.category !== 'CONTRACT')
      : parsedDocs;

    const allDocs = [...visibleDocs, ...uniformDocs, ...assetDocs].sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );

    return NextResponse.json(allDocs);
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

export async function POST(req: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get('token')?.value;
    const payload = token ? verifyToken(token) : null;
    if (!payload) return NextResponse.json({ error: 'Phiên đăng nhập đã hết hạn' }, { status: 401 });

    const employee = await prisma.employee.findUnique({ where: { id: params.id } });
    if (!employee) return NextResponse.json({ error: 'Không tìm thấy nhân viên' }, { status: 404 });

    const companyId = employee.companyId || payload.activeCompanyId;
    if (!companyId) {
      return NextResponse.json({ error: 'Không xác định được công ty của nhân viên' }, { status: 400 });
    }

    const formData = await req.formData();
    const file = formData.get('file');
    const category = String(formData.get('category') || 'OTHER').trim() || 'OTHER';
    const customCategory = String(formData.get('customCategory') || '').trim();
    const notes = String(formData.get('notes') || '').trim();

    if (!(file instanceof File)) {
      return NextResponse.json({ error: 'Vui lòng chọn tệp tài liệu cần đính kèm' }, { status: 400 });
    }

    const categoryName =
      (category === 'OTHER' && customCategory)
        ? customCategory
        : EMPLOYEE_DOC_CATEGORIES[category] || customCategory || 'Tài liệu khác';

    const buffer = Buffer.from(await file.arrayBuffer());
    const mimeType = file.type || 'application/octet-stream';

    const saved = await StorageProvider.uploadFile(
      companyId,
      'EMPLOYEE_DOCUMENT',
      file.name,
      buffer,
      mimeType
    );

    const serializedNotes = JSON.stringify({
      category,
      categoryName,
      notes: notes || '',
    });

    const doc = await prisma.fileMetadata.create({
      data: {
        companyId,
        moduleName: 'EMPLOYEE_DOCUMENT',
        recordId: employee.id,
        fileName: file.name,
        mimeType,
        fileSize: saved.fileSize,
        driveFileId: saved.driveFileId,
        uploadedBy: payload.fullName || payload.email || payload.userId || 'System',
        notes: serializedNotes,
      },
    });

    writeAuditLog({
      userId: payload.userId,
      companyId,
      action: 'CREATE',
      module: 'EMPLOYEE_DOCUMENT',
      recordId: doc.id,
      details: {
        message: `Đính kèm tài liệu [${categoryName}] "${file.name}" cho nhân viên ${employee.fullName} (${employee.employeeCode})`,
        employeeId: employee.id,
        employeeName: employee.fullName,
        employeeCode: employee.employeeCode,
        fileName: file.name,
        category,
        categoryName,
        notes,
      },
      req,
    });

    return NextResponse.json(parseDocMetadata(doc));
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
