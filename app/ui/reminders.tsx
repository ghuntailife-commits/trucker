'use client';
// Reminders (George, 2026-12-01): a card pops up 10 minutes before an appointment and when a callback's time comes.
// George, 2026-12-16: another card comes up right when the appointment starts, and every card has Call, Text and Dismiss,
// so the agent clicks Call to get the client on and into the meeting. Clicking the card itself still opens the appointment,
// or the dialer with that contact up. Each one shows once per browser.
// When Dispatch is in a background tab, a desktop notification also goes out if the agent allowed them.
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Contact } from '../../src/rules/types';
import { tagKind } from '../../src/rules/tags';
import { startOfDay } from '../../src/rules/time';
import { TZ } from './shared';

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



export const occurrence = (r: Reminder) => JSON.stringify([r.kind, r.id, r.at]);
export function groupDue(rows: Reminder[], confirmed: Set<string>) {
  const groups = new Map<string, Reminder[]>();
  for (const r of rows) {
    const key = r.kind === 'appt' ? 'appointments-' + r.at : occurrence(r);
    const group = groups.get(key) ?? [];
    if (!group.some(x => x.id === r.id)) group.push(r);
    groups.set(key, group);
  }
  return [...groups.entries()].map(([key, list]) => ({key, list:list.sort((a,b) =>
    Number(confirmed.has(b.id)) - Number(confirmed.has(a.id)))}));
}

