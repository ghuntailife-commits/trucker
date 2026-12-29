// What a contact last told us about texts: STOP or START (George D7; Codex S1 and S2, 2026-12-29). The words are kept twice,
// with the text itself (quo_events) and in a small row of their own, so one failed save can't lose a STOP. What counts is
// when the contact sent it, not when it reached Dispatch. Tested in test/textConsent.test.ts.
import type { SupabaseClient } from '@supabase/supabase-js';
import { digits10 } from '../contacts/phones';
import { stopWord, textOf } from '../mcp/core';

/** One key per number, one row per text. Starts with dispatch-library so the database keeps it from managers too. */
export const consentKey = (n: string) => `dispatch-library-textstop-${n}`;
/** A START timed only by its arrival counts as this much earlier: Twilio may take up to 15 seconds to hand a text over. */
export const LATE_MS = 20_000;

type Said = { word: 'stop' | 'start'; at: number; /** the carrier or Quo said when it was sent */ sure: boolean };
type Row = { type?: unknown; at?: unknown; payload?: unknown };
/** The STOP or START in one stored text, or null. */
export function saidIn(r: Row): Said | null {
  const p = (r.payload ?? {}) as Record<string, unknown> & { source?: string; timed?: string };
  const word = r.type === 'message.received' ? stopWord(textOf({ type: 'message.received', at: '', payload: p })) : null;
  return word && { word, at: Date.parse(String(r.at)), sure: p.source !== 'twilio' || p.timed === 'carrier' };
}

/** Keeps a STOP or START in its own row, before anything else is done with the text. A repeat delivery changes nothing.
 *  Never throws: the text itself must still be saved before the carrier is told it was received. */
export async function keepConsent(db: SupabaseClient, row: Record<string, unknown> | null): Promise<void> {
  const said = row && saidIn(row), n = digits10(String(row?.phone ?? ''));
  if (!row || !said || n.length !== 10) return;
  try {
    const { error } = await db.from('kv').upsert({ key: consentKey(n), part: String(row.id), owner: 'george', value: said, updated_at: new Date().toISOString() }, { onConflict: 'key,part', ignoreDuplicates: true });
    if (error) throw new Error(error.message);
  } catch (e) { console.error('text consent row:', (e as Error).message); }
}
/** Saves an incoming text. Throws when it wasn't saved, so the carrier is not told "received" and delivers it again. */
export async function keepText(db: SupabaseClient, row: Record<string, unknown>): Promise<void> {
  const { error } = await db.from('quo_events').upsert(row, { onConflict: 'id', ignoreDuplicates: true });
  if (error) throw new Error(error.message);
}

const PAGE = 500;
/** Are texts to this person stopped? Their latest STOP holds unless a START was clearly sent after it: a tie, or a START
 *  whose time isn't certain, leaves it stopped. Reads as far back as it takes, however many ordinary replies came since.
 *  Received texts are never deleted. Throws when it can't all be read. */
export async function textedStop(db: SupabaseClient, phone: string): Promise<boolean> {
  const n = digits10(phone);
  let stop = -Infinity, start = -Infinity;
  const hear = (s: Said | null | undefined) => {
    if (s?.word === 'stop') stop = Math.max(stop, Number.isFinite(s.at) ? s.at : Infinity);
    if (s?.word === 'start' && Number.isFinite(s.at)) start = Math.max(start, s.at - (s.sure ? 0 : LATE_MS));
  };
  const kept = await db.from('kv').select('value').eq('key', consentKey(n));
  if (kept.error) throw new Error(kept.error.message);
  for (const r of (kept.data ?? []) as { value?: Said }[]) hear(r.value);
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await db.from('quo_events').select('id,type,at,payload').in('phone', [`+1${n}`, n, `1${n}`])
      .eq('type', 'message.received').order('at', { ascending: false }).order('id').range(from, from + PAGE - 1);
    if (error) throw new Error(error.message);
    const rows = (data ?? []) as Row[];
    for (const r of rows) hear(saidIn(r));
    if (rows.length < PAGE || Date.parse(String(rows[rows.length - 1].at)) <= stop) break;   // nothing older can change it
  }
  return stop > -Infinity && start <= stop;
}
