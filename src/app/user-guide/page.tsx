'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { SearchBar } from '@/components/ui/SearchBar';
import { cachedFetchJson, peekClientCache } from '@/lib/client-cache';
import {
  HelpCircle,
  Printer,
  Download,
  FileText,
  BookOpen,
  Users,
  UserPlus,
  FileSignature,
  Shirt,
  ShieldCheck,
  Building,
  Building2,
  UserMinus,
  ArrowRightLeft,
  LayoutDashboard,
  FolderDown,
  UserCog,
  FolderTree,
  FileCheck,
  History,
  CheckCircle2,
  ExternalLink,
  ChevronRight,
  Sparkles,
  Lightbulb,
  Eye,
  Zap,
  PlusCircle,
  Bell,
  KeyRound,
  Compass,
} from 'lucide-react';

type GuideCategory =
  | 'OVERVIEW'
  | 'HR'
  | 'CONTRACTS'
  | 'INVENTORY_BRANCH'
  | 'ADMIN';

interface MenuGuideItem {
  id: string;
  menuOrder: string;
  sidebarGroup: string;
  category: GuideCategory;
  adminOnly?: boolean;
  menuName: string;
  purpose: string;
  href: string;
  icon: React.ElementType;
  whatItShows: string[];
  whatYouCanDo: string[];
  howToCreateTitle: string;
  howToCreateSteps: {
    stepTitle: string;
    detail: string;
  }[];
  tips?: string[];
}

