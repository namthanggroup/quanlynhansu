'use client';

import React, { useEffect, useState } from 'react';
import {
  FileText,
  Plus,
  Search,
  CheckCircle2,
  Eye,
  Pencil,
  Trash2,
  Calendar,
  AlertTriangle,
  AlertCircle,
  ShieldCheck,
  Download,
  Upload,
  Paperclip,
  Globe,
  Building2,
  Building,
  Check,
  Layers,
} from 'lucide-react';
import TablePagination from '@/components/TablePagination';
import { formatVNDate, formatVNDateTime } from '@/lib/date-format';
import SearchableSelect from '@/components/ui/SearchableSelect';
import { SearchBar } from '@/components/ui/SearchBar';
import { SortableTh } from '@/components/ui/SortableTh';
import { sortRows, toggleSortState, type SortState } from '@/lib/table-sort';
import { DateInput } from '@/components/ui/DateInput';

export default function DocumentsPage() {
  const [documents, setDocuments] = useState<any[]>([]);
  const [companies, setCompanies] = useState<any[]>([]);
  const [activeCompany, setActiveCompany] = useState<any>(null);
  const [currentUser, setCurrentUser] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [scopeFilter, setScopeFilter] = useState('ALL');
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);
  const [showModal, setShowModal] = useState(false);
  const [editingDoc, setEditingDoc] = useState<any>(null);
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [selectedDocDetails, setSelectedDocDetails] = useState<any>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);

  const isAdmin = Boolean(currentUser?.isSystemAdmin || currentUser?.roleInCompany === 'SYSTEM_ADMIN');
  const isDirector = Boolean(
    !isAdmin &&
      (currentUser?.roleInCompany === 'DIRECTOR' || currentUser?.roleInCompany === 'SUPERVISORY_BOARD')
  );

  const [formData, setFormData] = useState({
    docNumber: '',
    title: '',
    issuedDate: new Date().toISOString().slice(0, 10),
    effectiveDate: new Date().toISOString().slice(0, 10),
    isIndefinite: true,
    expiryDate: '',
    version: '1.0',
    status: 'EFFECTIVE',
    scopeType: 'ALL_GROUP' as 'ALL_GROUP' | 'SPECIFIC_COMPANIES',
    applicableCompanyIds: [] as string[],
  });

  const fetchDocuments = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/documents');
      const data = await res.json();
      setDocuments(Array.isArray(data) ? data : []);
    } catch {
      setDocuments([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchDocuments();

    fetch('/api/companies')
      .then((res) => res.json())
      .then((data) => setCompanies(Array.isArray(data) ? data : []))
      .catch(() => {});

    fetch('/api/auth/me')
      .then((res) => res.json())
      .then((data) => {
        if (data.user) setCurrentUser(data.user);
        if (data.activeCompany) setActiveCompany(data.activeCompany);
        if (data.companies && data.companies.length > 0) setCompanies(data.companies);
      })
      .catch(() => {});
  }, []);

  const openCreateModal = () => {
    setEditingDoc(null);
    setFormError('');
    setSelectedFile(null);
    const defaultCompId = activeCompany ? [activeCompany.id] : companies[0] ? [companies[0].id] : [];
    setFormData({
      docNumber: '',
      title: '',
      issuedDate: new Date().toISOString().slice(0, 10),
      effectiveDate: new Date().toISOString().slice(0, 10),
      isIndefinite: true,
      expiryDate: '',
      version: '1.0',
      status: 'EFFECTIVE',
      scopeType: isAdmin ? 'ALL_GROUP' : 'SPECIFIC_COMPANIES',
      applicableCompanyIds: defaultCompId,
    });
    setShowModal(true);
  };

  const openEditModal = (doc: any) => {
    setEditingDoc(doc);
    setFormError('');
    setSelectedFile(null);
    setFormData({
      docNumber: doc.docNumber || '',
      title: doc.title || '',
      issuedDate: doc.issuedDate || '',
      effectiveDate: doc.effectiveDate || '',
      isIndefinite: doc.isIndefinite !== false && !doc.expiryDate,
      expiryDate: doc.expiryDate || '',
      version: doc.version || '1.0',
      status: doc.status || 'EFFECTIVE',
      scopeType: isAdmin && doc.isAllGroup ? 'ALL_GROUP' : 'SPECIFIC_COMPANIES',
      applicableCompanyIds:
        Array.isArray(doc.applicableCompanyIds) && doc.applicableCompanyIds.length > 0
          ? doc.applicableCompanyIds
          : [doc.companyId],
    });
    setShowModal(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');

    if (!editingDoc && !selectedFile) {
      setFormError('Văn bản ban hành BẮT BUỘC phải đính kèm tệp văn bản/quyết định.');
      return;
    }

    if (formData.scopeType === 'SPECIFIC_COMPANIES' && formData.applicableCompanyIds.length === 0) {
      setFormError('Vui lòng chọn ít nhất một công ty áp dụng văn bản này.');
      return;
    }

    if (!formData.isIndefinite && !formData.expiryDate) {
      setFormError('Vui lòng chọn Ngày hết hạn hoặc tích chọn "Áp dụng không thời hạn".');
      return;
    }

    setSubmitting(true);

    try {
      const payload = new FormData();
      payload.append('docNumber', formData.docNumber);
      payload.append('title', formData.title);
      payload.append('issuedDate', formData.issuedDate);
      payload.append('effectiveDate', formData.effectiveDate);
      payload.append('version', formData.version);
      payload.append('isIndefinite', String(formData.isIndefinite));
      if (!formData.isIndefinite && formData.expiryDate) {
        payload.append('expiryDate', formData.expiryDate);
      }
      payload.append('status', formData.status);
      payload.append('scopeType', formData.scopeType);
      payload.append('applicableCompanyIds', JSON.stringify(formData.applicableCompanyIds));

      const selectedNames = companies
        .filter((c) => formData.applicableCompanyIds.includes(c.id))
        .map((c) => c.name);
      payload.append('applicableCompanyNames', JSON.stringify(selectedNames));

      if (selectedFile) {
        payload.append('file', selectedFile);
      }

      const url = editingDoc ? `/api/documents/${editingDoc.id}` : '/api/documents';
      const method = editingDoc ? 'PUT' : 'POST';

      const res = await fetch(url, {
        method,
        body: payload,
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Không thể lưu văn bản');

      setShowModal(false);
      fetchDocuments();
    } catch (err: any) {
      setFormError(err.message || 'Lỗi khi kết nối hệ thống');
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
      const res = await fetch(`/api/documents/${id}`, { method: 'DELETE' });
      if (res.ok) {
        setNotification({ title: 'Thành công', message: 'Đã xóa văn bản ban hành thành công', type: 'success' });
        fetchDocuments();
      } else {
        const data = await res.json();
        setNotification({ title: 'Lỗi', message: data.error || 'Không thể xóa văn bản', type: 'error' });
      }
    } catch {
      setNotification({ title: 'Lỗi hệ thống', message: 'Lỗi hệ thống khi xóa văn bản', type: 'error' });
    }
  };

  const handleMarkAsRead = async (docId: string) => {
    try {
      const res = await fetch(`/api/documents/${docId}/read`, { method: 'POST' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Không thể xác nhận');
      setNotification({ title: 'Thành công', message: 'Đã xác nhận đã đọc văn bản thành công!', type: 'success' });
      fetchDocuments();
    } catch (err: any) {
      setNotification({ title: 'Lỗi', message: err.message || 'Lỗi khi xác nhận', type: 'error' });
    }
  };

  const filteredDocs = documents.filter((doc) => {
    const matchSearch =
      doc.docNumber.toLowerCase().includes(search.toLowerCase()) ||
      doc.title.toLowerCase().includes(search.toLowerCase());
    const matchStatus = statusFilter === 'ALL' || doc.status === statusFilter;
    let matchScope = true;
    if (scopeFilter === 'ALL_GROUP') {
      matchScope = doc.isAllGroup;
    } else if (scopeFilter === 'SPECIFIC_COMPANIES') {
      matchScope = !doc.isAllGroup;
    }
    return matchSearch && matchStatus && matchScope;
  });

  useEffect(() => {
    setCurrentPage(1);
  }, [search, statusFilter, scopeFilter]);

  const [sort, setSort] = useState<SortState | null>(null);
  const handleSort = (key: string) => {
    setSort((prev) => toggleSortState(prev, key, 'asc'));
    setCurrentPage(1);
  };

  const sortedDocs = sortRows(filteredDocs, sort, {
    docNumber: (d) => d.docNumber,
    title: (d) => d.title,
    scope: (d) => (d.isAllGroup ? 'Toàn tập đoàn' : (d.applicableCompanyNames || []).join(', ')),
    fileName: (d) => d.fileName || '',
    issuedDate: (d) => d.issuedDate,
    effectiveDate: (d) => d.effectiveDate,
    status: (d) => d.status,
    reads: (d) => d.readReceipts?.length || 0,
  });

  const paginatedDocs = sortedDocs.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  const totalEffective = documents.filter((d) => d.status === 'EFFECTIVE').length;
  const totalPending = documents.filter((d) => d.status === 'PENDING').length;
  const totalExpired = documents.filter((d) => d.status === 'EXPIRED' || d.status === 'REPLACED').length;

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-800 flex items-center gap-2 font-heading">
            <FileText className="w-6 h-6 text-[#689f38]" />
            Văn bản Ban hành & Quy định Công ty
          </h1>
        </div>
        {!isDirector && (
          <button
            onClick={openCreateModal}
            className="bg-[#8BC34A] hover:bg-[#7cb342] text-slate-950 font-bold px-4 py-2 rounded-xl text-xs flex items-center justify-center gap-2 shadow-sm transition cursor-pointer w-full sm:w-auto"
          >
            <Plus className="w-4 h-4 text-slate-950" />
            Ban hành Văn bản / Quyết định mới
          </button>
        )}
      </div>

      {/* Stats Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3 sm:gap-4">
        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm flex items-center justify-between">
          <div>
            <div className="text-xs text-slate-400 font-semibold">Tổng văn bản ban hành</div>
            <div className="text-2xl font-bold text-slate-800 mt-1">{documents.length}</div>
          </div>
          <div className="p-3 bg-[#f1f8e9] rounded-xl text-[#33691e]">
            <FileText className="w-6 h-6" />
          </div>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm flex items-center justify-between">
          <div>
            <div className="text-xs text-slate-400 font-semibold">Đang còn hiệu lực</div>
            <div className="text-2xl font-bold text-emerald-700 mt-1">{totalEffective}</div>
          </div>
          <div className="p-3 bg-emerald-50 rounded-xl text-emerald-600">
            <ShieldCheck className="w-6 h-6" />
          </div>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm flex items-center justify-between sm:col-span-2 md:col-span-1">
          <div>
            <div className="text-xs text-slate-400 font-semibold">Hết hạn / Thay thế ({totalExpired}) - Chưa hiệu lực ({totalPending})</div>
            <div className="text-xl font-bold text-amber-700 mt-1">
              {totalExpired} hết hạn | {totalPending} sắp hiệu lực
            </div>
          </div>
          <div className="p-3 bg-amber-50 rounded-xl text-amber-600">
            <AlertTriangle className="w-6 h-6" />
          </div>
        </div>
      </div>

      {/* Filter & Search Bar */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between">
        <SearchBar
          value={search}
          onSearch={setSearch}
          size="sm"
          placeholder="Tìm theo số VB hoặc tiêu đề..."
          className="w-full md:w-96"
        />

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-1.5 w-full sm:w-auto">
            <span className="text-xs font-semibold text-slate-500 shrink-0">Phạm vi:</span>
            <div className="flex-1 sm:w-52">
              <SearchableSelect
                value={scopeFilter}
                onChange={(val) => setScopeFilter(val || 'ALL')}
                placeholder="Tất cả phạm vi"
                options={[
                  { value: 'ALL', label: 'Tất cả phạm vi' },
                  { value: 'ALL_GROUP', label: 'Toàn tập đoàn' },
                  { value: 'SPECIFIC_COMPANIES', label: 'Theo công ty cụ thể' },
                ]}
              />
            </div>
          </div>

          <div className="flex items-center gap-1.5 w-full sm:w-auto">
            <span className="text-xs font-semibold text-slate-500 shrink-0">Trạng thái:</span>
            <div className="flex-1 sm:w-56">
              <SearchableSelect
                value={statusFilter}
                onChange={(val) => setStatusFilter(val || 'ALL')}
                placeholder="Tất cả trạng thái"
                options={[
                  { value: 'ALL', label: 'Tất cả trạng thái' },
                  { value: 'EFFECTIVE', label: 'Đang còn hiệu lực' },
                  { value: 'PENDING', label: 'Chưa có hiệu lực (Sắp áp dụng)' },
                  { value: 'EXPIRED', label: 'Đã hết hiệu lực' },
                  { value: 'REPLACED', label: 'Đã bị thay thế' },
                ]}
              />
            </div>
          </div>
        </div>
      </div>

      {/* Documents List Table */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-xs text-slate-500">Đang tải danh sách văn bản...</div>
        ) : filteredDocs.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs text-slate-700 min-w-[980px]">
              <thead className="bg-slate-50 text-[11px] font-semibold text-slate-500 uppercase tracking-wider border-b border-slate-200">
                <tr>
                  <SortableTh label="Số văn bản / QĐ" sortKey="docNumber" sort={sort} onSort={handleSort} />
                  <SortableTh label="Tiêu đề văn bản" sortKey="title" sort={sort} onSort={handleSort} />
                  <SortableTh label="Phạm vi áp dụng" sortKey="scope" sort={sort} onSort={handleSort} />
                  <SortableTh label="Tệp đính kèm" sortKey="fileName" sort={sort} onSort={handleSort} />
                  <SortableTh label="Ngày ban hành" sortKey="issuedDate" sort={sort} onSort={handleSort} />
                  <SortableTh label="Thời hạn áp dụng" sortKey="effectiveDate" sort={sort} onSort={handleSort} />
                  <SortableTh label="Trạng thái (Tự động)" sortKey="status" sort={sort} onSort={handleSort} />
                  <SortableTh label="Lượt đọc" sortKey="reads" sort={sort} onSort={handleSort} />
                  <th className="px-4 py-3 text-right sticky right-0 bg-slate-50 shadow-[-6px_0_12px_-4px_rgba(0,0,0,0.06)] min-w-[120px] z-10">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {paginatedDocs.map((doc) => (
                  <tr
                    key={doc.id}
                    onDoubleClick={() => setSelectedDocDetails(doc)}
                    title="Nhấp đúp để xem danh sách nhân viên đã đọc"
                    className="group hover:bg-[#F1F8E9]/60 transition-colors cursor-pointer select-none"
                  >
                    <td className="px-4 py-3 font-mono font-bold text-[#33691e] whitespace-nowrap">
                      {doc.docNumber}
                    </td>
                    <td className="px-4 py-3 font-semibold text-slate-900 max-w-xs truncate">
                      {doc.title}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      {doc.isAllGroup ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-sky-50 text-sky-800 border border-sky-200">
                          <Globe className="w-3.5 h-3.5 text-[#2E7D32] shrink-0" />
                          Toàn tập đoàn
                        </span>
                      ) : (
                        <div className="space-y-0.5">
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-emerald-50 text-[#2e5318] border border-emerald-200">
                            <Building2 className="w-3.5 h-3.5 text-[#689f38] shrink-0" />
                            {doc.applicableCompanyNames?.length > 1
                              ? `${doc.applicableCompanyNames.length} công ty thành viên`
                              : doc.applicableCompanyNames?.[0] || doc.issuingCompany?.name || 'Theo công ty'}
                          </span>
                          {doc.issuingCompany && doc.issuingCompany.id !== activeCompany?.id && (
                            <div className="text-[10px] text-slate-400 pl-1 font-mono">
                              Ban hành: {doc.issuingCompany.code}
                            </div>
                          )}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      {doc.fileDriveId ? (
                        <a
                          href={`/api/documents/${doc.id}/download`}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-xs font-semibold text-[#33691e] hover:underline bg-[#f1f8e9] px-2.5 py-1 rounded-lg border border-[#c5e1a5]"
                        >
                          <Paperclip className="w-3.5 h-3.5" />
                          {doc.fileName || 'Tải văn bản gốc'}
                          <Download className="w-3 h-3 text-[#689f38] ml-0.5" />
                        </a>
                      ) : (
                        <span className="text-slate-400 italic">Chưa đính kèm</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-slate-600 whitespace-nowrap font-mono">
                      <span className="inline-flex items-center gap-1">
                        <Calendar className="w-3.5 h-3.5 text-slate-400" />
                        {formatVNDate(doc.issuedDate)}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-slate-600 whitespace-nowrap font-mono">
                      <div className="font-semibold text-slate-800">Từ: {formatVNDate(doc.effectiveDate)}</div>
                      <div className="text-[11px] text-slate-500">
                        Đến: {doc.isIndefinite ? <strong className="text-emerald-700 font-sans">Không thời hạn</strong> : formatVNDate(doc.expiryDate, 'Chưa đặt')}
                      </div>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                          doc.status === 'EFFECTIVE'
                            ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                            : doc.status === 'PENDING'
                            ? 'bg-sky-100 text-sky-800 border border-sky-200'
                            : doc.status === 'REPLACED'
                            ? 'bg-slate-100 text-slate-700 border border-slate-200'
                            : 'bg-amber-100 text-amber-800 border border-amber-200'
                        }`}
                      >
                        {doc.status === 'EFFECTIVE'
                          ? 'Còn hiệu lực'
                          : doc.status === 'PENDING'
                          ? 'Chưa có hiệu lực'
                          : doc.status === 'REPLACED'
                          ? 'Đã bị thay thế'
                          : 'Hết hiệu lực'}
                      </span>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => setSelectedDocDetails(doc)}
                        className="text-[#33691e] font-semibold hover:underline inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        {doc.readReceipts?.length || 0} NV đã đọc
                      </button>
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap space-x-1 sticky right-0 bg-white group-hover:bg-[#F1F8E9] shadow-[-6px_0_12px_-4px_rgba(0,0,0,0.06)] min-w-[120px] z-10">
                      {!isDirector && (
                        <>
                          <button
                            type="button"
                            onClick={() => handleMarkAsRead(doc.id)}
                            className="p-1.5 text-emerald-700 hover:bg-emerald-50 rounded-lg transition"
                            title="Xác nhận đã đọc văn bản"
                          >
                            <CheckCircle2 className="w-4 h-4" />
                          </button>
                          {(isAdmin || (doc.isOwnerCompany && !doc.isAllGroup)) && (
                            <>
                              <button
                                type="button"
                                onClick={() => openEditModal(doc)}
                                className="p-1.5 text-slate-600 hover:bg-slate-100 rounded-lg transition"
                                title="Chỉnh sửa văn bản"
                              >
                                <Pencil className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => promptDelete(doc.id)}
                                className="p-1.5 text-red-600 hover:bg-red-50 rounded-lg transition"
                                title="Xóa văn bản"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </>
                          )}
                        </>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="p-10 text-center text-slate-500 space-y-2">
            <FileText className="w-10 h-10 mx-auto text-slate-300" />
            <div className="font-semibold text-slate-700 text-sm">Chưa có văn bản ban hành nào</div>
            <p className="text-xs text-slate-400">
              Bấm &quot;Ban hành Văn bản / Quyết định mới&quot; ở góc trên để tạo văn bản quy định đầu tiên cho công ty.
            </p>
          </div>
        )}
        <TablePagination
          totalItems={filteredDocs.length}
          currentPage={currentPage}
          pageSize={pageSize}
          onPageChange={setCurrentPage}
          onPageSizeChange={(size) => {
            setPageSize(size);
            setCurrentPage(1);
          }}
        />
      </div>

      {/* CREATE / EDIT MODAL */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl space-y-4 max-h-[92vh] overflow-y-auto">
            <div className="flex justify-between items-center border-b border-slate-100 pb-3">
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2 font-heading">
                <FileText className="w-5 h-5 text-[#689f38]" />
                {editingDoc ? 'Chỉnh sửa Văn bản Ban hành' : 'Ban hành Văn bản / Quyết định mới'}
              </h2>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="text-slate-400 hover:text-slate-600 font-bold"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4 text-xs">
              {formError && (
                <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-red-700 font-medium">
                  {formError}
                </div>
              )}

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Số văn bản / Số Quyết định *</label>
                <input
                  type="text"
                  required
                  placeholder="VD: 01/2026/QĐ-NTG"
                  value={formData.docNumber}
                  onChange={(e) => setFormData({ ...formData, docNumber: e.target.value })}
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-xs font-mono text-slate-800"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Tiêu đề văn bản *</label>
                <textarea
                  rows={2}
                  required
                  placeholder="VD: Quy định về giờ làm việc và chế độ nghỉ phép năm 2026..."
                  value={formData.title}
                  onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-xs text-slate-800"
                />
              </div>

              {/* PHẠM VI ÁP DỤNG: CHỈ ADMIN MỚI ĐƯỢC CHỌN TOÀN TẬP ĐOÀN */}
              <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/80 p-3.5">
                <label className="block font-bold text-slate-800 text-xs">
                  Phạm vi áp dụng <span className="text-red-500">*</span>
                </label>

                {isAdmin ? (
                  <>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <button
                        type="button"
                        onClick={() => setFormData({ ...formData, scopeType: 'ALL_GROUP' })}
                        className={`p-3 rounded-xl border text-left transition flex flex-col gap-1 cursor-pointer ${
                          formData.scopeType === 'ALL_GROUP'
                            ? 'bg-sky-50/90 border-[#2E7D32] ring-2 ring-[#2E7D32]/20 text-sky-950 shadow-2xs'
                            : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        <div className="flex items-center justify-between font-bold text-xs">
                          <span className="flex items-center gap-1.5">
                            <Globe className={`w-4 h-4 ${formData.scopeType === 'ALL_GROUP' ? 'text-[#2E7D32]' : 'text-slate-400'}`} />
                            Toàn tập đoàn
                          </span>
                          {formData.scopeType === 'ALL_GROUP' && <Check className="w-4 h-4 text-[#2E7D32]" />}
                        </div>
                        <p className="text-[11px] text-slate-500 leading-relaxed mt-0.5">
                          Áp dụng chung cho tất cả các công ty thành viên trong Nam Thắng Group.
                        </p>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          const curId = activeCompany?.id || (companies[0] ? companies[0].id : '');
                          setFormData({
                            ...formData,
                            scopeType: 'SPECIFIC_COMPANIES',
                            applicableCompanyIds: [curId],
                          });
                        }}
                        className={`p-3 rounded-xl border text-left transition flex flex-col gap-1 cursor-pointer ${
                          formData.scopeType === 'SPECIFIC_COMPANIES'
                            ? 'bg-emerald-50/90 border-[#689f38] ring-2 ring-[#8BC34A]/20 text-slate-950 shadow-2xs'
                            : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        <div className="flex items-center justify-between font-bold text-xs">
                          <span className="flex items-center gap-1.5">
                            <Building2 className={`w-4 h-4 ${formData.scopeType === 'SPECIFIC_COMPANIES' ? 'text-[#689f38]' : 'text-slate-400'}`} />
                            Theo công ty cụ thể
                          </span>
                          {formData.scopeType === 'SPECIFIC_COMPANIES' && <Check className="w-4 h-4 text-[#689f38]" />}
                        </div>
                        <p className="text-[11px] text-slate-500 leading-relaxed mt-0.5">
                          Chỉ định áp dụng riêng cho một hoặc các công ty được Admin lựa chọn.
                        </p>
                      </button>
                    </div>

                    {formData.scopeType === 'SPECIFIC_COMPANIES' && (
                      <div className="space-y-2 pt-2 border-t border-slate-200/80">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-semibold text-slate-700">
                            Chọn công ty áp dụng ({formData.applicableCompanyIds.length}):
                          </span>
                          <div className="flex items-center gap-2 text-[11px]">
                            <button
                              type="button"
                              onClick={() =>
                                setFormData({
                                  ...formData,
                                  applicableCompanyIds: companies.map((c) => c.id),
                                })
                              }
                              className="text-[#33691e] font-semibold hover:underline cursor-pointer"
                            >
                              Chọn tất cả
                            </button>
                            <span className="text-slate-300">|</span>
                            <button
                              type="button"
                              onClick={() => {
                                const cur = companies.find((c) => c.id === activeCompany?.id) || companies[0];
                                setFormData({
                                  ...formData,
                                  applicableCompanyIds: cur ? [cur.id] : [],
                                });
                              }}
                              className="text-slate-600 hover:underline cursor-pointer"
                            >
                              Chỉ công ty hiện tại
                            </button>
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-48 overflow-y-auto p-2 bg-white rounded-xl border border-slate-200">
                          {companies.map((comp) => {
                            const isChecked = formData.applicableCompanyIds.includes(comp.id);
                            return (
                              <label
                                key={comp.id}
                                className={`flex items-start gap-2 p-2 rounded-lg border text-xs cursor-pointer transition ${
                                  isChecked
                                    ? 'bg-[#f1f8e9] border-[#c5e1a5] text-[#2e5318] font-medium'
                                    : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                                }`}
                              >
                                <input
                                  type="checkbox"
                                  checked={isChecked}
                                  onChange={(e) => {
                                    if (e.target.checked) {
                                      setFormData({
                                        ...formData,
                                        applicableCompanyIds: [...formData.applicableCompanyIds, comp.id],
                                      });
                                    } else {
                                      setFormData({
                                        ...formData,
                                        applicableCompanyIds: formData.applicableCompanyIds.filter(
                                          (id) => id !== comp.id
                                        ),
                                      });
                                    }
                                  }}
                                  className="mt-0.5 rounded text-[#8BC34A] focus:ring-[#8BC34A]"
                                />
                                <div className="flex-1 truncate">
                                  <span className="font-bold text-slate-900 mr-1 font-mono">[{comp.code}]</span>
                                  <span>{comp.name}</span>
                                </div>
                              </label>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </>
                ) : (
                  /* TÀI KHOẢN CÔNG TY THƯỜNG: CHỈ ĐƯỢC ĐĂNG CHO CÔNG TY ĐÓ */
                  <div className="p-3 bg-emerald-50/90 border border-[#689f38] rounded-xl text-xs text-[#2e5318] flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Building2 className="w-4 h-4 text-[#689f38] shrink-0" />
                      <div>
                        Áp dụng nội bộ cho công ty: <strong>[{activeCompany?.code}] {activeCompany?.name}</strong>
                      </div>
                    </div>
                    <Check className="w-4 h-4 text-[#689f38] shrink-0" />
                  </div>
                )}
              </div>

              {/* BẮT BUỘC ĐÍNH KÈM TỆP */}
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-2">
                <label className="block font-semibold text-slate-800 flex items-center gap-1.5">
                  <Upload className="w-4 h-4 text-[#689f38]" />
                  Tệp văn bản / Quyết định gốc {!editingDoc && <strong className="text-red-600">* (Bắt buộc)</strong>}
                </label>
                <input
                  type="file"
                  required={!editingDoc}
                  accept=".pdf,.doc,.docx,.png,.jpg,.zip"
                  onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
                  className="w-full text-xs text-slate-600 border border-slate-300 rounded-lg p-1.5 bg-white"
                />
                {editingDoc?.fileName && (
                  <div className="text-[11px] text-slate-500 italic">
                    Tệp hiện tại: <strong>{editingDoc.fileName}</strong> (Chọn tệp mới nếu muốn thay thế)
                  </div>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Ngày ban hành *</label>
                  <DateInput
                    required
                    value={formData.issuedDate}
                    onChange={(e) => setFormData({ ...formData, issuedDate: e.target.value })}
                    className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-xs text-slate-800"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Ngày hiệu lực *</label>
                  <DateInput
                    required
                    value={formData.effectiveDate}
                    onChange={(e) => setFormData({ ...formData, effectiveDate: e.target.value })}
                    className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-xs text-slate-800"
                  />
                </div>
              </div>

              {/* THỜI HẠN ÁP DỤNG: KHÔNG THỜI HẠN HOẶC CÓ NGÀY HẾT HẠN */}
              <div className="space-y-2 rounded-xl border border-emerald-100 bg-emerald-50/60 p-3">
                <div className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    id="isIndefinite"
                    checked={formData.isIndefinite}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        isIndefinite: e.target.checked,
                        expiryDate: e.target.checked ? '' : formData.expiryDate,
                      })
                    }
                    className="w-4 h-4 text-[#8BC34A] rounded focus:ring-[#8BC34A]"
                  />
                  <label htmlFor="isIndefinite" className="font-bold text-slate-800 text-xs cursor-pointer">
                    Áp dụng không thời hạn
                  </label>
                </div>

                {!formData.isIndefinite && (
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Ngày hết hạn *</label>
                    <DateInput
                      required={!formData.isIndefinite}
                      value={formData.expiryDate}
                      onChange={(e) => setFormData({ ...formData, expiryDate: e.target.value })}
                      className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-xs text-slate-800 bg-white"
                    />
                  </div>
                )}
              </div>



              <div className="flex justify-end gap-3 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="rounded-xl border border-slate-300 px-4 py-2 font-semibold text-slate-600 hover:bg-slate-50"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="rounded-xl bg-[#8BC34A] hover:bg-[#7cb342] disabled:bg-slate-300 text-slate-950 font-bold px-5 py-2 shadow-xs transition cursor-pointer"
                >
                  {submitting ? 'Đang lưu...' : 'Lưu & Ban hành'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* READ RECEIPTS DETAILS MODAL */}
      {selectedDocDetails && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl space-y-4">
            <div className="flex justify-between items-center border-b border-slate-100 pb-3">
              <div>
                <h3 className="font-bold text-slate-900 text-sm">{selectedDocDetails.title}</h3>
                <p className="text-[11px] font-mono text-[#33691e]">Số: {selectedDocDetails.docNumber}</p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedDocDetails(null)}
                className="text-slate-400 hover:text-slate-600 font-bold"
              >
                ✕
              </button>
            </div>

            <div className="space-y-2">
              <h4 className="font-bold text-slate-800 text-xs">
                Danh sách nhân viên đã xác nhận đọc ({selectedDocDetails.readReceipts?.length || 0}):
              </h4>
              {selectedDocDetails.readReceipts?.length > 0 ? (
                <div className="max-h-60 overflow-y-auto divide-y divide-slate-100 border border-slate-200 rounded-xl">
                  {selectedDocDetails.readReceipts.map((rc: any) => (
                    <div key={rc.id} className="p-2.5 flex justify-between items-center text-xs">
                      <div>
                        <div className="font-semibold text-slate-800">{rc.employee?.fullName}</div>
                        <div className="font-mono text-[10px] text-slate-400">{rc.employee?.employeeCode}</div>
                      </div>
                      <span className="text-[10px] text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded font-mono">
                        {formatVNDateTime(rc.readAt)}
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="p-6 text-center text-xs text-slate-400">
                  Chưa có nhân viên nào bấm xác nhận đã đọc.
                </div>
              )}
            </div>

            <div className="flex justify-end pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setSelectedDocDetails(null)}
                className="rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 px-4 py-2 text-xs font-semibold"
              >
                Đóng
              </button>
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
              <h3 className="text-lg font-bold text-slate-800">Xác nhận xóa văn bản ban hành</h3>
              <p className="text-sm text-slate-600 mt-2">
                Bạn có chắc chắn muốn xóa văn bản ban hành này không? Hành động này không thể hoàn tác.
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
                Xóa văn bản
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
              {notification.type === 'error' ? <AlertCircle className="w-6 h-6" /> : <FileText className="w-6 h-6" />}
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
