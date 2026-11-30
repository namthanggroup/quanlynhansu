const DIGITS = ['không', 'một', 'hai', 'ba', 'bốn', 'năm', 'sáu', 'bảy', 'tám', 'chín'];
const SCALES = ['', 'nghìn', 'triệu', 'tỷ', 'nghìn tỷ', 'triệu tỷ', 'tỷ tỷ'];

function readThreeDigits(value: number, readHundreds: boolean): string {
  const hundreds = Math.floor(value / 100);
  const tens = Math.floor((value % 100) / 10);
  const units = value % 10;
  const words: string[] = [];

  if (hundreds > 0 || readHundreds) {
    words.push(DIGITS[hundreds], 'trăm');
  }
  if (tens > 1) {
    words.push(DIGITS[tens], 'mươi');
  } else if (tens === 1) {
    words.push('mười');
  } else if (units > 0 && (hundreds > 0 || readHundreds)) {
    words.push('lẻ');
  }
  if (units > 0) {
    if (units === 1 && tens > 1) words.push('mốt');
    else if (units === 4 && tens > 1) words.push('tư');
    else if (units === 5 && tens > 0) words.push('lăm');
    else words.push(DIGITS[units]);
  }
  return words.join(' ');
}

export function numberToVietnameseCurrency(input: number): string {
  if (!Number.isFinite(input)) return '';
  const rounded = Math.round(Math.abs(input));
  if (rounded === 0) return 'không đồng';

  const groups: number[] = [];
  let remaining = rounded;
  while (remaining > 0) {
    groups.push(remaining % 1000);
    remaining = Math.floor(remaining / 1000);
  }

  const words: string[] = [];
  let hasHigherGroup = false;
  for (let index = groups.length - 1; index >= 0; index -= 1) {
    const group = groups[index];
    if (group === 0) continue;
    words.push(readThreeDigits(group, hasHigherGroup && group < 100));
    if (SCALES[index]) words.push(SCALES[index]);
    hasHigherGroup = true;
  }
  return `${input < 0 ? 'âm ' : ''}${words.join(' ').replace(/\s+/g, ' ').trim()} đồng`;
}

function parseDateParts(value?: string | null): [string, string, string] | null {
  if (!value) return null;
  const iso = value.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return [iso[3], iso[2], iso[1]];
  const vietnamese = value.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (vietnamese) return [vietnamese[1].padStart(2, '0'), vietnamese[2].padStart(2, '0'), vietnamese[3]];
  return null;
}

export function formatVietnameseDateShort(value?: string | null): string {
  const parts = parseDateParts(value);
  return parts ? parts.join('/') : value || '';
}

export function formatVietnameseDateLong(value?: string | null): string {
  const parts = parseDateParts(value);
  return parts ? `ngày ${parts[0]} tháng ${parts[1]} năm ${parts[2]}` : value || '';
}

export function formatContractDuration(
  startDate?: string | null,
  endDate?: string | null,
  durationSpec?: string | null
): string {
  if (!endDate) return 'Không thời hạn';
  if (durationSpec && durationSpec.startsWith('DURATION:')) {
    const [, unit, rawVal] = durationSpec.split(':');
    const val = Number(rawVal);
    if (unit === 'INDEFINITE') return 'Không thời hạn';
    if (unit === 'YEAR' && Number.isFinite(val) && val > 0) return `${val} năm`;
    if (unit === 'MONTH' && Number.isFinite(val) && val > 0) return `${val} tháng`;
  }
  const startParts = parseDateParts(startDate);
  const endParts = parseDateParts(endDate);
  if (!startParts || !endParts) return '';

  const sDay = Number(startParts[0]);
  const sMonth = Number(startParts[1]);
  const sYear = Number(startParts[2]);
  const eDay = Number(endParts[0]);
  const eMonth = Number(endParts[1]);
  const eYear = Number(endParts[2]);

  const months = (eYear - sYear) * 12 + (eMonth - sMonth);
  if (months > 0 && Math.abs(eDay - sDay) <= 1) {
    if (months >= 12 && months % 12 === 0) {
      return `${months / 12} năm`;
    }
    return `${months} tháng`;
  }

  const startObj = new Date(sYear, sMonth - 1, sDay);
  const endObj = new Date(eYear, eMonth - 1, eDay);
  const diffDays = Math.round((endObj.getTime() - startObj.getTime()) / (1000 * 60 * 60 * 24));
  if (diffDays > 0) {
    if (diffDays % 365 === 0) return `${diffDays / 365} năm`;
    if (diffDays % 30 === 0) return `${diffDays / 30} tháng`;
    return `${diffDays} ngày`;
  }
  return '';
}

export function formatContractDurationYear(
  startDate?: string | null,
  endDate?: string | null,
  durationSpec?: string | null
): string {
  return formatContractDuration(startDate, endDate, durationSpec);
}
