// src/app/auction/success/page.tsx
import Link from 'next/link';

export const metadata = { title: 'Payment received – Travel with Shego' };

export default function AuctionSuccessPage() {
  return (
    <main className="auction-success-page">
      <section
        style={{ padding: '72px 16px', textAlign: 'center', maxWidth: 620, margin: '0 auto' }}
      >
        <h1>JazakAllahu khayran — payment received</h1>
        <p>
          Thank you for completing your winning bid. A receipt is on its way to your inbox, and
          we’ll be in touch about delivery or collection.
        </p>
        <p>Every pound goes towards the school and safe home for orphaned children in Baraawe.</p>
        <p style={{ marginTop: '24px' }}>
          <Link href="/auction">← Back to the auction</Link>
        </p>
      </section>
    </main>
  );
}
