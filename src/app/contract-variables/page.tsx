'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Braces, Check, Copy, Search } from 'lucide-react';
import { SearchableSelect } from '@/components/ui/SearchableSelect';
import { SearchBar } from '@/components/ui/SearchBar';
import { Button } from '@/components/ui/Button';

const variableGroups = [
  {
    title: 'Thông tin công ty, chi nhánh và người ký',
    items: [
      ['companyCode', 'Mã công ty (VD: NTAG, BGCM, NTBL, NTRG, NTVL, HHNT)'],
      ['maCongTy', 'Mã công ty (Tên biến tiếng Việt — VD: NTAG, BGCM, NTBL...)'],
      ['companyName', 'Tên công ty'], ['taxCode', 'Mã số thuế'], ['companyAddress', 'Địa chỉ công ty'],
      ['branchName', 'Tên chi nhánh của nhân viên'], ['branchAddress', 'Địa chỉ chi nhánh'],
      ['branchPhone', 'Số điện thoại chi nhánh'], ['branchEmail', 'Email chi nhánh'],
      ['representativeName', 'Người đại diện khai báo tại chi nhánh'],
      ['representativeTitle', 'Chức vụ người đại diện tại chi nhánh'],
      ['authorizedSignerName', 'Người được ủy quyền tại chi nhánh'],
      ['authorizedSignerTitle', 'Chức vụ người được ủy quyền tại chi nhánh'],
      ['authorizationDocument', 'Số văn bản ủy quyền của chi nhánh'],
      ['signerName', 'Người thực tế ký theo chi nhánh'],
      ['signerTitle', 'Chức vụ người ký'], ['signerBasis', 'Căn cứ ký hợp đồng'],
      ['TODAY', 'Ngày hiện tại dạng chữ (VD: ngày 11 tháng 11 năm 2026)'],
      ['TODAY_Short', 'Ngày hiện tại định dạng dd/MM/yyyy (VD: 11/11/2026)'],
    ],
  },
  {
    title: 'Thông tin nhân viên',
    items: [
      ['hoTen', 'Họ và tên'], ['maNhanVien', 'Mã nhân viên'], ['ngaySinh', 'Ngày sinh dạng chữ'],
      ['ngaySinhNgan', 'Ngày sinh dd/MM/yyyy'], ['gioiTinh', 'Giới tính'], ['danToc', 'Dân tộc'],
      ['tonGiao', 'Tôn giáo'], ['quocTich', 'Quốc tịch'], ['soDienThoai', 'Số điện thoại'],
      ['email', 'Email'], ['diaChiThuongTru', 'Địa chỉ thường trú'], ['diaChiTamTru', 'Địa chỉ tạm trú'],
      ['departmentName', 'Phòng ban'],
      ['positionName', 'Chức danh đầy đủ (kết hợp Chức vụ & Vị trí công việc)'],
      ['chucVu', 'Chức vụ / Cấp bậc riêng (VD: Trưởng Phòng, Phó Phòng, Nhân Viên...)'],
      ['viTriCongViec', 'Vị trí công việc chuyên môn riêng (VD: IT, Kế Toán, Lái Xe Điện...)'],
      ['khuVucCongTac', 'Khu vực công tác (VD: Rạch Giá, Phú Quốc, Vĩnh Long...)'],
      ['khoiNhanSuChiTiet', 'Khối nhân sự chi tiết (VD: Văn phòng Taxi điện, Lái xe Taxi điện...)'],
    ],
  },
  {
    title: 'CCCD và giấy phép lái xe',
    items: [
      ['soCccd', 'Số CCCD'],
      ['ngayCapCccd', 'Ngày cấp CCCD (dd/MM/yyyy)'],
      ['ngayCapCccdChu', 'Ngày cấp CCCD dạng chữ (ngày ... tháng ... năm ...)'],
      ['ngayHetHanCccd', 'Ngày hết hạn CCCD (dd/MM/yyyy)'],
      ['noiCapCccd', 'Nơi cấp CCCD'],
      ['soGiayPhepLaiXe', 'Số GPLX'],
      ['hangGiayPhepLaiXe', 'Hạng GPLX'],
      ['ngayCapGiayPhepLaiXe', 'Ngày cấp GPLX (dd/MM/yyyy)'],
      ['ngayHetHanGiayPhepLaiXe', 'Ngày hết hạn GPLX (dd/MM/yyyy)'],
      ['noiCapGiayPhepLaiXe', 'Nơi cấp GPLX'],
    ],
  },
  {
    title: 'Học vấn và tình trạng cá nhân',
    items: [
      ['trinhDoVanHoa', 'Trình độ văn hóa'], ['trinhDoDaoTao', 'Trình độ đào tạo'],
      ['noiDaoTao', 'Nơi đào tạo'], ['namTotNghiep', 'Năm tốt nghiệp'],
      ['loaiTotNghiep', 'Loại tốt nghiệp'], ['tinhTrangHonNhan', 'Tình trạng hôn nhân'],
    ],
  },
  {
    title: 'Thông tin hợp đồng và tiền lương',
    items: [
      ['contractNumber', 'Số hợp đồng'],
      ['loaiHopDong', 'Loại hợp đồng (VD: Hợp đồng lao động, Hợp đồng thử việc...)'],
      ['thoiHanHopDong', 'Thời hạn hợp đồng theo đơn vị đã chọn (VD: 2 tháng, 12 tháng, 1 năm, 2 năm, Không thời hạn)'],
      ['startDate', 'Ngày bắt đầu dạng chữ'],
      ['startDateShort', 'Ngày bắt đầu dd/MM/yyyy'], ['endDate', 'Ngày kết thúc dạng chữ'],
      ['endDateShort', 'Ngày kết thúc dd/MM/yyyy'], ['signDate', 'Ngày ký dạng chữ'],
      ['signDateShort', 'Ngày ký dd/MM/yyyy'], ['baseSalary', 'Lương cơ bản dạng số'],
      ['baseSalaryText', 'Lương cơ bản bằng chữ'],
      ['responsibilitySalary', 'Lương trách nhiệm dạng số'],
      ['responsibilitySalaryText', 'Lương trách nhiệm bằng chữ'],
      ['luongTrachNhiem', 'Lương trách nhiệm dạng số (Tên biến tiếng Việt)'],
      ['luongTrachNhiemText', 'Lương trách nhiệm bằng chữ (Tên biến tiếng Việt)'],
      ['1,07 * baseSalary', 'Công thức tính trực tiếp 1,07 × Lương cơ bản dạng số (VD: 5.350.000)'],
      ['1,07 * baseSalary | text', 'Công thức tính trực tiếp 1,07 × Lương cơ bản bằng chữ'],
      ['allowance', 'Phụ cấp dạng số'],
      ['allowanceText', 'Phụ cấp bằng chữ'],
      ['tongLuong', 'Tổng lương (Lương cơ bản + Lương trách nhiệm + Phụ cấp) dạng số'],
      ['tongLuongText', 'Tổng lương (Lương cơ bản + Lương trách nhiệm + Phụ cấp) bằng chữ'],
      ['baseSalary + responsibilitySalary + allowance', 'Công thức tính Tổng lương cơ bản + lương trách nhiệm + phụ cấp dạng số'],
      ['baseSalary + allowance', 'Công thức tính Tổng lương cơ bản + phụ cấp dạng số'],
      ['baseSalary + allowance | text', 'Công thức tính Tổng lương + phụ cấp bằng chữ'],
      ['ghiChuHopDong', 'Ghi chú hợp đồng'],
    ],
  },
  {
    title: 'Thông tin Tài sản & Phí quản lý (HĐ Hợp tác kinh doanh - HDHTKD)',
    items: [
      ['phanLoaiXe', 'Phân loại xe HTKD (Xe Công ty / Xe thương quyền trả góp / Xe thương quyền hợp tác / Xe Platform)'],
      ['hinhThucXe', 'Phân loại xe HTKD (Tên biến đồng nghĩa)'],
      ['loaiXe', 'Dòng xe / Loại xe trong bảng Tài sản HTKD (VD: LIMO GREEN, VF 5...)'],
      ['bienKiemSoat', 'Biển kiểm soát (VD: 68H-180.22)'],
      ['soKhung', 'Số khung (VD: RLLVFPNT0TH823460)'],
      ['soMay', 'Số máy (VD: ENBALB266130549)'],
      ['namSanXuat', 'Năm sản xuất - Năm SX (VD: 2026)'],
      ['namSx', 'Năm sản xuất - Tên biến viết tắt (VD: 2026)'],
      ['ghiChuXe', 'Ghi chú xe trong bảng Tài sản HTKD'],
      ['phiQuanLy', 'Phí quản lý dạng số (VD: 170.000)'],
      ['phiQuanLyText', 'Phí quản lý bằng chữ (VD: Một trăm bảy mươi nghìn đồng)'],
      ['phiQuanLyChu', 'Phí quản lý bằng chữ (Tên biến tiếng Việt)'],
    ],
  },
  {
    title: 'Thông tin Quyết định Nghỉ việc / Sa thải',
    items: [
      ['decisionNumber', 'Số Quyết định (VD: NV001/2026/QĐNV-NT hoặc QĐST-NT)'],
      ['soQuyetDinh', 'Số Quyết định (Tên biến tiếng Việt)'],
      ['issueDate', 'Ngày ban hành quyết định dạng chữ (ngày ... tháng ... năm ...)'],
      ['issueDateShort', 'Ngày ban hành quyết định dd/MM/yyyy'],
      ['ngayBanHanh', 'Ngày ban hành quyết định dd/MM/yyyy'],
      ['resignationDate', 'Ngày nghỉ việc / sa thải chính thức dạng chữ'],
      ['resignationDateShort', 'Ngày nghỉ việc / sa thải chính thức dd/MM/yyyy'],
      ['ngayNghiViec', 'Ngày nghỉ việc / sa thải chính thức dd/MM/yyyy'],
      ['ngayNghiViecTitle', 'Ngày nghỉ việc / sa thải dạng viết hoa đầu từ (VD: Ngày 10 Tháng 07 Năm 2026)'],
      ['joinDate', 'Ngày vào làm dạng chữ'],
      ['joinDateShort', 'Ngày vào làm dd/MM/yyyy'],
      ['ngayVaoLam', 'Ngày vào làm dd/MM/yyyy'],
      ['resignationType', 'Trạng thái chấm dứt HĐLĐ (Nghỉ việc / Sa thải)'],
      ['trangThaiNghiViec', 'Trạng thái chấm dứt HĐLĐ (Nghỉ việc / Sa thải)'],
      ['resignationReason', 'Lý do nghỉ việc / Hành vi vi phạm bị sa thải'],
      ['lyDoNghiViec', 'Lý do nghỉ việc / Hành vi vi phạm bị sa thải'],
      ['handoverDepartment', 'Bộ phận tiếp nhận bàn giao công việc & tài sản'],
      ['boPhanBanGiao', 'Bộ phận tiếp nhận bàn giao công việc & tài sản'],
    ],
  },
  {
    title: 'Thông tin Xác nhận Công nợ',
    items: [
      ['soPhieuCongNo', 'Số Biên bản / Phiếu xác nhận công nợ (VD: ST0001/2026/XNCN-NTBL)'],
      ['debtNumber', 'Số Biên bản / Phiếu xác nhận công nợ (Tiếng Anh)'],
      ['ngayXacNhan', 'Ngày lập xác nhận công nợ (dd/MM/yyyy)'],
      ['ngayXacNhanChu', 'Ngày lập xác nhận công nợ dạng chữ (ngày ... tháng ... năm ...)'],
      ['tinhTrangCongNo', 'Tình trạng công nợ (VD: Không còn công nợ tồn đọng / Còn công nợ cần thanh toán)'],
      ['soTienCongNo', 'Số tiền công nợ dạng số (VD: 0 hoặc 1.500.000)'],
      ['soTienCongNoChu', 'Số tiền công nợ bằng chữ'],
      ['noiDungCongNo', 'Nội dung chi tiết đối chiếu công nợ, tài sản, đồng phục'],
      ['boPhanDoiChieu', 'Các bộ phận phối hợp đối chiếu công nợ'],
    ],
  },
] as const;

