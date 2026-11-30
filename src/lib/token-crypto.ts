import crypto from 'crypto';

function getKey() {
  const secret = process.env.DRIVE_TOKEN_ENCRYPTION_KEY || process.env.JWT_SECRET;
  if (!secret) throw new Error('Thiếu DRIVE_TOKEN_ENCRYPTION_KEY hoặc JWT_SECRET');
  return crypto.createHash('sha256').update(secret).digest();
}

export function encryptToken(value: string): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', getKey(), iv);
  const encrypted = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('hex')}.${tag.toString('hex')}.${encrypted.toString('hex')}`;
}

export function decryptToken(value: string): string {
  const [ivHex, tagHex, encryptedHex] = value.split('.');
  if (!ivHex || !tagHex || !encryptedHex) throw new Error('Token Google Drive không hợp lệ');
  const decipher = crypto.createDecipheriv('aes-256-gcm', getKey(), Buffer.from(ivHex, 'hex'));
  decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
  return Buffer.concat([decipher.update(Buffer.from(encryptedHex, 'hex')), decipher.final()]).toString('utf8');
}
