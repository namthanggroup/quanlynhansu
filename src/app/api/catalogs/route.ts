import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { verifyToken } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { getOrSetServerCache, bumpServerCacheVersion } from '@/lib/server-cache';
import { writeAuditLog } from '@/lib/audit-log';

export function parseCatalogMeta(cat: any) {
  let hasSizes = false;
  let allowedSizes: string[] = [];
  let positionIds: string[] = [];
  let jobTitleIds: string[] = [];
  let departmentIds: string[] = [];
  let staffSubGroups: string[] = [];
  let descriptionText = cat.description || '';

  if (cat.description) {
    try {
      const meta = JSON.parse(cat.description);
      if (
        typeof meta === 'object' &&
        meta !== null &&
        ('hasSizes' in meta ||
          'text' in meta ||
          'positionIds' in meta ||
          'jobTitleIds' in meta ||
          'departmentIds' in meta ||
          'staffSubGroups' in meta)
      ) {
        descriptionText = meta.text || '';
        hasSizes = Boolean(meta.hasSizes);
        allowedSizes = Array.isArray(meta.allowedSizes) ? meta.allowedSizes : [];
        positionIds = Array.isArray(meta.positionIds)
          ? Array.from(new Set(meta.positionIds.map(String).filter(Boolean)))
          : [];
        jobTitleIds = Array.isArray(meta.jobTitleIds)
          ? Array.from(new Set(meta.jobTitleIds.map(String).filter(Boolean)))
          : [];
        departmentIds = Array.isArray(meta.departmentIds)
          ? Array.from(new Set(meta.departmentIds.map(String).filter(Boolean)))
          : [];
        staffSubGroups = Array.isArray(meta.staffSubGroups)
          ? Array.from(
              new Set(
                meta.staffSubGroups
                  .map((s: any) => String(s || '').trim().toLocaleUpperCase('vi-VN'))
                  .filter(Boolean)
              )
            )
          : [];
      }
    } catch {
      descriptionText = cat.description;
    }
  }

  if (
    cat.parentId &&
    (cat.type === 'POSITION' || cat.type === 'JOB_TITLE') &&
    !departmentIds.includes(cat.parentId)
  ) {
    departmentIds = [cat.parentId, ...departmentIds];
  }

  return {
    ...cat,
    description: descriptionText,
    descriptionText,
    hasSizes,
    allowedSizes,
    positionIds,
    jobTitleIds,
    departmentIds,
    staffSubGroups,
  };
}

function buildDescriptionJson(
  type: string,
  text: string,
  opts: {
    hasSizes?: boolean;
    allowedSizes?: string[];
    positionIds?: string[];
    jobTitleIds?: string[];
    departmentIds?: string[];
    staffSubGroups?: string[];
  }
): string {
  if (type === 'UNIFORM_TYPE') {
    return JSON.stringify({
      text: text || '',
      hasSizes: Boolean(opts.hasSizes),
      allowedSizes: opts.allowedSizes || [],
    });
  }
  if (type === 'DEPARTMENT') {
    const posIds = Array.from(new Set((opts.positionIds || []).map(String).filter(Boolean)));
    const jobIds = Array.from(new Set((opts.jobTitleIds || []).map(String).filter(Boolean)));
    const subGroups = Array.from(
      new Set(
        (opts.staffSubGroups || [])
          .map((s) => String(s || '').trim().toLocaleUpperCase('vi-VN'))
          .filter(Boolean)
      )
    );
    if (posIds.length > 0 || jobIds.length > 0 || subGroups.length > 0 || text) {
      return JSON.stringify({
        text: text || '',
        positionIds: posIds,
        jobTitleIds: jobIds,
        staffSubGroups: subGroups,
      });
    }
    return text || '';
  }
  if (type === 'POSITION' || type === 'JOB_TITLE') {
    const deptIds = Array.from(new Set((opts.departmentIds || []).map(String).filter(Boolean)));
    if (deptIds.length > 0 || text) {
      return JSON.stringify({
        text: text || '',
        departmentIds: deptIds,
      });
    }
    return text || '';
  }
  return text || '';
}

