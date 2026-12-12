// Server side of training videos into Spotter (see src/arc/videos.ts).
import { spawn } from 'node:child_process';
import { readFile, unlink } from 'node:fs/promises';
import { adminDb } from '../live/server';
import { googleToken } from '../coach/filmServer';
import { intelService, readTranscript } from '../twilio/intel';
import { twilioApi } from '../twilio/server';
import { aiClient } from '../ai/spend';
import { ARC_KEY } from './kb';
import { TRAIN_SYSTEM, VIDEO_KEY, timedTranscript, videoDocTitle, type ArcVideo } from './videos';

type Db = ReturnType<typeof adminDb>;
const BUCKET = 'arc-media';
const INTEL = 'https://intelligence.twilio.com/v2';

export async function saveVideo(db: Db, v: ArcVideo) {
  const { error } = await db.from('kv').upsert({ key: VIDEO_KEY, part: v.id, owner: 'shared', value: v, updated_at: new Date().toISOString() }, { onConflict: 'key,part' });
  if (error) throw new Error(error.message);
}
export async function loadVideo(db: Db, id: string): Promise<ArcVideo | null> {
  const { data } = await db.from('kv').select('value').eq('key', VIDEO_KEY).eq('part', id).maybeSingle();
  return (data?.value as ArcVideo | undefined) ?? null;
}
export async function listVideos(db: Db): Promise<ArcVideo[]> {
  const { data } = await db.from('kv').select('value').eq('key', VIDEO_KEY).limit(500);
  return (data ?? []).map(r => r.value as ArcVideo).sort((a, b) => b.at - a.at);
}
async function bumpArc(db: Db) {
  const { data } = await db.from('kv').select('value').eq('key', ARC_KEY).eq('part', 'meta').maybeSingle();
  await db.from('kv').upsert({ key: ARC_KEY, part: 'meta', owner: 'shared', value: { count: 0, ...(data?.value as object | undefined), updatedAt: Date.now() }, updated_at: new Date().toISOString() }, { onConflict: 'key,part' });
}

function ffmpegPath(): string {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const p = require('ffmpeg-static') as string | null;
  if (!p) throw new Error('The audio tool is missing on the server.');
  return p;
}

/** Pulls the sound out of a Drive video as a small mono MP3 (about 11 MB an hour), reading the file straight from Drive. */
function extractAudio(fileId: string, token: string, out: string): Promise<void> {
  return new Promise((ok, bad) => {
    const url = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media&supportsAllDrives=true`;
    const p = spawn(ffmpegPath(), ['-hide_banner', '-loglevel', 'error', '-headers', `Authorization: Bearer ${token}\r\n`, '-i', url,
      '-vn', '-ac', '1', '-ar', '16000', '-b:a', '24k', '-f', 'mp3', '-y', out], { stdio: ['ignore', 'ignore', 'pipe'] });
    let err = '';
    p.stderr.on('data', d => { err = (err + String(d)).slice(-600); });
    p.on('error', bad);
    p.on('close', code => (code === 0 ? ok() : bad(new Error(`Could not read the video's sound (${code}): ${err.replace(/Bearer \S+/g, '').trim().slice(0, 300)}`))));
  });
}

