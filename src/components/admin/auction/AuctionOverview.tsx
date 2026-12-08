// src/components/admin/auction/AuctionOverview.tsx
'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import styles from './AuctionOverview.module.scss';

type Phase = 'scheduled' | 'live' | 'ended' | 'closed';

type OverviewItem = {
  id: string;
  slug: string;
  title: string;
  active: boolean;
  closed: boolean;
  phase: Phase;
  pricePence: number;
  minIncrementPence: number;
  startsAt: string | null;
  endsAt: string | null;
  closedAt: string | null;
  winnerNotifiedAt: string | null;
  highestBidPence: number | null;
  bidCount: number;
  pendingCount: number;
  lastBidAt: string | null;
  winner: { email: string; name: string | null; amountPence: number; paidAt: string | null } | null;
};

type BidRow = {
  id: string;
  amountPence: number;
  email: string;
  name: string | null;
  isWinner: boolean;
  status: 'confirmed' | 'unconfirmed' | 'voided';
  paidAt: string | null;
  createdAt: string;
};

type BidsPayload = {
  itemId: string;
  itemTitle: string;
  slug: string;
  closed: boolean;
  endsAt: string | null;
  bids: BidRow[];
};

type Action = 'end-now' | 'close' | 'resend-winner' | 'next-bidder' | 'close-ended';

type AuctionOverviewProps = {
  goToItemsTab?: () => void;
};

const money = (pence: number | null) =>
  pence == null
    ? '—'
    : new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP' }).format(pence / 100);

const when = (iso: string | null) => {
  if (!iso) return '—';
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? '—'
    : d.toLocaleString('en-GB', {
        day: '2-digit',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
      });
};

const CONFIRM_TEXT: Record<Exclude<Action, 'close-ended'>, string> = {
  'end-now': 'End this auction now and email the highest bidder a payment link?',
  close: 'Close this auction and email the winner a payment link?',
  'resend-winner': 'Resend the payment link to the winner?',
  'next-bidder':
    'The winner hasn’t paid. Void their bid and offer the item to the next highest bidder? They’ll be emailed a payment link.',
};

function PhaseBadge({ item }: { item: OverviewItem }) {
  if (!item.active) return <span className={styles.badgeHidden}>Hidden</span>;
  switch (item.phase) {
    case 'scheduled':
      return <span className={styles.badgeScheduled}>Scheduled</span>;
    case 'live':
      return <span className={styles.badgeActive}>Live</span>;
    case 'ended':
      return <span className={styles.badgeEnded}>Ended · needs closing</span>;
    default:
      return <span className={styles.badgeClosed}>Closed</span>;
  }
}

