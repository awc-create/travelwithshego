// src/app/api/auction/public/route.ts
import { NextResponse } from 'next/server';
import { getPublicAuctionItems } from '@/lib/auction/queries';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const items = await getPublicAuctionItems({ includeEnded: false });
    return NextResponse.json(items);
  } catch (err) {
    console.error('[AUCTION_PUBLIC_ERROR]', err);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
