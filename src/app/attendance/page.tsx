'use client';

import React, { useEffect, useState } from 'react';
import { Clock, Calendar, CheckCircle2, Lock, FileSpreadsheet, Plus } from 'lucide-react';
import SearchableSelect from '@/components/ui/SearchableSelect';
import { DateInput } from '@/components/ui/DateInput';
import { formatVNDate } from '@/lib/date-format';

export default function AttendancePage() {
  const [attendances, setAttendances] = useState<any[]>([]);
  const [employees, setEmployees] = useState<any[]>([]);
  const [workDate, setWorkDate] = useState(new Date().toISOString().split('T')[0]);
  const [showModal, setShowModal] = useState(false);
  const [formData, setFormData] = useState({
    employeeId: '',
    checkIn: '08:00',
    checkOut: '17:00',
    status: 'NORMAL',
  });

  const fetchAttendance = () => {
    fetch(`/api/attendance?workDate=${workDate}`)
      .then((res) => res.json())
      .then((data) => setAttendances(Array.isArray(data) ? data : []))
      .catch(() => setAttendances([]));
  };

  useEffect(() => {
    fetchAttendance();
    fetch('/api/employees')
      .then((res) => res.json())
      .then((data) => setEmployees(Array.isArray(data) ? data : []))
      .catch(() => setEmployees([]));
  }, [workDate]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch('/api/attendance', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...formData, workDate }),
    });
    if (res.ok) {
      setShowModal(false);
      fetchAttendance();
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-800 flex items-center gap-2">
            <Clock className="w-6 h-6 text-[#689f38]" />
            Chấm công & Quản lý Ca làm việc
          </h1>
        </div>
        <div className="flex items-center gap-3">
          <DateInput
            value={workDate}
            onChange={(e) => setWorkDate(e.target.value)}
            className="w-40 px-3 py-2 border border-slate-300 rounded-lg text-sm text-slate-800 font-semibold focus:ring-2 focus:ring-[#8BC34A]"
          />
          <button
            onClick={() => setShowModal(true)}
            className="bg-[#8BC34A] hover:bg-[#7cb342] text-slate-950 font-bold px-4 py-2 rounded-lg font-semibold text-sm shadow-sm flex items-center gap-2"
          >
            <Plus className="w-4 h-4" />
            Điểm danh thủ công
          </button>
        </div>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="p-4 border-b border-slate-100 flex justify-between items-center text-sm font-semibold text-slate-700">
          <span>Bảng Chấm công Ngày: <strong className="text-[#33691e]">{formatVNDate(workDate)}</strong></span>
          <span className="text-xs bg-slate-100 text-slate-600 px-2.5 py-1 rounded">
            Tổng ghi nhận: {attendances.length} nhân viên
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm text-slate-700">
            <thead className="bg-slate-50 text-xs font-semibold text-slate-500 uppercase tracking-wider border-b border-slate-200">
              <tr>
                <th className="px-4 py-3">Mã NV</th>
                <th className="px-4 py-3">Họ và tên</th>
                <th className="px-4 py-3">Giờ vào (Check-in)</th>
                <th className="px-4 py-3">Giờ ra (Check-out)</th>
                <th className="px-4 py-3">Công tính</th>
                <th className="px-4 py-3">Trạng thái</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {attendances.length > 0 ? (
                attendances.map((att) => (
                  <tr key={att.id} className="hover:bg-slate-50/50">
                    <td className="px-4 py-3 font-mono font-bold text-[#33691e]">{att.employee?.employeeCode}</td>
                    <td className="px-4 py-3 font-semibold text-slate-800">{att.employee?.fullName}</td>
                    <td className="px-4 py-3 font-mono text-slate-700">{att.checkIn || '-'}</td>
                    <td className="px-4 py-3 font-mono text-slate-700">{att.checkOut || '-'}</td>
                    <td className="px-4 py-3 font-bold text-slate-800">{att.workDays} công</td>
                    <td className="px-4 py-3">
                      <span className="bg-emerald-100 text-emerald-800 text-xs px-2 py-0.5 rounded font-semibold">
                        {att.status}
                      </span>
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={6} className="text-center py-8 text-slate-400">
                    Chưa có dữ liệu chấm công cho ngày này. Hãy bấm điểm danh thủ công!
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {showModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-xl max-w-md w-full p-6 space-y-4 shadow-xl border border-slate-200">
            <h2 className="text-lg font-bold text-slate-800">Điểm danh / Điều chỉnh Công ({formatVNDate(workDate)})</h2>
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Nhân viên *</label>
                <SearchableSelect
                  value={formData.employeeId}
                  onChange={(val) => setFormData({ ...formData, employeeId: val })}
                  placeholder="-- Chọn Nhân viên --"
                  options={[
                    { value: '', label: '-- Chọn Nhân viên --' },
                    ...employees.map((emp) => ({
                      value: emp.id,
                      label: `${emp.fullName} (${emp.employeeCode})`,
                    })),
                  ]}
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Giờ vào</label>
                  <input
                    type="time"
                    value={formData.checkIn}
                    onChange={(e) => setFormData({ ...formData, checkIn: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm text-slate-800"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Giờ ra</label>
                  <input
                    type="time"
                    value={formData.checkOut}
                    onChange={(e) => setFormData({ ...formData, checkOut: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm text-slate-800"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Trạng thái công</label>
                <SearchableSelect
                  value={formData.status}
                  onChange={(val) => setFormData({ ...formData, status: val || 'NORMAL' })}
                  placeholder="Chọn trạng thái..."
                  options={[
                    { value: 'NORMAL', label: 'Đủ ngày công (Bình thường)' },
                    { value: 'LATE', label: 'Đi muộn / Về sớm' },
                    { value: 'OVERTIME', label: 'Có tăng ca' },
                    { value: 'LEAVE', label: 'Nghỉ phép' },
                  ]}
                />
              </div>

              <div className="flex justify-end gap-3 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-4 py-2 border border-slate-300 text-slate-600 rounded-lg text-sm font-medium hover:bg-slate-50"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-[#8BC34A] hover:bg-[#7cb342] text-slate-950 font-bold rounded-lg text-sm font-semibold shadow-sm"
                >
                  Lưu điểm danh
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
