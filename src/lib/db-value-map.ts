/**
 * Database values are stored in Vietnamese while the application keeps using
 * its stable technical codes. Prisma translates transparently in both directions.
 */
export const APP_TO_DB_VALUE: Record<string, string> = {
  SYSTEM_ADMIN: 'QUẢN TRỊ HỆ THỐNG',
  DIRECTOR: 'GIÁM ĐỐC',
  SUPERVISORY_BOARD: 'BAN KIỂM SOÁT',
  MARKETING: 'MARKETING',
  MARKETING_MANAGER: 'TRƯỞNG PHÒNG MARKETING',
  COMPANY_ADMIN: 'QUẢN TRỊ CÔNG TY',
  HR: 'NHÂN SỰ',
  DEPT_MANAGER: 'QUẢN LÝ PHÒNG BAN',
  ACCOUNTANT: 'KẾ TOÁN',
  EMPLOYEE: 'NHÂN VIÊN',
  DRIVER: 'LÁI XE',
  OFFICE: 'VĂN PHÒNG',

  BRANCH: 'CHI NHÁNH',
  DEPARTMENT: 'PHÒNG BAN',
  POSITION: 'CHỨC VỤ',
  JOB_TITLE: 'VỊ TRÍ CÔNG VIỆC',
  UNIFORM_TYPE: 'LOẠI ĐỒNG PHỤC',
  ASSET_GROUP: 'NHÓM TÀI SẢN',
  CONTRACT_TYPE: 'LOẠI HỢP ĐỒNG',
  LEAVE_TYPE: 'LOẠI NGHỈ PHÉP',
  LEAVE_REASON: 'LÝ DO NGHỈ PHÉP',
  WORK_SHIFT: 'CA LÀM VIỆC',

  ACTIVE: 'HOẠT ĐỘNG',
  INACTIVE: 'NGỪNG HOẠT ĐỘNG',
  NO_CONTRACT: 'CHƯA CÓ HỢP ĐỒNG',
  PROBATION: 'THỬ VIỆC',
  LABOR: 'LAO ĐỘNG',
  BUSINESS_COOPERATION: 'HỢP TÁC KINH DOANH',
  RESIGNED: 'ĐÃ NGHỈ VIỆC',
  TERMINATED: 'ĐÃ CHẤM DỨT',
  DRAFT: 'BẢN NHÁP',
  EXPIRED: 'HẾT HẠN',
  PENDING: 'CHỜ XỬ LÝ',
  APPROVED: 'ĐÃ DUYỆT',
  REJECTED: 'ĐÃ TỪ CHỐI',
  REVOKED: 'ĐÃ THU HỒI',
  LOCKED: 'ĐÃ KHÓA',
  DONE: 'HOÀN TẤT',
  ACCEPTED: 'ĐÃ TIẾP NHẬN',
  CANCELLED: 'ĐÃ HỦY',
  CANDIDATE_PENDING: 'CHƯA NỘP HỒ SƠ',
  CANDIDATE_CONTACTED: 'ĐÃ LIÊN HỆ / HẸN NỘP',
  CANDIDATE_SUBMITTED: 'ĐÃ NỘP HỒ SƠ',
  CANDIDATE_INTERVIEW_FAILED: 'ĐÃ PHỎNG VẤN - KHÔNG ĐẠT',
  CANDIDATE_REJECTED: 'KHÔNG NỘP / TỪ CHỐI',

  PROMOTION: 'THĂNG CHỨC',
  TRANSFER: 'ĐIỀU CHUYỂN',
  SALARY_CHANGE: 'THAY ĐỔI LƯƠNG',
  DEPT_CHANGE: 'THAY ĐỔI PHÒNG BAN',
  ONBOARDING: 'TIẾP NHẬN NHÂN SỰ',
  OFFBOARDING: 'NHÂN SỰ NGHỈ VIỆC',

  NORMAL: 'BÌNH THƯỜNG',
  LATE: 'ĐI MUỘN',
  EARLY: 'VỀ SỚM',
  ABSENT: 'VẮNG MẶT',
  LEAVE: 'NGHỈ PHÉP',
  OVERTIME: 'LÀM THÊM GIỜ',

  IMPORT: 'NHẬP KHO',
  EXPORT: 'XUẤT KHO',
  ISSUE: 'CẤP PHÁT',
  RETURN: 'HOÀN TRẢ',
  ADJUST: 'ĐIỀU CHỈNH',
  IN_STOCK: 'TRONG KHO',
  IN_USE: 'ĐANG SỬ DỤNG',
  MAINTENANCE: 'ĐANG BẢO TRÌ',
  LIQUIDATED: 'ĐÃ THANH LÝ',
  HANDOVER: 'BÀN GIAO',

  EFFECTIVE: 'CÓ HIỆU LỰC',
  REPLACED: 'ĐÃ THAY THẾ',
  SUSPENDED: 'ĐANG TẠM DỪNG',
  DECREASED: 'ĐÃ BÁO GIẢM',
  INCREASE: 'BÁO TĂNG',
  DECREASE: 'BÁO GIẢM',
  ADJUST_SALARY: 'ĐIỀU CHỈNH LƯƠNG',
  SUSPEND: 'TẠM DỪNG',

  CONTRACT: 'HỢP ĐỒNG',
  CANDIDATE: 'ỨNG CỬ VIÊN',
  CONTRACT_TEMPLATE: 'MẪU HỢP ĐỒNG',
  EMPLOYEE_DOCUMENT: 'HỒ SƠ NHÂN VIÊN',
  UNIFORM: 'ĐỒNG PHỤC',
  UNIFORM_ISSUE: 'CẤP PHÁT ĐỒNG PHỤC',
  ASSET: 'TÀI SẢN',
  ASSET_HANDOVER: 'BÀN GIAO TÀI SẢN',
  ISSUED_DOCUMENT: 'VĂN BẢN BAN HÀNH',
  DECREE: 'QUYẾT ĐỊNH',
  LOGIN: 'ĐĂNG NHẬP',
  LOGOUT: 'ĐĂNG XUẤT',
  SWITCH_COMPANY: 'CHUYỂN CÔNG TY',
  VIEW_SENSITIVE: 'XEM DỮ LIỆU NHẠY CẢM',
  CREATE: 'TẠO MỚI',
  UPDATE: 'CẬP NHẬT',
  DELETE: 'XÓA',
  APPROVE: 'PHÊ DUYỆT',
};

