// src/app/api/checkout/auction/route.ts
//
// Retired. This used to take payment at the moment of bidding, which let
// people pay for items they hadn't won. Bids now go through /api/auction/bid
// and only the winner pays, via /api/checkout/auction-winner.
import { NextResponse } from 'next/server';

export async function POST() {
  return NextResponse.json(
    { error: 'Pay-to-bid is no longer available. Please place a bid on the item page.' },
    { status: 410 }
  );
}
