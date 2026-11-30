'use client';

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { SearchBar } from '@/components/ui/SearchBar';
import { SortableTh } from '@/components/ui/SortableTh';
import { sortRows, toggleSortState, type SortState } from '@/lib/table-sort';
import {
  FileText,
  Plus,
  Search,
  Download,
  Trash2,
  Edit,
  Braces,
  Building,
  MapPin,
  Check,
  Upload,
  AlertCircle,
  FileCheck,
} from 'lucide-react';
import TablePagination from '@/components/TablePagination';
import { SearchableSelect } from '@/components/ui/SearchableSelect';
import { ModalShell } from '@/components/ui/ModalShell';

interface Company {
  id: string;
  code: string;
  name: string;
}

interface Branch {
  id: string;
  code: string;
  name: string;
  companyId: string;
}

interface ContractType {
  id: string;
  code: string;
  name: string;
}

interface ContractTemplate {
  id: string;
  name: string;
  contractTypeId: string;
  companyIds: string[];
  branchIds?: string[];
  staffGroup?: string;
  isAllCompanies: boolean;
  isAllBranches?: boolean;
  applicableCompanies: Company[];
  applicableBranches?: Branch[];
  contractType: ContractType | null;
  fileName: string;
  fileSize: number;
  driveFileId: string;
  status: string;
  description?: string;
  createdAt: string;
}

