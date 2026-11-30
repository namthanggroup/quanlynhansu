'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { Building2, MapPin, Pencil, Phone, Plus, Search, UserCheck, Users } from 'lucide-react';
import TablePagination from '@/components/TablePagination';
import { SearchableSelect } from '@/components/ui/SearchableSelect';
import { SearchBar } from '@/components/ui/SearchBar';
import { SortableTh } from '@/components/ui/SortableTh';
import { sortRows, toggleSortState, type SortState } from '@/lib/table-sort';
import { ModalShell } from '@/components/ui/ModalShell';
import { Button } from '@/components/ui/Button';
import { AlertBanner } from '@/components/ui/AlertBanner';

const emptyForm = {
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

export default function BranchesPage() {
  const [branches, setBranches] = useState<any[]>([]);
  const [companies, setCompanies] = useState<any[]>([]);
  const [isSystemAdmin, setIsSystemAdmin] = useState(false);
  const [isDirector, setIsDirector] = useState(false);
  const [activeCompanyId, setActiveCompanyId] = useState('');
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState(emptyForm);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [showModal, setShowModal] = useState(false);
  const [error, setError] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [filterCompanyId, setFilterCompanyId] = useState('ALL');
  const [sort, setSort] = useState<SortState | null>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);

  const load = async () => {
    setLoading(true);
    try {
      const [sessionRes, branchRes] = await Promise.all([fetch('/api/auth/me'), fetch('/api/branches?all=true')]);
      const session = await sessionRes.json();
      const branchData = await branchRes.json();
      setCompanies(Array.isArray(session.companies) ? session.companies : []);
      setIsSystemAdmin(Boolean(session.user?.isSystemAdmin));
      setIsDirector(
        !session.user?.isSystemAdmin &&
          (session.user?.roleInCompany === 'DIRECTOR' || session.user?.roleInCompany === 'SUPERVISORY_BOARD')
      );
      setActiveCompanyId(session.activeCompany?.id || '');
      setBranches(Array.isArray(branchData) ? branchData : []);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const filteredBranches = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return branches.filter((branch) => {
      if (filterCompanyId !== 'ALL' && branch.companyId !== filterCompanyId) return false;
      if (!q) return true;
      return (
        branch.code?.toLowerCase().includes(q) ||
        branch.name?.toLowerCase().includes(q) ||
        branch.company?.name?.toLowerCase().includes(q) ||
        branch.company?.code?.toLowerCase().includes(q) ||
        branch.address?.toLowerCase().includes(q) ||
        branch.phone?.toLowerCase().includes(q) ||
        branch.representativeName?.toLowerCase().includes(q) ||
        branch.authorizedSignerName?.toLowerCase().includes(q)
      );
    });
  }, [branches, searchTerm, filterCompanyId]);

  const handleSort = (key: string) => {
    setSort((prev) => toggleSortState(prev, key, 'asc'));
    setCurrentPage(1);
  };

  const sortedBranches = useMemo(
    () =>
      sortRows(filteredBranches, sort, {
        code: (b) => b.code,
        name: (b) => b.name,
        companyName: (b) => b.company?.name || '',
        signer: (b) => b.authorizedSignerName || b.representativeName || '',
        phone: (b) => b.phone || b.email || '',
        address: (b) => b.address || '',
        employeesCount: (b) => b._count?.employees || 0,
        itemsCount: (b) => (b._count?.uniformItems || 0) + (b._count?.assets || 0),
      }),
    [filteredBranches, sort]
  );

  const paginatedBranches = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return sortedBranches.slice(start, start + pageSize);
  }, [sortedBranches, currentPage, pageSize]);

  const openCreate = () => {
    setEditingId(null);
    setForm({ ...emptyForm, companyId: activeCompanyId });
    setError('');
    setShowModal(true);
  };
  const openEdit = (branch: any) => {
    setEditingId(branch.id);
    setForm(Object.fromEntries(Object.keys(emptyForm).map((key) => [key, branch[key] ?? ''])) as typeof emptyForm);
    setError('');
    setShowModal(true);
  };
  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    const response = await fetch(editingId ? `/api/branches/${editingId}` : '/api/branches', {
      method: editingId ? 'PUT' : 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(form),
    });
    const data = await response.json();
    if (!response.ok) return setError(data.error || 'Không thể lưu chi nhánh');
    setShowModal(false);
    await load();
  };

  return (
    <div className="space-y-5">
      <div className="bg-white rounded-xl border border-[#E2E8F0] p-5 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-[22px] leading-[30px] font-bold text-[#0F172A] flex items-center gap-2">
            <Building2 className="w-6 h-6 text-[#2E7D32]" />
            Quản lý Chi nhánh
          </h1>
          <p className="text-xs sm:text-sm text-[#475569] mt-1">
            Chi nhánh thuộc công ty và quản lý người ký hợp đồng, nhân viên, đồng phục, tài sản riêng. Nhấp đúp dòng chi nhánh để chỉnh sửa.
          </p>
        </div>
        {isSystemAdmin && (
          <Button variant="primary" leftIcon={<Plus className="w-4 h-4" />} onClick={openCreate}>
            Thêm Chi nhánh
          </Button>
        )}
      </div>

      <div className="bg-white rounded-xl border border-[#E2E8F0] shadow-2xs overflow-hidden">
        <div className="p-4 border-b border-[#E2E8F0] bg-[#F8FAFC]/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3 flex-1">
            <SearchBar
              value={searchTerm}
              onSearch={(val) => {
                setSearchTerm(val);
                setCurrentPage(1);
              }}
              placeholder="Tìm mã chi nhánh, tên, công ty, người ký, địa chỉ..."
              className="flex-1 min-w-[260px] max-w-lg"
            />
            {companies.length > 1 && (
              <div className="w-full sm:w-64">
                <SearchableSelect
                  value={filterCompanyId}
                  options={[
                    { value: 'ALL', label: 'Tất cả Công ty' },
                    ...companies.map((c) => ({ value: c.id, label: `${c.name} (${c.code})` })),
                  ]}
                  onChange={(val) => {
                    setFilterCompanyId(val || 'ALL');
                    setCurrentPage(1);
                  }}
                />
              </div>
            )}
          </div>
          <div className="text-xs text-[#64748B]">
            Tổng cộng <strong className="font-mono text-[#0F172A]">{filteredBranches.length}</strong> chi nhánh
          </div>
        </div>

        {loading ? (
          <div className="p-10 text-center text-sm text-[#64748B]">Đang tải danh sách chi nhánh...</div>
        ) : filteredBranches.length === 0 ? (
          <div className="p-10 text-center text-sm text-[#64748B]">
            {branches.length === 0
              ? isSystemAdmin
                ? 'Chưa có chi nhánh nào. Nhấn “Thêm Chi nhánh” để bắt đầu.'
                : 'Chưa có chi nhánh nào được phân quyền.'
              : 'Không tìm thấy chi nhánh phù hợp với bộ lọc.'}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[950px] text-left border-collapse">
              <thead>
                <tr className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[11px] font-bold text-[#475569] uppercase tracking-wider">
                  <SortableTh label="Mã CN" sortKey="code" sort={sort} onSort={handleSort} className="px-4 py-3 whitespace-nowrap" />
                  <SortableTh label="Tên Chi nhánh" sortKey="name" sort={sort} onSort={handleSort} className="px-4 py-3 whitespace-nowrap" />
                  <SortableTh label="Công ty trực thuộc" sortKey="companyName" sort={sort} onSort={handleSort} className="px-4 py-3 min-w-[200px]" />
                  <SortableTh label="Người ký hợp đồng" sortKey="signer" sort={sort} onSort={handleSort} className="px-4 py-3 whitespace-nowrap" />
                  <SortableTh label="Điện thoại / Email" sortKey="phone" sort={sort} onSort={handleSort} className="px-4 py-3 whitespace-nowrap" />
                  <SortableTh label="Địa chỉ" sortKey="address" sort={sort} onSort={handleSort} className="px-4 py-3 min-w-[220px]" />
                  <SortableTh label="Nhân viên" sortKey="employeesCount" sort={sort} onSort={handleSort} align="right" className="px-4 py-3 text-right whitespace-nowrap" />
                  <SortableTh label="Đồng phục / Tài sản" sortKey="itemsCount" sort={sort} onSort={handleSort} align="right" className="px-4 py-3 text-right whitespace-nowrap" />
                  {!isDirector && (
                    <th className="px-4 py-3 text-right whitespace-nowrap sticky right-0 bg-[#F8FAFC] z-20 shadow-[-6px_0_12px_-4px_rgba(0,0,0,0.06)] min-w-[100px]">
                      Thao tác
                    </th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9] text-xs">
                {paginatedBranches.map((branch) => (
                  <tr
                    key={branch.id}
                    onDoubleClick={() => {
                      if (!isDirector) openEdit(branch);
                    }}
                    className={`hover:bg-[#F1F8E9]/60 transition-colors group ${!isDirector ? 'cursor-pointer' : ''}`}
                  >
                    <td className="px-4 py-3 whitespace-nowrap">
                      <span className="nt-plate-badge">{branch.code}</span>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <div className="font-bold text-[#0F172A] text-sm">{branch.name}</div>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap min-w-[180px]">
                      <div className="font-medium text-[#0F172A]">{branch.company?.name || '—'}</div>
                      {branch.company?.code && (
                        <div className="text-[11px] font-mono text-[#64748B] mt-0.5">{branch.company.code}</div>
                      )}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5 font-semibold text-[#0F172A]">
                        <UserCheck className="w-3.5 h-3.5 text-[#2E7D32] shrink-0" />
                        {branch.representativeName || branch.authorizedSignerName || (
                          <span className="text-[#94A3B8] font-normal">Chưa khai báo</span>
                        )}
                      </div>
                      {(branch.representativeTitle || branch.authorizedSignerTitle) && (
                        <div className="text-[11px] text-[#64748B] mt-0.5">
                          {branch.representativeTitle || branch.authorizedSignerTitle}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <div className="font-mono font-medium text-[#0F172A]">{branch.phone || '—'}</div>
                      {branch.email && <div className="text-[11px] text-[#64748B] mt-0.5">{branch.email}</div>}
                    </td>
                    <td className="px-4 py-3 text-[#475569] min-w-[220px]">
                      <div className="line-clamp-2">
                        {branch.address || <span className="text-[#94A3B8]">Chưa có địa chỉ</span>}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <span className="inline-flex items-center gap-1 font-mono font-bold text-[#0F172A]">
                        <Users className="w-3.5 h-3.5 text-[#2E7D32]" />
                        {(branch._count?.employees || 0).toLocaleString('vi-VN')}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap font-mono text-[#475569]">
                      {branch._count?.uniformItems || 0} mã ĐP · {branch._count?.assets || 0} TS
                    </td>
                    {!isDirector && (
                      <td
                        className="px-4 py-3 text-right whitespace-nowrap sticky right-0 bg-white group-hover:bg-[#F1F8E9] shadow-[-6px_0_12px_-4px_rgba(0,0,0,0.06)] min-w-[100px] z-10"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <Button
                          variant="secondary"
                          size="sm"
                          leftIcon={<Pencil className="w-3.5 h-3.5" />}
                          onClick={() => openEdit(branch)}
                        >
                          Sửa
                        </Button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <TablePagination
          totalItems={filteredBranches.length}
          currentPage={currentPage}
          pageSize={pageSize}
          onPageChange={setCurrentPage}
          onPageSizeChange={setPageSize}
          itemLabel="chi nhánh"
        />
      </div>

      <ModalShell
        open={showModal}
        onClose={() => setShowModal(false)}
        icon={Building2}
        title={editingId ? 'Chỉnh sửa Chi nhánh' : 'Thêm Chi nhánh mới'}
        size="lg"
        footer={
          <>
            <Button variant="secondary" onClick={() => setShowModal(false)}>
              Hủy
            </Button>
            <Button variant="primary" onClick={submit as any}>
              Lưu Chi nhánh
            </Button>
          </>
        }
      >
        <form onSubmit={submit} className="space-y-4 text-xs">
          {error && <AlertBanner variant="danger">{error}</AlertBanner>}

          {isSystemAdmin && (
            <div>
              <label className="block font-semibold text-[#1F2937] mb-1">
                Công ty trực thuộc <span className="text-[#DC2626]">*</span>
              </label>
              <SearchableSelect
                required
                value={form.companyId}
                options={companies.map((c) => ({
                  value: c.id,
                  label: `${c.name} (${c.code})`,
                }))}
                onChange={(val) => setForm({ ...form, companyId: val })}
                placeholder="-- Chọn công ty --"
              />
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-[#1F2937] mb-1">
                Mã / tiền tố mã nhân viên <span className="text-[#DC2626]">*</span>
              </label>
              <input
                required
                disabled={!isSystemAdmin}
                value={form.code}
                onChange={(e) => setForm({ ...form, code: e.target.value })}
                placeholder="VD: RG, PQ, VL, CT"
                className={`nt-input font-mono font-bold uppercase ${!isSystemAdmin ? 'bg-slate-100 text-slate-500 cursor-not-allowed' : ''}`}
              />
            </div>
            <div>
              <label className="block font-semibold text-[#1F2937] mb-1">
                Tên chi nhánh <span className="text-[#DC2626]">*</span>
              </label>
              <input
                required
                disabled={!isSystemAdmin}
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className={`nt-input ${!isSystemAdmin ? 'bg-slate-100 text-slate-500 cursor-not-allowed' : ''}`}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block font-semibold text-[#1F2937] mb-1">Số điện thoại</label>
              <input
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                placeholder="Số điện thoại"
                className="nt-input font-mono"
              />
            </div>
            <div>
              <label className="block font-semibold text-[#1F2937] mb-1">Email</label>
              <input
                type="email"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                placeholder="Email"
                className="nt-input"
              />
            </div>
            <div>
              <label className="block font-semibold text-[#1F2937] mb-1">Địa chỉ</label>
              <input
                value={form.address}
                onChange={(e) => setForm({ ...form, address: e.target.value })}
                placeholder="Địa chỉ"
                className="nt-input"
              />
            </div>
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
                value={form.representativeName}
                onChange={(e) => setForm({ ...form, representativeName: e.target.value })}
                placeholder="Họ tên người đại diện"
                className="nt-input"
              />
              <input
                value={form.representativeTitle}
                onChange={(e) => setForm({ ...form, representativeTitle: e.target.value })}
                placeholder="Chức vụ người đại diện"
                className="nt-input"
              />
              <input
                value={form.authorizedSignerName}
                onChange={(e) => setForm({ ...form, authorizedSignerName: e.target.value })}
                placeholder="Họ tên người được ủy quyền"
                className="nt-input"
              />
              <input
                value={form.authorizedSignerTitle}
                onChange={(e) => setForm({ ...form, authorizedSignerTitle: e.target.value })}
                placeholder="Chức vụ người được ủy quyền"
                className="nt-input"
              />
            </div>
            <input
              value={form.authorizationDocument}
              onChange={(e) => setForm({ ...form, authorizationDocument: e.target.value })}
              placeholder="Ủy quyền theo văn bản số"
              className="nt-input"
            />
          </div>
        </form>
      </ModalShell>
    </div>
  );
}
