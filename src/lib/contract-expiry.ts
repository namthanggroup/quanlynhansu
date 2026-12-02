import { prisma } from '@/lib/prisma';
import { bumpServerCacheVersion } from '@/lib/server-cache';

let lastSyncedVietnamDate = '';
let lastSyncedTimestamp = 0;
let inflightSync: Promise<number> | null = null;

const SYNC_INTERVAL_MS = 5 * 60 * 1000; // 5 phút kiểm tra lại 1 lần (và chạy tức thì ngay khi sang ngày mới 00:00)

/**
 * Lấy ngày hiện tại theo múi giờ Việt Nam (Asia/Ho_Chi_Minh) định dạng YYYY-MM-DD.
 * Ví dụ: Hợp đồng có endDate = '2026-12-02' thì trong ngày '2026-12-02' vẫn còn hiệu lực,
 * sang ngày '2026-12-03' (endDate < todayVN) sẽ tự động chuyển thành EXPIRED ('HẾT HẠN').
 */
export function getVietnamTodayIso(): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const y = parts.find((p) => p.type === 'year')?.value || '';
  const m = parts.find((p) => p.type === 'month')?.value || '';
  const d = parts.find((p) => p.type === 'day')?.value || '';
  if (y && m && d) return `${y}-${m}-${d}`;

  const nowVN = new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Ho_Chi_Minh' }));
  return `${nowVN.getFullYear()}-${String(nowVN.getMonth() + 1).padStart(2, '0')}-${String(
    nowVN.getDate()
  ).padStart(2, '0')}`;
}

/**
 * Chuẩn hóa trạng thái hợp đồng theo ngày thực tế (phòng hờ dữ liệu đọc từ cache trước khi DB kịp cập nhật).
 */
export function resolveEffectiveContractStatus(
  status: string | null | undefined,
  endDate: string | null | undefined,
  todayVN = getVietnamTodayIso()
): string {
  const normalizedStatus = String(status || '').trim().toUpperCase();
  const cleanEnd = String(endDate || '').trim();
  if (
    (normalizedStatus === 'ACTIVE' || normalizedStatus === 'HOẠT ĐỘNG') &&
    /^\d{4}-\d{2}-\d{2}$/.test(cleanEnd) &&
    cleanEnd < todayVN
  ) {
    return 'EXPIRED';
  }
  return normalizedStatus || 'ACTIVE';
}

/**
 * Tự động cập nhật các hợp đồng đang HOẠT ĐỘNG nhưng đã qua ngày kết thúc (endDate < todayVN)
 * sang trạng thái HẾT HẠN ('EXPIRED') trực tiếp trong SQL Server.
 */
export async function syncExpiredContracts(force = false): Promise<number> {
  const todayVN = getVietnamTodayIso();
  const now = Date.now();

  if (
    !force &&
    lastSyncedVietnamDate === todayVN &&
    now - lastSyncedTimestamp < SYNC_INTERVAL_MS
  ) {
    return 0;
  }

  if (inflightSync) {
    return inflightSync;
  }

  inflightSync = (async () => {
    try {
      const result = await prisma.contract.updateMany({
        where: {
          status: 'ACTIVE',
          endDate: {
            not: null,
            gte: '1900-01-01',
            lt: todayVN,
          },
        },
        data: {
          status: 'EXPIRED',
        },
      });
      lastSyncedVietnamDate = todayVN;
      lastSyncedTimestamp = Date.now();
      if (result.count > 0) {
        bumpServerCacheVersion();
      }
      return result.count;
    } catch (err) {
      console.error('[syncExpiredContracts] Failed to auto-expire contracts:', err);
      return 0;
    } finally {
      inflightSync = null;
    }
  })();

  return inflightSync;
}
