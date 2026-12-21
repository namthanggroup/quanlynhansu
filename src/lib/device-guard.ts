import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import QRCode from 'qrcode';
import { prisma } from '@/lib/prisma';
import { generateToken, parseAllowedBranchIds, type UserSessionPayload } from '@/lib/auth';

const GUARD_SECRET =
  (process.env.JWT_SECRET || 'nhansu_multicompany_secret_key_2026') + '_nt_device_guard_v1';

export const COOKIE_DEVICE_BIND = 'nt_device_bind';
export const COOKIE_PENDING_DEVICE = 'nt_pending_device';
export const COOKIE_ADMIN_2FA_CHALLENGE = 'nt_admin_2fa_challenge';

export const TEN_YEARS_SECONDS = 10 * 365 * 24 * 60 * 60;
const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;
const EIGHT_HOURS_MS = 8 * 60 * 60 * 1000;
const RATE_LIMIT_MAX_ATTEMPTS = 6;
const RATE_LIMIT_LOCK_MS = 5 * 60 * 1000; // 5 minutes
const SIGNATURE_MAX_SKEW_SEC = 180; // 180 seconds anti-replay

export interface ClientDevicePayload {
  device_id?: string;
  key_mode?: string;
  public_key?: string;
  signature?: string;
  timestamp?: number;
  is_incognito?: boolean;
  hw_fingerprint?: string;
  device_name?: string;
  browser_info?: string;
  os_info?: string;
  gpu_info?: string;
  screen_info?: string;
}

type RateEntry = {
  attempts: number;
  lockedUntil: number;
  lastAttemptAt: number;
};

type SessionCheckCacheEntry = {
  valid: boolean;
  reason?: string;
  expiresAtMs: number;
};

const globalStore = globalThis as unknown as {
  __ntRateLimitMap?: Map<string, RateEntry>;
  __ntDeviceSessionCache?: Map<string, SessionCheckCacheEntry>;
  __ntLastTouchMap?: Map<string, number>;
};

const rateLimitMap = (globalStore.__ntRateLimitMap ||= new Map<string, RateEntry>());
const sessionCache = (globalStore.__ntDeviceSessionCache ||= new Map<string, SessionCheckCacheEntry>());
const lastTouchMap = (globalStore.__ntLastTouchMap ||= new Map<string, number>());

export function invalidateDeviceSessionCache(userId?: string) {
  if (!userId) {
    sessionCache.clear();
    return;
  }
  for (const key of sessionCache.keys()) {
    if (key.startsWith(`${userId}:`)) {
      sessionCache.delete(key);
    }
  }
}

// ============================================================================
// 1. IP & DIRECT LOCALHOST DETECTION
// ============================================================================
export function getClientIp(req: Request): string {
  const cfIp = req.headers.get('cf-connecting-ip');
  if (cfIp) return cfIp.trim();
  const xff = req.headers.get('x-forwarded-for');
  if (xff) return xff.split(',')[0].trim();
  const xReal = req.headers.get('x-real-ip');
  if (xReal) return xReal.trim();
  return '127.0.0.1';
}

export function isDirectLocalhost(req: Request): boolean {
  const hasProxyHeader = Boolean(
    req.headers.get('cf-connecting-ip') ||
      req.headers.get('x-forwarded-for') ||
      req.headers.get('x-real-ip')
  );
  if (hasProxyHeader) return false;
  const host = (req.headers.get('host') || '').toLowerCase();
  return (
    host.startsWith('localhost:') ||
    host === 'localhost' ||
    host.startsWith('127.0.0.1:') ||
    host === '127.0.0.1'
  );
}

// ============================================================================
// 2. RATE LIMITING (6 ATTEMPTS -> 5 MINUTE IP LOCK)
// ============================================================================
export function checkRateLimit(ip: string): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now();
  const entry = rateLimitMap.get(ip);
  if (!entry) return { allowed: true, retryAfterSec: 0 };
  if (entry.lockedUntil > now) {
    return {
      allowed: false,
      retryAfterSec: Math.max(1, Math.ceil((entry.lockedUntil - now) / 1000)),
    };
  }
  if (now - entry.lastAttemptAt > RATE_LIMIT_LOCK_MS) {
    rateLimitMap.delete(ip);
  }
  return { allowed: true, retryAfterSec: 0 };
}

