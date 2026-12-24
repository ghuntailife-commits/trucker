// Sends one agent's due reminder texts and records them (kv dispatch-reminders, part = agent), so nothing goes out
// twice. Used by the 10-minute cron and right after a booking (/api/reminders/now).
import type { SupabaseClient } from '@supabase/supabase-js';
import { join } from '../live/parts';
import { digits10 } from '../contacts/phones';
import { sendText } from '../twilio/sendText';
import { dueReminders, pruneState, rulesFor, type RemRule, type RemSettings, type RemState } from './plan';
import type { Contact } from '../rules/types';
import type { MyTexts } from '../quo/quo';

export const REM_KEY = 'dispatch-reminders';
/** No agent sends more than this many reminders in one run, whatever happens. */
const RUN_CAP = 40;

export async function runAgent(db: SupabaseClient, a: { id: string; name: string }, o: { base: string; now: number; on: Partial<RemSettings>; only?: (r: RemRule) => boolean }) {
  const { now } = o;
  const [cRows, tRows, sRow, outRows] = await Promise.all([
    db.from('kv').select('value').eq('key', `dispatch-agent-${a.id}`).like('part', 'c:%'),
    db.from('kv').select('part,value').eq('key', `dispatch-texts-${a.id}`),
    db.from('kv').select('value').eq('key', REM_KEY).eq('part', a.id).maybeSingle(),
    // every text the agent sent in the last 2 hours: Dispatch texts (message.sent) and Quo app texts (message.delivered)
    db.from('quo_events').select('phone,at').eq('agent_id', a.id).in('type', ['message.sent', 'message.delivered']).gte('at', new Date(now - 2 * 3_600_000).toISOString()).limit(2000),
  ]);
  const lastOut: Record<string, number> = {};
  for (const e of (outRows.data ?? []) as { phone: string | null; at: string }[]) {
    const k = digits10(e.phone ?? ''), t = Date.parse(e.at);
    if (k.length === 10 && t > (lastOut[k] ?? 0)) lastOut[k] = t;
  }
  if (cRows.error) throw new Error(cRows.error.message);
  const contacts = ((cRows.data ?? []) as { value: unknown }[]).flatMap(r => (Array.isArray(r.value) ? r.value : []) as Contact[]);
  const mine = tRows.data?.length ? join(Object.fromEntries((tRows.data as { part: string; value: unknown }[]).map(r => [r.part, r.value]))) as MyTexts : null;
  const firstRun = !sRow.data;
  const state: RemState = { sent: {}, seen: {}, ...((sRow.data?.value ?? {}) as Partial<RemState>) };
  const rules = rulesFor(mine, o.on as RemSettings, a.id).filter(r => !o.only || o.only(r));
  const due = dueReminders({ contacts, now, rules, state, agentName: a.name, firstRun, lastOut }).slice(0, RUN_CAP);
  const r = { sent: 0, held: 0, failed: [] as string[] };
  for (const x of due) {
    const res = await sendText({ agentId: a.id, base: o.base, to: x.to, content: x.body, via: 'reminder', key: `reminder:${a.id}:${x.key}` });
    // held (Do Not Call couldn't be checked, George D7): nothing went out and nothing is marked, so the next run checks again
    if ('held' in res && res.held) { r.held++; continue; }
    // a failure is marked too (negative), so a bad number or an opted-out contact isn't retried every 10 minutes
    state.sent[x.key] = 'ok' in res ? now : -now;
    if ('ok' in res) { if (!res.duplicate) r.sent++; } else r.failed.push(`${x.c.id}: ${res.error}`);
  }
  const { error } = await db.from('kv').upsert({ key: REM_KEY, part: a.id, owner: a.id, value: pruneState(state, now), updated_at: new Date().toISOString() });
  if (error) throw new Error(error.message);
  return r;
}
