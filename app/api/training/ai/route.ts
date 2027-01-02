// Training's AI: POST { action, agent, ... }, always for the signed-in person. Scores are saved here, as they are made.
//   talk         { type, mood, seed, turns }          -> { text, over }        the trucker's next line
//   score-call   { id, type, mood, seed, turns, secs } -> { card, unsaved? }
//   score-sprint { id, said, secs, warmup? }           -> { cards, score, fix, unsaved? }
//   score-run    { id, parts, mode, secs }             -> { card, unsaved? }
// Each request takes one from the person's daily allowance, given back if the AI never answers, and its cost counts toward the team's day (src/training/store.ts).
import type { SupabaseClient } from '@supabase/supabase-js';
import { adminDb, whoIsCalling } from '../../../../src/live/server';
import { aiClient } from '../../../../src/ai/spend';
import { rebuttalsFor, type Playbook } from '../../../../src/quo/playbook';
import { cleanTurns, moodOf, personaFor, typeOf } from '../../../../src/training/calls';
import { cleanSaid, objectionById, sprintScore } from '../../../../src/training/sprint';
import { cleanParts, type RunMode } from '../../../../src/training/run';
import { NoAnswer, scoreCall, scoreRun, scoreSprint, talk } from '../../../../src/training/ai';
import { giveBack, loadSettings, logPractice, spent, takeTurn } from '../../../../src/training/store';
import type { Log } from '../../../../src/training/record';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;
const reply = (body: unknown, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } });
const fail = (error: string, status: number) => reply({ error }, status);

/** George's own teachings and the lines that have worked on real calls, so practice and Coaching teach the same thing. */
async function teaching(db: SupabaseClient, labels: string[]): Promise<string> {
  const [{ data: t }, { data: p }] = await Promise.all([
    db.from('kv').select('value').eq('key', 'dispatch-team-teach').eq('part', 'all').maybeSingle(),
    db.from('kv').select('value').eq('key', 'dispatch-team-playbook').eq('part', 'all').maybeSingle()]);
  const teach = ((t?.value as { items?: { title: string; text: string }[] } | undefined)?.items ?? []).map(i => `## ${i.title}\n${String(i.text).slice(0, 2500)}`).join('\n\n').slice(0, 9000);
  const pb = p?.value as Playbook | undefined;
  const best = pb?.objections ? (labels.length ? labels : pb.objections.slice(0, 6).map(o => o.label)).flatMap(l => rebuttalsFor(pb, l).slice(0, 1).map(r => `${l}: "${r.line}"`)).slice(0, 10).join('\n') : '';
  return `${teach ? `\n\n# George's teachings\n${teach}` : ''}${best ? `\n\n# Lines that worked on the team's real calls\n${best}` : ''}`;
}

export async function POST(req: Request) {
  let undo = async () => {};   // the AI never answered: put their turn back
  try {
    const db = adminDb();
    const me = await whoIsCalling(db, req.headers.get('authorization'));
    if ('error' in me) return fail(me.error, 401);
    const b = await req.json().catch(() => null) as Record<string, unknown> | null;
    const action = String(b?.action ?? '');
    if (!b || !['talk', 'score-call', 'score-sprint', 'score-run'].includes(action)) return fail('Unknown request.', 400);

    // check what was sent before taking anything from the allowance
    const t = typeOf(String(b.type)), m = moodOf(String(b.mood)), turns = cleanTurns(b.turns), seed = Number(b.seed) || 0, secs = Math.max(0, Number(b.secs) || 0);
    const said = cleanSaid(b.said), parts = cleanParts(b.parts), mode: RunMode = b.mode === 'quick' ? 'quick' : b.mode === 'one' ? 'one' : 'full';
    if (action === 'talk' || action === 'score-call') {
      if (!t || !m) return fail('Pick a call first.', 400);
      if (action === 'score-call' && turns.filter(x => x.who === 'agent').length < 2) return fail('That call was too short to score. Say at least a couple of things first.', 400);
    }
    if (action === 'score-sprint' && !said.some(s => s.said)) return fail('There is nothing to score yet. Answer at least one.', 400);
    if (action === 'score-run' && !parts.some(p => p.said)) return fail('There is nothing to score yet. Say at least one part.', 400);

    if (!process.env.ANTHROPIC_API_KEY) return fail('ANTHROPIC_API_KEY is not set on Vercel.', 500);
    const settings = await loadSettings(db);
    const no = await takeTurn(db, me.agentId, settings, action !== 'talk');
    if (no) return fail(no, 429);
    undo = () => giveBack(db, me.agentId);
    const ai = aiClient('Training', me.agentId), cost = (usd: number) => spent(db, usd);
    // George looking at someone else's Dispatch: it works the same, and nobody's record changes
    const keep = !b.agent || b.agent === me.agentId;
    const save = async (l: Partial<Log>) => {
      if (!keep) return undefined;
      const put = async () => (await logPractice(db, me.agentId, settings.steps, { ...l, id: String(b.id ?? '') })).error;
      if (!await put()) return undefined;
      await new Promise(r => setTimeout(r, 400)); return put();   // a score someone just earned is worth a second try
    };

    if (action === 'talk') return reply(await talk(ai, t!, m!, personaFor(seed), turns, cost));
    if (action === 'score-call') {
      const card = await scoreCall(ai, t!, m!, personaFor(seed), turns, secs, await teaching(db, []), cost);
      return reply({ card, unsaved: await save({ kind: 'call', label: `${t!.label}, ${m!.label.toLowerCase()}`, score: card.score, fix: card.fix, secs }) });
    }
    if (action === 'score-sprint') {
      const { cards, fix } = await scoreSprint(ai, said, await teaching(db, said.map(s => objectionById(s.id)!.label)), cost), score = sprintScore(cards);
      // the warm-up's single objection is part of the warm-up, not a sprint of its own
      return reply({ cards, fix, score, unsaved: b.warmup ? undefined : await save({ kind: 'sprint', label: `${said.filter(s => s.said).length} answered`, score, fix, secs, ...(said.filter(s => s.said).length < 3 ? { part: true as const } : {}) }) });
    }
    const card = await scoreRun(ai, parts, mode, await teaching(db, []), cost);
    return reply({ card, unsaved: await save({ kind: 'run', label: mode === 'one' ? parts[0].stage : mode === 'quick' ? 'Quick, all 12 parts' : 'Full presentation', score: card.score, fix: card.fix, secs, ...(mode === 'one' || parts.filter(p => p.said).length < 10 ? { part: true as const } : {}) }) });
  } catch (e) {
    await undo().catch(() => {});
    if (e instanceof NoAnswer) return fail(e.message, 502);
    console.error('training ai:', e);
    return fail('The practice AI didn’t answer. Try again in a minute.', 502);
  }
}
