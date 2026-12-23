'use client';

import React, { useEffect, useState } from 'react';
import { SearchBar } from '@/components/ui/SearchBar';
import {
  History,
  Search,
  Filter,
  RotateCcw,
  User,
  Building2,
  Calendar,
  Eye,
  ChevronLeft,
  ChevronRight,
  ShieldCheck,
  Activity,
  FilePlus,
  Edit3,
  Trash2,
  LogIn,
  X,
} from 'lucide-react';
import TablePagination from '@/components/TablePagination';
import { formatVNDateTime } from '@/lib/date-format';
import SearchableSelect from '@/components/ui/SearchableSelect';
import { DateInput } from '@/components/ui/DateInput';

const MODULE_LABELS: Record<string, string> = {
  AUTH: 'Đăng nhập & Phiên làm việc',
  EMPLOYEE: 'Hồ sơ Nhân viên',
  EMPLOYEE_DOCUMENT: 'Tài liệu Nhân viên',
  CONTRACT: 'Hợp đồng & Phụ lục',
  CONTRACT_TEMPLATE: 'Mẫu Hợp đồng',
  UNIFORM: 'Kho Đồng phục',
  UNIFORM_ISSUE: 'Cấp phát Đồng phục',
  ITEM_TRANSFER: 'Điều chuyển Kho',
  ISSUED_DOCUMENT: 'Văn bản Ban hành',
  FORM_TEMPLATE: 'Quản lý Biểu mẫu',
  BHXH: 'Bảo hiểm Xã hội',
  COMPANY: 'Quản lý Công ty',
  BRANCH: 'Quản lý Chi nhánh',
  CATALOG: 'Quản lý Danh mục',
  USER: 'Quản lý Tài khoản',
};

