// Ask Spotter > Rebuttals (George, 2026-12-17). GET: the team's rebuttals (everyone). POST (George or a manager):
//   { action: 'split', text }            -> { drafts }  Claude sorts a pasted set under the objections it answers
//   { action: 'save', drafts, from }     -> { added }   saves them, and rewrites the Spotter source 'u:rebuttals'
//   { action: 'remove', id } / { action: 'edit', id, say }
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import { adminDb, whoIsCalling } from '../../../../src/live/server';
import { ARC_KEY } from '../../../../src/arc/kb';
import { aiClient } from '../../../../src/ai/spend';
import { OBJECTIONS_LIBRARY } from '../../../../src/coach/objections';
import { REB_KEY, REB_SOURCE, addRebuttals, editRebuttal, quickSplit, rebuttalsText, removeRebuttal, slug, LIB_IDS, type RebDraft, type RebStore } from '../../../../src/coach/rebuttals';

type Db = ReturnType<typeof adminDb>;

async function load(db: Db): Promise<RebStore> {
  const { data } = await db.from('kv').select('value').eq('key', REB_KEY).eq('part', 'all').maybeSingle();
  const v = data?.value as RebStore | undefined;
  return { items: Array.isArray(v?.items) ? v.items : [] };
}

async function store(db: Db, s: RebStore, by: string) {
  const stamp = new Date().toISOString();
  const { error } = await db.from('kv').upsert({ key: REB_KEY, part: 'all', owner: 'shared', value: s, updated_at: stamp }, { onConflict: 'key,part' });
  if (error) throw new Error(error.message);
  // the same rebuttals as one Spotter source, so Ask Spotter can quote them
  const text = rebuttalsText(s);
  if (!text) await db.from('kv').delete().eq('key', ARC_KEY).eq('part', REB_SOURCE);
  else {
    const src = { id: 'rebuttals', title: "Our team's rebuttals", from: 'our team', text, at: Date.now(), by };
    const { error: e2 } = await db.from('kv').upsert({ key: ARC_KEY, part: REB_SOURCE, owner: 'shared', value: src, updated_at: stamp }, { onConflict: 'key,part' });
    if (e2) throw new Error(e2.message);
  }
  const { data } = await db.from('kv').select('value').eq('key', ARC_KEY).eq('part', 'meta').maybeSingle();
  await db.from('kv').upsert({ key: ARC_KEY, part: 'meta', owner: 'shared', value: { count: 0, ...(data?.value as object | undefined), updatedAt: Date.now() }, updated_at: stamp }, { onConflict: 'key,part' });
}

const Split = z.object({ rebuttals: z.array(z.object({
  objection_id: z.string().describe('The id from the list when the rebuttal answers one of those objections, otherwise "new"'),
  objection: z.string().describe('What the client says, in a few words (for a "new" one, a short label like the list uses)'),
  rebuttal: z.string().describe('The rebuttal exactly as written, word for word. Keep the whole thing, including follow-up questions.'),
})) });

async function split(text: string, agent: string): Promise<RebDraft[]> {
  const list = OBJECTIONS_LIBRARY.map(o => `${o.id}: ${o.label} (e.g. ${o.sounds.slice(0, 2).join('; ')})`).join('\n');
  const ai = aiClient('ARC', agent);
  const res = await ai.messages.parse({
    model: 'claude-sonnet-5-5', max_tokens: 16000, output_config: { effort: 'low', format: zodOutputFormat(Split) },
    system: `You sort life insurance sales rebuttals. The agent pasted a set of rebuttals (a script, notes or a list). Split it into separate rebuttals and put each one under the objection it answers. Use an id from this list when it fits:\n${list}\nOtherwise use objection_id "new" with a short label for the objection. Copy every rebuttal word for word; never rewrite, shorten or add to it. Skip headings and text that isn't a rebuttal.`,
    messages: [{ role: 'user', content: text }],
  });
  if (res.stop_reason === 'refusal' || !res.parsed_output) return [];
  return res.parsed_output.rebuttals.filter(r => r.rebuttal.trim().length >= 8).map(r => LIB_IDS.has(r.objection_id)
    ? { obj: r.objection_id, say: r.rebuttal.trim() }
    : { obj: `x:${slug(r.objection)}`, label: r.objection.trim(), say: r.rebuttal.trim() });
}

export async function GET(req: Request) {
  try {
    const db = adminDb();
    const me = await whoIsCalling(db, req.headers.get('authorization'));
    if ('error' in me) return NextResponse.json({ error: me.error }, { status: 401 });
    return NextResponse.json(await load(db));
  } catch (e) { return NextResponse.json({ error: (e as Error).message }, { status: 500 }); }
}

export async function POST(req: Request) {
  try {
    const db = adminDb();
    const me = await whoIsCalling(db, req.headers.get('authorization'));
    if ('error' in me) return NextResponse.json({ error: me.error }, { status: 401 });
    if (me.role !== 'admin' && me.role !== 'manager') return NextResponse.json({ error: 'Only George can change the rebuttals.' }, { status: 403 });
    const b = await req.json().catch(() => ({})) as { action?: string; text?: string; drafts?: RebDraft[]; from?: string; id?: string; say?: string };
    if (b.action === 'split') {
      const text = String(b.text ?? '').trim().slice(0, 60_000);
      if (text.length < 20) return NextResponse.json({ error: 'Paste the rebuttals first.' }, { status: 400 });
      let drafts: RebDraft[] = [];
      try { drafts = await split(text, me.agentId); } catch (e) { console.error('rebuttal split:', (e as Error).message); }
      if (!drafts.length) drafts = quickSplit(text);
      return NextResponse.json({ drafts });
    }
    const s = await load(db);
    if (b.action === 'save') {
      const drafts = (Array.isArray(b.drafts) ? b.drafts : []).slice(0, 300)
        .map(d => ({ obj: String(d?.obj ?? ''), label: d?.label ? String(d.label) : undefined, say: String(d?.say ?? '') })).filter(d => d.obj && d.say.trim());
      const { store: next, added } = addRebuttals(s, drafts, String(b.from ?? ''), me.agentId, Date.now());
      if (added) await store(db, next, me.agentId);
      return NextResponse.json({ added, items: next.items });
    }
    if (b.action === 'remove' && b.id) { const next = removeRebuttal(s, b.id); await store(db, next, me.agentId); return NextResponse.json({ items: next.items }); }
    if (b.action === 'edit' && b.id && String(b.say ?? '').trim().length >= 8) { const next = editRebuttal(s, b.id, String(b.say)); await store(db, next, me.agentId); return NextResponse.json({ items: next.items }); }
    return NextResponse.json({ error: 'Nothing to do.' }, { status: 400 });
  } catch (e) { return NextResponse.json({ error: (e as Error).message }, { status: 500 }); }
}
