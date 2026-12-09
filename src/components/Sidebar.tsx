'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  LayoutDashboard,
  Building,
  Building2,
  Briefcase,
  FolderTree,
  Users,
  UserPlus,
  FileSignature,
  Shirt,
  ArrowRightLeft,
  FileText,
  ShieldCheck,
  Braces,
  UserCog,
  FileCheck,
  History,
  UserMinus,
  FolderDown,
  BookOpen,
  HelpCircle,
  ChevronsLeft,
  ChevronsRight,
  ChevronDown,
  ChevronRight,
  X,
} from 'lucide-react';
import { cachedFetchJson } from '@/lib/client-cache';
import { BrandLogo } from '@/components/ui/BrandLogo';

export interface NavItem {
  name: string;
  subtitle: string;
  href: string;
  icon: React.ElementType;
  subUserAllowed?: boolean;
  systemAdminOnly?: boolean;
  marketingAllowed?: boolean;
}

export interface NavGroup {
  id: string;
  label: string;
  items: NavItem[];
}

export const NAV_GROUPS: NavGroup[] = [
  {
    id: 'overview',
    label: 'Tổng quan',
    items: [
      { name: 'Tổng quan', subtitle: 'Biến động nhân sự & cảnh báo', href: '/', icon: LayoutDashboard, subUserAllowed: true },
      { name: 'Sổ tay nhân sự', subtitle: 'Nhắc việc & lịch trình HR', href: '/hr-notebook', icon: BookOpen, subUserAllowed: true },
    ],
  },
  {
    id: 'hr',
    label: 'Quản lý Nhân sự',
    items: [
      { name: 'Ứng cử viên', subtitle: 'Nguồn Marketing & tỉ lệ nộp HS', href: '/candidates', icon: UserPlus, subUserAllowed: true, marketingAllowed: true },
      { name: 'Hồ sơ nhân viên', subtitle: 'Lái xe & nhân sự văn phòng', href: '/employees', icon: Users, subUserAllowed: true },
      { name: 'Nhân viên đã nghỉ việc', subtitle: 'Công nợ & quyết định nghỉ', href: '/resigned-employees', icon: UserMinus, subUserAllowed: true },
      { name: 'Bảo hiểm xã hội', subtitle: 'Sổ BHXH & lịch sử biến động', href: '/social-insurance', icon: ShieldCheck, subUserAllowed: true },
    ],
  },
  {
    id: 'contracts-docs',
    label: 'Hợp đồng & Văn bản',
    items: [
      { name: 'Hợp đồng & phụ lục', subtitle: 'Quản lý & xuất PDF/DOCX', href: '/contracts', icon: FileSignature, subUserAllowed: true },
      { name: 'Khai báo Mẫu hợp đồng', subtitle: 'Mẫu Word đa công ty', href: '/contract-templates', icon: FileCheck, systemAdminOnly: true },
      { name: 'Danh sách biến hợp đồng', subtitle: 'Từ điển biến trộn mẫu', href: '/contract-variables', icon: Braces, systemAdminOnly: true },
      { name: 'Văn bản ban hành', subtitle: 'Quyết định & thông báo nội bộ', href: '/documents', icon: FileText, subUserAllowed: true },
      { name: 'Quản lý Biểu mẫu', subtitle: 'Kho biểu mẫu nhân sự chuẩn', href: '/form-templates', icon: FolderDown, subUserAllowed: true },
    ],
  },
  {
    id: 'inventory',
    label: 'Kho & Vật tư',
    items: [
      { name: 'Kho đồng phục', subtitle: 'Tồn kho, cấp phát & thu hồi', href: '/uniforms', icon: Shirt, subUserAllowed: true },
      { name: 'Điều chuyển Kho', subtitle: 'Luân chuyển giữa chi nhánh', href: '/transfers', icon: ArrowRightLeft, systemAdminOnly: true },
    ],
  },
  {
    id: 'system',
    label: 'Tổ chức & Hệ thống',
    items: [
      { name: 'Quản lý Công ty', subtitle: 'Đơn vị pháp nhân tập đoàn', href: '/companies', icon: Building, systemAdminOnly: true },
      { name: 'Quản lý Chi nhánh', subtitle: 'Chi nhánh & đầu mã nhân viên', href: '/branches', icon: Building2, subUserAllowed: true },
      { name: 'Quản lý Phòng ban', subtitle: 'Phòng ban, chức vụ & vị trí CV', href: '/departments', icon: Briefcase, systemAdminOnly: true },
      { name: 'Quản lý Danh mục', subtitle: 'Chức vụ, vị trí, loại HĐ, đồng phục', href: '/catalogs', icon: FolderTree, systemAdminOnly: true },
      { name: 'Tài khoản & Thiết bị', subtitle: 'Phân quyền & xét duyệt thiết bị', href: '/users', icon: UserCog, systemAdminOnly: true },
      { name: 'Nhật ký Hệ thống', subtitle: 'Truy vết thao tác (Audit)', href: '/audit-logs', icon: History, systemAdminOnly: true },
      { name: 'Hướng dẫn sử dụng', subtitle: 'Giới thiệu & cẩm nang nghiệp vụ', href: '/user-guide', icon: HelpCircle, subUserAllowed: true },
    ],
  },
];

