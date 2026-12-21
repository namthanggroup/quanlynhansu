'use client';

import React, { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  Building2,
  LogOut,
  ChevronDown,
  Bell,
  Shield,
  Check,
  Loader2,
  Search,
  FileText,
  CreditCard,
  Shirt,
  ArrowLeftRight,
  UserPlus,
  RefreshCw,
  BookOpen,
  Menu,
  KeyRound,
  MonitorSmartphone,
} from 'lucide-react';
import { cachedFetchJson, clearClientCache } from '@/lib/client-cache';
import { formatVNDateTime } from '@/lib/date-format';
import { removeVietnameseTones } from '@/components/ui/SearchableSelect';
import { NAV_ITEMS } from '@/components/Sidebar';
import { ModalShell } from '@/components/ui/ModalShell';
import { Button } from '@/components/ui/Button';
import { AlertBanner } from '@/components/ui/AlertBanner';

interface NavbarProps {
  onOpenMobileMenu?: () => void;
}

export default function Navbar({ onOpenMobileMenu }: NavbarProps) {
  const pathname = usePathname();
  const [user, setUser] = useState<any>(null);
  const [companies, setCompanies] = useState<any[]>([]);
  const [activeCompany, setActiveCompany] = useState<any>(null);
  const [activeBranch, setActiveBranch] = useState<any>(null);
  const [switchingCompanyId, setSwitchingCompanyId] = useState<string | null>(null);
  const [isCompanyDropdownOpen, setIsCompanyDropdownOpen] = useState(false);
  const [companySearch, setCompanySearch] = useState('');
  const [errorPopup, setErrorPopup] = useState<string | null>(null);
  const [stats, setStats] = useState<any>(null);
  const [pendingDevices, setPendingDevices] = useState<any[]>([]);
  const [isNotifOpen, setIsNotifOpen] = useState(false);
  const [readNotifMap, setReadNotifMap] = useState<Record<string, number | string>>({});
  const [showPasswordModal, setShowPasswordModal] = useState(false);
  const [passwordForm, setPasswordForm] = useState({
    currentPassword: '',
    newPassword: '',
    confirmPassword: '',
  });
  const [passwordError, setPasswordError] = useState('');
  const [passwordSuccess, setPasswordSuccess] = useState('');
  const [changingPassword, setChangingPassword] = useState(false);

  // Admin Account Switcher state
  const [isAccountSwitchOpen, setIsAccountSwitchOpen] = useState(false);
  const [switchableAccounts, setSwitchableAccounts] = useState<any[]>([]);
  const [loadingSwitchAccounts, setLoadingSwitchAccounts] = useState(false);
  const [accountSwitchSearch, setAccountSwitchSearch] = useState('');
  const [switchingUserId, setSwitchingUserId] = useState<string | null>(null);

  const openChangePasswordModal = () => {
    setPasswordForm({ currentPassword: '', newPassword: '', confirmPassword: '' });
    setPasswordError('');
    setPasswordSuccess('');
    setShowPasswordModal(true);
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordError('');
    setPasswordSuccess('');
    if (!passwordForm.currentPassword || !passwordForm.newPassword) {
      setPasswordError('Vui lòng nhập đầy đủ mật khẩu hiện tại và mật khẩu mới');
      return;
    }
    if (passwordForm.newPassword.length < 6) {
      setPasswordError('Mật khẩu mới phải có ít nhất 6 ký tự');
      return;
    }
    if (passwordForm.newPassword !== passwordForm.confirmPassword) {
      setPasswordError('Mật khẩu xác nhận không khớp với mật khẩu mới');
      return;
    }
    setChangingPassword(true);
    try {
      const res = await fetch('/api/auth/change-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(passwordForm),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setPasswordError(data?.error || 'Không thể đổi mật khẩu');
        return;
      }
      setPasswordSuccess('Đổi mật khẩu thành công!');
      setPasswordForm({ currentPassword: '', newPassword: '', confirmPassword: '' });
      setTimeout(() => {
        setShowPasswordModal(false);
        setPasswordSuccess('');
      }, 1200);
    } catch {
      setPasswordError('Lỗi kết nối máy chủ, vui lòng thử lại');
    } finally {
      setChangingPassword(false);
    }
  };

  const dropdownRef = useRef<HTMLDivElement>(null);
  const notifRef = useRef<HTMLDivElement>(null);
  const accountSwitchRef = useRef<HTMLDivElement>(null);

  const notifStorageKey = `hrms_notif_read_v1_${activeCompany?.id || 'default'}`;

  const currentModule =
    NAV_ITEMS.find((item) =>
      item.href === '/' ? pathname === '/' : pathname.startsWith(item.href)
    ) || NAV_ITEMS[0];

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const saved = localStorage.getItem(notifStorageKey);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && typeof parsed === 'object') {
          setReadNotifMap(parsed);
          return;
        }
      }
    } catch {}
    setReadNotifMap({});
  }, [notifStorageKey]);

  const updateReadNotifMap = (next: Record<string, number | string>) => {
    setReadNotifMap(next);
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem(notifStorageKey, JSON.stringify(next));
      } catch {}
    }
  };

  const isNotifItemRead = (key: string, currentCount: number, signature?: string): boolean => {
    if (currentCount <= 0) return true;
    const savedVal = readNotifMap[key];
    if (signature) {
      return savedVal === signature;
    }
    return typeof savedVal === 'number' && savedVal >= currentCount;
  };

  const toggleNotifItemRead = (e: React.MouseEvent, key: string, currentCount: number, signature?: string) => {
    e.preventDefault();
    e.stopPropagation();
    const currentlyRead = isNotifItemRead(key, currentCount, signature);
    const next = { ...readNotifMap };
    if (currentlyRead) {
      delete next[key];
    } else {
      next[key] = signature || currentCount;
    }
    updateReadNotifMap(next);
  };

  const markNotifItemRead = (key: string, currentCount: number, signature?: string) => {
    if (currentCount <= 0) return;
    if (!isNotifItemRead(key, currentCount, signature)) {
      updateReadNotifMap({ ...readNotifMap, [key]: signature || currentCount });
    }
  };

  useEffect(() => {
    cachedFetchJson('/api/auth/me', 30000)
      .then((data) => {
        if (data?.user) {
          setUser(data.user);
          setCompanies(data.companies || []);
          setActiveCompany(data.activeCompany || (data.companies && data.companies[0]));
          setActiveBranch(data.activeBranch || null);
        }
      })
      .catch(() => {});
  }, []);

  const fetchNavbarStats = (bypassCache = false) => {
    if (!user) return;
    if (
      !user.isSystemAdmin &&
      (user.roleInCompany === 'MARKETING' || user.roleInCompany === 'MARKETING_MANAGER')
    )
      return;
    if (user.isSystemAdmin) {
      fetch('/api/devices', { cache: 'no-store' })
        .then((r) => (r.ok ? r.json() : null))
        .then((devData) => {
          if (devData && Array.isArray(devData.pendingDevices)) {
            setPendingDevices(devData.pendingDevices);
          }
        })
        .catch(() => {});
    }
    if (bypassCache) {
      fetch('/api/dashboard/stats', { cache: 'no-store' })
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
          if (data) setStats(data);
        })
        .catch(() => {});
      return;
    }
    cachedFetchJson('/api/dashboard/stats', 15000)
      .then((data) => setStats(data))
      .catch(() => {});
  };

  useEffect(() => {
    fetchNavbarStats(false);
  }, [pathname, user?.id, user?.isSystemAdmin, user?.roleInCompany]);

  useEffect(() => {
    if (
      !user ||
      (!user.isSystemAdmin &&
        (user.roleInCompany === 'MARKETING' || user.roleInCompany === 'MARKETING_MANAGER'))
    )
      return;
    const handleRefresh = () => fetchNavbarStats(true);
    window.addEventListener('hrms:refresh-notifications', handleRefresh);
    window.addEventListener('focus', handleRefresh);
    const pollTimer = window.setInterval(() => fetchNavbarStats(true), 12000);
    return () => {
      window.removeEventListener('hrms:refresh-notifications', handleRefresh);
      window.removeEventListener('focus', handleRefresh);
      window.clearInterval(pollTimer);
    };
  }, [user?.id, user?.isSystemAdmin, user?.roleInCompany]);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsCompanyDropdownOpen(false);
      }
      if (notifRef.current && !notifRef.current.contains(event.target as Node)) {
        setIsNotifOpen(false);
      }
      if (accountSwitchRef.current && !accountSwitchRef.current.contains(event.target as Node)) {
        setIsAccountSwitchOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleSwitchCompany = async (companyId: string, branchId: string | null = null) => {
    const currentBranchId = activeBranch?.id || null;
    if (companyId === activeCompany?.id && branchId === currentBranchId) {
      setIsCompanyDropdownOpen(false);
      return;
    }
    if (switchingCompanyId) return;
    const switchKey = `${companyId}:${branchId || 'ALL'}`;
    setSwitchingCompanyId(switchKey);
    try {
      const response = await fetch('/api/auth/switch-company', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ companyId, branchId }),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) {
        setSwitchingCompanyId(null);
        setErrorPopup(data?.error || 'Không thể chuyển đơn vị công tác');
        return;
      }
      setActiveCompany(data.activeCompany);
      setActiveBranch(data.activeBranch || null);
      clearClientCache();
      window.location.reload();
    } catch {
      setSwitchingCompanyId(null);
      setErrorPopup('Lỗi kết nối máy chủ');
    }
  };

  const handleLogout = () => {
    if (typeof window !== 'undefined') {
      sessionStorage.removeItem('hrms_logged_in');
    }
    clearClientCache();
    fetch('/api/auth/logout', { method: 'POST' }).then(() => {
      window.location.href = '/login';
    });
  };

  const canUseAccountSwitcher = Boolean(
    user?.isSystemAdmin || user?.canSwitchAccount || user?.impersonatorAdmin
  );

  const loadSwitchableAccounts = async () => {
    setLoadingSwitchAccounts(true);
    try {
      const res = await fetch('/api/auth/switch-user', { cache: 'no-store' });
      const data = await res.json().catch(() => null);
      if (res.ok && Array.isArray(data?.accounts)) {
        setSwitchableAccounts(data.accounts);
      }
    } catch {
      // ignore
    } finally {
      setLoadingSwitchAccounts(false);
    }
  };

  const toggleAccountSwitchDropdown = () => {
    const nextOpen = !isAccountSwitchOpen;
    setIsAccountSwitchOpen(nextOpen);
    if (nextOpen) {
      setIsCompanyDropdownOpen(false);
      setIsNotifOpen(false);
      setAccountSwitchSearch('');
      loadSwitchableAccounts();
    }
  };

  const handleSwitchUserAccount = async (targetUserId: string) => {
    if (!targetUserId || switchingUserId) return;
    setSwitchingUserId(targetUserId);
    try {
      const res = await fetch('/api/auth/switch-user', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ targetUserId }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setSwitchingUserId(null);
        setErrorPopup(data?.error || 'Không thể chuyển đổi tài khoản');
        return;
      }

      clearClientCache();
      const targetRole = String(data?.targetRole || '');
      const curPath = typeof window !== 'undefined' ? window.location.pathname || '/' : '/';
      let nextHref = '/';

      if (targetRole === 'MARKETING' || targetRole === 'MARKETING_MANAGER') {
        nextHref = '/candidates';
      } else if (targetRole === 'SYSTEM_ADMIN') {
        nextHref = curPath;
      } else {
        const adminOnlyPaths = [
          '/users',
          '/companies',
          '/departments',
          '/catalogs',
          '/audit-logs',
          '/transfers',
          '/contract-templates',
          '/contract-variables',
        ];
        const isAdminOnly = adminOnlyPaths.some(
          (p) => curPath === p || curPath.startsWith(`${p}/`)
        );
        const isDirectorContract =
          (targetRole === 'DIRECTOR' || targetRole === 'SUPERVISORY_BOARD') &&
          (curPath === '/contracts' || curPath.startsWith('/contracts/'));
        nextHref = isAdminOnly || isDirectorContract ? '/' : curPath;
      }

      window.location.href = nextHref;
    } catch {
      setSwitchingUserId(null);
      setErrorPopup('Lỗi kết nối máy chủ khi chuyển đổi tài khoản');
    }
  };

  const filteredSwitchAccounts = switchableAccounts.filter((acc) => {
    const q = accountSwitchSearch.trim();
    if (!q) return true;
    const rawHaystack = String(acc.searchText || `${acc.fullName} ${acc.username}`).toLowerCase();
    const normHaystack = removeVietnameseTones(rawHaystack);
    const rawTokens = q.toLowerCase().split(/\s+/).filter(Boolean);
    const normTokens = removeVietnameseTones(q).split(/\s+/).filter(Boolean);
    return (
      rawTokens.every((t) => rawHaystack.includes(t)) ||
      normTokens.every((t) => normHaystack.includes(t))
    );
  });

  const filteredCompanies = companies.filter((c) => {
    const q = companySearch.toLowerCase();
    if (!q) return true;
    const matchCompany = c.name.toLowerCase().includes(q) || c.code.toLowerCase().includes(q);
    const matchBranch =
      Array.isArray(c.branches) &&
      c.branches.some((b: any) => b.name.toLowerCase().includes(q) || b.code.toLowerCase().includes(q));
    return matchCompany || matchBranch;
  });

  return (
    <header
      suppressHydrationWarning
      className="h-16 bg-white border-b border-[#E2E8F0] sticky top-0 z-30 shrink-0"
    >
      <div className="w-full h-full px-4 sm:px-5 lg:px-6 flex items-center justify-between gap-3">
        {/* Bên trái: Nút mở Drawer (Mobile) + Tiêu đề phân hệ hiện hành */}
        <div className="flex items-center gap-3 min-w-0">
          {onOpenMobileMenu && (
            <button
              type="button"
              onClick={onOpenMobileMenu}
              aria-label="Mở menu điều hướng"
              className="lg:hidden p-2 rounded-md border border-[#CBD5E1] bg-white text-[#1F2937] hover:bg-[#F1F5F9] cursor-pointer shrink-0"
            >
              <Menu className="w-5 h-5" />
            </button>
          )}
          <div className="min-w-0">
            <h2 className="text-[15px] sm:text-base font-bold text-[#0F172A] leading-tight truncate">
              {currentModule?.name || 'Quản Trị Nhân Sự'}
            </h2>
            <p className="text-xs text-[#64748B] truncate hidden sm:block">
              {currentModule?.subtitle || 'Hệ thống Quản trị Nhân sự Tập đoàn Nam Thắng'}
            </p>
          </div>
        </div>

        {/* Bên phải: Bộ chọn Công ty / Chi nhánh + Chuông thông báo + Tài khoản */}
        <div className="flex items-center gap-1.5 sm:gap-2.5 md:gap-3 shrink-0">
          {/* Active Company & Branch Selector */}
          {companies.length > 0 && (
            <div className="relative" ref={dropdownRef}>
              <button
                type="button"
                onClick={() => setIsCompanyDropdownOpen(!isCompanyDropdownOpen)}
                className={`h-9 flex items-center gap-1.5 sm:gap-2 bg-[#F1F8E9] border hover:bg-[#DCEDC8]/60 px-2 sm:px-3 rounded-md text-xs sm:text-sm font-semibold text-[#0F1F0E] transition cursor-pointer max-w-[190px] sm:max-w-[280px] md:max-w-[340px] lg:max-w-[420px] xl:max-w-none ${
                  isCompanyDropdownOpen
                    ? 'border-[#8BC34A] ring-2 ring-[#8BC34A]/30'
                    : 'border-[#C5E1A5]'
                }`}
              >
                <div className="w-5 h-5 rounded bg-[#2E7D32] text-white flex items-center justify-center shrink-0">
                  <Building2 className="w-3.5 h-3.5" />
                </div>
                <span className="truncate whitespace-nowrap font-bold text-[#0F172A]">
                  {activeCompany?.name || 'Chọn công ty'}
                </span>
                {Array.isArray(activeCompany?.branches) && activeCompany.branches.length > 1 && (
                  <span className="inline-flex items-center px-1.5 sm:px-2 py-0.5 rounded text-[10px] sm:text-[11px] font-mono font-bold bg-[#8BC34A] text-[#0F1F0E] border border-[#7CB342] shrink-0">
                    <span className="sm:hidden">CN {activeBranch?.code || 'Tất cả'}</span>
                    <span className="hidden sm:inline">
                      {activeBranch
                        ? `CN: ${activeBranch.name} (${activeBranch.code})`
                        : `Tất cả CN (${activeCompany.branches.length})`}
                    </span>
                  </span>
                )}
                <ChevronDown
                  className={`w-3.5 h-3.5 sm:w-4 sm:h-4 text-[#2E7D32] transition-transform duration-150 shrink-0 ${
                    isCompanyDropdownOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {/* Dropdown Menu */}
              {isCompanyDropdownOpen && (
                <div className="absolute right-0 mt-2 w-[calc(100vw-24px)] max-w-sm sm:max-w-none sm:w-[520px] bg-white rounded-xl shadow-2xl border border-[#E2E8F0] overflow-hidden z-50 animate-in fade-in zoom-in-95 duration-150">
                  <div className="h-[3px] w-full bg-[#8BC34A]" />
                  <div className="px-4 py-3 border-b border-[#E2E8F0] flex items-center justify-between bg-[#F8FAFC]">
                    <div>
                      <div className="text-xs font-bold text-[#0F172A] uppercase tracking-wider">
                        Chuyển công ty / Chi nhánh công tác
                      </div>
                      <p className="text-[11px] text-[#64748B]">
                        Chọn đơn vị pháp nhân và chi nhánh làm việc
                      </p>
                    </div>
                    <span className="text-[11px] font-mono font-bold bg-[#F1F8E9] text-[#2E7D32] px-2 py-0.5 rounded-md border border-[#C5E1A5]">
                      {companies.length} công ty
                    </span>
                  </div>

                  {/* Search box if companies > 3 */}
                  {companies.length > 3 && (
                    <div className="p-2 bg-[#F8FAFC] border-b border-[#E2E8F0]">
                      <div className="relative">
                        <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-[#64748B]" />
                        <input
                          type="text"
                          placeholder="Tìm kiếm công ty hoặc chi nhánh..."
                          value={companySearch}
                          onChange={(e) => setCompanySearch(e.target.value)}
                          className="w-full h-8 pl-8 pr-3 border border-[#CBD5E1] bg-white rounded-md text-xs text-[#0F172A] focus:outline-none focus:border-[#8BC34A] focus:ring-2 focus:ring-[#8BC34A]/25"
                        />
                      </div>
                    </div>
                  )}

                  <div className="max-h-96 overflow-y-auto p-2 space-y-1.5">
                    {(user?.isSystemAdmin || user?.canViewAllCompanies) && (
                      <div
                        className={`rounded-lg border transition ${
                          activeCompany?.id === 'ALL'
                            ? 'bg-[#F1F8E9] border-[#8BC34A] ring-1 ring-[#8BC34A]/40'
                            : 'bg-white hover:bg-[#F8FAFC] border-[#CBD5E1]'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => handleSwitchCompany('ALL', null)}
                          disabled={Boolean(switchingCompanyId)}
                          className={`w-full text-left px-3 py-2.5 rounded-lg text-xs flex items-center justify-between transition group cursor-pointer ${
                            activeCompany?.id === 'ALL' ? 'font-bold text-[#0F1F0E]' : 'text-[#1F2937]'
                          }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0 pr-2">
                            <div
                              className={`w-8 h-7 rounded-md flex items-center justify-center shrink-0 font-mono text-[10px] font-bold border ${
                                activeCompany?.id === 'ALL'
                                  ? 'bg-[#2E7D32] text-white border-[#1B5E20]'
                                  : 'bg-[#F1F8E9] text-[#2E7D32] border-[#C5E1A5] group-hover:bg-[#DCEDC8]'
                              }`}
                            >
                              ALL
                            </div>
                            <div className="min-w-0">
                              <div className="text-xs font-bold leading-snug break-words text-[#0F172A]">
                                TẤT CẢ KHU VỰC — TOÀN TẬP ĐOÀN
                              </div>
                              <div className="text-[11px] font-mono text-[#2E7D32] mt-0.5">
                                Xem toàn bộ {companies.length} công ty & tất cả chi nhánh cùng lúc
                              </div>
                            </div>
                          </div>

                          <div className="shrink-0 flex items-center pl-1">
                            {switchingCompanyId === 'ALL:ALL' ? (
                              <Loader2 className="w-4 h-4 text-[#2E7D32] animate-spin" />
                            ) : activeCompany?.id === 'ALL' ? (
                              <span className="flex items-center gap-1 text-[11px] font-bold text-[#2E7D32] bg-white border border-[#8BC34A] px-2 py-0.5 rounded-md shadow-2xs">
                                <Check className="w-3.5 h-3.5" />
                                Đang chọn
                              </span>
                            ) : (
                              <span className="text-[10px] font-mono font-semibold text-[#2E7D32] bg-[#F1F8E9] border border-[#C5E1A5] px-2 py-0.5 rounded-md">
                                Toàn tập đoàn
                              </span>
                            )}
                          </div>
                        </button>
                      </div>
                    )}
                    {filteredCompanies.map((comp) => {
                      const isActiveCompany = comp.id === activeCompany?.id;
                      const compBranches: any[] = Array.isArray(comp.branches) ? comp.branches : [];
                      const hasMultipleBranches = compBranches.length > 1;
                      const singleBranchId = compBranches.length === 1 ? compBranches[0].id : null;
                      const isSwitchingComp = switchingCompanyId === `${comp.id}:${singleBranchId || 'ALL'}`;

                      return (
                        <div
                          key={comp.id}
                          className={`rounded-lg border transition ${
                            isActiveCompany
                              ? 'bg-[#F1F8E9]/70 border-[#C5E1A5]'
                              : 'bg-white hover:bg-[#F8FAFC] border-[#E2E8F0]'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => {
                              handleSwitchCompany(comp.id, singleBranchId);
                            }}
                            disabled={Boolean(switchingCompanyId)}
                            className={`w-full text-left px-3 py-2.5 rounded-lg text-xs flex items-center justify-between transition group cursor-pointer ${
                              isActiveCompany ? 'font-bold text-[#0F1F0E]' : 'text-[#1F2937]'
                            }`}
                          >
                            <div className="flex items-center gap-2.5 min-w-0 pr-2">
                              <div
                                className={`w-8 h-7 rounded-md flex items-center justify-center shrink-0 font-mono text-[10px] font-bold border ${
                                  isActiveCompany
                                    ? 'bg-[#8BC34A] text-[#0F1F0E] border-[#7CB342]'
                                    : 'bg-[#F1F5F9] text-[#475569] border-[#E2E8F0] group-hover:bg-slate-200'
                                }`}
                              >
                                {comp.code}
                              </div>
                              <div className="min-w-0">
                                <div className="text-xs leading-snug break-words">{comp.name}</div>
                                {compBranches.length === 1 && (
                                  <div className="text-[11px] font-mono text-[#64748B] mt-0.5">
                                    Chi nhánh: {compBranches[0].name} ({compBranches[0].code})
                                  </div>
                                )}
                              </div>
                            </div>

                            <div className="shrink-0 flex items-center pl-1">
                              {isSwitchingComp ? (
                                <Loader2 className="w-4 h-4 text-[#2E7D32] animate-spin" />
                              ) : isActiveCompany && !hasMultipleBranches ? (
                                <span className="flex items-center gap-1 text-[11px] font-bold text-[#2E7D32] bg-[#F1F8E9] border border-[#C5E1A5] px-2 py-0.5 rounded-md">
                                  <Check className="w-3.5 h-3.5" />
                                  Đang chọn
                                </span>
                              ) : hasMultipleBranches ? (
                                <span className="text-[10px] font-mono font-semibold text-[#475569] bg-[#F1F5F9] border border-[#E2E8F0] px-2 py-0.5 rounded-md">
                                  {compBranches.length} CN
                                </span>
                              ) : null}
                            </div>
                          </button>

                          {/* Sub-list of branches when company has > 1 branch */}
                          {hasMultipleBranches && (
                            <div className="px-3 pb-2.5 pt-1.5 border-t border-[#E2E8F0] space-y-1.5">
                              <div className="text-[10px] font-bold uppercase tracking-wider text-[#64748B] px-1">
                                Chọn chi nhánh làm việc:
                              </div>
                              {comp.allowAllBranches !== false && (
                                <button
                                  type="button"
                                  onClick={() => handleSwitchCompany(comp.id, null)}
                                  disabled={Boolean(switchingCompanyId)}
                                  className={`w-full text-left px-2.5 py-1.5 rounded-md text-xs flex items-center justify-between transition cursor-pointer ${
                                    isActiveCompany && !activeBranch
                                      ? 'bg-[#8BC34A] text-[#0F1F0E] border border-[#7CB342] font-bold shadow-2xs'
                                      : 'bg-white hover:bg-[#F1F5F9] text-[#1F2937] border border-[#CBD5E1] font-medium'
                                  }`}
                                >
                                  <span>Tất cả chi nhánh ({compBranches.length} chi nhánh)</span>
                                  {switchingCompanyId === `${comp.id}:ALL` ? (
                                    <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                                  ) : isActiveCompany && !activeBranch ? (
                                    <span className="flex items-center gap-1 text-[10px] font-bold bg-white/50 px-1.5 py-0.5 rounded">
                                      <Check className="w-3 h-3" />
                                      Đang chọn
                                    </span>
                                  ) : null}
                                </button>
                              )}

                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                                {compBranches.map((b: any) => {
                                  const isBranchSelected = isActiveCompany && activeBranch?.id === b.id;
                                  const isSwitchingBranch = switchingCompanyId === `${comp.id}:${b.id}`;
                                  return (
                                    <button
                                      key={b.id}
                                      type="button"
                                      onClick={() => handleSwitchCompany(comp.id, b.id)}
                                      disabled={Boolean(switchingCompanyId)}
                                      className={`text-left px-2.5 py-1.5 rounded-md text-xs flex items-center justify-between gap-1.5 transition cursor-pointer ${
                                        isBranchSelected
                                          ? 'bg-[#8BC34A] text-[#0F1F0E] border border-[#7CB342] font-bold shadow-2xs'
                                          : 'bg-white hover:bg-[#F1F8E9] text-[#1F2937] border border-[#CBD5E1] font-medium'
                                      }`}
                                    >
                                      <div className="flex items-center gap-1.5 min-w-0">
                                        <span
                                          className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-bold shrink-0 ${
                                            isBranchSelected
                                              ? 'bg-white/60 text-[#0F1F0E]'
                                              : 'bg-[#F1F8E9] text-[#2E7D32] border border-[#C5E1A5]'
                                          }`}
                                        >
                                          {b.code}
                                        </span>
                                        <span className="truncate">CN {b.name}</span>
                                      </div>
                                      {isSwitchingBranch ? (
                                        <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                                      ) : isBranchSelected ? (
                                        <Check className="w-3.5 h-3.5 shrink-0" />
                                      ) : null}
                                    </button>
                                  );
                                })}
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                    {filteredCompanies.length === 0 && (
                      <div className="p-4 text-center text-xs text-[#64748B]">
                        Không tìm thấy công ty hoặc chi nhánh phù hợp
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Notifications */}
          {(() => {
            if (
              user &&
              !user.isSystemAdmin &&
              (user.roleInCompany === 'MARKETING' || user.roleInCompany === 'MARKETING_MANAGER')
            ) {
              return null;
            }
            const isDirector = Boolean(
              user &&
                !user.isSystemAdmin &&
                (user.roleInCompany === 'DIRECTOR' || user.roleInCompany === 'SUPERVISORY_BOARD')
            );
            const contractExpiringCount = isDirector
              ? 0
              : (stats?.notifications?.contractExpiringCount ?? stats?.summary?.contractExpiringCount ?? 0);
            const dlExpiringCount =
              stats?.notifications?.dlExpiringCount ?? stats?.summary?.dlExpiringCount ?? 0;
            const lowStockUniformsCount =
              stats?.notifications?.lowStockUniformsCount ?? stats?.summary?.lowStockUniformsCount ?? 0;
            const lowStockItems: any[] = stats?.notifications?.lowStockItems ?? [];
            const transferNotifications: any[] = stats?.notifications?.transferNotifications ?? [];
            const pendingTransfersCount =
              transferNotifications.length ||
              (stats?.notifications?.pendingTransfersCount ?? stats?.summary?.pendingTransfersCount ?? 0);
            const noContractCount = isDirector
              ? 0
              : (stats?.notifications?.noContractCount ?? stats?.summary?.noContractCount ?? 0);
            const dueNotebookTasksCount =
              stats?.notifications?.dueNotebookTasksCount ?? stats?.summary?.dueNotebookTasksCount ?? 0;
            const dueNotebookTasks: any[] = stats?.notifications?.dueNotebookTasks ?? [];
            const pendingCandidates: any[] = isDirector
              ? []
              : (stats?.notifications?.pendingCandidates ?? []);
            const pendingCandidatesCount = isDirector
              ? 0
              : (stats?.notifications?.pendingCandidatesCount ??
                stats?.summary?.pendingCandidatesCount ??
                pendingCandidates.length);
            const userNotifications: any[] = isDirector
              ? []
              : (stats?.notifications?.userNotifications ?? []);
            const userNotificationsCount = userNotifications.length;
            const unreadUserNotifs = userNotifications.filter((n: any) => !n.isRead);
            const pendingDevicesCount = user?.isSystemAdmin ? pendingDevices.length : 0;

            const pendingDevicesSignature =
              pendingDevicesCount > 0
                ? `${pendingDevicesCount}:${pendingDevices.map((d: any) => d.id).join(',')}`
                : undefined;
            const pendingCandidatesSignature =
              pendingCandidates.length > 0
                ? `${pendingCandidatesCount}:${pendingCandidates
                    .map((c: any) => `${c.id}_${c.updatedAt || ''}`)
                    .join(',')}`
                : pendingCandidatesCount > 0
                ? String(pendingCandidatesCount)
                : undefined;
            const userNotifsSignature =
              unreadUserNotifs.length > 0
                ? `${unreadUserNotifs.length}:${unreadUserNotifs.map((n: any) => n.id).join(',')}`
                : undefined;
            const notebookSignature =
              dueNotebookTasks.length > 0
                ? `${dueNotebookTasksCount}:${dueNotebookTasks.map((t: any) => t.id).join(',')}`
                : undefined;
            const lowStockSignature =
              lowStockItems.length > 0
                ? `${lowStockUniformsCount}:${lowStockItems.map((i: any) => `${i.id}_${i.currentStock}`).join(',')}`
                : undefined;
            const transferSignature =
              transferNotifications.length > 0
                ? `${pendingTransfersCount}:${transferNotifications.map((t: any) => `${t.id}_${t.status}`).join(',')}`
                : undefined;

            const isPendingDeviceRead = isNotifItemRead('PENDING_DEVICES', pendingDevicesCount, pendingDevicesSignature);
            const isUserNotifsRead =
              unreadUserNotifs.length === 0 ||
              isNotifItemRead('USER_DB_NOTIFS', unreadUserNotifs.length, userNotifsSignature);
            const isPendingCandidatesRead = isNotifItemRead(
              'PENDING_CANDIDATES',
              pendingCandidatesCount,
              pendingCandidatesSignature
            );
            const isNotebookRead = isNotifItemRead('HR_NOTEBOOK_DUE', dueNotebookTasksCount, notebookSignature);
            const isContractRead = isNotifItemRead('CONTRACT_EXPIRING', contractExpiringCount);
            const isDlRead = isNotifItemRead('DL_EXPIRING', dlExpiringCount);
            const isLowStockRead = isNotifItemRead('LOW_STOCK_UNIFORMS', lowStockUniformsCount, lowStockSignature);
            const isTransferRead = isNotifItemRead('PENDING_TRANSFERS', pendingTransfersCount, transferSignature);
            const isNoContractRead = isNotifItemRead('NO_CONTRACT', noContractCount);

            const activeCategoryCount =
              (pendingDevicesCount > 0 ? 1 : 0) +
              (userNotificationsCount > 0 ? 1 : 0) +
              (pendingCandidatesCount > 0 ? 1 : 0) +
              (dueNotebookTasksCount > 0 ? 1 : 0) +
              (contractExpiringCount > 0 ? 1 : 0) +
              (dlExpiringCount > 0 ? 1 : 0) +
              (lowStockUniformsCount > 0 ? 1 : 0) +
              (pendingTransfersCount > 0 ? 1 : 0) +
              (noContractCount > 0 ? 1 : 0);

            const totalNotifCount = activeCategoryCount;

            const unreadNotifCount =
              (pendingDevicesCount > 0 && !isPendingDeviceRead ? 1 : 0) +
              (!isUserNotifsRead ? unreadUserNotifs.length : 0) +
              (pendingCandidatesCount > 0 && !isPendingCandidatesRead ? 1 : 0) +
              (dueNotebookTasksCount > 0 && !isNotebookRead ? 1 : 0) +
              (contractExpiringCount > 0 && !isContractRead ? 1 : 0) +
              (dlExpiringCount > 0 && !isDlRead ? 1 : 0) +
              (lowStockUniformsCount > 0 && !isLowStockRead ? 1 : 0) +
              (pendingTransfersCount > 0 && !isTransferRead ? 1 : 0) +
              (noContractCount > 0 && !isNoContractRead ? 1 : 0);

            const allMarkedRead = totalNotifCount > 0 && unreadNotifCount === 0;

            const markDbNotifsRead = async (ids?: string[], markAll = false, unread = false) => {
              try {
                await fetch('/api/notifications/read', {
                  method: 'PATCH',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ ids, markAll, unread }),
                });
                clearClientCache('/api/dashboard/stats');
                fetchNavbarStats(true);
              } catch {}
            };

            const handleToggleAllRead = (e: React.MouseEvent) => {
              e.preventDefault();
              e.stopPropagation();
              if (allMarkedRead) {
                updateReadNotifMap({});
                if (userNotificationsCount > 0) {
                  markDbNotifsRead(
                    userNotifications.map((n: any) => n.id),
                    false,
                    true
                  );
                }
              } else {
                const next: Record<string, number | string> = {};
                if (pendingDevicesCount > 0) next.PENDING_DEVICES = pendingDevicesSignature || pendingDevicesCount;
                if (unreadUserNotifs.length > 0)
                  next.USER_DB_NOTIFS = userNotifsSignature || unreadUserNotifs.length;
                if (pendingCandidatesCount > 0)
                  next.PENDING_CANDIDATES = pendingCandidatesSignature || pendingCandidatesCount;
                if (dueNotebookTasksCount > 0) next.HR_NOTEBOOK_DUE = notebookSignature || dueNotebookTasksCount;
                if (contractExpiringCount > 0) next.CONTRACT_EXPIRING = contractExpiringCount;
                if (dlExpiringCount > 0) next.DL_EXPIRING = dlExpiringCount;
                if (lowStockUniformsCount > 0) next.LOW_STOCK_UNIFORMS = lowStockSignature || lowStockUniformsCount;
                if (pendingTransfersCount > 0) next.PENDING_TRANSFERS = transferSignature || pendingTransfersCount;
                if (noContractCount > 0) next.NO_CONTRACT = noContractCount;
                updateReadNotifMap(next);
                if (unreadUserNotifs.length > 0) {
                  markDbNotifsRead(undefined, true, false);
                }
              }
            };

            const handleQuickCompleteTask = async (e: React.MouseEvent, taskId: string) => {
              e.preventDefault();
              e.stopPropagation();
              try {
                const res = await fetch('/api/hr-notebook', {
                  method: 'PATCH',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ id: taskId, isCompleted: true }),
                });
                if (res.ok) {
                  clearClientCache();
                  fetchNavbarStats(true);
                  if (typeof window !== 'undefined') {
                    window.dispatchEvent(new Event('hrms:refresh-notebook'));
                  }
                }
              } catch {}
            };

            const handleQuickAcceptTransfer = async (e: React.MouseEvent, transferId: string) => {
              e.preventDefault();
              e.stopPropagation();
              try {
                const res = await fetch(`/api/item-transfers/${transferId}`, {
                  method: 'PUT',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ action: 'ACCEPT' }),
                });
                if (res.ok) {
                  clearClientCache();
                  fetchNavbarStats(true);
                  if (typeof window !== 'undefined') {
                    window.dispatchEvent(new Event('hrms:refresh-transfers'));
                  }
                }
              } catch {}
            };

            return (
              <div className="relative" ref={notifRef}>
                <button
                  type="button"
                  onClick={() => {
                    const nextOpen = !isNotifOpen;
                    setIsNotifOpen(nextOpen);
                    if (nextOpen) fetchNavbarStats(true);
                  }}
                  className="h-9 w-9 flex items-center justify-center text-[#475569] hover:text-[#0F172A] rounded-md border border-[#CBD5E1] bg-white hover:bg-[#F1F5F9] relative transition cursor-pointer"
                  title="Thông báo & Nhắc việc hệ thống"
                >
                  <Bell className="w-4 h-4" />
                  {unreadNotifCount > 0 && (
                    <span className="absolute -top-1.5 -right-1.5 flex min-w-[18px] h-[18px] px-1 items-center justify-center rounded-full bg-[#DC2626] text-[10px] font-mono font-bold text-white shadow-xs ring-2 ring-white leading-none">
                      {unreadNotifCount > 99 ? '99+' : unreadNotifCount}
                    </span>
                  )}
                </button>

                {isNotifOpen && (
                  <div className="absolute right-0 mt-2 w-[calc(100vw-24px)] max-w-sm sm:max-w-none sm:w-[430px] rounded-xl bg-white shadow-2xl border border-[#E2E8F0] z-50 overflow-hidden animate-in fade-in duration-150">
                    <div className="h-[3px] w-full bg-[#8BC34A]" />
                    <div className="p-3.5 bg-[#F8FAFC] border-b border-[#E2E8F0] flex justify-between items-center gap-2">
                      <div className="flex items-center gap-2">
                        <Bell className="w-4 h-4 text-[#2E7D32] shrink-0" />
                        <span className="font-bold text-sm text-[#0F172A]">Thông báo & Nhắc việc</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="text-[11px] font-mono bg-[#F1F8E9] text-[#2E7D32] border border-[#C5E1A5] px-2 py-0.5 rounded-md font-bold whitespace-nowrap">
                          {unreadNotifCount > 0
                            ? `${unreadNotifCount} chưa đọc`
                            : `${activeCategoryCount} mục (Đã đọc)`}
                        </span>
                        {totalNotifCount > 0 && (
                          <button
                            type="button"
                            onClick={handleToggleAllRead}
                            className="text-[11px] font-semibold text-[#2E7D32] hover:underline cursor-pointer whitespace-nowrap"
                          >
                            {allMarkedRead ? 'Đánh dấu chưa đọc' : 'Đọc tất cả'}
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="max-h-96 overflow-y-auto divide-y divide-[#F1F5F9] text-xs">
                      {pendingDevicesCount > 0 && (
                        <Link
                          href="/users"
                          onClick={() => {
                            markNotifItemRead('PENDING_DEVICES', pendingDevicesCount, pendingDevicesSignature);
                            setIsNotifOpen(false);
                          }}
                          className={`p-3.5 flex items-start gap-3 transition block ${
                            isPendingDeviceRead
                              ? 'bg-[#F8FAFC] opacity-75 hover:opacity-100'
                              : 'bg-amber-50/70 hover:bg-amber-100/70'
                          }`}
                        >
                          <div className="w-8 h-8 rounded-lg bg-amber-100 text-amber-800 border border-amber-300 flex items-center justify-center shrink-0 mt-0.5">
                            <MonitorSmartphone className="w-4 h-4" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-2">
                              <span className={`text-[#0F172A] ${isPendingDeviceRead ? 'font-semibold' : 'font-bold'}`}>
                                Thiết bị đăng nhập mới chờ duyệt
                              </span>
                              <span className="shrink-0 inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-bold bg-amber-100 text-amber-900 border border-amber-300">
                                {pendingDevicesCount} chờ duyệt
                              </span>
                            </div>
                            <p className="text-[#475569] mt-0.5 leading-relaxed">
                              Có <strong className="text-amber-800">{pendingDevicesCount}</strong> thiết bị nhân sự đang chờ Quản trị viên phê duyệt:
                            </p>
                            <div className="mt-1.5 space-y-1">
                              {pendingDevices.slice(0, 4).map((d: any) => (
                                <div
                                  key={d.id}
                                  className="flex items-center justify-between gap-2 px-2 py-1 rounded bg-white border border-amber-200 text-[11px]"
                                >
                                  <span className="font-bold text-[#0F172A] truncate">
                                    {d.fullName} ({d.username})
                                  </span>
                                  <span className="font-mono font-bold text-amber-800 shrink-0">
                                    {d.verifyCode}
                                  </span>
                                </div>
                              ))}
                            </div>
                          </div>
                        </Link>
                      )}

                      {userNotificationsCount > 0 && (
                        <div
                          className={`p-3.5 flex items-start gap-3 transition ${
                            isUserNotifsRead ? 'bg-[#F8FAFC] opacity-80' : 'bg-[#F1F8E9]/80'
                          }`}
                        >
                          <div className="w-8 h-8 rounded-lg bg-[#2E7D32] text-white border border-[#1B5E20] flex items-center justify-center shrink-0 mt-0.5">
                            <RefreshCw className="w-4 h-4" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-2">
                              <span
                                className={`text-[#0F172A] ${
                                  isUserNotifsRead ? 'font-semibold' : 'font-bold'
                                }`}
                              >
                                Cập nhật thông tin ứng cử viên
                              </span>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.preventDefault();
                                  e.stopPropagation();
                                  if (isUserNotifsRead) {
                                    const next = { ...readNotifMap };
                                    delete next.USER_DB_NOTIFS;
                                    updateReadNotifMap(next);
                                    markDbNotifsRead(
                                      userNotifications.map((n: any) => n.id),
                                      false,
                                      true
                                    );
                                  } else {
                                    markNotifItemRead(
                                      'USER_DB_NOTIFS',
                                      unreadUserNotifs.length,
                                      userNotifsSignature
                                    );
                                    markDbNotifsRead(
                                      unreadUserNotifs.map((n: any) => n.id),
                                      false,
                                      false
                                    );
                                  }
                                }}
                                className={`shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold border transition cursor-pointer ${
                                  isUserNotifsRead
                                    ? 'bg-[#F1F5F9] text-[#64748B] border-[#E2E8F0]'
                                    : 'bg-white text-[#2E7D32] border-[#8BC34A]'
                                }`}
                              >
                                <span
                                  className={`w-1.5 h-1.5 rounded-full ${
                                    isUserNotifsRead ? 'bg-[#64748B]' : 'bg-[#DC2626]'
                                  }`}
                                />
                                {isUserNotifsRead
                                  ? 'Đã đọc'
                                  : `${unreadUserNotifs.length} cập nhật mới`}
                              </button>
                            </div>

                            <div className="mt-2 space-y-1.5">
                              {userNotifications.slice(0, 6).map((n: any) => (
                                <Link
                                  key={n.id}
                                  href={n.link || '/candidates'}
                                  onClick={() => {
                                    if (!n.isRead) {
                                      markDbNotifsRead([n.id], false, false);
                                    }
                                    setIsNotifOpen(false);
                                    if (typeof window !== 'undefined') {
                                      setTimeout(() => {
                                        window.dispatchEvent(new Event('hrms:apply-candidate-query'));
                                      }, 50);
                                    }
                                  }}
                                  className={`block px-2.5 py-2 rounded-md border text-[11px] transition ${
                                    n.isRead
                                      ? 'bg-white/70 border-[#E2E8F0] text-[#475569] hover:bg-white'
                                      : 'bg-white border-[#8BC34A] text-[#0F172A] shadow-2xs hover:bg-[#F1F8E9]/40'
                                  }`}
                                >
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="font-bold text-[#0F172A] truncate">
                                      {n.title}
                                    </span>
                                    {!n.isRead && (
                                      <span className="shrink-0 w-2 h-2 rounded-full bg-[#DC2626]" />
                                    )}
                                  </div>
                                  <div className="mt-0.5 text-[11px] text-[#334155] leading-snug break-words">
                                    {n.message}
                                  </div>
                                  {n.createdAt && (
                                    <div className="mt-1 text-[10px] font-mono text-[#64748B]">
                                      {formatVNDateTime(n.createdAt)}
                                    </div>
                                  )}
                                </Link>
                              ))}
                            </div>
                          </div>
                        </div>
                      )}

                      {pendingCandidatesCount > 0 && (
                        <Link
                          href="/candidates?status=CANDIDATE_PENDING"
                          onClick={() => {
                            markNotifItemRead(
                              'PENDING_CANDIDATES',
                              pendingCandidatesCount,
                              pendingCandidatesSignature
                            );
                            setIsNotifOpen(false);
                          }}
                          className={`p-3.5 flex items-start gap-3 transition block ${
                            isPendingCandidatesRead
                              ? 'bg-[#F8FAFC] opacity-75 hover:opacity-100'
                              : 'bg-[#F1F8E9]/70 hover:bg-[#F1F8E9]'
                          }`}
                        >
                          <div className="w-8 h-8 rounded-lg bg-[#8BC34A] text-[#0F1F0E] border border-[#7CB342] flex items-center justify-center shrink-0 mt-0.5">
                            <UserPlus className="w-4 h-4" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-2">
                              <span
                                className={`text-[#0F172A] ${
                                  isPendingCandidatesRead ? 'font-semibold' : 'font-bold'
                                }`}
                              >
                                Ứng cử viên mới chờ liên hệ
                              </span>
                              <button
                                type="button"
                                onClick={(e) =>
                                  toggleNotifItemRead(
                                    e,
                                    'PENDING_CANDIDATES',
                                    pendingCandidatesCount,
                                    pendingCandidatesSignature
                                  )
                                }
                                className={`shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold border transition cursor-pointer ${
                                  isPendingCandidatesRead
                                    ? 'bg-[#F1F5F9] text-[#64748B] border-[#E2E8F0]'
                                    : 'bg-white text-[#2E7D32] border-[#8BC34A]'
                                }`}
                              >
                                <span
                                  className={`w-1.5 h-1.5 rounded-full ${
                                    isPendingCandidatesRead ? 'bg-[#64748B]' : 'bg-[#2E7D32]'
                                  }`}
                                />
                                {isPendingCandidatesRead ? 'Đã đọc' : `${pendingCandidatesCount} mới`}
                              </button>
                            </div>
                            <div className="text-[#475569] mt-0.5 leading-relaxed">
                              Có <strong className="text-[#2E7D32] font-mono">{pendingCandidatesCount}</strong> ứng cử viên từ Marketing chuyển về đơn vị đang ở trạng thái <strong>Chưa nộp hồ sơ</strong>:
                            </div>
                            {pendingCandidates.length > 0 && (
                              <div className="mt-2 space-y-1.5">
                                {pendingCandidates.slice(0, 4).map((c: any) => (
                                  <div
                                    key={c.id}
                                    className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-md bg-white border border-[#C5E1A5] text-[11px]"
                                  >
                                    <div className="min-w-0 flex-1">
                                      <div className="font-bold text-[#0F172A] truncate">
                                        {c.fullName}{' '}
                                        <span className="font-mono font-semibold text-[#475569]">
                                          ({c.phone})
                                        </span>
                                      </div>
                                      {(c.source || c.marketingNotes) && (
                                        <div className="text-[10px] text-[#64748B] truncate">
                                          {[c.source ? `Nguồn: ${c.source}` : '', c.marketingNotes]
                                            .filter(Boolean)
                                            .join(' · ')}
                                        </div>
                                      )}
                                    </div>
                                    {c.branchName && (
                                      <span className="shrink-0 px-1.5 py-0.5 rounded bg-[#F1F8E9] text-[#2E7D32] border border-[#C5E1A5] font-bold text-[10px]">
                                        {c.branchName}
                                      </span>
                                    )}
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        </Link>
                      )}

                      {dueNotebookTasksCount > 0 && (
                        <Link
                          href="/hr-notebook"
                          onClick={() => {
                            markNotifItemRead('HR_NOTEBOOK_DUE', dueNotebookTasksCount, notebookSignature);
                            setIsNotifOpen(false);
                          }}
                          className={`p-3.5 flex items-start gap-3 transition block ${
                            isNotebookRead
                              ? 'bg-[#F8FAFC] opacity-75 hover:opacity-100'
                              : 'bg-white hover:bg-[#F1F8E9]/60'
                          }`}
                        >
                          <div className="w-8 h-8 rounded-lg bg-[#F1F8E9] text-[#2E7D32] border border-[#C5E1A5] flex items-center justify-center shrink-0 mt-0.5">
                            <BookOpen className="w-4 h-4" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-2">
                              <span className={`text-[#0F172A] ${isNotebookRead ? 'font-semibold' : 'font-bold'}`}>
                                Sổ tay nhân sự — Công việc đến hạn
                              </span>
                              <button
                                type="button"
                                onClick={(e) =>
                                  toggleNotifItemRead(e, 'HR_NOTEBOOK_DUE', dueNotebookTasksCount, notebookSignature)
                                }
                                className={`shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold border transition cursor-pointer ${
                                  isNotebookRead
                                    ? 'bg-[#F1F5F9] text-[#64748B] border-[#E2E8F0]'
                                    : 'bg-[#F1F8E9] text-[#2E7D32] border-[#C5E1A5]'
                                }`}
                              >
                                <span
                                  className={`w-1.5 h-1.5 rounded-full ${
                                    isNotebookRead ? 'bg-[#64748B]' : 'bg-[#2E7D32]'
                                  }`}
                                />
                                {isNotebookRead ? 'Đã đọc' : 'Chưa đọc'}
                              </button>
                            </div>
                            <div className="text-[#475569] mt-0.5 leading-relaxed">
                              Có <strong className="text-[#2E7D32] font-mono">{dueNotebookTasksCount}</strong> công việc đã đến hạn cần thực hiện.
                            </div>
                            {dueNotebookTasks.length > 0 && (
                              <div className="mt-2 space-y-1.5">
                                {dueNotebookTasks.map((t) => (
                                  <div
                                    key={t.id}
                                    className="flex items-center justify-between gap-2 p-2 rounded-md bg-[#F1F8E9] border border-[#C5E1A5] text-[11px]"
                                  >
                                    <div className="min-w-0 flex-1">
                                      <div className="font-bold text-[#0F172A] truncate">{t.title}</div>
                                      <div className="text-[10px] text-[#64748B] font-mono">
                                        Hạn: {t.dueDateFormatted}
                                      </div>
                                    </div>
                                    {!isDirector && (
                                      <button
                                        type="button"
                                        onClick={(e) => handleQuickCompleteTask(e, t.id)}
                                        className="shrink-0 inline-flex items-center gap-1 px-2 py-1 rounded-md bg-[#8BC34A] hover:bg-[#7CB342] text-[#0F1F0E] border border-[#7CB342] font-bold text-[10px] transition cursor-pointer"
                                      >
                                        <Check className="w-3 h-3" />
                                        Đã làm
                                      </button>
                                    )}
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        </Link>
                      )}

                      {contractExpiringCount > 0 && (
                        <Link
                          href="/?sheet=CONTRACT_EXPIRING"
                          onClick={() => {
                            markNotifItemRead('CONTRACT_EXPIRING', contractExpiringCount);
                            setIsNotifOpen(false);
                            if (typeof window !== 'undefined') {
                              window.dispatchEvent(
                                new CustomEvent('hrms:select-dashboard-sheet', { detail: 'CONTRACT_EXPIRING' })
                              );
                            }
                          }}
                          className={`p-3.5 flex items-start gap-3 transition block ${
                            isContractRead
                              ? 'bg-[#F8FAFC] opacity-75 hover:opacity-100'
                              : 'bg-white hover:bg-[#FEE2E2]/40'
                          }`}
                        >
                          <div className="w-8 h-8 rounded-lg bg-[#FEE2E2] text-[#DC2626] border border-[#FECACA] flex items-center justify-center shrink-0 mt-0.5">
                            <FileText className="w-4 h-4" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-2">
                              <span className={`text-[#0F172A] ${isContractRead ? 'font-semibold' : 'font-bold'}`}>
                                Hợp đồng hết hạn trong tháng
                              </span>
                              <button
                                type="button"
                                onClick={(e) =>
                                  toggleNotifItemRead(e, 'CONTRACT_EXPIRING', contractExpiringCount)
                                }
                                className={`shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold border transition cursor-pointer ${
                                  isContractRead
                                    ? 'bg-[#F1F5F9] text-[#64748B] border-[#E2E8F0]'
                                    : 'bg-[#FEE2E2] text-[#B91C1C] border-[#FECACA]'
                                }`}
                              >
                                <span
                                  className={`w-1.5 h-1.5 rounded-full ${
                                    isContractRead ? 'bg-[#64748B]' : 'bg-[#DC2626]'
                                  }`}
                                />
                                {isContractRead ? 'Đã đọc' : 'Chưa đọc'}
                              </button>
                            </div>
                            <div className="text-[#475569] mt-0.5 leading-relaxed">
                              Có <strong className="text-[#DC2626] font-mono">{contractExpiringCount}</strong> hợp đồng sắp hoặc đã đến hạn trong tháng.
                            </div>
                          </div>
                        </Link>
                      )}

                      {dlExpiringCount > 0 && (
                        <Link
                          href="/?sheet=DL_EXPIRING"
                          onClick={() => {
                            markNotifItemRead('DL_EXPIRING', dlExpiringCount);
                            setIsNotifOpen(false);
                            if (typeof window !== 'undefined') {
                              window.dispatchEvent(
                                new CustomEvent('hrms:select-dashboard-sheet', { detail: 'DL_EXPIRING' })
                              );
                            }
                          }}
                          className={`p-3.5 flex items-start gap-3 transition block ${
                            isDlRead
                              ? 'bg-[#F8FAFC] opacity-75 hover:opacity-100'
                              : 'bg-white hover:bg-[#FEE2E2]/40'
                          }`}
                        >
                          <div className="w-8 h-8 rounded-lg bg-[#FEE2E2] text-[#DC2626] border border-[#FECACA] flex items-center justify-center shrink-0 mt-0.5">
                            <CreditCard className="w-4 h-4" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-2">
                              <span className={`text-[#0F172A] ${isDlRead ? 'font-semibold' : 'font-bold'}`}>
                                Giấy phép lái xe (GPLX) sắp hết hạn
                              </span>
                              <button
                                type="button"
                                onClick={(e) => toggleNotifItemRead(e, 'DL_EXPIRING', dlExpiringCount)}
                                className={`shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold border transition cursor-pointer ${
                                  isDlRead
                                    ? 'bg-[#F1F5F9] text-[#64748B] border-[#E2E8F0]'
                                    : 'bg-[#FEE2E2] text-[#B91C1C] border-[#FECACA]'
                                }`}
                              >
                                <span
                                  className={`w-1.5 h-1.5 rounded-full ${
                                    isDlRead ? 'bg-[#64748B]' : 'bg-[#DC2626]'
                                  }`}
                                />
                                {isDlRead ? 'Đã đọc' : 'Chưa đọc'}
                              </button>
                            </div>
                            <div className="text-[#475569] mt-0.5 leading-relaxed">
                              Có <strong className="text-[#B91C1C] font-mono">{dlExpiringCount}</strong> lái xe có GPLX đến hạn đổi trong tháng này.
                            </div>
                          </div>
                        </Link>
                      )}

                      {lowStockUniformsCount > 0 && (
                        <Link
                          href="/uniforms?tab=LOW_STOCK"
                          onClick={() => {
                            markNotifItemRead('LOW_STOCK_UNIFORMS', lowStockUniformsCount, lowStockSignature);
                            setIsNotifOpen(false);
                          }}
                          className={`p-3.5 flex items-start gap-3 transition block ${
                            isLowStockRead
                              ? 'bg-[#F8FAFC] opacity-75 hover:opacity-100'
                              : 'bg-white hover:bg-[#FEE2E2]/40'
                          }`}
                        >
                          <div className="w-8 h-8 rounded-lg bg-[#FEE2E2] text-[#DC2626] border border-[#FECACA] flex items-center justify-center shrink-0 mt-0.5">
                            <Shirt className="w-4 h-4" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-2">
                              <span className={`text-[#0F172A] ${isLowStockRead ? 'font-semibold' : 'font-bold'}`}>
                                Cảnh báo tồn kho đồng phục thấp
                              </span>
                              <button
                                type="button"
                                onClick={(e) =>
                                  toggleNotifItemRead(e, 'LOW_STOCK_UNIFORMS', lowStockUniformsCount, lowStockSignature)
                                }
                                className={`shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold border transition cursor-pointer ${
                                  isLowStockRead
                                    ? 'bg-[#F1F5F9] text-[#64748B] border-[#E2E8F0]'
                                    : 'bg-[#FEE2E2] text-[#B91C1C] border-[#FECACA]'
                                }`}
                              >
                                <span
                                  className={`w-1.5 h-1.5 rounded-full ${
                                    isLowStockRead ? 'bg-[#64748B]' : 'bg-[#DC2626]'
                                  }`}
                                />
                                {isLowStockRead ? 'Đã đọc' : 'Chưa đọc'}
                              </button>
                            </div>
                            <div className="text-[#475569] mt-0.5 leading-relaxed">
                              Có <strong className="text-[#B91C1C] font-mono">{lowStockUniformsCount}</strong> cỡ đồng phục dưới định mức tồn tối thiểu.
                            </div>
                            {lowStockItems.length > 0 && (
                              <div className="mt-1.5 flex flex-wrap gap-1">
                                {lowStockItems.map((it) => (
                                  <span
                                    key={it.id}
                                    className="inline-flex items-center px-2 py-0.5 rounded-md bg-[#FEE2E2] border border-[#FECACA] text-[10px] font-mono font-bold text-[#B91C1C]"
                                  >
                                    {it.itemName} (Size {it.size}: {it.currentStock}/{it.minStock})
                                  </span>
                                ))}
                              </div>
                            )}
                          </div>
                        </Link>
                      )}

                      {pendingTransfersCount > 0 && (
                        <Link
                          href={
                            transferNotifications[0]
                              ? `/uniforms?tab=TRANSFERS&branchId=${encodeURIComponent(
                                  transferNotifications[0].direction === 'INCOMING'
                                    ? transferNotifications[0].toBranchId
                                    : transferNotifications[0].fromBranchId
                                )}`
                              : '/uniforms?tab=TRANSFERS'
                          }
                          onClick={() => {
                            markNotifItemRead('PENDING_TRANSFERS', pendingTransfersCount, transferSignature);
                            setIsNotifOpen(false);
                          }}
                          className={`p-3.5 flex items-start gap-3 transition block ${
                            isTransferRead
                              ? 'bg-[#F8FAFC] opacity-75 hover:opacity-100'
                              : 'bg-white hover:bg-[#F8FAFC]/40'
                          }`}
                        >
                          <div className="w-8 h-8 rounded-lg bg-[#F8FAFC] text-[#2E7D32] border border-[#CBD5E1] flex items-center justify-center shrink-0 mt-0.5">
                            <ArrowLeftRight className="w-4 h-4" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-2">
                              <span className={`text-[#0F172A] ${isTransferRead ? 'font-semibold' : 'font-bold'}`}>
                                Thông báo điều chuyển đồng phục
                              </span>
                              <button
                                type="button"
                                onClick={(e) =>
                                  toggleNotifItemRead(e, 'PENDING_TRANSFERS', pendingTransfersCount, transferSignature)
                                }
                                className={`shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold border transition cursor-pointer ${
                                  isTransferRead
                                    ? 'bg-[#F1F5F9] text-[#64748B] border-[#E2E8F0]'
                                    : 'bg-[#F8FAFC] text-[#1F2937] border-[#CBD5E1]'
                                }`}
                              >
                                <span
                                  className={`w-1.5 h-1.5 rounded-full ${
                                    isTransferRead ? 'bg-[#64748B]' : 'bg-[#2E7D32]'
                                  }`}
                                />
                                {isTransferRead ? 'Đã đọc' : 'Chưa đọc'}
                              </button>
                            </div>
                            <div className="text-[#475569] mt-0.5 leading-relaxed">
                              Có <strong className="text-[#1F2937] font-mono">{pendingTransfersCount}</strong> phiếu điều chuyển đồng phục giữa các chi nhánh.
                            </div>
                            {transferNotifications.length > 0 && (
                              <div className="mt-2 space-y-1.5">
                                {transferNotifications.map((t) => {
                                  const isIncoming = t.direction === 'INCOMING';
                                  const isPending = t.status === 'PENDING';
                                  return (
                                    <div
                                      key={t.id}
                                      className="p-2 rounded-md border border-[#CBD5E1] bg-[#F8FAFC]/50 text-[11px] flex items-center justify-between gap-2"
                                    >
                                      <div className="min-w-0 flex-1">
                                        <div className="font-bold text-[#0F172A] truncate">
                                          CN {t.fromBranchName} → CN {t.toBranchName}
                                        </div>
                                        <div className="text-[#1F2937] font-semibold truncate">
                                          {t.itemName} <span className="font-mono font-bold text-[#1F2937]">(SL: {t.quantity})</span>
                                        </div>
                                      </div>
                                      {isIncoming && isPending && !isDirector && (
                                        <button
                                          type="button"
                                          onClick={(e) => handleQuickAcceptTransfer(e, t.id)}
                                          className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#2E7D32] hover:bg-[#1F2937] text-white font-bold text-[10px] transition cursor-pointer"
                                        >
                                          <Check className="w-3 h-3" />
                                          Nhận kho
                                        </button>
                                      )}
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        </Link>
                      )}

                      {noContractCount > 0 && (
                        <Link
                          href="/contracts"
                          onClick={() => {
                            markNotifItemRead('NO_CONTRACT', noContractCount);
                            setIsNotifOpen(false);
                          }}
                          className={`p-3.5 flex items-start gap-3 transition block ${
                            isNoContractRead
                              ? 'bg-[#F8FAFC] opacity-75 hover:opacity-100'
                              : 'bg-white hover:bg-[#F1F8E9]/40'
                          }`}
                        >
                          <div className="w-8 h-8 rounded-lg bg-[#F1F8E9] text-[#2E7D32] border border-[#C5E1A5] flex items-center justify-center shrink-0 mt-0.5">
                            <UserPlus className="w-4 h-4" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-2">
                              <span className={`text-[#0F172A] ${isNoContractRead ? 'font-semibold' : 'font-bold'}`}>
                                Nhân sự chưa lập Hợp đồng
                              </span>
                              <button
                                type="button"
                                onClick={(e) => toggleNotifItemRead(e, 'NO_CONTRACT', noContractCount)}
                                className={`shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold border transition cursor-pointer ${
                                  isNoContractRead
                                    ? 'bg-[#F1F5F9] text-[#64748B] border-[#E2E8F0]'
                                    : 'bg-[#F1F8E9] text-[#2E7D32] border-[#C5E1A5]'
                                }`}
                              >
                                <span
                                  className={`w-1.5 h-1.5 rounded-full ${
                                    isNoContractRead ? 'bg-[#64748B]' : 'bg-[#2E7D32]'
                                  }`}
                                />
                                {isNoContractRead ? 'Đã đọc' : 'Chưa đọc'}
                              </button>
                            </div>
                            <div className="text-[#475569] mt-0.5 leading-relaxed">
                              Hiện có <strong className="text-[#2E7D32] font-mono">{noContractCount}</strong> nhân viên đang ở trạng thái Chưa có hợp đồng.
                            </div>
                          </div>
                        </Link>
                      )}

                      {totalNotifCount === 0 && (
                        <div className="p-6 text-center text-[#64748B]">
                          <Check className="w-6 h-6 text-[#2E7D32] mx-auto mb-1" />
                          <p>Không có cảnh báo hoặc công việc nào tồn đọng.</p>
                        </div>
                      )}
                    </div>

                    <div className="p-2.5 bg-[#F8FAFC] border-t border-[#E2E8F0] text-center">
                      <Link
                        href="/"
                        onClick={() => setIsNotifOpen(false)}
                        className="text-xs font-semibold text-[#2E7D32] hover:underline"
                      >
                        Xem chi tiết tại Trang tổng quan →
                      </Link>
                    </div>
                  </div>
                )}
              </div>
            );
          })()}

          {/* Admin Account Switcher (Chuyển TK) */}
          {canUseAccountSwitcher && (
            <div className="relative" ref={accountSwitchRef}>
              <button
                type="button"
                onClick={toggleAccountSwitchDropdown}
                title={
                  user?.impersonatorAdmin
                    ? `Đang xem dưới tài khoản @${user.email} (Bấm để chuyển tài khoản hoặc quay về Admin)`
                    : 'Chuyển đổi nhanh sang tài khoản User khác'
                }
                className={`h-9 px-2.5 sm:px-3 rounded-lg border text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer shadow-2xs ${
                  user?.impersonatorAdmin
                    ? 'border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900'
                    : 'border-[#C5E1A5] bg-[#F1F8E9] hover:bg-[#DCEDC8] text-[#2E7D32]'
                }`}
              >
                <ArrowLeftRight
                  className={`w-3.5 h-3.5 shrink-0 ${
                    user?.impersonatorAdmin ? 'text-amber-700' : 'text-[#2E7D32]'
                  }`}
                />
                <span className="hidden sm:inline whitespace-nowrap">Chuyển TK</span>
                <ChevronDown className="w-3.5 h-3.5 shrink-0 opacity-80" />
              </button>

              {isAccountSwitchOpen && (
                <div className="fixed sm:absolute inset-x-2 sm:inset-x-auto sm:right-0 top-16 sm:top-auto sm:mt-2 sm:w-[430px] bg-white rounded-2xl shadow-2xl border border-[#E2E8F0] overflow-hidden z-50">
                  <div className="h-1 w-full bg-[#7CB342]" />

                  <div className="px-4 pt-3.5 pb-2.5 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <ArrowLeftRight className="w-4 h-4 text-[#2E7D32] shrink-0" />
                      <span className="text-sm font-extrabold text-[#0F172A]">
                        Chuyển đổi tài khoản User
                      </span>
                    </div>
                    <span className="px-2.5 py-0.5 rounded-lg bg-[#F1F8E9] text-[#2E7D32] border border-[#C5E1A5] text-xs font-bold whitespace-nowrap">
                      {switchableAccounts.length} tài khoản
                    </span>
                  </div>

                  {user?.impersonatorAdmin && (
                    <div className="mx-4 mb-2.5 px-3 py-2 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-between gap-2 text-xs">
                      <div className="text-amber-900 truncate">
                        Đang xem: <strong className="font-mono">@{user.email}</strong>
                      </div>
                      <button
                        type="button"
                        disabled={Boolean(switchingUserId)}
                        onClick={() => handleSwitchUserAccount(user.impersonatorAdmin.id)}
                        className="shrink-0 px-2.5 py-1 rounded-lg bg-[#2E7D32] hover:bg-[#1B5E20] text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                      >
                        <ArrowLeftRight className="w-3 h-3" />
                        <span>Về Admin ({user.impersonatorAdmin.email || 'admin'})</span>
                      </button>
                    </div>
                  )}

                  <div className="px-4 pb-3 border-b border-[#F1F5F9]">
                    <div className="relative">
                      <Search className="w-3.5 h-3.5 text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        autoFocus
                        value={accountSwitchSearch}
                        onChange={(e) => setAccountSwitchSearch(e.target.value)}
                        placeholder="Tìm họ tên, username, chức danh, mã công ty..."
                        className="w-full h-9 pl-8 pr-3 rounded-xl border border-[#CBD5E1] bg-white text-xs text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:ring-2 focus:ring-[#8BC34A] focus:border-[#8BC34A]"
                      />
                    </div>
                  </div>

                  <div className="max-h-[410px] overflow-y-auto p-3 space-y-2">
                    {loadingSwitchAccounts && switchableAccounts.length === 0 ? (
                      <div className="py-8 text-center text-xs text-[#64748B] flex items-center justify-center gap-2">
                        <Loader2 className="w-4 h-4 animate-spin text-[#2E7D32]" />
                        <span>Đang tải danh sách tài khoản...</span>
                      </div>
                    ) : filteredSwitchAccounts.length === 0 ? (
                      <div className="py-8 text-center text-xs text-[#64748B]">
                        Không tìm thấy tài khoản phù hợp
                      </div>
                    ) : (
                      filteredSwitchAccounts.map((acc) => {
                        const isCurrent = acc.id === user?.id || Boolean(acc.isCurrent);
                        const isBusy = switchingUserId === acc.id;

                        const badgeClass =
                          acc.roleCode === 'SYSTEM_ADMIN'
                            ? 'bg-[#0F172A] text-white border-[#0F172A]'
                            : acc.roleCode === 'SUPERVISORY_BOARD'
                            ? 'bg-[#7CB342] text-white border-[#689F38]'
                            : acc.roleCode === 'DIRECTOR'
                            ? 'bg-[#F1F8E9] text-[#2E7D32] border-[#C5E1A5]'
                            : acc.roleCode === 'MARKETING_MANAGER'
                            ? 'bg-[#F1F8E9] text-[#1B5E20] border-[#8BC34A]'
                            : acc.roleCode === 'MARKETING'
                            ? 'bg-amber-50 text-amber-800 border-amber-200'
                            : 'bg-[#F1F5F9] text-[#334155] border-[#CBD5E1]';

                        return (
                          <div
                            key={acc.id}
                            className={`rounded-xl border px-3.5 py-2.5 flex items-center justify-between gap-3 transition ${
                              isCurrent
                                ? 'border-[#8BC34A] bg-[#F1F8E9]'
                                : 'border-[#E2E8F0] bg-white hover:border-[#C5E1A5] hover:bg-[#F8FAFC]'
                            }`}
                          >
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="text-xs font-bold text-[#0F172A] truncate">
                                  {acc.fullName}
                                </span>
                                <span className="text-xs font-mono text-[#64748B]">
                                  @{acc.username}
                                </span>
                                <span
                                  className={`px-2 py-0.5 rounded-md border text-[10px] font-bold leading-tight ${badgeClass}`}
                                >
                                  {acc.roleBadge}
                                </span>
                              </div>
                              <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px]">
                                <span className="text-[#64748B] font-medium">
                                  {acc.roleSubtitle}
                                </span>
                                <span className="text-[#CBD5E1]">•</span>
                                <span className="font-mono font-bold text-[#2E7D32]">
                                  {acc.scopeTag}
                                </span>
                              </div>
                            </div>

                            {isCurrent ? (
                              <span className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#2E7D32] text-white text-[11px] font-bold">
                                <Check className="w-3 h-3" />
                                <span>Đang dùng</span>
                              </span>
                            ) : (
                              <button
                                type="button"
                                disabled={Boolean(switchingUserId)}
                                onClick={() => handleSwitchUserAccount(acc.id)}
                                className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#CBD5E1] bg-white hover:bg-[#F1F8E9] hover:border-[#8BC34A] text-[#0F172A] hover:text-[#1B5E20] text-xs font-bold transition cursor-pointer disabled:opacity-50"
                              >
                                {isBusy ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin text-[#2E7D32]" />
                                ) : (
                                  <ArrowLeftRight className="w-3.5 h-3.5 text-[#2E7D32]" />
                                )}
                                <span>Vào</span>
                              </button>
                            )}
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* User Profile */}
          {user ? (
            <div className="flex items-center gap-2 pl-2.5 border-l border-[#E2E8F0]">
              {!user.isSystemAdmin &&
              (user.roleInCompany === 'DIRECTOR' || user.roleInCompany === 'SUPERVISORY_BOARD') ? (
                <div className="text-right hidden md:block">
                  <div className="text-xs font-bold text-[#0F172A] leading-tight">{user.fullName}</div>
                  <div className="text-[11px] text-[#2E7D32] font-semibold flex items-center justify-end gap-1 mt-0.5">
                    <Shield className="w-3 h-3 text-[#2E7D32]" />
                    {user.roleInCompany === 'SUPERVISORY_BOARD'
                      ? 'Ban kiểm soát (Chỉ xem)'
                      : 'Giám đốc (Chỉ xem)'}
                  </div>
                </div>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={openChangePasswordModal}
                    title="Bấm để đổi mật khẩu tài khoản"
                    className="text-right hidden md:block hover:opacity-80 transition cursor-pointer"
                  >
                    <div className="text-xs font-bold text-[#0F172A] leading-tight">{user.fullName}</div>
                    <div className="text-[11px] text-[#2E7D32] font-semibold flex items-center justify-end gap-1 mt-0.5">
                      <Shield className="w-3 h-3 text-[#2E7D32]" />
                      {user.isSystemAdmin
                        ? 'Quản trị hệ thống'
                        : user.roleInCompany === 'MARKETING_MANAGER'
                        ? 'Trưởng phòng Marketing'
                        : user.roleInCompany === 'MARKETING'
                        ? 'Marketing (Ứng cử viên)'
                        : user.roleInCompany || 'Nhân sự'}
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={openChangePasswordModal}
                    title="Đổi mật khẩu"
                    className="h-9 px-2 sm:px-2.5 flex items-center justify-center gap-1.5 text-xs font-semibold text-[#1F2937] hover:text-[#2E7D32] rounded-md border border-[#CBD5E1] bg-white hover:bg-[#F1F8E9] hover:border-[#C5E1A5] transition cursor-pointer"
                  >
                    <KeyRound className="w-3.5 h-3.5 text-[#2E7D32] shrink-0" />
                    <span className="hidden xl:inline whitespace-nowrap">Đổi mật khẩu</span>
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={handleLogout}
                title="Đăng xuất"
                className="h-9 w-9 flex items-center justify-center text-[#475569] hover:text-[#DC2626] rounded-md border border-[#CBD5E1] bg-white hover:bg-[#FEF2F2] hover:border-[#FECACA] transition cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          ) : (
            <a
              href="/login"
              className="h-9 inline-flex items-center bg-[#8BC34A] hover:bg-[#7CB342] text-[#0F1F0E] border border-[#7CB342] px-3.5 rounded-md text-xs font-semibold shadow-2xs transition"
            >
              Đăng nhập
            </a>
          )}
        </div>
      </div>

      {/* Change Password Modal */}
      <ModalShell
        open={showPasswordModal}
        onClose={() => setShowPasswordModal(false)}
        icon={KeyRound}
        title="Đổi mật khẩu tài khoản"
        subtitle={user ? `${user.fullName} (${user.email})` : 'Cập nhật mật khẩu bảo mật cho tài khoản của bạn'}
        size="md"
        footer={
          <>
            <Button variant="secondary" onClick={() => setShowPasswordModal(false)}>
              Hủy
            </Button>
            <Button variant="primary" isLoading={changingPassword} onClick={handleChangePassword as any}>
              Lưu mật khẩu mới
            </Button>
          </>
        }
      >
        <form onSubmit={handleChangePassword} className="space-y-4 text-xs">
          {passwordError && <AlertBanner variant="danger">{passwordError}</AlertBanner>}
          {passwordSuccess && <AlertBanner variant="success">{passwordSuccess}</AlertBanner>}

          <div>
            <label className="block font-semibold text-[#1F2937] mb-1">
              Mật khẩu hiện tại <span className="text-[#DC2626]">*</span>
            </label>
            <input
              type="password"
              required
              autoComplete="current-password"
              value={passwordForm.currentPassword}
              onChange={(e) => setPasswordForm({ ...passwordForm, currentPassword: e.target.value })}
              placeholder="Nhập mật khẩu đang sử dụng"
              className="nt-input bg-white"
            />
          </div>

          <div>
            <label className="block font-semibold text-[#1F2937] mb-1">
              Mật khẩu mới (tối thiểu 6 ký tự) <span className="text-[#DC2626]">*</span>
            </label>
            <input
              type="password"
              required
              minLength={6}
              autoComplete="new-password"
              value={passwordForm.newPassword}
              onChange={(e) => setPasswordForm({ ...passwordForm, newPassword: e.target.value })}
              placeholder="Nhập mật khẩu mới"
              className="nt-input bg-white"
            />
          </div>

          <div>
            <label className="block font-semibold text-[#1F2937] mb-1">
              Xác nhận mật khẩu mới <span className="text-[#DC2626]">*</span>
            </label>
            <input
              type="password"
              required
              minLength={6}
              autoComplete="new-password"
              value={passwordForm.confirmPassword}
              onChange={(e) => setPasswordForm({ ...passwordForm, confirmPassword: e.target.value })}
              placeholder="Nhập lại mật khẩu mới"
              className="nt-input bg-white"
            />
          </div>
        </form>
      </ModalShell>

      {/* Error Popup Modal */}
      <ModalShell
        open={Boolean(errorPopup)}
        onClose={() => setErrorPopup(null)}
        title="Thông báo hệ thống"
        variant="danger"
        size="sm"
        footer={
          <Button variant="primary" onClick={() => setErrorPopup(null)}>
            Đã hiểu
          </Button>
        }
      >
        <p className="text-sm text-[#1F2937]">{errorPopup}</p>
      </ModalShell>
    </header>
  );
}
