// src/app/api/admin/auction/actions/route.ts
//
// Buttons in Admin → Auction Overview.
//   end-now        end a live auction immediately and notify the winner
//   close          close an auction whose time has run out and notify the winner
//   close-ended    close every auction whose time has run out
//   resend-winner  resend the payment email to the current winner
//   next-bidder    winner didn't pay: offer the item to the next highest bidder
import { NextRequest, NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/adminAuth';
import {
  closeAuctionItem,
  closeEndedAuctions,
  passToNextBidder,
  resendWinnerEmail,
} from '@/lib/auction/service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const denied = await requireAdmin();
  if (denied) return denied;

  const body = (await req.json().catch(() => null)) as { action?: string; itemId?: string } | null;
  const action = body?.action;
  const itemId = body?.itemId ?? '';

  try {
    switch (action) {
      case 'close-ended': {
        const results = await closeEndedAuctions();
        return NextResponse.json({ ok: true, results });
      }
      case 'end-now':
      case 'close': {
        if (!itemId) return NextResponse.json({ error: 'Missing itemId' }, { status: 400 });
        const result = await closeAuctionItem(itemId, { endNow: action === 'end-now' });
        if (!result.closed) {
          return NextResponse.json({ error: result.error ?? 'Could not close.' }, { status: 409 });
        }
        return NextResponse.json({ ok: true, result });
      }
      case 'resend-winner': {
        if (!itemId) return NextResponse.json({ error: 'Missing itemId' }, { status: 400 });
        const r = await resendWinnerEmail(itemId);
        return r.ok
          ? NextResponse.json({ ok: true })
          : NextResponse.json({ error: r.error }, { status: 409 });
      }
      case 'next-bidder': {
        if (!itemId) return NextResponse.json({ error: 'Missing itemId' }, { status: 400 });
        const r = await passToNextBidder(itemId);
        return r.ok
          ? NextResponse.json({ ok: true, nextEmail: r.nextEmail, emailed: r.emailed })
          : NextResponse.json({ error: r.error }, { status: 409 });
      }
      default:
        return NextResponse.json({ error: 'Unknown action' }, { status: 400 });
    }
  } catch (err) {
    console.error('[ADMIN_AUCTION_ACTION_ERROR]', action, itemId, err);
    return NextResponse.json({ error: 'Something went wrong.' }, { status: 500 });
  }
}
