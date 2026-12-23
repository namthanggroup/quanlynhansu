'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  UserPlus,
  Users,
  Clock,
  PhoneCall,
  CheckCircle2,
  UserX,
  XCircle,
  TrendingUp,
  Building2,
  Download,
  Upload,
  FileSpreadsheet,
  Megaphone,
  Plus,
  Pencil,
  Trash2,
  RefreshCw,
  BarChart3,
  ChevronDown,
  ChevronUp,
  Copy,
  ArrowUpRight,
  ArrowRight,
  Eye,
  History,
  Loader2,
} from 'lucide-react';
import TablePagination from '@/components/TablePagination';
import { SearchableSelect } from '@/components/ui/SearchableSelect';
import { SearchBar } from '@/components/ui/SearchBar';
import { SortableTh } from '@/components/ui/SortableTh';
import { DateInput } from '@/components/ui/DateInput';
import { ModalShell } from '@/components/ui/ModalShell';
import { Button } from '@/components/ui/Button';
import { AlertBanner } from '@/components/ui/AlertBanner';
import { useConfirm } from '@/components/ui/ConfirmDialog';
import { cachedFetchJson, clearClientCache, peekClientCache } from '@/lib/client-cache';
import { formatVNDate, formatVNDateTime } from '@/lib/date-format';
import { sortRows, toggleSortState, type SortState } from '@/lib/table-sort';

type CandidateStatusCode =
  | 'CANDIDATE_PENDING'
  | 'CANDIDATE_CONTACTED'
  | 'CANDIDATE_SUBMITTED'
  | 'CANDIDATE_INTERVIEW_FAILED'
  | 'CANDIDATE_REJECTED';

const DEFAULT_SOURCE_SUGGESTIONS = [
  'Facebook Tập đoàn Nam Thắng',
  'Facebook Bác tài Xanh Taxi Nam Thắng',
  'Tiktok Taxi điện Nam Thắng',
  'Tiktok Bác tài Xanh Nam Thắng',
  'Fanpage Tuyển dụng Nam Thắng',
  'Zalo',
  'TikTok',
  'Website',
  'Giới thiệu nội bộ',
  'Tuyển trực tiếp',
];

const STATUS_META: Record<
  CandidateStatusCode,
  {
    label: string;
    shortLabel: string;
    desc: string;
    badgeClass: string;
    cardActiveClass: string;
    icon: React.ElementType;
  }
> = {
  CANDIDATE_PENDING: {
    label: 'Chưa nộp hồ sơ',
    shortLabel: 'Chưa nộp hồ sơ',
    desc: 'Ứng viên mới nhập từ Marketing, chờ Nhân sự đơn vị liên hệ',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    cardActiveClass: 'border-amber-400 bg-amber-50/70 ring-1 ring-amber-400',
    icon: Clock,
  },
  CANDIDATE_CONTACTED: {
    label: 'Đã liên hệ / Hẹn nộp',
    shortLabel: 'Đã liên hệ / Hẹn nộp',
    desc: 'Nhân sự đơn vị đã gọi điện trao đổi hoặc hẹn lịch nộp hồ sơ',
    badgeClass: 'bg-sky-50 text-sky-800 border-sky-200',
    cardActiveClass: 'border-sky-500 bg-sky-50/70 ring-1 ring-sky-500',
    icon: PhoneCall,
  },
  CANDIDATE_SUBMITTED: {
    label: 'Đã nộp hồ sơ',
    shortLabel: 'Đã nộp hồ sơ',
    desc: 'Ứng viên đã nộp hồ sơ tại đơn vị — Được tính vào Tỉ lệ thành công',
    badgeClass: 'bg-[#F1F8E9] text-[#2E7D32] border-[#C5E1A5]',
    cardActiveClass: 'border-[#7CB342] bg-[#F1F8E9] ring-1 ring-[#7CB342]',
    icon: CheckCircle2,
  },
  CANDIDATE_INTERVIEW_FAILED: {
    label: 'Đã phỏng vấn - Không đạt',
    shortLabel: 'Đã phỏng vấn - Không đạt',
    desc: 'Ứng viên đã đến phỏng vấn / kiểm tra tay lái nhưng chưa đạt yêu cầu',
    badgeClass: 'bg-[#FFF7ED] text-[#C2410C] border-[#FED7AA]',
    cardActiveClass: 'border-[#EA580C] bg-[#FFF7ED] ring-1 ring-[#EA580C]',
    icon: UserX,
  },
  CANDIDATE_REJECTED: {
    label: 'Không nộp / Từ chối',
    shortLabel: 'Không nộp / Từ chối',
    desc: 'Không liên lạc được hoặc ứng viên từ chối / không đến nộp hồ sơ',
    badgeClass: 'bg-red-50 text-red-700 border-red-200',
    cardActiveClass: 'border-red-400 bg-red-50/70 ring-1 ring-red-400',
    icon: XCircle,
  },
};

interface AvailableBranchUnit {
  id: string;
  code: string;
  name: string;
  companyId: string;
  companyCode: string;
  companyName: string;
}

interface AvailableCompanyUnit {
  id: string;
  code: string;
  name: string;
}

interface CandidateItem {
  id: string;
  companyId: string;
  branchId: string | null;
  fullName: string;
  phone: string;
  source: string | null;
  marketingNotes: string | null;
  hrNotes: string | null;
  status: CandidateStatusCode;
  createdById: string | null;
  createdByName: string | null;
  handledById: string | null;
  handledByName: string | null;
  contactedAt: string | null;
  submittedAt: string | null;
  createdAt: string;
  updatedAt: string;
  company?: { id: string; code: string; name: string } | null;
  branch?: { id: string; code: string; name: string } | null;
}

interface SummaryStats {
  total: number;
  pending: number;
  contacted: number;
  submitted: number;
  interviewFailed: number;
  rejected: number;
  successRate: number;
}

interface UnitBreakdownItem extends SummaryStats {
  key: string;
  companyId: string;
  companyCode: string;
  companyName: string;
  branchId: string | null;
  branchCode: string | null;
  branchName: string | null;
  unitLabel: string;
}

interface ImportResultData {
  importedCount: number;
  totalProcessed: number;
  skippedDuplicates: Array<{
    rowNumber: number;
    fullName: string;
    phone: string;
    unitLabel: string;
    reason: string;
  }>;
  errors: Array<{
    rowNumber: number;
    fullName: string;
    phone: string;
    reason: string;
  }>;
}

interface CandidateLogChange {
  label: string;
  from?: string;
  to?: string;
}

interface CandidateActivityLogItem {
  id: string;
  action: 'CREATE' | 'IMPORT' | 'UPDATE' | 'DELETE';
  eventType: 'CREATE' | 'IMPORT' | 'STATUS_CHANGE' | 'HR_NOTE_UPDATE' | 'INFO_UPDATE';
  createdAt: string;
  actorName: string;
  actorUsername: string;
  actorRoleLabel: string;
  message: string;
  prevStatus: CandidateStatusCode | null;
  prevStatusLabel: string | null;
  nextStatus: CandidateStatusCode | null;
  nextStatusLabel: string | null;
  hrNotes: string | null;
  changes: CandidateLogChange[];
}

function getTodayIsoVN(): string {
  const now = new Date(Date.now() + 7 * 3600 * 1000);
  return now.toISOString().slice(0, 10);
}

function getMonthRangeIsoVN(offsetMonths = 0): { from: string; to: string } {
  const now = new Date(Date.now() + 7 * 3600 * 1000);
  const year = now.getUTCFullYear();
  const month = now.getUTCMonth() + offsetMonths;
  const firstDay = new Date(Date.UTC(year, month, 1));
  const lastDay = new Date(Date.UTC(year, month + 1, 0));
  return {
    from: firstDay.toISOString().slice(0, 10),
    to: lastDay.toISOString().slice(0, 10),
  };
}

