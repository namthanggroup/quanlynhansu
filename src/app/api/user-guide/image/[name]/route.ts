import fs from 'fs';
import path from 'path';
import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { verifyToken } from '@/lib/auth';

export const dynamic = 'force-dynamic';

const SAFE_NAME_RE = /^[a-z0-9_]+\.(jpg|jpeg|png)$/i;

export async function GET(
  _request: Request,
  context: { params: Promise<{ name: string }> }
) {
  const token = (await cookies()).get('token')?.value;
  const payload = token ? verifyToken(token) : null;
  if (!payload) {
    return NextResponse.json({ error: 'Phiên đăng nhập đã hết hạn' }, { status: 401 });
  }

  const { name } = await context.params;
  if (!name || !SAFE_NAME_RE.test(name)) {
    return NextResponse.json({ error: 'Tên hình ảnh không hợp lệ' }, { status: 400 });
  }

  const imgPath = path.join(process.cwd(), 'Tai_Lieu_Huong_Dan', 'images', name);
  if (!fs.existsSync(imgPath)) {
    return NextResponse.json({ error: 'Không tìm thấy hình minh họa' }, { status: 404 });
  }

  const buf = fs.readFileSync(imgPath);
  const contentType = name.toLowerCase().endsWith('.png') ? 'image/png' : 'image/jpeg';

  return new NextResponse(buf, {
    status: 200,
    headers: {
      'Content-Type': contentType,
      'Cache-Control': 'private, max-age=86400',
    },
  });
}
