// The Phone tab (George, 2026-11-28): texts as conversations like a messenger app, and missed calls with who called
// and when, after hours too. Everything comes from quo_events (Quo's and Dispatch's own calls and texts), which the
// server logs whether or not the agent has Dispatch open. Pure, tested in test/phone.test.ts.
import { digits10 } from '../contacts/phones';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;
export interface PhoneEvent { id: string; type: string; phone: string; at: number; payload: Any }
export interface Who { id: string; name: string }

export const PHONE_TYPES = ['message.received', 'message.delivered', 'message.sent', 'message.failed', 'call.missed', 'call.completed', 'call.voicemail'];

const rec = (p: Any) => p?.data?.resource ?? p?.data?.object ?? {};

/** A missed incoming Dispatch call, as a stored event (the ringing ended with nobody answering). */
export function missedRow(sid: string, agent: string | null, from: string, why: string): Record<string, unknown> {
  return { id: `call.missed:${sid}`, agent_id: agent, type: 'call.missed', call_id: sid, phone: from, at: new Date().toISOString(), applied: true,
    payload: { source: 'twilio', type: 'call.missed', data: { object: { id: sid, why } } } };
}

/** Outside 9 AM to 9 PM Eastern, or on a Sunday. */
export function afterHours(at: number, tz = 'America/New_York'): boolean {
  const p = new Intl.DateTimeFormat('en-US', { timeZone: tz, hour: 'numeric', hourCycle: 'h23', weekday: 'short' }).formatToParts(at);
  const h = Number(p.find(x => x.type === 'hour')?.value ?? 12), wd = p.find(x => x.type === 'weekday')?.value;
  return h < 9 || h >= 21 || wd === 'Sun';
}