const DB_TO_APP_VALUE: Record<string, string> = {
  ...Object.fromEntries(
    Object.entries(APP_TO_DB_VALUE).map(([appValue, dbValue]) => [dbValue, appValue])
  ),
  'TẠO': 'CREATE',
};

/**
 * Only enum/code columns need DB -> App reverse translation.
 * Skipping free-text fields (id, fullName, phone, address, cccdNumber, notes...)
 * avoids scanning/cloning hundreds of thousands of strings on large findMany queries.
 */
const TRANSLATABLE_RESULT_KEYS = new Set([
  'status',
  'deviceStatus',
  'role',
  'type',
  'staffGroup',
  'contractType',
  'resignationType',
  'approvalStatus',
  'moduleName',
  'action',
  'module',
  'transferType',
  'priority',
  // SQL raw column names (in case $queryRaw is used)
  'trangThai',
  'trangThaiThietBi',
  'vaiTro',
  'loai',
  'khoiNhanSu',
  'loaiHopDong',
  'loaiNghiViec',
  'trangThaiDuyet',
  'tenPhanHe',
  'hanhDong',
  'phanHe',
  'loaiChuyen',
  'mucDoUuTien',
]);

function translateArgsDeep(value: unknown, dictionary: Record<string, string>): unknown {
  if (typeof value === 'string') return dictionary[value] ?? value;
  if (
    value === null ||
    value === undefined ||
    typeof value !== 'object' ||
    value instanceof Date ||
    Buffer.isBuffer(value)
  ) {
    return value;
  }
  if (Array.isArray(value)) {
    const len = value.length;
    const out = new Array(len);
    for (let i = 0; i < len; i++) {
      out[i] = translateArgsDeep(value[i], dictionary);
    }
    return out;
  }
  const obj = value as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const key in obj) {
    if (Object.prototype.hasOwnProperty.call(obj, key)) {
      out[key] = translateArgsDeep(obj[key], dictionary);
    }
  }
  return out;
}

