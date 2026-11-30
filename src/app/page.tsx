'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import TablePagination from '@/components/TablePagination';
import { cachedFetchJson, peekClientCache } from '@/lib/client-cache';
import { formatVNDate } from '@/lib/date-format';
import { SearchableSelect } from '@/components/ui/SearchableSelect';
import { SearchBar } from '@/components/ui/SearchBar';
import { SortableTh } from '@/components/ui/SortableTh';
import { sortRows, toggleSortState, type SortState } from '@/lib/table-sort';
import { useConfirm } from '@/components/ui/ConfirmDialog';
import {
  Users,
  UserPlus,
  UserMinus,
  ShieldCheck,
  ShieldAlert,
  IdCard,
  FileWarning,
  Download,
  FileSpreadsheet,
  Shirt,
  Briefcase,
  TrendingUp,
  Car,
  ArrowUpRight,
  X,
} from 'lucide-react';

type SheetKey =
  | 'WORKING'
  | 'NEW_HIRES'
  | 'RESIGNED'
  | 'CONTRACT_EXPIRING'
  | 'UNIFORM_DUE'
  | 'DL_EXPIRING'
  | 'BHXH_JOINED'
  | 'BHXH_STOPPED';

function renderVehicleBadge(category?: string, licensePlate?: string) {
  const cat = String(category || '').trim();
  if (!cat) {
    return <span className="text-[#94A3B8]">—</span>;
  }
  let cls = 'bg-[#F8FAFC] text-[#475569] border-[#CBD5E1]';
  if (cat === 'Xe Công ty') {
    cls = 'bg-[#F1F8E9] text-[#2E7D32] border-[#C5E1A5]';
  } else if (cat === 'Xe thương quyền trả góp') {
    cls = 'bg-[#FFFBEB] text-[#B45309] border-[#FDE68A]';
  } else if (cat === 'Xe thương quyền hợp tác') {
    cls = 'bg-[#F0F9FF] text-[#0369A1] border-[#BAE6FD]';
  } else if (cat === 'Xe Platform') {
    cls = 'bg-[#EEF2FF] text-[#4338CA] border-[#C7D2FE]';
  }
  return (
    <div className="inline-flex items-center gap-1.5 whitespace-nowrap">
      <span className={`px-2 py-0.5 rounded-md text-[11px] font-semibold border ${cls}`}>{cat}</span>
      {licensePlate ? (
        <span className="px-1.5 py-0.5 rounded text-[10px] font-mono font-bold bg-[#F8FAFC] text-[#0F172A] border border-[#CBD5E1]">
          {licensePlate}
        </span>
      ) : null}
    </div>
  );
}

