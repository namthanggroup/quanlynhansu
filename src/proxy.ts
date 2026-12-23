import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { verifyToken, isDirectorRole, isMarketingRole } from '@/lib/auth';
import { COOKIE_DEVICE_BIND, validateActiveDeviceSession } from '@/lib/device-guard';

const DIRECTOR_ALLOWED_POST_PATHS = new Set([
  '/api/auth/login',
  '/api/auth/logout',
  '/api/auth/switch-company',
  '/api/auth/switch-user',
  '/api/auth/change-password',
  '/api/employees/export',
  '/api/notifications/read',
]);

const PUBLIC_AUTH_API_PATHS = new Set([
  '/api/auth/login',
  '/api/auth/logout',
  '/api/auth/device-status',
  '/api/auth/verify-admin-2fa',
  '/api/google-drive/callback',
]);

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const method = request.method.toUpperCase();

  if (PUBLIC_AUTH_API_PATHS.has(pathname) || pathname.startsWith('/api/external/')) {
    return NextResponse.next();
  }

  // Retired module: Văn bản ban hành (/documents)
  if (pathname === '/documents' || pathname.startsWith('/documents/')) {
    return NextResponse.redirect(new URL('/', request.url));
  }
  if (pathname === '/api/documents' || pathname.startsWith('/api/documents/')) {
    return NextResponse.json({ error: 'Phân hệ Văn bản ban hành đã ngừng sử dụng.' }, { status: 410 });
  }

  const token = request.cookies.get('token')?.value;
  if (!token) {
    return NextResponse.next();
  }

  const payload = verifyToken(token);
  if (!payload) {
    if (pathname.startsWith('/api/')) {
      const res = NextResponse.json(
        { error: 'Phiên đăng nhập đã hết hạn', code: 'SESSION_EXPIRED' },
        { status: 401 }
      );
      res.cookies.delete('token');
      return res;
    }
    return NextResponse.redirect(new URL('/login', request.url));
  }

  // Continuous Device Guard & Instant Kick check on every request
  const bindCookie = request.cookies.get(COOKIE_DEVICE_BIND)?.value;
  const sessionCheck = await validateActiveDeviceSession(payload, bindCookie);
  if (!sessionCheck.valid) {
    if (pathname.startsWith('/api/')) {
      const res = NextResponse.json(
        {
          error:
            sessionCheck.reason === 'DEVICE_EXPIRED_8H'
              ? 'Đã hết thời hạn cấp phép ca trực 8 giờ. Vui lòng đăng nhập lại để gia hạn.'
              : sessionCheck.reason === 'DEVICE_IDLE_7D'
              ? 'Thiết bị đã tự động thu hồi do quá 7 ngày không hoạt động.'
              : sessionCheck.reason === 'USER_LOCKED'
              ? 'Tài khoản của bạn đã bị khóa.'
              : 'Thiết bị chưa được cấp phép hoặc đã bị Quản trị viên thu hồi quyền truy cập.',
          code: 'DEVICE_REVOKED',
          reason: sessionCheck.reason,
        },
        { status: 401 }
      );
      res.cookies.delete('token');
      return res;
    }
    const redirectRes = NextResponse.redirect(new URL('/login?revoked=1', request.url));
    redirectRes.cookies.delete('token');
    return redirectRes;
  }

  if (isMarketingRole(payload)) {
    if (pathname.startsWith('/api/')) {
      const allowedMarketingApi =
        pathname.startsWith('/api/auth/') ||
        pathname === '/api/candidates' ||
        pathname.startsWith('/api/candidates/') ||
        pathname.startsWith('/api/user-guide/') ||
        (method === 'GET' && (pathname === '/api/companies' || pathname === '/api/branches'));
      if (!allowedMarketingApi) {
        return NextResponse.json(
          { error: 'Tài khoản Marketing chỉ có quyền truy cập phân hệ Quản lý Ứng cử viên.' },
          { status: 403 }
        );
      }
      return NextResponse.next();
    }

    const allowedMarketingPages =
      pathname === '/candidates' ||
      pathname.startsWith('/candidates/') ||
      pathname === '/user-guide' ||
      pathname.startsWith('/user-guide/') ||
      pathname === '/login' ||
      pathname === '/device-pending';
    if (!allowedMarketingPages) {
      return NextResponse.redirect(new URL('/candidates', request.url));
    }
    return NextResponse.next();
  }

  if (!isDirectorRole(payload)) {
    return NextResponse.next();
  }

  // Block access to contract management pages for DIRECTOR
  if (
    pathname === '/contracts' ||
    pathname.startsWith('/contracts/') ||
    pathname === '/contract-templates' ||
    pathname.startsWith('/contract-templates/') ||
    pathname === '/contract-variables' ||
    pathname.startsWith('/contract-variables/')
  ) {
    return NextResponse.redirect(new URL('/', request.url));
  }

  // Block all mutating API requests for DIRECTOR / SUPERVISORY_BOARD (except login/logout/switch-company/change-password/employees-export)
  if (
    pathname.startsWith('/api/') &&
    ['POST', 'PUT', 'PATCH', 'DELETE'].includes(method) &&
    !DIRECTOR_ALLOWED_POST_PATHS.has(pathname)
  ) {
    return NextResponse.json(
      {
        error: 'Tài khoản Giám đốc / Ban kiểm soát chỉ có quyền xem dữ liệu, không được phép thực hiện thao tác chỉnh sửa.',
      },
      { status: 403 }
    );
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|images/|js/|logo-).*)',
  ],
};
