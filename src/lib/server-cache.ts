import fs from 'fs';
import os from 'os';
import path from 'path';

const VERSION_FILE = path.join(os.tmpdir(), 'app_nhan_su_server_cache_v1.txt');
const MAX_ENTRIES = 120;

interface ServerCacheEntry<T = any> {
  value: T;
  expiresAt: number;
  version: string;
}

const globalCache = globalThis as unknown as {
  __ntServerCache?: Map<string, ServerCacheEntry>;
  __ntServerInFlight?: Map<string, Promise<any>>;
  __ntServerCacheVersion?: string;
  __ntLastVersionReadAt?: number;
};

const cacheMap = (globalCache.__ntServerCache ||= new Map<string, ServerCacheEntry>());
const inFlightMap = (globalCache.__ntServerInFlight ||= new Map<string, Promise<any>>());

function readVersionFromDisk(): string {
  const now = Date.now();
  // Throttle disk stat/read to at most once every 250ms per worker
  if (
    globalCache.__ntServerCacheVersion &&
    globalCache.__ntLastVersionReadAt &&
    now - globalCache.__ntLastVersionReadAt < 250
  ) {
    return globalCache.__ntServerCacheVersion;
  }

  try {
    const content = fs.readFileSync(VERSION_FILE, 'utf8').trim();
    if (content) {
      if (globalCache.__ntServerCacheVersion && globalCache.__ntServerCacheVersion !== content) {
        cacheMap.clear();
      }
      globalCache.__ntServerCacheVersion = content;
      globalCache.__ntLastVersionReadAt = now;
      return content;
    }
  } catch {
    // Version file not created yet
  }

  const initial = globalCache.__ntServerCacheVersion || 'v0';
  globalCache.__ntServerCacheVersion = initial;
  globalCache.__ntLastVersionReadAt = now;
  return initial;
}

export function bumpServerCacheVersion(): void {
  const nextVersion = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  globalCache.__ntServerCacheVersion = nextVersion;
  globalCache.__ntLastVersionReadAt = Date.now();
  cacheMap.clear();
  inFlightMap.clear();
  try {
    fs.writeFileSync(VERSION_FILE, nextVersion, 'utf8');
  } catch {
    // Non-fatal if tmpdir is read-only
  }
}

export async function getOrSetServerCache<T>(
  key: string,
  ttlMs: number,
  loader: () => Promise<T>
): Promise<T> {
  const version = readVersionFromDisk();
  const now = Date.now();

  const existing = cacheMap.get(key);
  if (existing && existing.version === version && existing.expiresAt > now) {
    return existing.value as T;
  }

  const inflightKey = `${version}::${key}`;
  const pending = inFlightMap.get(inflightKey);
  if (pending) {
    return pending as Promise<T>;
  }

  const promise = loader()
    .then((result) => {
      // Only store if no write happened while this query was running
      const currentVersion = readVersionFromDisk();
      if (currentVersion === version) {
        if (cacheMap.size >= MAX_ENTRIES) {
          const oldestKey = cacheMap.keys().next().value;
          if (oldestKey !== undefined) {
            cacheMap.delete(oldestKey);
          }
        }
        cacheMap.set(key, {
          value: result,
          expiresAt: Date.now() + ttlMs,
          version,
        });
      }
      return result;
    })
    .finally(() => {
      inFlightMap.delete(inflightKey);
    });

  inFlightMap.set(inflightKey, promise);
  return promise;
}
