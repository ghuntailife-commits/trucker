import { describe, expect, it } from 'vitest';
import { medsIn, medNotes } from '../src/arc/meds';
import { parseQuiz, parseConflicts, conflictId, faqRows, settledDoc } from '../src/arc/extras';
import type { PresTags } from '../src/meet/present';

describe('medication dictionary', () => {
  it('finds brand and generic names', () => {
    const m = medsIn('Client had a stroke, takes Plavix and metformin, uses an Advair inhaler');
    expect(m.map(x => x.generic)).toEqual(expect.arrayContaining(['clopidogrel', 'metformin', 'fluticasone/salmeterol']));
  });
  it('does not match inside other words', () => {
    expect(medsIn('the pianist is fine')).toEqual([]);
  });
  it('writes a line and search words', () => {
    const n = medNotes(medsIn('on Ozempic'));
    expect(n.lines).toContain('not insulin');
    expect(n.words).toContain('semaglutide');
  });
});

describe('quiz parse', () => {
  it('keeps good questions and drops bad ones', () => {
    const raw = 'Here: {"questions":[{"q":"A?","options":["a","b","c","d"],"answer":2,"why":"w","source":"S"},{"q":"B?","options":["a"],"answer":0},{"q":"C?","options":["a","b"],"answer":5}]}';
    const qs = parseQuiz(raw);
    expect(qs).toHaveLength(1);
    expect(qs[0].answer).toBe(2);
  });
  it('survives junk', () => { expect(parseQuiz('no json')).toEqual([]); });
});

describe('conflicts', () => {
  it('parses and ids are stable', () => {
    const raw = '{"conflicts":[{"claim":"Stroke window","sides":[{"source":"A","says":"2 years"},{"source":"B","says":"5 years"}]},{"claim":"x","sides":[{"source":"A","says":"1"}]}]}';
    const cs = parseConflicts(raw, 'stroke', 1);
    expect(cs).toHaveLength(1);
    expect(cs[0].id).toBe(conflictId('stroke', 'stroke  window!'));
    expect(settledDoc(cs[0], 'Use 5 years').text).toContain('Use 5 years');
  });
});

describe('faq rows', () => {
  it('takes what clients said with the answer and outcome', () => {
    const tags = { kind: 'presentation', presOutcome: 'Sold', exchanges: [{ objection: 'price', contactSaid: 'That is too much a month', agentSaid: 'Let us lower it', result: 'saved' }, { objection: 'x', contactSaid: 'ok', agentSaid: '', result: 'lost' }] } as unknown as PresTags;
    const r = faqRows([{ tags }]);
    expect(r).toHaveLength(1);
    expect(r[0].sold).toBe(true);
  });
});
