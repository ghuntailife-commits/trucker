// Daily: Spotter's linked Drive folders pick up new and changed files (src/arc/folders.ts).
// Mondays it also rebuilds the FAQ from recorded presentations (src/arc/extrasServer.ts).
import { NextResponse } from 'next/server';
import { adminDb } from '../../../../src/live/server';
import { listFolders, syncFolder } from '../../../../src/arc/folders';
import { buildFaq } from '../../../../src/arc/extrasServer';

export const maxDuration = 300;

export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET, auth = req.headers.get('authorization');
  const fromCron = secret ? auth === `Bearer ${secret}` : /vercel-cron/i.test(req.headers.get('user-agent') ?? '');
  if (!fromCron) return NextResponse.json({ ok: true, cron: 'daily: Spotter linked folders' });
  const db = adminDb(), start = Date.now();
  // runs alongside the folders, so both fit in the 5 minutes
  const faq = new Date().getUTCDay() === 1 ? buildFaq(db, 'george').catch(e => ({ error: (e as Error).message })) : null;
  const out: { name: string; count: number; pending?: number; error?: string }[] = [];
  for (const f of await listFolders(db)) {
    const left = 270_000 - (Date.now() - start); if (left < 20_000) break;
    const n = await syncFolder(db, f, left - 15_000);
    out.push({ name: n.name, count: Object.keys(n.files).length, pending: n.pending, error: n.error });
  }
  return NextResponse.json({ ok: true, folders: out, faq: faq ? await faq : undefined });
}
