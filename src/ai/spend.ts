// AI spend by feature (George, 2026-11-29: "anywhere to tell where it's coming from"). Every Claude call Dispatch makes
// goes through aiClient(feature), whose fetch reads the token counts off each answer and adds them to today's tally in
// kv dispatch-ai-spend/<YYYY-MM-DD Eastern>. Shown on System status. The dollars are an estimate from list prices;
// Anthropic's Console (Usage / Cost) is the bill.
// costOf and addUsage are pure, tested in test/aiSpend.test.ts.
import Anthropic from '@anthropic-ai/sdk';

export type Feature = 'Call notes' | 'Call brief' | 'Email openings' | 'Coaching' | 'Team Playbook' | 'Meet summaries' | 'ARC' | 'Other';

/** US dollars per million tokens: input, output, cache read, cache write (5 minutes). */
const PRICES: Record<string, [number, number, number, number]> = {
  'claude-sonnet-5-5': [2, 10, 0.1, 2.5],
  'claude-opus-5-5': [4, 20, 0.2, 5],
  'claude-haiku-5-5': [0.1, 0.5, 0.01, 0.125],
};

export interface Usage { input_tokens?: number; output_tokens?: number; cache_read_input_tokens?: number | null; cache_creation_input_tokens?: number | null }
export interface Tally { calls: number; inTok: number; outTok: number; usd: number }
export type DaySpend = Record<string, Tally>;

export function costOf(model: string, u: Usage): number {
  const p = PRICES[Object.keys(PRICES).find(k => model.startsWith(k)) ?? ''] ?? PRICES['claude-opus-5-5'];
  return ((u.input_tokens ?? 0) * p[0] + (u.output_tokens ?? 0) * p[1] + (u.cache_read_input_tokens ?? 0) * p[2] + (u.cache_creation_input_tokens ?? 0) * p[3]) / 1e6;
}

export function addUsage(day: DaySpend, feature: string, model: string, u: Usage): DaySpend {
  const t = day[feature] ?? { calls: 0, inTok: 0, outTok: 0, usd: 0 };
  return { ...day, [feature]: { calls: t.calls + 1, inTok: t.inTok + (u.input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0),
    outTok: t.outTok + (u.output_tokens ?? 0), usd: Math.round((t.usd + costOf(model, u)) * 1e6) / 1e6 } };
}

/** The usage in an answer: a plain JSON reply, or a stream (message_start has the input, message_delta the final output). */
export function usageFrom(body: string): { model: string; usage: Usage } | null {
  const t = body.trimStart();
  if (t.startsWith('{')) {
    try { const j = JSON.parse(t) as { model?: string; usage?: Usage }; return j.usage ? { model: j.model ?? '', usage: j.usage } : null; } catch { return null; }
  }
  let model = '', usage: Usage = {};
  for (const line of t.split('\n')) {
    if (!line.startsWith('data:')) continue;
    try {
      const e = JSON.parse(line.slice(5)) as { type?: string; message?: { model?: string; usage?: Usage }; usage?: Usage };
      if (e.type === 'message_start' && e.message) { model = e.message.model ?? ''; usage = { ...e.message.usage }; }
      else if (e.type === 'message_delta' && e.usage) usage = { ...usage, ...Object.fromEntries(Object.entries(e.usage).filter(([, v]) => v != null)) };
    } catch { /* not JSON */ }
  }
  return model ? { model, usage } : null;
}

export const etDay = (now = Date.now()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);

/** Who the spend is for: an agent id, or TEAM for team-wide work like the Playbook (George, 2026-12-11: AI cost by agent). */
export const TEAM = '_team';
export const AGENT_KEY = 'dispatch-ai-spend-agents';

async function record(feature: Feature, model: string, u: Usage, agent?: string | null) {
  await add('dispatch-ai-spend', feature, model, u);
  await add(AGENT_KEY, agent || TEAM, model, u);
}

async function add(key: string, name: string, model: string, u: Usage) {
  const { adminDb } = await import('../live/server');
  const db = adminDb(), part = etDay();
  for (let i = 0; i < 3; i++) {   // read, add, write; a second try if another call wrote in between
    const { data } = await db.from('kv').select('value,updated_at').eq('key', key).eq('part', part).maybeSingle();
    const next = addUsage((data?.value as DaySpend | undefined) ?? {}, name, model, u);
    const stamp = new Date().toISOString();
    if (!data) {
      const { error } = await db.from('kv').insert({ key, part, owner: 'george', value: next, updated_at: stamp });
      if (!error) return;
    } else {
      const { data: done } = await db.from('kv').update({ value: next, updated_at: stamp }).eq('key', key).eq('part', part).eq('updated_at', data.updated_at).select('part');
      if (done?.length) return;
    }
  }
}

/** A Claude client that counts its own spend under this feature, and for this agent (none = team-wide). */
export function aiClient(feature: Feature, agent?: string | null): Anthropic {
  const f: typeof fetch = async (input, init) => {
    const r = await fetch(input, init);
    if (r.ok && /\/v1\/messages(\?|$)/.test(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url)) {
      void r.clone().text().then(body => { const got = usageFrom(body); if (got) return record(feature, got.model, got.usage, agent); })
        .catch(e => console.error('ai spend:', (e as Error).message));
    }
    return r;
  };
  // Warnings only, whatever ANTHROPIC_LOG says: its debug level prints whole requests, and those hold what clients said.
  return new Anthropic({ fetch: f, logLevel: 'warn' });
}