function translateResultInPlace(value: unknown): unknown {
  if (
    value === null ||
    value === undefined ||
    typeof value !== 'object' ||
    value instanceof Date ||
    Buffer.isBuffer(value)
  ) {
    if (typeof value === 'string') {
      return DB_TO_APP_VALUE[value] ?? value;
    }
    return value;
  }

  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) {
      const item = value[i];
      if (item !== null && typeof item === 'object') {
        translateResultInPlace(item);
      } else if (typeof item === 'string') {
        const mapped = DB_TO_APP_VALUE[item];
        if (mapped !== undefined) value[i] = mapped;
      }
    }
    return value;
  }

  const obj = value as Record<string, unknown>;
  for (const key in obj) {
    if (!Object.prototype.hasOwnProperty.call(obj, key)) continue;
    const val = obj[key];
    if (typeof val === 'string') {
      if (TRANSLATABLE_RESULT_KEYS.has(key)) {
        const mapped = DB_TO_APP_VALUE[val];
        if (mapped !== undefined) obj[key] = mapped;
      }
    } else if (val !== null && typeof val === 'object' && !(val instanceof Date) && !Buffer.isBuffer(val)) {
      translateResultInPlace(val);
    }
  }
  return obj;
}

export function translatePrismaArgsToVietnamese<T>(value: T): T {
  return translateArgsDeep(value, APP_TO_DB_VALUE) as T;
}

export function translatePrismaResultToAppCodes<T>(value: T): T {
  return translateResultInPlace(value) as T;
}

export function normalizeStaffGroupToCode(value?: string | null, employeeCode?: string | null): 'DRIVER' | 'OFFICE' {
  const raw = String(value || '').trim().toUpperCase();
  if (raw === 'OFFICE' || raw.startsWith('VĂN PHÒNG') || raw.startsWith('VAN PHONG')) return 'OFFICE';
  if (raw === 'DRIVER' || raw.startsWith('LÁI XE') || raw.startsWith('LAI XE')) return 'DRIVER';
  const code = String(employeeCode || '').trim().toUpperCase();
  if (/^[A-Z]+(A\d{3,}|9\d{3,}|TQ9\d{3,})$/.test(code)) return 'OFFICE';
  return 'DRIVER';
}

export const STAFF_SUB_GROUP_OPTIONS = [
  { value: 'VĂN PHÒNG TAXI ĐIỆN', label: 'Văn phòng Taxi điện', baseGroup: 'OFFICE' as const },
  { value: 'VĂN PHÒNG XE MÁY ĐIỆN', label: 'Văn phòng Xe máy điện', baseGroup: 'OFFICE' as const },
  { value: 'VĂN PHÒNG XƯỞNG DỊCH VỤ', label: 'Văn phòng Xưởng dịch vụ', baseGroup: 'OFFICE' as const },
  { value: 'VĂN PHÒNG XE BUS', label: 'Văn phòng Xe Bus', baseGroup: 'OFFICE' as const },
  { value: 'VĂN PHÒNG LOGISTICS', label: 'Văn phòng Logistics', baseGroup: 'OFFICE' as const },
  { value: 'VĂN PHÒNG SHOWROOM Ô TÔ', label: 'Văn phòng Showroom Ô tô', baseGroup: 'OFFICE' as const },
  { value: 'LÁI XE TAXI ĐIỆN', label: 'Lái xe Taxi điện', baseGroup: 'DRIVER' as const },
  { value: 'LÁI XE TAXI XĂNG', label: 'Lái xe Taxi xăng', baseGroup: 'DRIVER' as const },
  { value: 'LÁI XE BUS', label: 'Lái xe Bus', baseGroup: 'DRIVER' as const },
] as const;

