import { describe, expect, it } from 'vitest';
import { avgPace, paceByStage, paceOf, paceZone } from '../src/coach/pace';

const w = (n: number, q = false) => Array.from({ length: n }, (_, i) => `word${i}`).join(' ') + (q ? '?' : '.');
// made-up people only
const text = [
  'Notes from Gemini', 'Sam Testwell: summary line here.', 'Transcript',
  '00:00:00', `Pat Agent: ${w(150, true)}`, `Sam Testwell: ${w(10)}`,
  '00:01:00', `Pat Agent: ${w(170)}`,
  '00:02:00', `Sam Testwell: ${w(140, true)}`,
  '00:03:00', `Pat Agent: ${w(80, true)}`, `Sam Testwell: ${w(80)}`,
  '00:04:00', `Pat Agent: ${w(10)}`,
].join('\n');

describe('talking speed', () => {
  it('times the agent from stretches they mostly talk', () => {
    const p = paceOf(text, 'Pat Agent')!;
    expect(p.speaker).toBe('Pat Agent');
    expect(p.agentWpm).toBe(165);      // (160 + 170) words over 2 minutes
    expect(p.clientWpm).toBe(140);
    expect(p.overallWpm).toBe(158);    // 630 words / 4 min
    expect(p.questions).toBe(2);
    expect(p.clientQuestions).toBe(1);
    expect(p.longestRun).toBe(170);
    expect(p.segs.map(s => s.who)).toEqual(['agent', 'agent', 'client', 'both']);
  });
  it('falls back to the top talker when the name is not found', () => {
    expect(paceOf(text, 'Someone Else')!.speaker).toBe('Pat Agent');
  });
  it('needs time marks', () => { expect(paceOf('Pat Agent: hi there', 'Pat')).toBe(null); });
  it('zones and stages', () => {
    expect([paceZone(120), paceZone(150), paceZone(178), paceZone(200)]).toEqual(['slow', 'good', 'quick', 'fast']);
    const p = paceOf(text, 'Pat')!;
    expect(paceByStage(p, [{ stage: 'Opening', fromSec: 0, toSec: 60 }, { stage: 'Plans', fromSec: 60, toSec: 240 }]))
      .toEqual([{ stage: 'Opening', wpm: 160, minutes: 1 }, { stage: 'Plans', wpm: 170, minutes: 1 }]);
    expect(avgPace([p, null, { ...p, agentWpm: 145, agentMinutes: 2 }]).wpm).toBe(155);
  });
});

import { realQuestions } from '../src/coach/pace';
describe('questions', () => {
  it('skips check-ins and short ones', () => {
    expect(realQuestions('That covers it, right? How many kids do you have at home? Okay? What does your job look like day to day? Does that make sense?')).toBe(2);
  });
});
