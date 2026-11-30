import React from 'react';
import { Plus_Jakarta_Sans, JetBrains_Mono } from 'next/font/google';
import './globals.css';
import AppShell from '@/components/AppShell';
import { ConfirmProvider } from '@/components/ui/ConfirmDialog';

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ['latin', 'vietnamese'],
  weight: ['400', '500', '600', '700', '800'],
  variable: '--font-jakarta',
  display: 'swap',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin', 'vietnamese'],
  weight: ['500', '600', '700'],
  variable: '--font-jetbrains-mono',
  display: 'swap',
});

export const metadata = {
  title: 'Quản Lý Nhân Sự Nam Thắng Group',
  description: 'Hệ thống Quản trị Nhân sự, Hợp đồng, Đồng phục, Bảo hiểm xã hội & Hồ sơ Lái xe Tập đoàn Nam Thắng',
  icons: {
    icon: '/images/logo-nam-thang.png',
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="vi" suppressHydrationWarning>
      <body
        className={`${plusJakarta.variable} ${jetbrainsMono.variable} bg-[#F8FAFC] text-[#0F172A] min-h-screen flex flex-col font-sans antialiased`}
        suppressHydrationWarning
      >
        <ConfirmProvider>
          <AppShell>{children}</AppShell>
        </ConfirmProvider>
      </body>
    </html>
  );
}
