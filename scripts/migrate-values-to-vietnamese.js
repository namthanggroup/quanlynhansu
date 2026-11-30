const fs = require('fs');
const path = require('path');
const { PrismaClient } = require('@prisma/client');

for (const line of fs.readFileSync(path.join(process.cwd(), '.env'), 'utf8').split(/\r?\n/)) {
  const match = line.match(/^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/);
  if (!match || process.env[match[1]]) continue;
  let value = match[2].trim();
  if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) value = value.slice(1, -1);
  process.env[match[1]] = value;
}

const prisma = new PrismaClient();
const rollback = process.argv.includes('--rollback');

const mappings = {
  role: { ACCOUNTANT: 'KẾ TOÁN', COMPANY_ADMIN: 'QUẢN TRỊ CÔNG TY', DEPT_MANAGER: 'QUẢN LÝ PHÒNG BAN', EMPLOYEE: 'NHÂN VIÊN', HR: 'NHÂN SỰ', SYSTEM_ADMIN: 'QUẢN TRỊ HỆ THỐNG' },
  catalogType: { ASSET_GROUP: 'NHÓM TÀI SẢN', BRANCH: 'CHI NHÁNH', CONTRACT_TYPE: 'LOẠI HỢP ĐỒNG', DEPARTMENT: 'PHÒNG BAN', LEAVE_TYPE: 'LOẠI NGHỈ PHÉP', LEAVE_REASON: 'LÝ DO NGHỈ PHÉP', POSITION: 'CHỨC VỤ', UNIFORM_TYPE: 'LOẠI ĐỒNG PHỤC', WORK_SHIFT: 'CA LÀM VIỆC' },
  employeeStatus: { ACTIVE: 'HOẠT ĐỘNG', NO_CONTRACT: 'CHƯA CÓ HỢP ĐỒNG', PROBATION: 'THỬ VIỆC', LABOR: 'LAO ĐỘNG', BUSINESS_COOPERATION: 'HỢP TÁC KINH DOANH', RESIGNED: 'ĐÃ NGHỈ VIỆC', TERMINATED: 'ĐÃ CHẤM DỨT' },
  historyType: { PROMOTION: 'THĂNG CHỨC', TRANSFER: 'ĐIỀU CHUYỂN', SALARY_CHANGE: 'THAY ĐỔI LƯƠNG', DEPT_CHANGE: 'THAY ĐỔI PHÒNG BAN', ONBOARDING: 'TIẾP NHẬN NHÂN SỰ', OFFBOARDING: 'NHÂN SỰ NGHỈ VIỆC' },
  commonStatus: { ACTIVE: 'HOẠT ĐỘNG', INACTIVE: 'NGỪNG HOẠT ĐỘNG', DRAFT: 'BẢN NHÁP', EXPIRED: 'HẾT HẠN', TERMINATED: 'ĐÃ CHẤM DỨT' },
  attendance: { NORMAL: 'BÌNH THƯỜNG', LATE: 'ĐI MUỘN', EARLY: 'VỀ SỚM', ABSENT: 'VẮNG MẶT', LEAVE: 'NGHỈ PHÉP', OVERTIME: 'LÀM THÊM GIỜ' },
  approval: { PENDING: 'CHỜ XỬ LÝ', APPROVED: 'ĐÃ DUYỆT', REJECTED: 'ĐÃ TỪ CHỐI' },
  payroll: { DRAFT: 'BẢN NHÁP', APPROVED: 'ĐÃ DUYỆT', LOCKED: 'ĐÃ KHÓA' },
  stockAction: { IMPORT: 'NHẬP KHO', EXPORT: 'XUẤT KHO', ISSUE: 'CẤP PHÁT', RETURN: 'HOÀN TRẢ', ADJUST: 'ĐIỀU CHỈNH' },
  assetStatus: { IN_STOCK: 'TRONG KHO', IN_USE: 'ĐANG SỬ DỤNG', MAINTENANCE: 'ĐANG BẢO TRÌ', LIQUIDATED: 'ĐÃ THANH LÝ' },
  handover: { HANDOVER: 'BÀN GIAO', RETURN: 'HOÀN TRẢ', TRANSFER: 'ĐIỀU CHUYỂN' },
  documentStatus: { EFFECTIVE: 'CÓ HIỆU LỰC', EXPIRED: 'HẾT HẠN', REPLACED: 'ĐÃ THAY THẾ' },
  insuranceStatus: { ACTIVE: 'HOẠT ĐỘNG', SUSPENDED: 'ĐANG TẠM DỪNG', DECREASED: 'ĐÃ BÁO GIẢM' },
  insuranceAction: { INCREASE: 'BÁO TĂNG', DECREASE: 'BÁO GIẢM', ADJUST_SALARY: 'ĐIỀU CHỈNH LƯƠNG', SUSPEND: 'TẠM DỪNG' },
  logStatus: { PENDING: 'CHỜ XỬ LÝ', DONE: 'HOÀN TẤT' },
  module: { CONTRACT: 'HỢP ĐỒNG', CONTRACT_TEMPLATE: 'MẪU HỢP ĐỒNG', EMPLOYEE_DOCUMENT: 'HỒ SƠ NHÂN VIÊN', UNIFORM: 'ĐỒNG PHỤC', UNIFORM_ISSUE: 'CẤP PHÁT ĐỒNG PHỤC', ASSET: 'TÀI SẢN', ASSET_HANDOVER: 'BÀN GIAO TÀI SẢN', ISSUED_DOCUMENT: 'VĂN BẢN BAN HÀNH', DECREE: 'QUYẾT ĐỊNH' },
  action: { LOGIN: 'ĐĂNG NHẬP', VIEW_SENSITIVE: 'XEM DỮ LIỆU NHẠY CẢM', CREATE: 'TẠO', UPDATE: 'CẬP NHẬT', DELETE: 'XÓA', APPROVE: 'PHÊ DUYỆT', EXPORT: 'XUẤT KHO' },
  transferType: { UNIFORM: 'ĐỒNG PHỤC', ASSET: 'TÀI SẢN' },
  transferStatus: { PENDING: 'CHỜ XỬ LÝ', ACCEPTED: 'ĐÃ TIẾP NHẬN', REJECTED: 'ĐÃ TỪ CHỐI', CANCELLED: 'ĐÃ HỦY' },
};

