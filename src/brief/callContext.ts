// What the agent needs to know on the call card (George, 2026-12-01): for a no-show the date they missed and how many
// tries since, for a callback when they asked and for when, for a presentation when and why it didn't close, plus
// the dial count and the last try. Pure; tested in test/callContext.test.ts.
import type { Contact, LogEvent } from '../rules/types';
import { tagKind } from '../rules/tags';

export interface CallContext { head: string; tone: 'warn' | 'info' | 'good' | ''; facts: string[] }
interface NoSaleLite { at: number; contactId: string; objections?: string[]; reason?: string }

const dayT = (t: number, tz: string) => new Intl.DateTimeFormat('en-US', { timeZone: tz, weekday: 'short', month: 'numeric', day: 'numeric' }).format(t);
const dayTime = (t: number, tz: string) => new Intl.DateTimeFormat('en-US', { timeZone: tz, weekday: 'short', month: 'numeric', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(t);
const ago = (t: number, now: number) => { const d = Math.floor((now - t) / 86_400_000); return d <= 0 ? 'today' : d === 1 ? 'yesterday' : `${d} days ago`; };
const plural = (n: number, w: string) => `${n} ${n === 1 ? w : w.endsWith('y') ? `${w.slice(0, -1)}ies` : `${w}s`}`;

export function callContext(c: Contact, log: LogEvent[], now: number, tz: string, noSales: NoSaleLite[] = []): CallContext {
  const mine = log.filter(e => e.contactId === c.id).sort((a, b) => a.at - b.at);
  const lastTag = (kind: string) => [...mine].reverse().find(e => e.kind === 'Tag' && tagKind(e.tag) === kind);
  const dialsAfter = (t: number) => mine.filter(e => e.kind === 'Dial' && e.at > t).length;
  const kind = tagKind(c.tag);
  let head = '', tone: CallContext['tone'] = '';
  const facts: string[] = [];
  if (kind === 'noshow') {
    const ns = lastTag('noshow');
    const n = ns ? dialsAfter(ns.at) : c.noShowTries ?? 0;
    head = ns ? `No-show ${dayTime(ns.at, tz)} (${ago(ns.at, now)})` : 'Missed their appointment';
    facts.push(n ? `${plural(n, 'try')} since the no-show` : 'First try since the no-show');
    const booked = ns && [...mine].reverse().find(e => e.kind === 'Tag' && tagKind(e.tag) === 'scheduled' && e.at < ns.at);
    if (booked) facts.push(`Booked it ${dayT(booked.at, tz)}`);
    tone = 'warn';
  } else if (kind === 'callback') {
    const cb = lastTag('callback');
    head = `Asked for a callback${cb ? ` ${dayT(cb.at, tz)}` : ''}`;
    if (c.callAt != null) facts.push(`${c.callAt <= now ? 'Was due' : 'Set for'} ${dayTime(c.callAt, tz)}`);
    const n = cb ? dialsAfter(cb.at) : c.callbackTries ?? 0;
    if (n) facts.push(`${plural(n, 'try')} since`);
    tone = 'info';
  } else if (kind === 'scheduled') {
    head = c.callAt != null ? `Appointment ${dayTime(c.callAt, tz)}` : 'Has an appointment';
    tone = 'good';
  } else if (kind === 'presented') {
    const ns = [...noSales].reverse().find(x => x.contactId === c.id);
    const pr = lastTag('presented');
    const at = ns?.at ?? pr?.at;
    head = `Presented${at ? ` ${dayT(at, tz)}` : ''}, didn't buy`;
    const why = [ns?.objections?.join(', '), ns?.reason].filter(Boolean).join(': ');
    if (why) facts.push(why.length > 90 ? `${why.slice(0, 90)}…` : why);
    tone = 'info';
  } else if (kind === 'calledInto') head = 'Called into before';
  else if (kind === 'notInterested') { head = 'Said not interested before'; tone = 'warn'; }
  else if (kind === 'sold') { head = 'Already a client'; tone = 'good'; }
  const dials = Math.max(c.dials ?? 0, mine.filter(e => e.kind === 'Dial').length);
  facts.push(dials ? `Dial #${dials + 1}` : 'First dial');
  if (c.lastDialed != null) facts.push(`Last tried ${dayTime(c.lastDialed, tz)}`);
  const reached = [...mine].reverse().find(e => e.kind === 'Tag' && e.reach);
  if (reached && kind !== 'noshow') facts.push(`Last talked ${dayT(reached.at, tz)}`);
  return { head, tone, facts };
}