export function Reminders({ contacts, on, timeOf, onAppt, onDial, onCall, onText, apptAlerts, events,
  agent = '', quiet = false, onMove, onCalendar }: {
  contacts: Contact[]; on: boolean; timeOf: (t: number) => string; apptAlerts?: number[]; events?: Parameters<typeof dueReminders>[3];
  onAppt: (id: string, at: number) => void; onDial: (id: string) => void;
  onCall?: (id: string) => void; onText?: (id: string) => void;
  agent?: string; quiet?: boolean; onMove?: (id:string)=>void; onCalendar?: ()=>void;
}) {
  const [now, setNow] = useState(() => Date.now());
  const [visible, show] = useState<string[]>([]);
  const [folded, fold] = useState(false);
  const [peek, setPeek] = useState(false);
  const [expanded, expand] = useState<string[]>([]);
  const swipe = useRef<{ x: number; y: number } | null>(null);
  const desktop = useRef(new Map<string, Notification>());
  const memory = useRef<Record<string,number>>({});
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const t = setInterval(tick, 10000);
    document.addEventListener('visibilitychange', tick);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', tick); };
  }, []);
  useEffect(() => { setPeek(false); }, [quiet]);
  const due = useMemo(() => on ? dueReminders(contacts, now, apptAlerts, events) : [], [contacts, now, on, apptAlerts, events]);
  const confirmed = useMemo(() => {
    const day = startOfDay(now,TZ);
    return new Set(contacts.filter(c => c.confirmedAt != null && c.confirmedAt >= day).map(c => c.id));
  }, [contacts,now]);

  // Seen is per alert phase. Snooze belongs to the booking, so it survives a phase change.
  const wakeKey = (r: Reminder) => 'wake:' + agent + ':' + occurrence(r);
  useEffect(() => {
    const seen = {...memory.current, ...readSeen()};
    const fresh = new Set<string>();
    const active = new Set<string>();
    for (const r of due) {
      const wake = wakeKey(r);
      if (seen[wake] > now) continue;
      active.add(r.key);
      if (!seen[r.key] || seen[wake]) {
        seen[r.key] = now;
        delete seen[wake];
        fresh.add(r.key);
      }
    }
    if (fresh.size) {
      memory.current = seen; writeSeen(seen);
      fold(false);
    }
    show(old => {
      const next = [...new Set([...old.filter(k => active.has(k)), ...fresh])];
      return next.length === old.length && next.every((k,i) => k === old[i]) ? old : next;
    });
    try {
      const groups = groupDue(due.filter(r => active.has(r.key)), confirmed);
      for (const [tag,n] of desktop.current) {
        if (!groups.some(g => g.key === tag)) { n.close(); desktop.current.delete(tag); }
      }
      if (document.hidden && 'Notification' in window && Notification.permission === 'granted') {
        for (const {key,list} of groups) {
          if (!list.some(r => fresh.has(r.key))) continue;
          const first = list[0];
          const label = first.kind === 'appt' ? (list.length > 1 ? list.length + ' appointments' : 'Appointment') : first.kind === 'event' ? 'Event' : 'Callback';
          desktop.current.get(key)?.close();
          desktop.current.set(key, new Notification(label + ' · ' + timeOf(first.at), {
            body:list.map(r => r.name).join(', '), tag:agent + ':' + key
          }));
        }
      }
    } catch { /* Desktop alerts are optional. */ }
  }, [due, confirmed, now, timeOf, agent]);
  useEffect(() => {
    const sent = desktop.current;
    return () => { sent.forEach(n => n.close()); sent.clear(); };
  }, []);
  const rows = due.filter(r => visible.includes(r.key));
  const groups = groupDue(rows,confirmed);
  const close = (list: Reminder[], snooze = false) => {
    if (snooze) {
      const seen = {...memory.current,...readSeen()};
      for (const r of list) seen[wakeKey(r)] = Date.now() + 300000;
      memory.current = seen; writeSeen(seen);
    }
    for (const {key} of groupDue(list,confirmed)) {
      desktop.current.get(key)?.close(); desktop.current.delete(key);
    }
    show(old => old.filter(k => !list.some(r => r.key === k)));
  };
  useEffect(() => { if (!visible.length) { setPeek(false); expand([]); } }, [visible.length]);
  if (!groups.length) return null;
  const compact = quiet ? !peek : folded;
  return <aside className={'reminders booking-stack' + (quiet ? ' quiet' : '')} aria-label="Reminders">
    <button type="button" className="reminder-toggle" aria-expanded={!compact} onClick={() => quiet ? setPeek(!peek) : fold(!folded)}>
      <span aria-live="polite">{rows.length} reminder{rows.length === 1 ? '' : 's'} · {timeOf(rows[0].at)}</span>
      <span>{compact ? 'Show' : 'Hide'}</span>
    </button>
    {!compact && <div className="reminder-scroll">
      {groups.map(({key,list}) => {
        const first = list[0], many = list.length > 1, reveal = !many || expanded.includes(key);
        const mins = Math.ceil((first.at - now) / 60000);
        const timing = mins < 0 ? 'Started' : mins === 0 ? 'Now' : mins <= 60 ? 'In ' + mins + ' min' :
          new Intl.DateTimeFormat('en-US',{timeZone:TZ,month:'short',day:'numeric'}).format(first.at);
        const title = first.kind === 'appt' ? (many ? list.length + ' appointments' : 'Appointment') : first.kind === 'event' ? 'My event' : 'Callback';
        return <section className={'booking-group ' + first.kind} key={key}>
          <div className="booking-heading">
            <strong>{title} · {timeOf(first.at)}</strong><small>{timing}</small>
          </div>
          {many && <button type="button" className="slot-toggle" aria-expanded={reveal}
            onClick={() => expand(old => reveal ? old.filter(k => k !== key) : [...old,key])}>
            {reveal ? 'Collapse appointments' : 'Choose appointment'} {reveal ? '−' : '+'}</button>}
          {reveal && list.map(r => <div key={r.key} className="booking-person"
            onTouchStart={e => { const t = e.touches[0]; swipe.current = e.touches.length === 1 ? {x:t.clientX, y:t.clientY} : null; }}
            onTouchEnd={e => {
              const start = swipe.current, t = e.changedTouches[0]; swipe.current = null;
              if (start && Math.abs(t.clientX - start.x) > 90 && Math.abs(t.clientY - start.y) < 32) {
                e.preventDefault(); close([r]);
              }
            }}>
            <button type="button" className="booking-open" onClick={() => {
              close([r]); if (r.kind === 'appt') onAppt(r.id,r.at); else if (r.kind === 'event') onAppt('',r.at); else onDial(r.id);
            }}>
              <b>{r.name}</b>{r.kind === 'appt' && <small>{confirmed.has(r.id) ? 'Confirmed' : 'Unconfirmed'}</small>}
              {r.company && <span>{r.company}</span>}
            </button>
            <div className="slot-actions" role="group" aria-label={r.name}>
              {r.kind !== 'event' && onCall && <button className="btn primary sm" onClick={() => { close([r]); onCall(r.id); }}>Call</button>}
              {r.kind !== 'event' && onText && <button className="btn sm" onClick={() => { close([r]); onText(r.id); }}>Text</button>}
              {r.kind === 'appt' && onMove && <button className="btn sm" onClick={() => { fold(true); setPeek(false); onMove(r.id); }}>Reschedule</button>}
              {(r.kind === 'callback' ? now < r.at + 115 * 60000 : mins > -10) && <button className="btn sm" onClick={() => close([r], true)}>Snooze 5 min</button>}
              <button className="btn sm" onClick={() => close([r])}>Dismiss</button>
            </div>
          </div>)}
          {many && <footer className="slot-actions">
            {onCalendar && <button className="btn sm" onClick={() => { fold(true); setPeek(false); onCalendar(); }}>Open calendar</button>}
            <button className="btn sm" onClick={() => close(list)}>Dismiss all</button>
          </footer>}
        </section>;
      })}
      {typeof Notification !== 'undefined' && Notification.permission === 'default' &&
        <button className="linkish rperm" onClick={() => { void Notification.requestPermission(); }}>Also remind me when Dispatch is in the background</button>}
    </div>}
  </aside>;
}
