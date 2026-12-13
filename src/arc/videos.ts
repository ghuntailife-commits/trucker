// Training videos into Spotter (George, 2026-12-12): George pastes a Google Drive link to a workshop. Dispatch pulls
// the sound out of it (ffmpeg, on the server), Twilio Voice Intelligence writes the transcript, and Claude turns it into
// a source Spotter quotes from: the tips, rebuttals and word tracks, credited to the speaker and the workshop.
// Two sources are kept per video: the distilled notes ('u:<id>') and the full transcript with times ('u:<id>-t').

export const VIDEO_KEY = 'dispatch-arc-videos';
export type VideoStatus = 'queued' | 'audio' | 'transcribing' | 'writing' | 'done' | 'failed';
export interface ArcVideo {
  id: string; fileId: string; title: string; from: string; name?: string; bytes?: number;
  status: VideoStatus; at: number; by: string; transcript?: string; minutes?: number; error?: string; doneAt?: number;
  pieces?: number; piecesDone?: number; owner?: string;
}

/** The Drive file id from a link (…/file/d/<id>/view, ?id=<id>, open?id=) or a bare id. */
export function driveId(link: string): string | null {
  const s = link.trim();
  const m = s.match(/\/d\/([\w-]{20,})/) ?? s.match(/[?&]id=([\w-]{20,})/) ?? s.match(/^([\w-]{20,})$/);
  return m ? m[1] : null;
}

export const clock = (secs: number) => {
  const s = Math.max(0, Math.round(secs)), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}` : `${m}:${String(r).padStart(2, '0')}`;
};

/** Twilio's sentences as a readable transcript: a time mark about every minute, sentences joined into paragraphs. */
export function timedTranscript(sentences: { transcript: string; start_time?: number | string }[]): string {
  const ss = [...sentences].filter(s => s.transcript?.trim()).sort((a, b) => Number(a.start_time ?? 0) - Number(b.start_time ?? 0));
  const out: string[] = [];
  let para: string[] = [], markAt = -Infinity;
  for (const s of ss) {
    const t = Number(s.start_time ?? 0);
    if (t - markAt >= 60) { if (para.length) out.push(para.join(' ')); para = [`[${clock(t)}]`]; markAt = t; }
    para.push(s.transcript.trim());
  }
  if (para.length) out.push(para.join(' '));
  return out.join('\n\n');
}

export const TRAIN_SYSTEM = `You turn a recorded sales training workshop for American Income Life (AIL) agents into field notes another agent can use on a live presentation.
Keep the speaker's own words for anything an agent would say to a client (rebuttals, word tracks, closes, referral asks), quoted exactly as said, cleaned only of filler words. Keep company-specific details (products, riders, the presentation steps, POS, referrals, underwriting tips, numbers) exactly as given.
Write plain text in this order, using these section names on their own lines:
WHAT IT COVERS: two sentences.
KEY TIPS: bullets, one idea each, with the time mark like [12:40] where it was said.
WORD FOR WORD: each rebuttal, word track or close as a bullet: the situation, then the exact words in quotes, then the time mark.
OBJECTIONS: for each objection handled: the objection, what to say (quoted), the time mark.
NUMBERS AND RULES: any figures, rules or steps stated.
Leave out small talk, logistics and anything not useful on a presentation. Never invent anything the speaker did not say.`;

export function videoDocTitle(v: Pick<ArcVideo, 'title' | 'from'>, transcript = false) {
  return `${transcript ? 'Transcript: ' : 'Workshop: '}${v.title}${v.from ? ` (${v.from})` : ''}`;
}