export default function AuctionOverview({ goToItemsTab }: AuctionOverviewProps) {
  const [items, setItems] = useState<OverviewItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [flash, setFlash] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);
  const [bidsPayload, setBidsPayload] = useState<BidsPayload | null>(null);
  const [bidsLoading, setBidsLoading] = useState(false);
  const [bidsError, setBidsError] = useState<string | null>(null);

  const loadOverview = useCallback(async () => {
    try {
      setError(null);
      const res = await fetch('/api/admin/auction/overview', { cache: 'no-store' });
      const data = (await res.json().catch(() => null)) as
        | OverviewItem[]
        | { error?: string }
        | null;
      if (!res.ok || !Array.isArray(data)) {
        throw new Error(
          res.status === 401
            ? 'Your admin session has expired — please sign in again.'
            : ((data as { error?: string } | null)?.error ?? 'Failed to load auction overview.')
        );
      }
      setItems(data);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);

  const loadBids = useCallback(async (itemId: string) => {
    try {
      setBidsLoading(true);
      setBidsError(null);
      const res = await fetch(`/api/admin/auction/bids?itemId=${encodeURIComponent(itemId)}`, {
        cache: 'no-store',
      });
      const data = (await res.json().catch(() => null)) as
        | (BidsPayload & { error?: string })
        | null;
      if (!res.ok || !data || data.error) throw new Error(data?.error || 'Failed to load bids.');
      setBidsPayload(data);
    } catch (err) {
      setBidsError((err as Error).message);
      setBidsPayload(null);
    } finally {
      setBidsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadOverview();
    const id = setInterval(() => void loadOverview(), 30_000);
    return () => clearInterval(id);
  }, [loadOverview]);

  function viewBids(itemId: string) {
    setSelectedItemId(itemId);
    void loadBids(itemId);
  }

  async function runAction(action: Action, item?: OverviewItem) {
    if (action !== 'close-ended' && !window.confirm(CONFIRM_TEXT[action])) return;
    const key = `${action}:${item?.id ?? 'all'}`;
    setBusy(key);
    setFlash(null);
    setError(null);

    try {
      const res = await fetch('/api/admin/auction/actions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, itemId: item?.id }),
      });
      const data = (await res.json().catch(() => null)) as {
        error?: string;
        results?: { itemTitle: string; closed: boolean; winnerEmail?: string; emailed?: boolean }[];
        result?: { winnerEmail?: string; emailed?: boolean };
        nextEmail?: string;
        emailed?: boolean;
      } | null;

      if (!res.ok) throw new Error(data?.error ?? 'Action failed.');

      if (action === 'close-ended') {
        const n = data?.results?.length ?? 0;
        setFlash(n ? `Closed ${n} auction${n === 1 ? '' : 's'}.` : 'No ended auctions to close.');
      } else if (action === 'end-now' || action === 'close') {
        const r = data?.result;
        setFlash(
          r?.winnerEmail
            ? `Closed. Winner: ${r.winnerEmail}${r.emailed ? ' — payment link emailed.' : ' — ⚠️ email NOT sent (check Resend), use “Resend link”.'}`
            : 'Closed. There were no confirmed bids, so there is no winner.'
        );
      } else if (action === 'next-bidder') {
        setFlash(
          `Offered to ${data?.nextEmail}${data?.emailed ? ' — payment link emailed.' : ' — ⚠️ email NOT sent.'}`
        );
      } else {
        setFlash('Payment link resent.');
      }

      await loadOverview();
      if (item && selectedItemId === item.id) await loadBids(item.id);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(null);
    }
  }

  const endedCount = useMemo(() => items.filter((i) => i.phase === 'ended').length, [items]);
  const totals = useMemo(() => {
    const raised = items.reduce((sum, i) => sum + (i.winner?.paidAt ? i.winner.amountPence : 0), 0);
    const awaiting = items.filter((i) => i.winner && !i.winner.paidAt).length;
    return { raised, awaiting };
  }, [items]);

  const isBusy = (action: Action, id: string) => busy === `${action}:${id}`;

  return (
    <section className={styles.wrapper}>
      <header className={styles.header}>
        <div>
          <h2>Auction Overview</h2>
          <p>
            Live status, bids and winners. Raised from paid auction wins:{' '}
            <strong>{money(totals.raised)}</strong>
            {totals.awaiting > 0 && ` · ${totals.awaiting} winner(s) yet to pay`}
          </p>
        </div>

        <div className={styles.headerActions}>
          <button
            type="button"
            className={styles.secondaryButton}
            onClick={() => void runAction('close-ended')}
            disabled={busy !== null}
          >
            {busy === 'close-ended:all' ? 'Closing…' : 'Close all ended'}
          </button>
          {goToItemsTab && (
            <button type="button" className={styles.primaryButton} onClick={goToItemsTab}>
              Manage items
            </button>
          )}
          <Link href="/auction" className={styles.secondaryButton} target="_blank">
            View auction page
          </Link>
        </div>
      </header>

      {endedCount > 0 && (
        <p className={styles.notice}>
          {endedCount} auction{endedCount === 1 ? ' has' : 's have'} ended and need closing — this
          picks the winner and emails them a payment link. Use “Close & notify” or “Close all
          ended”.
        </p>
      )}
      {flash && <p className={styles.flash}>{flash}</p>}
      {error && <p className={styles.error}>{error}</p>}

      <div className={styles.layout}>
        <div className={styles.tablePane}>
          {loading ? (
            <p className={styles.muted}>Loading auction items…</p>
          ) : items.length === 0 ? (
            <p className={styles.muted}>
              No auction items yet. Use <strong>Manage items</strong> to add your first one.
            </p>
          ) : (
            <div className={styles.tableScroller}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th>Item</th>
                    <th>Status</th>
                    <th>Highest</th>
                    <th>Bids</th>
                    <th>Ends</th>
                    <th>Winner</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {items.map((item) => (
                    <tr
                      key={item.id}
                      className={item.id === selectedItemId ? styles.rowSelected : undefined}
                    >
                      <td>
                        <button
                          type="button"
                          className={styles.itemButton}
                          onClick={() => viewBids(item.id)}
                        >
                          <span className={styles.itemTitle}>{item.title}</span>
                          <span className={styles.itemSlug}>
                            Start {money(item.pricePence)} · +{money(item.minIncrementPence)}
                          </span>
                        </button>
                      </td>
                      <td>
                        <PhaseBadge item={item} />
                      </td>
                      <td className={styles.nowrap}>{money(item.highestBidPence)}</td>
                      <td>
                        {item.bidCount}
                        {item.pendingCount > 0 && (
                          <div className={styles.subtle}>+{item.pendingCount} unconfirmed</div>
                        )}
                      </td>
                      <td className={styles.nowrap}>
                        {item.phase === 'scheduled' ? (
                          <>
                            <div className={styles.subtle}>Opens {when(item.startsAt)}</div>
                            {when(item.endsAt)}
                          </>
                        ) : (
                          when(item.endsAt)
                        )}
                      </td>
                      <td>
                        {item.winner ? (
                          <div className={styles.winnerCell}>
                            <span>{item.winner.name || item.winner.email}</span>
                            <span className={styles.subtle}>{money(item.winner.amountPence)}</span>
                            {item.winner.paidAt ? (
                              <span className={styles.badgePaid}>Paid</span>
                            ) : (
                              <>
                                <span className={styles.badgeUnpaid}>Awaiting payment</span>
                                <span className={styles.subtle}>
                                  {item.winnerNotifiedAt
                                    ? `Emailed ${when(item.winnerNotifiedAt)}`
                                    : 'Not emailed yet'}
                                </span>
                              </>
                            )}
                          </div>
                        ) : item.closed ? (
                          <span className={styles.badgeMuted}>No winner</span>
                        ) : (
                          <span className={styles.subtle}>—</span>
                        )}
                      </td>
                      <td className={styles.actionsCell}>
                        <div className={styles.rowActions}>
                          <button
                            type="button"
                            className={styles.smallButton}
                            onClick={() => viewBids(item.id)}
                          >
                            Bids
                          </button>

                          {item.phase === 'live' && (
                            <button
                              type="button"
                              className={styles.smallButton}
                              disabled={busy !== null}
                              onClick={() => void runAction('end-now', item)}
                            >
                              {isBusy('end-now', item.id) ? 'Ending…' : 'End now'}
                            </button>
                          )}

                          {item.phase === 'ended' && (
                            <button
                              type="button"
                              className={`${styles.smallButton} ${styles.smallPrimary}`}
                              disabled={busy !== null}
                              onClick={() => void runAction('close', item)}
                            >
                              {isBusy('close', item.id) ? 'Closing…' : 'Close & notify'}
                            </button>
                          )}

                          {item.closed && item.winner && !item.winner.paidAt && (
                            <>
                              <button
                                type="button"
                                className={styles.smallButton}
                                disabled={busy !== null}
                                onClick={() => void runAction('resend-winner', item)}
                              >
                                {isBusy('resend-winner', item.id) ? 'Sending…' : 'Resend link'}
                              </button>
                              <button
                                type="button"
                                className={styles.smallButton}
                                disabled={busy !== null}
                                onClick={() => void runAction('next-bidder', item)}
                              >
                                {isBusy('next-bidder', item.id) ? 'Passing…' : 'Next bidder'}
                              </button>
                            </>
                          )}

                          <Link
                            href={`/auction/${item.slug}`}
                            className={styles.smallButton}
                            target="_blank"
                          >
                            View
                          </Link>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <aside className={styles.bidsPane}>
          <h3 className={styles.bidsTitle}>Bids</h3>

          {!selectedItemId && (
            <p className={styles.muted}>Click an item to see every bid and bidder.</p>
          )}
          {selectedItemId && bidsLoading && <p className={styles.muted}>Loading bids…</p>}
          {bidsError && <p className={styles.error}>{bidsError}</p>}

          {bidsPayload && !bidsLoading && (
            <div className={styles.bidsContent}>
              <div className={styles.bidsHeader}>
                <div>
                  <p className={styles.itemTitle}>{bidsPayload.itemTitle}</p>
                  <p className={styles.subtle}>
                    {bidsPayload.bids.filter((b) => b.status === 'confirmed').length} confirmed ·
                    Ends {when(bidsPayload.endsAt)}
                  </p>
                </div>
              </div>

              {bidsPayload.bids.length === 0 ? (
                <p className={styles.muted}>No bids yet.</p>
              ) : (
                <ul className={styles.bidsList}>
                  {[...bidsPayload.bids]
                    .sort((a, b) => {
                      // confirmed first, then unconfirmed, then voided; highest first within each
                      const rank = { confirmed: 0, unconfirmed: 1, voided: 2 } as const;
                      return rank[a.status] - rank[b.status] || b.amountPence - a.amountPence;
                    })
                    .map((bid) => (
                      <li
                        key={bid.id}
                        className={`${styles.bidCard} ${bid.isWinner ? styles.bidWinner : ''}`}
                      >
                        <div className={styles.bidRow}>
                          <span
                            className={`${styles.bidAmount} ${bid.status === 'voided' ? styles.bidVoided : ''}`}
                          >
                            {money(bid.amountPence)}
                          </span>
                          <span>
                            {bid.isWinner && <span className={styles.badgeWinner}>Winner</span>}{' '}
                            {bid.paidAt && <span className={styles.badgePaid}>Paid</span>}
                            {bid.status === 'unconfirmed' && (
                              <span className={styles.badgeMuted}>Unconfirmed</span>
                            )}
                            {bid.status === 'voided' && (
                              <span className={styles.badgeMuted}>Voided</span>
                            )}
                          </span>
                        </div>
                        <p className={styles.bidName}>{bid.name || 'No name given'}</p>
                        <p className={styles.bidEmail}>
                          <a href={`mailto:${bid.email}`}>{bid.email}</a>
                        </p>
                        <p className={styles.bidTime}>{when(bid.createdAt)}</p>
                      </li>
                    ))}
                </ul>
              )}
            </div>
          )}
        </aside>
      </div>
    </section>
  );
}
