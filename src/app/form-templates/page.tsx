'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { SearchBar } from '@/components/ui/SearchBar';
import { SortableTh } from '@/components/ui/SortableTh';
import { sortRows, toggleSortState, type SortState } from '@/lib/table-sort';
import {
  FolderDown,
  Plus,
  Search,
  Download,
  Pencil,
  Trash2,
  Upload,
  FileText,
  FileSpreadsheet,
  Archive,
  AlertTriangle,
  CheckCircle2,
  X,
  UserCheck,
  Calendar,
} from 'lucide-react';
import TablePagination from '@/components/TablePagination';
import { formatVNDateTime } from '@/lib/date-format';
import SearchableSelect from '@/components/ui/SearchableSelect';

const FORM_CATEGORIES: { code: string; label: string; badgeClass: string }[] = [
  { code: 'NHAN_SU', label: 'Hành chính & Nhân sự', badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
  { code: 'TUYEN_DUNG', label: 'Tuyển dụng & Thử việc', badgeClass: 'bg-blue-50 text-blue-800 border-blue-200' },
  { code: 'CHAM_CONG_PHEP', label: 'Chấm công & Nghỉ phép', badgeClass: 'bg-amber-50 text-amber-800 border-amber-200' },
  { code: 'LUONG_BHXH', label: 'Tiền lương & BHXH', badgeClass: 'bg-sky-50 text-sky-800 border-sky-200' },
  { code: 'DONG_PHUC_TAI_SAN', label: 'Đồng phục & Tài sản', badgeClass: 'bg-teal-50 text-teal-800 border-teal-200' },
  { code: 'KHAC', label: 'Biểu mẫu khác', badgeClass: 'bg-slate-100 text-slate-700 border-slate-200' },
];

function getCategoryMeta(code: string) {
  return (
    FORM_CATEGORIES.find((c) => c.code === code) || {
      code,
      label: code || 'Khác',
      badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
    }
  );
}

function formatFileSize(bytes: number | null | undefined): string {
  const b = Number(bytes || 0);
  if (b <= 0) return '—';
  if (b < 1024) return `${b} B`;
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
  return `${(b / (1024 * 1024)).toFixed(2)} MB`;
}

function getFileFormatBadge(fileName: string) {
  const ext = (fileName.split('.').pop() || '').toLowerCase();
  if (['doc', 'docx'].includes(ext)) {
    return { label: 'WORD', color: 'bg-blue-100 text-blue-800 border-blue-200', Icon: FileText };
  }
  if (['xls', 'xlsx', 'csv'].includes(ext)) {
    return { label: 'EXCEL', color: 'bg-emerald-100 text-emerald-800 border-emerald-200', Icon: FileSpreadsheet };
  }
  if (ext === 'pdf') {
    return { label: 'PDF', color: 'bg-red-100 text-red-800 border-red-200', Icon: FileText };
  }
  if (['zip', 'rar', '7z'].includes(ext)) {
    return { label: 'ZIP', color: 'bg-amber-100 text-amber-800 border-amber-200', Icon: Archive };
  }
  return { label: ext ? ext.toUpperCase() : 'FILE', color: 'bg-slate-100 text-slate-700 border-slate-200', Icon: FileText };
}

export default function FormTemplatesPage() {
  const [forms, setForms] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [isDirector, setIsDirector] = useState(false);

  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);

  const [showModal, setShowModal] = useState(false);
  const [editingForm, setEditingForm] = useState<any>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [deleteConfirm, setDeleteConfirm] = useState<{ id: string; title: string } | null>(null);
  const [notification, setNotification] = useState<{ title: string; message: string; type: 'success' | 'error' } | null>(null);

  const [formData, setFormData] = useState({
    title: '',
    category: 'NHAN_SU',
    description: '',
  });

  const fetchForms = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/form-templates');
      const data = await res.json();
      setForms(Array.isArray(data) ? data : []);
    } catch {
      setForms([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchForms();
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
  }, []);

  const filteredForms = useMemo(() => {
    return forms.filter((item) => {
      const q = search.trim().toLowerCase();
      const matchSearch =
        !q ||
        String(item.title || '').toLowerCase().includes(q) ||
        String(item.fileName || '').toLowerCase().includes(q) ||
        String(item.description || '').toLowerCase().includes(q);

      const matchCategory = categoryFilter === 'ALL' || item.category === categoryFilter;
      return matchSearch && matchCategory;
    });
  }, [forms, search, categoryFilter]);

  useEffect(() => {
    setCurrentPage(1);
  }, [search, categoryFilter]);

  const [sort, setSort] = useState<SortState | null>(null);
  const handleSort = (key: string) => {
    setSort((prev) => toggleSortState(prev, key, 'asc'));
    setCurrentPage(1);
  };

  const sortedForms = useMemo(
    () =>
      sortRows(filteredForms, sort, {
        title: (f) => f.title,
        category: (f) => f.category,
        fileName: (f) => f.fileName,
        createdAt: (f) => f.createdAt,
        downloadCount: (f) => Number(f.downloadCount || 0),
      }),
    [filteredForms, sort]
  );

  const paginatedForms = useMemo(() => {
    return sortedForms.slice((currentPage - 1) * pageSize, currentPage * pageSize);
  }, [sortedForms, currentPage, pageSize]);

  const openCreateModal = () => {
    setEditingForm(null);
    setSelectedFile(null);
    setFormError('');
    setFormData({
      title: '',
      category: 'NHAN_SU',
      description: '',
    });
    setShowModal(true);
  };

  const openEditModal = (item: any) => {
    setEditingForm(item);
    setSelectedFile(null);
    setFormError('');
    setFormData({
      title: item.title || '',
      category: item.category || 'NHAN_SU',
      description: item.description || '',
    });
    setShowModal(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');

    if (!formData.title.trim()) {
      setFormError('Vui lòng nhập Tên biểu mẫu.');
      return;
    }

    if (!editingForm && !selectedFile) {
      setFormError('Vui lòng chọn tệp biểu mẫu cần tải lên.');
      return;
    }

    setSubmitting(true);
    try {
      const payload = new FormData();
      payload.append('title', formData.title.trim());
      payload.append('category', formData.category);
      payload.append('description', formData.description.trim());
      if (selectedFile) {
        payload.append('file', selectedFile);
      }

      const url = editingForm ? `/api/form-templates/${editingForm.id}` : '/api/form-templates';
      const method = editingForm ? 'PUT' : 'POST';

      const res = await fetch(url, { method, body: payload });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Không thể lưu biểu mẫu');

      setShowModal(false);
      setNotification({
        title: 'Thành công',
        message: editingForm ? 'Đã cập nhật biểu mẫu thành công!' : 'Đã tải lên biểu mẫu mới thành công!',
        type: 'success',
      });
      fetchForms();
    } catch (err: any) {
      setFormError(err.message || 'Lỗi kết nối máy chủ');
    } finally {
      setSubmitting(false);
    }
  };

  const executeDelete = async () => {
    if (!deleteConfirm) return;
    const { id } = deleteConfirm;
    setDeleteConfirm(null);
    try {
      const res = await fetch(`/api/form-templates/${id}`, { method: 'DELETE' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Không thể xóa biểu mẫu');
      setNotification({ title: 'Đã xóa', message: 'Đã xóa biểu mẫu khỏi hệ thống.', type: 'success' });
      fetchForms();
    } catch (err: any) {
      setNotification({ title: 'Lỗi', message: err.message || 'Không thể xóa biểu mẫu', type: 'error' });
    }
  };

  const totalDownloads = useMemo(
    () => forms.reduce((sum, f) => sum + Number(f.downloadCount || 0), 0),
    [forms]
  );

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-800 flex items-center gap-2 font-heading">
            <FolderDown className="w-6 h-6 text-[#689f38]" />
            Quản lý Biểu mẫu Công ty
          </h1>
          <p className="text-slate-500 text-sm mt-1">
            Lưu trữ các biểu mẫu của công ty (Đơn xin nghỉ phép, Phiếu đề xuất, Biên bản bàn giao...), khi cần dùng có thể tải về ngay.
          </p>
        </div>

        {!isDirector && (
          <button
            type="button"
            onClick={openCreateModal}
            className="bg-[#8BC34A] hover:bg-[#7cb342] text-slate-950 font-bold px-4 py-2.5 rounded-xl text-xs flex items-center justify-center gap-2 shadow-sm transition cursor-pointer w-full sm:w-auto shrink-0"
          >
            <Plus className="w-4 h-4 text-slate-950" />
            Tải lên Biểu mẫu mới
          </button>
        )}
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs flex items-center justify-between">
          <div>
            <div className="text-xs text-slate-400 font-semibold">Tổng số biểu mẫu của công ty</div>
            <div className="text-2xl font-bold text-slate-800 mt-1">{forms.length}</div>
          </div>
          <div className="p-3 bg-[#f1f8e9] rounded-xl text-[#33691e]">
            <FolderDown className="w-6 h-6" />
          </div>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs flex items-center justify-between">
          <div>
            <div className="text-xs text-slate-400 font-semibold">Biểu mẫu Word / Excel</div>
            <div className="text-2xl font-bold text-blue-700 mt-1">
              {
                forms.filter((f) =>
                  ['doc', 'docx', 'xls', 'xlsx'].includes((String(f.fileName || '').split('.').pop() || '').toLowerCase())
                ).length
              }
            </div>
          </div>
          <div className="p-3 bg-blue-50 rounded-xl text-blue-600">
            <FileSpreadsheet className="w-6 h-6" />
          </div>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs flex items-center justify-between">
          <div>
            <div className="text-xs text-slate-400 font-semibold">Tổng lượt tải về</div>
            <div className="text-2xl font-bold text-emerald-700 mt-1">{totalDownloads}</div>
          </div>
          <div className="p-3 bg-emerald-50 rounded-xl text-emerald-600">
            <Download className="w-6 h-6" />
          </div>
        </div>
      </div>

      {/* Category Filter Pills & Search Toolbar */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs space-y-3">
        <div className="flex items-center gap-2 pb-3 border-b border-slate-100 overflow-x-auto sm:flex-wrap">
          <button
            type="button"
            onClick={() => setCategoryFilter('ALL')}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer whitespace-nowrap shrink-0 ${
              categoryFilter === 'ALL'
                ? 'bg-[#8BC34A] text-slate-950 shadow-2xs'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            Tất cả ({forms.length})
          </button>
          {FORM_CATEGORIES.map((cat) => {
            const count = forms.filter((f) => f.category === cat.code).length;
            return (
              <button
                key={cat.code}
                type="button"
                onClick={() => setCategoryFilter(cat.code)}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer whitespace-nowrap shrink-0 ${
                  categoryFilter === cat.code
                    ? 'bg-[#8BC34A] text-slate-950 shadow-2xs'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {cat.label} ({count})
              </button>
            );
          })}
        </div>

        <SearchBar
          value={search}
          onSearch={setSearch}
          size="sm"
          placeholder="Tìm theo tên biểu mẫu, ghi chú hoặc tên file..."
          className="w-full md:w-[440px]"
        />
      </div>

      {/* Forms List Table */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        {loading ? (
          <div className="p-10 text-center text-xs text-slate-500">Đang tải danh sách biểu mẫu...</div>
        ) : filteredForms.length === 0 ? (
          <div className="p-12 text-center text-slate-500 space-y-2">
            <FolderDown className="w-10 h-10 mx-auto text-slate-300" />
            <div className="font-semibold text-slate-700 text-sm">Chưa có biểu mẫu nào trong danh mục này</div>
            <p className="text-xs text-slate-400">
              Nhấn nút &quot;Tải lên Biểu mẫu mới&quot; ở góc trên để tải biểu mẫu lên cho công ty.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs text-slate-700 min-w-[880px]">
              <thead className="bg-slate-50 text-[11px] font-semibold text-slate-500 uppercase tracking-wider border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3.5 w-14 text-center">STT</th>
                  <SortableTh label="Tên biểu mẫu & Ghi chú" sortKey="title" sort={sort} onSort={handleSort} className="px-4 py-3.5" />
                  <SortableTh label="Phân loại danh mục" sortKey="category" sort={sort} onSort={handleSort} className="px-4 py-3.5" />
                  <SortableTh label="Tệp đính kèm" sortKey="fileName" sort={sort} onSort={handleSort} className="px-4 py-3.5" />
                  <SortableTh label="Người đăng / Ngày đăng" sortKey="createdAt" sort={sort} onSort={handleSort} className="px-4 py-3.5" />
                  <SortableTh label="Lượt tải" sortKey="downloadCount" sort={sort} onSort={handleSort} align="center" className="px-4 py-3.5 text-center" />
                  <th className="px-4 py-3.5 text-right sticky right-0 bg-slate-50 shadow-[-6px_0_12px_-4px_rgba(0,0,0,0.06)] min-w-[150px] z-10">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {paginatedForms.map((item, idx) => {
                  const catMeta = getCategoryMeta(item.category);
                  const fmtBadge = getFileFormatBadge(item.fileName || '');
                  const FmtIcon = fmtBadge.Icon;
                  const stt = (currentPage - 1) * pageSize + idx + 1;

                  return (
                    <tr
                      key={item.id}
                      onDoubleClick={() => {
                        if (!isDirector) openEditModal(item);
                      }}
                      title={!isDirector ? 'Nhấp đúp để chỉnh sửa biểu mẫu' : undefined}
                      className={`group hover:bg-[#F1F8E9]/60 transition-colors select-none ${!isDirector ? 'cursor-pointer' : ''}`}
                    >
                      <td className="px-4 py-3.5 text-center font-mono text-slate-400 font-bold">
                        {stt}
                      </td>

                      <td className="px-4 py-3.5 max-w-md">
                        <div className="font-bold text-slate-900 text-sm">{item.title}</div>
                        {item.description && (
                          <div className="text-[11px] text-slate-500 mt-0.5 line-clamp-2">{item.description}</div>
                        )}
                      </td>

                      <td className="px-4 py-3.5 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-bold border ${catMeta.badgeClass}`}
                        >
                          {catMeta.label}
                        </span>
                      </td>

                      <td className="px-4 py-3.5 whitespace-nowrap">
                        <div className="flex items-center gap-2">
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold border ${fmtBadge.color}`}
                          >
                            <FmtIcon className="w-3 h-3" />
                            {fmtBadge.label}
                          </span>
                          <div>
                            <div className="font-mono text-slate-700 font-medium truncate max-w-[220px]" title={item.fileName}>
                              {item.fileName}
                            </div>
                            <div className="text-[10px] text-slate-400 font-mono">{formatFileSize(item.fileSize)}</div>
                          </div>
                        </div>
                      </td>

                      <td className="px-4 py-3.5 whitespace-nowrap">
                        <div className="inline-flex items-center gap-1 font-semibold text-slate-800">
                          <UserCheck className="w-3.5 h-3.5 text-[#689f38]" />
                          {item.uploaderName}
                        </div>
                        <div className="text-[11px] text-slate-400 flex items-center gap-1 mt-0.5 font-mono">
                          <Calendar className="w-3 h-3" />
                          {formatVNDateTime(item.updatedAt)}
                        </div>
                      </td>

                      <td className="px-4 py-3.5 text-center font-mono font-bold text-slate-700">
                        {item.downloadCount || 0}
                      </td>

                      <td className="px-4 py-3.5 text-right whitespace-nowrap sticky right-0 bg-white group-hover:bg-[#F1F8E9] shadow-[-6px_0_12px_-4px_rgba(0,0,0,0.06)] min-w-[150px] z-10">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <a
                            href={`/api/form-templates/${item.id}/download`}
                            onClick={() => {
                              setTimeout(() => fetchForms(), 800);
                            }}
                            className="inline-flex items-center gap-1.5 bg-[#8BC34A] hover:bg-[#7cb342] text-slate-950 font-bold px-3 py-1.5 rounded-xl text-xs shadow-2xs transition"
                            title="Tải biểu mẫu này về máy"
                          >
                            <Download className="w-3.5 h-3.5" />
                            Tải về
                          </a>
                          {!isDirector && (
                            <>
                              <button
                                type="button"
                                onClick={() => openEditModal(item)}
                                className="p-1.5 text-slate-600 hover:bg-slate-100 rounded-lg transition cursor-pointer"
                                title="Chỉnh sửa hoặc cập nhật tệp biểu mẫu mới"
                              >
                                <Pencil className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setDeleteConfirm({ id: item.id, title: item.title })}
                                className="p-1.5 text-red-600 hover:bg-red-50 rounded-lg transition cursor-pointer"
                                title="Xóa biểu mẫu"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        <TablePagination
          totalItems={filteredForms.length}
          currentPage={currentPage}
          pageSize={pageSize}
          onPageChange={setCurrentPage}
          onPageSizeChange={(size) => {
            setPageSize(size);
            setCurrentPage(1);
          }}
        />
      </div>

      {/* CREATE / EDIT MODAL — GỌN GÀNG 4 TRƯỜNG CƠ BẢN */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl space-y-4">
            <div className="flex justify-between items-center border-b border-slate-100 pb-3">
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2 font-heading">
                <FolderDown className="w-5 h-5 text-[#689f38]" />
                {editingForm ? 'Cập nhật Biểu mẫu' : 'Tải lên Biểu mẫu mới'}
              </h2>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="text-slate-400 hover:text-slate-600 font-bold cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4 text-xs">
              {formError && (
                <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-red-700 font-medium">
                  {formError}
                </div>
              )}

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Tên biểu mẫu <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  placeholder="VD: Đơn xin nghỉ phép, Biên bản bàn giao công việc..."
                  value={formData.title}
                  onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#8BC34A]"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Phân loại danh mục <span className="text-red-500">*</span>
                </label>
                <SearchableSelect
                  value={formData.category}
                  onChange={(val) => setFormData({ ...formData, category: val || 'NHAN_SU' })}
                  placeholder="Chọn danh mục..."
                  options={FORM_CATEGORIES.map((c) => ({
                    value: c.code,
                    label: c.label,
                  }))}
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Ghi chú</label>
                <textarea
                  rows={2}
                  placeholder="Ghi chú thêm về biểu mẫu (nếu có)..."
                  value={formData.description}
                  onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#8BC34A]"
                />
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 space-y-2">
                <label className="block font-semibold text-slate-800 flex items-center gap-1.5">
                  <Upload className="w-4 h-4 text-[#689f38]" />
                  Tải tệp biểu mẫu lên {!editingForm && <span className="text-red-500">*</span>}
                </label>
                <input
                  type="file"
                  required={!editingForm}
                  accept=".doc,.docx,.xls,.xlsx,.csv,.pdf,.ppt,.pptx,.zip,.rar,.png,.jpg"
                  onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
                  className="w-full text-xs text-slate-600 border border-slate-300 rounded-lg p-1.5 bg-white file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-bold file:bg-[#f1f8e9] file:text-[#33691e] hover:file:bg-[#e8f5e9] cursor-pointer"
                />
                {editingForm?.fileName && !selectedFile && (
                  <div className="text-[11px] text-slate-500 italic">
                    Tệp hiện tại: <strong className="font-mono">{editingForm.fileName}</strong> (Chọn tệp mới nếu muốn thay thế)
                  </div>
                )}
              </div>

              <div className="flex justify-end gap-3 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="rounded-xl border border-slate-300 px-4 py-2 font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="rounded-xl bg-[#8BC34A] hover:bg-[#7cb342] disabled:bg-slate-300 text-slate-950 font-bold px-5 py-2 shadow-xs transition cursor-pointer"
                >
                  {submitting ? 'Đang tải lên...' : editingForm ? 'Lưu cập nhật' : 'Tải lên hệ thống'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* DELETE CONFIRM MODAL */}
      {deleteConfirm && (
        <div className="fixed inset-0 bg-slate-900/60 z-50 flex items-center justify-center p-4 backdrop-blur-xs">
          <div className="bg-white max-w-md w-full rounded-2xl p-6 shadow-2xl border border-slate-100 text-center space-y-4">
            <div className="w-12 h-12 rounded-full bg-red-100 text-red-600 flex items-center justify-center mx-auto">
              <Trash2 className="w-6 h-6" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-800">Xác nhận xóa biểu mẫu</h3>
              <p className="text-xs text-slate-600 mt-1.5">
                Bạn có chắc chắn muốn xóa biểu mẫu <strong>&quot;{deleteConfirm.title}&quot;</strong> khỏi hệ thống?
              </p>
            </div>
            <div className="flex justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => setDeleteConfirm(null)}
                className="w-1/2 border border-slate-300 hover:bg-slate-100 text-slate-700 font-semibold py-2 rounded-xl text-xs transition cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={executeDelete}
                className="w-1/2 bg-red-600 hover:bg-red-700 text-white font-bold py-2 rounded-xl text-xs transition shadow-xs cursor-pointer"
              >
                Xóa biểu mẫu
              </button>
            </div>
          </div>
        </div>
      )}

      {/* NOTIFICATION MODAL */}
      {notification && (
        <div className="fixed inset-0 bg-slate-900/60 z-50 flex items-center justify-center p-4 backdrop-blur-xs">
          <div className="bg-white max-w-sm w-full rounded-2xl p-6 shadow-2xl border border-slate-100 text-center space-y-4">
            <div
              className={`w-12 h-12 rounded-full flex items-center justify-center mx-auto ${
                notification.type === 'error' ? 'bg-red-100 text-red-600' : 'bg-emerald-100 text-emerald-600'
              }`}
            >
              {notification.type === 'error' ? (
                <AlertTriangle className="w-6 h-6" />
              ) : (
                <CheckCircle2 className="w-6 h-6" />
              )}
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-800">{notification.title}</h3>
              <p className="text-xs text-slate-600 mt-1">{notification.message}</p>
            </div>
            <button
              type="button"
              onClick={() => setNotification(null)}
              className="w-full bg-[#8BC34A] hover:bg-[#7cb342] text-slate-950 font-bold py-2 rounded-xl text-xs transition cursor-pointer"
            >
              Đồng ý
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
