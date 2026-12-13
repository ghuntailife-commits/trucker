// Server side of the Spotter extras (src/arc/extras.ts): quiz questions, the conflicting-sources check, the presentation FAQ.
import type { SupabaseClient } from '@supabase/supabase-js';
import { ARC_KEY, passagesText, retrieve } from './kb';
import { loadArc } from './server';
import { aiClient } from '../ai/spend';
import { PRES_TYPE, type PresTags } from '../meet/present';
import { CONFLICTS_KEY, CONFLICT_SYSTEM, CONFLICT_TOPICS, FAQ_PART, FAQ_SYSTEM, FAQ_TITLE, QUIZ_SYSTEM, faqPrompt, faqRows, parseConflicts, parseQuiz, type ArcConflict, type QuizQ } from './extras';

type Db = SupabaseClient;
const text = (m: { content: { type: string }[] }) => m.content.filter(b => b.type === 'text').map(b => (b as unknown as { text: string }).text).join('\n');

export async function bumpArc(db: Db) {
  const { data } = await db.from('kv').select('value').eq('key', ARC_KEY).eq('part', 'meta').maybeSingle();
  await db.from('kv').upsert({ key: ARC_KEY, part: 'meta', owner: 'shared', value: { count: 0, ...(data?.value as object | undefined), updatedAt: Date.now() }, updated_at: new Date().toISOString() }, { onConflict: 'key,part' });
}

export async function makeQuiz(db: Db, agent: string, topic: string): Promise<QuizQ[]> {
  const { ix } = await loadArc(db);
  const found = retrieve(ix, topic, 10, 22_000);
  if (!found.length) return [];
  const ai = aiClient('ARC', agent);
  const msg = await ai.messages.create({ model: 'claude-sonnet-5-5', max_tokens: 3000, output_config: { effort: 'low' }, system: QUIZ_SYSTEM,
    messages: [{ role: 'user', content: `Topic: ${topic}\n\nPassages:\n\n${passagesText(found)}` }] });
  return parseQuiz(text(msg));
}

/** Checks the next batch of topics (a few per run so each stays inside Vercel's time). Returns how many topics are left. */
export async function checkConflicts(db: Db, agent: string, from: number, count = 6): Promise<{ next: number; found: number }> {
  const { ix } = await loadArc(db);
  const topics = CONFLICT_TOPICS.slice(from, from + count);
  const ai = aiClient('ARC', agent);
  const { data: old } = await db.from('kv').select('part').eq('key', CONFLICTS_KEY);
  const have = new Set((old ?? []).map(r => r.part as string));
  const results = await Promise.all(topics.map(async t => {
    const found = retrieve(ix, t, 12, 26_000);
    if (new Set(found.map(f => f.title)).size < 2) return [] as ArcConflict[];
    const msg = await ai.messages.create({ model: 'claude-sonnet-5-5', max_tokens: 2000, output_config: { effort: 'medium' }, system: CONFLICT_SYSTEM,
      messages: [{ role: 'user', content: `Topic: ${t}\n\nPassages:\n\n${passagesText(found)}` }] }).catch(() => null);
    return msg ? parseConflicts(text(msg), t, Date.now()) : [];
  }));
  const fresh = results.flat().filter(c => !have.has(c.id));
  if (fresh.length) await db.from('kv').upsert(fresh.map(c => ({ key: CONFLICTS_KEY, part: c.id, owner: 'shared', value: c, updated_at: new Date().toISOString() })), { onConflict: 'key,part' });
  return { next: from + count >= CONFLICT_TOPICS.length ? -1 : from + count, found: fresh.length };
}

/** Rebuilds the FAQ source from the last 180 days of recorded presentations. */
export async function buildFaq(db: Db, by: string): Promise<{ questions: number; presentations: number }> {
  const since = new Date(Date.now() - 180 * 86_400_000).toISOString();
  const rows: { tags: PresTags }[] = [];
  for (let from = 0; from < 5000; from += 1000) {
    const { data, error } = await db.from('quo_events').select('ai_tags').eq('type', PRES_TYPE).gte('at', since).not('ai_tags', 'is', null).range(from, from + 999);
    if (error) throw new Error(error.message);
    for (const r of data ?? []) if ((r.ai_tags as PresTags | null)?.kind === 'presentation') rows.push({ tags: r.ai_tags as PresTags });
    if (!data || data.length < 1000) break;
  }
  const faq = faqRows(rows);
  if (faq.length < 5) return { questions: 0, presentations: rows.length };
  const ai = aiClient('ARC', by);
  const msg = await ai.messages.create({ model: 'claude-sonnet-5-5', max_tokens: 12_000, output_config: { effort: 'medium' }, system: FAQ_SYSTEM,
    messages: [{ role: 'user', content: faqPrompt(faq) }] });
  const body = text(msg).trim();
  if (!body) throw new Error('Claude wrote nothing.');
  const doc = { title: FAQ_TITLE, text: `Built ${new Date().toISOString().slice(0, 10)} from ${rows.length} recorded presentations (last 180 days).\n\n${body}`, from: 'Our presentations', at: Date.now(), by };
  const { error } = await db.from('kv').upsert({ key: ARC_KEY, part: FAQ_PART, owner: 'shared', value: doc, updated_at: new Date().toISOString() }, { onConflict: 'key,part' });
  if (error) throw new Error(error.message);
  await bumpArc(db);
  return { questions: (body.match(/^###/gm) ?? []).length, presentations: rows.length };
}