export interface Msg { id: string; at: number; mine: boolean; text: string; failed?: boolean; via: 'Dispatch' | 'Quo'; pics?: string[] }
const links = (v: unknown): string[] => (Array.isArray(v) ? v : [v]).filter((x): x is string => typeof x === 'string' && /^https:\/\//.test(x)).slice(0, 10);
export interface Convo { phone: string; who: Who | null; msgs: Msg[]; last: Msg; unread: number }

/** Texts grouped by the other person's number, newest conversation first. `seen` = when each was last opened. */
export function conversations(events: PhoneEvent[], whoByPhone: (p10: string) => Who | null, seen: Record<string, number> = {}): Convo[] {
  const by = new Map<string, Msg[]>();
  const failed = new Set<string>();
  for (const e of events) if (e.type === 'message.failed') failed.add(digits10(e.phone));
  for (const e of [...events].sort((a, b) => a.at - b.at)) {
    const p10 = digits10(e.phone);
    if (p10.length !== 10) continue;
    const via = e.payload?.source === 'twilio' ? 'Dispatch' : 'Quo';
    let m: Msg | null = null;
    if (e.type === 'message.received') m = { id: e.id, at: e.at, mine: false, via, text: String(rec(e.payload).text ?? rec(e.payload).body ?? rec(e.payload).content ?? '').trim() };
    else if (e.type === 'message.delivered') m = { id: e.id, at: e.at, mine: true, via, text: String(rec(e.payload).text ?? rec(e.payload).body ?? rec(e.payload).content ?? '').trim() };
    else if (e.type === 'message.sent') m = { id: e.id, at: e.at, mine: true, via, text: String(e.payload?.text ?? '').trim() };
    else if (e.type === 'message.failed') {
      const list = by.get(p10); const lastMine = list && [...list].reverse().find(x => x.mine);
      if (lastMine) lastMine.failed = true;
      continue;
    }
    if (!m) continue;
    // pictures (George, 2026-12-01): sent ones keep their link from now on; received ones carry the carrier's links
    const pics = links(e.type === 'message.sent' ? e.payload?.pic : (rec(e.payload).media ?? rec(e.payload).mediaUrls ?? rec(e.payload).media_urls));
    if (pics.length) { m.pics = pics; m.text = m.text.replace(/\s*\[(a picture|\d+ pictures)\]\s*/, ' ').trim(); }
    if (!m.text && !m.pics) m.text = m.mine ? '(text sent)' : '(empty text)';
    (by.get(p10) ?? by.set(p10, []).get(p10)!).push(m);
  }
  const out: Convo[] = [];
  for (const [p10, msgs] of by) {
    const last = msgs[msgs.length - 1];
    const s = seen[p10] ?? 0;
    out.push({ phone: p10, who: whoByPhone(p10), msgs, last, unread: msgs.filter(m => !m.mine && m.at > s).length });
  }
  return out.sort((a, b) => b.last.at - a.last.at);
}

export interface Missed { id: string; phone: string; who: Who | null; at: number; afterHours: boolean; voicemail: string; via: 'Dispatch' | 'Quo' }

/** Incoming calls nobody answered, newest first, each with its voicemail when they left one. */
export function missedCalls(events: PhoneEvent[], whoByPhone: (p10: string) => Who | null, tz?: string): Missed[] {
  const out: Missed[] = [];
  const vms = events.filter(e => e.type === 'call.voicemail');
  // a Dispatch call that rang through to voicemail: Twilio logs both; the call.missed row is the one shown
  for (const e of events) {
    let via: Missed['via'] | null = null;
    if (e.type === 'call.missed') via = 'Dispatch';
    else if (e.type === 'call.completed' && e.payload?.source !== 'twilio') {
      const o = rec(e.payload);
      const incoming = /^in/i.test(String(o.direction ?? ''));
      const answered = o.status ? /answered|completed/.test(String(o.status)) && (o.answeredAt || (o.duration ?? 0) > 0 || o.status === 'answered') : !!o.answeredAt;
      if (incoming && !answered) via = 'Quo';
    }
    if (!via) continue;
    const p10 = digits10(e.phone);
    const vm = vms.find(v => digits10(v.phone) === p10 && v.at >= e.at - 60_000 && v.at <= e.at + 10 * 60_000);
    out.push({ id: e.id, phone: p10, who: whoByPhone(p10), at: e.at, afterHours: afterHours(e.at, tz), voicemail: vm ? String(rec(vm.payload).recordingUrl ?? '') : '', via });
  }
  // voicemails with no missed call logged (before Missed calls existed)
  for (const v of vms) if (!out.some(m => m.phone === digits10(v.phone) && Math.abs(m.at - v.at) < 10 * 60_000)) {
    const p10 = digits10(v.phone);
    out.push({ id: v.id, phone: p10, who: whoByPhone(p10), at: v.at, afterHours: afterHours(v.at, tz), voicemail: String(rec(v.payload).recordingUrl ?? ''), via: 'Dispatch' });
  }
  return out.sort((a, b) => b.at - a.at);
}

export interface Recent { id: string; phone: string; who: Who | null; at: number; kind: 'out' | 'in' | 'missed'; secs: number }

/** Calls made and taken, newest first (the keypad's Recent calls). */
export function recentCalls(events: PhoneEvent[], whoByPhone: (p10: string) => Who | null, max = 30): Recent[] {
  const out: Recent[] = [];
  for (const e of events) {
    const p10 = digits10(e.phone);
    if (p10.length !== 10) continue;
    if (e.type === 'call.missed') { out.push({ id: e.id, phone: p10, who: whoByPhone(p10), at: e.at, kind: 'missed', secs: 0 }); continue; }
    if (e.type !== 'call.completed') continue;
    const o = rec(e.payload);
    const secs = typeof o.duration === 'number' ? o.duration : o.answeredAt && o.completedAt ? Math.max(0, Math.round((Date.parse(o.completedAt) - Date.parse(o.answeredAt)) / 1000)) : 0;
    const incoming = /^in/i.test(String(o.direction ?? ''));
    if (incoming && e.payload?.source !== 'twilio' && !secs && !o.answeredAt) { out.push({ id: e.id, phone: p10, who: whoByPhone(p10), at: e.at, kind: 'missed', secs: 0 }); continue; }
    out.push({ id: e.id, phone: p10, who: whoByPhone(p10), at: e.at, kind: incoming ? 'in' : 'out', secs });
  }
  return out.sort((a, b) => b.at - a.at).slice(0, max);
}

/** (615) 555-0123 */
export const prettyPhone = (p: string) => { const d = digits10(p); return d.length === 10 ? `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}` : p; };
