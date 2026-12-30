// Nightly backup of every saved list (George, 2026-12-03). See src/backup/backup.ts.
import { NextResponse } from 'next/server';
import { adminDb } from '../../../../src/live/server';
import { backupNow } from '../../../../src/backup/backup';
import { rebuildOptOuts } from '../../../../src/optout/server';
import { pruneClaims } from '../../../../src/optout/textGate';
import { readDays } from '../../../../src/costs/useStore';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET, auth = req.headers.get('authorization');
  const fromCron = secret ? auth === `Bearer ${secret}` : /vercel-cron/i.test(req.headers.get('user-agent') ?? '');
  if (!fromCron) return NextResponse.json({ ok: true, backup: 'nightly copy of every saved list, kept 14 days' });
  try {
    const db = adminDb(), at = Date.now();
    // the team's Do Not Call numbers are matched to the saved lists once a night (George, 2026-12-22)
    let optOuts: unknown = null;
    const out = await backupNow(db, at, async rows => { optOuts = await rebuildOptOuts(db, rows, at).catch(e => `failed: ${(e as Error).message}`); });
    // the dialer-cost record (George, 2026-12-11): yesterday's calls and texts per agent, counted once and kept
    const day = (ms: number) => new Date(ms).toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
    const costs = await readDays(db, [day(Date.now() - 86_400_000)], day(Date.now())).then(r => Object.keys(r.days).length, e => `failed: ${(e as Error).message}`);
    await pruneClaims(db, at).catch(e => console.error('text claims prune', (e as Error).message));
    return NextResponse.json({ ok: true, ...out, costs, optOuts });
  }
  catch (e) { console.error('backup failed', e); return NextResponse.json({ error: (e as Error).message }, { status: 500 }); }
}
