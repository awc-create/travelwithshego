// src/app/api/admin/auction/route.ts
import { NextResponse } from 'next/server';
import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { requireAdmin } from '@/lib/adminAuth';

type Body = Record<string, unknown>;

function parseDate(value: unknown): Date | null | 'invalid' {
  if (value === null || value === '' || value === undefined) return null;
  const d = new Date(String(value));
  return Number.isNaN(d.getTime()) ? 'invalid' : d;
}

/**
 * Turn a request body into item fields. With `partial`, only keys present in
 * the body are returned (so a reorder or toggle doesn't wipe other fields).
 */
function parseItem(
  body: Body,
  partial: boolean
): { data: Prisma.AuctionItemUpdateInput } | { error: string } {
  const has = (k: string) => !partial || Object.prototype.hasOwnProperty.call(body, k);
  const data: Prisma.AuctionItemUpdateInput = {};

  if (has('slug')) {
    const slug = String(body.slug ?? '')
      .trim()
      .toLowerCase();
    if (!/^[a-z0-9-]+$/.test(slug))
      return { error: 'Slug must use lowercase letters, numbers and dashes.' };
    data.slug = slug;
  }
  if (has('title')) {
    const title = String(body.title ?? '').trim();
    if (!title) return { error: 'Title is required.' };
    data.title = title;
  }
  if (has('description')) data.description = String(body.description ?? '').trim();
  if (has('imageUrl')) data.imageUrl = body.imageUrl ? String(body.imageUrl).trim() : null;
  if (has('pricePence')) {
    const n = Number(body.pricePence ?? 0);
    if (!Number.isInteger(n) || n < 0)
      return { error: 'Starting bid must be a whole number of pence.' };
    data.pricePence = n;
  }
  if (has('minIncrementPence') && body.minIncrementPence !== undefined) {
    const n = Number(body.minIncrementPence);
    if (!Number.isInteger(n) || n < 1) return { error: 'Bid increment must be at least 1p.' };
    data.minIncrementPence = n;
  }
  if (has('sortOrder')) {
    const n = Number(body.sortOrder ?? 0);
    data.sortOrder = Number.isFinite(n) ? Math.trunc(n) : 0;
  }
  if (has('active')) data.active = Boolean(body.active);

  const startsAt = has('startsAt') ? parseDate(body.startsAt) : undefined;
  const endsAt = has('endsAt') ? parseDate(body.endsAt) : undefined;
  if (startsAt === 'invalid' || endsAt === 'invalid') return { error: 'Invalid date.' };
  if (startsAt !== undefined) data.startsAt = startsAt;
  if (endsAt !== undefined) data.endsAt = endsAt;
  if (startsAt && endsAt && startsAt >= endsAt) {
    return { error: 'The auction must end after it starts.' };
  }

  return { data };
}

function prismaError(err: unknown): NextResponse {
  if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
    return NextResponse.json(
      { error: 'That slug is already used by another item.' },
      { status: 409 }
    );
  }
  console.error('[ADMIN_AUCTION_ERROR]', err);
  return NextResponse.json({ error: 'Something went wrong saving the item.' }, { status: 500 });
}

// GET all items
export async function GET() {
  const denied = await requireAdmin();
  if (denied) return denied;

  const items = await prisma.auctionItem.findMany({ orderBy: { sortOrder: 'asc' } });
  return NextResponse.json(items);
}

// CREATE
export async function POST(req: Request) {
  const denied = await requireAdmin();
  if (denied) return denied;

  const body = ((await req.json().catch(() => null)) ?? {}) as Body;
  const parsed = parseItem(body, false);
  if ('error' in parsed) return NextResponse.json({ error: parsed.error }, { status: 400 });

  try {
    const item = await prisma.auctionItem.create({
      data: parsed.data as Prisma.AuctionItemCreateInput,
    });
    return NextResponse.json(item);
  } catch (err) {
    return prismaError(err);
  }
}

// UPDATE (partial — only fields sent are changed)
export async function PUT(req: Request) {
  const denied = await requireAdmin();
  if (denied) return denied;

  const body = ((await req.json().catch(() => null)) ?? {}) as Body;
  const id = String(body.id ?? '');
  if (!id) return NextResponse.json({ error: 'Missing id' }, { status: 400 });

  const parsed = parseItem(body, true);
  if ('error' in parsed) return NextResponse.json({ error: parsed.error }, { status: 400 });

  try {
    const updated = await prisma.auctionItem.update({ where: { id }, data: parsed.data });
    return NextResponse.json(updated);
  } catch (err) {
    return prismaError(err);
  }
}

// DELETE — refused once real bids exist, so bid history and payments are kept.
export async function DELETE(req: Request) {
  const denied = await requireAdmin();
  if (denied) return denied;

  const body = ((await req.json().catch(() => null)) ?? {}) as Body;
  const id = String(body.id ?? '');
  if (!id) return NextResponse.json({ error: 'Missing id' }, { status: 400 });

  const [confirmedBids, donations] = await Promise.all([
    prisma.auctionBid.count({ where: { auctionItemId: id, confirmedAt: { not: null } } }),
    prisma.donation.count({ where: { auctionItemId: id } }),
  ]);

  if (confirmedBids > 0 || donations > 0) {
    return NextResponse.json(
      {
        error:
          'This item has bids or payments, so it can’t be deleted. Untick “Active” to hide it from the site instead.',
      },
      { status: 409 }
    );
  }

  await prisma.auctionItem.delete({ where: { id } });
  return NextResponse.json({ ok: true });
}
