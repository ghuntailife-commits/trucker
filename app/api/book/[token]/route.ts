// Booking link (George, 2026-12-01): the public page behind an agent's booking link. GET lists open half hours;
// POST books one. No sign-in: the random token in the link is the key, and only open times and the agent's first
// name ever leave the server. A booking goes to the agent's inbox, which their own screen applies.
import { NextResponse } from 'next/server';
import { adminDb, teamSettings } from '../../../../src/live/server';
import { applyBooking, checkForm, openSlots, takenTimes, type Booking, type BookForm } from '../../../../src/calendar/booking';
import { occurrencesBetween, type MyEvent } from '../../../../src/calendar/myEvents';
import { DEFAULT_HOURS, BLOCK_MS, type WorkHours } from '../../../../src/calendar/grid';
import { accessToken, listOthers } from '../../../../src/calendar/google';
import { mergeInbox, type Inbox } from '../../../../src/app-store/inbox';
import type { Contact } from '../../../../src/rules/types';

export const maxDuration = 30;
type Box = { events?: MyEvent[]; hours?: WorkHours; booking?: Booking };

async function load(token: string) {
  if (!/^[a-z0-9]{6,40}$/.test(token)) return null;
  const db = adminDb();
  const { data } = await db.from('kv').select('key,value').like('key', 'dispatch-events-%').eq('value->booking->>token', token).limit(1);
  const row = data?.[0];
  const box = row?.value as Box | undefined;
  if (!row || !box?.booking?.on) return null;
  const agent = String(row.key).replace(/^dispatch-events-/, '');
  const now = Date.now(), b = box.booking;
  const [team, tzRow, contactRows, inboxRow, tok] = await Promise.all([
    teamSettings(db),
    db.from('kv').select('value').eq('key', `dispatch-tz-${agent}`).maybeSingle(),
    db.from('kv').select('key,value').like('key', `dispatch-agent-${agent}%`).like('part', 'c:%'),
    db.from('kv').select('value').eq('key', `dispatch-inbox-${agent}`).eq('part', 'all').maybeSingle(),
    db.from('google_tokens').select('refresh_token').eq('agent_id', agent).maybeSingle(),
  ]);
  const tz = typeof tzRow.data?.value === 'string' ? tzRow.data.value : 'America/New_York';
  const contacts: Contact[] = [];
  for (const r of contactRows.data ?? []) if (String(r.key).replace(/^dispatch-agent-/, '').replace(/-v\d+$/, '') === agent) contacts.push(...((Array.isArray(r.value) ? r.value : []) as Contact[]));
  const inbox = (inboxRow.data?.value ?? null) as Inbox | null;
  const until = now + (b.days + 1) * 86_400_000;
  // busy: the agent's own events, bookings not yet picked up, and their other Google Calendar events
  const busy = occurrencesBetween((box.events ?? []).filter(e => !e.allDay), now, until, tz).map(e => ({ start: e.start, len: e.mins * 60_000 }));
  if (tok.data?.refresh_token) {
    try { const at = await accessToken(tok.data.refresh_token); for (const e of await listOthers(at, now, until)) if (!e.allDay) busy.push({ start: e.start, len: Math.max(BLOCK_MS, e.end - e.start) }); }
    catch { /* Google is optional here */ }
  }
  const taken = [...takenTimes(contacts, now), ...takenTimes([...(inbox?.contacts ?? []), ...(inbox?.changed ?? [])], now)];
  const open = openSlots({ now, tz, hours: box.hours ?? DEFAULT_HOURS, days: b.days, notice: b.notice, taken, busy });
  const name = team?.agents.find(a => a.id === agent)?.name ?? '';
  return { agent, b, tz, contacts, inbox, open, name: name.split(' ')[0] };
}

export async function GET(_req: Request, ctx: { params: Promise<{ token: string }> }) {
  try {
    const { token } = await ctx.params;
    const x = await load(token);
    if (!x) return NextResponse.json({ error: 'This booking link is off or has changed. Please ask for a new one.' }, { status: 404 });
    return NextResponse.json({ name: x.name, title: x.b.title ?? '', note: x.b.note ?? '', tz: x.tz, open: x.open });
  } catch (e) { return NextResponse.json({ error: (e as Error).message }, { status: 500 }); }
}

export async function POST(req: Request, ctx: { params: Promise<{ token: string }> }) {
  try {
    const { token } = await ctx.params;
    const x = await load(token);
    if (!x) return NextResponse.json({ error: 'This booking link is off or has changed. Please ask for a new one.' }, { status: 404 });
    const f = await req.json() as BookForm & { website?: string };
    if (f.website) return NextResponse.json({ ok: true });   // a bot filled the hidden field
    const bad = checkForm(f, x.open);
    if (bad) return NextResponse.json({ error: bad, open: x.open }, { status: 400 });
    const pending = (x.inbox?.contacts ?? []).filter(c => /Booked online/.test(c.notes)).length;
    if (pending >= 20) return NextResponse.json({ error: 'Too many bookings at once. Please try again later.' }, { status: 429 });
    const id = `web-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
    const { changed, added } = applyBooking(x.contacts, { at: f.at, first: String(f.first ?? ''), last: String(f.last ?? ''), phone: String(f.phone ?? ''),
      email: String(f.email ?? ''), note: String(f.note ?? '') }, Date.now(), x.tz, id);
    const next = mergeInbox(x.inbox, { contacts: added ? [added] : [], removed: [], changed: changed ? [changed] : [] });
    const { error } = await adminDb().from('kv').upsert({ key: `dispatch-inbox-${x.agent}`, part: 'all', owner: x.agent, value: next, updated_at: new Date().toISOString() });
    if (error) return NextResponse.json({ error: 'Could not book that time. Please try again.' }, { status: 500 });
    return NextResponse.json({ ok: true, at: f.at, name: x.name });
  } catch (e) { return NextResponse.json({ error: (e as Error).message }, { status: 500 }); }
}
