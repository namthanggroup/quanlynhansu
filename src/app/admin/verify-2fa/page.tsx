'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ShieldCheck, KeyRound, ArrowLeft } from 'lucide-react';
import { clearClientCache } from '@/lib/client-cache';
import { BrandLogo } from '@/components/ui/BrandLogo';
import { Button } from '@/components/ui/Button';
import { AlertBanner } from '@/components/ui/AlertBanner';

export default function AdminVerify2FAPage() {
  const router = useRouter();
  const [code, setCode] = useState('');
  const [adminInfo, setAdminInfo] = useState<{ email: string; deviceName: string } | null>(null);
  const [checking, setChecking] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    fetch('/api/auth/verify-admin-2fa', { cache: 'no-store' })
      .then(async (res) => {
        if (!res.ok) {
          router.replace('/login');
          return;
        }
        const data = await res.json();
        setAdminInfo({ email: data.email || 'admin', deviceName: data.deviceName || '' });
        setChecking(false);
      })
      .catch(() => {
        router.replace('/login');
      });
  }, [router]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const res = await fetch('/api/auth/verify-admin-2fa', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: code.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || 'Mã xác thực không chính xác');
        return;
      }

      sessionStorage.setItem('hrms_logged_in', '1');
      clearClientCache();
      router.replace(data.redirectTo || '/');
      router.refresh();
    } catch (err: any) {
      setError(err.message || 'Lỗi kết nối máy chủ');
    } finally {
      setSubmitting(false);
    }
  };

  if (checking) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F8FAFC] text-sm text-[#64748B]">
        Đang kiểm tra phiên xác thực Quản trị viên...
      </div>
    );
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#F8FAFC] px-4 py-12">
      <div className="max-w-md w-full bg-white rounded-xl shadow-xl border border-[#E2E8F0] overflow-hidden">
        <div className="h-[3px] w-full bg-[#2E7D32]" />

        <div className="p-7 space-y-5">
          <div className="flex flex-col items-center text-center">
            <BrandLogo appName="Quản Trị Nhân Sự" size="md" />
            <div className="mt-3 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#F1F8E9] border border-[#C5E1A5] text-[#2E7D32] text-xs font-bold">
              <ShieldCheck className="w-4 h-4" />
              <span>Bảo mật 2 lớp Quản trị Hệ thống</span>
            </div>
            <h1 className="mt-3 text-lg font-bold text-[#0F172A]">
              Xác thực Google Authenticator
            </h1>
            <p className="mt-1 text-xs text-[#64748B] leading-relaxed">
              Tài khoản <strong>{adminInfo?.email}</strong> đang đăng nhập trên trình duyệt mới. Vui lòng nhập mã 6 số từ ứng dụng <strong>Google Authenticator</strong> (hoặc Mã khôi phục khẩn cấp).
            </p>
          </div>

          {error && (
            <AlertBanner variant="danger" title="Xác thực không thành công">
              {error}
            </AlertBanner>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-[#1F2937] mb-1.5">
                Mã xác thực 6 số (hoặc Mã khôi phục) <span className="text-[#DC2626]">*</span>
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-[#64748B]">
                  <KeyRound className="w-4 h-4" />
                </div>
                <input
                  type="text"
                  required
                  autoFocus
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  className="nt-input pl-9 text-center font-mono text-base font-bold tracking-widest uppercase"
                  placeholder="Nhập 6 số (VD: 123456)"
                />
              </div>
            </div>

            <Button
              type="submit"
              variant="primary"
              size="lg"
              isLoading={submitting}
              className="w-full"
            >
              {submitting ? 'Đang xác thực...' : 'Xác nhận & Tin cậy trình duyệt này'}
            </Button>

            <Button
              type="button"
              variant="secondary"
              className="w-full"
              leftIcon={<ArrowLeft className="w-4 h-4" />}
              onClick={() => router.push('/login')}
            >
              Quay lại Đăng nhập
            </Button>
          </form>
        </div>
      </div>
    </div>
  );
}
