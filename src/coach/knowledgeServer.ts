// Server side of the growing knowledge base (src/coach/knowledge.ts): read it for the coach's prompts, and the weekly
// learning run that counts the team's presentations and has Claude write the "From our team" cards.
import type { SupabaseClient } from '@supabase/supabase-js';
import type Anthropic from '@anthropic-ai/sdk';
import { PRES_TYPE, type PresTags } from '../meet/present';
import { teamObjections, objectionsBrief } from './teamRebuttals';
import { KNOWLEDGE_KEY, KNOW_PROMPT, KNOW_TOOL, allCards, applyKnow, emptyKnowledge, knowInput, knowledgeText, teamStats, type Knowledge, type PresRow } from './knowledge';

const DAY = 86_400_000;

export async function loadKnowledge(db: SupabaseClient): Promise<Knowledge> {
  const { data } = await db.from('kv').select('value').eq('key', KNOWLEDGE_KEY).eq('part', 'all').maybeSingle();
  return { ...emptyKnowledge(), ...(data?.value as Knowledge | undefined) };
}

/** Every card George hasn't hidden, as text for a prompt. Falls back to the research cards if kv can't be read. */
export async function knowledgeBlock(db: SupabaseClient): Promise<string> {
  const [k, team] = await Promise.all([loadKnowledge(db).catch(() => null), teamObjections(db).catch(() => [])]);
  // the objection library and what closed for our team (George, 2026-12-12)
  return `${knowledgeText(allCards(k, Date.now()))}\n\nObjection library (expert methods, AIL presentations):\n${objectionsBrief(team)}`;
}

/** The weekly run: count the last 120 days of presentations, then let Claude write or refresh the team cards. */
export async function learnKnowledge(db: SupabaseClient, client: Anthropic): Promise<{ ok?: true; error?: string; presentations?: number; cards?: number; message?: string }> {
  const k = await loadKnowledge(db);
  const since = new Date(Date.now() - 120 * DAY).toISOString();
  const { data, error } = await db.from('quo_events').select('id,agent_id,at,ai_tags').eq('type', PRES_TYPE).gte('at', since).not('ai_tags', 'is', null).order('at', { ascending: false }).limit(2000);
  if (error) return { error: error.message };
  const pres = (data ?? []).filter(r => (r.ai_tags as PresTags | null)?.kind === 'presentation');
  // talking speed, where it has been measured (kv dispatch-meet-pace-<agent>, part = presentation id)
  const wpm = new Map<string, number>();
  const ids = pres.map(p => p.id);
  for (let i = 0; i < ids.length; i += 200) {
    const { data: pr } = await db.from('kv').select('part,value').like('key', 'dispatch-meet-pace-%').in('part', ids.slice(i, i + 200));
    for (const r of pr ?? []) { const w = (r.value as { agentWpm?: number } | null)?.agentWpm; if (typeof w === 'number' && w > 0) wpm.set(r.part, w); }
  }
  const rows: PresRow[] = pres.map(p => ({ at: Date.parse(p.at), agent: p.agent_id ?? '', tags: p.ai_tags as PresTags, wpm: wpm.get(p.id) }));
  const s = teamStats(rows);
  let next: Knowledge;
  if (s.n < 10) {
    next = { ...k, updatedAt: Date.now() };
  } else {
    const msg = await client.messages.stream({ model: 'claude-sonnet-5-5', max_tokens: 8000, output_config: { effort: 'medium' },
      system: `${KNOW_PROMPT}\nAlways answer by calling the ${KNOW_TOOL.name} tool exactly once.`, tools: [KNOW_TOOL], tool_choice: { type: 'auto' },
      messages: [{ role: 'user', content: knowInput(k, s) }] }).finalMessage();
    const use = msg.content.find(b => b.type === 'tool_use') as { input: unknown } | undefined;
    if (!use) return { error: 'Claude did not return any cards. Try again.' };
    next = applyKnow(k, use.input, s, Date.now());
  }
  const { error: e2 } = await db.from('kv').upsert({ key: KNOWLEDGE_KEY, part: 'all', owner: 'shared', value: next, updated_at: new Date().toISOString() }, { onConflict: 'key,part' });
  if (e2) return { error: e2.message };
  return s.n < 10 ? { ok: true, presentations: s.n, cards: next.cards.length, message: `Only ${s.n} presentations with a clear result so far. Team cards start at 10.` }
    : { ok: true, presentations: s.n, cards: next.cards.length };
}
