'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { cachedFetchJson, peekClientCache } from '@/lib/client-cache';
import {
  HelpCircle,
  Download,
  FileText,
  BookOpen,
  Users,
  UserPlus,
  FileSignature,
  Shirt,
  ShieldCheck,
  Building2,
  UserMinus,
  LayoutDashboard,
  FolderDown,
  ExternalLink,
  ChevronRight,
  ChevronDown,
  ChevronLeft,
  Lightbulb,
  Compass,
  ZoomIn,
  X,
  Search,
  MessageCircleQuestion,
} from 'lucide-react';

interface TaskSlide {
  label: string;
  image: string;
  caption: string;
}

interface TaskStep {
  badge: string;
  text: string;
}

interface GuideTask {
  id: string;
  title: string;
  goal: string;
  href: string;
  quickTag?: string;
  marketingVisible?: boolean;
  slides: TaskSlide[];
  steps: TaskStep[];
  tip?: string;
}

interface GuideGroup {
  id: string;
  menuLabel: string;
  icon: React.ElementType;
  marketingVisible?: boolean;
  tasks: GuideTask[];
}

const GUIDE_GROUPS: GuideGroup[] = [
  {
    id: 'grp-start',
    menuLabel: '0. Đăng nhập & Thanh công cụ',
    icon: Compass,
    marketingVisible: true,
    tasks: [
      {
        id: 'task-login',
        title: 'Đăng nhập & Duyệt máy tính lần đầu',
        goal: 'Đăng nhập vào hệ thống và gửi mã NT-xxxx duyệt máy cố định ở lần đầu tiên.',
        href: '/',
        marketingVisible: true,
        slides: [
          {
            label: 'Màn hình Đăng nhập',
            image: '01_login.jpg',
            caption: 'Điền tài khoản ở ô (1), mật khẩu ở ô (2) rồi bấm nút xanh (3) Đăng nhập hệ thống.',
          },
        ],
        steps: [
          { badge: '1', text: 'Nhập Tên tài khoản được cấp (dùng trình duyệt thường, không mở tab Ẩn danh).' },
          { badge: '2', text: 'Nhập Mật khẩu cá nhân của bạn.' },
          { badge: '3', text: 'Bấm "Đăng nhập hệ thống". Lần đầu trên máy mới: bấm "Sao chép thông tin gửi Zalo Admin" để duyệt 1 lần duy nhất.' },
        ],
        tip: 'Máy tính sau khi được duyệt cố định sẽ được ghi nhớ lâu dài, những lần sau bạn vào thẳng không cần chờ duyệt lại.',
      },
      {
        id: 'task-topbar',
        title: '3 nút góc trên phải: Chọn Chi nhánh, Chuông đỏ & Đổi MK',
        goal: 'Chuyển đơn vị làm việc, xem thông báo ứng viên/giấy tờ hết hạn và tự đổi mật khẩu.',
        href: '/',
        marketingVisible: true,
        slides: [
          {
            label: '3 nút Thanh công cụ trên cùng',
            image: '02_tong_quan.jpg',
            caption: 'Nhìn góc trên bên phải: (1) Chọn Công ty/Chi nhánh, (2) Chuông thông báo đỏ, (3) Đổi mật khẩu.',
          },
        ],
        steps: [
          { badge: '1', text: 'Ô Đơn vị: Bấm để chọn Công ty hoặc Chi nhánh cần thao tác (mọi danh sách tự lọc theo).' },
          { badge: '2', text: 'Chuông thông báo (🔔): Bấm xem ngay khi có Ứng viên mới từ Marketing, việc hẹn Sổ tay hoặc HĐ/GPLX sắp hết hạn.' },
          { badge: '3', text: 'Nút "Đổi mật khẩu": Đổi mật khẩu đăng nhập riêng của bạn bất cứ lúc nào.' },
        ],
      },
    ],
  },
  {
    id: 'grp-dashboard',
    menuLabel: '1. Tổng quan',
    icon: LayoutDashboard,
    tasks: [
      {
        id: 'task-dashboard-check',
        title: 'Xem quân số & Kiểm tra cảnh báo hết hạn HĐ / GPLX',
        goal: 'Nắm nhanh tổng nhân sự đang làm việc và xử lý sớm hợp đồng, bằng lái sắp hết hạn.',
        href: '/',
        slides: [
          {
            label: 'Màn hình Tổng quan',
            image: '02_tong_quan.jpg',
            caption: 'Thống kê tự động quân số đang làm việc, ra/vào trong tháng, HĐ sắp hết hạn và tồn kho đồng phục.',
          },
        ],
        steps: [
          { badge: '1', text: 'Chọn đúng Tháng/Năm hoặc Chi nhánh muốn xem số liệu tổng hợp.' },
          { badge: '2', text: 'Nhìn các thẻ "HĐ SẮP HẾT HẠN" và "GPLX & BHXH": nếu lớn hơn 0, bấm thẳng vào thẻ để xem người cần gia hạn.' },
          { badge: '3', text: 'Bấm nút xanh "Xuất Excel" nếu cần tải bảng báo cáo tổng hợp tháng về máy.' },
        ],
        tip: 'Mọi con số trên trang Tổng quan đều tự động tính từ Hồ sơ nhân viên, Hợp đồng và Kho đồng phục — bạn không cần nhập tay.',
      },
    ],
  },
  {
    id: 'grp-notebook',
    menuLabel: '2. Sổ tay nhân sự',
    icon: BookOpen,
    tasks: [
      {
        id: 'task-notebook-add',
        title: 'Tạo lịch nhắc việc tự báo Chuông',
        goal: 'Ghi chú ngày hẹn ký hợp đồng, thu đồng phục, nhắc bằng lái... để đến ngày tự báo đỏ.',
        href: '/hr-notebook',
        slides: [
          {
            label: 'Ảnh 1: Bấm Thêm công việc',
            image: '03_so_tay_list.jpg',
            caption: 'Tại Menu Sổ tay nhân sự, bấm nút xanh (1) "+ Thêm công việc mới" góc trên phải.',
          },
          {
            label: 'Ảnh 2: Điền ngày hẹn & Lưu',
            image: '04_so_tay_modal.jpg',
            caption: 'Nhập nội dung cần làm, chọn Ngày thực hiện và Nhân viên liên quan rồi bấm Lưu.',
          },
        ],
        steps: [
          { badge: '1', text: 'Bấm nút xanh "+ Thêm công việc mới" ở góc trên bên phải.' },
          { badge: '2', text: 'Nhập Tiêu đề việc cần làm và chọn Ngày hẹn thực hiện (*).' },
          { badge: '3', text: 'Chọn Nhân viên liên quan (nếu có) -> Bấm Lưu. Đúng ngày hẹn, Chuông thông báo sẽ báo đỏ nhắc bạn!' },
        ],
        tip: 'Khi đã làm xong việc nào, bạn chỉ cần tích hoàn thành hoặc nhấp đúp vào dòng đó để dời ngày hẹn.',
      },
    ],
  },
  {
    id: 'grp-candidates',
    menuLabel: '3. Ứng cử viên',
    icon: UserPlus,
    marketingVisible: true,
    tasks: [
      {
        id: 'task-candidate-hr',
        title: 'Nhân sự gọi ứng viên & Đổi trạng thái / Tạo HS NV',
        goal: 'Liên hệ ứng viên do Marketing chuyển về, cập nhật kết quả và chuyển thành Nhân viên mới.',
        href: '/candidates',
        quickTag: 'Đổi trạng thái ứng viên',
        slides: [
          {
            label: 'Ảnh 1: Bấm Đổi trạng thái',
            image: '05_ung_cu_vien_hr.jpg',
            caption: 'Danh sách ứng viên của chi nhánh: (1) Xem tỉ lệ thành công, (2) Xuất Excel, (3) Bấm "Đổi trạng thái".',
          },
          {
            label: 'Ảnh 2: Chọn kết quả liên hệ',
            image: '06_ung_cu_vien_status_modal.jpg',
            caption: 'Chọn trạng thái mới (Đã liên hệ / Đã nộp hồ sơ / Từ chối) và ghi chú kết quả cuộc gọi.',
          },
        ],
        steps: [
          { badge: '1', text: 'Khi Chuông đỏ báo có ứng viên mới ("Chưa nộp hồ sơ"), gọi SĐT ứng viên trên dòng đó.' },
          { badge: '2', text: 'Bấm nút xanh "Đổi trạng thái" (3) -> chọn "Đã liên hệ / Hẹn nộp", "Đã nộp hồ sơ" hoặc "Từ chối" kèm ghi chú.' },
          { badge: '3', text: 'Khi ứng viên đã nộp hồ sơ: bấm nút "Tạo HS NV ↗" hiện ngay cạnh đó để mở sẵn form Tiếp nhận Nhân viên!' },
        ],
        tip: 'Hệ thống tự động tính Tỉ lệ thành công (%) = Số ứng viên Đã nộp hồ sơ / Tổng ứng viên của từng chi nhánh.',
      },
      {
        id: 'task-candidate-mkt',
        title: '[Marketing] Thêm ứng viên & Import hàng loạt từ Excel mẫu',
        goal: 'Nhập ứng viên mới hoặc tải Excel mẫu có sẵn Dropdown Đơn vị & Nguồn để Import nhanh.',
        href: '/candidates',
        marketingVisible: true,
        slides: [
          {
            label: 'Ảnh 1: Tải Excel mẫu / Import / Thêm mới',
            image: '07_ung_cu_vien_mkt.jpg',
            caption: '(1) Tải file Excel mẫu có Dropdown Đơn vị & Nguồn, (2) Import Excel hàng loạt, (3) Thêm lẻ ứng viên.',
          },
          {
            label: 'Ảnh 2: Form Thêm Ứng cử viên',
            image: '07b_ung_cu_vien_create_modal.jpg',
            caption: 'Chọn Đơn vị tiếp nhận, nhập Họ tên + SĐT và bấm chọn nhanh 1 chạm Nguồn Facebook / Tiktok Nam Thắng.',
          },
        ],
        steps: [
          { badge: '1', text: 'Nhập lẻ: Bấm "+ Thêm Ứng cử viên" (3) -> chọn Chi nhánh tiếp nhận, Họ tên, SĐT và bấm chọn Nguồn tuyển dụng.' },
          { badge: '2', text: 'Nhập hàng loạt: Bấm "Excel mẫu" (1) tải file mẫu có sẵn mũi tên Dropdown ở cả cột Đơn vị và cột Nguồn.' },
          { badge: '3', text: 'Điền danh sách vào file mẫu rồi bấm "Import Excel" (2) — Chuông thông báo sẽ tự báo cho từng chi nhánh!' },
        ],
        tip: 'Tài khoản Marketing chỉ xóa được ứng viên nhập nhầm ngay trong ngày nhập đó (qua ngày sau sẽ tự khóa nút xóa).',
      },
    ],
  },
  {
    id: 'grp-employees',
    menuLabel: '4. Hồ sơ nhân viên',
    icon: Users,
    tasks: [
      {
        id: 'task-emp-create',
        title: 'Tiếp nhận Nhân viên mới (Mã NV tự động)',
        goal: 'Thêm lái xe hoặc nhân sự văn phòng mới vào hệ thống qua 4 thẻ thông tin gọn gàng.',
        href: '/employees',
        quickTag: '+ Thêm nhân viên mới',
        slides: [
          {
            label: 'Ảnh 1: Bấm Tiếp nhận Nhân viên mới',
            image: '08_ho_so_nhan_vien_list.jpg',
            caption: 'Tại Menu Hồ sơ nhân viên: (1) Xuất danh sách ra Excel, (2) Bấm "+ Tiếp nhận Nhân viên mới".',
          },
          {
            label: 'Ảnh 2: Điền 3 thẻ bắt buộc & Lưu',
            image: '09_ho_so_nhan_vien_create_modal.jpg',
            caption: 'Điền lần lượt Thẻ (1) Công tác, Thẻ (2) Cá nhân & SĐT *, Thẻ (3) CCCD & Bằng lái -> Hoàn thành Tiếp nhận.',
          },
        ],
        steps: [
          { badge: '1', text: 'Bấm "+ Tiếp nhận Nhân viên mới" -> Ở Thẻ 1: chọn Chi nhánh & Khối (Mã NV tự sinh: A=Văn phòng, B=Lái xe) và nhập Khu vực công tác (*).' },
          { badge: '2', text: 'Sang Thẻ 2 (Cá nhân & Liên hệ): nhập Họ và tên (*) và Số điện thoại (* bắt buộc nhập).' },
          { badge: '3', text: 'Sang Thẻ 3 (CCCD & Bằng lái): nhập CCCD (*); nếu là Lái xe phải nhập thêm hạn CCCD & đủ 4 ô Bằng lái GPLX -> Bấm "✓ Hoàn thành Tiếp nhận".' },
        ],
        tip: 'Nhân viên mới tạo sẽ hiện "Chưa có HĐ" — ngay khi bạn tạo Hợp đồng đầu tiên, Ngày vào làm chính thức sẽ tự động cập nhật!',
      },
      {
        id: 'task-emp-transfer',
        title: 'Điều chuyển phòng ban / Bổ nhiệm chức vụ mới',
        goal: 'Đổi chi nhánh, phòng ban hoặc chức vụ cho nhân viên và lưu vào lịch sử Quá trình công tác.',
        href: '/employees',
        slides: [
          {
            label: 'Ảnh 1: Mở Hồ sơ chi tiết nhân viên',
            image: '10_chi_tiet_nhan_vien_7tab.jpg',
            caption: 'Nhấp đúp vào tên nhân viên trong danh sách -> Bấm nút xanh (1) "Quyết định Điều chuyển / Bổ nhiệm".',
          },
          {
            label: 'Ảnh 2: Chọn đơn vị / vị trí mới',
            image: '11_dieu_chuyen_modal.jpg',
            caption: 'Chọn Điều chuyển hoặc Bổ nhiệm, Ngày hiệu lực, Phòng ban & Chức vụ mới rồi bấm Lưu.',
          },
        ],
        steps: [
          { badge: '1', text: 'Từ danh sách Hồ sơ nhân viên, nhấp đúp chuột vào dòng nhân viên cần điều chuyển.' },
          { badge: '2', text: 'Bấm nút xanh "Quyết định Điều chuyển / Bổ nhiệm" (1) ở góc trên bên phải.' },
          { badge: '3', text: 'Chọn Ngày hiệu lực, Chi nhánh / Phòng ban / Chức vụ / Vị trí mới rồi xác nhận (tự động ghi vào Tab Quá trình công tác).' },
        ],
        tip: 'Trong nút "Chỉnh sửa / bổ sung hồ sơ" (2), mục Phòng ban & Mã NV được khóa để tránh sửa nhầm — mọi thay đổi vị trí đều làm qua nút Điều chuyển này.',
      },
      {
        id: 'task-emp-offboard',
        title: 'Xác nhận Công nợ & Giải quyết Nghỉ việc / Sa thải',
        goal: 'Kiểm soát bàn giao công nợ và chuyển trạng thái nhân sự sang Đã nghỉ việc / Sa thải.',
        href: '/employees',
        quickTag: 'Cho nhân viên nghỉ việc',
        slides: [
          {
            label: 'Ảnh 1: Bấm Xác nhận Công nợ & Nghỉ việc',
            image: '10_chi_tiet_nhan_vien_7tab.jpg',
            caption: 'Trong Hồ sơ chi tiết nhân viên, bấm nút (3) "Xác nhận Công nợ & Nghỉ việc" góc trên phải.',
          },
          {
            label: 'Ảnh 2: Quy trình 3 bước Công nợ & Nghỉ việc',
            image: '12_nghi_viec_cong_no_modal.jpg',
            caption: 'Bắt đầu xác nhận công nợ -> Đính kèm biên bản -> Chốt Nghỉ việc hoặc Sa thải.',
          },
        ],
        steps: [
          { badge: '1', text: 'Mở hồ sơ nhân viên -> Bấm nút "Xác nhận Công nợ & Nghỉ việc" (3) ở góc trên phải.' },
          { badge: '2', text: 'Bấm "Bắt đầu Xác nhận Công nợ" để chờ kiểm tra xe, đồng phục, tạm ứng (có nút Hủy nếu nhân viên xin làm lại).' },
          { badge: '3', text: 'Tải Biên bản công nợ lên (hoặc chọn diện không phát sinh công nợ) -> Chọn Nghỉ việc / Sa thải, nhập Ngày nghỉ & Lý do -> Hoàn tất!' },
        ],
        tip: 'Ngay khi chốt Đã nghỉ việc, hồ sơ tự chuyển sang Menu "Nhân viên đã nghỉ việc" và tài khoản đăng nhập của người đó (nếu có) cũng tự động khóa.',
      },
    ],
  },
  {
    id: 'grp-resigned',
    menuLabel: '5. Nhân viên đã nghỉ việc',
    icon: UserMinus,
    tasks: [
      {
        id: 'task-resigned-export',
        title: 'Tra cứu người cũ & Xuất Quyết định Nghỉ việc / Sa thải',
        goal: 'Xem lại lịch sử nhân sự đã nghỉ và tải file Word / PDF Quyết định chấm dứt hợp đồng.',
        href: '/resigned-employees',
        slides: [
          {
            label: 'Màn hình Nhân viên đã nghỉ việc',
            image: '13_nhan_vien_da_nghi_viec.jpg',
            caption: 'Tìm nhân viên đã nghỉ và bấm nút xuất Quyết định Nghỉ việc / Sa thải ở cột bên phải.',
          },
        ],
        steps: [
          { badge: '1', text: 'Gõ Tên, Mã NV hoặc Số CCCD vào ô tìm kiếm để tra cứu nhân sự đã nghỉ việc.' },
          { badge: '2', text: 'Bấm nút "Xuất QĐ Nghỉ việc" (hoặc "Xuất QĐ Sa thải") ở cột Thao tác bên phải.' },
          { badge: '3', text: 'Kiểm tra bản xem trước khổ giấy A4 -> bấm tải về file Word (.DOCX) hoặc PDF (.PDF) để trình ký.' },
        ],
      },
    ],
  },
  {
    id: 'grp-bhxh',
    menuLabel: '6. Bảo hiểm xã hội',
    icon: ShieldCheck,
    tasks: [
      {
        id: 'task-bhxh-register',
        title: 'Đăng ký Mã BHXH mới & Ghi nhận biến động lương đóng',
        goal: 'Quản lý sổ BHXH, mức đóng hiện tại và lịch sử báo tăng / giảm / chốt sổ.',
        href: '/social-insurance',
        slides: [
          {
            label: 'Ảnh 1: Danh sách Bảo hiểm xã hội',
            image: '14_bao_hiem_xa_hoi.jpg',
            caption: '(1) Ghi nhận Biến động Tăng/Giảm/Lương, (2) Bấm "+ Đăng ký Mã BHXH mới".',
          },
          {
            label: 'Ảnh 2: Cửa sổ Đăng ký Mã BHXH',
            image: '14b_bhxh_modal.jpg',
            caption: 'Chọn nhân viên, điền Mã số BHXH, Ngày tham gia và Mức lương đóng ban đầu.',
          },
        ],
        steps: [
          { badge: '1', text: 'Đăng ký mới: Bấm "+ Đăng ký Mã BHXH mới" (2) -> chọn Nhân viên, nhập Mã số BHXH, Ngày tham gia & Mức lương đóng.' },
          { badge: '2', text: 'Thay đổi mức đóng: Bấm "Biến động BHXH (Tăng/Giảm/Lương)" (1) để lưu lịch sử điều chỉnh lương đóng theo đợt.' },
          { badge: '3', text: 'Khi nghỉ việc: Bấm "Xác nhận ngừng BHXH" để chuyển sang trạng thái Đã ngừng tham gia.' },
        ],
      },
    ],
  },
  {
    id: 'grp-contracts',
    menuLabel: '7. Hợp đồng & phụ lục',
    icon: FileSignature,
    tasks: [
      {
        id: 'task-contract-create',
        title: 'Tạo Hợp đồng mới & Xuất bản in Word (.DOCX) / PDF',
        goal: 'Tạo HĐ thử việc, HĐ lao động, HĐ HTKD và tự động trộn mẫu A4 để in trình ký.',
        href: '/contracts',
        quickTag: '+ Tạo & In hợp đồng',
        slides: [
          {
            label: 'Ảnh 1: Danh sách Hợp đồng & nút Xem & Xuất',
            image: '15_hop_dong_list.jpg',
            caption: '(1) Xuất danh sách ra Excel, (2) Bấm "+ Tạo Hợp đồng mới", (3) Bấm "Xem & Xuất" để tải Word/PDF.',
          },
          {
            label: 'Ảnh 2: Cửa sổ Tạo Hợp đồng mới',
            image: '16_hop_dong_create_modal.jpg',
            caption: 'Chọn Nhân viên & Loại hợp đồng (Số HĐ tự sinh), chọn Thời hạn và nhập mức lương khởi tạo.',
          },
        ],
        steps: [
          { badge: '1', text: 'Bấm "+ Tạo Hợp đồng mới" (2) -> chọn Nhân viên ký và Loại hợp đồng (Số HĐ tự nhảy chuẩn theo công ty).' },
          { badge: '2', text: 'Chọn Ngày bắt đầu, Thời hạn (ngày kết thúc tự tính) và nhập mức Lương / Phụ cấp ban đầu -> Bấm Lưu.' },
          { badge: '3', text: 'Trên dòng hợp đồng vừa tạo, bấm "Xem & Xuất" (3) -> xem trước trang A4 -> bấm "Tải DOCX" hoặc "Tải PDF" để in ký!' },
        ],
        tip: 'Kiểm tra kỹ mức lương trước khi bấm Lưu: sau khi hợp đồng đã tạo, quyền điều chỉnh lại Lương trên hợp đồng chỉ dành cho Quản trị hệ thống.',
      },
    ],
  },
  {
    id: 'grp-forms',
    menuLabel: '8. Quản lý Biểu mẫu',
    icon: FolderDown,
    tasks: [
      {
        id: 'task-forms-download',
        title: 'Tải biểu mẫu chuẩn Công ty & Tải lên biểu mẫu mới',
        goal: 'Lấy nhanh mẫu Đơn nghỉ phép, Biên bản bàn giao, Cam kết... đúng chuẩn mới nhất.',
        href: '/form-templates',
        slides: [
          {
            label: 'Màn hình Quản lý Biểu mẫu',
            image: '17_quan_ly_bieu_mau.jpg',
            caption: 'Tìm tên mẫu cần in để tải về máy, hoặc bấm (1) "+ Tải lên Biểu mẫu mới" để lưu dùng chung.',
          },
        ],
        steps: [
          { badge: '1', text: 'Lấy mẫu in: Gõ tên mẫu (VD: nghỉ phép, bàn giao...) vào ô tìm kiếm -> bấm nút Tải về ở cuối dòng.' },
          { badge: '2', text: 'Thêm mẫu mới lên kho: Bấm "+ Tải lên Biểu mẫu mới" (1) -> nhập Tên biểu mẫu, chọn file (.docx/.xlsx/.pdf) rồi Lưu.' },
        ],
      },
    ],
  },
  {
    id: 'grp-uniforms',
    menuLabel: '9. Kho đồng phục',
    icon: Shirt,
    tasks: [
      {
        id: 'task-uniform-ops',
        title: 'Nhập kho, Cấp phát theo Size & Điều chuyển chi nhánh',
        goal: 'Theo dõi tồn kho từng Size áo/nón, phát đồng phục cho nhân viên và chuyển kho liên chi nhánh.',
        href: '/uniforms',
        quickTag: 'Cấp phát đồng phục',
        slides: [
          {
            label: 'Màn hình Kho đồng phục',
            image: '18_kho_dong_phuc.jpg',
            caption: '3 nút thao tác chính góc phải: (1) Tạo Phiếu Điều Chuyển, (2) Cấp Phát Nhân Viên, (3) + Nhập Kho Đồng Phục Mới.',
          },
        ],
        steps: [
          { badge: '1', text: 'Điều chuyển sang chi nhánh khác: Bấm "Tạo Phiếu Điều Chuyển" (1) -> chọn Chi nhánh nhận, Mặt hàng, Size & Số lượng.' },
          { badge: '2', text: 'Phát đồ cho nhân viên: Bấm "Cấp Phát Nhân Viên" (2) -> chọn Nhân viên, Size & Số lượng (tự trừ tồn kho & lưu vào Hồ sơ NV).' },
          { badge: '3', text: 'Nhập hàng mới về kho: Bấm "+ Nhập Kho Đồng Phục Mới" (3) -> điền số lượng từng Size về kho chi nhánh.' },
        ],
        tip: 'Bạn có thể chọn Từ ngày – Đến ngày và bấm nút "Xuất Excel" để tải bảng cân đối Nhập - Xuất - Tồn kho đồng phục.',
      },
    ],
  },
  {
    id: 'grp-branches',
    menuLabel: '10. Quản lý Chi nhánh',
    icon: Building2,
    tasks: [
      {
        id: 'task-branch-signer',
        title: 'Cập nhật Địa chỉ & Người đại diện đứng tên ký Hợp đồng',
        goal: 'Cập nhật thông tin người ký / ủy quyền để tự động in đúng tên lên mọi Hợp đồng của chi nhánh.',
        href: '/branches',
        slides: [
          {
            label: 'Ảnh 1: Bấm nút Sửa trên dòng Chi nhánh',
            image: '19_quan_ly_chi_nhanh.jpg',
            caption: 'Tại Menu Quản lý Chi nhánh, bấm nút (1) "Sửa" ở cuối dòng chi nhánh của bạn.',
          },
          {
            label: 'Ảnh 2: Điền Người đại diện / Người được ủy quyền',
            image: '19b_chi_nhanh_edit_modal.jpg',
            caption: 'Cập nhật Địa chỉ, SĐT, Họ tên & Chức vụ Người đại diện (hoặc Người ủy quyền + Số giấy ủy quyền).',
          },
        ],
        steps: [
          { badge: '1', text: 'Bấm nút "Sửa" (1) trên dòng Chi nhánh của bạn (hoặc nhấp đúp chuột vào dòng đó).' },
          { badge: '2', text: 'Cập nhật Địa chỉ, SĐT và Họ tên + Chức vụ Người đại diện (hoặc Người được ủy quyền + Số văn bản ủy quyền).' },
          { badge: '3', text: 'Bấm "Lưu thay đổi" — toàn bộ Hợp đồng xuất ra sau đó sẽ tự động lấy thông tin người ký mới này.' },
        ],
      },
    ],
  },
];