const MENU_GUIDES: MenuGuideItem[] = [
  // =========================================================================
  // NHÓM 1: TỔNG QUAN
  // =========================================================================
  {
    id: 'menu-tong-quan',
    menuOrder: 'Menu 01',
    sidebarGroup: 'Nhóm: Tổng quan',
    category: 'OVERVIEW',
    menuName: 'Tổng quan',
    purpose: 'Bàn làm việc đầu ngày — Xem nhanh quân số hiện tại và các cảnh báo giấy tờ sắp hết hạn.',
    href: '/',
    icon: LayoutDashboard,
    whatItShows: [
      'Tổng số nhân sự đang làm việc tại đơn vị (chia rõ Khối Lái xe và Khối Văn phòng), số nhân viên mới tiếp nhận và số người nghỉ việc trong tháng.',
      'Danh sách cảnh báo đỏ/vàng cần xử lý gấp: Hợp đồng sắp hết hạn (trong vòng 30 ngày), Bằng lái xe (GPLX) hoặc CCCD sắp hết hạn.',
      'Cảnh báo các mặt hàng đồng phục trong kho chi nhánh đang chạm mức tồn kho thấp cần nhập bổ sung.',
      'Biểu đồ cơ cấu nhân sự theo phòng ban, loại hợp đồng và biến động theo từng tháng.',
    ],
    whatYouCanDo: [
      'Kiểm tra nhanh mỗi sáng xem hôm nay chi nhánh mình có hợp đồng nào sắp hết hạn cần ký lại hay tài xế nào sắp hết hạn bằng lái.',
      'Bấm trực tiếp vào từng thẻ con số hoặc dòng cảnh báo để mở thẳng đến danh sách nhân viên / hợp đồng tương ứng.',
      'Xuất báo cáo tổng hợp cảnh báo ra file Excel để tiện theo dõi và nhắc nhở nhân sự.',
    ],
    howToCreateTitle: 'Cách sử dụng hiệu quả hằng ngày (Màn hình tự động tổng hợp)',
    howToCreateSteps: [
      {
        stepTitle: 'Chọn đúng Chi nhánh / Đơn vị ở góc trên bên phải',
        detail:
          'Nếu tài khoản của bạn quản lý nhiều chi nhánh, bấm ô chọn Đơn vị trên thanh trên cùng để xem số liệu của từng chi nhánh hoặc toàn công ty.',
      },
      {
        stepTitle: 'Rà soát các thẻ Cảnh báo màu cam / đỏ',
        detail:
          'Nhìn vào khu vực Cảnh báo hạn giấy tờ (Hợp đồng, GPLX, CCCD). Nếu có số lớn hơn 0, bấm vào thẻ đó để xem cụ thể nhân viên nào sắp hết hạn.',
      },
      {
        stepTitle: 'Xử lý ngay từ dòng cảnh báo',
        detail:
          'Bấm vào tên nhân viên trong danh sách cảnh báo để mở hồ sơ cập nhật hạn GPLX/CCCD mới hoặc tạo hợp đồng gia hạn.',
      },
    ],
    tips: [
      'Màn hình Tổng quan tự động lấy dữ liệu từ Hồ sơ nhân viên, Hợp đồng và Kho đồng phục — bạn không cần nhập tay bất kỳ con số thống kê nào tại đây.',
    ],
  },
  {
    id: 'menu-so-tay-nhan-su',
    menuOrder: 'Menu 02',
    sidebarGroup: 'Nhóm: Tổng quan',
    category: 'OVERVIEW',
    menuName: 'Sổ tay nhân sự',
    purpose: 'Sổ nhắc việc cá nhân & phòng Nhân sự — Ghi lại ngày nào cần làm việc gì để hệ thống tự báo chuông.',
    href: '/hr-notebook',
    icon: BookOpen,
    whatItShows: [
      '4 ô thống kê đầu trang: Công việc đến hạn/quá hạn hôm nay (màu đỏ), Việc sắp tới, Việc đang chờ thực hiện và Việc đã hoàn thành.',
      'Bảng danh sách các đầu việc ghi chú của đơn vị gồm: Nội dung công việc, Ngày hẹn thực hiện, Mức độ ưu tiên (Gấp / Bình thường), Nhân viên liên quan và Người tạo.',
    ],
    whatYouCanDo: [
      'Ghi chú mọi đầu việc dễ quên (VD: "15/12 nhắc anh Nam nộp lại GPLX mới", "Cuối tháng thu hồi đồng phục tài xế nghỉ việc", "Hẹn ký HĐ chính thức cho bạn Lan").',
      'Lọc xem riêng các việc "Đến hạn hôm nay" để xử lý trước; đánh dấu "Hoàn thành" khi đã làm xong.',
      'Nhấp đúp chuột vào một dòng công việc bất kỳ để sửa lại ngày hẹn hoặc bổ sung ghi chú.',
    ],
    howToCreateTitle: 'Cách tạo lịch nhắc việc mới',
    howToCreateSteps: [
      {
        stepTitle: 'Bấm nút "+ Thêm công việc mới" (góc trên bên phải)',
        detail: 'Cửa sổ tạo ghi chú nhắc việc sẽ mở ra.',
      },
      {
        stepTitle: 'Nhập Tiêu đề công việc & Ngày cần thực hiện (*)',
        detail:
          'Ghi ngắn gọn việc cần làm, chọn Ngày thực hiện và chọn Mức độ ưu tiên (Cao / Trung bình / Thấp).',
      },
      {
        stepTitle: 'Gắn nhân viên liên quan (nếu có) & Lưu lại',
        detail:
          'Có thể chọn tên nhân viên liên quan và nhập ghi chú chi tiết rồi bấm "Lưu công việc". Đúng đến ngày hẹn, biểu tượng Chuông thông báo (🔔) trên góc phải màn hình sẽ tự động bật chấm đỏ nhắc bạn!',
      },
    ],
  },

  // =========================================================================
  // NHÓM 2: QUẢN LÝ NHÂN SỰ
  // =========================================================================
  {
    id: 'menu-ung-cu-vien',
    menuOrder: 'Menu 03',
    sidebarGroup: 'Nhóm: Quản lý Nhân sự',
    category: 'HR',
    menuName: 'Ứng cử viên',
    purpose: 'Tiếp nhận danh sách người xin việc do bộ phận Marketing chuyển về chi nhánh, gọi liên hệ và tính tỉ lệ nộp hồ sơ.',
    href: '/candidates',
    icon: UserPlus,
    whatItShows: [
      '5 thẻ chỉ số đầu trang: Tổng ứng viên, Chưa nộp hồ sơ (màu vàng — đang chờ Nhân sự gọi), Đã liên hệ / Hẹn nộp (màu xanh dương), Đã nộp hồ sơ (màu xanh lá) và Tỉ lệ thành công (%).',
      'Bảng thống kê Tỉ lệ thành công theo từng Đơn vị / Chi nhánh (bấm nút "Tỉ lệ theo đơn vị" để mở xem).',
      'Danh sách chi tiết từng ứng viên: Họ tên, Số điện thoại (có nút copy nhanh), Đơn vị tiếp nhận, Nguồn tuyển dụng (Facebook/TikTok/Zalo...), Ghi chú từ Marketing và Kết quả Nhân sự liên hệ.',
    ],
    whatYouCanDo: [
      'Nhận thông báo tức thì trên Chuông đỏ (🔔) ngay khi Marketing vừa nhập ứng viên mới cho chi nhánh của bạn.',
      'Đối với Nhân sự chi nhánh: Gọi điện cho ứng viên rồi bấm nút xanh "Đổi trạng thái" để cập nhật kết quả (Đã liên hệ hẹn ngày nộp / Đã nộp hồ sơ / Không nộp - Từ chối) kèm ghi chú trao đổi.',
      'Khi ứng viên đã chuyển sang "Đã nộp hồ sơ", bấm nút "Tạo HS NV ↗" ngay trên dòng đó để mở thẳng sang form Tiếp nhận Nhân viên mới (tự điền sẵn Họ tên, SĐT và Chi nhánh!).',
      'Xuất toàn bộ danh sách và bảng tỉ lệ thành công ra file Excel (2 Sheet).',
    ],
    howToCreateTitle: 'Cách xử lý ứng viên (Nhân sự) & Thêm mới (Marketing)',
    howToCreateSteps: [
      {
        stepTitle: '[Dành cho Nhân sự Đơn vị] Bấm nút "Đổi trạng thái" trên dòng ứng viên',
        detail:
          'Khi thấy ứng viên mới ở trạng thái "Chưa nộp hồ sơ", Nhân sự gọi điện trao đổi rồi bấm nút "Đổi trạng thái" ở cột phải cùng.',
      },
      {
        stepTitle: '[Dành cho Nhân sự Đơn vị] Chọn trạng thái mới & Ghi chú kết quả gọi',
        detail:
          'Chọn "Đã liên hệ / Hẹn nộp" (ghi chú ngày hẹn lên nộp giấy tờ), hoặc "Đã nộp hồ sơ" khi ứng viên đã mang hồ sơ tới (hệ thống tự cộng vào Tỉ lệ thành công), hoặc "Không nộp / Từ chối" rồi bấm Lưu.',
      },
      {
        stepTitle: '[Dành cho tài khoản Marketing] Thêm từng người hoặc Import từ Excel mẫu',
        detail:
          'Marketing bấm "+ Thêm Ứng cử viên" (chọn Đơn vị tiếp nhận, nhập Họ tên, SĐT, bấm chọn nhanh Nguồn Facebook/Tiktok Nam Thắng) — hoặc bấm tải "Excel mẫu" (có sẵn mũi tên Dropdown chọn Đơn vị & Nguồn) để điền và bấm "Import Excel" hàng loạt.',
      },
    ],
    tips: [
      'Phân quyền rõ ràng: Tài khoản Nhân sự chi nhánh chỉ thực hiện "Đổi trạng thái" và ghi chú liên hệ (không sửa/xóa thông tin gốc của Marketing). Tài khoản Marketing chỉ được xóa ứng viên do mình nhập nhầm ngay trong ngày hôm đó.',
    ],
  },
  {
    id: 'menu-ho-so-nhan-vien',
    menuOrder: 'Menu 04',
    sidebarGroup: 'Nhóm: Quản lý Nhân sự',
    category: 'HR',
    menuName: 'Hồ sơ nhân viên',
    purpose: 'Danh sách toàn bộ Lái xe & Nhân sự Văn phòng đang làm việc — Nơi tiếp nhận người mới và tra cứu lý lịch.',
    href: '/employees',
    icon: Users,
    whatItShows: [
      'Danh sách toàn bộ nhân viên đang làm việc tại đơn vị với Mã nhân viên, Họ tên, Chi nhánh công tác, Khu vực công tác, Phòng ban, Chức vụ, Vị trí công việc, Số điện thoại và Ngày vào làm.',
      'Nhãn màu trạng thái rõ ràng trên từng người: Chưa có hợp đồng, Hợp đồng thử việc, Hợp đồng lao động, Hợp đồng hợp tác kinh doanh (HTKD), hoặc Đang xác nhận công nợ.',
      'Bộ lọc đa chiều phía trên: Tìm nhanh theo Tên / Mã NV / Số CCCD / SĐT; lọc theo Chi nhánh, Khối nhân sự (Lái xe / Văn phòng), Phòng ban và Trạng thái hợp đồng.',
    ],
    whatYouCanDo: [
      'Tiếp nhận nhân viên mới vào hệ thống (hệ thống tự động cấp Mã nhân viên chuẩn không bao giờ trùng).',
      'Nhấp đúp chuột vào bất kỳ dòng nhân viên nào để mở trang Hồ sơ chi tiết 7 Tab của người đó.',
      'Kiểm tra tự động lịch sử CCCD: Khi nhập số CCCD người mới, hệ thống tự báo nếu người này từng làm việc/nghỉ việc ở một chi nhánh khác trong Tập đoàn hoặc đang làm ở khối khác.',
      'Bấm nút "Xuất Excel" ở góc trên để tải toàn bộ danh sách trích ngang nhân sự đầy đủ thông tin.',
    ],
    howToCreateTitle: 'Cách Tiếp nhận Nhân viên mới (4 Thẻ thông tin)',
    howToCreateSteps: [
      {
        stepTitle: 'Bấm nút xanh "+ Tiếp nhận Nhân viên mới" (góc trên bên phải)',
        detail: 'Cửa sổ tiếp nhận mở ra gồm 4 thẻ theo thứ tự từ trái sang phải.',
      },
      {
        stepTitle: 'Thẻ 1 (Thông tin Công tác): Chọn Chi nhánh & Khối nhân sự (*)',
        detail:
          'Chọn Chi nhánh công tác và Khối nhân sự -> Mã nhân viên tự động nhảy (Khối Văn phòng có chữ A như RGA0001, VLA0012; Khối Lái xe có chữ B như RGB0001, VLB0150). Chọn Phòng ban, Chức vụ, Vị trí và nhập Khu vực công tác (* bắt buộc).',
      },
      {
        stepTitle: 'Thẻ 2 (Cá nhân & Liên hệ): Nhập Họ và tên (*) & Số điện thoại (*)',
        detail:
          'Nhập đầy đủ Họ tên (hệ thống tự viết IN HOA chuẩn), Số điện thoại di động (* bắt buộc nhập), Ngày sinh, Giới tính và Địa chỉ thường trú / tạm trú.',
      },
      {
        stepTitle: 'Thẻ 3 & 4 (CCCD, Bằng lái & Học vấn) -> Bấm "Lưu & Tiếp nhận"',
        detail:
          'Nhập Số CCCD, Ngày cấp, Nơi cấp (* bắt buộc với mọi nhân viên). Riêng đối với Khối Lái xe: bắt buộc nhập thêm Ngày hết hạn CCCD và đủ 4 ô Giấy phép lái xe (Số GPLX, Hạng bằng, Ngày cấp, Ngày hết hạn). Sau đó bấm nút xanh "Lưu & Tiếp nhận" là hoàn tất!',
      },
    ],
    tips: [
      'Vì sao nhân viên mới tạo hiện "Chưa có HĐ"? Ngày vào làm chính thức trên hệ thống được tính theo Ngày bắt đầu của Hợp đồng đầu tiên. Ngay sau khi bạn tạo hợp đồng cho nhân viên, Ngày vào làm và Trạng thái sẽ tự động cập nhật!',
      'Trường hợp 1 người vừa chạy xe vừa làm văn phòng: Hệ thống cho phép cùng 1 số CCCD có 1 hồ sơ Khối Lái xe và 1 hồ sơ Khối Văn phòng (chỉ chặn nếu tạo trùng 2 hồ sơ đang làm việc trong cùng 1 khối).',
    ],
  },
  {
    id: 'man-hinh-chi-tiet-1-nhan-vien',
    menuOrder: 'Menu 04 — Chi tiết',
    sidebarGroup: 'Bên trong Hồ sơ 1 Nhân viên',
    category: 'HR',
    menuName: 'Chi tiết Hồ sơ 1 Nhân viên (7 Tab, Điều chuyển & Nghỉ việc)',
    purpose: 'Mở ra khi bạn nhấp đúp vào tên một nhân viên — Quản lý trọn vòng đời từ lúc vào làm đến lúc điều chuyển hoặc nghỉ việc.',
    href: '/employees',
    icon: ArrowRightLeft,
    whatItShows: [
      'Thanh thông tin tóm tắt trên cùng: Mã NV, Họ tên, Chi nhánh, Khu vực, Phòng ban, Chức vụ, Vị trí và 3 nút nghiệp vụ lớn ở góc phải.',
      '7 Tab thông tin chuyên sâu bên dưới: (1) Thông tin Cá nhân & CCCD/GPLX, (2) Hợp đồng lao động, (3) Tài liệu đính kèm (file scan CCCD, bằng lái, đơn từ...), (4) Đồng phục đã nhận, (5) Bảo hiểm xã hội, (6) Quá trình công tác, (7) Lịch sử thao tác.',
    ],
    whatYouCanDo: [
      'Bấm "Chỉnh sửa / bổ sung hồ sơ": Cập nhật SĐT, địa chỉ, hạn bằng lái GPLX mới, học vấn, email... (Lưu ý: Mã NV, Họ tên và Tổ chức/Phòng ban được khóa cố định để tránh sửa nhầm; muốn đổi phòng ban/chức vụ hãy dùng nút Điều chuyển).',
      'Tải file đính kèm (ảnh chụp CCCD, GPLX, sơ yếu lý lịch PDF/ảnh) vào Tab "Tài liệu đính kèm" và xem trực tiếp trên web.',
      'Lập "Quyết định Điều chuyển / Bổ nhiệm" khi nhân viên đổi phòng ban, đổi chi nhánh hoặc lên chức.',
      'Thực hiện quy trình "Xác nhận Công nợ & Nghỉ việc" khi nhân sự xin nghỉ hoặc bị sa thải.',
    ],
    howToCreateTitle: 'Cách Điều chuyển phòng ban & Cách cho Nhân viên Nghỉ việc',
    howToCreateSteps: [
      {
        stepTitle: '[Khi đổi Phòng ban / Chức vụ / Chi nhánh] Bấm nút xanh "Quyết định Điều chuyển / Bổ nhiệm"',
        detail:
          'Chọn Điều chuyển hoặc Bổ nhiệm, chọn Ngày hiệu lực, chọn Chi nhánh / Phòng ban / Chức vụ / Vị trí mới rồi bấm Xác nhận. Lịch sử sẽ tự lưu vào Tab "Quá trình công tác".',
      },
      {
        stepTitle: '[Khi Nhân viên Nghỉ việc — Bước 1] Bấm nút "Xác nhận Công nợ & Nghỉ việc"',
        detail:
          'Bấm "Bắt đầu Xác nhận Công nợ" để chuyển trạng thái nhân viên sang "Đang xác nhận công nợ" trong lúc chờ các bộ phận kiểm tra xe, đồng phục, tiền tạm ứng. (Nếu nhân viên xin đi làm lại, có nút "Hủy xác nhận công nợ" để khôi phục ngay).',
      },
      {
        stepTitle: '[Khi Nhân viên Nghỉ việc — Bước 2 & 3] Chốt nghỉ việc hoặc Cho nghỉ ngay',
        detail:
          'Tải file Biên bản xác nhận công nợ lên (hoặc chọn trường hợp không phát sinh công nợ cần xác nhận), chọn hình thức "Nghỉ việc" hoặc "Sa thải", nhập Ngày nghỉ chính thức & Lý do -> Hoàn tất! (Nếu nhân viên này có tài khoản đăng nhập phần mềm, tài khoản đó cũng sẽ tự động khóa ngay lập tức).',
      },
    ],
  },
  {
    id: 'menu-nhan-vien-da-nghi-viec',
    menuOrder: 'Menu 05',
    sidebarGroup: 'Nhóm: Quản lý Nhân sự',
    category: 'HR',
    menuName: 'Nhân viên đã nghỉ việc',
    purpose: 'Kho lưu trữ toàn bộ hồ sơ đã nghỉ việc / sa thải — Nơi xem lại công nợ cũ và in Quyết định Nghỉ việc / Sa thải.',
    href: '/resigned-employees',
    icon: UserMinus,
    whatItShows: [
      'Danh sách riêng toàn bộ nhân sự đã chấm dứt làm việc (tách biệt hoàn toàn để không làm rối danh sách nhân viên đang làm).',
      'Hiển thị rõ: Mã NV, Họ tên, Phòng ban/Khối trước khi nghỉ, Ngày nghỉ việc, Hình thức nghỉ (Nghỉ việc theo đơn / Sa thải kỷ luật), Lý do nghỉ và Trạng thái biên bản công nợ.',
    ],
    whatYouCanDo: [
      'Tra cứu lại lịch sử của nhân sự cũ khi họ nộp hồ sơ xin vào làm lại hoặc khi cần đối chiếu hồ sơ.',
      'Xem trước khổ giấy A4 và xuất file Word (.DOCX) hoặc PDF (.PDF) cho: Biên bản xác nhận công nợ, Quyết định Nghỉ việc, hoặc Quyết định Sa thải.',
      'Mở lại hồ sơ 7 Tab của nhân viên cũ để xem hoặc tải các giấy tờ đã đính kèm trước đây.',
    ],
    howToCreateTitle: 'Cách xuất & in Quyết định Nghỉ việc / Sa thải',
    howToCreateSteps: [
      {
        stepTitle: 'Tìm nhân viên trong danh sách "Nhân viên đã nghỉ việc"',
        detail: 'Gõ Tên, Mã NV hoặc Số CCCD vào ô tìm kiếm để lọc nhanh.',
      },
      {
        stepTitle: 'Bấm nút "Xuất QĐ Nghỉ việc" (hoặc "Xuất QĐ Sa thải") trên dòng nhân viên',
        detail:
          'Cửa sổ soạn & xem trước văn bản mở ra với thông tin nhân viên, chức vụ, ngày nghỉ và người đại diện ký đã được điền sẵn.',
      },
      {
        stepTitle: 'Kiểm tra bản xem trước A4 -> Bấm "Tải file DOCX" hoặc "Xuất PDF"',
        detail:
          'Bạn có thể kiểm tra/điền Số quyết định, Ngày ký, chọn mẫu văn bản phù hợp rồi bấm tải file Word hoặc PDF chuẩn định dạng về để in trình ký.',
      },
    ],
    tips: [
      'Bạn không tạo mới trực tiếp ở menu này — khi một nhân viên hoàn tất thủ tục nghỉ việc ở Menu "Hồ sơ nhân viên", hồ sơ của họ sẽ tự động chuyển sang đây.',
    ],
  },
  {
    id: 'menu-bao-hiem-xa-hoi',
    menuOrder: 'Menu 06',
    sidebarGroup: 'Nhóm: Quản lý Nhân sự',
    category: 'HR',
    menuName: 'Bảo hiểm xã hội',
    purpose: 'Theo dõi danh sách nhân viên tham gia BHXH, mã số sổ BHXH, lịch sử tăng/giảm mức đóng và báo giảm khi nghỉ.',
    href: '/social-insurance',
    icon: ShieldCheck,
    whatItShows: [
      '3 thẻ thống kê tổng quan: Tổng nhân viên tham gia BHXH, Số người đang đóng thực tế và Số người đã ngừng tham gia (chốt sổ).',
      'Bảng danh sách sổ BHXH gồm: Nhân viên, Mã số BHXH, Ngày bắt đầu tham gia, Mức lương đóng BHXH hiện tại, Trạng thái (Đang tham gia / Đã ngừng) và Lịch sử các lần biến động.',
    ],
    whatYouCanDo: [
      'Tra cứu nhanh nhân viên nào đã có sổ BHXH, mức lương đang đóng bảo hiểm là bao nhiêu.',
      'Ghi nhận lịch sử báo Tăng mới, Báo giảm hoặc Điều chỉnh mức lương đóng BHXH theo từng đợt.',
      'Bấm "Xác nhận ngừng BHXH" khi nhân viên nghỉ việc để cập nhật ngày báo giảm và lưu lịch sử chốt sổ.',
    ],
    howToCreateTitle: 'Cách đăng ký Mã BHXH mới & Ghi nhận biến động',
    howToCreateSteps: [
      {
        stepTitle: 'Bấm nút xanh "+ Đăng ký Mã BHXH mới" (góc trên bên phải)',
        detail: 'Dùng khi nhân viên bắt đầu được công ty đóng bảo hiểm xã hội.',
      },
      {
        stepTitle: 'Chọn Nhân viên, nhập Mã số BHXH & Mức lương đóng (*)',
        detail:
          'Gõ tìm tên/mã nhân viên, nhập Mã số sổ BHXH (10 chữ số), Ngày bắt đầu tham gia, Mức lương đóng BHXH và ghi chú (nếu có) rồi bấm Lưu.',
      },
      {
        stepTitle: 'Khi có thay đổi mức đóng -> Bấm "Biến động BHXH (Tăng/Giảm/Lương)"',
        detail:
          'Chọn nhân viên, chọn Loại biến động (Điều chỉnh lương / Báo tăng / Báo giảm), Ngày hiệu lực và Mức lương áp dụng mới để hệ thống lưu trọn bộ lịch sử.',
      },
    ],
    tips: [
      'Mẹo nhanh: Ngay trong Tab "Bảo hiểm xã hội" bên trong Hồ sơ chi tiết của từng nhân viên cũng có sẵn nút đăng ký và nút "Xác nhận ngừng BHXH", bạn thao tác ở đâu dữ liệu cũng tự đồng bộ với nhau!',
    ],
  },

  // =========================================================================
  // NHÓM 3: HỢP ĐỒNG & BIỂU MẪU
  // =========================================================================
  {
    id: 'menu-hop-dong-phu-luc',
    menuOrder: 'Menu 07',
    sidebarGroup: 'Nhóm: Hợp đồng & Biểu mẫu',
    category: 'CONTRACTS',
    menuName: 'Hợp đồng & phụ lục',
    purpose: 'Tạo Hợp đồng thử việc, HĐ lao động, HĐ Hợp tác kinh doanh (HTKD) — Tự động trộn thông tin ra file Word / PDF để in ký.',
    href: '/contracts',
    icon: FileSignature,
    whatItShows: [
      'Bảng danh sách toàn bộ hợp đồng của đơn vị: Số hợp đồng, Nhân viên ký (kèm Mã NV), Loại hợp đồng (và thông tin loại xe / biển số nếu là HĐ HTKD), Ngày bắt đầu – Ngày hết hạn, Lương cơ bản / Lương trách nhiệm / Phụ cấp, Trạng thái (Còn hiệu lực / Đã hết hạn / Đã chấm dứt).',
      'Bộ lọc nhanh theo Loại hợp đồng, Trạng thái hiệu lực và ô tìm kiếm theo Số HĐ, Tên nhân viên hoặc Mã NV.',
    ],
    whatYouCanDo: [
      'Tạo hợp đồng mới cho nhân viên chỉ trong vài giây (hệ thống tự cấp Số hợp đồng chuẩn theo năm & mã công ty, tự tính Ngày kết thúc theo số tháng/năm).',
      'Bấm nút "Xem & Xuất" trên từng hợp đồng để xem trước bản in khổ A4 ngay trên màn hình, sau đó tải về file Word (.DOCX) hoặc file PDF (.PDF).',
      'Tích chọn nhiều ô vuông đầu dòng để tải hàng loạt nhiều hợp đồng cùng lúc thành 1 file nén (.ZIP).',
      'Bấm nút "Xuất Excel" ở góc trên để tải bảng tổng hợp toàn bộ danh sách hợp đồng ra Excel; bấm "Kết thúc" khi cần thanh lý hợp đồng trước hạn.',
    ],
    howToCreateTitle: 'Cách Tạo Hợp đồng mới & Xuất bản in Word / PDF',
    howToCreateSteps: [
      {
        stepTitle: 'Bấm nút xanh "+ Tạo Hợp đồng mới" (góc trên bên phải)',
        detail: 'Hoặc bạn cũng có thể bấm "+ Tạo hợp đồng" ngay trong Tab Hợp đồng của Hồ sơ nhân viên.',
      },
      {
        stepTitle: 'Chọn Nhân viên ký & Loại hợp đồng (*)',
        detail:
          'Chọn Nhân viên và Loại hợp đồng (HĐ Thử việc, HĐ Lao động xác định thời hạn, HĐ Hợp tác kinh doanh...). Hệ thống sẽ tự động sinh Số hợp đồng chuẩn theo đúng quy tắc của Công ty.',
      },
      {
        stepTitle: 'Chọn Ngày bắt đầu, Thời hạn & Nhập mức Lương khởi tạo',
        detail:
          'Chọn Ngày bắt đầu và Thời hạn (VD: 2 tháng, 12 tháng, hoặc Vô thời hạn -> Ngày kết thúc tự động tính). Nhập Lương cơ bản, Lương trách nhiệm, Phụ cấp ban đầu (nếu là HĐ Lao động/Thử việc) rồi bấm Lưu tạo hợp đồng.',
      },
      {
        stepTitle: 'Bấm "Xem & Xuất" để in hợp đồng trình ký',
        detail:
          'Trên dòng hợp đồng vừa tạo, bấm "Xem & Xuất" -> kiểm tra nội dung trên trang giấy A4 xem trước -> bấm "Tải DOCX" hoặc "Tải PDF". Toàn bộ tên tuổi, CCCD, địa chỉ, lương bằng số/bằng chữ và người đại diện chi nhánh đều đã được điền sẵn!',
      },
    ],
    tips: [
      'Tự động chuyển trạng thái thông minh: Khi hợp đồng đến qua ngày kết thúc, hệ thống tự động chuyển sang "Đã hết hạn". Khi tạo hợp đồng mới cho nhân viên, hợp đồng cũ cũng tự khép lại và cập nhật ngay vào Quá trình công tác.',
      'Lưu ý phân quyền bảo mật lương: Sau khi hợp đồng đã được lưu, chức năng sửa lại mức Lương & Phụ cấp trên hợp đồng chỉ mở cho Quản trị hệ thống. Nếu nhập sai lương lúc vừa tạo, nhân sự vui lòng báo Quản trị điều chỉnh.',
    ],
  },
  {
    id: 'menu-quan-ly-bieu-mau',
    menuOrder: 'Menu 08',
    sidebarGroup: 'Nhóm: Hợp đồng & Biểu mẫu',
    category: 'CONTRACTS',
    menuName: 'Quản lý Biểu mẫu',
    purpose: 'Tủ biểu mẫu dùng chung của Công ty — Nơi lưu và tải nhanh các mẫu Đơn xin nghỉ phép, Biên bản bàn giao, Bản cam kết...',
    href: '/form-templates',
    icon: FolderDown,
    whatItShows: [
      '3 thẻ thống kê tổng số biểu mẫu hiện có (chia theo định dạng Word/Excel và PDF).',
      'Danh sách các biểu mẫu trắng chuẩn của Công ty / Tập đoàn gồm: Tên biểu mẫu, Mã/Danh mục phân loại, Định dạng tệp (.DOCX, .XLSX, .PDF), Mô tả mục đích sử dụng và Ngày cập nhật.',
    ],
    whatYouCanDo: [
      'Tìm nhanh và bấm nút "Tải về" để lấy ngay mẫu đơn chuẩn (Đơn xin nghỉ việc, Đơn xin nghỉ phép, Biên bản bàn giao phương tiện, Mẫu xác nhận công nợ...) in cho nhân viên điền mà không sợ dùng nhầm mẫu cũ.',
      'Tải lên biểu mẫu hành chính - nhân sự mới của đơn vị để mọi người cùng sử dụng thống nhất.',
    ],
    howToCreateTitle: 'Cách tải biểu mẫu về dùng & Tải lên biểu mẫu mới',
    howToCreateSteps: [
      {
        stepTitle: '[Khi cần lấy mẫu in] Tìm tên mẫu -> Bấm nút "Tải xuống"',
        detail:
          'Gõ từ khóa (VD: "nghỉ phép", "bàn giao", "công nợ") vào ô tìm kiếm rồi bấm nút Tải xuống ở cuối dòng để mở file Word/Excel/PDF ngay trên máy.',
      },
      {
        stepTitle: '[Khi muốn thêm mẫu mới lên kho] Bấm "+ Tải lên Biểu mẫu mới"',
        detail:
          'Nhập Tên biểu mẫu dễ nhớ, chọn Danh mục phân loại, ghi mô tả ngắn gọn (dùng cho trường hợp nào) và chọn tệp từ máy tính (.docx, .xlsx, .pdf) rồi bấm Lưu.',
      },
    ],
  },

  // =========================================================================
  // NHÓM 4: KHO & CHI NHÁNH
  // =========================================================================
  {
    id: 'menu-kho-dong-phuc',
    menuOrder: 'Menu 09',
    sidebarGroup: 'Nhóm: Kho & Vật tư',
    category: 'INVENTORY_BRANCH',
    menuName: 'Kho đồng phục',
    purpose: 'Quản lý nhập - xuất - tồn kho đồng phục theo từng Size, cấp phát cho nhân viên và chuyển kho sang chi nhánh khác.',
    href: '/uniforms',
    icon: Shirt,
    whatItShows: [
      'Các Tab quản lý rõ ràng: (1) Tồn kho đồng phục theo từng loại áo/quần/phụ kiện & từng kích cỡ (Size S, M, L, XL, 2XL...), (2) Cảnh báo các Size đang tồn thấp dưới định mức, và (3) Nhật ký lịch sử Nhập kho / Cấp phát / Thu hồi / Điều chuyển.',
      'Số lượng tồn thực tế của từng Size tại đúng Chi nhánh bạn đang chọn.',
    ],
    whatYouCanDo: [
      'Nhập kho lô đồng phục mới về chi nhánh hoặc cộng thêm số lượng vào mặt hàng có sẵn.',
      'Cấp phát đồng phục cho nhân viên (hệ thống tự trừ tồn kho theo đúng Size và tự ghi vào Tab "Đồng phục đã nhận" trong Hồ sơ của nhân viên đó!), đồng thời in/tải Biên bản bàn giao đồng phục.',
      'Thu hồi lại đồng phục khi nhân viên đổi size hoặc trả lại đồ.',
      'Lập Phiếu Điều chuyển đồng phục từ kho chi nhánh mình gửi sang hỗ trợ chi nhánh/công ty khác, và Xuất báo cáo tồn kho + lịch sử Từ ngày – Đến ngày ra Excel.',
    ],
    howToCreateTitle: 'Cách Nhập kho mới & Cách Cấp phát đồng phục cho Nhân viên',
    howToCreateSteps: [
      {
        stepTitle: '[Nhập hàng về kho] Bấm "+ Nhập Kho Đồng Phục Mới" (hoặc "+ Nhập thêm")',
        detail:
          'Chọn Chi nhánh kho nhận, chọn Tên mặt hàng đồng phục, điền số lượng nhập cho từng Size (S, M, L, XL...), đặt mức cảnh báo tồn tối thiểu và đính kèm phiếu nhập (nếu có) -> Bấm Lưu nhập kho.',
      },
      {
        stepTitle: '[Phát đồ cho nhân viên] Bấm nút "Cấp Phát Nhân Viên"',
        detail:
          'Chọn Nhân viên nhận đồng phục, chọn Mặt hàng + Size còn tồn, nhập Số lượng cấp và Ngày cấp -> Bấm Xác nhận. Bạn có thể tải ngay Phiếu cấp phát để nhân viên ký nhận.',
      },
      {
        stepTitle: '[Chuyển sang chi nhánh khác] Bấm nút "Tạo Phiếu Điều Chuyển"',
        detail:
          'Kho gửi được điền sẵn là chi nhánh của bạn -> Chọn Công ty & Chi nhánh nhận hàng, chọn loại đồng phục, Size và số lượng chuyển rồi bấm Tạo phiếu.',
      },
    ],
  },
  {
    id: 'menu-quan-ly-chi-nhanh',
    menuOrder: 'Menu 10',
    sidebarGroup: 'Nhóm: Tổ chức & Hệ thống',
    category: 'INVENTORY_BRANCH',
    menuName: 'Quản lý Chi nhánh',
    purpose: 'Xem và cập nhật thông tin địa chỉ, liên hệ và Người đại diện / Người được ủy quyền đứng tên ký Hợp đồng tại chi nhánh.',
    href: '/branches',
    icon: Building2,
    whatItShows: [
      'Danh sách Chi nhánh trực thuộc phạm vi tài khoản của bạn gồm: Mã tiền tố chi nhánh (RG, PQ, VL, CT, BL, CM, AG, ST, HG...), Tên chi nhánh, Công ty chủ quản.',
      'Thông tin pháp lý hiển thị tự động lên Hợp đồng: Địa chỉ chi nhánh, Số điện thoại liên hệ, Họ tên & Chức vụ Người đại diện hoặc Người được ủy quyền ký hợp đồng (kèm Số văn bản ủy quyền).',
    ],
    whatYouCanDo: [
      'Kiểm tra xem thông tin Người đại diện ký hợp đồng và Địa chỉ chi nhánh hiện tại đã chính xác chưa trước khi xuất hàng loạt hợp đồng.',
      'Nhấp đúp vào dòng chi nhánh (hoặc bấm nút "Sửa") để cập nhật lại Địa chỉ, Số điện thoại, Email, Người đại diện / Người được ủy quyền và Số giấy ủy quyền mới khi chi nhánh có thay đổi nhân sự lãnh đạo.',
    ],
    howToCreateTitle: 'Cách cập nhật Người đứng tên ký Hợp đồng cho Chi nhánh',
    howToCreateSteps: [
      {
        stepTitle: 'Bấm nút "Sửa" ở cuối dòng Chi nhánh của bạn (hoặc nhấp đúp vào dòng)',
        detail: 'Cửa sổ thông tin chi nhánh sẽ mở ra.',
      },
      {
        stepTitle: 'Cập nhật Địa chỉ, SĐT và Thông tin Người ký Hợp đồng',
        detail:
          'Điền Địa chỉ văn phòng chi nhánh, SĐT và nhập Họ tên + Chức vụ Người đại diện (hoặc nếu ký thay theo ủy quyền thì nhập Họ tên Người được ủy quyền + Chức vụ + Số văn bản ủy quyền).',
      },
      {
        stepTitle: 'Bấm "Lưu thay đổi"',
        detail:
          'Ngay lập tức, toàn bộ Hợp đồng và Quyết định xuất ra sau đó của chi nhánh sẽ tự động in đúng tên Người đại diện / Ủy quyền mới này!',
      },
    ],
    tips: [
      'Đối với tài khoản Nhân sự chi nhánh, Mã tiền tố chi nhánh (VD: VL, RG, CT...) và Tên chi nhánh được khóa cố định để bảo vệ quy tắc đánh Mã nhân viên tự động. Việc thêm mới một chi nhánh hoàn toàn mới sẽ do Quản trị hệ thống thực hiện.',
    ],
  },

  // =========================================================================
  // NHÓM 5: DÀNH RIÊNG CHO QUẢN TRỊ HỆ THỐNG (CHỈ HIỆN VỚI SYSTEM ADMIN)
  // =========================================================================
  {
    id: 'admin-tai-khoan-thiet-bi',
    menuOrder: 'Quản trị 01',
    sidebarGroup: 'Menu Quản trị Hệ thống',
    category: 'ADMIN',
    adminOnly: true,
    menuName: 'Tài khoản & Thiết bị (+ Nút Chuyển TK)',
    purpose: 'Cấp tài khoản theo Mã nhân viên, phê duyệt máy tính đăng nhập, tự khóa khi nghỉ việc và chuyển nhanh sang góc nhìn User.',
    href: '/users',
    icon: UserCog,
    whatItShows: [
      'Bảng vàng trên cùng: Danh sách các yêu cầu phê duyệt thiết bị đăng nhập mới đang chờ (kèm mã đối chiếu NT-xxxx, tên máy, trình duyệt, IP).',
      'Bảng danh sách toàn bộ Tài khoản người dùng với các tab lọc nhanh: Tất cả, Quản trị & Nghiệp vụ, Chưa gắn Mã NV (màu cam), Đã khóa; hiển thị rõ Mã nhân viên liên kết, Vai trò, Phạm vi Công ty/Chi nhánh và Số máy đã duyệt.',
      'Bảng dưới cùng: Danh sách toàn bộ thiết bị & trình duyệt đã ghi nhận (Đang cấp phép cố định, Ca trực 8h, Đã thu hồi).',
    ],
    whatYouCanDo: [
      'Duyệt thiết bị mới cho nhân viên (Duyệt cố định lâu dài, Duyệt tạm ca trực 8h, Duyệt & thay thế máy cũ, hoặc Thu hồi đá phiên tức thì).',
      'Lọc tab "Chưa gắn Mã NV" để gắn bổ sung Mã nhân viên cho các tài khoản cũ — ngay khi nhân viên đó chuyển trạng thái "Đã nghỉ việc", tài khoản sẽ tự động khóa tức thì!',
      'Dùng nút "⇄ Chuyển TK" trên thanh điều hướng góc phải để vào trực tiếp bất kỳ tài khoản User nào kiểm tra phân quyền/dữ liệu rồi bấm "Về Admin" trong 1 chạm.',
    ],
    howToCreateTitle: 'Cách Tạo Tài khoản mới gắn liền Mã nhân viên',
    howToCreateSteps: [
      {
        stepTitle: 'Bấm nút "+ Thêm tài khoản" -> Chọn Mã nhân viên liên kết',
        detail:
          'Gõ Mã NV hoặc Họ tên vào ô "Chọn Mã nhân viên" đầu tiên -> Hệ thống tự động điền Họ và tên, Số điện thoại và Công ty của nhân sự đó.',
      },
      {
        stepTitle: 'Nhập Tên đăng nhập, Mật khẩu, Hạn mức thiết bị & Vai trò (*)',
        detail:
          'Chọn Vai trò: Nhân sự (HR), Quản trị công ty, Giám đốc (chỉ xem & ẩn HĐ), Ban kiểm soát (xem đa công ty), Marketing (chỉ truy cập trang Ứng cử viên toàn tập đoàn)...',
      },
      {
        stepTitle: 'Giới hạn Chi nhánh được phép quản lý & Bấm "Tạo tài khoản"',
        detail:
          'Tích chọn cụ thể 1 hoặc nhiều Chi nhánh mà nhân sự đó phụ trách (hoặc để toàn công ty) rồi lưu lại.',
      },
    ],
  },
  {
    id: 'admin-mau-hop-dong-bien-tron',
    menuOrder: 'Quản trị 02',
    sidebarGroup: 'Menu Quản trị Hệ thống',
    category: 'ADMIN',
    adminOnly: true,
    menuName: 'Khai báo Mẫu hợp đồng & Danh sách biến hợp đồng',
    purpose: 'Tải lên các mẫu file Word (.DOCX) cho từng loại Hợp đồng / Quyết định và tra cứu từ điển biến trộn tự động.',
    href: '/contract-templates',
    icon: FileCheck,
    whatItShows: [
      'Menu "Khai báo Mẫu hợp đồng": Danh sách toàn bộ file mẫu Word (.DOCX) đang áp dụng cho toàn Tập đoàn hoặc riêng từng Công ty / Chi nhánh theo từng loại (HĐ Thử việc, HĐ Lao động, HĐ HTKD, QĐ Nghỉ việc, QĐ Sa thải, Xác nhận công nợ).',
      'Menu "Danh sách biến hợp đồng": Bảng từ điển đầy đủ các thẻ biến {tenBien} kèm ví dụ minh họa và nút Copy 1 chạm.',
    ],
    whatYouCanDo: [
      'Tải mẫu Word hiện tại về máy để chỉnh sửa câu chữ, sau đó tải bản cập nhật mới lên áp dụng ngay mà không cần sửa code.',
      'Phân quyền mẫu hợp đồng riêng cho từng Công ty hoặc từng Chi nhánh cụ thể, bật/tắt trạng thái sử dụng của mẫu.',
      'Sao chép các biến thông minh từ từ điển biến (hỗ trợ cả biến lương trách nhiệm {responsibilitySalary}, đọc số thành chữ, in hoa...).',
    ],
    howToCreateTitle: 'Cách đưa một Mẫu Hợp đồng Word (.DOCX) mới lên hệ thống',
    howToCreateSteps: [
      {
        stepTitle: 'Chuẩn bị file Word (.docx) có chèn các biến {tenBien}',
        detail:
          'Mở menu "Danh sách biến hợp đồng", bấm copy các biến cần điền tự động (VD: {hoTen}, {maNhanVien}, {soCCCD}, {baseSalary}, {responsibilitySalary}...) dán vào đúng vị trí trên file Word.',
      },
      {
        stepTitle: 'Vào "Khai báo Mẫu hợp đồng" -> Bấm "+ Tải lên Mẫu mới"',
        detail:
          'Đặt tên mẫu rõ ràng, chọn Loại hợp đồng/Quyết định tương ứng, chọn phạm vi áp dụng (Toàn Tập đoàn hoặc chọn các Công ty / Chi nhánh cụ thể) và đính kèm file .docx -> Lưu.',
      },
    ],
  },
  {
    id: 'admin-cong-ty-danh-muc-nhat-ky',
    menuOrder: 'Quản trị 03',
    sidebarGroup: 'Menu Quản trị Hệ thống',
    category: 'ADMIN',
    adminOnly: true,
    menuName: 'Quản lý Công ty, Phòng ban, Danh mục, Điều chuyển Kho & Nhật ký',
    purpose: 'Quản trị cấu trúc tổ chức gốc của Tập đoàn, danh mục dùng chung và giám sát lịch sử thao tác toàn hệ thống.',
    href: '/companies',
    icon: FolderTree,
    whatItShows: [
      'Quản lý Công ty (/companies): Danh sách pháp nhân công ty thuộc Tập đoàn, mã số thuế, người đại diện pháp luật.',
      'Quản lý Phòng ban (/departments) & Quản lý Danh mục (/catalogs): Cây sơ đồ Phòng ban -> Chức vụ -> Vị trí công việc, danh mục Loại hợp đồng, Danh mục mặt hàng Đồng phục & Size.',
      'Điều chuyển Kho (/transfers) & Nhật ký Hệ thống (/audit-logs): Toàn bộ phiếu luân chuyển đồng phục liên chi nhánh và lịch sử truy vết ai đã thêm/sửa/xóa dữ liệu gì, vào lúc nào, từ IP nào.',
    ],
    whatYouCanDo: [
      'Thêm pháp nhân Công ty mới hoặc Chi nhánh mới kèm mã tiền tố 2–4 ký tự để cấp Mã nhân viên tự động.',
      'Khai báo thêm Phòng ban, Vị trí công việc mới hoặc mặt hàng Đồng phục mới cho toàn hệ thống.',
      'Kiểm tra Nhật ký Hệ thống (Audit Logs) khi cần tra cứu lại lịch sử thay đổi lương, xóa hợp đồng, đổi trạng thái nhân sự hay đăng nhập.',
    ],
    howToCreateTitle: 'Cách thêm Danh mục / Phòng ban / Mặt hàng đồng phục mới',
    howToCreateSteps: [
      {
        stepTitle: 'Mở "Quản lý Phòng ban" hoặc "Quản lý Danh mục"',
        detail:
          'Chọn đúng nhóm danh mục cần thêm (Phòng ban, Chức vụ, Vị trí công việc, Loại hợp đồng, hoặc Mặt hàng đồng phục).',
      },
      {
        stepTitle: 'Bấm nút "+ Thêm mới", điền Tên hiển thị & Phạm vi áp dụng',
        detail:
          'Nhập tên chuẩn xác, chọn áp dụng chung Toàn tập đoàn (hoặc riêng Công ty) rồi bấm Lưu — ngay lập tức các chi nhánh sẽ chọn được mục mới này trên biểu mẫu.',
      },
    ],
  },
];

