// Talking speed (George, 2026-12-03): how fast the agent talks in a presentation, in words per minute, read from the
// Google Meet transcript. Meet only stamps the time every few minutes ("00:14:02" on a line of its own), so a
// stretch between two stamps where the agent says at least 80% of the words is timed as the agent talking; the
// client's pace comes from stretches where the client does. Also counts the agent's questions and the longest run of
// words without the client speaking. Pure; tested in test/coachPace.test.ts.
import { timeMarks } from './film';

/** Research benchmarks (Coaching > Library > What top sellers do has the sources). */
export const PACE = { low: 130, high: 170, fast: 185 } as const;
export type PaceZone = 'slow' | 'good' | 'quick' | 'fast';
export const paceZone = (wpm: number): PaceZone => (wpm < PACE.low ? 'slow' : wpm <= PACE.high ? 'good' : wpm <= PACE.fast ? 'quick' : 'fast');
export const ZONE_LABEL: Record<PaceZone, string> = { slow: 'Slow', good: 'In the sweet spot', quick: 'A bit quick', fast: 'Too fast' };
export const ZONE_TONE: Record<PaceZone, string> = { slow: 'amber', good: 'green', quick: 'amber', fast: 'red' };

export interface PaceSeg { from: number; to: number; wpm: number; who: 'agent' | 'client' | 'both' }
export interface Pace {
  v: 1;
  agentWpm: number | null;   // the agent's own pace (stretches they mostly talk)
  clientWpm: number | null;
  overallWpm: number | null; // all words over all timed minutes
  agentMinutes: number;      // how many minutes the agent's pace is based on
  questions: number;         // real questions in the agent's lines (not "right?" check-ins)
  clientQuestions: number;
  longestRun: number;        // most words the agent said in a row without the client speaking
  longestRunSec: number;     // ... as seconds at the agent's pace
  speaker: string;           // the name read as the agent
  segs: PaceSeg[];
}

const speakerLine = /^\s*([A-Z][\w.'’-]*(?:\s+[A-Z][\w.'’-]*){0,3})\s*:\s+(.+)$/;
const words = (s: string) => (s.match(/[A-Za-z0-9’']+/g) ?? []).length;
// "right?", "okay?", "does that make sense?" are check-ins, not questions: count questions of 4+ words that aren't
const TAG = /(?:right|okay|ok|correct|yeah|alright|all right|make sense|you know|fair enough|sound good|you see)\s*\?$/i;
export const realQuestions = (s: string) => s.split(/(?<=[?.!])\s+/).filter(x => x.trim().endsWith('?') && words(x) >= 4 && !TAG.test(x.trim())).length;

/** The talking speed in one transcript. agentName is the agent's name in Dispatch ("George Hunt"). */
export function paceOf(text: string, agentName: string): Pace | null {
  const marks = timeMarks(text);
  if (marks.length < 2) return null;
  const lines = text.split('\n');
  // character position of each line, to know which stretch it is in
  const starts: number[] = []; let p = 0;
  for (const l of lines) { starts.push(p); p += l.length + 1; }
  const first = marks[0].pos;
  type Said = { who: string; n: number; q: number; seg: number };
  const said: Said[] = [];
  let seg = -1, mi = 0;
  for (let i = 0; i < lines.length; i++) {
    if (starts[i] < first) continue;
    while (mi < marks.length && marks[mi].pos <= starts[i]) { seg = mi; mi++; }
    const m = speakerLine.exec(lines[i].replace(/\r$/, ''));
    if (!m) continue;
    said.push({ who: m[1].trim(), n: words(m[2]), q: realQuestions(m[2]), seg });
  }
  if (!said.length) return null;
  const totals = new Map<string, number>();
  for (const s of said) totals.set(s.who, (totals.get(s.who) ?? 0) + s.n);
  const firstName = agentName.trim().split(/\s+/)[0]?.toLowerCase() ?? '';
  const byName = [...totals.keys()].find(w => firstName && w.toLowerCase().split(/\s+/)[0] === firstName);
  const agent = byName ?? [...totals.entries()].sort((a, b) => b[1] - a[1])[0][0];

  const segs: PaceSeg[] = [];
  let aW = 0, aS = 0, cW = 0, cS = 0, allW = 0, allS = 0;
  for (let k = 0; k + 1 < marks.length; k++) {
    const sec = marks[k + 1].sec - marks[k].sec;
    if (sec < 20 || sec > 15 * 60) continue;
    const here = said.filter(s => s.seg === k);
    const tot = here.reduce((a, s) => a + s.n, 0);
    if (!tot) continue;
    const mine = here.filter(s => s.who === agent).reduce((a, s) => a + s.n, 0);
    const share = mine / tot;
    const wpm = Math.round(tot / (sec / 60));
    if (wpm > 320) continue;   // a mis-stamped stretch
    allW += tot; allS += sec;
    const who = share >= 0.8 ? 'agent' : share <= 0.2 ? 'client' : 'both';
    if (who === 'agent') { aW += tot; aS += sec; }
    if (who === 'client') { cW += tot; cS += sec; }
    segs.push({ from: marks[k].sec, to: marks[k + 1].sec, wpm, who });
  }
  const rate = (w: number, s: number, min = 60) => (s >= min ? Math.round(w / (s / 60)) : null);
  let run = 0, longest = 0;
  for (const s of said) { if (s.who === agent) { run += s.n; longest = Math.max(longest, run); } else if (s.n >= 3) run = 0; }
  const agentWpm = rate(aW, aS, 90);
  return {
    v: 1, agentWpm, clientWpm: rate(cW, cS), overallWpm: rate(allW, allS), agentMinutes: Math.round(aS / 60),
    questions: said.filter(s => s.who === agent).reduce((a, s) => a + s.q, 0),
    clientQuestions: said.filter(s => s.who !== agent).reduce((a, s) => a + s.q, 0),
    longestRun: longest, longestRunSec: Math.round(longest / ((agentWpm ?? 160) / 60)), speaker: agent, segs,
  };
}

/** The agent's pace in each part of the deck, from the game film's stage spans (seconds). */
export function paceByStage(pace: Pace, spans: { stage: string; fromSec: number; toSec: number }[]): { stage: string; wpm: number; minutes: number }[] {
  return spans.flatMap(sp => {
    let w = 0, s = 0;
    for (const g of pace.segs) {
      if (g.who !== 'agent') continue;
      const o = Math.min(g.to, sp.toSec) - Math.max(g.from, sp.fromSec);
      if (o <= 0) continue;
      w += g.wpm * (o / 60); s += o;
    }
    return s >= 60 ? [{ stage: sp.stage, wpm: Math.round(w / (s / 60)), minutes: Math.round(s / 60) }] : [];
  });
}

/** Weighted average of several presentations' agent pace (by minutes). */
export function avgPace(list: (Pace | null | undefined)[]): { wpm: number | null; n: number; questions: number | null } {
  let w = 0, m = 0, n = 0, q = 0;
  for (const p of list) { if (!p?.agentWpm || !p.agentMinutes) continue; w += p.agentWpm * p.agentMinutes; m += p.agentMinutes; n++; q += p.questions; }
  return { wpm: m ? Math.round(w / m) : null, n, questions: n ? Math.round(q / n) : null };
}

/** Stage spans in seconds, from the film's fractions. */
export const spanSecs = (spans: { stage: string; from: number; to: number }[], seconds: number) =>
  spans.map(s => ({ stage: s.stage, fromSec: s.from * seconds, toSec: s.to * seconds }));
