import { describe, expect, it } from 'vitest';
import { callGate, type Answer } from '../src/optout/gate';

/** A check that is answered by hand, like a slow connection. */
function setup() {
  const waiting: { num: string; answer: (a: Answer) => void; fail: () => void }[] = [], log: string[] = [], shown: (string | null)[] = [];
  const gate = callGate(num => new Promise((ok, no) => waiting.push({ num, answer: ok, fail: () => no(new Error('offline')) })), n => shown.push(n));
  const ask = (num: string, wanted = () => true) => gate.ask({ num, wanted, place: () => log.push(`dial ${num}`), refused: why => log.push(`${why} ${num}`) });
  return { gate, ask, waiting, log, shown };
}

describe('a call waits for the Do Not Call check', () => {
  it('is placed only on a clear yes', async () => {
    for (const [a, want] of [['ok', 'dial 1'], ['blocked', 'blocked 1'], ['unknown', 'unknown 1']] as const) {
      const s = setup(), p = s.ask('1'); expect(s.log).toEqual([]); s.waiting[0].answer(a); await p;
      expect([s.log, s.shown]).toEqual([[want], ['1', null]]);
    }
  });
  it('a lost connection refuses it, and nothing dials it later without the agent', async () => {
    const s = setup(), p = s.ask('1'); s.waiting[0].fail(); await p;
    await new Promise(r => setTimeout(r, 30));
    expect([s.log, s.waiting.length]).toEqual([['unknown 1'], 1]);
    const again = s.ask('1'); s.waiting[1].answer('ok'); await again;   // the agent pressed Try again
    expect(s.log).toEqual(['unknown 1', 'dial 1']);
  });
  it('a second press while checking does not call twice', async () => {
    const s = setup(), p = s.ask('1'); await s.ask('1'); s.waiting[0].answer('ok'); await p;
    expect([s.log, s.waiting.length]).toEqual([['dial 1'], 1]);
  });
  it('a newer call, a result or auto-dial turned off drops the older one', async () => {
    const s = setup(), a = s.ask('1'), b = s.ask('2'); s.waiting[1].answer('ok'); s.waiting[0].answer('ok'); await Promise.all([a, b]);
    expect(s.log).toEqual(['dial 2']);
    const c = s.ask('3'); s.gate.cancel(); s.waiting[2].answer('ok'); await c;
    const d = s.ask('4', () => false); s.waiting[3].answer('ok'); await d;
    expect(s.log).toEqual(['dial 2']);
  });
});
