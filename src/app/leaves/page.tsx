'use client';

import React, { useEffect, useState, useMemo } from 'react';
import SearchableSelect from '@/components/SearchableSelect';
import { SearchBar } from '@/components/ui/SearchBar';
import { DateInput } from '@/components/ui/DateInput';
import { formatVNDate } from '@/lib/date-format';
import {
  CalendarDays,
  Plus,
  CheckCircle2,
  XCircle,
  Clock,
  Briefcase,
  MapPin,
  Users,
  Search,
  Check,
  AlertCircle,
  Sun,
  Sunrise,
  Sunset,
} from 'lucide-react';

export default function LeavesPage() {
  const [activeTab, setActiveTab] = useState<'LEAVES' | 'TRIPS'>('LEAVES');
  const [leaves, setLeaves] = useState<any[]>([]);
  const [trips, setTrips] = useState<any[]>([]);
  const [employees, setEmployees] = useState<any[]>([]);
  const [leaveTypes, setLeaveTypes] = useState<any[]>([]);
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [search, setSearch] = useState('');

  // Modal states
  const [showLeaveModal, setShowLeaveModal] = useState(false);
  const [showTripModal, setShowTripModal] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  // Form states - Tinh gọn: chỉ cần nhân viên, thời gian (có nửa ngày), lý do
  const [leaveForm, setLeaveForm] = useState({
    employeeId: '',
    session: 'ALL_DAY', // 'ALL_DAY' | 'MORNING' | 'AFTERNOON'
    startDate: new Date().toISOString().split('T')[0],
    endDate: new Date().toISOString().split('T')[0],
    reason: '',
    leaveTypeId: '',
  });

  const [tripForm, setTripForm] = useState({
    employeeId: '',
    session: 'ALL_DAY', // 'ALL_DAY' | 'MORNING' | 'AFTERNOON'
    startDate: new Date().toISOString().split('T')[0],
    endDate: new Date().toISOString().split('T')[0],
    reason: '',
    destination: '',
  });

  const employeeOptions = useMemo(() => {
    return employees.map((emp) => ({
      value: emp.id,
      label: emp.fullName,
      subLabel: emp.employeeCode ? `(${emp.employeeCode})` : undefined,
      searchStr: `${emp.fullName} ${emp.employeeCode || ''}`,
    }));
  }, [employees]);

  const calculateDays = (start: string, end: string, session: string) => {
    if (session === 'MORNING' || session === 'AFTERNOON') return 0.5;
    if (!start || !end) return 1;
    const s = new Date(start);
    const e = new Date(end);
    const diffTime = e.getTime() - s.getTime();
    const diffDays = Math.round(diffTime / (1000 * 60 * 60 * 24)) + 1;
    return Math.max(1, diffDays);
  };

  const fetchLeaves = () => {
    fetch('/api/leaves')
      .then((res) => res.json())
      .then((data) => setLeaves(Array.isArray(data) ? data : []));
  };

  const fetchTrips = () => {
    fetch('/api/leaves/business-trips')
      .then((res) => res.json())
      .then((data) => setTrips(Array.isArray(data) ? data : []));
  };

  useEffect(() => {
    fetchLeaves();
    fetchTrips();

    fetch('/api/employees')
      .then((res) => res.json())
      .then((data) => setEmployees(Array.isArray(data) ? data : []));

    fetch('/api/catalogs?type=LEAVE_TYPE')
      .then((res) => res.json())
      .then((data) => setLeaveTypes(Array.isArray(data) ? data : []));
  }, []);

  const handleApproveLeave = async (id: string, status: string) => {
    const res = await fetch(`/api/leaves/${id}/approve`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status }),
    });
    if (res.ok) fetchLeaves();
  };

  const handleApproveTrip = async (id: string, status: string) => {
    const res = await fetch(`/api/leaves/business-trips/${id}/approve`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status }),
    });
    if (res.ok) fetchTrips();
  };

  const handleSubmitLeave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setErrorMsg('');
    try {
      const totalDays = calculateDays(leaveForm.startDate, leaveForm.endDate, leaveForm.session);
      const res = await fetch('/api/leaves', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...leaveForm,
          totalDays,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Không thể tạo đơn nghỉ phép');
      setShowLeaveModal(false);
      setLeaveForm({
        employeeId: '',
        session: 'ALL_DAY',
        startDate: new Date().toISOString().split('T')[0],
        endDate: new Date().toISOString().split('T')[0],
        reason: '',
        leaveTypeId: '',
      });
      fetchLeaves();
    } catch (err: any) {
      setErrorMsg(err.message || 'Lỗi khi gửi đơn');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmitTrip = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setErrorMsg('');
    try {
      const res = await fetch('/api/leaves/business-trips', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          employeeId: tripForm.employeeId,
          startDate: tripForm.startDate,
          endDate: tripForm.session === 'ALL_DAY' ? tripForm.endDate : tripForm.startDate,
          reason: tripForm.reason,
          destination: tripForm.destination,
          session: tripForm.session,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Không thể tạo đề xuất công tác');
      setShowTripModal(false);
      setTripForm({
        employeeId: '',
        session: 'ALL_DAY',
        startDate: new Date().toISOString().split('T')[0],
        endDate: new Date().toISOString().split('T')[0],
        reason: '',
        destination: '',
      });
      fetchTrips();
    } catch (err: any) {
      setErrorMsg(err.message || 'Lỗi khi gửi đề xuất');
    } finally {
      setSubmitting(false);
    }
  };

  const filteredLeaves = leaves.filter((item) => {
    const matchStatus = statusFilter === 'ALL' || item.approvalStatus === statusFilter;
    const matchSearch =
      !search ||
      item.employee?.fullName?.toLowerCase().includes(search.toLowerCase()) ||
      item.employee?.employeeCode?.toLowerCase().includes(search.toLowerCase()) ||
      item.reason?.toLowerCase().includes(search.toLowerCase());
    return matchStatus && matchSearch;
  });

  const filteredTrips = trips.filter((item) => {
    const matchStatus = statusFilter === 'ALL' || item.approvalStatus === statusFilter;
    const matchSearch =
      !search ||
      item.employee?.fullName?.toLowerCase().includes(search.toLowerCase()) ||
      item.employee?.employeeCode?.toLowerCase().includes(search.toLowerCase()) ||
      item.title?.toLowerCase().includes(search.toLowerCase()) ||
      item.destination?.toLowerCase().includes(search.toLowerCase());
    return matchStatus && matchSearch;
  });

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-800 flex items-center gap-2 font-heading">
            <CalendarDays className="w-6 h-6 text-[#689f38]" />
            Nghỉ phép & Công tác (Approval Inbox)
          </h1>
        </div>

        <div className="flex items-center gap-3">
          {activeTab === 'LEAVES' ? (
            <button
              onClick={() => {
                setErrorMsg('');
                setShowLeaveModal(true);
              }}
              className="bg-[#8BC34A] hover:bg-[#7cb342] text-slate-950 font-bold px-4 py-2 rounded-xl text-sm shadow-xs flex items-center gap-2 cursor-pointer transition"
            >
              <Plus className="w-4 h-4" />
              Gửi Đơn Nghỉ phép
            </button>
          ) : (
            <button
              onClick={() => {
                setErrorMsg('');
                setShowTripModal(true);
              }}
              className="bg-[#8BC34A] hover:bg-[#7cb342] text-slate-950 font-bold px-4 py-2 rounded-xl text-sm shadow-xs flex items-center gap-2 cursor-pointer transition"
            >
              <Plus className="w-4 h-4" />
              Đề xuất Công tác Mới
            </button>
          )}
        </div>
      </div>

      {/* Tabs & Filters */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 border-b border-slate-200 pb-3">
        <div className="flex gap-2">
          <button
            onClick={() => setActiveTab('LEAVES')}
            className={`px-4 py-2 rounded-xl text-sm font-bold flex items-center gap-2 transition cursor-pointer ${
              activeTab === 'LEAVES'
                ? 'bg-green-950 text-white shadow-xs'
                : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
            }`}
          >
            <CalendarDays className="w-4 h-4 text-[#8BC34A]" />
            Đơn Nghỉ phép ({leaves.length})
          </button>
          <button
            onClick={() => setActiveTab('TRIPS')}
            className={`px-4 py-2 rounded-xl text-sm font-bold flex items-center gap-2 transition cursor-pointer ${
              activeTab === 'TRIPS'
                ? 'bg-green-950 text-white shadow-xs'
                : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
            }`}
          >
            <Briefcase className="w-4 h-4 text-[#8BC34A]" />
            Đề xuất Công tác ({trips.length})
          </button>
        </div>

        <div className="flex items-center gap-3 w-full sm:w-auto">
          {/* Status Filter */}
          <div className="w-48">
            <SearchableSelect
              value={statusFilter}
              onChange={(val) => setStatusFilter(val || 'ALL')}
              placeholder="Tất cả trạng thái"
              options={[
                { value: 'ALL', label: 'Tất cả trạng thái' },
                { value: 'PENDING', label: 'Chờ phê duyệt' },
                { value: 'APPROVED', label: 'Đã chấp thuận' },
                { value: 'REJECTED', label: 'Đã từ chối' },
              ]}
            />
          </div>

          {/* Search box */}
          <SearchBar
            value={search}
            onSearch={setSearch}
            size="sm"
            placeholder="Tìm theo tên, mã NV..."
            className="flex-1 sm:w-80"
          />
        </div>
      </div>

      {/* Main Content Table */}
      {activeTab === 'LEAVES' ? (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm text-slate-700">
              <thead className="bg-slate-50 text-xs font-semibold text-slate-500 uppercase tracking-wider border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3">Nhân viên</th>
                  <th className="px-4 py-3">Thời gian xin nghỉ</th>
                  <th className="px-4 py-3">Số ngày</th>
                  <th className="px-4 py-3">Lý do nghỉ</th>
                  <th className="px-4 py-3">Trạng thái phê duyệt</th>
                  <th className="px-4 py-3 text-right">Hành động duyệt</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredLeaves.length > 0 ? (
                  filteredLeaves.map((item) => (
                    <tr key={item.id} className="hover:bg-slate-50/50">
                      <td className="px-4 py-3 font-semibold text-slate-800">
                        <div>{item.employee?.fullName}</div>
                        <div className="text-xs text-slate-400 font-mono">{item.employee?.employeeCode}</div>
                      </td>
                      <td className="px-4 py-3 text-xs">
                        <div className="font-semibold text-slate-800">
                          {item.startDate === item.endDate
                            ? formatVNDate(item.startDate)
                            : `${formatVNDate(item.startDate)} → ${formatVNDate(item.endDate)}`}
                        </div>
                        {item.startDate === item.endDate && (
                          <div className="text-[11px] text-slate-500 mt-0.5 font-medium">
                            {item.reason?.includes('Buổi sáng')
                              ? 'Buổi sáng'
                              : item.reason?.includes('Buổi chiều')
                              ? 'Buổi chiều'
                              : 'Cả ngày'}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 font-bold text-[#33691e]">
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#f1f8e9] border border-[#dcedc8] text-xs">
                          {item.totalDays} ngày
                        </span>
                      </td>
                      <td className="px-4 py-3 text-slate-700 text-xs max-w-xs">
                        <div className="truncate font-normal" title={item.reason}>
                          {item.reason?.replace(/\[Nửa ngày - Buổi (sáng|chiều)\]\s*/g, '') || item.reason}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        {item.approvalStatus === 'PENDING' ? (
                          <span className="bg-amber-100 text-amber-800 text-xs px-2.5 py-1 rounded-full font-bold inline-flex items-center gap-1">
                            <Clock className="w-3 h-3" /> Chờ duyệt
                          </span>
                        ) : item.approvalStatus === 'APPROVED' ? (
                          <span className="bg-emerald-100 text-emerald-800 text-xs px-2.5 py-1 rounded-full font-bold inline-flex items-center gap-1">
                            <CheckCircle2 className="w-3 h-3" /> Đã duyệt
                          </span>
                        ) : (
                          <span className="bg-red-100 text-red-800 text-xs px-2.5 py-1 rounded-full font-bold inline-flex items-center gap-1">
                            <XCircle className="w-3 h-3" /> Từ chối
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right">
                        {item.approvalStatus === 'PENDING' && (
                          <div className="flex justify-end gap-2">
                            <button
                              onClick={() => handleApproveLeave(item.id, 'APPROVED')}
                              className="bg-[#8BC34A] hover:bg-[#7cb342] text-slate-950 text-xs px-3 py-1.5 rounded-lg font-bold shadow-xs cursor-pointer"
                            >
                              Duyệt
                            </button>
                            <button
                              onClick={() => handleApproveLeave(item.id, 'REJECTED')}
                              className="bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 text-xs px-3 py-1.5 rounded-lg font-semibold cursor-pointer"
                            >
                              Từ chối
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={6} className="text-center py-10 text-slate-400">
                      Không tìm thấy đơn xin nghỉ phép nào phù hợp.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm text-slate-700">
              <thead className="bg-slate-50 text-xs font-semibold text-slate-500 uppercase tracking-wider border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3">Nhân viên</th>
                  <th className="px-4 py-3">Tiêu đề & Địa điểm</th>
                  <th className="px-4 py-3">Thời gian</th>
                  <th className="px-4 py-3">Mục đích công tác</th>
                  <th className="px-4 py-3">Trạng thái duyệt</th>
                  <th className="px-4 py-3 text-right">Hành động duyệt</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredTrips.length > 0 ? (
                  filteredTrips.map((item) => (
                    <tr key={item.id} className="hover:bg-slate-50/50">
                      <td className="px-4 py-3 font-semibold text-slate-800">
                        <div>{item.employee?.fullName}</div>
                        <div className="text-xs text-slate-400 font-mono">{item.employee?.employeeCode}</div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-bold text-slate-800">
                          {item.title?.replace(/\[Nửa ngày - Buổi (sáng|chiều)\]\s*/g, '') || item.title}
                        </div>
                        <div className="text-xs text-slate-500 flex items-center gap-1 mt-0.5">
                          <MapPin className="w-3.5 h-3.5 text-red-500 shrink-0" />
                          <span className="truncate">{item.destination || 'Theo điều động công việc'}</span>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-xs">
                        <div className="font-semibold text-slate-800">
                          {item.startDate === item.endDate
                            ? formatVNDate(item.startDate)
                            : `${formatVNDate(item.startDate)} → ${formatVNDate(item.endDate)}`}
                        </div>
                        {item.startDate === item.endDate && (
                          <div className="text-[11px] text-slate-500 mt-0.5 font-medium">
                            {item.purpose?.includes('Buổi sáng') || item.title?.includes('Buổi sáng')
                              ? 'Buổi sáng'
                              : item.purpose?.includes('Buổi chiều') || item.title?.includes('Buổi chiều')
                              ? 'Buổi chiều'
                              : 'Cả ngày'}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-slate-700 text-xs max-w-xs">
                        <div className="truncate font-normal" title={item.purpose}>
                          {item.purpose?.replace(/\[Nửa ngày - Buổi (sáng|chiều)\]\s*/g, '') || item.purpose}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        {item.approvalStatus === 'PENDING' ? (
                          <span className="bg-amber-100 text-amber-800 text-xs px-2.5 py-1 rounded-full font-bold inline-flex items-center gap-1">
                            <Clock className="w-3 h-3" /> Chờ duyệt
                          </span>
                        ) : item.approvalStatus === 'APPROVED' ? (
                          <span className="bg-emerald-100 text-emerald-800 text-xs px-2.5 py-1 rounded-full font-bold inline-flex items-center gap-1">
                            <CheckCircle2 className="w-3 h-3" /> Đã duyệt
                          </span>
                        ) : (
                          <span className="bg-red-100 text-red-800 text-xs px-2.5 py-1 rounded-full font-bold inline-flex items-center gap-1">
                            <XCircle className="w-3 h-3" /> Từ chối
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right">
                        {item.approvalStatus === 'PENDING' && (
                          <div className="flex justify-end gap-2">
                            <button
                              onClick={() => handleApproveTrip(item.id, 'APPROVED')}
                              className="bg-[#8BC34A] hover:bg-[#7cb342] text-slate-950 text-xs px-3 py-1.5 rounded-lg font-bold shadow-xs cursor-pointer"
                            >
                              Duyệt
                            </button>
                            <button
                              onClick={() => handleApproveTrip(item.id, 'REJECTED')}
                              className="bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 text-xs px-3 py-1.5 rounded-lg font-semibold cursor-pointer"
                            >
                              Từ chối
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={6} className="text-center py-10 text-slate-400">
                      Chưa có đề xuất công tác nào trong hệ thống.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Leave Modal */}
      {showLeaveModal && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white max-w-lg w-full rounded-2xl p-6 shadow-2xl space-y-4 border border-slate-100">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2 font-heading">
                <CalendarDays className="w-5 h-5 text-[#689f38]" />
                Khai Báo Nghỉ Phép
              </h2>
              <button
                type="button"
                onClick={() => setShowLeaveModal(false)}
                className="text-slate-400 hover:text-slate-600 p-1 rounded-lg cursor-pointer"
              >
                ✕
              </button>
            </div>

            {errorMsg && (
              <div className="p-3 bg-red-50 border border-red-200 text-red-700 rounded-xl text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                {errorMsg}
              </div>
            )}

            <form onSubmit={handleSubmitLeave} className="space-y-4 text-xs">
              {/* 1. Chọn nhân viên */}
              <div>
                <label className="block font-semibold text-slate-700 mb-1.5">
                  Nhân viên nghỉ phép <span className="text-red-500">*</span>
                </label>
                <SearchableSelect
                  options={employeeOptions}
                  value={leaveForm.employeeId}
                  onChange={(val) => setLeaveForm({ ...leaveForm, employeeId: val })}
                  placeholder="-- Chọn nhân viên --"
                  searchPlaceholder="Nhập tên hoặc mã NV để tìm nhanh..."
                  required
                />
              </div>

              {/* 2. Chọn hình thức: Cả ngày hay Nửa ngày */}
              <div>
                <label className="block font-semibold text-slate-700 mb-1.5">
                  Hình thức nghỉ <span className="text-red-500">*</span>
                </label>
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => setLeaveForm({ ...leaveForm, session: 'ALL_DAY' })}
                    className={`py-2 px-2.5 rounded-xl border flex flex-col items-center gap-1 transition cursor-pointer text-xs font-semibold ${
                      leaveForm.session === 'ALL_DAY'
                        ? 'bg-[#8BC34A]/20 border-[#689f38] text-[#2e5318] shadow-xs ring-1 ring-[#689f38]'
                        : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    <Sun className="w-4 h-4 text-amber-500" />
                    <span>Cả ngày</span>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      setLeaveForm({
                        ...leaveForm,
                        session: 'MORNING',
                        endDate: leaveForm.startDate,
                      })
                    }
                    className={`py-2 px-2.5 rounded-xl border flex flex-col items-center gap-1 transition cursor-pointer text-xs font-semibold ${
                      leaveForm.session === 'MORNING'
                        ? 'bg-[#8BC34A]/20 border-[#689f38] text-[#2e5318] shadow-xs ring-1 ring-[#689f38]'
                        : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    <Sunrise className="w-4 h-4 text-orange-500" />
                    <span>Nửa ngày (Sáng)</span>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      setLeaveForm({
                        ...leaveForm,
                        session: 'AFTERNOON',
                        endDate: leaveForm.startDate,
                      })
                    }
                    className={`py-2 px-2.5 rounded-xl border flex flex-col items-center gap-1 transition cursor-pointer text-xs font-semibold ${
                      leaveForm.session === 'AFTERNOON'
                        ? 'bg-[#8BC34A]/20 border-[#689f38] text-[#2e5318] shadow-xs ring-1 ring-[#689f38]'
                        : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    <Sunset className="w-4 h-4 text-sky-600" />
                    <span>Nửa ngày (Chiều)</span>
                  </button>
                </div>
              </div>

              {/* 3. Chọn ngày nghỉ */}
              {leaveForm.session === 'ALL_DAY' ? (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Nghỉ từ ngày <span className="text-red-500">*</span>
                    </label>
                    <DateInput
                      required
                      value={leaveForm.startDate}
                      onChange={(e) => {
                        const newStart = e.target.value;
                        setLeaveForm((prev) => ({
                          ...prev,
                          startDate: newStart,
                          endDate: prev.endDate < newStart ? newStart : prev.endDate,
                        }));
                      }}
                      className="w-full border border-slate-300 rounded-xl px-3 py-2 text-sm bg-white"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Đến hết ngày <span className="text-red-500">*</span>
                    </label>
                    <DateInput
                      required
                      min={leaveForm.startDate}
                      value={leaveForm.endDate}
                      onChange={(e) => setLeaveForm({ ...leaveForm, endDate: e.target.value })}
                      className="w-full border border-slate-300 rounded-xl px-3 py-2 text-sm bg-white"
                    />
                  </div>
                </div>
              ) : (
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Ngày nghỉ phép <span className="text-red-500">*</span>
                  </label>
                  <DateInput
                    required
                    value={leaveForm.startDate}
                    onChange={(e) =>
                      setLeaveForm({
                        ...leaveForm,
                        startDate: e.target.value,
                        endDate: e.target.value,
                      })
                    }
                    className="w-full border border-slate-300 rounded-xl px-3 py-2 text-sm bg-white"
                  />
                </div>
              )}

              {/* Thông tin số ngày tính tự động */}
              <div className="bg-[#f1f8e9] border border-[#c5e1a5] rounded-xl px-3.5 py-2 flex items-center justify-between text-xs text-[#2e4619]">
                <span className="font-semibold">Thời gian nghỉ tính toán:</span>
                <span className="font-bold text-sm bg-[#689f38] text-white px-2.5 py-0.5 rounded-full">
                  {calculateDays(leaveForm.startDate, leaveForm.endDate, leaveForm.session)} ngày
                  {leaveForm.session === 'MORNING' ? ' (Buổi sáng)' : leaveForm.session === 'AFTERNOON' ? ' (Buổi chiều)' : ''}
                </span>
              </div>

              {/* 4. Lý do nghỉ */}
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Lý do nghỉ phép <span className="text-red-500">*</span>
                </label>
                <textarea
                  rows={3}
                  required
                  placeholder="Ghi rõ lý do xin nghỉ (ví dụ: Giải quyết việc gia đình, ốm đau, việc cá nhân...)"
                  value={leaveForm.reason}
                  onChange={(e) => setLeaveForm({ ...leaveForm, reason: e.target.value })}
                  className="w-full border border-slate-300 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#8BC34A]/50 focus:border-[#689f38]"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowLeaveModal(false)}
                  className="border border-slate-300 rounded-xl px-4 py-2 text-sm font-semibold hover:bg-slate-50 cursor-pointer text-slate-600"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="bg-[#8BC34A] hover:bg-[#7cb342] text-slate-950 font-bold px-5 py-2 rounded-xl text-sm shadow-xs cursor-pointer transition"
                >
                  {submitting ? 'Đang gửi...' : 'Gửi đơn nghỉ phép'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Business Trip Modal */}
      {showTripModal && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white max-w-lg w-full rounded-2xl p-6 shadow-2xl space-y-4 border border-slate-100">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2 font-heading">
                <Briefcase className="w-5 h-5 text-[#689f38]" />
                Khai Báo Đi Công Tác
              </h2>
              <button
                type="button"
                onClick={() => setShowTripModal(false)}
                className="text-slate-400 hover:text-slate-600 p-1 rounded-lg cursor-pointer"
              >
                ✕
              </button>
            </div>

            {errorMsg && (
              <div className="p-3 bg-red-50 border border-red-200 text-red-700 rounded-xl text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                {errorMsg}
              </div>
            )}

            <form onSubmit={handleSubmitTrip} className="space-y-4 text-xs">
              {/* 1. Chọn nhân viên */}
              <div>
                <label className="block font-semibold text-slate-700 mb-1.5">
                  Nhân viên đi công tác <span className="text-red-500">*</span>
                </label>
                <SearchableSelect
                  options={employeeOptions}
                  value={tripForm.employeeId}
                  onChange={(val) => setTripForm({ ...tripForm, employeeId: val })}
                  placeholder="-- Chọn nhân viên --"
                  searchPlaceholder="Nhập tên hoặc mã NV để tìm nhanh..."
                  required
                />
              </div>

              {/* 2. Chọn hình thức: Cả ngày hay Nửa ngày */}
              <div>
                <label className="block font-semibold text-slate-700 mb-1.5">
                  Hình thức công tác <span className="text-red-500">*</span>
                </label>
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => setTripForm({ ...tripForm, session: 'ALL_DAY' })}
                    className={`py-2 px-2.5 rounded-xl border flex flex-col items-center gap-1 transition cursor-pointer text-xs font-semibold ${
                      tripForm.session === 'ALL_DAY'
                        ? 'bg-[#8BC34A]/20 border-[#689f38] text-[#2e5318] shadow-xs ring-1 ring-[#689f38]'
                        : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    <Sun className="w-4 h-4 text-amber-500" />
                    <span>Cả ngày</span>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      setTripForm({
                        ...tripForm,
                        session: 'MORNING',
                        endDate: tripForm.startDate,
                      })
                    }
                    className={`py-2 px-2.5 rounded-xl border flex flex-col items-center gap-1 transition cursor-pointer text-xs font-semibold ${
                      tripForm.session === 'MORNING'
                        ? 'bg-[#8BC34A]/20 border-[#689f38] text-[#2e5318] shadow-xs ring-1 ring-[#689f38]'
                        : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    <Sunrise className="w-4 h-4 text-orange-500" />
                    <span>Nửa ngày (Sáng)</span>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      setTripForm({
                        ...tripForm,
                        session: 'AFTERNOON',
                        endDate: tripForm.startDate,
                      })
                    }
                    className={`py-2 px-2.5 rounded-xl border flex flex-col items-center gap-1 transition cursor-pointer text-xs font-semibold ${
                      tripForm.session === 'AFTERNOON'
                        ? 'bg-[#8BC34A]/20 border-[#689f38] text-[#2e5318] shadow-xs ring-1 ring-[#689f38]'
                        : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    <Sunset className="w-4 h-4 text-sky-600" />
                    <span>Nửa ngày (Chiều)</span>
                  </button>
                </div>
              </div>

              {/* 3. Chọn ngày công tác */}
              {tripForm.session === 'ALL_DAY' ? (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Từ ngày <span className="text-red-500">*</span>
                    </label>
                    <DateInput
                      required
                      value={tripForm.startDate}
                      onChange={(e) => {
                        const newStart = e.target.value;
                        setTripForm((prev) => ({
                          ...prev,
                          startDate: newStart,
                          endDate: prev.endDate < newStart ? newStart : prev.endDate,
                        }));
                      }}
                      className="w-full border border-slate-300 rounded-xl px-3 py-2 text-sm bg-white"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Đến ngày <span className="text-red-500">*</span>
                    </label>
                    <DateInput
                      required
                      min={tripForm.startDate}
                      value={tripForm.endDate}
                      onChange={(e) => setTripForm({ ...tripForm, endDate: e.target.value })}
                      className="w-full border border-slate-300 rounded-xl px-3 py-2 text-sm bg-white"
                    />
                  </div>
                </div>
              ) : (
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Ngày công tác <span className="text-red-500">*</span>
                  </label>
                  <DateInput
                    required
                    value={tripForm.startDate}
                    onChange={(e) =>
                      setTripForm({
                        ...tripForm,
                        startDate: e.target.value,
                        endDate: e.target.value,
                      })
                    }
                    className="w-full border border-slate-300 rounded-xl px-3 py-2 text-sm bg-white"
                  />
                </div>
              )}

              {/* Thông tin số ngày tính tự động */}
              <div className="bg-[#f1f8e9] border border-[#c5e1a5] rounded-xl px-3.5 py-2 flex items-center justify-between text-xs text-[#2e4619]">
                <span className="font-semibold">Thời gian công tác tính toán:</span>
                <span className="font-bold text-sm bg-[#689f38] text-white px-2.5 py-0.5 rounded-full">
                  {calculateDays(tripForm.startDate, tripForm.endDate, tripForm.session)} ngày
                  {tripForm.session === 'MORNING' ? ' (Buổi sáng)' : tripForm.session === 'AFTERNOON' ? ' (Buổi chiều)' : ''}
                </span>
              </div>

              {/* 4. Lý do công tác */}
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Lý do / Nội dung công tác <span className="text-red-500">*</span>
                </label>
                <textarea
                  rows={3}
                  required
                  placeholder="Ghi rõ lý do hoặc công việc cần thực hiện trong chuyến công tác..."
                  value={tripForm.reason}
                  onChange={(e) => setTripForm({ ...tripForm, reason: e.target.value })}
                  className="w-full border border-slate-300 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#8BC34A]/50 focus:border-[#689f38]"
                />
              </div>

              {/* 5. Địa điểm (Tùy chọn) */}
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Địa điểm đến <span className="text-slate-400 font-normal">(Tùy chọn)</span>
                </label>
                <input
                  type="text"
                  placeholder="VD: Cần Thơ, Chi nhánh Rạch Giá, KCN Trà Nóc..."
                  value={tripForm.destination}
                  onChange={(e) => setTripForm({ ...tripForm, destination: e.target.value })}
                  className="w-full border border-slate-300 rounded-xl px-3 py-2 text-sm bg-white"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowTripModal(false)}
                  className="border border-slate-300 rounded-xl px-4 py-2 text-sm font-semibold hover:bg-slate-50 cursor-pointer text-slate-600"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="bg-[#8BC34A] hover:bg-[#7cb342] text-slate-950 font-bold px-5 py-2 rounded-xl text-sm shadow-xs cursor-pointer transition"
                >
                  {submitting ? 'Đang gửi...' : 'Gửi đề xuất công tác'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
