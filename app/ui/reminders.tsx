'use client';
// Reminders (George, 2026-12-01): a card pops up 10 minutes before an appointment and when a callback's time comes.
// George, 2026-12-16: another card comes up right when the appointment starts, and every card has Call, Text and Dismiss,
// so the agent clicks Call to get the client on and into the meeting. Clicking the card itself still opens the appointment,
// or the dialer with that contact up. Each one shows once per browser.
// When Dispatch is in a background tab, a desktop notification also goes out if the agent allowed them.
import { useEffect, useMemo, useState } from 'react';
import type { Contact } from '../../src/rules/types';
import { tagKind } from '../../src/rules/tags';
import { SwipeAway } from './shared';

const SEEN = 'dispatch-reminders-seen';
const APPT_EARLY = 10 * 60_000, CB_LATE = 2 * 3_600_000;
export interface Reminder { key: string; kind: 'appt' | 'callback' | 'event'; id: string; at: number; name: string; company: string; early?: number }

/** The reminder that's due for something at `at` with these alerts (minutes before): the latest one that has passed,
 *  so opening Dispatch 5 minutes before shows one card, not one for every alert (George, 2026-12-01: custom alerts). */
export function alertDue(at: number, alerts: number[], now: number): number | null {
  if (now > at + 15 * 60_000) return null;
  const passed = alerts.filter(m => now >= at - m * 60_000);
  return passed.length ? Math.min(...passed) : null;
}

/** Who is due a reminder right now. Pure; tested in test/reminders.test.ts. `apptAlerts` = minutes before (default 10). */
export function dueReminders(contacts: Contact[], now: number, apptAlerts: number[] = [APPT_EARLY / 60_000],
  events: { id: string; title: string; start: number; allDay?: boolean; alerts?: number[]; note?: string }[] = []): Reminder[] {
  const out: Reminder[] = [];
  for (const e of events) {
    if (e.allDay || !e.alerts?.length) continue;
    const m = alertDue(e.start, e.alerts, now);
    if (m != null) out.push({ key: `ev:${e.id}:${e.start}:${m}`, kind: 'event', id: e.id, at: e.start, name: e.title, company: e.note ?? '', early: m });
  }
  for (const c of contacts) {
    if (c.callAt == null) continue;
    const k = tagKind(c.tag), name = `${c.first} ${c.last}`.trim();
    const m = k === 'scheduled' ? alertDue(c.callAt, [...new Set([...(apptAlerts.length ? apptAlerts : [10]), 0])], now) : null;
    if (m != null)
      out.push({ key: m === 10 ? `appt:${c.id}:${c.callAt}` : `appt:${c.id}:${c.callAt}:${m}`, kind: 'appt', id: c.id, at: c.callAt, name, company: c.company, early: m });
    if (k === 'callback' && c.callAt <= now && now - c.callAt <= CB_LATE && !(c.lastDialed != null && c.lastDialed >= c.callAt))
      out.push({ key: `cb:${c.id}:${c.callAt}`, kind: 'callback', id: c.id, at: c.callAt, name, company: c.company });
  }
  return out.sort((a, b) => a.at - b.at);
}

const readSeen = (): Record<string, number> => { try { return JSON.parse(localStorage.getItem(SEEN) ?? '{}'); } catch { return {}; } };
const writeSeen = (s: Record<string, number>) => {
  const cut = Date.now() - 3 * 86_400_000;   // forget after 3 days
  try { localStorage.setItem(SEEN, JSON.stringify(Object.fromEntries(Object.entries(s).filter(([, t]) => t > cut)))); } catch { /* */ }
};

export function Reminders({ contacts, on, timeOf, onAppt, onDial, onCall, onText, apptAlerts, events }: {
  contacts: Contact[]; on: boolean; timeOf: (t: number) => string; apptAlerts?: number[]; events?: Parameters<typeof dueReminders>[3];
  onAppt: (id: string, at: number) => void; onDial: (id: string) => void;
  /** start the call right away / open the text box (George, 2026-12-16) */ onCall?: (id: string) => void; onText?: (id: string) => void;
}) {
  const [now, setNow] = useState(() => Date.now());
  const [expanded,setExpanded] = useState(false);
  const [open, setOpen] = useState<Reminder[]>([]);
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 20_000); return () => clearInterval(t); }, []);
  const due = useMemo(() => (on ? dueReminders(contacts, now, apptAlerts, events) : []), [contacts, now, on, apptAlerts, events]);
  useEffect(() => {
    if (!due.length) return;
    const seen = readSeen();
    const fresh = due.filter(r => !seen[r.key]);
    if (!fresh.length) return;
    for (const r of fresh) seen[r.key] = Date.now();
    writeSeen(seen);
    setOpen(o => [...o, ...fresh.filter(r => !o.some(x => x.key === r.key))]);
    try {
      if (document.hidden && 'Notification' in window && Notification.permission === 'granted')
        for (const r of fresh) new Notification(r.kind === 'appt' ? (r.early === 0 ? `Appointment starting now (${timeOf(r.at)})` : `Appointment at ${timeOf(r.at)}`) : r.kind === 'event' ? `${r.name} at ${timeOf(r.at)}` : 'Callback time', { body: `${r.name}${r.company ? ` · ${r.company}` : ''}`, tag: r.key });
    } catch { /* */ }
  }, [due, timeOf]);
  const close = (key: string) => setOpen(o => o.filter(x => x.key !== key));
  if (!open.length) return null;
  return <div className="reminders" role="region" aria-label="Reminders">
    {open.length>1 && <button className="btn reminder-stack" aria-expanded={expanded} onClick={()=>setExpanded(!expanded)}>
      {expanded?'Show next only':'Show all '+open.length+' reminders'}</button>}
    {open.slice().sort((a,b)=>a.at-b.at).slice(0,expanded?open.length:1).map(r => <SwipeAway key={r.key} onGone={() => close(r.key)} className={`reminder ${r.kind}`} role="alert">
      <button className="rbody" onClick={() => { close(r.key); if (r.kind === 'appt') onAppt(r.id, r.at); else if (r.kind === 'event') onAppt('', r.at); else onDial(r.id); }}>
        <span className="rkind">{r.kind === 'appt' ? (r.early === 0 ? `Appointment · starting now` : `Appointment · ${timeOf(r.at)}`) : r.kind === 'event' ? `My event · ${timeOf(r.at)}` : `Callback · ${timeOf(r.at)}`}{r.early && r.early >= 60 && r.at > now ? ` · ${r.early >= 1440 ? 'tomorrow' : 'in ' + (r.early / 60) + ' hr'}` : ''}</span>
        <b>{r.name}</b>{r.company && <small>{r.company}</small>}
        <span className="rgo">{r.kind === 'appt' ? 'Open the appointment ›' : r.kind === 'event' ? 'Open my calendar ›' : 'Open in the dialer ›'}</span>
      </button>
      {r.kind !== 'event' && (onCall || onText) && <div className="racts">
        {onCall && <button className="callbtn sm" onClick={() => { close(r.key); onCall(r.id); }}>Call</button>}
        {onText && <button className="btn sm" onClick={() => { close(r.key); onText(r.id); }}>Text</button>}
        <button className="btn sm" onClick={() => close(r.key)}>Dismiss</button>
      </div>}
      <button className="rx" aria-label="Dismiss" onClick={() => close(r.key)}>×</button>
    </SwipeAway>)}
    {'Notification' in globalThis && typeof Notification !== 'undefined' && Notification.permission === 'default' &&
      <button className="linkish rperm" onClick={() => { void Notification.requestPermission(); }}>Also remind me when Dispatch is in the background</button>}
  </div>;
}
