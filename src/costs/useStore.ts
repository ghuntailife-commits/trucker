// The running record of dialer use per agent (George, 2026-12-11): one kv row per finished day,
// dispatch-costs/use:<YYYY-MM-DD Eastern>, counted once from quo_events and kept. Today is always counted fresh.
import type { SupabaseClient } from '@supabase/supabase-js';
import { useFrom, type DayUse, type Row } from './byAgent';
import { zoned } from './costs';

const TZ = 'America/New_York';
export const usePart = (day: string) => `use:${day}`;

/** Midnight to midnight Eastern for a YYYY-MM-DD. */
export function dayBounds(day: string): [number, number] {
  const [y, m, d] = day.split('-').map(Number);
  const next = new Date(Date.UTC(y, m - 1, d + 1));
  return [zoned(y, m, d, TZ), zoned(next.getUTCFullYear(), next.getUTCMonth() + 1, next.getUTCDate(), TZ)];
}
/** Every day from one YYYY-MM-DD to another, both included. */
export function daysBetween(from: string, to: string): string[] {
  const out: string[] = [];
  for (let t = Date.parse(`${from}T12:00:00Z`); out.length < 400; t += 86_400_000) {
    const k = new Date(t).toISOString().slice(0, 10); if (k > to) break; out.push(k);
  }
  return out;
}

/** Counts one day from quo_events. */
export async function countDay(db: SupabaseClient, day: string): Promise<DayUse> {
  const [from, to] = dayBounds(day);
  const rows: Row[] = [];
  for (let i = 0; i < 200; i++) {
    const { data, error } = await db.from('quo_events').select('agent_id,type,payload').in('type', ['call.dialed', 'call.completed', 'message.sent'])
      .gte('at', new Date(from).toISOString()).lt('at', new Date(to).toISOString()).order('id').range(i * 1000, i * 1000 + 999);
    if (error) throw new Error(error.message);
    rows.push(...(data as Row[]));
    if (!data || data.length < 1000) break;
  }
  return useFrom(rows);
}

/** The days asked for: kept days from the record, missing finished days counted and kept (a few per call), today fresh. */
export async function readDays(db: SupabaseClient, days: string[], today: string, maxNew = 6): Promise<{ days: Record<string, DayUse>; missing: string[] }> {
  const past = days.filter(d => d < today);
  const kept: Record<string, DayUse> = {};
  if (past.length) {
    const { data, error } = await db.from('kv').select('part,value').eq('key', 'dispatch-costs').in('part', past.map(usePart));
    if (error) throw new Error(error.message);
    for (const r of (data ?? []) as { part: string; value: DayUse }[]) kept[r.part.slice(4)] = r.value;
  }
  const todo = past.filter(d => !kept[d]).reverse();   // newest first
  const missing = todo.slice(maxNew);
  for (const d of todo.slice(0, maxNew)) {
    kept[d] = await countDay(db, d);
    await db.from('kv').upsert({ key: 'dispatch-costs', part: usePart(d), owner: 'george', value: kept[d], updated_at: new Date().toISOString() }, { onConflict: 'key,part' });
  }
  if (days.includes(today)) kept[today] = await countDay(db, today);
  return { days: kept, missing };
}
