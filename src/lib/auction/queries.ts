// src/lib/auction/queries.ts
// Read-side helpers shared by the public pages and API.
import { prisma } from '@/lib/prisma';
import {
  LEADER_ORDER,
  LIVE_BID_WHERE,
  auctionPhase,
  maskBidderName,
  minNextBidPence,
} from './core';
import type { AuctionPhase } from './core';

export type PublicAuctionItem = {
  id: string;
  slug: string;
  title: string;
  description: string;
  imageUrl: string | null;
  pricePence: number;
  minIncrementPence: number;
  highestBidPence: number | null;
  minNextBidPence: number;
  bidCount: number;
  startsAt: string | null;
  endsAt: string | null;
  phase: AuctionPhase;
  active: boolean;
  closed: boolean;
};

const ENDED_VISIBLE_DAYS = 7;

export async function getPublicAuctionItems(
  opts: { includeEnded?: boolean } = {}
): Promise<PublicAuctionItem[]> {
  const now = new Date();
  const endedCutoff = new Date(now.getTime() - ENDED_VISIBLE_DAYS * 24 * 60 * 60 * 1000);

  const items = await prisma.auctionItem.findMany({
    where: opts.includeEnded
      ? {
          active: true,
          OR: [{ closed: false }, { closedAt: { gte: endedCutoff } }],
        }
      : { active: true, closed: false },
    orderBy: [{ sortOrder: 'asc' }, { endsAt: 'asc' }],
  });
  if (!items.length) return [];

  const stats = await prisma.auctionBid.groupBy({
    by: ['auctionItemId'],
    where: { auctionItemId: { in: items.map((i) => i.id) }, ...LIVE_BID_WHERE },
    _max: { amountPence: true },
    _count: { _all: true },
  });
  const byId = new Map(stats.map((s) => [s.auctionItemId, s]));

  return items
    .map((item) => {
      const s = byId.get(item.id);
      const highest = s?._max.amountPence ?? null;
      return {
        id: item.id,
        slug: item.slug,
        title: item.title,
        description: item.description,
        imageUrl: item.imageUrl,
        pricePence: item.pricePence,
        minIncrementPence: item.minIncrementPence,
        highestBidPence: highest,
        minNextBidPence: minNextBidPence(item, highest),
        bidCount: s?._count._all ?? 0,
        startsAt: item.startsAt?.toISOString() ?? null,
        endsAt: item.endsAt?.toISOString() ?? null,
        phase: auctionPhase(item, now),
        active: item.active,
        closed: item.closed,
      };
    })
    .filter((i) => opts.includeEnded || i.phase === 'live' || i.phase === 'scheduled');
}

export async function getAuctionItemDetail(slug: string) {
  const item = await prisma.auctionItem.findUnique({ where: { slug } });
  if (!item || !item.active) return null;

  const [agg, leader] = await Promise.all([
    prisma.auctionBid.aggregate({
      where: { auctionItemId: item.id, ...LIVE_BID_WHERE },
      _max: { amountPence: true },
      _count: { _all: true },
    }),
    prisma.auctionBid.findFirst({
      where: { auctionItemId: item.id, ...LIVE_BID_WHERE },
      orderBy: LEADER_ORDER,
      select: { email: true, name: true },
    }),
  ]);

  const highest = agg._max.amountPence ?? null;
  return {
    item,
    leaderEmail: leader?.email ?? null,
    dto: {
      id: item.id,
      slug: item.slug,
      title: item.title,
      description: item.description,
      imageUrl: item.imageUrl,
      pricePence: item.pricePence,
      minIncrementPence: item.minIncrementPence,
      highestBidPence: highest,
      minNextBidPence: minNextBidPence(item, highest),
      bidCount: agg._count._all ?? 0,
      startsAt: item.startsAt?.toISOString() ?? null,
      endsAt: item.endsAt?.toISOString() ?? null,
      phase: auctionPhase(item),
      leaderDisplayName: leader ? maskBidderName(leader.name) : null,
    },
  };
}
