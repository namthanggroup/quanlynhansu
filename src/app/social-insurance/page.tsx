'use client';

import React, { useEffect, useMemo, useState } from 'react';
import TablePagination from '@/components/TablePagination';
import { SearchableSelect } from '@/components/ui/SearchableSelect';
import { SearchBar } from '@/components/ui/SearchBar';
import { SortableTh } from '@/components/ui/SortableTh';
import { sortRows, toggleSortState, type SortState } from '@/lib/table-sort';
import { DateInput } from '@/components/ui/DateInput';
import { MoneyInput } from '@/components/ui/CurrencyInput';
import { cachedFetchJson, clearClientCache, peekClientCache } from '@/lib/client-cache';
import { formatVNDate, formatVNDateTime } from '@/lib/date-format';
import { ShieldCheck, Shield, Plus, Search, UserCheck, TrendingUp, TrendingDown, Clock, Pencil, Trash2, FileText, AlertCircle } from 'lucide-react';

export default function SocialInsurancePage() {
  const cachedSi = peekClientCache('/api/social-insurance');
  const [records, setRecords] = useState<any[]>(() => (Array.isArray(cachedSi?.records) ? cachedSi.records : []));
  const [employees, setEmployees] = useState<any[]>(() => (Array.isArray(cachedSi?.employees) ? cachedSi.employees : []));
  const [loading, setLoading] = useState(() => !cachedSi);
  const [isDirector, setIsDirector] = useState(false);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);

  const [showRegisterModal, setShowRegisterModal] = useState(false);
  const [showLogModal, setShowLogModal] = useState(false);
  const [selectedHistoryRecord, setSelectedHistoryRecord] = useState<any>(null);

  const [registerForm, setRegisterForm] = useState({
    employeeId: '',
    bhxhCode: '',
    joinDate: new Date().toISOString().slice(0, 10),
    initialSalary: 5000000,
    status: 'ACTIVE',
    notes: '',
  });

  const [logForm, setLogForm] = useState({
    socialInsuranceId: '',
    type: 'INCREASE',
    effectiveDate: new Date().toISOString().slice(0, 10),
    appliedSalary: 5000000,
    status: 'DONE',
  });

  const [editingRecord, setEditingRecord] = useState<any>(null);
  const [showEditModal, setShowEditModal] = useState(false);
  const [editForm, setEditForm] = useState({
    bhxhCode: '',
    joinDate: '',
    status: 'ACTIVE',
    decreaseDate: '',
    notes: '',
  });

  const [errorMsg, setErrorMsg] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const fetchData = async (forceRefresh = true) => {
    const cached = !forceRefresh ? peekClientCache('/api/social-insurance') : undefined;
    if (cached) {
      setRecords(Array.isArray(cached.records) ? cached.records : []);
      setEmployees(Array.isArray(cached.employees) ? cached.employees : []);
      setLoading(false);
    } else {
      setLoading(true);
    }
    try {
      if (forceRefresh) {
        clearClientCache('/api/social-insurance');
        clearClientCache('/api/dashboard');
      }
      const data = await cachedFetchJson('/api/social-insurance', 30000, forceRefresh);
      setRecords(Array.isArray(data?.records) ? data.records : []);
      setEmployees(Array.isArray(data?.employees) ? data.employees : []);
    } catch {
      if (!cached) {
        setRecords([]);
        setEmployees([]);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData(false);
    fetch('/api/auth/me')
      .then((res) => res.json())
      .then((data) => {
        setIsDirector(
          Boolean(
            data?.user &&
              !data.user.isSystemAdmin &&
              (data.user.roleInCompany === 'DIRECTOR' || data.user.roleInCompany === 'SUPERVISORY_BOARD')
          )
        );
      })
      .catch(() => {});
    if (typeof window !== 'undefined') {
      const p = new URLSearchParams(window.location.search);
      const s = p.get('search');
      if (s) setSearch(s);
    }
  }, []);

  const openRegister = () => {
    setErrorMsg('');
    const availableEmp = employees.find((e) => !e.socialInsurance);
    setRegisterForm({
      employeeId: availableEmp?.id || '',
      bhxhCode: '',
      joinDate: new Date().toISOString().slice(0, 10),
      initialSalary: 5000000,
      status: 'ACTIVE',
      notes: '',
    });
    setShowRegisterModal(true);
  };

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setSubmitting(true);
    try {
      const res = await fetch('/api/social-insurance', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(registerForm),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Không thể tạo hồ sơ BHXH');

      setShowRegisterModal(false);
      fetchData();
    } catch (err: any) {
      setErrorMsg(err.message || 'Lỗi hệ thống');
    } finally {
      setSubmitting(false);
    }
  };

  const openLogModal = (socialInsuranceId?: string) => {
    setErrorMsg('');
    const defaultRec = socialInsuranceId
      ? records.find((r) => r.id === socialInsuranceId)
      : records[0];

    const lastSalary = defaultRec?.logs?.[0]?.appliedSalary || 5000000;

    setLogForm({
      socialInsuranceId: defaultRec?.id || '',
      type: 'ADJUST_SALARY',
      effectiveDate: new Date().toISOString().slice(0, 10),
      appliedSalary: lastSalary,
      status: 'DONE',
    });
    setShowLogModal(true);
  };

  const handleLogSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setSubmitting(true);
    try {
      const res = await fetch('/api/social-insurance/logs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(logForm),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Không thể tạo biến động BHXH');

      setShowLogModal(false);
      fetchData();
    } catch (err: any) {
      setErrorMsg(err.message || 'Lỗi hệ thống');
    } finally {
      setSubmitting(false);
    }
  };

  const openEdit = (rec: any) => {
    setEditingRecord(rec);
    setErrorMsg('');
    const normalizedStatus = rec.status === 'ACTIVE' ? 'ACTIVE' : 'DECREASED';
    const existingDecreaseDate =
      rec.decreaseDate ||
      rec.logs?.find((l: any) => l.type === 'DECREASE' || l.type === 'SUSPEND')?.effectiveDate ||
      new Date().toISOString().slice(0, 10);
    setEditForm({
      bhxhCode: rec.bhxhCode || '',
      joinDate: rec.joinDate || '',
      status: normalizedStatus,
      decreaseDate: normalizedStatus === 'DECREASED' ? existingDecreaseDate : new Date().toISOString().slice(0, 10),
      notes: rec.notes || '',
    });
    setShowEditModal(true);
  };

  const handleEditSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    if (editForm.status === 'DECREASED' && !editForm.decreaseDate) {
      setErrorMsg('Vui lòng chọn Ngày báo giảm BHXH.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch(`/api/social-insurance/${editingRecord.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(editForm),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Không thể cập nhật');

      setShowEditModal(false);
      fetchData();
    } catch (err: any) {
      setErrorMsg(err.message || 'Lỗi hệ thống');
    } finally {
      setSubmitting(false);
    }
  };

  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);
  const [notification, setNotification] = useState<{ title: string; message: string; type: 'success' | 'error' } | null>(null);

  const promptDelete = (id: string) => {
    setDeleteConfirmId(id);
  };

  const executeDelete = async () => {
    if (!deleteConfirmId) return;
    const id = deleteConfirmId;
    setDeleteConfirmId(null);
    try {
      const res = await fetch(`/api/social-insurance/${id}`, { method: 'DELETE' });
      if (res.ok) {
        setNotification({ title: 'Thành công', message: 'Đã xóa hồ sơ BHXH thành công', type: 'success' });
        fetchData();
      } else {
        const data = await res.json();
        setNotification({ title: 'Lỗi', message: data.error || 'Không thể xóa hồ sơ BHXH', type: 'error' });
      }
    } catch {
      setNotification({ title: 'Lỗi hệ thống', message: 'Lỗi hệ thống khi xóa', type: 'error' });
    }
  };

  const filteredRecords = records.filter((r) => {
    const nameMatch = r.employee?.fullName?.toLowerCase().includes(search.toLowerCase());
    const codeMatch = r.employee?.employeeCode?.toLowerCase().includes(search.toLowerCase());
    const bhxhMatch = r.bhxhCode?.toLowerCase().includes(search.toLowerCase());
    const statusMatch = statusFilter === 'ALL' || r.status === statusFilter;

    return (nameMatch || codeMatch || bhxhMatch) && statusMatch;
  });

  useEffect(() => {
    setCurrentPage(1);
  }, [search, statusFilter, pageSize]);

  const [sort, setSort] = useState<SortState | null>(null);
  const handleSort = (key: string) => {
    setSort((prev) => toggleSortState(prev, key, 'asc'));
    setCurrentPage(1);
  };

  const sortedRecords = useMemo(
    () =>
      sortRows(filteredRecords, sort, {
        employeeCode: (r) => r.employee?.employeeCode || '',
        fullName: (r) => r.employee?.fullName || '',
        bhxhCode: (r) => r.bhxhCode || '',
        joinDate: (r) => r.joinDate || '',
        decreaseDate: (r) => r.decreaseDate || '',
        salary: (r) => Number(r.logs?.[0]?.appliedSalary || 0),
        status: (r) => r.status || '',
        logsCount: (r) => r.logs?.length || 0,
      }),
    [filteredRecords, sort]
  );

  const paginatedRecords = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return sortedRecords.slice(start, start + pageSize);
  }, [sortedRecords, currentPage, pageSize]);

  const totalActive = records.filter((r) => r.status === 'ACTIVE').length;
  const totalInactive = records.filter((r) => r.status === 'SUSPENDED' || r.status === 'DECREASED').length;

  return (
    <div className="space-y-6">
      {/* Top Navigation */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-800 flex items-center gap-2 font-heading">
            <ShieldCheck className="w-6 h-6 text-[#689f38]" />
            Quản lý Bảo hiểm Xã hội (BHXH)
          </h1>
        </div>
        {!isDirector && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => openLogModal()}
              disabled={records.length === 0}
              className="bg-white hover:bg-slate-50 border border-slate-300 text-slate-800 font-bold px-3.5 py-2 rounded-xl text-xs flex items-center gap-1.5 shadow-xs transition disabled:opacity-40 cursor-pointer"
            >
              <TrendingUp className="w-4 h-4 text-emerald-600" />
              Biến động BHXH (Tăng/Giảm/Lương)
            </button>
            <button
              type="button"
              onClick={openRegister}
              className="bg-[#8BC34A] hover:bg-[#7cb342] text-slate-950 font-bold px-4 py-2 rounded-xl text-xs flex items-center gap-1.5 shadow-sm transition cursor-pointer"
            >
              <Plus className="w-4 h-4 text-slate-950" />
              Đăng ký Mã BHXH mới
            </button>
          </div>
        )}
      </div>

      {/* Stats Summary Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm flex items-center justify-between">
          <div>
            <div className="text-xs text-slate-400 font-semibold">Tổng nhân viên tham gia BHXH</div>
            <div className="text-2xl font-bold text-slate-800 mt-1">{records.length}</div>
          </div>
          <div className="p-3 bg-[#f1f8e9] rounded-xl text-[#33691e]">
            <ShieldCheck className="w-6 h-6" />
          </div>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm flex items-center justify-between">
          <div>
            <div className="text-xs text-slate-400 font-semibold">Đang tham gia BHXH</div>
            <div className="text-2xl font-bold text-emerald-700 mt-1">{totalActive}</div>
          </div>
          <div className="p-3 bg-emerald-50 rounded-xl text-emerald-600">
            <UserCheck className="w-6 h-6" />
          </div>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm flex items-center justify-between">
          <div>
            <div className="text-xs text-slate-400 font-semibold">Đã báo giảm BHXH</div>
            <div className="text-2xl font-bold text-red-700 mt-1">{totalInactive}</div>
          </div>
          <div className="p-3 bg-red-50 rounded-xl text-red-600">
            <TrendingDown className="w-6 h-6" />
          </div>
        </div>
      </div>

      {/* Filter & Search Bar */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm flex flex-col md:flex-row gap-3 items-center justify-between">
        <SearchBar
          value={search}
          onSearch={setSearch}
          size="sm"
          placeholder="Tìm theo Mã NV, Tên hoặc Mã BHXH..."
          className="w-full md:w-96"
        />

        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold text-slate-500">Trạng thái BHXH:</span>
          <div className="w-48">
            <SearchableSelect
              size="sm"
              value={statusFilter}
              onChange={(val) => setStatusFilter(val || 'ALL')}
              placeholder="Tất cả trạng thái"
              options={[
                { value: 'ALL', label: 'Tất cả trạng thái' },
                { value: 'ACTIVE', label: 'Đang tham gia' },
                { value: 'DECREASED', label: 'Đã báo giảm' },
              ]}
            />
          </div>
        </div>
      </div>

      {/* Social Insurance Table */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-xs text-slate-500">Đang tải danh sách hồ sơ BHXH...</div>
        ) : filteredRecords.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[980px] text-left text-xs text-slate-700">
              <thead className="bg-slate-50 text-[11px] font-semibold text-slate-500 uppercase tracking-wider border-b border-slate-200">
                <tr>
                  <SortableTh label="Mã NV" sortKey="employeeCode" sort={sort} onSort={handleSort} />
                  <SortableTh label="Họ và tên" sortKey="fullName" sort={sort} onSort={handleSort} />
                  <SortableTh label="Mã số BHXH" sortKey="bhxhCode" sort={sort} onSort={handleSort} />
                  <SortableTh label="Ngày bắt đầu tham gia" sortKey="joinDate" sort={sort} onSort={handleSort} />
                  <SortableTh label="Ngày báo giảm" sortKey="decreaseDate" sort={sort} onSort={handleSort} />
                  <SortableTh label="Mức lương đóng BHXH" sortKey="salary" sort={sort} onSort={handleSort} />
                  <SortableTh label="Trạng thái BHXH" sortKey="status" sort={sort} onSort={handleSort} />
                  <SortableTh label="Lịch sử biến động" sortKey="logsCount" sort={sort} onSort={handleSort} />
                  {!isDirector && (
                    <th className="px-4 py-3 text-right whitespace-nowrap sticky right-0 bg-slate-50 z-20 shadow-[-6px_0_12px_-4px_rgba(0,0,0,0.06)] min-w-[120px]">
                      Thao tác
                    </th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {paginatedRecords.map((rec) => {
                  const lastLog = rec.logs?.[0];
                  const currentSalary = lastLog?.appliedSalary || 0;
                  const decreaseDateVal =
                    rec.decreaseDate ||
                    rec.logs?.find((l: any) => l.type === 'DECREASE' || l.type === 'SUSPEND')?.effectiveDate ||
                    '';

                  return (
                    <tr
                      key={rec.id}
                      onDoubleClick={() => {
                        if (!isDirector) openEdit(rec);
                      }}
                      title={!isDirector ? 'Nhấn đúp để chỉnh sửa hồ sơ BHXH' : undefined}
                      className={`hover:bg-[#F1F8E9]/60 transition-colors select-none group ${!isDirector ? 'cursor-pointer' : ''}`}
                    >
                      <td className="px-4 py-3 font-mono font-bold text-[#33691e] whitespace-nowrap">
                        {rec.employee?.employeeCode || '-'}
                      </td>
                      <td className="px-4 py-3 font-semibold text-slate-900 whitespace-nowrap min-w-[160px]">
                        {rec.employee?.fullName || 'Chưa cập nhật'}
                      </td>
                      <td className="px-4 py-3 font-mono font-bold text-slate-800 whitespace-nowrap">
                        {rec.bhxhCode}
                      </td>
                      <td className="px-4 py-3 text-slate-600 font-mono whitespace-nowrap">
                        {formatVNDate(rec.joinDate, '-')}
                      </td>
                      <td className="px-4 py-3 font-mono whitespace-nowrap">
                        {rec.status !== 'ACTIVE' && decreaseDateVal ? (
                          <span className="text-red-700 font-bold">{formatVNDate(decreaseDateVal)}</span>
                        ) : (
                          <span className="text-slate-300">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3 font-mono font-semibold text-emerald-800 whitespace-nowrap">
                        {currentSalary > 0 ? `${currentSalary.toLocaleString('vi-VN')} VNĐ` : 'Chưa cập nhật'}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                            rec.status === 'ACTIVE'
                              ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                              : 'bg-red-100 text-red-800 border border-red-200'
                          }`}
                        >
                          {rec.status === 'ACTIVE' ? 'Đang tham gia' : 'Đã báo giảm'}
                        </span>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => setSelectedHistoryRecord(rec)}
                          className="text-[#33691e] font-semibold hover:underline inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Clock className="w-3.5 h-3.5" />
                          {rec.logs?.length || 0} đợt biến động
                        </button>
                      </td>
                      {!isDirector && (
                        <td className="px-4 py-3 text-right whitespace-nowrap space-x-1 sticky right-0 bg-white group-hover:bg-[#F1F8E9] shadow-[-6px_0_12px_-4px_rgba(0,0,0,0.06)] min-w-[120px] z-10">
                          <button
                            type="button"
                            onClick={() => openLogModal(rec.id)}
                            className="p-1.5 text-emerald-700 hover:bg-emerald-50 rounded-lg transition cursor-pointer"
                            title="Tạo biến động BHXH"
                          >
                            <TrendingUp className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => openEdit(rec)}
                            className="p-1.5 text-slate-600 hover:bg-slate-100 rounded-lg transition cursor-pointer"
                            title="Chỉnh sửa mã số / ngày"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => promptDelete(rec.id)}
                            className="p-1.5 text-red-600 hover:bg-red-50 rounded-lg transition cursor-pointer"
                            title="Xóa hồ sơ BHXH"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="p-10 text-center text-slate-500 space-y-2">
            <ShieldCheck className="w-10 h-10 mx-auto text-slate-300" />
            <div className="font-semibold text-slate-700 text-sm">Chưa có hồ sơ tham gia BHXH nào</div>
            <p className="text-xs text-slate-400">
              Bấm &quot;Đăng ký Mã BHXH mới&quot; ở góc trên để tạo hồ sơ bảo hiểm đầu tiên.
            </p>
          </div>
        )}

        {!loading && filteredRecords.length > 0 && (
          <TablePagination
            totalItems={filteredRecords.length}
            currentPage={currentPage}
            pageSize={pageSize}
            onPageChange={setCurrentPage}
            onPageSizeChange={setPageSize}
          />
        )}
      </div>

      {/* REGISTER BHXH MODAL */}
      {showRegisterModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 backdrop-blur-[2px] p-4">
          <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white shadow-2xl overflow-hidden">
            <div className="h-[3px] w-full bg-[#8BC34A]" />
            <div className="p-6 space-y-4">
            <div className="flex justify-between items-center border-b border-slate-100 pb-3">
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2 font-heading">
                <ShieldCheck className="w-5 h-5 text-[#689f38]" />
                Đăng ký Mã số BHXH cho Nhân viên
              </h2>
              <button
                type="button"
                onClick={() => setShowRegisterModal(false)}
                className="text-slate-400 hover:text-slate-600 font-bold cursor-pointer"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleRegisterSubmit} className="space-y-4 text-xs">
              {errorMsg && (
                <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-red-700 font-medium">
                  {errorMsg}
                </div>
              )}

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Chọn Nhân viên *</label>
                <SearchableSelect
                  value={registerForm.employeeId}
                  onChange={(val) => setRegisterForm({ ...registerForm, employeeId: val })}
                  placeholder="-- Chọn nhân viên --"
                  options={employees.map((e) => ({
                    value: e.id,
                    label: `${e.employeeCode} - ${e.fullName}${e.socialInsurance ? ' (Đã có BHXH)' : ''}`,
                  }))}
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Mã số BHXH *</label>
                <input
                  type="text"
                  required
                  placeholder="VD: 7912345678"
                  value={registerForm.bhxhCode}
                  onChange={(e) => setRegisterForm({ ...registerForm, bhxhCode: e.target.value })}
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-xs font-mono text-slate-800"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Ngày bắt đầu tham gia *</label>
                  <DateInput
                    required
                    value={registerForm.joinDate}
                    onChange={(e) => setRegisterForm({ ...registerForm, joinDate: e.target.value })}
                    className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-xs text-slate-800"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Mức lương đóng ban đầu (VNĐ)</label>
                  <MoneyInput
                    value={registerForm.initialSalary ? registerForm.initialSalary : ''}
                    onValueChange={(_raw, num) => setRegisterForm((prev) => ({ ...prev, initialSalary: num }))}
                    placeholder="VD: 5.000.000"
                    className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-xs font-mono font-semibold text-slate-800"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Ghi chú</label>
                <textarea
                  rows={2}
                  placeholder="VD: Đã đóng từ công ty cũ, chuyển sổ..."
                  value={registerForm.notes}
                  onChange={(e) => setRegisterForm({ ...registerForm, notes: e.target.value })}
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-xs text-slate-800"
                />
              </div>

              <div className="flex justify-end gap-3 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={() => setShowRegisterModal(false)}
                  className="rounded-xl border border-slate-300 px-4 py-2 font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="rounded-xl bg-[#8BC34A] hover:bg-[#7CB342] disabled:bg-slate-300 text-[#0F1F0E] font-bold px-5 py-2 shadow-xs transition cursor-pointer"
                >
                  {submitting ? 'Đang lưu...' : 'Lưu Hồ sơ BHXH'}
                </button>
              </div>
            </form>
            </div>
          </div>
        </div>
      )}

      {/* CREATE FLUCTUATION LOG MODAL */}
      {showLogModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 backdrop-blur-[2px] p-4">
          <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white shadow-2xl overflow-hidden">
            <div className="h-[3px] w-full bg-[#8BC34A]" />
            <div className="p-6 space-y-4">
            <div className="flex justify-between items-center border-b border-slate-100 pb-3">
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2 font-heading">
                <TrendingUp className="w-5 h-5 text-[#689f38]" />
                Khai báo Biến động BHXH (Tăng/Giảm/Lương)
              </h2>
              <button
                type="button"
                onClick={() => setShowLogModal(false)}
                className="text-slate-400 hover:text-slate-600 font-bold cursor-pointer"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleLogSubmit} className="space-y-4 text-xs">
              {errorMsg && (
                <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-red-700 font-medium">
                  {errorMsg}
                </div>
              )}

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Chọn Hồ sơ BHXH Nhân viên *</label>
                <SearchableSelect
                  value={logForm.socialInsuranceId}
                  onChange={(val) => setLogForm({ ...logForm, socialInsuranceId: val })}
                  placeholder="-- Chọn nhân viên --"
                  options={records.map((r) => ({
                    value: r.id,
                    label: `${r.employee?.employeeCode} - ${r.employee?.fullName} (BHXH: ${r.bhxhCode})`,
                  }))}
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Loại biến động *</label>
                  <SearchableSelect
                    value={logForm.type}
                    onChange={(val) => setLogForm({ ...logForm, type: val || 'ADJUST_SALARY' })}
                    placeholder="Chọn loại biến động..."
                    options={[
                      { value: 'INCREASE', label: 'Đang tham gia (Báo tăng mới)' },
                      { value: 'ADJUST_SALARY', label: 'Điều chỉnh mức lương đóng BHXH' },
                      { value: 'DECREASE', label: 'Đã báo giảm (Ngưng đóng BHXH)' },
                    ]}
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    {logForm.type === 'DECREASE' ? 'Ngày báo giảm *' : 'Ngày hiệu lực *'}
                  </label>
                  <DateInput
                    required
                    value={logForm.effectiveDate}
                    onChange={(e) => setLogForm({ ...logForm, effectiveDate: e.target.value })}
                    className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-xs text-slate-800"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Mức lương áp dụng đóng BHXH (VNĐ) *</label>
                <MoneyInput
                  required
                  value={logForm.appliedSalary ? logForm.appliedSalary : ''}
                  onValueChange={(_rawDigits, num) => {
                    setLogForm((prev) => ({ ...prev, appliedSalary: num }));
                  }}
                  placeholder="VD: 5.000.000"
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-xs font-mono font-semibold text-slate-800"
                />
              </div>

              <div className="flex justify-end gap-3 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={() => setShowLogModal(false)}
                  className="rounded-xl border border-slate-300 px-4 py-2 font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="rounded-xl bg-[#8BC34A] hover:bg-[#7CB342] disabled:bg-slate-300 text-[#0F1F0E] font-bold px-5 py-2 shadow-xs transition cursor-pointer"
                >
                  {submitting ? 'Đang lưu...' : 'Lưu Biến động BHXH'}
                </button>
              </div>
            </form>
            </div>
          </div>
        </div>
      )}

      {/* EDIT BHXH MODAL */}
      {showEditModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 backdrop-blur-[2px] p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white shadow-2xl overflow-hidden">
            <div className="h-[3px] w-full bg-[#8BC34A]" />
            <div className="p-6 space-y-4">
            <div className="flex justify-between items-center border-b border-slate-100 pb-3">
              <h2 className="text-base font-bold text-slate-900 font-heading">
                Cập nhật thông tin BHXH - {editingRecord?.employee?.fullName}
              </h2>
              <button
                type="button"
                onClick={() => setShowEditModal(false)}
                className="text-slate-400 hover:text-slate-600 font-bold cursor-pointer"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleEditSubmit} className="space-y-4 text-xs">
              {errorMsg && (
                <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-red-700 font-medium">
                  {errorMsg}
                </div>
              )}

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Mã số BHXH *</label>
                <input
                  type="text"
                  required
                  value={editForm.bhxhCode}
                  onChange={(e) => setEditForm({ ...editForm, bhxhCode: e.target.value })}
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-xs font-mono text-slate-800"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Ngày bắt đầu tham gia</label>
                <DateInput
                  value={editForm.joinDate}
                  onChange={(e) => setEditForm({ ...editForm, joinDate: e.target.value })}
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-xs text-slate-800"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Trạng thái BHXH *</label>
                <SearchableSelect
                  value={editForm.status}
                  onChange={(val) => {
                    const nextStatus = val || 'ACTIVE';
                    setEditForm({
                      ...editForm,
                      status: nextStatus,
                      decreaseDate:
                        nextStatus === 'DECREASED' && !editForm.decreaseDate
                          ? new Date().toISOString().slice(0, 10)
                          : editForm.decreaseDate,
                    });
                  }}
                  placeholder="Chọn trạng thái BHXH..."
                  options={[
                    { value: 'ACTIVE', label: 'Đang tham gia' },
                    { value: 'DECREASED', label: 'Đã báo giảm' },
                  ]}
                />
              </div>

              {editForm.status === 'DECREASED' && (
                <div className="rounded-xl border border-red-200 bg-red-50/60 p-3.5 space-y-1.5">
                  <label className="block font-bold text-red-800 text-xs">
                    Ngày báo giảm BHXH <span className="text-red-600">*</span>
                  </label>
                  <DateInput
                    required
                    value={editForm.decreaseDate}
                    onChange={(e) => setEditForm({ ...editForm, decreaseDate: e.target.value })}
                    className="w-full rounded-xl border border-red-300 px-3.5 py-2 text-xs text-slate-800 bg-white font-mono"
                  />
                  <p className="text-[11px] text-red-700">
                    Bắt buộc chọn ngày báo giảm để hệ thống ghi nhận lịch sử và thống kê Ngưng BHXH theo tháng/năm.
                  </p>
                </div>
              )}

              <div className="flex justify-end gap-3 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={() => setShowEditModal(false)}
                  className="rounded-xl border border-slate-300 px-4 py-2 font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="rounded-xl bg-[#8BC34A] hover:bg-[#7CB342] disabled:bg-slate-300 text-[#0F1F0E] font-bold px-5 py-2 shadow-xs transition cursor-pointer"
                >
                  {submitting ? 'Đang lưu...' : 'Lưu Thay đổi'}
                </button>
              </div>
            </form>
            </div>
          </div>
        </div>
      )}

      {/* FLUCTUATION HISTORY TIMELINE MODAL */}
      {selectedHistoryRecord && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 backdrop-blur-[2px] p-4">
          <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white shadow-2xl overflow-hidden">
            <div className="h-[3px] w-full bg-[#8BC34A]" />
            <div className="p-6 space-y-4">
            <div className="flex justify-between items-center border-b border-slate-100 pb-3">
              <div>
                <h3 className="font-bold text-slate-900 text-sm font-heading">
                  Lịch sử Quá trình BHXH - {selectedHistoryRecord.employee?.fullName}
                </h3>
                <p className="text-[11px] font-mono text-[#33691e]">
                  Mã số BHXH: {selectedHistoryRecord.bhxhCode}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedHistoryRecord(null)}
                className="text-slate-400 hover:text-slate-600 font-bold"
              >
                ✕
              </button>
            </div>

            <div className="space-y-3">
              {selectedHistoryRecord.logs?.length > 0 ? (
                <div className="border-l-2 border-[#8BC34A] pl-4 space-y-4 max-h-80 overflow-y-auto pr-2">
                  {selectedHistoryRecord.logs.map((log: any) => (
                    <div key={log.id} className="relative space-y-1">
                      <div className="flex items-center justify-between">
                        <span
                          className={`text-[11px] font-bold px-2 py-0.5 rounded-full ${
                            log.type === 'INCREASE'
                              ? 'bg-emerald-100 text-emerald-800'
                              : log.type === 'DECREASE'
                              ? 'bg-red-100 text-red-800'
                              : log.type === 'SUSPEND'
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-blue-100 text-blue-800'
                          }`}
                        >
                          {log.type === 'INCREASE'
                            ? 'Báo tăng mới'
                            : log.type === 'DECREASE'
                            ? 'Báo giảm'
                            : log.type === 'SUSPEND'
                            ? 'Tạm dừng đóng'
                            : 'Điều chỉnh lương đóng BHXH'}
                        </span>
                        <span className="text-[11px] font-mono text-slate-400">
                          {formatVNDateTime(log.effectiveDate, log.createdAt)}
                        </span>
                      </div>
                      <div className="text-xs font-semibold text-slate-800">
                        Mức lương đóng: <span className="font-mono text-emerald-800">{log.appliedSalary?.toLocaleString('vi-VN')} VNĐ</span>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="p-6 text-center text-xs text-slate-400">
                  Chưa ghi nhận đợt biến động nào cho hồ sơ này.
                </div>
              )}
            </div>

            <div className="flex justify-end pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setSelectedHistoryRecord(null)}
                className="rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 px-4 py-2 text-xs font-semibold cursor-pointer"
              >
                Đóng
              </button>
            </div>
            </div>
          </div>
        </div>
      )}

      {/* Delete confirmation modal */}
      {deleteConfirmId && (
        <div className="fixed inset-0 bg-slate-900/60 z-50 flex items-center justify-center p-4 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-white max-w-md w-full rounded-2xl p-6 shadow-2xl border border-slate-100 text-center space-y-4">
            <div className="w-12 h-12 rounded-full bg-red-100 text-red-600 flex items-center justify-center mx-auto">
              <Trash2 className="w-6 h-6" />
            </div>
            <div>
              <h3 className="text-lg font-bold text-slate-800">Xác nhận xóa hồ sơ BHXH</h3>
              <p className="text-sm text-slate-600 mt-2">
                Bạn có chắc chắn muốn xóa hồ sơ BHXH này không? Hành động này không thể hoàn tác.
              </p>
            </div>
            <div className="flex justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => setDeleteConfirmId(null)}
                className="w-1/2 border border-slate-300 hover:bg-slate-100 text-slate-700 font-semibold py-2.5 rounded-xl text-sm transition"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={executeDelete}
                className="w-1/2 bg-red-600 hover:bg-red-700 text-white font-bold py-2.5 rounded-xl text-sm transition shadow-sm"
              >
                Xóa hồ sơ
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Notification modal */}
      {notification && (
        <div className="fixed inset-0 bg-slate-900/60 z-50 flex items-center justify-center p-4 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-white max-w-sm w-full rounded-2xl p-6 shadow-2xl border border-slate-100 text-center space-y-4">
            <div
              className={`w-12 h-12 rounded-full flex items-center justify-center mx-auto ${
                notification.type === 'error' ? 'bg-red-100 text-red-600' : 'bg-emerald-100 text-emerald-600'
              }`}
            >
              {notification.type === 'error' ? <AlertCircle className="w-6 h-6" /> : <Shield className="w-6 h-6" />}
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-800">{notification.title}</h3>
              <p className="text-sm text-slate-600 mt-1">{notification.message}</p>
            </div>
            <div className="pt-2">
              <button
                type="button"
                onClick={() => setNotification(null)}
                className="w-full bg-[#8BC34A] hover:bg-[#7cb342] text-slate-950 font-bold py-2.5 rounded-xl text-sm transition"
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
