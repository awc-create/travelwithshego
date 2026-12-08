// src/app/api/auction/verify/route.ts
//
// Confirms a bid from the emailed link. It's a POST (pressed on the confirm
// page) rather than a GET, so email link-scanners can't confirm bids by
// accident or sign a scanner in as the bidder.
import { NextRequest, NextResponse } from 'next/server';
import { confirmBidByToken } from '@/lib/auction/service';
import {
  BIDDER_COOKIE,
  bidderCookieOptions,
  encodeBidderSession,
} from '@/lib/auction/bidderSession';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json().catch(() => null)) as { token?: unknown } | null;
    const token = typeof body?.token === 'string' ? body.token : '';

    const result = await confirmBidByToken(token);
    const res = NextResponse.json({
      status: result.status,
      slug: result.slug ?? null,
      minNextPence: 'minNextPence' in result ? (result.minNextPence ?? null) : null,
    });

    // Proving the email works signs this browser in as that bidder.
    if (result.status === 'confirmed' || result.status === 'already') {
      const value = encodeBidderSession({ email: result.email, name: result.name });
      if (value) res.cookies.set(BIDDER_COOKIE, value, bidderCookieOptions);
    }
    return res;
  } catch (err) {
    console.error('[AUCTION_VERIFY_ERROR]', err);
    return NextResponse.json({ status: 'error' }, { status: 500 });
  }
}
