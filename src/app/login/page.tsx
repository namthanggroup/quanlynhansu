'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Lock, Mail, ShieldCheck } from 'lucide-react';
import { clearClientCache } from '@/lib/client-cache';
import { ensureDeviceGuardScript, prepareClientDevicePayload } from '@/lib/device-guard-client';
import { BrandLogo } from '@/components/ui/BrandLogo';
import { Button } from '@/components/ui/Button';
import { AlertBanner } from '@/components/ui/AlertBanner';

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [revokedNotice, setRevokedNotice] = useState(false);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    ensureDeviceGuardScript().catch(() => {});
    if (typeof window !== 'undefined') {
      const sp = new URLSearchParams(window.location.search);
      if (sp.get('revoked') === '1') {
        setRevokedNotice(true);
      }
    }
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setRevokedNotice(false);
    setLoading(true);

    try {
      let devicePayload: Record<string, any> = {};
      try {
        devicePayload = await prepareClientDevicePayload(email);
      } catch {
        devicePayload = {};
      }

      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email,
          password,
          device: devicePayload,
        }),
      });
      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        setError(data.error || 'Đăng nhập thất bại');
        return;
      }

      if (data.status === 'DEVICE_PENDING') {
        sessionStorage.removeItem('hrms_logged_in');
        clearClientCache();
        router.push(data.redirectTo || '/device-pending');
        return;
      }

      if (data.status === 'REQUIRE_ADMIN_2FA') {
        sessionStorage.removeItem('hrms_logged_in');
        clearClientCache();
        router.push(data.redirectTo || '/admin/verify-2fa');
        return;
      }

      if (typeof window !== 'undefined') {
        sessionStorage.setItem('hrms_logged_in', '1');
      }
      clearClientCache();
      router.push(data.redirectTo || '/');
      router.refresh();
    } catch (err: any) {
      setError(err.message || 'Lỗi kết nối hệ thống');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#F8FAFC] px-4 py-12">
      <div className="max-w-md w-full bg-white rounded-xl shadow-xl border border-[#E2E8F0] overflow-hidden">
        <div className="h-[3px] w-full bg-[#8BC34A]" />

        <div className="p-7 space-y-6">
          <div className="flex flex-col items-center text-center">
            <BrandLogo appName="Quản Trị Nhân Sự" size="lg" />
            <h1 className="mt-4 text-xl font-bold text-[#0F172A] tracking-tight">
              Đăng nhập Hệ thống Nhân sự
            </h1>
            <p className="mt-1 text-xs text-[#64748B]">
              Hệ thống Quản trị Hồ sơ Lái xe, Hợp đồng &amp; Bảo hiểm Tập đoàn Nam Thắng
            </p>
          </div>

          {revokedNotice && !error && (
            <AlertBanner variant="warning" title="Phiên thiết bị đã kết thúc">
              Thiết bị của bạn đã hết hạn cấp phép tạm thời hoặc đã được Quản trị viên thu hồi quyền truy cập. Vui lòng đăng nhập lại.
            </AlertBanner>
          )}

          {error && (
            <AlertBanner variant="danger" title="Không thể đăng nhập">
              {error}
            </AlertBanner>
          )}

          <form className="space-y-4" onSubmit={handleSubmit}>
            <div>
              <label className="block text-xs font-semibold text-[#1F2937] mb-1.5">
                Tên tài khoản / Email <span className="text-[#DC2626]">*</span>
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-[#64748B]">
                  <Mail className="w-4 h-4" />
                </div>
                <input
                  type="text"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="nt-input pl-9"
                  placeholder="Nhập tên tài khoản hoặc email..."
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#1F2937] mb-1.5">
                Mật khẩu <span className="text-[#DC2626]">*</span>
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-[#64748B]">
                  <Lock className="w-4 h-4" />
                </div>
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="nt-input pl-9"
                  placeholder="••••••••"
                />
              </div>
            </div>

            <Button
              type="submit"
              variant="primary"
              size="lg"
              isLoading={loading}
              className="w-full"
            >
              {loading ? 'Đang kiểm tra khóa thiết bị...' : 'Đăng nhập hệ thống'}
            </Button>
          </form>

          <div className="pt-2 border-t border-[#F1F5F9] flex items-center justify-center gap-1.5 text-[11px] text-[#64748B]">
            <ShieldCheck className="w-3.5 h-3.5 text-[#2E7D32] shrink-0" />
            <span>Bảo vệ bởi Nam Thắng Device Guard (WebCrypto ECDSA P-256)</span>
          </div>
        </div>
      </div>
    </div>
  );
}