export function recordFailedAttempt(ip: string): { locked: boolean; retryAfterSec: number } {
  const now = Date.now();
  const prev = rateLimitMap.get(ip);
  const attempts = (prev && now - prev.lastAttemptAt <= RATE_LIMIT_LOCK_MS ? prev.attempts : 0) + 1;
  const lockedUntil = attempts >= RATE_LIMIT_MAX_ATTEMPTS ? now + RATE_LIMIT_LOCK_MS : 0;
  rateLimitMap.set(ip, { attempts, lockedUntil, lastAttemptAt: now });
  return {
    locked: lockedUntil > now,
    retryAfterSec: lockedUntil > now ? Math.ceil(RATE_LIMIT_LOCK_MS / 1000) : 0,
  };
}

export function clearFailedAttempts(ip: string) {
  rateLimitMap.delete(ip);
}

// ============================================================================
// 3. SIGNED PAYLOADS & 10-YEAR HARDWARE BINDING COOKIE
// ============================================================================
function hmacSign(data: string): string {
  return crypto.createHmac('sha256', GUARD_SECRET).update(data).digest('base64url');
}

export function createSignedPayload(obj: Record<string, any>): string {
  const jsonB64 = Buffer.from(JSON.stringify(obj), 'utf8').toString('base64url');
  const sig = hmacSign(jsonB64);
  return `${jsonB64}.${sig}`;
}

export function verifySignedPayload<T = any>(token: string | undefined | null): T | null {
  if (!token || !token.includes('.')) return null;
  const [jsonB64, sig] = token.split('.');
  if (!jsonB64 || !sig) return null;
  const expected = hmacSign(jsonB64);
  try {
    const a = Buffer.from(sig);
    const b = Buffer.from(expected);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    const parsed = JSON.parse(Buffer.from(jsonB64, 'base64url').toString('utf8'));
    if (parsed?.exp && Date.now() > parsed.exp) return null;
    return parsed as T;
  } catch {
    return null;
  }
}

export interface DeviceBindEntry {
  d: string;
  hw: string;
  iat: number;
}

interface DeviceBindCookiePayload {
  v?: number;
  u?: string;
  d?: string;
  hw?: string;
  iat?: number;
  m?: Record<string, DeviceBindEntry>;
}

const MAX_BOUND_ACCOUNTS_PER_BROWSER = 12;

export function parseDeviceBindMap(cookieVal: string | undefined | null): Record<string, DeviceBindEntry> {
  const data = verifySignedPayload<DeviceBindCookiePayload>(cookieVal);
  if (!data) return {};
  const map: Record<string, DeviceBindEntry> = {};
  if (data.m && typeof data.m === 'object') {
    for (const [k, entry] of Object.entries(data.m)) {
      if (entry && typeof entry.d === 'string' && entry.d) {
        map[k.trim().toLowerCase()] = {
          d: entry.d,
          hw: typeof entry.hw === 'string' ? entry.hw : '',
          iat: Number(entry.iat) || 0,
        };
      }
    }
  }
  if (typeof data.u === 'string' && data.u && typeof data.d === 'string' && data.d) {
    const cleanLegacyUser = data.u.trim().toLowerCase();
    if (!map[cleanLegacyUser]) {
      map[cleanLegacyUser] = {
        d: data.d,
        hw: typeof data.hw === 'string' ? data.hw : '',
        iat: Number(data.iat) || 0,
      };
    }
  }
  return map;
}

export function getDeviceBindEntry(
  cookieVal: string | undefined | null,
  username: string
): DeviceBindEntry | null {
  const cleanUser = String(username || '').trim().toLowerCase();
  if (!cleanUser) return null;
  const map = parseDeviceBindMap(cookieVal);
  return map[cleanUser] || null;
}

export function createDeviceBindCookieValue(
  username: string,
  deviceId: string,
  hwFingerprint: string,
  existingCookieVal?: string | null
): string {
  const cleanUser = username.trim().toLowerCase();
  const now = Date.now();
  const map = parseDeviceBindMap(existingCookieVal);
  map[cleanUser] = {
    d: deviceId,
    hw: hwFingerprint,
    iat: now,
  };

  const sortedEntries = Object.entries(map)
    .sort((a, b) => (b[1].iat || 0) - (a[1].iat || 0))
    .slice(0, MAX_BOUND_ACCOUNTS_PER_BROWSER);

  const trimmedMap: Record<string, DeviceBindEntry> = Object.fromEntries(sortedEntries);

  return createSignedPayload({
    v: 2,
    u: cleanUser,
    d: deviceId,
    hw: hwFingerprint,
    iat: now,
    m: trimmedMap,
  });
}

