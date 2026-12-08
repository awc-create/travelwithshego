// src/lib/auction/service.ts
//
// Everything that changes auction state: placing and confirming bids,
// closing auctions, notifying winners and passing an item to the next bidder.
// Routes stay thin and call into here.
import { prisma } from '@/lib/prisma';
import {
  LEADER_ORDER,
  LIVE_BID_WHERE,
  MAX_PENDING_PER_EMAIL_PER_HOUR,
  VERIFY_TTL_MS,
  auctionPhase,
  hashToken,
  lockAndCheckBid,
  newToken,
  siteUrl,
} from './core';
import { sendBidConfirmEmail, sendOutbidEmail, sendWinnerEmail } from '@/lib/email/auction';

// ─────────────────────────────────────────────
// Placing bids
// ─────────────────────────────────────────────

export type PlaceBidInput = {
  itemId: string;
  email: string;
  name: string | null;
  amountPence: number;
  /** True when the browser already proved it owns this email (bidder cookie). */
  emailVerified: boolean;
};

export type PlaceBidResult =
  | { status: 'placed'; slug: string; extendedTo: Date | null }
  | { status: 'pending'; slug: string }
  | {
      status: 'rejected';
      reason: 'not_found' | 'scheduled' | 'ended' | 'too_low' | 'rate_limited' | 'email_failed';
      minNextPence?: number;
    };

type OutbidNotice = {
  to: string;
  name: string | null;
  itemTitle: string;
  newHighPence: number;
  slug: string;
};

async function notifyOutbid(n: OutbidNotice | null) {
  if (!n) return;
  await sendOutbidEmail({
    to: n.to,
    name: n.name,
    itemTitle: n.itemTitle,
    newHighPence: n.newHighPence,
    itemUrl: `${siteUrl()}/auction/${n.slug}`,
  });
}

export async function placeBid(input: PlaceBidInput): Promise<PlaceBidResult> {
  const now = new Date();

  if (input.emailVerified) {
    const result = await prisma.$transaction(async (tx) => {
      const check = await lockAndCheckBid(tx, input.itemId, input.amountPence, now);
      if (!check.ok) return { check } as const;

      await tx.auctionBid.create({
        data: {
          auctionItemId: check.item.id,
          amountPence: input.amountPence,
          email: input.email,
          name: input.name,
          confirmedAt: now,
        },
      });

      if (check.newEndsAt) {
        await tx.auctionItem.update({
          where: { id: check.item.id },
          data: { endsAt: check.newEndsAt },
        });
      }

      const outbid: OutbidNotice | null =
        check.leader && check.leader.email !== input.email
          ? {
              to: check.leader.email,
              name: check.leader.name,
              itemTitle: check.item.title,
              newHighPence: input.amountPence,
              slug: check.item.slug,
            }
          : null;

      return { check, outbid } as const;
    });

    if (!result.check.ok) {
      return {
        status: 'rejected',
        reason: result.check.reason,
        minNextPence: result.check.minNextPence,
      };
    }

    await notifyOutbid(result.outbid ?? null);
    return {
      status: 'placed',
      slug: result.check.item.slug,
      extendedTo: result.check.newEndsAt,
    };
  }

  // Not verified yet: pre-check (no lock), store as unconfirmed, email a link.
  const precheck = await prisma.$transaction((tx) =>
    lockAndCheckBid(tx, input.itemId, input.amountPence, now)
  );
  if (!precheck.ok) {
    return { status: 'rejected', reason: precheck.reason, minNextPence: precheck.minNextPence };
  }

  const recentPending = await prisma.auctionBid.count({
    where: {
      email: input.email,
      confirmedAt: null,
      createdAt: { gte: new Date(now.getTime() - 60 * 60 * 1000) },
    },
  });
  if (recentPending >= MAX_PENDING_PER_EMAIL_PER_HOUR) {
    return { status: 'rejected', reason: 'rate_limited' };
  }

  const token = newToken();
  await prisma.auctionBid.create({
    data: {
      auctionItemId: precheck.item.id,
      amountPence: input.amountPence,
      email: input.email,
      name: input.name,
      verifyTokenHash: hashToken(token),
      verifyExpiresAt: new Date(now.getTime() + VERIFY_TTL_MS),
    },
  });

  const sent = await sendBidConfirmEmail({
    to: input.email,
    name: input.name,
    itemTitle: precheck.item.title,
    amountPence: input.amountPence,
    confirmUrl: `${siteUrl()}/auction/confirm?token=${encodeURIComponent(token)}`,
  });

  if (!sent) return { status: 'rejected', reason: 'email_failed' };
  return { status: 'pending', slug: precheck.item.slug };
}