export default function DashboardPage() {
  const router = useRouter();
  const { showAlert } = useConfirm();
  const detailTableRef = useRef<HTMLDivElement | null>(null);

  const now = new Date();
  const [selectedMonth, setSelectedMonth] = useState<number>(now.getMonth() + 1);
  const [selectedYear, setSelectedYear] = useState<number>(now.getFullYear());
  const [selectedBranch, setSelectedBranch] = useState<string>('');
  const [activeSheet, setActiveSheet] = useState<SheetKey>('WORKING');
  const [uniformSubMode, setUniformSubMode] = useState<'IN_MONTH' | 'OVERDUE'>('IN_MONTH');
  const [orgBreakdownTab, setOrgBreakdownTab] = useState<'JOB' | 'DEPT' | 'SUBGROUP'>('JOB');
  const [showZeroStockItems, setShowZeroStockItems] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [exactFilter, setExactFilter] = useState<{
    field: 'JOB' | 'DEPT' | 'SUBGROUP' | 'VEHICLE' | 'UNIFORM_SIZE';
    value: string;
    label: string;
  } | null>(null);
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [pageSize, setPageSize] = useState<number>(50);

  const initialUrl = `/api/dashboard/stats?month=${now.getMonth() + 1}&year=${now.getFullYear()}`;
  const [stats, setStats] = useState<any>(() => peekClientCache(initialUrl) || null);
  const [loading, setLoading] = useState<boolean>(() => !peekClientCache(initialUrl));
  const [exporting, setExporting] = useState<boolean>(false);

  const yearsList = useMemo(() => {
    const currentYear = new Date().getFullYear();
    const list: number[] = [];
    for (let y = currentYear + 2; y >= currentYear - 8; y--) {
      list.push(y);
    }
    return list;
  }, []);

  const fetchMonthlyStats = async (month: number, year: number, branchId: string) => {
    const params = new URLSearchParams({
      month: String(month),
      year: String(year),
    });
    if (branchId) params.set('branchId', branchId);
    const url = `/api/dashboard/stats?${params.toString()}`;
    const cached = peekClientCache(url);
    if (cached) {
      setStats(cached);
      setLoading(false);
    } else {
      setLoading(true);
    }
    try {
      const data = await cachedFetchJson(url, 30000);
      setStats(data);
    } catch {
      if (!cached) setStats(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const sheetParam = new URLSearchParams(window.location.search).get('sheet') as SheetKey | null;
      if (
        sheetParam &&
        [
          'WORKING',
          'NEW_HIRES',
          'RESIGNED',
          'CONTRACT_EXPIRING',
          'UNIFORM_DUE',
          'DL_EXPIRING',
          'BHXH_JOINED',
          'BHXH_STOPPED',
        ].includes(sheetParam)
      ) {
        setActiveSheet(sheetParam);
      }
      const handleSelectSheet = (e: Event) => {
        const custom = e as CustomEvent<SheetKey>;
        if (custom.detail) {
          setActiveSheet(custom.detail);
        }
      };
      window.addEventListener('hrms:select-dashboard-sheet', handleSelectSheet);
      return () => window.removeEventListener('hrms:select-dashboard-sheet', handleSelectSheet);
    }
  }, []);

  useEffect(() => {
    fetchMonthlyStats(selectedMonth, selectedYear, selectedBranch);
  }, [selectedMonth, selectedYear, selectedBranch]);

  const jumpToSheet = (
    sheet: SheetKey,
    structured?: {
      field: 'JOB' | 'DEPT' | 'SUBGROUP' | 'VEHICLE' | 'UNIFORM_SIZE';
      value: string;
      label: string;
    } | null
  ) => {
    setActiveSheet(sheet);
    setExactFilter(structured || null);
    if (!structured) {
      setSearchQuery('');
    }
    setCurrentPage(1);
    setTimeout(() => {
      detailTableRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 60);
  };

  const handleExportExcel = async () => {
    setExporting(true);
    try {
      const params = new URLSearchParams({
        month: String(selectedMonth),
        year: String(selectedYear),
        export: 'excel',
      });
      if (selectedBranch) params.set('branchId', selectedBranch);

      const res = await fetch(`/api/dashboard/stats?${params.toString()}`);
      if (!res.ok) {
        throw new Error('Không thể xuất file Excel');
      }
      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `Thong_Ke_Nhan_Su_Thang_${String(selectedMonth).padStart(2, '0')}_${selectedYear}.xlsx`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
    } catch (err: any) {
      await showAlert({
        title: 'Lỗi xuất báo cáo',
        message: err.message || 'Lỗi khi xuất file Excel',
        variant: 'danger',
      });
    } finally {
      setExporting(false);
    }
  };

  const summary = stats?.summary || {
    workingCount: 0,
    officeCount: 0,
    driverCount: 0,
    newHiresCount: 0,
    resignedCount: 0,
    netChangeCount: 0,
    bhxhJoinedCount: 0,
    bhxhStoppedCount: 0,
    dlExpiringCount: 0,
    contractExpiringCount: 0,
    uniformDueCount: 0,
    uniformOverdueCount: 0,
    totalUniformStock: 0,
  };

  const monthlyTrend: any[] = stats?.analytics?.monthlyTrend || [];
  const workforceBreakdowns = stats?.analytics?.workforceBreakdowns || {
    officeCount: 0,
    driverCount: 0,
    byJobTitle: [],
    byDepartment: [],
    byStaffSubGroup: [],
    byVehicleCategory: [],
  };
  const uniformStockByItem: any[] = stats?.analytics?.uniformStockByItem || [];
  const uniformDemandBySize: any[] = stats?.analytics?.uniformDemandBySize || [];

  const visibleUniformItems = useMemo(() => {
    if (showZeroStockItems) return uniformStockByItem;
    const withStock = uniformStockByItem.filter((i) => i.totalStock > 0);
    return withStock.length > 0 ? withStock : uniformStockByItem;
  }, [uniformStockByItem, showZeroStockItems]);

  const currentList: any[] = useMemo(() => {
    if (!stats?.lists) return [];
    let raw: any[] = [];
    if (activeSheet === 'WORKING') raw = stats.lists.workingEmployees || [];
    else if (activeSheet === 'NEW_HIRES') raw = stats.lists.newHires || [];
    else if (activeSheet === 'RESIGNED') raw = stats.lists.resignedEmployees || [];
    else if (activeSheet === 'CONTRACT_EXPIRING') raw = stats.lists.contractExpiring || [];
    else if (activeSheet === 'UNIFORM_DUE') {
      raw =
        uniformSubMode === 'OVERDUE'
          ? stats.lists.uniformOverdueDrivers || []
          : stats.lists.uniformDueDrivers || [];
    } else if (activeSheet === 'DL_EXPIRING') raw = stats.lists.dlExpiring || [];
    else if (activeSheet === 'BHXH_JOINED') raw = stats.lists.bhxhJoined || [];
    else if (activeSheet === 'BHXH_STOPPED') raw = stats.lists.bhxhStopped || [];

    if (exactFilter) {
      raw = raw.filter((item) => {
        if (exactFilter.field === 'JOB') {
          const jobLabel = item.jobTitleName || item.positionName || 'Chưa gán vị trí';
          return jobLabel === exactFilter.value;
        }
        if (exactFilter.field === 'DEPT') {
          const deptLabel = item.departmentName || 'Chưa phân phòng ban';
          return deptLabel === exactFilter.value;
        }
        if (exactFilter.field === 'SUBGROUP') {
          const sgLabel = item.staffSubGroupLabel || (item.isDriver ? 'Lái xe' : 'Văn phòng');
          return sgLabel === exactFilter.value;
        }
        if (exactFilter.field === 'VEHICLE') {
          return Boolean(item.isDriver) && (item.vehicleCategory || 'Chưa ký HĐ') === exactFilter.value;
        }
        if (exactFilter.field === 'UNIFORM_SIZE') {
          return (item.primarySize || 'Chưa rõ') === exactFilter.value;
        }
        return true;
      });
    }

    if (!searchQuery.trim()) return raw;
    const q = searchQuery.trim().toLowerCase();
    return raw.filter((item) => {
      const code = String(item.employeeCode || '').toLowerCase();
      const name = String(item.fullName || '').toLowerCase();
      const dept = String(item.departmentName || '').toLowerCase();
      const pos = String(item.positionName || '').toLowerCase();
      const job = String(item.jobTitleName || '').toLowerCase();
      const subGrp = String(item.staffSubGroupLabel || '').toLowerCase();
      const veh = String(item.vehicleCategory || '').toLowerCase();
      const plate = String(item.licensePlate || '').toLowerCase();
      const area = String(item.workArea || '').toLowerCase();
      const branch = String(item.branchName || '').toLowerCase();
      const bhxh = String(item.bhxhCode || '').toLowerCase();
      const dl = String(item.driverLicenseNumber || '').toLowerCase();
      const contract = String(item.contractNumber || '').toLowerCase();
      const uSize = String(item.primarySize || '').toLowerCase();
      const uItems = String(item.lastUniformItems || '').toLowerCase();
      return (
        code.includes(q) ||
        name.includes(q) ||
        dept.includes(q) ||
        pos.includes(q) ||
        job.includes(q) ||
        subGrp.includes(q) ||
        veh.includes(q) ||
        plate.includes(q) ||
        area.includes(q) ||
        branch.includes(q) ||
        bhxh.includes(q) ||
        dl.includes(q) ||
        contract.includes(q) ||
        uSize.includes(q) ||
        uItems.includes(q)
      );
    });
  }, [stats, activeSheet, uniformSubMode, exactFilter, searchQuery]);

  const [sort, setSort] = useState<SortState | null>(null);
  const handleSort = (key: string) => {
    setSort((prev) => toggleSortState(prev, key, 'asc'));
    setCurrentPage(1);
  };

  useEffect(() => {
    setCurrentPage(1);
  }, [activeSheet, uniformSubMode, exactFilter, searchQuery, selectedMonth, selectedYear, selectedBranch, pageSize]);

  useEffect(() => {
    setSort(null);
  }, [activeSheet, uniformSubMode]);

  const sortedCurrentList = useMemo(
    () =>
      sortRows(currentList, sort, {
        employeeCode: (r) => r.employeeCode || '',
        fullName: (r) => r.fullName || '',
        gender: (r) => r.gender || '',
        dob: (r) => r.dob || '',
        cccdNumber: (r) => r.cccdNumber || '',
        phone: (r) => r.phone || '',
        branchName: (r) => r.branchName || '',
        departmentName: (r) => r.departmentName || '',
        positionName: (r) => r.positionName || '',
        jobTitleName: (r) => r.jobTitleName || '',
        vehicleCategory: (r) => r.vehicleCategory || '',
        joinDate: (r) => r.joinDate || '',
        status: (r) => r.statusLabel || r.status || '',
        resignationDate: (r) => r.resignationDate || '',
        resignationType: (r) => r.resignationType || '',
        resignationReason: (r) => r.resignationReason || '',
        bhxhCode: (r) => r.bhxhCode || '',
        effectiveDate: (r) => r.effectiveDate || r.joinDate || '',
        appliedSalary: (r) => Number(r.appliedSalary || 0),
        stopType: (r) => r.stopType || r.type || '',
        driverLicenseNumber: (r) => r.driverLicenseNumber || '',
        driverLicenseClass: (r) => r.driverLicenseClass || '',
        driverLicenseDate: (r) => r.driverLicenseDate || '',
        driverLicenseExpiry: (r) => r.driverLicenseExpiry || '',
        daysRemaining: (r) => Number(r.daysDiff ?? r.daysRemaining ?? 99999),
        contractNumber: (r) => r.contractNumber || '',
        contractTypeName: (r) => r.contractTypeName || '',
        startDate: (r) => r.startDate || '',
        endDate: (r) => r.endDate || '',
        primarySize: (r) => r.primarySize || '',
        lastUniformDate: (r) => r.lastUniformDateRaw || '',
        nextUniformDueDate: (r) => r.expiryDateRaw || '',
      }),
    [currentList, sort]
  );

  const paginatedList = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return sortedCurrentList.slice(start, start + pageSize);
  }, [sortedCurrentList, currentPage, pageSize]);
  const startRowIndex = (currentPage - 1) * pageSize;

  const periodStr = `T${String(selectedMonth).padStart(2, '0')}/${selectedYear}`;

  const sheetTabs: {
    key: SheetKey;
    title: string;
    count: number;
    icon: any;
    badgeCls: string;
  }[] = [
    {
      key: 'WORKING',
      title: 'Đang làm việc',
      count: summary.workingCount,
      icon: Users,
      badgeCls: 'bg-[#F1F8E9] text-[#2E7D32] border-[#C5E1A5]',
    },
    {
      key: 'NEW_HIRES',
      title: 'Nhân sự vào',
      count: summary.newHiresCount,
      icon: UserPlus,
      badgeCls: 'bg-[#F1F8E9] text-[#2E7D32] border-[#C5E1A5]',
    },
    {
      key: 'RESIGNED',
      title: 'Nhân sự ra',
      count: summary.resignedCount,
      icon: UserMinus,
      badgeCls: 'bg-[#FEE2E2] text-[#B91C1C] border-[#FECACA]',
    },
    ...(stats?.isDirector
      ? []
      : [
          {
            key: 'CONTRACT_EXPIRING' as SheetKey,
            title: 'HĐ sắp hết hạn',
            count: summary.contractExpiringCount,
            icon: FileWarning,
            badgeCls: 'bg-amber-50 text-amber-800 border-amber-200',
          },
        ]),
    {
      key: 'UNIFORM_DUE',
      title: 'Cấp mới đồng phục (1 năm)',
      count: summary.uniformDueCount,
      icon: Shirt,
      badgeCls: 'bg-sky-50 text-sky-800 border-sky-200',
    },
    {
      key: 'DL_EXPIRING',
      title: 'GPLX hết hạn',
      count: summary.dlExpiringCount,
      icon: IdCard,
      badgeCls: 'bg-[#FEE2E2] text-[#B91C1C] border-[#FECACA]',
    },
    {
      key: 'BHXH_JOINED',
      title: 'Vào BHXH',
      count: summary.bhxhJoinedCount,
      icon: ShieldCheck,
      badgeCls: 'bg-[#F1F8E9] text-[#2E7D32] border-[#C5E1A5]',
    },
    {
      key: 'BHXH_STOPPED',
      title: 'Ngưng BHXH',
      count: summary.bhxhStoppedCount,
      icon: ShieldAlert,
      badgeCls: 'bg-slate-100 text-slate-700 border-slate-300',
    },
  ];

  const handleRowDoubleClick = (item: any) => {
    if (activeSheet === 'CONTRACT_EXPIRING' && item.id) {
      const qs = new URLSearchParams({ contractId: item.id, tab: 'detail' });
      if (item.contractNumber) qs.set('search', item.contractNumber);
      router.push(`/contracts?${qs.toString()}`);
      return;
    }
    const empId = item.employeeId || item.id;
    if (empId) {
      router.push(`/employees/${empId}`);
    }
  };

  const maxTrendVal = useMemo(() => {
    let m = 1;
    for (const t of monthlyTrend) {
      if (t.newHires > m) m = t.newHires;
      if (t.resigned > m) m = t.resigned;
    }
    return m;
  }, [monthlyTrend]);

  const activeOrgItems: Array<{ name: string; count: number; pct: number }> = useMemo(() => {
    if (orgBreakdownTab === 'DEPT') return workforceBreakdowns.byDepartment || [];
    if (orgBreakdownTab === 'SUBGROUP') return workforceBreakdowns.byStaffSubGroup || [];
    return workforceBreakdowns.byJobTitle || [];
  }, [orgBreakdownTab, workforceBreakdowns]);

  const maxOrgCount = useMemo(() => {
    return activeOrgItems.length > 0 ? Math.max(1, activeOrgItems[0].count) : 1;
  }, [activeOrgItems]);

  return (
    <div className="space-y-5">
      {/* 1. TOP FILTER & ACTION BAR */}
      <div className="bg-white rounded-xl border border-[#E2E8F0] p-5 shadow-2xs">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
          <div>
            <h1 className="text-[22px] leading-[30px] font-bold tracking-tight text-[#0F172A]">
              Tổng quan Nhân sự, Hợp đồng &amp; Đồng phục — {stats?.companyName || 'Công ty'}
            </h1>
            <p className="mt-1 text-[#475569] text-xs sm:text-sm">
              Theo dõi nhân sự ra/vào trong kỳ, hợp đồng sắp hết hạn, tài xế đến kỳ cấp mới đồng phục (chu kỳ 1 năm), tồn kho theo size &amp; cơ cấu vị trí.
            </p>
          </div>

          <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2.5 w-full xl:w-auto">
            <div className="w-full sm:w-36">
              <SearchableSelect
                value={selectedMonth}
                options={Array.from({ length: 12 }, (_, i) => ({
                  value: i + 1,
                  label: `Tháng ${String(i + 1).padStart(2, '0')}`,
                }))}
                onChange={(val) => setSelectedMonth(Number(val) || 1)}
                placeholder="Chọn tháng"
              />
            </div>

            <div className="w-full sm:w-32">
              <SearchableSelect
                value={selectedYear}
                options={yearsList.map((y) => ({
                  value: y,
                  label: `Năm ${y}`,
                }))}
                onChange={(val) => setSelectedYear(Number(val) || now.getFullYear())}
                placeholder="Chọn năm"
              />
            </div>

            <div className="col-span-2 sm:col-span-1 w-full sm:w-56">
              <SearchableSelect
                value={selectedBranch === 'ALL' ? 'ALL' : selectedBranch || stats?.activeBranchId || 'ALL'}
                options={[
                  { value: 'ALL', label: 'Tất cả chi nhánh' },
                  ...(Array.isArray(stats?.branches)
                    ? stats.branches.map((b: any) => ({
                        value: b.id,
                        label: `${b.name} (${b.code})`,
                      }))
                    : []),
                ]}
                onChange={(val) => setSelectedBranch(String(val || 'ALL'))}
                placeholder="Tất cả chi nhánh"
              />
            </div>

            <button
              type="button"
              onClick={handleExportExcel}
              disabled={exporting || loading}
              className="col-span-2 sm:col-span-1 w-full sm:w-auto h-9 bg-[#8BC34A] hover:bg-[#7CB342] text-[#0F1F0E] border border-[#7CB342] font-semibold px-3.5 rounded-md text-xs shadow-2xs flex items-center justify-center gap-2 transition cursor-pointer disabled:opacity-50 whitespace-nowrap"
            >
              <Download className="w-4 h-4 shrink-0" />
              <span>
                {exporting ? 'Đang xuất Excel...' : `Xuất Excel ${periodStr}`}
              </span>
            </button>
          </div>
        </div>
      </div>

      {/* 2. PRIMARY EXECUTIVE KPI CARDS */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {/* KPI 1: Đang làm việc */}
        <button
          type="button"
          onClick={() => jumpToSheet('WORKING')}
          className={`text-left p-3.5 rounded-xl border transition shadow-2xs cursor-pointer ${
            activeSheet === 'WORKING'
              ? 'border-[#8BC34A] ring-2 ring-[#8BC34A]/30 bg-[#F1F8E9]/50'
              : 'bg-white border-[#E2E8F0] hover:border-[#CBD5E1]'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-[#64748B] uppercase tracking-wider">
              Đang làm việc
            </span>
            <div className="p-1.5 rounded-lg bg-[#F1F8E9] text-[#2E7D32] border border-[#C5E1A5]">
              <Users className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl font-extrabold text-[#0F172A] font-mono tabular-nums mt-1.5">
            {loading ? '...' : summary.workingCount.toLocaleString('vi-VN')}
          </div>
          <div className="text-[11px] text-[#475569] mt-1 font-medium truncate">
            VP: <strong>{summary.officeCount}</strong> · Lái xe: <strong>{summary.driverCount}</strong>
          </div>
        </button>

        {/* KPI 2: Tuyển mới (Vào) */}
        <button
          type="button"
          onClick={() => jumpToSheet('NEW_HIRES')}
          className={`text-left p-3.5 rounded-xl border transition shadow-2xs cursor-pointer ${
            activeSheet === 'NEW_HIRES'
              ? 'border-[#8BC34A] ring-2 ring-[#8BC34A]/30 bg-[#F1F8E9]/50'
              : 'bg-white border-[#E2E8F0] hover:border-[#CBD5E1]'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-[#64748B] uppercase tracking-wider">
              Nhân sự vào ({periodStr})
            </span>
            <div className="p-1.5 rounded-lg bg-[#F1F8E9] text-[#2E7D32] border border-[#C5E1A5]">
              <UserPlus className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl font-extrabold text-[#2E7D32] font-mono tabular-nums mt-1.5">
            {loading ? '...' : `+${summary.newHiresCount}`}
          </div>
          <div className="text-[11px] text-[#64748B] mt-1 truncate">
            Tiếp nhận mới trong kỳ
          </div>
        </button>

        {/* KPI 3: Nghỉ việc (Ra) */}
        <button
          type="button"
          onClick={() => jumpToSheet('RESIGNED')}
          className={`text-left p-3.5 rounded-xl border transition shadow-2xs cursor-pointer ${
            activeSheet === 'RESIGNED'
              ? 'border-[#DC2626] ring-2 ring-[#DC2626]/20 bg-[#FEE2E2]/30'
              : 'bg-white border-[#E2E8F0] hover:border-[#CBD5E1]'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-[#64748B] uppercase tracking-wider">
              Nhân sự ra ({periodStr})
            </span>
            <div className="p-1.5 rounded-lg bg-[#FEE2E2] text-[#B91C1C] border border-[#FECACA]">
              <UserMinus className="w-4 h-4" />
            </div>
          </div>
          <div className="flex items-baseline gap-2 mt-1.5">
            <span className="text-2xl font-extrabold text-[#B91C1C] font-mono tabular-nums">
              {loading ? '...' : `-${summary.resignedCount}`}
            </span>
            {!loading && (
              <span
                className={`text-[11px] font-mono font-bold px-1.5 py-0.5 rounded ${
                  summary.netChangeCount >= 0
                    ? 'bg-[#F1F8E9] text-[#2E7D32]'
                    : 'bg-[#FEE2E2] text-[#B91C1C]'
                }`}
              >
                Ròng: {summary.netChangeCount >= 0 ? `+${summary.netChangeCount}` : summary.netChangeCount}
              </span>
            )}
          </div>
          <div className="text-[11px] text-[#64748B] mt-1 truncate">
            Nghỉ việc / Sa thải trong kỳ
          </div>
        </button>

        {/* KPI 4: Hợp đồng sắp hết hạn */}
        {!stats?.isDirector && (
          <button
            type="button"
            onClick={() => jumpToSheet('CONTRACT_EXPIRING')}
            className={`text-left p-3.5 rounded-xl border transition shadow-2xs cursor-pointer ${
              activeSheet === 'CONTRACT_EXPIRING'
                ? 'border-amber-500 ring-2 ring-amber-500/25 bg-amber-50/50'
                : 'bg-white border-[#E2E8F0] hover:border-[#CBD5E1]'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-[#64748B] uppercase tracking-wider">
                HĐ sắp hết hạn
              </span>
              <div className="p-1.5 rounded-lg bg-amber-50 text-amber-700 border border-amber-200">
                <FileWarning className="w-4 h-4" />
              </div>
            </div>
            <div className="text-2xl font-extrabold text-amber-700 font-mono tabular-nums mt-1.5">
              {loading ? '...' : summary.contractExpiringCount}
            </div>
            <div className="text-[11px] text-[#64748B] mt-1 truncate">
              Đáo hạn trong {periodStr}
            </div>
          </button>
        )}

        {/* KPI 5: Tài xế sắp phát đồng phục mới (Chu kỳ 1 năm) */}
        <button
          type="button"
          onClick={() => {
            setUniformSubMode('IN_MONTH');
            jumpToSheet('UNIFORM_DUE');
          }}
          className={`text-left p-3.5 rounded-xl border transition shadow-2xs cursor-pointer ${
            activeSheet === 'UNIFORM_DUE'
              ? 'border-sky-500 ring-2 ring-sky-500/25 bg-sky-50/50'
              : 'bg-white border-[#E2E8F0] hover:border-[#CBD5E1]'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-[#64748B] uppercase tracking-wider">
              Cấp mới đồng phục
            </span>
            <div className="p-1.5 rounded-lg bg-sky-50 text-sky-700 border border-sky-200">
              <Shirt className="w-4 h-4" />
            </div>
          </div>
          <div className="flex items-baseline gap-2 mt-1.5">
            <span className="text-2xl font-extrabold text-sky-700 font-mono tabular-nums">
              {loading ? '...' : summary.uniformDueCount}
            </span>
            {!loading && summary.uniformOverdueCount > 0 && (
              <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200">
                +{summary.uniformOverdueCount} quá kỳ
              </span>
            )}
          </div>
          <div className="text-[11px] text-[#64748B] mt-1 truncate">
            Tài xế đủ 1 năm nhận mới ({periodStr})
          </div>
        </button>

        {/* KPI 6: GPLX hết hạn & BHXH */}
        <button
          type="button"
          onClick={() => jumpToSheet('DL_EXPIRING')}
          className={`text-left p-3.5 rounded-xl border transition shadow-2xs cursor-pointer ${
            activeSheet === 'DL_EXPIRING'
              ? 'border-[#DC2626] ring-2 ring-[#DC2626]/20 bg-[#FEE2E2]/30'
              : 'bg-white border-[#E2E8F0] hover:border-[#CBD5E1]'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-[#64748B] uppercase tracking-wider">
              GPLX &amp; BHXH
            </span>
            <div className="p-1.5 rounded-lg bg-[#FEE2E2] text-[#B91C1C] border border-[#FECACA]">
              <IdCard className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl font-extrabold text-[#0F172A] font-mono tabular-nums mt-1.5">
            {loading ? '...' : summary.dlExpiringCount}{' '}
            <span className="text-xs font-semibold text-[#64748B]">GPLX</span>
          </div>
          <div className="text-[11px] text-[#475569] mt-1 truncate">
            BHXH: <span className="text-[#2E7D32] font-bold">+{summary.bhxhJoinedCount}</span> /{' '}
            <span className="text-[#B91C1C] font-bold">-{summary.bhxhStoppedCount}</span>
          </div>
        </button>
      </div>

      {/* 3. THREE-COLUMN VISUAL ANALYTICS GRID */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        {/* PANEL A (4 cols): BIẾN ĐỘNG RA / VÀO 6 THÁNG & CƠ CẤU PHƯƠNG TIỆN LÁI XE */}
        <div className="xl:col-span-4 bg-white rounded-xl border border-[#E2E8F0] p-4 shadow-2xs flex flex-col justify-between space-y-4">
          <div>
            <div className="flex items-center justify-between pb-2.5 border-b border-[#F1F5F9]">
              <div className="flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-[#2E7D32]" />
                <h2 className="text-sm font-bold text-[#0F172A]">
                  Nhân sự Ra / Vào (6 tháng gần nhất)
                </h2>
              </div>
              <div className="flex items-center gap-2.5 text-[11px] font-semibold">
                <span className="inline-flex items-center gap-1 text-[#2E7D32]">
                  <span className="w-2.5 h-2.5 rounded-xs bg-[#8BC34A]" /> Vào
                </span>
                <span className="inline-flex items-center gap-1 text-[#B91C1C]">
                  <span className="w-2.5 h-2.5 rounded-xs bg-[#EF4444]" /> Ra
                </span>
              </div>
            </div>

            {/* 6-Month Dual Bar Chart */}
            <div className="pt-4 pb-1 grid grid-cols-6 gap-2 items-end h-44">
              {monthlyTrend.map((t) => {
                const inPct = Math.max(t.newHires > 0 ? 10 : 3, Math.round((t.newHires / maxTrendVal) * 100));
                const outPct = Math.max(t.resigned > 0 ? 10 : 3, Math.round((t.resigned / maxTrendVal) * 100));
                const isSelectedM = t.month === selectedMonth && t.year === selectedYear;
                return (
                  <button
                    key={t.prefix}
                    type="button"
                    onClick={() => {
                      setSelectedMonth(t.month);
                      setSelectedYear(t.year);
                    }}
                    title={`${t.label}: +${t.newHires} vào làm / -${t.resigned} nghỉ việc (Bấm để xem tháng này)`}
                    className={`h-full flex flex-col justify-end items-center rounded-lg px-1 py-1.5 transition cursor-pointer ${
                      isSelectedM ? 'bg-[#F1F8E9] ring-1 ring-[#8BC34A]' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="w-full flex-1 flex items-end justify-center gap-1">
                      <div className="flex flex-col items-center justify-end h-full w-3.5">
                        <span className="text-[10px] font-mono font-bold text-[#2E7D32] mb-0.5">
                          {t.newHires > 0 ? t.newHires : ''}
                        </span>
                        <div
                          style={{ height: `${inPct}%` }}
                          className="w-full rounded-t bg-[#8BC34A] transition-all"
                        />
                      </div>
                      <div className="flex flex-col items-center justify-end h-full w-3.5">
                        <span className="text-[10px] font-mono font-bold text-[#B91C1C] mb-0.5">
                          {t.resigned > 0 ? t.resigned : ''}
                        </span>
                        <div
                          style={{ height: `${outPct}%` }}
                          className="w-full rounded-t bg-[#EF4444]/85 transition-all"
                        />
                      </div>
                    </div>
                    <div
                      className={`mt-1.5 text-[10px] font-mono ${
                        isSelectedM ? 'font-extrabold text-[#1B5E20]' : 'font-semibold text-[#64748B]'
                      }`}
                    >
                      {t.label}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Driver Vehicle Breakdown */}
          <div className="pt-3 border-t border-[#F1F5F9] space-y-2">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5 text-xs font-bold text-[#0F172A]">
                <Car className="w-3.5 h-3.5 text-[#2E7D32]" />
                <span>Cơ cấu Lái xe theo Hình thức xe ({workforceBreakdowns.driverCount})</span>
              </div>
              <span className="text-[10px] text-[#64748B]">Bấm để lọc</span>
            </div>

            <div className="space-y-1.5">
              {(workforceBreakdowns.byVehicleCategory || []).map((v: any) => {
                let barColor = 'bg-slate-400';
                if (v.name === 'Xe Công ty') barColor = 'bg-[#689F38]';
                else if (v.name === 'Xe thương quyền trả góp') barColor = 'bg-amber-500';
                else if (v.name === 'Xe thương quyền hợp tác') barColor = 'bg-sky-500';
                else if (v.name === 'Xe Platform') barColor = 'bg-indigo-500';

                const isSelectedVeh =
                  activeSheet === 'WORKING' &&
                  exactFilter?.field === 'VEHICLE' &&
                  exactFilter?.value === v.name;

                return (
                  <button
                    key={v.name}
                    type="button"
                    onClick={() =>
                      jumpToSheet(
                        'WORKING',
                        isSelectedVeh
                          ? null
                          : { field: 'VEHICLE', value: v.name, label: `Hình thức xe: ${v.name}` }
                      )
                    }
                    className={`w-full text-left group rounded-md px-1.5 py-1 transition cursor-pointer ${
                      isSelectedVeh ? 'bg-[#F1F8E9] ring-1 ring-[#8BC34A]' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-[#1F2937] group-hover:text-[#2E7D32]">
                        {v.name}
                      </span>
                      <span className="font-mono font-bold text-[#0F172A]">
                        {v.count.toLocaleString('vi-VN')}{' '}
                        <span className="text-[10px] font-normal text-[#64748B]">({v.pct}%)</span>
                      </span>
                    </div>
                    <div className="mt-1 h-1.5 w-full bg-[#F1F5F9] rounded-full overflow-hidden">
                      <div
                        className={`h-full rounded-full ${barColor}`}
                        style={{ width: `${Math.max(v.count > 0 ? 3 : 0, v.pct)}%` }}
                      />
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* PANEL B (4 cols): SỐ LƯỢNG NHÂN VIÊN THEO VỊ TRÍ CÔNG VIỆC / PHÒNG BAN / KHỐI */}
        <div className="xl:col-span-4 bg-white rounded-xl border border-[#E2E8F0] p-4 shadow-2xs flex flex-col">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-[#F1F5F9]">
            <div className="flex items-center gap-2">
              <Briefcase className="w-4 h-4 text-[#2E7D32]" />
              <h2 className="text-sm font-bold text-[#0F172A]">
                Nhân sự theo Vị trí ({activeOrgItems.length})
              </h2>
            </div>

            <div className="flex items-center gap-1 bg-[#F8FAFC] border border-[#E2E8F0] rounded-md p-0.5">
              {[
                { key: 'JOB', label: 'Vị trí CV' },
                { key: 'DEPT', label: 'Phòng ban' },
                { key: 'SUBGROUP', label: 'Khối NS' },
              ].map((t) => (
                <button
                  key={t.key}
                  type="button"
                  onClick={() => setOrgBreakdownTab(t.key as any)}
                  className={`px-2 py-0.5 rounded text-[11px] font-semibold transition cursor-pointer ${
                    orgBreakdownTab === t.key
                      ? 'bg-[#8BC34A] text-[#0F1F0E]'
                      : 'text-[#475569] hover:bg-white'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          <div className="text-[11px] text-[#64748B] pt-2 pb-1 flex items-center justify-between">
            <span>Bấm vào bất kỳ vị trí / phòng ban nào để xem danh sách nhân sự</span>
            <span className="font-mono">Tổng: {summary.workingCount.toLocaleString('vi-VN')}</span>
          </div>

          <div className="mt-1 max-h-[340px] overflow-y-auto pr-1 space-y-1.5">
            {activeOrgItems.length === 0 ? (
              <div className="py-10 text-center text-xs text-[#94A3B8]">Chưa có dữ liệu nhân sự</div>
            ) : (
              activeOrgItems.map((item, idx) => {
                const barWidth = Math.max(4, Math.round((item.count / maxOrgCount) * 100));
                const fieldPrefix =
                  orgBreakdownTab === 'JOB'
                    ? 'Vị trí CV'
                    : orgBreakdownTab === 'DEPT'
                    ? 'Phòng ban'
                    : 'Khối NS';
                const isSelectedOrg =
                  activeSheet === 'WORKING' &&
                  exactFilter?.field === orgBreakdownTab &&
                  exactFilter?.value === item.name;
                return (
                  <button
                    key={item.name}
                    type="button"
                    onClick={() =>
                      jumpToSheet(
                        'WORKING',
                        isSelectedOrg
                          ? null
                          : {
                              field: orgBreakdownTab,
                              value: item.name,
                              label: `${fieldPrefix}: ${item.name}`,
                            }
                      )
                    }
                    className={`w-full text-left px-2 py-1.5 rounded-lg border transition cursor-pointer group ${
                      isSelectedOrg
                        ? 'border-[#8BC34A] bg-[#F1F8E9]'
                        : 'border-transparent hover:border-[#C5E1A5] hover:bg-[#F1F8E9]/40'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="w-5 text-[10px] font-mono font-bold text-[#64748B] shrink-0">
                          {idx + 1}.
                        </span>
                        <span className="font-semibold text-[#0F172A] group-hover:text-[#2E7D32] truncate">
                          {item.name}
                        </span>
                      </div>
                      <div className="font-mono font-bold text-[#0F172A] shrink-0">
                        {item.count.toLocaleString('vi-VN')}{' '}
                        <span className="text-[10px] font-normal text-[#64748B]">({item.pct}%)</span>
                      </div>
                    </div>
                    <div className="mt-1 ml-7 h-1.5 bg-[#F1F5F9] rounded-full overflow-hidden">
                      <div
                        className="h-full rounded-full bg-[#8BC34A] group-hover:bg-[#2E7D32] transition-all"
                        style={{ width: `${barWidth}%` }}
                      />
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* PANEL C (4 cols): SỐ LƯỢNG ĐỒNG PHỤC THEO SIZE & DỰ TRÙ CẤP MỚI */}
        <div className="xl:col-span-4 bg-white rounded-xl border border-[#E2E8F0] p-4 shadow-2xs flex flex-col space-y-3">
          <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-[#F1F5F9]">
            <div className="flex items-center gap-2">
              <Shirt className="w-4 h-4 text-[#2E7D32]" />
              <h2 className="text-sm font-bold text-[#0F172A]">
                Tồn kho Đồng phục theo Size
              </h2>
            </div>

            <div className="flex items-center gap-2">
              <span className="px-2 py-0.5 rounded-full bg-[#F1F8E9] text-[#2E7D32] border border-[#C5E1A5] text-[11px] font-mono font-bold">
                Tồn: {summary.totalUniformStock.toLocaleString('vi-VN')}
              </span>
              <Link
                href="/uniforms"
                className="inline-flex items-center gap-0.5 text-[11px] font-bold text-sky-700 hover:underline"
              >
                Kho <ArrowUpRight className="w-3 h-3" />
              </Link>
            </div>
          </div>

          {/* Dự trù nhu cầu phát mới theo Size trong tháng */}
          <div className="rounded-lg border border-sky-200 bg-sky-50/60 p-2.5 space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold text-sky-900">
                Dự trù phát mới {periodStr} ({summary.uniformDueCount} tài xế đủ 1 năm):
              </span>
              {summary.uniformDueCount > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setUniformSubMode('IN_MONTH');
                    jumpToSheet('UNIFORM_DUE');
                  }}
                  className="text-[11px] font-bold text-sky-700 hover:underline cursor-pointer"
                >
                  Xem DS →
                </button>
              )}
            </div>
            {uniformDemandBySize.length === 0 ? (
              <div className="text-[11px] text-slate-500">
                Không có tài xế nào đến hạn cấp mới đồng phục trong {periodStr}.
              </div>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {uniformDemandBySize.map((d: any) => {
                  const isSelectedSize =
                    activeSheet === 'UNIFORM_DUE' &&
                    exactFilter?.field === 'UNIFORM_SIZE' &&
                    exactFilter?.value === d.size;
                  return (
                    <button
                      key={d.size}
                      type="button"
                      onClick={() => {
                        setUniformSubMode('IN_MONTH');
                        jumpToSheet(
                          'UNIFORM_DUE',
                          isSelectedSize
                            ? null
                            : {
                                field: 'UNIFORM_SIZE',
                                value: d.size,
                                label: `Size đồng phục: ${d.size}`,
                              }
                        );
                      }}
                      className={`px-2 py-0.5 rounded border text-[11px] font-mono font-bold cursor-pointer ${
                        isSelectedSize
                          ? 'bg-sky-600 border-sky-700 text-white'
                          : 'bg-white border-sky-300 text-sky-900 hover:bg-sky-100'
                      }`}
                    >
                      Size {d.size}: {d.count} TX
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Danh sách từng mặt hàng & tồn kho theo từng Size */}
          <div className="flex items-center justify-between text-[11px] text-[#64748B]">
            <span>Chi tiết tồn kho hiện tại theo từng mặt hàng &amp; kích cỡ</span>
            {uniformStockByItem.length > visibleUniformItems.length || showZeroStockItems ? (
              <button
                type="button"
                onClick={() => setShowZeroStockItems((prev) => !prev)}
                className="font-semibold text-[#2E7D32] hover:underline cursor-pointer"
              >
                {showZeroStockItems ? 'Ẩn loại tồn = 0' : 'Hiện cả loại tồn = 0'}
              </button>
            ) : null}
          </div>

          <div className="max-h-[265px] overflow-y-auto pr-1 space-y-2.5">
            {visibleUniformItems.length === 0 ? (
              <div className="py-8 text-center text-xs text-[#94A3B8]">
                Chưa khai báo mặt hàng đồng phục trong kho
              </div>
            ) : (
              visibleUniformItems.map((item: any) => (
                <div
                  key={item.itemName}
                  className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-2.5 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[#0F172A]">{item.itemName}</span>
                    <span className="text-[11px] font-mono font-bold text-[#2E7D32]">
                      Tổng: {item.totalStock.toLocaleString('vi-VN')} {item.unit}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {item.sizes.map((s: any) => (
                      <div
                        key={s.size}
                        className={`px-2 py-1 rounded-md border text-[11px] font-mono flex items-center gap-1 ${
                          s.stock <= 0
                            ? 'bg-white border-slate-200 text-slate-400'
                            : s.isLow
                            ? 'bg-amber-50 border-amber-300 text-amber-900 font-bold'
                            : 'bg-white border-[#C5E1A5] text-[#1B5E20] font-bold'
                        }`}
                      >
                        <span className="text-[#475569] font-sans font-semibold">{s.size}:</span>
                        <span>{s.stock.toLocaleString('vi-VN')}</span>
                      </div>
                    ))}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* 4. DETAILED INTERACTIVE TABLE SECTION */}
      <div
        ref={detailTableRef}
        className="bg-white rounded-xl border border-[#E2E8F0] shadow-2xs overflow-hidden"
      >
        {/* Sheet Tabs Bar */}
        <div className="px-4 pt-3 pb-2.5 border-b border-[#E2E8F0] bg-[#F8FAFC] space-y-3">
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            {sheetTabs.map((tab) => {
              const Icon = tab.icon;
              const isSelected = activeSheet === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => {
                    setActiveSheet(tab.key);
                    setExactFilter(null);
                  }}
                  className={`px-3 py-1.5 rounded-lg border text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap transition cursor-pointer ${
                    isSelected
                      ? 'bg-[#8BC34A] border-[#7CB342] text-[#0F1F0E] shadow-2xs'
                      : 'bg-white border-[#E2E8F0] text-[#475569] hover:bg-slate-100'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span>{tab.title}</span>
                  <span
                    className={`px-1.5 py-0.2 rounded-full text-[11px] font-mono border ${
                      isSelected ? 'bg-white/90 text-[#0F172A] border-transparent' : tab.badgeCls
                    }`}
                  >
                    {loading ? '...' : tab.count}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-2 text-sm font-bold text-[#0F172A]">
                <FileSpreadsheet className="w-4 h-4 text-[#2E7D32]" />
                <span>{sheetTabs.find((s) => s.key === activeSheet)?.title || 'Danh sách'}</span>
                <span className="text-xs font-mono font-normal text-[#64748B]">
                  ({currentList.length} dòng)
                </span>
              </div>

              {activeSheet === 'UNIFORM_DUE' && (
                <div className="flex items-center gap-1 bg-white border border-[#CBD5E1] rounded-md p-0.5 ml-1">
                  <button
                    type="button"
                    onClick={() => setUniformSubMode('IN_MONTH')}
                    className={`px-2.5 py-1 rounded text-[11px] font-bold transition cursor-pointer ${
                      uniformSubMode === 'IN_MONTH'
                        ? 'bg-sky-600 text-white'
                        : 'text-[#475569] hover:bg-slate-100'
                    }`}
                  >
                    Đến hạn trong {periodStr} ({summary.uniformDueCount})
                  </button>
                  <button
                    type="button"
                    onClick={() => setUniformSubMode('OVERDUE')}
                    className={`px-2.5 py-1 rounded text-[11px] font-bold transition cursor-pointer ${
                      uniformSubMode === 'OVERDUE'
                        ? 'bg-amber-600 text-white'
                        : 'text-[#475569] hover:bg-slate-100'
                    }`}
                  >
                    Đã quá hạn từ kỳ trước ({summary.uniformOverdueCount})
                  </button>
                </div>
              )}

              {exactFilter && (
                <button
                  type="button"
                  onClick={() => setExactFilter(null)}
                  className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#F1F8E9] border border-[#8BC34A] text-[11px] font-bold text-[#1B5E20] cursor-pointer"
                >
                  <span>Đang lọc {exactFilter.label}</span>
                  <X className="w-3 h-3" />
                </button>
              )}

              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#F1F8E9] border border-[#8BC34A] text-[11px] font-semibold text-[#1B5E20] cursor-pointer"
                >
                  <span>Tìm kiếm: &ldquo;{searchQuery}&rdquo;</span>
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>

            <div className="flex items-center gap-2">
              <SearchBar
                value={searchQuery}
                onSearch={setSearchQuery}
                size="sm"
                placeholder="Tìm mã NV, họ tên, vị trí, loại xe, size..."
                className="w-full sm:w-80"
              />
            </div>
          </div>
        </div>

        {/* Table Content */}
        {loading ? (
          <div className="p-12 text-center text-[#64748B] text-sm animate-pulse">
            Đang tổng hợp dữ liệu Tháng {String(selectedMonth).padStart(2, '0')}/{selectedYear}...
          </div>
        ) : currentList.length === 0 ? (
          <div className="p-12 text-center text-[#64748B] text-xs space-y-1">
            <FileSpreadsheet className="w-8 h-8 text-[#CBD5E1] mx-auto mb-2" />
            <div className="font-semibold text-[#1F2937] text-sm">
              Không có dữ liệu trong mục &ldquo;{sheetTabs.find((s) => s.key === activeSheet)?.title}&rdquo; của{' '}
              {periodStr}
            </div>
            <div>Bạn có thể chọn Tháng / Năm khác hoặc nhấn Xuất Excel để tải báo cáo đầy đủ.</div>
          </div>
        ) : (
          <div className="overflow-x-auto">
            {activeSheet === 'WORKING' && (
              <table className="w-full min-w-[1220px] text-left text-xs text-[#1F2937]">
                <thead className="bg-[#F8FAFC] text-[11px] font-bold text-[#475569] uppercase tracking-wider border-b border-[#E2E8F0]">
                  <tr>
                    <th className="px-4 py-3 whitespace-nowrap">STT</th>
                    <SortableTh label="Mã NV" sortKey="employeeCode" sort={sort} onSort={handleSort} />
                    <SortableTh label="Họ và tên" sortKey="fullName" sort={sort} onSort={handleSort} />
                    <SortableTh label="Giới tính" sortKey="gender" sort={sort} onSort={handleSort} />
                    <SortableTh label="Ngày sinh" sortKey="dob" sort={sort} onSort={handleSort} />
                    <SortableTh label="SĐT" sortKey="phone" sort={sort} onSort={handleSort} />
                    <SortableTh label="Chi nhánh" sortKey="branchName" sort={sort} onSort={handleSort} />
                    <SortableTh label="Phòng ban" sortKey="departmentName" sort={sort} onSort={handleSort} />
                    <SortableTh label="Chức vụ" sortKey="positionName" sort={sort} onSort={handleSort} />
                    <SortableTh label="Vị trí công việc" sortKey="jobTitleName" sort={sort} onSort={handleSort} />
                    <SortableTh label="Hình thức xe" sortKey="vehicleCategory" sort={sort} onSort={handleSort} />
                    <SortableTh label="Ngày vào làm" sortKey="joinDate" sort={sort} onSort={handleSort} />
                    <SortableTh label="Trạng thái" sortKey="status" sort={sort} onSort={handleSort} />
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5F9]">
                  {paginatedList.map((e, idx) => (
                    <tr
                      key={e.id}
                      onDoubleClick={() => handleRowDoubleClick(e)}
                      className="hover:bg-[#F1F8E9]/60 transition-colors cursor-pointer select-none"
                    >
                      <td className="px-4 py-3 font-mono text-[#64748B] whitespace-nowrap">{startRowIndex + idx + 1}</td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span className="nt-plate-badge">{e.employeeCode}</span>
                      </td>
                      <td className="px-4 py-3 font-semibold text-[#0F172A] whitespace-nowrap min-w-[160px]">{e.fullName}</td>
                      <td className="px-4 py-3 whitespace-nowrap">{e.gender || '—'}</td>
                      <td className="px-4 py-3 font-mono whitespace-nowrap">{formatVNDate(e.dob)}</td>
                      <td className="px-4 py-3 font-mono whitespace-nowrap">{e.phone || '—'}</td>
                      <td className="px-4 py-3 whitespace-nowrap">{e.branchName || '—'}</td>
                      <td className="px-4 py-3 whitespace-nowrap">{e.departmentName || '—'}</td>
                      <td className="px-4 py-3 whitespace-nowrap">{e.positionName || '—'}</td>
                      <td className="px-4 py-3 whitespace-nowrap font-medium text-[#0369A1]">{e.jobTitleName || '—'}</td>
                      <td className="px-4 py-3 whitespace-nowrap">{renderVehicleBadge(e.vehicleCategory, e.licensePlate)}</td>
                      <td className="px-4 py-3 font-mono font-semibold text-[#0F172A] whitespace-nowrap">{formatVNDate(e.joinDate)}</td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span className="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-[#F1F8E9] text-[#2E7D32] border border-[#C5E1A5]">
                          {e.statusLabel}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            {activeSheet === 'NEW_HIRES' && (
              <table className="w-full min-w-[1220px] text-left text-xs text-[#1F2937]">
                <thead className="bg-[#F8FAFC] text-[11px] font-bold text-[#475569] uppercase tracking-wider border-b border-[#E2E8F0]">
                  <tr>
                    <th className="px-4 py-3 whitespace-nowrap">STT</th>
                    <SortableTh label="Mã NV" sortKey="employeeCode" sort={sort} onSort={handleSort} />
                    <SortableTh label="Họ và tên" sortKey="fullName" sort={sort} onSort={handleSort} />
                    <SortableTh label="Giới tính" sortKey="gender" sort={sort} onSort={handleSort} />
                    <SortableTh label="Ngày sinh" sortKey="dob" sort={sort} onSort={handleSort} />
                    <SortableTh label="Số CCCD" sortKey="cccdNumber" sort={sort} onSort={handleSort} />
                    <SortableTh label="SĐT" sortKey="phone" sort={sort} onSort={handleSort} />
                    <SortableTh label="Chi nhánh" sortKey="branchName" sort={sort} onSort={handleSort} />
                    <SortableTh label="Phòng ban" sortKey="departmentName" sort={sort} onSort={handleSort} />
                    <SortableTh label="Chức vụ" sortKey="positionName" sort={sort} onSort={handleSort} />
                    <SortableTh label="Vị trí công việc" sortKey="jobTitleName" sort={sort} onSort={handleSort} />
                    <SortableTh label="Hình thức xe" sortKey="vehicleCategory" sort={sort} onSort={handleSort} />
                    <SortableTh label="Ngày vào làm" sortKey="joinDate" sort={sort} onSort={handleSort} />
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5F9]">
                  {paginatedList.map((e, idx) => (
                    <tr
                      key={e.id}
                      onDoubleClick={() => handleRowDoubleClick(e)}
                      className="hover:bg-[#F1F8E9]/60 transition-colors cursor-pointer select-none"
                    >
                      <td className="px-4 py-3 font-mono text-[#64748B] whitespace-nowrap">{startRowIndex + idx + 1}</td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span className="nt-plate-badge">{e.employeeCode}</span>
                      </td>
                      <td className="px-4 py-3 font-semibold text-[#0F172A] whitespace-nowrap min-w-[160px]">{e.fullName}</td>
                      <td className="px-4 py-3 whitespace-nowrap">{e.gender || '—'}</td>
                      <td className="px-4 py-3 font-mono whitespace-nowrap">{formatVNDate(e.dob)}</td>
                      <td className="px-4 py-3 font-mono whitespace-nowrap">{e.cccdNumber || '—'}</td>
                      <td className="px-4 py-3 font-mono whitespace-nowrap">{e.phone || '—'}</td>
                      <td className="px-4 py-3 whitespace-nowrap">{e.branchName || '—'}</td>
                      <td className="px-4 py-3 whitespace-nowrap">{e.departmentName || '—'}</td>
                      <td className="px-4 py-3 whitespace-nowrap">{e.positionName || '—'}</td>
                      <td className="px-4 py-3 whitespace-nowrap font-medium text-[#0369A1]">{e.jobTitleName || '—'}</td>
                      <td className="px-4 py-3 whitespace-nowrap">{renderVehicleBadge(e.vehicleCategory, e.licensePlate)}</td>
                      <td className="px-4 py-3 font-mono font-bold text-[#2E7D32] whitespace-nowrap">{formatVNDate(e.joinDate)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            {activeSheet === 'RESIGNED' && (
              <table className="w-full min-w-[1240px] text-left text-xs text-[#1F2937]">
                <thead className="bg-[#F8FAFC] text-[11px] font-bold text-[#475569] uppercase tracking-wider border-b border-[#E2E8F0]">
                  <tr>
                    <th className="px-4 py-3 whitespace-nowrap">STT</th>
                    <SortableTh label="Mã NV" sortKey="employeeCode" sort={sort} onSort={handleSort} />
                    <SortableTh label="Họ và tên" sortKey="fullName" sort={sort} onSort={handleSort} />
                    <SortableTh label="SĐT" sortKey="phone" sort={sort} onSort={handleSort} />
                    <SortableTh label="Chi nhánh" sortKey="branchName" sort={sort} onSort={handleSort} />
                    <SortableTh label="Phòng ban" sortKey="departmentName" sort={sort} onSort={handleSort} />
                    <SortableTh label="Chức vụ" sortKey="positionName" sort={sort} onSort={handleSort} />
                    <SortableTh label="Vị trí công việc" sortKey="jobTitleName" sort={sort} onSort={handleSort} />
                    <SortableTh label="Hình thức xe" sortKey="vehicleCategory" sort={sort} onSort={handleSort} />
                    <SortableTh label="Ngày vào làm" sortKey="joinDate" sort={sort} onSort={handleSort} />
                    <SortableTh label="Ngày nghỉ việc" sortKey="resignationDate" sort={sort} onSort={handleSort} />
                    <SortableTh label="Hình thức nghỉ" sortKey="resignationType" sort={sort} onSort={handleSort} />
                    <SortableTh label="Lý do nghỉ việc" sortKey="resignationReason" sort={sort} onSort={handleSort} />
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5F9]">
                  {paginatedList.map((e, idx) => (
                    <tr
                      key={e.id}
                      onDoubleClick={() => handleRowDoubleClick(e)}
                      className="hover:bg-[#F1F8E9]/60 transition-colors cursor-pointer select-none"
                    >
                      <td className="px-4 py-3 font-mono text-[#64748B] whitespace-nowrap">{startRowIndex + idx + 1}</td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span className="nt-plate-badge">{e.employeeCode}</span>
                      </td>
                      <td className="px-4 py-3 font-semibold text-[#0F172A] whitespace-nowrap min-w-[160px]">{e.fullName}</td>
                      <td className="px-4 py-3 font-mono whitespace-nowrap">{e.phone || '—'}</td>
                      <td className="px-4 py-3 whitespace-nowrap">{e.branchName || '—'}</td>
                      <td className="px-4 py-3 whitespace-nowrap">{e.departmentName || '—'}</td>
                      <td className="px-4 py-3 whitespace-nowrap">{e.positionName || '—'}</td>
                      <td className="px-4 py-3 whitespace-nowrap font-medium text-[#0369A1]">{e.jobTitleName || '—'}</td>
                      <td className="px-4 py-3 whitespace-nowrap">{renderVehicleBadge(e.vehicleCategory)}</td>
                      <td className="px-4 py-3 font-mono whitespace-nowrap">{formatVNDate(e.joinDate)}</td>
                      <td className="px-4 py-3 font-mono font-bold text-[#B91C1C] whitespace-nowrap">{formatVNDate(e.resignationDate)}</td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span className="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-[#FEE2E2] text-[#B91C1C] border border-[#FECACA]">
                          {e.resignationType || 'Nghỉ việc'}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-[#475569] whitespace-nowrap">{e.resignationReason || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            {activeSheet === 'UNIFORM_DUE' && (
              <table className="w-full min-w-[1260px] text-left text-xs text-[#1F2937]">
                <thead className="bg-[#F8FAFC] text-[11px] font-bold text-[#475569] uppercase tracking-wider border-b border-[#E2E8F0]">
                  <tr>
                    <th className="px-4 py-3 whitespace-nowrap">STT</th>
                    <SortableTh label="Mã NV" sortKey="employeeCode" sort={sort} onSort={handleSort} />
                    <SortableTh label="Họ và tên" sortKey="fullName" sort={sort} onSort={handleSort} />
                    <SortableTh label="SĐT" sortKey="phone" sort={sort} onSort={handleSort} />
                    <SortableTh label="Chi nhánh" sortKey="branchName" sort={sort} onSort={handleSort} />
                    <SortableTh label="Vị trí công việc" sortKey="jobTitleName" sort={sort} onSort={handleSort} />
                    <SortableTh label="Hình thức xe" sortKey="vehicleCategory" sort={sort} onSort={handleSort} />
                    <SortableTh label="Size áo gần nhất" sortKey="primarySize" sort={sort} onSort={handleSort} align="center" className="px-4 py-3 text-center" />
                    <th className="px-4 py-3 whitespace-nowrap">Đồng phục nhận lần trước</th>
                    <SortableTh label="Ngày nhận gần nhất" sortKey="lastUniformDate" sort={sort} onSort={handleSort} />
                    <SortableTh label="Đến kỳ cấp mới (+1 năm)" sortKey="nextUniformDueDate" sort={sort} onSort={handleSort} />
                    <SortableTh label="Trạng thái kỳ hạn" sortKey="daysRemaining" sort={sort} onSort={handleSort} />
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5F9]">
                  {paginatedList.map((d, idx) => (
                    <tr
                      key={d.id}
                      onDoubleClick={() => handleRowDoubleClick(d)}
                      className="hover:bg-sky-50/50 transition-colors cursor-pointer select-none"
                    >
                      <td className="px-4 py-3 font-mono text-[#64748B] whitespace-nowrap">{startRowIndex + idx + 1}</td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span className="nt-plate-badge">{d.employeeCode}</span>
                      </td>
                      <td className="px-4 py-3 font-semibold text-[#0F172A] whitespace-nowrap min-w-[160px]">{d.fullName}</td>
                      <td className="px-4 py-3 font-mono whitespace-nowrap">{d.phone || '—'}</td>
                      <td className="px-4 py-3 whitespace-nowrap">{d.branchName || '—'}</td>
                      <td className="px-4 py-3 whitespace-nowrap font-medium text-[#0369A1]">{d.jobTitleName || 'Lái xe'}</td>
                      <td className="px-4 py-3 whitespace-nowrap">{renderVehicleBadge(d.vehicleCategory, d.licensePlate)}</td>
                      <td className="px-4 py-3 text-center whitespace-nowrap">
                        <span className="px-2.5 py-0.5 rounded-md bg-sky-50 text-sky-900 border border-sky-200 font-mono font-extrabold text-xs">
                          {d.primarySize}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-[#475569] max-w-[260px] truncate" title={d.lastUniformItems}>
                        {d.lastUniformItems || '—'}
                      </td>
                      <td className="px-4 py-3 font-mono whitespace-nowrap">{d.lastUniformDate}</td>
                      <td className="px-4 py-3 font-mono font-bold text-sky-800 whitespace-nowrap">
                        {d.nextUniformDueDate}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span
                          className={`px-2 py-0.5 rounded-md text-[11px] font-bold border ${
                            d.isExpired
                              ? 'bg-amber-50 text-amber-800 border-amber-200'
                              : 'bg-sky-50 text-sky-800 border-sky-200'
                          }`}
                        >
                          {d.warningLabel}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            {activeSheet === 'BHXH_JOINED' && (
              <table className="w-full min-w-[1200px] text-left text-xs text-[#1F2937]">
                <thead className="bg-[#F8FAFC] text-[11px] font-bold text-[#475569] uppercase tracking-wider border-b border-[#E2E8F0]">
                  <tr>
                    <th className="px-4 py-3 whitespace-nowrap">STT</th>
                    <SortableTh label="Mã NV" sortKey="employeeCode" sort={sort} onSort={handleSort} />
                    <SortableTh label="Họ và tên" sortKey="fullName" sort={sort} onSort={handleSort} />
                    <SortableTh label="Chi nhánh" sortKey="branchName" sort={sort} onSort={handleSort} />
                    <SortableTh label="Phòng ban" sortKey="departmentName" sort={sort} onSort={handleSort} />
                    <SortableTh label="Chức vụ" sortKey="positionName" sort={sort} onSort={handleSort} />
                    <SortableTh label="Vị trí công việc" sortKey="jobTitleName" sort={sort} onSort={handleSort} />
                    <SortableTh label="Hình thức xe" sortKey="vehicleCategory" sort={sort} onSort={handleSort} />
                    <SortableTh label="Mã số BHXH" sortKey="bhxhCode" sort={sort} onSort={handleSort} />
                    <SortableTh label="Ngày tham gia / Báo tăng" sortKey="effectiveDate" sort={sort} onSort={handleSort} />
                    <SortableTh label="Mức lương đóng BHXH" sortKey="appliedSalary" sort={sort} onSort={handleSort} align="right" className="px-4 py-3 text-right" />
                    <th className="px-4 py-3 whitespace-nowrap">Ghi chú</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5F9]">
                  {paginatedList.map((b, idx) => (
                    <tr
                      key={b.id}
                      onDoubleClick={() => handleRowDoubleClick(b)}
                      className="hover:bg-[#F1F8E9]/60 transition-colors cursor-pointer select-none"
                    >
                      <td className="px-4 py-3 font-mono text-[#64748B] whitespace-nowrap">{startRowIndex + idx + 1}</td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span className="nt-plate-badge">{b.employeeCode}</span>
                      </td>
                      <td className="px-4 py-3 font-semibold text-[#0F172A] whitespace-nowrap min-w-[160px]">{b.fullName}</td>
                      <td className="px-4 py-3 whitespace-nowrap">{b.branchName || '—'}</td>
                      <td className="px-4 py-3 whitespace-nowrap">{b.departmentName || '—'}</td>
                      <td className="px-4 py-3 whitespace-nowrap">{b.positionName || '—'}</td>
                      <td className="px-4 py-3 whitespace-nowrap font-medium text-[#0369A1]">{b.jobTitleName || '—'}</td>
                      <td className="px-4 py-3 whitespace-nowrap">{renderVehicleBadge(b.vehicleCategory)}</td>
                      <td className="px-4 py-3 font-mono font-bold text-[#0F172A] whitespace-nowrap">{b.bhxhCode}</td>
                      <td className="px-4 py-3 font-mono font-bold text-[#2E7D32] whitespace-nowrap">{formatVNDate(b.effectiveDate)}</td>
                      <td className="px-4 py-3 text-right font-mono font-semibold text-[#0F172A] whitespace-nowrap">
                        {Number(b.appliedSalary || 0).toLocaleString('vi-VN')} đ
                      </td>
                      <td className="px-4 py-3 text-[#64748B] whitespace-nowrap">{b.notes || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            {activeSheet === 'BHXH_STOPPED' && (
              <table className="w-full min-w-[1220px] text-left text-xs text-[#1F2937]">
                <thead className="bg-[#F8FAFC] text-[11px] font-bold text-[#475569] uppercase tracking-wider border-b border-[#E2E8F0]">
                  <tr>
                    <th className="px-4 py-3 whitespace-nowrap">STT</th>
                    <SortableTh label="Mã NV" sortKey="employeeCode" sort={sort} onSort={handleSort} />
                    <SortableTh label="Họ và tên" sortKey="fullName" sort={sort} onSort={handleSort} />
                    <SortableTh label="Chi nhánh" sortKey="branchName" sort={sort} onSort={handleSort} />
                    <SortableTh label="Phòng ban" sortKey="departmentName" sort={sort} onSort={handleSort} />
                    <SortableTh label="Chức vụ" sortKey="positionName" sort={sort} onSort={handleSort} />
                    <SortableTh label="Vị trí công việc" sortKey="jobTitleName" sort={sort} onSort={handleSort} />
                    <SortableTh label="Hình thức xe" sortKey="vehicleCategory" sort={sort} onSort={handleSort} />
                    <SortableTh label="Mã số BHXH" sortKey="bhxhCode" sort={sort} onSort={handleSort} />
                    <SortableTh label="Hình thức ngưng" sortKey="stopType" sort={sort} onSort={handleSort} />
                    <SortableTh label="Ngày hiệu lực ngưng" sortKey="effectiveDate" sort={sort} onSort={handleSort} />
                    <SortableTh label="Mức lương đóng" sortKey="appliedSalary" sort={sort} onSort={handleSort} align="right" className="px-4 py-3 text-right" />
                    <th className="px-4 py-3 whitespace-nowrap">Ghi chú</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5F9]">
                  {paginatedList.map((b, idx) => (
                    <tr
                      key={b.id}
                      onDoubleClick={() => handleRowDoubleClick(b)}
                      className="hover:bg-[#F1F8E9]/60 transition-colors cursor-pointer select-none"
                    >
                      <td className="px-4 py-3 font-mono text-[#64748B] whitespace-nowrap">{startRowIndex + idx + 1}</td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span className="nt-plate-badge">{b.employeeCode}</span>
                      </td>
                      <td className="px-4 py-3 font-semibold text-[#0F172A] whitespace-nowrap min-w-[160px]">{b.fullName}</td>
                      <td className="px-4 py-3 whitespace-nowrap">{b.branchName || '—'}</td>
                      <td className="px-4 py-3 whitespace-nowrap">{b.departmentName || '—'}</td>
                      <td className="px-4 py-3 whitespace-nowrap">{b.positionName || '—'}</td>
                      <td className="px-4 py-3 whitespace-nowrap font-medium text-[#0369A1]">{b.jobTitleName || '—'}</td>
                      <td className="px-4 py-3 whitespace-nowrap">{renderVehicleBadge(b.vehicleCategory)}</td>
                      <td className="px-4 py-3 font-mono font-bold text-[#0F172A] whitespace-nowrap">{b.bhxhCode}</td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span className="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-[#F8FAFC] text-[#475569] border border-[#CBD5E1]">
                          {b.stopTypeLabel}
                        </span>
                      </td>
                      <td className="px-4 py-3 font-mono font-bold text-[#0F172A] whitespace-nowrap">{formatVNDate(b.effectiveDate)}</td>
                      <td className="px-4 py-3 text-right font-mono font-semibold text-[#0F172A] whitespace-nowrap">
                        {Number(b.appliedSalary || 0).toLocaleString('vi-VN')} đ
                      </td>
                      <td className="px-4 py-3 text-[#64748B] whitespace-nowrap">{b.notes || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            {activeSheet === 'DL_EXPIRING' && (
              <table className="w-full min-w-[1220px] text-left text-xs text-[#1F2937]">
                <thead className="bg-[#F8FAFC] text-[11px] font-bold text-[#475569] uppercase tracking-wider border-b border-[#E2E8F0]">
                  <tr>
                    <th className="px-4 py-3 whitespace-nowrap">STT</th>
                    <SortableTh label="Mã NV" sortKey="employeeCode" sort={sort} onSort={handleSort} />
                    <SortableTh label="Họ và tên" sortKey="fullName" sort={sort} onSort={handleSort} />
                    <SortableTh label="SĐT" sortKey="phone" sort={sort} onSort={handleSort} />
                    <SortableTh label="Chi nhánh" sortKey="branchName" sort={sort} onSort={handleSort} />
                    <SortableTh label="Phòng ban" sortKey="departmentName" sort={sort} onSort={handleSort} />
                    <SortableTh label="Chức vụ" sortKey="positionName" sort={sort} onSort={handleSort} />
                    <SortableTh label="Vị trí công việc" sortKey="jobTitleName" sort={sort} onSort={handleSort} />
                    <SortableTh label="Hình thức xe" sortKey="vehicleCategory" sort={sort} onSort={handleSort} />
                    <SortableTh label="Số GPLX" sortKey="driverLicenseNumber" sort={sort} onSort={handleSort} />
                    <SortableTh label="Hạng GPLX" sortKey="driverLicenseClass" sort={sort} onSort={handleSort} align="center" className="px-4 py-3 text-center" />
                    <SortableTh label="Ngày cấp" sortKey="driverLicenseDate" sort={sort} onSort={handleSort} />
                    <SortableTh label="Ngày hết hạn GPLX" sortKey="driverLicenseExpiry" sort={sort} onSort={handleSort} />
                    <SortableTh label="Cảnh báo" sortKey="daysRemaining" sort={sort} onSort={handleSort} />
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5F9]">
                  {paginatedList.map((e, idx) => (
                    <tr
                      key={e.id}
                      onDoubleClick={() => handleRowDoubleClick(e)}
                      className="hover:bg-[#F1F8E9]/60 transition-colors cursor-pointer select-none"
                    >
                      <td className="px-4 py-3 font-mono text-[#64748B] whitespace-nowrap">{startRowIndex + idx + 1}</td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span className="nt-plate-badge">{e.employeeCode}</span>
                      </td>
                      <td className="px-4 py-3 font-semibold text-[#0F172A] whitespace-nowrap min-w-[160px]">{e.fullName}</td>
                      <td className="px-4 py-3 font-mono whitespace-nowrap">{e.phone || '—'}</td>
                      <td className="px-4 py-3 whitespace-nowrap">{e.branchName || '—'}</td>
                      <td className="px-4 py-3 whitespace-nowrap">{e.departmentName || '—'}</td>
                      <td className="px-4 py-3 whitespace-nowrap">{e.positionName || '—'}</td>
                      <td className="px-4 py-3 whitespace-nowrap font-medium text-[#0369A1]">{e.jobTitleName || '—'}</td>
                      <td className="px-4 py-3 whitespace-nowrap">{renderVehicleBadge(e.vehicleCategory)}</td>
                      <td className="px-4 py-3 font-mono font-bold text-[#0F172A] whitespace-nowrap">{e.driverLicenseNumber || '—'}</td>
                      <td className="px-4 py-3 text-center whitespace-nowrap">
                        <span className="px-2 py-0.5 rounded bg-[#F8FAFC] text-[#0F172A] font-bold font-mono text-[11px] border border-[#CBD5E1]">
                          {e.driverLicenseClass || '—'}
                        </span>
                      </td>
                      <td className="px-4 py-3 font-mono whitespace-nowrap">{formatVNDate(e.driverLicenseDate)}</td>
                      <td className="px-4 py-3 font-mono font-bold text-[#B91C1C] whitespace-nowrap">{formatVNDate(e.driverLicenseExpiry)}</td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span className="px-2 py-0.5 rounded-md text-[11px] font-bold border bg-[#FEE2E2] text-[#B91C1C] border-[#FECACA]">
                          {e.warningLabel}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            {activeSheet === 'CONTRACT_EXPIRING' && (
              <table className="w-full min-w-[1260px] text-left text-xs text-[#1F2937]">
                <thead className="bg-[#F8FAFC] text-[11px] font-bold text-[#475569] uppercase tracking-wider border-b border-[#E2E8F0]">
                  <tr>
                    <th className="px-4 py-3 whitespace-nowrap">STT</th>
                    <SortableTh label="Mã NV" sortKey="employeeCode" sort={sort} onSort={handleSort} />
                    <SortableTh label="Họ và tên" sortKey="fullName" sort={sort} onSort={handleSort} />
                    <SortableTh label="SĐT" sortKey="phone" sort={sort} onSort={handleSort} />
                    <SortableTh label="Chi nhánh" sortKey="branchName" sort={sort} onSort={handleSort} />
                    <SortableTh label="Phòng ban" sortKey="departmentName" sort={sort} onSort={handleSort} />
                    <SortableTh label="Chức vụ" sortKey="positionName" sort={sort} onSort={handleSort} />
                    <SortableTh label="Vị trí công việc" sortKey="jobTitleName" sort={sort} onSort={handleSort} />
                    <SortableTh label="Hình thức xe" sortKey="vehicleCategory" sort={sort} onSort={handleSort} />
                    <SortableTh label="Số Hợp đồng" sortKey="contractNumber" sort={sort} onSort={handleSort} />
                    <SortableTh label="Loại Hợp đồng" sortKey="contractTypeName" sort={sort} onSort={handleSort} />
                    <SortableTh label="Ngày bắt đầu" sortKey="startDate" sort={sort} onSort={handleSort} />
                    <SortableTh label="Ngày hết hạn HĐ" sortKey="endDate" sort={sort} onSort={handleSort} />
                    <SortableTh label="Cảnh báo" sortKey="daysRemaining" sort={sort} onSort={handleSort} />
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5F9]">
                  {paginatedList.map((c, idx) => (
                    <tr
                      key={c.id}
                      onDoubleClick={() => handleRowDoubleClick(c)}
                      className="hover:bg-[#F1F8E9]/60 transition-colors cursor-pointer select-none"
                    >
                      <td className="px-4 py-3 font-mono text-[#64748B] whitespace-nowrap">{startRowIndex + idx + 1}</td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span className="nt-plate-badge">{c.employeeCode}</span>
                      </td>
                      <td className="px-4 py-3 font-semibold text-[#0F172A] whitespace-nowrap min-w-[160px]">{c.fullName}</td>
                      <td className="px-4 py-3 font-mono whitespace-nowrap">{c.phone || '—'}</td>
                      <td className="px-4 py-3 whitespace-nowrap">{c.branchName || '—'}</td>
                      <td className="px-4 py-3 whitespace-nowrap">{c.departmentName || '—'}</td>
                      <td className="px-4 py-3 whitespace-nowrap">{c.positionName || '—'}</td>
                      <td className="px-4 py-3 whitespace-nowrap font-medium text-[#0369A1]">{c.jobTitleName || '—'}</td>
                      <td className="px-4 py-3 whitespace-nowrap">{renderVehicleBadge(c.vehicleCategory, c.licensePlate)}</td>
                      <td className="px-4 py-3 font-mono font-bold text-[#0F172A] whitespace-nowrap">{c.contractNumber || '—'}</td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span className="px-2 py-0.5 rounded-md bg-[#F8FAFC] text-[#0F172A] font-semibold text-[11px] border border-[#CBD5E1]">
                          {c.contractTypeName || '—'}
                        </span>
                      </td>
                      <td className="px-4 py-3 font-mono whitespace-nowrap">{formatVNDate(c.startDate)}</td>
                      <td className="px-4 py-3 font-mono font-bold text-[#B91C1C] whitespace-nowrap">{formatVNDate(c.endDate)}</td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span className="px-2 py-0.5 rounded-md text-[11px] font-bold border bg-[#FEE2E2] text-[#B91C1C] border-[#FECACA]">
                          {c.warningLabel}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}
        <TablePagination
          totalItems={currentList.length}
          currentPage={currentPage}
          pageSize={pageSize}
          onPageChange={setCurrentPage}
          onPageSizeChange={(size) => {
            setPageSize(size);
            setCurrentPage(1);
          }}
        />
      </div>
    </div>
  );
}