const ACTION_CONFIG: Record<string, { label: string; color: string }> = {
  LOGIN: { label: 'Đăng nhập', color: 'bg-sky-50 text-sky-700 border-sky-200' },
  LOGOUT: { label: 'Đăng xuất', color: 'bg-slate-100 text-slate-600 border-slate-200' },
  SWITCH_COMPANY: { label: 'Chuyển công ty', color: 'bg-cyan-50 text-cyan-800 border-cyan-200' },
  CREATE: { label: 'Tạo mới', color: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  UPDATE: { label: 'Cập nhật', color: 'bg-amber-50 text-amber-800 border-amber-200' },
  DELETE: { label: 'Xóa', color: 'bg-red-50 text-red-700 border-red-200' },
  IMPORT: { label: 'Nhập kho', color: 'bg-teal-50 text-teal-700 border-teal-200' },
  ISSUE: { label: 'Cấp phát', color: 'bg-[#f1f8e9] text-[#33691e] border-[#c5e1a5]' },
  APPROVE: { label: 'Phê duyệt', color: 'bg-green-50 text-green-700 border-green-200' },
  EXPORT: { label: 'Xuất dữ liệu', color: 'bg-blue-50 text-blue-700 border-blue-200' },
  CREATE_CONTRACT_ACCOUNT: { label: 'Tạo TK ĐK Hợp đồng', color: 'bg-[#f1f8e9] text-[#2e7d32] border-[#c5e1a5]' },
};

export default function AuditLogsPage() {
  const [logs, setLogs] = useState<any[]>([]);
  const [users, setUsers] = useState<any[]>([]);
  const [companies, setCompanies] = useState<any[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState('');
  const [moduleFilter, setModuleFilter] = useState('ALL');
  const [actionFilter, setActionFilter] = useState('ALL');
  const [userIdFilter, setUserIdFilter] = useState('ALL');
  const [companyIdFilter, setCompanyIdFilter] = useState('ALL');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  const [selectedLog, setSelectedLog] = useState<any | null>(null);

  const fetchLogs = async (targetPage = page, targetLimit = pageSize) => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      params.set('page', String(targetPage));
      params.set('limit', String(targetLimit));
      if (search.trim()) params.set('search', search.trim());
      if (moduleFilter !== 'ALL') params.set('module', moduleFilter);
      if (actionFilter !== 'ALL') params.set('action', actionFilter);
      if (userIdFilter !== 'ALL') params.set('userId', userIdFilter);
      if (companyIdFilter !== 'ALL') params.set('companyId', companyIdFilter);
      if (fromDate) params.set('fromDate', fromDate);
      if (toDate) params.set('toDate', toDate);

      const res = await fetch(`/api/audit-logs?${params.toString()}`);
      const data = await res.json();
      if (res.ok) {
        setLogs(Array.isArray(data.logs) ? data.logs : []);
        setTotal(data.total || 0);
        setTotalPages(data.totalPages || 1);
        if (Array.isArray(data.users)) setUsers(data.users);
        if (Array.isArray(data.companies)) setCompanies(data.companies);
      }
    } catch {
      setLogs([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setPage(1);
    fetchLogs(1, pageSize);
  }, [search, moduleFilter, actionFilter, userIdFilter, companyIdFilter, fromDate, toDate]);

  const handlePageChange = (newPage: number) => {
    if (newPage < 1 || newPage > totalPages) return;
    setPage(newPage);
    fetchLogs(newPage, pageSize);
  };

  const resetFilters = () => {
    setSearch('');
    setModuleFilter('ALL');
    setActionFilter('ALL');
    setUserIdFilter('ALL');
    setCompanyIdFilter('ALL');
    setFromDate('');
    setToDate('');
  };

  const getActionBadge = (action: string) => {
    return (
      ACTION_CONFIG[action] || {
        label: action,
        color: 'bg-slate-100 text-slate-700 border-slate-200',
      }
    );
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-800 flex items-center gap-2 font-heading">
            <History className="w-6 h-6 text-[#689f38]" />
            Nhật ký Hệ thống (Audit Log)
          </h1>
          <p className="text-slate-500 text-sm mt-1">
            Theo dõi toàn bộ lịch sử thao tác của người dùng trên hệ thống theo thời gian thực.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => fetchLogs(page)}
            className="bg-[#8BC34A] hover:bg-[#7cb342] text-slate-950 font-bold px-4 py-2 rounded-xl text-xs flex items-center gap-1.5 shadow-xs transition cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
            Làm mới dữ liệu
          </button>
        </div>
      </div>

      {/* Summary Stats */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs flex items-center gap-3.5">
          <div className="p-3 rounded-xl bg-[#f1f8e9] text-[#689f38]">
            <Activity className="w-5 h-5" />
          </div>
          <div>
            <div className="text-xs text-slate-500 font-medium">Tổng số bản ghi khớp</div>
            <div className="text-xl font-bold text-slate-900">{total.toLocaleString('vi-VN')}</div>
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs flex items-center gap-3.5">
          <div className="p-3 rounded-xl bg-emerald-50 text-emerald-600">
            <FilePlus className="w-5 h-5" />
          </div>
          <div>
            <div className="text-xs text-slate-500 font-medium">Thao tác Tạo mới / Nhập</div>
            <div className="text-xl font-bold text-slate-900">
              {logs.filter((l) => ['CREATE', 'IMPORT', 'ISSUE'].includes(l.action)).length} <span className="text-xs font-normal text-slate-400">(trang này)</span>
            </div>
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs flex items-center gap-3.5">
          <div className="p-3 rounded-xl bg-amber-50 text-amber-600">
            <Edit3 className="w-5 h-5" />
          </div>
          <div>
            <div className="text-xs text-slate-500 font-medium">Thao tác Cập nhật / Duyệt</div>
            <div className="text-xl font-bold text-slate-900">
              {logs.filter((l) => ['UPDATE', 'APPROVE'].includes(l.action)).length} <span className="text-xs font-normal text-slate-400">(trang này)</span>
            </div>
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs flex items-center gap-3.5">
          <div className="p-3 rounded-xl bg-sky-50 text-sky-600">
            <LogIn className="w-5 h-5" />
          </div>
          <div>
            <div className="text-xs text-slate-500 font-medium">Đăng nhập & Phiên</div>
            <div className="text-xl font-bold text-slate-900">
              {logs.filter((l) => ['LOGIN', 'LOGOUT', 'SWITCH_COMPANY'].includes(l.action)).length} <span className="text-xs font-normal text-slate-400">(trang này)</span>
            </div>
          </div>
        </div>
      </div>

      {/* Filters Bar */}
      <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs space-y-3">
        <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-6 gap-3">
          <SearchBar
            value={search}
            onSearch={setSearch}
            size="sm"
            placeholder="Tìm theo nội dung thao tác, tên user, email..."
            className="lg:col-span-2"
          />

          <SearchableSelect
            value={moduleFilter}
            onChange={(val) => setModuleFilter(val || 'ALL')}
            placeholder="-- Tất cả Phân hệ --"
            options={[
              { value: 'ALL', label: '-- Tất cả Phân hệ --' },
              ...Object.entries(MODULE_LABELS).map(([key, label]) => ({
                value: key,
                label,
              })),
            ]}
          />

          <SearchableSelect
            value={actionFilter}
            onChange={(val) => setActionFilter(val || 'ALL')}
            placeholder="-- Tất cả Hành động --"
            options={[
              { value: 'ALL', label: '-- Tất cả Hành động --' },
              ...Object.entries(ACTION_CONFIG).map(([key, cfg]) => ({
                value: key,
                label: cfg.label,
              })),
            ]}
          />

          <SearchableSelect
            value={userIdFilter}
            onChange={(val) => setUserIdFilter(val || 'ALL')}
            placeholder="-- Tất cả Người dùng --"
            options={[
              { value: 'ALL', label: '-- Tất cả Người dùng --' },
              ...users.map((u) => ({
                value: u.id,
                label: `${u.fullName} (${u.email})`,
              })),
            ]}
          />

          <SearchableSelect
            value={companyIdFilter}
            onChange={(val) => setCompanyIdFilter(val || 'ALL')}
            placeholder="-- Tất cả Công ty --"
            options={[
              { value: 'ALL', label: '-- Tất cả Công ty --' },
              ...companies.map((c) => ({
                value: c.id,
                label: `${c.name} (${c.code})`,
              })),
            ]}
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
          <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600">
            <div className="flex items-center gap-1.5">
              <Calendar className="w-3.5 h-3.5 text-slate-400" />
              <span>Từ ngày:</span>
              <DateInput
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                className="w-36 border border-slate-300 rounded-lg px-2.5 py-1 text-xs text-slate-800"
              />
            </div>
            <div className="flex items-center gap-1.5">
              <span>Đến ngày:</span>
              <DateInput
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                className="w-36 border border-slate-300 rounded-lg px-2.5 py-1 text-xs text-slate-800"
              />
            </div>
          </div>

          <button
            type="button"
            onClick={resetFilters}
            className="text-xs font-semibold text-slate-500 hover:text-slate-800 flex items-center gap-1 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Xóa bộ lọc
          </button>
        </div>
      </div>

      {/* Audit Logs Table */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
        {loading ? (
          <div className="p-10 text-center text-slate-500 text-sm">Đang tải nhật ký hệ thống...</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[950px] text-left text-xs text-slate-700">
              <thead className="bg-slate-50 text-slate-600 font-semibold uppercase tracking-wider border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3 whitespace-nowrap">Thời gian</th>
                  <th className="px-4 py-3 whitespace-nowrap min-w-[150px]">Người thực hiện</th>
                  <th className="px-4 py-3 whitespace-nowrap">Công ty</th>
                  <th className="px-4 py-3 whitespace-nowrap">Phân hệ</th>
                  <th className="px-4 py-3 whitespace-nowrap">Hành động</th>
                  <th className="px-4 py-3 min-w-[220px]">Nội dung chi tiết thao tác</th>
                  <th className="px-4 py-3 whitespace-nowrap">IP</th>
                  <th className="px-4 py-3 text-right whitespace-nowrap sticky right-0 bg-slate-50 z-20 shadow-[-6px_0_12px_-4px_rgba(0,0,0,0.06)] min-w-[90px]">
                    Chi tiết
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {logs.length > 0 ? (
                  logs.map((log) => {
                    const badge = getActionBadge(log.action);
                    return (
                      <tr
                        key={log.id}
                        onDoubleClick={() => setSelectedLog(log)}
                        title="Nhấp đúp để xem chi tiết nhật ký"
                        className="hover:bg-[#F1F8E9]/60 transition-colors select-text group"
                      >
                        <td className="px-4 py-3 font-mono text-slate-500 whitespace-nowrap">
                          {formatVNDateTime(log.createdAt)}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap min-w-[150px]">
                          <div className="font-semibold text-slate-800">{log.user?.fullName || 'Người dùng'}</div>
                          <div className="text-[11px] text-slate-400">{log.user?.email || '-'}</div>
                        </td>
                        <td className="px-4 py-3 text-slate-600 whitespace-nowrap">
                          {log.company ? (
                            <span className="inline-flex items-center gap-1 font-medium text-slate-700">
                              <span className="font-mono text-[10px] bg-slate-100 px-1.5 py-0.5 rounded font-bold">
                                {log.company.code}
                              </span>
                              <span className="truncate max-w-[140px]" title={log.company.name}>
                                {log.company.name}
                              </span>
                            </span>
                          ) : (
                            <span className="text-slate-400">Toàn hệ thống</span>
                          )}
                        </td>
                        <td className="px-4 py-3 font-medium text-slate-700 whitespace-nowrap">
                          {MODULE_LABELS[log.module] || log.module}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${badge.color}`}>
                            {badge.label}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-slate-700 min-w-[220px]">
                          <div className="line-clamp-2 font-medium">{log.summary || '-'}</div>
                        </td>
                        <td className="px-4 py-3 font-mono text-slate-400 whitespace-nowrap">
                          {log.ipAddress || '-'}
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap sticky right-0 bg-white group-hover:bg-[#F1F8E9] shadow-[-6px_0_12px_-4px_rgba(0,0,0,0.06)] min-w-[90px] z-10">
                          <button
                            type="button"
                            onClick={() => setSelectedLog(log)}
                            className="inline-flex items-center gap-1 bg-[#f1f8e9] hover:bg-[#e8f5e9] text-[#33691e] border border-[#c5e1a5] px-2.5 py-1 rounded-lg text-xs font-bold transition cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5" /> Xem
                          </button>
                        </td>
                      </tr>
                    );
                  })
                ) : (
                  <tr>
                    <td colSpan={8} className="p-10 text-center text-slate-400">
                      Chưa có nhật ký thao tác nào phù hợp với bộ lọc.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination */}
        <TablePagination
          totalItems={total}
          currentPage={page}
          pageSize={pageSize}
          onPageChange={handlePageChange}
          onPageSizeChange={(newSize) => {
            setPageSize(newSize);
            setPage(1);
            fetchLogs(1, newSize);
          }}
        />
      </div>

      {/* Log Detail Modal */}
      {selectedLog && (
        <div className="fixed inset-0 bg-slate-900/60 z-50 flex items-center justify-center p-4 backdrop-blur-sm">
          <div className="bg-white max-w-xl w-full rounded-2xl p-6 shadow-2xl border border-slate-200 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-base font-bold text-slate-800 flex items-center gap-2">
                <History className="w-5 h-5 text-[#689f38]" />
                Chi tiết Nhật ký Thao tác
              </h3>
              <button
                type="button"
                onClick={() => setSelectedLog(null)}
                className="text-slate-400 hover:text-slate-600 p-1 rounded-lg cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs bg-slate-50 p-4 rounded-xl border border-slate-200/80">
              <div>
                <span className="text-slate-400 block">Thời gian thực hiện:</span>
                <strong className="font-mono text-slate-800">
                  {formatVNDateTime(selectedLog.createdAt)}
                </strong>
              </div>
              <div>
                <span className="text-slate-400 block">Người thực hiện:</span>
                <strong className="text-slate-800">
                  {selectedLog.user?.fullName} ({selectedLog.user?.email})
                </strong>
              </div>
              <div>
                <span className="text-slate-400 block">Phân hệ:</span>
                <strong className="text-slate-800">
                  {MODULE_LABELS[selectedLog.module] || selectedLog.module}
                </strong>
              </div>
              <div>
                <span className="text-slate-400 block">Hành động:</span>
                <strong className="text-slate-800">
                  {getActionBadge(selectedLog.action).label} ({selectedLog.action})
                </strong>
              </div>
              <div>
                <span className="text-slate-400 block">Công ty:</span>
                <strong className="text-slate-800">
                  {selectedLog.company ? `${selectedLog.company.name} (${selectedLog.company.code})` : 'Toàn hệ thống'}
                </strong>
              </div>
              <div>
                <span className="text-slate-400 block">Địa chỉ IP / Mã bản ghi:</span>
                <strong className="font-mono text-slate-800">
                  {selectedLog.ipAddress || '-'} / {selectedLog.recordId || '-'}
                </strong>
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="text-xs font-semibold text-slate-700">Dữ liệu chi tiết (JSON):</div>
              <pre className="bg-slate-900 text-green-300 p-4 rounded-xl text-xs font-mono overflow-x-auto max-h-64">
                {JSON.stringify(selectedLog.details || selectedLog.detailsJson, null, 2)}
              </pre>
            </div>

            <div className="flex justify-end pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setSelectedLog(null)}
                className="bg-[#8BC34A] hover:bg-[#7cb342] text-slate-950 font-bold px-5 py-2 rounded-xl text-xs transition cursor-pointer"
              >
                Đóng
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

