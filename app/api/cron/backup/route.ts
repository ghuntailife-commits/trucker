// Nightly backup of every saved list (George, 2026-12-03). See src/backup/backup.ts.
import { NextResponse } from 'next/server';
import { adminDb } from '../../../../src/live/server';
import { backupNow } from '../../../../src/backup/backup';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET, auth = req.headers.get('authorization');
  const fromCron = secret ? auth === `Bearer ${secret}` : /vercel-cron/i.test(req.headers.get('user-agent') ?? '');
  if (!fromCron) return NextResponse.json({ ok: true, backup: 'nightly copy of every saved list, kept 14 days' });
  try { return NextResponse.json({ ok: true, ...(await backupNow(adminDb())) }); }
  catch (e) { console.error('backup failed', e); return NextResponse.json({ error: (e as Error).message }, { status: 500 }); }
}
