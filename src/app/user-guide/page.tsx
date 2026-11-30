'use client';

import React, { useState, useMemo } from 'react';
import Link from 'next/link';
import { SearchBar } from '@/components/ui/SearchBar';
import {
  HelpCircle,
  Search,
  Printer,
  BookOpen,
  Users,
  FileSignature,
  Shirt,
  ShieldCheck,
  Building2,
  UserMinus,
  ArrowRightLeft,
  LayoutDashboard,
  FileText,
  FolderDown,
  UserCog,
  FolderTree,
  FileCheck,
  Braces,
  History,
  CheckCircle2,
  ExternalLink,
  ChevronRight,
  Sparkles,
  Info,
} from 'lucide-react';

interface GuideSection {
  id: string;
  audience: 'BRANCH_HR' | 'SYSTEM_ADMIN';
  title: string;
  subtitle: string;
  href: string;
  icon: React.ElementType;
  summary: string;
  steps: {
    title: string;
    detail: string;
  }[];
  notes?: string[];
}

const GUIDE_SECTIONS: GuideSection[] = [
  {
    id: 'dashboard-notebook',
    audience: 'BRANCH_HR',
    title: '1. Tổng quan (Dashboard) & Sổ tay Nhân sự',
    subtitle: 'Theo dõi chỉ số nhân sự, cảnh báo hạn giấy tờ và lịch nhắc việc HR',
    href: '/',
    icon: LayoutDashboard,
    summary:
      'Giúp nhân sự nắm bắt tức thời tổng quân số, biến động tiếp nhận/nghỉ việc trong tháng và các cảnh báo quan trọng cần xử lý.',
    steps: [
      {
        title: 'Theo dõi thống kê & cảnh báo tại Trang Tổng quan',
        detail:
          'Màn hình Tổng quan hiển thị tổng số nhân sự đang làm việc, nhân sự mới trong tháng, danh sách Hợp đồng sắp hết hạn (trong 30 ngày), Bằng lái xe (GPLX) / CCCD sắp hết hạn và mặt hàng đồng phục chạm mức tồn kho tối thiểu.',
      },
      {
        title: 'Chuyển đổi Công ty đang làm việc (nếu được phân quyền nhiều đơn vị)',
        detail:
          'Tại thanh tiêu đề phía trên bên phải, chọn Công ty cần thao tác. Toàn bộ số liệu nhân viên, hợp đồng, kho đồng phục sẽ tự động đồng bộ theo đơn vị đang chọn.',
      },
      {
        title: 'Quản lý công việc tại Sổ tay Nhân sự',
        detail:
          'Truy cập mục "Sổ tay nhân sự" để ghi chú các đầu việc cần làm (nhắc ký hợp đồng, thu hồi đồng phục, chốt sổ BHXH...), đặt hạn hoàn thành và đánh dấu hoàn tất.',
      },
    ],
    notes: [
      'Nhấp trực tiếp vào từng thẻ cảnh báo trên trang Tổng quan để chuyển nhanh đến hồ sơ nhân viên hoặc hợp đồng cần xử lý.',
    ],
  },
  {
    id: 'employees-onboarding',
    audience: 'BRANCH_HR',
    title: '2. Tiếp nhận & Quản lý Hồ sơ Nhân viên',
    subtitle: 'Quy tắc mã nhân viên tự động (Mã A / Mã B), hồ sơ Lái xe & Văn phòng',
    href: '/employees',
    icon: Users,
    summary:
      'Quản lý tập trung toàn bộ sơ yếu lý lịch, CCCD, Giấy phép lái xe (GPLX), trình độ học vấn và 7 tab thông tin chi tiết của từng nhân sự.',
    steps: [
      {
        title: 'Bấm "+ Tiếp nhận Nhân viên mới" và chọn Chi nhánh & Khối nhân sự',
        detail:
          'Hệ thống tự động sinh Mã nhân viên theo chuẩn mới dựa trên Chi nhánh và Khối nhân sự: Khối Văn phòng mang mã <Mã CN>A0001 (VD: RGA0001, BLA0001, AGA0001...); Khối Lái xe mang mã <Mã CN>B0001 (VD: RGB0001, BLB0001, AGB0001...). Số thứ tự 4 chữ số tự động tăng dần theo tổng số lượng nhân viên của từng khối tại chi nhánh.',
      },
      {
        title: 'Nhập thông tin Cá nhân, CCCD & Giấy phép Lái xe (GPLX)',
        detail:
          'Đối với Khối Lái xe (Tài xế), hệ thống bắt buộc nhập đầy đủ thông tin Căn cước công dân (Số CCCD, Ngày cấp, Nơi cấp, Ngày hết hạn) và Giấy phép Lái xe (Số GPLX, Hạng bằng, Ngày cấp, Ngày hết hạn) để phục vụ cảnh báo hạn bằng lái.',
      },
      {
        title: 'Quy tắc ghi nhận "Ngày vào làm chính thức"',
        detail:
          'Khi mới tiếp nhận hồ sơ (chưa ký hợp đồng), hệ thống hiển thị "Ngày nhập lên app (Chưa có HĐ)". Ngay khi nhân viên được tạo Hợp đồng đầu tiên, "Ngày vào làm chính thức" sẽ tự động cập nhật theo ngày bắt đầu hiệu lực của hợp đồng đầu tiên đó.',
      },
      {
        title: 'Tra cứu & Cập nhật 7 Tab Hồ sơ chi tiết nhân viên',
        detail:
          'Nhấp đúp vào dòng nhân viên (hoặc bấm nút "Chi tiết") để mở hồ sơ chi tiết gồm 7 tab: (1) Thông tin Cá nhân & CCCD, (2) Hợp đồng lao động, (3) Tài liệu đính kèm, (4) Đồng phục đã nhận, (5) Bảo hiểm xã hội, (6) Quá trình công tác, (7) Lịch sử thao tác.',
      },
    ],
    notes: [
      'Mã nhân viên được cấp tự động để đảm bảo tính duy nhất toàn hệ thống và không bị trùng lặp giữa các khối.',
    ],
  },
  {
    id: 'contracts-management',
    audience: 'BRANCH_HR',
    title: '3. Hợp đồng Lao động & Xuất Bản in Word / PDF',
    subtitle: 'Tạo hợp đồng, tự động trộn mẫu .DOCX và xuất file .PDF chuẩn định dạng',
    href: '/contracts',
    icon: FileSignature,
    summary:
      'Tạo hợp đồng thử việc, hợp đồng lao động, hợp đồng hợp tác kinh doanh và xuất ngay file Word (.DOCX) hoặc PDF để trình ký.',
    steps: [
      {
        title: 'Tạo Hợp đồng mới cho nhân viên',
        detail:
          'Có thể tạo trực tiếp tại tab "Hợp đồng lao động" trong Hồ sơ nhân viên hoặc tại phân hệ "Hợp đồng & phụ lục". Chọn Loại hợp đồng, Ngày ký, Ngày bắt đầu, Ngày kết thúc, Lương cơ bản và Phụ cấp (Số hợp đồng được gợi ý tự động).',
      },
      {
        title: 'Tự động cập nhật trạng thái & Quá trình công tác',
        detail:
          'Khi hợp đồng mới được tạo, các hợp đồng đang hiệu lực trước đó của nhân viên sẽ tự động chuyển sang trạng thái hết hiệu lực, đồng thời giai đoạn hợp đồng mới được thêm tự động vào tab "Quá trình công tác".',
      },
      {
        title: 'Xem trước, Tải file Word (.DOCX) hoặc Xuất PDF (.PDF)',
        detail:
          'Bấm biểu tượng Xem trước, Tải DOCX hoặc Xuất PDF trên dòng hợp đồng. Hệ thống tự động điền toàn bộ thông tin nhân viên, chức vụ, mức lương và người đại diện chi nhánh vào mẫu hợp đồng chuẩn.',
      },
    ],
    notes: [
      'Nhân viên đang ở trạng thái "Đang xác nhận công nợ" hoặc "Đã nghỉ việc" sẽ được hệ thống khóa không cho tạo hợp đồng mới nhằm tránh sai sót nghiệp vụ.',
    ],
  },
  {
    id: 'transfer-work-process',
    audience: 'BRANCH_HR',
    title: '4. Điều chuyển / Bổ nhiệm & Quá trình Công tác',
    subtitle: 'Ra quyết định điều chuyển phòng ban, bổ nhiệm vị trí mới và lưu vết công tác',
    href: '/employees',
    icon: ArrowRightLeft,
    summary:
      'Quản lý lịch sử luân chuyển phòng ban, thay đổi chức danh và theo dõi xuyên suốt quá trình công tác của nhân viên theo từng mốc hợp đồng.',
    steps: [
      {
        title: 'Tạo Quyết định Điều chuyển / Bổ nhiệm',
        detail:
          'Mở Hồ sơ chi tiết nhân viên -> Bấm nút "Quyết định Điều chuyển / Bổ nhiệm" ở góc trên bên phải. Chọn Loại quyết định (Điều chuyển hoặc Bổ nhiệm), Ngày hiệu lực, Phòng ban mới, Vị trí chức vụ mới và Ghi chú.',
      },
      {
        title: 'Tự động tất toán thời hạn hợp đồng cũ khi điều chuyển',
        detail:
          'Khi xác nhận điều chuyển, hợp đồng đang hiệu lực ở vị trí cũ sẽ tự động kết thúc vào đúng Ngày hiệu lực điều chuyển và nhân viên chuyển sang trạng thái "Chờ ký hợp đồng" tại vị trí mới.',
      },
      {
        title: 'Xem tab "Quá trình công tác"',
        detail:
          'Mở tab "Quá trình công tác" trong hồ sơ nhân viên để xem bảng tổng hợp theo mốc thời gian: Từ ngày – Đến ngày, Vị trí / Chức vụ, Phòng ban, Loại hợp đồng ký kết (kèm Số HĐ) và Trạng thái từng giai đoạn.',
      },
    ],
  },
  {
    id: 'debt-offboarding',
    audience: 'BRANCH_HR',
    title: '5. Xác nhận Công nợ & Giải quyết Nghỉ việc / Sa thải',
    subtitle: 'Quy trình 3 bước kiểm soát công nợ chặt chẽ và xuất Quyết định Nghỉ việc / Sa thải',
    href: '/resigned-employees',
    icon: UserMinus,
    summary:
      'Đảm bảo mọi nhân viên trước khi nghỉ việc hoặc sa thải đều được kiểm tra tài sản, đồng phục, công nợ và đính kèm biên bản xác nhận đầy đủ.',
    steps: [
      {
        title: 'Bước 1: Bắt đầu Xác nhận Công nợ',
        detail:
          'Tại Hồ sơ nhân viên -> Bấm nút "Xác nhận Công nợ & Nghỉ việc" -> Bấm "Bắt đầu Xác nhận Công nợ". Trạng thái nhân viên trên danh sách Hồ sơ nhân viên sẽ chuyển ngay sang "Đang xác nhận công nợ".',
      },
      {
        title: 'Bước 2: Đính kèm biên bản & Hoàn thành Xác nhận Công nợ',
        detail:
          'Sau khi các bộ phận đối chiếu xong công nợ, tải tệp Biên bản xác nhận công nợ lên ở Bước 2 và bấm "Hoàn thành Xác nhận Công nợ". Tệp này được lưu tự động vào mục Tài liệu đính kèm của nhân viên.',
      },
      {
        title: 'Bước 3: Xác nhận Nghỉ việc hoặc Sa thải',
        detail:
          'Chọn hình thức "Nghỉ việc (Theo đơn)" hoặc "Sa thải (Kỷ luật)", chọn Ngày nghỉ chính thức và nhập Lý do -> Hoàn tất. Hồ sơ sẽ tự động chuyển sang phân hệ "Nhân viên đã nghỉ việc".',
      },
      {
        title: 'Xuất Quyết định Nghỉ việc / Quyết định Sa thải (.DOCX / .PDF)',
        detail:
          'Truy cập mục "Nhân viên đã nghỉ việc" -> Bấm "Xuất QĐ Nghỉ việc" hoặc "Xuất QĐ Sa thải". Tại đây bạn có thể chỉnh sửa Số quyết định, Ngày ký, Căn cứ hợp đồng, xem trước trực quan và bấm tải về file .PDF, .DOCX hoặc In trực tiếp khổ A4.',
      },
    ],
  },
  {
    id: 'uniform-warehouse',
    audience: 'BRANCH_HR',
    title: '6. Quản lý Kho Đồng phục & Điều chuyển Kho',
    subtitle: 'Nhập kho, cấp phát nhân viên, cảnh báo tồn thấp và chuyển kho giữa các chi nhánh',
    href: '/uniforms',
    icon: Shirt,
    summary:
      'Theo dõi tồn kho đồng phục theo từng mặt hàng và kích cỡ (Size), quản lý cấp phát/thu hồi và luân chuyển đồng phục giữa các chi nhánh.',
    steps: [
      {
        title: 'Nhập kho đồng phục mới hoặc Nhập thêm số lượng',
        detail:
          'Bấm "+ Nhập Kho Đồng Phục Mới" ở góc trên bên phải (hoặc nút "+ Nhập thêm" trên từng thẻ đồng phục), chọn Tên đồng phục, Size, Số lượng nhập, Định mức cảnh báo tồn thấp và đính kèm chứng từ nhập kho (nếu có).',
      },
      {
        title: 'Cấp phát đồng phục cho nhân viên',
        detail:
          'Bấm nút "Cấp phát" trên mặt hàng đồng phục, chọn Nhân viên nhận, Kích cỡ (Size), Số lượng và Ngày cấp. Tồn kho chi nhánh sẽ tự động trừ và lịch sử cấp phát hiển thị ngay trong Hồ sơ của nhân viên đó.',
      },
      {
        title: 'Tạo Phiếu Điều chuyển Kho sang Chi nhánh / Công ty khác',
        detail:
          'Bấm nút "Tạo Phiếu Điều Chuyển" trên thanh tiêu đề Kho đồng phục. Mục "Nơi gửi (Kho xuất)" được cố định mặc định theo Công ty & Chi nhánh của bạn; mục "Nơi nhận (Kho đích)" cho phép chọn tất cả Công ty và Chi nhánh khác trong tập đoàn.',
      },
      {
        title: 'Lọc lịch sử Từ ngày – Đến ngày & Xuất báo cáo Excel',
        detail:
          'Sử dụng bộ lọc "Từ ngày – Đến ngày" trên thanh công cụ và bấm "Xuất Excel" để tải bảng tổng hợp tồn kho và nhật ký Nhập / Xuất / Cấp phát.',
      },
    ],
  },
  {
    id: 'social-insurance',
    audience: 'BRANCH_HR',
    title: '7. Quản lý Bảo hiểm Xã hội (BHXH)',
    subtitle: 'Khai báo mã số BHXH, điều chỉnh mức đóng và xác nhận ngừng bảo hiểm',
    href: '/social-insurance',
    icon: ShieldCheck,
    summary:
      'Quản lý danh sách nhân sự tham gia BHXH, theo dõi lịch sử tăng/giảm/điều chỉnh mức lương đóng và xác nhận chốt sổ khi nghỉ việc.',
    steps: [
      {
        title: 'Khai báo Sổ BHXH mới cho nhân viên',
        detail:
          'Tại phân hệ "Bảo hiểm xã hội", bấm "+ Khai báo BHXH mới", chọn nhân viên, nhập Mã số BHXH, Ngày bắt đầu tham gia và Mức lương đóng BHXH.',
      },
      {
        title: 'Ghi nhận biến động lương đóng BHXH',
        detail:
          'Khi nhân viên thay đổi mức lương đóng bảo hiểm, bấm "+ Biến động BHXH" để lưu lịch sử điều chỉnh theo từng mốc thời gian.',
      },
      {
        title: 'Xác nhận Ngừng tham gia BHXH ngay tại Hồ sơ nhân viên',
        detail:
          'Khi nhân viên nghỉ việc hoặc báo giảm, bạn có thể bấm nút "Xác nhận ngừng BHXH" trực tiếp ngay trong tab "Bảo hiểm xã hội" của Hồ sơ nhân viên (hoặc tại danh sách Bảo hiểm xã hội) để chuyển trạng thái sang "Đã ngừng tham gia".',
      },
    ],
  },
  {
    id: 'branches-documents-forms',
    audience: 'BRANCH_HR',
    title: '8. Quản lý Chi nhánh, Văn bản Ban hành & Biểu mẫu',
    subtitle: 'Cập nhật người đại diện ký hợp đồng, tra cứu văn bản nội bộ và kho biểu mẫu',
    href: '/branches',
    icon: Building2,
    summary:
      'Cập nhật thông tin liên hệ, người đại diện/ủy quyền ký hợp đồng của chi nhánh và tải các văn bản, biểu mẫu nhân sự chuẩn.',
    steps: [
      {
        title: 'Cập nhật Người ký hợp đồng & Thông tin liên hệ Chi nhánh',
        detail:
          'Tại mục "Quản lý Chi nhánh", bấm "Sửa" trên dòng chi nhánh để cập nhật Số điện thoại, Email, Địa chỉ và Họ tên/Chức vụ Người đại diện hoặc Người được ủy quyền ký hợp đồng. (Lưu ý: Mã chi nhánh và Tên chi nhánh được khóa cố định đối với tài khoản chi nhánh).',
      },
      {
        title: 'Văn bản ban hành & Quản lý Biểu mẫu',
        detail:
          'Truy cập "Văn bản ban hành" để xem và tải các quyết định, thông báo nội bộ mới nhất; truy cập "Quản lý Biểu mẫu" để tải các mẫu đơn xin nghỉ phép, biên bản bàn giao, mẫu cam kết chuẩn của Tập đoàn.',
      },
    ],
  },
  {
    id: 'admin-companies-branches-users',
    audience: 'SYSTEM_ADMIN',
    title: '9. [Quản trị] Quản lý Công ty, Chi nhánh & Phân quyền Tài khoản',
    subtitle: 'Thiết lập cấu trúc pháp nhân tập đoàn, mã tiền tố chi nhánh và tài khoản User con',
    href: '/users',
    icon: UserCog,
    summary:
      'Dành riêng cho Quản trị hệ thống (System Admin) để khởi tạo công ty thành viên, chi nhánh và cấp quyền truy cập chi tiết cho từng nhân sự.',
    steps: [
      {
        title: 'Quản lý Công ty & Chi nhánh toàn tập đoàn',
        detail:
          'System Admin có toàn quyền thêm mới, chỉnh sửa Mã công ty, Mã tiền tố chi nhánh (RG, PQ, BL, AG, VL, CM, ST, CT, HG...) và Tên chi nhánh tại mục "Quản lý Công ty" và "Quản lý Chi nhánh".',
      },
      {
        title: 'Cấp tài khoản User con & Giới hạn phạm vi Chi nhánh',
        detail:
          'Tại mục "Quản lý Tài khoản", bấm "+ Thêm Tài khoản mới", gán Công ty làm việc, chọn Vai trò (HR, Quản lý, Kế toán...) và chọn cụ thể các Chi nhánh mà tài khoản đó được phép quản lý.',
      },
      {
        title: 'Quản lý Danh mục Hệ thống',
        detail:
          'Tại mục "Quản lý Danh mục", khai báo danh sách Phòng ban, Chức vụ vị trí, Loại hợp đồng dùng chung cho toàn tập đoàn hoặc riêng từng công ty.',
      },
    ],
  },
  {
    id: 'admin-templates-variables-audit',
    audience: 'SYSTEM_ADMIN',
    title: '10. [Quản trị] Mẫu Hợp đồng Word (.DOCX), Biến trộn & Nhật ký Audit',
    subtitle: 'Tải lên mẫu hợp đồng đa công ty, tra cứu từ điển biến và giám sát lịch sử hệ thống',
    href: '/contract-templates',
    icon: FileCheck,
    summary:
      'Chuẩn hóa mẫu hợp đồng lao động, mẫu quyết định nghỉ việc/sa thải bằng file Word (.docx) và kiểm soát mọi thao tác trên hệ thống.',
    steps: [
      {
        title: 'Khai báo Mẫu Hợp đồng & Mẫu Quyết định (.DOCX)',
        detail:
          'Tại "Khai báo Mẫu hợp đồng", tải lên file Word (.docx) có gắn các thẻ biến {tenBien}, chọn Loại văn bản áp dụng (Hợp đồng thử việc, HĐ lao động, Quyết định Nghỉ việc, Quyết định Sa thải) và chọn áp dụng cho Tất cả công ty hoặc từng Công ty cụ thể.',
      },
      {
        title: 'Tra cứu Danh sách Biến Hợp đồng & Công thức tự động',
        detail:
          'Tại "Danh sách biến hợp đồng", tra cứu và sao chép nhanh các biến như {employeeName}, {employeeCode}, {cccdNumber}, {baseSalary}, hoặc dùng biểu thức tính toán trực tiếp như {1,07 * baseSalary}, chuyển số thành chữ {baseSalary | chu}, viết hoa {employeeName | upper}.',
      },
      {
        title: 'Giám sát Điều chuyển Kho & Nhật ký Hệ thống (Audit Logs)',
        detail:
          'Truy cập "Điều chuyển Kho" để duyệt/giám sát luân chuyển vật tư toàn tập đoàn và "Nhật ký Hệ thống" để tra cứu lịch sử thao tác chi tiết theo người dùng, phân hệ và thời gian thực.',
      },
    ],
  },
];

