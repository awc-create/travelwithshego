// src/app/api/admin/auction/close-ended/route.ts
//
// Closes every auction whose end time has passed and emails the winners.
// Called on a schedule (see .github/workflows/auction-close.yml) with
//   Authorization: Bearer $ADMIN_AUCTION_TOKEN
// or by a signed-in admin.
import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { isAdminSession } from '@/lib/adminAuth';
import { closeEndedAuctions } from '@/lib/auction/service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function tokenMatches(given: string | undefined): boolean {
  const expected = process.env.ADMIN_AUCTION_TOKEN;
  if (!expected || !given) return false;
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export async function POST(req: NextRequest) {
  const bearer = req.headers.get('authorization')?.replace(/^Bearer\s+/i, '');

  if (!tokenMatches(bearer) && !(await isAdminSession())) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const results = await closeEndedAuctions();
    if (!results.length) return NextResponse.json({ message: 'No ended auctions to close.' });
    return NextResponse.json({ results });
  } catch (err) {
    console.error('[CLOSE_AUCTION_ERROR]', err);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
