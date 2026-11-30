'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { SearchBar } from '@/components/ui/SearchBar';
import { SortableTh } from '@/components/ui/SortableTh';
import { sortRows, toggleSortState, type SortState } from '@/lib/table-sort';
import { cachedFetchJson } from '@/lib/client-cache';
import {
  Shirt,
  Plus,
  AlertTriangle,
  X,
  ArrowRightLeft,
  PackagePlus,
  ShieldCheck,
  Inbox,
  History,
  UserCheck,
  Search,
  ArrowLeft,
  Layers,
  PackageCheck,
  Boxes,
  FileText,
  CheckCircle2,
  Download,
  Trash2,
  Calendar,
  SlidersHorizontal,
  Eye,
  ExternalLink,
} from 'lucide-react';
import ItemTransferManager from '@/components/ItemTransferManager';
import TablePagination from '@/components/TablePagination';
import { SearchableSelect } from '@/components/ui/SearchableSelect';
import { DateInput } from '@/components/ui/DateInput';
import { useConfirm } from '@/components/ui/ConfirmDialog';
import { formatVNDateTime } from '@/lib/date-format';
import { clearClientCache } from '@/lib/client-cache';

function getTodayVNYMD(): string {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const map: Record<string, string> = {};
  for (const p of parts) {
    if (p.type !== 'literal') map[p.type] = p.value;
  }
  return `${map.year}-${map.month}-${map.day}`;
}

function getRecordVNDateYMD(dateStr?: string | null, createdAt?: Date | string | null): string {
  if (dateStr && /^\d{4}-\d{2}-\d{2}/.test(String(dateStr).trim())) {
    return String(dateStr).trim().slice(0, 10);
  }
  if (createdAt) {
    const d = new Date(createdAt);
    if (!Number.isNaN(d.getTime())) {
      const parts = new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Asia/Ho_Chi_Minh',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).formatToParts(d);
      const map: Record<string, string> = {};
      for (const p of parts) {
        if (p.type !== 'literal') map[p.type] = p.value;
      }
      return `${map.year}-${map.month}-${map.day}`;
    }
  }
  return '';
}

function isDeletableSameDayTx(tx: any, isAdmin = false): boolean {
  if (!tx || !tx.id) return false;
  if (isAdmin) return true;
  if (String(tx.id).startsWith('init-')) return false;
  if (tx.type !== 'IMPORT' && tx.type !== 'ISSUE') return false;
  if (tx.type === 'IMPORT' && String(tx.notes || '').toLowerCase().includes('nhận điều chuyển')) {
    return false;
  }
  const todayVN = getTodayVNYMD();
  const createdVN = getRecordVNDateYMD(null, tx.createdAt);
  const dateVN = getRecordVNDateYMD(tx.date, null);
  return createdVN === todayVN || dateVN === todayVN;
}

function parseTransactionNotes(rawNotes: string | null | undefined): string {
  if (!rawNotes) return '';
  const trimmed = String(rawNotes).trim();
  if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
    try {
      const parsed = JSON.parse(trimmed);
      if (typeof parsed === 'object' && parsed !== null) {
        return parsed.notes ? String(parsed.notes) : '';
      }
    } catch {}
  }
  return trimmed;
}

function getTransactionTypeMeta(type: string) {
  switch (type) {
    case 'IMPORT':
      return {
        label: 'Nhập kho',
        badgeClass: 'bg-blue-50 text-blue-700 border border-blue-200',
        sign: '+',
        qtyClass: 'text-blue-700 bg-blue-50/80 border-blue-200',
      };
    case 'ISSUE':
      return {
        label: 'Cấp phát NV',
        badgeClass: 'bg-emerald-50 text-emerald-700 border border-emerald-200',
        sign: '-',
        qtyClass: 'text-amber-700 bg-amber-50/80 border-amber-200',
      };
    case 'LEGACY_ISSUE':
      return {
        label: 'Cấp phát cũ (Không trừ kho)',
        badgeClass: 'bg-slate-100 text-slate-700 border border-slate-300',
        sign: '',
        qtyClass: 'text-slate-600 bg-slate-50 border-slate-200',
      };
    case 'EXPORT':
      return {
        label: 'Xuất điều chuyển',
        badgeClass: 'bg-sky-50 text-sky-700 border border-sky-200',
        sign: '-',
        qtyClass: 'text-sky-700 bg-sky-50/80 border-sky-200',
      };
    case 'RETURN':
      return {
        label: 'Hoàn nhập kho',
        badgeClass: 'bg-teal-50 text-teal-700 border border-teal-200',
        sign: '+',
        qtyClass: 'text-teal-700 bg-teal-50/80 border-teal-200',
      };
    default:
      return {
        label: type || 'Khác',
        badgeClass: 'bg-slate-100 text-slate-700 border border-slate-200',
        sign: '',
        qtyClass: 'text-slate-800 bg-slate-100 border-slate-200',
      };
  }
}