export function verifyDeviceBindCookie(
  cookieVal: string | undefined | null,
  expectedUsername: string,
  expectedDeviceId: string,
  _expectedHwFingerprint?: string
): boolean {
  const entry = getDeviceBindEntry(cookieVal, expectedUsername);
  if (!entry) return false;
  if (entry.d !== expectedDeviceId) return false;
  return true;
}

// ============================================================================
// 4. WEBCRYPTO ECDSA P-256 VERIFICATION & VERIFY CODE
// ============================================================================
export function generateVerifyCode(username: string, deviceId: string): string {
  const digest = crypto
    .createHmac('sha256', GUARD_SECRET)
    .update(`VERIFY_CODE:${username.trim().toLowerCase()}|${deviceId}`)
    .digest();
  const num = digest.readUInt32BE(0) % 10000;
  return `NT-${String(num).padStart(4, '0')}`;
}

function spkiBase64ToPem(spkiBase64: string): string {
  const clean = spkiBase64.replace(/\s+/g, '');
  const lines = clean.match(/.{1,64}/g) || [];
  return `-----BEGIN PUBLIC KEY-----\n${lines.join('\n')}\n-----END PUBLIC KEY-----`;
}

export function verifyDeviceSignature(params: {
  username: string;
  deviceId: string;
  hwFingerprint: string;
  timestamp: number;
  signature: string;
  publicKey: string;
  keyMode: string;
}): { ok: boolean; error?: string } {
  const nowSec = Math.floor(Date.now() / 1000);
  if (!params.timestamp || Math.abs(nowSec - Number(params.timestamp)) > SIGNATURE_MAX_SKEW_SEC) {
    return {
      ok: false,
      error: 'Chữ ký thiết bị đã hết hạn hoặc đồng hồ máy tính bị lệch quá 3 phút. Vui lòng kiểm tra lại giờ hệ thống.',
    };
  }

  const msg = `${params.deviceId}|${params.username.trim().toLowerCase()}|${params.timestamp}|${params.hwFingerprint}`;

  if (params.keyMode === 'FALLBACK_TOKEN') {
    if (!params.publicKey || !params.signature) {
      return { ok: false, error: 'Thiếu thông tin định danh trình duyệt (Fallback Token).' };
    }
    const expected = crypto.createHash('sha256').update(`${params.publicKey}|${msg}`).digest('hex');
    const a = Buffer.from(expected, 'utf8');
    const b = Buffer.from(String(params.signature), 'utf8');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return { ok: false, error: 'Chữ ký thiết bị không hợp lệ.' };
    }
    return { ok: true };
  }

  try {
    const pem = spkiBase64ToPem(params.publicKey);
    const pubKeyObj = crypto.createPublicKey(pem);
    const sigBuf = Buffer.from(params.signature, 'base64');
    const msgBuf = Buffer.from(msg, 'utf8');

    const okP1363 = crypto.verify(
      'sha256',
      msgBuf,
      { key: pubKeyObj, dsaEncoding: 'ieee-p1363' },
      sigBuf
    );
    if (okP1363) return { ok: true };

    const okDer = crypto.verify('sha256', msgBuf, pubKeyObj, sigBuf);
    if (okDer) return { ok: true };

    return { ok: false, error: 'Xác thực chữ ký khóa bảo mật trình duyệt (ECDSA P-256) thất bại.' };
  } catch {
    return { ok: false, error: 'Định dạng khóa bảo mật trình duyệt không hợp lệ.' };
  }
}

