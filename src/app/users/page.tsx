'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  KeyRound,
  Pencil,
  Plus,
  ShieldCheck,
  UserCheck,
  UserX,
  Lock,
  Unlock,
  Trash2,
  BellRing,
  MonitorSmartphone,
  Clock,
  RefreshCw,
  Check,
  X,
  Ban,
  QrCode,
  Eye,
  EyeOff,
  Copy,
  ShieldAlert,
} from 'lucide-react';
import TablePagination from '@/components/TablePagination';
import { SearchableSelect } from '@/components/ui/SearchableSelect';
import { SearchBar } from '@/components/ui/SearchBar';
import { SortableTh } from '@/components/ui/SortableTh';
import { sortRows, toggleSortState, type SortState } from '@/lib/table-sort';
import { ModalShell } from '@/components/ui/ModalShell';
import { Button } from '@/components/ui/Button';
import { AlertBanner } from '@/components/ui/AlertBanner';
import { useConfirm } from '@/components/ui/ConfirmDialog';
import { formatVNDateTime } from '@/lib/date-format';
import { prepareClientDevicePayload } from '@/lib/device-guard-client';

const roleOptions = [
  ['SYSTEM_ADMIN', 'Quản trị hệ thống (Thấy tất cả khu vực)'],
  ['SUPERVISORY_BOARD', 'Ban kiểm soát (Chỉ xem nhiều công ty — Không thao tác & ẩn HĐ)'],
  ['DIRECTOR', 'Giám đốc (Chỉ xem — Không thao tác & ẩn HĐ)'],
  ['MARKETING_MANAGER', 'Trưởng phòng Marketing (Ứng cử viên Toàn Tập đoàn — Được sửa trạng thái)'],
  ['MARKETING', 'Marketing (Chỉ truy cập Ứng cử viên — Chọn mọi đơn vị)'],
  ['COMPANY_ADMIN', 'Quản trị công ty'],
  ['HR', 'Nhân sự (HR)'],
  ['DEPT_MANAGER', 'Quản lý phòng'],
  ['ACCOUNTANT', 'Kế toán lương'],
  ['EMPLOYEE', 'Nhân viên'],
] as const;

const roleLabels: Record<string, string> = Object.fromEntries(roleOptions);

const maxDeviceOptions = [
  { value: '1', label: '1 thiết bị (Mặc định — Khuyến nghị)' },
  { value: '2', label: '2 thiết bị' },
  { value: '3', label: '3 thiết bị' },
  { value: '5', label: '5 thiết bị' },
  { value: '10', label: '10 thiết bị' },
];

const emptyForm = {
  linkedEmployeeId: '',
  employeeCode: '',
  fullName: '',
  email: '',
  phone: '',
  password: '',
  companyId: '',
  companyIds: [] as string[],
  allCompanies: true,
  branchIds: [] as string[],
  role: 'HR',
  maxDevices: 1,
  isActive: true,
};

function formatRemaining8h(expiresAt: string | null | undefined): string {
  if (!expiresAt) return '';
  const diffMs = new Date(expiresAt).getTime() - Date.now();
  if (diffMs <= 0) return 'Đã hết hạn 8h';
  const hrs = Math.floor(diffMs / 3600000);
  const mins = Math.floor((diffMs % 3600000) / 60000);
  return `Còn ${hrs}h ${mins}p`;
}

