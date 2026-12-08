// src/lib/auction/core.ts
//
// The rules of the auction, in one place.
//
// - A bid only counts once its email address is confirmed (by link, or because
//   the browser already holds a signed "bidder" cookie for that address).
// - A new bid must beat the current highest by at least the item's increment.
// - Bids in the last few minutes push the end time back, so nobody can win by
//   sniping in the final second.
// - Every bid is checked inside a transaction that locks the item row, so two
//   people bidding at the same moment can never both "win" the same amount.
import crypto from 'crypto';
import type { Prisma } from '@prisma/client';

export const ANTI_SNIPE_WINDOW_MS = 5 * 60 * 1000; // a bid in the last 5 minutes…
export const ANTI_SNIPE_EXTEND_MS = 5 * 60 * 1000; // …moves the end to 5 minutes from now
export const VERIFY_TTL_MS = 24 * 60 * 60 * 1000; // confirmation links last 24h
export const MAX_PENDING_PER_EMAIL_PER_HOUR = 6;

export type AuctionPhase = 'scheduled' | 'live' | 'ended' | 'closed';

type PhaseInput = { startsAt: Date | null; endsAt: Date | null; closed: boolean };

export function auctionPhase(item: PhaseInput, now: Date = new Date()): AuctionPhase {
  if (item.closed) return 'closed';
  if (item.startsAt && item.startsAt.getTime() > now.getTime()) return 'scheduled';
  if (item.endsAt && item.endsAt.getTime() <= now.getTime()) return 'ended';
  return 'live';
}

/** Bids that count: confirmed and not voided by an admin. */
export const LIVE_BID_WHERE = {
  confirmedAt: { not: null },
  voidedAt: null,
} satisfies Prisma.AuctionBidWhereInput;

/** Highest first; on a tie the earliest confirmed bid leads. */
export const LEADER_ORDER = [
  { amountPence: 'desc' },
  { confirmedAt: 'asc' },
] satisfies Prisma.AuctionBidOrderByWithRelationInput[];

export function minNextBidPence(
  item: { pricePence: number; minIncrementPence: number },
  highestPence: number | null
): number {
  if (highestPence == null) return item.pricePence;
  return highestPence + Math.max(1, item.minIncrementPence);
}

export function formatGBP(pence: number | null | undefined): string {
  if (pence == null) return '—';
  return new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP' }).format(pence / 100);
}

/** "Amina S." — enough to show who's winning without exposing anyone. */
export function maskBidderName(name: string | null | undefined): string {
  const clean = (name ?? '').trim();
  if (!clean) return 'Anonymous supporter';
  const [first, ...rest] = clean.split(/\s+/);
  const last = rest.pop();
  return last ? `${first} ${last[0].toUpperCase()}.` : first;
}

export function normaliseEmail(email: unknown): string {
  return String(email ?? '')
    .trim()
    .toLowerCase();
}

export function isValidEmail(email: string): boolean {
  return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email);
}

export function newToken(): string {
  return crypto.randomBytes(32).toString('base64url');
}

export function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

/**
 * Public base URL for links in emails. Always taken from config, never from
 * request headers, so nobody can make the site email out links to their own domain.
 */
export function siteUrl(): string {
  const raw =
    process.env.APP_URL ||
    process.env.NEXT_PUBLIC_SITE_URL ||
    process.env.SITE_URL ||
    'http://localhost:3000';
  return raw.replace(/\/+$/, '');
}

// ─────────────────────────────────────────────
// Locked bid check — call inside prisma.$transaction
// ─────────────────────────────────────────────

export type BidCheck =
  | {
      ok: true;
      item: Prisma.AuctionItemGetPayload<object>;
      leader: Prisma.AuctionBidGetPayload<object> | null;
      newEndsAt: Date | null;
    }
  | {
      ok: false;
      reason: 'not_found' | 'scheduled' | 'ended' | 'too_low';
      minNextPence?: number;
      slug?: string;
    };

export async function lockAndCheckBid(
  tx: Prisma.TransactionClient,
  itemId: string,
  amountPence: number,
  now: Date = new Date()
): Promise<BidCheck> {
  // Row lock: concurrent bids on the same item queue up here.
  await tx.$queryRaw`SELECT id FROM "AuctionItem" WHERE id = ${itemId} FOR UPDATE`;

  const item = await tx.auctionItem.findUnique({ where: { id: itemId } });
  if (!item || !item.active) return { ok: false, reason: 'not_found' };

  const phase = auctionPhase(item, now);
  if (phase === 'scheduled') return { ok: false, reason: 'scheduled', slug: item.slug };
  if (phase !== 'live') return { ok: false, reason: 'ended', slug: item.slug };

  const leader = await tx.auctionBid.findFirst({
    where: { auctionItemId: item.id, ...LIVE_BID_WHERE },
    orderBy: LEADER_ORDER,
  });

  const minNext = minNextBidPence(item, leader?.amountPence ?? null);
  if (amountPence < minNext) {
    return { ok: false, reason: 'too_low', minNextPence: minNext, slug: item.slug };
  }

  let newEndsAt: Date | null = null;
  if (item.endsAt && item.endsAt.getTime() - now.getTime() < ANTI_SNIPE_WINDOW_MS) {
    newEndsAt = new Date(now.getTime() + ANTI_SNIPE_EXTEND_MS);
  }

  return { ok: true, item, leader, newEndsAt };
}
