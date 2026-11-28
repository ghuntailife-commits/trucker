// The Phone tab's data (George, 2026-11-28): this agent's texts and calls from quo_events, checked every 30 seconds,
// and what they've already read (kv dispatch-phone-<agent>). The demo makes up a few texts and missed calls.
import { useCallback, useEffect, useRef, useState } from 'react';
import { LIVE, db } from './supabase';
import { loadState, saveState } from '../app-store/store';
import { PHONE_TYPES, type PhoneEvent } from '../phone/inbox';
import type { Contact } from '../rules/types';

export interface PhoneSeen { seen: Record<string, number>; missedSeen: number; done: string[] }
const EMPTY: PhoneSeen = { seen: {}, missedSeen: 0, done: [] };

async function load(agent: string): Promise<PhoneEvent[] | null> {
  const since = new Date(Date.now() - 90 * 86_400_000).toISOString();
  const { data, error } = await db().from('quo_events').select('id,type,phone,at,payload').eq('agent_id', agent).in('type', PHONE_TYPES)
    .gte('at', since).order('at', { ascending: false }).limit(1500);
  if (error || !data) return null;
  return (data as { id: string; type: string; phone: string | null; at: string; payload: unknown }[])
    .map(r => ({ id: r.id, type: r.type, phone: r.phone ?? '', at: Date.parse(r.at), payload: r.payload }));
}

/** Made-up texts and calls for the demo, from the demo's own made-up contacts. */
function demo(contacts: Contact[], now: number): PhoneEvent[] {
  const cs = contacts.filter(c => c.phone).slice(0, 6);
  const M = 60_000, out: PhoneEvent[] = [];
  const say = (i: number, mins: number, mine: boolean, text: string) => cs[i] && out.push({ id: `demo-${out.length}`, type: mine ? 'message.sent' : 'message.received', phone: cs[i].phone, at: now - mins * M,
    payload: mine ? { source: 'twilio', text } : { source: 'twilio', data: { object: { text } } } });
  say(0, 300, true, `Hi ${cs[0]?.first}, this is about the benefits for union members. When is a good time to call?`);
  say(0, 42, false, 'Tomorrow after 3 works');
  say(0, 40, true, 'Perfect, I will call you at 3:30.');
  say(1, 1500, true, 'Sorry I missed you, when is a good time to call back?');
  say(1, 18, false, 'Who is this?');
  say(2, 2900, true, 'Just confirming our call tomorrow at 2 PM.');
  say(2, 2880, false, 'Yes see you then');
  const miss = (i: number, mins: number, vm: boolean) => { if (!cs[i]) return; out.push({ id: `demo-m${i}`, type: 'call.missed', phone: cs[i].phone, at: now - mins * M, payload: { source: 'twilio' } });
    if (vm) out.push({ id: `demo-v${i}`, type: 'call.voicemail', phone: cs[i].phone, at: now - mins * M + M, payload: { data: { object: { recordingUrl: '' } } } }); };
  miss(3, 25, true); miss(4, 60 * 14, false); miss(5, 60 * 30, true);
  const dial = (i: number, mins: number, secs: number) => cs[i] && out.push({ id: `demo-c${out.length}`, type: 'call.completed', phone: cs[i].phone, at: now - mins * M,
    payload: { source: 'twilio', data: { object: { direction: 'outgoing', duration: secs, status: secs ? 'answered' : 'no-answer' } } } });
  dial(0, 35, 263); dial(2, 90, 0); dial(1, 130, 48); dial(4, 200, 0);
  out.push({ id: 'demo-u', type: 'call.missed', phone: '+16155550188', at: now - 60 * 11 * M, payload: { source: 'twilio' } });
  return out;
}

export function usePhone(agent: string, on: boolean, contacts: Contact[], visible: boolean) {
  const [events, setEvents] = useState<PhoneEvent[]>([]);
  const [st, setSt] = useState<PhoneSeen>(EMPTY);
  const stRef = useRef(st); stRef.current = st;
  const cRef = useRef(contacts); cRef.current = contacts;
  const refresh = useCallback(async () => {
    if (!LIVE) { setEvents(e => (e.length ? e : demo(cRef.current, Date.now()))); return; }
    const ev = await load(agent).catch(() => null);
    if (ev) setEvents(ev);
  }, [agent]);
  useEffect(() => {
    if (!on) return;
    let live = true;
    loadState<PhoneSeen>(`dispatch-phone-${agent}`).then(v => { if (live && v) setSt({ ...EMPTY, ...v }); }).catch(() => {});
    return () => { live = false; };
  }, [agent, on]);
  useEffect(() => {
    if (!on) return;
    void refresh();
    const t = setInterval(() => { if (document.visibilityState === 'visible') void refresh(); }, visible ? 30_000 : 90_000);
    return () => clearInterval(t);
  }, [on, refresh, visible]);
  const save = useCallback((fn: (s: PhoneSeen) => PhoneSeen) => {
    const next = fn(stRef.current); stRef.current = next; setSt(next);
    saveState(`dispatch-phone-${agent}`, next);
  }, [agent]);
  /** A text just sent from this screen, shown right away (the server's copy replaces it on the next check). */
  const addSent = useCallback((phone: string, text: string) => setEvents(e => [{ id: `local-${Date.now()}`, type: 'message.sent', phone, at: Date.now(), payload: { source: 'twilio', text } }, ...e]), []);
  return { events, st, save, refresh, addSent };
}
