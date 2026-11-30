import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { verifyToken } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { getOrSetServerCache } from '@/lib/server-cache';
import { StorageProvider } from '@/lib/storage';
import { writeAuditLog } from '@/lib/audit-log';

export async function GET(req: Request) {
  try {
    const token = (await cookies()).get('token')?.value;
    const payload = token ? verifyToken(token) : null;
    if (!payload) return NextResponse.json({ error: 'Phiên đăng nhập đã hết hạn' }, { status: 401 });

    const { searchParams } = new URL(req.url);
    const contractTypeIdFilter = searchParams.get('contractTypeId');
    const companyIdFilter = searchParams.get('companyId');
    const branchIdFilter = searchParams.get('branchId');
    const staffGroupFilter = searchParams.get('staffGroup');

    const cacheKey = JSON.stringify([
      'contract-templates',
      contractTypeIdFilter || '',
      companyIdFilter || '',
      branchIdFilter || '',
      staffGroupFilter || '',
    ]);
    const result = await getOrSetServerCache(cacheKey, 120000, async () => {
    const [templates, companies, branches, contractTypes] = await Promise.all([
      prisma.contractTemplate.findMany({
        orderBy: { createdAt: 'desc' },
      }),
      prisma.company.findMany({
        select: { id: true, code: true, name: true },
        orderBy: { name: 'asc' },
      }),
      prisma.branch.findMany({
        select: { id: true, code: true, name: true, companyId: true },
        orderBy: { name: 'asc' },
      }),
      prisma.catalog.findMany({
        where: { type: 'CONTRACT_TYPE', companyId: null },
        orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
      }),
    ]);

    const companyMap = new Map(companies.map((c) => [c.id, c]));
    const contractTypeMap = new Map(contractTypes.map((t) => [t.id, t]));
    const activeContractTypes = contractTypes.filter(
      (t) => t.status === 'ACTIVE' || t.status === 'HOẠT ĐỘNG'
    );

    const formattedTemplates = templates
      .map((tpl) => {
        let rawList: string[] = [];
        try {
          rawList = JSON.parse(tpl.companyIdsJson || '[]');
        } catch {
          rawList = [];
        }

        const staffGroupToken = rawList.find((item) => typeof item === 'string' && item.startsWith('__STAFF_GROUP:'));
        const staffGroup = staffGroupToken ? staffGroupToken.replace('__STAFF_GROUP:', '') : 'ALL';
        const branchTokens = rawList.filter((item) => typeof item === 'string' && item.startsWith('__BRANCH:'));
        const rawBranchIds = branchTokens.map((t) => t.replace('__BRANCH:', '')).filter(Boolean);
        const branchIds = rawBranchIds.length > 0 ? rawBranchIds : ['ALL'];
        const isAllBranches = branchIds.includes('ALL');

        const companyIds = rawList.filter(
          (item) => typeof item === 'string' && !item.startsWith('__STAFF_GROUP:') && !item.startsWith('__BRANCH:')
        );

        const isAllCompanies = companyIds.includes('ALL');
        const applicableCompanies = isAllCompanies
          ? companies
          : companies.filter((c) => companyIds.includes(c.id));

        const applicableCompanyIdSet = new Set(applicableCompanies.map((c) => c.id));
        const applicableBranches = isAllBranches
          ? branches.filter((b) => isAllCompanies || applicableCompanyIdSet.has(b.companyId))
          : branches.filter((b) => branchIds.includes(b.id));

        const isAllContractTypes = tpl.contractTypeId === 'ALL';
        const contractType = isAllContractTypes
          ? { id: 'ALL', code: 'ALL', name: 'Áp dụng tất cả hợp đồng' }
          : tpl.contractTypeId === 'DECISION_RESIGNED'
          ? { id: 'DECISION_RESIGNED', code: 'QD_NGHI_VIEC', name: 'Quyết định Nghỉ việc (Trạng thái: Nghỉ việc)' }
          : tpl.contractTypeId === 'DECISION_TERMINATED'
          ? { id: 'DECISION_TERMINATED', code: 'QD_SA_THAI', name: 'Quyết định Sa thải (Trạng thái: Sa thải)' }
          : tpl.contractTypeId === 'DEBT_CONFIRMATION'
          ? { id: 'DEBT_CONFIRMATION', code: 'XAC_NHAN_CONG_NO', name: 'Xác nhận Công nợ (Công nợ / Nghỉ việc)' }
          : contractTypeMap.get(tpl.contractTypeId) || null;

        return {
          ...tpl,
          companyIds,
          branchIds,
          staffGroup,
          isAllCompanies,
          isAllBranches,
          isAllContractTypes,
          applicableCompanies,
          applicableBranches,
          contractType,
        };
      })
      .filter((tpl) => {
        if (contractTypeIdFilter) {
          if (
            contractTypeIdFilter === 'DECISION_RESIGNED' ||
            contractTypeIdFilter === 'DECISION_TERMINATED' ||
            contractTypeIdFilter === 'DEBT_CONFIRMATION'
          ) {
            if (tpl.contractTypeId !== contractTypeIdFilter) return false;
          } else {
            if (tpl.contractTypeId !== 'ALL' && tpl.contractTypeId !== contractTypeIdFilter) return false;
          }
        }
        if (companyIdFilter) {
          if (!tpl.isAllCompanies && !tpl.companyIds.includes(companyIdFilter)) return false;
        }
        if (branchIdFilter) {
          if (!tpl.isAllBranches && !tpl.branchIds.includes(branchIdFilter)) return false;
        }
        if (staffGroupFilter && staffGroupFilter !== 'ALL') {
          if (tpl.staffGroup !== 'ALL' && tpl.staffGroup !== staffGroupFilter) return false;
        }
        return true;
      });

    return {
      templates: formattedTemplates,
      companies,
      branches,
      contractTypes: activeContractTypes,
    };
    });

    return NextResponse.json(result);
  } catch (error: any) {
    return NextResponse.json({ error: error.message || 'Lỗi khi tải danh sách mẫu hợp đồng' }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const token = (await cookies()).get('token')?.value;
    const payload = token ? verifyToken(token) : null;
    if (!payload) return NextResponse.json({ error: 'Phiên đăng nhập đã hết hạn' }, { status: 401 });

    const formData = await req.formData();
    const name = String(formData.get('name') || '').trim();
    const contractTypeId = String(formData.get('contractTypeId') || '');
    const companyIdsRaw = String(formData.get('companyIds') || '[]');
    const branchIdsRaw = String(formData.get('branchIds') || '["ALL"]');
    const staffGroup = String(formData.get('staffGroup') || 'ALL');
    const description = String(formData.get('description') || '');
    const file = formData.get('file');

    if (!name) return NextResponse.json({ error: 'Vui lòng nhập tên mẫu hợp đồng' }, { status: 400 });
    if (!contractTypeId) return NextResponse.json({ error: 'Vui lòng chọn loại hợp đồng áp dụng' }, { status: 400 });
    if (!(file instanceof File)) return NextResponse.json({ error: 'Vui lòng chọn tệp DOCX mẫu' }, { status: 400 });
    if (!file.name.toLowerCase().endsWith('.docx')) {
      return NextResponse.json({ error: 'Chỉ chấp nhận tệp Word định dạng .docx' }, { status: 400 });
    }

    let companyIds: string[] = [];
    try {
      companyIds = JSON.parse(companyIdsRaw);
    } catch {
      companyIds = ['ALL'];
    }
    companyIds = companyIds.filter(
      (item) => typeof item === 'string' && !item.startsWith('__STAFF_GROUP:') && !item.startsWith('__BRANCH:')
    );

    if (companyIds.length === 0) {
      return NextResponse.json({ error: 'Vui lòng chọn ít nhất 1 công ty áp dụng' }, { status: 400 });
    }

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

    const companyIdForStorage = payload.activeCompanyId || (await prisma.company.findFirst({ orderBy: { createdAt: 'asc' } }))?.id || 'GLOBAL';
    const buffer = Buffer.from(await file.arrayBuffer());
    const saved = await StorageProvider.uploadFile(
      companyIdForStorage,
      'CONTRACT_TEMPLATE',
      file.name,
      buffer,
      file.type || 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    );

    const template = await prisma.contractTemplate.create({
      data: {
        name,
        contractTypeId,
        companyIdsJson: JSON.stringify(storedJsonList),
        fileName: file.name,
        fileSize: saved.fileSize,
        mimeType: file.type || 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        driveFileId: saved.driveFileId,
        description,
        status: 'ACTIVE',
      },
    });

    writeAuditLog({
      userId: payload.userId,
      companyId: payload.activeCompanyId,
      action: 'CREATE',
      module: 'CONTRACT_TEMPLATE',
      recordId: template.id,
      details: {
        message: `Tải lên mẫu hợp đồng mới: "${name}" (${file.name})`,
        name,
        fileName: file.name,
      },
      req,
    });

    return NextResponse.json(template);
  } catch (error: any) {
    return NextResponse.json({ error: error.message || 'Không thể tạo mẫu hợp đồng' }, { status: 500 });
  }
}
