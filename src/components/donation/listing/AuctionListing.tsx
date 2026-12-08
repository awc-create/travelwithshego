// src/components/donation/listing/AuctionListing.tsx
'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import styles from './AuctionListing.module.scss';

export const auctionListingMetadata = {
  title: 'All Donation Auction Items – Travel with Shego',
  description:
    'Browse all available auction items. Bid on checked and graded electronics while your donation supports children and families in Baraawe.',
};

// This should match what /api/auction/public returns
export type PublicAuctionItem = {
  id: string;
  slug: string;
  title: string;
  description: string;
  imageUrl: string | null;
  pricePence: number;
  highestBidPence: number | null;
  bidCount: number;
  endsAt: string | null; // ISO string from API
  phase?: 'scheduled' | 'live' | 'ended' | 'closed';
};

const ITEMS_PER_PAGE = 4;
const AUTOPLAY_MS = 7000;
const SWIPE_THRESHOLD = 50; // px

const formatMoney = (pence: number | null) => {
  if (pence == null) return '£0';
  return new Intl.NumberFormat('en-GB', {
    style: 'currency',
    currency: 'GBP',
    maximumFractionDigits: 0,
  })
    .format(pence / 100)
    .replace('.00', '');
};

const formatTimeLeft = (endsAt: string | null) => {
  if (!endsAt) return '—';

  const end = new Date(endsAt).getTime();
  const now = Date.now();
  const diffMs = end - now;
  if (diffMs <= 0) return 'Ended';

  const diffHours = diffMs / (1000 * 60 * 60);
  if (diffHours < 1) {
    const mins = Math.round(diffHours * 60);
    return `${mins} min${mins === 1 ? '' : 's'}`;
  }
  if (diffHours < 24) {
    const hrs = Math.round(diffHours);
    return `${hrs} hour${hrs === 1 ? '' : 's'}`;
  }
  const days = Math.round(diffHours / 24);
  return `${days} day${days === 1 ? '' : 's'}`;
};

