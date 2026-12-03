'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Clock,
  Copy,
  Check,
  MonitorSmartphone,
  ShieldAlert,
  ArrowLeft,
  RefreshCw,
} from 'lucide-react';
import { clearClientCache } from '@/lib/client-cache';
import { BrandLogo } from '@/components/ui/BrandLogo';
import { Button } from '@/components/ui/Button';

export default function DevicePendingPage() {
  const router = useRouter();
  const [info, setInfo] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [copied, setCopied] = useState(false);

  const checkStatus = async () => {
    try {
      const res = await fetch('/api/auth/device-status', { cache: 'no-store' });
      if (res.status === 401 || res.status === 404) {
        router.replace('/login');
        return;
      }
      const data = await res.json();
      if (data.status === 'APPROVED') {
        sessionStorage.setItem('hrms_logged_in', '1');
        clearClientCache();
        router.replace(data.redirectTo || '/');
        router.refresh();
        return;
      }
      setInfo(data);
    } catch {
      // retry on next 3s tick
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    checkStatus();
    const timer = setInterval(checkStatus, 3000);
    return () => clearInterval(timer);
  }, []);

  const handleCopyForZalo = async () => {
    if (!info) return;
    const text = [
      `[YÊU CẦU DUYỆT THIẾT BỊ]`,
      `• Tên app: Quản Lý Nhân Sự Tập Đoàn Nam Thắng`,
      `• Nhân sự: ${info.fullName || ''} (${info.username || ''})`,
      `• Mã đối chiếu: ${info.verifyCode || ''}`,
      `• Thiết bị: ${info.deviceName || ''}`,
      `• Địa chỉ IP: ${info.ipAddress || ''}`,
      `Nhờ Admin phê duyệt giúp em truy cập hệ thống ạ!`,
    ].join('\n');

    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {}
  };

  const isRevoked = info?.status === 'REVOKED';

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#F8FAFC] px-4 py-10">
      <div className="max-w-lg w-full bg-white rounded-xl shadow-xl border border-[#E2E8F0] overflow-hidden">
        <div className={`h-[4px] w-full ${isRevoked ? 'bg-[#DC2626]' : 'bg-[#F59E0B]'}`} />

        <div className="p-7 space-y-5">
          <div className="flex flex-col items-center text-center">
            <BrandLogo appName="Quản Trị Nhân Sự" size="md" />
            <div className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-[#F1F8E9] border border-[#C5E1A5] px-3.5 py-1 text-xs font-bold text-[#2E7D32]">
              <span>Tên app: Quản Lý Nhân Sự Tập Đoàn Nam Thắng</span>
            </div>
            <h1 className="mt-3 text-xl font-bold text-[#0F172A]">
              {isRevoked ? 'Yêu cầu thiết bị đã bị từ chối' : 'Phòng chờ Phê duyệt Thiết bị'}
            </h1>
            <p className="mt-1 text-xs text-[#64748B] leading-relaxed">
              {isRevoked
                ? info?.revokeReason || 'Quản trị viên đã từ chối hoặc thu hồi quyền truy cập của thiết bị này.'
                : 'Trình duyệt này chưa được cấp phép cho tài khoản của bạn. Hệ thống tự động kiểm tra mỗi 3 giây và vào thẳng trang chủ ngay khi Admin bấm Duyệt.'}
            </p>
          </div>

          {loading ? (
            <div className="py-8 text-center text-sm text-[#64748B] animate-pulse">
              Đang kiểm tra trạng thái phê duyệt thiết bị...
            </div>
          ) : (
            <>
              {/* Verify Code Box */}
              <div
                className={`rounded-xl border p-4 text-center ${
                  isRevoked
                    ? 'bg-[#FEF2F2] border-[#FECACA]'
                    : 'bg-[#FFFBEB] border-[#FDE68A]'
                }`}
              >
                <div className="text-[11px] font-bold uppercase tracking-wider text-[#64748B]">
                  Mã đối chiếu thiết bị cố định
                </div>
                <div className="mt-1 text-3xl font-extrabold font-mono tracking-widest text-[#0F172A]">
                  {info?.verifyCode || 'NT-0000'}
                </div>
                {!isRevoked && (
                  <div className="mt-2 inline-flex items-center gap-1.5 text-xs font-semibold text-[#B45309]">
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    <span>Đang chờ Quản trị Hệ thống xét duyệt trực tiếp...</span>
                  </div>
                )}
              </div>

              {/* Device Details */}
              <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-4 space-y-2 text-xs">
                <div className="flex items-center gap-2 font-bold text-[#0F172A] pb-1 border-b border-[#E2E8F0]">
                  <MonitorSmartphone className="w-4 h-4 text-[#2E7D32]" />
                  <span>Thông tin phiên yêu cầu</span>
                </div>
                <div className="grid grid-cols-3 gap-1 pt-1">
                  <span className="text-[#64748B]">Tên app:</span>
                  <span className="col-span-2 font-bold text-[#2E7D32]">
                    Quản Lý Nhân Sự Tập Đoàn Nam Thắng
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-1">
                  <span className="text-[#64748B]">Tài khoản:</span>
                  <span className="col-span-2 font-semibold text-[#0F172A]">
                    {info?.fullName} ({info?.username})
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-1">
                  <span className="text-[#64748B]">Thiết bị:</span>
                  <span className="col-span-2 font-medium text-[#1F2937]">{info?.deviceName || '—'}</span>
                </div>
                {info?.ipAddress && (
                  <div className="grid grid-cols-3 gap-1">
                    <span className="text-[#64748B]">Địa chỉ IP:</span>
                    <span className="col-span-2 font-mono font-semibold text-[#1F2937]">{info.ipAddress}</span>
                  </div>
                )}
              </div>

              {/* Actions */}
              <div className="flex flex-col sm:flex-row gap-2.5">
                {!isRevoked && (
                  <Button
                    type="button"
                    variant="primary"
                    className="flex-1"
                    leftIcon={copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                    onClick={handleCopyForZalo}
                  >
                    {copied ? 'Đã sao chép gửi Zalo!' : 'Sao chép thông tin gửi Zalo Admin'}
                  </Button>
                )}
                <Button
                  type="button"
                  variant="secondary"
                  className={isRevoked ? 'w-full' : ''}
                  leftIcon={<ArrowLeft className="w-4 h-4" />}
                  onClick={() => router.push('/login')}
                >
                  Quay lại Đăng nhập
                </Button>
              </div>
            </>
          )}

          <div className="pt-2 border-t border-[#F1F5F9] flex items-center justify-center gap-1.5 text-[11px] text-[#64748B]">
            {isRevoked ? (
              <ShieldAlert className="w-3.5 h-3.5 text-[#DC2626]" />
            ) : (
              <Clock className="w-3.5 h-3.5 text-[#F59E0B]" />
            )}
            <span>Tự động đồng bộ trạng thái thời gian thực (3 giây / lần)</span>
          </div>
        </div>
      </div>
    </div>
  );
}