export const DEFAULT_WORK_AREA_SUGGESTIONS = [
  'Rạch Giá',
  'An Giang',
  'Cà Mau',
  'Phú Quốc',
  'Vĩnh Long',
  'Bạc Liêu',
  'Sóc Trăng',
  'Cần Thơ',
  'Hậu Giang',
  'Hà Tiên',
  'Hải Hưng Nam Thắng',
] as const;

export function deriveBaseStaffGroup(
  staffSubGroup?: string | null,
  fallbackStaffGroup?: string | null,
  employeeCode?: string | null
): 'DRIVER' | 'OFFICE' {
  if (staffSubGroup && String(staffSubGroup).trim()) {
    return normalizeStaffGroupToCode(staffSubGroup, employeeCode);
  }
  return normalizeStaffGroupToCode(fallbackStaffGroup, employeeCode);
}

export function formatStaffSubGroupLabel(staffSubGroup?: string | null, staffGroup?: string | null): string {
  const rawSub = String(staffSubGroup || '').trim().toLocaleUpperCase('vi-VN');
  if (rawSub) {
    const found = STAFF_SUB_GROUP_OPTIONS.find((opt) => opt.value === rawSub);
    if (found) return found.label;
    return String(staffSubGroup).trim();
  }
  const base = normalizeStaffGroupToCode(staffGroup);
  return base === 'OFFICE' ? 'Văn phòng' : 'Lái xe';
}

export function getDepartmentsForStaffSubGroup<
  T extends { id: string; staffSubGroups?: string[] | null; status?: string | null }
>(departments: T[], staffSubGroup?: string | null, keepCurrentDeptId?: string | null): T[] {
  const normSub = String(staffSubGroup || '').trim().toLocaleUpperCase('vi-VN');
  if (!normSub) return departments;

  const anyConfigured = departments.some(
    (d) => Array.isArray(d.staffSubGroups) && d.staffSubGroups.length > 0
  );
  if (!anyConfigured) return departments;

  const matched = departments.filter((d) => {
    if (keepCurrentDeptId && d.id === keepCurrentDeptId) return true;
    if (!Array.isArray(d.staffSubGroups) || d.staffSubGroups.length === 0) return false;
    return d.staffSubGroups.some(
      (sg) => String(sg || '').trim().toLocaleUpperCase('vi-VN') === normSub
    );
  });

  return matched;
}

export function formatCombinedPositionTitle(
  positionName?: string | null,
  jobTitleName?: string | null
): string {
  const pos = String(positionName || '').trim();
  const job = String(jobTitleName || '').trim();
  if (pos && !job) return pos;
  if (!pos && job) return job;
  if (!pos && !job) return '';

  const posLower = pos.toLocaleLowerCase('vi-VN');
  const jobLower = job.toLocaleLowerCase('vi-VN');
  if (posLower === jobLower) return pos;
  if (jobLower === 'ban giám đốc' || jobLower === 'ban kiểm soát') {
    if (posLower === 'nhân viên') return `${pos} ${job}`;
    return pos;
  }
  if (jobLower.startsWith('quản đốc') || jobLower.startsWith('phó quản đốc')) {
    return job;
  }
  if (posLower === 'nhân viên') {
    if (jobLower.startsWith('nhân viên')) return job;
    return `${pos} ${job}`;
  }
  return `${pos} — ${job}`;
}
