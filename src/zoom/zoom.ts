// Zoom presentations (George, 2026-12-07: some agents present on Zoom). An agent connects Zoom once (OAuth, like
// Google); Dispatch keeps the sign-in on the server and reads their cloud recordings' audio transcripts. Zoom only shares
// cloud recordings: the agent's plan needs cloud recording with "Create audio transcript" on. Server only.
import { createHmac } from 'node:crypto';
import type { adminDb } from '../live/server';

type Db = ReturnType<typeof adminDb>;
export const zoomKeys = () => ({ id: process.env.ZOOM_CLIENT_ID ?? '', secret: process.env.ZOOM_CLIENT_SECRET ?? '' });
export const zoomReady = () => { const k = zoomKeys(); return !!(k.id && k.secret); };
/** Must match the Redirect URL in the Zoom app exactly (www: dispatchdialer.com redirects there). */
export const ZOOM_REDIRECT = 'https://www.dispatchdialer.com/api/zoom/callback';
const TOKENS = 'dispatch-zoom-tokens';   // part = agent id; owner '_server' so only the server and George can read it

const secret = () => process.env.SUPABASE_SECRET_KEY ?? zoomKeys().secret;
const sign = (s: string) => createHmac('sha256', secret()).update(`zoom-state:${s}`).digest('hex').slice(0, 32);
/** The OAuth state carries the agent and an expiry, signed, so the callback knows whose Zoom it is. */
export const makeState = (agent: string, now = Date.now()) => { const s = `${agent}.${now + 15 * 60_000}`; return `${s}.${sign(s)}`; };
export function readState(state: string, now = Date.now()): string | null {
  const m = /^([a-z0-9_-]+)\.(\d+)\.([0-9a-f]{32})$/i.exec(state ?? '');
  if (!m || Number(m[2]) < now || sign(`${m[1]}.${m[2]}`) !== m[3]) return null;
  return m[1];
}
export const authorizeUrl = (state: string) => `https://zoom.us/oauth/authorize?${new URLSearchParams({ response_type: 'code', client_id: zoomKeys().id, redirect_uri: ZOOM_REDIRECT, state })}`;

async function tokenCall(body: Record<string, string>): Promise<{ access: string; refresh: string }> {
  const k = zoomKeys();
  const r = await fetch('https://zoom.us/oauth/token', { method: 'POST', headers: { Authorization: `Basic ${Buffer.from(`${k.id}:${k.secret}`).toString('base64')}`, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(body) });
  const j = await r.json().catch(() => ({})) as { access_token?: string; refresh_token?: string; reason?: string; error?: string };
  if (!r.ok || !j.access_token) throw new Error(/invalid_grant|invalid.*token/i.test(`${j.error} ${j.reason}`) ? 'RECONNECT' : `Zoom sign-in failed: ${j.reason ?? j.error ?? r.status}`);
  return { access: j.access_token, refresh: j.refresh_token ?? body.refresh_token };
}

export async function saveZoom(db: Db, agent: string, refresh: string, email: string | null) {
  await db.from('kv').upsert({ key: TOKENS, part: agent, owner: '_server', value: { refresh, email, at: Date.now() }, updated_at: new Date().toISOString() });
}
export async function zoomStatus(db: Db, agent: string): Promise<{ connected: boolean; email: string | null }> {
  const { data } = await db.from('kv').select('value').eq('key', TOKENS).eq('part', agent).maybeSingle();
  const v = data?.value as { refresh?: string; email?: string | null } | undefined;
  return { connected: !!v?.refresh, email: v?.email ?? null };
}
export const forgetZoom = (db: Db, agent: string) => db.from('kv').delete().eq('key', TOKENS).eq('part', agent);

/** First sign-in: the code from the callback. */
export async function zoomExchange(db: Db, agent: string, code: string) {
  const t = await tokenCall({ grant_type: 'authorization_code', code, redirect_uri: ZOOM_REDIRECT });
  const me = await fetch('https://api.zoom.us/v2/users/me', { headers: { Authorization: `Bearer ${t.access}` } }).then(r => (r.ok ? r.json() : null)).catch(() => null) as { email?: string } | null;
  await saveZoom(db, agent, t.refresh, me?.email ?? null);
}
/** A fresh access token. Zoom hands out a new refresh token every time, so it's saved right away. */
export async function zoomAccess(db: Db, agent: string): Promise<string | null> {
  const { data } = await db.from('kv').select('value').eq('key', TOKENS).eq('part', agent).maybeSingle();
  const v = data?.value as { refresh?: string; email?: string | null } | undefined;
  if (!v?.refresh) return null;
  const t = await tokenCall({ grant_type: 'refresh_token', refresh_token: v.refresh });
  await saveZoom(db, agent, t.refresh, v.email ?? null);
  return t.access;
}

export interface ZoomFile { id?: string; file_type?: string; recording_type?: string; download_url?: string; status?: string; file_extension?: string }
export interface ZoomMeeting { uuid: string; id: number; topic?: string; start_time?: string; duration?: number; recording_files?: ZoomFile[] }
export const transcriptFile = (m: ZoomMeeting) => (m.recording_files ?? []).find(f => (f.file_type === 'TRANSCRIPT' || f.recording_type === 'audio_transcript') && f.status !== 'processing' && f.download_url);
/** Dispatch's event id for a Zoom meeting (the uuid can hold / + =). */
export const zoomEventId = (m: ZoomMeeting) => `zoom-${m.uuid.replace(/[^A-Za-z0-9]/g, '')}`;

/** Cloud recordings that have a transcript, newest first. Zoom answers at most a month per call. */
export async function zoomRecordings(token: string, days: number, now = Date.now()): Promise<ZoomMeeting[]> {
  const out: ZoomMeeting[] = [];
  const iso = (t: number) => new Date(t).toISOString().slice(0, 10);
  for (let end = now; end > now - days * 86_400_000; end -= 30 * 86_400_000) {
    const from = Math.max(end - 30 * 86_400_000, now - days * 86_400_000);
    let next = '';
    do {
      const q = new URLSearchParams({ from: iso(from), to: iso(end), page_size: '300', ...(next ? { next_page_token: next } : {}) });
      const r = await fetch(`https://api.zoom.us/v2/users/me/recordings?${q}`, { headers: { Authorization: `Bearer ${token}` } });
      if (!r.ok) { const t = await r.text(); throw new Error(r.status === 401 || /scope/i.test(t) ? 'RECONNECT' : `Zoom said ${r.status}: ${t.slice(0, 160)}`); }
      const j = await r.json() as { meetings?: ZoomMeeting[]; next_page_token?: string };
      out.push(...(j.meetings ?? []));
      next = j.next_page_token ?? '';
    } while (next);
  }
  const seen = new Set<string>();
  return out.filter(m => transcriptFile(m) && !seen.has(m.uuid) && seen.add(m.uuid)).sort((a, b) => Date.parse(b.start_time ?? '') - Date.parse(a.start_time ?? ''));
}
export async function zoomDownload(token: string, f: ZoomFile): Promise<string> {
  const r = await fetch(f.download_url!, { headers: { Authorization: `Bearer ${token}` }, redirect: 'follow' });
  if (!r.ok) throw new Error(`Zoom wouldn't give the transcript (${r.status}).`);
  return r.text();
}

/** The appointment a Zoom meeting was for: the one starting closest to it, within 45 minutes. */
export function apptNear<T extends { at: number }>(start: number, appts: T[]): T | null {
  let best: T | null = null, gap = 45 * 60_000 + 1;
  for (const a of appts) { const g = Math.abs(a.at - start); if (g < gap) { gap = g; best = a; } }
  return best;
}