export default function AuctionListing() {
  // 👇 hooks are always called
  const [items, setItems] = useState<PublicAuctionItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [currentPage, setCurrentPage] = useState(0);

  const touchStartX = useRef<number | null>(null);
  const autoplayRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Fetch live auction items from API
  useEffect(() => {
    let cancelled = false;

    async function fetchItems() {
      try {
        setLoading(true);
        const res = await fetch('/api/auction/public', { cache: 'no-store' });

        if (!res.ok) {
          throw new Error('Failed to load items');
        }

        const data = (await res.json()) as PublicAuctionItem[];

        if (!cancelled) {
          setItems(data);
          setCurrentPage(0);
        }
      } catch (err) {
        console.error('[AUCTION_LISTING_ERROR]', err);
        if (!cancelled) {
          setItems([]);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    fetchItems();

    return () => {
      cancelled = true;
    };
  }, []);

  const pages = useMemo(() => {
    if (!items.length) return [];
    const chunks: PublicAuctionItem[][] = [];
    for (let i = 0; i < items.length; i += ITEMS_PER_PAGE) {
      chunks.push(items.slice(i, i + ITEMS_PER_PAGE));
    }
    return chunks;
  }, [items]);

  const pageCount = pages.length || 1;

  const goToPage = (index: number) => {
    if (!pages.length) return;
    const next = (index + pageCount) % pageCount;
    setCurrentPage(next);
  };

  const handleNext = () => goToPage(currentPage + 1);
  const handlePrev = () => goToPage(currentPage - 1);

  // Autoplay
  useEffect(() => {
    if (pages.length < 2) return;

    if (autoplayRef.current) {
      clearInterval(autoplayRef.current);
    }

    autoplayRef.current = setInterval(() => {
      setCurrentPage((prev) => (prev + 1) % pageCount);
    }, AUTOPLAY_MS);

    return () => {
      if (autoplayRef.current) clearInterval(autoplayRef.current);
    };
  }, [pages.length, pageCount]);

  // Touch/swipe handlers
  const onTouchStart: React.TouchEventHandler<HTMLDivElement> = (event) => {
    touchStartX.current = event.touches[0].clientX;
  };

  const onTouchEnd: React.TouchEventHandler<HTMLDivElement> = (event) => {
    if (touchStartX.current == null) return;
    const endX = event.changedTouches[0].clientX;
    const deltaX = endX - touchStartX.current;

    if (deltaX > SWIPE_THRESHOLD) {
      handlePrev();
    } else if (deltaX < -SWIPE_THRESHOLD) {
      handleNext();
    }

    touchStartX.current = null;
  };

  const isSkeleton = loading && !items.length;
  // Nothing open to bid on → show the “coming soon” state instead of an empty carousel
  const comingSoon = !loading && items.length === 0;

  return (
    <section id="auction" className={styles.wrap} aria-labelledby="auction-listing-heading">
      <div className={styles.inner}>
        <header className={styles.header}>
          <div>
            <h2 id="auction-listing-heading" className={styles.heading}>
              {comingSoon ? (
                <>
                  Auction <span className={styles.gold}>coming soon</span>
                </>
              ) : (
                <>
                  Browse all <span className={styles.gold}>Auction</span> items
                </>
              )}
            </h2>
            <p className={styles.sub}>
              {comingSoon ? (
                <>
                  New items are added regularly. Every winning bid becomes a donation that supports
                  the school and orphans&apos; home in Baraawe.
                </>
              ) : (
                <>
                  Every winning bid becomes a <span className={styles.gold}>donation</span> that
                  supports housing, education and care in Baraawe.
                </>
              )}
            </p>
          </div>
        </header>

        {comingSoon ? (
          <>
            <div className={styles.comingSoonBox}>
              <p>
                No items are open for bidding right now. Please check back soon — or support the
                project today with a direct donation.
              </p>
            </div>

            <p className={styles.footerNote}>
              All future auction items will be checked, graded and securely wiped before listing. No
              cash-in-person for auction wins — payment will be handled only through our official
              donation account.
            </p>
          </>
        ) : (
          <>
            <div className={styles.carousel} onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
              <div
                className={styles.track}
                style={{ transform: `translateX(-${currentPage * 100}%)` }}
              >
                {isSkeleton
                  ? Array.from({ length: 1 }).map((_, idx) => (
                      <div key={idx} className={`${styles.slide} ${styles.skeleton}`} />
                    ))
                  : pages.map((pageItems, pageIndex) => (
                      <div key={pageIndex} className={styles.slide}>
                        <div className={styles.pageGrid}>
                          {pageItems.map((item) => {
                            const currentBid =
                              item.highestBidPence != null ? item.highestBidPence : item.pricePence;
                            const isNew = item.bidCount === 0;

                            return (
                              <article key={item.id} className={styles.card}>
                                <Link
                                  href={`/auction/${item.slug}`}
                                  className={styles.cardLink}
                                  aria-label={`View auction item ${item.title}`}
                                >
                                  <div className={styles.thumb}>
                                    <Image
                                      src={item.imageUrl || '/assets/hero-poster.jpg'}
                                      alt={item.title}
                                      fill
                                      sizes="(max-width: 768px) 100vw, 280px"
                                      className={styles.img}
                                    />
                                    {isNew && <span className={styles.badgeNew}>New</span>}
                                  </div>

                                  <div className={styles.body}>
                                    <h3 className={styles.title}>{item.title}</h3>
                                    <p className={styles.desc}>{item.description}</p>

                                    <dl className={styles.meta}>
                                      <div className={styles.metaRow}>
                                        <dt>Current bid</dt>
                                        <dd>{formatMoney(currentBid)}</dd>
                                      </div>
                                      <div className={styles.metaRow}>
                                        <dt>Bids</dt>
                                        <dd>{item.bidCount}</dd>
                                      </div>
                                      <div className={styles.metaRow}>
                                        <dt>Time left</dt>
                                        <dd>
                                          {item.phase === 'scheduled'
                                            ? 'Opens soon'
                                            : formatTimeLeft(item.endsAt)}
                                        </dd>
                                      </div>
                                    </dl>

                                    <span className={styles.cta}>Place a bid →</span>
                                  </div>
                                </Link>
                              </article>
                            );
                          })}
                        </div>
                      </div>
                    ))}
              </div>

              {!isSkeleton && pageCount > 1 && (
                <>
                  <div className={styles.nav}>
                    <button
                      type="button"
                      className={styles.navBtn}
                      onClick={handlePrev}
                      aria-label="Previous auction items"
                    >
                      ‹
                    </button>
                    <button
                      type="button"
                      className={styles.navBtn}
                      onClick={handleNext}
                      aria-label="Next auction items"
                    >
                      ›
                    </button>
                  </div>

                  <div className={styles.dots}>
                    {pages.map((_, idx) => (
                      <button
                        key={idx}
                        type="button"
                        className={`${styles.dot} ${idx === currentPage ? styles.dotActive : ''}`}
                        onClick={() => goToPage(idx)}
                        aria-label={`Go to slide ${idx + 1}`}
                      />
                    ))}
                  </div>
                </>
              )}
            </div>

            <p className={styles.footerNote}>
              All items are checked, graded and securely wiped before listing. No cash-in-person for
              auction wins — payment is handled through our official donation account only.
            </p>
          </>
        )}
      </div>
    </section>
  );
}