/** Step 1 and 2: audio out of the video, then ask Twilio for the transcript. Runs after the POST answers. */
export async function startVideo(base: string, id: string, owner: string) {
  const db = adminDb();
  const v = await loadVideo(db, id);
  if (!v) return;
  const fail = (e: unknown) => saveVideo(db, { ...v, status: 'failed', error: (e as Error).message.slice(0, 400) });
  try {
    const token = await googleToken(db, owner);
    if (!token) throw new Error('Google is not connected for your account. Connect it on Appointments, then try again.');
    const meta = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(v.fileId)}?fields=name,size,mimeType&supportsAllDrives=true`,
      { headers: { Authorization: `Bearer ${token}` } }).then(r => r.json() as Promise<{ name?: string; size?: string; mimeType?: string; error?: { message?: string } }>);
    if (meta.error || !meta.name) throw new Error(`Drive would not open that file: ${meta.error?.message ?? 'not found'}. It must be shared with your Google account.`);
    if (!/^(video|audio)\//.test(meta.mimeType ?? '')) throw new Error(`That file is not a video or audio file (${meta.mimeType}).`);
    await saveVideo(db, { ...v, status: 'audio', name: meta.name, bytes: Number(meta.size ?? 0), error: undefined });
    const out = `/tmp/arc-${id}.mp3`;
    await extractAudio(v.fileId, token, out);
    const audio = await readFile(out); await unlink(out).catch(() => {});
    await db.storage.createBucket(BUCKET, { public: false }).catch(() => {});
    const path = `${id}.mp3`;
    const up = await db.storage.from(BUCKET).upload(path, audio, { contentType: 'audio/mpeg', upsert: true });
    if (up.error) throw new Error(`Could not store the sound: ${up.error.message}`);
    const signed = await db.storage.from(BUCKET).createSignedUrl(path, 24 * 3600);
    if (signed.error || !signed.data?.signedUrl) throw new Error(`Could not share the sound with Twilio: ${signed.error?.message ?? ''}`);
    const service = await intelService(base);
    const t = await twilioApi<{ sid: string }>(`${INTEL}/Transcripts`, { form: { ServiceSid: service,
      Channel: JSON.stringify({ media_properties: { media_url: signed.data.signedUrl }, participants: [{ channel_participant: 1, role: 'Agent', user_id: 'trainer' }] }),
      CustomerKey: `train|${id}` } });
    await saveVideo(db, { ...v, status: 'transcribing', name: meta.name, bytes: Number(meta.size ?? 0), transcript: t.sid, error: undefined });
  } catch (e) { console.error('arc video:', id, (e as Error).message); await fail(e); }
}

/** Step 3: Twilio says the transcript is ready. Claude writes the notes; both go into Spotter's sources. */
export async function finishVideo(sid: string, id: string) {
  const db = adminDb();
  const v = await loadVideo(db, id);
  if (!v || v.status === 'done') return;
  try {
    const t = await readTranscript(sid, 40);
    if (t.status && t.status !== 'completed') { if (/fail|error/i.test(t.status)) throw new Error(`Twilio could not transcribe it (${t.status}).`); return; }
    const text = timedTranscript(t.sentences);
    if (text.length < 200) throw new Error('The transcript came back almost empty. Is there speech in the video?');
    const last = t.sentences.reduce((m, s) => Math.max(m, Number(s.start_time ?? 0)), 0);
    await saveVideo(db, { ...v, status: 'writing', minutes: Math.round(last / 60) });
    const ai = aiClient('ARC', v.by);
    const msg = await ai.messages.stream({ model: 'claude-sonnet-5-5', max_tokens: 8000, output_config: { effort: 'medium' }, system: TRAIN_SYSTEM,
      messages: [{ role: 'user', content: `Workshop: ${v.title}${v.from ? `, given by ${v.from}` : ''}.\n\nTranscript:\n${text.slice(0, 400_000)}` }] }).finalMessage();
    const notes = msg.content.filter(b => b.type === 'text').map(b => (b as { text: string }).text).join('\n').trim();
    const now = Date.now();
    const rows = [
      { key: ARC_KEY, part: `u:${id}`, owner: 'shared', value: { id, title: videoDocTitle(v), from: v.from, text: notes, at: now, by: v.by, video: v.fileId }, updated_at: new Date().toISOString() },
      { key: ARC_KEY, part: `u:${id}-t`, owner: 'shared', value: { id: `${id}-t`, title: videoDocTitle(v, true), from: v.from, text, at: now, by: v.by, video: v.fileId }, updated_at: new Date().toISOString() },
    ];
    const { error } = await db.from('kv').upsert(rows, { onConflict: 'key,part' });
    if (error) throw new Error(error.message);
    await bumpArc(db);
    await db.storage.from(BUCKET).remove([`${id}.mp3`]).catch(() => {});
    await saveVideo(db, { ...v, status: 'done', minutes: Math.round(last / 60), doneAt: now, error: undefined });
  } catch (e) { console.error('arc video finish:', id, (e as Error).message); await saveVideo(db, { ...v, status: 'failed', error: (e as Error).message.slice(0, 400) }); }
}
