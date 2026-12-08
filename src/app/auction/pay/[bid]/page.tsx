// src/app/auction/pay/[bid]/page.tsx
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { prisma } from '@/lib/prisma';
import AuctionPayClient from '../AuctionPayClient';
import styles from '../AuctionPay.module.scss';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export const metadata: Metadata = {
  title: 'Complete your winning bid – Travel with Shego',
  robots: { index: false, follow: false },
};

type PayPageProps = {
  params: Promise<{ bid: string }>;
};

export default async function AuctionPayPage({ params }: PayPageProps) {
  const { bid } = await params;

  const bidRecord = await prisma.auctionBid.findUnique({
    where: { id: bid },
    include: { auctionItem: true },
  });

  // Only the current, un-voided winner of a closed auction can pay.
  if (!bidRecord || !bidRecord.auctionItem.closed || !bidRecord.isWinner || bidRecord.voidedAt) {
    notFound();
  }

  if (bidRecord.paidAt) {
    return (
      <main className={styles.page}>
        <section className={styles.section}>
          <div className={styles.inner}>
            <div className={styles.card}>
              <p className={styles.kicker}>Auction payment</p>
              <h1 className={styles.title}>Already paid — thank you</h1>
              <p className={styles.lead}>
                We’ve received payment for {bidRecord.auctionItem.title}. We’ll be in touch about
                delivery or collection.
              </p>
              <Link href="/auction" className={styles.primaryButton}>
                Back to the auction
              </Link>
            </div>
          </div>
        </section>
      </main>
    );
  }

  return (
    <AuctionPayClient
      item={{
        bidId: bidRecord.id,
        title: bidRecord.auctionItem.title,
        amountPence: bidRecord.amountPence,
        slug: bidRecord.auctionItem.slug,
      }}
    />
  );
}
