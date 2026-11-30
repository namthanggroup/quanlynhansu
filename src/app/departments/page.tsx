'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { SearchBar } from '@/components/ui/SearchBar';
import {
  Briefcase,
  Plus,
  Search,
  Check,
  Edit3,
  ChevronRight,
  ChevronDown,
  Folder,
  Ban,
  ShieldAlert,
  CornerDownRight,
  Layers,
  Award,
  Wrench,
  Network,
} from 'lucide-react';
import { ModalShell } from '@/components/ui/ModalShell';
import { Button } from '@/components/ui/Button';
import { clearClientCache } from '@/lib/client-cache';
import { STAFF_SUB_GROUP_OPTIONS, formatStaffSubGroupLabel } from '@/lib/db-value-map';

function getPositionsOfDept(dept: any, allPositions: any[]) {
  const deptPosSet = new Set<string>(Array.isArray(dept?.positionIds) ? dept.positionIds : []);
  return allPositions.filter((pos) => {
    if (deptPosSet.has(pos.id)) return true;
    if (pos.parentId === dept.id) return true;
    if (Array.isArray(pos.departmentIds) && pos.departmentIds.includes(dept.id)) return true;
    return false;
  });
}

function getJobTitlesOfDept(dept: any, allJobTitles: any[]) {
  const deptJobSet = new Set<string>(Array.isArray(dept?.jobTitleIds) ? dept.jobTitleIds : []);
  return allJobTitles.filter((job) => {
    if (deptJobSet.has(job.id)) return true;
    if (job.parentId === dept.id) return true;
    if (Array.isArray(job.departmentIds) && job.departmentIds.includes(dept.id)) return true;
    return false;
  });
}

function toAsciiUpperCode(prefix: string, rawName: string) {
  const slug = String(rawName || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/gi, 'd')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return slug ? `${prefix}_${slug}` : '';
}