// ─────────────────────────────────────────────
// Confirming a bid from the emailed link
// ─────────────────────────────────────────────

export type ConfirmResult =
  | {
      status: 'confirmed' | 'already';
      slug: string;
      email: string;
      name: string | null;
    }
  | {
      status: 'not_found' | 'expired' | 'ended' | 'scheduled' | 'too_low';
      slug?: string;
      minNextPence?: number;
    };

export async function findPendingBidByToken(token: string) {
  if (!token) return null;
  return prisma.auctionBid.findUnique({
    where: { verifyTokenHash: hashToken(token) },
    include: { auctionItem: { select: { title: true, slug: true, imageUrl: true } } },
  });
}

export async function confirmBidByToken(token: string): Promise<ConfirmResult> {
  if (!token) return { status: 'not_found' };
  const tokenHash = hashToken(token);
  const now = new Date();

  const result = await prisma.$transaction(async (tx) => {
    const bid = await tx.auctionBid.findUnique({
      where: { verifyTokenHash: tokenHash },
      include: { auctionItem: { select: { slug: true } } },
    });
    if (!bid) return { res: { status: 'not_found' } as ConfirmResult };

    const slug = bid.auctionItem.slug;
    if (bid.confirmedAt) {
      return {
        res: { status: 'already', slug, email: bid.email, name: bid.name } as ConfirmResult,
      };
    }
    if (bid.verifyExpiresAt && bid.verifyExpiresAt.getTime() < now.getTime()) {
      return { res: { status: 'expired', slug } as ConfirmResult };
    }

    const check = await lockAndCheckBid(tx, bid.auctionItemId, bid.amountPence, now);
    if (!check.ok) {
      return {
        res: {
          status: check.reason === 'not_found' ? 'ended' : check.reason,
          slug,
          minNextPence: check.minNextPence,
        } as ConfirmResult,
      };
    }

    await tx.auctionBid.update({
      where: { id: bid.id },
      // Keep the token hash so a second click shows "already confirmed".
      data: { confirmedAt: now, verifyExpiresAt: null },
    });

    if (check.newEndsAt) {
      await tx.auctionItem.update({
        where: { id: check.item.id },
        data: { endsAt: check.newEndsAt },
      });
    }

    const outbid: OutbidNotice | null =
      check.leader && check.leader.email !== bid.email
        ? {
            to: check.leader.email,
            name: check.leader.name,
            itemTitle: check.item.title,
            newHighPence: bid.amountPence,
            slug,
          }
        : null;

    return {
      res: { status: 'confirmed', slug, email: bid.email, name: bid.name } as ConfirmResult,
      outbid,
    };
  });

  await notifyOutbid(result.outbid ?? null);
  return result.res;
}

// ─────────────────────────────────────────────
// Closing auctions and winners
// ─────────────────────────────────────────────

export type CloseResult = {
  itemId: string;
  itemTitle: string;
  closed: boolean;
  winnerEmail?: string;
  amountPence?: number;
  emailed?: boolean;
  error?: string;
};

async function emailWinner(bidId: string): Promise<boolean> {
  const bid = await prisma.auctionBid.findUnique({
    where: { id: bidId },
    include: { auctionItem: true },
  });
  if (!bid || !bid.isWinner || bid.voidedAt || bid.paidAt) return false;

  const sent = await sendWinnerEmail({
    to: bid.email,
    name: bid.name,
    itemTitle: bid.auctionItem.title,
    amountPence: bid.amountPence,
    payUrl: `${siteUrl()}/auction/pay/${bid.id}`,
  });

  if (sent) {
    await prisma.auctionItem.update({
      where: { id: bid.auctionItemId },
      data: { winnerNotifiedAt: new Date() },
    });
  }
  return sent;
}

/**
 * Close one auction: pick the highest confirmed bid as winner and email them.
 * With `endNow`, a live auction is ended immediately first.
 */
