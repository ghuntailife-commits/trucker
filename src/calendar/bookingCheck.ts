import { BLOCK_MS, type WorkHours } from './grid';
import { occurrencesBetween, type MyEvent } from './myEvents';
import { parts } from '../rules/time';
import { tagKind } from '../rules/tags';
import type { Contact } from '../rules/types';

export type Check = (at: number, skip?: string) => { reason: string; alternatives: number[] } | null;
export function calendarCheck(contacts: Contact[], events: MyEvent[], google: { start: number; end: number; allDay?: boolean }[],
  hours: WorkHours, tz: string, now: number): Check {
  return (at, skip) => {
    if (!Number.isFinite(at)) return null;
    const busy: {start: number; end: number; label: string}[] = [];
    for (const c of contacts) {
      if (c.id === skip || c.callAt == null) continue;
      const k = tagKind(c.tag);
      if (k === 'scheduled' || k === 'callback') busy.push({ start:c.callAt, end:c.callAt + BLOCK_MS, label:k === 'scheduled' ? 'appointment' : 'callback' });
    }
    for (const g of google) if (!g.allDay) busy.push({...g, label:'Google Calendar event'});
    const from = Math.max(now + 900000, at);
    const until = from + 14 * 86400000;
    for (const e of occurrencesBetween(events.filter(e => !e.allDay), at - 86400000, until, tz))
      busy.push({start:e.start, end:e.start + e.mins * 60000, label:'personal event'});
    const hits = (t:number) => busy.find(b => b.start < t + BLOCK_MS && b.end > t);
    const conflict = hits(at);
    if (!conflict) return null;
    const alternatives: number[] = [];
    for (let t = Math.ceil(from / BLOCK_MS) * BLOCK_MS; t < until && alternatives.length < 3; t += BLOCK_MS) {
      const p = parts(t,tz), min = p.h * 60 + p.mi;
      if (hours.days.includes(p.wd) && min >= hours.start && min + 30 <= hours.end && !hits(t)) alternatives.push(t);
    }
    return {reason: conflict.label, alternatives};
  };
}
export function slotText(at: number, tz: string) {
  const p = parts(at,tz);
  return p.m + '/' + p.d + '/' + p.y + ' ' + p.h + ':' + String(p.mi).padStart(2,'0');
}