export const NAV_ITEMS: NavItem[] = NAV_GROUPS.flatMap((group) => group.items);

const COLLAPSED_GROUPS_KEY = 'nt_sidebar_collapsed_groups';

interface SidebarProps {
  collapsed?: boolean;
  onToggleCollapse?: () => void;
  mobileOpen?: boolean;
  onCloseMobile?: () => void;
}

export default function Sidebar({
  collapsed = false,
  onToggleCollapse,
  mobileOpen = false,
  onCloseMobile,
}: SidebarProps) {
  const pathname = usePathname();
  const [isSystemAdmin, setIsSystemAdmin] = useState(false);
  const [roleInCompany, setRoleInCompany] = useState<string>('');
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});

  useEffect(() => {
    try {
      const saved = localStorage.getItem(COLLAPSED_GROUPS_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && typeof parsed === 'object') {
          setCollapsedGroups(parsed);
        }
      }
    } catch {}
  }, []);

  useEffect(() => {
    cachedFetchJson('/api/auth/me', 30000)
      .then((data) => {
        setIsSystemAdmin(Boolean(data?.user?.isSystemAdmin));
        setRoleInCompany(data?.user?.roleInCompany || '');
      })
      .catch(() => {
        setIsSystemAdmin(false);
        setRoleInCompany('');
      });
  }, []);

  const isDirector =
    !isSystemAdmin && (roleInCompany === 'DIRECTOR' || roleInCompany === 'SUPERVISORY_BOARD');
  const isMarketing = !isSystemAdmin && roleInCompany === 'MARKETING';

  const isItemVisible = (item: NavItem) => {
    if (isMarketing) {
      return Boolean(item.marketingAllowed);
    }
    if (
      isDirector &&
      (item.href === '/contracts' ||
        item.href === '/contract-templates' ||
        item.href === '/contract-variables')
    ) {
      return false;
    }
    return isSystemAdmin ? true : Boolean(item.subUserAllowed);
  };

  const isItemActive = (item: NavItem) =>
    pathname === item.href || (item.href !== '/' && pathname.startsWith(item.href));

  const visibleGroups = NAV_GROUPS.map((group) => ({
    ...group,
    items: group.items.filter(isItemVisible),
  })).filter((group) => group.items.length > 0);

  const toggleGroup = (groupId: string) => {
    setCollapsedGroups((prev) => {
      const next = { ...prev, [groupId]: !prev[groupId] };
      try {
        localStorage.setItem(COLLAPSED_GROUPS_KEY, JSON.stringify(next));
      } catch {}
      return next;
    });
  };

  const renderNavContent = (isCollapsedView: boolean, isMobileDrawer = false) => (
    <div className="flex flex-col h-full bg-white border-r border-[#E2E8F0] select-none">
      {/* Đầu Sidebar cố định h-16 (64px) với BrandLogo */}
      <div
        className={`h-16 shrink-0 border-b border-[#E2E8F0] flex items-center ${
          isCollapsedView ? 'justify-center px-2' : 'justify-between px-4'
        }`}
      >
        <BrandLogo
          appName="Quản Trị Nhân Sự"
          collapsed={isCollapsedView}
          size="md"
          onClick={isMobileDrawer ? onCloseMobile : undefined}
        />
        {isMobileDrawer && (
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Đóng menu"
            className="p-1.5 rounded-md text-[#64748B] hover:text-[#0F172A] hover:bg-[#F1F5F9] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        )}
      </div>

      {/* Danh sách phân hệ gom theo nhóm danh mục */}
      <div className="flex-1 overflow-y-auto py-3 px-2.5">
        <nav className={isCollapsedView ? 'space-y-1.5' : 'space-y-3'} aria-label="Điều hướng chính">
          {visibleGroups.map((group, groupIndex) => {
            const hasActiveItem = group.items.some(isItemActive);
            const isGroupCollapsed = !isCollapsedView && Boolean(collapsedGroups[group.id]) && !hasActiveItem;

            return (
              <div
                key={group.id}
                className={
                  groupIndex > 0
                    ? isCollapsedView
                      ? 'pt-1.5 border-t border-[#E2E8F0]'
                      : 'pt-2.5 border-t border-[#F1F5F9]'
                    : ''
                }
              >
                {!isCollapsedView && (
                  <button
                    type="button"
                    onClick={() => toggleGroup(group.id)}
                    className="w-full flex items-center justify-between px-2.5 py-1 mb-1 rounded-md text-[11px] font-bold text-[#64748B] hover:text-[#0F172A] hover:bg-[#F8FAFC] uppercase tracking-wider transition-colors cursor-pointer"
                  >
                    <span className="truncate">{group.label}</span>
                    {isGroupCollapsed ? (
                      <ChevronRight className="w-3.5 h-3.5 shrink-0 text-[#94A3B8]" />
                    ) : (
                      <ChevronDown className="w-3.5 h-3.5 shrink-0 text-[#94A3B8]" />
                    )}
                  </button>
                )}

                {!isGroupCollapsed && (
                  <div className="space-y-0.5">
                    {group.items.map((item) => {
                      const Icon = item.icon;
                      const isActive = isItemActive(item);

                      return (
                        <Link
                          key={item.href}
                          href={item.href}
                          onClick={isMobileDrawer ? onCloseMobile : undefined}
                          title={isCollapsedView ? `${item.name} — ${item.subtitle}` : undefined}
                          className={`group flex items-center rounded-lg transition-colors ${
                            isCollapsedView
                              ? 'justify-center h-10 w-11 mx-auto px-0'
                              : 'px-3 py-2 gap-3'
                          } ${
                            isActive
                              ? 'bg-[#8BC34A] text-[#0F1F0E] font-semibold border border-[#7CB342] shadow-2xs'
                              : 'text-[#1F2937] hover:bg-[#F1F8E9] hover:text-[#0F1F0E] border border-transparent font-medium'
                          }`}
                        >
                          <Icon
                            className={`w-[18px] h-[18px] shrink-0 transition-colors ${
                              isActive
                                ? 'text-[#0F1F0E]'
                                : 'text-[#475569] group-hover:text-[#2E7D32]'
                            }`}
                          />
                          {!isCollapsedView && (
                            <div className="min-w-0 flex-1">
                              <div className="text-[13px] leading-tight truncate">{item.name}</div>
                            </div>
                          )}
                        </Link>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </nav>
      </div>

      {/* Chân Sidebar: Nút thu gọn / mở rộng (trên Desktop) */}
      <div className="p-2.5 border-t border-[#E2E8F0] bg-[#F8FAFC] shrink-0">
        {!isMobileDrawer && onToggleCollapse ? (
          <button
            type="button"
            onClick={onToggleCollapse}
            title={isCollapsedView ? 'Mở rộng thanh điều hướng' : 'Thu gọn thanh điều hướng'}
            className={`w-full h-9 rounded-md border border-[#CBD5E1] bg-white hover:bg-[#F1F5F9] text-[#1F2937] text-xs font-medium flex items-center transition-colors cursor-pointer ${
              isCollapsedView ? 'justify-center px-0' : 'justify-between px-3'
            }`}
          >
            {!isCollapsedView && <span>Thu gọn menu</span>}
            {isCollapsedView ? (
              <ChevronsRight className="w-4 h-4 text-[#475569]" />
            ) : (
              <ChevronsLeft className="w-4 h-4 text-[#475569]" />
            )}
          </button>
        ) : (
          <div className="text-[11px] text-[#64748B] text-center font-mono py-1">
            NAM THẮNG GROUP © 2026
          </div>
        )}
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop Sidebar (256px <-> 72px) */}
      <aside
        suppressHydrationWarning
        className={`hidden lg:flex flex-col shrink-0 sticky top-0 h-screen z-30 transition-[width] duration-200 ${
          collapsed ? 'w-[72px]' : 'w-64'
        }`}
      >
        {renderNavContent(collapsed, false)}
      </aside>

      {/* Mobile / Tablet Off-canvas Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/55 backdrop-blur-[2px] transition-opacity animate-in fade-in duration-150"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative z-10 w-64 max-w-[85vw] h-full animate-in slide-in-from-left duration-150">
            {renderNavContent(false, true)}
          </aside>
        </div>
      )}
    </>
  );
}
