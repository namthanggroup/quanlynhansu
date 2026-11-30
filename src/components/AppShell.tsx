'use client';

import React, { useEffect, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import Navbar from '@/components/Navbar';
import Sidebar from '@/components/Sidebar';
import { cachedFetchJson, clearClientCache, peekClientCache, warmupCoreViewsCache } from '@/lib/client-cache';

export default function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState<boolean>(false);
  const [userRole, setUserRole] = useState<string>(() => {
    if (typeof window === 'undefined') return '';
    const cached = peekClientCache('/api/auth/me')?.user;
    if (!cached) return '';
    return cached.isSystemAdmin ? 'SYSTEM_ADMIN' : cached.roleInCompany || 'EMPLOYEE';
  });
  const [authChecked, setAuthChecked] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return Boolean(sessionStorage.getItem('hrms_logged_in') === '1' && peekClientCache('/api/auth/me')?.user);
  });

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const saved = localStorage.getItem('nt_sidebar_collapsed');
      if (saved === '1') setSidebarCollapsed(true);
    } catch {}
  }, []);

  const toggleSidebarCollapse = () => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('nt_sidebar_collapsed', next ? '1' : '0');
      } catch {}
      return next;
    });
  };

  const isPublicAuthPage =
    pathname === '/login' ||
    pathname === '/device-pending' ||
    pathname === '/admin/verify-2fa';

  // Global Instant-Kick interceptor: immediately redirect to /login?revoked=1 on 401 DEVICE_REVOKED
  useEffect(() => {
    if (typeof window === 'undefined' || isPublicAuthPage) return;
    const origFetch = window.fetch.bind(window);
    window.fetch = async (...args) => {
      const res = await origFetch(...args);
      if (res.status === 401) {
        const reqUrl = typeof args[0] === 'string' ? args[0] : (args[0] as Request)?.url || '';
        if (
          reqUrl.includes('/api/') &&
          !reqUrl.includes('/api/auth/login') &&
          !reqUrl.includes('/api/auth/device-status') &&
          !reqUrl.includes('/api/auth/verify-admin-2fa')
        ) {
          try {
            const clone = res.clone();
            const body = await clone.json().catch(() => null);
            if (body?.code === 'DEVICE_REVOKED' || body?.code === 'SESSION_EXPIRED') {
              sessionStorage.removeItem('hrms_logged_in');
              clearClientCache();
              window.location.href = body?.code === 'DEVICE_REVOKED' ? '/login?revoked=1' : '/login';
            }
          } catch {}
        }
      }
      return res;
    };
    return () => {
      window.fetch = origFetch;
    };
  }, [isPublicAuthPage]);

  useEffect(() => {
    if (isPublicAuthPage) {
      setAuthChecked(true);
      return;
    }

    const hasSessionFlag =
      typeof window !== 'undefined' && sessionStorage.getItem('hrms_logged_in') === '1';

    if (!hasSessionFlag) {
      clearClientCache();
      setAuthChecked(false);
      router.replace('/login');
      return;
    }

    if (authChecked && peekClientCache('/api/auth/me')?.user) {
      const cachedUser = peekClientCache('/api/auth/me')?.user;
      const role = cachedUser?.isSystemAdmin ? 'SYSTEM_ADMIN' : cachedUser?.roleInCompany || 'EMPLOYEE';
      setUserRole(role);
      if (
        (role === 'DIRECTOR' || role === 'SUPERVISORY_BOARD') &&
        (pathname.startsWith('/contracts') ||
          pathname.startsWith('/contract-templates') ||
          pathname.startsWith('/contract-variables'))
      ) {
        router.replace('/');
      }
      return;
    }

    cachedFetchJson('/api/auth/me', 60000)
      .then((data) => {
        if (!data?.user) {
          sessionStorage.removeItem('hrms_logged_in');
          clearClientCache();
          setAuthChecked(false);
          router.replace('/login');
        } else {
          const role = data.user.isSystemAdmin ? 'SYSTEM_ADMIN' : data.user.roleInCompany || 'EMPLOYEE';
          setUserRole(role);
          setAuthChecked(true);
          if (
            (role === 'DIRECTOR' || role === 'SUPERVISORY_BOARD') &&
            (pathname.startsWith('/contracts') ||
              pathname.startsWith('/contract-templates') ||
              pathname.startsWith('/contract-variables'))
          ) {
            router.replace('/');
          } else {
            warmupCoreViewsCache();
          }
        }
      })
      .catch(() => {
        sessionStorage.removeItem('hrms_logged_in');
        clearClientCache();
        setAuthChecked(false);
        router.replace('/login');
      });
  }, [pathname, router, authChecked, isPublicAuthPage]);

  if (isPublicAuthPage) {
    return (
      <div suppressHydrationWarning className="min-h-screen bg-[#F8FAFC]">
        {children}
      </div>
    );
  }

  if (!authChecked) {
    return (
      <div suppressHydrationWarning className="min-h-screen flex items-center justify-center bg-[#F8FAFC]">
        <div className="text-[#475569] text-sm font-medium animate-pulse">
          Đang chuyển đến màn hình đăng nhập...
        </div>
      </div>
    );
  }

  return (
    <div suppressHydrationWarning data-user-role={userRole} className="min-h-screen flex bg-[#F8FAFC] text-[#0F172A]">
      <Sidebar
        collapsed={sidebarCollapsed}
        onToggleCollapse={toggleSidebarCollapse}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />
      <div suppressHydrationWarning className="flex-1 flex flex-col min-w-0">
        <Navbar onOpenMobileMenu={() => setMobileMenuOpen(true)} />
        <main
          suppressHydrationWarning
          className="flex-1 min-w-0 w-full px-3 sm:px-5 lg:px-6 py-3.5 sm:py-5 overflow-y-auto"
        >
          {children}
        </main>
      </div>
    </div>
  );
}
