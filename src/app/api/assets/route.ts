import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { verifyToken } from '@/lib/auth';
import { prisma } from '@/lib/prisma';

export async function GET(req: Request) {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get('token')?.value;
    const payload = token ? verifyToken(token) : null;

    const companyId = payload?.activeCompanyId;
    if (!companyId) return NextResponse.json([]);
    const branchId = new URL(req.url).searchParams.get('branchId');
    if (!branchId) return NextResponse.json([]);
    const branch = await prisma.branch.findFirst({ where: { id: branchId, companyId, status: 'ACTIVE' } });
    if (!branch) return NextResponse.json({ error: 'Chi nhánh không thuộc công ty đang chọn' }, { status: 400 });

    const assets = await prisma.asset.findMany({
      where: { companyId, branchId },
      include: {
        currentHolder: true,
        handovers: { include: { employee: true } },
      },
      orderBy: { createdAt: 'desc' },
    });

    return NextResponse.json(assets);
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get('token')?.value;
    const payload = token ? verifyToken(token) : null;

    if (!payload?.activeCompanyId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const companyId = payload.activeCompanyId;
    const { assetCode, assetName, categoryId, serialNumber, purchaseDate, purchaseCost, location, branchId } = await req.json();
    const branch = await prisma.branch.findFirst({ where: { id: branchId, companyId, status: 'ACTIVE' } });
    if (!branch) return NextResponse.json({ error: 'Vui lòng chọn chi nhánh hợp lệ' }, { status: 400 });

    const asset = await prisma.asset.create({
      data: {
        companyId,
        branchId,
        assetCode: assetCode.toUpperCase().trim(),
        assetName: assetName.trim(),
        categoryId: categoryId || null,
        serialNumber,
        purchaseDate,
        purchaseCost: parseFloat(purchaseCost || 0),
        location,
        status: 'IN_STOCK',
      },
    });

    return NextResponse.json(asset);
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
