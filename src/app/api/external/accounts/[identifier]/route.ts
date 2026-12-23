import { NextResponse } from 'next/server';
import {
  verifyExternalApiKey,
  findUserByIdentifier,
  formatExternalAccount,
  handleExternalUpdateAccount,
  handleExternalPatchAccount,
  handleExternalDeleteAccount,
} from '@/lib/external-accounts';

export async function GET(
  req: Request,
  props: { params: Promise<{ identifier: string }> }
) {
  const authError = verifyExternalApiKey(req);
  if (authError) return authError;

  try {
    const { identifier } = await props.params;
    const decoded = decodeURIComponent(identifier || '').trim();
    const target = await findUserByIdentifier({ identifier: decoded });

    if (!target) {
      return NextResponse.json(
        {
          success: true,
          exists: false,
          account: null,
        },
        { status: 200 }
      );
    }

    return NextResponse.json({
      success: true,
      exists: true,
      account: await formatExternalAccount(target),
    });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error?.message || 'Lỗi khi tra cứu tài khoản.' },
      { status: 500 }
    );
  }
}

export async function PUT(
  req: Request,
  props: { params: Promise<{ identifier: string }> }
) {
  const authError = verifyExternalApiKey(req);
  if (authError) return authError;

  try {
    const { identifier } = await props.params;
    const decoded = decodeURIComponent(identifier || '').trim();
    const target = await findUserByIdentifier({ identifier: decoded });
    if (!target) {
      return NextResponse.json(
        { success: false, error: `Không tìm thấy tài khoản "${decoded}".` },
        { status: 404 }
      );
    }

    const body = await req.json().catch(() => ({}));
    return await handleExternalUpdateAccount(req, target, body || {});
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error?.message || 'Lỗi khi cập nhật tài khoản.' },
      { status: 500 }
    );
  }
}

export async function PATCH(
  req: Request,
  props: { params: Promise<{ identifier: string }> }
) {
  const authError = verifyExternalApiKey(req);
  if (authError) return authError;

  try {
    const { identifier } = await props.params;
    const decoded = decodeURIComponent(identifier || '').trim();
    const target = await findUserByIdentifier({ identifier: decoded });
    if (!target) {
      return NextResponse.json(
        { success: false, error: `Không tìm thấy tài khoản "${decoded}".` },
        { status: 404 }
      );
    }

    const body = await req.json().catch(() => ({}));
    return await handleExternalPatchAccount(req, target, body || {});
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error?.message || 'Lỗi khi thao tác tài khoản.' },
      { status: 500 }
    );
  }
}

export async function DELETE(
  req: Request,
  props: { params: Promise<{ identifier: string }> }
) {
  const authError = verifyExternalApiKey(req);
  if (authError) return authError;

  try {
    const { identifier } = await props.params;
    const decoded = decodeURIComponent(identifier || '').trim();
    const target = await findUserByIdentifier({ identifier: decoded });
    if (!target) {
      return NextResponse.json(
        { success: false, error: `Không tìm thấy tài khoản "${decoded}".` },
        { status: 404 }
      );
    }

    const { searchParams } = new URL(req.url);
    const body = await req.json().catch(() => ({}));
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
