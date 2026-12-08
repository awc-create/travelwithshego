// src/lib/auction/bidderSession.ts
//
// Light "sign-in" for bidders. No accounts, no passwords: once someone confirms
// a bid from the link we email them, their browser gets a signed cookie for that
// address. Later bids from the same browser and email go straight through.
import crypto from 'crypto';

export const BIDDER_COOKIE = 'tws_bidder';
export const BIDDER_COOKIE_MAX_AGE = 60 * 60 * 24 * 90; // 90 days

export type BidderSession = { email: string; name: string | null };

function secret(): string | null {
  return process.env.AUTH_SECRET || process.env.NEXTAUTH_SECRET || null;
}

function sign(payload: string, key: string): string {
  return crypto.createHmac('sha256', key).update(`bidder:${payload}`).digest('base64url');
}

export function encodeBidderSession(session: BidderSession): string | null {
  const key = secret();
  if (!key) return null;
  const payload = Buffer.from(
    JSON.stringify({
      e: session.email,
      n: session.name,
      x: Math.floor(Date.now() / 1000) + BIDDER_COOKIE_MAX_AGE,
    })
  ).toString('base64url');
  return `${payload}.${sign(payload, key)}`;
}

export function decodeBidderSession(value: string | undefined | null): BidderSession | null {
  const key = secret();
  if (!key || !value) return null;

  const [payload, signature] = value.split('.');
  if (!payload || !signature) return null;

  const expected = sign(payload, key);
  const a = Buffer.from(signature);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;

  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      e?: string;
      n?: string | null;
      x?: number;
    };
    if (!data.e || !data.x || data.x < Math.floor(Date.now() / 1000)) return null;
    return { email: data.e, name: data.n ?? null };
  } catch {
    return null;
  }
}

export const bidderCookieOptions = {
  httpOnly: true,
  sameSite: 'lax' as const,
  secure: process.env.NODE_ENV === 'production',
  path: '/',
  maxAge: BIDDER_COOKIE_MAX_AGE,
};