async function syncDepartmentPositionLinksForDept(deptId: string, nextPositionIds: string[]) {
  const cleanPosIds = Array.from(new Set(nextPositionIds.map(String).filter(Boolean)));
  const allPositions = await prisma.catalog.findMany({
    where: { type: 'POSITION', companyId: null },
  });

  for (const pos of allPositions) {
    const parsed = parseCatalogMeta(pos);
    const currentlyHas = parsed.departmentIds.includes(deptId) || pos.parentId === deptId;
    const shouldHave = cleanPosIds.includes(pos.id);

    if (currentlyHas !== shouldHave) {
      const nextDeptIds = shouldHave
        ? Array.from(new Set([...parsed.departmentIds, deptId]))
        : parsed.departmentIds.filter((id: string) => id !== deptId);
      const nextParentId =
        pos.parentId === deptId && !shouldHave
          ? nextDeptIds[0] || null
          : !pos.parentId && shouldHave
          ? deptId
          : pos.parentId;
      await prisma.catalog.update({
        where: { id: pos.id },
        data: {
          parentId: nextParentId,
          description: buildDescriptionJson('POSITION', parsed.descriptionText, {
            departmentIds: nextDeptIds,
          }),
        },
      });
    }
  }
}

async function syncDepartmentPositionLinksForPos(posId: string, nextDepartmentIds: string[]) {
  const cleanDeptIds = Array.from(new Set(nextDepartmentIds.map(String).filter(Boolean)));
  const allDepts = await prisma.catalog.findMany({
    where: { type: 'DEPARTMENT', companyId: null },
  });

  for (const dept of allDepts) {
    const parsed = parseCatalogMeta(dept);
    const currentlyHas = parsed.positionIds.includes(posId);
    const shouldHave = cleanDeptIds.includes(dept.id);

    if (currentlyHas !== shouldHave) {
      const nextPosIds = shouldHave
        ? Array.from(new Set([...parsed.positionIds, posId]))
        : parsed.positionIds.filter((id: string) => id !== posId);
      await prisma.catalog.update({
        where: { id: dept.id },
        data: {
          description: buildDescriptionJson('DEPARTMENT', parsed.descriptionText, {
            positionIds: nextPosIds,
            jobTitleIds: parsed.jobTitleIds,
            staffSubGroups: parsed.staffSubGroups,
          }),
        },
      });
    }
  }
}

async function syncDepartmentJobTitleLinksForDept(deptId: string, nextJobTitleIds: string[]) {
  const cleanJobIds = Array.from(new Set(nextJobTitleIds.map(String).filter(Boolean)));
  const allJobTitles = await prisma.catalog.findMany({
    where: { type: 'JOB_TITLE', companyId: null },
  });

  for (const job of allJobTitles) {
    const parsed = parseCatalogMeta(job);
    const currentlyHas = parsed.departmentIds.includes(deptId) || job.parentId === deptId;
    const shouldHave = cleanJobIds.includes(job.id);

    if (currentlyHas !== shouldHave) {
      const nextDeptIds = shouldHave
        ? Array.from(new Set([...parsed.departmentIds, deptId]))
        : parsed.departmentIds.filter((id: string) => id !== deptId);
      const nextParentId =
        job.parentId === deptId && !shouldHave
          ? nextDeptIds[0] || null
          : !job.parentId && shouldHave
          ? deptId
          : job.parentId;
      await prisma.catalog.update({
        where: { id: job.id },
        data: {
          parentId: nextParentId,
          description: buildDescriptionJson('JOB_TITLE', parsed.descriptionText, {
            departmentIds: nextDeptIds,
          }),
        },
      });
    }
  }
}