export async function closeAuctionItem(
  itemId: string,
  opts: { endNow?: boolean } = {}
): Promise<CloseResult> {
  const now = new Date();

  const outcome = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "AuctionItem" WHERE id = ${itemId} FOR UPDATE`;
    const item = await tx.auctionItem.findUnique({ where: { id: itemId } });
    if (!item) return { error: 'Item not found' } as const;
    if (item.closed) return { error: 'Already closed', item } as const;

    const phase = auctionPhase(item, now);
    if (phase !== 'ended' && !opts.endNow) {
      return { error: 'Auction has not ended yet', item } as const;
    }

    const winner = await tx.auctionBid.findFirst({
      where: { auctionItemId: item.id, ...LIVE_BID_WHERE },
      orderBy: LEADER_ORDER,
    });

    await tx.auctionItem.update({
      where: { id: item.id },
      data: {
        closed: true,
        closedAt: now,
        endsAt: item.endsAt && item.endsAt < now ? item.endsAt : now,
      },
    });

    await tx.auctionBid.updateMany({
      where: { auctionItemId: item.id },
      data: { isWinner: false },
    });

    if (winner) {
      await tx.auctionBid.update({ where: { id: winner.id }, data: { isWinner: true } });
    }

    return { item, winner } as const;
  });

  if ('error' in outcome && outcome.error) {
    return {
      itemId,
      itemTitle: outcome.item?.title ?? '',
      closed: false,
      error: outcome.error,
    };
  }

  const { item, winner } = outcome as Exclude<typeof outcome, { error: string }>;
  if (!winner) return { itemId, itemTitle: item.title, closed: true };

  const emailed = await emailWinner(winner.id);
  return {
    itemId,
    itemTitle: item.title,
    closed: true,
    winnerEmail: winner.email,
    amountPence: winner.amountPence,
    emailed,
  };
}

/** Close every auction whose end time has passed. Safe to run on a schedule. */
export async function closeEndedAuctions(): Promise<CloseResult[]> {
  const due = await prisma.auctionItem.findMany({
    where: { closed: false, endsAt: { not: null, lte: new Date() } },
    select: { id: true },
    orderBy: { endsAt: 'asc' },
  });

  const results: CloseResult[] = [];
  for (const { id } of due) {
    try {
      results.push(await closeAuctionItem(id));
    } catch (err) {
      console.error('[CLOSE_AUCTION_ITEM_ERROR]', id, err);
      results.push({ itemId: id, itemTitle: '', closed: false, error: (err as Error).message });
    }
  }
  return results;
}

export async function resendWinnerEmail(itemId: string): Promise<{ ok: boolean; error?: string }> {
  const winner = await prisma.auctionBid.findFirst({
    where: { auctionItemId: itemId, isWinner: true, voidedAt: null },
  });
  if (!winner) return { ok: false, error: 'No current winner for this item.' };
  if (winner.paidAt) return { ok: false, error: 'The winner has already paid.' };
  const sent = await emailWinner(winner.id);
  return sent ? { ok: true } : { ok: false, error: 'Email could not be sent. Check Resend.' };
}

/**
 * The winner didn't pay: void their bid and offer the item to the next
 * highest bidder (a different person), then email them.
 */
export async function passToNextBidder(
  itemId: string
): Promise<{ ok: boolean; error?: string; nextEmail?: string; emailed?: boolean }> {
  const now = new Date();

  const outcome = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "AuctionItem" WHERE id = ${itemId} FOR UPDATE`;
    const item = await tx.auctionItem.findUnique({ where: { id: itemId } });
    if (!item?.closed) return { error: 'Close the auction first.' };

    const current = await tx.auctionBid.findFirst({
      where: { auctionItemId: itemId, isWinner: true, voidedAt: null },
    });
    if (!current) return { error: 'There is no current winner to pass on from.' };
    if (current.paidAt) return { error: 'The current winner has already paid.' };

    // Void every bid from the non-paying winner, not just the winning one.
    await tx.auctionBid.updateMany({
      where: { auctionItemId: itemId, email: current.email, voidedAt: null },
      data: { voidedAt: now, isWinner: false },
    });

    const next = await tx.auctionBid.findFirst({
      where: { auctionItemId: itemId, ...LIVE_BID_WHERE },
      orderBy: LEADER_ORDER,
    });
    if (!next) {
      await tx.auctionItem.update({ where: { id: itemId }, data: { winnerNotifiedAt: null } });
      return { error: 'No other bidders — the item has no winner now.', voided: true };
    }

    await tx.auctionBid.update({ where: { id: next.id }, data: { isWinner: true } });
    await tx.auctionItem.update({ where: { id: itemId }, data: { winnerNotifiedAt: null } });
    return { next };
  });

  if ('error' in outcome && outcome.error) return { ok: false, error: outcome.error };
  const next = (outcome as { next: { id: string; email: string } }).next;
  const emailed = await emailWinner(next.id);
  return { ok: true, nextEmail: next.email, emailed };
}
