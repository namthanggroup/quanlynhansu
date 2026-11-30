/**
 * Chuẩn hóa hiển thị Ngày (dd/MM/yyyy) và Ngày giờ (dd/MM/yyyy HH:mm:ss)
 * theo múi giờ Việt Nam (Asia/Ho_Chi_Minh).
 */

export function formatVNDate(input: string | Date | null | undefined, emptyFallback = '—'): string {
  if (!input) return emptyFallback;

  if (input instanceof Date) {
    if (isNaN(input.getTime())) return emptyFallback;
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Ho_Chi_Minh',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    }).formatToParts(input);
    const dd = parts.find((p) => p.type === 'day')?.value || '01';
    const mm = parts.find((p) => p.type === 'month')?.value || '01';
    const yyyy = parts.find((p) => p.type === 'year')?.value || '1970';
    return `${dd}/${mm}/${yyyy}`;
  }

  const s = String(input).trim();
  if (!s) return emptyFallback;

  // Đã ở dạng dd/MM/yyyy hoặc d/M/yyyy (hoặc bị lưu nhầm MM/dd/yyyy khi số thứ 2 > 12)
  const dmyMatch = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
  if (dmyMatch) {
    const p1 = parseInt(dmyMatch[1], 10);
    const p2 = parseInt(dmyMatch[2], 10);
    const yyyy = dmyMatch[3];
    if (p2 > 12 && p1 >= 1 && p1 <= 12) {
      return `${String(p2).padStart(2, '0')}/${String(p1).padStart(2, '0')}/${yyyy}`;
    }
    const dd = dmyMatch[1].padStart(2, '0');
    const mm = dmyMatch[2].padStart(2, '0');
    return `${dd}/${mm}/${yyyy}`;
  }

  // Dạng YYYY-MM-DD (chỉ có ngày)
  const ymdOnly = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (ymdOnly) {
    return `${ymdOnly[3]}/${ymdOnly[2]}/${ymdOnly[1]}`;
  }

  // Dạng ISO datetime (YYYY-MM-DDTHH:mm:ss...)
  const parsed = new Date(s);
  if (!isNaN(parsed.getTime())) {
    return formatVNDate(parsed, emptyFallback);
  }

  return s;
}

export function formatVNDateTime(
  input: string | Date | null | undefined,
  fallbackTimestamp?: string | Date | null,
  emptyFallback = '—'
): string {
  if (!input && !fallbackTimestamp) return emptyFallback;

  const extractTimeStr = (ts: string | Date | null | undefined): string => {
    if (!ts) return '00:00:00';
    const d = ts instanceof Date ? ts : new Date(String(ts));
    if (isNaN(d.getTime())) return '00:00:00';
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Ho_Chi_Minh',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    }).formatToParts(d);
    const hh = parts.find((p) => p.type === 'hour')?.value || '00';
    const mi = parts.find((p) => p.type === 'minute')?.value || '00';
    const ss = parts.find((p) => p.type === 'second')?.value || '00';
    return `${hh}:${mi}:${ss}`;
  };

  if (input instanceof Date) {
    if (isNaN(input.getTime())) return emptyFallback;
    return `${formatVNDate(input)} ${extractTimeStr(input)}`;
  }

  const s = String(input || '').trim();

  // Nếu input chỉ là chuỗi ngày YYYY-MM-DD hoặc dd/MM/yyyy (không có giờ)
  if (/^\d{4}-\d{2}-\d{2}$/.test(s) || /^\d{1,2}[\/\-]\d{1,2}[\/\-]\d{4}$/.test(s)) {
    const datePart = formatVNDate(s, emptyFallback);
    const timePart = fallbackTimestamp ? extractTimeStr(fallbackTimestamp) : '00:00:00';
    return `${datePart} ${timePart}`;
  }

  // Đã ở dạng dd/MM/yyyy HH:mm:ss
  if (/^\d{2}\/\d{2}\/\d{4}\s+\d{2}:\d{2}(:\d{2})?$/.test(s)) {
    return s.length === 16 ? `${s}:00` : s;
  }

  const parsed = new Date(s || String(fallbackTimestamp));
  if (!isNaN(parsed.getTime())) {
    return `${formatVNDate(parsed)} ${extractTimeStr(parsed)}`;
  }

  return s || emptyFallback;
}

/**
 * Chuẩn hóa Họ và tên: viết hoa 100% (UPPERCASE chuẩn tiếng Việt NFC)
 * Ví dụ: "nguyễn văn hào" -> "NGUYỄN VĂN HÀO"
 */
export function formatPersonName(raw: string | null | undefined): string {
  if (!raw) return '';
  const cleaned = String(raw).normalize('NFC').trim().replace(/\s+/g, ' ');
  if (!cleaned) return '';

  return cleaned.toLocaleUpperCase('vi-VN');
}


