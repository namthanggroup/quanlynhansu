'use client';

interface CacheEntry<T = any> {
  data?: T;
  expiry: number;
  promise?: Promise<T>;
}

const memoryCache = new Map<string, CacheEntry>();

/**
 * Đọc ngay dữ liệu đã có trong bộ nhớ đệm (nếu có, kể cả khi đã hết hạn nhẹ - Stale-While-Revalidate)
 * để khởi tạo state ngay lập tức (0ms) khi chuyển trang.
 */
export function peekClientCache<T = any>(url: string): T | undefined {
  return memoryCache.get(url)?.data as T | undefined;
}

export function setClientCache<T = any>(url: string, data: T, ttlMs = 30000) {
  memoryCache.set(url, { data, expiry: Date.now() + ttlMs });
}

/**
 * Gộp các request trùng lặp (in-flight deduplication) và lưu cache trên trình duyệt
 * giúp giảm thiểu các truy vấn lặp lại giữa Navbar, Sidebar và các màn hình.
 */
export async function cachedFetchJson<T = any>(
  url: string,
  ttlMs = 30000,
  forceRefresh = false
): Promise<T> {
  const now = Date.now();
  const existing = memoryCache.get(url);

  if (!forceRefresh && existing) {
    if (existing.data !== undefined && existing.expiry > now) {
      return existing.data as T;
    }
    if (existing.promise) {
      return existing.promise as Promise<T>;
    }
  }

  const promise = fetch(url)
    .then(async (res) => {
      const data = await res.json();
      if (res.ok) {
        memoryCache.set(url, { data, expiry: Date.now() + ttlMs });
      } else {
        memoryCache.delete(url);
      }
      return data as T;
    })
    .catch((err) => {
      if (!existing?.data) {
        memoryCache.delete(url);
      }
      throw err;
    });

  memoryCache.set(url, { data: existing?.data, expiry: now + ttlMs, promise });
  return promise;
}

export function clearClientCache(prefix?: string) {
  if (!prefix) {
    memoryCache.clear();
    return;
  }
  for (const key of memoryCache.keys()) {
    if (key.startsWith(prefix)) {
      memoryCache.delete(key);
    }
  }
}

/**
 * Tải trước (prefetch) các dữ liệu chính trong nền sau khi đăng nhập
 * để khi người dùng bấm sang bất kỳ tab nào trên Sidebar thì hiển thị tức thì (0ms).
 */
let warmupTimer: any = null;
export function warmupCoreViewsCache() {
  if (typeof window === 'undefined') return;
  if (warmupTimer) clearTimeout(warmupTimer);
  warmupTimer = setTimeout(() => {
    // Chỉ tải trước các danh mục nhẹ dùng chung nhiều màn hình,
    // tránh bắn đồng thời các API lớn (/api/employees, /api/contracts) gây nghẽn băng thông & CPU.
    const coreUrls = [
      '/api/branches',
      '/api/catalogs?type=DEPARTMENT',
      '/api/catalogs?type=POSITION',
      '/api/catalogs?type=CONTRACT_TYPE',
      '/api/catalogs?type=UNIFORM_TYPE',
    ];
    for (const url of coreUrls) {
      if (!memoryCache.has(url)) {
        cachedFetchJson(url, 60000).catch(() => {});
      }
    }
  }, 300);
}


