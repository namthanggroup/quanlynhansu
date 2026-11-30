import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { verifyToken } from '@/lib/auth';
import { writeAuditLog } from '@/lib/audit-log';

export async function POST(req: Request) {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get('token')?.value;
    const payload = token ? verifyToken(token) : null;
    if (payload?.userId) {
      writeAuditLog({
        userId: payload.userId,
        companyId: payload.activeCompanyId || null,
        action: 'LOGOUT',
        module: 'AUTH',
        recordId: payload.userId,
        details: {
          message: `Đăng xuất khỏi hệ thống (${payload.email})`,
          email: payload.email,
        },
        req,
      });
    }
  } catch {
    // ignore
  }
  const response = NextResponse.json({ success: true });
  response.cookies.delete('token');
  response.cookies.delete('nt_pending_device');
  response.cookies.delete('nt_admin_2fa_challenge');
  return response;
}
