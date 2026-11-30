import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { verifyToken } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { createGoogleOAuthClient, DRIVE_SCOPE } from '@/lib/google-drive-oauth';
import { encryptToken } from '@/lib/token-crypto';

export async function GET(req: Request) {
  const resultUrl = new URL('/contracts', req.url);
  const cookieStore = await cookies();
  try {
    const requestUrl = new URL(req.url);
    const code = requestUrl.searchParams.get('code');
    const state = requestUrl.searchParams.get('state');
    const oauthError = requestUrl.searchParams.get('error');
    const expectedState = cookieStore.get('drive_oauth_state')?.value;
    const companyId = cookieStore.get('drive_oauth_company')?.value;
    const sessionToken = cookieStore.get('token')?.value;
    const payload = sessionToken ? verifyToken(sessionToken) : null;

    if (oauthError) throw new Error(`Google từ chối cấp quyền: ${oauthError}`);
    if (!code || !state || state !== expectedState) throw new Error('Phiên kết nối Google Drive không hợp lệ hoặc đã hết hạn');
    if (!payload || !companyId || (!payload.isSystemAdmin && payload.activeCompanyId !== companyId)) {
      throw new Error('Bạn không có quyền kết nối Drive cho công ty này');
    }

    const client = createGoogleOAuthClient();
    const { tokens } = await client.getToken(code);
    const existing = await prisma.googleDriveConnection.findUnique({ where: { companyId } });
    const refreshToken = tokens.refresh_token || (existing?.encryptedRefreshToken ? null : undefined);
    if (refreshToken === undefined) throw new Error('Google không trả về refresh token. Hãy thu hồi quyền ứng dụng và kết nối lại.');
    client.setCredentials(tokens);
    const drive = (await import('googleapis')).google.drive({ version: 'v3', auth: client });
    const about = await drive.about.get({ fields: 'user(emailAddress,displayName)' });

    await prisma.googleDriveConnection.upsert({
      where: { companyId },
      create: {
        companyId,
        googleEmail: about.data.user?.emailAddress || null,
        encryptedAccessToken: tokens.access_token ? encryptToken(tokens.access_token) : null,
        encryptedRefreshToken: encryptToken(tokens.refresh_token!),
        tokenExpiry: tokens.expiry_date ? new Date(tokens.expiry_date) : null,
        scope: tokens.scope || DRIVE_SCOPE,
      },
      update: {
        googleEmail: about.data.user?.emailAddress || null,
        encryptedAccessToken: tokens.access_token ? encryptToken(tokens.access_token) : undefined,
        encryptedRefreshToken: tokens.refresh_token ? encryptToken(tokens.refresh_token) : undefined,
        tokenExpiry: tokens.expiry_date ? new Date(tokens.expiry_date) : undefined,
        scope: tokens.scope || DRIVE_SCOPE,
      },
    });
    resultUrl.searchParams.set('drive', 'connected');
  } catch (error: any) {
    resultUrl.searchParams.set('driveError', error.message || 'Không thể kết nối Google Drive');
  }
  const response = NextResponse.redirect(resultUrl);
  response.cookies.delete('drive_oauth_state');
  response.cookies.delete('drive_oauth_company');
  return response;
}