export default function CandidatesPage() {
  const router = useRouter();
  const { confirm, showToast, showAlert } = useConfirm();

  const [currentUser, setCurrentUser] = useState<any>(() => peekClientCache('/api/auth/me')?.user || null);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [downloadingTemplate, setDownloadingTemplate] = useState(false);

  const [items, setItems] = useState<CandidateItem[]>([]);
  const [summary, setSummary] = useState<SummaryStats>({
    total: 0,
    pending: 0,
    contacted: 0,
    submitted: 0,
    interviewFailed: 0,
    rejected: 0,
    successRate: 0,
  });
  const [unitBreakdown, setUnitBreakdown] = useState<UnitBreakdownItem[]>([]);
  const [availableCompanies, setAvailableCompanies] = useState<AvailableCompanyUnit[]>([]);
  const [availableBranches, setAvailableBranches] = useState<AvailableBranchUnit[]>([]);
  const [distinctSources, setDistinctSources] = useState<string[]>([]);

  // Filters
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [sourceFilter, setSourceFilter] = useState<string>('ALL');
  const [unitFilter, setUnitFilter] = useState<string>('ALL'); // 'ALL' | 'BR:<branchId>' | 'CO:<companyId>'
  const [fromDate, setFromDate] = useState<string>('');
  const [toDate, setToDate] = useState<string>('');
  const [showBreakdown, setShowBreakdown] = useState<boolean>(false);

  // Table sort & pagination
  const [sort, setSort] = useState<SortState | null>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);

  // Create / Edit Candidate Modal
  const [showFormModal, setShowFormModal] = useState(false);
  const [editingCandidate, setEditingCandidate] = useState<CandidateItem | null>(null);
  const [formUnitValue, setFormUnitValue] = useState('');
  const [formFullName, setFormFullName] = useState('');
  const [formPhone, setFormPhone] = useState('');
  const [formSource, setFormSource] = useState('');
  const [formMarketingNotes, setFormMarketingNotes] = useState('');
  const [formError, setFormError] = useState('');
  const [savingForm, setSavingForm] = useState(false);

  // Import Excel Modal
  const [showImportModal, setShowImportModal] = useState(false);
  const [importFile, setImportFile] = useState<File | null>(null);
  const [importingExcel, setImportingExcel] = useState(false);
  const [importError, setImportError] = useState('');
  const [importResult, setImportResult] = useState<ImportResultData | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // HR Status & Contact Modal
  const [statusTarget, setStatusTarget] = useState<CandidateItem | null>(null);
  const [nextStatusValue, setNextStatusValue] = useState<CandidateStatusCode>('CANDIDATE_CONTACTED');
  const [nextHrNotes, setNextHrNotes] = useState('');
  const [statusError, setStatusError] = useState('');
  const [savingStatus, setSavingStatus] = useState(false);

  // Candidate Detail & Operation Log Modal
  const [detailTarget, setDetailTarget] = useState<CandidateItem | null>(null);
  const [detailLogs, setDetailLogs] = useState<CandidateActivityLogItem[]>([]);
  const [loadingDetailLogs, setLoadingDetailLogs] = useState(false);
  const [detailLogsError, setDetailLogsError] = useState('');

  useEffect(() => {
    const syncUrlFilters = () => {
      if (typeof window === 'undefined') return;
      const sp = new URLSearchParams(window.location.search);
      const st = sp.get('status');
      if (
        st &&
        [
          'ALL',
          'CANDIDATE_PENDING',
          'CANDIDATE_CONTACTED',
          'CANDIDATE_SUBMITTED',
          'CANDIDATE_INTERVIEW_FAILED',
          'CANDIDATE_REJECTED',
        ].includes(st)
      ) {
        setStatusFilter(st);
      }
      const q = sp.get('search');
      if (q !== null) {
        setSearch(q);
      }
    };

    syncUrlFilters();
    window.addEventListener('popstate', syncUrlFilters);
    window.addEventListener('hrms:apply-candidate-query', syncUrlFilters);
    cachedFetchJson('/api/auth/me', 30000)
      .then((data) => {
        if (data?.user) {
          setCurrentUser(data.user);
        }
      })
      .catch(() => {});
    return () => {
      window.removeEventListener('popstate', syncUrlFilters);
      window.removeEventListener('hrms:apply-candidate-query', syncUrlFilters);
    };
  }, []);

  const isSystemAdmin = Boolean(currentUser?.isSystemAdmin);
  const roleInCompany = String(currentUser?.roleInCompany || '');
  const isMarketingManager = !isSystemAdmin && roleInCompany === 'MARKETING_MANAGER';
  const isMarketingStaff = !isSystemAdmin && roleInCompany === 'MARKETING';
  const isMarketing = isMarketingStaff || isMarketingManager;
  const isReadOnlyDirector =
    !isSystemAdmin && (roleInCompany === 'DIRECTOR' || roleInCompany === 'SUPERVISORY_BOARD');
  const canCreateCandidate = isSystemAdmin || isMarketing;
  const canUpdateCandidateStatus = !isReadOnlyDirector && (!isMarketing || isMarketingManager);
  const canCreateEmployeeFromCandidate = !isReadOnlyDirector && !isMarketing;
  const todayVNDisplay = formatVNDate(new Date(), '');

  const sourceSuggestions = useMemo(() => {
    return Array.from(new Set([...DEFAULT_SOURCE_SUGGESTIONS, ...distinctSources]));
  }, [distinctSources]);

  const sourceFilterOptions = useMemo(() => {
    return [
      { value: 'ALL', label: 'Tất cả nguồn ứng viên' },
      ...sourceSuggestions.map((s) => ({ value: s, label: s })),
    ];
  }, [sourceSuggestions]);

  const statusFilterOptions = useMemo(() => {
    return [
      { value: 'ALL', label: `Tất cả trạng thái (${summary.total})` },
      { value: 'CANDIDATE_PENDING', label: `Chưa nộp hồ sơ (${summary.pending})` },
      { value: 'CANDIDATE_CONTACTED', label: `Đã liên hệ / Hẹn nộp (${summary.contacted})` },
      { value: 'CANDIDATE_SUBMITTED', label: `Đã nộp hồ sơ (${summary.submitted})` },
      {
        value: 'CANDIDATE_INTERVIEW_FAILED',
        label: `Đã phỏng vấn - Không đạt (${summary.interviewFailed ?? 0})`,
      },
      { value: 'CANDIDATE_REJECTED', label: `Không nộp / Từ chối (${summary.rejected})` },
    ];
  }, [summary]);

  const parseUnitSelection = (val: string): { companyId?: string; branchId?: string } => {
    if (!val || val === 'ALL') return {};
    if (val.startsWith('BR:')) {
      const bid = val.slice(3);
      const found = availableBranches.find((b) => b.id === bid);
      return {
        branchId: bid,
        ...(found ? { companyId: found.companyId } : {}),
      };
    }
    if (val.startsWith('CO:')) {
      return { companyId: val.slice(3) };
    }
    return {};
  };

  const fetchCandidates = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set('search', search.trim());
      if (statusFilter && statusFilter !== 'ALL') params.set('status', statusFilter);
      if (sourceFilter && sourceFilter !== 'ALL') params.set('source', sourceFilter);

      if (unitFilter && unitFilter !== 'ALL') {
        if (unitFilter.startsWith('BR:')) {
          params.set('branchId', unitFilter.slice(3));
        } else if (unitFilter.startsWith('CO:')) {
          params.set('companyId', unitFilter.slice(3));
        }
      }

      if (fromDate) params.set('fromDate', fromDate);
      if (toDate) params.set('toDate', toDate);

      const res = await fetch(`/api/candidates?${params.toString()}`, { cache: 'no-store' });
      if (res.status === 401) {
        router.replace('/login');
        return;
      }
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || 'Không thể tải danh sách ứng cử viên');
      }

      setItems(Array.isArray(data.items) ? data.items : []);
      if (data.summary) setSummary(data.summary);
      if (Array.isArray(data.unitBreakdown)) setUnitBreakdown(data.unitBreakdown);
      if (Array.isArray(data.distinctSources)) setDistinctSources(data.distinctSources);
      if (data.availableUnits) {
        setAvailableCompanies(Array.isArray(data.availableUnits.companies) ? data.availableUnits.companies : []);
        setAvailableBranches(Array.isArray(data.availableUnits.branches) ? data.availableUnits.branches : []);
      }
    } catch (err: any) {
      await showAlert({
        title: 'Lỗi tải dữ liệu',
        message: err?.message || 'Không thể tải danh sách ứng cử viên',
        variant: 'danger',
      });
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter, sourceFilter, unitFilter, fromDate, toDate, router, showAlert]);

  useEffect(() => {
    fetchCandidates();
  }, [fetchCandidates]);

  useEffect(() => {
    setCurrentPage(1);
  }, [search, statusFilter, sourceFilter, unitFilter, fromDate, toDate]);

  const unitSelectOptions = useMemo(() => {
    const opts: Array<{ value: string; label: string; subLabel?: string }> = [];
    const companiesWithBranches = new Set<string>();

    for (const b of availableBranches) {
      companiesWithBranches.add(b.companyId);
      opts.push({
        value: `BR:${b.id}`,
        label: `CN ${b.name} — ${b.companyName}`,
        subLabel: b.code,
      });
    }

    for (const c of availableCompanies) {
      if (!companiesWithBranches.has(c.id)) {
        opts.push({
          value: `CO:${c.id}`,
          label: c.name,
          subLabel: c.code,
        });
      }
    }

    return opts;
  }, [availableBranches, availableCompanies]);

  const filterUnitOptions = useMemo(() => {
    const opts: Array<{ value: string; label: string; subLabel?: string }> = [
      { value: 'ALL', label: 'Tất cả đơn vị / chi nhánh' },
    ];
    if (availableCompanies.length > 1) {
      for (const c of availableCompanies) {
        opts.push({
          value: `CO:${c.id}`,
          label: `Công ty: ${c.name}`,
          subLabel: c.code,
        });
      }
    }
    for (const b of availableBranches) {
      opts.push({
        value: `BR:${b.id}`,
        label: `CN ${b.name}${availableCompanies.length > 1 ? ` (${b.companyCode})` : ''}`,
        subLabel: b.code,
      });
    }
    return opts;
  }, [availableBranches, availableCompanies]);

  const handleSort = (key: string) => {
    setSort((prev) => toggleSortState(prev, key, 'asc'));
    setCurrentPage(1);
  };

  const sortedItems = useMemo(
    () =>
      sortRows(items, sort, {
        fullName: (r) => r.fullName || '',
        phone: (r) => r.phone || '',
        unit: (r) => (r.branch?.name ? `CN ${r.branch.name}` : r.company?.name || ''),
        source: (r) => r.source || '',
        status: (r) => STATUS_META[r.status]?.label || r.status,
        createdAt: (r) => new Date(r.createdAt).getTime(),
        handledByName: (r) => r.handledByName || '',
      }),
    [items, sort]
  );

  const paginatedItems = useMemo(
    () => sortedItems.slice((currentPage - 1) * pageSize, currentPage * pageSize),
    [sortedItems, currentPage, pageSize]
  );

  const openCreateModal = () => {
    setEditingCandidate(null);
    setFormError('');
    setFormFullName('');
    setFormPhone('');
    setFormSource(sourceFilter !== 'ALL' ? sourceFilter : '');
    setFormMarketingNotes('');
    if (unitSelectOptions.length === 1) {
      setFormUnitValue(unitSelectOptions[0].value);
    } else if (unitFilter !== 'ALL' && unitSelectOptions.some((o) => o.value === unitFilter)) {
      setFormUnitValue(unitFilter);
    } else {
      setFormUnitValue('');
    }
    setShowFormModal(true);
  };

  const openEditModal = (c: CandidateItem) => {
    setEditingCandidate(c);
    setFormError('');
    setFormFullName(c.fullName || '');
    setFormPhone(c.phone || '');
    setFormSource(c.source || '');
    setFormMarketingNotes(c.marketingNotes || '');
    if (c.branchId) {
      setFormUnitValue(`BR:${c.branchId}`);
    } else if (c.companyId) {
      setFormUnitValue(`CO:${c.companyId}`);
    } else {
      setFormUnitValue('');
    }
    setShowFormModal(true);
  };

  const handleSaveCandidateForm = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');

    const parsedUnit = parseUnitSelection(formUnitValue);
    if (!parsedUnit.branchId && !parsedUnit.companyId) {
      setFormError('Vui lòng chọn Đơn vị (Chi nhánh / Công ty) tiếp nhận ứng cử viên.');
      return;
    }
    if (!formFullName.trim()) {
      setFormError('Vui lòng nhập họ và tên ứng cử viên.');
      return;
    }
    if (!formPhone.trim() || formPhone.replace(/\D/g, '').length < 8) {
      setFormError('Vui lòng nhập số điện thoại hợp lệ (ít nhất 8 chữ số).');
      return;
    }

    setSavingForm(true);
    try {
      const url = editingCandidate ? `/api/candidates/${editingCandidate.id}` : '/api/candidates';
      const method = editingCandidate ? 'PATCH' : 'POST';

      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          companyId: parsedUnit.companyId || null,
          branchId: parsedUnit.branchId || null,
          fullName: formFullName.trim(),
          phone: formPhone.trim(),
          source: formSource.trim(),
          marketingNotes: formMarketingNotes.trim(),
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setFormError(data?.error || 'Không thể lưu thông tin ứng cử viên');
        return;
      }

      setShowFormModal(false);
      clearClientCache('/api/dashboard/stats');
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new Event('hrms:refresh-notifications'));
      }
      if (!editingCandidate && Number(data?.duplicateHistoryCount) > 0) {
        showToast(
          `Đã thêm ứng cử viên! (Lưu ý: SĐT này từng có ${data.duplicateHistoryCount} lịch sử ứng tuyển trước đó)`
        );
      } else {
        showToast(
          editingCandidate
            ? 'Đã cập nhật thông tin ứng cử viên!'
            : 'Đã thêm ứng cử viên mới (Trạng thái: Chưa nộp hồ sơ)!'
        );
      }
      await fetchCandidates();
    } catch {
      setFormError('Lỗi kết nối máy chủ');
    } finally {
      setSavingForm(false);
    }
  };

  const handleDownloadTemplate = async () => {
    setDownloadingTemplate(true);
    try {
      const res = await fetch(`/api/candidates/template?t=${Date.now()}`, { cache: 'no-store' });
      if (!res.ok) {
        const err = await res.json().catch(() => null);
        throw new Error(err?.error || 'Không thể tải file Excel mẫu');
      }
      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'Mau_Import_Ung_Cu_Vien.xlsx';
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
      showToast('Đã tải file Excel mẫu (Có sẵn Dropdown chọn Đơn vị tiếp nhận)!');
    } catch (err: any) {
      await showAlert({
        title: 'Không thể tải file mẫu',
        message: err?.message || 'Lỗi tải file Excel mẫu',
        variant: 'danger',
      });
    } finally {
      setDownloadingTemplate(false);
    }
  };

  const openImportModal = () => {
    setImportFile(null);
    setImportError('');
    setImportResult(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
    setShowImportModal(true);
  };

  const handleImportSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!importFile) {
      setImportError('Vui lòng chọn file Excel (.xlsx) cần Import.');
      return;
    }
    setImportError('');
    setImportResult(null);
    setImportingExcel(true);
    try {
      const fd = new FormData();
      fd.append('file', importFile);

      const res = await fetch('/api/candidates/import', {
        method: 'POST',
        body: fd,
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setImportError(data?.error || 'Không thể Import file Excel');
        return;
      }

      const result: ImportResultData = {
        importedCount: Number(data?.importedCount || 0),
        totalProcessed: Number(data?.totalProcessed || 0),
        skippedDuplicates: Array.isArray(data?.skippedDuplicates) ? data.skippedDuplicates : [],
        errors: Array.isArray(data?.errors) ? data.errors : [],
      };
      setImportResult(result);

      if (result.importedCount > 0) {
        clearClientCache('/api/dashboard/stats');
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new Event('hrms:refresh-notifications'));
        }
        showToast(`Đã Import thành công ${result.importedCount} ứng cử viên mới!`);
        await fetchCandidates();
      }
    } catch {
      setImportError('Lỗi kết nối máy chủ khi Import file Excel');
    } finally {
      setImportingExcel(false);
    }
  };

  const openStatusModal = (c: CandidateItem) => {
    setStatusTarget(c);
    setStatusError('');
    setNextStatusValue(
      c.status === 'CANDIDATE_PENDING' ? 'CANDIDATE_CONTACTED' : c.status
    );
    setNextHrNotes(c.hrNotes || '');
  };

  const openDetailModal = async (c: CandidateItem) => {
    setDetailTarget(c);
    setDetailLogs([]);
    setDetailLogsError('');
    setLoadingDetailLogs(true);
    try {
      const res = await fetch(`/api/candidates/${c.id}`, { cache: 'no-store' });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setDetailLogsError(data?.error || 'Không thể tải lịch sử thao tác của ứng cử viên');
        return;
      }
      if (data?.candidate) {
        setDetailTarget(data.candidate);
      }
      setDetailLogs(Array.isArray(data?.logs) ? data.logs : []);
    } catch {
      setDetailLogsError('Lỗi kết nối máy chủ khi tải lịch sử thao tác');
    } finally {
      setLoadingDetailLogs(false);
    }
  };

  const handleSaveStatusUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!statusTarget) return;
    setStatusError('');
    setSavingStatus(true);
    try {
      const res = await fetch(`/api/candidates/${statusTarget.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          status: nextStatusValue,
          hrNotes: nextHrNotes.trim(),
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setStatusError(data?.error || 'Không thể cập nhật trạng thái ứng viên');
        return;
      }

      const label = STATUS_META[nextStatusValue]?.label || nextStatusValue;
      setStatusTarget(null);
      showToast(`Đã cập nhật trạng thái thành "${label}"!`);
      clearClientCache('/api/dashboard/stats');
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new Event('hrms:refresh-notifications'));
      }
      await fetchCandidates();
    } catch {
      setStatusError('Lỗi kết nối máy chủ');
    } finally {
      setSavingStatus(false);
    }
  };

  const handleDeleteCandidate = async (c: CandidateItem) => {
    const ok = await confirm({
      title: 'Xóa ứng cử viên',
      message: `Bạn có chắc chắn muốn xóa ứng cử viên "${c.fullName}" (${c.phone})?`,
      confirmText: 'Xóa ứng viên',
      variant: 'danger',
    });
    if (!ok) return;

    try {
      const res = await fetch(`/api/candidates/${c.id}`, { method: 'DELETE' });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        await showAlert({
          title: 'Không thể xóa',
          message: data?.error || 'Lỗi xóa ứng cử viên',
          variant: 'warning',
        });
        return;
      }
      clearClientCache('/api/dashboard/stats');
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new Event('hrms:refresh-notifications'));
      }
      showToast(`Đã xóa ứng cử viên ${c.fullName}`);
      await fetchCandidates();
    } catch {
      await showAlert({
        title: 'Lỗi kết nối',
        message: 'Không thể kết nối máy chủ',
        variant: 'danger',
      });
    }
  };

  const handleExportExcel = async () => {
    setExporting(true);
    try {
      const filterPayload: Record<string, string> = {};
      if (search.trim()) filterPayload.search = search.trim();
      if (statusFilter && statusFilter !== 'ALL') filterPayload.status = statusFilter;
      if (sourceFilter && sourceFilter !== 'ALL') filterPayload.source = sourceFilter;
      if (unitFilter && unitFilter !== 'ALL') {
        if (unitFilter.startsWith('BR:')) filterPayload.branchId = unitFilter.slice(3);
        else if (unitFilter.startsWith('CO:')) filterPayload.companyId = unitFilter.slice(3);
      }
      if (fromDate) filterPayload.fromDate = fromDate;
      if (toDate) filterPayload.toDate = toDate;

      const res = await fetch('/api/candidates/export', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ filters: filterPayload }),
      });

      if (!res.ok) {
        const err = await res.json().catch(() => null);
        throw new Error(err?.error || 'Không thể xuất file Excel');
      }

      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      const dateStr = getTodayIsoVN().split('-').reverse().join('-');
      a.href = url;
      a.download = `Danh_Sach_Ung_Cu_Vien_${dateStr}.xlsx`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
      showToast('Đã xuất báo cáo Excel Ứng cử viên & Tỉ lệ thành công!');
    } catch (err: any) {
      await showAlert({
        title: 'Lỗi xuất Excel',
        message: err?.message || 'Không thể xuất file Excel',
        variant: 'danger',
      });
    } finally {
      setExporting(false);
    }
  };

  const copyPhone = (phone: string) => {
    if (!phone) return;
    navigator.clipboard?.writeText(phone);
    showToast(`Đã sao chép SĐT: ${phone}`);
  };

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="bg-white rounded-xl border border-[#E2E8F0] shadow-2xs p-4 sm:p-5 flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-lg bg-[#F1F8E9] border border-[#C5E1A5] flex items-center justify-center shrink-0">
            <UserPlus className="w-5 h-5 text-[#2E7D32]" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-lg font-bold text-[#0F172A] tracking-tight">
                Quản lý Ứng cử viên &amp; Tỉ lệ thành công
              </h1>
              {isMarketing && (
                <span className="px-2 py-0.5 rounded-md text-[11px] font-bold bg-[#F1F8E9] text-[#2E7D32] border border-[#C5E1A5]">
                  {isMarketingManager
                    ? 'Trưởng phòng Marketing — Toàn Tập đoàn'
                    : 'Kênh Marketing — Toàn Tập đoàn'}
                </span>
              )}
            </div>
            <p className="text-xs text-[#64748B] mt-0.5">
              {isMarketing
                ? 'Chọn đơn vị tiếp nhận và nhập từng ứng viên hoặc Import từ Excel mẫu. Nhân sự đơn vị sẽ nhận thông báo chuông để liên hệ.'
                : 'Tiếp nhận nguồn ứng viên từ Marketing, liên hệ hẹn nộp hồ sơ và thống kê tỉ lệ chuyển đổi thành công theo đơn vị.'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {unitBreakdown.length > 0 && (
            <Button
              variant="secondary"
              size="md"
              leftIcon={<BarChart3 className="w-4 h-4 text-[#2E7D32]" />}
              rightIcon={
                showBreakdown ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />
              }
              onClick={() => setShowBreakdown((v) => !v)}
            >
              Tỉ lệ theo đơn vị ({unitBreakdown.length})
            </Button>
          )}

          {canCreateCandidate && (
            <>
              <Button
                variant="secondary"
                size="md"
                isLoading={downloadingTemplate}
                leftIcon={<FileSpreadsheet className="w-4 h-4 text-[#0288D1]" />}
                onClick={handleDownloadTemplate}
                title="Tải file Excel mẫu có sẵn Dropdown chọn Đơn vị tiếp nhận & Nguồn ứng viên"
              >
                Excel mẫu
              </Button>

              <Button
                variant="secondary"
                size="md"
                leftIcon={<Upload className="w-4 h-4 text-[#2E7D32]" />}
                onClick={openImportModal}
              >
                Import Excel
              </Button>
            </>
          )}

          <Button
            variant="secondary"
            size="md"
            isLoading={exporting}
            leftIcon={<Download className="w-4 h-4 text-[#2E7D32]" />}
            onClick={handleExportExcel}
          >
            Xuất Excel
          </Button>

          {canCreateCandidate && (
            <Button
              variant="primary"
              size="md"
              leftIcon={<Plus className="w-4 h-4" />}
              onClick={openCreateModal}
            >
              Thêm Ứng cử viên
            </Button>
          )}
        </div>
      </div>

      {/* 6 KPI & Conversion Rate Cards */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
        <button
          type="button"
          onClick={() => setStatusFilter('ALL')}
          className={`text-left bg-white rounded-xl border p-3.5 transition cursor-pointer ${
            statusFilter === 'ALL'
              ? 'border-[#8BC34A] ring-1 ring-[#8BC34A] shadow-2xs'
              : 'border-[#E2E8F0] hover:border-[#CBD5E1]'
          }`}
        >
          <div className="flex items-center justify-between text-xs font-semibold text-[#64748B]">
            <span>Tổng ứng viên</span>
            <Users className="w-4 h-4 text-[#475569]" />
          </div>
          <div className="mt-1.5 text-2xl font-bold text-[#0F172A] font-mono">{summary.total}</div>
          <div className="mt-1 text-[11px] text-[#64748B]">Toàn bộ nguồn tiếp nhận</div>
        </button>

        <button
          type="button"
          onClick={() => setStatusFilter(statusFilter === 'CANDIDATE_PENDING' ? 'ALL' : 'CANDIDATE_PENDING')}
          className={`text-left bg-white rounded-xl border p-3.5 transition cursor-pointer ${
            statusFilter === 'CANDIDATE_PENDING'
              ? 'border-amber-400 ring-1 ring-amber-400 shadow-2xs'
              : 'border-[#E2E8F0] hover:border-amber-300'
          }`}
        >
          <div className="flex items-center justify-between text-xs font-semibold text-amber-800">
            <span>Chưa nộp hồ sơ</span>
            <Clock className="w-4 h-4 text-amber-600" />
          </div>
          <div className="mt-1.5 text-2xl font-bold text-amber-700 font-mono">{summary.pending}</div>
          <div className="mt-1 text-[11px] text-[#64748B]">Chờ Nhân sự đơn vị liên hệ</div>
        </button>

        <button
          type="button"
          onClick={() => setStatusFilter(statusFilter === 'CANDIDATE_CONTACTED' ? 'ALL' : 'CANDIDATE_CONTACTED')}
          className={`text-left bg-white rounded-xl border p-3.5 transition cursor-pointer ${
            statusFilter === 'CANDIDATE_CONTACTED'
              ? 'border-sky-400 ring-1 ring-sky-400 shadow-2xs'
              : 'border-[#E2E8F0] hover:border-sky-300'
          }`}
        >
          <div className="flex items-center justify-between text-xs font-semibold text-sky-800">
            <span>Đã liên hệ / Hẹn nộp</span>
            <PhoneCall className="w-4 h-4 text-sky-600" />
          </div>
          <div className="mt-1.5 text-2xl font-bold text-sky-700 font-mono">{summary.contacted}</div>
          <div className="mt-1 text-[11px] text-[#64748B]">Đã trao đổi, đang chờ hồ sơ</div>
        </button>

        <button
          type="button"
          onClick={() => setStatusFilter(statusFilter === 'CANDIDATE_SUBMITTED' ? 'ALL' : 'CANDIDATE_SUBMITTED')}
          className={`text-left bg-white rounded-xl border p-3.5 transition cursor-pointer ${
            statusFilter === 'CANDIDATE_SUBMITTED'
              ? 'border-[#7CB342] ring-1 ring-[#7CB342] bg-[#F1F8E9]/40 shadow-2xs'
              : 'border-[#E2E8F0] hover:border-[#C5E1A5]'
          }`}
        >
          <div className="flex items-center justify-between text-xs font-semibold text-[#2E7D32]">
            <span>Đã nộp hồ sơ</span>
            <CheckCircle2 className="w-4 h-4 text-[#2E7D32]" />
          </div>
          <div className="mt-1.5 text-2xl font-bold text-[#2E7D32] font-mono">{summary.submitted}</div>
          <div className="mt-1 text-[11px] text-[#2E7D32] font-medium">✓ Đạt (Tính thành công)</div>
        </button>

        <button
          type="button"
          onClick={() =>
            setStatusFilter(
              statusFilter === 'CANDIDATE_INTERVIEW_FAILED' ? 'ALL' : 'CANDIDATE_INTERVIEW_FAILED'
            )
          }
          className={`text-left bg-white rounded-xl border p-3.5 transition cursor-pointer ${
            statusFilter === 'CANDIDATE_INTERVIEW_FAILED'
              ? 'border-orange-400 ring-1 ring-orange-400 bg-orange-50/40 shadow-2xs'
              : 'border-[#E2E8F0] hover:border-orange-300'
          }`}
        >
          <div className="flex items-center justify-between text-xs font-semibold text-orange-800">
            <span>Đã PV - Không đạt</span>
            <UserX className="w-4 h-4 text-orange-600" />
          </div>
          <div className="mt-1.5 text-2xl font-bold text-orange-700 font-mono">
            {summary.interviewFailed ?? 0}
          </div>
          <div className="mt-1 text-[11px] text-[#64748B]">Đã phỏng vấn, chưa đạt yêu cầu</div>
        </button>

        <div className="bg-[#F1F8E9] rounded-xl border border-[#C5E1A5] p-3.5 flex flex-col justify-between">
          <div className="flex items-center justify-between text-xs font-bold text-[#1B5E20]">
            <span>Tỉ lệ thành công</span>
            <TrendingUp className="w-4 h-4 text-[#2E7D32]" />
          </div>
          <div className="mt-1 flex items-baseline justify-between gap-2">
            <span className="text-2xl font-extrabold text-[#1B5E20] font-mono">
              {summary.successRate}%
            </span>
            <span className="text-[11px] font-mono font-semibold text-[#2E7D32]">
              {summary.submitted}/{summary.total} UV
            </span>
          </div>
          <div className="mt-2 space-y-1">
            <div className="w-full h-2 rounded-full bg-white/80 border border-[#C5E1A5] overflow-hidden">
              <div
                className="h-full bg-[#7CB342] transition-all duration-300"
                style={{ width: `${Math.min(100, Math.max(0, summary.successRate))}%` }}
              />
            </div>
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-[#33691E]">Đã nộp HS / Tổng UV</span>
              <button
                type="button"
                onClick={() =>
                  setStatusFilter(statusFilter === 'CANDIDATE_REJECTED' ? 'ALL' : 'CANDIDATE_REJECTED')
                }
                className={`font-semibold cursor-pointer hover:underline ${
                  statusFilter === 'CANDIDATE_REJECTED' ? 'text-red-700 underline' : 'text-red-600'
                }`}
              >
                Từ chối: {summary.rejected}
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Bảng Thống kê Tỉ lệ thành công theo Đơn vị */}
      {showBreakdown && unitBreakdown.length > 0 && (
        <div className="bg-white rounded-xl border border-[#E2E8F0] shadow-2xs overflow-hidden">
          <div className="px-4 py-3 bg-[#F8FAFC] border-b border-[#E2E8F0] flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Building2 className="w-4 h-4 text-[#2E7D32]" />
              <span className="text-xs font-bold text-[#0F172A] uppercase tracking-wider">
                Bảng thống kê Tỉ lệ nộp hồ sơ thành công theo Đơn vị ({unitBreakdown.length} đơn vị)
              </span>
            </div>
            <span className="text-[11px] text-[#64748B]">
              Bấm vào dòng đơn vị để lọc nhanh danh sách bên dưới
            </span>
          </div>
          <div className="overflow-x-auto max-h-72">
            <table className="w-full text-xs text-[#1F2937]">
              <thead className="bg-[#F8FAFC] text-[11px] uppercase tracking-wider text-[#475569] font-bold border-b border-[#E2E8F0] sticky top-0 z-10">
                <tr>
                  <th className="text-left px-4 py-2.5">Đơn vị / Chi nhánh</th>
                  <th className="text-left px-4 py-2.5">Công ty</th>
                  <th className="text-center px-3 py-2.5">Tổng UV</th>
                  <th className="text-center px-3 py-2.5">Chưa nộp HS</th>
                  <th className="text-center px-3 py-2.5">Đã liên hệ</th>
                  <th className="text-center px-3 py-2.5">Đã nộp HS</th>
                  <th className="text-center px-3 py-2.5">PV không đạt</th>
                  <th className="text-center px-3 py-2.5">Từ chối</th>
                  <th className="text-left px-4 py-2.5 min-w-[180px]">Tỉ lệ thành công</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9]">
                {unitBreakdown.map((u) => {
                  const activeUnit = unitFilter === u.key;
                  return (
                    <tr
                      key={u.key}
                      onClick={() => {
                        if (typeof window !== 'undefined' && window.getSelection()?.toString().trim()) {
                          return;
                        }
                        setUnitFilter(activeUnit ? 'ALL' : u.key);
                      }}
                      className={`cursor-pointer transition ${
                        activeUnit ? 'bg-[#F1F8E9] font-semibold' : 'hover:bg-[#F8FAFC]'
                      }`}
                    >
                      <td className="px-4 py-2.5 font-semibold text-[#0F172A] whitespace-nowrap">
                        {u.unitLabel}
                        {u.branchCode && (
                          <span className="ml-1.5 px-1.5 py-0.5 rounded text-[10px] font-mono bg-[#F1F5F9] text-[#475569]">
                            {u.branchCode}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-2.5 text-[#475569]">{u.companyName}</td>
                      <td className="px-3 py-2.5 text-center font-mono font-bold text-[#0F172A]">{u.total}</td>
                      <td className="px-3 py-2.5 text-center font-mono text-amber-700">{u.pending}</td>
                      <td className="px-3 py-2.5 text-center font-mono text-sky-700">{u.contacted}</td>
                      <td className="px-3 py-2.5 text-center font-mono font-bold text-[#2E7D32]">{u.submitted}</td>
                      <td className="px-3 py-2.5 text-center font-mono text-orange-700">{u.interviewFailed ?? 0}</td>
                      <td className="px-3 py-2.5 text-center font-mono text-red-600">{u.rejected}</td>
                      <td className="px-4 py-2.5">
                        <div className="flex items-center gap-2">
                          <div className="flex-1 h-2 rounded-full bg-[#E2E8F0] overflow-hidden">
                            <div
                              className="h-full bg-[#7CB342]"
                              style={{ width: `${Math.min(100, Math.max(0, u.successRate))}%` }}
                            />
                          </div>
                          <span className="font-mono font-bold text-[#2E7D32] w-12 text-right">
                            {u.successRate}%
                          </span>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Filter Bar */}
      <div className="bg-white rounded-xl border border-[#E2E8F0] shadow-2xs p-3.5 space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 xl:grid-cols-12 gap-2.5 items-end">
          <div className="sm:col-span-2 lg:col-span-3 xl:col-span-3">
            <label className="block text-[11px] font-semibold text-[#475569] mb-1">
              Tìm kiếm ứng cử viên
            </label>
            <SearchBar
              value={search}
              onSearch={setSearch}
              placeholder="Tìm họ tên, SĐT, nguồn, ghi chú..."
            />
          </div>

          <div className="sm:col-span-1 lg:col-span-3 xl:col-span-2">
            <label className="block text-[11px] font-semibold text-[#475569] mb-1">
              Đơn vị / Chi nhánh tiếp nhận
            </label>
            <SearchableSelect
              value={unitFilter}
              options={filterUnitOptions}
              onChange={(val) => setUnitFilter(val || 'ALL')}
              placeholder="Tất cả đơn vị / chi nhánh"
            />
          </div>

          <div className="sm:col-span-1 lg:col-span-2 xl:col-span-2">
            <label className="block text-[11px] font-semibold text-[#475569] mb-1">
              Trạng thái ứng viên
            </label>
            <SearchableSelect
              value={statusFilter}
              options={statusFilterOptions}
              onChange={(val) => setStatusFilter(val || 'ALL')}
              placeholder="Tất cả trạng thái"
            />
          </div>

          <div className="sm:col-span-1 lg:col-span-2 xl:col-span-2">
            <label className="block text-[11px] font-semibold text-[#475569] mb-1">
              Nguồn ứng viên
            </label>
            <SearchableSelect
              value={sourceFilter}
              options={sourceFilterOptions}
              onChange={(val) => setSourceFilter(val || 'ALL')}
              placeholder="Tất cả nguồn"
            />
          </div>

          <div className="sm:col-span-1 lg:col-span-2 xl:col-span-3 grid grid-cols-2 gap-2">
            <div className="min-w-0">
              <label className="block text-[11px] font-semibold text-[#475569] mb-1 whitespace-nowrap">
                Từ ngày nhập
              </label>
              <DateInput
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                className="nt-input w-full !text-xs !px-2.5 !pr-7"
              />
            </div>
            <div className="min-w-0">
              <label className="block text-[11px] font-semibold text-[#475569] mb-1 whitespace-nowrap">
                Đến ngày nhập
              </label>
              <DateInput
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                className="nt-input w-full !text-xs !px-2.5 !pr-7"
              />
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-[#F1F5F9]">
          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { key: 'ALL', label: `Tất cả (${summary.total})` },
              { key: 'CANDIDATE_PENDING', label: `Chưa nộp hồ sơ (${summary.pending})` },
              { key: 'CANDIDATE_CONTACTED', label: `Đã liên hệ / Hẹn nộp (${summary.contacted})` },
              { key: 'CANDIDATE_SUBMITTED', label: `Đã nộp hồ sơ (${summary.submitted})` },
              {
                key: 'CANDIDATE_INTERVIEW_FAILED',
                label: `Đã phỏng vấn - Không đạt (${summary.interviewFailed ?? 0})`,
              },
              { key: 'CANDIDATE_REJECTED', label: `Không nộp / Từ chối (${summary.rejected})` },
            ].map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => setStatusFilter(tab.key)}
                className={`px-2.5 py-1 rounded-md text-xs font-semibold border transition cursor-pointer ${
                  statusFilter === tab.key
                    ? 'bg-[#8BC34A] text-[#0F1F0E] border-[#7CB342]'
                    : 'bg-[#F8FAFC] text-[#475569] border-[#E2E8F0] hover:bg-[#F1F5F9]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <span className="text-[11px] text-[#64748B] font-medium">Kỳ nhanh:</span>
            <button
              type="button"
              onClick={() => {
                const today = getTodayIsoVN();
                setFromDate(today);
                setToDate(today);
              }}
              className="px-2 py-1 rounded border border-[#E2E8F0] bg-[#F8FAFC] hover:bg-[#F1F5F9] text-[#334155] font-medium cursor-pointer"
            >
              Hôm nay
            </button>
            <button
              type="button"
              onClick={() => {
                const r = getMonthRangeIsoVN(0);
                setFromDate(r.from);
                setToDate(r.to);
              }}
              className="px-2 py-1 rounded border border-[#E2E8F0] bg-[#F8FAFC] hover:bg-[#F1F5F9] text-[#334155] font-medium cursor-pointer"
            >
              Tháng này
            </button>
            <button
              type="button"
              onClick={() => {
                const r = getMonthRangeIsoVN(-1);
                setFromDate(r.from);
                setToDate(r.to);
              }}
              className="px-2 py-1 rounded border border-[#E2E8F0] bg-[#F8FAFC] hover:bg-[#F1F5F9] text-[#334155] font-medium cursor-pointer"
            >
              Tháng trước
            </button>
            {(fromDate ||
              toDate ||
              unitFilter !== 'ALL' ||
              sourceFilter !== 'ALL' ||
              statusFilter !== 'ALL' ||
              search) && (
              <button
                type="button"
                onClick={() => {
                  setSearch('');
                  setStatusFilter('ALL');
                  setSourceFilter('ALL');
                  setUnitFilter('ALL');
                  setFromDate('');
                  setToDate('');
                }}
                className="px-2 py-1 rounded border border-red-200 bg-red-50 hover:bg-red-100 text-red-700 font-semibold cursor-pointer"
              >
                Xóa bộ lọc
              </button>
            )}
            <button
              type="button"
              title="Làm mới dữ liệu"
              onClick={fetchCandidates}
              className="p-1.5 rounded border border-[#CBD5E1] bg-white hover:bg-[#F8FAFC] text-[#334155] cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>
      </div>

      {/* Main Candidates Table */}
      <div className="bg-white rounded-xl border border-[#E2E8F0] shadow-2xs overflow-hidden">
        {loading && items.length === 0 ? (
          <div className="p-10 text-center text-xs text-[#64748B]">
            Đang tải danh sách ứng cử viên...
          </div>
        ) : paginatedItems.length === 0 ? (
          <div className="p-12 text-center space-y-2">
            <UserPlus className="w-8 h-8 text-[#94A3B8] mx-auto" />
            <div className="text-sm font-semibold text-[#334155]">
              Chưa có ứng cử viên nào phù hợp với bộ lọc hiện tại
            </div>
            {canCreateCandidate && (
              <div className="pt-1 flex flex-wrap items-center justify-center gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  leftIcon={<Upload className="w-3.5 h-3.5 text-[#2E7D32]" />}
                  onClick={openImportModal}
                >
                  Import từ Excel
                </Button>
                <Button
                  variant="primary"
                  size="sm"
                  leftIcon={<Plus className="w-3.5 h-3.5" />}
                  onClick={openCreateModal}
                >
                  Thêm ứng cử viên
                </Button>
              </div>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1260px] text-xs text-[#1F2937]">
              <thead className="bg-[#F8FAFC] text-[11px] uppercase tracking-wider text-[#475569] font-bold border-b border-[#E2E8F0]">
                <tr>
                  <th className="text-center px-3 py-3 w-12">STT</th>
                  <SortableTh
                    label="Ứng cử viên & SĐT"
                    sortKey="fullName"
                    sort={sort}
                    onSort={handleSort}
                    className="px-4 py-3"
                  />
                  <SortableTh
                    label="Đơn vị tiếp nhận"
                    sortKey="unit"
                    sort={sort}
                    onSort={handleSort}
                    className="px-4 py-3"
                  />
                  <SortableTh
                    label="Nguồn ứng viên"
                    sortKey="source"
                    sort={sort}
                    onSort={handleSort}
                    className="px-4 py-3 min-w-[180px]"
                  />
                  <th className="text-left px-4 py-3 min-w-[200px]">Ghi chú (Marketing)</th>
                  <SortableTh
                    label="Trạng thái hồ sơ"
                    sortKey="status"
                    sort={sort}
                    onSort={handleSort}
                    className="px-4 py-3 whitespace-nowrap"
                  />
                  <th className="text-left px-4 py-3 min-w-[220px]">Liên hệ &amp; Kết quả (Nhân sự)</th>
                  <SortableTh
                    label="Ngày nhập"
                    sortKey="createdAt"
                    sort={sort}
                    onSort={handleSort}
                    className="px-4 py-3 whitespace-nowrap"
                  />
                  <th className="text-right px-4 py-3 whitespace-nowrap sticky right-0 bg-[#F8FAFC] z-20 shadow-[-6px_0_12px_-4px_rgba(0,0,0,0.06)]">
                    Thao tác
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9]">
                {paginatedItems.map((c, idx) => {
                  const meta = STATUS_META[c.status] || STATUS_META.CANDIDATE_PENDING;
                  const StatusIcon = meta.icon;
                  const isPending = c.status === 'CANDIDATE_PENDING';
                  const isSubmitted = c.status === 'CANDIDATE_SUBMITTED';
                  const isCreatedToday =
                    Boolean(todayVNDisplay) && formatVNDate(c.createdAt, '') === todayVNDisplay;

                  const canEditInfo =
                    isSystemAdmin || isMarketingManager || (isMarketingStaff && isPending);

                  const canDelete =
                    isSystemAdmin ||
                    (isMarketing &&
                      isPending &&
                      isCreatedToday &&
                      (isMarketingManager || !c.createdById || c.createdById === currentUser?.id));

                  const prefillEmployeeHref = `/employees?prefillCandidate=1&fullName=${encodeURIComponent(
                    c.fullName || ''
                  )}&phone=${encodeURIComponent(c.phone || '')}${
                    c.branchId ? `&branchId=${encodeURIComponent(c.branchId)}` : ''
                  }${c.branch?.name ? `&workArea=${encodeURIComponent(c.branch.name)}` : ''}`;

                  return (
                    <tr
                      key={c.id}
                      onDoubleClick={() => openDetailModal(c)}
                      title="Nhấp đúp hoặc bấm Chi tiết để xem thông tin đầy đủ & lịch sử thao tác"
                      className="hover:bg-[#F1F8E9]/50 group align-top"
                    >
                      <td className="px-3 py-3 text-center font-mono text-[#64748B]">
                        {(currentPage - 1) * pageSize + idx + 1}
                      </td>

                      <td className="px-4 py-3 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => openDetailModal(c)}
                          title="Xem chi tiết ứng viên & lịch sử thao tác của các user"
                          className="font-bold text-[#0F172A] hover:text-[#2E7D32] hover:underline text-xs text-left cursor-pointer"
                        >
                          {c.fullName}
                        </button>
                        <div className="mt-1 inline-flex items-center gap-1.5">
                          <a
                            href={`tel:${c.phone}`}
                            className="px-2 py-0.5 rounded bg-[#F1F5F9] hover:bg-[#E2E8F0] text-[#0F172A] font-mono font-semibold text-[11px]"
                            title="Gọi điện thoại"
                          >
                            {c.phone}
                          </a>
                          <button
                            type="button"
                            onClick={() => copyPhone(c.phone)}
                            title="Sao chép số điện thoại"
                            className="p-1 rounded text-[#64748B] hover:text-[#0F172A] hover:bg-[#F1F5F9] cursor-pointer"
                          >
                            <Copy className="w-3 h-3" />
                          </button>
                        </div>
                      </td>

                      <td className="px-4 py-3">
                        {c.branch?.name ? (
                          <div className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-[#F1F8E9] text-[#2E7D32] border border-[#C5E1A5] font-bold text-[11px]">
                            <span>CN {c.branch.name}</span>
                            {c.branch.code && (
                              <span className="font-mono text-[10px] opacity-80">({c.branch.code})</span>
                            )}
                          </div>
                        ) : null}
                        <div className="text-[11px] text-[#475569] mt-1 font-medium">
                          {c.company?.name || '—'}
                        </div>
                      </td>

                      <td className="px-4 py-3 max-w-[220px]">
                        {c.source ? (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-sky-50 text-sky-900 border border-sky-200 font-semibold text-[11px] leading-snug">
                            <Megaphone className="w-3 h-3 text-[#0288D1] shrink-0" />
                            <span className="break-words">{c.source}</span>
                          </span>
                        ) : (
                          <span className="text-[#94A3B8] italic">—</span>
                        )}
                        {c.createdByName && (
                          <div className="text-[11px] text-[#64748B] mt-1">
                            Người nhập: <span className="font-semibold text-[#334155]">{c.createdByName}</span>
                          </div>
                        )}
                      </td>

                      <td className="px-4 py-3 max-w-[250px]">
                        {c.marketingNotes ? (
                          <div className="text-[#1F2937] whitespace-pre-line break-words leading-relaxed">
                            {c.marketingNotes}
                          </div>
                        ) : (
                          <span className="text-[#94A3B8] italic">Không có ghi chú</span>
                        )}
                      </td>

                      <td className="px-4 py-3 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border font-bold text-[11px] ${meta.badgeClass}`}
                        >
                          <StatusIcon className="w-3.5 h-3.5 shrink-0" />
                          <span>{meta.label}</span>
                        </span>
                        {isSubmitted && (
                          <div className="text-[10px] font-bold text-[#2E7D32] mt-1">
                            ✓ Đã tính tỉ lệ thành công
                          </div>
                        )}
                      </td>

                      <td className="px-4 py-3 max-w-[260px]">
                        {c.hrNotes ? (
                          <div className="text-[#0F172A] whitespace-pre-line break-words leading-relaxed">
                            {c.hrNotes}
                          </div>
                        ) : (
                          <span className="text-[#94A3B8] italic">
                            {isPending ? 'Chưa liên hệ' : 'Chưa có ghi chú nhân sự'}
                          </span>
                        )}
                        {c.handledByName && (
                          <div className="text-[11px] text-[#64748B] mt-1">
                            NS xử lý: <span className="font-semibold text-[#334155]">{c.handledByName}</span>
                          </div>
                        )}
                        {c.submittedAt ? (
                          <div className="text-[10px] font-mono text-[#2E7D32] mt-0.5">
                            Nộp HS: {formatVNDateTime(c.submittedAt)}
                          </div>
                        ) : c.contactedAt ? (
                          <div className="text-[10px] font-mono text-[#64748B] mt-0.5">
                            Liên hệ: {formatVNDateTime(c.contactedAt)}
                          </div>
                        ) : null}
                      </td>

                      <td className="px-4 py-3 whitespace-nowrap font-mono text-[11px] text-[#475569]">
                        {formatVNDateTime(c.createdAt)}
                      </td>

                      <td className="px-4 py-3 text-right whitespace-nowrap sticky right-0 bg-white group-hover:bg-[#F1F8E9] shadow-[-6px_0_12px_-4px_rgba(0,0,0,0.06)] z-10">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => openDetailModal(c)}
                            title="Xem chi tiết ứng viên & nhật ký thao tác của các user"
                            className="h-8 px-2.5 rounded-md border border-[#CBD5E1] bg-white hover:bg-[#F1F8E9] hover:border-[#8BC34A] text-[#334155] hover:text-[#1B5E20] font-semibold text-xs inline-flex items-center gap-1 transition cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5 text-[#2E7D32]" />
                            <span>Chi tiết</span>
                          </button>

                          {!isReadOnlyDirector && (
                            <>
                              {canUpdateCandidateStatus && (
                                <button
                                  type="button"
                                  onClick={() => openStatusModal(c)}
                                  className="h-8 px-2.5 rounded-md bg-[#8BC34A] hover:bg-[#7CB342] text-[#0F1F0E] border border-[#7CB342] font-bold text-xs inline-flex items-center gap-1 transition cursor-pointer shadow-2xs"
                                >
                                  <PhoneCall className="w-3.5 h-3.5" />
                                  <span>Đổi trạng thái</span>
                                </button>
                              )}

                              {canCreateEmployeeFromCandidate && isSubmitted && (
                                <Link
                                  href={prefillEmployeeHref}
                                  title="Mở biểu mẫu tiếp nhận Hồ sơ Nhân viên với sẵn Họ tên, SĐT & Chi nhánh"
                                  className="h-8 px-2.5 rounded-md bg-[#F1F8E9] hover:bg-[#DCEDC8] text-[#1B5E20] border border-[#AED581] font-bold text-xs inline-flex items-center gap-1 transition"
                                >
                                  <span>Tạo HS NV</span>
                                  <ArrowUpRight className="w-3.5 h-3.5" />
                                </Link>
                              )}

                              {canEditInfo ? (
                                <button
                                  type="button"
                                  onClick={() => openEditModal(c)}
                                  title="Chỉnh sửa thông tin ứng viên"
                                  className="h-8 px-2 rounded-md border border-[#CBD5E1] bg-white hover:bg-[#F8FAFC] text-[#334155] font-semibold inline-flex items-center gap-1 cursor-pointer"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                  {isMarketing && <span>Sửa</span>}
                                </button>
                              ) : (
                                isMarketing && (
                                  <span className="px-2 py-1 rounded bg-[#F8FAFC] text-[#64748B] border border-[#E2E8F0] text-[11px] font-medium">
                                    NS đang xử lý
                                  </span>
                                )
                              )}

                              {canDelete && (
                                <button
                                  type="button"
                                  onClick={() => handleDeleteCandidate(c)}
                                  title="Xóa ứng cử viên"
                                  className="h-8 px-2 rounded-md border border-red-200 bg-white hover:bg-red-50 text-red-600 cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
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
          totalItems={sortedItems.length}
          currentPage={currentPage}
          pageSize={pageSize}
          onPageChange={setCurrentPage}
          onPageSizeChange={(size) => {
            setPageSize(size);
            setCurrentPage(1);
          }}
        />
      </div>

      {/* Modal 1: Thêm / Chỉnh sửa Ứng cử viên (Marketing / Admin) */}
      <ModalShell
        open={showFormModal}
        onClose={() => setShowFormModal(false)}
        icon={UserPlus}
        title={editingCandidate ? 'Chỉnh sửa thông tin Ứng cử viên' : 'Thêm Ứng cử viên mới'}
        subtitle={
          editingCandidate
            ? `${editingCandidate.fullName} (${editingCandidate.phone})`
            : 'Trạng thái mặc định khi tạo mới: Chưa nộp hồ sơ'
        }
        size="md"
        footer={
          <>
            <Button variant="secondary" onClick={() => setShowFormModal(false)}>
              Hủy
            </Button>
            <Button variant="primary" isLoading={savingForm} onClick={handleSaveCandidateForm as any}>
              {editingCandidate ? 'Lưu thay đổi' : 'Tạo Ứng cử viên'}
            </Button>
          </>
        }
      >
        <form onSubmit={handleSaveCandidateForm} className="space-y-4 text-xs">
          {formError && <AlertBanner variant="danger">{formError}</AlertBanner>}

          <div>
            <label className="block font-semibold text-[#1F2937] mb-1">
              Chọn Đơn vị tiếp nhận (Chi nhánh / Công ty) <span className="text-[#DC2626]">*</span>
            </label>
            <SearchableSelect
              required
              value={formUnitValue}
              options={unitSelectOptions}
              onChange={(val) => setFormUnitValue(val || '')}
              placeholder="-- Chọn Chi nhánh / Đơn vị nhân sự liên hệ --"
            />
            <p className="mt-1 text-[11px] text-[#64748B]">
              Ứng viên sẽ được chuyển trực tiếp và báo chuông thông báo cho Nhân sự đơn vị được chọn.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-[#1F2937] mb-1">
                Họ và tên ứng viên <span className="text-[#DC2626]">*</span>
              </label>
              <input
                required
                value={formFullName}
                onChange={(e) => setFormFullName(e.target.value)}
                placeholder="VD: NGUYỄN VĂN A"
                className="nt-input uppercase"
              />
            </div>

            <div>
              <label className="block font-semibold text-[#1F2937] mb-1">
                Số điện thoại <span className="text-[#DC2626]">*</span>
              </label>
              <input
                required
                type="tel"
                value={formPhone}
                onChange={(e) => setFormPhone(e.target.value)}
                placeholder="VD: 0901234567"
                className="nt-input font-mono"
              />
            </div>
          </div>

          <div>
            <label className="block font-semibold text-[#1F2937] mb-1">
              Nguồn ứng viên (Fanpage / Kênh tuyển dụng)
            </label>
            <input
              type="text"
              list="candidate-source-suggestions"
              value={formSource}
              onChange={(e) => setFormSource(e.target.value)}
              placeholder="Chọn bên dưới hoặc nhập nguồn (VD: Facebook Tập đoàn Nam Thắng...)"
              className="nt-input"
            />
            <datalist id="candidate-source-suggestions">
              {sourceSuggestions.map((src) => (
                <option key={src} value={src} />
              ))}
            </datalist>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {DEFAULT_SOURCE_SUGGESTIONS.map((src) => {
                const active = formSource.trim() === src;
                return (
                  <button
                    key={src}
                    type="button"
                    onClick={() => setFormSource(active ? '' : src)}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-semibold border transition cursor-pointer ${
                      active
                        ? 'bg-[#8BC34A] text-[#0F1F0E] border-[#7CB342]'
                        : 'bg-[#F8FAFC] text-[#334155] border-[#CBD5E1] hover:bg-[#F1F8E9] hover:border-[#AED581]'
                    }`}
                  >
                    {src}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label className="block font-semibold text-[#1F2937] mb-1">
              Ghi chú bổ sung (Vị trí ứng tuyển, hạng bằng lái, khu vực...)
            </label>
            <textarea
              rows={3}
              value={formMarketingNotes}
              onChange={(e) => setFormMarketingNotes(e.target.value)}
              placeholder="VD: Có bằng B2, muốn chạy xe điện ca ngày..."
              className="w-full rounded-md border border-[#CBD5E1] px-3 py-2 text-xs text-[#0F172A] focus:outline-none focus:ring-2 focus:ring-[#8BC34A]"
            />
          </div>

          {!editingCandidate && (
            <div className="rounded-lg bg-amber-50 border border-amber-200 px-3 py-2.5 flex items-center justify-between">
              <span className="font-semibold text-amber-900">Trạng thái khởi tạo mặc định:</span>
              <span className="px-2.5 py-0.5 rounded-md bg-white border border-amber-300 text-amber-800 font-bold">
                Chưa nộp hồ sơ
              </span>
            </div>
          )}
        </form>
      </ModalShell>

      {/* Modal 2: Import Ứng cử viên từ File Excel */}
      <ModalShell
        open={showImportModal}
        onClose={() => setShowImportModal(false)}
        icon={Upload}
        title="Import danh sách Ứng cử viên từ File Excel"
        subtitle="Hỗ trợ nhập hàng loạt ứng viên cho nhiều đơn vị cùng lúc (Tự động báo chuông cho từng đơn vị)"
        size="md"
        footer={
          <>
            <Button variant="secondary" onClick={() => setShowImportModal(false)}>
              Đóng
            </Button>
            <Button
              variant="primary"
              isLoading={importingExcel}
              disabled={!importFile}
              onClick={handleImportSubmit as any}
            >
              Tiến hành Import
            </Button>
          </>
        }
      >
        <form onSubmit={handleImportSubmit} className="space-y-4 text-xs">
          {importError && <AlertBanner variant="danger">{importError}</AlertBanner>}

          <div className="rounded-xl bg-[#F1F8E9] border border-[#C5E1A5] p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-0.5">
              <div className="font-bold text-[#1B5E20]">Bước 1: Tải File Excel mẫu chuẩn</div>
              <p className="text-[11px] text-[#33691E]">
                Cột <strong>Đơn vị tiếp nhận *</strong> và <strong>Nguồn ứng viên</strong> trong file mẫu đều đã gắn sẵn mũi tên Dropdown để chọn nhanh.
              </p>
            </div>
            <Button
              variant="secondary"
              size="sm"
              isLoading={downloadingTemplate}
              leftIcon={<FileSpreadsheet className="w-3.5 h-3.5 text-[#0288D1]" />}
              onClick={handleDownloadTemplate}
            >
              Tải Excel mẫu
            </Button>
          </div>

          <div>
            <label className="block font-bold text-[#0F172A] mb-1.5">
              Bước 2: Chọn File Excel (.xlsx) đã điền danh sách ứng viên <span className="text-[#DC2626]">*</span>
            </label>
            <input
              ref={fileInputRef}
              type="file"
              accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              onChange={(e) => {
                setImportFile(e.target.files?.[0] || null);
                setImportError('');
                setImportResult(null);
              }}
              className="w-full text-xs text-[#334155] bg-white border border-[#CBD5E1] rounded-xl p-2.5 file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-bold file:bg-[#8BC34A] file:text-[#0F1F0E] hover:file:bg-[#7CB342] cursor-pointer"
            />
            {importFile && (
              <p className="mt-1.5 text-[11px] font-mono text-[#2E7D32] font-semibold">
                ✓ Đã chọn file: {importFile.name}
              </p>
            )}
          </div>

          {importResult && (
            <div className="space-y-2.5">
              <div className="rounded-xl bg-[#F1F8E9] border border-[#8BC34A] p-3 text-[#1B5E20]">
                <div className="font-bold text-sm">
                  ✓ Đã Import thành công {importResult.importedCount} / {importResult.totalProcessed} dòng!
                </div>
                <div className="text-[11px] mt-0.5">
                  Tất cả ứng viên mới đã được chuyển về đúng đơn vị với trạng thái <strong>Chưa nộp hồ sơ</strong>.
                </div>
              </div>

              {importResult.skippedDuplicates.length > 0 && (
                <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 space-y-1.5">
                  <div className="font-bold text-amber-900">
                    Bỏ qua {importResult.skippedDuplicates.length} dòng trùng SĐT đang chờ xử lý:
                  </div>
                  <div className="max-h-32 overflow-y-auto space-y-1 text-[11px] text-amber-800">
                    {importResult.skippedDuplicates.map((d, idx) => (
                      <div key={idx}>
                        • Dòng <strong>{d.rowNumber}</strong>: {d.fullName} ({d.phone}) — {d.unitLabel}: {d.reason}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {importResult.errors.length > 0 && (
                <div className="rounded-xl bg-red-50 border border-red-200 p-3 space-y-1.5">
                  <div className="font-bold text-red-800">
                    {importResult.errors.length} dòng chưa hợp lệ (vui lòng kiểm tra lại):
                  </div>
                  <div className="max-h-36 overflow-y-auto space-y-1 text-[11px] text-red-700">
                    {importResult.errors.map((err, idx) => (
                      <div key={idx}>
                        • Dòng <strong>{err.rowNumber}</strong>
                        {err.fullName ? ` (${err.fullName})` : ''}: {err.reason}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </form>
      </ModalShell>

      {/* Modal 3: Nhân sự Đơn vị Liên hệ & Chuyển Trạng thái */}
      <ModalShell
        open={Boolean(statusTarget)}
        onClose={() => setStatusTarget(null)}
        icon={PhoneCall}
        title="Cập nhật Trạng thái Liên hệ & Nộp hồ sơ"
        subtitle={
          statusTarget
            ? `${statusTarget.fullName} — SĐT: ${statusTarget.phone} (${
                statusTarget.branch?.name
                  ? `CN ${statusTarget.branch.name}`
                  : statusTarget.company?.name || ''
              })`
            : ''
        }
        size="md"
        footer={
          <>
            <Button variant="secondary" onClick={() => setStatusTarget(null)}>
              Hủy
            </Button>
            <Button variant="primary" isLoading={savingStatus} onClick={handleSaveStatusUpdate as any}>
              Lưu trạng thái
            </Button>
          </>
        }
      >
        {statusTarget && (
          <form onSubmit={handleSaveStatusUpdate} className="space-y-4 text-xs">
            {statusError && <AlertBanner variant="danger">{statusError}</AlertBanner>}

            {(statusTarget.source || statusTarget.marketingNotes) && (
              <div className="rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] p-3 space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] font-bold text-[#475569]">
                    Thông tin nguồn từ Marketing ({statusTarget.createdByName || 'Marketing'}):
                  </span>
                  {statusTarget.source && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-sky-50 text-sky-900 border border-sky-200 font-semibold text-[11px]">
                      <Megaphone className="w-3 h-3 text-[#0288D1]" />
                      <span>{statusTarget.source}</span>
                    </span>
                  )}
                </div>
                {statusTarget.marketingNotes && (
                  <div className="text-[#0F172A] whitespace-pre-line">{statusTarget.marketingNotes}</div>
                )}
              </div>
            )}

            <div>
              <label className="block font-bold text-[#0F172A] mb-2">
                Chọn trạng thái xử lý của Nhân sự đơn vị <span className="text-[#DC2626]">*</span>
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {(
                  [
                    'CANDIDATE_PENDING',
                    'CANDIDATE_CONTACTED',
                    'CANDIDATE_SUBMITTED',
                    'CANDIDATE_INTERVIEW_FAILED',
                    'CANDIDATE_REJECTED',
                  ] as CandidateStatusCode[]
                ).map((code) => {
                  const opt = STATUS_META[code];
                  const Icon = opt.icon;
                  const selected = nextStatusValue === code;
                  return (
                    <button
                      key={code}
                      type="button"
                      onClick={() => setNextStatusValue(code)}
                      className={`text-left rounded-lg border p-3 transition cursor-pointer ${
                        selected
                          ? opt.cardActiveClass
                          : 'border-[#E2E8F0] bg-white hover:bg-[#F8FAFC]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-[#0F172A] flex items-center gap-1.5">
                          <Icon className="w-4 h-4 shrink-0" />
                          <span>{opt.label}</span>
                        </span>
                        {code === 'CANDIDATE_SUBMITTED' && (
                          <span className="px-1.5 py-0.5 rounded bg-[#8BC34A] text-[#0F1F0E] text-[10px] font-extrabold">
                            + Thành công
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-[#475569] mt-1 leading-snug">{opt.desc}</p>
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label className="block font-semibold text-[#1F2937] mb-1">
                Ghi chú kết quả liên hệ / hẹn nộp hồ sơ của Nhân sự
              </label>
              <textarea
                rows={3}
                value={nextHrNotes}
                onChange={(e) => setNextHrNotes(e.target.value)}
                placeholder="VD: Đã gọi lúc 9h30, ứng viên hẹn sáng thứ 5 mang hồ sơ gốc đến chi nhánh..."
                className="w-full rounded-md border border-[#CBD5E1] px-3 py-2 text-xs text-[#0F172A] focus:outline-none focus:ring-2 focus:ring-[#8BC34A]"
              />
            </div>
          </form>
        )}
      </ModalShell>

      {/* Modal 4: Chi tiết Ứng cử viên & Nhật ký thao tác của các User */}
      <ModalShell
        open={Boolean(detailTarget)}
        onClose={() => setDetailTarget(null)}
        icon={History}
        title="Chi tiết Ứng cử viên & Nhật ký thao tác"
        subtitle={
          detailTarget
            ? `${detailTarget.fullName} — SĐT: ${detailTarget.phone} (${
                detailTarget.branch?.name
                  ? `CN ${detailTarget.branch.name}`
                  : detailTarget.company?.name || ''
              })`
            : ''
        }
        size="lg"
        footer={
          detailTarget ? (
            <div className="flex flex-wrap items-center justify-between gap-2 w-full">
              <div className="flex flex-wrap items-center gap-2">
                {!isReadOnlyDirector &&
                  (isSystemAdmin ||
                    isMarketingManager ||
                    (isMarketingStaff && detailTarget.status === 'CANDIDATE_PENDING')) && (
                    <Button
                      variant="secondary"
                      leftIcon={<Pencil className="w-3.5 h-3.5" />}
                      onClick={() => {
                        const target = detailTarget;
                        setDetailTarget(null);
                        openEditModal(target);
                      }}
                    >
                      Sửa thông tin
                    </Button>
                  )}

                {!isReadOnlyDirector && canUpdateCandidateStatus && (
                  <Button
                    variant="primary"
                    leftIcon={<PhoneCall className="w-3.5 h-3.5" />}
                    onClick={() => {
                      const target = detailTarget;
                      setDetailTarget(null);
                      openStatusModal(target);
                    }}
                  >
                    Đổi trạng thái
                  </Button>
                )}
              </div>

              <Button variant="secondary" onClick={() => setDetailTarget(null)}>
                Đóng
              </Button>
            </div>
          ) : null
        }
      >
        {detailTarget && (
          <div className="space-y-4 text-xs">
            {/* Khối 1: Tổng quan thông tin ứng viên */}
            {(() => {
              const curMeta = STATUS_META[detailTarget.status] || STATUS_META.CANDIDATE_PENDING;
              const CurIcon = curMeta.icon;
              return (
                <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3.5 space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-[#E2E8F0]">
                    <div className="space-y-1">
                      <div className="text-base font-bold text-[#0F172A]">{detailTarget.fullName}</div>
                      <div className="flex flex-wrap items-center gap-2">
                        <a
                          href={`tel:${detailTarget.phone}`}
                          className="px-2 py-0.5 rounded bg-white border border-[#CBD5E1] text-[#0F172A] font-mono font-bold text-xs"
                        >
                          {detailTarget.phone}
                        </a>
                        <button
                          type="button"
                          onClick={() => copyPhone(detailTarget.phone)}
                          className="px-2 py-0.5 rounded bg-white border border-[#CBD5E1] hover:bg-[#F1F5F9] text-[#475569] text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Copy className="w-3 h-3" />
                          <span>Sao chép</span>
                        </button>
                        {detailTarget.branch?.name ? (
                          <span className="px-2 py-0.5 rounded-md bg-[#F1F8E9] text-[#2E7D32] border border-[#C5E1A5] font-bold text-[11px]">
                            CN {detailTarget.branch.name}
                            {detailTarget.branch.code ? ` (${detailTarget.branch.code})` : ''}
                          </span>
                        ) : null}
                        {detailTarget.source ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white text-[#0F172A] border border-[#CBD5E1] font-semibold text-[11px]">
                            <Megaphone className="w-3 h-3 text-[#2E7D32]" />
                            <span>{detailTarget.source}</span>
                          </span>
                        ) : null}
                      </div>
                      <div className="text-[11px] text-[#475569]">
                        Đơn vị pháp nhân: <strong className="text-[#0F172A]">{detailTarget.company?.name || '—'}</strong>
                      </div>
                    </div>

                    <div className="flex flex-col items-end gap-1">
                      <span
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border font-bold text-xs ${curMeta.badgeClass}`}
                      >
                        <CurIcon className="w-4 h-4 shrink-0" />
                        <span>{curMeta.label}</span>
                      </span>
                      <span className="text-[11px] font-mono text-[#64748B]">
                        Ngày nhập: {formatVNDateTime(detailTarget.createdAt)}
                      </span>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div className="rounded-lg bg-white border border-[#E2E8F0] p-3 space-y-1">
                      <div className="text-[11px] font-bold text-[#475569] uppercase tracking-wider">
                        Thông tin nguồn (Marketing)
                      </div>
                      <div className="text-[11px] text-[#64748B]">
                        Người nhập:{' '}
                        <strong className="text-[#0F172A]">
                          {detailTarget.createdByName || 'Hệ thống'}
                        </strong>
                      </div>
                      <div className="pt-1 text-[#0F172A] whitespace-pre-line break-words">
                        {detailTarget.marketingNotes || (
                          <span className="text-[#94A3B8] italic">Không có ghi chú ban đầu</span>
                        )}
                      </div>
                    </div>

                    <div className="rounded-lg bg-white border border-[#E2E8F0] p-3 space-y-1">
                      <div className="text-[11px] font-bold text-[#2E7D32] uppercase tracking-wider">
                        Kết quả liên hệ &amp; Xử lý (Nhân sự)
                      </div>
                      <div className="text-[11px] text-[#64748B]">
                        Người xử lý gần nhất:{' '}
                        <strong className="text-[#0F172A]">
                          {detailTarget.handledByName || 'Chưa có'}
                        </strong>
                        {detailTarget.submittedAt
                          ? ` · Nộp HS: ${formatVNDateTime(detailTarget.submittedAt)}`
                          : detailTarget.contactedAt
                          ? ` · Liên hệ: ${formatVNDateTime(detailTarget.contactedAt)}`
                          : ''}
                      </div>
                      <div className="pt-1 text-[#0F172A] whitespace-pre-line break-words">
                        {detailTarget.hrNotes || (
                          <span className="text-[#94A3B8] italic">Chưa có ghi chú liên hệ</span>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })()}

            {/* Khối 2: Timeline Nhật ký thao tác của các User */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <History className="w-4 h-4 text-[#2E7D32]" />
                  <span className="font-bold text-sm text-[#0F172A]">
                    Lịch sử thao tác của các User
                  </span>
                </div>
                {!loadingDetailLogs && (
                  <span className="px-2 py-0.5 rounded-md bg-[#F1F8E9] text-[#2E7D32] border border-[#C5E1A5] font-mono font-bold text-[11px]">
                    {detailLogs.length} lượt thao tác
                  </span>
                )}
              </div>

              {detailLogsError && <AlertBanner variant="danger">{detailLogsError}</AlertBanner>}

              {loadingDetailLogs ? (
                <div className="py-8 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] flex items-center justify-center gap-2 text-[#64748B]">
                  <Loader2 className="w-4 h-4 animate-spin text-[#2E7D32]" />
                  <span>Đang tải nhật ký thao tác...</span>
                </div>
              ) : detailLogs.length === 0 ? (
                <div className="py-6 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] text-center text-[#64748B]">
                  Chưa có nhật ký thao tác nào cho ứng cử viên này.
                </div>
              ) : (
                <div className="max-h-96 overflow-y-auto pr-1">
                  <div className="relative ml-2.5 pl-4 border-l-2 border-[#C5E1A5] space-y-3 py-1">
                    {detailLogs.map((log, idx) => {
                      const eventBadge =
                        log.eventType === 'CREATE'
                          ? {
                              text: 'Tạo mới ứng viên',
                              cls: 'bg-[#F1F8E9] text-[#1B5E20] border-[#AED581]',
                            }
                          : log.eventType === 'IMPORT'
                          ? {
                              text: 'Import Excel',
                              cls: 'bg-[#F1F5F9] text-[#0F172A] border-[#CBD5E1]',
                            }
                          : log.eventType === 'STATUS_CHANGE'
                          ? {
                              text: 'Đổi trạng thái',
                              cls: 'bg-[#8BC34A] text-[#0F1F0E] border-[#7CB342]',
                            }
                          : log.eventType === 'HR_NOTE_UPDATE'
                          ? {
                              text: 'Cập nhật ghi chú xử lý',
                              cls: 'bg-white text-[#2E7D32] border-[#8BC34A]',
                            }
                          : {
                              text: 'Chỉnh sửa thông tin',
                              cls: 'bg-white text-[#334155] border-[#CBD5E1]',
                            };

                      const hasStatusDiff =
                        Boolean(log.prevStatus && log.nextStatus && log.prevStatus !== log.nextStatus);
                      const prevMeta = log.prevStatus ? STATUS_META[log.prevStatus] : null;
                      const nextMeta = log.nextStatus ? STATUS_META[log.nextStatus] : null;

                      const extraChanges = (log.changes || []).filter((ch) => {
                        if (hasStatusDiff && ch.label === 'Trạng thái hồ sơ') return false;
                        if (log.hrNotes && ch.label === 'Ghi chú liên hệ (NS)') return false;
                        return true;
                      });

                      return (
                        <div
                          key={log.id || idx}
                          className="relative rounded-xl border border-[#E2E8F0] bg-white p-3 shadow-2xs"
                        >
                          <span
                            className={`absolute -left-[23px] top-3.5 w-3 h-3 rounded-full border-2 border-white shadow-2xs ${
                              idx === 0 ? 'bg-[#2E7D32]' : 'bg-[#8BC34A]'
                            }`}
                          />

                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span
                                className={`px-2 py-0.5 rounded-md border text-[10px] font-bold ${eventBadge.cls}`}
                              >
                                {eventBadge.text}
                              </span>
                              <span className="font-bold text-[#0F172A]">{log.actorName}</span>
                              {log.actorUsername && (
                                <span className="font-mono text-[11px] text-[#64748B]">
                                  @{log.actorUsername}
                                </span>
                              )}
                              {log.actorRoleLabel && (
                                <span className="px-1.5 py-0.5 rounded bg-[#F8FAFC] border border-[#E2E8F0] text-[#475569] text-[10px] font-semibold">
                                  {log.actorRoleLabel}
                                </span>
                              )}
                            </div>

                            <span className="font-mono text-[11px] text-[#475569] font-semibold">
                              {formatVNDateTime(log.createdAt)}
                            </span>
                          </div>

                          {hasStatusDiff && prevMeta && nextMeta && (
                            <div className="mt-2 flex flex-wrap items-center gap-1.5">
                              <span
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[11px] font-semibold ${prevMeta.badgeClass}`}
                              >
                                {prevMeta.label}
                              </span>
                              <ArrowRight className="w-3.5 h-3.5 text-[#64748B]" />
                              <span
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[11px] font-bold ${nextMeta.badgeClass}`}
                              >
                                {nextMeta.label}
                              </span>
                            </div>
                          )}

                          {extraChanges.length > 0 ? (
                            <div className="mt-2 space-y-1 rounded-lg bg-[#F8FAFC] border border-[#F1F5F9] px-2.5 py-2">
                              {extraChanges.map((ch, cIdx) => (
                                <div key={cIdx} className="text-[11px] text-[#334155] break-words">
                                  <span className="font-semibold text-[#0F172A]">{ch.label}:</span>{' '}
                                  {ch.from !== undefined ? (
                                    <>
                                      <span className="text-[#64748B] line-through">{ch.from}</span>{' '}
                                      <span className="text-[#64748B]">→</span>{' '}
                                      <span className="font-semibold text-[#1B5E20]">{ch.to}</span>
                                    </>
                                  ) : (
                                    <span className="text-[#0F172A]">{ch.to}</span>
                                  )}
                                </div>
                              ))}
                            </div>
                          ) : (
                            !hasStatusDiff &&
                            log.message && (
                              <div className="mt-1.5 text-[11px] text-[#334155] leading-relaxed">
                                {log.message}
                              </div>
                            )
                          )}

                          {log.hrNotes && (
                            <div className="mt-2 rounded-lg bg-[#F1F8E9]/60 border border-[#C5E1A5] px-2.5 py-2 text-[11px] text-[#0F172A] whitespace-pre-line break-words">
                              <span className="font-bold text-[#2E7D32]">Ghi chú xử lý: </span>
                              {log.hrNotes}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </ModalShell>
    </div>
  );
}
