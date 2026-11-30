import { google } from 'googleapis';
import fs from 'node:fs';
import { prisma } from '@/lib/prisma';
import { decryptToken, encryptToken } from '@/lib/token-crypto';

export const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive';

export function getOAuthRedirectUri() {
  return process.env.GOOGLE_OAUTH_REDIRECT_URI || 'http://localhost:3000/api/google-drive/callback';
}

type OAuthClientFile = {
  web?: {
    client_id?: string;
    client_secret?: string;
    redirect_uris?: string[];
  };
};

function getOAuthCredentials() {
  if (process.env.GOOGLE_OAUTH_CLIENT_ID && process.env.GOOGLE_OAUTH_CLIENT_SECRET) {
    return {
      clientId: process.env.GOOGLE_OAUTH_CLIENT_ID.trim(),
      clientSecret: process.env.GOOGLE_OAUTH_CLIENT_SECRET.trim(),
    };
  }

  const credentialsFile = process.env.GOOGLE_OAUTH_CLIENT_FILE;
  if (!credentialsFile || !fs.existsSync(credentialsFile)) return null;

  const credentials = JSON.parse(fs.readFileSync(credentialsFile, 'utf8')) as OAuthClientFile;
  if (!credentials.web?.client_id || !credentials.web.client_secret) return null;

  return {
    clientId: credentials.web.client_id,
    clientSecret: credentials.web.client_secret,
  };
}

export function isGoogleOAuthConfigured() {
  try {
    return Boolean(getOAuthCredentials());
  } catch {
    return false;
  }
}

export function hasEnvRefreshToken() {
  return Boolean(
    process.env.GOOGLE_OAUTH_CLIENT_ID &&
      process.env.GOOGLE_OAUTH_CLIENT_SECRET &&
      process.env.GOOGLE_OAUTH_REFRESH_TOKEN
  );
}

export function createGoogleOAuthClient() {
  const credentials = getOAuthCredentials();
  if (!credentials) throw new Error('Chưa cấu hình OAuth Client cho Google Drive');
  return new google.auth.OAuth2(credentials.clientId, credentials.clientSecret, getOAuthRedirectUri());
}

export function getDefaultOAuthDriveService() {
  const refreshToken = process.env.GOOGLE_OAUTH_REFRESH_TOKEN?.trim();
  if (!refreshToken) return null;
  const credentials = getOAuthCredentials();
  if (!credentials) return null;

  const client = new google.auth.OAuth2(
    credentials.clientId,
    credentials.clientSecret,
    getOAuthRedirectUri()
  );
  client.setCredentials({
    refresh_token: refreshToken,
  });
  return google.drive({ version: 'v3', auth: client });
}

export async function getCompanyDriveService(companyId?: string) {
  if (companyId) {
    try {
      const connection = await prisma.googleDriveConnection.findUnique({ where: { companyId } });
      if (connection) {
        const client = createGoogleOAuthClient();
        client.setCredentials({
          access_token: connection.encryptedAccessToken ? decryptToken(connection.encryptedAccessToken) : undefined,
          refresh_token: decryptToken(connection.encryptedRefreshToken),
          expiry_date: connection.tokenExpiry?.getTime(),
          scope: connection.scope || DRIVE_SCOPE,
        });
        client.on('tokens', (tokens) => {
          prisma.googleDriveConnection
            .update({
              where: { companyId },
              data: {
                encryptedAccessToken: tokens.access_token ? encryptToken(tokens.access_token) : undefined,
                encryptedRefreshToken: tokens.refresh_token ? encryptToken(tokens.refresh_token) : undefined,
                tokenExpiry: tokens.expiry_date ? new Date(tokens.expiry_date) : undefined,
                scope: tokens.scope || undefined,
              },
            })
            .catch((error) => console.error('Không thể lưu token Google Drive mới:', error));
        });
        return google.drive({ version: 'v3', auth: client });
      }
    } catch (e) {
      console.warn('Không thể tải kết nối Google Drive theo công ty, chuyển sang cấu hình mặc định:', e);
    }
  }

  return getDefaultOAuthDriveService();
}