const FAQ_ITEMS = [
  {
    q: 'Tại sao khi mới thêm nhân viên, ngày vào làm lại hiển thị "Ngày nhập lên app (Chưa có HĐ)"?',
    a: 'Theo quy chuẩn nhân sự của Tập đoàn, ngày vào làm chính thức được tính từ ngày bắt đầu hiệu lực của hợp đồng đầu tiên. Ngay sau khi bạn tạo hợp đồng đầu tiên cho nhân viên, hệ thống sẽ tự động lấy ngày bắt đầu hợp đồng đó làm "Ngày vào làm chính thức".',
  },
  {
    q: 'Quy tắc sinh Mã nhân viên tự động hoạt động như thế nào?',
    a: 'Hệ thống tự động ghép <Mã Chi nhánh> + A (đối với Khối Văn phòng, ví dụ: RGA0001, BLA0001, AGA0001) hoặc <Mã Chi nhánh> + B (đối với Khối Lái xe, ví dụ: RGB0001, BLB0001, AGB0001), theo sau là 4 chữ số tăng dần theo tổng số lượng nhân sự của khối đó tại chi nhánh.',
  },
  {
    q: 'Vì sao tôi không tạo được hợp đồng mới cho một nhân viên?',
    a: 'Hãy kiểm tra trạng thái của nhân viên đó. Nếu nhân viên đang ở trạng thái "Đang xác nhận công nợ", "Hoàn thành xác nhận công nợ" hoặc "Đã nghỉ việc / Đã sa thải", hệ thống sẽ khóa chức năng tạo hợp đồng mới. Nếu nhân viên không còn nghỉ việc nữa, hãy vào mục Xác nhận công nợ và bấm "Hủy xác nhận công nợ".',
  },
  {
    q: 'Làm thế nào để điều chuyển đồng phục từ chi nhánh của tôi sang công ty/chi nhánh khác?',
    a: 'Vào mục "Kho đồng phục" -> Bấm nút "Tạo Phiếu Điều Chuyển" ở góc trên bên phải. Nơi gửi sẽ mặc định là Công ty và Chi nhánh của bạn; tại mục Nơi nhận, bạn có thể chọn bất kỳ Công ty và Chi nhánh nào trong toàn hệ thống.',
  },
  {
    q: 'Tôi có thể xác nhận ngừng BHXH ngay trong Hồ sơ nhân viên không?',
    a: 'Có. Bạn chỉ cần mở Hồ sơ chi tiết của nhân viên -> chọn tab "Bảo hiểm xã hội" -> bấm nút "Xác nhận ngừng BHXH" màu đỏ ở góc phải để chốt ngừng tham gia bảo hiểm ngay lập tức.',
  },
];

