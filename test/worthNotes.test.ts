import { describe, it, expect } from 'vitest';
import { worthNotes } from '../src/quo/tagCall';

const agent = (t: string) => ({ userId: 'u1', content: t });
const them = (t: string) => ({ content: t });
describe('which transcripts get Claude call notes', () => {
  it('skips a voicemail the agent left (only the agent talking)', () => {
    expect(worthNotes([agent('Hi Pat, this is Sam with Globe Life calling about your union benefits, give me a call back at your convenience, thanks so much and have a good day.')], false)).toBe(false);
  });
  it('skips a quick hang-up', () => { expect(worthNotes([agent('Hi is this Pat?'), them('Not interested.')], false)).toBe(false); });
  it('reads a real conversation', () => {
    expect(worthNotes([agent('Hi Pat, this is Sam with Globe Life about the union benefits letter you got in the mail last week.'), them('Oh yeah I got that, my wife was asking about it, what is it exactly and does it cost anything?'), agent('Great question, it is a no-cost accidental death benefit plus a quick review.')], false)).toBe(true);
  });
  it('always reads a voicemail left for the agent', () => { expect(worthNotes([them('Hey this is Pat, call me back about Friday please.')], true)).toBe(true); });
});
