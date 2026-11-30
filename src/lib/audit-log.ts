import { prisma } from '@/lib/prisma';

export interface WriteAuditLogParams {
  userId?: string | null;
  companyId?: string | null;
  action: string; // LOGIN, LOGOUT, SWITCH_COMPANY, CREATE, UPDATE, DELETE, APPROVE, EXPORT, IMPORT, ISSUE
  module: string; // AUTH, EMPLOYEE, EMPLOYEE_DOCUMENT, CONTRACT, CONTRACT_TEMPLATE, UNIFORM, ITEM_TRANSFER, ISSUED_DOCUMENT, BHXH, COMPANY, BRANCH, CATALOG, USER
  recordId?: string | null;
  details?: Record<string, any> | string | null;
  ipAddress?: string | null;
  req?: Request;
}

export function extractIpAddress(req?: Request): string | null {
  if (!req) return null;
  try {
    const forwarded = req.headers.get('x-forwarded-for');
    if (forwarded) {
      return forwarded.split(',')[0].trim();
    }
    const realIp = req.headers.get('x-real-ip');
    if (realIp) return realIp.trim();
  } catch {
    // ignore
  }
  return '127.0.0.1';
}

/**
 * Ghi nhận nhật ký thao tác hệ thống (Audit Log) bất đồng bộ (non-blocking)
 * để không làm tăng độ trễ phản hồi API.
 */
export function writeAuditLog(params: WriteAuditLogParams): void {
  const { userId, companyId, action, module, recordId, details, ipAddress, req } = params;
  if (!userId) return;

  const resolvedIp = ipAddress || extractIpAddress(req);
  let detailsJson: string | null = null;

  if (details !== undefined && details !== null) {
    if (typeof details === 'string') {
      detailsJson = JSON.stringify({ message: details });
    } else {
      try {
        detailsJson = JSON.stringify(details);
      } catch {
        detailsJson = String(details);
      }
    }
  }

  // Non-blocking fire-and-forget
  Promise.resolve()
    .then(() =>
      prisma.auditLog.create({
        data: {
          userId,
          companyId: companyId || null,
          action,
          module,
          recordId: recordId ? String(recordId).slice(0, 36) : null,
          detailsJson,
          ipAddress: resolvedIp,
        },
      })
    )
    .catch((err) => {
      console.error('[AuditLog Error]:', err?.message || err);
    });
}