export default function UserGuidePage() {
  const [search, setSearch] = useState('');
  const [activeFilter, setActiveFilter] = useState<'ALL' | 'BRANCH_HR' | 'SYSTEM_ADMIN' | 'FAQ'>('ALL');

  const filteredSections = useMemo(() => {
    const q = search.trim().toLowerCase();
    return GUIDE_SECTIONS.filter((sec) => {
      if (activeFilter === 'BRANCH_HR' && sec.audience !== 'BRANCH_HR') return false;
      if (activeFilter === 'SYSTEM_ADMIN' && sec.audience !== 'SYSTEM_ADMIN') return false;
      if (!q) return true;
      return (
        sec.title.toLowerCase().includes(q) ||
        sec.subtitle.toLowerCase().includes(q) ||
        sec.summary.toLowerCase().includes(q) ||
        sec.steps.some(
          (st) => st.title.toLowerCase().includes(q) || st.detail.toLowerCase().includes(q)
        )
      );
    });
  }, [search, activeFilter]);

  const filteredFaqs = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return FAQ_ITEMS;
    return FAQ_ITEMS.filter(
      (item) => item.q.toLowerCase().includes(q) || item.a.toLowerCase().includes(q)
    );
  }, [search]);

  return (
    <div className="space-y-6 pb-10">
      {/* Header Banner */}
      <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#F1F8E9] border border-[#C5E1A5] text-[#2E7D32] text-xs font-bold">
              <Sparkles className="w-3.5 h-3.5" />
              Cẩm nang Nghiệp vụ & Hướng dẫn Sử dụng Hệ thống
            </div>
            <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2.5">
              <HelpCircle className="w-7 h-7 text-[#689f38] shrink-0" />
              Giới thiệu & Hướng dẫn Sử dụng Phần mềm Quản trị Nhân sự
            </h1>
            <p className="text-sm text-slate-600 max-w-4xl leading-relaxed">
              Hệ thống Quản trị Hồ sơ Lái xe, Nhân sự Văn phòng, Hợp đồng Lao động, Kho Đồng phục & Bảo hiểm Xã hội tập trung của{' '}
              <strong className="text-slate-800">Tập đoàn Nam Thắng (Nam Thắng Group)</strong>. Tài liệu này hướng dẫn chi tiết từng bước thao tác cho cả Nhân sự Chi nhánh và Quản trị viên Hệ thống.
            </p>
          </div>

          <div className="flex items-center gap-2.5 shrink-0 print:hidden">
            <button
              type="button"
              onClick={() => window.print()}
              className="px-4 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-semibold text-xs flex items-center gap-2 shadow-2xs transition cursor-pointer"
            >
              <Printer className="w-4 h-4 text-slate-500" />
              In / Xuất PDF Hướng dẫn
            </button>
          </div>
        </div>

        {/* Overview Cards */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mt-6 pt-5 border-t border-slate-100">
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/80">
            <div className="text-xs font-bold uppercase tracking-wider text-[#2E7D32] mb-1">
              1. Chuẩn hóa Hồ sơ & Mã Nhân viên
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              Tự động cấp mã nhân viên theo chi nhánh & khối: Khối Văn phòng (<code className="font-mono font-bold text-slate-800">RGA0001</code>, <code className="font-mono font-bold text-slate-800">BLA0001</code>...) và Khối Lái xe (<code className="font-mono font-bold text-slate-800">RGB0001</code>, <code className="font-mono font-bold text-slate-800">BLB0001</code>...), đồng bộ xuyên suốt với Hợp đồng, BHXH và Quá trình công tác.
            </p>
          </div>

          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/80">
            <div className="text-xs font-bold uppercase tracking-wider text-[#2E7D32] mb-1">
              2. Tự động hóa Hợp đồng & Quyết định
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              Trộn dữ liệu nhân sự tự động vào mẫu Word (<code className="font-mono font-bold text-slate-800">.DOCX</code>) và xuất trực tiếp file <code className="font-mono font-bold text-slate-800">.PDF</code> cho Hợp đồng lao động, Quyết định Nghỉ việc và Quyết định Kỷ luật Sa thải.
            </p>
          </div>

          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/80">
            <div className="text-xs font-bold uppercase tracking-wider text-[#2E7D32] mb-1">
              3. Phân quyền Chi nhánh & Kiểm soát Công nợ
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              Tài khoản nhân sự chi nhánh quản lý đúng phạm vi đơn vị mình, hỗ trợ tạo phiếu điều chuyển đồng phục liên công ty/chi nhánh và bắt buộc xác nhận công nợ trước khi giải quyết nghỉ việc.
            </p>
          </div>
        </div>
      </div>

      {/* Filter & Search Bar */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3 print:hidden">
        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { key: 'ALL', label: `Tất cả hướng dẫn (${GUIDE_SECTIONS.length})` },
            {
              key: 'BRANCH_HR',
              label: `Nhân sự Chi nhánh (${GUIDE_SECTIONS.filter((s) => s.audience === 'BRANCH_HR').length})`,
            },
            {
              key: 'SYSTEM_ADMIN',
              label: `Quản trị Hệ thống (${GUIDE_SECTIONS.filter((s) => s.audience === 'SYSTEM_ADMIN').length})`,
            },
            { key: 'FAQ', label: `Câu hỏi thường gặp (${FAQ_ITEMS.length})` },
          ].map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setActiveFilter(tab.key as any)}
              className={`px-3.5 py-2 rounded-lg text-xs font-bold transition cursor-pointer ${
                activeFilter === tab.key
                  ? 'bg-[#2E7D32] text-white shadow-2xs'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <SearchBar
          value={search}
          onSearch={setSearch}
          size="sm"
          placeholder="Tìm nhanh nghiệp vụ (VD: mã nhân viên, công nợ, PDF...)"
          className="w-full md:w-96"
        />
      </div>

      {/* Main Guide Sections */}
      {activeFilter !== 'FAQ' && (
        <div className="space-y-4">
          {filteredSections.map((sec) => {
            const Icon = sec.icon;
            return (
              <div
                key={sec.id}
                className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs space-y-4 break-inside-avoid"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3.5">
                  <div className="flex items-start gap-3">
                    <div className="w-10 h-10 rounded-xl bg-[#F1F8E9] border border-[#C5E1A5] flex items-center justify-center text-[#2E7D32] shrink-0 mt-0.5">
                      <Icon className="w-5 h-5" />
                    </div>
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="text-base font-bold text-slate-900">{sec.title}</h2>
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                            sec.audience === 'SYSTEM_ADMIN'
                              ? 'bg-slate-100 text-slate-700 border-slate-300'
                              : 'bg-[#F1F8E9] text-[#2E7D32] border-[#C5E1A5]'
                          }`}
                        >
                          {sec.audience === 'SYSTEM_ADMIN'
                            ? 'Quản trị Hệ thống (System Admin)'
                            : 'Nhân sự Chi nhánh & Admin'}
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 mt-0.5">{sec.subtitle}</p>
                    </div>
                  </div>

                  <Link
                    href={sec.href}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#F1F8E9] hover:bg-[#DCEDC8] text-[#2E7D32] border border-[#C5E1A5] text-xs font-bold transition shrink-0 w-fit print:hidden"
                  >
                    <span>Mở phân hệ này</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </Link>
                </div>

                <p className="text-xs text-slate-600 bg-slate-50 px-3.5 py-2.5 rounded-lg border border-slate-200/70 leading-relaxed">
                  {sec.summary}
                </p>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {sec.steps.map((step, idx) => (
                    <div
                      key={idx}
                      className="p-3.5 rounded-xl border border-slate-200/90 bg-white hover:border-[#8BC34A] transition space-y-1"
                    >
                      <div className="flex items-center gap-2 text-xs font-bold text-slate-900">
                        <span className="w-5 h-5 rounded-full bg-[#2E7D32] text-white text-[11px] flex items-center justify-center shrink-0">
                          {idx + 1}
                        </span>
                        <span>{step.title}</span>
                      </div>
                      <p className="text-xs text-slate-600 leading-relaxed pl-7">{step.detail}</p>
                    </div>
                  ))}
                </div>

                {sec.notes && sec.notes.length > 0 && (
                  <div className="rounded-lg bg-[#F1F8E9]/70 border border-[#C5E1A5] px-3.5 py-2.5 flex items-start gap-2 text-xs text-[#2E7D32]">
                    <Info className="w-4 h-4 shrink-0 mt-0.5" />
                    <div className="space-y-1">
                      {sec.notes.map((n, i) => (
                        <p key={i} className="font-medium leading-relaxed">
                          {n}
                        </p>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* FAQ Section */}
      {(activeFilter === 'ALL' || activeFilter === 'FAQ') && (
        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs space-y-4">
          <div className="border-b border-slate-100 pb-3">
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <CheckCircle2 className="w-5 h-5 text-[#689f38]" />
              Câu hỏi Thường gặp (FAQ) trong Quá trình Vận hành
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Giải đáp nhanh các tình huống nghiệp vụ thường gặp của nhân sự chi nhánh.
            </p>
          </div>

          <div className="divide-y divide-slate-100">
            {filteredFaqs.map((faq, index) => (
              <div key={index} className="py-3.5 first:pt-0 last:pb-0 space-y-1">
                <div className="text-xs font-bold text-slate-900 flex items-start gap-2">
                  <ChevronRight className="w-4 h-4 text-[#689f38] shrink-0 mt-0.5" />
                  <span>{faq.q}</span>
                </div>
                <p className="text-xs text-slate-600 leading-relaxed pl-6">{faq.a}</p>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

