import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import {
  verifyToken,
  isDirectorRole,
  isMarketingRole,
  isSystemAdminAllScope,
  getEffectiveCompanyId,
  getAllowedBranchIdsForUser,
} from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { writeAuditLog } from '@/lib/audit-log';

const DEFAULT_INTERNAL_CONTRACT_API_URL = 'http://127.0.0.1:3006/api/external/accounts';
const PUBLIC_FALLBACK_CONTRACT_API_URL = 'https://tracuu.taxinamthang.vn/api/external/accounts';

function getContractAppConfig() {
  const apiUrl = (process.env.CONTRACT_APP_API_URL || DEFAULT_INTERNAL_CONTRACT_API_URL).trim();
  const apiKey = (process.env.CONTRACT_APP_API_KEY || '').trim();
  return { apiUrl, apiKey };
}

async function fetchContractAppEndpoint(
  urlBuilder: (baseUrl: string) => string,
  init: RequestInit
): Promise<Response> {
  const { apiUrl } = getContractAppConfig();
  try {
    return await fetch(urlBuilder(apiUrl), {
      ...init,
      cache: 'no-store',
      signal: AbortSignal.timeout(12000),
    });
  } catch (err) {
    const isLocalLoopback =
      apiUrl.startsWith('http://127.0.0.1') || apiUrl.startsWith('http://localhost');
    if (isLocalLoopback) {
      return await fetch(urlBuilder(PUBLIC_FALLBACK_CONTRACT_API_URL), {
        ...init,
        cache: 'no-store',
        signal: AbortSignal.timeout(12000),
      });
    }
    throw err;
  }
}

async function authorizeAndLoadEmployee(employeeId: string, requireWrite: boolean) {
  const cookieStore = await cookies();
  const token = cookieStore.get('token')?.value;
  const payload = token ? verifyToken(token) : null;

  if (!payload) {
    return {
      errorResponse: NextResponse.json({ error: 'Phiên đăng nhập đã hết hạn' }, { status: 401 }),
    };
  }

  if (isMarketingRole(payload)) {
    return {
      errorResponse: NextResponse.json(
        { error: 'Tài khoản Marketing không có quyền thao tác hồ sơ nhân viên.' },
        { status: 403 }
      ),
    };
  }

  if (requireWrite && isDirectorRole(payload)) {
    return {
      errorResponse: NextResponse.json(
        { error: 'Tài khoản Giám đốc / Ban kiểm soát không có quyền tạo tài khoản Hợp đồng.' },
        { status: 403 }
      ),
    };
  }

  const employee = await prisma.employee.findUnique({
    where: { id: employeeId },
    select: {
      id: true,
      companyId: true,
      branchId: true,
      employeeCode: true,
      fullName: true,
      phone: true,
      email: true,
      status: true,
    },
  });

  if (!employee) {
    return {
      errorResponse: NextResponse.json({ error: 'Không tìm thấy nhân viên' }, { status: 404 }),
    };
  }

  if (!payload.isSystemAdmin && !payload.canViewAllCompanies && !isSystemAdminAllScope(payload)) {
    const effectiveCompanyId = getEffectiveCompanyId(payload);
    if (effectiveCompanyId && effectiveCompanyId !== 'ALL' && employee.companyId !== effectiveCompanyId) {
      return {
        errorResponse: NextResponse.json(
          { error: 'Bạn không có quyền thao tác trên nhân viên thuộc đơn vị khác.' },
          { status: 403 }
        ),
      };
    }

    const allowedBranchIds = await getAllowedBranchIdsForUser(prisma, payload, employee.companyId);
    if (
      allowedBranchIds.length > 0 &&
      (!employee.branchId || !allowedBranchIds.includes(employee.branchId))
    ) {
      return {
        errorResponse: NextResponse.json(
          { error: 'Bạn không có quyền thao tác trên nhân viên thuộc chi nhánh khác.' },
          { status: 403 }
        ),
      };
    }
  }

  const msnv = String(employee.employeeCode || '').trim().toUpperCase();
  if (!msnv) {
    return {
      errorResponse: NextResponse.json(
        { error: 'Nhân viên chưa có mã nhân viên để kiểm tra / tạo tài khoản Hợp đồng.' },
        { status: 400 }
      ),
    };
  }

  return { payload, employee, msnv };
}

