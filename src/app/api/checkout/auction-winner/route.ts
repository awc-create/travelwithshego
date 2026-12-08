// src/app/api/checkout/auction-winner/route.ts
import { NextRequest, NextResponse } from 'next/server';
import { stripe } from '@/lib/stripe';
import { prisma } from '@/lib/prisma';
import { siteUrl } from '@/lib/auction/core';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json().catch(() => null)) as { bidId?: unknown } | null;
    const bidId = typeof body?.bidId === 'string' ? body.bidId : '';

    if (!bidId) {
      return NextResponse.json({ error: 'bidId is required' }, { status: 400 });
    }

    const bid = await prisma.auctionBid.findUnique({
      where: { id: bidId },
      include: { auctionItem: true },
    });

    if (!bid || !bid.auctionItem) {
      return NextResponse.json({ error: 'Bid not found.' }, { status: 404 });
    }

    const item = bid.auctionItem;

    if (!item.closed || !bid.isWinner || bid.voidedAt) {
      return NextResponse.json(
        { error: 'This bid is not the winning bid. Please contact us if you think this is wrong.' },
        { status: 400 }
      );
    }

    if (bid.paidAt) {
      return NextResponse.json({ error: 'This item has already been paid for.' }, { status: 400 });
    }

    const origin = siteUrl();

    const donation = await prisma.donation.create({
      data: {
        amountPence: bid.amountPence,
        currency: 'GBP',
        status: 'PENDING',
        frequency: 'ONCE',
        type: 'AUCTION',
        email: bid.email,
        name: bid.name || null,
        auctionItemId: item.id,
      },
    });

    await prisma.auctionBid.update({ where: { id: bid.id }, data: { donationId: donation.id } });

    const session = await stripe.checkout.sessions.create({
      mode: 'payment',
      payment_method_types: ['card'],
      line_items: [
        {
          price_data: {
            currency: 'gbp',
            unit_amount: bid.amountPence,
            product_data: {
              name: `Winning bid – ${item.title}`,
              images: item.imageUrl ? [item.imageUrl] : [],
            },
          },
          quantity: 1,
        },
      ],
      success_url: `${origin}/auction/success?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${origin}/auction/pay/${bid.id}?canceled=true`,
      customer_email: bid.email,
      metadata: {
        donationId: donation.id,
        donationType: 'AUCTION',
        auctionItemId: item.id,
        bidId: bid.id,
      },
    });

    if (!session.url) {
      return NextResponse.json(
        { error: 'Failed to create Stripe Checkout session' },
        { status: 500 }
      );
    }

    await prisma.donation.update({
      where: { id: donation.id },
      data: { stripeCheckoutSessionId: session.id },
    });

    return NextResponse.json({ url: session.url });
  } catch (error) {
    console.error('[CHECKOUT_AUCTION_WINNER_ERROR]', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
