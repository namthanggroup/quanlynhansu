import { PrismaClient } from '@prisma/client';
import { translatePrismaArgsToVietnamese, translatePrismaResultToAppCodes } from '@/lib/db-value-map';
import { bumpServerCacheVersion } from '@/lib/server-cache';

const globalForPrisma = global as unknown as { prisma: PrismaClient };

const MUTATING_ACTIONS = new Set([
  'create',
  'createMany',
  'update',
  'updateMany',
  'upsert',
  'delete',
  'deleteMany',
  'executeRaw',
  'executeRawUnsafe',
]);

function normalizeUpperText(val: unknown): unknown {
  if (typeof val !== 'string') return val;
  return val.normalize('NFC').trim().replace(/\s+/g, ' ').toLocaleUpperCase('vi-VN');
}

export const prisma =
  globalForPrisma.prisma ||
  new PrismaClient({
    log: ['error'],
  });

if (!globalForPrisma.prisma) {
  prisma.$use(async (params, next) => {
    if (params.args?.data) {
      const items = Array.isArray(params.args.data) ? params.args.data : [params.args.data];
      for (const d of items) {
        if (d && typeof d === 'object') {
          if (typeof d.fullName === 'string') d.fullName = normalizeUpperText(d.fullName);
          if (typeof d.representativeName === 'string') d.representativeName = normalizeUpperText(d.representativeName);
          if (typeof d.authorizedSignerName === 'string') d.authorizedSignerName = normalizeUpperText(d.authorizedSignerName);
          if (typeof d.senderName === 'string') d.senderName = normalizeUpperText(d.senderName);
          if (typeof d.receiverName === 'string') d.receiverName = normalizeUpperText(d.receiverName);
        }
      }
    }
    params.args = translatePrismaArgsToVietnamese(params.args);
    const result = await next(params);
    if (MUTATING_ACTIONS.has(params.action) && params.model !== 'AuditLog') {
      bumpServerCacheVersion();
    }
    return translatePrismaResultToAppCodes(result);
  });
  globalForPrisma.prisma = prisma;
}
