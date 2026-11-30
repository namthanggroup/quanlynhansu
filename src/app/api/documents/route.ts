import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { verifyToken, isSystemAdminAllScope } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { getOrSetServerCache } from '@/lib/server-cache';
import { StorageProvider } from '@/lib/storage';
import { writeAuditLog } from '@/lib/audit-log';

export async function GET(req: Request) {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get('token')?.value;
    const payload = token ? verifyToken(token) : null;

    if (!payload) return NextResponse.json([]);
    const isAllCompanies = isSystemAdminAllScope(payload);
    const companyId = isAllCompanies ? 'ALL' : payload?.activeCompanyId;
    if (!companyId) return NextResponse.json([]);

    const formattedDocs = await getOrSetServerCache(
      JSON.stringify(['documents', companyId]),
      60000,
      async () => {
        // Lấy tất cả văn bản trong hệ thống để đối soát theo phạm vi áp dụng
        const documents = await prisma.issuedDocument.findMany({
          include: {
            company: {
              select: { id: true, name: true, code: true },
            },
            readReceipts: {
              include: {
                employee: {
                  select: { id: true, fullName: true, employeeCode: true },
                },
              },
            },
          },
          orderBy: { createdAt: 'desc' },
        });

        const todayStr = new Date().toISOString().slice(0, 10);

        // Lọc theo phạm vi áp dụng: Toàn tập đoàn HOẶC công ty hiện tại được áp dụng
        const applicableDocs = isAllCompanies
          ? documents
          : documents.filter((doc) => {
              let meta: any = {};
              try {
                meta = doc.targetScopeJson ? JSON.parse(doc.targetScopeJson) : {};
              } catch {
                meta = {};
              }

              const isAllGroup = meta.scopeType === 'ALL_GROUP' || meta.isAllGroup === true;
              if (isAllGroup) return true;

              if (doc.companyId === companyId) return true;

              if (Array.isArray(meta.applicableCompanyIds) && meta.applicableCompanyIds.includes(companyId)) {
                return true;
              }

              return false;
            });

        return applicableDocs.map((doc) => {
          let meta: any = {};
          try {
            meta = doc.targetScopeJson ? JSON.parse(doc.targetScopeJson) : {};
          } catch {
            meta = {};
          }

          const isIndefinite = meta.isIndefinite !== false && !meta.expiryDate;
          const expiryDate = meta.expiryDate || null;
          const isAllGroup = meta.scopeType === 'ALL_GROUP' || meta.isAllGroup === true;
          const scopeType = isAllGroup ? 'ALL_GROUP' : 'SPECIFIC_COMPANIES';
          const applicableCompanyIds = Array.isArray(meta.applicableCompanyIds) && meta.applicableCompanyIds.length > 0
            ? meta.applicableCompanyIds
            : [doc.companyId];
          const rawCompanyNames: string[] = Array.isArray(meta.applicableCompanyNames) && meta.applicableCompanyNames.length > 0
            ? meta.applicableCompanyNames
            : [doc.company?.name || ''];
          const applicableCompanyNames = rawCompanyNames.map((n) =>
            String(n || '')
              .trim()
              .replace(/^CN\s*[-_]\s*/i, 'CHI NHÁNH ')
              .toLocaleUpperCase('vi-VN')
          );

          let calculatedStatus = doc.status;
          if (doc.status !== 'REPLACED') {
            if (doc.effectiveDate > todayStr) {
              calculatedStatus = 'PENDING'; // Chưa có hiệu lực
            } else if (!isIndefinite && expiryDate && todayStr > expiryDate) {
              calculatedStatus = 'EXPIRED'; // Hết hiệu lực
            } else {
              calculatedStatus = 'EFFECTIVE'; // Còn hiệu lực
            }
          }

          return {
            ...doc,
            status: calculatedStatus,
            isIndefinite,
            expiryDate,
            fileName: meta.fileName || null,
            fileSize: meta.fileSize || null,
            mimeType: meta.mimeType || null,
            scopeType,
            isAllGroup,
            applicableCompanyIds,
            applicableCompanyNames,
            issuingCompany: doc.company,
            isOwnerCompany: doc.companyId === companyId,
          };
        });
      }
    );

    return NextResponse.json(formattedDocs);
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get('token')?.value;
    const payload = token ? verifyToken(token) : null;

    if (!payload) {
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

    const docNumber = String(formData.get('docNumber') || '').trim();
    const title = String(formData.get('title') || '').trim();
    const issuedDate = String(formData.get('issuedDate') || '');
    const effectiveDate = String(formData.get('effectiveDate') || '');
    const version = String(formData.get('version') || '1.0').trim();
    const isIndefinite = formData.get('isIndefinite') === 'true';
    const expiryDate = isIndefinite ? null : String(formData.get('expiryDate') || '') || null;
    const file = formData.get('file');

    if (!docNumber || !title || !issuedDate || !effectiveDate) {
      return NextResponse.json({ error: 'Vui lòng điền đầy đủ Số văn bản, Tiêu đề, Ngày ban hành và Ngày hiệu lực' }, { status: 400 });
    }

    if (!(file instanceof File)) {
      return NextResponse.json({ error: 'Văn bản ban hành BẮT BUỘC phải đính kèm tệp văn bản/quyết định (PDF, DOCX, ZIP...)' }, { status: 400 });
    }

    if (!isIndefinite && expiryDate && expiryDate < effectiveDate) {
      return NextResponse.json({ error: 'Ngày hết hạn phải sau Ngày hiệu lực' }, { status: 400 });
    }

    const existing = await prisma.issuedDocument.findUnique({
      where: { companyId_docNumber: { companyId, docNumber } },
    });
    if (existing) {
      return NextResponse.json({ error: 'Số văn bản/quyết định này đã tồn tại trong công ty' }, { status: 400 });
    }

    // Save uploaded file
    const buffer = Buffer.from(await file.arrayBuffer());
    const saved = await StorageProvider.uploadFile(
      companyId,
      'ISSUED_DOCUMENT',
      file.name,
      buffer,
      file.type || 'application/pdf'
    );

    const todayStr = new Date().toISOString().slice(0, 10);
    let computedStatus = 'EFFECTIVE';
    if (effectiveDate > todayStr) {
      computedStatus = 'PENDING';
    } else if (!isIndefinite && expiryDate && todayStr > expiryDate) {
      computedStatus = 'EXPIRED';
    }

    let scopeType = String(formData.get('scopeType') || 'SPECIFIC_COMPANIES');
    let applicableCompanyIds: string[] = [];
    let applicableCompanyNames: string[] = [];

    try {
      const idsVal = formData.get('applicableCompanyIds');
      if (idsVal) applicableCompanyIds = JSON.parse(String(idsVal));
    } catch {
      applicableCompanyIds = [companyId];
    }

    try {
      const namesVal = formData.get('applicableCompanyNames');
      if (namesVal) applicableCompanyNames = JSON.parse(String(namesVal));
    } catch {
      applicableCompanyNames = [];
    }

    // Công ty nào chỉ được đăng công ty đó; chỉ System Admin mới được đăng Toàn tập đoàn hoặc nhiều công ty
    if (!payload.isSystemAdmin) {
      scopeType = 'SPECIFIC_COMPANIES';
      applicableCompanyIds = [companyId];
      const ownComp = await prisma.company.findUnique({ where: { id: companyId }, select: { name: true } });
      applicableCompanyNames = ownComp?.name ? [ownComp.name] : [];
    } else if (scopeType === 'SPECIFIC_COMPANIES' && applicableCompanyIds.length === 0) {
      applicableCompanyIds = [companyId];
    }

    const targetScopeJson = JSON.stringify({
      fileName: file.name,
      fileSize: saved.fileSize,
      mimeType: file.type || 'application/pdf',
      isIndefinite,
      expiryDate,
      scopeType,
      isAllGroup: scopeType === 'ALL_GROUP',
      applicableCompanyIds,
      applicableCompanyNames,
    });

    const document = await prisma.issuedDocument.create({
      data: {
        companyId,
        docNumber,
        title,
        issuedDate,
        effectiveDate,
        version: version || '1.0',
        status: computedStatus,
        fileDriveId: saved.driveFileId,
        targetScopeJson,
      },
    });

    writeAuditLog({
      userId: payload.userId,
      companyId,
      action: 'CREATE',
      module: 'ISSUED_DOCUMENT',
      recordId: document.id,
      details: {
        message: `Ban hành văn bản số "${docNumber}": ${title}`,
        docNumber,
        title,
        effectiveDate,
        scopeType,
      },
      req,
    });

    return NextResponse.json(document);
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