const FAQ_ITEMS = [
  {
    q: '1. Khi Marketing nhập ứng viên mới cho chi nhánh tôi thì tôi xem và xử lý ở đâu?',
    a: 'Ngay khi Marketing nhập hoặc Import ứng viên thuộc chi nhánh của bạn, biểu tượng Chuông thông báo (🔔) ở góc trên bên phải màn hình sẽ hiện số đỏ. Bạn bấm vào Chuông (hoặc vào menu "Ứng cử viên"), gọi điện cho ứng viên rồi bấm nút "Đổi trạng thái" để chuyển sang "Đã liên hệ / Hẹn nộp" hoặc "Đã nộp hồ sơ". Khi ứng viên đã nộp hồ sơ, bạn bấm nút "Tạo HS NV" ngay trên dòng đó để mở sẵn biểu mẫu tiếp nhận nhân viên mới!',
  },
  {
    q: '2. Tại sao nhân viên mới tạo lại hiển thị trạng thái "Chưa có HĐ" và chưa có Ngày vào làm chính thức?',
    a: 'Theo quy chuẩn của Tập đoàn, Ngày vào làm chính thức được tính theo Ngày bắt đầu của Hợp đồng đầu tiên. Khi mới nhập lý lịch ở bước Tiếp nhận, hệ thống ghi nhận Ngày nhập lên app. Ngay khi bạn vào "Hợp đồng & phụ lục" tạo hợp đồng đầu tiên cho nhân viên đó, Ngày vào làm chính thức và loại Hợp đồng sẽ tự động cập nhật!',
  },
  {
    q: '3. Tại sao trong mục "Chỉnh sửa / bổ sung hồ sơ", tôi không sửa được Mã nhân viên, Họ tên, Phòng ban và cũng không sửa được Lương trên hợp đồng?',
    a: 'Để đảm bảo an toàn dữ liệu và phân quyền nội bộ: (1) Mã nhân viên, Họ tên và Tổ chức gốc được khóa không cho sửa tay ở tài khoản chi nhánh — khi nhân viên chuyển phòng ban, đổi chi nhánh hoặc thay đổi chức vụ, bạn bấm nút "Quyết định Điều chuyển / Bổ nhiệm" để hệ thống lưu lại lịch sử công tác chuẩn xác. (2) Mức Lương trên hợp đồng sau khi đã tạo chỉ tài khoản Quản trị hệ thống mới có quyền điều chỉnh; nếu nhập nhầm khi vừa tạo, bạn báo Quản trị hỗ trợ cập nhật.',
  },
  {
    q: '4. Có trường hợp 1 nhân sự vừa chạy xe (Lái xe) vừa kiêm nhiệm việc Văn phòng thì nhập cùng số CCCD được không?',
    a: 'Được! Hệ thống chỉ chặn khi tạo trùng 2 hồ sơ đang làm việc trong CÙNG 1 khối (ví dụ 2 hồ sơ cùng là Lái xe). Nếu nhân sự đó đang ở Khối Lái xe và kiêm nhiệm thêm công việc ở Khối Văn phòng, khi nhập CCCD hệ thống sẽ hiện bảng thông báo lịch sử để bạn xác nhận rồi vẫn cho phép tiếp nhận hồ sơ thứ 2 ở khối còn lại.',
  },
  {
    q: '5. Vì sao tôi không chọn được tên một nhân viên khi tạo Hợp đồng mới?',
    a: 'Hãy kiểm tra trạng thái hiện tại của nhân viên đó. Nếu nhân viên đang ở trạng thái "Đang xác nhận công nợ" hoặc "Đã nghỉ việc / Sa thải", hệ thống tự động khóa không cho ký thêm hợp đồng mới. Nếu nhân viên đổi ý không nghỉ việc nữa, bạn mở hồ sơ nhân viên đó -> vào "Xác nhận Công nợ & Nghỉ việc" -> bấm "Hủy xác nhận công nợ" để khôi phục trạng thái làm việc bình thường.',
  },
  {
    q: '6. Tại sao lần đầu đăng nhập trên máy tính lại hiện màn hình "Phòng chờ Phê duyệt Thiết bị" (mã NT-xxxx)?',
    a: 'Đây là lớp bảo mật chống người lạ ở bên ngoài đăng nhập trái phép dù biết mật khẩu. Khi đăng nhập lần đầu trên trình duyệt máy tính làm việc, bạn bấm nút "Sao chép thông tin gửi Zalo Admin" để Quản trị hệ thống bấm Duyệt 1 lần duy nhất. Sau khi đã được duyệt cố định, trình duyệt trên máy đó sẽ được ghi nhớ lâu dài, các lần sau bạn vào thẳng mà không cần duyệt lại (trừ khi bạn đổi sang trình duyệt khác hoặc xóa sạch cookie trình duyệt).',
  },
];

