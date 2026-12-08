// src/app/api/admin/auction/bids/route.ts
import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireAdmin } from '@/lib/adminAuth';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const denied = await requireAdmin();
  if (denied) return denied;

  try {
    const itemId = req.nextUrl.searchParams.get('itemId');
    if (!itemId) {
      return NextResponse.json({ error: 'Missing itemId query parameter' }, { status: 400 });
    }

    const item = await prisma.auctionItem.findUnique({
      where: { id: itemId },
      select: { id: true, title: true, slug: true, closed: true, endsAt: true },
    });
    if (!item) return NextResponse.json({ error: 'Auction item not found' }, { status: 404 });

    const bids = await prisma.auctionBid.findMany({
      where: { auctionItemId: itemId },
      orderBy: [{ amountPence: 'desc' }, { createdAt: 'asc' }],
    });

    return NextResponse.json({
      itemId: item.id,
      itemTitle: item.title,
      slug: item.slug,
      closed: item.closed,
      endsAt: item.endsAt?.toISOString() ?? null,
      bids: bids.map((b) => ({
        id: b.id,
        amountPence: b.amountPence,
        email: b.email,
        name: b.name,
        isWinner: b.isWinner,
        status: b.voidedAt ? 'voided' : b.confirmedAt ? 'confirmed' : 'unconfirmed',
        paidAt: b.paidAt?.toISOString() ?? null,
        createdAt: b.createdAt.toISOString(),
      })),
    });
  } catch (err) {
    console.error('[ADMIN_AUCTION_BIDS_ERROR]', err);
    return NextResponse.json({ error: 'Failed to load bids' }, { status: 500 });
  }
}
