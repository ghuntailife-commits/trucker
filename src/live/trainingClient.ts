// The Training page's side of app/api/training. In the demo (no sign-in) everything stays in this tab, with made-up answers.
import { LIVE, db } from './supabase';
import { PRES_TYPE } from '../meet/present';
import { demoPlaybook } from '../quo/coachDemo';
import { loadPlaybook } from './coachClient';
import type { Playbook } from '../quo/playbook';
import type { Heard } from '../training/sprint';
import { addLog, cleanLog, cleanSettings, defaultSettings, latch, signOff, startPath, teamEntry, tickStep, type Log, type TeamEntry, type TrainRecord, type TrainSettings } from '../training/record';
import { DEMO_CARD, DEMO_LINES, readClientLine, type CallCard, type Turn } from '../training/calls';
import { objectionById, type Graded, type Said } from '../training/sprint';
import type { Part, RunCard, RunMode } from '../training/run';
import { ruleRound, ruleScore } from '../training/rules';
import { demoRecord } from '../training/demo';

export type Got<T> = (T & { error?: undefined }) | { error: string; status?: number };
async function post<T>(path: string, body: unknown): Promise<Got<T>> {
  try {
    const { data } = await db().auth.getSession();
    const token = data.session?.access_token;
    if (!token) return { error: 'Your sign-in ran out. Sign out and back in, then try again.' };
    const r = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({})) as T & { error?: string };
    return r.ok && !j.error ? j as T & { error?: undefined } : { error: j.error ?? `Training could not be reached (${r.status}).`, status: r.status };
  } catch { return { error: 'Could not reach Dispatch. Check your internet and try again.' }; }
}
const wait = (ms: number) => new Promise(r => setTimeout(r, ms));

// ---------- the demo's own little store ----------
const demo = { settings: defaultSettings(), records: new Map<string, TrainRecord>(), order: [] as string[] };
const demoOf = (agent: string): TrainRecord => {
  if (!demo.records.has(agent)) { demo.order.push(agent); demo.records.set(agent, demoRecord(demo.order.length - 1, demo.settings, Date.now())); }
  return demo.records.get(agent)!;
};
const demoSave = (agent: string, l: Partial<Log>) => { const c = cleanLog(l, Date.now()); if (c) demo.records.set(agent, latch(addLog(demoOf(agent), c), demo.settings.steps)); };

// ---------- progress ----------
export async function loadTraining(agent: string): Promise<Got<{ record: TrainRecord; settings: TrainSettings }>> {
  if (!LIVE) return { record: demoOf(agent), settings: demo.settings };
  return post('/api/training', { action: 'me', agent });
}
export async function saveLog(agent: string, log: Partial<Log>, rules?: { seed: number; picks: number[] }): Promise<Got<{ record: TrainRecord }>> {
  if (LIVE) return post('/api/training', { action: 'log', log, ...rules });
  const score = rules ? ruleScore(ruleRound(rules.seed).filter((q, i) => q.lines[rules.picks[i]]?.ok).length, rules.picks.length) : log.score;
  demoSave(agent, { ...log, score }); return { record: demoOf(agent) };
}
export async function loadTeam(agents: string[]): Promise<Got<{ team: TeamEntry[]; settings: TrainSettings; used?: { n: number; usd: number } }>> {
  if (LIVE) return post('/api/training', { action: 'team' });
  return { team: agents.map(a => teamEntry(a, demoOf(a), demo.settings.steps, Date.now())), settings: demo.settings, used: { n: 84, usd: 0.41 } };
}
export async function changePath(agent: string, by: string, what: { do: 'start' | 'tick' | 'signoff' | 'undo'; step?: string; on?: boolean; note?: string }): Promise<Got<TeamEntry>> {
  if (LIVE) return post('/api/training', { action: 'path', agent, ...what });
  const r = demoOf(agent), now = Date.now(), s = demo.settings.steps;
  const next = what.do === 'start' ? startPath(r, by, now) : what.do === 'tick' ? tickStep(r, s, what.step ?? '', what.on !== false, by, now) : signOff(r, what.do === 'signoff', by, what.note ?? '', now);
  if (!next) return { error: 'That step can’t be changed.' };
  demo.records.set(agent, next); return teamEntry(agent, next, s, now);
}
export async function saveTrainSettings(settings: TrainSettings): Promise<Got<{ settings: TrainSettings }>> {
  if (LIVE) return post('/api/training', { action: 'settings', settings });
  demo.settings = cleanSettings(settings); return { settings: demo.settings };
}

