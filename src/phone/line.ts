// Server only. The one number each contact is called and texted from, for good (George, 2026-12-29). Kept in kv, one small
// row per phone number: the first call or text picks it, and the database lets one writer have it, so two at once agree.
// After that nothing changes it: not Settings' carrier, not the daily cap, not another sender. When that number can't be
// used, the call or text is held and the agent hears why; it never quietly goes out from another one.
// Tested in test/line.test.ts, test/sendTextNumber.test.ts and test/lineRoutes.test.ts.
import type { SupabaseClient } from '@supabase/supabase-js';
import { pickFrom } from '../quo/localMatch';
import { knownNumbers } from '../twilio/server';
import { other, owned, type Carrier, type Pools } from './oneNumber';

export const LINE_KEY = 'dispatch-line';
const d10 = (p: string) => p.replace(/\D/g, '').slice(-10);
const shown = (n: string) => { const d = d10(n); return `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}`; };

export type Line = { carrier: Carrier; from: string } | { held: string };
export const LINE_UNSURE = 'Dispatch couldn\'t check which number this contact knows, so nothing went out. Try again in a minute.';
export const LINE_MOVED = 'This contact\'s number is on the other phone company. Reload Dispatch and try again.';
const gone = (n: string) => `This contact knows ${shown(n)}, which isn't one of your Dispatch numbers now, so nothing went out. Ask your admin.`;

export async function readLine(db: SupabaseClient, phone: string): Promise<string | null> {
  const { data, error } = await db.from('kv').select('value').eq('key', LINE_KEY).eq('part', d10(phone)).maybeSingle();
  if (error) throw new Error(error.message);
  return (data as { value?: { n?: string } } | null)?.value?.n ?? null;
}

/** Keeps the number unless one is already kept; answers with the one that counts. */
async function keep(db: SupabaseClient, phone: string, n: string, by: string): Promise<string> {
  const { error } = await db.from('kv').insert({ key: LINE_KEY, part: d10(phone), owner: 'george', value: { n: d10(n), by, at: Date.now() }, updated_at: new Date().toISOString() });
  if (!error) return n;
  if (error.code !== '23505') throw new Error(error.message);
  const won = await readLine(db, phone);
  if (!won) throw new Error('the kept number could not be read');
  return won;
}

export interface LineAsk {
  /** null: that carrier's numbers could not be read */
  twilio: string[] | null; telnyx: string[] | null;
  /** the carrier a first call or text goes through */
  prefer: Carrier;
  use: 'call' | 'text';
  /** Can this Telnyx number text? null = couldn't tell, which counts as no when choosing */
  canText: (n: string) => Promise<boolean | null>;
  /** a sender someone asked for: only ever the first choice for a contact who knows none of our numbers */
  wanted?: string;
  /** today's calls per number and the daily cap: they steer first calls only */
  used?: () => Promise<Record<string, number>>; cap?: number;
}

/** This contact's number, picked and kept the first time. Anything unclear is held. Never throws. */
export async function lineFor(db: SupabaseClient, to: string, o: LineAsk, ms = 6000): Promise<Line> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const slow = new Promise<Line>(r => { timer = setTimeout(() => r({ held: LINE_UNSURE }), ms); });
  return Promise.race([find(db, to, o).catch((e): Line => { console.error('contact number:', (e as Error).message); return { held: LINE_UNSURE }; }), slow]).finally(() => clearTimeout(timer));
}

async function find(db: SupabaseClient, to: string, o: LineAsk): Promise<Line> {
  const kept = await readLine(db, to);
  const pools: Pools = { twilio: o.twilio ?? [], telnyx: o.telnyx ?? [] }, whole = !!o.twilio && !!o.telnyx;
  const answer = (n: string): Line => owned(pools, n, o.prefer) ?? { held: whole ? gone(n) : LINE_UNSURE };
  if (kept) return answer(kept);
  if (!whole) return { held: LINE_UNSURE };   // picking from half the numbers could give a contact a second one
  const known = (await knownNumbers(db, to)).flatMap(n => owned(pools, n, o.prefer) ?? []);
  const texts = async (x: { carrier: Carrier; from: string }) => x.carrier === 'twilio' || await o.canText(x.from) === true;
  if (known.length) {
    // someone who already saw two of our numbers keeps the latest one that can both call and text, else the latest
    let one = known[0];
    if (known.length > 1) for (const x of known) if (await texts(x)) { one = x; break; }
    return answer(await keep(db, to, one.from, 'history'));
  }
  if (o.wanted) {
    const w = owned(pools, o.wanted, o.prefer);
    if (!w) return { held: gone(o.wanted) };
    if (!await texts(w)) return { held: `${shown(w.from)} isn't approved for texting, so nothing went out.` };
    return answer(await keep(db, to, w.from, 'asked'));
  }
  const used = o.use === 'call' ? await o.used?.() : undefined;
  for (const carrier of [o.prefer, other(o.prefer)]) {
    const { from } = pickFrom(pools[carrier], to, null, { used, cap: o.cap });
    if (from && (o.use === 'call' || await texts({ carrier, from }))) return answer(await keep(db, to, from, o.use));
  }
  return { held: o.use === 'call' ? 'Add your Dispatch numbers in Settings first.' : 'None of your Dispatch numbers can text yet.' };
}