// ============================================================================
// 5. OFFLINE GOOGLE AUTHENTICATOR TOTP (RFC 6238) + QR SVG + RECOVERY CODE
// ============================================================================
const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function generateBase32Secret(byteLength = 20): string {
  const buf = crypto.randomBytes(byteLength);
  let bits = 0;
  let value = 0;
  let output = '';
  for (let i = 0; i < buf.length; i++) {
    value = (value << 8) | buf[i];
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return output;
}

function decodeBase32(base32: string): Buffer {
  const cleaned = String(base32 || '')
    .toUpperCase()
    .replace(/[^A-Z2-7]/g, '');
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (let i = 0; i < cleaned.length; i++) {
    const idx = BASE32_ALPHABET.indexOf(cleaned[i]);
    if (idx === -1) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

function computeHotp(secretBuf: Buffer, counter: number): string {
  const counterBuf = Buffer.alloc(8);
  const high = Math.floor(counter / 0x100000000);
  const low = counter >>> 0;
  counterBuf.writeUInt32BE(high, 0);
  counterBuf.writeUInt32BE(low, 4);

  const hmac = crypto.createHmac('sha1', secretBuf).update(counterBuf).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const binary =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);
  return String(binary % 1000000).padStart(6, '0');
}

export function verifyTotpCode(secretBase32: string, inputCode: string, windowSteps = 1): boolean {
  const cleanCode = String(inputCode || '').replace(/\s+/g, '');
  if (!/^\d{6}$/.test(cleanCode) || !secretBase32) return false;
  const secretBuf = decodeBase32(secretBase32);
  if (secretBuf.length === 0) return false;

  const currentStep = Math.floor(Date.now() / 1000 / 30);
  for (let w = -windowSteps; w <= windowSteps; w++) {
    const candidate = computeHotp(secretBuf, currentStep + w);
    if (candidate === cleanCode) return true;
  }
  return false;
}

export async function generateTotpQrSvg(accountLabel: string, secretBase32: string): Promise<{
  otpauthUrl: string;
  qrSvg: string;
}> {
  const issuer = 'NamThangGroup-HRMS';
  const label = encodeURIComponent(`${issuer}:${accountLabel}`);
  const otpauthUrl = `otpauth://totp/${label}?secret=${secretBase32}&issuer=${encodeURIComponent(
    issuer
  )}&algorithm=SHA1&digits=6&period=30`;
  const qrSvg = await QRCode.toString(otpauthUrl, {
    type: 'svg',
    margin: 1,
    width: 210,
    color: { dark: '#0F172A', light: '#FFFFFF' },
  });
  return { otpauthUrl, qrSvg };
}

export function generateAdminRecoveryCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const pick = (len: number) => {
    const bytes = crypto.randomBytes(len);
    let s = '';
    for (let i = 0; i < len; i++) s += chars[bytes[i] % chars.length];
    return s;
  };
  return `NT-ADMIN-${pick(4)}-${pick(4)}`;
}

export function saveRecoveryCodeBackupFile(email: string, recoveryCode: string) {
  try {
    const filePath = path.join(process.cwd(), 'admin_recovery_code.txt');
    const content = [
      `=== NAM THANG GROUP HRMS — EMERGENCY 2FA RECOVERY ===`,
      `Account: ${email}`,
      `Recovery Code: ${recoveryCode}`,
      `Generated At: ${new Date().toISOString()}`,
      ``,
    ].join('\n');
    fs.writeFileSync(filePath, content, { encoding: 'utf8', mode: 0o600 });
  } catch {
    // Non-fatal if filesystem is read-only
  }
}

// ============================================================================
// 6. LIFECYCLE SWEEP (8H TEMPORARY SHIFT EXPIRY ONLY — PERMANENT DEVICES STAY APPROVED)
// ============================================================================
export async function runDeviceLifecycleSweep(userId?: string) {
  const now = new Date();
  const baseWhere = userId ? { userId, deviceStatus: 'APPROVED' } : { deviceStatus: 'APPROVED' };

  const expiredShiftRes = await prisma.userDevice.updateMany({
    where: {
      ...baseWhere,
      expiresAt: { not: null, lte: now },
    },
    data: {
      deviceStatus: 'REVOKED',
      revokeReason: 'Hết thời hạn cấp phép tạm thời (8h)',
    },
  });

  if (expiredShiftRes.count > 0) {
    invalidateDeviceSessionCache(userId);
  }
}

export function getEightHoursFromNow(): Date {
  return new Date(Date.now() + EIGHT_HOURS_MS);
}

// ============================================================================
// 7. MINT FULL SESSION TOKEN FOR AN APPROVED USER + DEVICE
// ============================================================================
export async function buildApprovedUserSession(
  userId: string,
  deviceId?: string,
  hwFingerprint?: string,
  impersonatorAdmin?: { id: string; email: string; fullName: string } | null,
  existingBindCookieValue?: string | null
): Promise<{
  token: string;
  bindCookie: string;
  user: any;
  activeCompany: any;
  firstRole: string;
} | null> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: {
      companyRoles: {
        include: {
          company: {
            include: {
              branches: {
                select: { id: true, code: true, name: true },
                orderBy: { name: 'asc' },
              },
            },
          },
        },
      },
    },
  });

  if (!user || user.isActive === false) return null;

  const totalCompaniesCount = user.isSystemAdmin ? 0 : await prisma.company.count();
  const marketingRoleObj = !user.isSystemAdmin
    ? user.companyRoles.find((r) => r.role === 'MARKETING_MANAGER') ||
      user.companyRoles.find((r) => r.role === 'MARKETING')
    : null;
  const isMarketingUser = Boolean(marketingRoleObj);
  const isSupervisoryAllCompanies =
    !user.isSystemAdmin &&
    user.companyRoles.some((r) => r.role === 'SUPERVISORY_BOARD') &&
    totalCompaniesCount > 0 &&
    user.companyRoles.length >= totalCompaniesCount;
  const hasGlobalCompanyView = Boolean(
    user.isSystemAdmin || isSupervisoryAllCompanies || isMarketingUser
  );

  const firstRoleObj = user.companyRoles[0];
  const firstCompany =
    firstRoleObj?.company ||
    (await prisma.company.findFirst({
      include: {
        branches: {
          select: { id: true, code: true, name: true },
          orderBy: { name: 'asc' },
        },
      },
    }));
  const firstRole = user.isSystemAdmin
    ? 'SYSTEM_ADMIN'
    : marketingRoleObj
    ? marketingRoleObj.role
    : isSupervisoryAllCompanies
    ? 'SUPERVISORY_BOARD'
    : firstRoleObj?.role || 'EMPLOYEE';

  const allowedBranchIds = hasGlobalCompanyView ? [] : parseAllowedBranchIds(firstRoleObj?.permissions);
  const availableBranches = (firstCompany?.branches || []).filter(
    (b) => allowedBranchIds.length === 0 || allowedBranchIds.includes(b.id)
  );
  const activeBranchId =
    hasGlobalCompanyView ? null : availableBranches.length === 1 ? availableBranches[0].id : null;

  const token = generateToken({
    userId: user.id,
    email: user.email,
    fullName: user.fullName,
    isSystemAdmin: user.isSystemAdmin,
    ...(hasGlobalCompanyView ? { canViewAllCompanies: true } : {}),
    activeCompanyId: hasGlobalCompanyView ? 'ALL' : firstCompany?.id,
    activeBranchId,
    explicitCompanyScope: false,
    roleInCompany: firstRole,
    ...(deviceId ? { deviceId } : {}),
    ...(hwFingerprint ? { hwFingerprint } : {}),
    ...(impersonatorAdmin
      ? {
          impersonatedByAdminId: impersonatorAdmin.id,
          impersonatedByAdminEmail: impersonatorAdmin.email,
          impersonatedByAdminName: impersonatorAdmin.fullName,
        }
      : {}),
  });

  const bindCookie =
    !impersonatorAdmin && deviceId && hwFingerprint
      ? createDeviceBindCookieValue(user.email, deviceId, hwFingerprint, existingBindCookieValue)
      : '';

  if (!impersonatorAdmin) {
    await prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    });
  }

  const activeCompany = hasGlobalCompanyView
    ? {
        id: 'ALL',
        code: 'ALL',
        name: 'TẤT CẢ KHU VỰC — TOÀN TẬP ĐOÀN',
        isAllCompanies: true,
      }
    : firstCompany;

  return { token, bindCookie, user, activeCompany, firstRole };
}