export default function UsersPage() {
  const router = useRouter();
  const { confirm, showToast, showAlert } = useConfirm();
  const [currentAdminEmail, setCurrentAdminEmail] = useState('');
  const [users, setUsers] = useState<any[]>([]);
  const [companies, setCompanies] = useState<any[]>([]);
  const [pendingDevices, setPendingDevices] = useState<any[]>([]);
  const [recordedDevices, setRecordedDevices] = useState<any[]>([]);
  const [pendingNotes, setPendingNotes] = useState<Record<string, string>>({});

  // Admin 2FA state
  const [totpStatus, setTotpStatus] = useState<{
    totpEnabled: boolean;
    recoveryCode: string;
    isDirectLocalhost: boolean;
  }>({ totpEnabled: false, recoveryCode: '', isDirectLocalhost: false });
  const [showRecoveryCode, setShowRecoveryCode] = useState(false);
  const [show2faModal, setShow2faModal] = useState(false);
  const [qrSetupData, setQrSetupData] = useState<{ secret: string; qrSvg: string } | null>(null);
  const [totpVerifyCode, setTotpVerifyCode] = useState('');
  const [showDisable2faModal, setShowDisable2faModal] = useState(false);
  const [disable2faCode, setDisable2faCode] = useState('');

  // User Create / Edit Modal
  const [form, setForm] = useState(emptyForm);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [showModal, setShowModal] = useState(false);
  const [employeeOptions, setEmployeeOptions] = useState<any[]>([]);
  const [loadingEmployees, setLoadingEmployees] = useState(false);
  const [accountTab, setAccountTab] = useState<'ALL' | 'OPERATIONAL' | 'UNLINKED' | 'LOCKED'>('ALL');

  // Quick Password Reset Modal
  const [resetPwdUser, setResetPwdUser] = useState<any | null>(null);
  const [newResetPassword, setNewResetPassword] = useState('');
  const [revokeOnReset, setRevokeOnReset] = useState(true);

  // Rename Device Note Modal
  const [renamingDevice, setRenamingDevice] = useState<any | null>(null);
  const [renameNoteText, setRenameNoteText] = useState('');

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [deviceSearch, setDeviceSearch] = useState('');
  const [deviceFilter, setDeviceFilter] = useState<'ALL' | 'APPROVED' | 'SHIFT_8H' | 'REVOKED'>('ALL');
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);
  const [isProcessing, setIsProcessing] = useState(false);
  const [busyDeviceId, setBusyDeviceId] = useState<string | null>(null);

  const loadDevicesAnd2fa = async () => {
    try {
      const [devRes, twoFaRes] = await Promise.all([
        fetch('/api/devices', { cache: 'no-store' }),
        fetch('/api/auth/admin-2fa', { cache: 'no-store' }),
      ]);
      if (devRes.ok) {
        const devData = await devRes.json();
        setPendingDevices(Array.isArray(devData.pendingDevices) ? devData.pendingDevices : []);
        setRecordedDevices(Array.isArray(devData.recordedDevices) ? devData.recordedDevices : []);
      }
      if (twoFaRes.ok) {
        const tData = await twoFaRes.json();
        setTotpStatus({
          totpEnabled: Boolean(tData.totpEnabled),
          recoveryCode: tData.recoveryCode || '',
          isDirectLocalhost: Boolean(tData.isDirectLocalhost),
        });
      }
    } catch {}
  };

  const load = async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const [sessionRes, usersRes] = await Promise.all([
        fetch('/api/auth/me'),
        fetch('/api/users', { cache: 'no-store' }),
      ]);
      const session = await sessionRes.json();
      if (!session.user?.isSystemAdmin) {
        router.replace('/');
        return;
      }
      setCurrentAdminEmail(session.user.email || 'admin');
      const data = await usersRes.json();
      setCompanies(Array.isArray(session.companies) ? session.companies : []);
      if (!usersRes.ok) {
        setError(data.error || 'Không thể tải danh sách tài khoản');
      } else {
        setUsers(Array.isArray(data) ? data : []);
      }
      await loadDevicesAnd2fa();
    } catch {
      if (!silent) setError('Lỗi kết nối máy chủ');
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => {
    load();
    const timer = setInterval(() => {
      loadDevicesAnd2fa();
    }, 5000);
    return () => clearInterval(timer);
  }, []);

  const tabCounts = useMemo(() => {
    let operational = 0;
    let unlinked = 0;
    let locked = 0;
    for (const u of users) {
      const primaryRole = u.companyRoles?.[0]?.role;
      if (u.isSystemAdmin || (primaryRole && primaryRole !== 'EMPLOYEE')) operational++;
      if (!u.isSystemAdmin && !u.employeeCode) unlinked++;
      if (!u.isActive) locked++;
    }
    return { all: users.length, operational, unlinked, locked };
  }, [users]);

  const filteredUsers = useMemo(
    () =>
      users.filter((user) => {
        const primaryRole = user.companyRoles?.[0]?.role;
        if (accountTab === 'OPERATIONAL' && !user.isSystemAdmin && (!primaryRole || primaryRole === 'EMPLOYEE')) {
          return false;
        }
        if (accountTab === 'UNLINKED' && (user.isSystemAdmin || user.employeeCode)) {
          return false;
        }
        if (accountTab === 'LOCKED' && user.isActive) {
          return false;
        }
        const companyNames = Array.isArray(user.companyRoles)
          ? user.companyRoles.map((r: any) => `${r.company?.name || ''} ${r.company?.code || ''}`).join(' ')
          : '';
        return `${user.fullName} ${user.email} ${user.employeeCode || ''} ${user.linkedEmployeeName || ''} ${user.phone || ''} ${companyNames}`
          .toLowerCase()
          .includes(search.toLowerCase());
      }),
    [users, search, accountTab]
  );

  const filteredRecordedDevices = useMemo(() => {
    return recordedDevices.filter((d) => {
      if (deviceFilter === 'APPROVED' && d.deviceStatus !== 'APPROVED') return false;
      if (deviceFilter === 'SHIFT_8H' && !(d.deviceStatus === 'APPROVED' && d.expiresAt)) return false;
      if (deviceFilter === 'REVOKED' && d.deviceStatus !== 'REVOKED') return false;
      if (!deviceSearch.trim()) return true;
      const q = deviceSearch.trim().toLowerCase();
      return `${d.fullName} ${d.username} ${d.verifyCode} ${d.deviceName} ${d.note || ''} ${d.ipAddress || ''} ${d.companyName || ''}`
        .toLowerCase()
        .includes(q);
    });
  }, [recordedDevices, deviceFilter, deviceSearch]);

  useEffect(() => {
    setCurrentPage(1);
  }, [search, accountTab]);

  const [sort, setSort] = useState<SortState | null>(null);
  const handleSort = (key: string) => {
    setSort((prev) => toggleSortState(prev, key, 'asc'));
    setCurrentPage(1);
  };

  const sortedUsers = useMemo(
    () =>
      sortRows(filteredUsers, sort, {
        fullName: (u) => u.fullName || u.email,
        companyName: (u) => u.companyRoles?.[0]?.company?.name || '',
        role: (u) => (u.isSystemAdmin ? 'Quản trị hệ thống' : u.companyRoles?.[0]?.role || ''),
        maxDevices: (u) => Number(u.approvedDeviceCount || 0),
        isActive: (u) => (u.isActive ? 1 : 0),
      }),
    [filteredUsers, sort]
  );

  const paginatedUsers = useMemo(
    () => sortedUsers.slice((currentPage - 1) * pageSize, currentPage * pageSize),
    [sortedUsers, currentPage, pageSize]
  );

  const ensureEmployeeOptionsLoaded = async () => {
    if (employeeOptions.length > 0 || loadingEmployees) return;
    setLoadingEmployees(true);
    try {
      const res = await fetch('/api/users?mode=employees', { cache: 'no-store' });
      if (res.ok) {
        const list = await res.json();
        if (Array.isArray(list)) setEmployeeOptions(list);
      }
    } catch {
    } finally {
      setLoadingEmployees(false);
    }
  };

  const selectedLinkedEmp = useMemo(
    () =>
      form.linkedEmployeeId
        ? employeeOptions.find((e) => e.id === form.linkedEmployeeId) || null
        : null,
    [employeeOptions, form.linkedEmployeeId]
  );

  const employeeSelectOptions = useMemo(() => {
    const mapped = employeeOptions.map((emp) => {
      const unitLabel = emp.branchName
        ? `CN ${emp.branchName}${emp.branchCode ? ` (${emp.branchCode})` : ''}`
        : emp.companyCode || emp.companyName || '';
      const groupLabel = emp.isOffice ? 'Văn phòng' : 'Lái xe';
      return {
        value: emp.id,
        label: `${emp.employeeCode} — ${emp.fullName}`,
        subLabel: `${unitLabel ? `${unitLabel} · ` : ''}${groupLabel}${
          emp.isOffboarded ? ' · [ĐÃ NGHỈ VIỆC]' : ''
        }`,
        badge: emp.employeeCode,
        searchStr: `${emp.employeeCode} ${emp.fullName} ${emp.phone || ''} ${emp.branchName || ''} ${emp.companyCode || ''}`,
      };
    });
    if (
      form.linkedEmployeeId &&
      form.employeeCode &&
      !mapped.some((o) => o.value === form.linkedEmployeeId)
    ) {
      return [
        {
          value: form.linkedEmployeeId,
          label: `${form.employeeCode} — ${form.fullName}`,
          subLabel: '',
          badge: form.employeeCode,
          searchStr: `${form.employeeCode} ${form.fullName}`,
        },
        ...mapped,
      ];
    }
    return mapped;
  }, [employeeOptions, form.linkedEmployeeId, form.employeeCode, form.fullName]);

  const openCreate = () => {
    ensureEmployeeOptionsLoaded();
    setEditingId(null);
    const allIds = companies.map((c) => c.id);
    setForm({
      ...emptyForm,
      companyId: companies[0]?.id || '',
      companyIds: allIds,
      allCompanies: true,
      branchIds: [],
      maxDevices: 1,
    });
    setError('');
    setShowModal(true);
  };

  const openEdit = (user: any) => {
    ensureEmployeeOptionsLoaded();
    const rolesList: any[] = Array.isArray(user.companyRoles) ? user.companyRoles : [];
    const assignment = rolesList[0];
    const assignedCompanyIds = rolesList.map((r) => r.companyId).filter(Boolean);
    const isAllComps = companies.length > 0 && assignedCompanyIds.length >= companies.length;
    setEditingId(user.id);
    setForm({
      linkedEmployeeId: user.linkedEmployeeId || '',
      employeeCode: user.employeeCode || '',
      fullName: user.fullName || '',
      email: user.email || '',
      phone: user.phone || '',
      password: '',
      companyId: assignment?.companyId || companies[0]?.id || '',
      companyIds: assignedCompanyIds.length > 0 ? assignedCompanyIds : companies.map((c) => c.id),
      allCompanies: isAllComps,
      branchIds: Array.isArray(assignment?.allowedBranchIds) ? assignment.allowedBranchIds : [],
      role: user.isSystemAdmin ? 'SYSTEM_ADMIN' : assignment?.role || 'HR',
      maxDevices: user.maxDevices ?? 1,
      isActive: user.isActive !== false,
    });
    setError('');
    setShowModal(true);
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    setIsProcessing(true);
    try {
      const response = await fetch(editingId ? `/api/users/${editingId}` : '/api/users', {
        method: editingId ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) {
        setError(data?.error || 'Không thể lưu tài khoản');
        return;
      }
      setShowModal(false);
      showToast(editingId ? 'Cập nhật tài khoản thành công!' : 'Tạo tài khoản mới thành công!');
      await load(true);
    } catch {
      setError('Lỗi kết nối máy chủ');
    } finally {
      setIsProcessing(false);
    }
  };

  const handleQuickResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetPwdUser) return;
    if (newResetPassword.length < 6) {
      await showAlert({
        title: 'Mật khẩu quá ngắn',
        message: 'Mật khẩu mới phải có ít nhất 6 ký tự.',
        variant: 'warning',
      });
      return;
    }
    setIsProcessing(true);
    try {
      const res = await fetch(`/api/users/${resetPwdUser.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          newPassword: newResetPassword,
          revokeDevices: revokeOnReset,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        await showAlert({
          title: 'Không thể đổi mật khẩu',
          message: data?.error || 'Lỗi máy chủ',
          variant: 'danger',
        });
        return;
      }
      showToast(
        revokeOnReset
          ? `Đã đặt lại mật khẩu & thu hồi thiết bị của ${resetPwdUser.email}`
          : `Đã đặt lại mật khẩu cho ${resetPwdUser.email}`
      );
      setResetPwdUser(null);
      setNewResetPassword('');
      await load(true);
    } finally {
      setIsProcessing(false);
    }
  };

  const handleDeviceAction = async (
    device: any,
    action: 'APPROVE' | 'APPROVE_8H' | 'APPROVE_REPLACE' | 'APPROVE_ADD_QUOTA' | 'REJECT' | 'REVOKE' | 'DELETE',
    customNote?: string
  ) => {
    if (action === 'REVOKE') {
      const ok = await confirm({
        title: 'Thu hồi quyền thiết bị (Đá văng tức thì)',
        message: `Thu hồi quyền truy cập thiết bị [${device.verifyCode}] của "${device.fullName}" (${device.username})? Nhân sự sẽ bị đăng xuất ngay ở thao tác tiếp theo.`,
        confirmText: 'Thu hồi ngay',
        variant: 'danger',
      });
      if (!ok) return;
    }
    if (action === 'DELETE') {
      const ok = await confirm({
        title: 'Xóa bản ghi thiết bị',
        message: `Xóa lịch sử thiết bị [${device.verifyCode}] của "${device.fullName}"?`,
        confirmText: 'Xóa bản ghi',
        variant: 'danger',
      });
      if (!ok) return;
    }

    setBusyDeviceId(device.id);
    try {
      const res = await fetch('/api/devices', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: device.id,
          action,
          ...(customNote !== undefined ? { note: customNote } : {}),
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        await showAlert({
          title: 'Không thể thực hiện',
          message: data?.error || 'Lỗi xử lý thiết bị',
          variant: 'warning',
        });
        return;
      }

      const msgMap: Record<string, string> = {
        APPROVE: `Đã duyệt thiết bị [${device.verifyCode}] cho ${device.username}`,
        APPROVE_8H: `Đã cấp quyền ca trực 8 giờ cho thiết bị [${device.verifyCode}]`,
        APPROVE_REPLACE: `Đã duyệt [${device.verifyCode}] & thu hồi thiết bị cũ của ${device.username}`,
        APPROVE_ADD_QUOTA: `Đã tăng hạn mức & duyệt thiết bị [${device.verifyCode}]`,
        REJECT: `Đã từ chối yêu cầu thiết bị [${device.verifyCode}]`,
        REVOKE: `Đã thu hồi thiết bị [${device.verifyCode}] thành công`,
        DELETE: `Đã xóa bản ghi thiết bị [${device.verifyCode}]`,
      };
      showToast(msgMap[action] || 'Đã cập nhật thiết bị');
      await load(true);
    } finally {
      setBusyDeviceId(null);
    }
  };

  const handleSaveDeviceRename = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!renamingDevice) return;
    setIsProcessing(true);
    try {
      const res = await fetch('/api/devices', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: renamingDevice.id,
          action: 'RENAME',
          note: renameNoteText,
        }),
      });
      if (res.ok) {
        showToast(`Đã cập nhật tên gợi nhớ cho thiết bị [${renamingDevice.verifyCode}]`);
        setRenamingDevice(null);
        await loadDevicesAnd2fa();
      }
    } finally {
      setIsProcessing(false);
    }
  };

  const openSetup2faModal = async () => {
    setTotpVerifyCode('');
    setIsProcessing(true);
    try {
      const res = await fetch('/api/auth/admin-2fa', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'SETUP_INIT' }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.secret) {
        await showAlert({
          title: 'Lỗi tạo mã QR',
          message: data?.error || 'Không thể khởi tạo mã QR Google Authenticator',
          variant: 'danger',
        });
        return;
      }
      setQrSetupData({ secret: data.secret, qrSvg: data.qrSvg });
      setShow2faModal(true);
    } finally {
      setIsProcessing(false);
    }
  };

  const handleConfirmSetup2fa = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!qrSetupData) return;
    setIsProcessing(true);
    try {
      let currentDevice: Record<string, any> | undefined;
      try {
        currentDevice = await prepareClientDevicePayload(currentAdminEmail);
      } catch {}

      const res = await fetch('/api/auth/admin-2fa', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'SETUP_CONFIRM',
          secret: qrSetupData.secret,
          code: totpVerifyCode.trim(),
          currentDevice,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        await showAlert({
          title: 'Mã xác thực chưa đúng',
          message: data?.error || 'Vui lòng kiểm tra lại 6 số trên Google Authenticator',
          variant: 'danger',
        });
        return;
      }
      setShow2faModal(false);
      setQrSetupData(null);
      setShowRecoveryCode(true);
      showToast('Đã kích hoạt bảo mật 2 lớp Google Authenticator thành công!');
      await load(true);
    } finally {
      setIsProcessing(false);
    }
  };

  const handleDisable2fa = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsProcessing(true);
    try {
      const res = await fetch('/api/auth/admin-2fa', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'DISABLE',
          code: disable2faCode.trim(),
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        await showAlert({
          title: 'Không thể tắt 2FA',
          message: data?.error || 'Mã xác thực không hợp lệ',
          variant: 'danger',
        });
        return;
      }
      setShowDisable2faModal(false);
      setDisable2faCode('');
      setShowRecoveryCode(false);
      showToast('Đã tắt bảo mật 2 lớp Google Authenticator.');
      await loadDevicesAnd2fa();
    } finally {
      setIsProcessing(false);
    }
  };

  const handleToggleLock = async (user: any) => {
    const isLocking = user.isActive !== false;
    const ok = await confirm({
      title: isLocking ? 'Xác nhận khóa tài khoản' : 'Xác nhận mở khóa tài khoản',
      message: isLocking
        ? `Bạn có chắc chắn muốn khóa tài khoản "${user.fullName}" (${user.email})? Tài khoản sẽ bị đăng xuất ngay lập tức.`
        : `Bạn có chắc chắn muốn mở khóa tài khoản "${user.fullName}" (${user.email})?`,
      confirmText: isLocking ? 'Khóa tài khoản' : 'Mở khóa',
      variant: isLocking ? 'warning' : 'success',
    });
    if (!ok) return;

    try {
      const response = await fetch(`/api/users/${user.id}`, { method: 'DELETE' });
      const data = await response.json().catch(() => null);
      if (!response.ok) {
        await showAlert({
          title: 'Lỗi thao tác',
          message: data?.error || 'Không thể thực hiện thao tác',
          variant: 'danger',
        });
      } else {
        showToast(isLocking ? `Đã khóa tài khoản ${user.email}` : `Đã mở khóa tài khoản ${user.email}`);
        await load(true);
      }
    } catch {
      await showAlert({
        title: 'Lỗi hệ thống',
        message: 'Không thể kết nối đến máy chủ',
        variant: 'danger',
      });
    }
  };

  const handleDeleteUser = async (user: any) => {
    const ok = await confirm({
      title: 'Xác nhận xóa tài khoản',
      message: `Bạn có chắc chắn muốn xóa vĩnh viễn tài khoản "${user.fullName}" (${user.email})? Hành động này không thể hoàn tác.`,
      confirmText: 'Đồng ý xóa',
      variant: 'danger',
    });
    if (!ok) return;

    try {
      const response = await fetch(`/api/users/${user.id}?permanent=true`, { method: 'DELETE' });
      const data = await response.json().catch(() => null);
      if (!response.ok) {
        await showAlert({
          title: 'Lỗi xóa tài khoản',
          message: data?.error || 'Không thể xóa tài khoản',
          variant: 'danger',
        });
      } else {
        showToast(`Đã xóa tài khoản ${user.email} thành công.`);
        await load(true);
      }
    } catch {
      await showAlert({
        title: 'Lỗi hệ thống',
        message: 'Không thể kết nối đến máy chủ',
        variant: 'danger',
      });
    }
  };

  return (
    <div className="space-y-5">
      {/* Header & Admin 2FA Card */}
      <div className="bg-white rounded-xl border border-[#E2E8F0] p-5 shadow-2xs space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h1 className="text-[22px] leading-[30px] font-bold text-[#0F172A] flex items-center gap-2">
              <KeyRound className="w-6 h-6 text-[#2E7D32]" />
              Quản lý Tài khoản &amp; Xét duyệt Thiết bị
            </h1>
            <p className="text-xs sm:text-sm text-[#475569] mt-1">
              Phân quyền người dùng, giới hạn máy tính đăng nhập (WebCrypto ECDSA P-256), duyệt ca trực 8h &amp; bảo mật 2FA cho Admin.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="secondary"
              leftIcon={<RefreshCw className="w-4 h-4" />}
              onClick={() => load(true)}
            >
              Làm mới
            </Button>
            <Button variant="primary" leftIcon={<Plus className="w-4 h-4" />} onClick={openCreate}>
              Thêm tài khoản
            </Button>
          </div>
        </div>

        {/* Layer 6: Admin Google Authenticator 2FA Panel */}
        <div className="rounded-xl border border-[#C5E1A5] bg-[#F1F8E9]/50 p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-[#2E7D32]" />
              <span className="text-xs sm:text-sm font-bold text-[#0F172A]">
                Bảo vệ Tài khoản Quản trị Hệ thống (Google Authenticator 2FA Offline)
              </span>
              <span
                className={`px-2 py-0.5 rounded-full text-[11px] font-bold border ${
                  totpStatus.totpEnabled
                    ? 'bg-[#2E7D32] text-white border-[#1B5E20]'
                    : 'bg-amber-50 text-amber-800 border-amber-200'
                }`}
              >
                {totpStatus.totpEnabled ? '✓ Đã kích hoạt 2FA' : 'Chưa bật 2FA'}
              </span>
            </div>
            <p className="text-xs text-[#475569]">
              Khi bật 2FA, mọi trình duyệt lạ đăng nhập tài khoản Admin từ Internet bắt buộc nhập mã 6 số trên điện thoại của bạn.
            </p>
            {totpStatus.totpEnabled && totpStatus.recoveryCode && (
              <div className="pt-1 flex flex-wrap items-center gap-2 text-xs">
                <span className="font-semibold text-[#1F2937]">Mã khôi phục khẩn cấp:</span>
                <code className="px-2 py-0.5 rounded bg-white border border-[#CBD5E1] font-mono font-bold text-[#0F172A]">
                  {showRecoveryCode ? totpStatus.recoveryCode : 'NT-ADMIN-••••-••••'}
                </code>
                <button
                  type="button"
                  data-code={totpStatus.recoveryCode}
                  onClick={() => setShowRecoveryCode((prev) => !prev)}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-slate-300 bg-white hover:bg-slate-50 text-[11px] font-semibold text-slate-700 cursor-pointer"
                >
                  {showRecoveryCode ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                  {showRecoveryCode ? 'Ẩn mã' : 'Hiện mã'}
                </button>
                {showRecoveryCode && (
                  <button
                    type="button"
                    data-code={totpStatus.recoveryCode}
                    onClick={(e) => {
                      const code = e.currentTarget.getAttribute('data-code') || '';
                      navigator.clipboard.writeText(code).then(() => showToast('Đã sao chép Mã khôi phục khẩn cấp!'));
                    }}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-[#C5E1A5] bg-white hover:bg-[#F1F8E9] text-[11px] font-semibold text-[#2E7D32] cursor-pointer"
                  >
                    <Copy className="w-3 h-3" /> Sao chép
                  </button>
                )}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <Button
              variant="secondary"
              size="sm"
              leftIcon={<QrCode className="w-4 h-4 text-[#2E7D32]" />}
              onClick={openSetup2faModal}
            >
              {totpStatus.totpEnabled ? 'Đổi mã QR 2FA' : 'Bật Google Authenticator 2FA'}
            </Button>
            {totpStatus.totpEnabled && (
              <Button
                variant="danger"
                size="sm"
                onClick={() => {
                  setDisable2faCode('');
                  setShowDisable2faModal(true);
                }}
              >
                Tắt 2FA
              </Button>
            )}
          </div>
        </div>
      </div>

      {error && !showModal && <AlertBanner variant="danger">{error}</AlertBanner>}

      {/* YELLOW PENDING DEVICE APPROVAL TABLE (NON-ADMIN PENDING ONLY) */}
      <div
        className={`rounded-xl border shadow-2xs overflow-hidden ${
          pendingDevices.length > 0
            ? 'bg-[#FFFBEB] border-[#F59E0B] ring-2 ring-[#F59E0B]/20'
            : 'bg-white border-[#E2E8F0]'
        }`}
      >
        <div
          className={`p-4 border-b flex flex-wrap items-center justify-between gap-3 ${
            pendingDevices.length > 0
              ? 'bg-[#FEF3C7]/70 border-[#FDE68A]'
              : 'bg-[#F8FAFC] border-[#E2E8F0]'
          }`}
        >
          <div className="flex items-center gap-2">
            <BellRing
              className={`w-5 h-5 ${
                pendingDevices.length > 0 ? 'text-[#D97706] animate-bounce' : 'text-[#64748B]'
              }`}
            />
            <span className="text-sm font-bold text-[#0F172A]">
              Yêu cầu phê duyệt thiết bị đăng nhập mới
            </span>
            <span
              className={`px-2 py-0.5 rounded-full text-xs font-mono font-bold ${
                pendingDevices.length > 0
                  ? 'bg-[#D97706] text-white'
                  : 'bg-slate-200 text-slate-600'
              }`}
            >
              {pendingDevices.length} chờ duyệt
            </span>
          </div>
          <span className="text-[11px] text-[#64748B]">
            Tự động cập nhật mỗi 5 giây · Khi bấm Duyệt, màn hình nhân viên tự vào thẳng hệ thống
          </span>
        </div>

        {pendingDevices.length === 0 ? (
          <div className="p-6 text-center text-xs text-[#64748B]">
            Hiện không có thiết bị nhân viên nào đang chờ phê duyệt.
          </div>
        ) : (
          <div className="overflow-x-auto bg-white">
            <table className="w-full min-w-[1100px] text-xs text-[#1F2937]">
              <thead className="bg-[#FFFBEB] text-[11px] uppercase tracking-wider text-[#92400E] font-bold border-b border-[#FDE68A]">
                <tr>
                  <th className="text-left px-4 py-3 whitespace-nowrap">Nhân viên yêu cầu</th>
                  <th className="text-left px-4 py-3 whitespace-nowrap">Mã đối chiếu</th>
                  <th className="text-left px-4 py-3 whitespace-nowrap">Thiết bị &amp; Cấu hình phần cứng</th>
                  <th className="text-left px-4 py-3 whitespace-nowrap">Hạn mức máy</th>
                  <th className="text-left px-4 py-3 whitespace-nowrap">Đặt tên gợi nhớ (tùy chọn)</th>
                  <th className="text-right px-4 py-3 whitespace-nowrap">4 Chế độ Phê duyệt / Từ chối</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#FEF3C7]">
                {pendingDevices.map((d) => {
                  const isQuotaFull = d.approvedCount >= d.maxDevices;
                  const noteVal = pendingNotes[d.id] ?? d.note ?? '';
                  const busy = busyDeviceId === d.id;
                  return (
                    <tr key={d.id} className="hover:bg-[#FFFBEB]/60">
                      <td className="px-4 py-3 whitespace-nowrap">
                        <div className="font-bold text-[#0F172A] text-sm">{d.fullName}</div>
                        <div className="text-xs font-mono text-[#64748B]">{d.username}</div>
                        <div className="text-[11px] text-[#2E7D32] font-semibold mt-0.5">
                          {d.companyName} · {roleLabels[d.role] || d.role}
                        </div>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span className="px-2.5 py-1 rounded-lg bg-[#FEF3C7] border border-[#F59E0B] text-[#92400E] font-mono text-sm font-extrabold tracking-wider">
                          {d.verifyCode}
                        </span>
                        <div className="text-[11px] text-[#64748B] font-mono mt-1">
                          IP: {d.ipAddress || '—'}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-semibold text-[#0F172A]">{d.deviceName}</div>
                        <div className="text-[11px] text-[#64748B] mt-0.5 line-clamp-1" title={d.gpuInfo || ''}>
                          GPU: {d.gpuInfo || '—'} · Màn hình: {d.screenInfo || '—'}
                        </div>
                        <div className="text-[11px] text-[#64748B]">
                          Yêu cầu lúc: {formatVNDateTime(d.lastSeenAt || d.createdAt)}
                        </div>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span
                          className={`px-2 py-0.5 rounded-md font-mono font-bold text-xs border ${
                            isQuotaFull
                              ? 'bg-red-50 text-red-700 border-red-200'
                              : 'bg-[#F1F8E9] text-[#2E7D32] border-[#C5E1A5]'
                          }`}
                        >
                          {d.approvedCount} / {d.maxDevices} máy
                        </span>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <input
                          type="text"
                          placeholder="VD: Máy Nhân sự CN Vĩnh Long..."
                          value={noteVal}
                          onChange={(e) =>
                            setPendingNotes((prev) => ({ ...prev, [d.id]: e.target.value }))
                          }
                          className="w-48 px-2.5 py-1.5 rounded-md border border-slate-300 bg-white text-xs text-slate-800"
                        />
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                          <button
                            type="button"
                            disabled={busy || isQuotaFull}
                            title={
                              isQuotaFull
                                ? 'Đã hết hạn mức thiết bị — Hãy chọn Duyệt & Thay máy cũ, Duyệt 8h hoặc Duyệt thêm'
                                : 'Duyệt vĩnh viễn trong hạn mức'
                            }
                            onClick={() => handleDeviceAction(d, 'APPROVE', noteVal)}
                            className="px-2.5 py-1.5 rounded-md bg-[#2E7D32] hover:bg-[#1B5E20] text-white font-bold text-xs inline-flex items-center gap-1 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                          >
                            <Check className="w-3.5 h-3.5" /> Duyệt
                          </button>

                          <button
                            type="button"
                            disabled={busy}
                            title="Cấp quyền tạm thời đúng 8 giờ ca trực (Tự thu hồi sau 8h)"
                            onClick={() => handleDeviceAction(d, 'APPROVE_8H', noteVal)}
                            className="px-2.5 py-1.5 rounded-md bg-amber-500 hover:bg-amber-600 text-white font-bold text-xs inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                          >
                            <Clock className="w-3.5 h-3.5" /> Duyệt 8h
                          </button>

                          {d.approvedCount > 0 && (
                            <button
                              type="button"
                              disabled={busy}
                              title="Thu hồi máy cũ của nhân viên này và cấp quyền cho máy mới"
                              onClick={() => handleDeviceAction(d, 'APPROVE_REPLACE', noteVal)}
                              className="px-2.5 py-1.5 rounded-md bg-sky-600 hover:bg-sky-700 text-white font-bold text-xs inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                            >
                              <RefreshCw className="w-3.5 h-3.5" /> Duyệt &amp; Thay máy cũ
                            </button>
                          )}

                          {isQuotaFull && (
                            <button
                              type="button"
                              disabled={busy}
                              title="Tự động tăng hạn mức thêm +1 máy và duyệt máy mới"
                              onClick={() => handleDeviceAction(d, 'APPROVE_ADD_QUOTA', noteVal)}
                              className="px-2.5 py-1.5 rounded-md bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                            >
                              <Plus className="w-3.5 h-3.5" /> Duyệt thêm (+1)
                            </button>
                          )}

                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleDeviceAction(d, 'REJECT')}
                            className="px-2.5 py-1.5 rounded-md border border-red-200 bg-red-50 hover:bg-red-100 text-red-700 font-bold text-xs inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                          >
                            <X className="w-3.5 h-3.5" /> Từ chối
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* MAIN USER ACCOUNTS TABLE */}
      <div className="bg-white rounded-xl border border-[#E2E8F0] shadow-2xs overflow-hidden">
        <div className="p-4 border-b border-[#E2E8F0] bg-[#F8FAFC] space-y-3">
          <div className="flex items-center justify-between gap-3">
            <SearchBar
              value={search}
              onSearch={setSearch}
              placeholder="Tìm theo họ tên, mã NV, tài khoản hoặc công ty..."
              className="max-w-lg w-full"
            />
            <span className="text-xs text-[#64748B] font-mono hidden sm:inline">
              Hiển thị: <strong className="text-[#0F172A]">{filteredUsers.length}</strong> / {users.length} tài khoản
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <button
              type="button"
              onClick={() => setAccountTab('ALL')}
              className={`px-3 py-1 rounded-md font-semibold border transition cursor-pointer ${
                accountTab === 'ALL'
                  ? 'bg-[#8BC34A] text-[#0F1F0E] border-[#7CB342]'
                  : 'bg-white text-[#475569] border-[#CBD5E1] hover:bg-[#F1F5F9]'
              }`}
            >
              Tất cả ({tabCounts.all})
            </button>
            <button
              type="button"
              onClick={() => setAccountTab('OPERATIONAL')}
              className={`px-3 py-1 rounded-md font-semibold border transition cursor-pointer ${
                accountTab === 'OPERATIONAL'
                  ? 'bg-[#8BC34A] text-[#0F1F0E] border-[#7CB342]'
                  : 'bg-white text-[#475569] border-[#CBD5E1] hover:bg-[#F1F5F9]'
              }`}
            >
              Quản trị &amp; Nghiệp vụ ({tabCounts.operational})
            </button>
            <button
              type="button"
              onClick={() => setAccountTab('UNLINKED')}
              className={`px-3 py-1 rounded-md font-semibold border transition cursor-pointer ${
                accountTab === 'UNLINKED'
                  ? 'bg-amber-500 text-white border-amber-600'
                  : tabCounts.unlinked > 0
                  ? 'bg-amber-50 text-amber-800 border-amber-300 hover:bg-amber-100'
                  : 'bg-white text-[#475569] border-[#CBD5E1] hover:bg-[#F1F5F9]'
              }`}
            >
              Chưa gắn Mã NV ({tabCounts.unlinked})
            </button>
            <button
              type="button"
              onClick={() => setAccountTab('LOCKED')}
              className={`px-3 py-1 rounded-md font-semibold border transition cursor-pointer ${
                accountTab === 'LOCKED'
                  ? 'bg-[#DC2626] text-white border-[#B91C1C]'
                  : 'bg-white text-[#475569] border-[#CBD5E1] hover:bg-[#F1F5F9]'
              }`}
            >
              Đã khóa ({tabCounts.locked})
            </button>
          </div>
        </div>

        {loading ? (
          <div className="p-10 text-center text-[#64748B] text-sm">Đang tải tài khoản...</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[960px] text-xs text-[#1F2937]">
              <thead className="bg-[#F8FAFC] text-[11px] uppercase tracking-wider text-[#475569] font-bold border-b border-[#E2E8F0]">
                <tr>
                  <SortableTh label="Tài khoản" sortKey="fullName" sort={sort} onSort={handleSort} className="text-left px-4 py-3" />
                  <SortableTh label="Công ty & Chi nhánh" sortKey="companyName" sort={sort} onSort={handleSort} className="text-left px-4 py-3" />
                  <SortableTh label="Vai trò" sortKey="role" sort={sort} onSort={handleSort} className="text-left px-4 py-3" />
                  <SortableTh label="Thiết bị / Hạn mức" sortKey="maxDevices" sort={sort} onSort={handleSort} className="text-left px-4 py-3" />
                  <SortableTh label="Trạng thái" sortKey="isActive" sort={sort} onSort={handleSort} className="text-left px-4 py-3" />
                  <th className="text-right px-4 py-3 whitespace-nowrap sticky right-0 bg-[#F8FAFC] z-20 shadow-[-6px_0_12px_-4px_rgba(0,0,0,0.06)] min-w-[230px]">
                    Thao tác
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9]">
                {paginatedUsers.map((user) => {
                  const assignment = user.companyRoles?.[0];
                  return (
                    <tr
                      key={user.id}
                      onDoubleClick={() => openEdit(user)}
                      className="hover:bg-[#F1F8E9]/60 transition-colors cursor-pointer select-none group"
                    >
                      <td className="px-4 py-3 whitespace-nowrap min-w-[200px]">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="font-semibold text-[#0F172A] text-sm">{user.fullName}</span>
                          {user.employeeCode ? (
                            <span
                              className="inline-flex items-center px-1.5 py-0.5 rounded bg-[#F1F8E9] text-[#2E7D32] border border-[#C5E1A5] font-mono text-[11px] font-bold"
                              title={
                                user.linkedEmployeeName
                                  ? `Nhân viên: ${user.linkedEmployeeName}${
                                      user.linkedEmployeeStatus ? ` (${user.linkedEmployeeStatus})` : ''
                                    }`
                                  : ''
                              }
                            >
                              {user.employeeCode}
                            </span>
                          ) : !user.isSystemAdmin ? (
                            <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200 text-[10px] font-semibold">
                              Chưa gắn Mã NV
                            </span>
                          ) : null}
                        </div>
                        <div className="text-xs text-[#64748B] font-mono mt-0.5">
                          {user.email}
                          {user.phone ? ` · ${user.phone}` : ''}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-[#475569]">
                        {user.isSystemAdmin ? (
                          <span className="font-semibold text-[#2E7D32]">Toàn hệ thống Tập đoàn</span>
                        ) : assignment?.role === 'MARKETING' ||
                          assignment?.role === 'MARKETING_MANAGER' ? (
                          <div>
                            <div className="font-semibold text-[#2E7D32]">
                              Toàn Tập đoàn (Tất cả công ty &amp; chi nhánh)
                            </div>
                            <div className="text-[11px] text-[#64748B] mt-0.5">
                              {assignment?.role === 'MARKETING_MANAGER'
                                ? 'Phân hệ Ứng cử viên — Được quyền chỉnh sửa trạng thái'
                                : 'Chỉ được truy cập phân hệ Ứng cử viên'}
                            </div>
                          </div>
                        ) : Array.isArray(user.companyRoles) && user.companyRoles.length > 1 ? (
                          <div>
                            <div className="font-semibold text-[#0F172A]">
                              {companies.length > 0 && user.companyRoles.length >= companies.length
                                ? `Tất cả công ty thuộc Tập đoàn (${user.companyRoles.length} công ty)`
                                : `Đa công ty (${user.companyRoles.length} công ty)`}
                            </div>
                            <div className="mt-1 flex flex-wrap gap-1">
                              {user.companyRoles.map((r: any) => (
                                <span
                                  key={r.id || r.companyId}
                                  className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-mono font-semibold bg-[#F1F8E9] text-[#2E7D32] border border-[#C5E1A5]"
                                  title={r.company?.name || ''}
                                >
                                  {r.company?.code || r.company?.name || '—'}
                                </span>
                              ))}
                            </div>
                          </div>
                        ) : (
                          <div>
                            <div className="font-semibold text-[#0F172A]">{assignment?.company?.name || 'Chưa gán'}</div>
                            {Array.isArray(assignment?.company?.branches) && assignment.company.branches.length > 0 && (
                              <div className="mt-1 flex flex-wrap gap-1">
                                {(() => {
                                  const allBr: any[] = assignment.company.branches;
                                  const allowedIds: string[] = Array.isArray(assignment.allowedBranchIds)
                                    ? assignment.allowedBranchIds
                                    : [];
                                  const shownBranches =
                                    allowedIds.length > 0 ? allBr.filter((b) => allowedIds.includes(b.id)) : allBr;
                                  if (allowedIds.length === 0 && allBr.length > 1) {
                                    return (
                                      <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold bg-[#F1F8E9] text-[#2E7D32] border border-[#C5E1A5]">
                                        Tất cả chi nhánh ({allBr.map((b) => b.name).join(', ')})
                                      </span>
                                    );
                                  }
                                  return shownBranches.map((b) => (
                                    <span
                                      key={b.id}
                                      className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-mono font-semibold bg-[#F1F5F9] text-[#475569] border border-[#E2E8F0]"
                                    >
                                      CN: {b.name} ({b.code})
                                    </span>
                                  ));
                                })()}
                              </div>
                            )}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span
                          className={`text-xs font-semibold px-2.5 py-0.5 rounded-md border ${
                            user.isSystemAdmin
                              ? 'bg-[#F1F8E9] text-[#2E7D32] border-[#C5E1A5]'
                              : 'bg-[#F8FAFC] text-[#1F2937] border-[#CBD5E1]'
                          }`}
                        >
                          {user.isSystemAdmin ? 'Quản trị hệ thống' : roleLabels[assignment?.role] || assignment?.role || '—'}
                        </span>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        {user.isSystemAdmin ? (
                          <span className="px-2 py-0.5 rounded-md bg-[#F1F8E9] text-[#2E7D32] border border-[#C5E1A5] text-[11px] font-bold">
                            Miễn xét duyệt thiết bị
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded-md bg-[#F8FAFC] text-[#0F172A] border border-[#CBD5E1] font-mono text-xs font-bold">
                            {user.approvedDeviceCount || 0} / {user.maxDevices || 1} máy
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 py-0.5 rounded-md border ${
                            user.isActive
                              ? 'bg-[#F1F8E9] text-[#2E7D32] border-[#C5E1A5]'
                              : 'bg-[#FEE2E2] text-[#B91C1C] border-[#FECACA]'
                          }`}
                        >
                          {user.isActive ? <UserCheck className="w-3.5 h-3.5" /> : <UserX className="w-3.5 h-3.5" />}
                          {user.isActive
                            ? 'Đang hoạt động'
                            : user.isLinkedEmployeeOffboarded
                            ? 'Đã khóa (NV nghỉ việc)'
                            : 'Đã khóa'}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap sticky right-0 bg-white group-hover:bg-[#F1F8E9] shadow-[-6px_0_12px_-4px_rgba(0,0,0,0.06)] min-w-[230px] z-10">
                        <div className="flex justify-end gap-1.5">
                          <Button
                            variant="secondary"
                            size="sm"
                            leftIcon={<KeyRound className="w-3.5 h-3.5 text-indigo-700" />}
                            onClick={(e) => {
                              e.stopPropagation();
                              setResetPwdUser(user);
                              setNewResetPassword('');
                              setRevokeOnReset(!user.isSystemAdmin);
                            }}
                          >
                            Đổi MK
                          </Button>
                          <Button
                            variant="secondary"
                            size="sm"
                            leftIcon={<Pencil className="w-3.5 h-3.5" />}
                            onClick={(e) => {
                              e.stopPropagation();
                              openEdit(user);
                            }}
                          >
                            Sửa
                          </Button>
                          {!user.isSystemAdmin && (
                            <>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleToggleLock(user);
                                }}
                                className={`h-8 border rounded-md px-2.5 text-xs font-semibold flex items-center transition cursor-pointer ${
                                  user.isActive
                                    ? 'border-[#FECACA] bg-[#FEE2E2] text-[#B91C1C] hover:bg-amber-200/70'
                                    : 'border-[#C5E1A5] bg-[#F1F8E9] text-[#2E7D32] hover:bg-emerald-200/70'
                                }`}
                              >
                                {user.isActive ? (
                                  <>
                                    <Lock className="w-3.5 h-3.5 mr-1" />
                                    Khóa
                                  </>
                                ) : (
                                  <>
                                    <Unlock className="w-3.5 h-3.5 mr-1" />
                                    Mở khóa
                                  </>
                                )}
                              </button>
                              <Button
                                variant="danger"
                                size="sm"
                                leftIcon={<Trash2 className="w-3.5 h-3.5" />}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleDeleteUser(user);
                                }}
                              >
                                Xóa
                              </Button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {filteredUsers.length === 0 && (
                  <tr>
                    <td colSpan={6} className="p-10 text-center text-[#64748B]">
                      Không có tài khoản phù hợp.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
        <TablePagination
          totalItems={filteredUsers.length}
          currentPage={currentPage}
          pageSize={pageSize}
          onPageChange={setCurrentPage}
          onPageSizeChange={(size) => {
            setPageSize(size);
            setCurrentPage(1);
          }}
        />
      </div>

      {/* BOTTOM RECORDED DEVICES TABLE (APPROVED & REVOKED ONLY — NO DUPLICATION WITH PENDING) */}
      <div className="bg-white rounded-xl border border-[#E2E8F0] shadow-2xs overflow-hidden">
        <div className="p-4 border-b border-[#E2E8F0] bg-[#F8FAFC] flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <MonitorSmartphone className="w-5 h-5 text-[#2E7D32]" />
            <div>
              <div className="text-sm font-bold text-[#0F172A]">
                Danh sách thiết bị &amp; trình duyệt đã ghi nhận ({filteredRecordedDevices.length})
              </div>
              <div className="text-[11px] text-[#64748B]">
                Thiết bị duyệt cố định được ghi nhớ lâu dài · Ca trực tạm thời tự động thu hồi sau 8 giờ
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 bg-white border border-[#CBD5E1] rounded-md p-0.5">
              {[
                { key: 'ALL', label: 'Tất cả' },
                { key: 'APPROVED', label: 'Đang cấp phép' },
                { key: 'SHIFT_8H', label: 'Ca trực 8h' },
                { key: 'REVOKED', label: 'Đã thu hồi' },
              ].map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setDeviceFilter(tab.key as any)}
                  className={`px-2.5 py-1 rounded text-xs font-semibold transition cursor-pointer ${
                    deviceFilter === tab.key
                      ? 'bg-[#8BC34A] text-[#0F1F0E]'
                      : 'text-[#475569] hover:bg-[#F1F5F9]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <SearchBar
              value={deviceSearch}
              onSearch={setDeviceSearch}
              size="sm"
              placeholder="Tìm mã NT-XXXX, nhân viên, tên máy, IP..."
              className="w-full sm:w-72"
            />
          </div>
        </div>

        {filteredRecordedDevices.length === 0 ? (
          <div className="p-8 text-center text-xs text-[#64748B]">
            Chưa có thiết bị nào trong mục này.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1120px] text-xs text-[#1F2937]">
              <thead className="bg-[#F8FAFC] text-[11px] uppercase tracking-wider text-[#475569] font-bold border-b border-[#E2E8F0]">
                <tr>
                  <th className="text-left px-4 py-3 whitespace-nowrap">Tài khoản</th>
                  <th className="text-left px-4 py-3 whitespace-nowrap">Mã đối chiếu</th>
                  <th className="text-left px-4 py-3 whitespace-nowrap">Thiết bị &amp; Phần cứng</th>
                  <th className="text-left px-4 py-3 whitespace-nowrap">Tên gợi nhớ</th>
                  <th className="text-left px-4 py-3 whitespace-nowrap">Trạng thái</th>
                  <th className="text-left px-4 py-3 whitespace-nowrap">Hoạt động cuối / IP</th>
                  <th className="text-right px-4 py-3 whitespace-nowrap sticky right-0 bg-[#F8FAFC] z-20 shadow-[-6px_0_12px_-4px_rgba(0,0,0,0.06)]">
                    Thao tác
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9]">
                {filteredRecordedDevices.map((d) => {
                  const isApproved = d.deviceStatus === 'APPROVED';
                  const isTemp8h = isApproved && Boolean(d.expiresAt);
                  const busy = busyDeviceId === d.id;
                  return (
                    <tr key={d.id} className="hover:bg-[#F1F8E9]/50 group">
                      <td className="px-4 py-3 whitespace-nowrap">
                        <div className="font-semibold text-[#0F172A]">{d.fullName}</div>
                        <div className="text-[11px] font-mono text-[#64748B]">
                          {d.username} · {d.companyName}
                        </div>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span className="nt-plate-badge">{d.verifyCode}</span>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-semibold text-[#0F172A]">{d.deviceName}</div>
                        <div className="text-[11px] text-[#64748B] line-clamp-1" title={d.gpuInfo || ''}>
                          {d.gpuInfo || '—'} · {d.screenInfo || '—'}
                        </div>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        {d.note ? (
                          <span className="px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-800 border border-indigo-200 font-semibold">
                            {d.note}
                          </span>
                        ) : (
                          <span className="text-[#94A3B8] italic">Chưa đặt tên</span>
                        )}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        {isTemp8h ? (
                          <div>
                            <span className="px-2 py-0.5 rounded-md bg-amber-50 text-amber-800 border border-amber-200 font-bold inline-flex items-center gap-1">
                              <Clock className="w-3 h-3" /> Ca trực 8h ({formatRemaining8h(d.expiresAt)})
                            </span>
                          </div>
                        ) : isApproved ? (
                          <span className="px-2 py-0.5 rounded-md bg-[#F1F8E9] text-[#2E7D32] border border-[#C5E1A5] font-bold">
                            ✓ Đang cấp phép
                          </span>
                        ) : (
                          <div>
                            <span className="px-2 py-0.5 rounded-md bg-[#FEE2E2] text-[#B91C1C] border border-[#FECACA] font-bold">
                              Đã thu hồi
                            </span>
                            {d.revokeReason && (
                              <div className="text-[11px] text-[#B91C1C] mt-0.5 max-w-[240px] truncate" title={d.revokeReason}>
                                {d.revokeReason}
                              </div>
                            )}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap font-mono text-[11px] text-[#475569]">
                        <div>{formatVNDateTime(d.lastSeenAt)}</div>
                        <div className="text-[#64748B]">IP: {d.ipAddress || '—'}</div>
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap sticky right-0 bg-white group-hover:bg-[#F1F8E9] shadow-[-6px_0_12px_-4px_rgba(0,0,0,0.06)] z-10">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setRenamingDevice(d);
                              setRenameNoteText(d.note || '');
                            }}
                            className="px-2.5 py-1 rounded border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-semibold cursor-pointer"
                          >
                            ✏️ Đặt tên
                          </button>

                          {isApproved ? (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleDeviceAction(d, 'REVOKE')}
                              className="px-2.5 py-1 rounded border border-red-200 bg-red-50 hover:bg-red-100 text-red-700 font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                            >
                              <Ban className="w-3 h-3" /> Thu hồi
                            </button>
                          ) : (
                            <>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => handleDeviceAction(d, 'APPROVE')}
                                className="px-2.5 py-1 rounded border border-[#C5E1A5] bg-[#F1F8E9] hover:bg-emerald-100 text-[#2E7D32] font-bold cursor-pointer disabled:opacity-50"
                              >
                                ✓ Cấp lại
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => handleDeviceAction(d, 'DELETE')}
                                className="px-2 py-1 rounded border border-slate-200 bg-white hover:bg-red-50 text-slate-500 hover:text-red-600 cursor-pointer disabled:opacity-50"
                                title="Xóa bản ghi thiết bị"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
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
      </div>

      {/* Edit / Create User Modal */}
      <ModalShell
        open={showModal}
        onClose={() => setShowModal(false)}
        icon={ShieldCheck}
        title={editingId ? 'Chỉnh sửa tài khoản & Hạn mức thiết bị' : 'Thêm tài khoản mới'}
        size="md"
        footer={
          <>
            <Button variant="secondary" onClick={() => setShowModal(false)}>
              Hủy
            </Button>
            <Button variant="primary" isLoading={isProcessing} onClick={submit as any}>
              {editingId ? 'Lưu thay đổi' : 'Tạo tài khoản'}
            </Button>
          </>
        }
      >
        <form onSubmit={submit} className="space-y-4 text-xs">
          {error && <AlertBanner variant="danger">{error}</AlertBanner>}

          <div className="rounded-lg border border-[#C5E1A5] bg-[#F1F8E9]/60 p-3">
            <label className="block font-semibold text-[#1F2937] mb-1">
              Chọn Mã nhân viên (Tự động điền Họ tên &amp; tự khóa khi nghỉ việc)
            </label>
            <SearchableSelect
              allowClear
              value={form.linkedEmployeeId}
              options={employeeSelectOptions}
              placeholder={
                loadingEmployees
                  ? 'Đang tải danh sách mã nhân viên...'
                  : '-- Chọn Mã nhân viên từ danh sách hồ sơ nhân sự --'
              }
              searchPlaceholder="Gõ Mã nhân viên (VD: VLA9046, RGA0318...) hoặc Họ tên, SĐT..."
              onChange={(empId) => {
                if (!empId) {
                  setForm((prev) => ({ ...prev, linkedEmployeeId: '', employeeCode: '' }));
                  return;
                }
                const emp = employeeOptions.find((e) => e.id === empId);
                if (!emp) return;
                setForm((prev) => ({
                  ...prev,
                  linkedEmployeeId: emp.id,
                  employeeCode: emp.employeeCode,
                  fullName: emp.fullName || prev.fullName,
                  phone: prev.phone || emp.phone || '',
                  ...(!editingId && emp.companyId ? { companyId: emp.companyId, branchIds: [] } : {}),
                }));
              }}
            />
            {selectedLinkedEmp?.isOffboarded ? (
              <p className="mt-1.5 text-[11px] font-semibold text-[#B91C1C]">
                ⚠ Nhân viên [{selectedLinkedEmp.employeeCode} — {selectedLinkedEmp.fullName}] đã nghỉ việc / sa thải — Tài khoản sẽ tự động khóa khi lưu.
              </p>
            ) : form.linkedEmployeeId ? (
              <p className="mt-1.5 text-[11px] text-[#2E7D32] font-medium">
                ✓ Đã liên kết Mã NV <strong className="font-mono">{form.employeeCode}</strong> — Khi nhân viên này chuyển sang Đã nghỉ việc, tài khoản sẽ tự động khóa ngay lập tức.
              </p>
            ) : (
              <p className="mt-1.5 text-[11px] text-[#64748B]">
                Chọn Mã nhân viên để tự động điền Họ và tên, đồng thời tự động khóa tài khoản khi nhân viên nghỉ việc.
              </p>
            )}
          </div>

          <div>
            <label className="block font-semibold text-[#1F2937] mb-1">
              Họ và tên <span className="text-[#DC2626]">*</span>
            </label>
            <input
              required
              value={form.fullName}
              onChange={(e) => setForm({ ...form, fullName: e.target.value })}
              placeholder="Tự động điền khi chọn Mã nhân viên hoặc nhập trực tiếp..."
              className="nt-input"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-[#1F2937] mb-1">
                Tên tài khoản / Email đăng nhập <span className="text-[#DC2626]">*</span>
              </label>
              <input
                required
                type="text"
                placeholder="VD: danhthetrung, nv01 hoặc email..."
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                className="nt-input font-mono"
              />
            </div>
            <div>
              <label className="block font-semibold text-[#1F2937] mb-1">Số điện thoại</label>
              <input
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                className="nt-input font-mono"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-[#1F2937] mb-1">
                {editingId ? 'Mật khẩu mới (để trống nếu không đổi)' : 'Mật khẩu *'}
              </label>
              <input
                required={!editingId}
                minLength={6}
                type="password"
                value={form.password}
                onChange={(e) => setForm({ ...form, password: e.target.value })}
                className="nt-input"
              />
            </div>
            <div>
              <label className="block font-semibold text-[#1F2937] mb-1">
                Số thiết bị tối đa (`max_devices`) *
              </label>
              <SearchableSelect
                value={String(form.maxDevices || 1)}
                options={maxDeviceOptions}
                onChange={(val) => setForm({ ...form, maxDevices: Number(val) || 1 })}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-[#1F2937] mb-1">
                Vai trò <span className="text-[#DC2626]">*</span>
              </label>
              <SearchableSelect
                required
                value={form.role}
                options={roleOptions.map(([value, label]) => ({
                  value,
                  label,
                }))}
                onChange={(val) => {
                  const nextRole = val || 'HR';
                  if (nextRole === 'SUPERVISORY_BOARD' && form.companyIds.length === 0) {
                    setForm({
                      ...form,
                      role: nextRole,
                      allCompanies: true,
                      companyIds: companies.map((c) => c.id),
                    });
                  } else {
                    setForm({ ...form, role: nextRole });
                  }
                }}
              />
            </div>
            {form.role === 'SYSTEM_ADMIN' ? (
              <div>
                <label className="block font-semibold text-[#1F2937] mb-1">Phạm vi phân quyền</label>
                <div className="h-9 px-3 rounded-md bg-[#F1F8E9] border border-[#C5E1A5] text-[#2E7D32] font-bold flex items-center text-xs">
                  Toàn hệ thống Tập đoàn (Tất cả công ty &amp; khu vực)
                </div>
              </div>
            ) : form.role === 'SUPERVISORY_BOARD' ? (
              <div>
                <label className="block font-semibold text-[#1F2937] mb-1">Phạm vi phân quyền</label>
                <div className="h-9 px-3 rounded-md bg-[#F1F8E9] border border-[#C5E1A5] text-[#2E7D32] font-bold flex items-center text-xs">
                  {form.allCompanies || (companies.length > 0 && form.companyIds.length >= companies.length)
                    ? `Tất cả ${companies.length} công ty thuộc Tập đoàn`
                    : `Đã chọn ${form.companyIds.length} / ${companies.length} công ty`}
                </div>
              </div>
            ) : form.role === 'MARKETING' || form.role === 'MARKETING_MANAGER' ? (
              <div>
                <label className="block font-semibold text-[#1F2937] mb-1">Phạm vi phân quyền</label>
                <div className="h-9 px-3 rounded-md bg-[#F1F8E9] border border-[#C5E1A5] text-[#2E7D32] font-bold flex items-center text-xs">
                  {form.role === 'MARKETING_MANAGER'
                    ? 'Toàn Tập đoàn — Ứng cử viên (Có quyền đổi trạng thái)'
                    : 'Toàn Tập đoàn — Chỉ truy cập phân hệ Ứng cử viên'}
                </div>
              </div>
            ) : (
              <div>
                <label className="block font-semibold text-[#1F2937] mb-1">
                  Công ty <span className="text-[#DC2626]">*</span>
                </label>
                <SearchableSelect
                  required
                  value={form.companyId}
                  options={companies.map((c) => ({
                    value: c.id,
                    label: c.name,
                    subLabel: c.code,
                  }))}
                  onChange={(val) => setForm({ ...form, companyId: val, branchIds: [] })}
                  placeholder="-- Chọn công ty --"
                />
              </div>
            )}
          </div>

          {form.role === 'SUPERVISORY_BOARD' && (
            <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3.5 space-y-2.5">
              <div className="flex items-center justify-between">
                <label className="block text-xs font-bold text-[#0F172A]">
                  Công ty được phép xem ({companies.length} công ty) <span className="text-[#DC2626]">*</span>
                </label>
                <span className="text-[11px] font-semibold text-[#2E7D32] bg-[#F1F8E9] px-2 py-0.5 rounded-md border border-[#C5E1A5]">
                  {form.allCompanies || (companies.length > 0 && form.companyIds.length >= companies.length)
                    ? 'Tất cả công ty Tập đoàn'
                    : `Đã chọn ${form.companyIds.length} công ty`}
                </span>
              </div>

              <label className="flex items-center gap-2 text-xs font-bold text-[#0F1F0E] bg-[#F1F8E9] border border-[#C5E1A5] rounded-md px-3 py-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.allCompanies || (companies.length > 0 && form.companyIds.length >= companies.length)}
                  onChange={(e) => {
                    if (e.target.checked) {
                      setForm({
                        ...form,
                        allCompanies: true,
                        companyIds: companies.map((c) => c.id),
                      });
                    } else {
                      setForm({
                        ...form,
                        allCompanies: false,
                        companyIds: companies[0] ? [companies[0].id] : [],
                      });
                    }
                  }}
                  className="w-4 h-4 rounded text-[#2E7D32] focus:ring-[#8BC34A]"
                />
                <span>Tất cả công ty thuộc Tập đoàn (Cho phép xem gộp Toàn Tập đoàn &amp; chuyển đổi từng công ty)</span>
              </label>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-0.5 max-h-56 overflow-y-auto pr-1">
                {companies.map((c: any) => {
                  const isAllChecked =
                    form.allCompanies || (companies.length > 0 && form.companyIds.length >= companies.length);
                  const checked = isAllChecked || form.companyIds.includes(c.id);
                  return (
                    <label
                      key={c.id}
                      className={`flex items-center gap-2 text-xs font-semibold rounded-md px-3 py-2 border cursor-pointer transition ${
                        checked
                          ? 'bg-white border-[#8BC34A] text-[#0F172A] shadow-2xs'
                          : 'bg-white border-[#E2E8F0] text-[#475569] hover:bg-[#F8FAFC]'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => {
                          const currentIds = isAllChecked ? companies.map((x) => x.id) : form.companyIds;
                          if (currentIds.includes(c.id)) {
                            const next = currentIds.filter((id) => id !== c.id);
                            setForm({
                              ...form,
                              allCompanies: false,
                              companyIds: next,
                            });
                          } else {
                            const next = [...currentIds, c.id];
                            const nextAll = companies.length > 0 && next.length >= companies.length;
                            setForm({
                              ...form,
                              allCompanies: nextAll,
                              companyIds: next,
                            });
                          }
                        }}
                        className="w-4 h-4 rounded text-[#2E7D32] focus:ring-[#8BC34A]"
                      />
                      <span className="px-1.5 py-0.5 rounded bg-[#F1F5F9] text-[#0F172A] font-mono text-[10px] font-bold shrink-0">
                        {c.code}
                      </span>
                      <span className="truncate" title={c.name}>
                        {c.name}
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>
          )}

          {(() => {
            if (
              form.role === 'SYSTEM_ADMIN' ||
              form.role === 'SUPERVISORY_BOARD' ||
              form.role === 'MARKETING' ||
              form.role === 'MARKETING_MANAGER'
            )
              return null;
            const selectedCompany = companies.find((c) => c.id === form.companyId);
            const compBranches: any[] = Array.isArray(selectedCompany?.branches) ? selectedCompany.branches : [];
            if (compBranches.length <= 1) return null;
            const isAllSelected = form.branchIds.length === 0;
            return (
              <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3.5 space-y-2.5">
                <div className="flex items-center justify-between">
                  <label className="block text-xs font-bold text-[#0F172A]">
                    Chi nhánh phụ trách ({compBranches.length} chi nhánh) *
                  </label>
                  <span className="text-[11px] font-semibold text-[#2E7D32] bg-[#F1F8E9] px-2 py-0.5 rounded-md border border-[#C5E1A5]">
                    {isAllSelected ? 'Tất cả chi nhánh' : `Đã chọn ${form.branchIds.length} chi nhánh`}
                  </span>
                </div>

                <label className="flex items-center gap-2 text-xs font-bold text-[#0F1F0E] bg-[#F1F8E9] border border-[#C5E1A5] rounded-md px-3 py-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isAllSelected}
                    onChange={(e) => {
                      if (e.target.checked) {
                        setForm({ ...form, branchIds: [] });
                      } else {
                        setForm({ ...form, branchIds: compBranches[0] ? [compBranches[0].id] : [] });
                      }
                    }}
                    className="w-4 h-4 rounded text-[#2E7D32] focus:ring-[#8BC34A]"
                  />
                  <span>Tất cả chi nhánh thuộc công ty (Cho phép chuyển đổi giữa các chi nhánh)</span>
                </label>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-0.5">
                  {compBranches.map((b: any) => {
                    const checked = isAllSelected || form.branchIds.includes(b.id);
                    return (
                      <label
                        key={b.id}
                        className={`flex items-center gap-2 text-xs font-semibold rounded-md px-3 py-2 border cursor-pointer transition ${
                          !isAllSelected && form.branchIds.includes(b.id)
                            ? 'bg-white border-[#8BC34A] text-[#0F172A] shadow-2xs'
                            : 'bg-white border-[#E2E8F0] text-[#475569] hover:bg-[#F8FAFC]'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => {
                            if (isAllSelected) {
                              setForm({ ...form, branchIds: [b.id] });
                            } else if (form.branchIds.includes(b.id)) {
                              const next = form.branchIds.filter((id) => id !== b.id);
                              setForm({ ...form, branchIds: next });
                            } else {
                              const next = [...form.branchIds, b.id];
                              setForm({
                                ...form,
                                branchIds: next.length >= compBranches.length ? [] : next,
                              });
                            }
                          }}
                          className="w-4 h-4 rounded text-[#2E7D32] focus:ring-[#8BC34A]"
                        />
                        <span className="px-1.5 py-0.5 rounded bg-[#F1F5F9] text-[#0F172A] font-mono text-[10px] font-bold">
                          {b.code}
                        </span>
                        <span className="truncate">Chi nhánh {b.name}</span>
                      </label>
                    );
                  })}
                </div>
              </div>
            );
          })()}

          {editingId && (
            <label className="flex items-center gap-2 text-xs font-medium text-[#1F2937] cursor-pointer pt-1">
              <input
                type="checkbox"
                checked={form.isActive}
                onChange={(e) => setForm({ ...form, isActive: e.target.checked })}
                className="w-4 h-4 rounded text-[#2E7D32] focus:ring-[#8BC34A]"
              />
              Cho phép tài khoản đăng nhập (Đang hoạt động)
            </label>
          )}
        </form>
      </ModalShell>

      {/* MODAL CẤP LẠI MẬT KHẨU NHANH (ADMIN RESET PASSWORD) */}
      <ModalShell
        open={Boolean(resetPwdUser)}
        onClose={() => setResetPwdUser(null)}
        icon={KeyRound}
        title={`Đặt lại mật khẩu: ${resetPwdUser?.fullName || ''}`}
        subtitle={`Tài khoản: ${resetPwdUser?.email || ''}`}
        size="sm"
      >
        <form onSubmit={handleQuickResetPassword} className="space-y-4 text-xs">
          <div>
            <label className="block font-semibold text-[#1F2937] mb-1">
              Mật khẩu mới <span className="text-[#DC2626]">*</span>
            </label>
            <input
              type="password"
              required
              minLength={6}
              autoFocus
              placeholder="Nhập mật khẩu mới (tối thiểu 6 ký tự)..."
              value={newResetPassword}
              onChange={(e) => setNewResetPassword(e.target.value)}
              className="nt-input"
            />
          </div>

          <label className="flex items-start gap-2.5 p-3 rounded-lg border border-amber-200 bg-amber-50/70 text-xs text-slate-800 cursor-pointer">
            <input
              type="checkbox"
              checked={revokeOnReset}
              onChange={(e) => setRevokeOnReset(e.target.checked)}
              className="w-4 h-4 mt-0.5 rounded text-amber-600 focus:ring-amber-500"
            />
            <span className="font-medium leading-relaxed">
              Đồng thời thu hồi các thiết bị đang đăng nhập của nhân viên này (bắt buộc đăng nhập &amp; xét duyệt lại)
            </span>
          </label>

          <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
            <Button variant="secondary" type="button" onClick={() => setResetPwdUser(null)}>
              Hủy
            </Button>
            <Button variant="primary" type="submit" isLoading={isProcessing}>
              Xác nhận đổi mật khẩu
            </Button>
          </div>
        </form>
      </ModalShell>

      {/* MODAL ĐẶT TÊN GỢI NHỚ THIẾT BỊ */}
      <ModalShell
        open={Boolean(renamingDevice)}
        onClose={() => setRenamingDevice(null)}
        icon={MonitorSmartphone}
        title={`Đặt tên gợi nhớ thiết bị [${renamingDevice?.verifyCode || ''}]`}
        subtitle={`${renamingDevice?.fullName || ''} (${renamingDevice?.username || ''})`}
        size="sm"
      >
        <form onSubmit={handleSaveDeviceRename} className="space-y-4 text-xs">
          <div>
            <label className="block font-semibold text-[#1F2937] mb-1">Tên gợi nhớ thiết bị</label>
            <input
              type="text"
              autoFocus
              placeholder="VD: Máy Ca Sáng, Laptop Nhân sự Vĩnh Long..."
              value={renameNoteText}
              onChange={(e) => setRenameNoteText(e.target.value)}
              className="nt-input"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
            <Button variant="secondary" type="button" onClick={() => setRenamingDevice(null)}>
              Hủy
            </Button>
            <Button variant="primary" type="submit" isLoading={isProcessing}>
              Lưu tên gợi nhớ
            </Button>
          </div>
        </form>
      </ModalShell>

      {/* MODAL BẬT / ĐỔI MÃ QR GOOGLE AUTHENTICATOR 2FA */}
      <ModalShell
        open={show2faModal}
        onClose={() => setShow2faModal(false)}
        icon={QrCode}
        title="Cài đặt Google Authenticator 2FA (Offline)"
        subtitle="Mở ứng dụng Google Authenticator (hoặc Authy / iOS Mật khẩu) trên điện thoại, quét mã QR bên dưới và nhập 6 số hiện tại."
        size="md"
      >
        <form onSubmit={handleConfirmSetup2fa} className="space-y-4 text-xs">
          {qrSetupData && (
            <div className="flex flex-col items-center justify-center p-4 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] space-y-3">
              <div
                className="bg-white p-3 rounded-xl border border-slate-200 shadow-2xs"
                dangerouslySetInnerHTML={{ __html: qrSetupData.qrSvg }}
              />
              <div className="text-center">
                <div className="text-[11px] text-[#64748B]">Khóa nhập tay (nếu không quét được camera):</div>
                <code className="mt-1 inline-block px-2.5 py-1 rounded bg-white border border-slate-300 font-mono font-bold text-[#0F172A] select-all">
                  {qrSetupData.secret}
                </code>
              </div>
            </div>
          )}

          <div>
            <label className="block font-semibold text-[#1F2937] mb-1">
              Nhập mã 6 số hiển thị trên điện thoại để kích hoạt <span className="text-[#DC2626]">*</span>
            </label>
            <input
              type="text"
              required
              autoFocus
              maxLength={6}
              placeholder="VD: 123456"
              value={totpVerifyCode}
              onChange={(e) => setTotpVerifyCode(e.target.value.replace(/\D/g, ''))}
              className="nt-input text-center font-mono text-base font-bold tracking-widest"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
            <Button variant="secondary" type="button" onClick={() => setShow2faModal(false)}>
              Hủy
            </Button>
            <Button variant="primary" type="submit" isLoading={isProcessing}>
              Xác nhận kích hoạt 2FA
            </Button>
          </div>
        </form>
      </ModalShell>

      {/* MODAL TẮT 2FA */}
      <ModalShell
        open={showDisable2faModal}
        onClose={() => setShowDisable2faModal(false)}
        icon={ShieldAlert}
        title="Tắt xác thực 2 lớp Google Authenticator"
        size="sm"
      >
        <form onSubmit={handleDisable2fa} className="space-y-4 text-xs">
          {!totpStatus.isDirectLocalhost ? (
            <div>
              <label className="block font-semibold text-[#1F2937] mb-1">
                Nhập mã 6 số Google Authenticator (hoặc Mã khôi phục) *
              </label>
              <input
                type="text"
                required
                autoFocus
                placeholder="Nhập 6 số hoặc NT-ADMIN-XXXX-XXXX"
                value={disable2faCode}
                onChange={(e) => setDisable2faCode(e.target.value)}
                className="nt-input text-center font-mono font-bold uppercase"
              />
            </div>
          ) : (
            <p className="text-slate-600">
              Bạn đang truy cập trực tiếp từ máy chủ nội bộ (`localhost`). Bấm xác nhận để tắt 2FA.
            </p>
          )}
          <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
            <Button variant="secondary" type="button" onClick={() => setShowDisable2faModal(false)}>
              Hủy
            </Button>
            <Button variant="danger" type="submit" isLoading={isProcessing}>
              Xác nhận tắt 2FA
            </Button>
          </div>
        </form>
      </ModalShell>
    </div>
  );
}
