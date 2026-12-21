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
import { addRebuttals, editRebuttal, setHidden, quickSplit, removeRebuttal, slug, LIB_IDS, type RebDraft } from '../../../../src/coach/rebuttals';
import { loadRebuttals as load, storeRebuttals as store } from '../../../../src/coach/rebuttalsServer';

const Split = z.object({ rebuttals: z.array(z.object({
  objection_id: z.string().describe('The id from the list when the rebuttal answers one of those objections, otherwise "new"'),
  objection: z.string().describe('What the client says, in a few words (for a "new" one, a short label like the list uses)'),
  rebuttal: z.string().describe('The rebuttal exactly as written, word for word. Keep the whole thing, including follow-up questions.'),
})) });

/** All of them answer one objection (George picked it or named a new one): only split, word for word. */
const Only = z.object({ rebuttals: z.array(z.string().describe('One rebuttal, exactly as written, word for word')) });
async function splitOne(text: string, agent: string, fixed: { obj: string; label?: string }): Promise<RebDraft[]> {
  const ai = aiClient('ARC', agent);
  const res = await ai.messages.parse({
    model: 'claude-sonnet-5-5', max_tokens: 16000, output_config: { effort: 'low', format: zodOutputFormat(Only) },
    system: `You split life insurance sales rebuttals. Every rebuttal in the text answers the objection "${(fixed.label ?? fixed.obj).replace(/"/g, "'")}". Split the text into separate rebuttals: each one is what an agent would say in one turn (it may run several sentences and end with a question). Copy each word for word; never rewrite, shorten, merge or add to it. Drop headings, numbering, labels like "Rebuttal 2:" or "The eligibility approach", and commentary about when to use one.`,
    messages: [{ role: 'user', content: text }],
  });
  if (res.stop_reason === 'refusal' || !res.parsed_output) return [];
  return res.parsed_output.rebuttals.map(t => t.trim().replace(/^["“]|["”]$/g, '').trim()).filter(t => t.length >= 8).map(say => ({ ...fixed, say }));
}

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
    if (me.role !== 'admin' && me.role !== 'manager') return NextResponse.json({ error: 'Only Dispatch admins can change the rebuttals.' }, { status: 403 });
    const b = await req.json().catch(() => ({})) as { action?: string; text?: string; drafts?: RebDraft[]; from?: string; id?: string; say?: string };
    // the objection they all answer, when George picked one or named a new one
    const fx = b as { obj?: string; label?: string; taught?: string };
    const fixed = fx.obj ? { obj: String(fx.obj).slice(0, 60), ...(fx.label ? { label: String(fx.label).slice(0, 120) } : {}) } : null;
    if (b.action === 'split' || b.action === 'import') {
      let text = String(b.text ?? '').trim().slice(0, 60_000);
      // "Move to Rebuttals" on something taught earlier in Add to Spotter: its full text
      if (b.action === 'import' && fx.taught) {
        const { data } = await db.from('kv').select('value').eq('key', ARC_KEY).eq('part', `u:${String(fx.taught)}`).maybeSingle();
        text = String((data?.value as { text?: string } | undefined)?.text ?? '').slice(0, 60_000);
      }
      if (text.length < 20) return NextResponse.json({ error: 'Paste the rebuttals first.' }, { status: 400 });
      let drafts: RebDraft[] = [];
      try { drafts = fixed ? await splitOne(text, me.agentId, fixed) : await split(text, me.agentId); } catch (e) { console.error('rebuttal split:', (e as Error).message); }
      if (!drafts.length) drafts = fixed ? text.split(/\n\s*\n/).map(t => t.trim()).filter(t => t.length >= 8).map(say => ({ ...fixed, say })) : quickSplit(text);
      return NextResponse.json({ drafts });
    }
    const s = await load(db);
    if (b.action === 'save') {
      const drafts = (Array.isArray(b.drafts) ? b.drafts : []).slice(0, 300)
        .map(d => ({ obj: String(d?.obj ?? ''), label: d?.label ? String(d.label) : undefined, say: String(d?.say ?? '') })).filter(d => d.obj && d.say.trim());
      const { store: next, added } = addRebuttals(s, drafts, String(b.from ?? ''), me.agentId, Date.now());
      // "Make it ours" on a starter line: it joins the team's and the starter line is hidden
      const hide = typeof (b as { hide?: unknown }).hide === 'string' ? (b as { hide: string }).hide : '';
      const after = hide ? setHidden(next, hide, true) : next;
      // moved from Add to Spotter: the old copy goes (before the save bumps Spotter's sources), so it isn't read twice
      if (fx.taught && added && String(fx.taught) !== 'rebuttals') await db.from('kv').delete().eq('key', ARC_KEY).in('part', [`u:${String(fx.taught)}`, `u:${String(fx.taught)}-t`]);
      if (added || hide) await store(db, after, me.agentId);
      return NextResponse.json({ added, items: after.items, hidden: after.hidden });
    }
    if (b.action === 'remove' && b.id) { const next = removeRebuttal(s, b.id); await store(db, next, me.agentId); return NextResponse.json(next); }
    if (b.action === 'edit' && b.id && String(b.say ?? '').trim().length >= 8) { const next = editRebuttal(s, b.id, String(b.say)); await store(db, next, me.agentId); return NextResponse.json(next); }
    if ((b.action === 'hide' || b.action === 'unhide') && b.id) { const next = setHidden(s, String(b.id).slice(0, 80), b.action === 'hide'); await store(db, next, me.agentId); return NextResponse.json(next); }
    return NextResponse.json({ error: 'Nothing to do.' }, { status: 400 });
  } catch (e) { return NextResponse.json({ error: (e as Error).message }, { status: 500 }); }
}
