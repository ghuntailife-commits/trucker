// Settings > Set up Telnyx (admin): makes the calling profile, the browser phones' connection and the numbers' app at
// Telnyx, points every number at Dispatch, and remembers it all in kv dispatch-telnyx/setup (George, 2026-11-28).
import { NextResponse } from 'next/server';
import { adminDb, whoIsCalling } from '../../../../src/live/server';
import { publicUrl } from '../../../../src/twilio/server';
import { readSetup, setUpTelnyx } from '../../../../src/telnyx/server';
import { telnyxMissing } from '../../../../src/telnyx/telnyx';

export const maxDuration = 60;

async function admin(req: Request) {
  const db = adminDb();
  const me = await whoIsCalling(db, req.headers.get('authorization'));
  if ('error' in me) return { db, error: me.error };
  if (me.role !== 'admin') return { db, error: 'Only an admin can set up Telnyx.' };
  return { db, error: '' };
}

export async function GET(req: Request) {
  const { db, error } = await admin(req);
  if (error) return NextResponse.json({ error }, { status: 401 });
  const { data } = await db.from('kv').select('part,value').eq('key', 'dispatch-telnyx').in('part', ['log', 'errors']);
  const part = (k: string) => { const v = (data ?? []).find(r => r.part === k)?.value; return Array.isArray(v) ? v : []; };
  return NextResponse.json({ missing: telnyxMissing(), setup: await readSetup(db), log: part('log'), errors: part('errors') });
}

export async function POST(req: Request) {
  const { db, error } = await admin(req);
  if (error) return NextResponse.json({ error }, { status: 401 });
  const missing = telnyxMissing();
  if (missing.length) return NextResponse.json({ error: `Add ${missing.join(' and ')} in Vercel first, then redeploy.` }, { status: 400 });
  const log: string[] = [];
  try {
    // Telnyx must reach the www address (the bare one redirects, and webhooks don't follow redirects)
    const base = publicUrl(req).base.replace('://dispatchdialer.com', '://www.dispatchdialer.com');
    const setup = await setUpTelnyx(base, s => log.push(s));
    const { error: saveErr } = await db.from('kv').upsert({ key: 'dispatch-telnyx', part: 'setup', owner: 'george', value: setup, updated_at: new Date().toISOString() }, { onConflict: 'key,part' });
    if (saveErr) throw new Error(`Telnyx is set up, but Dispatch could not remember it: ${saveErr.message}`);
    return NextResponse.json({ setup, log });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message, log }, { status: 500 });
  }
}
