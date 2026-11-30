import fs from 'fs';
import path from 'path';
import { Readable } from 'stream';
import { google } from 'googleapis';
import { getCompanyDriveService } from '@/lib/google-drive-oauth';

const UPLOADS_DIR = path.join(process.cwd(), 'uploads');

if (!fs.existsSync(UPLOADS_DIR)) {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

export interface FileSaveResult {
  driveFileId: string;
  filePathOrUrl: string;
  fileSize: number;
}

export class StorageProvider {
  private static async getDriveService(companyId?: string) {
    try {
      const oauthDrive = await getCompanyDriveService(companyId);
      if (oauthDrive) return oauthDrive;

      const credentialFile = process.env.GOOGLE_APPLICATION_CREDENTIALS;
      if (credentialFile && fs.existsSync(credentialFile)) {
        const auth = new google.auth.GoogleAuth({
          keyFile: credentialFile,
          scopes: ['https://www.googleapis.com/auth/drive'],
        });
        return google.drive({ version: 'v3', auth });
      }

      if (process.env.GOOGLE_DRIVE_CLIENT_EMAIL && process.env.GOOGLE_DRIVE_PRIVATE_KEY) {
        const auth = new google.auth.JWT({
          email: process.env.GOOGLE_DRIVE_CLIENT_EMAIL,
          key: process.env.GOOGLE_DRIVE_PRIVATE_KEY?.replace(/\\n/g, '\n'),
          scopes: ['https://www.googleapis.com/auth/drive'],
        });
        return google.drive({ version: 'v3', auth });
      }

      return null;
    } catch (e) {
      console.error('Failed to initialize Google Drive client:', e);
      return null;
    }
  }

  static async uploadFile(
    companyId: string,
    moduleName: string,
    fileName: string,
    fileBuffer: Buffer,
    mimeType: string
  ): Promise<FileSaveResult> {
    const drive = await this.getDriveService(companyId);
    const folderId = process.env.GOOGLE_DRIVE_FOLDER_ID?.trim();

    if (drive) {
      const targetName = `${companyId}_${moduleName}_${fileName}`;
      try {
        const response = await drive.files.create({
          requestBody: {
            name: targetName,
            parents: folderId ? [folderId] : undefined,
          },
          media: {
            mimeType,
            body: Readable.from(fileBuffer),
          },
          fields: 'id',
          supportsAllDrives: true,
        });
        return {
          driveFileId: response.data.id || `gdrive_${Date.now()}`,
          filePathOrUrl: `gdrive://${response.data.id}`,
          fileSize: fileBuffer.length,
        };
      } catch (err: any) {
        // Nếu thư mục GOOGLE_DRIVE_FOLDER_ID chưa được chia sẻ cho tài khoản OAuth này, thử upload trực tiếp lên thư mục gốc Drive
        if (folderId) {
          try {
            const fallbackResponse = await drive.files.create({
              requestBody: {
                name: targetName,
              },
              media: {
                mimeType,
                body: Readable.from(fileBuffer),
              },
              fields: 'id',
              supportsAllDrives: true,
            });
            return {
              driveFileId: fallbackResponse.data.id || `gdrive_${Date.now()}`,
              filePathOrUrl: `gdrive://${fallbackResponse.data.id}`,
              fileSize: fileBuffer.length,
            };
          } catch (retryErr) {
            console.warn('Google Drive API upload (root fallback) failed, falling back to Local Storage:', retryErr);
          }
        } else {
          console.warn('Google Drive API upload failed, falling back to Local Storage:', err);
        }
      }
    }

    // Local Storage Fallback
    const companyDir = path.join(UPLOADS_DIR, companyId, moduleName);
    if (!fs.existsSync(companyDir)) {
      fs.mkdirSync(companyDir, { recursive: true });
    }
    const fileId = `local_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`;
    const savedPath = path.join(companyDir, `${fileId}_${fileName}`);
    fs.writeFileSync(savedPath, fileBuffer);

    return {
      driveFileId: fileId,
      filePathOrUrl: savedPath,
      fileSize: fileBuffer.length,
    };
  }

  static async downloadFile(
    driveFileId: string,
    companyId?: string,
    moduleName?: string,
    fileName?: string
  ): Promise<Buffer> {
    if (driveFileId.startsWith('local_')) {
      if (!companyId || !moduleName || !fileName) throw new Error('Thiếu thông tin tệp lưu cục bộ');
      const localPath = this.getLocalFilePath(companyId, moduleName, driveFileId, fileName);
      if (!localPath) throw new Error('Không tìm thấy tệp mẫu');
      return fs.readFileSync(localPath);
    }

    const drive = await this.getDriveService(companyId);
    if (!drive) throw new Error('Google Drive chưa được cấu hình');
    const response = await drive.files.get(
      { fileId: driveFileId, alt: 'media', supportsAllDrives: true },
      { responseType: 'arraybuffer' }
    );
    return Buffer.from(response.data as ArrayBuffer);
  }

  static getLocalFilePath(companyId: string, moduleName: string, driveFileId: string, fileName: string): string | null {
    const companyDir = path.join(UPLOADS_DIR, companyId, moduleName);
    const targetPath = path.join(companyDir, `${driveFileId}_${fileName}`);
    if (fs.existsSync(targetPath)) {
      return targetPath;
    }
    const allDir = path.join(UPLOADS_DIR, 'ALL', moduleName);
    const allTargetPath = path.join(allDir, `${driveFileId}_${fileName}`);
    if (fs.existsSync(allTargetPath)) {
      return allTargetPath;
    }
    return null;
  }
}