const QUICK_FAQS = [
  {
    q: 'Vì sao nhân viên mới tạo lại hiện "Chưa có HĐ" và chưa có Ngày vào làm chính thức?',
    a: 'Ngày vào làm chính thức được tính từ Ngày bắt đầu của Hợp đồng đầu tiên. Ngay khi bạn qua Menu 7 tạo hợp đồng đầu tiên cho nhân viên đó, Ngày vào làm sẽ tự cập nhật.',
  },
  {
    q: 'Vì sao tôi không sửa được Mã NV, Họ tên, Phòng ban trong hồ sơ hoặc Lương trên hợp đồng?',
    a: 'Để tránh sửa nhầm dữ liệu gốc: muốn đổi phòng ban/chức vụ bạn dùng nút "Quyết định Điều chuyển / Bổ nhiệm". Còn mức Lương hợp đồng sau khi đã lưu chỉ Quản trị hệ thống mới có quyền sửa.',
  },
  {
    q: 'Một người vừa làm Lái xe vừa kiêm việc Văn phòng thì nhập trùng số CCCD được không?',
    a: 'Được! Hệ thống cho phép cùng 1 số CCCD có 1 hồ sơ Khối Lái xe và 1 hồ sơ Khối Văn phòng (chỉ chặn khi tạo trùng 2 hồ sơ đang làm việc trong cùng 1 khối).',
  },
  {
    q: 'Vì sao tôi không chọn được tên nhân viên khi tạo Hợp đồng mới?',
    a: 'Do nhân viên đó đang ở trạng thái "Đang xác nhận công nợ" hoặc "Đã nghỉ việc". Nếu nhân viên đổi ý làm tiếp, vào hồ sơ người đó -> "Xác nhận Công nợ & Nghỉ việc" -> bấm "Hủy xác nhận công nợ".',
  },
];

