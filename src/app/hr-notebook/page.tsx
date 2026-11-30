'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  Plus,
  Check,
  Calendar,
  Bell,
  Clock,
  CheckCircle2,
  AlertCircle,
  Search,
  Trash2,
  Pencil,
  UserCheck,
} from 'lucide-react';
import TablePagination from '@/components/TablePagination';
import { SearchBar } from '@/components/ui/SearchBar';
import { SortableTh } from '@/components/ui/SortableTh';
import { sortRows, toggleSortState, type SortState } from '@/lib/table-sort';
import { formatVNDate, formatVNDateTime } from '@/lib/date-format';
import { clearClientCache } from '@/lib/client-cache';
import { SearchableSelect } from '@/components/ui/SearchableSelect';
import { DateInput } from '@/components/ui/DateInput';
import { ModalShell } from '@/components/ui/ModalShell';
import { Button } from '@/components/ui/Button';
import { useConfirm } from '@/components/ui/ConfirmDialog';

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

function getPriorityMeta(priority: string) {
  switch (priority) {
    case 'HIGH':
      return {
        label: 'Quan trọng / Gấp',
        badgeClass: 'bg-[#FEE2E2] text-[#B91C1C] border-[#FECACA]',
      };
    case 'LOW':
      return {
        label: 'Thấp',
        badgeClass: 'bg-[#F1F5F9] text-[#475569] border-[#E2E8F0]',
      };
    default:
      return {
        label: 'Bình thường',
        badgeClass: 'bg-[#F8FAFC] text-[#1F2937] border-[#CBD5E1]',
      };
  }
}

