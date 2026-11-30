# Quản Lý Nhân Sự Đa Công Ty — Nam Thắng Group

Hệ thống quản trị nhân sự tập trung (**Master HRM**) đa công ty / đa chi nhánh của **Nam Thắng Group**, xây dựng trên nền tảng **Next.js 16 (App Router)**, **React 19**, **Tailwind CSS v4**, **Prisma ORM** và **Microsoft SQL Server**.

## Tính năng chính

- **Quản lý Hồ sơ Nhân sự Đa Công ty / Đa Chi nhánh:** Quản lý tập trung khối Lái xe và khối Văn phòng, kiểm tra lịch sử CCCD liên công ty, quản lý quá trình công tác, điều chuyển và quy trình xác nhận công nợ / nghỉ việc / sa thải.
- **Quản lý Hợp đồng & Phụ lục (DOCX/PDF Engine):** Khai báo mẫu hợp đồng `.docx` đa công ty, tự động cấp số hợp đồng, trộn biến động, xem trước trực tiếp khổ A4, chỉnh sửa lương/phụ cấp/phương tiện HTKD và xuất hàng loạt ra **Word (`.docx`)**, **PDF** hoặc **Excel (`.xlsx`)**.
- **Bảo hiểm Xã hội (BHXH), Kho Đồng phục & Điều chuyển Tài sản:** Theo dõi quá trình tham gia/điều chỉnh BHXH, quản lý nhập xuất tồn đồng phục theo từng size, dự trù cấp phát định kỳ và xuất báo cáo kiểm kê Excel.
- **Văn bản Nội bộ, Biểu mẫu & Sổ tay Nhân sự:** Ban hành văn bản kèm xác nhận đã đọc, kho biểu mẫu nhân sự và nhật ký kiểm toán hệ thống (`AuditLog`).
- **Bảo mật Thiết bị Đăng nhập (`Device Guard` & Admin 2FA):** Ràng buộc thiết bị bằng khóa bất đối xứng WebCrypto ECDSA P-256, phê duyệt thiết bị theo ca trực / cố định và xác thực 2 lớp TOTP cho Quản trị hệ thống.

## Cài đặt & Chạy môi trường phát triển

1. Sao chép file cấu hình môi trường:
   ```bash
   cp .env.example .env
   ```
2. Cài đặt thư viện và khởi tạo Prisma Client:
   ```bash
   npm install
   npx prisma generate
   ```
3. Chạy máy chủ phát triển:
   ```bash
   npm run dev
   ```
4. Kiểm tra kiểu dữ liệu TypeScript & Build Production:
   ```bash
   npm run lint
   npm run build
   ```
