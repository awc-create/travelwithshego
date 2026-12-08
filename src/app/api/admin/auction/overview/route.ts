// src/app/api/admin/auction/overview/route.ts
import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireAdmin } from '@/lib/adminAuth';
import { LIVE_BID_WHERE, auctionPhase } from '@/lib/auction/core';

export const dynamic = 'force-dynamic';

export async function GET() {
  const denied = await requireAdmin();
  if (denied) return denied;

  try {
    const items = await prisma.auctionItem.findMany({ orderBy: { sortOrder: 'asc' } });
    if (!items.length) return NextResponse.json([]);

    const ids = items.map((i) => i.id);

    const [live, pending, winners] = await Promise.all([
      prisma.auctionBid.groupBy({
        by: ['auctionItemId'],
        where: { auctionItemId: { in: ids }, ...LIVE_BID_WHERE },
        _max: { amountPence: true, createdAt: true },
        _count: { _all: true },
      }),
      prisma.auctionBid.groupBy({
        by: ['auctionItemId'],
        where: { auctionItemId: { in: ids }, confirmedAt: null },
        _count: { _all: true },
      }),
      prisma.auctionBid.findMany({
        where: { auctionItemId: { in: ids }, isWinner: true, voidedAt: null },
        select: { auctionItemId: true, email: true, name: true, amountPence: true, paidAt: true },
      }),
    ]);

    const liveMap = new Map(live.map((r) => [r.auctionItemId, r]));
    const pendingMap = new Map(pending.map((r) => [r.auctionItemId, r._count._all]));
    const winnerMap = new Map(winners.map((w) => [w.auctionItemId, w]));
    const now = new Date();

    return NextResponse.json(
      items.map((item) => {
        const stats = liveMap.get(item.id);
        const winner = winnerMap.get(item.id);
        return {
          id: item.id,
          slug: item.slug,
          title: item.title,
          imageUrl: item.imageUrl,
          pricePence: item.pricePence,
          minIncrementPence: item.minIncrementPence,
          active: item.active,
          closed: item.closed,
          phase: auctionPhase(item, now),
          sortOrder: item.sortOrder,
          startsAt: item.startsAt?.toISOString() ?? null,
          endsAt: item.endsAt?.toISOString() ?? null,
          closedAt: item.closedAt?.toISOString() ?? null,
          winnerNotifiedAt: item.winnerNotifiedAt?.toISOString() ?? null,
          highestBidPence: stats?._max.amountPence ?? null,
          bidCount: stats?._count._all ?? 0,
          pendingCount: pendingMap.get(item.id) ?? 0,
          lastBidAt: stats?._max.createdAt?.toISOString() ?? null,
          winner: winner
            ? {
                email: winner.email,
                name: winner.name,
                amountPence: winner.amountPence,
                paidAt: winner.paidAt?.toISOString() ?? null,
              }
            : null,
        };
      })
    );
  } catch (err) {
    console.error('[ADMIN_AUCTION_OVERVIEW_ERROR]', err);
    return NextResponse.json({ error: 'Failed to load auction overview' }, { status: 500 });
  }
}
