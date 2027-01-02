// Training (George, 2027-01-01): progress, the new agent path, and the team view. POST { action, ... }.
//   me        { agent }                -> that person's record, the path steps and the openers
//   log       { log } / { log, seed, picks }   a finished practice for the signed-in person. Say this, not that is marked here.
//   team                              -> one entry per person the caller may see
//   path      { agent, do: 'start' | 'tick' | 'signoff' | 'undo', step?, on?, note? }
//   settings  { settings }            -> George only
// Who may do what: see access() below. Scores from the AI are saved by app/api/training/ai, never sent from here.
import type { SupabaseClient } from '@supabase/supabase-js';
import { adminDb, teamSettings, whoIsCalling } from '../../../src/live/server';
import { descendants, type TeamSettings } from '../../../src/team/agents';
import { signOff, startPath, teamEntry, tickStep, type Kind, type TrainRecord } from '../../../src/training/record';
import { ruleRound, ruleScore } from '../../../src/training/rules';
import { changeRecord, loadRecord, loadRecords, loadSettings, logPractice, saveSettings, usedToday } from '../../../src/training/store';

export const dynamic = 'force-dynamic';
const reply = (body: unknown, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } });
const fail = (error: string, status: number) => reply({ error }, status);

interface Me { agentId: string; role: string }
/** Who the caller looks after: George everyone, a manager everyone but George, a lead the people under them. */
function looksAfter(me: Me, team: TeamSettings | null): string[] {
  const on = (team?.agents ?? []).filter(a => a.active);
  if (me.role === 'admin') return on.map(a => a.id);
  if (me.role === 'manager') return on.filter(a => a.role !== 'admin').map(a => a.id);
  if (me.role === 'lead') { const under = new Set(descendants(team?.agents ?? [], me.agentId).map(a => a.id)); return on.filter(a => under.has(a.id)).map(a => a.id); }
  return [];
}

async function pathChange(db: SupabaseClient, me: Me, b: Record<string, unknown>, mine: string[]) {
  const agent = String(b.agent ?? ''), what = String(b.do ?? ''), now = Date.now();
  if (!mine.includes(agent)) return fail('Only George or their own manager can change someone’s path.', 403);
  if ((what === 'signoff' || what === 'undo') && me.role !== 'admin') return fail('Only George signs an agent off for live calls.', 403);
  const { steps } = await loadSettings(db);
  const edit: Record<string, (r: TrainRecord) => TrainRecord | null> = {
    start: r => startPath(r, me.agentId, now),
    tick: r => tickStep(r, steps, String(b.step ?? ''), b.on !== false, me.agentId, now),
    signoff: r => signOff(r, true, me.agentId, String(b.note ?? ''), now),
    undo: r => signOff(r, false, me.agentId, '', now),
  };
  if (!Object.hasOwn(edit, what)) return fail('Nothing to change.', 400);
  const r = await changeRecord(db, agent, edit[what]);
  if ('error' in r) return fail(r.error, 503);
  if (!r.changed) return fail('That step can’t be changed. Start their path first, or refresh.', 409);
  return reply(teamEntry(agent, r.value, steps, now));
}

export async function POST(req: Request) {
  try {
    const db = adminDb();
    const me = await whoIsCalling(db, req.headers.get('authorization'));
    if ('error' in me) return fail(me.error, 401);
    const b = await req.json().catch(() => null) as Record<string, unknown> | null;
    if (!b || typeof b !== 'object') return fail('Nothing was sent.', 400);

    if (b.action === 'log') {
      const l = (b.log ?? {}) as { kind?: Kind; score?: number | null };
      // the AI's scores are saved where they are made. Here only the eApp grades itself, and the rule cards are marked again.
      let score: number | null = l.kind === 'eapp' ? l.score ?? null : null;
      if (l.kind === 'rules') {
        const round = ruleRound(Number(b.seed) || 0), picks = Array.isArray(b.picks) ? b.picks : [];
        if (picks.length !== round.length) return fail('That round wasn’t finished.', 400);
        score = ruleScore(round.filter((q, i) => q.lines[Number(picks[i])]?.ok).length, round.length);
      }
      const { steps } = await loadSettings(db);
      const r = await logPractice(db, me.agentId, steps, { ...l, score });
      return r.error ? fail(r.error, 503) : reply({ record: await loadRecord(db, me.agentId) });
    }
    if (b.action === 'settings') {
      if (me.role !== 'admin') return fail('Only George can change the training settings.', 403);
      const r = await saveSettings(db, b.settings);
      return 'error' in r ? fail(r.error, 503) : reply({ settings: r.value });
    }

    const mine = looksAfter(me, await teamSettings(db));
    if (b.action === 'path') return await pathChange(db, me, b, mine);
    if (b.action === 'me') {
      const agent = String(b.agent ?? me.agentId);
      if (agent !== me.agentId && !mine.includes(agent)) return fail('You can only open your own training.', 403);
      const [record, settings] = await Promise.all([loadRecord(db, agent), loadSettings(db)]);
      return reply({ record, settings });
    }
    if (b.action === 'team') {
      if (!mine.length) return fail('The team view is for George and managers.', 403);
      const [records, settings, used] = await Promise.all([loadRecords(db, mine), loadSettings(db), usedToday(db)]);
      const now = Date.now();
      return reply({ team: mine.map(a => teamEntry(a, records.get(a)!, settings.steps, now)), settings, ...(me.role === 'admin' ? { used } : {}) });
    }
    return fail('Unknown request.', 400);
  } catch (e) { return fail((e as Error).message, 500); }
}