export default function UniformsPage() {
  const { confirm, showAlert, showToast } = useConfirm();
  const [isAdminUser, setIsAdminUser] = useState(false);
  const [isDirector, setIsDirector] = useState(false);
  const [activeTab, setActiveTab] = useState<'INVENTORY' | 'LOW_STOCK' | 'HISTORY'>('INVENTORY');
  const [transferModalTrigger, setTransferModalTrigger] = useState(0);
  const [historyFilterType, setHistoryFilterType] = useState<string>('ALL');
  const [historySearch, setHistorySearch] = useState<string>('');
  const [historyFromDate, setHistoryFromDate] = useState<string>('');
  const [historyToDate, setHistoryToDate] = useState<string>('');
  const [deletingTxId, setDeletingTxId] = useState<string | null>(null);
  const [previewTx, setPreviewTx] = useState<any | null>(null);
  const [historyPage, setHistoryPage] = useState(1);
  const [historyPageSize, setHistoryPageSize] = useState(50);
  const [groupHistoryPage, setGroupHistoryPage] = useState(1);
  const [groupHistoryPageSize, setGroupHistoryPageSize] = useState(50);
  const [uniforms, setUniforms] = useState<any[]>([]);
  const [branchTransfers, setBranchTransfers] = useState<any[]>([]);
  const [branches, setBranches] = useState<any[]>([]);
  const [selectedBranch, setSelectedBranch] = useState('');
  const [showModal, setShowModal] = useState(false);
  const [selectedGroupKey, setSelectedGroupKey] = useState<string | null>(null);
  const [actionTargetGroupKey, setActionTargetGroupKey] = useState<string | null>(null);
  const [groupHistoryTab, setGroupHistoryTab] = useState<'IMPORT' | 'TRANSFER' | 'ISSUE'>('IMPORT');
  const [transactionType, setTransactionType] = useState<'IMPORT' | 'ISSUE' | null>(null);
  const [employees, setEmployees] = useState<any[]>([]);
  const [categories, setCategories] = useState<any[]>([]);
  const [transactionError, setTransactionError] = useState('');
  const [modalError, setModalError] = useState('');
  const [submittingModal, setSubmittingModal] = useState(false);

  const [transactionData, setTransactionData] = useState({
    itemId: '',
    employeeId: '',
    size: 'M',
    quantity: 1,
    date: new Date().toISOString().slice(0, 10),
    notes: '',
  });

  const [formData, setFormData] = useState({
    categoryId: '',
    size: 'M',
    quantity: 10,
    minStock: 5,
    customItemCode: '',
    date: new Date().toISOString().slice(0, 10),
    notes: '',
  });

  const [importItems, setImportItems] = useState<
    Array<{
      key: string;
      categoryId: string;
      size: string;
      quantity: number;
      minStock: number;
      notes: string;
    }>
  >([]);

  const [issueRows, setIssueRows] = useState<
    Array<{
      key: string;
      employeeId: string;
      itemId: string;
      quantity: number;
      notes: string;
    }>
  >([]);

  // Available uniform variants with stock > 0 in current branch
  const availableStockVariants = useMemo(() => {
    if (!Array.isArray(uniforms)) return [];
    return uniforms
      .filter((u) => u && Number(u.currentStock) > 0)
      .sort((a, b) => {
        const nameCmp = String(a.itemName || '').localeCompare(String(b.itemName || ''), 'vi');
        if (nameCmp !== 0) return nameCmp;
        return String(a.size || '').localeCompare(String(b.size || ''), 'vi');
      });
  }, [uniforms]);

  // Filter out parent group categories (categories that have child items under them)
  const importableCategories = useMemo(() => {
    if (!Array.isArray(categories)) return [];
    const parentIdsSet = new Set(categories.map((c) => c?.parentId).filter(Boolean));
    return categories.filter((cat) => cat && !parentIdsSet.has(cat.id));
  }, [categories]);

  const notifyNavbarStatsRefresh = () => {
    clearClientCache();
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('hrms:refresh-notifications'));
    }
  };

  const fetchUniforms = (refreshNotif = false) => {
    if (!selectedBranch) {
      setUniforms([]);
      setBranchTransfers([]);
      return;
    }
    fetch(`/api/uniforms?branchId=${encodeURIComponent(selectedBranch)}`)
      .then((res) => res.json())
      .then((data) => {
        setUniforms(Array.isArray(data) ? data : []);
        if (refreshNotif) notifyNavbarStatsRefresh();
      })
      .catch(() => setUniforms([]));

    fetch(`/api/item-transfers?branchId=${encodeURIComponent(selectedBranch)}&type=UNIFORM`)
      .then((res) => res.json())
      .then((data) => setBranchTransfers(Array.isArray(data) ? data : []))
      .catch(() => setBranchTransfers([]));
  };

  useEffect(() => {
    let urlBranchId = '';
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const tabParam = params.get('tab');
      urlBranchId = params.get('branchId') || '';
      if (tabParam === 'LOW_STOCK' || tabParam === 'HISTORY' || tabParam === 'INVENTORY') {
        setActiveTab(tabParam);
      } else if (tabParam === 'TRANSFERS') {
        setActiveTab('INVENTORY');
      }
    }

    fetch('/api/auth/me')
      .then((res) => res.json())
      .then((me) => {
        const isAdm = Boolean(
          me?.user?.isSystemAdmin ||
            me?.currentRole === 'SYSTEM_ADMIN' ||
            me?.currentRole === 'COMPANY_ADMIN'
        );
        setIsAdminUser(isAdm);
        setIsDirector(
          Boolean(
            me?.user &&
              !me.user.isSystemAdmin &&
              (me.user.roleInCompany === 'DIRECTOR' || me.user.roleInCompany === 'SUPERVISORY_BOARD')
          )
        );
      })
      .catch(() => {});

    fetch('/api/branches')
      .then((res) => res.json())
      .then((data) => {
        const list = Array.isArray(data) ? data : [];
        setBranches(list);
        if (urlBranchId && list.some((b: any) => b.id === urlBranchId)) {
          setSelectedBranch(urlBranchId);
        } else {
          setSelectedBranch((current) => current || list[0]?.id || '');
        }
      })
      .catch(() => setBranches([]));

    const handleSelectUniformTab = (e: Event) => {
      const detail = (e as CustomEvent)?.detail;
      if (detail?.tab) setActiveTab(detail.tab);
      if (detail?.branchId) setSelectedBranch(detail.branchId);
    };
    window.addEventListener('hrms:select-uniform-tab', handleSelectUniformTab);

    cachedFetchJson('/api/employees?compact=true', 60000)
      .then((data) => setEmployees(Array.isArray(data) ? data : []))
      .catch(() => setEmployees([]));

    cachedFetchJson('/api/catalogs?type=UNIFORM_TYPE', 60000)
      .then((data) => {
        const cats = Array.isArray(data) ? data : [];
        setCategories(cats);
        const parentIdsSet = new Set(cats.map((c: any) => c?.parentId).filter(Boolean));
        const validImportables = cats.filter((cat: any) => cat && !parentIdsSet.has(cat.id));

        if (validImportables.length > 0) {
          const firstCat = validImportables[0];
          const defaultSize = firstCat.hasSizes ? (firstCat.allowedSizes?.[0] || 'M') : 'Freesize';
          setFormData((prev) => ({ ...prev, categoryId: firstCat.id, size: defaultSize }));
        }
      })
      .catch(() => setCategories([]));

    return () => window.removeEventListener('hrms:select-uniform-tab', handleSelectUniformTab);
  }, []);

  useEffect(() => {
    fetchUniforms();
  }, [selectedBranch]);

  // Aggregate branch uniform items into group cards by standardized item name
  const uniformGroups = useMemo(() => {
    const groups = new Map<string, any>();
    if (!Array.isArray(uniforms)) return [];

    for (const item of uniforms) {
      if (!item) continue;
      const itemName = String(item.itemName || 'Đồng phục').trim();
      const key = itemName.toLowerCase();
      const outgoing = (Array.isArray(item.transactions) ? item.transactions : [])
        .filter((transaction: any) => ['EXPORT', 'ISSUE'].includes(transaction?.type))
        .reduce((sum: number, transaction: any) => sum + (Number(transaction?.quantity) || 0), 0);
      const incoming = (Array.isArray(item.transactions) ? item.transactions : [])
        .filter((transaction: any) => ['IMPORT', 'RETURN'].includes(transaction?.type))
        .reduce((sum: number, transaction: any) => sum + (Number(transaction?.quantity) || 0), 0);
      const initialStock = Math.max(0, (Number(item.currentStock) || 0) + outgoing - incoming);

      const group = groups.get(key) || {
        key,
        categoryId: item.categoryId || null,
        name: itemName,
        unit: item.unit || 'Bộ',
        totalImported: 0,
        totalExported: 0,
        remaining: 0,
        minStock: 0,
        variants: [],
        transactions: [],
      };

      group.totalImported += initialStock + incoming;
      group.totalExported += outgoing;
      group.remaining += Number(item.currentStock) || 0;
      group.minStock = Math.max(group.minStock, Number(item.minStock) || 0);

      group.variants.push(item);
      if (Array.isArray(item.transactions) && item.transactions.length > 0) {
        const enrichedTxs = item.transactions.map((tx: any) => ({
          ...tx,
          itemName: itemName,
          itemCode: item.itemCode,
          size: item.size || 'Freesize',
          unit: item.unit || 'Bộ',
        }));
        group.transactions.push(...enrichedTxs);
      }

      if (initialStock > 0) {
        const createdDateStr = item.createdAt
          ? new Date(item.createdAt).toISOString().slice(0, 10)
          : new Date().toISOString().slice(0, 10);
        group.transactions.push({
          id: `init-${item.id}`,
          type: 'IMPORT',
          quantity: initialStock,
          date: createdDateStr,
          createdAt: item.createdAt || createdDateStr,
          handlerName: 'Quản trị viên / Khởi tạo kho',
          notes: `Nhập kho đợt đầu (${itemName} - Size ${item.size || 'Freesize'})`,
          itemName: itemName,
          itemCode: item.itemCode,
          size: item.size || 'Freesize',
          unit: item.unit || 'Bộ',
        });
      }

      groups.set(key, group);
    }

    const resultGroups = Array.from(groups.values());
    const hasDateFilter = Boolean(historyFromDate || historyToDate);
    for (const g of resultGroups) {
      g.transactions.sort(
        (a: any, b: any) => new Date(b.createdAt || b.date).getTime() - new Date(a.createdAt || a.date).getTime()
      );
      if (hasDateFilter) {
        const filteredTxs = g.transactions.filter((tx: any) => {
          const ymd = getRecordVNDateYMD(tx.date, tx.createdAt);
          if (!ymd) return true;
          if (historyFromDate && ymd < historyFromDate) return false;
          if (historyToDate && ymd > historyToDate) return false;
          return true;
        });
        g.totalImported = filteredTxs
          .filter((tx: any) => ['IMPORT', 'RETURN'].includes(tx.type))
          .reduce((sum: number, tx: any) => sum + (Number(tx.quantity) || 0), 0);
        g.totalExported = filteredTxs
          .filter((tx: any) => ['EXPORT', 'ISSUE'].includes(tx.type))
          .reduce((sum: number, tx: any) => sum + (Number(tx.quantity) || 0), 0);
      }
    }
    return resultGroups;
  }, [uniforms, historyFromDate, historyToDate]);

  const branchSummary = useMemo(() => {
    return uniformGroups.reduce(
      (acc, g) => {
        acc.totalTypes += 1;
        acc.totalImported += g.totalImported;
        acc.totalExported += g.totalExported;
        acc.totalRemaining += g.remaining;
        return acc;
      },
      { totalTypes: 0, totalImported: 0, totalExported: 0, totalRemaining: 0 }
    );
  }, [uniformGroups]);

  // Danh sách các mặt hàng / kích cỡ có số lượng tồn kho thấp dưới mức quy định (currentStock < minStock)
  const lowStockVariants = useMemo(() => {
    const list: any[] = [];
    for (const group of uniformGroups) {
      for (const v of group.variants || []) {
        const current = Number(v.currentStock) || 0;
        const min = Number(v.minStock) || group.minStock || 5;
        if (current < min) {
          list.push({
            id: v.id,
            groupKey: group.key,
            groupObj: group,
            itemName: group.name,
            size: v.size || 'Freesize',
            unit: v.unit || group.unit || 'Bộ',
            currentStock: current,
            minStock: min,
            shortage: Math.max(1, min - current),
            isOutOfStock: current <= 0,
          });
        }
      }
    }
    return list.sort((a, b) => a.currentStock - b.currentStock);
  }, [uniformGroups]);

  const selectedGroup = useMemo(() => {
    if (!selectedGroupKey) return null;
    return uniformGroups.find((g) => g.key === selectedGroupKey) || null;
  }, [uniformGroups, selectedGroupKey]);

  const activeTransactionGroup = useMemo(() => {
    const targetKey = actionTargetGroupKey || selectedGroupKey;
    if (!targetKey) return null;
    return uniformGroups.find((g) => g.key === targetKey) || null;
  }, [uniformGroups, actionTargetGroupKey, selectedGroupKey]);

  // Flatten all transactions across the branch for the History Log tab
  const allBranchTransactions = useMemo(() => {
    const all: any[] = [];
    for (const group of uniformGroups) {
      if (Array.isArray(group.transactions)) {
        all.push(...group.transactions);
      }
    }
    all.sort((a, b) => new Date(b.createdAt || b.date).getTime() - new Date(a.createdAt || a.date).getTime());
    return all.filter((tx) => {
      if (historyFilterType !== 'ALL' && tx.type !== historyFilterType) return false;
      const ymd = getRecordVNDateYMD(tx.date, tx.createdAt);
      if (historyFromDate && ymd && ymd < historyFromDate) return false;
      if (historyToDate && ymd && ymd > historyToDate) return false;
      if (historySearch.trim()) {
        const q = historySearch.trim().toLowerCase();
        const handler = String(tx.handlerName || '').toLowerCase();
        const empName = String(tx.employee?.fullName || '').toLowerCase();
        const empCode = String(tx.employee?.employeeCode || '').toLowerCase();
        const item = String(tx.itemName || '').toLowerCase();
        const noteText = parseTransactionNotes(tx.notes).toLowerCase();
        return (
          handler.includes(q) ||
          empName.includes(q) ||
          empCode.includes(q) ||
          item.includes(q) ||
          noteText.includes(q)
        );
      }
      return true;
    });
  }, [uniformGroups, historyFilterType, historySearch, historyFromDate, historyToDate]);

  useEffect(() => {
    setHistoryPage(1);
  }, [selectedBranch, historyFilterType, historySearch, historyFromDate, historyToDate]);

  useEffect(() => {
    setGroupHistoryPage(1);
  }, [selectedGroupKey, groupHistoryTab, historyFromDate, historyToDate]);

  const handleDeleteTransaction = async (tx: any) => {
    if (!tx?.id || !isDeletableSameDayTx(tx, isAdminUser) || deletingTxId) return;
    const typeLabel =
      tx.type === 'IMPORT' || tx.type === 'RETURN'
        ? 'nhập kho'
        : tx.type === 'EXPORT'
        ? 'điều chuyển'
        : 'cấp phát';
    const confirmMsg =
      tx.type === 'IMPORT' || tx.type === 'RETURN'
        ? `Xác nhận xóa lệnh NHẬP KHO:\n- Mặt hàng: ${tx.itemName} (Size ${tx.size || 'Freesize'})\n- Số lượng: +${tx.quantity} ${tx.unit || 'Bộ'}\n\nTồn kho sẽ tự động trừ lại ${tx.quantity} ${tx.unit || 'Bộ'}.`
        : tx.type === 'EXPORT'
        ? `Xác nhận xóa lệnh ĐIỀU CHUYỂN:\n- Mặt hàng: ${tx.itemName} (Size ${tx.size || 'Freesize'})\n- Số lượng: -${tx.quantity} ${tx.unit || 'Bộ'}\n\nTồn kho sẽ tự động cộng trả lại ${tx.quantity} ${tx.unit || 'Bộ'}.`
        : `Xác nhận xóa lệnh CẤP PHÁT:\n- Mặt hàng: ${tx.itemName} (Size ${tx.size || 'Freesize'})\n- Số lượng: -${tx.quantity} ${tx.unit || 'Bộ'}\n\nTồn kho sẽ tự động cộng trả lại ${tx.quantity} ${tx.unit || 'Bộ'}.`;

    const ok = await confirm({
      title: `Xóa lệnh ${typeLabel}`,
      message: confirmMsg,
      confirmText: 'Xác nhận xóa',
      variant: 'danger',
    });
    if (!ok) return;

    setDeletingTxId(tx.id);
    try {
      const res = await fetch(`/api/uniforms/transactions?id=${encodeURIComponent(tx.id)}`, {
        method: 'DELETE',
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        await showAlert({
          title: 'Không thể xóa dòng lịch sử',
          message: data?.error || `Không thể xóa dòng lịch sử ${typeLabel}`,
          variant: 'danger',
        });
        return;
      }
      showToast(`Đã xóa lệnh ${typeLabel}`);
      fetchUniforms(true);
    } catch {
      await showAlert({
        title: 'Lỗi kết nối',
        message: 'Lỗi kết nối máy chủ khi xóa dòng lịch sử',
        variant: 'danger',
      });
    } finally {
      setDeletingTxId(null);
    }
  };

  const handleDeleteTransferRecord = async (t: any) => {
    if (!t?.id || !isAdminUser || deletingTxId) return;
    const ok = await confirm({
      title: 'Xóa lệnh điều chuyển đồng phục',
      message: `Xác nhận xóa lệnh ĐIỀU CHUYỂN:\n- Mặt hàng: ${t.itemName}\n- Số lượng: ${t.quantity}\n- Trạng thái: ${t.status}\n\nTồn kho của kho gửi và kho nhận sẽ được tự động hoàn trả tương ứng.`,
      confirmText: 'Xác nhận xóa',
      variant: 'danger',
    });
    if (!ok) return;

    setDeletingTxId(t.id);
    try {
      const res = await fetch(`/api/item-transfers/${encodeURIComponent(t.id)}`, {
        method: 'DELETE',
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        await showAlert({
          title: 'Không thể xóa lệnh điều chuyển',
          message: data?.error || 'Không thể xóa lệnh điều chuyển đồng phục',
          variant: 'danger',
        });
        return;
      }
      showToast('Đã xóa lệnh điều chuyển đồng phục');
      fetchUniforms(true);
    } catch {
      await showAlert({
        title: 'Lỗi kết nối',
        message: 'Lỗi kết nối máy chủ khi xóa lệnh điều chuyển',
        variant: 'danger',
      });
    } finally {
      setDeletingTxId(null);
    }
  };

  const handleExportExcel = (itemName?: string) => {
    const targetBranch = selectedBranch || branches[0]?.id;
    if (!targetBranch) return;
    const params = new URLSearchParams();
    params.set('branchId', targetBranch);
    if (itemName) params.set('itemName', itemName);
    if (historyFromDate) params.set('fromDate', historyFromDate);
    if (historyToDate) params.set('toDate', historyToDate);
    window.location.href = `/api/uniforms/export?${params.toString()}`;
  };

  const handleExportChecklist = () => {
    const targetBranch = selectedBranch || branches[0]?.id;
    if (!targetBranch) return;
    const params = new URLSearchParams();
    params.set('branchId', targetBranch);
    params.set('mode', 'checklist');
    window.location.href = `/api/uniforms/export?${params.toString()}`;
  };

  const handleExportImportMinutes = () => {
    const targetBranch = selectedBranch || branches[0]?.id;
    if (!targetBranch) return;
    const itemsPayload = importItems
      .map((row) => {
        const cat = Array.isArray(categories)
          ? categories.find((c) => c && c.id === row.categoryId)
          : null;
        if (!cat) return null;
        return {
          groupName: cat.parent?.name || 'Đồng phục / Phụ kiện',
          itemName: cat.name,
          size: row.size || 'Freesize',
          unit: cat.name?.toLowerCase().includes('bộ') || cat.name?.toLowerCase().includes('vải') ? 'Bộ' : 'Cái',
          quantity: Number(row.quantity) || 0,
          notes: row.notes?.trim() || formData.notes?.trim() || '',
        };
      })
      .filter(Boolean);

    const params = new URLSearchParams();
    params.set('branchId', targetBranch);
    params.set('mode', 'import-minutes');
    if (formData.date) params.set('date', formData.date);
    if (formData.notes) params.set('notes', formData.notes);
    params.set('items', JSON.stringify(itemsPayload));
    window.location.href = `/api/uniforms/export?${params.toString()}`;
  };

  const handleExportIssueMinutes = () => {
    const targetBranch = selectedBranch || branches[0]?.id;
    if (!targetBranch) return;
    const itemsPayload = issueRows
      .map((row) => {
        const emp = eligibleEmployeesForIssuance.find((e) => e.id === row.employeeId);
        const variant = availableStockVariants.find((v) => v.id === row.itemId);
        if (!variant && !emp) return null;
        return {
          employeeCode: emp?.employeeCode || '',
          employeeName: emp?.fullName || '',
          itemName: variant?.itemName || '',
          size: variant?.size || 'Freesize',
          unit: variant?.unit || 'Bộ',
          quantity: Number(row.quantity) || 1,
          notes: row.notes?.trim() || transactionData.notes?.trim() || '',
        };
      })
      .filter(Boolean);

    const params = new URLSearchParams();
    params.set('branchId', targetBranch);
    params.set('mode', 'issue-minutes');
    if (transactionData.date) params.set('date', transactionData.date);
    if (transactionData.notes) params.set('notes', transactionData.notes);
    params.set('items', JSON.stringify(itemsPayload));
    window.location.href = `/api/uniforms/export?${params.toString()}`;
  };

  const [historySort, setHistorySort] = useState<SortState | null>(null);
  const handleHistorySort = (key: string) => {
    setHistorySort((prev) => toggleSortState(prev, key, 'asc'));
    setHistoryPage(1);
  };

  const sortedBranchTransactions = useMemo(
    () =>
      sortRows(allBranchTransactions, historySort, {
        date: (tx) => tx.date || tx.createdAt || '',
        type: (tx) => tx.type || '',
        itemName: (tx) => tx.itemName || '',
        size: (tx) => tx.size || '',
        quantity: (tx) => Number(tx.quantity || 0),
        handlerName: (tx) => tx.handlerName || '',
        employeeName: (tx) => tx.employee?.fullName || '',
      }),
    [allBranchTransactions, historySort]
  );

  const paginatedBranchTransactions = useMemo(() => {
    return sortedBranchTransactions.slice((historyPage - 1) * historyPageSize, historyPage * historyPageSize);
  }, [sortedBranchTransactions, historyPage, historyPageSize]);

  const eligibleEmployeesForIssuance = useMemo(() => {
    if (!Array.isArray(employees)) return [];
    const blockedStatuses = [
      'NO_CONTRACT',
      'DEBT_CHECKING',
      'DEBT_CLEARED',
      'PENDING_DEBT',
      'RESIGNED',
      'TERMINATED',
      'NGHỈ VIỆC',
      'ĐANG XÁC NHẬN CÔNG NỢ',
    ];
    return employees.filter((emp) => {
      if (!emp) return false;
      const st = String(emp.status || '').trim().toUpperCase();
      if (blockedStatuses.includes(st)) return false;
      if (Array.isArray(emp.contracts) && emp.contracts.length > 0) {
        return emp.contracts.some((c: any) => c?.status === 'ACTIVE');
      }
      return st !== 'NO_CONTRACT';
    });
  }, [employees]);

  const [transactionFile, setTransactionFile] = useState<File | null>(null);
  const [createFile, setCreateFile] = useState<File | null>(null);
  const [submittingTransaction, setSubmittingTransaction] = useState(false);

  const [minStockModalGroup, setMinStockModalGroup] = useState<any | null>(null);
  const [minStockEdits, setMinStockEdits] = useState<Record<string, number>>({});
  const [bulkMinStock, setBulkMinStock] = useState<number>(5);
  const [savingMinStock, setSavingMinStock] = useState(false);
  const [minStockError, setMinStockError] = useState('');

  const openMinStockModal = (groupObj: any) => {
    if (!groupObj || !Array.isArray(groupObj.variants)) return;
    const initialMap: Record<string, number> = {};
    let defaultBulk = 5;
    groupObj.variants.forEach((v: any, idx: number) => {
      const val = Number(v.minStock) ?? 5;
      initialMap[v.id] = val;
      if (idx === 0) defaultBulk = val;
    });
    setMinStockEdits(initialMap);
    setBulkMinStock(defaultBulk);
    setMinStockError('');
    setMinStockModalGroup(groupObj);
  };

  const handleSaveMinStock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!minStockModalGroup) return;
    setSavingMinStock(true);
    setMinStockError('');
    try {
      const variantsPayload = (minStockModalGroup.variants || []).map((v: any) => ({
        id: v.id,
        minStock: Math.max(0, Math.floor(Number(minStockEdits[v.id] ?? v.minStock ?? 5))),
      }));

      const res = await fetch('/api/uniforms', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ variants: variantsPayload }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data?.error || 'Không thể cập nhật số lượng cảnh báo tồn kho');
      }
      setMinStockModalGroup(null);
      fetchUniforms(true);
    } catch (err: any) {
      setMinStockError(err.message || 'Lỗi khi lưu số lượng cảnh báo tồn kho');
    } finally {
      setSavingMinStock(false);
    }
  };

  const openTransaction = (type: 'IMPORT' | 'ISSUE', targetGroup?: any, preferredSize?: string) => {
    const groupObj = targetGroup || selectedGroup;
    if (!groupObj) return;

    const groupCat = Array.isArray(categories)
      ? categories.find(
          (c) =>
            c &&
            (c.id === groupObj?.categoryId ||
              (c.name && groupObj?.name && c.name.toLowerCase() === groupObj.name.toLowerCase()))
        )
      : null;

    const validVariant = groupObj?.variants?.find((v: any) => v.currentStock > 0) || groupObj?.variants?.[0];
    const importSize =
      preferredSize ||
      (groupCat
        ? groupCat.hasSizes
          ? (groupCat.allowedSizes?.[0] || validVariant?.size || 'M')
          : 'Freesize'
        : (validVariant?.size || 'M'));

    if (type === 'IMPORT') {
      setModalError('');
      setCreateFile(null);
      if (!selectedBranch && branches.length > 0) {
        setSelectedBranch(branches[0].id);
      }
      const catId = groupCat?.id || importableCategories[0]?.id || '';
      setFormData({
        categoryId: catId,
        size: importSize,
        quantity: 10,
        minStock: Number(groupObj?.minStock) || 5,
        customItemCode: '',
        date: new Date().toISOString().slice(0, 10),
        notes: '',
      });
      setImportItems([
        {
          key: `row-${Date.now()}-0`,
          categoryId: catId,
          size: importSize,
          quantity: 10,
          minStock: Number(groupObj?.minStock) || 5,
          notes: '',
        },
      ]);
      setShowModal(true);
      return;
    }

    setActionTargetGroupKey(groupObj.key);
    setTransactionError('');
    setTransactionFile(null);
    const defaultItemId = validVariant?.id || availableStockVariants[0]?.id || '';
    const defaultEmployeeId = eligibleEmployeesForIssuance[0]?.id || '';
    setTransactionData({
      itemId: defaultItemId,
      employeeId: defaultEmployeeId,
      size: importSize,
      quantity: 1,
      date: new Date().toISOString().slice(0, 10),
      notes: '',
    });
    setIssueRows([
      {
        key: `issue-${Date.now()}-0`,
        employeeId: defaultEmployeeId,
        itemId: defaultItemId,
        quantity: 1,
        notes: '',
      },
    ]);
    setTransactionType(type);
  };

  const addIssueRow = () => {
    setIssueRows((prev) => [
      ...prev,
      {
        key: `issue-${Date.now()}-${prev.length}`,
        employeeId: '',
        itemId: '',
        quantity: 1,
        notes: '',
      },
    ]);
  };

  const removeIssueRow = (key: string) => {
    setIssueRows((prev) => (prev.length > 1 ? prev.filter((r) => r.key !== key) : prev));
  };

  const updateIssueRow = (key: string, patch: Partial<(typeof issueRows)[number]>) => {
    setIssueRows((prev) =>
      prev.map((r) => {
        if (r.key !== key) return r;
        const updated = { ...r, ...patch };
        if (patch.itemId !== undefined) {
          const itemObj = availableStockVariants.find((v) => v.id === patch.itemId);
          if (itemObj && updated.quantity > itemObj.currentStock) {
            updated.quantity = Math.max(1, itemObj.currentStock);
          }
        }
        return updated;
      })
    );
  };

  const openCreateModal = () => {
    setModalError('');
    setCreateFile(null);
    if (!selectedBranch && branches.length > 0) {
      setSelectedBranch(branches[0].id);
    }
    const firstCat = importableCategories[0];
    const defaultSize = firstCat
      ? firstCat.hasSizes
        ? (firstCat.allowedSizes?.[0] || 'M')
        : 'Freesize'
      : 'M';

    setFormData({
      categoryId: firstCat?.id || '',
      size: defaultSize,
      quantity: 10,
      minStock: 5,
      customItemCode: '',
      date: new Date().toISOString().slice(0, 10),
      notes: '',
    });
    setImportItems([
      {
        key: `row-${Date.now()}-0`,
        categoryId: firstCat?.id || '',
        size: defaultSize,
        quantity: 10,
        minStock: 5,
        notes: '',
      },
    ]);
    setShowModal(true);
  };

  const addImportItemRow = () => {
    const lastRow = importItems[importItems.length - 1];
    const fallbackCat =
      (lastRow && importableCategories.find((c) => c.id === lastRow.categoryId)) || importableCategories[0];
    let defaultSize = 'Freesize';
    if (fallbackCat?.hasSizes) {
      const usedSizesForCat = new Set(
        importItems.filter((r) => r.categoryId === fallbackCat.id).map((r) => r.size)
      );
      const nextAvailableSize = (fallbackCat.allowedSizes || []).find(
        (sz: string) => !usedSizesForCat.has(sz)
      );
      defaultSize = nextAvailableSize || fallbackCat.allowedSizes?.[0] || 'M';
    }
    setImportItems((prev) => [
      ...prev,
      {
        key: `row-${Date.now()}-${prev.length}`,
        categoryId: fallbackCat?.id || '',
        size: defaultSize,
        quantity: 10,
        minStock: lastRow?.minStock ?? 5,
        notes: '',
      },
    ]);
  };

  const removeImportItemRow = (key: string) => {
    setImportItems((prev) => (prev.length > 1 ? prev.filter((r) => r.key !== key) : prev));
  };

  const updateImportItemRow = (key: string, patch: Partial<(typeof importItems)[number]>) => {
    setImportItems((prev) =>
      prev.map((r) => (r.key === key ? { ...r, ...patch } : r))
    );
  };

  const submitTransaction = async (e: React.FormEvent) => {
    e.preventDefault();
    setTransactionError('');

    if (!transactionFile) {
      setTransactionError(
        transactionType === 'ISSUE'
          ? 'Khi cấp phát đồng phục BẮT BUỘC phải đính kèm biên bản bàn giao.'
          : 'Khi nhập kho đồng phục BẮT BUỘC phải đính kèm chứng từ / biên bản nhập kho.'
      );
      return;
    }

    const validIssueRows = issueRows.filter(
      (r) => r.employeeId && r.itemId && Number(r.quantity) > 0
    );

    if (transactionType === 'ISSUE' && validIssueRows.length === 0) {
      setTransactionError('Vui lòng chọn ít nhất 1 nhân viên, loại đồng phục / kích cỡ và số lượng hợp lệ.');
      return;
    }

    setSubmittingTransaction(true);

    try {
      let res: Response;
      const targetBranchId = selectedBranch || branches[0]?.id;
      const groupObj = activeTransactionGroup;
      if (transactionType === 'ISSUE') {
        const payload = new FormData();
        payload.append('type', 'ISSUE');
        payload.append('branchId', targetBranchId);
        payload.append(
          'items',
          JSON.stringify(
            validIssueRows.map((r) => ({
              employeeId: r.employeeId,
              itemId: r.itemId,
              quantity: Number(r.quantity) || 1,
              notes: r.notes || '',
            }))
          )
        );
        payload.append('itemId', validIssueRows[0].itemId);
        payload.append('employeeId', validIssueRows[0].employeeId);
        payload.append('quantity', String(validIssueRows[0].quantity));
        payload.append('date', transactionData.date);
        payload.append('notes', transactionData.notes);
        if (transactionFile) {
          payload.append('file', transactionFile);
        }
        res = await fetch('/api/uniforms/transactions', {
          method: 'POST',
          body: payload,
        });
      } else {
        const payload = new FormData();
        payload.append('branchId', targetBranchId);
        if (groupObj?.categoryId) {
          payload.append('categoryId', groupObj.categoryId);
        }
        if (groupObj?.name) {
          payload.append('itemName', groupObj.name);
        }
        payload.append('size', transactionData.size);
        payload.append('quantity', String(transactionData.quantity));
        payload.append('date', transactionData.date);
        payload.append('notes', transactionData.notes);
        if (transactionFile) {
          payload.append('file', transactionFile);
        }
        res = await fetch('/api/uniforms', {
          method: 'POST',
          body: payload,
        });
      }

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Không thể lưu giao dịch');

      setTransactionType(null);
      if (transactionType === 'ISSUE') {
        showToast(`Đã cấp phát đồng phục thành công (${validIssueRows.length} mục)!`);
      }
      fetchUniforms(true);
    } catch (err: any) {
      setTransactionError(err.message || 'Lỗi khi lưu giao dịch');
    } finally {
      setSubmittingTransaction(false);
    }
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setModalError('');

    const targetBranchId = selectedBranch || branches[0]?.id;
    if (!targetBranchId) {
      setModalError('Vui lòng chọn chi nhánh hợp lệ.');
      return;
    }

    const validRows = importItems.filter((r) => r.categoryId && Number(r.quantity) > 0);
    if (validRows.length === 0) {
      setModalError('Vui lòng chọn ít nhất 1 mặt hàng đồng phục và nhập số lượng lớn hơn 0.');
      return;
    }

    if (!createFile) {
      setModalError('Khi nhập kho đồng phục BẮT BUỘC phải đính kèm chứng từ / biên bản nhập kho.');
      return;
    }

    setSubmittingModal(true);

    try {
      const payload = new FormData();
      payload.append('branchId', targetBranchId);
      payload.append('date', formData.date || new Date().toISOString().slice(0, 10));
      payload.append('notes', formData.notes || '');
      payload.append('file', createFile);
      payload.append(
        'items',
        JSON.stringify(
          validRows.map((r) => ({
            categoryId: r.categoryId,
            size: r.size,
            quantity: Number(r.quantity) || 1,
            minStock: Number(r.minStock) || 5,
            notes: r.notes || '',
          }))
        )
      );

      const res = await fetch('/api/uniforms', {
        method: 'POST',
        body: payload,
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Không thể nhập kho đồng phục');

      setShowModal(false);
      showToast(`Đã nhập kho thành công ${validRows.length} mục đồng phục!`);
      fetchUniforms(true);
    } catch (err: any) {
      setModalError(err.message || 'Lỗi khi nhập kho đồng phục');
    } finally {
      setSubmittingModal(false);
    }
  };

  const selectedCategoryObj = Array.isArray(categories) ? categories.find((c) => c && c.id === formData.categoryId) : null;

  return (
    <div className="space-y-5">
      {/* Page Header + Branch Selector */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div className="space-y-1 min-w-0">
          <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2.5 font-heading">
            <span className="w-9 h-9 rounded-xl bg-[#f1f8e9] border border-[#c5e1a5] flex items-center justify-center text-[#689f38] shrink-0">
              <Shirt className="w-5 h-5" />
            </span>
            Quản lý Kho Đồng phục
          </h1>
          <p className="text-slate-500 text-xs pl-11">
            Theo dõi tồn kho theo từng mặt hàng & kích cỡ (Size), nhập kho, điều chuyển chi nhánh và cấp phát nhân viên.
          </p>
        </div>

        <div className="flex flex-wrap xl:flex-nowrap items-center gap-2.5 shrink-0">
          <div className="flex items-center gap-2 bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-1.5">
            <span className="text-xs font-semibold text-slate-500 whitespace-nowrap">Kho chi nhánh:</span>
            <div className="w-48">
              <SearchableSelect
                size="sm"
                value={selectedBranch}
                onChange={(val) => {
                  setSelectedBranch(val);
                  setSelectedGroupKey(null);
                }}
                placeholder="-- Chọn chi nhánh --"
                options={branches.map((branch) => ({
                  value: branch.id,
                  label: `${branch.name} (${branch.code})`,
                }))}
              />
            </div>
          </div>

          {!isDirector && (
            <>
              <button
                type="button"
                onClick={() => setTransferModalTrigger((prev) => prev + 1)}
                disabled={!selectedBranch}
                className="bg-white hover:bg-slate-50 text-slate-800 border border-slate-300 font-bold px-3.5 py-2.5 rounded-xl text-xs shadow-2xs flex items-center gap-1.5 whitespace-nowrap disabled:opacity-40 transition cursor-pointer"
              >
                <ArrowRightLeft className="w-4 h-4 text-[#689f38] shrink-0" />
                Tạo Phiếu Điều Chuyển
              </button>

              <button
                type="button"
                onClick={() => openTransaction('ISSUE', uniformGroups.find((g) => g.remaining > 0) || uniformGroups[0])}
                disabled={!selectedBranch || availableStockVariants.length === 0}
                className="bg-[#f1f8e9] hover:bg-[#dcedc8] text-[#2e4619] border border-[#c5e1a5] font-bold px-3.5 py-2.5 rounded-xl text-xs shadow-2xs flex items-center gap-1.5 whitespace-nowrap disabled:opacity-40 transition cursor-pointer"
              >
                <UserCheck className="w-4 h-4 text-[#33691e] shrink-0" />
                Cấp Phát Nhân Viên
              </button>

              <button
                onClick={openCreateModal}
                disabled={!selectedBranch || importableCategories.length === 0}
                className="bg-[#8BC34A] hover:bg-[#7cb342] text-slate-950 font-bold px-3.5 py-2.5 rounded-xl text-xs shadow-sm flex items-center gap-1.5 whitespace-nowrap disabled:opacity-40 transition cursor-pointer"
              >
                <PackagePlus className="w-4 h-4 shrink-0" />
                + Nhập Kho Đồng Phục Mới
              </button>
            </>
          )}
        </div>
      </div>

      {/* Navigation Tabs + Global Date Range Filter (Từ ngày - Đến ngày) & Xuất Excel */}
      <div className="flex flex-col xl:flex-row xl:items-end justify-between gap-3 border-b border-slate-200 pb-2 xl:pb-0">
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setActiveTab('INVENTORY')}
            className={`px-4 py-2.5 font-bold text-xs rounded-t-xl transition flex items-center gap-2 cursor-pointer ${
              activeTab === 'INVENTORY'
                ? 'bg-[#33691e] text-white shadow-xs'
                : 'bg-white border border-b-0 border-slate-200 text-slate-600 hover:bg-slate-50'
            }`}
          >
            <Shirt className="w-4 h-4" />
            Tồn Kho Đồng Phục ({uniformGroups.length})
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('LOW_STOCK')}
            className={`px-4 py-2.5 font-bold text-xs rounded-t-xl transition flex items-center gap-2 cursor-pointer ${
              activeTab === 'LOW_STOCK'
                ? 'bg-amber-600 text-white shadow-xs'
                : lowStockVariants.length > 0
                ? 'bg-amber-50 border border-b-0 border-amber-300 text-amber-900 hover:bg-amber-100'
                : 'bg-white border border-b-0 border-slate-200 text-slate-600 hover:bg-slate-50'
            }`}
          >
            <AlertTriangle className={`w-4 h-4 ${activeTab === 'LOW_STOCK' ? 'text-white' : 'text-amber-600'}`} />
            <span>Cảnh Báo Tồn Thấp Dưới Định Mức</span>
            <span
              className={`px-1.5 py-0.5 rounded-full text-[10px] font-mono font-extrabold ${
                activeTab === 'LOW_STOCK'
                  ? 'bg-white/25 text-white'
                  : lowStockVariants.length > 0
                  ? 'bg-red-600 text-white'
                  : 'bg-slate-100 text-slate-600'
              }`}
            >
              {lowStockVariants.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('HISTORY')}
            className={`px-4 py-2.5 font-bold text-xs rounded-t-xl transition flex items-center gap-2 cursor-pointer ${
              activeTab === 'HISTORY'
                ? 'bg-[#33691e] text-white shadow-xs'
                : 'bg-white border border-b-0 border-slate-200 text-slate-600 hover:bg-slate-50'
            }`}
          >
            <History className="w-4 h-4" />
            Nhật Ký Nhập / Xuất / Cấp Phát ({allBranchTransactions.length})
          </button>
        </div>

        {/* Bộ chọn Từ ngày - Đến ngày & Xuất Excel ngay ngoài mục tổng */}
        <div className="flex flex-wrap items-center gap-2 xl:pb-2">
          <div className="flex items-center gap-1.5 bg-white border border-slate-200 rounded-xl px-2.5 py-1.5 text-xs shadow-2xs">
            <Calendar className="w-3.5 h-3.5 text-[#689f38]" />
            <span className="text-slate-500 font-semibold whitespace-nowrap">Từ ngày:</span>
            <DateInput
              value={historyFromDate}
              onChange={(e) => setHistoryFromDate(e.target.value)}
              className="w-[125px] bg-transparent font-bold text-slate-800 focus:outline-none cursor-pointer"
            />
          </div>
          <div className="flex items-center gap-1.5 bg-white border border-slate-200 rounded-xl px-2.5 py-1.5 text-xs shadow-2xs">
            <Calendar className="w-3.5 h-3.5 text-[#689f38]" />
            <span className="text-slate-500 font-semibold whitespace-nowrap">Đến ngày:</span>
            <DateInput
              value={historyToDate}
              onChange={(e) => setHistoryToDate(e.target.value)}
              className="w-[125px] bg-transparent font-bold text-slate-800 focus:outline-none cursor-pointer"
            />
          </div>
          {(historyFromDate || historyToDate) && (
            <button
              type="button"
              onClick={() => {
                setHistoryFromDate('');
                setHistoryToDate('');
              }}
              className="px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 font-semibold text-xs transition cursor-pointer"
            >
              Xóa lọc ngày
            </button>
          )}
          <button
            type="button"
            onClick={handleExportChecklist}
            className="px-3.5 py-1.5 rounded-xl bg-white hover:bg-[#F1F8E9] text-[#2E7D32] border border-[#8BC34A] font-bold text-xs flex items-center gap-1.5 shadow-2xs transition cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Xuất Mẫu Kiểm Kê
          </button>
          <button
            type="button"
            onClick={() => handleExportExcel(selectedGroup?.name)}
            className="px-3.5 py-1.5 rounded-xl bg-[#33691e] hover:bg-[#2e4619] text-white font-bold text-xs flex items-center gap-1.5 shadow-2xs transition cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Xuất Excel
          </button>
        </div>
      </div>

      {/* Modal Tạo Phiếu Điều Chuyển & Danh sách phiếu điều chuyển chờ nhận (nếu có) */}
      <ItemTransferManager
        defaultType="UNIFORM"
        currentBranchId={selectedBranch}
        onRefreshParent={() => fetchUniforms(true)}
        onlyPendingAndModals={true}
        openCreateTrigger={transferModalTrigger}
      />

      {activeTab === 'LOW_STOCK' ? (
        <div className="space-y-4">
          <div className="bg-amber-50/90 border border-amber-200 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-sm font-bold text-amber-950">
                  Danh sách Đồng phục & Kích cỡ (Size) có số lượng tồn thấp dưới mức quy định ({lowStockVariants.length})
                </h2>
                <p className="text-xs text-amber-800 mt-0.5">
                  Hệ thống tự động cảnh báo khi số lượng tồn kho hiện tại của bất kỳ Size nào chạm hoặc thấp hơn mức báo động tồn tối thiểu quy định.
                </p>
              </div>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-xs">
            {lowStockVariants.length === 0 ? (
              <div className="p-12 text-center space-y-2">
                <div className="w-12 h-12 rounded-full bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto">
                  <CheckCircle2 className="w-6 h-6" />
                </div>
                <div className="font-bold text-slate-800 text-sm">
                  Tất cả mặt hàng đồng phục đều đảm bảo trên định mức tồn tối thiểu
                </div>
                <p className="text-xs text-slate-400">
                  Hiện tại không có kích cỡ (Size) đồng phục nào bị thiếu hụt tại chi nhánh này.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs text-slate-700 min-w-[920px]">
                  <thead className="bg-slate-50 text-[11px] font-bold text-slate-500 uppercase border-b border-slate-200">
                    <tr>
                      <th className="px-4 py-3.5 w-14 whitespace-nowrap">STT</th>
                      <th className="px-4 py-3.5 whitespace-nowrap">Tên đồng phục</th>
                      <th className="px-4 py-3.5 text-center whitespace-nowrap">Kích cỡ (Size)</th>
                      <th className="px-4 py-3.5 text-center whitespace-nowrap">Tồn hiện tại</th>
                      <th className="px-4 py-3.5 text-center whitespace-nowrap">Mức tối thiểu quy định</th>
                      <th className="px-4 py-3.5 whitespace-nowrap">Trạng thái cảnh báo</th>
                      <th className="px-4 py-3.5 text-right whitespace-nowrap sticky right-0 bg-slate-50 shadow-[-6px_0_12px_-4px_rgba(0,0,0,0.06)] min-w-[150px] z-10">Thao tác</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {lowStockVariants.map((row, idx) => (
                      <tr key={row.id} className="group hover:bg-amber-50/30 transition">
                        <td className="px-4 py-3.5 font-mono text-slate-400">{idx + 1}</td>
                        <td className="px-4 py-3.5 whitespace-nowrap">
                          <div className="font-bold text-slate-900 text-sm flex items-center gap-2">
                            <Shirt className="w-4 h-4 text-[#689f38]" />
                            {row.itemName}
                          </div>
                        </td>
                        <td className="px-4 py-3.5 text-center whitespace-nowrap">
                          <span className="inline-flex items-center justify-center px-3 py-1 rounded-lg bg-slate-100 border border-slate-200 font-extrabold text-slate-900 text-xs">
                            Size {row.size}
                          </span>
                        </td>
                        <td className="px-4 py-3.5 text-center whitespace-nowrap">
                          <span
                            className={`inline-flex items-center px-3 py-1 rounded-lg font-mono font-extrabold text-sm border ${
                              row.isOutOfStock
                                ? 'bg-red-50 text-red-700 border-red-200'
                                : 'bg-amber-50 text-amber-800 border-amber-200'
                            }`}
                          >
                            {row.currentStock} {row.unit}
                          </span>
                        </td>
                        <td className="px-4 py-3.5 text-center font-mono font-bold text-slate-600 whitespace-nowrap">
                          ≥ {row.minStock} {row.unit}
                        </td>
                        <td className="px-4 py-3.5 whitespace-nowrap">
                          {row.isOutOfStock ? (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-red-100 text-red-800 border border-red-200">
                              <AlertTriangle className="w-3.5 h-3.5 text-red-600" />
                              Đã hết hàng (Cần nhập gấp)
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-amber-100 text-amber-900 border border-amber-200">
                              <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
                              Tồn thấp dưới mức quy định ({row.currentStock}/{row.minStock})
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3.5 text-right whitespace-nowrap space-x-2 sticky right-0 bg-white group-hover:bg-amber-50/60 shadow-[-6px_0_12px_-4px_rgba(0,0,0,0.06)] min-w-[150px] z-10">
                          {!isDirector && (
                            <>
                              <button
                                type="button"
                                onClick={() => openTransaction('IMPORT', row.groupObj, row.size)}
                                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl text-xs shadow-2xs transition cursor-pointer"
                              >
                                <Plus className="w-3.5 h-3.5" />
                                Nhập bổ sung Size {row.size}
                              </button>
                              <button
                                type="button"
                                onClick={() => openMinStockModal(row.groupObj)}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-300 font-bold rounded-xl text-xs transition cursor-pointer"
                              >
                                <SlidersHorizontal className="w-3.5 h-3.5" />
                                Sửa mức cảnh báo
                              </button>
                            </>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedGroupKey(row.groupKey);
                              setGroupHistoryTab('IMPORT');
                              setActiveTab('INVENTORY');
                            }}
                            className="inline-flex items-center gap-1 px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold rounded-xl text-xs transition cursor-pointer"
                          >
                            Xem chi tiết
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      ) : activeTab === 'HISTORY' ? (
        <div className="space-y-4">
          {/* Search & Type Filter Bar */}
          <div className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3 shadow-xs">
            <div className="flex flex-wrap items-center gap-2">
              {[
                { key: 'ALL', label: 'Tất cả thao tác' },
                { key: 'IMPORT', label: 'Nhập kho' },
                { key: 'ISSUE', label: 'Cấp phát NV' },
                { key: 'EXPORT', label: 'Xuất điều chuyển' },
              ].map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setHistoryFilterType(tab.key)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer ${
                    historyFilterType === tab.key
                      ? 'bg-[#f1f8e9] text-[#2e4619] border border-[#8BC34A]'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200 border border-transparent'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <SearchBar
              value={historySearch}
              onSearch={setHistorySearch}
              size="sm"
              placeholder="Tìm tên đồng phục, người thao tác, nhân viên nhận..."
              className="w-full lg:max-w-lg"
            />
          </div>

          {/* Transaction History Table */}
          <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-xs">
            {allBranchTransactions.length === 0 ? (
              <div className="p-12 text-center text-slate-400 text-xs">
                Chưa có nhật ký thao tác nào khớp với bộ lọc tại chi nhánh này.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs text-slate-700 min-w-[980px]">
                  <thead className="bg-slate-50 text-[11px] font-bold text-slate-500 uppercase border-b border-slate-200">
                    <tr>
                      <SortableTh label="Thời gian" sortKey="date" sort={historySort} onSort={handleHistorySort} className="px-4 py-3.5 whitespace-nowrap" />
                      <SortableTh label="Loại giao dịch" sortKey="type" sort={historySort} onSort={handleHistorySort} className="px-4 py-3.5 whitespace-nowrap" />
                      <SortableTh label="Tên đồng phục" sortKey="itemName" sort={historySort} onSort={handleHistorySort} className="px-4 py-3.5 whitespace-nowrap" />
                      <SortableTh label="Kích cỡ (Size)" sortKey="size" sort={historySort} onSort={handleHistorySort} align="center" className="px-4 py-3.5 text-center whitespace-nowrap" />
                      <SortableTh label="Số lượng" sortKey="quantity" sort={historySort} onSort={handleHistorySort} align="center" className="px-4 py-3.5 text-center whitespace-nowrap" />
                      <SortableTh label="Người thực hiện" sortKey="handlerName" sort={historySort} onSort={handleHistorySort} className="px-4 py-3.5 whitespace-nowrap" />
                      <SortableTh label="Nhân viên nhận / Ghi chú" sortKey="employeeName" sort={historySort} onSort={handleHistorySort} className="px-4 py-3.5 whitespace-nowrap" />
                      <th className="px-4 py-3.5 text-right whitespace-nowrap sticky right-0 bg-slate-50 shadow-[-6px_0_12px_-4px_rgba(0,0,0,0.06)] min-w-[160px] z-10">Chứng từ / Thao tác</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {paginatedBranchTransactions.map((tx: any) => {
                      const meta = getTransactionTypeMeta(tx.type);
                      const cleanNote = parseTransactionNotes(tx.notes);
                      const canDeleteToday = !isDirector && isDeletableSameDayTx(tx, isAdminUser);

                      return (
                        <tr key={tx.id} className="group hover:bg-slate-50/80 transition">
                          <td className="px-4 py-3.5 whitespace-nowrap font-mono font-semibold text-slate-700">
                            {formatVNDateTime(tx.date, tx.createdAt)}
                          </td>
                          <td className="px-4 py-3.5 whitespace-nowrap">
                            <span className={`inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-bold ${meta.badgeClass}`}>
                              {meta.label}
                            </span>
                          </td>
                          <td className="px-4 py-3.5 font-bold text-slate-900 text-sm whitespace-nowrap">
                            {tx.itemName}
                          </td>
                          <td className="px-4 py-3.5 text-center whitespace-nowrap">
                            <span className="inline-flex items-center justify-center px-2.5 py-1 rounded-lg bg-slate-100 border border-slate-200 font-bold text-slate-800 text-xs min-w-[44px]">
                              {tx.size || 'Freesize'}
                            </span>
                          </td>
                          <td className="px-4 py-3.5 text-center whitespace-nowrap">
                            <span className={`inline-flex items-center px-2.5 py-1 rounded-lg font-mono font-bold text-xs border ${meta.qtyClass}`}>
                              {meta.sign}{tx.quantity} {tx.unit || 'Bộ'}
                            </span>
                          </td>
                          <td className="px-4 py-3.5 whitespace-nowrap">
                            <span className="inline-flex items-center gap-1.5 font-semibold text-slate-800">
                              <UserCheck className="w-3.5 h-3.5 text-[#689f38]" />
                              {tx.handlerName || 'Quản trị viên'}
                            </span>
                          </td>
                          <td className="px-4 py-3.5 min-w-[180px]">
                            {tx.employee ? (
                              <div>
                                <strong className="text-slate-900">{tx.employee.fullName}</strong>{' '}
                                <span className="font-mono text-[11px] text-slate-500">({tx.employee.employeeCode})</span>
                                {cleanNote && <div className="text-[11px] text-slate-500 mt-0.5">{cleanNote}</div>}
                              </div>
                            ) : (
                              <span className="text-slate-600">{cleanNote || '—'}</span>
                            )}
                          </td>
                          <td className="px-4 py-3.5 text-right whitespace-nowrap space-x-1.5 sticky right-0 bg-white group-hover:bg-slate-50 shadow-[-6px_0_12px_-4px_rgba(0,0,0,0.06)] min-w-[160px] z-10">
                            {tx.docFileId ? (
                              <>
                                <button
                                  type="button"
                                  onClick={() => setPreviewTx(tx)}
                                  className="inline-flex items-center gap-1 text-[11px] text-[#33691e] hover:bg-[#dcedc8] font-bold bg-[#f1f8e9] px-2.5 py-1 rounded-lg border border-[#c5e1a5] transition cursor-pointer"
                                  title="Xem trước chứng từ / biên bản"
                                >
                                  <Eye className="w-3.5 h-3.5" />
                                  {tx.type === 'ISSUE' ? 'Xem biên bản' : 'Xem chứng từ'}
                                </button>
                                <a
                                  href={`/api/uniforms/transactions/${tx.id}/download`}
                                  className="inline-flex items-center gap-1 text-[11px] text-slate-600 hover:bg-slate-200 font-semibold bg-slate-100 px-2 py-1 rounded-lg border border-slate-200 transition"
                                  title="Tải về máy"
                                >
                                  <Download className="w-3 h-3" />
                                </a>
                              </>
                            ) : (
                              <span className="text-slate-300 text-[11px]">—</span>
                            )}
                            {canDeleteToday && (
                              <button
                                type="button"
                                disabled={deletingTxId === tx.id}
                                onClick={() => handleDeleteTransaction(tx)}
                                title="Xóa dòng lịch sử phát sinh trong ngày"
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-red-50 hover:bg-red-100 text-red-600 border border-red-200 text-[11px] font-bold transition cursor-pointer disabled:opacity-40"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                Xóa
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
            <TablePagination
              totalItems={allBranchTransactions.length}
              currentPage={historyPage}
              pageSize={historyPageSize}
              onPageChange={setHistoryPage}
              onPageSizeChange={(size) => {
                setHistoryPageSize(size);
                setHistoryPage(1);
              }}
            />
          </div>
        </div>
      ) : (
        <div className="space-y-5">
          {/* Top Branch Warehouse Summary KPIs */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
            <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-2xs flex items-center justify-between">
              <div>
                <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Mặt hàng trong kho</div>
                <div className="text-2xl font-extrabold text-slate-900 font-mono mt-1">
                  {branchSummary.totalTypes} <span className="text-xs font-semibold text-slate-500 font-sans">loại</span>
                </div>
              </div>
              <div className="w-10 h-10 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center">
                <Layers className="w-5 h-5" />
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-blue-200/80 p-4 shadow-2xs flex items-center justify-between">
              <div>
                <div className="text-[11px] font-bold text-blue-600 uppercase tracking-wider">Tổng đã nhập kho</div>
                <div className="text-2xl font-extrabold text-blue-900 font-mono mt-1">{branchSummary.totalImported}</div>
              </div>
              <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
                <PackagePlus className="w-5 h-5" />
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-amber-200/80 p-4 shadow-2xs flex items-center justify-between">
              <div>
                <div className="text-[11px] font-bold text-amber-700 uppercase tracking-wider">Tổng đã cấp / xuất</div>
                <div className="text-2xl font-extrabold text-amber-900 font-mono mt-1">{branchSummary.totalExported}</div>
              </div>
              <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center">
                <UserCheck className="w-5 h-5" />
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-emerald-200 p-4 shadow-2xs flex items-center justify-between">
              <div>
                <div className="text-[11px] font-bold text-emerald-700 uppercase tracking-wider">Hiện còn tồn kho</div>
                <div className="text-2xl font-extrabold text-emerald-800 font-mono mt-1">{branchSummary.totalRemaining}</div>
              </div>
              <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
                <Boxes className="w-5 h-5" />
              </div>
            </div>
          </div>

          {/* DETAIL VIEW OF SELECTED UNIFORM OR CLEAN INVENTORY LIST */}
          {selectedGroup ? (
            <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
              {/* Header Bar */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-5 border-b border-slate-200 bg-slate-50/70">
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setSelectedGroupKey(null)}
                    className="px-3.5 py-2 rounded-xl bg-white border border-slate-300 hover:bg-slate-100 text-slate-700 font-bold text-xs flex items-center gap-1.5 shadow-2xs transition cursor-pointer"
                  >
                    <ArrowLeft className="w-4 h-4" />
                    Quay lại danh sách
                  </button>
                  <div>
                    <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                      <Shirt className="w-5 h-5 text-[#689f38]" />
                      {selectedGroup.name}
                    </h2>
                    <p className="text-xs text-slate-500">
                      Tổng nhập: <strong>{selectedGroup.totalImported}</strong> · Đã cấp/xuất:{' '}
                      <strong>{selectedGroup.totalExported}</strong> · Hiện còn tồn:{' '}
                      <strong className="text-emerald-700">{selectedGroup.remaining} {selectedGroup.unit}</strong>
                    </p>
                  </div>
                </div>
                {!isDirector && (
                  <div className="flex flex-wrap items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => openMinStockModal(selectedGroup)}
                      className="px-3.5 py-2 bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-300 rounded-xl text-xs font-bold transition shadow-2xs cursor-pointer flex items-center gap-1.5"
                    >
                      <SlidersHorizontal className="w-4 h-4 text-amber-600" />
                      Chỉnh sửa mức cảnh báo tồn
                    </button>
                    <button
                      type="button"
                      onClick={() => openTransaction('IMPORT', selectedGroup)}
                      className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold transition shadow-xs cursor-pointer flex items-center gap-1.5"
                    >
                      <Plus className="w-4 h-4" />
                      Nhập thêm kho
                    </button>
                    <button
                      type="button"
                      disabled={selectedGroup.remaining <= 0}
                      onClick={() => openTransaction('ISSUE', selectedGroup)}
                      className="px-4 py-2 bg-[#8BC34A] hover:bg-[#7cb342] text-slate-950 font-bold rounded-xl text-xs shadow-xs disabled:opacity-40 transition cursor-pointer flex items-center gap-1.5"
                    >
                      <UserCheck className="w-4 h-4" />
                      Cấp phát nhân viên
                    </button>
                  </div>
                )}
              </div>

              <div className="p-5 space-y-6">
                {/* Clean Size Breakdown Cards (No SKU code!) */}
                <div>
                  <h3 className="font-bold text-slate-700 text-xs uppercase tracking-wider mb-3 flex items-center gap-1.5">
                    <Boxes className="w-4 h-4 text-[#689f38]" />
                    Số lượng tồn kho theo từng Kích cỡ (Size)
                  </h3>
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3">
                    {selectedGroup.variants.map((variant: any) => {
                      const hasStock = Number(variant.currentStock) > 0;
                      const minVal = Number(variant.minStock) ?? selectedGroup.minStock ?? 5;
                      const isLow = (Number(variant.currentStock) || 0) < minVal;
                      return (
                        <div
                          key={variant.id}
                          className={`rounded-xl border p-3.5 flex flex-col justify-between transition ${
                            isLow
                              ? 'bg-amber-50/70 border-amber-300'
                              : hasStock
                              ? 'bg-[#f1f8e9]/50 border-[#c5e1a5]'
                              : 'bg-slate-50 border-slate-200 opacity-60'
                          }`}
                        >
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-semibold text-slate-500">Kích cỡ</span>
                            <span className="px-2.5 py-0.5 rounded-lg bg-white border border-slate-200 font-extrabold text-slate-900 text-xs shadow-2xs">
                              Size {variant.size || 'Freesize'}
                            </span>
                          </div>
                          <div className="mt-3 pt-2 border-t border-slate-200/70 space-y-1">
                            <div className="flex items-baseline justify-between">
                              <span className="text-[11px] text-slate-500">Còn tồn:</span>
                              <span
                                className={`font-mono text-lg font-extrabold ${
                                  isLow ? 'text-amber-700' : hasStock ? 'text-[#33691e]' : 'text-slate-400'
                                }`}
                              >
                                {variant.currentStock} <span className="text-xs font-semibold font-sans">{variant.unit || 'Bộ'}</span>
                              </span>
                            </div>
                            <div className="flex items-center justify-between text-[11px] text-slate-500">
                              <span>Mức cảnh báo:</span>
                              {isDirector ? (
                                <span className="font-mono font-bold text-amber-800">
                                  &lt; {minVal} {variant.unit || 'Bộ'}
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => openMinStockModal(selectedGroup)}
                                  className="font-mono font-bold text-amber-800 hover:underline cursor-pointer"
                                  title="Nhấn để chỉnh sửa mức cảnh báo tồn kho"
                                >
                                  &lt; {minVal} {variant.unit || 'Bộ'} ✎
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* 3 History Tabs: Lịch sử Nhập kho | Lịch sử Điều chuyển | Lịch sử Cấp phát */}
                {(() => {
                  const variantIds = new Set(selectedGroup.variants.map((v: any) => v.id));
                  const variantCodes = new Set(selectedGroup.variants.map((v: any) => v.itemCode));

                  const matchesDateFilter = (dateStr?: string | null, createdAt?: any) => {
                    const ymd = getRecordVNDateYMD(dateStr, createdAt);
                    if (!ymd) return true;
                    if (historyFromDate && ymd < historyFromDate) return false;
                    if (historyToDate && ymd > historyToDate) return false;
                    return true;
                  };

                  const importLogs = selectedGroup.transactions.filter(
                    (tx: any) =>
                      tx.type === 'IMPORT' &&
                      !String(tx.notes || '').toLowerCase().includes('nhận điều chuyển') &&
                      matchesDateFilter(tx.date, tx.createdAt)
                  );

                  const issueLogs = selectedGroup.transactions.filter(
                    (tx: any) => tx.type === 'ISSUE' && matchesDateFilter(tx.date, tx.createdAt)
                  );

                  const transferTransactions = selectedGroup.transactions.filter(
                    (tx: any) =>
                      (tx.type === 'EXPORT' ||
                        tx.type === 'RETURN' ||
                        (tx.type === 'IMPORT' && String(tx.notes || '').toLowerCase().includes('nhận điều chuyển'))) &&
                      matchesDateFilter(tx.date, tx.createdAt)
                  );

                  const relatedTransfers = branchTransfers.filter(
                    (t: any) =>
                      ((t.uniformItemId && variantIds.has(t.uniformItemId)) ||
                        (t.itemCode && variantCodes.has(t.itemCode)) ||
                        String(t.itemName || '').toLowerCase().includes(selectedGroup.name.toLowerCase())) &&
                      matchesDateFilter(t.transferDate, t.createdAt)
                  );

                  return (
                    <div className="space-y-3 pt-1">
                      <div className="flex flex-col xl:flex-row xl:items-end justify-between border-b border-slate-200 gap-3 pb-2 xl:pb-0">
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() => setGroupHistoryTab('IMPORT')}
                            className={`px-4 py-2.5 rounded-t-xl text-xs font-bold flex items-center gap-2 transition cursor-pointer ${
                              groupHistoryTab === 'IMPORT'
                                ? 'bg-blue-600 text-white shadow-xs'
                                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                            }`}
                          >
                            <PackagePlus className="w-4 h-4" />
                            <span>Lịch sử Nhập kho</span>
                            <span
                              className={`px-1.5 py-0.5 rounded-full text-[10px] font-mono ${
                                groupHistoryTab === 'IMPORT' ? 'bg-white/20 text-white' : 'bg-blue-100 text-blue-800'
                              }`}
                            >
                              {importLogs.length}
                            </span>
                          </button>

                          <button
                            type="button"
                            onClick={() => setGroupHistoryTab('TRANSFER')}
                            className={`px-4 py-2.5 rounded-t-xl text-xs font-bold flex items-center gap-2 transition cursor-pointer ${
                              groupHistoryTab === 'TRANSFER'
                                ? 'bg-sky-600 text-white shadow-xs'
                                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                            }`}
                          >
                            <ArrowRightLeft className="w-4 h-4" />
                            <span>Lịch sử Điều chuyển</span>
                            <span
                              className={`px-1.5 py-0.5 rounded-full text-[10px] font-mono ${
                                groupHistoryTab === 'TRANSFER'
                                  ? 'bg-white/20 text-white'
                                  : 'bg-sky-100 text-sky-800'
                              }`}
                            >
                              {relatedTransfers.length || transferTransactions.length}
                            </span>
                          </button>

                          <button
                            type="button"
                            onClick={() => setGroupHistoryTab('ISSUE')}
                            className={`px-4 py-2.5 rounded-t-xl text-xs font-bold flex items-center gap-2 transition cursor-pointer ${
                              groupHistoryTab === 'ISSUE'
                                ? 'bg-[#689f38] text-white shadow-xs'
                                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                            }`}
                          >
                            <UserCheck className="w-4 h-4" />
                            <span>Lịch sử Cấp phát</span>
                            <span
                              className={`px-1.5 py-0.5 rounded-full text-[10px] font-mono ${
                                groupHistoryTab === 'ISSUE'
                                  ? 'bg-white/20 text-white'
                                  : 'bg-emerald-100 text-emerald-800'
                              }`}
                            >
                              {issueLogs.length}
                            </span>
                          </button>
                        </div>
                      </div>

                      {/* Tab Content: IMPORT */}
                      {groupHistoryTab === 'IMPORT' && (
                        <div className="border border-slate-200 rounded-xl overflow-hidden">
                          {importLogs.length === 0 ? (
                            <div className="p-8 text-center text-slate-400 text-xs">
                              Chưa có lịch sử nhập kho nào khớp với khoảng thời gian đã chọn.
                            </div>
                          ) : (
                            <div className="overflow-x-auto">
                              <table className="w-full text-left text-xs min-w-[850px]">
                                <thead className="bg-slate-50 font-bold text-slate-500 uppercase border-b border-slate-200 text-[11px]">
                                  <tr>
                                    <th className="p-3.5 whitespace-nowrap">Ngày / Giờ nhập</th>
                                    <th className="p-3.5 whitespace-nowrap">Tên đồng phục</th>
                                    <th className="p-3.5 text-center whitespace-nowrap">Kích cỡ (Size)</th>
                                    <th className="p-3.5 text-center whitespace-nowrap">Số lượng nhập</th>
                                    <th className="p-3.5 whitespace-nowrap">Người thao tác nhập</th>
                                    <th className="p-3.5 whitespace-nowrap">Ghi chú nhập kho</th>
                                    <th className="p-3.5 text-right whitespace-nowrap sticky right-0 bg-slate-50 shadow-[-6px_0_12px_-4px_rgba(0,0,0,0.06)] min-w-[150px] z-10">Chứng từ / Thao tác</th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100">
                                  {importLogs
                                    .slice((groupHistoryPage - 1) * groupHistoryPageSize, groupHistoryPage * groupHistoryPageSize)
                                    .map((tx: any) => {
                                      const cleanNote = parseTransactionNotes(tx.notes);
                                      const canDeleteToday = isDeletableSameDayTx(tx, isAdminUser);
                                      return (
                                        <tr key={tx.id} className="group hover:bg-slate-50">
                                          <td className="p-3.5 font-mono font-semibold text-slate-700 whitespace-nowrap">
                                            {formatVNDateTime(tx.date, tx.createdAt)}
                                          </td>
                                          <td className="p-3.5 font-bold text-slate-900 whitespace-nowrap">
                                            {selectedGroup.name}
                                          </td>
                                          <td className="p-3.5 text-center whitespace-nowrap">
                                            <span className="inline-flex items-center justify-center px-2.5 py-1 rounded-lg bg-slate-100 border border-slate-200 font-bold text-slate-800 text-xs">
                                              Size {tx.size || 'Freesize'}
                                            </span>
                                          </td>
                                          <td className="p-3.5 text-center font-mono font-bold text-blue-700 text-sm whitespace-nowrap">
                                            +{tx.quantity} {tx.unit}
                                          </td>
                                          <td className="p-3.5 whitespace-nowrap">
                                            <span className="inline-flex items-center gap-1.5 font-semibold text-slate-800 bg-blue-50/70 px-2.5 py-1 rounded-lg border border-blue-200">
                                              <UserCheck className="w-3.5 h-3.5 text-blue-600" />
                                              {tx.handlerName || 'Quản trị viên'}
                                            </span>
                                          </td>
                                          <td className="p-3.5 text-slate-600 min-w-[150px]">{cleanNote || 'Nhập kho đồng phục'}</td>
                                          <td className="p-3.5 text-right whitespace-nowrap space-x-1.5 sticky right-0 bg-white group-hover:bg-slate-50 shadow-[-6px_0_12px_-4px_rgba(0,0,0,0.06)] min-w-[150px] z-10">
                                            {tx.docFileId ? (
                                              <>
                                                <button
                                                  type="button"
                                                  onClick={() => setPreviewTx({ ...tx, itemName: selectedGroup.name })}
                                                  className="inline-flex items-center gap-1 text-[11px] text-[#33691e] hover:bg-[#dcedc8] font-bold bg-[#f1f8e9] px-2.5 py-1 rounded-lg border border-[#c5e1a5] transition cursor-pointer"
                                                  title="Xem trước chứng từ nhập kho"
                                                >
                                                  <Eye className="w-3.5 h-3.5" />
                                                  Chứng từ
                                                </button>
                                                <a
                                                  href={`/api/uniforms/transactions/${tx.id}/download`}
                                                  className="inline-flex items-center gap-1 text-[11px] text-slate-600 hover:bg-slate-200 font-semibold bg-slate-100 px-2 py-1 rounded-lg border border-slate-200 transition"
                                                  title="Tải chứng từ về máy"
                                                >
                                                  <Download className="w-3 h-3" />
                                                </a>
                                              </>
                                            ) : (
                                              <span className="text-slate-300">—</span>
                                            )}
                                            {canDeleteToday && (
                                              <button
                                                type="button"
                                                disabled={deletingTxId === tx.id}
                                                onClick={() => handleDeleteTransaction(tx)}
                                                title="Xóa dòng nhập kho phát sinh trong ngày"
                                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-red-50 hover:bg-red-100 text-red-600 border border-red-200 text-[11px] font-bold transition cursor-pointer disabled:opacity-40"
                                              >
                                                <Trash2 className="w-3.5 h-3.5" />
                                                Xóa
                                              </button>
                                            )}
                                          </td>
                                        </tr>
                                      );
                                    })}
                                </tbody>
                              </table>
                            </div>
                          )}
                          <TablePagination
                            totalItems={importLogs.length}
                            currentPage={groupHistoryPage}
                            pageSize={groupHistoryPageSize}
                            onPageChange={setGroupHistoryPage}
                            onPageSizeChange={(size) => {
                              setGroupHistoryPageSize(size);
                              setGroupHistoryPage(1);
                            }}
                          />
                        </div>
                      )}

                      {/* Tab Content: TRANSFER */}
                      {groupHistoryTab === 'TRANSFER' && (
                        <div className="border border-slate-200 rounded-xl overflow-hidden">
                          {relatedTransfers.length > 0 ? (
                            <div className="overflow-x-auto">
                              <table className="w-full text-left text-xs min-w-[850px]">
                                <thead className="bg-slate-50 font-bold text-slate-500 uppercase border-b border-slate-200 text-[11px]">
                                  <tr>
                                    <th className="p-3.5 whitespace-nowrap">Ngày / Giờ chuyển</th>
                                    <th className="p-3.5 whitespace-nowrap">Tên đồng phục</th>
                                    <th className="p-3.5 text-center whitespace-nowrap">Số lượng</th>
                                    <th className="p-3.5 whitespace-nowrap">Nơi gửi → Nơi nhận</th>
                                    <th className="p-3.5 whitespace-nowrap">Người tạo / Người xử lý</th>
                                    <th className="p-3.5 whitespace-nowrap">Trạng thái / Ghi chú</th>
                                    <th className="p-3.5 text-right whitespace-nowrap sticky right-0 bg-slate-50 shadow-[-6px_0_12px_-4px_rgba(0,0,0,0.06)] min-w-[100px] z-10">Thao tác</th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100">
                                  {relatedTransfers
                                    .slice((groupHistoryPage - 1) * groupHistoryPageSize, groupHistoryPage * groupHistoryPageSize)
                                    .map((t: any) => (
                                      <tr key={t.id} className="group hover:bg-slate-50">
                                        <td className="p-3.5 font-mono font-semibold text-slate-700 whitespace-nowrap">
                                          {formatVNDateTime(t.transferDate, t.createdAt)}
                                        </td>
                                        <td className="p-3.5 font-bold text-slate-900 whitespace-nowrap">
                                          {t.itemName}
                                        </td>
                                        <td className="p-3.5 text-center font-mono font-bold text-sky-700 text-sm whitespace-nowrap">
                                          {t.quantity}
                                        </td>
                                        <td className="p-3.5 min-w-[180px]">
                                          <div className="font-semibold text-slate-800">
                                            Từ: {t.fromBranch?.name || t.fromCompany?.name || t.fromCompanyId}
                                          </div>
                                          <div className="text-sky-700 font-semibold">
                                            Đến: {t.toBranch?.name || t.toCompany?.name || t.toCompanyId}
                                          </div>
                                        </td>
                                        <td className="p-3.5 space-y-1 min-w-[150px]">
                                          <div>
                                            <span className="text-slate-400">Tạo chuyển: </span>
                                            <strong className="text-slate-800">{t.senderName || 'Hệ thống'}</strong>
                                          </div>
                                          {t.receiverName && (
                                            <div>
                                              <span className="text-slate-400">
                                                {t.status === 'ACCEPTED'
                                                  ? 'Người nhận: '
                                                  : t.status === 'REJECTED'
                                                  ? 'Người từ chối: '
                                                  : 'Người hủy: '}
                                              </span>
                                              <strong className="text-[#33691e]">{t.receiverName}</strong>
                                            </div>
                                          )}
                                        </td>
                                        <td className="p-3.5 space-y-1 min-w-[150px]">
                                          <span
                                            className={`inline-flex px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                              t.status === 'PENDING'
                                                ? 'bg-amber-100 text-amber-800'
                                                : t.status === 'ACCEPTED'
                                                ? 'bg-emerald-100 text-emerald-800'
                                                : t.status === 'REJECTED'
                                                ? 'bg-red-100 text-red-800'
                                                : 'bg-slate-100 text-slate-600'
                                            }`}
                                          >
                                            {t.status === 'PENDING'
                                              ? 'Chờ nhận'
                                              : t.status === 'ACCEPTED'
                                              ? 'Đã nhận'
                                              : t.status === 'REJECTED'
                                              ? 'Đã từ chối'
                                              : 'Đã hủy'}
                                          </span>
                                          {t.notes && <div className="text-[11px] text-slate-500 italic">{t.notes}</div>}
                                          {t.rejectionReason && (
                                            <div className="text-[11px] text-red-600">Lý do từ chối: {t.rejectionReason}</div>
                                          )}
                                        </td>
                                        <td className="p-3.5 text-right whitespace-nowrap sticky right-0 bg-white group-hover:bg-slate-50 shadow-[-6px_0_12px_-4px_rgba(0,0,0,0.06)] min-w-[100px] z-10">
                                          {isAdminUser ? (
                                            <button
                                              type="button"
                                              disabled={deletingTxId === t.id}
                                              onClick={() => handleDeleteTransferRecord(t)}
                                              title="Xóa lệnh điều chuyển này"
                                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-red-50 hover:bg-red-100 text-red-600 border border-red-200 text-[11px] font-bold transition cursor-pointer disabled:opacity-40"
                                            >
                                              <Trash2 className="w-3.5 h-3.5" />
                                              Xóa
                                            </button>
                                          ) : (
                                            <span className="text-slate-300">—</span>
                                          )}
                                        </td>
                                      </tr>
                                    ))}
                                </tbody>
                              </table>
                            </div>
                          ) : transferTransactions.length > 0 ? (
                            <div className="overflow-x-auto">
                              <table className="w-full text-left text-xs min-w-[850px]">
                                <thead className="bg-slate-50 font-bold text-slate-500 uppercase border-b border-slate-200 text-[11px]">
                                  <tr>
                                    <th className="p-3.5 whitespace-nowrap">Ngày / Giờ</th>
                                    <th className="p-3.5 whitespace-nowrap">Loại điều chuyển</th>
                                    <th className="p-3.5 text-center whitespace-nowrap">Kích cỡ (Size)</th>
                                    <th className="p-3.5 text-center whitespace-nowrap">Số lượng</th>
                                    <th className="p-3.5 whitespace-nowrap">Người thao tác</th>
                                    <th className="p-3.5 whitespace-nowrap">Chi tiết điều chuyển</th>
                                    <th className="p-3.5 text-right whitespace-nowrap sticky right-0 bg-slate-50 shadow-[-6px_0_12px_-4px_rgba(0,0,0,0.06)] min-w-[100px] z-10">Thao tác</th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100">
                                  {transferTransactions
                                    .slice((groupHistoryPage - 1) * groupHistoryPageSize, groupHistoryPage * groupHistoryPageSize)
                                    .map((tx: any) => {
                                      const meta = getTransactionTypeMeta(tx.type);
                                      const cleanNote = parseTransactionNotes(tx.notes);
                                      const canDeleteTx = isDeletableSameDayTx(tx, isAdminUser);
                                      return (
                                        <tr key={tx.id} className="group hover:bg-slate-50">
                                          <td className="p-3.5 font-mono font-semibold text-slate-700 whitespace-nowrap">
                                            {formatVNDateTime(tx.date, tx.createdAt)}
                                          </td>
                                          <td className="p-3.5 whitespace-nowrap">
                                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${meta.badgeClass}`}>
                                              {meta.label}
                                            </span>
                                          </td>
                                          <td className="p-3.5 text-center whitespace-nowrap">
                                            <span className="px-2 py-0.5 rounded bg-slate-100 border border-slate-200 font-bold text-slate-800">
                                              Size {tx.size || 'Freesize'}
                                            </span>
                                          </td>
                                          <td className="p-3.5 text-center font-mono font-bold whitespace-nowrap">
                                            {meta.sign}{tx.quantity}
                                          </td>
                                          <td className="p-3.5 font-bold text-slate-800 whitespace-nowrap">
                                            {tx.handlerName || 'Quản trị viên'}
                                          </td>
                                          <td className="p-3.5 text-slate-600 min-w-[150px]">{cleanNote || '—'}</td>
                                          <td className="p-3.5 text-right whitespace-nowrap sticky right-0 bg-white group-hover:bg-slate-50 shadow-[-6px_0_12px_-4px_rgba(0,0,0,0.06)] min-w-[100px] z-10">
                                            {canDeleteTx ? (
                                              <button
                                                type="button"
                                                disabled={deletingTxId === tx.id}
                                                onClick={() => handleDeleteTransaction(tx)}
                                                title="Xóa lệnh điều chuyển này"
                                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-red-50 hover:bg-red-100 text-red-600 border border-red-200 text-[11px] font-bold transition cursor-pointer disabled:opacity-40"
                                              >
                                                <Trash2 className="w-3.5 h-3.5" />
                                                Xóa
                                              </button>
                                            ) : (
                                              <span className="text-slate-300">—</span>
                                            )}
                                          </td>
                                        </tr>
                                      );
                                    })}
                                </tbody>
                              </table>
                            </div>
                          ) : (
                            <div className="p-8 text-center text-slate-400 text-xs">
                              Chưa có lịch sử điều chuyển kho nào khớp với khoảng thời gian đã chọn.
                            </div>
                          )}
                          <TablePagination
                            totalItems={relatedTransfers.length || transferTransactions.length}
                            currentPage={groupHistoryPage}
                            pageSize={groupHistoryPageSize}
                            onPageChange={setGroupHistoryPage}
                            onPageSizeChange={(size) => {
                              setGroupHistoryPageSize(size);
                              setGroupHistoryPage(1);
                            }}
                          />
                        </div>
                      )}

                      {/* Tab Content: ISSUE */}
                      {groupHistoryTab === 'ISSUE' && (
                        <div className="border border-slate-200 rounded-xl overflow-hidden">
                          {issueLogs.length === 0 ? (
                            <div className="p-8 text-center text-slate-400 text-xs">
                              Chưa có lịch sử cấp phát nào khớp với khoảng thời gian đã chọn.
                            </div>
                          ) : (
                            <div className="overflow-x-auto">
                              <table className="w-full text-left text-xs min-w-[850px]">
                                <thead className="bg-slate-50 font-bold text-slate-500 uppercase border-b border-slate-200 text-[11px]">
                                  <tr>
                                    <th className="p-3.5 whitespace-nowrap">Ngày / Giờ cấp</th>
                                    <th className="p-3.5 whitespace-nowrap">Nhân viên nhận đồng phục</th>
                                    <th className="p-3.5 text-center whitespace-nowrap">Kích cỡ (Size)</th>
                                    <th className="p-3.5 text-center whitespace-nowrap">Số lượng cấp</th>
                                    <th className="p-3.5 whitespace-nowrap">Người thực hiện cấp phát</th>
                                    <th className="p-3.5 whitespace-nowrap">Ghi chú</th>
                                    <th className="p-3.5 text-right whitespace-nowrap sticky right-0 bg-slate-50 shadow-[-6px_0_12px_-4px_rgba(0,0,0,0.06)] min-w-[150px] z-10">Biên bản / Thao tác</th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100">
                                  {issueLogs
                                    .slice((groupHistoryPage - 1) * groupHistoryPageSize, groupHistoryPage * groupHistoryPageSize)
                                    .map((tx: any) => {
                                      const cleanNote = parseTransactionNotes(tx.notes);
                                      const canDeleteToday = isDeletableSameDayTx(tx, isAdminUser);
                                      return (
                                        <tr key={tx.id} className="group hover:bg-slate-50">
                                          <td className="p-3.5 font-mono font-semibold text-slate-700 whitespace-nowrap">
                                            {formatVNDateTime(tx.date, tx.createdAt)}
                                          </td>
                                          <td className="p-3.5 min-w-[180px]">
                                            {tx.employee ? (
                                              <div>
                                                <strong className="text-slate-900">{tx.employee.fullName}</strong>{' '}
                                                <span className="font-mono text-[11px] text-slate-500">
                                                  ({tx.employee.employeeCode})
                                                </span>
                                              </div>
                                            ) : (
                                              <span className="text-slate-400">—</span>
                                            )}
                                          </td>
                                          <td className="p-3.5 text-center whitespace-nowrap">
                                            <span className="inline-flex items-center justify-center px-2.5 py-1 rounded-lg bg-slate-100 border border-slate-200 font-bold text-slate-800 text-xs">
                                              Size {tx.size || 'Freesize'}
                                            </span>
                                          </td>
                                          <td className="p-3.5 text-center font-mono font-bold text-amber-700 text-sm whitespace-nowrap">
                                            -{tx.quantity} {tx.unit}
                                          </td>
                                          <td className="p-3.5 whitespace-nowrap">
                                            <span className="inline-flex items-center gap-1.5 font-semibold text-slate-800 bg-emerald-50/70 px-2.5 py-1 rounded-lg border border-emerald-200">
                                              <UserCheck className="w-3.5 h-3.5 text-emerald-600" />
                                              {tx.handlerName || 'Quản trị viên'}
                                            </span>
                                          </td>
                                          <td className="p-3.5 text-slate-600 min-w-[150px]">{cleanNote || '—'}</td>
                                          <td className="p-3.5 text-right whitespace-nowrap space-x-1.5 sticky right-0 bg-white group-hover:bg-slate-50 shadow-[-6px_0_12px_-4px_rgba(0,0,0,0.06)] min-w-[150px] z-10">
                                            {tx.docFileId ? (
                                              <>
                                                <button
                                                  type="button"
                                                  onClick={() => setPreviewTx({ ...tx, itemName: selectedGroup.name })}
                                                  className="inline-flex items-center gap-1 text-[11px] text-[#33691e] hover:bg-[#dcedc8] font-bold bg-[#f1f8e9] px-2.5 py-1 rounded-lg border border-[#c5e1a5] transition cursor-pointer"
                                                  title="Xem trước biên bản bàn giao"
                                                >
                                                  <Eye className="w-3.5 h-3.5" />
                                                  Biên bản
                                                </button>
                                                <a
                                                  href={`/api/uniforms/transactions/${tx.id}/download`}
                                                  className="inline-flex items-center gap-1 text-[11px] text-slate-600 hover:bg-slate-200 font-semibold bg-slate-100 px-2 py-1 rounded-lg border border-slate-200 transition"
                                                  title="Tải biên bản về máy"
                                                >
                                                  <Download className="w-3 h-3" />
                                                </a>
                                              </>
                                            ) : (
                                              <span className="text-slate-300">—</span>
                                            )}
                                            {canDeleteToday && (
                                              <button
                                                type="button"
                                                disabled={deletingTxId === tx.id}
                                                onClick={() => handleDeleteTransaction(tx)}
                                                title="Xóa dòng cấp phát phát sinh trong ngày"
                                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-red-50 hover:bg-red-100 text-red-600 border border-red-200 text-[11px] font-bold transition cursor-pointer disabled:opacity-40"
                                              >
                                                <Trash2 className="w-3.5 h-3.5" />
                                                Xóa
                                              </button>
                                            )}
                                          </td>
                                        </tr>
                                      );
                                    })}
                                </tbody>
                              </table>
                            </div>
                          )}
                          <TablePagination
                            totalItems={issueLogs.length}
                            currentPage={groupHistoryPage}
                            pageSize={groupHistoryPageSize}
                            onPageChange={setGroupHistoryPage}
                            onPageSizeChange={(size) => {
                              setGroupHistoryPageSize(size);
                              setGroupHistoryPage(1);
                            }}
                          />
                        </div>
                      )}
                    </div>
                  );
                })()}
              </div>
            </div>
          ) : uniformGroups.length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {uniformGroups.map((item) => {
                const lowSizes = (item.variants || []).filter(
                  (v: any) => (Number(v.currentStock) || 0) < (Number(v.minStock) || item.minStock || 5)
                );
                const isLowStock = lowSizes.length > 0;

                return (
                  <div
                    key={item.key}
                    onClick={() => {
                      setSelectedGroupKey(item.key);
                      setGroupHistoryTab('IMPORT');
                    }}
                    className="bg-white rounded-2xl border border-slate-200 p-5 shadow-2xs hover:border-[#8BC34A] hover:shadow-md transition flex flex-col justify-between cursor-pointer space-y-4"
                  >
                    <div className="space-y-3.5">
                      {/* Card Header: Uniform Name + Total Remaining */}
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-center gap-2.5">
                          <div className="w-10 h-10 rounded-xl bg-[#f1f8e9] border border-[#c5e1a5] text-[#558b2f] flex items-center justify-center shrink-0">
                            <Shirt className="w-5 h-5" />
                          </div>
                          <div>
                            <h2 className="font-bold text-slate-900 text-base leading-snug">{item.name}</h2>
                            <span className="text-[11px] text-slate-400 font-medium">
                              Tổng nhập: <strong className="text-slate-700">{item.totalImported}</strong> · Đã xuất/cấp:{' '}
                              <strong className="text-slate-700">{item.totalExported}</strong>
                            </span>
                          </div>
                        </div>

                        <div className="text-right shrink-0">
                          <div className="text-[11px] font-semibold text-slate-400 uppercase">Còn tồn</div>
                          <div
                            className={`text-xl font-extrabold font-mono ${
                              isLowStock ? 'text-amber-600' : 'text-[#33691e]'
                            }`}
                          >
                            {item.remaining} <span className="text-xs font-semibold font-sans">{item.unit}</span>
                          </div>
                        </div>
                      </div>

                      {/* Direct Size Pills right on the card (No SKU code!) */}
                      <div className="bg-slate-50/90 rounded-xl p-3 border border-slate-200/80 space-y-2">
                        <div className="text-[11px] font-bold text-slate-500 uppercase tracking-wider flex items-center justify-between gap-2">
                          <span>Tồn kho theo Kích cỡ (Size)</span>
                          {!isDirector && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                openMinStockModal(item);
                              }}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-white hover:bg-amber-50 text-slate-600 hover:text-amber-800 border border-slate-200 hover:border-amber-300 text-[10px] font-bold normal-case transition cursor-pointer shadow-2xs"
                              title="Chỉnh sửa số lượng cảnh báo tồn kho tối thiểu"
                            >
                              <SlidersHorizontal className="w-3 h-3 text-amber-600" />
                              Sửa mức cảnh báo
                            </button>
                          )}
                        </div>
                        <div className="flex flex-wrap gap-2">
                          {item.variants.map((v: any) => {
                            const current = Number(v.currentStock) || 0;
                            const min = Number(v.minStock) || item.minStock || 5;
                            const isSizeLow = current < min;
                            const hasQty = current > 0;
                            return (
                              <div
                                key={v.id}
                                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs border ${
                                  isSizeLow
                                    ? 'bg-amber-50 border-amber-300 text-amber-900 shadow-2xs'
                                    : hasQty
                                    ? 'bg-white border-slate-200 text-slate-800 shadow-2xs'
                                    : 'bg-slate-100 border-slate-200 text-slate-400'
                                }`}
                                title={`Tồn hiện tại: ${current} / Cảnh báo khi dưới: ${min}`}
                              >
                                <span className="font-bold">Size {v.size || 'Freesize'}:</span>
                                <span
                                  className={`font-mono font-extrabold ${
                                    isSizeLow ? 'text-red-600' : hasQty ? 'text-[#33691e]' : 'text-slate-400'
                                  }`}
                                >
                                  {v.currentStock}
                                </span>
                                {isSizeLow && <AlertTriangle className="w-3 h-3 text-amber-600 shrink-0" />}
                              </div>
                            );
                          })}
                        </div>
                      </div>

                      {isLowStock && (
                        <div className="bg-amber-50 text-amber-800 border border-amber-200 px-3 py-2 rounded-xl text-xs font-semibold flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                            <span className="truncate">
                              Cảnh báo tồn thấp:{' '}
                              {lowSizes.map((v: any) => `Size ${v.size || 'Freesize'} (còn ${v.currentStock}/${v.minStock ?? 5})`).join(', ')}
                            </span>
                          </div>
                          {!isDirector && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                openMinStockModal(item);
                              }}
                              className="shrink-0 text-[11px] font-bold text-amber-900 underline hover:text-amber-700 cursor-pointer"
                            >
                              Sửa định mức
                            </button>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Direct Action Buttons on Card */}
                    <div
                      className={`pt-3 border-t border-slate-100 grid ${isDirector ? 'grid-cols-1' : 'grid-cols-3'} gap-2`}
                      onClick={(e) => e.stopPropagation()}
                    >
                      {!isDirector && (
                        <>
                          <button
                            type="button"
                            onClick={() => openTransaction('IMPORT', item)}
                            className="py-2 px-2.5 bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 font-bold rounded-xl text-xs transition cursor-pointer flex items-center justify-center gap-1"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            Nhập thêm
                          </button>
                          <button
                            type="button"
                            disabled={item.remaining <= 0}
                            onClick={() => openTransaction('ISSUE', item)}
                            className="py-2 px-2.5 bg-[#f1f8e9] hover:bg-[#dcedc8] text-[#2e4619] border border-[#c5e1a5] font-bold rounded-xl text-xs transition cursor-pointer disabled:opacity-40 flex items-center justify-center gap-1"
                          >
                            <UserCheck className="w-3.5 h-3.5" />
                            Cấp phát
                          </button>
                        </>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedGroupKey(item.key);
                          setGroupHistoryTab('IMPORT');
                        }}
                        className="py-2 px-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold rounded-xl text-xs transition cursor-pointer flex items-center justify-center gap-1"
                      >
                        <History className="w-3.5 h-3.5" />
                        Lịch sử
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center space-y-4 shadow-xs">
              <div className="w-12 h-12 rounded-full bg-[#f1f8e9] text-[#689f38] flex items-center justify-center mx-auto">
                <Inbox className="w-6 h-6" />
              </div>
              <div className="space-y-1">
                <h3 className="text-base font-bold text-slate-800">Kho chi nhánh chưa có dữ liệu tồn kho</h3>
                <p className="text-xs text-slate-500 max-w-md mx-auto">
                  Chọn mặt hàng đồng phục (Áo thun, Áo sơ mi, Quần tây, Cavat, Bảng tên...) do Admin khai báo và thực hiện nhập kho đợt đầu.
                </p>
              </div>
              {!isDirector && (
                <button
                  type="button"
                  onClick={openCreateModal}
                  disabled={!selectedBranch || importableCategories.length === 0}
                  className="bg-[#8BC34A] hover:bg-[#7cb342] text-slate-950 font-bold px-5 py-2.5 rounded-xl text-xs shadow-xs inline-flex items-center gap-2 cursor-pointer disabled:opacity-40"
                >
                  <PackagePlus className="w-4 h-4" />
                  + Nhập Kho Đồng Phục Mới
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* TRANSACTION MODAL (IMPORT MORE / ISSUE TO EMPLOYEE) */}
      {transactionType && activeTransactionGroup && (
            <div className="fixed inset-0 bg-slate-900/55 flex items-center justify-center z-[60] p-4 backdrop-blur-[2px]">
              <div className="bg-white rounded-2xl max-w-4xl w-full shadow-2xl border border-slate-200 overflow-hidden max-h-[92vh] flex flex-col">
                <div className="h-[3px] w-full bg-[#8BC34A] shrink-0" />
                <div className="p-6 overflow-y-auto space-y-4">
                <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                  <div>
                    <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                      <UserCheck className="w-5 h-5 text-[#689f38]" />
                      {transactionType === 'IMPORT'
                        ? `Nhập thêm kho: ${activeTransactionGroup.name}`
                        : `Cấp phát Đồng phục & Phụ kiện cho Nhân viên`}
                    </h2>
                    {transactionType === 'ISSUE' && (
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        Hỗ trợ cấp phát nhiều loại đồng phục / kích cỡ cho một hoặc nhiều nhân viên cùng lúc trong cùng một biên bản bàn giao.
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => setTransactionType(null)}
                    className="text-slate-400 hover:text-slate-600 p-1 cursor-pointer"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                <form onSubmit={submitTransaction} className="space-y-4 text-xs">
                  {transactionError && (
                    <div className="p-3 rounded-xl border border-red-200 bg-red-50 text-red-700 font-medium">
                      {transactionError}
                    </div>
                  )}

                  {transactionType === 'IMPORT' ? (
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">Kích cỡ (Size) *</label>
                      {(() => {
                        const groupCat = Array.isArray(categories)
                          ? categories.find(
                              (c) =>
                                c &&
                                (c.id === activeTransactionGroup?.categoryId ||
                                  (c.name &&
                                    activeTransactionGroup?.name &&
                                    c.name.toLowerCase() === activeTransactionGroup.name.toLowerCase()))
                            )
                          : null;
                        if (groupCat?.hasSizes && groupCat?.allowedSizes?.length > 0) {
                          return (
                            <SearchableSelect
                              value={transactionData.size}
                              onChange={(val) => setTransactionData({ ...transactionData, size: val })}
                              placeholder="Chọn size..."
                              options={groupCat.allowedSizes.map((sz: string) => ({
                                value: sz,
                                label: `Size: ${sz}`,
                              }))}
                            />
                          );
                        } else if (groupCat && !groupCat.hasSizes) {
                          return (
                            <input
                              disabled
                              value="Freesize (Không phân size)"
                              className="w-full border border-slate-200 bg-slate-100 rounded-xl px-3 py-2 text-xs text-slate-500 font-semibold cursor-not-allowed"
                            />
                          );
                        }
                        return (
                          <input
                            required
                            value={transactionData.size}
                            onChange={(e) => setTransactionData({ ...transactionData, size: e.target.value.toUpperCase() })}
                            className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs font-semibold"
                            placeholder="S, M, L, XL, 39..."
                          />
                        );
                      })()}
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <label className="font-bold text-slate-800 uppercase tracking-wider text-[11px]">
                          Danh sách Nhân viên & Đồng phục cấp phát ({issueRows.length} mục) *
                        </label>
                        <button
                          type="button"
                          onClick={handleExportIssueMinutes}
                          className="px-3 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-[#1b5e20] border border-emerald-300 font-bold text-xs flex items-center gap-1.5 transition cursor-pointer shadow-2xs"
                          title="Xuất file Excel Biên bản cấp phát đồng phục theo mẫu Tập đoàn Nam Thắng (để in và ký xác nhận)"
                        >
                          <Download className="w-3.5 h-3.5" />
                          Xuất Biên Bản Cấp Phát
                        </button>
                      </div>

                      {eligibleEmployeesForIssuance.length === 0 && (
                        <p className="text-[11px] text-amber-700 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2 font-semibold">
                          Không có nhân viên nào đang có hợp đồng lao động còn hiệu lực.
                        </p>
                      )}

                      <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                        {issueRows.map((row, idx) => {
                          const selectedVariant = availableStockVariants.find((v) => v.id === row.itemId);
                          const maxStock = selectedVariant ? Number(selectedVariant.currentStock) : undefined;
                          return (
                            <div
                              key={row.key}
                              className="p-3 rounded-xl border border-slate-200 bg-slate-50/70 grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end"
                            >
                              <div className="sm:col-span-4">
                                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                                  #{idx + 1}. Nhân viên nhận đồng phục *
                                </label>
                                <SearchableSelect
                                  size="sm"
                                  value={row.employeeId}
                                  onChange={(val) => updateIssueRow(row.key, { employeeId: val })}
                                  placeholder="-- Chọn nhân viên --"
                                  options={eligibleEmployeesForIssuance.map((employee) => ({
                                    value: employee.id,
                                    label: `${employee.employeeCode} - ${employee.fullName}`,
                                  }))}
                                />
                              </div>

                              <div className="sm:col-span-4">
                                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                                  Loại đồng phục & Kích cỡ (Size) *
                                </label>
                                <SearchableSelect
                                  size="sm"
                                  value={row.itemId}
                                  onChange={(val) => updateIssueRow(row.key, { itemId: val })}
                                  placeholder="-- Chọn đồng phục & size --"
                                  options={availableStockVariants.map((item: any) => ({
                                    value: item.id,
                                    label: `${item.itemName} - Size ${item.size || 'Freesize'} (Tồn: ${item.currentStock} ${item.unit || 'Bộ'})`,
                                  }))}
                                />
                              </div>

                              <div className="sm:col-span-1">
                                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                                  SL *
                                </label>
                                <input
                                  type="number"
                                  min={1}
                                  max={maxStock}
                                  required
                                  value={row.quantity}
                                  onChange={(e) =>
                                    updateIssueRow(row.key, {
                                      quantity: Math.max(1, parseInt(e.target.value) || 1),
                                    })
                                  }
                                  className="w-full border border-slate-300 bg-white rounded-xl px-2 py-1.5 text-xs font-bold text-slate-900"
                                />
                              </div>

                              <div className="sm:col-span-3 flex items-end gap-1.5">
                                <div className="flex-1">
                                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                                    Ghi chú
                                  </label>
                                  <input
                                    type="text"
                                    value={row.notes || ''}
                                    onChange={(e) => updateIssueRow(row.key, { notes: e.target.value })}
                                    placeholder="Ghi chú dòng này..."
                                    className="w-full border border-slate-300 bg-white rounded-xl px-2.5 py-1.5 text-xs text-slate-800"
                                  />
                                </div>
                                {issueRows.length > 1 && (
                                  <button
                                    type="button"
                                    onClick={() => removeIssueRow(row.key)}
                                    title="Xóa dòng này"
                                    className="p-2 rounded-xl bg-red-50 hover:bg-red-100 text-red-600 border border-red-200 transition cursor-pointer shrink-0"
                                  >
                                    <Trash2 className="w-4 h-4" />
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>

                      <button
                        type="button"
                        onClick={addIssueRow}
                        disabled={availableStockVariants.length === 0}
                        className="w-full py-2 rounded-xl border border-dashed border-[#8BC34A] bg-[#f1f8e9]/40 hover:bg-[#f1f8e9] text-[#33691e] font-bold text-xs flex items-center justify-center gap-1.5 transition cursor-pointer disabled:opacity-40"
                      >
                        <Plus className="w-4 h-4" />
                        Thêm dòng
                      </button>
                    </div>
                  )}

                  <div>
                    <label className="block font-semibold text-slate-800 mb-1">
                      {transactionType === 'IMPORT'
                        ? 'Chứng từ / Biên bản nhập kho * '
                        : 'Biên bản xác nhận bàn giao * '}
                      <span className="text-red-600 font-bold">(Bắt buộc đính kèm file)</span>
                    </label>
                    <input
                      type="file"
                      required
                      accept=".pdf,.doc,.docx,.xls,.xlsx,.png,.jpg,.jpeg,.zip"
                      onChange={(e) => setTransactionFile(e.target.files?.[0] || null)}
                      className="w-full border border-slate-300 rounded-xl px-3 py-1.5 text-xs bg-white file:mr-2.5 file:py-1 file:px-2.5 file:rounded-md file:border-0 file:text-xs file:font-semibold file:bg-[#f1f8e9] file:text-[#33691e] hover:file:bg-[#dcedc8]"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {transactionType === 'IMPORT' ? (
                      <div>
                        <label className="block font-semibold text-slate-700 mb-1">Số lượng *</label>
                        <input
                          type="number"
                          min={1}
                          required
                          value={transactionData.quantity}
                          onChange={(e) => setTransactionData({ ...transactionData, quantity: Number(e.target.value) })}
                          className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs font-bold"
                        />
                      </div>
                    ) : (
                      <div className="flex flex-col justify-end">
                        <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 px-3 py-2 text-[11px] text-emerald-900 font-medium">
                          Tổng cấp phát:{' '}
                          <span className="font-bold">
                            {new Set(issueRows.map((r) => r.employeeId).filter(Boolean)).size}
                          </span>{' '}
                          nhân viên —{' '}
                          <span className="font-bold">{issueRows.filter((r) => r.itemId).length}</span> dòng — Tổng SL:{' '}
                          <span className="font-bold">
                            {issueRows.reduce((sum, r) => sum + (r.itemId ? Number(r.quantity) || 0 : 0), 0)}
                          </span>
                        </div>
                      </div>
                    )}
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">Ngày thực hiện *</label>
                      <DateInput
                        required
                        value={transactionData.date}
                        onChange={(e) => setTransactionData({ ...transactionData, date: e.target.value })}
                        className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Ghi chú</label>
                    <textarea
                      rows={2}
                      value={transactionData.notes}
                      onChange={(e) => setTransactionData({ ...transactionData, notes: e.target.value })}
                      className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs"
                      placeholder="Lý do hoặc thông tin thêm..."
                    />
                  </div>

                  <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                    <button
                      type="button"
                      onClick={() => setTransactionType(null)}
                      className="px-4 py-2 border border-slate-300 text-slate-600 rounded-xl font-semibold cursor-pointer"
                    >
                      Hủy
                    </button>
                    <button
                      type="submit"
                      disabled={submittingTransaction}
                      className="px-4 py-2 bg-[#8BC34A] hover:bg-[#7CB342] disabled:bg-slate-300 text-[#0F1F0E] font-bold rounded-xl shadow-xs transition cursor-pointer"
                    >
                      {submittingTransaction
                        ? 'Đang lưu...'
                        : transactionType === 'IMPORT'
                        ? 'Xác nhận nhập'
                        : `Xác nhận cấp (${issueRows.length} mục)`}
                    </button>
                  </div>
                </form>
                </div>
              </div>
            </div>
          )}

          {/* CREATE / MULTI-ITEM IMPORT UNIFORM MODAL */}
          {showModal && (
            <div className="fixed inset-0 bg-slate-900/55 flex items-center justify-center z-50 p-4 backdrop-blur-[2px]">
              <div className="bg-white rounded-2xl max-w-4xl w-full shadow-2xl border border-slate-200 overflow-hidden max-h-[92vh] flex flex-col">
                <div className="h-[3px] w-full bg-[#8BC34A] shrink-0" />
                <div className="p-6 space-y-4 overflow-y-auto">
                  <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                    <div>
                      <h2 className="text-base font-bold text-slate-800 flex items-center gap-2">
                        <Shirt className="w-5 h-5 text-[#689f38]" />
                        Nhập Kho Đồng Phục (Hỗ trợ nhập nhiều loại / size cùng lúc)
                      </h2>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        Có thể bấm <strong>+ Thêm dòng đồng phục / size</strong> để nhập nhiều mặt hàng trong cùng 1 biên bản nhập kho.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowModal(false)}
                      className="text-slate-400 hover:text-slate-600 p-1 cursor-pointer"
                    >
                      <X className="w-5 h-5" />
                    </button>
                  </div>

                  <form onSubmit={handleCreateSubmit} className="space-y-4 text-xs">
                    {modalError && (
                      <div className="p-3 rounded-xl border border-red-200 bg-red-50 text-red-700 font-medium">
                        {modalError}
                      </div>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="bg-slate-50 p-3 rounded-xl border border-slate-200 flex items-center justify-between text-xs">
                        <span className="text-slate-500 font-medium">Chi nhánh nhập kho:</span>
                        <span className="font-bold text-slate-800 flex items-center gap-1.5">
                          <span className="w-2 h-2 rounded-full bg-[#689f38]"></span>
                          {branches.find((b) => b.id === (selectedBranch || branches[0]?.id))?.name || 'Chi nhánh hiện tại'}
                        </span>
                      </div>
                      <div className="bg-slate-50 px-3 py-2 rounded-xl border border-slate-200 flex items-center justify-between text-xs">
                        <span className="text-slate-500 font-medium">Ngày nhập kho *:</span>
                        <DateInput
                          required
                          value={formData.date}
                          onChange={(e) => setFormData({ ...formData, date: e.target.value })}
                          className="w-36 bg-white border border-slate-300 rounded-lg px-2.5 py-1 font-bold text-slate-800"
                        />
                      </div>
                    </div>

                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between">
                        <label className="font-bold text-slate-800 uppercase tracking-wider text-[11px]">
                          Danh sách mặt hàng đồng phục nhập kho ({importItems.length} dòng) *
                        </label>
                        <button
                          type="button"
                          onClick={handleExportImportMinutes}
                          className="px-3 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-[#1b5e20] border border-emerald-300 font-bold text-xs flex items-center gap-1.5 transition cursor-pointer shadow-2xs"
                          title="Xuất file Excel Biên bản nhập kho theo mẫu Tập đoàn Nam Thắng (để in và ký đính kèm)"
                        >
                          <Download className="w-3.5 h-3.5" />
                          Xuất Biên Bản Nhập Kho
                        </button>
                      </div>

                      <div className="space-y-2.5 max-h-[340px] overflow-y-auto pr-1">
                        {importItems.map((row, idx) => {
                          const rowCat = Array.isArray(categories)
                            ? categories.find((c) => c && c.id === row.categoryId)
                            : null;

                          return (
                            <div
                              key={row.key}
                              className="p-3 rounded-xl border border-slate-200 bg-slate-50/60 space-y-2.5 relative"
                            >
                              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
                                <div className="sm:col-span-4">
                                  <label className="block font-semibold text-slate-700 mb-1">
                                    #{idx + 1}. Tên đồng phục *
                                  </label>
                                  <SearchableSelect
                                    value={row.categoryId}
                                    onChange={(catId) => {
                                      const cat = Array.isArray(categories)
                                        ? categories.find((c) => c && c.id === catId)
                                        : null;
                                      const defaultSize = cat
                                        ? cat.hasSizes
                                          ? (cat.allowedSizes?.[0] || 'M')
                                          : 'Freesize'
                                        : 'M';
                                      updateImportItemRow(row.key, {
                                        categoryId: catId,
                                        size: defaultSize,
                                      });
                                    }}
                                    placeholder="-- Chọn đồng phục --"
                                    options={importableCategories.map((cat) => ({
                                      value: cat.id,
                                      label: `${cat.name}${cat.parent ? ` (${cat.parent.name})` : ''}`,
                                    }))}
                                  />
                                </div>

                                <div className="sm:col-span-2">
                                  <label className="block font-semibold text-slate-700 mb-1">
                                    Kích cỡ (Size) *
                                  </label>
                                  {rowCat ? (
                                    rowCat.hasSizes ? (
                                      rowCat.allowedSizes && rowCat.allowedSizes.length > 0 ? (
                                        <SearchableSelect
                                          value={row.size}
                                          onChange={(val) => updateImportItemRow(row.key, { size: val })}
                                          placeholder="Chọn size..."
                                          options={rowCat.allowedSizes.map((sz: string) => ({
                                            value: sz,
                                            label: `Size: ${sz}`,
                                          }))}
                                        />
                                      ) : (
                                        <input
                                          type="text"
                                          required
                                          placeholder="S, M, L, XL..."
                                          value={row.size}
                                          onChange={(e) =>
                                            updateImportItemRow(row.key, { size: e.target.value.toUpperCase() })
                                          }
                                          className="w-full px-3 py-2 border border-slate-300 bg-white rounded-xl text-xs text-slate-800 font-bold"
                                        />
                                      )
                                    ) : (
                                      <input
                                        type="text"
                                        disabled
                                        value="Freesize"
                                        className="w-full px-3 py-2 border border-slate-200 bg-slate-100 rounded-xl text-xs text-slate-500 font-semibold cursor-not-allowed"
                                      />
                                    )
                                  ) : (
                                    <input
                                      type="text"
                                      required
                                      placeholder="S, M, L..."
                                      value={row.size}
                                      onChange={(e) =>
                                        updateImportItemRow(row.key, { size: e.target.value.toUpperCase() })
                                      }
                                      className="w-full px-3 py-2 border border-slate-300 bg-white rounded-xl text-xs text-slate-800 font-bold"
                                    />
                                  )}
                                </div>

                                <div className="sm:col-span-1">
                                  <label className="block font-semibold text-slate-700 mb-1">SL *</label>
                                  <input
                                    type="number"
                                    min={1}
                                    required
                                    value={row.quantity}
                                    onChange={(e) =>
                                      updateImportItemRow(row.key, {
                                        quantity: Math.max(1, parseInt(e.target.value) || 0),
                                      })
                                    }
                                    className="w-full px-2 py-2 border border-slate-300 bg-white rounded-xl text-xs text-slate-900 font-bold font-mono"
                                  />
                                </div>

                                <div className="sm:col-span-2">
                                  <label className="block font-semibold text-slate-700 mb-1" title="Mức báo động tồn kho tối thiểu">
                                    Tồn tối thiểu
                                  </label>
                                  <input
                                    type="number"
                                    min={0}
                                    required
                                    value={row.minStock}
                                    onChange={(e) =>
                                      updateImportItemRow(row.key, {
                                        minStock: Math.max(0, parseInt(e.target.value) || 0),
                                      })
                                    }
                                    className="w-full px-2.5 py-2 border border-slate-300 bg-white rounded-xl text-xs text-slate-700 font-semibold font-mono"
                                  />
                                </div>

                                <div className="sm:col-span-3 flex items-end gap-1.5">
                                  <div className="flex-1">
                                    <label className="block font-semibold text-slate-700 mb-1">
                                      Ghi chú
                                    </label>
                                    <input
                                      type="text"
                                      value={row.notes || ''}
                                      onChange={(e) => updateImportItemRow(row.key, { notes: e.target.value })}
                                      placeholder="Ghi chú dòng này..."
                                      className="w-full px-2.5 py-2 border border-slate-300 bg-white rounded-xl text-xs text-slate-800"
                                    />
                                  </div>
                                  {importItems.length > 1 && (
                                    <button
                                      type="button"
                                      onClick={() => removeImportItemRow(row.key)}
                                      title="Xóa dòng này"
                                      className="p-2 rounded-xl bg-red-50 hover:bg-red-100 text-red-600 border border-red-200 transition cursor-pointer shrink-0"
                                    >
                                      <Trash2 className="w-4 h-4" />
                                    </button>
                                  )}
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>

                      <button
                        type="button"
                        onClick={addImportItemRow}
                        className="w-full py-2 rounded-xl border border-dashed border-[#8BC34A] bg-[#f1f8e9]/40 hover:bg-[#f1f8e9] text-[#33691e] font-bold text-xs flex items-center justify-center gap-1.5 transition cursor-pointer"
                      >
                        <Plus className="w-4 h-4" />
                        Thêm dòng
                      </button>
                    </div>

                    <div>
                      <label className="block font-semibold text-slate-800 mb-1">
                        Chứng từ / Biên bản nhập kho * <span className="text-red-600 font-bold">(Bắt buộc đính kèm file)</span>
                      </label>
                      <input
                        type="file"
                        required
                        accept=".pdf,.doc,.docx,.xls,.xlsx,.png,.jpg,.jpeg,.zip"
                        onChange={(e) => setCreateFile(e.target.files?.[0] || null)}
                        className="w-full border border-slate-300 rounded-xl px-3 py-1.5 text-xs bg-white file:mr-2.5 file:py-1 file:px-2.5 file:rounded-md file:border-0 file:text-xs file:font-semibold file:bg-[#f1f8e9] file:text-[#33691e] hover:file:bg-[#dcedc8]"
                      />
                    </div>

                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">Ghi chú nhập kho</label>
                      <textarea
                        rows={2}
                        value={formData.notes}
                        onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                        className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs text-slate-800"
                        placeholder="Thông tin lô hàng, nhà cung cấp..."
                      />
                    </div>

                    <div className="flex items-center justify-between pt-3 border-t border-slate-100">
                      <span className="text-xs text-slate-500">
                        Tổng số lượng đợt nhập:{' '}
                        <strong className="text-[#33691e] font-mono text-sm">
                          +{importItems.reduce((sum, r) => sum + (Number(r.quantity) || 0), 0)}
                        </strong>{' '}
                        ({importItems.length} mục)
                      </span>
                      <div className="flex items-center gap-3">
                        <button
                          type="button"
                          onClick={() => setShowModal(false)}
                          className="px-4 py-2 border border-slate-300 text-slate-600 rounded-xl font-semibold hover:bg-slate-50 cursor-pointer"
                        >
                          Hủy
                        </button>
                        <button
                          type="submit"
                          disabled={submittingModal}
                          className="px-4 py-2 bg-[#8BC34A] hover:bg-[#7CB342] text-[#0F1F0E] font-bold rounded-xl text-xs shadow-xs transition cursor-pointer disabled:opacity-50"
                        >
                          {submittingModal ? 'Đang nhập...' : `Nhập kho (${importItems.length} mục)`}
                        </button>
                      </div>
                    </div>
                  </form>
                </div>
              </div>
            </div>
          )}

          {/* MODAL CHỈNH SỬA SỐ LƯỢNG CẢNH BÁO TỒN KHO (minStock) */}
          {minStockModalGroup && (
            <div className="fixed inset-0 bg-slate-900/55 flex items-center justify-center z-[60] p-4 backdrop-blur-[2px]">
              <div className="bg-white rounded-2xl max-w-md w-full shadow-2xl border border-slate-200 overflow-hidden">
                <div className="h-[3px] w-full bg-[#DC2626]" />
                <div className="p-6 space-y-4">
                <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                  <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                    <SlidersHorizontal className="w-5 h-5 text-amber-600" />
                    <span>Chỉnh sửa mức cảnh báo tồn kho</span>
                  </h2>
                  <button
                    type="button"
                    onClick={() => setMinStockModalGroup(null)}
                    className="text-slate-400 hover:text-slate-600 p-1 cursor-pointer"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                <form onSubmit={handleSaveMinStock} className="space-y-4 text-xs">
                  {minStockError && (
                    <div className="p-3 rounded-xl border border-red-200 bg-red-50 text-red-700 font-medium">
                      {minStockError}
                    </div>
                  )}

                  <div className="bg-amber-50/70 border border-amber-200 rounded-xl p-3 space-y-1">
                    <div className="font-bold text-slate-900 text-sm">{minStockModalGroup.name}</div>
                    <p className="text-[11px] text-amber-900">
                      Khi số lượng tồn kho của bất kỳ Kích cỡ (Size) nào <strong>thấp hơn</strong> mức quy định bên dưới, hệ thống sẽ tự động bật cảnh báo tồn thấp.
                    </p>
                  </div>

                  {minStockModalGroup.variants && minStockModalGroup.variants.length > 1 && (
                    <div className="flex items-center justify-between gap-2 bg-slate-50 border border-slate-200 rounded-xl p-3">
                      <span className="font-semibold text-slate-700">Đặt nhanh cho tất cả Size:</span>
                      <div className="flex items-center gap-2">
                        <input
                          type="number"
                          min={0}
                          value={bulkMinStock}
                          onChange={(e) => setBulkMinStock(Math.max(0, parseInt(e.target.value) || 0))}
                          className="w-20 px-2.5 py-1.5 border border-slate-300 rounded-lg text-center font-mono font-bold text-slate-900 bg-white"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            const next: Record<string, number> = {};
                            (minStockModalGroup.variants || []).forEach((v: any) => {
                              next[v.id] = bulkMinStock;
                            });
                            setMinStockEdits(next);
                          }}
                          className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-900 text-white font-bold text-[11px] transition cursor-pointer"
                        >
                          Áp dụng tất cả
                        </button>
                      </div>
                    </div>
                  )}

                  <div className="space-y-2.5 max-h-72 overflow-y-auto pr-1">
                    {(minStockModalGroup.variants || []).map((v: any) => {
                      const val = minStockEdits[v.id] ?? v.minStock ?? 5;
                      const current = Number(v.currentStock) || 0;
                      const isLowPreview = current < val;
                      return (
                        <div
                          key={v.id}
                          className="flex items-center justify-between gap-3 p-3 rounded-xl border border-slate-200 bg-white"
                        >
                          <div>
                            <div className="font-bold text-slate-900 flex items-center gap-2">
                              <span className="px-2.5 py-0.5 rounded-lg bg-slate-100 border border-slate-200 text-xs font-extrabold">
                                Size {v.size || 'Freesize'}
                              </span>
                              <span className="text-[11px] text-slate-500 font-normal">
                                (Hiện tồn: <strong className="font-mono text-slate-800">{current} {v.unit || 'Bộ'}</strong>)
                              </span>
                            </div>
                            {isLowPreview && (
                              <div className="text-[11px] text-amber-700 font-semibold mt-1 flex items-center gap-1">
                                <AlertTriangle className="w-3 h-3 text-amber-600" />
                                Sẽ cảnh báo tồn thấp ({current} &lt; {val})
                              </div>
                            )}
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <span className="text-[11px] text-slate-500 font-semibold">Tối thiểu:</span>
                            <input
                              type="number"
                              min={0}
                              required
                              value={val}
                              onChange={(e) =>
                                setMinStockEdits((prev) => ({
                                  ...prev,
                                  [v.id]: Math.max(0, parseInt(e.target.value) || 0),
                                }))
                              }
                              className="w-20 px-2.5 py-1.5 border border-slate-300 rounded-xl text-center font-mono font-bold text-slate-900 focus:ring-2 focus:ring-[#8BC34A] focus:outline-none"
                            />
                            <span className="text-[11px] text-slate-500">{v.unit || 'Bộ'}</span>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <div className="flex justify-end gap-2.5 pt-3 border-t border-slate-100">
                    <button
                      type="button"
                      onClick={() => setMinStockModalGroup(null)}
                      className="px-4 py-2 border border-slate-300 text-slate-600 rounded-xl font-semibold hover:bg-slate-50 cursor-pointer"
                    >
                      Hủy
                    </button>
                    <button
                      type="submit"
                      disabled={savingMinStock}
                      className="px-4 py-2 bg-[#8BC34A] hover:bg-[#7CB342] text-[#0F1F0E] font-bold rounded-xl shadow-xs transition cursor-pointer disabled:opacity-50"
                    >
                      {savingMinStock ? 'Đang lưu...' : 'Lưu mức cảnh báo'}
                    </button>
                  </div>
                </form>
                </div>
              </div>
            </div>
          )}

          {/* MODAL XEM TRƯỚC CHỨNG TỪ / BIÊN BẢN ĐỒNG PHỤC */}
          {previewTx && (
            <div
              className="fixed inset-0 bg-slate-900/65 flex items-center justify-center z-[70] p-4 backdrop-blur-[2px]"
              onClick={() => setPreviewTx(null)}
            >
              <div
                className="bg-white rounded-2xl max-w-5xl w-full h-[88vh] shadow-2xl border border-slate-200 overflow-hidden flex flex-col"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="h-[3px] w-full bg-[#8BC34A] shrink-0" />
                <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3 shrink-0">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                      <FileText className="w-4 h-4 text-[#689f38]" />
                      <span>
                        {previewTx.type === 'ISSUE'
                          ? `Biên bản bàn giao đồng phục — ${previewTx.employee?.fullName || ''}`
                          : `Chứng từ nhập kho đồng phục — ${previewTx.itemName || ''}`}
                      </span>
                    </h3>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      Thời gian: {formatVNDateTime(previewTx.date, previewTx.createdAt)} · Size:{' '}
                      <strong>{previewTx.size || 'Freesize'}</strong> · Số lượng:{' '}
                      <strong>{previewTx.quantity}</strong>
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <a
                      href={`/api/uniforms/transactions/${previewTx.id}/download?inline=1`}
                      target="_blank"
                      rel="noreferrer"
                      className="px-3 py-1.5 rounded-xl bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 font-bold text-xs inline-flex items-center gap-1.5 transition"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      Mở tab mới
                    </a>
                    <a
                      href={`/api/uniforms/transactions/${previewTx.id}/download`}
                      className="px-3.5 py-1.5 rounded-xl bg-[#33691e] hover:bg-[#2e4619] text-white font-bold text-xs inline-flex items-center gap-1.5 shadow-2xs transition"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Tải về máy
                    </a>
                    <button
                      type="button"
                      onClick={() => setPreviewTx(null)}
                      className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 transition cursor-pointer"
                      title="Đóng"
                    >
                      <X className="w-5 h-5" />
                    </button>
                  </div>
                </div>

                <div className="flex-1 bg-slate-100 p-2 overflow-hidden">
                  <iframe
                    src={`/api/uniforms/transactions/${previewTx.id}/download?inline=1`}
                    title="Xem trước chứng từ / biên bản"
                    className="w-full h-full rounded-xl border border-slate-200 bg-white"
                  />
                </div>
              </div>
            </div>
          )}
    </div>
  );
}
