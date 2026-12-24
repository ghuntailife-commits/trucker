// The Coaching tab's side of the database, live only. The database itself limits an agent to their own calls (admin: all).
import { db } from './supabase';
import type { CallTags, CoachCall } from '../quo/coach';
import type { Playbook } from '../quo/playbook';
import { saveState } from '../app-store/store';
import { PRES_TYPE, type PresRow, type PresTags } from '../meet/present';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;

/** Keep RLS on every page. Freeze the window and fail closed on a partial read. */
export async function loadCoachCalls(agent: string | null, since: number, signal?: AbortSignal): Promise<CoachCall[]> {
  const end = new Date().toISOString();
  const rows: CoachCall[] = [];
  let tagged = true, total = Infinity;
  while (rows.length < total) {
    const fields = 'id,agent_id,call_id,at,phone,ai_note';
    let q = db().from('quo_events').select(fields + (tagged ? ',outcome:ai_tags->>outcome,objections:ai_tags->objections,went:ai_tags->>wentWell,tip:ai_tags->>tryNext' : ''),
      rows.length ? {} : { count: 'exact' }).eq('type', 'call.transcript.completed')
      .gte('at', new Date(since).toISOString()).lte('at', end).lte('created_at', end)
      .order('at', { ascending: false }).order('id', { ascending: false });
    if (agent) q = q.eq('agent_id', agent);
    if (signal) q = q.abortSignal(signal);
    const { data, count, error } = await q.range(rows.length, rows.length + 999);
    if (error && !rows.length && tagged && /ai_tags/.test(error.message)) { tagged = false; continue; }
    if (error) throw new Error(error.message);
    if (!rows.length) total = count ?? Infinity;
    if (!data?.length && rows.length < total) throw new Error('Incomplete call report. Refresh to try again.');
    for (const r of (data ?? []) as Any[]) rows.push({ id: r.id, agentId: r.agent_id ?? '', callId: r.call_id,
      at: Date.parse(r.at), phone: r.phone ?? '', note: r.ai_note ?? '', tags: !r.outcome ? null :
        { outcome: r.outcome, objections: r.objections ?? [], wentWell: r.went ?? '', tryNext: r.tip ?? '' } });
  }
  if (rows.length !== total || new Set(rows.map(r => r.id)).size !== total) throw new Error('Calls changed during loading. Refresh to try again.');
  return rows;
}

/** Resolve recordings only for visible rows. */
export async function recordingsFor(rows: CoachCall[]) {
  const ids = rows.map(r => r.callId).filter((id): id is string => !!id);
  const rec = new Map<string, string>();
  for (let i = 0; i < ids.length; i += 100) {
    const { data: rs } = await db().from('quo_events').select('call_id,payload').eq('type', 'call.recording.completed').in('call_id', ids.slice(i, i + 100));
    for (const r of (rs ?? []) as Any[]) {
      const o = r.payload?.data?.resource ?? r.payload?.data?.object ?? {};
      const url = [...(o.recordings ?? []), ...(o.media ?? [])].map((m: Any) => m?.url).find(Boolean) ?? o.recordingUrl;
      if (url) rec.set(r.call_id, url);
    }
  }
  return rec;
}

/** Google Meet presentations Claude has read (George, 2026-11-27), for one agent or (admin) everyone. */
export async function loadPresentations(agent: string | null, since: number): Promise<(PresRow & { agentId: string })[]> {
  let q = db().from('quo_events').select('id,agent_id,at,phone,ai_note,ai_tags,payload').eq('type', PRES_TYPE)
    .gte('at', new Date(since).toISOString()).order('at', { ascending: false }).limit(500);
  if (agent) q = q.eq('agent_id', agent);
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  // one Meet file read twice for two calendar events (George, 2026-12-02: Cameron Lewis) shows once
  const seenDoc = new Set<string>();
  return ((data ?? []) as Any[]).filter(r => r.ai_tags).filter(r => { const d = r.payload?.doc; if (!d) return true; if (seenDoc.has(d)) return false; seenDoc.add(d); return true; })
    .map(r => ({ id: r.id, agentId: r.agent_id ?? '', at: Date.parse(r.at), phone: r.phone ?? '',
    title: r.payload?.title ?? '', note: r.ai_note ?? '', tags: r.ai_tags as PresTags, doc: r.payload?.doc || undefined }));
}

export interface WeeklyNote { at: number; text: string; calls: number }

export async function loadWeekly(agent: string): Promise<WeeklyNote | null> {
  const { data } = await db().from('kv').select('value').eq('key', `dispatch-coach-${agent}`).eq('part', 'all').maybeSingle();
  return (data?.value as WeeklyNote) ?? null;
}

/** Asks the server to write this week's note ("week") or tag older calls ("tag"). Returns an error message, or the result. */
export async function askCoach(agent: string, action: 'week' | 'tag'): Promise<{ error?: string; text?: string; at?: number; calls?: number; tagged?: number }> {
  const { data } = await db().auth.getSession();
  const token = data.session?.access_token;
  if (!token) return { error: 'Your sign-in ran out. Sign out and back in, then try again.' };
  try {
    const r = await fetch('/api/coach', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ agent, action }) });
    const j = await r.json().catch(() => ({}));
    return r.ok ? j : { error: j.error ?? `Could not reach coaching (${r.status})` };
  } catch (e) { return { error: (e as Error).message }; }
}

