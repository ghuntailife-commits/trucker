// Settings > Claude connector (George, 2026-12-01): the admin makes, lists and turns off connector links.
// A link is shown once when made; only its fingerprint and last 4 characters are kept.
import { NextResponse } from 'next/server';
import { adminDb, whoIsCalling } from '../../../src/live/server';
import { publicUrl } from '../../../src/twilio/server';
import { KEYS, fingerprint, newKey, type KeyRow } from '../../../src/mcp/keys';

async function admin(req: Request) {
  const me = await whoIsCalling(adminDb(), req.headers.get('authorization'));
  if ('error' in me) return { error: NextResponse.json({ error: me.error }, { status: 401 }) };
  if (me.role !== 'admin') return { error: NextResponse.json({ error: 'Only the admin can manage the Claude connector.' }, { status: 403 }) };
  return { me };
}

export async function GET(req: Request) {
  const a = await admin(req); if ('error' in a) return a.error;
  const { data, error } = await adminDb().from('kv').select('part,value').eq('key', KEYS);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ keys: (data ?? []).map(r => ({ id: r.part, ...(r.value as KeyRow) })).filter(k => !k.off).sort((x, y) => y.at - x.at) });
}

export async function POST(req: Request) {
  const a = await admin(req); if ('error' in a) return a.error;
  const b = await req.json().catch(() => ({})) as { agent?: string; label?: string; off?: string };
  const db = adminDb();
  if (b.off) {   // turn a link off: kept, marked off, so it stops working at once
    const { data } = await db.from('kv').select('value').eq('key', KEYS).eq('part', b.off).maybeSingle();
    if (!data) return NextResponse.json({ error: 'No such link.' }, { status: 404 });
    await db.from('kv').update({ value: { ...(data.value as KeyRow), off: true }, updated_at: new Date().toISOString() }).eq('key', KEYS).eq('part', b.off);
    return NextResponse.json({ ok: true });
  }
  const key = newKey();
  const row: KeyRow = { agent: b.agent || a.me.agentId, label: String(b.label ?? 'Claude').slice(0, 60), at: Date.now(), tail: key.slice(-4) };
  const { error } = await db.from('kv').upsert({ key: KEYS, part: fingerprint(key), owner: 'george', value: row, updated_at: new Date().toISOString() });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ url: `${publicUrl(req).base}/api/mcp/${key}`, ...row });
}
