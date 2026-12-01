'use client';
// Reminders (George, 2026-12-01): a card pops up 10 minutes before an appointment and when a callback's time comes.
// Clicking it opens the appointment, or the dialer with that contact up. Each one shows once per browser.
// When Dispatch is in a background tab, a desktop notification also goes out if the agent allowed them.
import { useEffect, useMemo, useState } from 'react';
import type { Contact } from '../../src/rules/types';
import { tagKind } from '../../src/rules/tags';

const SEEN = 'dispatch-reminders-seen';
const APPT_EARLY = 10 * 60_000, CB_LATE = 2 * 3_600_000;
export interface Reminder { key: string; kind: 'appt' | 'callback'; id: string; at: number; name: string; company: string }

/** Who is due a reminder right now. Pure; tested in test/reminders.test.ts. */
export function dueReminders(contacts: Contact[], now: number): Reminder[] {
  const out: Reminder[] = [];
  for (const c of contacts) {
    if (c.callAt == null) continue;
    const k = tagKind(c.tag), name = `${c.first} ${c.last}`.trim();
    if (k === 'scheduled' && c.callAt - APPT_EARLY <= now && now <= c.callAt + 15 * 60_000)
      out.push({ key: `appt:${c.id}:${c.callAt}`, kind: 'appt', id: c.id, at: c.callAt, name, company: c.company });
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

export function Reminders({ contacts, on, timeOf, onAppt, onDial }: {
  contacts: Contact[]; on: boolean; timeOf: (t: number) => string;
  onAppt: (id: string, at: number) => void; onDial: (id: string) => void;
}) {
  const [now, setNow] = useState(() => Date.now());
  const [open, setOpen] = useState<Reminder[]>([]);
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 20_000); return () => clearInterval(t); }, []);
  const due = useMemo(() => (on ? dueReminders(contacts, now) : []), [contacts, now, on]);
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
        for (const r of fresh) new Notification(r.kind === 'appt' ? `Appointment at ${timeOf(r.at)}` : 'Callback time', { body: `${r.name}${r.company ? ` · ${r.company}` : ''}`, tag: r.key });
    } catch { /* */ }
  }, [due, timeOf]);
  const close = (key: string) => setOpen(o => o.filter(x => x.key !== key));
  if (!open.length) return null;
  return <div className="reminders" role="region" aria-label="Reminders">
    {open.slice(-4).map(r => <div key={r.key} className={`reminder ${r.kind}`} role="alert">
      <button className="rbody" onClick={() => { close(r.key); if (r.kind === 'appt') onAppt(r.id, r.at); else onDial(r.id); }}>
        <span className="rkind">{r.kind === 'appt' ? `Appointment · ${timeOf(r.at)}` : `Callback · ${timeOf(r.at)}`}</span>
        <b>{r.name}</b>{r.company && <small>{r.company}</small>}
        <span className="rgo">{r.kind === 'appt' ? 'Open the appointment ›' : 'Call now ›'}</span>
      </button>
      <button className="rx" aria-label="Dismiss" onClick={() => close(r.key)}>×</button>
    </div>)}
    {'Notification' in globalThis && typeof Notification !== 'undefined' && Notification.permission === 'default' &&
      <button className="linkish rperm" onClick={() => { void Notification.requestPermission(); }}>Also remind me when Dispatch is in the background</button>}
  </div>;
}
