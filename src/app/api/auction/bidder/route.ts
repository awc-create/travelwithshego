// src/app/api/auction/bidder/route.ts
// "Not you?" — forget the bidder on this browser.
import { NextResponse } from 'next/server';
import { BIDDER_COOKIE } from '@/lib/auction/bidderSession';

export async function DELETE() {
  const res = NextResponse.json({ ok: true });
  res.cookies.set(BIDDER_COOKIE, '', { path: '/', maxAge: 0 });
  return res;
}