export default function ContractVariablesPage() {
  const router = useRouter();
  const [authorized, setAuthorized] = useState(false);
  const [copied, setCopied] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedGroup, setSelectedGroup] = useState('ALL');

  useEffect(() => {
    fetch('/api/auth/me')
      .then((response) => response.json())
      .then((data) => {
        const allowed = Boolean(data.user?.isSystemAdmin || data.user?.roleInCompany === 'COMPANY_ADMIN');
        if (!allowed) router.replace('/');
        else setAuthorized(true);
      })
      .catch(() => router.replace('/login'));
  }, [router]);

  const copyVariable = async (name: string) => {
    const value = `{${name}}`;
    await navigator.clipboard.writeText(value);
    setCopied(name);
    window.setTimeout(() => setCopied(''), 1200);
  };

  const flattenedVariables = useMemo(() => {
    const rows: { groupTitle: string; name: string; upperName: string; description: string }[] = [];
    for (const group of variableGroups) {
      if (selectedGroup !== 'ALL' && group.title !== selectedGroup) continue;
      for (const [name, description] of group.items) {
        const upperName = name.includes(' ') || name.includes('|') ? `${name} | upper` : `${name}_UPPER`;
        rows.push({ groupTitle: group.title, name, upperName, description });
      }
    }
    const q = searchTerm.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter(
      (r) =>
        r.name.toLowerCase().includes(q) ||
        r.upperName.toLowerCase().includes(q) ||
        r.description.toLowerCase().includes(q) ||
        r.groupTitle.toLowerCase().includes(q)
    );
  }, [searchTerm, selectedGroup]);

  if (!authorized) return <div className="p-8 text-center text-[#64748B]">Đang kiểm tra quyền truy cập...</div>;

  return (
    <div className="space-y-5">
      <div className="bg-white rounded-xl border border-[#E2E8F0] p-5 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-[22px] leading-[30px] font-bold text-[#0F172A] flex items-center gap-2">
            <Braces className="w-6 h-6 text-[#2E7D32]" /> Danh sách Biến Hợp đồng & Biểu mẫu Word
          </h1>
          <p className="mt-1 text-xs sm:text-sm text-[#475569]">
            Bấm trực tiếp vào biến hoặc nút sao chép để dán vào mẫu Word (.docx).
          </p>
        </div>
      </div>

      <div className="bg-[#F1F8E9] border border-[#C5E1A5] rounded-xl p-4 text-xs text-[#1F2937] space-y-2">
        <div className="font-bold text-[#0F1F0E] text-sm">
          Mẹo định dạng & Tính toán công thức trực tiếp trong file Word:
        </div>
        <div>
          • <strong>Viết IN HOA 100%:</strong> Thêm{' '}
          <code className="bg-white px-1.5 py-0.5 rounded border border-[#C5E1A5] font-mono font-bold text-[#2E7D32]">
            _UPPER
          </code>{' '}
          hoặc{' '}
          <code className="bg-white px-1.5 py-0.5 rounded border border-[#C5E1A5] font-mono font-bold text-[#2E7D32]">
            |upper
          </code>{' '}
          (VD: <code className="font-mono font-semibold text-[#2E7D32]">{'{hoTen_UPPER}'}</code> →{' '}
          <strong>NGUYỄN VĂN A</strong>).
        </div>
        <div>
          • <strong>Tính công thức toán học bất kỳ ngay trong ngoặc nhọn:</strong> Bạn có thể dùng sẵn biến{' '}
          <code className="bg-white px-1.5 py-0.5 rounded border border-[#C5E1A5] font-mono font-bold text-[#2E7D32]">
            {'{luongHeSo107}'}
          </code>{' '}
          hoặc viết trực tiếp biểu thức{' '}
          <code className="bg-white px-1.5 py-0.5 rounded border border-[#C5E1A5] font-mono font-bold text-[#2E7D32]">
            {'{1,07 * baseSalary}'}
          </code>
          ,{' '}
          <code className="bg-white px-1.5 py-0.5 rounded border border-[#C5E1A5] font-mono font-bold text-[#2E7D32]">
            {'{0,85 * baseSalary}'}
          </code>
          ,{' '}
          <code className="bg-white px-1.5 py-0.5 rounded border border-[#C5E1A5] font-mono font-bold text-[#2E7D32]">
            {'{baseSalary + allowance}'}
          </code>
          ... (nếu muốn đọc thành chữ thêm{' '}
          <code className="bg-white px-1.5 py-0.5 rounded border border-[#C5E1A5] font-mono font-bold text-[#2E7D32]">
            |text
          </code>
          , VD:{' '}
          <code className="font-mono font-semibold text-[#2E7D32]">{'{1,07 * baseSalary | text}'}</code>).
        </div>
      </div>

      <div className="bg-white rounded-xl border border-[#E2E8F0] shadow-2xs overflow-hidden">
        <div className="p-4 border-b border-[#E2E8F0] bg-[#F8FAFC]/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3 flex-1">
            <SearchBar
              value={searchTerm}
              onSearch={setSearchTerm}
              placeholder="Tìm tên biến, ý nghĩa, nhóm dữ liệu..."
              className="flex-1 min-w-[260px] max-w-lg"
            />
            <div className="w-full sm:w-72">
              <SearchableSelect
                value={selectedGroup}
                options={[
                  { value: 'ALL', label: 'Tất cả nhóm biến' },
                  ...variableGroups.map((g) => ({ value: g.title, label: g.title })),
                ]}
                onChange={(val) => setSelectedGroup(val || 'ALL')}
              />
            </div>
          </div>
          <div className="text-xs text-[#64748B]">
            Tổng cộng <strong className="font-mono text-[#0F172A]">{flattenedVariables.length}</strong> biến
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[11px] font-bold text-[#475569] uppercase tracking-wider">
                <th className="px-4 py-3 whitespace-nowrap">Biến chuẩn</th>
                <th className="px-4 py-3 whitespace-nowrap">Biến IN HOA (100%)</th>
                <th className="px-4 py-3 min-w-[260px]">Ý nghĩa / Mô tả</th>
                <th className="px-4 py-3 whitespace-nowrap">Nhóm dữ liệu</th>
                <th className="px-4 py-3 text-right whitespace-nowrap">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F1F5F9] text-xs">
              {flattenedVariables.map((item) => (
                <tr
                  key={item.name}
                  onDoubleClick={() => copyVariable(item.name)}
                  className="hover:bg-[#F1F8E9]/60 transition-colors cursor-pointer"
                >
                  <td className="px-4 py-2.5 whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => copyVariable(item.name)}
                      className="font-mono font-bold text-[#2E7D32] bg-[#F1F8E9] border border-[#C5E1A5] px-2 py-1 rounded hover:bg-[#DCEDC8] transition cursor-pointer"
                      title={`Sao chép {${item.name}}`}
                    >
                      {`{${item.name}}`}
                    </button>
                  </td>
                  <td className="px-4 py-2.5 whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => copyVariable(item.upperName)}
                      className="font-mono font-semibold text-[#475569] bg-[#F8FAFC] border border-[#CBD5E1] px-2 py-1 rounded hover:border-[#8BC34A] hover:text-[#0F1F0E] transition cursor-pointer"
                      title={`Sao chép {${item.upperName}}`}
                    >
                      {`{${item.upperName}}`}
                    </button>
                  </td>
                  <td className="px-4 py-2.5 font-medium text-[#0F172A]">{item.description}</td>
                  <td className="px-4 py-2.5 text-[#64748B] whitespace-nowrap">{item.groupTitle}</td>
                  <td className="px-4 py-2.5 text-right whitespace-nowrap">
                    <div className="inline-flex items-center justify-end gap-1.5">
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => copyVariable(item.upperName)}
                      >
                        {copied === item.upperName ? 'Đã chép IN HOA' : 'Copy IN HOA'}
                      </Button>
                      <Button
                        variant="secondary"
                        size="sm"
                        leftIcon={
                          copied === item.name ? (
                            <Check className="w-3.5 h-3.5 text-[#2E7D32]" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )
                        }
                        onClick={() => copyVariable(item.name)}
                      >
                        {copied === item.name ? 'Đã chép' : 'Sao chép'}
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
