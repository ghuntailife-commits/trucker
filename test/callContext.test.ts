// Call card context (made-up contact).
import { describe, expect, it } from 'vitest';
import { callContext } from '../src/brief/callContext';
import { TAGS } from '../src/rules/tags';

const tz = 'America/New_York';
const D = (d: number, h: number) => Date.UTC(2026, 10, d, h + 5);   // Nov d, h:00 ET
const c = { id: 'x', first: 'Pat', last: 'Union', tag: TAGS.noshow, dials: 3, lastDialed: D(30, 15), callAt: null, noShowTries: 2, callbackTries: 0 } as never;
const ev = (at: number, kind: string, tag = '') => ({ at, contactId: 'x', kind, tag, list: '', first: '', last: '', phone: '', count: 1, dials: 0 });

describe('callContext', () => {
  it('no-show: the date and tries since', () => {
    const log = [ev(D(25, 14), 'Dial'), ev(D(25, 14), 'Tag', TAGS.scheduled), ev(D(27, 18), 'Tag', TAGS.noshow), ev(D(28, 10), 'Dial'), ev(D(30, 15), 'Dial')];
    const r = callContext(c, log as never, D(1, 0) + 30 * 86_400_000, tz);
    expect(r.head).toMatch(/^No-show Fri, 11\/27, 6:00 PM/);
    expect(r.facts).toContain('2 tries since the no-show');
    expect(r.facts.some(f => f.startsWith('Booked it Wed, 11/25'))).toBe(true);
    expect(r.tone).toBe('warn');
  });
});
