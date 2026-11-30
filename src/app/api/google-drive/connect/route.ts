import crypto from 'crypto';
import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { verifyToken } from '@/lib/auth';
import { createGoogleOAuthClient, DRIVE_SCOPE } from '@/lib/google-drive-oauth';

export async function GET() {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get('token')?.value;
    const payload = token ? verifyToken(token) : null;
    if (!payload?.activeCompanyId) return NextResponse.redirect(new URL('/login', 'http://localhost:3000'));

    const state = crypto.randomBytes(32).toString('hex');
    const client = createGoogleOAuthClient();
    const authorizationUrl = client.generateAuthUrl({
      access_type: 'offline',
      prompt: 'consent',
      include_granted_scopes: true,
      scope: [DRIVE_SCOPE],
      state,
    });
    const response = NextResponse.redirect(authorizationUrl);
    const secure = process.env.NODE_ENV === 'production';
    response.cookies.set('drive_oauth_state', state, { httpOnly: true, sameSite: 'lax', secure, path: '/', maxAge: 600 });
    response.cookies.set('drive_oauth_company', payload.activeCompanyId, { httpOnly: true, sameSite: 'lax', secure, path: '/', maxAge: 600 });
    return response;
  } catch (error: any) {
    const url = new URL('/contracts', 'http://localhost:3000');
    url.searchParams.set('driveError', error.message || 'Không thể bắt đầu kết nối Google Drive');
    return NextResponse.redirect(url);
  }
}
