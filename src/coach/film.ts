// Game film (George, 2026-12-02): one presentation as a timeline of moments, like reviewing tape after a game. Claude
// marks the moments that matter (a great opener, a rushed slide, each objection, the close); each moment carries the
// exact words, a tip, and the time it happened, so the agent's Meet recording (when there is one) plays from there.
// Pure parts here; tested in test/coachFilm.test.ts.
import { PRES_STAGES, type PresStage } from '../meet/present';

export type MomentKind = 'strong' | 'look' | 'objection' | 'close' | 'referral';
export const MOMENT_KINDS: MomentKind[] = ['strong', 'look', 'objection', 'close', 'referral'];
export const KIND_LABEL: Record<MomentKind, string> = { strong: 'Strong', look: 'Worth a look', objection: 'Objection', close: 'Asked for the sale', referral: 'Referrals' };

export interface Moment {
  /** Seconds from the start of the meeting. */
  at: number;
  stage: PresStage | 'Other';
  kind: MomentKind;
  title: string;            // a short headline: "You rushed the 1% point"
  quote: string;            // the exact words, as said
  who?: string;             // who said the quote
  tip: string;              // what to keep doing, or what to try
  better?: string;          // for 'look' and 'objection': a line the agent could say instead
}
export interface FilmNote { by: string; at: number; text: string }
export interface Film {
  v: 1;
  madeAt: number;
  seconds: number;          // how long the meeting ran (the last time in the transcript)
  moments: Moment[];
  /** The Meet recording in the agent's Drive: f = file id, n = name; null = looked and found none (lookedAt says when). */
  rec?: { f: string; n: string } | null;
  lookedAt?: number;
  earlier?: { at: number; title: string; quote: string; notes: FilmNote[] }[];
  notes?: Record<number, FilmNote[]>;   // manager notes by moment index
}

