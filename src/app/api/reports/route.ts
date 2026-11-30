import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { verifyToken } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { addDays, format, startOfMonth, endOfMonth } from 'date-fns';

export async function GET(req: Request) {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get('token')?.value;
    const payload = token ? verifyToken(token) : null;

    const companyId = payload?.activeCompanyId;
    if (!companyId) {
      return NextResponse.json({ error: 'Chưa đăng nhập hoặc chưa chọn công ty' }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const branchId = searchParams.get('branchId');

    const now = new Date();
    const todayStr = format(now, 'yyyy-MM-dd');
    const warning30Days = format(addDays(now, 30), 'yyyy-MM-dd');
    const monthStart = format(startOfMonth(now), 'yyyy-MM-dd');
    const monthEnd = format(endOfMonth(now), 'yyyy-MM-dd');

    const employeeWhere: any = { companyId };
    if (branchId) employeeWhere.branchId = branchId;

    const contractWhere: any = { companyId, status: 'ACTIVE' };
    const uniformWhere: any = { companyId };
    if (branchId) uniformWhere.branchId = branchId;
    const assetWhere: any = { companyId };
    if (branchId) assetWhere.branchId = branchId;

    // Run all queries in parallel instead of 20+ sequential queries
    const [
      company,
      totalEmployees,
      activeEmployees,
      probationEmployees,
      resignedEmployees,
      newJoinersThisMonth,
      catalogs,
      deptGroups,
      expiringContractsCount,
      expiringLicensesCount,
      expiringCccdCount,
      totalAttendancesThisMonth,
      approvedLeaves,
      pendingLeaves,
      approvedTrips,
      pendingTrips,
      activeContracts,
      uniforms,
      totalAssets,
      inUseAssets,
      inStockAssets,
      maintenanceAssets,
      totalDocuments,
      pendingTransfers,
    ] = await Promise.all([
      prisma.company.findUnique({
        where: { id: companyId },
        include: { branches: { select: { id: true, code: true, name: true } } },
      }),
      prisma.employee.count({ where: employeeWhere }),
      prisma.employee.count({
        where: {
          ...employeeWhere,
          status: { in: ['PROBATION', 'LABOR', 'BUSINESS_COOPERATION', 'NO_CONTRACT'] },
        },
      }),
      prisma.employee.count({ where: { ...employeeWhere, status: 'PROBATION' } }),
      prisma.employee.count({ where: { ...employeeWhere, status: { in: ['RESIGNED', 'TERMINATED'] } } }),
      prisma.employee.count({
        where: { ...employeeWhere, joinDate: { gte: monthStart, lte: monthEnd } },
      }),
      prisma.catalog.findMany({
        where: {
          type: 'DEPARTMENT',
          OR: [{ companyId }, { companyId: null }],
        },
        select: { id: true, name: true },
      }),
      prisma.employee.groupBy({
        by: ['departmentId'],
        where: {
          ...employeeWhere,
          status: { notIn: ['RESIGNED', 'TERMINATED'] },
        },
        _count: { _all: true },
      }),
      prisma.contract.count({
        where: {
          ...contractWhere,
          endDate: { gte: todayStr, lte: warning30Days },
        },
      }),
      prisma.employee.count({
        where: {
          ...employeeWhere,
          driverLicenseExpiry: { gte: todayStr, lte: warning30Days },
        },
      }),
      prisma.employee.count({
        where: {
          ...employeeWhere,
          cccdExpiry: { gte: todayStr, lte: warning30Days },
        },
      }),
      prisma.attendance.count({
        where: { companyId, workDate: { gte: monthStart, lte: monthEnd } },
      }),
      prisma.leaveRequest.count({ where: { companyId, approvalStatus: 'APPROVED' } }),
      prisma.leaveRequest.count({ where: { companyId, approvalStatus: 'PENDING' } }),
      prisma.businessTrip.count({ where: { companyId, approvalStatus: 'APPROVED' } }),
      prisma.businessTrip.count({ where: { companyId, approvalStatus: 'PENDING' } }),
      prisma.contract.findMany({
        where: { companyId, status: 'ACTIVE' },
        select: { baseSalary: true, allowance: true },
      }),
      prisma.uniformItem.findMany({
        where: uniformWhere,
        select: { itemCode: true, itemName: true, currentStock: true, minStock: true },
      }),
      prisma.asset.count({ where: assetWhere }),
      prisma.asset.count({ where: { ...assetWhere, status: 'IN_USE' } }),
      prisma.asset.count({ where: { ...assetWhere, status: 'IN_STOCK' } }),
      prisma.asset.count({ where: { ...assetWhere, status: 'MAINTENANCE' } }),
      prisma.issuedDocument.count({ where: { companyId } }).catch(() => 0),
      prisma.itemTransfer
        .count({
          where: {
            OR: [{ fromCompanyId: companyId }, { toCompanyId: companyId }],
            status: 'PENDING',
          },
        })
        .catch(() => 0),
    ]);

    if (!company) {
      return NextResponse.json({ error: 'Không tìm thấy công ty' }, { status: 404 });
    }

    const deptCountMap = new Map(
      deptGroups
        .filter((g) => Boolean(g.departmentId))
        .map((g) => [g.departmentId as string, g._count._all])
    );

    const departmentStats = catalogs.map((dept) => ({
      id: dept.id,
      name: dept.name,
      count: deptCountMap.get(dept.id) || 0,
    }));

    const totalMonthlyBaseSalary = activeContracts.reduce((acc, c) => acc + (c.baseSalary || 0), 0);
    const totalMonthlyAllowance = activeContracts.reduce((acc, c) => acc + (c.allowance || 0), 0);

    const lowStockUniforms = uniforms.filter((u) => u.currentStock <= u.minStock);
    const totalUniformStock = uniforms.reduce((acc, u) => acc + u.currentStock, 0);

    return NextResponse.json({
      companyName: company.name,
      branches: company.branches,
      headcount: {
        total: totalEmployees,
        active: activeEmployees,
        probation: probationEmployees,
        resigned: resignedEmployees,
        newThisMonth: newJoinersThisMonth,
        departments: departmentStats.filter((d) => d.count > 0),
      },
      expirations: {
        contracts: expiringContractsCount,
        driverLicenses: expiringLicensesCount,
        cccds: expiringCccdCount,
        total: expiringContractsCount + expiringLicensesCount + expiringCccdCount,
      },
      attendance: {
        totalLogs: totalAttendancesThisMonth,
        approvedLeaves,
        pendingLeaves,
        approvedTrips,
        pendingTrips,
      },
      payroll: {
        totalBaseSalary: totalMonthlyBaseSalary,
        totalAllowance: totalMonthlyAllowance,
        totalEstimatedBudget: totalMonthlyBaseSalary + totalMonthlyAllowance,
      },
      uniforms: {
        itemCount: uniforms.length,
        totalStock: totalUniformStock,
        lowStockCount: lowStockUniforms.length,
        lowStockItems: lowStockUniforms.map((u) => ({
          code: u.itemCode,
          name: u.itemName,
          stock: u.currentStock,
          minStock: u.minStock,
        })),
      },
      documents: {
        total: totalDocuments,
      },
      assets: {
        total: totalAssets,
        inUse: inUseAssets,
        inStock: inStockAssets,
        maintenance: maintenanceAssets,
      },
      pendingApprovals: {
        leaves: pendingLeaves,
        trips: pendingTrips,
        transfers: pendingTransfers,
        total: pendingLeaves + pendingTrips + pendingTransfers,
      },
    });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
