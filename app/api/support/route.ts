// Support & ideas (George, 2026-12-19). GET: the tickets you may see (George all, everyone else their own).
// POST { action: 'new', kind, title, text, pics?, where? } -> { ticket }
// Each ticket's kv row belongs to the sender (owner), so only they, their lead and George can read it.
// POST { action: 'note', id, text?, status?, pics? }       -> { ticket }   (status: George only)
import { NextResponse } from 'next/server';
import { randomUUID } from 'node:crypto';
import { adminDb, whoIsCalling } from '../../../src/live/server';
import { SUPPORT_KEY, newTicket, addNote, visibleTickets, sortTickets, type Ticket } from '../../../src/support/tickets';

export const maxDuration = 30;

async function who(req: Request) {
  const db = adminDb();
  const me = await whoIsCalling(db, req.headers.get('authorization'));
  if ('error' in me) return { db, error: me.error };
  const { data } = await db.from('people').select('name').eq('agent_id', me.agentId).maybeSingle();
  return { db, me: { id: me.agentId, name: (data?.name as string | undefined) || me.agentId, admin: me.role === 'admin' } };
}

export async function GET(req: Request) {
  try {
    const w = await who(req);
    if (!w.me) return NextResponse.json({ error: w.error }, { status: 401 });
    const { data, error } = await w.db.from('kv').select('value').eq('key', SUPPORT_KEY);
    if (error) throw new Error(error.message);
    const all = (data ?? []).map(r => r.value as Ticket).filter(t => t && t.id);
    return NextResponse.json({ tickets: sortTickets(visibleTickets(all, w.me)), admin: w.me.admin, me: w.me.id });
  } catch (e) { return NextResponse.json({ error: (e as Error).message }, { status: 500 }); }
}

export async function POST(req: Request) {
  try {
    const w = await who(req);
    if (!w.me) return NextResponse.json({ error: w.error }, { status: 401 });
    const body = await req.json() as Record<string, unknown>;
    const now = Date.now();
    let t: Ticket | { error: string };
    if (body.action === 'new') {
      t = newTicket({ ...body, version: process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) }, w.me, now, `${now.toString(36)}-${randomUUID().slice(0, 6)}`);
    } else if (body.action === 'note') {
      const { data } = await w.db.from('kv').select('value').eq('key', SUPPORT_KEY).eq('part', String(body.id ?? '')).maybeSingle();
      if (!data) return NextResponse.json({ error: 'That ticket is gone.' }, { status: 404 });
      t = addNote(data.value as Ticket, w.me, body, now);
    } else return NextResponse.json({ error: 'Unknown action.' }, { status: 400 });
    if ('error' in t) return NextResponse.json({ error: t.error }, { status: 400 });
    const { error } = await w.db.from('kv').upsert({ key: SUPPORT_KEY, part: t.id, owner: t.by, value: t, updated_at: new Date(now).toISOString() }, { onConflict: 'key,part' });
    if (error) throw new Error(error.message);
    return NextResponse.json({ ticket: t });
  } catch (e) { return NextResponse.json({ error: (e as Error).message }, { status: 500 }); }
}