export async function GET(_req: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  try {
    const auth = await authorizeAndLoadEmployee(params.id, false);
    if ('errorResponse' in auth) return auth.errorResponse;

    const { apiKey } = getContractAppConfig();
    if (!apiKey) {
      return NextResponse.json(
        { error: 'Chưa cấu hình CONTRACT_APP_API_KEY trên máy chủ Nhân sự.' },
        { status: 500 }
      );
    }

    const upstreamRes = await fetchContractAppEndpoint(
      (baseUrl) => `${baseUrl}?maNhanVien=${encodeURIComponent(auth.msnv)}`,
      {
        method: 'GET',
        headers: {
          'x-api-key': apiKey,
          Accept: 'application/json',
        },
      }
    );

    const data = await upstreamRes.json().catch(() => null);
    if (!upstreamRes.ok) {
      return NextResponse.json(
        {
          success: false,
          error:
            data?.error ||
            data?.message ||
            `Hệ thống Đăng ký hợp đồng phản hồi lỗi (HTTP ${upstreamRes.status}).`,
        },
        { status: upstreamRes.status >= 400 && upstreamRes.status < 600 ? upstreamRes.status : 502 }
      );
    }

    return NextResponse.json({
      success: true,
      exists: Boolean(data?.exists),
      employeeCode: auth.msnv,
      account: data?.account || null,
    });
  } catch (error: any) {
    return NextResponse.json(
      {
        success: false,
        error:
          error?.message || 'Không thể kết nối tới hệ thống Đăng ký hợp đồng (tracuu.taxinamthang.vn).',
      },
      { status: 502 }
    );
  }
}

export async function POST(req: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  try {
    const auth = await authorizeAndLoadEmployee(params.id, true);
    if ('errorResponse' in auth) return auth.errorResponse;

    const { payload, employee, msnv } = auth;
    const { apiKey } = getContractAppConfig();
    if (!apiKey) {
      return NextResponse.json(
        { error: 'Chưa cấu hình CONTRACT_APP_API_KEY trên máy chủ Nhân sự.' },
        { status: 500 }
      );
    }

    const actorLabel = payload.fullName || payload.email || 'Hệ thống';
    const requestPayload = {
      maNhanVien: msnv,
      hoTen: String(employee.fullName || '').trim(),
      soDienThoai: String(employee.phone || '').trim(),
      email: String(employee.email || '').trim(),
      vaiTro: 'taixe',
      matKhau: '123123',
      nguoiTao: `Nhân sự - ${actorLabel}`,
    };

    const upstreamRes = await fetchContractAppEndpoint((baseUrl) => baseUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
        Accept: 'application/json',
      },
      body: JSON.stringify(requestPayload),
    });

    const data = await upstreamRes.json().catch(() => null);

    if (upstreamRes.status === 409 || data?.alreadyExists === true) {
      return NextResponse.json(
        {
          success: false,
          alreadyExists: true,
          employeeCode: msnv,
          message: `Nhân viên ${msnv} đã có tài khoản Hợp đồng trước đó`,
          error: data?.error || `Nhân viên ${msnv} đã có tài khoản Hợp đồng trước đó`,
          account: data?.account || null,
        },
        { status: 409 }
      );
    }

    if (upstreamRes.status === 201 || (upstreamRes.ok && data?.success)) {
      const defaultPassword = data?.account?.mat_khau_khoi_tao || '123123';

      writeAuditLog({
        userId: payload.userId,
        companyId: employee.companyId,
        action: 'CREATE_CONTRACT_ACCOUNT',
        module: 'EMPLOYEE',
        recordId: employee.id,
        details: {
          message: `Tạo tài khoản App Đăng ký Hợp đồng cho nhân viên ${employee.fullName} (${msnv}) — Vai trò: Tài xế (taixe)`,
          employeeCode: msnv,
          fullName: employee.fullName,
          contractAppUsername: msnv,
          contractAppRole: data?.account?.vai_tro || 'taixe',
        },
        req,
      });

      return NextResponse.json(
        {
          success: true,
          alreadyExists: false,
          employeeCode: msnv,
          defaultPassword,
          message: `Đã tạo tài khoản Hợp đồng thành công (Tên đăng nhập: ${msnv} · Mật khẩu mặc định: ${defaultPassword})`,
          account: data?.account || null,
        },
        { status: 201 }
      );
    }

    return NextResponse.json(
      {
        success: false,
        error:
          data?.error ||
          data?.message ||
          `Không thể tạo tài khoản Hợp đồng (HTTP ${upstreamRes.status}).`,
      },
      { status: upstreamRes.status >= 400 && upstreamRes.status < 600 ? upstreamRes.status : 502 }
    );
  } catch (error: any) {
    return NextResponse.json(
      {
        success: false,
        error:
          error?.message || 'Lỗi kết nối khi tạo tài khoản trên hệ thống Đăng ký hợp đồng.',
      },
      { status: 502 }
    );
  }
}
