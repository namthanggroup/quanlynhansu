'use client';

import React, { useEffect, useState } from 'react';
import {
  ArrowRightLeft,
  Plus,
  CheckCircle2,
  XCircle,
  Clock,
  Building2,
  Shirt,
  HardDrive,
  AlertTriangle,
  X,
  Send,
  FileText,
  Search,
  Trash2,
} from 'lucide-react';
import TablePagination from '@/components/TablePagination';
import { SearchableSelect } from '@/components/ui/SearchableSelect';
import { DateInput } from '@/components/ui/DateInput';
import { useConfirm } from '@/components/ui/ConfirmDialog';
import { formatVNDateTime } from '@/lib/date-format';
import { clearClientCache } from '@/lib/client-cache';

interface ItemTransferManagerProps {
  defaultType?: 'UNIFORM' | 'ASSET' | 'ALL';
  currentCompanyId?: string;
  currentBranchId?: string;
  onRefreshParent?: () => void;
  onlyPendingAndModals?: boolean;
  openCreateTrigger?: number;
}

export default function ItemTransferManager({
  defaultType = 'UNIFORM',
  currentCompanyId,
  currentBranchId,
  onRefreshParent,
  onlyPendingAndModals = false,
  openCreateTrigger = 0,
}: ItemTransferManagerProps) {
  const { confirm } = useConfirm();
  const [transfers, setTransfers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [companies, setCompanies] = useState<any[]>([]);
  const [branches, setBranches] = useState<any[]>([]);
  const [senderCompanies, setSenderCompanies] = useState<any[]>([]);
  const [senderBranches, setSenderBranches] = useState<any[]>([]);
  const [isSystemAdmin, setIsSystemAdmin] = useState(false);
  const [isAdminUser, setIsAdminUser] = useState(false);
  const [isDirector, setIsDirector] = useState(false);
  const [typeFilter] = useState<string>('UNIFORM');
  const [directionFilter, setDirectionFilter] = useState<string>('ALL'); // ALL | INCOMING | OUTGOING
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);

  // Modal States
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showRejectModal, setShowRejectModal] = useState(false);
  const [rejectingTransfer, setRejectingTransfer] = useState<any>(null);
  const [rejectionReason, setRejectionReason] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  // Create Form State
  const [createType] = useState<'UNIFORM'>('UNIFORM');
  const [fromCompanyId, setFromCompanyId] = useState('');
  const [fromBranchId, setFromBranchId] = useState('');
  const [toCompanyId, setToCompanyId] = useState('');
  const [toBranchId, setToBranchId] = useState('');
  const [availableItems, setAvailableItems] = useState<any[]>([]);
  const [transferRows, setTransferRows] = useState<Array<{ key: string; itemId: string; quantity: number }>>([
    { key: 'row-init', itemId: '', quantity: 1 },
  ]);
  const [transferDate, setTransferDate] = useState(new Date().toISOString().slice(0, 10));
  const [notes, setNotes] = useState('');

  const addTransferRow = () => {
    setTransferRows((prev) => {
      const usedIds = new Set(prev.map((r) => r.itemId));
      const nextAvailable = availableItems.find((item) => !usedIds.has(item.id));
      return [
        ...prev,
        {
          key: `row-${Date.now()}-${prev.length}`,
          itemId: nextAvailable?.id || '',
          quantity: 1,
        },
      ];
    });
  };

  const removeTransferRow = (key: string) => {
    setTransferRows((prev) => (prev.length > 1 ? prev.filter((r) => r.key !== key) : prev));
  };

  const updateTransferRow = (key: string, patch: Partial<{ itemId: string; quantity: number }>) => {
    setTransferRows((prev) =>
      prev.map((r) => {
        if (r.key !== key) return r;
        const updated = { ...r, ...patch };
        if (patch.itemId !== undefined) {
          const itemObj = availableItems.find((i) => i.id === patch.itemId);
          if (itemObj && updated.quantity > itemObj.currentStock) {
            updated.quantity = Math.max(1, itemObj.currentStock);
          }
        }
        return updated;
      })
    );
  };

  const fetchTransfers = async () => {
    setLoading(true);
    try {
      let url = '/api/item-transfers?';
      if (currentCompanyId) url += `companyId=${encodeURIComponent(currentCompanyId)}&`;
      if (currentBranchId) url += `branchId=${encodeURIComponent(currentBranchId)}&`;
      if (typeFilter !== 'ALL') url += `type=${typeFilter}&`;
      if (statusFilter !== 'ALL') url += `status=${statusFilter}&`;
      if (directionFilter !== 'ALL') url += `direction=${directionFilter}&`;

      const res = await fetch(url);
      const data = await res.json();
      if (res.ok) {
        setTransfers(Array.isArray(data) ? data : []);
      }
    } catch {
      setTransfers([]);
    } finally {
      setLoading(false);
    }
  };

  const notifyBellRefresh = () => {
    clearClientCache();
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('hrms:refresh-notifications'));
    }
  };

  const fetchInitialData = async () => {
    try {
      const [compRes, branchRes, myCompRes, myBranchRes, meRes] = await Promise.all([
        fetch('/api/companies?all=true'),
        fetch('/api/branches?forTransfer=true'),
        fetch('/api/companies'),
        fetch('/api/branches'),
        fetch('/api/auth/me'),
      ]);
      const comps = await compRes.json();
      const brs = await branchRes.json();
      const myComps = await myCompRes.json();
      const myBrs = await myBranchRes.json();
      const me = await meRes.json();

      const compList = Array.isArray(comps) ? comps : [];
      const branchList = Array.isArray(brs) ? brs : [];
      const myCompList = Array.isArray(myComps) ? myComps : [];
      const myBranchList = Array.isArray(myBrs) ? myBrs : [];
      const sysAdmin = Boolean(me?.user?.isSystemAdmin);
      const adminRole = Boolean(
        sysAdmin ||
          me?.currentRole === 'SYSTEM_ADMIN' ||
          me?.currentRole === 'COMPANY_ADMIN'
      );

      setCompanies(compList);
      setBranches(branchList);
      setIsSystemAdmin(sysAdmin);
      setIsAdminUser(adminRole);
      setIsDirector(
        Boolean(
          me?.user &&
            !sysAdmin &&
            (me.user.roleInCompany === 'DIRECTOR' || me.user.roleInCompany === 'SUPERVISORY_BOARD')
        )
      );
      setSenderCompanies(sysAdmin ? compList : myCompList);
      setSenderBranches(sysAdmin ? branchList : myBranchList);

      const allowedComps = sysAdmin ? compList : myCompList;
      const allowedBrs = sysAdmin ? branchList : myBranchList;

      const activeCompId =
        currentCompanyId ||
        me?.activeCompany?.id ||
        me?.user?.activeCompanyId ||
        allowedComps[0]?.id ||
        compList[0]?.id ||
        '';
      setFromCompanyId(activeCompId);

      const sBranches = allowedBrs.filter((b: any) => b.companyId === activeCompId);
      const activeBranchId =
        currentBranchId && sBranches.some((b: any) => b.id === currentBranchId)
          ? currentBranchId
          : sBranches[0]?.id || '';
      setFromBranchId(activeBranchId);

      const destComp = compList.find((c: any) => c.id !== activeCompId) || compList[0];
      if (destComp) {
        setToCompanyId(destComp.id);
        const tBranches = branchList.filter((b: any) => b.companyId === destComp.id && b.id !== activeBranchId);
        if (tBranches[0]) {
          setToBranchId(tBranches[0].id);
        }
      }
    } catch {}
  };

  useEffect(() => {
    fetchInitialData();
  }, []);

  useEffect(() => {
    setCurrentPage(1);
    fetchTransfers();
    const handleRefresh = () => fetchTransfers();
    window.addEventListener('hrms:refresh-transfers', handleRefresh);
    return () => window.removeEventListener('hrms:refresh-transfers', handleRefresh);
  }, [typeFilter, directionFilter, statusFilter, currentCompanyId, currentBranchId]);

  const visibleTransfers = onlyPendingAndModals
    ? transfers.filter((t) => t.status === 'PENDING')
    : transfers;
  const paginatedTransfers = visibleTransfers.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  // Load uniform items available for transfer when source company/branch changes
  useEffect(() => {
    if (!showCreateModal || !fromCompanyId) return;
    const fetchSourceItems = async () => {
      let url = `/api/uniforms?companyId=${fromCompanyId}`;
      if (fromBranchId) url += `&branchId=${fromBranchId}`;
      const res = await fetch(url);
      const data = await res.json();
      const list = Array.isArray(data) ? data : [];
      const validList = list.filter((i) => i.currentStock > 0);
      setAvailableItems(validList);
      setTransferRows([
        {
          key: `row-${Date.now()}-0`,
          itemId: validList[0]?.id || '',
          quantity: 1,
        },
      ]);
    };
    fetchSourceItems();
  }, [fromCompanyId, fromBranchId, showCreateModal]);

  const handleOpenCreateModal = () => {
    setErrorMsg('');
    setSuccessMsg('');
    setTransferRows([{ key: `row-${Date.now()}-0`, itemId: '', quantity: 1 }]);
    setNotes('');

    const allowedComps = senderCompanies.length > 0 ? senderCompanies : companies;
    const allowedBrs = senderBranches.length > 0 ? senderBranches : branches;

    const matchedBranch = currentBranchId ? allowedBrs.find((b) => b.id === currentBranchId) : null;
    const activeCompId =
      matchedBranch?.companyId ||
      (currentCompanyId && allowedComps.some((c) => c.id === currentCompanyId) ? currentCompanyId : '') ||
      allowedComps[0]?.id ||
      fromCompanyId ||
      companies[0]?.id ||
      '';
    setFromCompanyId(activeCompId);

    const sBranches = allowedBrs.filter((b) => b.companyId === activeCompId);
    const activeBranchId =
      currentBranchId && sBranches.some((b) => b.id === currentBranchId)
        ? currentBranchId
        : sBranches[0]?.id || '';
    setFromBranchId(activeBranchId);

    const destComp = companies.find((c) => c.id !== activeCompId) || companies[0];
    if (destComp) {
      setToCompanyId(destComp.id);
      const tBranches = branches.filter((b) => b.companyId === destComp.id && b.id !== activeBranchId);
      setToBranchId(tBranches[0]?.id || '');
    }

    setShowCreateModal(true);
  };

  useEffect(() => {
    if (openCreateTrigger > 0) {
      handleOpenCreateModal();
    }
  }, [openCreateTrigger]);

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    if (!fromBranchId) {
      setErrorMsg('Vui lòng chọn Chi nhánh gửi (Kho xuất).');
      return;
    }
    if (!toBranchId) {
      setErrorMsg('Vui lòng chọn Chi nhánh nhận (Kho đích).');
      return;
    }

    const validRows = transferRows.filter((r) => r.itemId && Number(r.quantity) > 0);
    if (validRows.length === 0) {
      setErrorMsg('Vui lòng chọn ít nhất 1 loại đồng phục và số lượng hợp lệ cần điều chuyển.');
      return;
    }

    setIsSubmitting(true);

    try {
      const res = await fetch('/api/item-transfers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          transferType: createType,
          fromCompanyId,
          fromBranchId,
          toCompanyId,
          toBranchId,
          items: validRows.map((r) => ({ itemId: r.itemId, quantity: Number(r.quantity) })),
          transferDate,
          notes,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Không thể tạo phiếu điều chuyển');

      setSuccessMsg(
        `Đã tạo ${validRows.length} phiếu điều chuyển thành công! Chi nhánh nhận sẽ nhận được thông báo chuông để xác nhận nhập kho.`
      );
      setShowCreateModal(false);
      fetchTransfers();
      notifyBellRefresh();
      if (onRefreshParent) onRefreshParent();
    } catch (err: any) {
      setErrorMsg(err.message || 'Có lỗi xảy ra');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleAcceptTransfer = async (transfer: any) => {
    setErrorMsg('');
    setIsSubmitting(true);
    try {
      const res = await fetch(`/api/item-transfers/${transfer.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'ACCEPT' }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Không thể xác nhận nhận phiếu');

      setSuccessMsg(`Đã xác nhận nhận thành công ${transfer.itemName}! Tồn kho đã được cộng vào công ty/chi nhánh nhận.`);
      fetchTransfers();
      notifyBellRefresh();
      if (onRefreshParent) onRefreshParent();
    } catch (err: any) {
      setErrorMsg(err.message || 'Lỗi khi xác nhận');
    } finally {
      setIsSubmitting(false);
    }
  };

  const openRejectModal = (transfer: any) => {
    setRejectingTransfer(transfer);
    setRejectionReason('');
    setErrorMsg('');
    setShowRejectModal(true);
  };

  const handleRejectSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rejectionReason.trim()) {
      setErrorMsg('Vui lòng nhập lý do từ chối.');
      return;
    }
    setIsSubmitting(true);
    try {
      const res = await fetch(`/api/item-transfers/${rejectingTransfer.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'REJECT', rejectionReason }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Không thể từ chối phiếu');

      setSuccessMsg(`Đã từ chối nhận phiếu. Vật tư/Tài sản đã được trả lại tồn kho kho gửi.`);
      setShowRejectModal(false);
      fetchTransfers();
      notifyBellRefresh();
      if (onRefreshParent) onRefreshParent();
    } catch (err: any) {
      setErrorMsg(err.message || 'Lỗi khi từ chối');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCancelTransfer = async (transfer: any) => {
    setIsSubmitting(true);
    try {
      const res = await fetch(`/api/item-transfers/${transfer.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'CANCEL' }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Không thể hủy phiếu');

      setSuccessMsg('Đã hủy phiếu điều chuyển. Tồn kho đã được khôi phục.');
      fetchTransfers();
      notifyBellRefresh();
      if (onRefreshParent) onRefreshParent();
    } catch (err: any) {
      setErrorMsg(err.message || 'Lỗi khi hủy phiếu');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDeleteTransfer = async (transfer: any) => {
    if (!transfer?.id || !isAdminUser) return;
    const ok = await confirm({
      title: 'Xóa lệnh điều chuyển đồng phục',
      message: `Xác nhận xóa lệnh điều chuyển:\n- Mặt hàng: ${transfer.itemName}\n- Số lượng: ${transfer.quantity}\n- Trạng thái hiện tại: ${transfer.status}\n\nSố lượng tồn kho tại kho gửi và kho nhận sẽ được tự động hoàn trả tương ứng.`,
      confirmText: 'Xác nhận xóa',
      variant: 'danger',
    });
    if (!ok) return;

    setIsSubmitting(true);
    setErrorMsg('');
    try {
      const res = await fetch(`/api/item-transfers/${transfer.id}`, {
        method: 'DELETE',
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Không thể xóa phiếu điều chuyển');

      setSuccessMsg('Đã xóa lệnh điều chuyển và cập nhật lại số lượng tồn kho.');
      fetchTransfers();
      notifyBellRefresh();
      if (onRefreshParent) onRefreshParent();
    } catch (err: any) {
      setErrorMsg(err.message || 'Lỗi khi xóa phiếu điều chuyển');
    } finally {
      setIsSubmitting(false);
    }
  };

  const allowedSenderCompanies = senderCompanies.length > 0 ? senderCompanies : companies;
  const allowedSenderBranches = senderBranches.length > 0 ? senderBranches : branches;
  const sourceBranches = allowedSenderBranches.filter((b) => b.companyId === fromCompanyId);
  const targetBranches = branches.filter((b) => b.companyId === toCompanyId && b.id !== fromBranchId);

  return (
    <div className={onlyPendingAndModals ? 'space-y-3' : 'space-y-6'}>
      {/* Header & Filter Bar */}
      {!onlyPendingAndModals && (
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="text-lg font-bold text-slate-800 flex items-center gap-2">
                <ArrowRightLeft className="w-5 h-5 text-[#689f38]" />
                Điều chuyển Kho (Công ty & Chi nhánh)
              </h2>
              <p className="text-xs text-slate-500 mt-1">
                Khởi tạo phiếu điều chuyển vật tư/tài sản. Đơn vị nhận được quyền Bấm Xác nhận (nhận hàng) hoặc Từ chối (nhập lý do). Tồn kho tự động tính lại.
              </p>
            </div>
            {!isDirector && (
              <button
                type="button"
                onClick={handleOpenCreateModal}
                className="bg-[#8BC34A] hover:bg-[#7cb342] text-slate-950 font-bold px-4 py-2.5 rounded-xl text-xs font-semibold shadow-xs flex items-center gap-2 transition shrink-0 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                Tạo Phiếu Điều Chuyển
              </button>
            )}
          </div>

          {/* Filters */}
          <div className="flex flex-wrap items-center gap-3 pt-3 border-t border-slate-100 text-xs font-medium text-slate-700">
            <div className="flex items-center gap-1.5">
              <span className="text-slate-400">Hướng:</span>
              <div className="w-48">
                <SearchableSelect
                  size="sm"
                  value={directionFilter}
                  onChange={(val) => setDirectionFilter(val || 'ALL')}
                  placeholder="Tất cả (Đến & Đi)"
                  options={[
                    { value: 'ALL', label: 'Tất cả (Đến & Đi)' },
                    { value: 'INCOMING', label: 'Đến kho này (Chờ nhận)' },
                    { value: 'OUTGOING', label: 'Đã chuyển đi' },
                  ]}
                />
              </div>
            </div>

            <div className="flex items-center gap-1.5">
              <span className="text-slate-400">Trạng thái:</span>
              <div className="w-52">
                <SearchableSelect
                  size="sm"
                  value={statusFilter}
                  onChange={(val) => setStatusFilter(val || 'ALL')}
                  placeholder="Tất cả trạng thái"
                  options={[
                    { value: 'ALL', label: 'Tất cả trạng thái' },
                    { value: 'PENDING', label: 'Đang chờ nhận (PENDING)' },
                    { value: 'ACCEPTED', label: 'Đã xác nhận (ACCEPTED)' },
                    { value: 'REJECTED', label: 'Đã từ chối (REJECTED)' },
                    { value: 'CANCELLED', label: 'Đã hủy (CANCELLED)' },
                  ]}
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Messages */}
      {successMsg && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-xs font-semibold text-emerald-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
            <span>{successMsg}</span>
          </div>
          <button type="button" onClick={() => setSuccessMsg('')} className="text-emerald-500 hover:text-emerald-700">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {errorMsg && !showCreateModal && !showRejectModal && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-xs font-semibold text-red-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-5 h-5 text-red-600 shrink-0" />
            <span>{errorMsg}</span>
          </div>
          <button type="button" onClick={() => setErrorMsg('')} className="text-red-500 hover:text-red-700">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Table of Transfers */}
      {(!onlyPendingAndModals || visibleTransfers.length > 0) && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
          {onlyPendingAndModals && (
            <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
              <div className="text-xs font-bold text-slate-800 flex items-center gap-2">
                <ArrowRightLeft className="w-4 h-4 text-[#689f38]" />
                Phiếu điều chuyển đồng phục đang chờ xác nhận ({visibleTransfers.length})
              </div>
            </div>
          )}
          {loading ? (
            <div className="p-10 text-center text-slate-400 text-xs">Đang tải danh sách phiếu điều chuyển...</div>
          ) : visibleTransfers.length === 0 ? (
            <div className="p-10 text-center text-slate-400 space-y-2">
              <ArrowRightLeft className="w-10 h-10 text-slate-300 mx-auto" />
              <p className="font-semibold text-slate-600 text-sm">Chưa có phiếu điều chuyển nào</p>
              <p className="text-xs text-slate-400">Hãy nhấn "Tạo Phiếu Điều Chuyển" để chuyển đồng phục hoặc tài sản giữa các công ty / chi nhánh.</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[950px] text-left text-xs text-slate-700">
                <thead className="bg-slate-50 text-[11px] font-semibold text-slate-500 uppercase tracking-wider border-b border-slate-200">
                  <tr>
                    <th className="px-4 py-3.5 whitespace-nowrap">Tên đồng phục</th>
                    <th className="px-4 py-3.5 whitespace-nowrap">Loại</th>
                    <th className="px-4 py-3.5 text-center whitespace-nowrap">Số lượng</th>
                    <th className="px-4 py-3.5 whitespace-nowrap">Nơi gửi (Nguồn)</th>
                    <th className="px-4 py-3.5 whitespace-nowrap">Nơi nhận (Đích)</th>
                    <th className="px-4 py-3.5 whitespace-nowrap">Trạng thái</th>
                    <th className="px-4 py-3.5 whitespace-nowrap">Nhân sự thao tác / Ngày</th>
                    <th className="px-4 py-3.5 text-right whitespace-nowrap sticky right-0 bg-slate-50 z-20 shadow-[-6px_0_12px_-4px_rgba(0,0,0,0.06)] min-w-[140px]">
                      Thao tác
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {paginatedTransfers.map((t) => {
                    return (
                      <tr key={t.id} className="hover:bg-slate-50/70 transition group">
                        <td className="px-4 py-3.5 whitespace-nowrap min-w-[160px]">
                          <div className="font-bold text-slate-800 text-sm">{t.itemName}</div>
                          {t.notes && <div className="text-[11px] text-slate-500 mt-0.5 italic">Ghi chú: {t.notes}</div>}
                        </td>

                        <td className="px-4 py-3.5 whitespace-nowrap">
                          <span
                            className={`inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-full ${
                              t.transferType === 'UNIFORM'
                                ? 'bg-sky-50 text-sky-700 border border-sky-200'
                                : 'bg-[#F1F8E9] text-[#2E7D32] border border-[#C5E1A5]'
                            }`}
                          >
                            {t.transferType === 'UNIFORM' ? <Shirt className="w-3 h-3" /> : <HardDrive className="w-3 h-3" />}
                            {t.transferType === 'UNIFORM' ? 'Đồng phục' : 'Tài sản'}
                          </span>
                        </td>

                        <td className="px-4 py-3.5 text-center font-bold font-mono text-slate-900 text-sm whitespace-nowrap">
                          {t.quantity}
                        </td>

                        <td className="px-4 py-3.5 whitespace-nowrap">
                          <div className="font-semibold text-slate-800">{t.fromCompany?.name || t.fromCompanyId}</div>
                          {t.fromBranch && (
                            <div className="text-[11px] text-slate-500">Chi nhánh: {t.fromBranch.name}</div>
                          )}
                        </td>

                        <td className="px-4 py-3.5 whitespace-nowrap">
                          <div className="font-semibold text-slate-800">{t.toCompany?.name || t.toCompanyId}</div>
                          {t.toBranch && (
                            <div className="text-[11px] text-slate-500">Chi nhánh: {t.toBranch.name}</div>
                          )}
                        </td>

                        <td className="px-4 py-3.5 whitespace-nowrap">
                          <div className="space-y-1">
                            <span
                              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold ${
                                t.status === 'PENDING'
                                  ? 'bg-amber-100 text-amber-800 border border-amber-200'
                                  : t.status === 'ACCEPTED'
                                  ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                                  : t.status === 'REJECTED'
                                  ? 'bg-red-100 text-red-800 border border-red-200'
                                  : 'bg-slate-100 text-slate-600 border border-slate-200'
                              }`}
                            >
                              {t.status === 'PENDING' ? (
                                <Clock className="w-3 h-3" />
                              ) : t.status === 'ACCEPTED' ? (
                                <CheckCircle2 className="w-3 h-3" />
                              ) : (
                                <XCircle className="w-3 h-3" />
                              )}
                              {t.status === 'PENDING'
                                ? 'Chờ nhận'
                                : t.status === 'ACCEPTED'
                                ? 'Đã nhận'
                                : t.status === 'REJECTED'
                                ? 'Đã từ chối'
                                : 'Đã hủy'}
                            </span>

                            {t.rejectionReason && (
                              <div className="text-[11px] bg-red-50 text-red-700 border border-red-200 rounded p-1.5 mt-1 font-medium">
                                <strong>Lý do từ chối:</strong> {t.rejectionReason}
                              </div>
                            )}
                          </div>
                        </td>

                        <td className="px-4 py-3.5 whitespace-nowrap space-y-1">
                          <div>
                            <span className="text-[11px] text-slate-400">Tạo chuyển: </span>
                            <span className="font-semibold text-slate-800">{t.senderName || 'Hệ thống'}</span>
                          </div>
                          {t.receiverName && (
                            <div>
                              <span className="text-[11px] text-slate-400">
                                {t.status === 'ACCEPTED'
                                  ? 'Người nhận: '
                                  : t.status === 'REJECTED'
                                  ? 'Người từ chối: '
                                  : 'Người hủy: '}
                              </span>
                              <span className="font-semibold text-[#33691e]">{t.receiverName}</span>
                            </div>
                          )}
                          <div className="text-[11px] text-slate-400 font-mono">
                            Ngày: {formatVNDateTime(t.transferDate, t.createdAt)}
                          </div>
                        </td>

                        <td className="px-4 py-3.5 text-right whitespace-nowrap sticky right-0 bg-white group-hover:bg-slate-50 shadow-[-6px_0_12px_-4px_rgba(0,0,0,0.06)] min-w-[140px] z-10">
                          <div className="flex items-center justify-end gap-1.5">
                            {isDirector ? (
                              <span className="text-slate-400 text-[11px] italic">Chỉ xem</span>
                            ) : t.status === 'PENDING' ? (
                              <>
                                {/* Receive button for incoming or any admin */}
                                <button
                                  type="button"
                                  disabled={isSubmitting}
                                  onClick={() => handleAcceptTransfer(t)}
                                  className="bg-[#8BC34A] hover:bg-[#7cb342] text-slate-950 font-bold px-2.5 py-1.5 rounded-lg text-xs flex items-center gap-1 shadow-xs transition cursor-pointer"
                                  title="Xác nhận đã nhận hàng vào kho"
                                >
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                  Xác nhận nhận
                                </button>
                                <button
                                  type="button"
                                  disabled={isSubmitting}
                                  onClick={() => openRejectModal(t)}
                                  className="bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 font-bold px-2.5 py-1.5 rounded-lg text-xs flex items-center gap-1 transition cursor-pointer"
                                  title="Từ chối nhận và nhập lý do"
                                >
                                  <XCircle className="w-3.5 h-3.5" />
                                  Từ chối
                                </button>
                                <button
                                  type="button"
                                  disabled={isSubmitting}
                                  onClick={() => handleCancelTransfer(t)}
                                  className="text-slate-400 hover:text-slate-600 px-1.5 py-1 rounded text-[11px]"
                                  title="Hủy phiếu điều chuyển"
                                >
                                  Hủy
                                </button>
                              </>
                            ) : (
                              !isAdminUser && <span className="text-slate-400 text-[11px] italic">Hoàn tất</span>
                            )}
                            {!isDirector && isAdminUser && (
                              <button
                                type="button"
                                disabled={isSubmitting}
                                onClick={() => handleDeleteTransfer(t)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-red-50 hover:bg-red-100 text-red-600 border border-red-200 text-xs font-bold transition cursor-pointer disabled:opacity-40"
                                title="Xóa lệnh điều chuyển này"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                Xóa
                              </button>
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
          {!onlyPendingAndModals && (
            <TablePagination
              totalItems={visibleTransfers.length}
              currentPage={currentPage}
              pageSize={pageSize}
              onPageChange={setCurrentPage}
              onPageSizeChange={(size) => {
                setPageSize(size);
                setCurrentPage(1);
              }}
            />
          )}
        </div>
      )}

      {/* CREATE TRANSFER MODAL */}
      {showCreateModal && (
        <div className="fixed inset-0 bg-slate-900/55 z-50 flex items-center justify-center p-4 backdrop-blur-[2px] animate-in fade-in duration-200">
          <div className="bg-white max-w-2xl w-full rounded-2xl shadow-2xl border border-slate-200 overflow-hidden max-h-[92vh] flex flex-col">
            <div className="h-[3px] w-full bg-[#8BC34A] shrink-0" />
            <div className="p-6 space-y-4 overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="text-base font-bold text-slate-800 flex items-center gap-2">
                <ArrowRightLeft className="w-5 h-5 text-[#689f38]" />
                Tạo Phiếu Điều Chuyển Kho
              </h3>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="text-slate-400 hover:text-slate-600 text-sm font-bold cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateSubmit} className="space-y-4 text-xs">
              {errorMsg && (
                <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-red-700 font-medium">
                  {errorMsg}
                </div>
              )}

              {/* Source (Nơi gửi) */}
              <div className="rounded-xl border border-slate-200 bg-slate-50/50 p-3 space-y-2">
                <div className="font-bold text-slate-800 text-xs">Nơi gửi (Kho xuất) *</div>
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                  <div className="sm:col-span-8">
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">Công ty gửi *</label>
                    <SearchableSelect
                      size="sm"
                      wrapText
                      disabled={!isSystemAdmin && allowedSenderCompanies.length <= 1}
                      value={fromCompanyId}
                      onChange={(newCompId) => {
                        setFromCompanyId(newCompId);
                        const sBranches = allowedSenderBranches.filter((b) => b.companyId === newCompId);
                        const nextFromBranchId = sBranches[0]?.id || '';
                        setFromBranchId(nextFromBranchId);
                        if (toBranchId === nextFromBranchId) {
                          const tBranches = branches.filter((b) => b.companyId === toCompanyId && b.id !== nextFromBranchId);
                          setToBranchId(tBranches[0]?.id || '');
                        }
                      }}
                      placeholder="-- Chọn công ty gửi --"
                      options={allowedSenderCompanies.map((c) => ({
                        value: c.id,
                        label: `${c.name} (${c.code})`,
                      }))}
                    />
                  </div>
                  <div className="sm:col-span-4">
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">Chi nhánh gửi *</label>
                    <SearchableSelect
                      size="sm"
                      disabled={!isSystemAdmin && sourceBranches.length <= 1}
                      value={fromBranchId}
                      onChange={(val) => {
                        setFromBranchId(val);
                        if (toBranchId === val) {
                          const tBranches = branches.filter((b) => b.companyId === toCompanyId && b.id !== val);
                          setToBranchId(tBranches[0]?.id || '');
                        }
                      }}
                      placeholder="-- Chọn chi nhánh gửi --"
                      options={sourceBranches.map((b) => ({
                        value: b.id,
                        label: `${b.name} (${b.code})`,
                      }))}
                    />
                  </div>
                </div>
              </div>

              {/* Destination (Nơi nhận) */}
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-3 space-y-2">
                <div className="font-bold text-emerald-900 text-xs">Nơi nhận (Kho đích) *</div>
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                  <div className="sm:col-span-8">
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">Công ty nhận *</label>
                    <SearchableSelect
                      size="sm"
                      wrapText
                      value={toCompanyId}
                      onChange={(newCompId) => {
                        setToCompanyId(newCompId);
                        const tBranches = branches.filter((b) => b.companyId === newCompId && b.id !== fromBranchId);
                        setToBranchId(tBranches[0]?.id || '');
                      }}
                      placeholder="-- Chọn công ty nhận --"
                      options={companies.map((c) => ({
                        value: c.id,
                        label: `${c.name} (${c.code})`,
                      }))}
                    />
                  </div>
                  <div className="sm:col-span-4">
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">Chi nhánh nhận *</label>
                    <SearchableSelect
                      size="sm"
                      value={toBranchId}
                      onChange={(val) => setToBranchId(val)}
                      placeholder="-- Chọn chi nhánh nhận --"
                      options={targetBranches.map((b) => ({
                        value: b.id,
                        label: `${b.name} (${b.code})`,
                      }))}
                    />
                  </div>
                </div>
              </div>

              {/* Multi-Item selection */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <label className="block font-bold text-slate-800">
                    Danh sách đồng phục / phụ kiện cần điều chuyển ({transferRows.length} mục) *
                  </label>
                  <button
                    type="button"
                    onClick={addTransferRow}
                    disabled={availableItems.length === 0}
                    className="inline-flex items-center gap-1 rounded-lg bg-[#8BC34A]/15 hover:bg-[#8BC34A]/25 disabled:opacity-40 text-[#33691E] font-bold px-2.5 py-1 text-[11px] transition cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Thêm loại đồng phục
                  </button>
                </div>

                {availableItems.length === 0 && (
                  <p className="text-[11px] text-amber-700 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">
                    Không có đồng phục khả dụng trong kho xuất này.
                  </p>
                )}

                <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                  {transferRows.map((row, idx) => {
                    const selectedItemObj = availableItems.find((i) => i.id === row.itemId);
                    const maxStock = selectedItemObj ? selectedItemObj.currentStock : undefined;
                    return (
                      <div
                        key={row.key}
                        className="rounded-xl border border-slate-200 bg-slate-50/70 p-2.5 flex flex-col sm:flex-row sm:items-end gap-2.5"
                      >
                        <div className="flex-1 min-w-0">
                          <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                            #{idx + 1}. Chọn Đồng phục trong kho *
                          </label>
                          <SearchableSelect
                            size="sm"
                            value={row.itemId}
                            onChange={(val) => updateTransferRow(row.key, { itemId: val })}
                            placeholder="-- Chọn đồng phục --"
                            options={availableItems.map((item) => ({
                              value: item.id,
                              label: `${item.itemName}${item.size ? ` - Size ${item.size}` : ''} (Tồn kho: ${item.currentStock})`,
                            }))}
                          />
                        </div>
                        <div className="w-full sm:w-32 shrink-0">
                          <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                            Số lượng chuyển *
                          </label>
                          <input
                            type="number"
                            min={1}
                            max={maxStock}
                            required
                            value={row.quantity}
                            onChange={(e) => updateTransferRow(row.key, { quantity: Number(e.target.value) })}
                            className="w-full rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-800"
                          />
                        </div>
                        {transferRows.length > 1 && (
                          <button
                            type="button"
                            onClick={() => removeTransferRow(row.key)}
                            title="Xóa dòng này"
                            className="p-2 rounded-xl border border-red-200 bg-red-50 text-red-600 hover:bg-red-100 transition cursor-pointer self-end"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Date & Summary */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Ngày điều chuyển *</label>
                  <DateInput
                    required
                    value={transferDate}
                    onChange={(e) => setTransferDate(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 p-2 text-xs"
                  />
                </div>
                <div className="flex flex-col justify-end">
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 px-3 py-2 text-[11px] text-emerald-900 font-medium">
                    Tổng cộng: <span className="font-bold">{transferRows.filter((r) => r.itemId).length}</span> loại đồng phục —{' '}
                    <span className="font-bold">
                      {transferRows.reduce((sum, r) => sum + (r.itemId ? Number(r.quantity) || 0 : 0), 0)}
                    </span>{' '}
                    sản phẩm
                  </div>
                </div>
              </div>

              {/* Notes */}
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Ghi chú điều chuyển</label>
                <textarea
                  rows={2}
                  placeholder="Lý do điều chuyển, bộ phận bàn giao..."
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 p-2 text-xs"
                />
              </div>

              <div className="flex justify-end gap-3 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="rounded-xl border border-slate-300 px-4 py-2 font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting || !transferRows.some((r) => r.itemId && Number(r.quantity) > 0)}
                  className="rounded-xl bg-[#8BC34A] hover:bg-[#7CB342] disabled:opacity-40 text-[#0F1F0E] font-bold px-5 py-2 shadow-xs transition cursor-pointer"
                >
                  {isSubmitting
                    ? 'Đang tạo...'
                    : `Tạo Phiếu Điều Chuyển (${transferRows.filter((r) => r.itemId).length} mục)`}
                </button>
              </div>
            </form>
            </div>
          </div>
        </div>
      )}

      {/* REJECT MODAL (ENTER REJECTION REASON) */}
      {showRejectModal && rejectingTransfer && (
        <div className="fixed inset-0 bg-slate-900/55 z-50 flex items-center justify-center p-4 backdrop-blur-[2px] animate-in fade-in duration-200">
          <div className="bg-white max-w-md w-full rounded-2xl shadow-2xl border border-slate-200 overflow-hidden">
            <div className="h-[3px] w-full bg-red-600" />
            <div className="p-6 space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <h3 className="text-base font-bold text-slate-800 flex items-center gap-2">
                <XCircle className="w-5 h-5 text-red-600" />
                Từ Chối Nhận Vật Tư / Tài Sản
              </h3>
              <button
                type="button"
                onClick={() => setShowRejectModal(false)}
                className="text-slate-400 hover:text-slate-600 text-sm font-bold cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <p className="text-xs text-slate-600">
              Bạn đang từ chối nhận phiếu điều chuyển <span className="font-bold text-slate-800">&ldquo;{rejectingTransfer.itemName}&rdquo;</span> từ <span className="font-semibold text-slate-800">{rejectingTransfer.fromCompany?.name || rejectingTransfer.fromCompanyId}</span>.
              Sau khi từ chối, đồng phục sẽ tự động được hoàn trả về tồn kho bên gửi.
            </p>

            <form onSubmit={handleRejectSubmit} className="space-y-4 text-xs">
              {errorMsg && (
                <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-red-700 font-medium">
                  {errorMsg}
                </div>
              )}

              <div>
                <label className="block font-bold text-slate-800 mb-1">
                  Lý do từ chối * <span className="text-red-600">(Bắt buộc nhập)</span>
                </label>
                <textarea
                  rows={3}
                  required
                  placeholder="VD: Sai thông số kỹ thuật, vật tư bị trầy xước, không đúng chủng loại đã thỏa thuận..."
                  value={rejectionReason}
                  onChange={(e) => setRejectionReason(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 p-2.5 text-xs text-slate-800 focus:ring-2 focus:ring-red-300 focus:outline-none"
                />
              </div>

              <div className="flex justify-end gap-3 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowRejectModal(false)}
                  className="rounded-xl border border-slate-300 px-4 py-2 font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
                >
                  Hủy bỏ
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting || !rejectionReason.trim()}
                  className="rounded-xl bg-red-600 hover:bg-red-700 disabled:opacity-40 text-white font-bold px-5 py-2 shadow-xs transition cursor-pointer"
                >
                  {isSubmitting ? 'Đang gửi...' : 'Xác Nhận Từ Chối'}
                </button>
              </div>
            </form>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
