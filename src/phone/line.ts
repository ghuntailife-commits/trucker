// Server only. The one number a contact is called or texted from on each phone company, for good (George, 2026-12-29).
// Kept in kv, one small row per contact and carrier: the first call or text picks it, and the database lets one writer have
// it, so two at once agree. After that nothing changes it: not the daily cap, not another sender, not another agent. An
// agent who calls through Twilio calls and texts from the same number, because both use the Twilio row. An agent who calls
// through Telnyx still texts from Twilio (George, 2026-12-29), so those contacts keep two: one for calls, one for texts.
// When the number can't be used, the call or text is held and the agent hears why; it never quietly goes from another one.
// Tested in test/line.test.ts, test/sendTextNumber.test.ts and test/lineRoutes.test.ts.
import type { SupabaseClient } from '@supabase/supabase-js';
import { pickFrom } from '../quo/localMatch';
import { knownNumbers } from '../twilio/server';
import type { Carrier } from './oneNumber';

export const LINE_KEY = 'dispatch-line';
const d10 = (p: string) => p.replace(/\D/g, '').slice(-10);
const partOf = (phone: string, carrier: Carrier) => `${d10(phone)}:${carrier}`;
const shown = (n: string) => { const d = d10(n); return `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}`; };
const has = (pool: string[], n: string) => pool.find(x => d10(x) === d10(n));

export type Line = { from: string } | { held: string };
export const LINE_UNSURE = 'Dispatch couldn\'t check which number this contact knows, so nothing went out. Try again in a minute.';
const gone = (n: string) => `This contact knows ${shown(n)}, which isn't one of your Dispatch numbers now, so nothing went out. Ask your admin.`;

async function readLine(db: SupabaseClient, part: string): Promise<string | null> {
  const { data, error } = await db.from('kv').select('value').eq('key', LINE_KEY).eq('part', part).maybeSingle();
  if (error) throw new Error(error.message);
  return (data as { value?: { n?: string } } | null)?.value?.n ?? null;
}

/** Keeps the number unless one is already kept; answers with the one that counts. */
async function keep(db: SupabaseClient, part: string, n: string, by: string): Promise<string> {
  const { error } = await db.from('kv').insert({ key: LINE_KEY, part, owner: 'george', value: { n: d10(n), by, at: Date.now() }, updated_at: new Date().toISOString() });
  if (!error) return n;
  if (error.code !== '23505') throw new Error(error.message);
  const won = await readLine(db, part);
  if (!won) throw new Error('the kept number could not be read');
  return won;
}

export interface LineAsk {
  carrier: Carrier;
  /** that carrier's numbers now; null: they could not be read */
  pool: string[] | null;
  use: 'call' | 'text';
  /** the other carrier's numbers, asked only when a known number is missing from `pool`: on the other carrier isn't gone */
  elsewhere: () => Promise<string[]>;
  /** may a first number text? (Telnyx approves each one.) Null = couldn't tell, which counts as no */
  canText?: (n: string) => Promise<boolean | null>;
  /** a sender someone asked for: only ever the first choice for a contact who knows none of our numbers */
  wanted?: string;
  /** today's calls per number and the daily cap: they steer first calls only */
  used?: () => Promise<Record<string, number>>; cap?: number;
}

/** This contact's number on this carrier, picked and kept the first time. Anything unclear is held. Never throws. */
export async function lineFor(db: SupabaseClient, to: string, o: LineAsk, ms = 6000): Promise<Line> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const slow = new Promise<Line>(r => { timer = setTimeout(() => r({ held: LINE_UNSURE }), ms); });
  return Promise.race([find(db, to, o).catch((e): Line => { console.error('contact number:', (e as Error).message); return { held: LINE_UNSURE }; }), slow]).finally(() => clearTimeout(timer));
}

async function find(db: SupabaseClient, to: string, o: LineAsk): Promise<Line> {
  const { pool } = o, part = partOf(to, o.carrier);
  if (!pool) return { held: LINE_UNSURE };
  const answer = (n: string): Line => { const from = has(pool, n); return from ? { from } : { held: gone(n) }; };
  const kept = await readLine(db, part);
  if (kept) return answer(kept);
  const seen = await knownNumbers(db, to), known = seen.find(s => has(pool, s.n));
  if (known) return answer(await keep(db, part, known.n, 'history'));
  // They knew a number on this carrier and it has left Dispatch: not a new contact. Held, and nothing kept, until someone
  // decides on another (Codex D4 on #86)
  const lost = seen.filter(s => s.on === o.carrier);
  if (lost.length) { const other = await o.elsewhere(), left = lost.find(s => !has(other, s.n)); if (left) return { held: gone(left.n) }; }
  if (o.wanted && !has(pool, o.wanted)) return { held: `${shown(o.wanted)} isn't one of your Dispatch numbers for this, so nothing went out.` };
  const first = (o.wanted && has(pool, o.wanted)) || pickFrom(pool, to, null, { used: o.use === 'call' ? await o.used?.() : undefined, cap: o.cap }).from;
  if (!first) return { held: 'Add your Dispatch numbers in Settings first.' };
  if (o.canText && await o.canText(first) !== true) return { held: `${shown(first)} isn't approved for texting yet, so nothing went out.` };
  return answer(await keep(db, part, first, o.wanted ? 'asked' : o.use));
}
