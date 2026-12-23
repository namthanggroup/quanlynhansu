import { NextResponse } from 'next/server';
import {
  verifyExternalApiKey,
  findUserByIdentifier,
  handleExternalGetAccounts,
  handleExternalCreateAccount,
  handleExternalUpdateAccount,
  handleExternalPatchAccount,
  handleExternalDeleteAccount,
} from '@/lib/external-accounts';

export async function GET(req: Request) {
  const authError = verifyExternalApiKey(req);
  if (authError) return authError;

  try {
    return await handleExternalGetAccounts(req);
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error?.message || 'Lỗi khi tra cứu tài khoản.' },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  const authError = verifyExternalApiKey(req);
  if (authError) return authError;

  try {
    const body = await req.json().catch(() => ({}));
    return await handleExternalCreateAccount(req, body || {});
  } catch (error: any) {
    if (error?.code === 'P2002') {
      return NextResponse.json(
        { success: false, alreadyExists: true, error: 'Tên tài khoản / Email này đã tồn tại.' },
        { status: 409 }
      );
    }
    return NextResponse.json(
      { success: false, error: error?.message || 'Lỗi khi tạo tài khoản.' },
      { status: 500 }
    );
  }
}

export async function PUT(req: Request) {
  const authError = verifyExternalApiKey(req);
  if (authError) return authError;

  try {
    const body = await req.json().catch(() => ({}));
    const { searchParams } = new URL(req.url);
    const target = await findUserByIdentifier({
      id: body?.id || searchParams.get('id'),
      username:
        body?.targetUsername ||
        searchParams.get('username') ||
        searchParams.get('email') ||
        body?.username ||
        body?.email,
      employeeCode:
        body?.targetEmployeeCode ||
        searchParams.get('maNhanVien') ||
        searchParams.get('employeeCode') ||
        body?.maNhanVien ||
        body?.employeeCode ||
        body?.msnv,
    });

    if (!target) {
      return NextResponse.json(
        {
          success: false,
          error:
            'Không tìm thấy tài khoản cần sửa (Truyền id / username / maNhanVien hoặc gọi PUT /api/external/accounts/<identifier>).',
        },
        { status: 404 }
      );
    }

    return await handleExternalUpdateAccount(req, target, body || {});
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error?.message || 'Lỗi khi cập nhật tài khoản.' },
      { status: 500 }
    );
  }
}

export async function PATCH(req: Request) {
  const authError = verifyExternalApiKey(req);
  if (authError) return authError;

  try {
    const body = await req.json().catch(() => ({}));
    const { searchParams } = new URL(req.url);
    const target = await findUserByIdentifier({
      id: body?.id || searchParams.get('id'),
      username:
        body?.username ||
        body?.email ||
        body?.tenDangNhap ||
        searchParams.get('username') ||
        searchParams.get('email'),
      employeeCode:
        body?.maNhanVien ||
        body?.employeeCode ||
        body?.msnv ||
        searchParams.get('maNhanVien') ||
        searchParams.get('employeeCode'),
    });

    if (!target) {
      return NextResponse.json(
        {
          success: false,
          error:
            'Không tìm thấy tài khoản cần thao tác (Truyền id / username / maNhanVien hoặc gọi PATCH /api/external/accounts/<identifier>).',
        },
        { status: 404 }
      );
    }

    return await handleExternalPatchAccount(req, target, body || {});
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error?.message || 'Lỗi khi thao tác trạng thái / mật khẩu tài khoản.' },
      { status: 500 }
    );
  }
}

export async function DELETE(req: Request) {
  const authError = verifyExternalApiKey(req);
  if (authError) return authError;

  try {
    const { searchParams } = new URL(req.url);
    const body = await req.json().catch(() => ({}));
    const target = await findUserByIdentifier({
      id: searchParams.get('id') || body?.id,
      username:
        searchParams.get('username') ||
        searchParams.get('email') ||
        body?.username ||
        body?.email,
      employeeCode:
        searchParams.get('maNhanVien') ||
        searchParams.get('employeeCode') ||
        searchParams.get('msnv') ||
        body?.maNhanVien ||
        body?.employeeCode ||
        body?.msnv,
    });

    if (!target) {
      return NextResponse.json(
        {
          success: false,
          error:
            'Không tìm thấy tài khoản cần xóa (Truyền ?username=... / ?maNhanVien=... / ?id=... hoặc gọi DELETE /api/external/accounts/<identifier>).',
        },
        { status: 404 }
      );
    }

    const mode = (searchParams.get('mode') || body?.mode || '').toLowerCase();
    return await handleExternalDeleteAccount(req, target, {
      soft: mode === 'soft' || mode === 'lock',
      body,
    });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error?.message || 'Lỗi khi xóa tài khoản.' },
      { status: 500 }
    );
  }
}