export default function UserGuidePage() {
  const [role, setRole] = useState<string>(() => {
    const me = peekClientCache('/api/auth/me');
    if (me?.user?.isSystemAdmin) return 'SYSTEM_ADMIN';
    return me?.user?.roleInCompany || 'HR';
  });

  useEffect(() => {
    cachedFetchJson('/api/auth/me', 30000)
      .then((me) => {
        if (me?.user?.isSystemAdmin) setRole('SYSTEM_ADMIN');
        else if (me?.user?.roleInCompany) setRole(me.user.roleInCompany);
      })
      .catch(() => {});
  }, []);

  const isMarketingOnly = role === 'MARKETING' || role === 'MARKETING_MANAGER';

  const visibleGroups = useMemo(() => {
    if (!isMarketingOnly) return GUIDE_GROUPS;
    return GUIDE_GROUPS.filter((g) => g.marketingVisible).map((g) => ({
      ...g,
      tasks: g.tasks.filter((t) => t.marketingVisible),
    }));
  }, [isMarketingOnly]);

  const allTasks = useMemo(
    () =>
      visibleGroups.flatMap((g) =>
        g.tasks.map((t) => ({ ...t, groupId: g.id, groupLabel: g.menuLabel, groupIcon: g.icon }))
      ),
    [visibleGroups]
  );

  const [search, setSearch] = useState('');
  const [selectedTaskId, setSelectedTaskId] = useState<string>(() =>
    isMarketingOnly ? 'task-candidate-mkt' : 'task-emp-create'
  );
  const [expandedGroupId, setExpandedGroupId] = useState<string>(() =>
    isMarketingOnly ? 'grp-candidates' : 'grp-employees'
  );
  const [slideIndex, setSlideIndex] = useState(0);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [showFaqView, setShowFaqView] = useState(false);
  const [openFaqIdx, setOpenFaqIdx] = useState<number | null>(0);

  useEffect(() => {
    if (isMarketingOnly) {
      setSelectedTaskId('task-candidate-mkt');
      setExpandedGroupId('grp-candidates');
    }
  }, [isMarketingOnly]);

  const filteredGroups = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return visibleGroups;
    return visibleGroups
      .map((g) => ({
        ...g,
        tasks: g.tasks.filter((t) =>
          `${g.menuLabel} ${t.title} ${t.goal} ${t.steps.map((s) => s.text).join(' ')} ${t.tip || ''}`
            .toLowerCase()
            .includes(q)
        ),
      }))
      .filter((g) => g.tasks.length > 0);
  }, [visibleGroups, search]);

  const activeTask = useMemo(
    () => allTasks.find((t) => t.id === selectedTaskId) || allTasks[0],
    [allTasks, selectedTaskId]
  );

  const activeTaskIdx = useMemo(
    () => allTasks.findIndex((t) => t.id === activeTask?.id),
    [allTasks, activeTask]
  );

  const selectTask = (taskId: string, groupId?: string) => {
    setShowFaqView(false);
    setSelectedTaskId(taskId);
    setSlideIndex(0);
    if (groupId) {
      setExpandedGroupId(groupId);
    } else {
      const found = allTasks.find((t) => t.id === taskId);
      if (found) setExpandedGroupId(found.groupId);
    }
  };

  // Keyboard navigation inside Lightbox
  useEffect(() => {
    if (!lightboxOpen || !activeTask) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLightboxOpen(false);
      if (e.key === 'ArrowRight' && activeTask.slides.length > 1) {
        setSlideIndex((i) => (i + 1) % activeTask.slides.length);
      }
      if (e.key === 'ArrowLeft' && activeTask.slides.length > 1) {
        setSlideIndex((i) => (i - 1 + activeTask.slides.length) % activeTask.slides.length);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [lightboxOpen, activeTask]);

  const currentSlide = activeTask?.slides[slideIndex] || activeTask?.slides[0];
  const quickShortcuts = useMemo(() => allTasks.filter((t) => Boolean(t.quickTag)), [allTasks]);

  return (
    <div className="space-y-4 pb-8">
      {/* THANH TIÊU ĐỀ GỌN GÀNG + NÚT TẢI FILE */}
      <div className="bg-white rounded-2xl border border-slate-200 px-5 py-4 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#F1F8E9] border border-[#C5E1A5] flex items-center justify-center text-[#2E7D32] shrink-0">
            <HelpCircle className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-lg sm:text-xl font-bold text-slate-900">
              Hướng dẫn Sử dụng Trực quan bằng Hình ảnh
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              Chọn thao tác bạn cần làm ở cột bên trái → Xem vị trí nút bấm đánh số <strong className="text-red-600">① ② ③</strong> ngay trên hình bên phải.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {quickShortcuts.length > 0 && (
            <div className="hidden 2xl:flex items-center gap-1.5 mr-2">
              <span className="text-[11px] font-semibold text-slate-400">Xem nhanh:</span>
              {quickShortcuts.map((qt) => (
                <button
                  key={qt.id}
                  type="button"
                  onClick={() => selectTask(qt.id, qt.groupId)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition cursor-pointer ${
                    !showFaqView && activeTask?.id === qt.id
                      ? 'bg-[#2E7D32] text-white border-[#2E7D32]'
                      : 'bg-[#F1F8E9] text-[#1B5E20] border-[#C5E1A5] hover:bg-[#DCEDC8]'
                  }`}
                >
                  {qt.quickTag}
                </button>
              ))}
            </div>
          )}

          <a
            href="/api/user-guide/download?format=pdf"
            className="px-3 py-2 rounded-xl bg-[#8BC34A] hover:bg-[#7CB342] text-[#0F1F0E] font-bold text-xs flex items-center gap-1.5 shadow-2xs transition cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Tải PDF có hình</span>
          </a>
          <a
            href="/api/user-guide/download?format=docx"
            className="px-3 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-bold text-xs flex items-center gap-1.5 shadow-2xs transition cursor-pointer"
          >
            <FileText className="w-3.5 h-3.5 text-[#2E7D32]" />
            <span>Tải Word (.DOCX)</span>
          </a>
        </div>
      </div>

      {/* KHUNG CHÍNH 2 CỘT: TRÁI CHỌN THAO TÁC — PHẢI XEM HÌNH & 3 BƯỚC NGẮN */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* CỘT TRÁI: CÂY MENU & THAO TÁC CẦN HƯỚNG DẪN */}
        <aside className="lg:col-span-4 xl:col-span-3 bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden lg:sticky lg:top-3">
          {/* Ô tìm kiếm nhanh */}
          <div className="p-3 border-b border-slate-100 bg-slate-50/70">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Bạn cần làm gì? (VD: nghỉ việc, in HĐ...)"
                className="w-full h-9 pl-9 pr-8 rounded-xl border border-slate-300 bg-white text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-[#8BC34A] focus:ring-2 focus:ring-[#8BC34A]/25"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* Danh sách nhóm Menu */}
          <div className="max-h-[calc(100vh-195px)] overflow-y-auto p-2 space-y-1">
            {filteredGroups.length === 0 ? (
              <div className="py-8 px-3 text-center text-xs text-slate-500">
                Không tìm thấy thao tác nào khớp với &ldquo;{search}&rdquo;.
              </div>
            ) : (
              filteredGroups.map((group) => {
                const GroupIcon = group.icon;
                const isSearching = Boolean(search.trim());
                const hasActiveTask = !showFaqView && group.tasks.some((t) => t.id === activeTask?.id);
                const isOpen = isSearching || expandedGroupId === group.id || hasActiveTask;

                return (
                  <div key={group.id} className="rounded-xl overflow-hidden">
                    <button
                      type="button"
                      onClick={() => {
                        if (expandedGroupId === group.id && !showFaqView) {
                          setExpandedGroupId('');
                        } else {
                          setExpandedGroupId(group.id);
                          if (group.tasks[0]) {
                            selectTask(group.tasks[0].id, group.id);
                          }
                        }
                      }}
                      className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl text-left text-xs font-bold transition cursor-pointer ${
                        hasActiveTask
                          ? 'bg-[#F1F8E9] text-[#1B5E20]'
                          : 'text-slate-800 hover:bg-slate-50'
                      }`}
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <GroupIcon
                          className={`w-4 h-4 shrink-0 ${
                            hasActiveTask ? 'text-[#2E7D32]' : 'text-slate-500'
                          }`}
                        />
                        <span className="truncate">{group.menuLabel}</span>
                      </span>
                      {isOpen ? (
                        <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      ) : (
                        <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      )}
                    </button>

                    {isOpen && (
                      <div className="mt-0.5 ml-4 pl-2.5 border-l-2 border-[#C5E1A5] space-y-0.5 py-1">
                        {group.tasks.map((task) => {
                          const isSelected = !showFaqView && activeTask?.id === task.id;
                          return (
                            <button
                              key={task.id}
                              type="button"
                              onClick={() => selectTask(task.id, group.id)}
                              className={`w-full text-left px-2.5 py-2 rounded-lg text-xs transition flex items-center justify-between gap-2 cursor-pointer ${
                                isSelected
                                  ? 'bg-[#8BC34A] text-[#0F1F0E] font-bold shadow-2xs'
                                  : 'text-slate-600 hover:bg-[#F1F8E9]/70 hover:text-slate-900 font-medium'
                              }`}
                            >
                              <span className="leading-snug">{task.title}</span>
                              {task.slides.length > 1 && (
                                <span
                                  className={`text-[10px] font-mono px-1.5 py-0.5 rounded shrink-0 ${
                                    isSelected
                                      ? 'bg-white/80 text-[#0F1F0E] font-bold'
                                      : 'bg-slate-100 text-slate-500'
                                  }`}
                                >
                                  {task.slides.length} ảnh
                                </span>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })
            )}

            {/* Mục Hỏi đáp nhanh gọn ở cuối cây */}
            {!isMarketingOnly && (
              <div className="pt-1.5 mt-1.5 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowFaqView(true)}
                  className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl text-left text-xs font-bold transition cursor-pointer ${
                    showFaqView
                      ? 'bg-[#8BC34A] text-[#0F1F0E] shadow-2xs'
                      : 'text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <MessageCircleQuestion className="w-4 h-4 shrink-0 text-[#2E7D32]" />
                    <span>Hỏi đáp nhanh ({QUICK_FAQS.length} tình huống)</span>
                  </span>
                  <ChevronRight className="w-3.5 h-3.5 shrink-0 opacity-60" />
                </button>
              </div>
            )}
          </div>
        </aside>

        {/* CỘT PHẢI: KHUNG TRÌNH CHIẾU HÌNH ẢNH CỠ LỚN + CÁC BƯỚC NGẮN GỌN */}
        <main className="lg:col-span-8 xl:col-span-9">
          {showFaqView ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-3">
              <div className="pb-3 border-b border-slate-100">
                <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <MessageCircleQuestion className="w-5 h-5 text-[#689f38]" />
                  Giải đáp nhanh các tình huống thường gặp
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Bấm vào câu hỏi bạn đang thắc mắc để xem câu trả lời ngắn gọn.
                </p>
              </div>

              <div className="space-y-2">
                {QUICK_FAQS.map((item, idx) => {
                  const open = openFaqIdx === idx;
                  return (
                    <div
                      key={idx}
                      className={`rounded-xl border transition ${
                        open ? 'border-[#8BC34A] bg-[#F1F8E9]/40' : 'border-slate-200 bg-white'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => setOpenFaqIdx(open ? null : idx)}
                        className="w-full px-4 py-3 text-left flex items-center justify-between gap-3 text-xs sm:text-sm font-bold text-slate-900 cursor-pointer"
                      >
                        <span>{item.q}</span>
                        {open ? (
                          <ChevronDown className="w-4 h-4 text-[#2E7D32] shrink-0" />
                        ) : (
                          <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                        )}
                      </button>
                      {open && (
                        <div className="px-4 pb-3.5 text-xs sm:text-sm text-slate-700 leading-relaxed border-t border-[#C5E1A5]/60 pt-2.5">
                          {item.a}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          ) : activeTask ? (
            <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
              {/* 1. Đầu khung thao tác */}
              <div className="px-5 py-3.5 bg-gradient-to-r from-[#F1F8E9] via-[#F8FAFC] to-white border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <div className="text-[11px] font-bold text-[#2E7D32] uppercase tracking-wider">
                    {activeTask.groupLabel}
                  </div>
                  <h2 className="text-base sm:text-lg font-extrabold text-slate-900">
                    {activeTask.title}
                  </h2>
                  <p className="text-xs text-slate-600">{activeTask.goal}</p>
                </div>

                <Link
                  href={activeTask.href}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#2E7D32] hover:bg-[#1B5E20] text-white font-bold text-xs shadow-2xs transition shrink-0 w-fit"
                >
                  <span>Mở trang này làm luôn</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </Link>
              </div>

              {/* 2. Thanh chọn Ảnh Slide (nếu thao tác có 2 ảnh: Màn hình ngoài -> Cửa sổ Tạo mới) */}
              <div className="px-5 pt-3.5 pb-2 flex flex-wrap items-center justify-between gap-2 bg-slate-50/70 border-b border-slate-100">
                <div className="flex flex-wrap items-center gap-1.5">
                  {activeTask.slides.map((sl, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => setSlideIndex(idx)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition cursor-pointer ${
                        slideIndex === idx
                          ? 'bg-[#8BC34A] text-[#0F1F0E] border-[#7CB342] shadow-2xs'
                          : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {sl.label}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={() => setLightboxOpen(true)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 text-xs font-semibold transition cursor-pointer"
                >
                  <ZoomIn className="w-3.5 h-3.5 text-[#2E7D32]" />
                  <span>Phóng to ảnh</span>
                </button>
              </div>

              {/* 3. Khung Hình ảnh chụp màn hình thật cỡ lớn */}
              {currentSlide && (
                <div className="bg-slate-100/80 p-3 sm:p-4">
                  <div className="relative group rounded-xl overflow-hidden border border-slate-300 bg-white shadow-sm">
                    <img
                      src={`/api/user-guide/image/${currentSlide.image}`}
                      alt={currentSlide.caption}
                      onClick={() => setLightboxOpen(true)}
                      className="w-full max-h-[500px] object-contain mx-auto block cursor-zoom-in bg-white"
                    />

                    {/* Nút chuyển ảnh trái / phải ngay trên hình nếu có 2 ảnh */}
                    {activeTask.slides.length > 1 && (
                      <>
                        <button
                          type="button"
                          onClick={() =>
                            setSlideIndex(
                              (i) => (i - 1 + activeTask.slides.length) % activeTask.slides.length
                            )
                          }
                          title="Ảnh trước"
                          className="absolute left-2.5 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-slate-900/70 hover:bg-slate-900 text-white flex items-center justify-center shadow-md transition cursor-pointer"
                        >
                          <ChevronLeft className="w-5 h-5" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setSlideIndex((i) => (i + 1) % activeTask.slides.length)
                          }
                          title="Ảnh tiếp theo"
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-slate-900/70 hover:bg-slate-900 text-white flex items-center justify-center shadow-md transition cursor-pointer"
                        >
                          <ChevronRight className="w-5 h-5" />
                        </button>
                      </>
                    )}

                    <div className="px-4 py-2 bg-slate-800 text-white text-xs font-medium text-center">
                      {currentSlide.caption}
                    </div>
                  </div>
                </div>
              )}

              {/* 4. Các bước ngắn gọn 1 dòng khớp số đỏ ① ② ③ trên ảnh */}
              <div className="p-5 space-y-3">
                <div className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
                  Các bước thực hiện (theo đúng số màu đỏ trên hình):
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  {activeTask.steps.map((st, idx) => (
                    <div
                      key={idx}
                      className="p-3.5 rounded-xl bg-[#F8FAFC] border border-slate-200 flex items-start gap-2.5"
                    >
                      <span className="w-6 h-6 rounded-full bg-red-600 text-white font-extrabold text-xs flex items-center justify-center shrink-0 mt-0.5 shadow-2xs">
                        {st.badge}
                      </span>
                      <p className="text-xs text-slate-800 font-medium leading-relaxed">
                        {st.text}
                      </p>
                    </div>
                  ))}
                </div>

                {activeTask.tip && (
                  <div className="rounded-xl bg-amber-50/90 border border-amber-200 px-3.5 py-2.5 flex items-center gap-2.5 text-xs text-amber-950">
                    <Lightbulb className="w-4 h-4 text-amber-600 shrink-0" />
                    <span>
                      <strong>Lưu ý nhanh:</strong> {activeTask.tip}
                    </span>
                  </div>
                )}

                {/* Điều hướng qua thao tác trước / tiếp theo */}
                <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                  {activeTaskIdx > 0 ? (
                    <button
                      type="button"
                      onClick={() => selectTask(allTasks[activeTaskIdx - 1].id)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                      <span className="truncate max-w-[200px]">
                        {allTasks[activeTaskIdx - 1].title}
                      </span>
                    </button>
                  ) : (
                    <div />
                  )}

                  {activeTaskIdx >= 0 && activeTaskIdx < allTasks.length - 1 ? (
                    <button
                      type="button"
                      onClick={() => selectTask(allTasks[activeTaskIdx + 1].id)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#F1F8E9] hover:bg-[#DCEDC8] border border-[#C5E1A5] text-xs font-bold text-[#1B5E20] cursor-pointer"
                    >
                      <span className="truncate max-w-[220px]">
                        Tiếp theo: {allTasks[activeTaskIdx + 1].title}
                      </span>
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  ) : (
                    <div />
                  )}
                </div>
              </div>
            </div>
          ) : null}
        </main>
      </div>

      {/* LIGHTBOX PHÓNG TO ẢNH TOÀN MÀN HÌNH */}
      {lightboxOpen && currentSlide && activeTask && (
        <div
          onClick={() => setLightboxOpen(false)}
          className="fixed inset-0 z-50 bg-slate-950/88 backdrop-blur-xs flex flex-col items-center justify-center p-3 sm:p-6"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative max-w-6xl w-full flex flex-col items-center gap-3"
          >
            <div className="w-full flex items-center justify-between text-white px-1">
              <div className="text-xs sm:text-sm font-bold">
                {activeTask.title} — <span className="text-[#AED581]">{currentSlide.label}</span>
              </div>
              <button
                type="button"
                onClick={() => setLightboxOpen(false)}
                className="px-3 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <X className="w-4 h-4" /> Đóng (Esc)
              </button>
            </div>

            <div className="relative w-full bg-white rounded-xl overflow-hidden shadow-2xl">
              <img
                src={`/api/user-guide/image/${currentSlide.image}`}
                alt={currentSlide.caption}
                className="w-full max-h-[80vh] object-contain block mx-auto"
              />
              {activeTask.slides.length > 1 && (
                <>
                  <button
                    type="button"
                    onClick={() =>
                      setSlideIndex(
                        (i) => (i - 1 + activeTask.slides.length) % activeTask.slides.length
                      )
                    }
                    className="absolute left-3 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-slate-900/75 hover:bg-slate-900 text-white flex items-center justify-center shadow-lg cursor-pointer"
                  >
                    <ChevronLeft className="w-6 h-6" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setSlideIndex((i) => (i + 1) % activeTask.slides.length)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-slate-900/75 hover:bg-slate-900 text-white flex items-center justify-center shadow-lg cursor-pointer"
                  >
                    <ChevronRight className="w-6 h-6" />
                  </button>
                </>
              )}
            </div>

            <div className="text-xs sm:text-sm text-slate-200 font-medium text-center">
              {currentSlide.caption}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
