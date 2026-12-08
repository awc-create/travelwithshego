// src/app/auction/[slug]/page.tsx
import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { notFound } from 'next/navigation';
import { getAuctionItemDetail } from '@/lib/auction/queries';
import { BIDDER_COOKIE, decodeBidderSession } from '@/lib/auction/bidderSession';
import AuctionItemClient from './AuctionItemClient';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

type AuctionItemPageProps = {
  params: Promise<{ slug: string }>;
};

export async function generateMetadata({ params }: AuctionItemPageProps): Promise<Metadata> {
  const { slug } = await params;
  const detail = await getAuctionItemDetail(slug);
  if (!detail) return { title: 'Auction – Travel with Shego' };
  return {
    title: `${detail.item.title} – Auction | Travel with Shego`,
    description: detail.item.description.slice(0, 160),
    openGraph: detail.item.imageUrl ? { images: [detail.item.imageUrl] } : undefined,
  };
}

export default async function AuctionItemPage({ params }: AuctionItemPageProps) {
  const { slug } = await params;
  const detail = await getAuctionItemDetail(slug);
  if (!detail) notFound();

  const cookieStore = await cookies();
  const bidder = decodeBidderSession(cookieStore.get(BIDDER_COOKIE)?.value);

  return (
    <AuctionItemClient
      item={detail.dto}
      bidder={bidder}
      bidderIsLeading={Boolean(bidder && detail.leaderEmail === bidder.email)}
    />
  );
}