export default function ContractTemplatesPage() {
  const router = useRouter();
  const [templates, setTemplates] = useState<ContractTemplate[]>([]);
  const [companies, setCompanies] = useState<Company[]>([]);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [contractTypes, setContractTypes] = useState<ContractType[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [filterType, setFilterType] = useState('');
  const [filterCompany, setFilterCompany] = useState('');
  const [filterBranch, setFilterBranch] = useState('');
  const [filterStaffGroup, setFilterStaffGroup] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);

  // Modal State
  const [showModal, setShowModal] = useState(false);
  const [editingTemplate, setEditingTemplate] = useState<ContractTemplate | null>(null);
  const [formData, setFormData] = useState({
    name: '',
    contractTypeId: '',
    staffGroup: 'ALL',
    companyIds: ['ALL'] as string[],
    branchIds: ['ALL'] as string[],
    description: '',
    status: 'ACTIVE',
  });
  const [file, setFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  const fetchData = async () => {
    setLoading(true);
    try {
      const [resTpl, resCat, resComp, resBranch] = await Promise.all([
        fetch('/api/contract-templates'),
        fetch('/api/catalogs?type=CONTRACT_TYPE'),
        fetch('/api/companies'),
        fetch('/api/branches?all=true'),
      ]);

      const dataTpl = resTpl.ok ? await resTpl.json() : {};
      const dataCat = resCat.ok ? await resCat.json() : [];
      const dataComp = resComp.ok ? await resComp.json() : [];
      const dataBranch = resBranch.ok ? await resBranch.json() : [];

      const rawTypes: ContractType[] = dataTpl.contractTypes?.length ? dataTpl.contractTypes : dataCat || [];
      const seenTypeKeys = new Set<string>();
      const loadedTypes = rawTypes.filter((t) => {
        const key = `${t.code || ''}_${t.name || ''}`.toLowerCase();
        if (seenTypeKeys.has(key)) return false;
        seenTypeKeys.add(key);
        return true;
      });
      const loadedComps = dataTpl.companies?.length ? dataTpl.companies : dataComp || [];
      const loadedBranches: Branch[] = dataTpl.branches?.length
        ? dataTpl.branches
        : Array.isArray(dataBranch)
        ? dataBranch
        : [];

      setTemplates(dataTpl.templates || []);
      setContractTypes(loadedTypes);
      setCompanies(loadedComps);
      setBranches(loadedBranches);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  const openAddModal = (defaultTypeId: string = 'ALL', defaultName: string = '') => {
    setEditingTemplate(null);
    setFormData({
      name: defaultName,
      contractTypeId: defaultTypeId,
      staffGroup: 'ALL',
      companyIds: ['ALL'],
      branchIds: ['ALL'],
      description: '',
      status: 'ACTIVE',
    });
    setFile(null);
    setErrorMessage('');
    setShowModal(true);
  };

  const openEditModal = (tpl: ContractTemplate) => {
    setEditingTemplate(tpl);
    setFormData({
      name: tpl.name,
      contractTypeId: tpl.contractTypeId,
      staffGroup: tpl.staffGroup || 'ALL',
      companyIds: tpl.isAllCompanies ? ['ALL'] : tpl.companyIds,
      branchIds: tpl.isAllBranches !== false ? ['ALL'] : tpl.branchIds?.length ? tpl.branchIds : ['ALL'],
      description: tpl.description || '',
      status: tpl.status || 'ACTIVE',
    });
    setFile(null);
    setErrorMessage('');
    setShowModal(true);
  };

  const availableBranchesForForm = React.useMemo(() => {
    if (formData.companyIds.includes('ALL')) return branches;
    return branches.filter((b) => formData.companyIds.includes(b.companyId));
  }, [branches, formData.companyIds]);

  const handleCompanyCheckboxChange = (companyId: string) => {
    if (companyId === 'ALL') {
      setFormData((prev) => ({
        ...prev,
        companyIds: ['ALL'],
      }));
      return;
    }

    setFormData((prev) => {
      let current = prev.companyIds.filter((id) => id !== 'ALL');
      if (current.includes(companyId)) {
        current = current.filter((id) => id !== companyId);
      } else {
        current.push(companyId);
      }
      const nextCompanyIds = current.length === 0 || current.length === companies.length ? ['ALL'] : current;
      const allowedBranchIds = new Set(
        (nextCompanyIds.includes('ALL') ? branches : branches.filter((b) => nextCompanyIds.includes(b.companyId))).map(
          (b) => b.id
        )
      );
      let nextBranchIds = prev.branchIds.includes('ALL')
        ? ['ALL']
        : prev.branchIds.filter((bid) => allowedBranchIds.has(bid));
      if (nextBranchIds.length === 0) nextBranchIds = ['ALL'];

      return { ...prev, companyIds: nextCompanyIds, branchIds: nextBranchIds };
    });
  };

  const handleBranchCheckboxChange = (branchId: string) => {
    if (branchId === 'ALL') {
      setFormData((prev) => ({
        ...prev,
        branchIds: ['ALL'],
      }));
      return;
    }

    setFormData((prev) => {
      let current = prev.branchIds.filter((id) => id !== 'ALL');
      if (current.includes(branchId)) {
        current = current.filter((id) => id !== branchId);
      } else {
        current.push(branchId);
      }
      if (current.length === 0 || current.length === availableBranchesForForm.length) {
        return { ...prev, branchIds: ['ALL'] };
      }
      return { ...prev, branchIds: current };
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage('');
    if (!formData.name.trim()) {
      setErrorMessage('Vui lòng nhập tên mẫu hợp đồng');
      return;
    }
    if (!formData.contractTypeId) {
      setErrorMessage('Vui lòng chọn loại hợp đồng áp dụng');
      return;
    }
    if (!editingTemplate && !file) {
      setErrorMessage('Vui lòng chọn tệp mẫu Word (.docx)');
      return;
    }

    setSubmitting(true);
    try {
      const data = new FormData();
      data.append('name', formData.name);
      data.append('contractTypeId', formData.contractTypeId);
      data.append('staffGroup', formData.staffGroup);
      data.append('companyIds', JSON.stringify(formData.companyIds));
      data.append('branchIds', JSON.stringify(formData.branchIds));
      data.append('description', formData.description);
      data.append('status', formData.status);
      if (file) data.append('file', file);

      const url = editingTemplate ? `/api/contract-templates/${editingTemplate.id}` : '/api/contract-templates';
      const method = editingTemplate ? 'PUT' : 'POST';

      const res = await fetch(url, { method, body: data });
      const result = await res.json();

      if (!res.ok) {
        setErrorMessage(result.error || 'Có lỗi xảy ra khi lưu mẫu hợp đồng');
      } else {
        setShowModal(false);
        fetchData();
      }
    } catch (err: any) {
      setErrorMessage(err.message || 'Lỗi kết nối máy chủ');
    } finally {
      setSubmitting(false);
    }
  };

  const [deleteConfirm, setDeleteConfirm] = useState<{ id: string; name: string } | null>(null);
  const [notification, setNotification] = useState<{ title: string; message: string; type: 'success' | 'error' } | null>(null);

  const promptDelete = (id: string, name: string) => {
    setDeleteConfirm({ id, name });
  };

  const executeDelete = async () => {
    if (!deleteConfirm) return;
    const { id } = deleteConfirm;
    setDeleteConfirm(null);
    try {
      const res = await fetch(`/api/contract-templates/${id}`, { method: 'DELETE' });
      if (res.ok) {
        setNotification({ title: 'Thành công', message: 'Đã xóa mẫu hợp đồng', type: 'success' });
        fetchData();
      } else {
        const err = await res.json();
        setNotification({ title: 'Lỗi', message: err.error || 'Không thể xóa mẫu hợp đồng', type: 'error' });
      }
    } catch {
      setNotification({ title: 'Lỗi hệ thống', message: 'Lỗi kết nối máy chủ', type: 'error' });
    }
  };

  const filteredTemplates = templates.filter((tpl) => {
    const matchesSearch =
      tpl.name.toLowerCase().includes(search.toLowerCase()) ||
      tpl.fileName.toLowerCase().includes(search.toLowerCase()) ||
      (tpl.contractType?.name || '').toLowerCase().includes(search.toLowerCase());

    const matchesType =
      !filterType ||
      tpl.contractTypeId === filterType ||
      (filterType !== 'DECISION_RESIGNED' &&
        filterType !== 'DECISION_TERMINATED' &&
        filterType !== 'DEBT_CONFIRMATION' &&
        tpl.contractTypeId === 'ALL');
    const matchesCompany =
      !filterCompany || tpl.isAllCompanies || tpl.companyIds.includes(filterCompany);
    const matchesBranch =
      !filterBranch ||
      tpl.isAllBranches !== false ||
      (Array.isArray(tpl.branchIds) && tpl.branchIds.includes(filterBranch));
    const tplStaffGroup = tpl.staffGroup || 'ALL';
    const matchesStaffGroup =
      !filterStaffGroup || tplStaffGroup === 'ALL' || tplStaffGroup === filterStaffGroup;

    return matchesSearch && matchesType && matchesCompany && matchesBranch && matchesStaffGroup;
  });

  useEffect(() => {
    setCurrentPage(1);
  }, [search, filterType, filterCompany, filterBranch, filterStaffGroup]);

  const [sort, setSort] = useState<SortState | null>(null);
  const handleSort = (key: string) => {
    setSort((prev) => toggleSortState(prev, key, 'asc'));
    setCurrentPage(1);
  };

  const sortedTemplates = sortRows(filteredTemplates, sort, {
    name: (t) => t.name || '',
    contractTypeName: (t) => t.contractType?.name || '',
    staffGroup: (t) => t.staffGroup || '',
    fileName: (t) => t.fileName || '',
    status: (t) => t.status || '',
  });

  const paginatedTemplates = sortedTemplates.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-6 rounded-xl border border-slate-200 shadow-sm">
        <div>
          <h1 className="text-2xl font-bold text-slate-800 flex items-center gap-2">
            <FileText className="w-7 h-7 text-[#689f38]" />
            Khai báo Mẫu Hợp đồng (DOCX)
          </h1>
          <p className="text-slate-500 text-sm mt-1">
            Khai báo riêng danh sách mẫu hợp đồng Word dạng:{' '}
            <span className="font-semibold text-slate-700">
              [Tên Mẫu Hợp Đồng] | [Loại Hợp Đồng Áp Dụng] | [Công Ty Áp Dụng (Chọn nhiều công ty)]
            </span>
          </p>
        </div>

        <div className="flex items-center gap-3">
          <button
            onClick={() => router.push('/contract-variables')}
            className="px-4 py-2 border border-slate-300 hover:bg-slate-50 text-slate-700 rounded-lg text-sm font-semibold flex items-center gap-2 transition"
          >
            <Braces className="w-4 h-4 text-[#689f38]" />
            Danh sách biến DOCX
          </button>
          <button
            onClick={() => openAddModal('ALL', '')}
            className="bg-[#8BC34A] hover:bg-[#7cb342] text-slate-950 font-bold px-4 py-2 rounded-lg font-semibold text-sm shadow-sm flex items-center gap-2 transition cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Thêm Mẫu mới
          </button>
        </div>
      </div>

      {/* Filter & Search Toolbar */}
      <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm flex flex-col md:flex-row items-center justify-between gap-4">
        <SearchBar
          value={search}
          onSearch={setSearch}
          placeholder="Tìm theo tên mẫu, tệp docx..."
          className="w-full md:w-96"
        />

        <div className="flex flex-wrap items-center gap-3 w-full md:w-auto">
          <div className="w-full sm:w-64">
            <SearchableSelect
              value={filterType}
              onChange={(val) => setFilterType(val)}
              placeholder="-- Tất cả loại mẫu hợp đồng / QĐ --"
              options={[
                { value: '', label: '-- Tất cả loại mẫu hợp đồng / quyết định --' },
                { value: 'DECISION_RESIGNED', label: 'Quyết định Nghỉ việc (Trạng thái: Nghỉ việc)' },
                { value: 'DECISION_TERMINATED', label: 'Quyết định Sa thải (Trạng thái: Sa thải)' },
                { value: 'DEBT_CONFIRMATION', label: 'Xác nhận Công nợ (Công nợ / Nghỉ việc)' },
                ...contractTypes.map((t) => ({
                  value: t.id,
                  label: `${t.name} (${t.code})`,
                })),
              ]}
            />
          </div>

          <div className="w-full sm:w-48">
            <SearchableSelect
              value={filterStaffGroup}
              onChange={(val) => setFilterStaffGroup(val)}
              placeholder="-- Tất cả khối nhân sự --"
              options={[
                { value: '', label: '-- Tất cả khối nhân sự --' },
                { value: 'DRIVER', label: 'Khối Lái xe' },
                { value: 'OFFICE', label: 'Khối Văn phòng' },
              ]}
            />
          </div>

          <div className="w-full sm:w-56">
            <SearchableSelect
              value={filterCompany}
              onChange={(val) => {
                setFilterCompany(val);
                setFilterBranch('');
              }}
              placeholder="-- Tất cả công ty áp dụng --"
              options={[
                { value: '', label: '-- Tất cả công ty áp dụng --' },
                ...companies.map((c) => ({
                  value: c.id,
                  label: c.name,
                })),
              ]}
            />
          </div>

          <div className="w-full sm:w-52">
            <SearchableSelect
              value={filterBranch}
              onChange={(val) => setFilterBranch(val)}
              placeholder="-- Tất cả chi nhánh --"
              options={[
                { value: '', label: '-- Tất cả chi nhánh --' },
                ...(filterCompany ? branches.filter((b) => b.companyId === filterCompany) : branches).map((b) => ({
                  value: b.id,
                  label: `${b.name} (${b.code})`,
                })),
              ]}
            />
          </div>
        </div>
      </div>

      {/* Table List */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50/50">
          <span className="font-semibold text-slate-700 text-sm">Danh sách Mẫu hợp đồng đã khai báo</span>
          <span className="text-xs text-slate-500">Tổng cộng: {filteredTemplates.length} mẫu</span>
        </div>

        {loading ? (
          <div className="p-12 text-center text-slate-400">Đang tải danh sách mẫu hợp đồng...</div>
        ) : filteredTemplates.length === 0 ? (
          <div className="p-12 text-center text-slate-400 space-y-2">
            <FileText className="w-12 h-12 text-slate-300 mx-auto" />
            <p className="font-medium text-slate-600">Chưa có mẫu hợp đồng nào phù hợp</p>
            <p className="text-xs">Hãy nhấn "Thêm Mẫu hợp đồng mới" để khai báo mẫu hợp đồng Word (.docx)</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm text-slate-700">
              <thead className="bg-slate-50 text-xs font-semibold text-slate-500 uppercase tracking-wider border-b border-slate-200">
                <tr>
                  <SortableTh label="Mẫu Hợp Đồng" sortKey="name" sort={sort} onSort={handleSort} className="px-6 py-3.5" />
                  <SortableTh label="Loại Hợp Đồng Áp Dụng" sortKey="contractTypeName" sort={sort} onSort={handleSort} className="px-6 py-3.5" />
                  <SortableTh label="Khối Nhân Sự" sortKey="staffGroup" sort={sort} onSort={handleSort} className="px-4 py-3.5" />
                  <th className="px-6 py-3.5">Công Ty / Chi Nhánh Áp Dụng</th>
                  <SortableTh label="Tệp Mẫu DOCX" sortKey="fileName" sort={sort} onSort={handleSort} className="px-6 py-3.5" />
                  <SortableTh label="Trạng Thái" sortKey="status" sort={sort} onSort={handleSort} align="center" className="px-4 py-3.5 text-center" />
                  <th className="px-6 py-3.5 text-right">Thao Tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {paginatedTemplates.map((tpl) => (
                  <tr
                    key={tpl.id}
                    onDoubleClick={() => openEditModal(tpl)}
                    title="Nhấn đúp để chỉnh sửa mẫu hợp đồng"
                    className="hover:bg-[#F1F8E9]/60 transition-colors cursor-pointer select-none"
                  >
                    <td className="px-6 py-4">
                      <div className="font-bold text-slate-800 text-base">{tpl.name}</div>
                      {tpl.description && <div className="text-xs text-slate-500 mt-0.5">{tpl.description}</div>}
                    </td>

                    <td className="px-6 py-4">
                      {tpl.contractTypeId === 'ALL' ? (
                        <span className="inline-flex items-center gap-1.5 bg-amber-50 text-amber-800 px-3 py-1 rounded-full text-xs font-bold border border-amber-200">
                          <FileCheck className="w-3.5 h-3.5 text-amber-600" />
                          Áp dụng tất cả hợp đồng
                        </span>
                      ) : tpl.contractTypeId === 'DECISION_RESIGNED' ? (
                        <span className="inline-flex items-center gap-1.5 bg-orange-50 text-orange-800 px-3 py-1 rounded-full text-xs font-bold border border-orange-200">
                          <FileCheck className="w-3.5 h-3.5 text-orange-600" />
                          Quyết định Nghỉ việc (Trạng thái: Nghỉ việc)
                        </span>
                      ) : tpl.contractTypeId === 'DECISION_TERMINATED' ? (
                        <span className="inline-flex items-center gap-1.5 bg-red-50 text-red-800 px-3 py-1 rounded-full text-xs font-bold border border-red-200">
                          <FileCheck className="w-3.5 h-3.5 text-red-600" />
                          Quyết định Sa thải (Trạng thái: Sa thải)
                        </span>
                      ) : tpl.contractTypeId === 'DEBT_CONFIRMATION' ? (
                        <span className="inline-flex items-center gap-1.5 bg-sky-50 text-sky-800 px-3 py-1 rounded-full text-xs font-bold border border-sky-200">
                          <FileCheck className="w-3.5 h-3.5 text-sky-600" />
                          Xác nhận Công nợ (Công nợ / Nghỉ việc)
                        </span>
                      ) : tpl.contractType ? (
                        <span className="inline-flex items-center gap-1.5 bg-[#f1f8e9] text-[#33691e] px-3 py-1 rounded-full text-xs font-semibold border border-[#c5e1a5]">
                          <FileCheck className="w-3.5 h-3.5 text-[#689f38]" />
                          {tpl.contractType.name}
                        </span>
                      ) : (
                        <span className="text-slate-400 text-xs">-</span>
                      )}
                    </td>

                    <td className="px-4 py-4 whitespace-nowrap">
                      {tpl.staffGroup === 'DRIVER' ? (
                        <span className="inline-flex items-center gap-1 bg-sky-50 text-sky-700 border border-sky-200 px-2.5 py-0.5 rounded-full text-xs font-bold">
                          Khối Lái xe
                        </span>
                      ) : tpl.staffGroup === 'OFFICE' ? (
                        <span className="inline-flex items-center gap-1 bg-[#F1F8E9] text-[#2E7D32] border border-[#C5E1A5] px-2.5 py-0.5 rounded-full text-xs font-bold">
                          Khối Văn phòng
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 bg-slate-100 text-slate-700 border border-slate-200 px-2.5 py-0.5 rounded-full text-xs font-semibold">
                          Tất cả
                        </span>
                      )}
                    </td>

                    <td className="px-6 py-4">
                      <div className="space-y-1.5">
                        {tpl.isAllCompanies ? (
                          <span className="inline-flex items-center gap-1 bg-[#F1F8E9] text-[#2E7D32] border border-[#C5E1A5] px-2.5 py-0.5 rounded text-xs font-semibold">
                            <Building className="w-3 h-3" /> Toàn tập đoàn ({companies.length} công ty)
                          </span>
                        ) : (
                          <div className="flex flex-wrap gap-1.5">
                            {tpl.applicableCompanies.map((c) => (
                              <span key={c.id} className="bg-blue-50 text-blue-700 border border-blue-200 text-xs px-2 py-0.5 rounded font-medium">
                                {c.name}
                              </span>
                            ))}
                          </div>
                        )}

                        {tpl.isAllBranches !== false ? (
                          <div className="text-[11px] text-slate-500 flex items-center gap-1">
                            <MapPin className="w-3 h-3 text-slate-400" />
                            <span>Tất cả chi nhánh thuộc công ty</span>
                          </div>
                        ) : (
                          <div className="flex flex-wrap gap-1">
                            {(tpl.applicableBranches || []).map((b) => (
                              <span
                                key={b.id}
                                className="inline-flex items-center gap-1 bg-amber-50 text-amber-800 border border-amber-200 text-[11px] px-2 py-0.5 rounded font-semibold"
                              >
                                <MapPin className="w-3 h-3 text-amber-600" />
                                {b.name} ({b.code})
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    </td>

                    <td className="px-6 py-4">
                      <a
                        href={`/api/contract-templates/${tpl.id}/download`}
                        className="inline-flex items-center gap-1.5 text-xs text-slate-700 hover:text-[#689f38] font-mono bg-slate-100 hover:bg-slate-200 px-2.5 py-1 rounded border border-slate-200 transition"
                      >
                        <Download className="w-3.5 h-3.5 text-slate-500" />
                        <span className="truncate max-w-[180px]">{tpl.fileName}</span>
                      </a>
                    </td>

                    <td className="px-4 py-4 text-center">
                      <span
                        className={`inline-flex items-center gap-1 text-xs px-2.5 py-0.5 rounded-full font-semibold ${
                          tpl.status === 'ACTIVE' ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-500'
                        }`}
                      >
                        {tpl.status === 'ACTIVE' ? <Check className="w-3 h-3" /> : null}
                        {tpl.status === 'ACTIVE' ? 'Hoạt động' : 'Tạm dừng'}
                      </span>
                    </td>

                    <td className="px-6 py-4 text-right">
                      <div className="flex items-center justify-end gap-2">
                        <button
                          onClick={() => openEditModal(tpl)}
                          className="p-1.5 text-slate-500 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition"
                          title="Sửa mẫu"
                        >
                          <Edit className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => promptDelete(tpl.id, tpl.name)}
                          className="p-1.5 text-slate-500 hover:text-red-600 hover:bg-red-50 rounded-lg transition"
                          title="Xóa mẫu"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <TablePagination
          totalItems={filteredTemplates.length}
          currentPage={currentPage}
          pageSize={pageSize}
          onPageChange={setCurrentPage}
          onPageSizeChange={(size) => {
            setPageSize(size);
            setCurrentPage(1);
          }}
        />
      </div>

      {/* Add / Edit Modal */}
      <ModalShell
        open={showModal}
        onClose={() => setShowModal(false)}
        title={editingTemplate ? 'Chỉnh sửa Mẫu hợp đồng' : 'Khai báo Mẫu hợp đồng mới'}
        icon={<FileText className="w-5 h-5 text-[#2E7D32]" />}
        maxWidth="lg"
      >
        <div className="space-y-4">
            {errorMessage && (
              <div className="p-3 bg-[#f1f8e9] border border-[#c5e1a5] text-[#33691e] text-xs rounded-lg flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 text-[#689f38]" />
                {errorMessage}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  1. Tên Mẫu Hợp Đồng <span className="text-[#689f38]">*</span>
                </label>
                <input
                  type="text"
                  required
                  placeholder="VD: Mẫu thử việc 1 (Dành cho Khối Văn phòng)"
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm text-slate-800 focus:ring-2 focus:ring-[#8BC34A]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  2. Loại Hợp Đồng / Quyết Định Áp Dụng <span className="text-[#689f38]">*</span>
                </label>
                <SearchableSelect
                  value={formData.contractTypeId}
                  onChange={(val) => setFormData({ ...formData, contractTypeId: val })}
                  placeholder="-- Chọn Loại Mẫu Áp Dụng --"
                  options={[
                    { value: 'DECISION_RESIGNED', label: 'Quyết định Nghỉ việc (Trạng thái: Nghỉ việc)' },
                    { value: 'DECISION_TERMINATED', label: 'Quyết định Sa thải (Trạng thái: Sa thải)' },
                    { value: 'DEBT_CONFIRMATION', label: 'Xác nhận Công nợ (Công nợ / Nghỉ việc)' },
                    { value: 'ALL', label: 'Áp dụng tất cả hợp đồng lao động' },
                    ...contractTypes.map((t) => ({
                      value: t.id,
                      label: `${t.name} (${t.code})`,
                    })),
                  ]}
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  3. Khối Nhân Sự Áp Dụng <span className="text-[#689f38]">*</span>
                </label>
                <SearchableSelect
                  value={formData.staffGroup}
                  onChange={(val) => setFormData({ ...formData, staffGroup: val || 'ALL' })}
                  placeholder="-- Chọn Khối Nhân Sự --"
                  options={[
                    { value: 'ALL', label: 'Tất cả (Lái xe & Văn phòng)' },
                    { value: 'DRIVER', label: 'Khối Lái xe' },
                    { value: 'OFFICE', label: 'Khối Văn phòng' },
                  ]}
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  4. Công Ty Áp Dụng (Có thể chọn nhiều công ty) <span className="text-[#689f38]">*</span>
                </label>
                <div className="space-y-2 border border-slate-200 rounded-lg p-3 bg-slate-50 max-h-48 overflow-y-auto">
                  <label className="flex items-center gap-2 text-xs font-bold text-[#2E7D32] cursor-pointer pb-2 border-b border-slate-200">
                    <input
                      type="checkbox"
                      checked={formData.companyIds.includes('ALL')}
                      onChange={() => handleCompanyCheckboxChange('ALL')}
                      className="rounded text-[#689f38] focus:ring-[#8BC34A]"
                    />
                    Tất cả công ty trong Tập đoàn (Toàn tập đoàn)
                  </label>

                  {companies.map((comp) => {
                    const isChecked = formData.companyIds.includes('ALL') || formData.companyIds.includes(comp.id);
                    return (
                      <label key={comp.id} className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => handleCompanyCheckboxChange(comp.id)}
                          className="rounded text-[#689f38] focus:ring-[#8BC34A]"
                        />
                        <span className="font-medium">{comp.name}</span>
                        <span className="text-slate-400 font-mono text-[10px]">({comp.code})</span>
                      </label>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  5. Chi Nhánh Áp Dụng (Có thể chọn nhiều chi nhánh) <span className="text-[#689f38]">*</span>
                </label>
                <div className="space-y-2 border border-slate-200 rounded-lg p-3 bg-slate-50 max-h-44 overflow-y-auto">
                  <label className="flex items-center gap-2 text-xs font-bold text-[#2E7D32] cursor-pointer pb-2 border-b border-slate-200">
                    <input
                      type="checkbox"
                      checked={formData.branchIds.includes('ALL')}
                      onChange={() => handleBranchCheckboxChange('ALL')}
                      className="rounded text-[#689f38] focus:ring-[#8BC34A]"
                    />
                    Tất cả chi nhánh thuộc công ty đã chọn ({availableBranchesForForm.length} chi nhánh)
                  </label>

                  {availableBranchesForForm.length === 0 ? (
                    <div className="text-xs text-slate-400 italic py-1">Không có chi nhánh nào thuộc công ty đã chọn</div>
                  ) : (
                    availableBranchesForForm.map((branch) => {
                      const isChecked =
                        formData.branchIds.includes('ALL') || formData.branchIds.includes(branch.id);
                      const comp = companies.find((c) => c.id === branch.companyId);
                      return (
                        <label key={branch.id} className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={() => handleBranchCheckboxChange(branch.id)}
                            className="rounded text-[#689f38] focus:ring-[#8BC34A]"
                          />
                          <span className="font-medium">{branch.name}</span>
                          <span className="text-slate-400 font-mono text-[10px]">({branch.code})</span>
                          {comp && (
                            <span className="text-[10px] bg-slate-200/70 text-slate-600 px-1.5 py-0.5 rounded font-medium">
                              {comp.code}
                            </span>
                          )}
                        </label>
                      );
                    })
                  )}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  6. Tệp mẫu Word (.docx) {editingTemplate ? '(Để trống nếu không thay đổi file)' : <span className="text-[#689f38]">*</span>}
                </label>
                <div className="flex items-center gap-3">
                  <input
                    type="file"
                    accept=".docx"
                    onChange={(e) => setFile(e.target.files?.[0] || null)}
                    className="w-full text-xs text-slate-600 file:mr-3 file:py-2 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-[#f1f8e9] file:text-[#33691e] hover:file:bg-[#f1f8e9]"
                  />
                </div>
                {editingTemplate && !file && (
                  <p className="text-[11px] text-slate-500 mt-1">Đang sử dụng tệp: <span className="font-mono">{editingTemplate.fileName}</span></p>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Mô tả ghi chú mẫu</label>
                <textarea
                  placeholder="Ghi chú chi tiết đối tượng dùng mẫu này..."
                  value={formData.description}
                  onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm text-slate-800 focus:ring-2 focus:ring-[#8BC34A]"
                  rows={2}
                />
              </div>

              <div className="flex justify-end gap-3 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-4 py-2 border border-slate-300 text-slate-600 rounded-lg text-sm font-medium hover:bg-slate-50 transition cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2 bg-[#8BC34A] hover:bg-[#7CB342] text-[#0F1F0E] font-bold rounded-lg text-sm shadow-sm transition disabled:opacity-50 flex items-center gap-2 cursor-pointer"
                >
                  {submitting ? 'Đang lưu...' : editingTemplate ? 'Cập nhật mẫu' : 'Lưu mẫu mới'}
                </button>
              </div>
            </form>
        </div>
      </ModalShell>

      {/* Delete confirmation modal */}
      {deleteConfirm && (
        <div className="fixed inset-0 bg-slate-900/60 z-50 flex items-center justify-center p-4 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-white max-w-md w-full rounded-2xl p-6 shadow-2xl border border-slate-100 text-center space-y-4">
            <div className="w-12 h-12 rounded-full bg-red-100 text-red-600 flex items-center justify-center mx-auto">
              <Trash2 className="w-6 h-6" />
            </div>
            <div>
              <h3 className="text-lg font-bold text-slate-800">Xác nhận xóa mẫu hợp đồng</h3>
              <p className="text-sm text-slate-600 mt-2">
                Bạn có chắc chắn muốn xóa mẫu hợp đồng <span className="font-semibold text-slate-800">"{deleteConfirm.name}"</span>?
                Hành động này không thể hoàn tác.
              </p>
            </div>
            <div className="flex justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => setDeleteConfirm(null)}
                className="w-1/2 border border-slate-300 hover:bg-slate-100 text-slate-700 font-semibold py-2.5 rounded-xl text-sm transition"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={executeDelete}
                className="w-1/2 bg-red-600 hover:bg-red-700 text-white font-bold py-2.5 rounded-xl text-sm transition shadow-sm"
              >
                Xóa mẫu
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
              {notification.type === 'error' ? <AlertCircle className="w-6 h-6" /> : <FileCheck className="w-6 h-6" />}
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
