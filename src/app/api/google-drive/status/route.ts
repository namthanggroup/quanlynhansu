import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { verifyToken } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { hasEnvRefreshToken, isGoogleOAuthConfigured } from '@/lib/google-drive-oauth';

async function getContext() {
  const token = (await cookies()).get('token')?.value;
  const payload = token ? verifyToken(token) : null;
  return { payload, companyId: payload?.activeCompanyId };
}

export async function GET() {
  const { payload, companyId } = await getContext();
  if (!payload || !companyId) return NextResponse.json({ error: 'Phiên đăng nhập đã hết hạn' }, { status: 401 });
  const connection = await prisma.googleDriveConnection.findUnique({ where: { companyId } });
  const envOAuthConnected = hasEnvRefreshToken();
  const hasServiceAccount = Boolean(
    process.env.GOOGLE_APPLICATION_CREDENTIALS ||
      (process.env.GOOGLE_DRIVE_CLIENT_EMAIL && process.env.GOOGLE_DRIVE_PRIVATE_KEY)
  );
  return NextResponse.json({
    configured: isGoogleOAuthConfigured() || envOAuthConnected || hasServiceAccount,
    connected: Boolean(connection) || envOAuthConnected || hasServiceAccount,
    googleEmail:
      connection?.googleEmail ||
      (envOAuthConnected
        ? 'namthanggroup2021@gmail.com (Group Nam Thang)'
        : hasServiceAccount
        ? 'Mặc định Tập đoàn (Google Drive Service Account)'
        : null),
    folderId: process.env.GOOGLE_DRIVE_FOLDER_ID || null,
  });
}

export async function DELETE() {
  const { payload, companyId } = await getContext();
  if (!payload || !companyId) return NextResponse.json({ error: 'Phiên đăng nhập đã hết hạn' }, { status: 401 });
  await prisma.googleDriveConnection.deleteMany({ where: { companyId } });
  return NextResponse.json({ success: true });
}
