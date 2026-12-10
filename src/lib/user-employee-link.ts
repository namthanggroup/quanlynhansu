import { prisma } from '@/lib/prisma';
import { invalidateDeviceSessionCache } from '@/lib/device-guard';
import { writeAuditLog } from '@/lib/audit-log';

const OFFBOARDED_STATUS_SET = new Set([
  'RESIGNED',
  'TERMINATED',
  'NGHỈ VIỆC',
  'ĐÃ NGHỈ VIỆC',
  'ĐÃ SA THẢI',
  'ĐÃ CHẤM DỨT',
]);

export function isEmployeeOffboardedStatus(status?: string | null): boolean {
  if (!status) return false;
  return OFFBOARDED_STATUS_SET.has(String(status).trim().toLocaleUpperCase('vi-VN'));
}

export async function autoLockAccountsForEmployee(
  employeeId: string,
  actorUserId?: string | null,
  req?: Request
): Promise<string[]> {
  if (!employeeId) return [];

  const emp = await prisma.employee.findUnique({
    where: { id: employeeId },
    select: {
      id: true,
      companyId: true,
      employeeCode: true,
      fullName: true,
      status: true,
      userId: true,
    },
  });

  if (!emp || !isEmployeeOffboardedStatus(emp.status)) {
    return [];
  }

  const orConditions: any[] = [{ linkedEmployeeId: emp.id }];
  if (emp.userId) {
    orConditions.push({ id: emp.userId });
  }

  const activeLinkedUsers = await prisma.user.findMany({
    where: {
      isSystemAdmin: false,
      isActive: { not: false },
      OR: orConditions,
    },
    select: { id: true, email: true, fullName: true },
  });

  if (activeLinkedUsers.length === 0) {
    return [];
  }

  const ids = activeLinkedUsers.map((u) => u.id);

  await prisma.user.updateMany({
    where: { id: { in: ids } },
    data: { isActive: false },
  });

  for (const u of activeLinkedUsers) {
    invalidateDeviceSessionCache(u.id);
    writeAuditLog({
      userId: actorUserId || null,
      companyId: emp.companyId,
      action: 'AUTO_LOCK',
      module: 'USER',
      recordId: u.id,
      details: {
        message: `Tự động khóa tài khoản ${u.email} (${u.fullName}) do nhân viên liên kết ${emp.fullName} (${emp.employeeCode}) đã nghỉ việc / sa thải`,
        email: u.email,
        employeeId: emp.id,
        employeeCode: emp.employeeCode,
        employeeStatus: emp.status,
      },
      req,
    });
  }

  return ids;
}
