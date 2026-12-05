'use client';

import React from 'react';
import { formatVNDate } from '@/lib/date-format';
import { formatStaffSubGroupLabel } from '@/lib/db-value-map';
import {
  AlertTriangle,
  Building2,
  Calendar,
  CheckCircle2,
  Clock,
  ExternalLink,
  FileText,
  History,
  ShieldAlert,
  UserCheck,
  UserX,
  X,
} from 'lucide-react';

export interface CccdHistoryMatch {
  id: string;
  employeeCode: string;
  fullName: string;
  phone: string;
  email?: string;
  dob: string;
  gender?: string;
  ethnicity?: string;
  religion?: string;
  nationality?: string;
  maritalStatus?: string;
  addressPermanent?: string;
  addressCurrent?: string;
  cccdDate?: string;
  cccdPlace?: string;
  cccdExpiry?: string;
  driverLicenseNumber?: string;
  driverLicenseClass?: string;
  driverLicenseDate?: string;
  driverLicenseExpiry?: string;
  driverLicensePlace?: string;
  educationLevel?: string;
  trainingLevel?: string;
  trainingPlace?: string;
  graduationYear?: number | string | null;
  graduationType?: string;
  staffGroup: string;
  staffSubGroup?: string;
  workArea?: string;
  companyName: string;
  companyCode: string;
  branchName: string;
  branchCode: string;
  departmentName: string;
  positionName: string;
  jobTitleName?: string;
  joinDate: string;
  onboardingDate: string;
  status: string;
  isBlocking: boolean;
  isConcurrentOtherGroup?: boolean;
  isResigned: boolean;
  isTerminated: boolean;
  isDebtStatus: boolean;
  resignationCategoryLabel: string;
  resignationDate: string;
  resignationReason: string;
  debtNotes: string;
  contracts: {
    id: string;
    contractNumber: string;
    contractType: string;
    startDate: string;
    endDate: string;
    status: string;
  }[];
  histories: {
    id: string;
    effectiveDate: string;
    type: string;
    oldDeptName: string;
    newDeptName: string;
    oldPositionName: string;
    newPositionName: string;
    notes: string;
  }[];
}

interface CccdHistoryPopupModalProps {
  open: boolean;
  cccdNumber: string;
  matches: CccdHistoryMatch[];
  hasActiveBlocking: boolean;
  onClose: () => void;
  onConfirmContinue?: () => void;
}

function getHistoryTypeLabel(type: string, notes?: string) {
  switch (type) {
    case 'ONBOARDING':
      return 'Tiếp nhận nhân viên';
    case 'TRANSFER':
      return 'Điều chuyển công tác';
    case 'PROMOTION':
      return 'Bổ nhiệm / Thăng chức';
    case 'DEBT_CHECKING':
      return 'Chuyển trạng thái Đang xác nhận công nợ';
    case 'DEBT_CLEARED':
      return 'Hoàn thành xác nhận công nợ';
    case 'OFFBOARDING':
      if (notes && notes.toLowerCase().startsWith('sa thải')) {
        return 'Quyết định Sa thải / Chấm dứt HĐ';
      }
      return 'Xử lý Nghỉ việc';
    default:
      return type;
  }
}

function getContractStatusLabel(status: string) {
  switch (status) {
    case 'ACTIVE':
    case 'HOẠT ĐỘNG':
      return 'Đang hiệu lực';
    case 'EXPIRED':
    case 'HẾT HẠN':
      return 'Đã hết hạn';
    case 'TERMINATED':
    case 'ĐÃ CHẤM DỨT':
      return 'Đã chấm dứt';
    default:
      return status;
  }
}

