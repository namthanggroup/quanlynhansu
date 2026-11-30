'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Building, Building2, Plus, MapPin, Phone, Mail, FileText, Users, Pencil, ChevronDown, ChevronRight, UserCheck, Search } from 'lucide-react';
import TablePagination from '@/components/TablePagination';
import { ModalShell } from '@/components/ui/ModalShell';
import { SearchBar } from '@/components/ui/SearchBar';
import { SortableTh } from '@/components/ui/SortableTh';
import { sortRows, toggleSortState, type SortState } from '@/lib/table-sort';
import { Button } from '@/components/ui/Button';
import { AlertBanner } from '@/components/ui/AlertBanner';

const emptyCompanyForm = {
  code: '',
  name: '',
  taxCode: '',
  address: '',
  phone: '',
  email: '',
};

const emptyBranchForm = {
  companyId: '',
  code: '',
  name: '',
  address: '',
  phone: '',
  email: '',
  representativeName: '',
  representativeTitle: '',
  authorizedSignerName: '',
  authorizedSignerTitle: '',
  authorizationDocument: '',
};

export default function CompaniesPage() {
  const router = useRouter();
  const [companies, setCompanies] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [showModal, setShowModal] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formData, setFormData] = useState(emptyCompanyForm);
  const [branches, setBranches] = useState<any[]>([]);
  const [expandedCompanyId, setExpandedCompanyId] = useState<string | null>(null);
  const [showBranchModal, setShowBranchModal] = useState(false);
  const [editingBranchId, setEditingBranchId] = useState<string | null>(null);
  const [branchForm, setBranchForm] = useState(emptyBranchForm);
  const [branchError, setBranchError] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [sort, setSort] = useState<SortState | null>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);

  const handleSort = (key: string) => {
    setSort((prev) => toggleSortState(prev, key, 'asc'));
    setCurrentPage(1);
  };

  const filteredCompanies = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    const list = !q
      ? companies
      : companies.filter(
          (comp) =>
            comp.code?.toLowerCase().includes(q) ||
            comp.name?.toLowerCase().includes(q) ||
            comp.taxCode?.toLowerCase().includes(q) ||
            comp.phone?.toLowerCase().includes(q) ||
            comp.email?.toLowerCase().includes(q) ||
            comp.address?.toLowerCase().includes(q)
        );
    return sortRows(list, sort, {
      code: (c) => c.code,
      name: (c) => c.name,
      taxCode: (c) => c.taxCode,
      branchesCount: (c) => branches.filter((b) => b.companyId === c.id).length,
      phone: (c) => c.phone || c.email,
      address: (c) => c.address,
      employeesCount: (c) => c._count?.employees || 0,
    });
  }, [companies, branches, searchTerm, sort]);

  const paginatedCompanies = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return filteredCompanies.slice(start, start + pageSize);
  }, [filteredCompanies, currentPage, pageSize]);

  const openCreate = () => {
    setEditingId(null);
    setFormData(emptyCompanyForm);
    setError('');
    setShowModal(true);
  };
  const openEdit = (company: any) => {
    setEditingId(company.id);
    setFormData(
      Object.fromEntries(Object.keys(emptyCompanyForm).map((key) => [key, company[key] ?? ''])) as typeof emptyCompanyForm
    );
    setError('');
    setShowModal(true);
  };

  const fetchCompanies = async () => {
    setLoading(true);
    setError('');

    try {
      const [res, branchRes] = await Promise.all([fetch('/api/companies'), fetch('/api/branches?all=true')]);

      if (res.status === 401) {
        router.replace('/login');
        return;
      }

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Không thể tải danh sách công ty');
      }

      setCompanies(Array.isArray(data) ? data : []);
      const branchData = await branchRes.json();
      setBranches(Array.isArray(branchData) ? branchData : []);
    } catch (err) {
      setCompanies([]);
      setError(err instanceof Error ? err.message : 'Không thể tải danh sách công ty');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchCompanies();
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const res = await fetch(editingId ? `/api/companies/${editingId}` : '/api/companies', {
      method: editingId ? 'PUT' : 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(formData),
    });
    if (res.ok) {
      setShowModal(false);
      setFormData(emptyCompanyForm);
      fetchCompanies();
      return;
    }

    const data = await res.json().catch(() => null);
    setError(data?.error || (editingId ? 'Không thể cập nhật công ty' : 'Không thể tạo công ty'));
  };

  const openCreateBranch = (companyId: string) => {
    setEditingBranchId(null);
    setBranchForm({ ...emptyBranchForm, companyId });
    setBranchError('');
    setShowBranchModal(true);
  };

  const openEditBranch = (branch: any) => {
    setEditingBranchId(branch.id);
    setBranchForm(
      Object.fromEntries(Object.keys(emptyBranchForm).map((key) => [key, branch[key] ?? ''])) as typeof emptyBranchForm
    );
    setBranchError('');
    setShowBranchModal(true);
  };

  const handleBranchSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBranchError('');
    const res = await fetch(editingBranchId ? `/api/branches/${editingBranchId}` : '/api/branches', {
      method: editingBranchId ? 'PUT' : 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(branchForm),
    });
    const data = await res.json().catch(() => null);
    if (!res.ok) return setBranchError(data?.error || 'Không thể lưu chi nhánh');
    setShowBranchModal(false);
    await fetchCompanies();
    setExpandedCompanyId(branchForm.companyId);
  };

  return (
    <div className="space-y-5">
      <div className="bg-white rounded-xl border border-[#E2E8F0] p-5 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-[22px] leading-[30px] font-bold text-[#0F172A] flex items-center gap-2">
            <Building className="w-6 h-6 text-[#2E7D32]" />
            Quản lý Công ty trực thuộc Tập đoàn
          </h1>
          <p className="text-[#475569] text-xs sm:text-sm mt-1">
            Mỗi công ty quản lý các chi nhánh, phòng ban và quy định nhân sự riêng biệt. Nhấp đúp dòng công ty để chỉnh sửa hoặc bấm vào cột chi nhánh để xem danh sách chi nhánh trực thuộc.
          </p>
        </div>
        <Button variant="primary" leftIcon={<Plus className="w-4 h-4" />} onClick={openCreate}>
          Thêm Công ty mới
        </Button>
      </div>

      {error && !showModal && <AlertBanner variant="danger">{error}</AlertBanner>}

      <div className="bg-white rounded-xl border border-[#E2E8F0] shadow-2xs overflow-hidden">
        <div className="p-4 border-b border-[#E2E8F0] bg-[#F8FAFC]/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <SearchBar
            value={searchTerm}
            onSearch={(val) => {
              setSearchTerm(val);
              setCurrentPage(1);
            }}
            placeholder="Tìm mã công ty, tên công ty, MST, SĐT, địa chỉ..."
            className="flex-1 max-w-lg"
          />
          <div className="text-xs text-[#64748B]">
            Tổng cộng <strong className="font-mono text-[#0F172A]">{filteredCompanies.length}</strong> công ty ·{' '}
            <strong className="font-mono text-[#2E7D32]">{branches.length}</strong> chi nhánh
          </div>
        </div>

        {loading ? (
          <div className="p-10 text-center text-sm text-[#64748B]">Đang tải danh sách công ty...</div>
        ) : filteredCompanies.length === 0 ? (
          <div className="p-10 text-center text-sm text-[#64748B]">
            {companies.length === 0
              ? 'Chưa có công ty nào. Nhấn “Thêm Công ty mới” để bắt đầu.'
              : 'Không tìm thấy công ty phù hợp với từ khóa.'}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[900px] text-left border-collapse">
              <thead>
                <tr className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[11px] font-bold text-[#475569] uppercase tracking-wider">
                  <SortableTh label="Mã CT" sortKey="code" sort={sort} onSort={handleSort} className="px-4 py-3 whitespace-nowrap" />
                  <SortableTh label="Tên Công ty" sortKey="name" sort={sort} onSort={handleSort} className="px-4 py-3 min-w-[240px]" />
                  <SortableTh label="Mã số thuế" sortKey="taxCode" sort={sort} onSort={handleSort} className="px-4 py-3 whitespace-nowrap" />
                  <SortableTh label="Chi nhánh" sortKey="branchesCount" sort={sort} onSort={handleSort} className="px-4 py-3 whitespace-nowrap" />
                  <SortableTh label="Điện thoại / Email" sortKey="phone" sort={sort} onSort={handleSort} className="px-4 py-3 whitespace-nowrap" />
                  <SortableTh label="Địa chỉ trụ sở" sortKey="address" sort={sort} onSort={handleSort} className="px-4 py-3 min-w-[220px]" />
                  <SortableTh label="Nhân sự" sortKey="employeesCount" sort={sort} onSort={handleSort} align="right" className="px-4 py-3 text-right whitespace-nowrap" />
                  <th className="px-4 py-3 text-right whitespace-nowrap sticky right-0 bg-[#F8FAFC] z-20 shadow-[-6px_0_12px_-4px_rgba(0,0,0,0.06)] min-w-[120px]">
                    Thao tác
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9] text-xs">
                {paginatedCompanies.map((comp) => {
                  const companyBranches = branches.filter((branch) => branch.companyId === comp.id);
                  const expanded = expandedCompanyId === comp.id;
                  return (
                    <React.Fragment key={comp.id}>
                      <tr
                        onDoubleClick={() => openEdit(comp)}
                        className={`hover:bg-[#F1F8E9]/60 transition-colors cursor-pointer group ${
                          expanded ? 'bg-[#F1F8E9]/40' : ''
                        }`}
                      >
                        <td className="px-4 py-3 whitespace-nowrap">
                          <span className="nt-plate-badge">{comp.code}</span>
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap min-w-[200px]">
                          <div className="font-bold text-[#0F172A] text-sm">{comp.name}</div>
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap font-mono text-[#0F172A] font-semibold">
                          {comp.taxCode || <span className="text-[#94A3B8] font-sans font-normal">Chưa cập nhật</span>}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setExpandedCompanyId(expanded ? null : comp.id);
                            }}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold border border-[#C5E1A5] bg-[#F1F8E9] text-[#2E7D32] hover:bg-[#DCEDC8] transition cursor-pointer"
                          >
                            <Building2 className="w-3.5 h-3.5" />
                            <span className="font-mono font-bold">{companyBranches.length}</span> chi nhánh
                            {expanded ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                          </button>
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <div className="font-mono text-[#0F172A] font-medium">{comp.phone || '—'}</div>
                          {comp.email && <div className="text-[11px] text-[#64748B] mt-0.5">{comp.email}</div>}
                        </td>
                        <td className="px-4 py-3 text-[#475569] min-w-[220px]">
                          <div className="line-clamp-2">{comp.address || <span className="text-[#94A3B8]">Chưa cập nhật</span>}</div>
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <span className="inline-flex items-center gap-1 font-mono font-bold text-[#0F172A]">
                            <Users className="w-3.5 h-3.5 text-[#2E7D32]" />
                            {(comp._count?.employees || 0).toLocaleString('vi-VN')}
                          </span>
                        </td>
                        <td
                          className="px-4 py-3 text-right whitespace-nowrap sticky right-0 bg-white group-hover:bg-[#F1F8E9] shadow-[-6px_0_12px_-4px_rgba(0,0,0,0.06)] min-w-[120px] z-10"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="inline-flex items-center justify-end gap-1.5">
                            <Button
                              variant="secondary"
                              size="sm"
                              leftIcon={<Plus className="w-3.5 h-3.5" />}
                              onClick={() => openCreateBranch(comp.id)}
                            >
                              Thêm CN
                            </Button>
                            <Button
                              variant="secondary"
                              size="sm"
                              leftIcon={<Pencil className="w-3.5 h-3.5" />}
                              onClick={() => openEdit(comp)}
                            >
                              Sửa
                            </Button>
                          </div>
                        </td>
                      </tr>

                      {expanded && (
                        <tr className="bg-[#F8FAFC]">
                          <td colSpan={8} className="p-4 border-t border-[#E2E8F0]">
                            <div className="rounded-lg border border-[#CBD5E1] bg-white overflow-hidden shadow-2xs">
                              <div className="px-4 py-2.5 bg-[#F1F8E9]/60 border-b border-[#E2E8F0] flex items-center justify-between gap-3">
                                <div>
                                  <span className="font-bold text-xs text-[#0F172A]">
                                    Danh sách Chi nhánh trực thuộc — {comp.name} ({companyBranches.length})
                                  </span>
                                  <span className="text-[11px] text-[#64748B] ml-2">
                                    (Nhấp đúp dòng chi nhánh để sửa)
                                  </span>
                                </div>
                                <Button
                                  variant="primary"
                                  size="sm"
                                  leftIcon={<Plus className="w-3.5 h-3.5" />}
                                  onClick={() => openCreateBranch(comp.id)}
                                >
                                  Thêm chi nhánh
                                </Button>
                              </div>
                              {companyBranches.length === 0 ? (
                                <div className="p-6 text-center text-xs text-[#64748B]">
                                  Công ty này chưa có chi nhánh trực thuộc.
                                </div>
                              ) : (
                                <div className="overflow-x-auto">
                                  <table className="w-full text-left border-collapse text-xs">
                                    <thead>
                                      <tr className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[10px] font-bold text-[#64748B] uppercase tracking-wider">
                                        <th className="px-3.5 py-2.5 whitespace-nowrap">Mã CN</th>
                                        <th className="px-3.5 py-2.5 whitespace-nowrap">Tên Chi nhánh</th>
                                        <th className="px-3.5 py-2.5 whitespace-nowrap">Người ký hợp đồng</th>
                                        <th className="px-3.5 py-2.5 whitespace-nowrap">Điện thoại / Email</th>
                                        <th className="px-3.5 py-2.5">Địa chỉ</th>
                                        <th className="px-3.5 py-2.5 text-right whitespace-nowrap">Nhân viên</th>
                                        <th className="px-3.5 py-2.5 text-right whitespace-nowrap">Đồng phục / Tài sản</th>
                                        <th className="px-3.5 py-2.5 text-right whitespace-nowrap">Thao tác</th>
                                      </tr>
                                    </thead>
                                    <tbody className="divide-y divide-[#F1F5F9]">
                                      {companyBranches.map((branch) => (
                                        <tr
                                          key={branch.id}
                                          onDoubleClick={(e) => {
                                            e.stopPropagation();
                                            openEditBranch(branch);
                                          }}
                                          className="hover:bg-[#F1F8E9]/50 transition-colors cursor-pointer"
                                        >
                                          <td className="px-3.5 py-2.5 whitespace-nowrap">
                                            <span className="nt-plate-badge">{branch.code}</span>
                                          </td>
                                          <td className="px-3.5 py-2.5 font-bold text-[#0F172A]">{branch.name}</td>
                                          <td className="px-3.5 py-2.5 whitespace-nowrap">
                                            <span className="inline-flex items-center gap-1 text-[#0F172A] font-medium">
                                              <UserCheck className="w-3.5 h-3.5 text-[#2E7D32]" />
                                              {branch.representativeName || branch.authorizedSignerName || (
                                                <span className="text-[#94A3B8] font-normal">Chưa khai báo</span>
                                              )}
                                            </span>
                                            {(branch.representativeTitle || branch.authorizedSignerTitle) && (
                                              <div className="text-[11px] text-[#64748B]">
                                                {branch.representativeTitle || branch.authorizedSignerTitle}
                                              </div>
                                            )}
                                          </td>
                                          <td className="px-3.5 py-2.5 whitespace-nowrap font-mono text-[#0F172A]">
                                            {branch.phone || '—'}
                                            {branch.email && (
                                              <div className="text-[11px] font-sans text-[#64748B]">{branch.email}</div>
                                            )}
                                          </td>
                                          <td className="px-3.5 py-2.5 text-[#475569] max-w-[260px]">
                                            <div className="line-clamp-1">{branch.address || 'Chưa có địa chỉ'}</div>
                                          </td>
                                          <td className="px-3.5 py-2.5 text-right font-mono font-bold text-[#0F172A]">
                                            {(branch._count?.employees || 0).toLocaleString('vi-VN')}
                                          </td>
                                          <td className="px-3.5 py-2.5 text-right font-mono text-[#475569] whitespace-nowrap">
                                            {branch._count?.uniformItems || 0} mã ĐP · {branch._count?.assets || 0} TS
                                          </td>
                                          <td className="px-3.5 py-2.5 text-right whitespace-nowrap">
                                            <Button
                                              variant="secondary"
                                              size="sm"
                                              leftIcon={<Pencil className="w-3 h-3" />}
                                              onClick={(e) => {
                                                e.stopPropagation();
                                                openEditBranch(branch);
                                              }}
                                            >
                                              Sửa
                                            </Button>
                                          </td>
                                        </tr>
                                      ))}
                                    </tbody>
                                  </table>
                                </div>
                              )}
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        <TablePagination
          totalItems={filteredCompanies.length}
          currentPage={currentPage}
          pageSize={pageSize}
          onPageChange={setCurrentPage}
          onPageSizeChange={setPageSize}
          itemLabel="công ty"
        />
      </div>

      {/* Company Modal */}
      <ModalShell
        open={showModal}
        onClose={() => setShowModal(false)}
        icon={Building}
        title={editingId ? 'Chỉnh sửa thông tin Công ty' : 'Thêm Công ty mới vào Hệ thống'}
        size="lg"
        footer={
          <>
            <Button variant="secondary" onClick={() => setShowModal(false)}>
              Hủy
            </Button>
            <Button variant="primary" onClick={handleSubmit as any}>
              {editingId ? 'Lưu thay đổi' : 'Tạo Công ty'}
            </Button>
          </>
        }
      >
        <form onSubmit={handleSubmit} className="space-y-4 text-xs">
          {error && <AlertBanner variant="danger">{error}</AlertBanner>}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-[#1F2937] mb-1">
                Mã công ty (Code) <span className="text-[#DC2626]">*</span>
              </label>
              <input
                type="text"
                required
                placeholder="VD: NTRG"
                value={formData.code}
                onChange={(e) => setFormData({ ...formData, code: e.target.value })}
                className="nt-input font-mono font-bold uppercase"
              />
            </div>
            <div>
              <label className="block font-semibold text-[#1F2937] mb-1">Mã số thuế</label>
              <input
                type="text"
                placeholder="0101234567"
                value={formData.taxCode}
                onChange={(e) => setFormData({ ...formData, taxCode: e.target.value })}
                className="nt-input font-mono"
              />
            </div>
          </div>

          <div>
            <label className="block font-semibold text-[#1F2937] mb-1">
              Tên đầy đủ công ty <span className="text-[#DC2626]">*</span>
            </label>
            <input
              type="text"
              required
              placeholder="VD: CÔNG TY CỔ PHẦN NAM THẮNG RẠCH GIÁ"
              value={formData.name}
              onChange={(e) => setFormData({ ...formData, name: e.target.value.toUpperCase() })}
              className="nt-input uppercase font-semibold"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-[#1F2937] mb-1">Số điện thoại</label>
              <input
                type="text"
                placeholder="02973..."
                value={formData.phone}
                onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                className="nt-input font-mono"
              />
            </div>
            <div>
              <label className="block font-semibold text-[#1F2937] mb-1">Email</label>
              <input
                type="email"
                value={formData.email}
                onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                className="nt-input"
              />
            </div>
          </div>

          <div>
            <label className="block font-semibold text-[#1F2937] mb-1">Địa chỉ trụ sở chính</label>
            <input
              type="text"
              placeholder="Số..., Đường..., Tỉnh/Thành phố"
              value={formData.address}
              onChange={(e) => setFormData({ ...formData, address: e.target.value })}
              className="nt-input"
            />
          </div>
        </form>
      </ModalShell>

      {/* Branch Modal */}
      <ModalShell
        open={showBranchModal}
        onClose={() => setShowBranchModal(false)}
        icon={Building2}
        title={editingBranchId ? 'Chỉnh sửa Chi nhánh' : 'Thêm Chi nhánh mới'}
        subtitle="Chi nhánh thuộc công ty đã chọn và lưu riêng thông tin người ký hợp đồng."
        size="lg"
        footer={
          <>
            <Button variant="secondary" onClick={() => setShowBranchModal(false)}>
              Hủy
            </Button>
            <Button variant="primary" onClick={handleBranchSubmit as any}>
              Lưu Chi nhánh
            </Button>
          </>
        }
      >
        <form onSubmit={handleBranchSubmit} className="space-y-4 text-xs">
          {branchError && <AlertBanner variant="danger">{branchError}</AlertBanner>}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-[#1F2937] mb-1">
                Mã / tiền tố mã nhân viên <span className="text-[#DC2626]">*</span>
              </label>
              <input
                required
                value={branchForm.code}
                onChange={(e) => setBranchForm({ ...branchForm, code: e.target.value })}
                placeholder="VD: RG, PQ, VL, CT"
                className="nt-input font-mono font-bold uppercase"
              />
            </div>
            <div>
              <label className="block font-semibold text-[#1F2937] mb-1">
                Tên chi nhánh <span className="text-[#DC2626]">*</span>
              </label>
              <input
                required
                value={branchForm.name}
                onChange={(e) => setBranchForm({ ...branchForm, name: e.target.value })}
                className="nt-input"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-[#1F2937] mb-1">Số điện thoại</label>
              <input
                value={branchForm.phone}
                onChange={(e) => setBranchForm({ ...branchForm, phone: e.target.value })}
                placeholder="Số điện thoại"
                className="nt-input font-mono"
              />
            </div>
            <div>
              <label className="block font-semibold text-[#1F2937] mb-1">Email</label>
              <input
                type="email"
                value={branchForm.email}
                onChange={(e) => setBranchForm({ ...branchForm, email: e.target.value })}
                placeholder="Email"
                className="nt-input"
              />
            </div>
          </div>

          <div>
            <label className="block font-semibold text-[#1F2937] mb-1">Địa chỉ chi nhánh</label>
            <input
              value={branchForm.address}
              onChange={(e) => setBranchForm({ ...branchForm, address: e.target.value })}
              placeholder="Địa chỉ chi nhánh"
              className="nt-input"
            />
          </div>

          <div className="border border-[#E2E8F0] bg-[#F8FAFC] rounded-lg p-4 space-y-3">
            <div>
              <h3 className="font-bold text-sm text-[#0F172A]">Người ký hợp đồng của chi nhánh</h3>
              <p className="text-xs text-[#64748B]">
                Nếu không khai báo người đại diện, bắt buộc có người được ủy quyền và số văn bản ủy quyền.
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                value={branchForm.representativeName}
                onChange={(e) => setBranchForm({ ...branchForm, representativeName: e.target.value })}
                placeholder="Họ tên người đại diện"
                className="nt-input"
              />
              <input
                value={branchForm.representativeTitle}
                onChange={(e) => setBranchForm({ ...branchForm, representativeTitle: e.target.value })}
                placeholder="Chức vụ người đại diện"
                className="nt-input"
              />
              <input
                value={branchForm.authorizedSignerName}
                onChange={(e) => setBranchForm({ ...branchForm, authorizedSignerName: e.target.value })}
                placeholder="Họ tên người được ủy quyền"
                className="nt-input"
              />
              <input
                value={branchForm.authorizedSignerTitle}
                onChange={(e) => setBranchForm({ ...branchForm, authorizedSignerTitle: e.target.value })}
                placeholder="Chức vụ người được ủy quyền"
                className="nt-input"
              />
            </div>
            <input
              value={branchForm.authorizationDocument}
              onChange={(e) => setBranchForm({ ...branchForm, authorizationDocument: e.target.value })}
              placeholder="Ủy quyền theo văn bản số"
              className="nt-input"
            />
          </div>
        </form>
      </ModalShell>
    </div>
  );
}