export default function DepartmentsPage() {
  const [departments, setDepartments] = useState<any[]>([]);
  const [positions, setPositions] = useState<any[]>([]);
  const [jobTitles, setJobTitles] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [authChecking, setAuthChecking] = useState(true);
  const [isSystemAdmin, setIsSystemAdmin] = useState(false);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'INACTIVE'>('ALL');
  const [expandedDepts, setExpandedDepts] = useState<Record<string, boolean>>({});
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  // Modal Thêm / Sửa Phòng ban (kèm tick chọn Chức vụ & Vị trí công việc thuộc phòng ban)
  const [showDeptModal, setShowDeptModal] = useState(false);
  const [editingDeptId, setEditingDeptId] = useState<string | null>(null);
  const [posSearchInModal, setPosSearchInModal] = useState('');
  const [jobSearchInModal, setJobSearchInModal] = useState('');
  const [deptForm, setDeptForm] = useState({
    code: '',
    name: '',
    description: '',
    status: 'ACTIVE',
    positionIds: [] as string[],
    jobTitleIds: [] as string[],
    staffSubGroups: [] as string[],
  });

  // Modal Cấu hình nhanh Khối nhân sự ↔ Phòng ban
  const [showSubGroupModal, setShowSubGroupModal] = useState(false);
  const [activeSubGroupKey, setActiveSubGroupKey] = useState<string>(STAFF_SUB_GROUP_OPTIONS[0].value);
  const [deptSearchInSubModal, setDeptSearchInSubModal] = useState('');
  const [subGroupDeptDraft, setSubGroupDeptDraft] = useState<Record<string, string[]>>({});

  // Modal Thêm / Sửa Chức vụ trực thuộc Phòng ban
  const [showPosModal, setShowPosModal] = useState(false);
  const [editingPosId, setEditingPosId] = useState<string | null>(null);
  const [posForm, setPosForm] = useState({
    code: '',
    name: '',
    description: '',
    status: 'ACTIVE',
    departmentIds: [] as string[],
  });

  // Modal Thêm / Sửa Vị trí công việc trực thuộc Phòng ban
  const [showJobModal, setShowJobModal] = useState(false);
  const [editingJobId, setEditingJobId] = useState<string | null>(null);
  const [jobForm, setJobForm] = useState({
    code: '',
    name: '',
    description: '',
    status: 'ACTIVE',
    departmentIds: [] as string[],
  });

  const fetchAll = async () => {
    setLoading(true);
    try {
      const [deptRes, posRes, jobRes] = await Promise.all([
        fetch('/api/catalogs?type=DEPARTMENT&includeInactive=true'),
        fetch('/api/catalogs?type=POSITION&includeInactive=true'),
        fetch('/api/catalogs?type=JOB_TITLE&includeInactive=true'),
      ]);
      const [deptData, posData, jobData] = await Promise.all([
        deptRes.json(),
        posRes.json(),
        jobRes.json(),
      ]);
      setDepartments(Array.isArray(deptData) ? deptData : []);
      setPositions(Array.isArray(posData) ? posData : []);
      setJobTitles(Array.isArray(jobData) ? jobData : []);
    } catch {
      setDepartments([]);
      setPositions([]);
      setJobTitles([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetch('/api/auth/me')
      .then((res) => res.json())
      .then((data) => {
        const admin = Boolean(data?.user?.isSystemAdmin);
        setIsSystemAdmin(admin);
        setAuthChecking(false);
        if (admin) {
          fetchAll();
        } else {
          setLoading(false);
        }
      })
      .catch(() => {
        setIsSystemAdmin(false);
        setAuthChecking(false);
        setLoading(false);
      });
  }, []);

  const toggleExpand = (deptId: string) => {
    setExpandedDepts((prev) => ({ ...prev, [deptId]: !prev[deptId] }));
  };

  const expandAll = () => {
    const next: Record<string, boolean> = {};
    for (const d of departments) next[d.id] = true;
    setExpandedDepts(next);
  };

  const collapseAll = () => {
    setExpandedDepts({});
  };

  const filteredDepartments = useMemo(() => {
    return departments.filter((d) => {
      const itemStatus = d.status === 'INACTIVE' ? 'INACTIVE' : 'ACTIVE';
      if (statusFilter !== 'ALL' && itemStatus !== statusFilter) return false;
      if (!search.trim()) return true;
      const q = search.trim().toLowerCase();
      const deptMatch =
        String(d.name || '').toLowerCase().includes(q) ||
        String(d.code || '').toLowerCase().includes(q);
      if (deptMatch) return true;
      const deptPositions = getPositionsOfDept(d, positions);
      if (
        deptPositions.some(
          (p) =>
            String(p.name || '').toLowerCase().includes(q) ||
            String(p.code || '').toLowerCase().includes(q)
        )
      ) {
        return true;
      }
      const deptJobTitles = getJobTitlesOfDept(d, jobTitles);
      return deptJobTitles.some(
        (j) =>
          String(j.name || '').toLowerCase().includes(q) ||
          String(j.code || '').toLowerCase().includes(q)
      );
    });
  }, [departments, positions, jobTitles, search, statusFilter]);

  const openCreateDeptModal = () => {
    setFormError('');
    setEditingDeptId(null);
    setPosSearchInModal('');
    setJobSearchInModal('');
    setDeptForm({
      code: '',
      name: '',
      description: '',
      status: 'ACTIVE',
      positionIds: [],
      jobTitleIds: [],
      staffSubGroups: ['VĂN PHÒNG TAXI ĐIỆN'],
    });
    setShowDeptModal(true);
  };

  const openEditDeptModal = (dept: any) => {
    setFormError('');
    setEditingDeptId(dept.id);
    setPosSearchInModal('');
    setJobSearchInModal('');
    const currentPos = getPositionsOfDept(dept, positions).map((p) => p.id);
    const currentJobs = getJobTitlesOfDept(dept, jobTitles).map((j) => j.id);
    const currentSubGroups = Array.isArray(dept.staffSubGroups) ? dept.staffSubGroups : [];
    setDeptForm({
      code: dept.code || '',
      name: dept.name || '',
      description: dept.descriptionText || dept.description || '',
      status: dept.status === 'INACTIVE' ? 'INACTIVE' : 'ACTIVE',
      positionIds: currentPos,
      jobTitleIds: currentJobs,
      staffSubGroups: currentSubGroups,
    });
    setShowDeptModal(true);
  };

  const openSubGroupMapModal = () => {
    setFormError('');
    setDeptSearchInSubModal('');
    const draft: Record<string, string[]> = {};
    for (const opt of STAFF_SUB_GROUP_OPTIONS) {
      draft[opt.value] = departments
        .filter((d) => Array.isArray(d.staffSubGroups) && d.staffSubGroups.includes(opt.value))
        .map((d) => d.id);
    }
    setSubGroupDeptDraft(draft);
    setActiveSubGroupKey(STAFF_SUB_GROUP_OPTIONS[0].value);
    setShowSubGroupModal(true);
  };

  const handleSaveSubGroupMap = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    setSaving(true);
    try {
      const departmentStaffGroups: Record<string, string[]> = {};
      for (const dept of departments) {
        const assigned: string[] = [];
        for (const opt of STAFF_SUB_GROUP_OPTIONS) {
          if ((subGroupDeptDraft[opt.value] || []).includes(dept.id)) {
            assigned.push(opt.value);
          }
        }
        departmentStaffGroups[dept.id] = assigned;
      }

      const res = await fetch('/api/catalogs', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ departmentStaffGroups }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error || 'Không thể lưu cấu hình Khối nhân sự ↔ Phòng ban');
      clearClientCache('/api/catalogs');
      setShowSubGroupModal(false);
      await fetchAll();
    } catch (err: any) {
      setFormError(err?.message || 'Không thể lưu cấu hình Khối nhân sự ↔ Phòng ban');
    } finally {
      setSaving(false);
    }
  };

  const openCreatePosModal = (defaultDeptId?: string) => {
    setFormError('');
    setEditingPosId(null);
    setPosForm({
      code: '',
      name: '',
      description: '',
      status: 'ACTIVE',
      departmentIds: defaultDeptId ? [defaultDeptId] : [],
    });
    setShowPosModal(true);
  };

  const openEditPosModal = (pos: any) => {
    setFormError('');
    setEditingPosId(pos.id);
    const linkedDepts = departments
      .filter((d) => getPositionsOfDept(d, [pos]).length > 0)
      .map((d) => d.id);
    const mergedDepts = Array.from(
      new Set([
        ...(Array.isArray(pos.departmentIds) ? pos.departmentIds : []),
        ...(pos.parentId ? [pos.parentId] : []),
        ...linkedDepts,
      ])
    );
    setPosForm({
      code: pos.code || '',
      name: pos.name || '',
      description: pos.descriptionText || pos.description || '',
      status: pos.status === 'INACTIVE' ? 'INACTIVE' : 'ACTIVE',
      departmentIds: mergedDepts,
    });
    setShowPosModal(true);
  };

  const openCreateJobModal = (defaultDeptId?: string) => {
    setFormError('');
    setEditingJobId(null);
    setJobForm({
      code: '',
      name: '',
      description: '',
      status: 'ACTIVE',
      departmentIds: defaultDeptId ? [defaultDeptId] : [],
    });
    setShowJobModal(true);
  };

  const openEditJobModal = (job: any) => {
    setFormError('');
    setEditingJobId(job.id);
    const linkedDepts = departments
      .filter((d) => getJobTitlesOfDept(d, [job]).length > 0)
      .map((d) => d.id);
    const mergedDepts = Array.from(
      new Set([
        ...(Array.isArray(job.departmentIds) ? job.departmentIds : []),
        ...(job.parentId ? [job.parentId] : []),
        ...linkedDepts,
      ])
    );
    setJobForm({
      code: job.code || '',
      name: job.name || '',
      description: job.descriptionText || job.description || '',
      status: job.status === 'INACTIVE' ? 'INACTIVE' : 'ACTIVE',
      departmentIds: mergedDepts,
    });
    setShowJobModal(true);
  };

  const handleSaveDept = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    if (!deptForm.code.trim() || !deptForm.name.trim()) {
      setFormError('Vui lòng nhập đầy đủ Mã phòng ban và Tên phòng ban.');
      return;
    }
    setSaving(true);
    try {
      const isEdit = Boolean(editingDeptId);
      const res = await fetch('/api/catalogs', {
        method: isEdit ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...(isEdit ? { id: editingDeptId } : {}),
          type: 'DEPARTMENT',
          code: deptForm.code.trim().toUpperCase(),
          name: deptForm.name.trim(),
          description: deptForm.description.trim(),
          status: deptForm.status,
          positionIds: deptForm.positionIds,
          jobTitleIds: deptForm.jobTitleIds,
          staffSubGroups: deptForm.staffSubGroups,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error || 'Không thể lưu phòng ban');
      clearClientCache('/api/catalogs');
      setShowDeptModal(false);
      await fetchAll();
    } catch (err: any) {
      setFormError(err?.message || 'Không thể lưu phòng ban');
    } finally {
      setSaving(false);
    }
  };

  const handleSavePos = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    if (!posForm.code.trim() || !posForm.name.trim()) {
      setFormError('Vui lòng nhập đầy đủ Mã chức vụ và Tên chức vụ.');
      return;
    }
    if (posForm.departmentIds.length === 0) {
      setFormError('Vui lòng chọn ít nhất 1 Phòng ban cho chức vụ này.');
      return;
    }
    setSaving(true);
    try {
      const isEdit = Boolean(editingPosId);
      const res = await fetch('/api/catalogs', {
        method: isEdit ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...(isEdit ? { id: editingPosId } : {}),
          type: 'POSITION',
          code: posForm.code.trim().toUpperCase(),
          name: posForm.name.trim(),
          description: posForm.description.trim(),
          status: posForm.status,
          parentId: posForm.departmentIds[0] || null,
          departmentIds: posForm.departmentIds,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error || 'Không thể lưu chức vụ');
      clearClientCache('/api/catalogs');
      setShowPosModal(false);
      if (posForm.departmentIds[0]) {
        setExpandedDepts((prev) => ({ ...prev, [posForm.departmentIds[0]]: true }));
      }
      await fetchAll();
    } catch (err: any) {
      setFormError(err?.message || 'Không thể lưu chức vụ');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveJob = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    if (!jobForm.code.trim() || !jobForm.name.trim()) {
      setFormError('Vui lòng nhập đầy đủ Mã vị trí công việc và Tên vị trí công việc.');
      return;
    }
    if (jobForm.departmentIds.length === 0) {
      setFormError('Vui lòng chọn ít nhất 1 Phòng ban cho vị trí công việc này.');
      return;
    }
    setSaving(true);
    try {
      const isEdit = Boolean(editingJobId);
      const res = await fetch('/api/catalogs', {
        method: isEdit ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...(isEdit ? { id: editingJobId } : {}),
          type: 'JOB_TITLE',
          code: jobForm.code.trim().toUpperCase(),
          name: jobForm.name.trim(),
          description: jobForm.description.trim(),
          status: jobForm.status,
          parentId: jobForm.departmentIds[0] || null,
          departmentIds: jobForm.departmentIds,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error || 'Không thể lưu vị trí công việc');
      clearClientCache('/api/catalogs');
      setShowJobModal(false);
      if (jobForm.departmentIds[0]) {
        setExpandedDepts((prev) => ({ ...prev, [jobForm.departmentIds[0]]: true }));
      }
      await fetchAll();
    } catch (err: any) {
      setFormError(err?.message || 'Không thể lưu vị trí công việc');
    } finally {
      setSaving(false);
    }
  };

  const handleRemovePosFromDept = async (dept: any, pos: any) => {
    if (togglingId) return;
    setTogglingId(`${dept.id}-pos-${pos.id}`);
    try {
      const currentPosIds = getPositionsOfDept(dept, positions)
        .map((p) => p.id)
        .filter((id) => id !== pos.id);
      const res = await fetch('/api/catalogs', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: dept.id,
          positionIds: currentPosIds,
        }),
      });
      if (res.ok) {
        clearClientCache('/api/catalogs');
        await fetchAll();
      }
    } finally {
      setTogglingId(null);
    }
  };

  const handleRemoveJobFromDept = async (dept: any, job: any) => {
    if (togglingId) return;
    setTogglingId(`${dept.id}-job-${job.id}`);
    try {
      const currentJobIds = getJobTitlesOfDept(dept, jobTitles)
        .map((j) => j.id)
        .filter((id) => id !== job.id);
      const res = await fetch('/api/catalogs', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: dept.id,
          jobTitleIds: currentJobIds,
        }),
      });
      if (res.ok) {
        clearClientCache('/api/catalogs');
        await fetchAll();
      }
    } finally {
      setTogglingId(null);
    }
  };

  const handleToggleStatus = async (item: any, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    if (!isSystemAdmin || togglingId === item.id) return;
    const nextStatus = item.status === 'INACTIVE' ? 'ACTIVE' : 'INACTIVE';
    setTogglingId(item.id);
    try {
      const res = await fetch('/api/catalogs', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: item.id,
          status: nextStatus,
        }),
      });
      if (res.ok) {
        clearClientCache('/api/catalogs');
        await fetchAll();
      }
    } finally {
      setTogglingId(null);
    }
  };

  if (authChecking) {
    return (
      <div className="p-8 text-center text-sm text-slate-500">
        Đang kiểm tra quyền truy cập...
      </div>
    );
  }

  if (!isSystemAdmin) {
    return (
      <div className="bg-white rounded-xl border border-red-200 p-8 text-center space-y-3 max-w-lg mx-auto mt-10">
        <ShieldAlert className="w-10 h-10 text-red-600 mx-auto" />
        <h2 className="text-lg font-bold text-slate-900">Không có quyền truy cập</h2>
        <p className="text-xs text-slate-600 leading-relaxed">
          Chức năng <strong>Quản lý Phòng ban, Chức vụ &amp; Vị trí công việc</strong> chỉ dành cho tài khoản Quản trị Hệ thống (Admin).
        </p>
      </div>
    );
  }

  const filteredPositionsInModal = positions.filter((p) => {
    if (!posSearchInModal.trim()) return true;
    const q = posSearchInModal.trim().toLowerCase();
    return (
      String(p.name || '').toLowerCase().includes(q) ||
      String(p.code || '').toLowerCase().includes(q)
    );
  });

  const filteredJobTitlesInModal = jobTitles.filter((j) => {
    if (!jobSearchInModal.trim()) return true;
    const q = jobSearchInModal.trim().toLowerCase();
    return (
      String(j.name || '').toLowerCase().includes(q) ||
      String(j.code || '').toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="bg-white rounded-xl border border-[#E2E8F0] p-5 shadow-2xs flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-[22px] leading-[30px] font-bold text-[#0F172A] flex items-center gap-2">
            <Briefcase className="w-6 h-6 text-[#2E7D32]" />
            Quản lý Phòng ban, Chức vụ &amp; Vị trí công việc
          </h1>
          <p className="text-[#475569] text-xs sm:text-sm mt-1">
            Khai báo Phòng ban kèm các Chức vụ và Vị trí công việc trực thuộc (Khi thêm mới hoặc điều chuyển nhân sự, chọn phòng ban nào sẽ chỉ hiển thị chức vụ và vị trí công việc của phòng ban đó).
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            leftIcon={<Network className="w-4 h-4 text-indigo-700" />}
            onClick={openSubGroupMapModal}
          >
            Cấu hình Khối nhân sự ↔ Phòng ban
          </Button>
          <Button
            variant="secondary"
            leftIcon={<Wrench className="w-4 h-4" />}
            onClick={() => openCreateJobModal()}
          >
            + Thêm Vị trí công việc
          </Button>
          <Button
            variant="secondary"
            leftIcon={<Award className="w-4 h-4" />}
            onClick={() => openCreatePosModal()}
          >
            + Thêm Chức vụ
          </Button>
          <Button
            variant="primary"
            leftIcon={<Plus className="w-4 h-4" />}
            onClick={openCreateDeptModal}
          >
            Thêm Phòng ban mới
          </Button>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="bg-white rounded-xl border border-[#E2E8F0] shadow-2xs overflow-hidden">
        <div className="p-4 border-b border-[#E2E8F0] bg-[#F8FAFC] flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <SearchBar
              value={search}
              onSearch={setSearch}
              placeholder="Tìm theo Phòng ban, Chức vụ hoặc Vị trí công việc..."
              className="w-full sm:w-96"
            />
            <div className="flex items-center gap-1 bg-white border border-[#CBD5E1] rounded-md p-0.5">
              {[
                { value: 'ALL', label: 'Tất cả' },
                { value: 'ACTIVE', label: 'Đang hoạt động' },
                { value: 'INACTIVE', label: 'Ngưng hoạt động' },
              ].map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setStatusFilter(opt.value as 'ALL' | 'ACTIVE' | 'INACTIVE')}
                  className={`px-2.5 py-1 rounded text-xs font-semibold transition cursor-pointer ${
                    statusFilter === opt.value
                      ? 'bg-[#8BC34A] text-[#0F1F0E]'
                      : 'text-[#475569] hover:bg-[#F1F5F9]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={expandAll}
                className="px-2.5 py-1 rounded border border-slate-300 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 cursor-pointer"
              >
                Mở rộng tất cả
              </button>
              <button
                type="button"
                onClick={collapseAll}
                className="px-2.5 py-1 rounded border border-slate-300 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 cursor-pointer"
              >
                Thu gọn
              </button>
            </div>
          </div>

          <div className="text-xs text-[#64748B] font-mono">
            Tổng: <strong className="text-[#0F172A]">{filteredDepartments.length}</strong> phòng ban —{' '}
            <strong className="text-[#2E7D32]">{positions.length}</strong> chức vụ —{' '}
            <strong className="text-sky-700">{jobTitles.length}</strong> vị trí công việc
          </div>
        </div>

        {/* Table */}
        <div className="overflow-x-auto">
          <table className="w-full min-w-[880px] text-left text-xs text-[#1F2937]">
            <thead className="bg-[#F8FAFC] text-[11px] font-bold text-[#475569] uppercase tracking-wider border-b border-[#E2E8F0]">
              <tr>
                <th className="px-4 py-3 w-48 whitespace-nowrap">Mã Phòng ban</th>
                <th className="px-4 py-3 whitespace-nowrap min-w-[300px]">
                  Tên Phòng ban, Chức vụ &amp; Vị trí công việc trực thuộc
                </th>
                <th className="px-4 py-3 w-40 whitespace-nowrap">Trạng thái</th>
                <th className="px-4 py-3 text-right w-80 whitespace-nowrap sticky right-0 bg-[#F8FAFC] z-20 shadow-[-6px_0_12px_-4px_rgba(0,0,0,0.06)]">
                  Thao tác
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F1F5F9]">
              {loading ? (
                <tr>
                  <td colSpan={4} className="text-center py-10 text-slate-500">
                    Đang tải danh sách phòng ban, chức vụ &amp; vị trí công việc...
                  </td>
                </tr>
              ) : filteredDepartments.length === 0 ? (
                <tr>
                  <td colSpan={4} className="text-center py-10 text-slate-500">
                    Không tìm thấy phòng ban nào phù hợp.
                  </td>
                </tr>
              ) : (
                filteredDepartments.map((dept) => {
                  const deptPositions = getPositionsOfDept(dept, positions);
                  const deptJobTitles = getJobTitlesOfDept(dept, jobTitles);
                  const isExpanded = Boolean(expandedDepts[dept.id]) || Boolean(search.trim());
                  const isInactive = dept.status === 'INACTIVE';

                  return (
                    <React.Fragment key={dept.id}>
                      <tr
                        onDoubleClick={() => openEditDeptModal(dept)}
                        className={`hover:bg-[#F1F8E9]/60 transition-colors cursor-pointer select-none ${
                          isInactive ? 'opacity-70 bg-[#F8FAFC]/50' : ''
                        }`}
                      >
                        <td className="px-4 py-3 align-top">
                          <span className="nt-plate-badge">{dept.code}</span>
                        </td>
                        <td className="px-4 py-3 align-top">
                          <div className="flex items-center gap-2 flex-wrap">
                            <button
                              type="button"
                              onClick={() => toggleExpand(dept.id)}
                              className="p-1 rounded hover:bg-[#F1F5F9] text-[#475569] transition flex items-center gap-1.5 cursor-pointer"
                            >
                              {isExpanded ? (
                                <ChevronDown className="w-4 h-4 text-[#2E7D32]" />
                              ) : (
                                <ChevronRight className="w-4 h-4 text-[#64748B]" />
                              )}
                              <Folder className="w-4 h-4 text-[#2E7D32] fill-[#F1F8E9]" />
                            </button>
                            <span
                              onClick={() => toggleExpand(dept.id)}
                              className="font-bold text-sm text-[#0F172A] hover:text-[#2E7D32]"
                            >
                              {dept.name}
                            </span>
                            <span className="text-[11px] bg-[#F1F8E9] text-[#2E7D32] border border-[#C5E1A5] px-2 py-0.5 rounded-md font-mono font-bold">
                              {deptPositions.length} chức vụ
                            </span>
                            <span className="text-[11px] bg-sky-50 text-sky-700 border border-sky-200 px-2 py-0.5 rounded-md font-mono font-bold">
                              {deptJobTitles.length} vị trí công việc
                            </span>
                          </div>

                          {Boolean(dept.descriptionText?.trim()) && (
                            <div className="text-xs text-[#64748B] mt-1 ml-7">
                              {dept.descriptionText}
                            </div>
                          )}

                          {/* Khối nhân sự được gán cho Phòng ban */}
                          {Array.isArray(dept.staffSubGroups) && dept.staffSubGroups.length > 0 && (
                            <div className="flex flex-wrap items-center gap-1.5 mt-1.5 ml-7">
                              <span className="text-[10px] font-bold uppercase tracking-wider text-indigo-700">
                                Khối nhân sự:
                              </span>
                              {dept.staffSubGroups.map((sg: string) => (
                                <span
                                  key={sg}
                                  className="inline-flex items-center px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-800 border border-indigo-200 text-[11px] font-semibold"
                                >
                                  {formatStaffSubGroupLabel(sg)}
                                </span>
                              ))}
                            </div>
                          )}

                          {/* Preview badges when collapsed */}
                          {!isExpanded && (deptPositions.length > 0 || deptJobTitles.length > 0) && (
                            <div className="space-y-1.5 mt-2 ml-7">
                              {deptPositions.length > 0 && (
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="text-[10px] font-bold uppercase tracking-wider text-[#2E7D32]">
                                    Chức vụ:
                                  </span>
                                  {deptPositions.slice(0, 8).map((pos) => (
                                    <span
                                      key={pos.id}
                                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 border border-slate-200 text-[11px] font-medium"
                                    >
                                      {pos.name}
                                    </span>
                                  ))}
                                  {deptPositions.length > 8 && (
                                    <button
                                      type="button"
                                      onClick={() => toggleExpand(dept.id)}
                                      className="px-2 py-0.5 rounded-md bg-[#F1F8E9] text-[#2E7D32] border border-[#C5E1A5] text-[11px] font-bold cursor-pointer"
                                    >
                                      +{deptPositions.length - 8} khác
                                    </button>
                                  )}
                                </div>
                              )}

                              {deptJobTitles.length > 0 && (
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="text-[10px] font-bold uppercase tracking-wider text-sky-700">
                                    Vị trí CV:
                                  </span>
                                  {deptJobTitles.slice(0, 8).map((job) => (
                                    <span
                                      key={job.id}
                                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-sky-50/80 text-sky-900 border border-sky-200 text-[11px] font-medium"
                                    >
                                      {job.name}
                                    </span>
                                  ))}
                                  {deptJobTitles.length > 8 && (
                                    <button
                                      type="button"
                                      onClick={() => toggleExpand(dept.id)}
                                      className="px-2 py-0.5 rounded-md bg-sky-50 text-sky-700 border border-sky-200 text-[11px] font-bold cursor-pointer"
                                    >
                                      +{deptJobTitles.length - 8} khác
                                    </button>
                                  )}
                                </div>
                              )}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3 align-top">
                          <button
                            type="button"
                            onClick={(e) => handleToggleStatus(dept, e)}
                            className={`text-xs px-2.5 py-1 rounded-md font-semibold inline-flex items-center gap-1.5 border transition cursor-pointer ${
                              isInactive
                                ? 'bg-[#F1F5F9] text-[#64748B] border-[#CBD5E1]'
                                : 'bg-[#F1F8E9] text-[#2E7D32] border-[#C5E1A5]'
                            }`}
                          >
                            {isInactive ? (
                              <>
                                <Ban className="w-3 h-3" /> Ngưng hoạt động
                              </>
                            ) : (
                              <>
                                <Check className="w-3 h-3" /> Đang hoạt động
                              </>
                            )}
                          </button>
                        </td>
                        <td className="px-4 py-3 text-right align-top">
                          <div className="flex items-center justify-end gap-1.5 flex-wrap">
                            <Button
                              variant="secondary"
                              size="sm"
                              leftIcon={<Edit3 className="w-3 h-3" />}
                              onClick={(e) => {
                                e.stopPropagation();
                                openEditDeptModal(dept);
                              }}
                            >
                              Sửa / Gán
                            </Button>
                            <Button
                              variant="secondary"
                              size="sm"
                              leftIcon={<Plus className="w-3 h-3" />}
                              onClick={(e) => {
                                e.stopPropagation();
                                openCreatePosModal(dept.id);
                              }}
                            >
                              Chức vụ
                            </Button>
                            <Button
                              variant="primary"
                              size="sm"
                              leftIcon={<Plus className="w-3 h-3" />}
                              onClick={(e) => {
                                e.stopPropagation();
                                openCreateJobModal(dept.id);
                              }}
                            >
                              Vị trí CV
                            </Button>
                          </div>
                        </td>
                      </tr>

                      {/* Expanded Position & Job Title Rows */}
                      {isExpanded && (
                        <>
                          {/* Group 1: Chức vụ */}
                          <tr className="bg-[#F8FAFC] border-l-4 border-l-[#8BC34A]">
                            <td colSpan={4} className="px-8 py-2 text-[11px] font-bold uppercase tracking-wider text-[#2E7D32] bg-[#F1F8E9]/50">
                              <span className="inline-flex items-center gap-1.5">
                                <Award className="w-3.5 h-3.5" />
                                Chức vụ thuộc {dept.name} ({deptPositions.length})
                              </span>
                            </td>
                          </tr>
                          {deptPositions.length > 0 ? (
                            deptPositions.map((pos) => (
                              <tr
                                key={`${dept.id}-pos-${pos.id}`}
                                onDoubleClick={() => openEditPosModal(pos)}
                                className={`bg-[#F8FAFC] hover:bg-[#F1F8E9]/50 transition-colors border-l-4 border-l-[#8BC34A] ${
                                  pos.status === 'INACTIVE' ? 'opacity-65' : ''
                                }`}
                              >
                                <td className="px-4 py-2 font-mono text-[11px] font-bold text-[#2E7D32] pl-10">
                                  <span className="text-[#CBD5E1] mr-1.5">└─</span>
                                  {pos.code}
                                </td>
                                <td className="px-4 py-2 font-semibold text-[#0F172A] pl-8">
                                  <div className="flex items-center gap-2">
                                    <CornerDownRight className="w-3.5 h-3.5 text-[#64748B] shrink-0" />
                                    <span>{pos.name}</span>
                                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#F1F8E9] text-[#2E7D32] font-bold">
                                      Chức vụ
                                    </span>
                                  </div>
                                </td>
                                <td className="px-4 py-2">
                                  <button
                                    type="button"
                                    onClick={(e) => handleToggleStatus(pos, e)}
                                    className={`text-[11px] px-2 py-0.5 rounded font-semibold inline-flex items-center gap-1 border cursor-pointer ${
                                      pos.status === 'INACTIVE'
                                        ? 'bg-slate-100 text-slate-500 border-slate-300'
                                        : 'bg-[#F1F8E9] text-[#2E7D32] border-[#C5E1A5]'
                                    }`}
                                  >
                                    {pos.status === 'INACTIVE' ? 'Ngưng' : 'Hoạt động'}
                                  </button>
                                </td>
                                <td className="px-4 py-2 text-right">
                                  <div className="flex items-center justify-end gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() => openEditPosModal(pos)}
                                      className="px-2.5 py-1 rounded border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-[11px] font-semibold cursor-pointer"
                                    >
                                      Sửa chức vụ
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleRemovePosFromDept(dept, pos)}
                                      disabled={togglingId === `${dept.id}-pos-${pos.id}`}
                                      title="Gỡ chức vụ này khỏi phòng ban"
                                      className="px-2.5 py-1 rounded border border-red-200 bg-red-50 hover:bg-red-100 text-red-700 text-[11px] font-semibold cursor-pointer disabled:opacity-50"
                                    >
                                      Gỡ khỏi phòng
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            ))
                          ) : (
                            <tr className="bg-[#F8FAFC] border-l-4 border-l-[#8BC34A]">
                              <td colSpan={4} className="px-10 py-2.5 text-xs text-slate-500 italic">
                                Chưa gán chức vụ nào cho phòng ban này.
                              </td>
                            </tr>
                          )}

                          {/* Group 2: Vị trí công việc */}
                          <tr className="bg-[#F8FAFC] border-l-4 border-l-sky-500">
                            <td colSpan={4} className="px-8 py-2 text-[11px] font-bold uppercase tracking-wider text-sky-700 bg-sky-50/70">
                              <span className="inline-flex items-center gap-1.5">
                                <Wrench className="w-3.5 h-3.5" />
                                Vị trí công việc thuộc {dept.name} ({deptJobTitles.length})
                              </span>
                            </td>
                          </tr>
                          {deptJobTitles.length > 0 ? (
                            deptJobTitles.map((job) => (
                              <tr
                                key={`${dept.id}-job-${job.id}`}
                                onDoubleClick={() => openEditJobModal(job)}
                                className={`bg-[#F8FAFC] hover:bg-sky-50/60 transition-colors border-l-4 border-l-sky-500 ${
                                  job.status === 'INACTIVE' ? 'opacity-65' : ''
                                }`}
                              >
                                <td className="px-4 py-2 font-mono text-[11px] font-bold text-sky-700 pl-10">
                                  <span className="text-[#CBD5E1] mr-1.5">└─</span>
                                  {job.code}
                                </td>
                                <td className="px-4 py-2 font-semibold text-[#0F172A] pl-8">
                                  <div className="flex items-center gap-2">
                                    <CornerDownRight className="w-3.5 h-3.5 text-sky-600 shrink-0" />
                                    <span>{job.name}</span>
                                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-sky-50 text-sky-700 border border-sky-200 font-bold">
                                      Vị trí CV
                                    </span>
                                  </div>
                                </td>
                                <td className="px-4 py-2">
                                  <button
                                    type="button"
                                    onClick={(e) => handleToggleStatus(job, e)}
                                    className={`text-[11px] px-2 py-0.5 rounded font-semibold inline-flex items-center gap-1 border cursor-pointer ${
                                      job.status === 'INACTIVE'
                                        ? 'bg-slate-100 text-slate-500 border-slate-300'
                                        : 'bg-sky-50 text-sky-700 border-sky-200'
                                    }`}
                                  >
                                    {job.status === 'INACTIVE' ? 'Ngưng' : 'Hoạt động'}
                                  </button>
                                </td>
                                <td className="px-4 py-2 text-right">
                                  <div className="flex items-center justify-end gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() => openEditJobModal(job)}
                                      className="px-2.5 py-1 rounded border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-[11px] font-semibold cursor-pointer"
                                    >
                                      Sửa vị trí
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleRemoveJobFromDept(dept, job)}
                                      disabled={togglingId === `${dept.id}-job-${job.id}`}
                                      title="Gỡ vị trí công việc này khỏi phòng ban"
                                      className="px-2.5 py-1 rounded border border-red-200 bg-red-50 hover:bg-red-100 text-red-700 text-[11px] font-semibold cursor-pointer disabled:opacity-50"
                                    >
                                      Gỡ khỏi phòng
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            ))
                          ) : (
                            <tr className="bg-[#F8FAFC] border-l-4 border-l-sky-500">
                              <td colSpan={4} className="px-10 py-2.5 text-xs text-slate-500 italic">
                                Chưa gán vị trí công việc chuyên môn nào cho phòng ban này (Ví dụ: Ban Tổng Giám Đốc).
                              </td>
                            </tr>
                          )}
                        </>
                      )}
                    </React.Fragment>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* MODAL THÊM / SỬA PHÒNG BAN & CHỌN CHỨC VỤ + VỊ TRÍ CÔNG VIỆC TRỰC THUỘC */}
      <ModalShell
        open={showDeptModal}
        onClose={() => setShowDeptModal(false)}
        title={
          editingDeptId
            ? 'Cập nhật Phòng ban, Chức vụ & Vị trí công việc trực thuộc'
            : 'Thêm Phòng ban mới'
        }
        subtitle="Khai báo thông tin phòng ban và tick chọn các Chức vụ & Vị trí công việc được phép chọn trong phòng ban này."
        size="xl"
      >
        <form onSubmit={handleSaveDept} className="space-y-4">
          {formError && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 font-medium">
              {formError}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Mã Phòng ban *
              </label>
              <input
                type="text"
                required
                placeholder="VD: PB_CONG_NGHE_THONG_TIN"
                value={deptForm.code}
                onChange={(e) => setDeptForm({ ...deptForm, code: e.target.value.toUpperCase() })}
                className="nt-input font-mono font-bold uppercase"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Tên Phòng ban *
              </label>
              <input
                type="text"
                required
                placeholder="VD: Phòng Công Nghệ Thông Tin"
                value={deptForm.name}
                onChange={(e) => {
                  const nameVal = e.target.value;
                  const autoCode =
                    !editingDeptId && !deptForm.code
                      ? toAsciiUpperCode('PB', nameVal)
                      : deptForm.code;
                  setDeptForm({
                    ...deptForm,
                    name: nameVal,
                    code: editingDeptId ? deptForm.code : autoCode,
                  });
                }}
                className="nt-input font-semibold"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Mô tả / Ghi chú
              </label>
              <input
                type="text"
                placeholder="Mô tả chức năng phòng ban..."
                value={deptForm.description}
                onChange={(e) => setDeptForm({ ...deptForm, description: e.target.value })}
                className="nt-input"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Trạng thái
              </label>
              <select
                value={deptForm.status}
                onChange={(e) => setDeptForm({ ...deptForm, status: e.target.value })}
                className="nt-input"
              >
                <option value="ACTIVE">Đang hoạt động</option>
                <option value="INACTIVE">Ngưng hoạt động</option>
              </select>
            </div>
          </div>

          {/* Khối nhân sự áp dụng cho Phòng ban */}
          <div className="border border-indigo-200 rounded-xl p-3.5 bg-indigo-50/40 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                <Network className="w-4 h-4 text-indigo-700" />
                Khối nhân sự được hiển thị Phòng ban này ({deptForm.staffSubGroups.length} khối đã chọn)
              </label>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setDeptForm((prev) => ({
                      ...prev,
                      staffSubGroups: STAFF_SUB_GROUP_OPTIONS.map((o) => o.value),
                    }))
                  }
                  className="text-[11px] font-semibold text-indigo-700 hover:underline cursor-pointer"
                >
                  Chọn tất cả
                </button>
                <span className="text-slate-300">|</span>
                <button
                  type="button"
                  onClick={() => setDeptForm((prev) => ({ ...prev, staffSubGroups: [] }))}
                  className="text-[11px] font-semibold text-slate-500 hover:underline cursor-pointer"
                >
                  Bỏ chọn hết
                </button>
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5 bg-white border border-slate-200 rounded-lg p-2">
              {STAFF_SUB_GROUP_OPTIONS.map((opt) => {
                const checked = deptForm.staffSubGroups.includes(opt.value);
                return (
                  <label
                    key={opt.value}
                    className={`flex items-center gap-2 px-2.5 py-1.5 rounded-md border text-xs cursor-pointer transition select-none ${
                      checked
                        ? 'bg-indigo-50 border-indigo-400 text-indigo-950 font-semibold'
                        : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={(e) => {
                        const isChecked = e.target.checked;
                        setDeptForm((prev) => ({
                          ...prev,
                          staffSubGroups: isChecked
                            ? Array.from(new Set([...prev.staffSubGroups, opt.value]))
                            : prev.staffSubGroups.filter((v) => v !== opt.value),
                        }));
                      }}
                      className="rounded border-slate-300 text-indigo-700 focus:ring-indigo-500"
                    />
                    <span className="truncate">{opt.label}</span>
                  </label>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Cột 1: Danh sách Chức vụ thuộc phòng ban */}
            <div className="border border-slate-200 rounded-xl p-3.5 bg-slate-50 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                  <Layers className="w-4 h-4 text-[#2E7D32]" />
                  Chức vụ trong phòng ({deptForm.positionIds.length} đã chọn)
                </label>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setDeptForm((prev) => ({
                        ...prev,
                        positionIds: positions.map((p) => p.id),
                      }))
                    }
                    className="text-[11px] font-semibold text-[#2E7D32] hover:underline cursor-pointer"
                  >
                    Chọn tất cả
                  </button>
                  <span className="text-slate-300">|</span>
                  <button
                    type="button"
                    onClick={() => setDeptForm((prev) => ({ ...prev, positionIds: [] }))}
                    className="text-[11px] font-semibold text-slate-500 hover:underline cursor-pointer"
                  >
                    Bỏ chọn hết
                  </button>
                </div>
              </div>

              <div className="relative">
                <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  placeholder="Tìm nhanh chức vụ..."
                  value={posSearchInModal}
                  onChange={(e) => setPosSearchInModal(e.target.value)}
                  className="w-full pl-8 pr-3 py-1.5 bg-white border border-slate-300 rounded-lg text-xs text-slate-800"
                />
              </div>

              <div className="max-h-60 overflow-y-auto bg-white border border-slate-200 rounded-lg p-2 grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                {filteredPositionsInModal.map((pos) => {
                  const checked = deptForm.positionIds.includes(pos.id);
                  return (
                    <label
                      key={pos.id}
                      className={`flex items-center gap-2 px-2.5 py-1.5 rounded-md border text-xs cursor-pointer transition select-none ${
                        checked
                          ? 'bg-[#F1F8E9] border-[#8BC34A] text-[#0F1F0E] font-semibold'
                          : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) => {
                          const isChecked = e.target.checked;
                          setDeptForm((prev) => ({
                            ...prev,
                            positionIds: isChecked
                              ? Array.from(new Set([...prev.positionIds, pos.id]))
                              : prev.positionIds.filter((id) => id !== pos.id),
                          }));
                        }}
                        className="rounded border-slate-300 text-[#2E7D32] focus:ring-[#8BC34A]"
                      />
                      <span className="truncate">{pos.name}</span>
                    </label>
                  );
                })}
              </div>
            </div>

            {/* Cột 2: Danh sách Vị trí công việc thuộc phòng ban */}
            <div className="border border-sky-200 rounded-xl p-3.5 bg-sky-50/40 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                  <Wrench className="w-4 h-4 text-sky-700" />
                  Vị trí công việc trong phòng ({deptForm.jobTitleIds.length} đã chọn)
                </label>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setDeptForm((prev) => ({
                        ...prev,
                        jobTitleIds: jobTitles.map((j) => j.id),
                      }))
                    }
                    className="text-[11px] font-semibold text-sky-700 hover:underline cursor-pointer"
                  >
                    Chọn tất cả
                  </button>
                  <span className="text-slate-300">|</span>
                  <button
                    type="button"
                    onClick={() => setDeptForm((prev) => ({ ...prev, jobTitleIds: [] }))}
                    className="text-[11px] font-semibold text-slate-500 hover:underline cursor-pointer"
                  >
                    Bỏ chọn hết
                  </button>
                </div>
              </div>

              <div className="relative">
                <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  placeholder="Tìm nhanh vị trí công việc..."
                  value={jobSearchInModal}
                  onChange={(e) => setJobSearchInModal(e.target.value)}
                  className="w-full pl-8 pr-3 py-1.5 bg-white border border-slate-300 rounded-lg text-xs text-slate-800"
                />
              </div>

              <div className="max-h-60 overflow-y-auto bg-white border border-slate-200 rounded-lg p-2 grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                {filteredJobTitlesInModal.map((job) => {
                  const checked = deptForm.jobTitleIds.includes(job.id);
                  return (
                    <label
                      key={job.id}
                      className={`flex items-center gap-2 px-2.5 py-1.5 rounded-md border text-xs cursor-pointer transition select-none ${
                        checked
                          ? 'bg-sky-50 border-sky-400 text-sky-950 font-semibold'
                          : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) => {
                          const isChecked = e.target.checked;
                          setDeptForm((prev) => ({
                            ...prev,
                            jobTitleIds: isChecked
                              ? Array.from(new Set([...prev.jobTitleIds, job.id]))
                              : prev.jobTitleIds.filter((id) => id !== job.id),
                          }));
                        }}
                        className="rounded border-slate-300 text-sky-700 focus:ring-sky-500"
                      />
                      <span className="truncate">{job.name}</span>
                    </label>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="flex justify-end gap-2.5 pt-2 border-t border-slate-200">
            <Button variant="secondary" type="button" onClick={() => setShowDeptModal(false)}>
              Hủy
            </Button>
            <Button variant="primary" type="submit" disabled={saving}>
              {saving ? 'Đang lưu...' : 'Lưu Phòng ban'}
            </Button>
          </div>
        </form>
      </ModalShell>

      {/* MODAL THÊM / SỬA CHỨC VỤ */}
      <ModalShell
        open={showPosModal}
        onClose={() => setShowPosModal(false)}
        title={editingPosId ? 'Cập nhật Chức vụ' : 'Thêm Chức vụ mới vào Phòng ban'}
        subtitle="Khai báo chức vụ (cấp bậc: Trưởng Phòng, Phó Phòng, Nhân Viên...) và chọn các phòng ban có chức vụ này."
        size="md"
      >
        <form onSubmit={handleSavePos} className="space-y-4">
          {formError && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 font-medium">
              {formError}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Mã Chức vụ *
              </label>
              <input
                type="text"
                required
                placeholder="VD: CV_TRUONG_PHONG"
                value={posForm.code}
                onChange={(e) => setPosForm({ ...posForm, code: e.target.value.toUpperCase() })}
                className="nt-input font-mono font-bold uppercase"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Tên Chức vụ *
              </label>
              <input
                type="text"
                required
                placeholder="VD: Trưởng Phòng"
                value={posForm.name}
                onChange={(e) => {
                  const nameVal = e.target.value;
                  const autoCode =
                    !editingPosId && !posForm.code
                      ? toAsciiUpperCode('CV', nameVal)
                      : posForm.code;
                  setPosForm({
                    ...posForm,
                    name: nameVal,
                    code: editingPosId ? posForm.code : autoCode,
                  });
                }}
                className="nt-input font-semibold"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Thuộc Phòng ban * (Có thể chọn 1 hoặc nhiều phòng ban)
            </label>
            <div className="max-h-52 overflow-y-auto bg-slate-50 border border-slate-200 rounded-xl p-2.5 grid grid-cols-1 sm:grid-cols-2 gap-1.5">
              {departments.map((dept) => {
                const checked = posForm.departmentIds.includes(dept.id);
                return (
                  <label
                    key={dept.id}
                    className={`flex items-center gap-2 px-2.5 py-1.5 rounded-md border text-xs cursor-pointer transition select-none ${
                      checked
                        ? 'bg-[#F1F8E9] border-[#8BC34A] text-[#0F1F0E] font-semibold'
                        : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={(e) => {
                        const isChecked = e.target.checked;
                        setPosForm((prev) => ({
                          ...prev,
                          departmentIds: isChecked
                            ? Array.from(new Set([...prev.departmentIds, dept.id]))
                            : prev.departmentIds.filter((id) => id !== dept.id),
                        }));
                      }}
                      className="rounded border-slate-300 text-[#2E7D32] focus:ring-[#8BC34A]"
                    />
                    <span className="truncate">{dept.name}</span>
                  </label>
                );
              })}
            </div>
          </div>

          <div className="flex justify-end gap-2.5 pt-2 border-t border-slate-200">
            <Button variant="secondary" type="button" onClick={() => setShowPosModal(false)}>
              Hủy
            </Button>
            <Button variant="primary" type="submit" disabled={saving}>
              {saving ? 'Đang lưu...' : 'Lưu Chức vụ'}
            </Button>
          </div>
        </form>
      </ModalShell>

      {/* MODAL THÊM / SỬA VỊ TRÍ CÔNG VIỆC */}
      <ModalShell
        open={showJobModal}
        onClose={() => setShowJobModal(false)}
        title={editingJobId ? 'Cập nhật Vị trí công việc' : 'Thêm Vị trí công việc mới vào Phòng ban'}
        subtitle="Khai báo chuyên môn cụ thể (VD: IT, Kế Toán, Lái Xe Điện, Điều Hành Tổng Đài...) và chọn phòng ban quản lý."
        size="md"
      >
        <form onSubmit={handleSaveJob} className="space-y-4">
          {formError && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 font-medium">
              {formError}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Mã Vị trí công việc *
              </label>
              <input
                type="text"
                required
                placeholder="VD: VT_IT"
                value={jobForm.code}
                onChange={(e) => setJobForm({ ...jobForm, code: e.target.value.toUpperCase() })}
                className="nt-input font-mono font-bold uppercase"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Tên Vị trí công việc *
              </label>
              <input
                type="text"
                required
                placeholder="VD: IT, Kế Toán, Lái Xe Điện..."
                value={jobForm.name}
                onChange={(e) => {
                  const nameVal = e.target.value;
                  const autoCode =
                    !editingJobId && !jobForm.code
                      ? toAsciiUpperCode('VT', nameVal)
                      : jobForm.code;
                  setJobForm({
                    ...jobForm,
                    name: nameVal,
                    code: editingJobId ? jobForm.code : autoCode,
                  });
                }}
                className="nt-input font-semibold"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Thuộc Phòng ban * (Có thể chọn 1 hoặc nhiều phòng ban)
            </label>
            <div className="max-h-52 overflow-y-auto bg-slate-50 border border-slate-200 rounded-xl p-2.5 grid grid-cols-1 sm:grid-cols-2 gap-1.5">
              {departments.map((dept) => {
                const checked = jobForm.departmentIds.includes(dept.id);
                return (
                  <label
                    key={dept.id}
                    className={`flex items-center gap-2 px-2.5 py-1.5 rounded-md border text-xs cursor-pointer transition select-none ${
                      checked
                        ? 'bg-sky-50 border-sky-400 text-sky-950 font-semibold'
                        : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={(e) => {
                        const isChecked = e.target.checked;
                        setJobForm((prev) => ({
                          ...prev,
                          departmentIds: isChecked
                            ? Array.from(new Set([...prev.departmentIds, dept.id]))
                            : prev.departmentIds.filter((id) => id !== dept.id),
                        }));
                      }}
                      className="rounded border-slate-300 text-sky-700 focus:ring-sky-500"
                    />
                    <span className="truncate">{dept.name}</span>
                  </label>
                );
              })}
            </div>
          </div>

          <div className="flex justify-end gap-2.5 pt-2 border-t border-slate-200">
            <Button variant="secondary" type="button" onClick={() => setShowJobModal(false)}>
              Hủy
            </Button>
            <Button variant="primary" type="submit" disabled={saving}>
              {saving ? 'Đang lưu...' : 'Lưu Vị trí công việc'}
            </Button>
          </div>
        </form>
      </ModalShell>

      {/* MODAL CẤU HÌNH NHANH KHỐI NHÂN SỰ ↔ PHÒNG BAN */}
      <ModalShell
        open={showSubGroupModal}
        onClose={() => setShowSubGroupModal(false)}
        title="Cấu hình Khối nhân sự ↔ Phòng ban"
        subtitle="Chọn từng Khối nhân sự bên trái và tick chọn các Phòng ban tương ứng bên phải. Khi tạo mới / chỉnh sửa / điều chuyển nhân viên, chọn Khối nhân sự nào sẽ chỉ hiển thị đúng các Phòng ban đã gán."
        size="xl"
      >
        <form onSubmit={handleSaveSubGroupMap} className="space-y-4">
          {formError && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 font-medium">
              {formError}
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            {/* Cột trái: Danh sách 9 Khối nhân sự */}
            <div className="lg:col-span-5 border border-slate-200 rounded-xl p-3 bg-slate-50 space-y-1.5">
              <div className="text-xs font-bold text-slate-700 uppercase tracking-wider px-1 pb-1">
                1. Chọn Khối nhân sự ({STAFF_SUB_GROUP_OPTIONS.length})
              </div>
              {STAFF_SUB_GROUP_OPTIONS.map((opt) => {
                const isSelected = activeSubGroupKey === opt.value;
                const mappedCount = (subGroupDeptDraft[opt.value] || []).length;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setActiveSubGroupKey(opt.value)}
                    className={`w-full text-left px-3 py-2.5 rounded-lg border text-xs flex items-center justify-between gap-2 transition cursor-pointer ${
                      isSelected
                        ? 'bg-[#F1F8E9] border-[#8BC34A] text-[#1B5E20] font-bold shadow-2xs'
                        : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100/70 font-medium'
                    }`}
                  >
                    <span className="truncate">{opt.label}</span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[11px] font-mono font-bold shrink-0 ${
                        mappedCount > 0
                          ? 'bg-[#2E7D32] text-white'
                          : 'bg-slate-200 text-slate-600'
                      }`}
                    >
                      {mappedCount} phòng
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Cột phải: Tick chọn Phòng ban cho Khối nhân sự đang chọn */}
            <div className="lg:col-span-7 border border-indigo-200 rounded-xl p-3.5 bg-indigo-50/30 space-y-3 flex flex-col">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-bold text-slate-900">
                    2. Phòng ban hiển thị cho:{' '}
                    <span className="text-indigo-700">
                      {formatStaffSubGroupLabel(activeSubGroupKey)}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    Đã chọn {(subGroupDeptDraft[activeSubGroupKey] || []).length} / {departments.length} phòng ban
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setSubGroupDeptDraft((prev) => ({
                        ...prev,
                        [activeSubGroupKey]: departments.map((d) => d.id),
                      }))
                    }
                    className="text-[11px] font-semibold text-indigo-700 hover:underline cursor-pointer"
                  >
                    Chọn tất cả
                  </button>
                  <span className="text-slate-300">|</span>
                  <button
                    type="button"
                    onClick={() =>
                      setSubGroupDeptDraft((prev) => ({
                        ...prev,
                        [activeSubGroupKey]: [],
                      }))
                    }
                    className="text-[11px] font-semibold text-slate-500 hover:underline cursor-pointer"
                  >
                    Bỏ chọn hết
                  </button>
                </div>
              </div>

              <div className="relative">
                <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  placeholder="Tìm nhanh phòng ban..."
                  value={deptSearchInSubModal}
                  onChange={(e) => setDeptSearchInSubModal(e.target.value)}
                  className="w-full pl-8 pr-3 py-1.5 bg-white border border-slate-300 rounded-lg text-xs text-slate-800"
                />
              </div>

              <div className="max-h-80 overflow-y-auto bg-white border border-slate-200 rounded-lg p-2.5 grid grid-cols-1 sm:grid-cols-2 gap-2">
                {departments
                  .filter((d) => {
                    if (!deptSearchInSubModal.trim()) return true;
                    const q = deptSearchInSubModal.trim().toLowerCase();
                    return (
                      String(d.name || '').toLowerCase().includes(q) ||
                      String(d.code || '').toLowerCase().includes(q)
                    );
                  })
                  .map((dept) => {
                    const selectedList = subGroupDeptDraft[activeSubGroupKey] || [];
                    const checked = selectedList.includes(dept.id);
                    return (
                      <label
                        key={dept.id}
                        className={`flex items-center gap-2 px-3 py-2 rounded-lg border text-xs cursor-pointer transition select-none ${
                          checked
                            ? 'bg-[#F1F8E9] border-[#8BC34A] text-[#0F1F0E] font-bold shadow-2xs'
                            : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) => {
                            const isChecked = e.target.checked;
                            setSubGroupDeptDraft((prev) => {
                              const cur = prev[activeSubGroupKey] || [];
                              return {
                                ...prev,
                                [activeSubGroupKey]: isChecked
                                  ? Array.from(new Set([...cur, dept.id]))
                                  : cur.filter((id) => id !== dept.id),
                              };
                            });
                          }}
                          className="rounded border-slate-300 text-[#2E7D32] focus:ring-[#8BC34A]"
                        />
                        <span className="truncate">{dept.name}</span>
                      </label>
                    );
                  })}
              </div>
            </div>
          </div>

          <div className="flex justify-end gap-2.5 pt-2 border-t border-slate-200">
            <Button variant="secondary" type="button" onClick={() => setShowSubGroupModal(false)}>
              Hủy
            </Button>
            <Button variant="primary" type="submit" disabled={saving}>
              {saving ? 'Đang lưu...' : 'Lưu cấu hình Khối nhân sự ↔ Phòng ban'}
            </Button>
          </div>
        </form>
      </ModalShell>
    </div>
  );
}