export default function CccdHistoryPopupModal({
  open,
  cccdNumber,
  matches,
  hasActiveBlocking,
  onClose,
  onConfirmContinue,
}: CccdHistoryPopupModalProps) {
  if (!open || matches.length === 0) return null;

  return (
    <div className="fixed inset-0 bg-slate-900/65 backdrop-blur-[2px] flex items-center justify-center z-[70] p-4">
      <div className="bg-white rounded-2xl max-w-3xl w-full shadow-2xl border border-slate-200 max-h-[90vh] flex flex-col overflow-hidden animate-in fade-in zoom-in-95 duration-150">
        {/* Top Accent Bar */}
        <div
          className={`h-1.5 w-full shrink-0 ${
            hasActiveBlocking
              ? 'bg-red-600'
              : matches.some((m) => m.isTerminated)
              ? 'bg-red-500'
              : 'bg-amber-500'
          }`}
        />

        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-start justify-between gap-4 bg-slate-50/70 shrink-0">
          <div className="flex items-start gap-3">
            <div
              className={`p-2.5 rounded-xl shrink-0 border ${
                hasActiveBlocking || matches.some((m) => m.isTerminated)
                  ? 'bg-red-50 text-red-600 border-red-200'
                  : 'bg-amber-50 text-amber-600 border-amber-200'
              }`}
            >
              <ShieldAlert className="w-6 h-6" />
            </div>
            <div>
              <h3 className="text-base sm:text-lg font-bold text-slate-900">
                Cảnh báo Trùng Số CCCD & Lịch sử Công tác Nhân viên
              </h3>
              <p className="text-xs sm:text-sm text-slate-600 mt-0.5">
                Số CCCD <span className="font-mono font-bold text-slate-900 bg-slate-200/80 px-1.5 py-0.5 rounded">{cccdNumber}</span> đã có{' '}
                <span className="font-bold text-slate-900">{matches.length} hồ sơ</span> từng được ghi nhận trên hệ thống.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-slate-700 p-1.5 rounded-lg hover:bg-slate-200/60 transition cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="p-6 overflow-y-auto space-y-5 flex-1">
          {matches.map((item, idx) => (
            <div
              key={item.id}
              className="rounded-xl border border-slate-200 bg-white shadow-xs overflow-hidden space-y-0"
            >
              {/* Employee Summary Header */}
              <div className="px-4 py-3.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-slate-800 text-white text-xs font-bold">
                    {idx + 1}
                  </span>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono font-bold text-sm text-[#2E7D32] bg-[#F1F8E9] border border-[#C5E1A5] px-2 py-0.5 rounded">
                        {item.employeeCode}
                      </span>
                      <span className="font-bold text-slate-900 text-base">{item.fullName}</span>
                      <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-slate-200/80 text-slate-700">
                        {formatStaffSubGroupLabel(item.staffSubGroup, item.staffGroup)}
                      </span>
                    </div>
                    <div className="text-xs text-slate-500 mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
                      <span className="inline-flex items-center gap-1 font-medium text-slate-700">
                        <Building2 className="w-3.5 h-3.5 text-slate-400" />
                        {item.companyName || 'Công ty'} {item.branchName ? `— CN ${item.branchName}` : ''}
                        {item.workArea ? ` (KV: ${item.workArea})` : ''}
                      </span>
                      <span>
                        • {item.departmentName || 'Chưa phân phòng'} /{' '}
                        {[item.positionName, item.jobTitleName].filter(Boolean).join(' - ') || 'Chưa gán chức vụ'}
                      </span>
                      {item.phone && <span>• SĐT: {item.phone}</span>}
                    </div>
                  </div>
                </div>

                <a
                  href={`/employees/${item.id}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#33691e] hover:text-[#1b5e20] bg-[#f1f8e9] hover:bg-[#dcedc8] border border-[#c5e1a5] px-2.5 py-1.5 rounded-lg transition"
                >
                  <span>Xem hồ sơ gốc</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>

              <div className="p-4 space-y-4">
                {/* Highlighted Status & Resignation / Termination Reason Box */}
                {item.isTerminated ? (
                  <div className="rounded-xl border border-red-300 bg-red-50/90 p-3.5 flex items-start gap-3">
                    <UserX className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
                    <div className="space-y-1 text-xs sm:text-sm flex-1">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-bold text-red-800 uppercase tracking-wide">
                          Phân loại: BỊ SA THẢI / CHẤM DỨT HỢP ĐỒNG
                        </span>
                        {item.resignationDate && (
                          <span className="font-semibold text-red-700 bg-red-100 border border-red-200 px-2 py-0.5 rounded">
                            Ngày sa thải: {formatVNDate(item.resignationDate)}
                          </span>
                        )}
                      </div>
                      <div className="text-red-900 font-medium">
                        <span className="font-bold">Lý do sa thải: </span>
                        {item.resignationReason || 'Không ghi nhận lý do cụ thể'}
                      </div>
                    </div>
                  </div>
                ) : item.isResigned ? (
                  <div className="rounded-xl border border-amber-300 bg-amber-50/90 p-3.5 flex items-start gap-3">
                    <UserX className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                    <div className="space-y-1 text-xs sm:text-sm flex-1">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-bold text-amber-900 uppercase tracking-wide">
                          Phân loại: ĐÃ NGHỈ VIỆC
                        </span>
                        {item.resignationDate && (
                          <span className="font-semibold text-amber-800 bg-amber-100 border border-amber-200 px-2 py-0.5 rounded">
                            Ngày nghỉ việc: {formatVNDate(item.resignationDate)}
                          </span>
                        )}
                      </div>
                      <div className="text-amber-950 font-medium">
                        <span className="font-bold">Lý do nghỉ việc: </span>
                        {item.resignationReason || 'Không ghi nhận lý do cụ thể'}
                      </div>
                    </div>
                  </div>
                ) : item.isDebtStatus ? (
                  <div className="rounded-xl border border-blue-200 bg-blue-50/80 p-3.5 flex items-start gap-3">
                    <Clock className="w-5 h-5 text-blue-600 shrink-0 mt-0.5" />
                    <div className="space-y-1 text-xs sm:text-sm flex-1">
                      <div className="font-bold text-blue-900 uppercase tracking-wide">
                        Trạng thái: {item.resignationCategoryLabel}
                      </div>
                      <div className="text-blue-800">
                        Hồ sơ cũ đang trong quy trình xác nhận công nợ — hệ thống cho phép tạo mã nhân viên mới cho số CCCD này.
                      </div>
                      {item.debtNotes && (
                        <div className="text-blue-900 font-medium">
                          <span className="font-bold">Ghi chú công nợ: </span>
                          {item.debtNotes}
                        </div>
                      )}
                    </div>
                  </div>
                ) : item.isConcurrentOtherGroup ? (
                  <div className="rounded-xl border border-emerald-300 bg-emerald-50/90 p-3.5 flex items-start gap-3">
                    <UserCheck className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
                    <div className="space-y-1 text-xs sm:text-sm flex-1">
                      <div className="font-bold text-emerald-900 uppercase tracking-wide">
                        Trạng thái: ĐANG LÀM VIỆC KHÁC KHỐI ({formatStaffSubGroupLabel(item.staffSubGroup, item.staffGroup)}) — CHO PHÉP TẠO MÃ KIÊM NHIỆM
                      </div>
                      <div className="text-emerald-800 font-medium">
                        Nhân sự này hiện đang làm việc ở khối còn lại ({item.staffGroup === 'OFFICE' ? 'Văn phòng' : 'Lái xe'}). Hệ thống cho phép tạo thêm mã kiêm nhiệm khác khối (Văn phòng ↔ Lái xe) — bấm nút xác nhận bên dưới để tự động điền thông tin cá nhân và tiếp tục.
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="rounded-xl border border-red-300 bg-red-50 p-3.5 flex items-start gap-3">
                    <AlertTriangle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
                    <div className="space-y-1 text-xs sm:text-sm flex-1">
                      <div className="font-bold text-red-800 uppercase tracking-wide">
                        Trạng thái: ĐANG LÀM VIỆC CÙNG KHỐI ({formatStaffSubGroupLabel(item.staffSubGroup, item.staffGroup)})
                      </div>
                      <div className="text-red-700 font-medium">
                        Nhân viên này hiện đang làm việc ở cùng khối nhân sự ({item.staffGroup === 'OFFICE' ? 'Văn phòng' : 'Lái xe'}). Không thể tạo trùng 2 mã cùng khối — nếu tạo hồ sơ kiêm nhiệm (Văn phòng ↔ Lái xe), vui lòng đóng cửa sổ này và chọn Khối nhân sự còn lại ở Thẻ 1 trước.
                      </div>
                    </div>
                  </div>
                )}

                {/* Work Period Overview */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs bg-slate-50 p-3 rounded-lg border border-slate-200/80">
                  <div>
                    <span className="text-slate-500 block">Ngày vào làm:</span>
                    <span className="font-bold text-slate-800">
                      {item.joinDate ? formatVNDate(item.joinDate) : 'Chưa cập nhật'}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 block">Ngày kết thúc / Nghỉ việc:</span>
                    <span className="font-bold text-slate-800">
                      {item.resignationDate
                        ? formatVNDate(item.resignationDate)
                        : item.isResigned
                        ? 'Đã nghỉ việc'
                        : 'Đang công tác / Chờ XNCN'}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 block">Tổng số hợp đồng đã ký:</span>
                    <span className="font-bold text-slate-800">{item.contracts.length} hợp đồng</span>
                  </div>
                </div>

                {/* Contracts Timeline */}
                {item.contracts.length > 0 && (
                  <div className="space-y-2">
                    <h4 className="text-xs font-bold text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
                      <FileText className="w-3.5 h-3.5 text-[#558b2f]" />
                      Quá trình Hợp đồng ({item.contracts.length})
                    </h4>
                    <div className="border border-slate-200 rounded-lg overflow-hidden">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-slate-100 text-slate-600 font-semibold border-b border-slate-200">
                          <tr>
                            <th className="px-3 py-2">Số Hợp đồng</th>
                            <th className="px-3 py-2">Loại Hợp đồng</th>
                            <th className="px-3 py-2">Thời hạn</th>
                            <th className="px-3 py-2">Trạng thái</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {item.contracts.map((c) => (
                            <tr key={c.id} className="hover:bg-slate-50">
                              <td className="px-3 py-2 font-mono font-semibold text-slate-800">{c.contractNumber}</td>
                              <td className="px-3 py-2 text-slate-700">{c.contractType}</td>
                              <td className="px-3 py-2 text-slate-600">
                                {formatVNDate(c.startDate)} ➔ {c.endDate ? formatVNDate(c.endDate) : 'Không thời hạn'}
                              </td>
                              <td className="px-3 py-2">
                                <span
                                  className={`inline-flex px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                                    c.status === 'ACTIVE' || c.status === 'HOẠT ĐỘNG'
                                      ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                      : 'bg-slate-100 text-slate-600 border border-slate-200'
                                  }`}
                                >
                                  {getContractStatusLabel(c.status)}
                                </span>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {/* Employment Histories Timeline */}
                {item.histories.length > 0 && (
                  <div className="space-y-2">
                    <h4 className="text-xs font-bold text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
                      <History className="w-3.5 h-3.5 text-[#558b2f]" />
                      Lịch sử Quá trình Công tác & Biến động ({item.histories.length})
                    </h4>
                    <div className="space-y-2 pl-2 border-l-2 border-slate-200 ml-1.5">
                      {item.histories.map((h) => (
                        <div key={h.id} className="relative pl-3 text-xs space-y-0.5">
                          <div className="w-2 h-2 rounded-full bg-[#8BC34A] absolute -left-[5px] top-1.5" />
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono font-bold text-slate-700">
                              {h.effectiveDate ? formatVNDate(h.effectiveDate) : '-'}
                            </span>
                            <span
                              className={`font-bold ${
                                h.type === 'OFFBOARDING'
                                  ? 'text-red-700'
                                  : h.type === 'DEBT_CHECKING' || h.type === 'DEBT_CLEARED'
                                  ? 'text-blue-700'
                                  : 'text-slate-900'
                              }`}
                            >
                              {getHistoryTypeLabel(h.type, h.notes)}
                            </span>
                            {(h.newDeptName || h.newPositionName) && (
                              <span className="text-slate-500">
                                ({[h.newDeptName, h.newPositionName].filter(Boolean).join(' — ')})
                              </span>
                            )}
                          </div>
                          {h.notes && <div className="text-slate-600 italic">{h.notes}</div>}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>

        {/* Footer Actions */}
        <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="text-xs text-slate-600">
            {hasActiveBlocking ? (
              <span className="text-red-600 font-semibold">
                * Không thể tiếp tục tạo mới do đã có hồ sơ đang làm việc ở cùng khối nhân sự (nếu kiêm nhiệm Văn phòng ↔ Lái xe, hãy chọn Khối nhân sự khác ở Thẻ 1).
              </span>
            ) : matches.some((m) => m.isConcurrentOtherGroup) ? (
              <span className="text-emerald-700 font-semibold">
                * Đủ điều kiện tạo hồ sơ Kiêm nhiệm khác khối (Văn phòng ↔ Lái xe) — bấm xác nhận để điền thông tin &amp; tiếp tục.
              </span>
            ) : (
              <span className="text-emerald-700 font-semibold">
                * Hồ sơ cũ đã nghỉ việc / sa thải hoặc đang xác nhận công nợ — có thể tiếp tục tạo mã mới.
              </span>
            )}
          </div>
          <div className="flex items-center gap-2.5 ml-auto">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-xs sm:text-sm font-semibold text-slate-700 transition cursor-pointer"
            >
              {hasActiveBlocking ? 'Đóng & Kiểm tra lại' : 'Đóng'}
            </button>
            {!hasActiveBlocking && onConfirmContinue && (
              <button
                type="button"
                onClick={onConfirmContinue}
                className="px-4 py-2 rounded-lg bg-[#8BC34A] hover:bg-[#7cb342] text-slate-950 text-xs sm:text-sm font-bold shadow-xs flex items-center gap-1.5 transition cursor-pointer"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>
                  {matches.some((m) => m.isConcurrentOtherGroup)
                    ? 'Xác nhận Kiêm nhiệm — Điền thông tin & Tiếp tục'
                    : 'Đã xem lịch sử — Tiếp tục khai báo'}
                </span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