const clock = /^\s*(\d{1,2}):(\d{2}):(\d{2})\s*$/;
/** The time marks in a Meet transcript ("00:04:13" on a line of its own), as character position + seconds. */
export function timeMarks(text: string): { pos: number; sec: number }[] {
  const out: { pos: number; sec: number }[] = [];
  let pos = 0;
  for (const line of text.split('\n')) {
    const m = clock.exec(line.replace(/\r$/, ''));
    if (m) out.push({ pos, sec: +m[1] * 3600 + +m[2] * 60 + +m[3] });
    pos += line.length + 1;
  }
  return out;
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
/** Where a quote was said, in characters of the text, or -1. Tries the whole quote, then its first 6 words. */
export function quotePos(text: string, quote: string): number {
  const low = text.toLowerCase();
  const exact = low.indexOf(quote.toLowerCase().trim());
  if (exact >= 0) return exact;
  // words matched loosely: build a map from the normalised text back to positions
  const words = norm(quote).split(' ').filter(Boolean);
  if (words.length < 2) return -1;
  const nt: string[] = []; const at: number[] = [];
  const re = /[a-z0-9]+/gi; let m: RegExpExecArray | null;
  while ((m = re.exec(text))) { nt.push(m[0].toLowerCase()); at.push(m.index); }
  for (const n of [words.length, Math.min(6, words.length), Math.min(4, words.length)]) {
    const w = words.slice(0, n);
    for (let i = 0; i + w.length <= nt.length; i++) if (w.every((x, j) => nt[i + j] === x)) return at[i];
  }
  return -1;
}

/** The time a quote was said: between the time marks around it, by how far along it sits. Falls back to `guess`. */
export function timeOfQuote(text: string, quote: string, guess: number, marks = timeMarks(text)): number {
  const p = quotePos(text, quote);
  if (p < 0 || !marks.length) return Math.max(0, Math.round(guess));
  let before = marks[0], after: { pos: number; sec: number } | undefined;
  for (const mk of marks) { if (mk.pos <= p) before = mk; else { after = mk; break; } }
  if (before.pos > p) return before.sec;
  if (!after) return before.sec + Math.round((p - before.pos) / 15);   // about 15 characters a second of speech
  return Math.round(before.sec + (after.sec - before.sec) * ((p - before.pos) / Math.max(1, after.pos - before.pos)));
}

export const toSec = (s: unknown): number => {
  const m = /^(?:(\d{1,2}):)?(\d{1,2}):(\d{2})$/.exec(String(s ?? '').trim());
  return m ? (+(m[1] ?? 0)) * 3600 + +m[2] * 60 + +m[3] : Number(s) || 0;
};
export const clockTxt = (sec: number) => { const s = Math.max(0, Math.round(sec)); const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, x = s % 60;
  return `${h ? `${h}:${String(m).padStart(2, '0')}` : m}:${String(x).padStart(2, '0')}`; };

export const FILM_PROMPT = `You review one recorded Globe Life presentation with an insurance agent, like a coach reviewing game film. The agent presented over Google Meet to a union or transport worker (trucker, UPS, USPS, rail).
Pick the 6 to 12 moments most worth the agent's time, in the order they happened. Coach the presentation, not the script: connection, listening, confidence, stories, pace around the price, handling objections, asking for the decision, referrals. Include what went well (kind strong) as well as what to work on (kind look). Every objection the client raised is a moment (kind objection), with how it was handled. The moment the agent asked for the sale is kind close; asking for referrals is kind referral.
For each moment:
- quote: the exact words from the transcript, copied character for character (12 to 40 words), so it can be found again. Use the transcript part, not the summary.
- time: the nearest time mark (like 00:14:02) above the quote in the transcript.
- stage: which part of the deck it was in: ${PRES_STAGES.join(', ')}, or Other.
- title: a short headline, speaking to the agent as "you" ("You rushed the 1% point", "Great question about his kids").
- tip: one or two plain sentences: why it matters and what to keep doing or try next time.
- better: for look and objection moments, one line the agent could say instead, in their own voice.
Always answer by calling the save_film tool exactly once.`;

export const FILM_TOOL = {
  name: 'save_film',
  description: 'Save the moments of this presentation.',
  input_schema: {
    type: 'object' as const,
    properties: {
      moments: { type: 'array', items: { type: 'object', properties: {
        time: { type: 'string', description: 'hh:mm:ss, the nearest time mark above the quote' },
        stage: { type: 'string', enum: [...PRES_STAGES, 'Other'] },
        kind: { type: 'string', enum: MOMENT_KINDS },
        title: { type: 'string' }, quote: { type: 'string' }, who: { type: 'string', description: 'Who said the quote: Agent, Client, or a name' },
        tip: { type: 'string' }, better: { type: 'string' } }, required: ['time', 'stage', 'kind', 'title', 'quote', 'tip'] } },
    },
    required: ['moments'],
  },
};

/** Claude's moments, checked and timed against the transcript. */
export function readFilm(x: unknown, text: string, now = Date.now()): Film | null {
  const raw = (x as { moments?: unknown[] } | null)?.moments;
  if (!Array.isArray(raw)) return null;
  const marks = timeMarks(text);
  const stages = new Set<string>(PRES_STAGES);
  const moments: Moment[] = raw.flatMap(r => {
    const o = (r ?? {}) as Record<string, unknown>;
    const quote = String(o.quote ?? '').trim(), title = String(o.title ?? '').trim();
    if (!quote || !title) return [];
    const kind = MOMENT_KINDS.includes(o.kind as MomentKind) ? o.kind as MomentKind : 'look';
    return [{ at: timeOfQuote(text, quote, toSec(o.time), marks), stage: (stages.has(String(o.stage)) ? o.stage : 'Other') as Moment['stage'], kind, title: title.slice(0, 140),
      quote: quote.slice(0, 500), who: o.who ? String(o.who).slice(0, 40) : undefined, tip: String(o.tip ?? '').slice(0, 600), better: o.better ? String(o.better).slice(0, 400) : undefined }];
  }).slice(0, 14).sort((a, b) => a.at - b.at);
  if (!moments.length) return null;
  const seconds = Math.max(marks.length ? marks[marks.length - 1].sec + 60 : 0, ...moments.map(m => m.at + 30));
  return { v: 1, madeAt: now, seconds, moments };
}

/** Which video in the agent's Drive is this presentation's recording: started within 45 minutes of it, and its name
 *  shares a word with the presentation's title when it has one. Best match first, or null. */
export function pickRecording(files: { id: string; name: string; createdTime?: string; mimeType?: string }[], at: number, title: string,
  startOf: (f: { id: string; name: string; createdTime?: string }) => number): { f: string; n: string } | null {
  const words = norm(title).split(' ').filter(w => w.length >= 3 && !['globe', 'life', 'presentation', 'meeting', 'with', 'and', 'the', 'call', 'transcript', 'notes', 'gemini'].includes(w));
  let best: { f: string; n: string; score: number } | null = null;
  for (const f of files) {
    if (f.mimeType && !f.mimeType.startsWith('video/')) continue;
    const d = Math.abs(startOf(f) - at);
    if (!(d <= 45 * 60_000)) continue;
    const name = norm(f.name);
    const hits = words.filter(w => name.includes(w)).length;
    if (words.length && !hits && d > 10 * 60_000) continue;
    const score = hits * 1000 - d / 60_000;
    if (!best || score > best.score) best = { f: f.id, n: f.name, score };
  }
  return best ? { f: best.f, n: best.n } : null;
}

/** Where each stage starts on the timeline (fraction 0-1), from the first moment in it. For the stage strip. */
export function stageSpans(film: Film): { stage: string; from: number; to: number }[] {
  const firsts: { stage: string; at: number }[] = [];
  for (const m of film.moments) if (m.stage !== 'Other' && !firsts.some(f => f.stage === m.stage)) firsts.push({ stage: m.stage, at: m.at });
  firsts.sort((a, b) => a.at - b.at);
  const len = Math.max(1, film.seconds);
  return firsts.map((f, i) => ({ stage: f.stage, from: i ? f.at / len : 0, to: i + 1 < firsts.length ? firsts[i + 1].at / len : 1 }));
}

// A fresh analysis can reorder or omit moments. Never attach a note by index alone.
export function carryFilmNotes(old: Film | null, fresh: Film): Film {
  if (!old) return fresh;
  const notes: Record<number, FilmNote[]> = {};
  const earlier = [...(old.earlier ?? [])];
  for (const [key, group] of Object.entries(old.notes ?? {})) {
    if (!group.length) continue;
    const m = old.moments[Number(key)];
    const matches = fresh.moments.map((x,i) => ({ x,i })).filter(({ x }) =>
      m?.quote?.trim() && x.quote === m.quote && x.at === m.at && x.who === m.who);
    if (matches.length === 1) {
      const i = matches[0].i;
      notes[i] = [...(notes[i] ?? []), ...group];
    } else earlier.push({ at: m?.at ?? 0, title: m?.title ?? 'Earlier note', quote: m?.quote ?? '', notes: group });
  }
  return { ...fresh, notes, earlier, rec: old.rec, lookedAt: old.lookedAt };
}
