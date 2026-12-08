// src/lib/email/auction.tsx
import React from 'react';
import { resend, RESEND_ENABLED, RESEND_FROM } from '@/lib/resend';
import { AuctionEmail } from '@/emails/AuctionEmail';
import { formatGBP } from '@/lib/auction/core';

const FROM = RESEND_FROM || 'Travel With Shego <donations@travelwithshego.com>';

/** Returns true when the email was handed to Resend. */
async function send(to: string, subject: string, element: React.ReactElement): Promise<boolean> {
  if (!RESEND_ENABLED || !resend) {
    console.error('[AUCTION_EMAIL_DISABLED] RESEND_API_KEY missing — not sent:', subject, to);
    return false;
  }
  try {
    const { error } = await resend.emails.send({ from: FROM, to, subject, react: element });
    if (error) {
      console.error('[AUCTION_EMAIL_ERROR]', subject, error);
      return false;
    }
    return true;
  } catch (err) {
    console.error('[AUCTION_EMAIL_ERROR]', subject, err);
    return false;
  }
}

const hello = (name: string | null | undefined) => `Assalamu alaikum ${name?.trim() || 'friend'},`;

export function sendBidConfirmEmail(p: {
  to: string;
  name: string | null;
  itemTitle: string;
  amountPence: number;
  confirmUrl: string;
}) {
  return send(
    p.to,
    `Confirm your bid on ${p.itemTitle}`,
    <AuctionEmail
      preheader={`One tap to confirm your ${formatGBP(p.amountPence)} bid.`}
      heading="Please confirm your bid"
      paragraphs={[
        hello(p.name),
        `Thank you for bidding on “${p.itemTitle}”. To keep the auction fair, a bid only counts once the email address behind it is confirmed.`,
        'This link works for 24 hours. Once confirmed, future bids from the same device go through instantly.',
      ]}
      highlightLabel="Your bid"
      highlightValue={formatGBP(p.amountPence)}
      buttonLabel="Confirm my bid"
      buttonUrl={p.confirmUrl}
      footnote="If you didn’t place this bid, you can ignore this email and nothing will happen."
    />
  );
}

export function sendOutbidEmail(p: {
  to: string;
  name: string | null;
  itemTitle: string;
  newHighPence: number;
  itemUrl: string;
}) {
  return send(
    p.to,
    `You’ve been outbid on ${p.itemTitle}`,
    <AuctionEmail
      preheader={`The highest bid is now ${formatGBP(p.newHighPence)}.`}
      heading="Someone has placed a higher bid"
      paragraphs={[
        hello(p.name),
        `Your bid on “${p.itemTitle}” is no longer the highest. If you’d like to stay in, you can bid again before the auction closes.`,
      ]}
      highlightLabel="New highest bid"
      highlightValue={formatGBP(p.newHighPence)}
      buttonLabel="Bid again"
      buttonUrl={p.itemUrl}
    />
  );
}

export function sendWinnerEmail(p: {
  to: string;
  name: string | null;
  itemTitle: string;
  amountPence: number;
  payUrl: string;
}) {
  return send(
    p.to,
    `You won: ${p.itemTitle}`,
    <AuctionEmail
      preheader={`Your winning bid of ${formatGBP(p.amountPence)} — complete payment to secure it.`}
      heading="Congratulations — you won!"
      paragraphs={[
        hello(p.name),
        `Your bid on “${p.itemTitle}” was the highest when the auction closed. JazakAllahu khayran for supporting the children of Baraawe.`,
        'Please complete payment within 3 days to secure the item. If we don’t hear from you, it may be offered to the next highest bidder.',
      ]}
      highlightLabel="Winning bid"
      highlightValue={formatGBP(p.amountPence)}
      buttonLabel="Complete payment"
      buttonUrl={p.payUrl}
      footnote="We’ll be in touch about delivery or collection once payment is received. Every pound goes towards the school and orphans’ home in Baraawe."
    />
  );
}
