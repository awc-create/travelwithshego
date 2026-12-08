-- Auction v2: scheduled start, bid increments, email-confirmed bids,
-- voiding (pass to next bidder) and payment tracking.

-- AuctionItem
ALTER TABLE "AuctionItem" ADD COLUMN "minIncrementPence" INTEGER NOT NULL DEFAULT 100;
ALTER TABLE "AuctionItem" ADD COLUMN "startsAt" TIMESTAMP(3);
ALTER TABLE "AuctionItem" ADD COLUMN "closedAt" TIMESTAMP(3);
ALTER TABLE "AuctionItem" ADD COLUMN "winnerNotifiedAt" TIMESTAMP(3);

-- AuctionBid
ALTER TABLE "AuctionBid" ADD COLUMN "confirmedAt" TIMESTAMP(3);
ALTER TABLE "AuctionBid" ADD COLUMN "verifyTokenHash" TEXT;
ALTER TABLE "AuctionBid" ADD COLUMN "verifyExpiresAt" TIMESTAMP(3);
ALTER TABLE "AuctionBid" ADD COLUMN "voidedAt" TIMESTAMP(3);
ALTER TABLE "AuctionBid" ADD COLUMN "paidAt" TIMESTAMP(3);
ALTER TABLE "AuctionBid" ADD COLUMN "donationId" TEXT;

-- Bids placed before email confirmation existed are treated as confirmed.
UPDATE "AuctionBid" SET "confirmedAt" = "createdAt" WHERE "confirmedAt" IS NULL;

CREATE UNIQUE INDEX "AuctionBid_verifyTokenHash_key" ON "AuctionBid"("verifyTokenHash");
CREATE INDEX "AuctionBid_auctionItemId_confirmedAt_idx" ON "AuctionBid"("auctionItemId", "confirmedAt");
CREATE INDEX "AuctionBid_email_idx" ON "AuctionBid"("email");

-- Deleting an auction item now removes its bids too.
ALTER TABLE "AuctionBid" DROP CONSTRAINT "AuctionBid_auctionItemId_fkey";
ALTER TABLE "AuctionBid" ADD CONSTRAINT "AuctionBid_auctionItemId_fkey"
  FOREIGN KEY ("auctionItemId") REFERENCES "AuctionItem"("id") ON DELETE CASCADE ON UPDATE CASCADE;
