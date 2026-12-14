'use client';

declare global {
  interface Window {
    NTDeviceGuard?: {
      prepareLoginPayload: (username: string) => Promise<Record<string, any>>;
    };
  }
}

let loadingPromise: Promise<void> | null = null;

export async function ensureDeviceGuardScript(): Promise<void> {
  if (typeof window === 'undefined') return;
  if (window.NTDeviceGuard?.prepareLoginPayload) return;

  if (!loadingPromise) {
    loadingPromise = new Promise<void>((resolve, reject) => {
      const existing = document.querySelector('script[data-nt-device-guard="1"]') as HTMLScriptElement | null;
      if (existing) {
        if (window.NTDeviceGuard?.prepareLoginPayload) {
          resolve();
          return;
        }
        existing.addEventListener('load', () => resolve(), { once: true });
        existing.addEventListener('error', () => reject(new Error('Không thể tải module bảo mật thiết bị')), {
          once: true,
        });
        return;
      }

      const script = document.createElement('script');
      script.src = '/js/device-guard.js?v=2';
      script.async = true;
      script.setAttribute('data-nt-device-guard', '1');
      script.onload = () => resolve();
      script.onerror = () => reject(new Error('Không thể tải module bảo mật thiết bị'));
      document.head.appendChild(script);
    });
  }

  await loadingPromise;
}

export async function prepareClientDevicePayload(username: string): Promise<Record<string, any>> {
  await ensureDeviceGuardScript();
  if (!window.NTDeviceGuard?.prepareLoginPayload) {
    throw new Error('Trình duyệt chưa sẵn sàng khởi tạo khóa bảo mật thiết bị. Vui lòng tải lại trang.');
  }
  return window.NTDeviceGuard.prepareLoginPayload(username);
}
