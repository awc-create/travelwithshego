// src/app/auction/confirm/ConfirmBidClient.tsx
'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import styles from '../pay/AuctionPay.module.scss';

type Props = { token: string; slug: string; alreadyConfirmed: boolean };

const gbp = (pence: number) =>
  new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP' }).format(pence / 100);

export default function ConfirmBidClient({ token, slug, alreadyConfirmed }: Props) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function confirm() {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/auction/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token }),
      });
      const data = (await res.json().catch(() => null)) as {
        status?: string;
        minNextPence?: number | null;
      } | null;

      switch (data?.status) {
        case 'confirmed':
        case 'already':
          router.push(`/auction/${slug}?bid=${data.status}`);
          return;
        case 'too_low':
          setError(
            `Someone placed a higher bid before you confirmed. The minimum bid is now ${
              data.minNextPence ? gbp(data.minNextPence) : 'higher'
            } — you can bid again on the item page.`
          );
          break;
        case 'expired':
          setError(
            'This link has expired (they last 24 hours). Please bid again on the item page.'
          );
          break;
        case 'ended':
          setError('Sorry — this auction closed before the bid was confirmed.');
          break;
        case 'scheduled':
          setError('Bidding for this item hasn’t opened yet.');
          break;
        default:
          setError('We couldn’t confirm this bid. Please try again or bid from the item page.');
      }
    } catch {
      setError('Unexpected error. Please try again.');
    }
    setBusy(false);
  }

  if (alreadyConfirmed) {
    return (
      <>
        <p className={styles.lead}>This bid is already confirmed.</p>
        <button type="button" className={styles.primaryButton} onClick={confirm} disabled={busy}>
          {busy ? 'Opening…' : 'Back to the item'}
        </button>
      </>
    );
  }

  return (
    <>
      {error && <p className={styles.error}>{error}</p>}
      <button type="button" className={styles.primaryButton} onClick={confirm} disabled={busy}>
        {busy ? 'Confirming…' : 'Confirm my bid'}
      </button>
      <p className={styles.secondary}>
        Bids are binding. If you win, we’ll email you a secure payment link.{' '}
        <Link href={`/auction/${slug}`}>View the item</Link>
      </p>
    </>
  );
}
