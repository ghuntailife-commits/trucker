// What a contact last told us about texts: STOP or START (George D7; Codex, 2026-12-29). The words are kept twice, with the
// text itself (quo_events) and in a small row of their own (kv), so one failed save can't lose a STOP.
// One text is one decision: however often it is delivered, and whichever copies were saved, its copies are read as one, at
// the time its carrier says it got it, else at its earliest arrival. A START only counts with such a time (`proof`).
// Tested in test/textConsent.test.ts and test/textChronology.test.ts.
import type { SupabaseClient } from '@supabase/supabase-js';
import { digits10 } from '../contacts/phones';
import { stopWord, textOf } from '../mcp/core';
import { carrierTime, type Carrier } from './carrierTime';

/** One key per number, one row per text. Starts with dispatch-library so the database keeps it from managers too. */
export const consentKey = (n: string) => `dispatch-library-textstop-${n}`;

/** `proof`: `at` is when the carrier or Quo first got it. Without it, `at` is when it reached Dispatch. */
export type Said = { word: 'stop' | 'start'; at: number; proof?: boolean; /** who can be asked for its time */ by?: Carrier };
/** Every STOP and START from one person, by the text's id. */
export type SaidById = Map<string, Said>;
type Row = { id?: unknown; type?: unknown; at?: unknown; payload?: unknown };
/** The STOP or START in one stored text, or null. */
export function saidIn(r: Row): Said | null {
  const p = (r.payload ?? {}) as { source?: string; carrier?: string; timed?: string; data?: Record<'resource' | 'object', { createdAt?: string } | undefined> };
  const word = r.type === 'message.received' ? stopWord(textOf({ type: 'message.received', at: '', payload: p })) : null;
  if (!word) return null;
  const at = Date.parse(String(r.at));
  if (p.source === 'twilio') return { word, at, proof: p.timed === 'origin' && Number.isFinite(at), by: p.carrier === 'telnyx' ? 'telnyx' : 'twilio' };
  const made = Date.parse(String((p.data?.resource ?? p.data?.object)?.createdAt));   // Quo says when the text was made
  return Number.isFinite(made) ? { word, at: made, proof: true } : { word, at, proof: false };
}

/** Adds one copy of a text to what is known. A known time beats an arrival, and between two of a kind the earlier one
 *  counts, so a later copy never makes a text newer. Copies that disagree on the word are a STOP. */
export function hear(all: SaidById, id: string, s: Said | null | undefined): void {
  if (!s || (s.word !== 'stop' && s.word !== 'start')) return;
  const at = typeof s.at === 'number' ? s.at : NaN, now: Said = { word: s.word, at, proof: !!s.proof && Number.isFinite(at), by: s.by }, was = all.get(id);
  if (!was) { all.set(id, now); return; }
  const best = was.proof !== now.proof ? (was.proof ? was : now) : !Number.isFinite(now.at) || was.at <= now.at ? was : now;
  all.set(id, { word: was.word === 'stop' || now.word === 'stop' ? 'stop' : 'start', at: best.at, proof: best.proof, by: was.by ?? now.by });
}

// whole seconds, because that is all Twilio gives: a STOP and a START in the same second are a tie
const sec = (at: number) => (Number.isFinite(at) ? Math.floor(at / 1000) : Infinity);
const last = (all: SaidById, is: (s: Said) => boolean) => Math.max(-Infinity, ...[...all.values()].filter(is).map(s => sec(s.at)));
/** The latest STOP holds unless a START with a known time came after it. */
export const holds = (all: SaidById) => { const stop = last(all, s => s.word === 'stop'); return stop > -Infinity && last(all, s => s.word === 'start' && !!s.proof) <= stop; };

const ASK = 8;
/** Are texts stopped? When only an unknown time stands in the way of a START, the carrier is asked for it now. No answer
 *  leaves it stopped. */
export async function isStopped(all: SaidById): Promise<boolean> {
  if (!holds(all)) return false;
  const firm = last(all, s => s.word === 'stop' && !!s.proof), open = [...all].filter(([, s]) => sec(s.at) > firm);
  if (!open.some(([, s]) => s.word === 'start')) return true;
  const ask = open.filter(([, s]) => !s.proof && s.by).sort((a, b) => sec(b[1].at) - sec(a[1].at)).slice(0, ASK);
  await Promise.all(ask.map(async ([id, s]) => {
    const at = Date.parse(await carrierTime(s.by!, id.replace(/^message\.received:/, '')) ?? '');
    if (Number.isFinite(at)) hear(all, id, { ...s, at: Number.isFinite(s.at) ? Math.min(s.at, at) : at, proof: true });
  }));
  return holds(all);
}

/** Keeps one STOP or START in its own row. A repeat changes nothing. Never throws. */
export async function keepSaid(db: SupabaseClient, n: string, id: string, said: Said): Promise<void> {
  try {
    const { error } = await db.from('kv').upsert({ key: consentKey(n), part: id, owner: 'george', value: said, updated_at: new Date().toISOString() }, { onConflict: 'key,part', ignoreDuplicates: true });
    if (error) throw new Error(error.message);
  } catch (e) { console.error('text consent row:', (e as Error).message); }
}
/** The same for an incoming text, before anything else is done with it. The text itself must still be saved before the
 *  carrier is told it was received. */
export async function keepConsent(db: SupabaseClient, row: Record<string, unknown> | null): Promise<void> {
  const said = row && saidIn(row), n = digits10(String(row?.phone ?? ''));
  if (row && said && n.length === 10) await keepSaid(db, n, String(row.id), said);
}
/** Saves an incoming text. Throws when it wasn't saved, so the carrier is not told "received" and delivers it again. */
export async function keepText(db: SupabaseClient, row: Record<string, unknown>): Promise<void> {
  const { error } = await db.from('quo_events').upsert(row, { onConflict: 'id', ignoreDuplicates: true });
  if (error) throw new Error(error.message);
}

const PAGE = 500;
/** Adds the small rows for this number. A STOP lands here first. */
export async function readKept(db: SupabaseClient, n: string, all: SaidById): Promise<void> {
  const { data, error } = await db.from('kv').select('part,value').eq('key', consentKey(n));
  if (error) throw new Error(error.message);
  ((data ?? []) as { part?: string; value?: Said }[]).forEach((r, i) => hear(all, r.part ?? `kv ${i}`, r.value));
}
/** Every STOP and START kept for this number, both copies read as one, added to `all`. Reads as far back as it takes, however many ordinary
 *  replies came since. Received texts are never deleted. Throws when it can't all be read. */
export async function readSaid(db: SupabaseClient, phone: string, all: SaidById = new Map()): Promise<SaidById> {
  const n = digits10(phone);
  await readKept(db, n, all);
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await db.from('quo_events').select('id,type,at,payload').in('phone', [`+1${n}`, n, `1${n}`])
      .eq('type', 'message.received').order('at', { ascending: false }).order('id').range(from, from + PAGE - 1);
    if (error) throw new Error(error.message);
    const rows = (data ?? []) as Row[];
    rows.forEach((r, i) => hear(all, r.id ? String(r.id) : `row ${from + i}`, saidIn(r)));
    // nothing older can change it, once a STOP with a known time is newer
    if (rows.length < PAGE || sec(Date.parse(String(rows[rows.length - 1].at))) <= last(all, s => s.word === 'stop' && !!s.proof && Number.isFinite(s.at))) break;
  }
  return all;
}
/** Are texts to this person stopped, by Dispatch's own records? Throws when they can't all be read. */
export const textedStop = async (db: SupabaseClient, phone: string): Promise<boolean> => isStopped(await readSaid(db, phone));
