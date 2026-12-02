import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { verifyToken, getEffectiveBranchFilter, isSystemAdminAllScope, isDirectorRole } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { getOrSetServerCache } from '@/lib/server-cache';
import { getNextContractNumber } from './next-number/route';
import { writeAuditLog } from '@/lib/audit-log';
import { normalizeStaffGroupToCode } from '@/lib/db-value-map';
import {
  getVietnamTodayIso,
  resolveEffectiveContractStatus,
  syncExpiredContracts,
} from '@/lib/contract-expiry';

async function resolveCompanyId(payload: ReturnType<typeof verifyToken>) {
  if (!payload) return null;
  if (isSystemAdminAllScope(payload)) return 'ALL';
  if (payload.activeCompanyId) return payload.activeCompanyId;
  if (!payload.isSystemAdmin) return null;

  const firstCompany = await prisma.company.findFirst({ orderBy: { createdAt: 'asc' }, select: { id: true } });
  return firstCompany?.id || null;
}

export async function GET(req: Request) {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get('token')?.value;
    const payload = token ? verifyToken(token) : null;

    if (!payload) {
      return NextResponse.json({ error: 'Phiên đăng nhập đã hết hạn' }, { status: 401 });
    }
    if (isDirectorRole(payload)) {
      return NextResponse.json([]);
    }

    await syncExpiredContracts();
    const todayVN = getVietnamTodayIso();

    const companyId = await resolveCompanyId(payload);
    if (!companyId) {
      return NextResponse.json({ error: 'Vui lòng tạo hoặc chọn công ty trước' }, { status: 400 });
    }

    const { searchParams } = new URL(req.url);
    const singleContractId = searchParams.get('contractId')?.trim() || '';
    const paginated = searchParams.get('paginated') === 'true';
    const page = Math.max(1, Number.parseInt(searchParams.get('page') || '1', 10) || 1);
    const pageSize = Math.min(200, Math.max(10, Number.parseInt(searchParams.get('pageSize') || '50', 10) || 50));
    const search = (searchParams.get('search') || '').trim();
    const filterStatus = (searchParams.get('status') || 'ALL').trim().toUpperCase();
    const filterType = (searchParams.get('typeId') || 'ALL').trim();
    const sortBy = (searchParams.get('sortBy') || 'createdAt').trim();
    const sortDir: 'asc' | 'desc' = searchParams.get('sortDir') === 'asc' ? 'asc' : 'desc';

    const isAllCompanies = companyId === 'ALL';
    const branchFilter = isAllCompanies ? null : await getEffectiveBranchFilter(prisma, payload, companyId);

    const contractSelect = {
      id: true,
      companyId: true,
      employeeId: true,
      contractNumber: true,
      contractType: true,
      typeId: true,
      signDate: true,
      startDate: true,
      endDate: true,
      baseSalary: true,
      responsibilitySalary: true,
      allowance: true,
      managementFee: true,
      vehicleCategory: true,
      vehicleType: true,
      licensePlate: true,
      chassisNumber: true,
      engineNumber: true,
      manufactureYear: true,
      vehicleNotes: true,
      status: true,
      notes: true,
      createdAt: true,
    };

    const empSelect = {
      id: true,
      companyId: true,
      employeeCode: true,
      fullName: true,
      phone: true,
      email: true,
      departmentId: true,
      positionId: true,
      branchId: true,
      staffGroup: true,
    };

    if (singleContractId) {
      const [contract, contractTypes] = await Promise.all([
        prisma.contract.findFirst({
          where: {
            id: singleContractId,
            ...(isAllCompanies ? {} : { companyId }),
          },
          select: {
            ...contractSelect,
            employee: { select: empSelect },
          },
        }),
        prisma.catalog.findMany({
          where: { type: 'CONTRACT_TYPE' },
          select: { id: true, name: true },
        }),
      ]);
      if (!contract) return NextResponse.json(null);
      const typeNames = new Map(contractTypes.map((t) => [t.id, t.name]));
      return NextResponse.json({
        ...contract,
        status: resolveEffectiveContractStatus(contract.status, contract.endDate, todayVN),
        employee: contract.employee
          ? {
              ...contract.employee,
              staffGroup: normalizeStaffGroupToCode(contract.employee.staffGroup, contract.employee.employeeCode),
            }
          : null,
        appendices: [],
        contractTypeName: contract.typeId
          ? typeNames.get(contract.typeId) || contract.contractType
          : contract.contractType,
      });
    }

    if (paginated) {
      const pageCacheKey = JSON.stringify([
        'contracts-page',
        todayVN,
        companyId,
        branchFilter || null,
        search.toLowerCase(),
        filterStatus,
        filterType,
        page,
        pageSize,
        sortBy,
        sortDir,
      ]);

      const pageResult = await getOrSetServerCache(pageCacheKey, 60000, async () => {
        const andClauses: any[] = [];
        if (!isAllCompanies) andClauses.push({ companyId });
        if (branchFilter) andClauses.push({ employee: { branchId: branchFilter } });
        if (filterStatus === 'ACTIVE') {
          andClauses.push({ status: 'ACTIVE' });
        } else if (filterStatus === 'EXPIRED') {
          andClauses.push({ status: 'EXPIRED' });
        } else if (filterStatus === 'TERMINATED') {
          andClauses.push({ status: 'TERMINATED' });
        } else if (filterStatus === 'INACTIVE') {
          andClauses.push({ status: { not: 'ACTIVE' } });
        }
        if (filterType && filterType !== 'ALL') {
          andClauses.push({
            OR: [{ typeId: filterType }, { contractType: filterType }],
          });
        }
        if (search) {
          andClauses.push({
            OR: [
              { contractNumber: { contains: search } },
              { employee: { fullName: { contains: search } } },
              { employee: { employeeCode: { contains: search } } },
            ],
          });
        }

        const where = andClauses.length > 0 ? { AND: andClauses } : {};
        const skip = (page - 1) * pageSize;

        let orderBy: any = [{ createdAt: 'desc' }];
        switch (sortBy) {
          case 'contractNumber':
            orderBy = [{ contractNumber: sortDir }, { createdAt: 'desc' }];
            break;
          case 'employeeName':
            orderBy = [{ employee: { fullName: sortDir } }, { createdAt: 'desc' }];
            break;
          case 'employeeCode':
            orderBy = [{ employee: { employeeCode: sortDir } }, { createdAt: 'desc' }];
            break;
          case 'contractType':
            orderBy = [{ contractType: sortDir }, { createdAt: 'desc' }];
            break;
          case 'startDate':
            orderBy = [{ startDate: sortDir }, { createdAt: 'desc' }];
            break;
          case 'endDate':
            orderBy = [{ endDate: sortDir }, { createdAt: 'desc' }];
            break;
          case 'baseSalary':
            orderBy = [{ baseSalary: sortDir }, { createdAt: 'desc' }];
            break;
          case 'status':
            orderBy = [{ status: sortDir }, { createdAt: 'desc' }];
            break;
          case 'notes':
            orderBy = [{ notes: sortDir }, { createdAt: 'desc' }];
            break;
          default:
            orderBy = [{ createdAt: sortDir }];
        }

        const [total, rows, contractTypes] = await Promise.all([
          prisma.contract.count({ where }),
          prisma.contract.findMany({
            where,
            select: {
              ...contractSelect,
              employee: { select: empSelect },
            },
            orderBy,
            skip,
            take: pageSize,
          }),
          prisma.catalog.findMany({
            where: { type: 'CONTRACT_TYPE' },
            select: { id: true, name: true },
          }),
        ]);

        const typeNames = new Map(contractTypes.map((t) => [t.id, t.name]));
        const items = rows.map((contract) => ({
          ...contract,
          status: resolveEffectiveContractStatus(contract.status, contract.endDate, todayVN),
          employee: contract.employee
            ? {
                ...contract.employee,
                staffGroup: normalizeStaffGroupToCode(contract.employee.staffGroup, contract.employee.employeeCode),
              }
            : null,
          appendices: [],
          contractTypeName: contract.typeId
            ? typeNames.get(contract.typeId) || contract.contractType
            : contract.contractType,
        }));

        return {
          items,
          total,
          page,
          pageSize,
          totalPages: Math.max(1, Math.ceil(total / pageSize)),
        };
      });

      return NextResponse.json(pageResult);
    }

    const cacheKey = JSON.stringify(['contracts', todayVN, companyId, branchFilter || null]);
    const result = await getOrSetServerCache(cacheKey, 60000, async () => {
      const [rawContracts, rawEmployees, contractTypes] = await Promise.all([
        prisma.contract.findMany({
          where: isAllCompanies ? {} : { companyId },
          select: contractSelect,
          orderBy: { createdAt: 'desc' },
        }),
        prisma.employee.findMany({
          where: isAllCompanies
            ? {}
            : branchFilter
            ? { companyId, branchId: branchFilter }
            : { companyId },
          select: empSelect,
        }),
        prisma.catalog.findMany({
          where: { type: 'CONTRACT_TYPE' },
          select: { id: true, name: true },
        }),
      ]);

      const empMap = new Map(
        rawEmployees.map((e) => [
          e.id,
          {
            ...e,
            staffGroup: normalizeStaffGroupToCode(e.staffGroup, e.employeeCode),
          },
        ])
      );
      const typeNames = new Map(contractTypes.map((type) => [type.id, type.name]));
      const filteredContracts = branchFilter
        ? rawContracts.filter((c) => empMap.has(c.employeeId))
        : rawContracts;

      return filteredContracts.map((contract) => ({
        ...contract,
        status: resolveEffectiveContractStatus(contract.status, contract.endDate, todayVN),
        employee: empMap.get(contract.employeeId) || null,
        appendices: [],
        contractTypeName: contract.typeId
          ? typeNames.get(contract.typeId) || contract.contractType
          : contract.contractType,
      }));
    });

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
      return NextResponse.json({ error: 'Phiên đăng nhập đã hết hạn' }, { status: 401 });
    }
    if (isDirectorRole(payload)) {
      return NextResponse.json(
        { error: 'Tài khoản Giám đốc không có quyền xem hoặc thao tác hợp đồng.' },
        { status: 403 }
      );
    }
    if (isDirectorRole(payload)) {
      return NextResponse.json([]);
    }

    await syncExpiredContracts();
    const todayVN = getVietnamTodayIso();

    const companyId = await resolveCompanyId(payload);
    if (!companyId) {
      return NextResponse.json({ error: 'Vui lòng tạo hoặc chọn công ty trước' }, { status: 400 });
    }
    const {
      employeeId,
      contractNumber,
      contractTypeId,
      startDate,
      durationUnit,
      durationValue,
      endDate,
      signDate,
      baseSalary,
      responsibilitySalary,
      allowance,
      managementFee,
      vehicleCategory,
      vehicleType,
      licensePlate,
      chassisNumber,
      engineNumber,
      manufactureYear,
      vehicleNotes,
      notes,
    } = await req.json();
    const parsedBaseSalary = Number(baseSalary || 0);
    const parsedResponsibilitySalary = Number(responsibilitySalary || 0);
    const parsedAllowance = Number(allowance || 0);
    const parsedManagementFee = Number(managementFee || 0);

    let finalContractNumber = typeof contractNumber === 'string' ? contractNumber.trim() : '';

    if (!employeeId || !startDate || !contractTypeId) {
      return NextResponse.json(
        { error: 'Vui lòng điền đầy đủ nhân viên, loại hợp đồng và ngày bắt đầu' },
        { status: 400 }
      );
    }

    const employee = await prisma.employee.findFirst({
      where:
        companyId === 'ALL' || payload.isSystemAdmin
          ? { id: employeeId }
          : { id: employeeId, companyId },
    });
    if (!employee) {
      return NextResponse.json({ error: 'Nhân viên không thuộc công ty đang chọn' }, { status: 400 });
    }
    const targetCompanyId = employee.companyId;

    if (!finalContractNumber) {
      finalContractNumber = await getNextContractNumber(targetCompanyId, contractTypeId, startDate);
    }

    const selectedContractType = await prisma.catalog.findFirst({
      where: {
        id: contractTypeId,
        type: 'CONTRACT_TYPE',
        status: 'ACTIVE',
        OR: [{ companyId: targetCompanyId }, { companyId: null }],
      },
    });
    if (!selectedContractType) {
      return NextResponse.json(
        { error: 'Loại hợp đồng không tồn tại, đã ngừng sử dụng hoặc không thuộc công ty đang chọn' },
        { status: 400 }
      );
    }

    if (
      !Number.isFinite(parsedBaseSalary) ||
      parsedBaseSalary < 0 ||
      !Number.isFinite(parsedResponsibilitySalary) ||
      parsedResponsibilitySalary < 0 ||
      !Number.isFinite(parsedAllowance) ||
      parsedAllowance < 0
    ) {
      return NextResponse.json(
        { error: 'Lương cơ bản, lương trách nhiệm và phụ cấp phải là số không âm' },
        { status: 400 }
      );
    }

    const isHdhtkd =
      selectedContractType.code === 'HDHTKD' ||
      String(selectedContractType.name || '').toLowerCase().includes('hợp tác kinh doanh');
    const normalizedVehicleCategory = isHdhtkd ? String(vehicleCategory || '').trim() : null;

    if (isHdhtkd && !normalizedVehicleCategory) {
      return NextResponse.json(
        {
          error:
            'Vui lòng chọn Loại xe (Xe Công ty, Xe thương quyền trả góp, Xe thương quyền hợp tác hoặc Xe Platform)',
        },
        { status: 400 }
      );
    }

    const isCompanyVehicle = !isHdhtkd || normalizedVehicleCategory === 'Xe Công ty';

    if (isHdhtkd && !isCompanyVehicle) {
      if (
        !String(vehicleType || '').trim() ||
        !String(licensePlate || '').trim() ||
        !String(chassisNumber || '').trim() ||
        !String(engineNumber || '').trim() ||
        !String(manufactureYear || '').trim()
      ) {
        return NextResponse.json(
          {
            error: `Đối với ${normalizedVehicleCategory}, vui lòng điền đầy đủ Dòng xe, Biển kiểm soát, Số khung, Số máy và Năm sản xuất`,
          },
          { status: 400 }
        );
      }
    }

    const empStatusUpper = String(employee.status || '').trim().toUpperCase();
    if (
      [
        'DEBT_CHECKING',
        'DEBT_CLEARED',
        'PENDING_DEBT',
        'RESIGNED',
        'TERMINATED',
        'NGHỈ VIỆC',
        'ĐANG XÁC NHẬN CÔNG NỢ',
      ].includes(empStatusUpper)
    ) {
      return NextResponse.json(
        {
          error:
            'Nhân viên đang xác nhận công nợ hoặc đã nghỉ việc nên không thể tạo thêm hợp đồng.',
        },
        { status: 400 }
      );
    }

    const overlappingContract = await prisma.contract.findFirst({
      where: {
        companyId: targetCompanyId,
        employeeId,
        status: 'ACTIVE',
        OR: [{ endDate: null }, { endDate: { gt: startDate } }],
      },
      orderBy: { startDate: 'desc' },
    });

    if (overlappingContract) {
      return NextResponse.json(
        {
          error: `Nhân viên đang có hợp đồng ${overlappingContract.contractNumber} còn hiệu lực. Vui lòng kết thúc hợp đồng cũ trước khi tạo hợp đồng mới.`,
        },
        { status: 409 }
      );
    }

    const parsedDurationValue = Number(durationValue || 0);
    const durationSpec =
      !endDate || durationUnit === 'INDEFINITE'
        ? 'DURATION:INDEFINITE'
        : durationUnit === 'YEAR' && Number.isFinite(parsedDurationValue) && parsedDurationValue > 0
        ? `DURATION:YEAR:${parsedDurationValue}`
        : durationUnit === 'MONTH' && Number.isFinite(parsedDurationValue) && parsedDurationValue > 0
        ? `DURATION:MONTH:${parsedDurationValue}`
        : null;

    let contract: any = null;
    for (let attempt = 0; attempt < 3; attempt += 1) {
      try {
        if (attempt > 0) {
          finalContractNumber = await getNextContractNumber(targetCompanyId, contractTypeId, startDate);
        }
        contract = await prisma.$transaction(async (tx) => {
          await tx.contract.updateMany({
            where: {
              employeeId,
              status: 'ACTIVE',
              endDate: { not: null, lte: startDate },
            },
            data: {
              status: 'EXPIRED',
            },
          });

          const codeUpper = String(selectedContractType.code || '').trim().toUpperCase();
          const nameLower = String(selectedContractType.name || '').trim().toLowerCase();
          const normalizedStatusCode =
            codeUpper === 'HDHTKD' || codeUpper === 'BUSINESS_COOPERATION' || nameLower.includes('hợp tác kinh doanh')
              ? 'BUSINESS_COOPERATION'
              : codeUpper === 'HDTV' || codeUpper === 'PROBATION' || nameLower.includes('thử việc')
              ? 'PROBATION'
              : 'LABOR';

          const created = await tx.contract.create({
            data: {
              companyId: targetCompanyId,
              employeeId,
              contractNumber: finalContractNumber,
              contractType: normalizedStatusCode,
              typeId: selectedContractType.id,
              startDate,
              endDate: endDate || null,
              docxTemplatePath: durationSpec,
              baseSalary: parsedBaseSalary,
              responsibilitySalary: parsedResponsibilitySalary,
              allowance: parsedAllowance,
              managementFee:
                !isCompanyVehicle && Number.isFinite(parsedManagementFee) && parsedManagementFee >= 0
                  ? parsedManagementFee
                  : 0,
              vehicleCategory: normalizedVehicleCategory,
              vehicleType: !isCompanyVehicle && vehicleType ? String(vehicleType).trim() : null,
              licensePlate: !isCompanyVehicle && licensePlate ? String(licensePlate).trim() : null,
              chassisNumber: !isCompanyVehicle && chassisNumber ? String(chassisNumber).trim() : null,
              engineNumber: !isCompanyVehicle && engineNumber ? String(engineNumber).trim() : null,
              manufactureYear: !isCompanyVehicle && manufactureYear ? String(manufactureYear).trim() : null,
              vehicleNotes: !isCompanyVehicle && vehicleNotes ? String(vehicleNotes).trim() : null,
              signDate: signDate || startDate,
              notes,
              status: 'ACTIVE',
            },
          });

          const earliestContract = await tx.contract.findFirst({
            where: { employeeId },
            orderBy: [{ startDate: 'asc' }, { signDate: 'asc' }, { createdAt: 'asc' }],
            select: { startDate: true, signDate: true },
          });
          const firstContractJoinDate = earliestContract?.startDate || earliestContract?.signDate || startDate;

          await tx.employee.update({
            where: { id: employeeId },
            data: {
              status: normalizedStatusCode,
              joinDate: firstContractJoinDate,
            },
          });

          return created;
        });
        break;
      } catch (error: any) {
        if (attempt < 2 && (error?.code === 'P2002' || error?.code === 'P2034')) continue;
        throw error;
      }
    }

    writeAuditLog({
      userId: payload.userId,
      companyId: targetCompanyId,
      action: 'CREATE',
      module: 'CONTRACT',
      recordId: contract.id,
      details: {
        message: `Tạo hợp đồng mới số ${contract.contractNumber} cho nhân viên ${employee.fullName} (${employee.employeeCode})`,
        employeeId: employee.id,
        contractNumber: contract.contractNumber,
        contractType: selectedContractType.name,
        employeeName: employee.fullName,
        employeeCode: employee.employeeCode,
        startDate,
        endDate: endDate || null,
      },
      req,
    });

    return NextResponse.json(contract);
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
