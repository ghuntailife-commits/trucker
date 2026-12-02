import { describe, expect, it } from 'vitest';
import { clockTxt, pickRecording, quotePos, readFilm, stageSpans, timeMarks, timeOfQuote, toSec } from '../src/coach/film';
import { docStart } from '../src/meet/present';

const T = ['Notes by Gemini', 'Summary: made-up test call.', 'Transcript', '00:00:01', 'Agent: Hello Sam, can you hear me okay?', 'Sam: Yes I can.',
  '00:02:00', 'Agent: Grab a pen and paper for me please.', 'Sam: Got one.', 'Agent: Great, so here is the letter you got in the mail from the union.', '00:04:00', 'Sam: That is more than I was thinking honestly.'].join('\r\n');

describe('Game film', () => {
  it('reads the time marks', () => {
    expect(timeMarks(T).map(m => m.sec)).toEqual([1, 120, 240]);
  });
  it('finds quotes even with different punctuation', () => {
    expect(quotePos(T, 'grab a pen and paper for me please')).toBeGreaterThan(0);
    expect(quotePos(T, 'Great so here is the letter, you got in the mail')).toBeGreaterThan(0);
    expect(quotePos(T, 'never said this at all')).toBe(-1);
  });
  it('times a quote between the marks around it', () => {
    const t = timeOfQuote(T, 'here is the letter you got in the mail', 0);
    expect(t).toBeGreaterThan(120); expect(t).toBeLessThan(240);
    expect(timeOfQuote(T, 'not in it', 75)).toBe(75);
  });
  it('clock text both ways', () => {
    expect(toSec('00:14:02')).toBe(842); expect(toSec('14:02')).toBe(842);
    expect(clockTxt(842)).toBe('14:02'); expect(clockTxt(3725)).toBe('1:02:05');
  });
  it('reads Claude’s moments, sorted and timed', () => {
    const f = readFilm({ moments: [
      { time: '00:04:00', stage: 'Benefit plans', kind: 'objection', title: 'Price', quote: 'That is more than I was thinking', tip: 'Ask what number' },
      { time: '00:02:00', stage: 'Opening', kind: 'strong', title: 'Notes', quote: 'Grab a pen and paper for me', tip: 'Good' },
      { time: '1', stage: 'Nope', kind: 'weird', title: 'x', quote: 'y', tip: '' }, { title: '', quote: '' }] }, T, 5)!;
    expect(f.moments.map(m => m.title)).toEqual(['x', 'Notes', 'Price']);
    expect(f.moments[0]).toMatchObject({ stage: 'Other', kind: 'look' });
    expect(f.moments[2].at).toBeGreaterThanOrEqual(240); expect(f.moments[2].at).toBeLessThan(246);
    expect(f.seconds).toBeGreaterThanOrEqual(270);
    expect(stageSpans(f).map(s => s.stage)).toEqual(['Opening', 'Benefit plans']);
  });
  it('picks the recording by time and name', () => {
    const at = Date.UTC(2026, 11, 2, 20, 14);   // 3:14 PM Eastern
    const files = [
      { id: 'a', name: 'Team huddle (2026-12-02 15:10 GMT-5)', mimeType: 'video/mp4' },
      { id: 'b', name: 'Sam Testwell (2026-12-02 15:16 GMT-5)', mimeType: 'video/mp4' },
      { id: 'c', name: 'Sam Testwell (2026-12-01 15:16 GMT-5)', mimeType: 'video/mp4' },
      { id: 'd', name: 'Sam Testwell notes', mimeType: 'application/vnd.google-apps.document' }];
    expect(pickRecording(files, at, 'Presentation: Sam Testwell', docStart)?.f).toBe('b');
    expect(pickRecording(files.slice(0, 1), at, 'Presentation: Sam Testwell', docStart)?.f).toBe('a');   // 4 minutes off, no name: still taken
    expect(pickRecording([files[2]], at, 'Sam Testwell', docStart)).toBeNull();
  });
});
