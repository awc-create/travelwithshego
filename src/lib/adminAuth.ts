// src/lib/adminAuth.ts
//
// One guard for every admin-only API route. Returns a 401 response when the
// caller is not a signed-in admin, or null when they are — so a route can do:
//
//   const denied = await requireAdmin();
//   if (denied) return denied;
import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';

export async function isAdminSession(): Promise<boolean> {
  try {
    const session = await getServerSession(authOptions);
    return Boolean(session?.user?.email) && session?.user?.role === 'admin';
  } catch (err) {
    console.error('[ADMIN_AUTH_SESSION_ERROR]', err);
    return false;
  }
}

export async function requireAdmin(): Promise<NextResponse | null> {
  if (await isAdminSession()) return null;
  return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
}
