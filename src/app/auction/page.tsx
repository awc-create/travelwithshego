// src/app/auction/page.tsx
import type { Metadata } from 'next';
import { getPublicAuctionItems } from '@/lib/auction/queries';
import AuctionClient from './AuctionClient';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export const metadata: Metadata = {
  title: 'Charity Auction – Travel with Shego',
  description:
    'Bid on donated items. Every winning bid goes towards the school and safe home for orphaned children in Baraawe.',
};

export default async function AuctionPage() {
  const items = await getPublicAuctionItems({ includeEnded: true });
  return <AuctionClient items={items} />;
}