async function syncDepartmentJobTitleLinksForJob(jobId: string, nextDepartmentIds: string[]) {
  const cleanDeptIds = Array.from(new Set(nextDepartmentIds.map(String).filter(Boolean)));
  const allDepts = await prisma.catalog.findMany({
    where: { type: 'DEPARTMENT', companyId: null },
  });

  for (const dept of allDepts) {
    const parsed = parseCatalogMeta(dept);
    const currentlyHas = parsed.jobTitleIds.includes(jobId);
    const shouldHave = cleanDeptIds.includes(dept.id);

    if (currentlyHas !== shouldHave) {
      const nextJobIds = shouldHave
        ? Array.from(new Set([...parsed.jobTitleIds, jobId]))
        : parsed.jobTitleIds.filter((id: string) => id !== jobId);
      await prisma.catalog.update({
        where: { id: dept.id },
        data: {
          description: buildDescriptionJson('DEPARTMENT', parsed.descriptionText, {
            positionIds: parsed.positionIds,
            jobTitleIds: nextJobIds,
            staffSubGroups: parsed.staffSubGroups,
          }),
        },
      });
    }
  }
}

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const type = searchParams.get('type');
    const includeInactive = searchParams.get('includeInactive') === 'true';

    const result = await getOrSetServerCache(
      JSON.stringify(['catalogs', type || 'ALL', includeInactive]),
      120000,
      async () => {
        const where: any = {};
        if (type) where.type = type;
        if (!includeInactive) {
          where.status = 'ACTIVE';
        }
        where.companyId = null;

        const catalogs = await prisma.catalog.findMany({
          where,
          include: {
            parent: { select: { id: true, code: true, name: true } },
          },
          orderBy: [{ type: 'asc' }, { sortOrder: 'asc' }, { name: 'asc' }],
        });

        return catalogs.map(parseCatalogMeta);
      }
    );

    return NextResponse.json(result);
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
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json();
    const {
      type,
      code,
      name,
      description,
      parentId,
      hasSizes,
      allowedSizes,
      positionIds,
      jobTitleIds,
      departmentIds,
      staffSubGroups,
      status,
    } = body;

    if (!type || !code || !name) {
      return NextResponse.json({ error: 'Vui lòng điền đầy đủ Loại danh mục, Mã và Tên' }, { status: 400 });
    }

    if (type === 'BRANCH') {
      return NextResponse.json({ error: 'Vui lòng khai báo chi nhánh trong mục Quản lý Công ty' }, { status: 400 });
    }
    if (!payload.isSystemAdmin) {
      return NextResponse.json(
        { error: 'Chỉ Quản trị Hệ thống được khai báo danh mục dùng chung toàn tập đoàn' },
        { status: 403 }
      );
    }

    const sizeList = Array.isArray(allowedSizes)
      ? allowedSizes.map((s: any) => String(s).trim()).filter(Boolean)
      : typeof allowedSizes === 'string'
      ? allowedSizes
          .split(',')
          .map((s: string) => s.trim())
          .filter(Boolean)
      : [];

    const posIdList = Array.isArray(positionIds)
      ? Array.from(new Set(positionIds.map(String).filter(Boolean)))
      : [];
    const jobIdList = Array.isArray(jobTitleIds)
      ? Array.from(new Set(jobTitleIds.map(String).filter(Boolean)))
      : [];
    const deptIdList = Array.isArray(departmentIds)
      ? Array.from(new Set(departmentIds.map(String).filter(Boolean)))
      : parentId && (type === 'POSITION' || type === 'JOB_TITLE')
      ? [String(parentId)]
      : [];
    const subGroupList = Array.isArray(staffSubGroups)
      ? Array.from(
          new Set(
            staffSubGroups
              .map((s: any) => String(s || '').trim().toLocaleUpperCase('vi-VN'))
              .filter(Boolean)
          )
        )
      : [];

    const finalDescription = buildDescriptionJson(type, description || '', {
      hasSizes: Boolean(hasSizes),
      allowedSizes: sizeList,
      positionIds: posIdList,
      jobTitleIds: jobIdList,
      departmentIds: deptIdList,
      staffSubGroups: subGroupList,
    });

    const finalStatus = status === 'INACTIVE' ? 'INACTIVE' : 'ACTIVE';
    const effectiveParentId =
      type === 'POSITION' || type === 'JOB_TITLE'
        ? parentId || deptIdList[0] || null
        : parentId || null;

    const catalog = await prisma.catalog.create({
      data: {
        companyId: null,
        type,
        code: code.toUpperCase().trim(),
        name: name.trim(),
        description: finalDescription,
        parentId: effectiveParentId,
        status: finalStatus,
      },
    });

    if (type === 'DEPARTMENT') {
      if (posIdList.length > 0) {
        await syncDepartmentPositionLinksForDept(catalog.id, posIdList);
      }
      if (jobIdList.length > 0) {
        await syncDepartmentJobTitleLinksForDept(catalog.id, jobIdList);
      }
    } else if (type === 'POSITION' && deptIdList.length > 0) {
      await syncDepartmentPositionLinksForPos(catalog.id, deptIdList);
    } else if (type === 'JOB_TITLE' && deptIdList.length > 0) {
      await syncDepartmentJobTitleLinksForJob(catalog.id, deptIdList);
    }

    bumpServerCacheVersion();

    writeAuditLog({
      userId: payload.userId,
      companyId: payload.activeCompanyId,
      action: 'CREATE',
      module: 'CATALOG',
      recordId: catalog.id,
      details: {
        message: `Thêm danh mục [${type}]: ${catalog.name} (${catalog.code})`,
        type,
        code: catalog.code,
        name: catalog.name,
        status: finalStatus,
      },
      req,
    });

    return NextResponse.json(parseCatalogMeta(catalog));
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