export default function UserGuidePage() {
  const [search, setSearch] = useState('');
  const [activeCategory, setActiveCategory] = useState<'ALL' | GuideCategory | 'FAQ'>('ALL');
  const [isSystemAdmin, setIsSystemAdmin] = useState<boolean>(() => {
    const me = peekClientCache('/api/auth/me');
    return Boolean(me?.user?.isSystemAdmin || me?.currentRole === 'SYSTEM_ADMIN');
  });

  useEffect(() => {
    cachedFetchJson('/api/auth/me', 30000)
      .then((me) => {
        setIsSystemAdmin(Boolean(me?.user?.isSystemAdmin || me?.currentRole === 'SYSTEM_ADMIN'));
      })
      .catch(() => {});
  }, []);

  const visibleMenus = useMemo(
    () => MENU_GUIDES.filter((item) => !item.adminOnly || isSystemAdmin),
    [isSystemAdmin]
  );

  const filteredMenus = useMemo(() => {
    const q = search.trim().toLowerCase();
    return visibleMenus.filter((item) => {
      if (activeCategory !== 'ALL' && activeCategory !== 'FAQ' && item.category !== activeCategory) {
        return false;
      }
      if (!q) return true;
      const haystack = [
        item.menuOrder,
        item.sidebarGroup,
        item.menuName,
        item.purpose,
        ...item.whatItShows,
        ...item.whatYouCanDo,
        item.howToCreateTitle,
        ...item.howToCreateSteps.map((s) => `${s.stepTitle} ${s.detail}`),
        ...(item.tips || []),
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [visibleMenus, search, activeCategory]);

  const filteredFaqs = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return FAQ_ITEMS;
    return FAQ_ITEMS.filter(
      (item) => item.q.toLowerCase().includes(q) || item.a.toLowerCase().includes(q)
    );
  }, [search]);

  const scrollToMenuCard = (id: string) => {
    if (activeCategory === 'FAQ') {
      setActiveCategory('ALL');
      setTimeout(() => {
        document.getElementById(`guide-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 60);
      return;
    }
    if (activeCategory !== 'ALL') {
      const target = visibleMenus.find((m) => m.id === id);
      if (target && target.category !== activeCategory) {
        setActiveCategory('ALL');
        setTimeout(() => {
          document.getElementById(`guide-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }, 60);
        return;
      }
    }
    document.getElementById(`guide-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const categoryTabs: { key: 'ALL' | GuideCategory | 'FAQ'; label: string }[] = [
    { key: 'ALL', label: `Tất cả Menu (${visibleMenus.length})` },
    {
      key: 'OVERVIEW',
      label: `Tổng quan & Sổ tay (${visibleMenus.filter((m) => m.category === 'OVERVIEW').length})`,
    },
    {
      key: 'HR',
      label: `Quản lý Nhân sự (${visibleMenus.filter((m) => m.category === 'HR').length})`,
    },
    {
      key: 'CONTRACTS',
      label: `Hợp đồng & Biểu mẫu (${visibleMenus.filter((m) => m.category === 'CONTRACTS').length})`,
    },
    {
      key: 'INVENTORY_BRANCH',
      label: `Kho & Chi nhánh (${visibleMenus.filter((m) => m.category === 'INVENTORY_BRANCH').length})`,
    },
    ...(isSystemAdmin
      ? [
          {
            key: 'ADMIN' as const,
            label: `Quản trị Hệ thống (${visibleMenus.filter((m) => m.category === 'ADMIN').length})`,
          },
        ]
      : []),
    { key: 'FAQ', label: `Câu hỏi thường gặp (${FAQ_ITEMS.length})` },
  ];

  return (
    <div className="space-y-6 pb-12">
      {/* 1. HERO HEADER & THANH CÔNG CỤ TRÊN CÙNG MÀN HÌNH */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 shadow-xs space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#F1F8E9] border border-[#C5E1A5] text-[#2E7D32] text-xs font-bold">
              <Sparkles className="w-3.5 h-3.5" />
              Cẩm nang Cầm tay chỉ việc theo từng Menu
            </div>
            <h1 className="text-xl sm:text-2xl font-bold text-slate-900 flex items-center gap-2.5">
              <HelpCircle className="w-7 h-7 text-[#689f38] shrink-0" />
              Hướng dẫn Sử dụng Phần mềm Quản trị Nhân sự Nam Thắng Group
            </h1>
            <p className="text-xs sm:text-sm text-slate-600 max-w-4xl leading-relaxed">
              Tài liệu được trình bày trực quan đúng theo thứ tự thanh Menu bên trái màn hình của bạn: mỗi Menu đều giải thích rõ{' '}
              <strong className="text-slate-800">1. Hiển thị nội dung gì</strong> →{' '}
              <strong className="text-[#2E7D32]">2. Làm được những việc gì</strong> →{' '}
              <strong className="text-slate-800">3. Thao tác Tạo mới / Xử lý từng bước như thế nào</strong>.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0 print:hidden">
            <a
              href="/api/user-guide/download?format=pdf"
              className="px-3.5 py-2.5 rounded-xl bg-[#8BC34A] hover:bg-[#7CB342] text-[#0F1F0E] font-bold text-xs flex items-center gap-2 shadow-2xs transition cursor-pointer"
            >
              <Download className="w-4 h-4" />
              Tải File PDF (Kèm hình chụp)
            </a>
            <a
              href="/api/user-guide/download?format=docx"
              className="px-3.5 py-2.5 rounded-xl border border-[#8BC34A] bg-[#F1F8E9] hover:bg-[#DCEDC8] text-[#1B5E20] font-bold text-xs flex items-center gap-2 shadow-2xs transition cursor-pointer"
            >
              <FileText className="w-4 h-4 text-[#2E7D32]" />
              Tải File Word (.DOCX)
            </a>
            <button
              type="button"
              onClick={() => window.print()}
              className="px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-bold text-xs flex items-center gap-2 shadow-2xs transition cursor-pointer"
            >
              <Printer className="w-4 h-4 text-[#558B2F]" />
              In trang này
            </button>
          </div>
        </div>

        {/* 3 nút trên thanh đỉnh màn hình ai cũng dùng mỗi ngày */}
        <div className="pt-4 border-t border-slate-100 space-y-2.5">
          <div className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
            <Compass className="w-4 h-4 text-[#689f38]" />
            Làm quen 3 nút quan trọng ở góc trên bên phải màn hình (Thanh công cụ chung):
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
            <div className="p-3.5 rounded-xl bg-[#F8FAFC] border border-slate-200 flex items-start gap-3">
              <div className="w-9 h-9 rounded-lg bg-[#F1F8E9] border border-[#C5E1A5] flex items-center justify-center text-[#2E7D32] shrink-0">
                <Building className="w-4 h-4" />
              </div>
              <div className="space-y-0.5 text-xs">
                <div className="font-bold text-slate-900">1. Ô chọn Công ty / Chi nhánh</div>
                <p className="text-slate-600 leading-relaxed">
                  Nếu bạn phụ trách nhiều chi nhánh, bấm vào đây để chuyển đơn vị làm việc. Mọi danh sách nhân viên, hợp đồng, kho đồng phục bên dưới sẽ tự lọc theo đơn vị đang chọn.
                </p>
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-[#F8FAFC] border border-slate-200 flex items-start gap-3">
              <div className="w-9 h-9 rounded-lg bg-red-50 border border-red-200 flex items-center justify-center text-red-600 shrink-0">
                <Bell className="w-4 h-4" />
              </div>
              <div className="space-y-0.5 text-xs">
                <div className="font-bold text-slate-900">2. Chuông Thông báo (🔔 Chấm đỏ)</div>
                <p className="text-slate-600 leading-relaxed">
                  Tự động báo đỏ khi có <strong>Ứng cử viên mới từ Marketing</strong>, công việc đến hẹn trong <strong>Sổ tay nhân sự</strong>, hoặc <strong>Hợp đồng / Bằng lái / CCCD</strong> sắp hết hạn. Bấm vào là nhảy tới đúng nơi cần xử lý!
                </p>
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-[#F8FAFC] border border-slate-200 flex items-start gap-3">
              <div className="w-9 h-9 rounded-lg bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-700 shrink-0">
                <KeyRound className="w-4 h-4" />
              </div>
              <div className="space-y-0.5 text-xs">
                <div className="font-bold text-slate-900">3. Đổi mật khẩu & Bảo mật máy tính</div>
                <p className="text-slate-600 leading-relaxed">
                  Bấm nút <strong>Đổi mật khẩu</strong> cạnh tên bạn để đổi mật khẩu riêng. Máy tính làm việc chỉ cần gửi mã <code className="font-mono font-bold text-slate-800">NT-xxxx</code> cho Admin duyệt lần đầu là được ghi nhớ cố định lâu dài.
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Sơ đồ nhảy nhanh đến từng Menu */}
        <div className="pt-4 border-t border-slate-100 space-y-2 print:hidden">
          <div className="text-xs font-bold text-slate-700">
            Mục lục nhanh — Bấm vào tên Menu bạn muốn xem hướng dẫn:
          </div>
          <div className="flex flex-wrap gap-1.5">
            {visibleMenus.map((m) => {
              const Icon = m.icon;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => scrollToMenuCard(m.id)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition cursor-pointer ${
                    m.adminOnly
                      ? 'bg-slate-100 hover:bg-slate-200 text-slate-700 border-slate-300'
                      : 'bg-[#F1F8E9]/70 hover:bg-[#DCEDC8] text-[#1B5E20] border-[#C5E1A5]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span>{m.menuName}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* 2. THANH LỌC NHÓM MENU & TÌM KIẾM TỪ KHÓA */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs flex flex-col xl:flex-row items-stretch xl:items-center justify-between gap-3 print:hidden sticky top-2 z-20">
        <div className="flex flex-wrap items-center gap-1.5">
          {categoryTabs.map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setActiveCategory(tab.key)}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                activeCategory === tab.key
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
          placeholder="Gõ việc cần tìm (VD: tạo hợp đồng, nghỉ việc, ứng viên, đồng phục...)"
          className="w-full xl:w-96 shrink-0"
        />
      </div>

      {/* 3. DANH SÁCH CHI TIẾT TỪNG MENU (3 CỘT TRỰC QUAN: HIỂN THỊ GÌ -> LÀM ĐƯỢC GÌ -> TẠO MỚI NTN) */}
      {activeCategory !== 'FAQ' && (
        <div className="space-y-5">
          {filteredMenus.length === 0 ? (
            <div className="bg-white rounded-xl border border-slate-200 p-10 text-center text-sm text-slate-500">
              Không tìm thấy mục hướng dẫn nào khớp với từ khóa &ldquo;{search}&rdquo;.
            </div>
          ) : (
            filteredMenus.map((item) => {
              const Icon = item.icon;
              return (
                <section
                  key={item.id}
                  id={`guide-${item.id}`}
                  className="scroll-mt-24 bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden break-inside-avoid"
                >
                  {/* Đầu thẻ Menu */}
                  <div className="px-5 py-4 bg-gradient-to-r from-[#F1F8E9] via-[#F8FAFC] to-white border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-start gap-3.5">
                      <div className="w-11 h-11 rounded-xl bg-white border border-[#AED581] shadow-2xs flex items-center justify-center text-[#2E7D32] shrink-0 mt-0.5">
                        <Icon className="w-5 h-5" />
                      </div>
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-[11px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded bg-[#2E7D32] text-white">
                            {item.menuOrder}
                          </span>
                          <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-white text-slate-600 border border-slate-200">
                            {item.sidebarGroup}
                          </span>
                          {item.adminOnly && (
                            <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-slate-800 text-white">
                              Chỉ Quản trị Hệ thống
                            </span>
                          )}
                        </div>
                        <h2 className="text-base sm:text-lg font-bold text-slate-900">
                          Menu: {item.menuName}
                        </h2>
                        <p className="text-xs text-slate-600 leading-relaxed">{item.purpose}</p>
                      </div>
                    </div>

                    <Link
                      href={item.href}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#8BC34A] hover:bg-[#7CB342] text-[#0F1F0E] font-bold text-xs shadow-2xs transition shrink-0 w-fit print:hidden"
                    >
                      <span>Mở Menu này</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </Link>
                  </div>

                  {/* Thân thẻ 3 cột trực quan */}
                  <div className="p-5 grid grid-cols-1 lg:grid-cols-12 gap-4">
                    {/* CỘT 1: HIỂN THỊ NỘI DUNG GÌ? */}
                    <div className="lg:col-span-4 rounded-xl bg-slate-50 border border-slate-200/90 p-4 flex flex-col space-y-3">
                      <div className="flex items-center gap-2 pb-2 border-b border-slate-200/80">
                        <span className="w-7 h-7 rounded-lg bg-sky-100 text-sky-700 flex items-center justify-center shrink-0">
                          <Eye className="w-4 h-4" />
                        </span>
                        <h3 className="text-xs font-extrabold uppercase tracking-wide text-slate-800">
                          1. Hiển thị nội dung gì?
                        </h3>
                      </div>
                      <ul className="space-y-2.5 text-xs text-slate-700 leading-relaxed">
                        {item.whatItShows.map((line, idx) => (
                          <li key={idx} className="flex items-start gap-2">
                            <span className="w-1.5 h-1.5 rounded-full bg-sky-600 shrink-0 mt-1.5" />
                            <span>{line}</span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    {/* CỘT 2: LÀM ĐƯỢC GÌ? */}
                    <div className="lg:col-span-4 rounded-xl bg-[#F1F8E9]/55 border border-[#C5E1A5] p-4 flex flex-col space-y-3">
                      <div className="flex items-center gap-2 pb-2 border-b border-[#C5E1A5]/70">
                        <span className="w-7 h-7 rounded-lg bg-[#DCEDC8] text-[#2E7D32] flex items-center justify-center shrink-0">
                          <Zap className="w-4 h-4" />
                        </span>
                        <h3 className="text-xs font-extrabold uppercase tracking-wide text-[#1B5E20]">
                          2. Bạn làm được những gì?
                        </h3>
                      </div>
                      <ul className="space-y-2.5 text-xs text-slate-800 leading-relaxed">
                        {item.whatYouCanDo.map((line, idx) => (
                          <li key={idx} className="flex items-start gap-2">
                            <CheckCircle2 className="w-3.5 h-3.5 text-[#2E7D32] shrink-0 mt-0.5" />
                            <span>{line}</span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    {/* CỘT 3: TẠO MỚI / THAO TÁC TỪNG BƯỚC NHƯ THẾ NÀO? */}
                    <div className="lg:col-span-4 rounded-xl bg-white border-2 border-[#8BC34A]/60 p-4 flex flex-col space-y-3 shadow-2xs">
                      <div className="flex items-center gap-2 pb-2 border-b border-slate-100">
                        <span className="w-7 h-7 rounded-lg bg-[#8BC34A] text-[#0F1F0E] flex items-center justify-center shrink-0">
                          <PlusCircle className="w-4 h-4" />
                        </span>
                        <div>
                          <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#2E7D32]">
                            3. Tạo mới / Thao tác thế nào?
                          </div>
                          <h3 className="text-xs font-bold text-slate-900">{item.howToCreateTitle}</h3>
                        </div>
                      </div>

                      <div className="space-y-3">
                        {item.howToCreateSteps.map((st, idx) => (
                          <div key={idx} className="flex items-start gap-2.5 text-xs">
                            <span className="px-1.5 py-0.5 rounded bg-[#2E7D32] text-white font-mono text-[10px] font-bold shrink-0 mt-0.5">
                              B{idx + 1}
                            </span>
                            <div className="space-y-0.5">
                              <div className="font-bold text-slate-900 leading-snug">{st.stepTitle}</div>
                              <p className="text-slate-600 leading-relaxed">{st.detail}</p>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Khung Mẹo & Lưu ý thực tế ở chân thẻ */}
                  {item.tips && item.tips.length > 0 && (
                    <div className="px-5 pb-5">
                      <div className="rounded-xl bg-amber-50/80 border border-amber-200 px-4 py-3 flex items-start gap-2.5 text-xs text-amber-950">
                        <Lightbulb className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                        <div className="space-y-1">
                          {item.tips.map((tip, i) => (
                            <p key={i} className="leading-relaxed">
                              <strong className="font-bold">Lưu ý thực tế:</strong> {tip}
                            </p>
                          ))}
                        </div>
                      </div>
                    </div>
                  )}
                </section>
              );
            })
          )}
        </div>
      )}

      {/* 4. CÂU HỎI THƯỜNG GẶP (FAQ) */}
      {(activeCategory === 'ALL' || activeCategory === 'FAQ') && (
        <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 shadow-xs space-y-4 break-inside-avoid">
          <div className="border-b border-slate-100 pb-3">
            <h2 className="text-base sm:text-lg font-bold text-slate-900 flex items-center gap-2">
              <CheckCircle2 className="w-5 h-5 text-[#689f38]" />
              Câu hỏi Thường gặp trong Quá trình Làm việc hằng ngày
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Giải đáp dễ hiểu các tình huống thực tế mà nhân sự chi nhánh hay gặp nhất.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {filteredFaqs.map((faq, index) => (
              <div
                key={index}
                className="p-4 rounded-xl bg-slate-50 border border-slate-200/80 space-y-1.5"
              >
                <div className="text-xs font-bold text-slate-900 flex items-start gap-2">
                  <ChevronRight className="w-4 h-4 text-[#2E7D32] shrink-0 mt-0.5" />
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