export default function HrNotebookPage() {
  const { confirm, showToast, showAlert } = useConfirm();
  const todayVN = useMemo(() => getTodayVNYMD(), []);
  const [tasks, setTasks] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [isDirector, setIsDirector] = useState(false);
  const [filterTab, setFilterTab] = useState<'ALL' | 'DUE' | 'UPCOMING' | 'COMPLETED'>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);

  const [showModal, setShowModal] = useState(false);
  const [editingTask, setEditingTask] = useState<any | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');
  const [formData, setFormData] = useState({
    title: '',
    dueDate: getTodayVNYMD(),
    priority: 'NORMAL',
    description: '',
  });

  const [togglingId, setTogglingId] = useState<string | null>(null);

  const notifyBellRefresh = () => {
    clearClientCache();
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('hrms:refresh-notifications'));
    }
  };

  const fetchTasks = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/hr-notebook', { cache: 'no-store' });
      const data = await res.json();
      setTasks(Array.isArray(data) ? data : []);
    } catch {
      setTasks([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchTasks();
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
    const handleRefresh = () => fetchTasks();
    window.addEventListener('hrms:refresh-notebook', handleRefresh);
    return () => window.removeEventListener('hrms:refresh-notebook', handleRefresh);
  }, []);

  const openCreateModal = () => {
    setEditingTask(null);
    setFormError('');
    setFormData({
      title: '',
      dueDate: todayVN,
      priority: 'NORMAL',
      description: '',
    });
    setShowModal(true);
  };

  const openEditModal = (task: any) => {
    setEditingTask(task);
    setFormError('');
    setFormData({
      title: task.title || '',
      dueDate: task.dueDate || todayVN,
      priority: task.priority || 'NORMAL',
      description: task.description || '',
    });
    setShowModal(true);
  };

  const handleSaveModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.title.trim()) {
      setFormError('Vui lòng nhập nội dung công việc phải làm.');
      return;
    }
    setSubmitting(true);
    setFormError('');
    try {
      const res = await fetch('/api/hr-notebook', {
        method: editingTask ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(editingTask ? { id: editingTask.id, ...formData } : formData),
      });
      const data = await res.json();
      if (!res.ok) {
        setFormError(data?.error || 'Không thể lưu công việc');
        return;
      }
      setShowModal(false);
      await fetchTasks();
      notifyBellRefresh();
      showToast(editingTask ? 'Đã cập nhật công việc nhắc việc' : 'Đã thêm công việc mới vào Sổ tay nhân sự');
    } catch {
      setFormError('Lỗi kết nối máy chủ');
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleComplete = async (task: any) => {
    if (togglingId === task.id) return;
    setTogglingId(task.id);
    try {
      const res = await fetch('/api/hr-notebook', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: task.id,
          isCompleted: !task.isCompleted,
        }),
      });
      if (res.ok) {
        await fetchTasks();
        notifyBellRefresh();
      }
    } finally {
      setTogglingId(null);
    }
  };

  const handleDeleteTask = async (task: any) => {
    const ok = await confirm({
      title: 'Xác nhận xóa công việc',
      message: `Bạn có chắc muốn xóa công việc "${task.title}" khỏi Sổ tay nhân sự?`,
      confirmText: 'Đồng ý xóa',
      variant: 'danger',
    });
    if (!ok) return;
    try {
      const res = await fetch(`/api/hr-notebook?id=${encodeURIComponent(task.id)}`, {
        method: 'DELETE',
      });
      if (res.ok) {
        await fetchTasks();
        notifyBellRefresh();
        showToast('Đã xóa công việc khỏi Sổ tay nhân sự');
      }
    } catch {
      await showAlert({
        title: 'Lỗi xóa công việc',
        message: 'Không thể xóa công việc lúc này.',
        variant: 'danger',
      });
    }
  };

  const counts = useMemo(() => {
    let dueCount = 0;
    let upcomingCount = 0;
    let completedCount = 0;
    let pendingCount = 0;

    for (const t of tasks) {
      if (t.isCompleted) {
        completedCount++;
      } else {
        pendingCount++;
        if (t.dueDate <= todayVN) {
          dueCount++;
        } else {
          upcomingCount++;
        }
      }
    }

    return {
      total: tasks.length,
      dueCount,
      upcomingCount,
      completedCount,
      pendingCount,
    };
  }, [tasks, todayVN]);

  const filteredTasks = useMemo(() => {
    return tasks.filter((t) => {
      if (filterTab === 'DUE' && (t.isCompleted || t.dueDate > todayVN)) return false;
      if (filterTab === 'UPCOMING' && (t.isCompleted || t.dueDate <= todayVN)) return false;
      if (filterTab === 'COMPLETED' && !t.isCompleted) return false;

      if (fromDate && t.dueDate < fromDate) return false;
      if (toDate && t.dueDate > toDate) return false;

      if (searchQuery.trim()) {
        const q = searchQuery.trim().toLowerCase();
        const titleMatch = String(t.title || '').toLowerCase().includes(q);
        const descMatch = String(t.description || '').toLowerCase().includes(q);
        const creatorMatch = String(t.createdBy || '').toLowerCase().includes(q);
        if (!titleMatch && !descMatch && !creatorMatch) return false;
      }

      return true;
    });
  }, [tasks, filterTab, fromDate, toDate, searchQuery, todayVN]);

  useEffect(() => {
    setCurrentPage(1);
  }, [filterTab, fromDate, toDate, searchQuery, pageSize]);

  const [sort, setSort] = useState<SortState | null>(null);
  const handleSort = (key: string) => {
    setSort((prev) => toggleSortState(prev, key, 'asc'));
    setCurrentPage(1);
  };

  const sortedTasks = useMemo(
    () =>
      sortRows(filteredTasks, sort, {
        isCompleted: (t) => (t.isCompleted ? 1 : 0),
        dueDate: (t) => t.dueDate || '',
        title: (t) => t.title || '',
        priority: (t) => (t.priority === 'HIGH' ? 3 : t.priority === 'NORMAL' ? 2 : 1),
        createdBy: (t) => t.createdBy || '',
      }),
    [filteredTasks, sort]
  );

  const paginatedTasks = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return sortedTasks.slice(start, start + pageSize);
  }, [sortedTasks, currentPage, pageSize]);

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="bg-white rounded-xl border border-[#E2E8F0] p-5 shadow-2xs flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-[22px] leading-[30px] font-bold text-[#0F172A] flex items-center gap-2.5">
            <span className="w-9 h-9 rounded-lg bg-[#F1F8E9] border border-[#C5E1A5] flex items-center justify-center text-[#2E7D32] shrink-0">
              <BookOpen className="w-5 h-5" />
            </span>
            Sổ tay nhân sự — Lịch nhắc công việc
          </h1>
          <p className="text-[#475569] text-xs pl-11">
            Ghi chú ngày nào cần làm công việc gì; đến ngày thực hiện hệ thống tự động báo trên Chuông thông báo. Nhấp đúp dòng để chỉnh sửa.
          </p>
        </div>

        {!isDirector && (
          <Button variant="primary" leftIcon={<Plus className="w-4 h-4" />} onClick={openCreateModal}>
            Thêm công việc mới
          </Button>
        )}
      </div>

      {/* 4 KPI Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <button
          type="button"
          onClick={() => setFilterTab('DUE')}
          className={`text-left bg-white rounded-lg border p-4 shadow-2xs flex items-center justify-between transition cursor-pointer ${
            filterTab === 'DUE' ? 'border-[#DC2626] ring-2 ring-[#DC2626]/20' : 'border-[#E2E8F0] hover:border-[#CBD5E1]'
          }`}
        >
          <div>
            <div className="text-[11px] font-bold text-[#B91C1C] uppercase tracking-wider">
              Đến hạn / Cần làm hôm nay
            </div>
            <div className="text-2xl font-extrabold text-[#B91C1C] font-mono mt-1">{counts.dueCount}</div>
            <div className="text-[11px] text-[#64748B] mt-0.5">Đang hiển thị trên chuông báo</div>
          </div>
          <div className="w-10 h-10 rounded-lg bg-[#FEE2E2] text-[#DC2626] border border-[#FECACA] flex items-center justify-center shrink-0">
            <Bell className="w-5 h-5" />
          </div>
        </button>

        <button
          type="button"
          onClick={() => setFilterTab('UPCOMING')}
          className={`text-left bg-white rounded-lg border p-4 shadow-2xs flex items-center justify-between transition cursor-pointer ${
            filterTab === 'UPCOMING' ? 'border-[#8BC34A] ring-2 ring-[#8BC34A]/30' : 'border-[#E2E8F0] hover:border-[#CBD5E1]'
          }`}
        >
          <div>
            <div className="text-[11px] font-bold text-[#475569] uppercase tracking-wider">
              Công việc sắp tới
            </div>
            <div className="text-2xl font-extrabold text-[#0F172A] font-mono mt-1">{counts.upcomingCount}</div>
            <div className="text-[11px] text-[#64748B] mt-0.5">Chưa tới ngày thực hiện</div>
          </div>
          <div className="w-10 h-10 rounded-lg bg-[#F8FAFC] text-[#475569] border border-[#CBD5E1] flex items-center justify-center shrink-0">
            <Clock className="w-5 h-5" />
          </div>
        </button>

        <button
          type="button"
          onClick={() => setFilterTab('ALL')}
          className={`text-left bg-white rounded-lg border p-4 shadow-2xs flex items-center justify-between transition cursor-pointer ${
            filterTab === 'ALL' ? 'border-[#8BC34A] ring-2 ring-[#8BC34A]/30' : 'border-[#E2E8F0] hover:border-[#CBD5E1]'
          }`}
        >
          <div>
            <div className="text-[11px] font-bold text-[#475569] uppercase tracking-wider">
              Tổng việc chưa làm
            </div>
            <div className="text-2xl font-extrabold text-[#0F172A] font-mono mt-1">{counts.pendingCount}</div>
            <div className="text-[11px] text-[#64748B] mt-0.5">Tất cả công việc đang mở</div>
          </div>
          <div className="w-10 h-10 rounded-lg bg-[#F8FAFC] text-[#475569] border border-[#CBD5E1] flex items-center justify-center shrink-0">
            <AlertCircle className="w-5 h-5" />
          </div>
        </button>

        <button
          type="button"
          onClick={() => setFilterTab('COMPLETED')}
          className={`text-left bg-white rounded-lg border p-4 shadow-2xs flex items-center justify-between transition cursor-pointer ${
            filterTab === 'COMPLETED' ? 'border-[#8BC34A] ring-2 ring-[#8BC34A]/30' : 'border-[#E2E8F0] hover:border-[#CBD5E1]'
          }`}
        >
          <div>
            <div className="text-[11px] font-bold text-[#2E7D32] uppercase tracking-wider">
              Đã làm xong
            </div>
            <div className="text-2xl font-extrabold text-[#2E7D32] font-mono mt-1">{counts.completedCount}</div>
            <div className="text-[11px] text-[#64748B] mt-0.5">Nhân sự đã tick hoàn thành</div>
          </div>
          <div className="w-10 h-10 rounded-lg bg-[#F1F8E9] text-[#2E7D32] border border-[#C5E1A5] flex items-center justify-center shrink-0">
            <CheckCircle2 className="w-5 h-5" />
          </div>
        </button>
      </div>

      {/* Filter Bar & Table */}
      <div className="bg-white rounded-xl border border-[#E2E8F0] shadow-2xs overflow-hidden">
        <div className="p-4 border-b border-[#E2E8F0] bg-[#F8FAFC] flex flex-col xl:flex-row xl:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {[
              { key: 'ALL', label: `Tất cả (${counts.total})` },
              { key: 'DUE', label: `Đến hạn / Hôm nay (${counts.dueCount})` },
              { key: 'UPCOMING', label: `Sắp tới (${counts.upcomingCount})` },
              { key: 'COMPLETED', label: `Đã làm xong (${counts.completedCount})` },
            ].map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => setFilterTab(tab.key as any)}
                className={`h-8 px-3 rounded-md text-xs font-semibold transition cursor-pointer ${
                  filterTab === tab.key
                    ? 'bg-[#8BC34A] text-[#0F1F0E] border border-[#7CB342] shadow-2xs'
                    : 'bg-white border border-[#CBD5E1] text-[#475569] hover:bg-[#F1F5F9]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex items-center gap-1.5 bg-white border border-[#CBD5E1] rounded-md px-2.5 h-9 text-xs">
              <Calendar className="w-3.5 h-3.5 text-[#64748B]" />
              <span className="text-[#64748B] font-semibold whitespace-nowrap">Từ ngày:</span>
              <DateInput
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                className="w-[125px] bg-transparent font-mono font-bold text-[#0F172A] focus:outline-none cursor-pointer"
              />
            </div>
            <div className="flex items-center gap-1.5 bg-white border border-[#CBD5E1] rounded-md px-2.5 h-9 text-xs">
              <Calendar className="w-3.5 h-3.5 text-[#64748B]" />
              <span className="text-[#64748B] font-semibold whitespace-nowrap">Đến ngày:</span>
              <DateInput
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                className="w-[125px] bg-transparent font-mono font-bold text-[#0F172A] focus:outline-none cursor-pointer"
              />
            </div>
            {(fromDate || toDate) && (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  setFromDate('');
                  setToDate('');
                }}
              >
                Xóa lọc ngày
              </Button>
            )}
            <SearchBar
              value={searchQuery}
              onSearch={setSearchQuery}
              size="sm"
              placeholder="Tìm nội dung công việc..."
              className="w-full sm:w-80"
            />
          </div>
        </div>

        {loading ? (
          <div className="p-12 text-center text-[#64748B] text-xs animate-pulse">
            Đang tải dữ liệu Sổ tay nhân sự...
          </div>
        ) : filteredTasks.length === 0 ? (
          <div className="p-12 text-center space-y-2">
            <div className="w-12 h-12 rounded-lg bg-[#F1F8E9] text-[#2E7D32] border border-[#C5E1A5] flex items-center justify-center mx-auto">
              <BookOpen className="w-6 h-6" />
            </div>
            <div className="font-bold text-[#1F2937] text-sm">Chưa có công việc nào trong mục này</div>
            <p className="text-xs text-[#64748B]">
              Bấm nút <strong>Thêm công việc mới</strong> ở góc trên bên phải để tạo lịch nhắc việc trên chuông thông báo.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs text-[#1F2937] min-w-[960px]">
              <thead className="bg-[#F8FAFC] text-[11px] font-bold text-[#475569] uppercase tracking-wider border-b border-[#E2E8F0]">
                <tr>
                  <SortableTh label="Xác nhận làm" sortKey="isCompleted" sort={sort} onSort={handleSort} align="center" className="px-4 py-3.5 w-32 text-center" />
                  <SortableTh label="Ngày phải làm" sortKey="dueDate" sort={sort} onSort={handleSort} className="px-4 py-3.5 w-36" />
                  <SortableTh label="Nội dung công việc" sortKey="title" sort={sort} onSort={handleSort} className="px-4 py-3.5 min-w-[200px]" />
                  <SortableTh label="Mức độ ưu tiên" sortKey="priority" sort={sort} onSort={handleSort} align="center" className="px-4 py-3.5 w-36 text-center" />
                  <th className="px-4 py-3.5 w-48 whitespace-nowrap">Trạng thái nhắc chuông</th>
                  <SortableTh label="Người tạo / Hoàn thành" sortKey="createdBy" sort={sort} onSort={handleSort} className="px-4 py-3.5 w-48" />
                  {!isDirector && <th className="px-4 py-3.5 w-28 text-right sticky right-0 bg-[#F8FAFC] shadow-[-6px_0_12px_-4px_rgba(0,0,0,0.06)] z-10">Thao tác</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9]">
                {paginatedTasks.map((task) => {
                  const priorityMeta = getPriorityMeta(task.priority);
                  const isDueOrOverdue = !task.isCompleted && task.dueDate <= todayVN;
                  const isOverdue = !task.isCompleted && task.dueDate < todayVN;
                  const isToday = !task.isCompleted && task.dueDate === todayVN;

                  return (
                    <tr
                      key={task.id}
                      onDoubleClick={() => {
                        if (!isDirector) openEditModal(task);
                      }}
                      className={`group transition select-none ${!isDirector ? 'cursor-pointer' : ''} ${
                        task.isCompleted
                          ? 'bg-[#F8FAFC] text-[#64748B]'
                          : isDueOrOverdue
                          ? 'bg-[#FEE2E2]/25 hover:bg-[#FEE2E2]/40'
                          : 'hover:bg-[#F1F8E9]/60'
                      }`}
                    >
                      <td className="px-4 py-3.5 text-center whitespace-nowrap">
                        {isDirector ? (
                          <span
                            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-bold border ${
                              task.isCompleted
                                ? 'bg-[#F1F8E9] text-[#2E7D32] border-[#C5E1A5]'
                                : 'bg-white text-[#64748B] border-[#CBD5E1]'
                            }`}
                          >
                            {task.isCompleted ? 'Đã làm' : 'Chưa làm'}
                          </span>
                        ) : (
                        <button
                          type="button"
                          disabled={togglingId === task.id}
                          onClick={(e) => {
                            e.stopPropagation();
                            handleToggleComplete(task);
                          }}
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-bold border transition cursor-pointer disabled:opacity-50 ${
                            task.isCompleted
                              ? 'bg-[#F1F8E9] text-[#2E7D32] border-[#C5E1A5]'
                              : 'bg-white text-[#1F2937] border-[#CBD5E1] hover:border-[#8BC34A] hover:bg-[#F1F8E9]'
                          }`}
                          title={task.isCompleted ? 'Nhấn để bỏ đánh dấu Đã làm' : 'Nhấn để tick Đã làm xong'}
                        >
                          <span
                            className={`w-4 h-4 rounded flex items-center justify-center border ${
                              task.isCompleted
                                ? 'bg-[#2E7D32] border-[#2E7D32] text-white'
                                : 'border-[#94A3B8] bg-white'
                            }`}
                          >
                            {task.isCompleted && <Check className="w-3 h-3 stroke-[3]" />}
                          </span>
                          <span>{task.isCompleted ? 'Đã làm' : 'Tick đã làm'}</span>
                        </button>
                        )}
                      </td>

                      <td className="px-4 py-3.5 whitespace-nowrap">
                        <div
                          className={`font-mono font-bold text-sm ${
                            task.isCompleted
                              ? 'text-[#94A3B8] line-through'
                              : isOverdue || isToday
                              ? 'text-[#DC2626]'
                              : 'text-[#0F172A]'
                          }`}
                        >
                          {formatVNDate(task.dueDate)}
                        </div>
                      </td>

                      <td className="px-4 py-3.5">
                        <div
                          className={`font-bold text-sm ${
                            task.isCompleted ? 'line-through text-[#94A3B8]' : 'text-[#0F172A]'
                          }`}
                        >
                          {task.title}
                        </div>
                        {task.description && (
                          <div className="text-xs text-[#475569] mt-0.5 whitespace-pre-wrap">
                            {task.description}
                          </div>
                        )}
                      </td>

                      <td className="px-4 py-3.5 text-center whitespace-nowrap">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-bold border ${priorityMeta.badgeClass}`}
                        >
                          {priorityMeta.label}
                        </span>
                      </td>

                      <td className="px-4 py-3.5 whitespace-nowrap">
                        {task.isCompleted ? (
                          <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-[11px] font-bold bg-[#F1F8E9] text-[#2E7D32] border border-[#C5E1A5]">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Đã hoàn thành
                          </span>
                        ) : isOverdue ? (
                          <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-[11px] font-bold bg-[#FEE2E2] text-[#B91C1C] border border-[#FECACA]">
                            <Bell className="w-3.5 h-3.5 text-[#DC2626]" />
                            Quá hạn (Đang báo chuông)
                          </span>
                        ) : isToday ? (
                          <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-[11px] font-bold bg-[#FEE2E2] text-[#B91C1C] border border-[#FECACA]">
                            <Bell className="w-3.5 h-3.5 text-[#DC2626]" />
                            Đến ngày làm (Đang báo chuông)
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-[11px] font-bold bg-[#F1F5F9] text-[#475569] border border-[#E2E8F0]">
                            <Clock className="w-3.5 h-3.5 text-[#64748B]" />
                            Chờ đến ngày {formatVNDate(task.dueDate)}
                          </span>
                        )}
                      </td>

                      <td className="px-4 py-3.5">
                        <div className="text-[11px] text-[#475569] flex items-center gap-1">
                          <UserCheck className="w-3.5 h-3.5 text-[#2E7D32] shrink-0" />
                          <span>
                            Tạo: <strong>{task.createdBy || 'Nhân sự'}</strong>
                          </span>
                        </div>
                        {task.isCompleted && task.completedAt && (
                          <div className="text-[10px] text-[#2E7D32] font-mono font-medium mt-0.5">
                            Xong: {formatVNDateTime(task.completedAt)} ({task.completedBy || 'Nhân sự'})
                          </div>
                        )}
                      </td>

                      {!isDirector && (
                        <td className="px-4 py-3.5 text-right whitespace-nowrap space-x-1.5 sticky right-0 bg-white group-hover:bg-[#F1F8E9] shadow-[-6px_0_12px_-4px_rgba(0,0,0,0.06)] z-10">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              openEditModal(task);
                            }}
                            className="p-1.5 rounded-md border border-[#CBD5E1] bg-white hover:bg-[#F1F5F9] text-[#1F2937] transition cursor-pointer"
                            title="Chỉnh sửa công việc"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleDeleteTask(task);
                            }}
                            className="p-1.5 rounded-md border border-[#FECACA] bg-white hover:bg-[#FEF2F2] text-[#DC2626] transition cursor-pointer"
                            title="Xóa công việc"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        <TablePagination
          totalItems={filteredTasks.length}
          currentPage={currentPage}
          pageSize={pageSize}
          onPageChange={setCurrentPage}
          onPageSizeChange={(size) => {
            setPageSize(size);
            setCurrentPage(1);
          }}
        />
      </div>

      {/* Create / Edit Task Modal */}
      <ModalShell
        open={showModal}
        onClose={() => setShowModal(false)}
        icon={BookOpen}
        title={editingTask ? 'Chỉnh sửa công việc' : 'Thêm công việc nhắc hẹn mới'}
        subtitle="Công việc đến hạn sẽ tự động hiển thị trên Chuông thông báo cho đến khi được tick Đã làm."
        size="md"
        footer={
          <>
            <Button variant="secondary" onClick={() => setShowModal(false)}>
              Hủy
            </Button>
            <Button
              variant="primary"
              isLoading={submitting}
              onClick={handleSaveModal as any}
            >
              {editingTask ? 'Cập nhật' : 'Lưu công việc'}
            </Button>
          </>
        }
      >
        <form onSubmit={handleSaveModal} className="space-y-4 text-xs">
          {formError && (
            <div className="p-3 rounded-lg border border-[#FECACA] bg-[#FEE2E2] text-[#B91C1C] font-medium">
              {formError}
            </div>
          )}

          <div>
            <label className="block font-semibold text-[#1F2937] mb-1">
              Nội dung công việc phải làm <span className="text-[#DC2626]">*</span>
            </label>
            <input
              type="text"
              required
              value={formData.title}
              onChange={(e) => setFormData({ ...formData, title: e.target.value })}
              placeholder="Nhập tên công việc cần thực hiện..."
              className="nt-input"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-[#1F2937] mb-1">
                Ngày phải làm <span className="text-[#DC2626]">*</span>
              </label>
              <DateInput
                required
                value={formData.dueDate}
                onChange={(e) => setFormData({ ...formData, dueDate: e.target.value })}
                className="nt-input font-mono font-bold cursor-pointer"
              />
            </div>

            <div>
              <label className="block font-semibold text-[#1F2937] mb-1">Mức độ ưu tiên</label>
              <SearchableSelect
                value={formData.priority}
                options={[
                  { value: 'NORMAL', label: 'Bình thường' },
                  { value: 'HIGH', label: 'Quan trọng / Gấp' },
                  { value: 'LOW', label: 'Thấp' },
                ]}
                onChange={(val) => setFormData({ ...formData, priority: val || 'NORMAL' })}
              />
            </div>
          </div>

          <div>
            <label className="block font-semibold text-[#1F2937] mb-1">Ghi chú chi tiết</label>
            <textarea
              rows={3}
              value={formData.description}
              onChange={(e) => setFormData({ ...formData, description: e.target.value })}
              placeholder="Ghi chú chi tiết về nhân sự, hồ sơ hoặc nội dung cần chuẩn bị..."
              className="w-full px-3 py-2 border border-[#CBD5E1] rounded-md text-xs text-[#0F172A] focus:border-[#8BC34A] focus:ring-2 focus:ring-[#8BC34A]/30 focus:outline-none"
            />
          </div>
        </form>
      </ModalShell>
    </div>
  );
}