/** Re-reads older calls for "What we know" in the call brief, a few at a time. */
export async function profileBackfill(agent: string): Promise<{ error?: string; found?: { phone: string; at: number; facts: unknown; note?: string }[]; more?: boolean }> {
  const { data } = await db().auth.getSession();
  const token = data.session?.access_token;
  if (!token) return { error: 'signed out' };
  try {
    const r = await fetch('/api/coach', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ agent, action: 'profile' }) });
    const j = await r.json().catch(() => ({}));
    return r.ok ? j : { error: j.error ?? `status ${r.status}` };
  } catch (e) { return { error: (e as Error).message }; }
}

// ---------- team Playbook (everyone reads; George teaches and can run the learning by hand) ----------
export interface TeachItem { id: string; title: string; text: string; at: number }

export async function loadPlaybook(): Promise<Playbook | null> {
  const { data } = await db().from('kv').select('value').eq('key', 'dispatch-team-playbook').eq('part', 'all').maybeSingle();
  return (data?.value as Playbook) ?? null;
}
export async function loadTeach(): Promise<TeachItem[]> {
  const { data } = await db().from('kv').select('value').eq('key', 'dispatch-team-teach').eq('part', 'all').maybeSingle();
  return ((data?.value as { items?: TeachItem[] } | null)?.items) ?? [];
}
export const saveTeach = (items: TeachItem[]) => saveState('dispatch-team-teach', { items });

async function post(path: string, body: unknown): Promise<Record<string, unknown> & { error?: string }> {
  const { data } = await db().auth.getSession();
  const token = data.session?.access_token;
  if (!token) return { error: 'Your sign-in ran out. Sign out and back in, then try again.' };
  try {
    const r = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    return r.ok ? j : { error: j.error ?? `Could not reach the coach (${r.status})` };
  } catch (e) { return { error: (e as Error).message }; }
}
export const learnNow = () => post('/api/coach/learn', {}) as Promise<{ error?: string; studied?: number; retagged?: number; more?: boolean; message?: string }>;
export const askTheCoach = (agent: string, question: string, history: { q: string; a: string }[]) =>
  post('/api/coach', { agent, action: 'ask', question, history }) as Promise<{ error?: string; text?: string }>;
/** Search the full text of call and presentation transcripts (George, 2026-12-02). agent 'all' = everyone (admin). */
export interface AskResult {
  error?: string; noContact?: boolean; noSources?: boolean;
  choices?: { id: string; agentId: string; name: string; where: string; phone: string; tag: string }[];
  contact?: { id: string; agentId: string; name: string; phone: string };
  counts?: { pres: number; calls: number };
  answer?: import('../coach/ask').AskAnswer;
  sources?: { n: number; kind: 'pres' | 'call' | 'notes'; at: number; label: string; doc?: string }[];
}
/** Ask your calls: a plain question about a contact, answered from their transcripts (George, 2026-12-02). */
export const askCalls = (agent: string, q: string, contactId?: string, from?: 'spotter') => post('/api/coach/ask', { agent, q, contactId, from }) as Promise<AskResult>;
/** Game film for one presentation: the moments, and a link that plays the Meet recording when there is one. */
export const loadFilm = (agent: string, id: string, action: 'load' | 'redo' | 'note' = 'load', i?: number, text?: string, madeAt?: number) =>
  post('/api/coach/film', { agent, id, action, i, text, madeAt }) as Promise<{ error?: string; film?: import('../coach/film').Film; video?: string | null; pace?: PaceRow['pace'] | null }>;
/** Talking speed per presentation (George, 2026-12-03). agent 'all' = everyone (admin). */
export interface PaceRow { id: string; agentId: string; at: number; pace: import('../coach/pace').Pace & { stages?: { stage: string; wpm: number; minutes: number }[] } }
export const loadPace = (agent: string, days: number) => post('/api/coach/pace', { agent, days }) as Promise<{ error?: string; rows?: PaceRow[]; missing?: number }>;
/** Practice with a client: the client's next line, or the debrief (George, 2026-12-02). */
export const practice = (agent: string, scenario: string, name: string, turns: { who: 'agent' | 'client'; text: string }[], debrief = false) =>
  post('/api/coach/practice', { agent, scenario, name, turns, debrief }) as Promise<{ error?: string; reply?: string; debrief?: string }>;
export const searchTranscripts = (agent: string, q: string, days: number) =>
  post('/api/coach/search', { agent, q, days }) as Promise<{ error?: string; hits?: import('../coach/search').TranscriptHit[]; more?: boolean; total?: number; missing?: number }>;

// ---------- the growing knowledge base (George, 2026-12-04; src/coach/knowledge.ts) ----------
export async function loadKnowledge(): Promise<import('../coach/knowledge').Knowledge | null> {
  const { data } = await db().from('kv').select('value').eq('key', 'dispatch-team-knowledge').eq('part', 'all').maybeSingle();
  return (data?.value as import('../coach/knowledge').Knowledge) ?? null;
}
/** George hides or brings back a card. Re-reads first so a weekly run that just finished isn't undone. */
export async function hideKnowledge(id: string, hide: boolean) {
  const { emptyKnowledge, setHidden } = await import('../coach/knowledge');
  const k = { ...emptyKnowledge(), ...(await loadKnowledge()) };
  const next = setHidden(k, id, hide);
  await saveState('dispatch-team-knowledge', next);
  return next;
}
export const learnKnowledgeNow = () => post('/api/coach/knowledge', {}) as Promise<{ error?: string; presentations?: number; cards?: number; message?: string }>;
