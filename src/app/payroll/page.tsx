'use client';

import React, { useEffect, useState } from 'react';
import {
  DollarSign,
  Lock,
  Unlock,
  Download,
  FileText,
  CheckCircle2,
  AlertCircle,
  Plus,
  RefreshCw,
  Printer,
  Calendar,
} from 'lucide-react';
import SearchableSelect from '@/components/ui/SearchableSelect';
import { useConfirm } from '@/components/ui/ConfirmDialog';

export default function PayrollPage() {
  const { confirm } = useConfirm();
  const [data, setData] = useState<any>({ periods: [], activePeriod: null, currentItems: [] });
  const [loading, setLoading] = useState(true);
  const [selectedPaystub, setSelectedPaystub] = useState<any>(null);
  const [showGenerateModal, setShowGenerateModal] = useState(false);
  const [selectedMonth, setSelectedMonth] = useState(new Date().getMonth() + 1);
  const [selectedYear, setSelectedYear] = useState(new Date().getFullYear());
  const [calculating, setCalculating] = useState(false);
  const [togglingLock, setTogglingLock] = useState(false);
  const [notification, setNotification] = useState<{ title: string; message: string; type: 'success' | 'error' } | null>(null);

  const loadPayroll = (periodId?: string) => {
    setLoading(true);
    const url = periodId ? `/api/payroll?periodId=${periodId}` : '/api/payroll';
    fetch(url)
      .then((res) => res.json())
      .then((d) => {
        setData(d || { periods: [], activePeriod: null, currentItems: [] });
        setLoading(false);
      })
      .catch(() => setLoading(false));
  };

  useEffect(() => {
    loadPayroll();
  }, []);

  const handleGeneratePayroll = async (e: React.FormEvent) => {
    e.preventDefault();
    setCalculating(true);
    try {
      const res = await fetch('/api/payroll', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ month: selectedMonth, year: selectedYear }),
      });
      const result = await res.json();
      if (!res.ok) throw new Error(result.error || 'Tính toán thất bại');

      setShowGenerateModal(false);
      setNotification({
        title: 'Thành công',
        message: result.message || 'Đã tính toán bảng lương thành công',
        type: 'success',
      });
      loadPayroll(result.periodId);
    } catch (err: any) {
      setNotification({
        title: 'Lỗi tính lương',
        message: err.message || 'Không thể tính toán kỳ lương',
        type: 'error',
      });
    } finally {
      setCalculating(false);
    }
  };

  const handleToggleLock = async () => {
    if (!data.activePeriod) return;
    const isLocked = data.activePeriod.status === 'LOCKED';
    const ok = await confirm({
      title: isLocked ? 'Mở khóa kỳ lương' : 'Khóa kỳ lương',
      message: isLocked
        ? 'Bạn có muốn mở khóa kỳ lương này không?'
        : 'Bạn có chắc chắn muốn KHÓA kỳ lương này để tránh thay đổi dữ liệu?',
      variant: 'warning',
      confirmText: isLocked ? 'Mở khóa' : 'Khóa kỳ lương',
    });
    if (!ok) {
      return;
    }

    setTogglingLock(true);
    try {
      const res = await fetch('/api/payroll', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ periodId: data.activePeriod.id, lock: !isLocked }),
      });
      const result = await res.json();
      if (!res.ok) throw new Error(result.error || 'Không thể thay đổi trạng thái khóa');

      setNotification({
        title: 'Thông báo',
        message: isLocked ? 'Đã mở khóa kỳ lương thành công' : 'Đã khóa kỳ lương thành công',
        type: 'success',
      });
      loadPayroll(data.activePeriod.id);
    } catch (err: any) {
      setNotification({
        title: 'Lỗi',
        message: err.message || 'Lỗi xử lý',
        type: 'error',
      });
    } finally {
      setTogglingLock(false);
    }
  };

  const handleExportExcel = () => {
    if (!data.activePeriod) return;
    window.location.href = `/api/payroll/export?periodId=${data.activePeriod.id}`;
  };

  const handlePrintPaystub = () => {
    window.print();
  };

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-800 flex items-center gap-2 font-heading">
            <DollarSign className="w-6 h-6 text-[#689f38]" />
            Tính Lương, Phụ cấp & Phiếu lương
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {/* Period Selector Dropdown */}
          {data.periods && data.periods.length > 0 && (
            <div className="w-64">
              <SearchableSelect
                value={data.activePeriod?.id || ''}
                onChange={(val) => loadPayroll(val)}
                placeholder="Chọn kỳ lương..."
                options={data.periods.map((p: any) => ({
                  value: p.id,
                  label: `${p.name} ${p.status === 'LOCKED' ? '(Đã khóa)' : '(Dự thảo)'}`,
                }))}
              />
            </div>
          )}

          {/* Action Buttons */}
          <button
            onClick={() => setShowGenerateModal(true)}
            className="bg-[#8BC34A] hover:bg-[#7cb342] text-slate-950 font-bold px-4 py-2 rounded-xl text-xs shadow-xs flex items-center gap-1.5 cursor-pointer transition"
          >
            <Plus className="w-4 h-4" />
            Tính Lương Kỳ Mới
          </button>

          {data.activePeriod && (
            <>
              <button
                onClick={handleToggleLock}
                disabled={togglingLock}
                className={`px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition cursor-pointer border ${
                  data.activePeriod.status === 'LOCKED'
                    ? 'bg-amber-50 text-amber-800 border-amber-300 hover:bg-amber-100'
                    : 'bg-slate-100 text-slate-700 border-slate-300 hover:bg-slate-200'
                }`}
              >
                {data.activePeriod.status === 'LOCKED' ? (
                  <>
                    <Unlock className="w-3.5 h-3.5 text-amber-700" /> Mở khóa
                  </>
                ) : (
                  <>
                    <Lock className="w-3.5 h-3.5 text-slate-600" /> Khóa kỳ lương
                  </>
                )}
              </button>

              <button
                onClick={handleExportExcel}
                className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold px-3 py-2 rounded-xl text-xs shadow-xs flex items-center gap-1.5 cursor-pointer transition"
              >
                <Download className="w-3.5 h-3.5" /> Xuất Excel
              </button>
            </>
          )}
        </div>
      </div>

      {/* Main Table Card */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="p-4 border-b border-slate-100 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2">
          <div>
            <span className="font-bold text-slate-800 text-base">
              {data.activePeriod ? data.activePeriod.name : 'Bảng Lương'}
            </span>
            {data.activePeriod && (
              <span
                className={`ml-2 text-[11px] font-bold px-2.5 py-0.5 rounded-full ${
                  data.activePeriod.status === 'LOCKED'
                    ? 'bg-amber-100 text-amber-800 border border-amber-300'
                    : 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                }`}
              >
                {data.activePeriod.status === 'LOCKED' ? 'Đã khóa' : 'Dự thảo'}
              </span>
            )}
          </div>
          <span className="text-xs text-slate-500 font-mono">Đơn vị: VNĐ · Đã tính trừ BHXH & tăng ca</span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm text-slate-700">
            <thead className="bg-slate-50 text-xs font-semibold text-slate-500 uppercase tracking-wider border-b border-slate-200">
              <tr>
                <th className="px-4 py-3">Mã NV</th>
                <th className="px-4 py-3">Họ và tên</th>
                <th className="px-4 py-3">Chi nhánh</th>
                <th className="px-4 py-3">Lương cơ bản</th>
                <th className="px-4 py-3">Công thực tế</th>
                <th className="px-4 py-3">Tăng ca (OT)</th>
                <th className="px-4 py-3">Lương Thực nhận (NET)</th>
                <th className="px-4 py-3 text-right">Phiếu lương</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.currentItems && data.currentItems.length > 0 ? (
                data.currentItems.map((item: any) => (
                  <tr key={item.id} className="hover:bg-slate-50/50">
                    <td className="px-4 py-3 font-mono font-bold text-[#33691e]">
                      {item.employee?.employeeCode}
                    </td>
                    <td className="px-4 py-3 font-semibold text-slate-800">
                      {item.employee?.fullName}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">
                      {item.employee?.branch?.name || 'Trụ sở chính'}
                    </td>
                    <td className="px-4 py-3 font-mono text-slate-700">
                      {item.baseSalary.toLocaleString('vi-VN')} đ
                    </td>
                    <td className="px-4 py-3 font-bold text-slate-800">
                      {item.actualWorkDays} / {item.standardDays} công
                    </td>
                    <td className="px-4 py-3 font-mono text-amber-700">
                      +{item.overtimePay.toLocaleString('vi-VN')} đ
                      {item.overtimeHours > 0 && (
                        <span className="text-[11px] text-slate-400 block font-sans">
                          ({item.overtimeHours}h)
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 font-mono font-bold text-emerald-700 text-base">
                      {item.netSalary.toLocaleString('vi-VN')} đ
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        onClick={() => setSelectedPaystub(item)}
                        className="inline-flex items-center gap-1 text-xs font-bold text-slate-900 bg-[#8BC34A]/30 hover:bg-[#8BC34A] px-3 py-1.5 rounded-lg transition cursor-pointer"
                      >
                        <FileText className="w-3.5 h-3.5" /> Xem Phiếu
                      </button>
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={8} className="text-center py-12 text-slate-400">
                    {loading
                      ? 'Đang tải dữ liệu bảng lương...'
                      : 'Chưa có bảng lương nào trong kỳ này. Bấm "Tính Lương Kỳ Mới" để bắt đầu.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Generate Payroll Modal */}
      {showGenerateModal && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white max-w-md w-full rounded-2xl p-6 shadow-2xl space-y-4">
            <h2 className="text-lg font-bold text-slate-900 border-b border-slate-100 pb-3 font-heading">
              Tính Toán Bảng Lương Kỳ Mới
            </h2>
            <p className="text-xs text-slate-500">
              Hệ thống sẽ tổng hợp danh sách nhân viên đang làm việc, lấy mức lương hợp đồng, đối soát ngày công và tính tăng ca theo kỳ đã chọn.
            </p>

            <form onSubmit={handleGeneratePayroll} className="space-y-4 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Tháng tính lương</label>
                  <SearchableSelect
                    value={String(selectedMonth)}
                    onChange={(val) => setSelectedMonth(parseInt(val || '1'))}
                    placeholder="Chọn tháng..."
                    options={Array.from({ length: 12 }, (_, i) => i + 1).map((m) => ({
                      value: String(m),
                      label: `Tháng ${m.toString().padStart(2, '0')}`,
                    }))}
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Năm</label>
                  <input
                    type="number"
                    value={selectedYear}
                    onChange={(e) => setSelectedYear(parseInt(e.target.value))}
                    className="w-full border border-slate-300 rounded-xl px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowGenerateModal(false)}
                  className="border border-slate-300 rounded-xl px-4 py-2 text-sm font-semibold hover:bg-slate-50 cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={calculating}
                  className="bg-[#8BC34A] hover:bg-[#7cb342] text-slate-950 font-bold px-5 py-2 rounded-xl text-sm shadow-xs cursor-pointer transition flex items-center gap-1.5"
                >
                  <RefreshCw className={`w-4 h-4 ${calculating ? 'animate-spin' : ''}`} />
                  {calculating ? 'Đang tính toán...' : 'Bắt đầu tính lương'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Paystub Modal (Printable) */}
      {selectedPaystub && (
        <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 space-y-4 shadow-2xl border border-slate-200 print:m-0 print:p-0 print:border-0 print:shadow-none">
            <div className="border-b border-slate-100 pb-3 flex justify-between items-center print:hidden">
              <div>
                <h2 className="text-lg font-bold text-slate-900 font-heading">PHIẾU LƯƠNG CÁ NHÂN</h2>
                <p className="text-xs text-slate-500">{data.activePeriod?.name}</p>
              </div>
              <button
                onClick={() => setSelectedPaystub(null)}
                className="text-slate-400 hover:text-slate-600 font-bold p-1 cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="space-y-4 text-sm text-slate-700">
              <div className="bg-slate-50 p-4 rounded-xl flex justify-between items-center">
                <div>
                  <div className="font-bold text-slate-900 text-base">{selectedPaystub.employee?.fullName}</div>
                  <div className="text-xs text-slate-500 font-mono mt-0.5">
                    Mã NV: <strong>{selectedPaystub.employee?.employeeCode}</strong> · Chi nhánh: {selectedPaystub.employee?.branch?.name || 'Trụ sở chính'}
                  </div>
                </div>
                <span className="bg-emerald-100 text-emerald-800 text-xs font-bold px-2.5 py-1 rounded-full">
                  Chính thức
                </span>
              </div>

              <div className="space-y-2.5 text-xs">
                <div className="flex justify-between border-b border-slate-100 pb-1.5">
                  <span className="text-slate-600">Lương cơ bản hợp đồng:</span>
                  <span className="font-mono font-bold text-slate-900">
                    {selectedPaystub.baseSalary.toLocaleString('vi-VN')} đ
                  </span>
                </div>
                <div className="flex justify-between border-b border-slate-100 pb-1.5">
                  <span className="text-slate-600">Ngày công chuẩn / Thực tế:</span>
                  <span className="font-bold text-slate-800">
                    {selectedPaystub.actualWorkDays} / {selectedPaystub.standardDays} ngày
                  </span>
                </div>
                <div className="flex justify-between border-b border-slate-100 pb-1.5">
                  <span className="text-slate-600">Tiền lương tăng ca (OT):</span>
                  <span className="font-mono text-emerald-700 font-bold">
                    +{selectedPaystub.overtimePay.toLocaleString('vi-VN')} đ
                  </span>
                </div>
                <div className="flex justify-between border-b border-slate-100 pb-1.5">
                  <span className="text-slate-600">Phụ cấp & hỗ trợ:</span>
                  <span className="font-mono text-emerald-700 font-bold">
                    +{(selectedPaystub.allowance || 0).toLocaleString('vi-VN')} đ
                  </span>
                </div>
                <div className="flex justify-between border-b border-slate-100 pb-1.5">
                  <span className="text-slate-600">Khấu trừ BHXH (10.5%):</span>
                  <span className="font-mono text-red-700 font-bold">
                    -{Math.round(selectedPaystub.baseSalary * 0.105).toLocaleString('vi-VN')} đ
                  </span>
                </div>
              </div>

              <div className="bg-[#f1f8e9] border border-[#c5e1a5] p-4 rounded-xl flex justify-between items-center text-sm font-bold">
                <span className="text-[#2e4619]">THỰC LĨNH (NET SALARY):</span>
                <span className="text-[#33691e] text-xl font-mono">
                  {selectedPaystub.netSalary.toLocaleString('vi-VN')} VNĐ
                </span>
              </div>
            </div>

            <div className="flex justify-end gap-3 pt-3 border-t border-slate-100 print:hidden">
              <button
                onClick={() => setSelectedPaystub(null)}
                className="px-4 py-2 border border-slate-300 text-slate-600 rounded-xl text-xs font-semibold hover:bg-slate-50 cursor-pointer"
              >
                Đóng
              </button>
              <button
                onClick={handlePrintPaystub}
                className="px-4 py-2 bg-[#8BC34A] hover:bg-[#7cb342] text-slate-950 font-bold rounded-xl text-xs shadow-xs flex items-center gap-1.5 cursor-pointer transition"
              >
                <Printer className="w-4 h-4" /> In Phiếu Lương
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Notification Modal */}
      {notification && (
        <div className="fixed inset-0 bg-slate-900/60 z-50 flex items-center justify-center p-4 backdrop-blur-xs">
          <div className="bg-white max-w-sm w-full rounded-2xl p-6 shadow-2xl border border-slate-100 text-center space-y-4">
            <div
              className={`w-12 h-12 rounded-full flex items-center justify-center mx-auto ${
                notification.type === 'success' ? 'bg-emerald-100 text-emerald-600' : 'bg-red-100 text-red-600'
              }`}
            >
              {notification.type === 'success' ? (
                <CheckCircle2 className="w-6 h-6" />
              ) : (
                <AlertCircle className="w-6 h-6" />
              )}
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-800">{notification.title}</h3>
              <p className="text-xs text-slate-600 mt-1 leading-relaxed">{notification.message}</p>
            </div>
            <div className="pt-2">
              <button
                type="button"
                onClick={() => setNotification(null)}
                className="w-full bg-[#8BC34A] hover:bg-[#7cb342] text-slate-950 font-bold py-2.5 rounded-xl text-sm transition cursor-pointer"
              >
                Đồng ý
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