// ============================================================================
// 8. CONTINUOUS SESSION & INSTANT KICK VALIDATION
// ============================================================================
export async function validateActiveDeviceSession(
  payload: UserSessionPayload | null | undefined,
  bindCookieValue?: string | null
): Promise<{ valid: boolean; reason?: string }> {
  if (!payload?.userId) {
    return { valid: false, reason: 'NO_SESSION' };
  }

  const cacheKey = `${payload.userId}:${payload.impersonatedByAdminId || 'SELF'}:${payload.deviceId || 'LEGACY'}:${bindCookieValue || ''}`;
  const nowMs = Date.now();
  const cached = sessionCache.get(cacheKey);
  if (cached && cached.expiresAtMs > nowMs) {
    return { valid: cached.valid, reason: cached.reason };
  }

  const user = await prisma.user.findUnique({
    where: { id: payload.userId },
    select: {
      id: true,
      email: true,
      isActive: true,
      isSystemAdmin: true,
      totpEnabled: true,
      linkedEmployeeId: true,
      employee: { select: { id: true, status: true } },
    },
  });

  if (!user || user.isActive === false) {
    const res = { valid: false, reason: 'USER_LOCKED' };
    sessionCache.set(cacheKey, { ...res, expiresAtMs: nowMs + 2500 });
    return res;
  }

  if (!user.isSystemAdmin && (user.linkedEmployeeId || user.employee?.id)) {
    const linkedEmp =
      user.linkedEmployeeId && user.linkedEmployeeId !== user.employee?.id
        ? await prisma.employee.findUnique({
            where: { id: user.linkedEmployeeId },
            select: { status: true },
          })
        : user.employee;
    const empStatusUpper = String(linkedEmp?.status || '')
      .trim()
      .toLocaleUpperCase('vi-VN');
    if (
      [
        'RESIGNED',
        'TERMINATED',
        'NGHỈ VIỆC',
        'ĐÃ NGHỈ VIỆC',
        'ĐÃ SA THẢI',
        'ĐÃ CHẤM DỨT',
      ].includes(empStatusUpper)
    ) {
      await prisma.user
        .update({ where: { id: user.id }, data: { isActive: false } })
        .catch(() => {});
      const res = { valid: false, reason: 'USER_LOCKED' };
      sessionCache.set(cacheKey, { ...res, expiresAtMs: nowMs + 2500 });
      return res;
    }
  }

  // System Admin accounts bypass device approval & device lock checks completely
  if (user.isSystemAdmin) {
    const res = { valid: true };
    sessionCache.set(cacheKey, { ...res, expiresAtMs: nowMs + 10000 });
    return res;
  }

  // Sessions impersonated by a verified active System Admin bypass target-user device checks
  if (payload.impersonatedByAdminId) {
    const originAdmin = await prisma.user.findUnique({
      where: { id: payload.impersonatedByAdminId },
      select: { id: true, isActive: true, isSystemAdmin: true },
    });
    if (originAdmin && originAdmin.isActive !== false && originAdmin.isSystemAdmin) {
      const res = { valid: true };
      sessionCache.set(cacheKey, { ...res, expiresAtMs: nowMs + 10000 });
      return res;
    }
    const res = { valid: false, reason: 'IMPERSONATOR_REVOKED' };
    sessionCache.set(cacheKey, { ...res, expiresAtMs: nowMs + 2500 });
    return res;
  }

  if (!payload.deviceId) {
    const res = { valid: false, reason: 'DEVICE_NOT_BOUND' };
    sessionCache.set(cacheKey, { ...res, expiresAtMs: nowMs + 2500 });
    return res;
  }

  // Verify 10-year HttpOnly signed hardware cookie
  if (!verifyDeviceBindCookie(bindCookieValue, user.email, payload.deviceId, payload.hwFingerprint)) {
    const res = { valid: false, reason: 'COOKIE_BIND_MISMATCH' };
    sessionCache.set(cacheKey, { ...res, expiresAtMs: nowMs + 2500 });
    return res;
  }

  const device = await prisma.userDevice.findUnique({
    where: {
      username_deviceId: {
        username: user.email,
        deviceId: payload.deviceId,
      },
    },
  });

  if (!device) {
    const res = { valid: false, reason: 'DEVICE_NOT_FOUND' };
    sessionCache.set(cacheKey, { ...res, expiresAtMs: nowMs + 2500 });
    return res;
  }

  const now = new Date();
  if (device.deviceStatus === 'APPROVED' && device.expiresAt && device.expiresAt <= now) {
    await prisma.userDevice.update({
      where: { id: device.id },
      data: {
        deviceStatus: 'REVOKED',
        revokeReason: 'Hết thời hạn cấp phép tạm thời (8h)',
      },
    });
    const res = { valid: false, reason: 'DEVICE_EXPIRED_8H' };
    sessionCache.set(cacheKey, { ...res, expiresAtMs: nowMs + 2500 });
    return res;
  }

  if (device.deviceStatus !== 'APPROVED') {
    const res = { valid: false, reason: 'DEVICE_REVOKED' };
    sessionCache.set(cacheKey, { ...res, expiresAtMs: nowMs + 2500 });
    return res;
  }

  // Throttled touch of lastSeenAt every 5 minutes
  const lastTouch = lastTouchMap.get(device.id) || 0;
  if (nowMs - lastTouch > 5 * 60 * 1000) {
    lastTouchMap.set(device.id, nowMs);
    prisma.userDevice
      .update({ where: { id: device.id }, data: { lastSeenAt: now } })
      .catch(() => {});
  }

  const okRes = { valid: true };
  sessionCache.set(cacheKey, { ...okRes, expiresAtMs: nowMs + 2500 });
  return okRes;
}
