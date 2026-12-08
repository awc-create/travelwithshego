// src/app/api/auction/bid/route.ts
import { NextRequest, NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { formatGBP, isValidEmail, normaliseEmail } from '@/lib/auction/core';
import { BIDDER_COOKIE, decodeBidderSession } from '@/lib/auction/bidderSession';
import { placeBid } from '@/lib/auction/service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MESSAGES: Record<string, string> = {
  not_found: 'This item is no longer available.',
  scheduled: 'Bidding hasn’t opened for this item yet.',
  ended: 'Sorry — this auction has ended.',
  rate_limited:
    'Too many unconfirmed bids from this email. Please check your inbox for the confirmation links.',
  email_failed:
    'We couldn’t send your confirmation email just now. Please try again in a few minutes.',
};

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json().catch(() => null)) as {
      auctionItemId?: unknown;
      email?: unknown;
      name?: unknown;
      amountPence?: unknown;
    } | null;

    const itemId = typeof body?.auctionItemId === 'string' ? body.auctionItemId : '';
    const email = normaliseEmail(body?.email);
    const name = typeof body?.name === 'string' ? body.name.trim().slice(0, 80) || null : null;
    const amountPence = body?.amountPence;

    if (!itemId) {
      return NextResponse.json({ error: 'Missing auction item.' }, { status: 400 });
    }
    if (!isValidEmail(email)) {
      return NextResponse.json({ error: 'Please enter a valid email address.' }, { status: 400 });
    }
    if (
      typeof amountPence !== 'number' ||
      !Number.isInteger(amountPence) ||
      amountPence <= 0 ||
      amountPence > 100_000_00
    ) {
      return NextResponse.json({ error: 'Please enter a valid bid amount.' }, { status: 400 });
    }

    const cookieStore = await cookies();
    const bidder = decodeBidderSession(cookieStore.get(BIDDER_COOKIE)?.value);
    const emailVerified = bidder?.email === email;

    const result = await placeBid({
      itemId,
      email,
      name: name ?? (emailVerified ? (bidder?.name ?? null) : null),
      amountPence,
      emailVerified,
    });

    if (result.status === 'rejected') {
      const error =
        result.reason === 'too_low'
          ? `Someone may have just bid — the minimum bid is now ${formatGBP(result.minNextPence)}.`
          : MESSAGES[result.reason];
      return NextResponse.json(
        { error, reason: result.reason, minNextPence: result.minNextPence ?? null },
        { status: result.reason === 'email_failed' ? 503 : 409 }
      );
    }

    return NextResponse.json(
      {
        ok: true,
        status: result.status,
        extendedTo:
          result.status === 'placed' && result.extendedTo ? result.extendedTo.toISOString() : null,
      },
      { status: 201 }
    );
  } catch (err) {
    console.error('[AUCTION_BID_ERROR]', err);
    return NextResponse.json({ error: 'Something went wrong. Please try again.' }, { status: 500 });
  }
}
