# Quản Lý Nhân Sự Đa Công Ty — Nam Thắng Group

Hệ thống quản trị nhân sự tập trung (**Master HRM**) đa công ty / đa chi nhánh của **Nam Thắng Group**, xây dựng trên nền tảng **Next.js 16 (App Router)**, **React 19**, **Tailwind CSS v4**, **Prisma ORM** và **Microsoft SQL Server**.

## Tính năng chính

- **Quản lý Ứng cử viên & Tỉ lệ chuyển đổi (Marketing → Nhân sự Đơn vị):** Phân quyền riêng cho tài khoản Marketing nhập ứng viên theo từng Chi nhánh / Đơn vị (hoặc Import hàng loạt từ file Excel mẫu có sẵn Dropdown Đơn vị & Nguồn ứng viên), tự động đẩy chuông thông báo cho Nhân sự đơn vị liên hệ, chuyển trạng thái và thống kê Tỉ lệ thành công (%).
- **Quản lý Hồ sơ Nhân sự Đa Công ty / Đa Chi nhánh:** Quản lý tập trung khối Lái xe và khối Văn phòng (hỗ trợ kiêm nhiệm nhiều vị trí trên cùng CCCD), quản lý quá trình công tác, điều chuyển, bổ nhiệm và quy trình xác nhận công nợ / nghỉ việc / sa thải.
- **Quản lý Hợp đồng & Phụ lục (DOCX/PDF Engine):** Khai báo mẫu hợp đồng `.docx` đa công ty, tự động cấp số hợp đồng, tự động cập nhật trạng thái hết hạn theo ngày kết thúc, trộn biến động, xem trước trực tiếp khổ A4, quản lý lương cơ bản / lương trách nhiệm / phụ cấp và xuất hàng loạt ra **Word (`.docx`)**, **PDF** hoặc **Excel (`.xlsx`)**.
- **Bảo hiểm Xã hội (BHXH), Kho Đồng phục, Kho Biểu mẫu & Sổ tay Nhân sự:** Theo dõi quá trình tham gia/điều chỉnh BHXH, quản lý nhập xuất tồn đồng phục theo từng size, kho biểu mẫu nhân sự chuẩn Tập đoàn và nhật ký kiểm toán hệ thống (`AuditLog`).
- **Quản trị Tài khoản, Thiết bị Đăng nhập (`Device Guard` & Admin 2FA):** Liên kết Mã nhân viên tự động điền thông tin và **tự động khóa tài khoản tức thì khi nhân sự nghỉ việc**, chuyển đổi nhanh tài khoản User dành cho Admin (`⇄ Chuyển TK`), ràng buộc thiết bị bằng khóa bất đối xứng WebCrypto ECDSA P-256 và xác thực 2 lớp TOTP.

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
