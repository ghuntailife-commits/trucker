// Calendar views (George, 2026-12-01: "more like a fully functional calendar app"): which days Day / Week / Month / List
// show around the day being looked at, show/hide switches, and search. Pure; tested in test/calViews.test.ts.
import { addDays, parts, startOfDay, zoned } from '../rules/time';
import { weekStart } from './events';
import type { Contact } from '../rules/types';
import { tagKind } from '../rules/tags';

export type CalView = 'day' | 'grid' | 'month' | 'list';   // 'grid' = the week with hours
export interface CalShow { google: boolean; callbacks: boolean; results: boolean; weekends: boolean; team: boolean }
/** Everything on, except the team calendar (that one is busy; the admin and team leads turn it on). */
export const SHOW_ALL: CalShow = { google: true, callbacks: true, results: true, weekends: true, team: false };

/** The days on screen: one day, a Monday-to-Sunday week, or the six weeks that cover a month. */
export function calRange(view: CalView, anchor: number, tz: string, firstDay: 0 | 1 = 1): { start: number; end: number; days: number[]; month?: { y: number; m: number } } {
  // Monday (default) or Sunday first
  const wk = (t: number) => firstDay === 1 ? weekStart(t, tz) : addDays(startOfDay(t, tz), -parts(t, tz).wd, tz);
  if (view === 'day') { const s = startOfDay(anchor, tz); return { start: s, end: addDays(s, 1, tz), days: [s] }; }
  if (view === 'month') {
    const p = parts(anchor, tz), first = zoned(p.y, p.m, 1, 0, 0, tz), s = wk(first);
    const days = Array.from({ length: 42 }, (_, i) => addDays(s, i, tz));
    return { start: s, end: addDays(s, 42, tz), days, month: { y: p.y, m: p.m } };
  }
  const s = wk(anchor);
  return { start: s, end: addDays(s, 7, tz), days: Array.from({ length: 7 }, (_, i) => addDays(s, i, tz)) };
}

/** The same day n months on (the 31st becomes the last day of a shorter month). */
export function addMonths(ms: number, n: number, tz: string): number {
  const p = parts(ms, tz);
  const t = new Date(Date.UTC(p.y, p.m - 1 + n, 1));
  const last = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + 1, 0)).getUTCDate();
  return zoned(t.getUTCFullYear(), t.getUTCMonth() + 1, Math.min(p.d, last), 0, 0, tz);
}

export interface CalHit { kind: 'appt' | 'callback' | 'event'; id: string; at: number; title: string; sub: string }
/** Appointments, callbacks and your own events whose name, company or title matches. Newest upcoming first, then past. */
export function searchCalendar(q: string, contacts: Contact[], events: { id: string; title: string; start: number }[], now: number, limit = 12): CalHit[] {
  const s = q.trim().toLowerCase(); if (s.length < 2) return [];
  const digits = s.replace(/\D/g, '');
  const hits: CalHit[] = [];
  for (const c of contacts) {
    if (c.callAt == null) continue;
    const k = tagKind(c.tag); if (k !== 'scheduled' && k !== 'callback') continue;
    const name = `${c.first} ${c.last}`;
    if (!(name.toLowerCase().includes(s) || (c.company ?? '').toLowerCase().includes(s) || (digits.length >= 3 && (c.phone ?? '').replace(/\D/g, '').includes(digits)))) continue;
    hits.push({ kind: k === 'scheduled' ? 'appt' : 'callback', id: c.id, at: c.callAt, title: name, sub: c.company ?? '' });
  }
  for (const e of events) if (e.title.toLowerCase().includes(s)) hits.push({ kind: 'event', id: e.id, at: e.start, title: e.title, sub: 'Your event' });
  const up = hits.filter(h => h.at >= now).sort((a, b) => a.at - b.at), past = hits.filter(h => h.at < now).sort((a, b) => b.at - a.at);
  return [...up, ...past].slice(0, limit);
}
