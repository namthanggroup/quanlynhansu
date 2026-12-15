import fs from 'fs';
import path from 'path';
import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { verifyToken } from '@/lib/auth';

export const dynamic = 'force-dynamic';

const BASE_NAME = 'Tai_Lieu_Huong_Dan_Su_Dung_Quan_Ly_Nhan_Su_Nam_Thang';

export async function GET(request: Request) {
  const token = (await cookies()).get('token')?.value;
  const payload = token ? verifyToken(token) : null;
  if (!payload) {
    return NextResponse.json({ error: 'Phiên đăng nhập đã hết hạn' }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const fmt = searchParams.get('format') === 'docx' ? 'docx' : 'pdf';
  const fileName = `${BASE_NAME}.${fmt}`;
  const filePath = path.join(process.cwd(), 'Tai_Lieu_Huong_Dan', fileName);

  if (!fs.existsSync(filePath)) {
    return NextResponse.json({ error: 'Không tìm thấy tệp tài liệu hướng dẫn trên máy chủ' }, { status: 404 });
  }

  const fileBuf = fs.readFileSync(filePath);
  const contentType =
    fmt === 'docx'
      ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
      : 'application/pdf';

  return new NextResponse(fileBuf, {
    status: 200,
    headers: {
      'Content-Type': contentType,
      'Content-Disposition': `attachment; filename="${fileName}"`,
      'Cache-Control': 'no-store',
    },
  });
}