export async function PUT(req: Request) {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get('token')?.value;
    const payload = token ? verifyToken(token) : null;

    if (!payload || !payload.isSystemAdmin) {
      return NextResponse.json({ error: 'Chỉ Quản trị Hệ thống được cập nhật danh mục' }, { status: 403 });
    }

    const body = await req.json();
    const {
      id,
      code,
      name,
      description,
      parentId,
      hasSizes,
      allowedSizes,
      positionIds,
      jobTitleIds,
      departmentIds,
      staffSubGroups,
      status,
    } = body;

    if (!id) {
      return NextResponse.json({ error: 'Thiếu ID danh mục' }, { status: 400 });
    }

    const existing = await prisma.catalog.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: 'Danh mục không tồn tại' }, { status: 404 });
    }

    const parsedExisting = parseCatalogMeta(existing);
    const nextText = description !== undefined ? description : parsedExisting.descriptionText;
    const nextHasSizes = hasSizes !== undefined ? Boolean(hasSizes) : parsedExisting.hasSizes;
    const sizeList =
      allowedSizes !== undefined
        ? Array.isArray(allowedSizes)
          ? allowedSizes.map((s: any) => String(s).trim()).filter(Boolean)
          : typeof allowedSizes === 'string'
          ? allowedSizes
              .split(',')
              .map((s: string) => s.trim())
              .filter(Boolean)
          : []
        : parsedExisting.allowedSizes;

    const nextPosIds =
      positionIds !== undefined
        ? Array.isArray(positionIds)
          ? Array.from(new Set(positionIds.map(String).filter(Boolean)))
          : []
        : parsedExisting.positionIds;

    const nextJobIds =
      jobTitleIds !== undefined
        ? Array.isArray(jobTitleIds)
          ? Array.from(new Set(jobTitleIds.map(String).filter(Boolean)))
          : []
        : parsedExisting.jobTitleIds;

    let nextDeptIds =
      departmentIds !== undefined
        ? Array.isArray(departmentIds)
          ? Array.from(new Set(departmentIds.map(String).filter(Boolean)))
          : []
        : parsedExisting.departmentIds;

    if (
      (existing.type === 'POSITION' || existing.type === 'JOB_TITLE') &&
      parentId !== undefined &&
      departmentIds === undefined
    ) {
      nextDeptIds = parentId ? [String(parentId)] : [];
    }

    const nextSubGroups =
      staffSubGroups !== undefined
        ? Array.isArray(staffSubGroups)
          ? Array.from(
              new Set(
                staffSubGroups
                  .map((s: any) => String(s || '').trim().toLocaleUpperCase('vi-VN'))
                  .filter(Boolean)
              )
            )
          : []
        : parsedExisting.staffSubGroups;

    const finalDescription = buildDescriptionJson(existing.type, nextText || '', {
      hasSizes: nextHasSizes,
      allowedSizes: sizeList,
      positionIds: nextPosIds,
      jobTitleIds: nextJobIds,
      departmentIds: nextDeptIds,
      staffSubGroups: nextSubGroups,
    });

    const finalStatus =
      status === 'INACTIVE' ? 'INACTIVE' : status === 'ACTIVE' ? 'ACTIVE' : existing.status;

    const effectiveParentId =
      existing.type === 'POSITION' || existing.type === 'JOB_TITLE'
        ? parentId !== undefined
          ? parentId || null
          : nextDeptIds[0] || null
        : parentId !== undefined
        ? parentId || null
        : existing.parentId;

    const updated = await prisma.catalog.update({
      where: { id },
      data: {
        ...(code ? { code: String(code).toUpperCase().trim() } : {}),
        name: name ? name.trim() : existing.name,
        description: finalDescription,
        parentId: effectiveParentId,
        status: finalStatus,
      },
    });

    if (existing.type === 'DEPARTMENT') {
      if (positionIds !== undefined) {
        await syncDepartmentPositionLinksForDept(updated.id, nextPosIds);
      }
      if (jobTitleIds !== undefined) {
        await syncDepartmentJobTitleLinksForDept(updated.id, nextJobIds);
      }
    } else if (existing.type === 'POSITION' && (departmentIds !== undefined || parentId !== undefined)) {
      await syncDepartmentPositionLinksForPos(updated.id, nextDeptIds);
    } else if (existing.type === 'JOB_TITLE' && (departmentIds !== undefined || parentId !== undefined)) {
      await syncDepartmentJobTitleLinksForJob(updated.id, nextDeptIds);
    }

    bumpServerCacheVersion();

    writeAuditLog({
      userId: payload.userId,
      companyId: payload.activeCompanyId,
      action: 'UPDATE',
      module: 'CATALOG',
      recordId: updated.id,
      details: {
        message: `Cập nhật danh mục [${updated.type}]: ${updated.name} (${updated.code}) - Trạng thái: ${finalStatus}`,
        type: updated.type,
        code: updated.code,
        name: updated.name,
        status: finalStatus,
      },
      req,
    });

    return NextResponse.json(parseCatalogMeta(updated));
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

