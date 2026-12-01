import { describe, expect, it } from 'vitest';
import { diagnoseQuo, NEEDED_EVENTS, WEBHOOK_URL, type QuoFacts } from '../src/quo/diagnose';

const good: QuoFacts = { apiKey: true, signingKey: true, numbers: ['+15555550101'], hooks: [{ url: WEBHOOK_URL, status: 'enabled', events: NEEDED_EVENTS }],
  dispatchNumbers: ['+15555550101'], lastEvent: null, badSignatureAt: null };
const bads = (f: QuoFacts) => diagnoseQuo(f, 1_000_000_000_000).filter(x => x.level === 'bad').map(x => x.text);

describe('why a Quo workspace is not reaching Dispatch', () => {
  it('finds nothing wrong with a good setup and asks for a test call', () => {
    const out = diagnoseQuo(good, 1_000_000_000_000);
    expect(out.filter(x => x.level === 'bad')).toEqual([]);
    expect(out.at(-1)!.text).toMatch(/Make one test call/);
  });
  it('names a missing key, a refused key and a number from another workspace', () => {
    expect(bads({ ...good, signingKey: false })[0]).toMatch(/signing secret is missing/);
    expect(bads({ ...good, numbers: null, numbersError: '401 Unauthorized' })[0]).toMatch(/refused the API key \(401/);
    expect(bads({ ...good, dispatchNumbers: ['+15555550199'] })[0]).toMatch(/\(555\) 555-0199, which is not a number in this Quo workspace/);
  });
  it('catches a wrong address, a missing www, a switched-off webhook and missing events', () => {
    expect(bads({ ...good, hooks: [] })).toEqual([]);   // hand-made webhooks are not listed by Quo's API
    expect(bads({ ...good, hooks: [{ url: 'https://www.dispatchdialer.com/api/quo', events: NEEDED_EVENTS }] })[0]).toMatch(/address is wrong/);
    expect(bads({ ...good, hooks: [{ url: 'https://dispatchdialer.com/api/quo/webhook', status: 'enabled', events: NEEDED_EVENTS }] })[0]).toMatch(/missing "www"/);
    expect(bads({ ...good, hooks: [{ url: WEBHOOK_URL, status: 'disabled', events: NEEDED_EVENTS }] })[0]).toMatch(/switched off/);
    expect(bads({ ...good, hooks: [{ url: WEBHOOK_URL, status: 'enabled', events: ['call.ringing'] }] })[0]).toMatch(/missing these events: call.completed/);
  });
  it('says when Quo is sending but the signing secret is wrong', () => {
    expect(bads({ ...good, badSignatureAt: 1_000_000_000_000 - 60_000, badSignatureFor: '+15555550101' })[0]).toMatch(/signing secret does not match \(the last one was for \(555\) 555-0101\)/);
    expect(bads({ ...good, badSignatureAt: 1_000_000_000_000 - 60_000, lastEvent: 5 })).toEqual([]);   // it has worked since
  });
});