// ---------- what this agent really hears, and the lines that work ----------
const DEMO_HEARD: Heard[] = [['I need to talk to my wife', 5, 2], ['I can’t afford anything else', 4, 3], ['I need to think about it', 3, 1], ['I’m driving right now', 1, 8]]
  .flatMap(([objection, lost, saved]) => [...Array(lost as number).fill('lost'), ...Array(saved as number).fill('saved')].map((result: 'lost' | 'saved') => ({ objection: objection as string, result })));
/** Objections from the agent's own calls and presentations, last 60 days. Database rules limit an agent to their own. */
export async function loadHeard(agent: string): Promise<Heard[]> {
  if (!LIVE) return DEMO_HEARD;
  const { data, error } = await db().from('quo_events').select('ex:ai_tags->exchanges').eq('agent_id', agent).in('type', ['call.transcript.completed', PRES_TYPE])
    .not('ai_tags->exchanges', 'is', null).gte('at', new Date(Date.now() - 60 * 86_400_000).toISOString()).order('at', { ascending: false }).limit(800);
  if (error) return [];   // the sprint still works, with the common ones
  return ((data ?? []) as { ex: unknown }[]).flatMap(r => (Array.isArray(r.ex) ? r.ex as Heard[] : [])).filter(x => typeof x?.objection === 'string');
}
export const loadOpeners = async (): Promise<Playbook | null> => (LIVE ? loadPlaybook().catch(() => null) : demoPlaybook(Date.now()));

// ---------- the AI ----------
export interface CallSetup { type: string; mood: string; seed: number }
export async function askClient(agent: string, c: CallSetup, turns: Turn[]): Promise<Got<{ text: string; over: boolean }>> {
  if (LIVE) return post('/api/training/ai', { action: 'talk', agent, ...c, turns });
  await wait(700); return readClientLine(DEMO_LINES[Math.min(DEMO_LINES.length, turns.filter(t => t.who === 'agent').length) - 1] ?? DEMO_LINES[0]);
}
/** id: one per practice, so scoring the same one again never counts it twice. */
export async function scoreMyCall(agent: string, id: string, c: CallSetup, label: string, turns: Turn[], secs: number): Promise<Got<{ card: CallCard; unsaved?: string }>> {
  if (LIVE) return post('/api/training/ai', { action: 'score-call', agent, id, ...c, turns, secs });
  await wait(900); demoSave(agent, { id, kind: 'call', label, score: DEMO_CARD.score, fix: DEMO_CARD.fix, secs }); return { card: DEMO_CARD };
}
export async function scoreMySprint(agent: string, id: string, said: Said[], secs: number, warmup = false): Promise<Got<{ cards: Graded[]; score: number; fix: string; unsaved?: string }>> {
  if (LIVE) return post('/api/training/ai', { action: 'score-sprint', agent, id, said, secs, warmup });
  await wait(900);
  const cards = said.map((s, i): Graded => ({ ...s, score: s.said ? 6 + (i % 3) : 0, note: s.said ? 'You answered it. Now ask a question back.' : 'No answer this time.', better: objectionById(s.id)?.responses[0]?.say ?? '' }));
  const score = Math.round((cards.reduce((a, c) => a + c.score, 0) / cards.length) * 10) / 10, fix = 'End each answer with a question.';
  if (!warmup) demoSave(agent, { id, kind: 'sprint', label: `${said.filter(s => s.said).length} answered`, score, fix, secs });
  return { cards, score, fix };
}
export async function scoreMyRun(agent: string, id: string, parts: Part[], mode: RunMode, secs: number): Promise<Got<{ card: RunCard; unsaved?: string }>> {
  if (LIVE) return post('/api/training/ai', { action: 'score-run', agent, id, parts, mode, secs });
  await wait(1100);
  const card: RunCard = { score: 7, worked: 'You tied the no-cost benefit to their family.', fix: 'Ask one question in every part. Three parts went by without one.', line: 'Who in your family would this go to?', parts: parts.map((p, i) => ({ stage: p.stage, score: p.said ? 6 + (i % 4) : 0, note: p.said ? 'Clear. Add a question.' : 'Nothing said here.' })) };
  demoSave(agent, { id, kind: 'run', label: mode === 'one' ? parts[0].stage : mode === 'quick' ? 'Quick, all 12 parts' : 'Full presentation', score: card.score, fix: card.fix, secs, ...(mode === 'one' ? { part: true as const } : {}) });
  return { card };
}