export async function PATCH(req: Request) {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get('token')?.value;
    const payload = token ? verifyToken(token) : null;

    if (!payload || !payload.isSystemAdmin) {
      return NextResponse.json(
        { error: 'Chỉ Quản trị Hệ thống được cấu hình liên kết Khối nhân sự và Phòng ban' },
        { status: 403 }
      );
    }

    const body = await req.json();
    const departmentStaffGroups: Record<string, string[]> =
      body?.departmentStaffGroups && typeof body.departmentStaffGroups === 'object'
        ? body.departmentStaffGroups
        : {};

    const deptIds = Object.keys(departmentStaffGroups);
    if (deptIds.length === 0) {
      return NextResponse.json({ error: 'Không có dữ liệu cấu hình để lưu' }, { status: 400 });
    }

    const existingDepts = await prisma.catalog.findMany({
      where: { id: { in: deptIds }, type: 'DEPARTMENT', companyId: null },
    });

    await prisma.$transaction(
      existingDepts.map((dept) => {
        const parsed = parseCatalogMeta(dept);
        const rawList = departmentStaffGroups[dept.id];
        const nextSubGroups = Array.isArray(rawList)
          ? Array.from(
              new Set(
                rawList
                  .map((s: any) => String(s || '').trim().toLocaleUpperCase('vi-VN'))
                  .filter(Boolean)
              )
            )
          : [];
        return prisma.catalog.update({
          where: { id: dept.id },
          data: {
            description: buildDescriptionJson('DEPARTMENT', parsed.descriptionText, {
              positionIds: parsed.positionIds,
              jobTitleIds: parsed.jobTitleIds,
              staffSubGroups: nextSubGroups,
            }),
          },
        });
      })
    );

    bumpServerCacheVersion();

    writeAuditLog({
      userId: payload.userId,
      companyId: payload.activeCompanyId,
      action: 'UPDATE',
      module: 'CATALOG',
      recordId: 'DEPT_STAFF_SUBGROUP_MAP',
      details: {
        message: `Cập nhật cấu hình liên kết Khối nhân sự ↔ Phòng ban (${existingDepts.length} phòng ban)`,
      },
      req,
    });

    return NextResponse.json({ success: true, updatedCount: existingDepts.length });
  } catch (error: any) {
    return NextResponse.json({ error: error.message || 'Không thể lưu cấu hình' }, { status: 500 });
  }
}
