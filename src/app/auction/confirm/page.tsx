// src/app/auction/confirm/page.tsx
import type { Metadata } from 'next';
import Link from 'next/link';
import { findPendingBidByToken } from '@/lib/auction/service';
import { formatGBP } from '@/lib/auction/core';
import ConfirmBidClient from './ConfirmBidClient';
import styles from '../pay/AuctionPay.module.scss';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export const metadata: Metadata = {
  title: 'Confirm your bid – Travel with Shego',
  robots: { index: false, follow: false },
};

type Props = { searchParams: Promise<{ token?: string }> };

export default async function ConfirmBidPage({ searchParams }: Props) {
  const { token = '' } = await searchParams;
  const bid = token ? await findPendingBidByToken(token) : null;

  return (
    <main className={styles.page}>
      <section className={styles.section}>
        <div className={styles.inner}>
          <div className={styles.card}>
            <p className={styles.kicker}>Auction bid</p>

            {!bid ? (
              <>
                <h1 className={styles.title}>This link isn’t valid</h1>
                <p className={styles.lead}>
                  The confirmation link may be incomplete or already replaced. Please place your bid
                  again from the item page.
                </p>
                <Link href="/auction" className={styles.primaryButton}>
                  Go to the auction
                </Link>
              </>
            ) : (
              <>
                <h1 className={styles.title}>Confirm your bid</h1>
                <p className={styles.lead}>
                  You’re confirming a bid as <strong>{bid.email}</strong> on:
                </p>
                <div className={styles.summary}>
                  <p className={styles.itemTitle}>{bid.auctionItem.title}</p>
                  <p className={styles.amount}>
                    Your bid: <strong>{formatGBP(bid.amountPence)}</strong>
                  </p>
                </div>
                <ConfirmBidClient
                  token={token}
                  slug={bid.auctionItem.slug}
                  alreadyConfirmed={Boolean(bid.confirmedAt)}
                />
              </>
            )}
          </div>
        </div>
      </section>
    </main>
  );
}
