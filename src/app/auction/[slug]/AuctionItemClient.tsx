// src/app/auction/[slug]/AuctionItemClient.tsx
'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import styles from './AuctionItem.module.scss';

type Phase = 'scheduled' | 'live' | 'ended' | 'closed';

type AuctionItemDTO = {
  id: string;
  slug: string;
  title: string;
  description: string;
  imageUrl: string | null;
  pricePence: number;
  minIncrementPence: number;
  highestBidPence: number | null;
  minNextBidPence: number;
  bidCount: number;
  startsAt: string | null;
  endsAt: string | null;
  phase: Phase;
  leaderDisplayName: string | null;
};

type Props = {
  item: AuctionItemDTO;
  bidder: { email: string; name: string | null } | null;
  bidderIsLeading: boolean;
};

const gbp = (pence: number | null) =>
  pence == null
    ? '—'
    : new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP' }).format(pence / 100);

const dateTime = (iso: string) =>
  new Date(iso).toLocaleString('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });

function remaining(ms: number): string {
  if (ms <= 0) return '0s';
  const s = Math.floor(ms / 1000);
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (d > 0) return `${d}d ${h}h ${m}m`;
  if (h > 0) return `${h}h ${m}m`;
  return `${m}m ${sec.toString().padStart(2, '0')}s`;
}

/** Ticks every second; null on the server so hydration matches. */
function useNow(): number | null {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  return now;
}

const CONFIRM_MESSAGES: Record<string, { text: string; ok: boolean }> = {
  confirmed: {
    text: 'Your bid is confirmed. You’re now signed in to bid from this device.',
    ok: true,
  },
  already: {
    text: 'That bid was already confirmed. You’re signed in to bid from this device.',
    ok: true,
  },
};

export default function AuctionItemClient({ item, bidder, bidderIsLeading }: Props) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const now = useNow();

  const [email, setEmail] = useState(bidder?.email ?? '');
  const [name, setName] = useState(bidder?.name ?? '');
  const [amount, setAmount] = useState((item.minNextBidPence / 100).toFixed(2));
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<{ text: string; ok: boolean } | null>(() => {
    const b = searchParams.get('bid');
    return b ? (CONFIRM_MESSAGES[b] ?? null) : null;
  });

  // Keep the suggested amount in step with new bids coming in.
  useEffect(() => {
    setAmount((prev) => {
      const prevPence = Math.round(Number(prev) * 100);
      return Number.isFinite(prevPence) && prevPence >= item.minNextBidPence
        ? prev
        : (item.minNextBidPence / 100).toFixed(2);
    });
  }, [item.minNextBidPence]);

  // Phase can change while the page is open (opens / closes).
  const phase: Phase = useMemo(() => {
    if (now == null) return item.phase;
    if (item.phase === 'closed') return 'closed';
    if (item.startsAt && new Date(item.startsAt).getTime() > now) return 'scheduled';
    if (item.endsAt && new Date(item.endsAt).getTime() <= now) return 'ended';
    return 'live';
  }, [now, item.phase, item.startsAt, item.endsAt]);

  // While live, refresh every 20s to pick up other people's bids and extensions.
  useEffect(() => {
    if (phase !== 'live' && phase !== 'scheduled') return;
    const id = setInterval(() => router.refresh(), 20_000);
    return () => clearInterval(id);
  }, [phase, router]);

  const endsInMs = item.endsAt && now != null ? new Date(item.endsAt).getTime() - now : null;
  const startsInMs = item.startsAt && now != null ? new Date(item.startsAt).getTime() - now : null;
  const isSignedInEmail = Boolean(bidder && email.trim().toLowerCase() === bidder.email);

  async function handleBid(e: React.FormEvent) {
    e.preventDefault();
    if (submitting) return;
    setError(null);
    setMessage(null);

    const value = Number(amount);
    if (!Number.isFinite(value) || value <= 0) {
      setError('Please enter a valid amount.');
      return;
    }
    const amountPence = Math.round(value * 100);
    if (amountPence < item.minNextBidPence) {
      setError(`The minimum bid is ${gbp(item.minNextBidPence)}.`);
      return;
    }
    if (!email.trim()) {
      setError('Please enter your email so we can confirm your bid and contact you if you win.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/auction/bid', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          auctionItemId: item.id,
          email: email.trim(),
          name: name.trim() || undefined,
          amountPence,
        }),
      });
      const data = (await res.json().catch(() => null)) as {
        ok?: boolean;
        status?: 'placed' | 'pending';
        extendedTo?: string | null;
        error?: string;
        minNextPence?: number | null;
      } | null;

      if (!res.ok || !data?.ok) {
        setError(data?.error ?? 'Something went wrong placing your bid. Please try again.');
        if (data?.minNextPence) setAmount((data.minNextPence / 100).toFixed(2));
        router.refresh();
        return;
      }

      if (data.status === 'placed') {
        setMessage({
          ok: true,
          text: data.extendedTo
            ? `Your bid of ${gbp(amountPence)} is in — you’re the highest bidder. Because it came in near the end, the auction has been extended to ${dateTime(data.extendedTo)}.`
            : `Your bid of ${gbp(amountPence)} is in — you’re the highest bidder. We’ll email you if someone outbids you.`,
        });
        router.refresh();
      } else {
        setMessage({
          ok: false,
          text: `Almost there — we’ve emailed ${email.trim()} a link to confirm your ${gbp(amountPence)} bid. It only counts once confirmed, so please check your inbox (and spam).`,
        });
      }
    } catch (err) {
      console.error('[AUCTION_BID_CLIENT_ERROR]', err);
      setError('Unexpected error. Please try again.');
    } finally {
      setSubmitting(false);
    }
  }

  async function signOutBidder() {
    await fetch('/api/auction/bidder', { method: 'DELETE' }).catch(() => null);
    setEmail('');
    setName('');
    router.refresh();
  }

  const badge =
    phase === 'live' ? (
      <span className={`${styles.badge} ${styles.badgeLive}`}>Live</span>
    ) : phase === 'scheduled' ? (
      <span className={styles.badge}>Opening soon</span>
    ) : (
      <span className={`${styles.badge} ${styles.badgeMuted}`}>Closed</span>
    );

  return (
    <main className={styles.page}>
      <section className={styles.section}>
        <div className={styles.inner}>
          <div className={styles.layout}>
            <div className={styles.media}>
              {item.imageUrl && (
                <div className={styles.imageFrame}>
                  <Image
                    src={item.imageUrl}
                    alt={item.title}
                    width={800}
                    height={540}
                    className={styles.image}
                    priority
                  />
                </div>
              )}
            </div>

            <div className={styles.content}>
              <p className={styles.kicker}>Charity auction · Baraawe</p>
              <h1 className={styles.title}>{item.title}</h1>
              <p className={styles.lead}>{item.description}</p>

              <div className={styles.panel}>
                <div className={styles.statusRow}>
                  {badge}
                  {phase === 'live' && endsInMs != null && (
                    <span
                      className={`${styles.timer} ${endsInMs < 60 * 60 * 1000 ? styles.timerSoon : ''}`}
                    >
                      Ends in {remaining(endsInMs)}
                    </span>
                  )}
                  {phase === 'scheduled' && startsInMs != null && (
                    <span className={styles.timer}>Opens in {remaining(startsInMs)}</span>
                  )}
                </div>

                <div className={styles.bigNumbers}>
                  <div>
                    <p className={styles.bigLabel}>
                      {item.highestBidPence != null ? 'Highest bid' : 'Starting bid'}
                    </p>
                    <p className={styles.bigValue}>
                      {gbp(item.highestBidPence ?? item.pricePence)}
                    </p>
                  </div>
                  <div>
                    <p className={styles.bigLabel}>Bids</p>
                    <p className={styles.bigValue}>{item.bidCount}</p>
                  </div>
                </div>

                {message && (
                  <p className={message.ok ? styles.success : styles.notice} role="status">
                    {message.text}
                  </p>
                )}

                {phase === 'live' && bidderIsLeading && !message && (
                  <p className={styles.success}>You’re currently the highest bidder.</p>
                )}

                {phase === 'scheduled' && item.startsAt && (
                  <p className={styles.notice}>
                    Bidding opens {dateTime(item.startsAt)}. Starting bid {gbp(item.pricePence)}.
                  </p>
                )}

                {(phase === 'ended' || phase === 'closed') && (
                  <p className={styles.notice}>
                    This auction has closed.
                    {item.leaderDisplayName
                      ? ` Won by ${item.leaderDisplayName} — thank you to everyone who bid.`
                      : ' Thank you to everyone who took part.'}
                  </p>
                )}

                {phase === 'live' && (
                  <form onSubmit={handleBid} className={styles.form} noValidate>
                    <div className={styles.fieldGroup}>
                      <label className={styles.fieldLabel} htmlFor="amount">
                        Your bid (GBP) — minimum {gbp(item.minNextBidPence)}
                      </label>
                      <input
                        id="amount"
                        type="number"
                        inputMode="decimal"
                        min={(item.minNextBidPence / 100).toFixed(2)}
                        step="0.01"
                        className={styles.input}
                        value={amount}
                        onChange={(e) => setAmount(e.target.value)}
                      />
                    </div>

                    <div className={styles.fieldGroup}>
                      <label className={styles.fieldLabel} htmlFor="email">
                        Email
                      </label>
                      <input
                        id="email"
                        type="email"
                        autoComplete="email"
                        required
                        className={styles.input}
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="you@example.com"
                      />
                    </div>

                    <div className={styles.fieldGroup}>
                      <label className={styles.fieldLabel} htmlFor="name">
                        Name (optional — shown as e.g. “Amina S.” if you win)
                      </label>
                      <input
                        id="name"
                        type="text"
                        autoComplete="name"
                        className={styles.input}
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder="Your name"
                      />
                    </div>

                    {bidder && (
                      <div className={styles.bidderRow}>
                        <span>
                          Signed in as <strong>{bidder.email}</strong>
                        </span>
                        <button type="button" className={styles.linkButton} onClick={signOutBidder}>
                          Not you?
                        </button>
                      </div>
                    )}

                    {error && <p className={styles.error}>{error}</p>}

                    <button type="submit" className={styles.primaryButton} disabled={submitting}>
                      {submitting
                        ? 'Placing your bid…'
                        : isSignedInEmail
                          ? 'Place bid'
                          : 'Place bid — we’ll email you to confirm'}
                    </button>

                    <p className={styles.fine}>
                      {isSignedInEmail
                        ? 'Bids are binding. If you win, we’ll email you a secure payment link.'
                        : 'First time? We’ll email a one-tap link to confirm it’s you — no account or password needed. Bids are binding; if you win, we’ll email a secure payment link.'}
                      {item.endsAt &&
                        ' Bids in the final 5 minutes extend the auction by 5 minutes, so everyone gets a fair chance.'}
                    </p>
                  </form>
                )}

                <p className={styles.secondary}>
                  Prefer to give directly? <Link href="/donation">Visit the donation page</Link>.
                </p>
              </div>
            </div>
          </div>

          <div className={styles.backRow}>
            <Link href="/auction" className={styles.backLink}>
              ← Back to all auction items
            </Link>
          </div>
        </div>
      </section>
    </main>
  );
}