const targets = [
  ['vaiTroNguoiDungCongTy', 'vaiTro', mappings.role], ['danhMuc', 'loai', mappings.catalogType], ['danhMuc', 'trangThai', mappings.commonStatus],
  ['nhanVien', 'trangThai', mappings.employeeStatus], ['nhanVien', 'loaiNghiViec', mappings.employeeStatus], ['lichSuCongTac', 'loai', mappings.historyType],
  ['hopDong', 'loaiHopDong', mappings.employeeStatus], ['hopDong', 'trangThai', mappings.commonStatus], ['chamCong', 'trangThai', mappings.attendance], ['donNghiPhep', 'trangThaiDuyet', mappings.approval],
  ['congTac', 'trangThaiDuyet', mappings.approval], ['kyLuong', 'trangThai', mappings.payroll], ['giaoDichDongPhuc', 'loai', mappings.stockAction],
  ['taiSan', 'trangThai', mappings.assetStatus], ['banGiaoTaiSan', 'loai', mappings.handover], ['vanBanBanHanh', 'trangThai', mappings.documentStatus],
  ['baoHiemXaHoi', 'trangThai', mappings.insuranceStatus], ['lichSuBaoHiemXaHoi', 'loai', mappings.insuranceAction], ['lichSuBaoHiemXaHoi', 'trangThai', mappings.logStatus],
  ['tepDinhKem', 'tenPhanHe', mappings.module], ['nhatKyHeThong', 'hanhDong', mappings.action], ['nhatKyHeThong', 'phanHe', mappings.module],
  ['mauHopDong', 'trangThai', mappings.commonStatus], ['chuyenKhoVatTu', 'loaiChuyen', mappings.transferType], ['chuyenKhoVatTu', 'trangThai', mappings.transferStatus],
];

async function main() {
  let changed = 0;
  await prisma.$transaction(async (tx) => {
    for (const [table, column, sourceMap] of targets) {
      const map = rollback ? Object.fromEntries(Object.entries(sourceMap).map(([a, b]) => [b, a])) : sourceMap;
      for (const [from, to] of Object.entries(map)) {
        const count = await tx.$executeRawUnsafe(`UPDATE [${table}] SET [${column}] = @P1 WHERE [${column}] = @P2`, to, from);
        changed += count;
      }
    }
  });
  console.log(`${rollback ? 'Hoàn tác' : 'Chuyển đổi'} thành công: ${changed} giá trị.`);
}

main().catch((error) => { console.error(error); process.exitCode = 1; }).finally(() => prisma.$disconnect());
