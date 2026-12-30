// Codex S1 and S2 on #86, end to end: the real webhooks, then the real send from the contact's own number on each carrier.
// Fictional numbers, a stand-in database and carriers. Nothing is sent. The STOP rules themselves: test/textConsent.test.ts.
import { beforeEach, describe, expect, it, vi } from 'vitest';

const TW = ['+13295550100', '+18045550101'], TX = ['+18045550200', '+19195550201'], THEM = '+18045550999';
const h = vi.hoisted(() => ({ db: null as unknown, out: 'twilio', log: null as null | { created: string; dispatched: string }, asking: null as null | ((carrier: string) => unknown), lists: { twilio: [], telnyx: [] } as Record<string, object[] | null> }));
vi.mock('../src/live/server', () => ({ adminDb: () => h.db,
  teamSettings: async () => ({ textCarrier: h.out, twilioNumbers: '+13295550100, +18045550101', agents: [{ id: 'ann', twilio: true, twilioText: true, twilioMms: true, active: true }] }) }));
vi.mock('../src/twilio/twilio', async o => ({ ...(await o<object>()), validTwilio: () => true, twilioEnv: () => ({ accountSid: 'AC1', apiKey: 'k', apiSecret: 's', authToken: 't' }) }));
vi.mock('../src/telnyx/server', async o => ({ ...(await o<object>()), validTelnyx: async () => true }));
import { fakeDb, store } from './fakeKv';
import { sendText } from '../src/twilio/sendText';
import { POST as twilioIn } from '../app/api/twilio/sms-in/route';
import { POST as telnyxIn } from '../app/api/telnyx/events/route';

let st = store(), out: string[] = [], n = 0;
const at = (m: number, s = 0) => new Date(Date.UTC(2026, 11, 20, 12, m, s)).toISOString();
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(at(0)) }); for (const k of ['TELNYX_API_KEY', 'TELNYX_PUBLIC_KEY']) vi.stubEnv(k, 'k');
  st = store(); h.db = fakeDb(st); out = []; h.lists = { twilio: [], telnyx: [] }; h.asking = null;
  st.kv.push({ key: 'dispatch-library-dnc', part: 'built', value: {} }, { key: 'dispatch-telnyx', part: 'setup', value: { numbers: TX, msgProfileId: 'mp' } });
  // called before from numbers that aren't the ones a new contact with this area code would get
  st.events.push({ id: 'c1', type: 'call.dialed', phone: THEM, at: at(-9), payload: { source: 'twilio', from: TW[0] } }, { id: 'c2', type: 'call.dialed', phone: THEM, at: at(-8), payload: { source: 'twilio', carrier: 'telnyx', from: TX[1] } });
  vi.stubGlobal('fetch', async (u: string, i?: { method?: string; body?: string }) => {
    if (i?.method === 'POST' && u.endsWith('/Messages.json')) { out.push(`twilio ${new URLSearchParams(i.body).get('From')}`); return Response.json({ sid: `SM${n}` }); }
    if (u.endsWith('/v2/messages')) { out.push(`telnyx ${JSON.parse(i!.body!).from}`); return Response.json({ data: { id: `tx${n}` } }); }
    // the carriers' own records, asked before every text: null = can't be read
    const list = u.includes('/messaging_optouts') ? h.lists.telnyx : u.includes('/Messages.json?From=') ? h.lists.twilio : undefined;
    if (list !== undefined) await h.asking?.(u.includes('/messaging_optouts') ? 'telnyx' : 'twilio');
    if (list !== undefined) return list ? Response.json({ data: list, messages: list, meta: { total_pages: 1 } }) : Response.json({ message: 'busy' }, { status: 500 });
    if (/\/Messages\/.+\.json$/.test(u)) return h.log ? Response.json({ date_created: new Date(h.log.created).toUTCString(), date_sent: new Date(h.log.dispatched).toUTCString() }) : Response.json({ message: 'busy' }, { status: 500 });
    if (u.includes('/10dlc/')) return Response.json({ phoneNumber: decodeURIComponent(u.split('/').pop()!), assignmentStatus: 'ASSIGNED' });
    if (u.includes('/PhoneNumbers')) return Response.json({ phone_numbers: TW.map(phone_number => ({ phone_number })) });
    return Response.json({ services: [{ sid: 'MG1', friendly_name: 'Dispatch', inbound_request_url: 'https://x/api/twilio/sms-in' }] });
  });
});
/** One delivery of a text with a photo to the real webhook: written at one time, arriving at another. Twilio's log gives when
 *  it was created and when Twilio called us (its date_sent), or can't be reached. */
const arrive = async (on: string, id: string, text: string, sent: string, arrives = sent, log = true) => {
  vi.setSystemTime(new Date(arrives)); h.log = log ? { created: sent, dispatched: arrives } : null;
  const r = on === 'telnyx'
    ? await telnyxIn(new Request('https://x/api/telnyx/events', { method: 'POST', body: JSON.stringify({ data: { event_type: 'message.received', occurred_at: sent, payload: { id, text, from: { phone_number: THEM }, to: [{ phone_number: TX[1] }], media: [{ url: 'https://x/1' }] } } }) }))
    : await twilioIn(new Request('https://x/api/twilio/sms-in', { method: 'POST', body: new URLSearchParams({ MessageSid: id, From: THEM, To: TW[0], Body: text, NumMedia: '1', MediaUrl0: 'https://x/1' }).toString() }));
  return r.status;
};
const PIC = 'data:image/png;base64,iVBORw0KGgo=';
const asked = (over: string) => (over === 'twilio' ? TW[0] : TX[1]);
const kinds = (over: string) => [{ via: 'reminder' }, {}, { via: 'claude' }, { media: PIC }, { via: 'claude', fromWanted: asked(over) }];
const sendAll = async (over: string) => { h.out = over; const all = []; for (const k of kinds(over)) all.push(await sendText({ agentId: 'ann', base: 'https://x', to: THEM, content: `Hi ${++n}`, key: `k${n}`, ...k })); return all; };
const own = (over: string) => `${over} ${asked(over)}`;

describe.each([['twilio', 'telnyx'], ['telnyx', 'twilio'], ['twilio', 'twilio'], ['telnyx', 'telnyx']])('a reply on %s, then texts through %s', (on, over) => {
  const stopped = async () => { for (const r of await sendAll(over)) expect(r).toMatchObject({ status: 403, refused: 'stop' }); expect(out).toEqual([]); };
  const goes = async () => { for (const r of await sendAll(over)) expect(r).toMatchObject({ ok: true }); expect(out).toEqual(kinds(over).map(() => own(over))); out = []; };
  it('S1: STOP with a photo while the text can\'t be saved: asked for again, blocked before and after the repeats, kept once', async () => {
    st.down = 'quo_events'; expect(await arrive(on, 'm1', 'STOP', at(10))).toBe(503);
    st.down = ''; await stopped();
    for (const s of [5, 9]) expect(await arrive(on, 'm1', 'STOP', at(10), at(10, s))).toBe(200);
    expect(st.events.filter(e => e.type === 'message.received')).toHaveLength(1); await stopped();
  });
  it('S1: the database is down while sending: held, no carrier asked', async () => {
    await arrive(on, 'm1', 'STOP', at(10));
    for (const d of ['kv', 'quo_events'] as const) { st.down = d; for (const r of await sendAll(over)) expect(r).toMatchObject({ status: 503, held: true }); } expect(out).toEqual([]);
  });
  it('S2: an older START arriving late stays blocked; one really sent later is texted from their same number', async () => {
    await arrive(on, 'm1', 'STOP', at(10)); await stopped();
    await arrive(on, 'm2', 'START', at(0), at(10, 10)); await stopped();
    await arrive(on, 'm3', 'START', at(20)); await goes();
    expect(st.kv.filter(r => r.key === 'dispatch-line').map(r => r.part)).toEqual([`8045550999:${over}`]);
  });
  // `on` sends the STOP; `back` is where a START comes in, on either carrier
  describe.each(['twilio', 'telnyx'])('with a START on %s', back => {
    it('written before the STOP, delivered after it: stays blocked (Codex :00, :05, :10)', async () => {
      await arrive(on, 'm1', 'STOP', at(0, 5)); await stopped();
      await arrive(back, 'm2', 'START', at(0), at(0, 10)); await stopped();
    });
    it('delivered again after only one of its two saves worked, in either order: still counts from when it was written', async () => {
      for (const [i, t] of ['quo_events', 'kv'].entries()) {
        await arrive(on, `stop${i}`, 'STOP', at(10)); st.noSave = [t]; await arrive(back, `start${i}`, 'START', at(0), at(10, 11)); st.noSave = []; await stopped();
        for (const s of [21, 45]) await arrive(back, `start${i}`, 'START', at(0), at(10, s), false); await stopped();
      }
    });
    it('really written later: a STOP delivered again doesn\'t undo it, whichever save failed', async () => {
      for (const [i, t] of ['quo_events', 'kv'].entries()) {
        st.noSave = [t]; await arrive(on, `stop${i}`, 'STOP', at(10 * i + 10)); st.noSave = [];
        await arrive(back, `start${i}`, 'START', at(10 * i + 13), at(10 * i + 13));
        for (const m of [14, 15]) await arrive(on, `stop${i}`, 'STOP', at(10 * i + 10), at(10 * i + m)); await goes();
      }
    });
  });
  it('Twilio can\'t say when the START was written: stays blocked at :26', async () => {
    await arrive(on, 'm1', 'STOP', at(0, 5)); await arrive('twilio', 'm2', 'START', at(0), at(0, 26), false); await stopped();
  });
  it.each([true, false])('nothing could be saved, then a send before the retry (it comes: %s): the carrier\'s own record blocks it', async retried => {
    st.noSave = ['kv', 'quo_events']; expect(await arrive(on, 'm1', 'STOP', at(0, 5))).toBe(503); st.noSave = [];
    h.lists[on] = on === 'twilio' ? [{ sid: 'm1', direction: 'inbound', from: THEM, body: 'STOP', date_created: new Date(at(0, 5)).toUTCString() }] : [{ from: TX[1], to: THEM, created_at: at(0, 5) }];
    vi.setSystemTime(new Date(at(0, 6))); await stopped();
    h.lists[on] = []; if (retried) expect(await arrive(on, 'm1', 'STOP', at(0, 5), at(0, 8))).toBe(200); await stopped();   // kept, so an empty list later changes nothing
  });
  it('only typed texts and reminders tolerate unavailable carrier history and still use the assigned line', async () => {
    h.lists[on] = null;
    const results = await sendAll(over);
    for (const [i, k] of kinds(over).entries())
      expect(results[i]).toMatchObject(k.via === 'claude' ? { status: 503, held: true } : { ok: true });
    expect(out).toEqual([own(over), own(over), own(over)]);
    out = []; await arrive(on, 'stop', 'STOP', at(10)); await stopped();
  });
  // a STOP saved while a send is already under way: the last look comes after the number is chosen and the claim is made
  describe.each(['a number they know', 'a kept number', 'a number that has left'])('a STOP lands mid-send, %s', which => {
    it.each(['the number is chosen', 'the Twilio list is read', 'the Telnyx list is read', 'the claim is made'])('while %s: nothing goes out', async when => {
      if (which !== 'a number they know') st.kv.push({ key: 'dispatch-line', part: `8045550999:${over}`, value: { n: which === 'a kept number' ? asked(over).slice(2) : '2025550111' } });
      const left = which === 'a number that has left'; h.out = over;
      for (const [i, k] of kinds(over).entries()) {
        let landed = false;
        const land = async () => { if (landed) return; landed = true; expect(await arrive(on, `mid${i}`, 'STOP', at(10 * i + 10))).toBe(200); };
        if (when === 'the number is chosen') st.on = (_t, _op, key) => (key === 'dispatch-line' ? land() : undefined);
        if (when.endsWith('list is read')) h.asking = c => (when.toLowerCase().includes(c) ? land() : undefined);
        if (when === 'the claim is made') st.on = (_t, op, key) => (key === 'dispatch-text-once' && op === 'insert' ? land() : undefined);
        const r = await sendText({ agentId: 'ann', base: 'https://x', to: THEM, content: `Hi ${++n}`, key: `k${n}`, ...k }); st.on = null; h.asking = null;
        expect(out).toEqual([]); if (left) { expect(r).toMatchObject({ status: 503, held: true }); continue; }
        expect(landed).toBe(true); expect(r).toMatchObject({ status: 403, refused: 'stop' });
        await arrive(on, `ok${i}`, 'START', at(10 * i + 12)); // allowed again, so the next kind starts clean
      }
    });
  });
  it('a kept number holds through STOP and START; one that has left Dispatch is never replaced', async () => {
    const line = { key: 'dispatch-line', part: `8045550999:${over}`, value: { n: asked(over).slice(2) } }; st.kv.push(line);
    await arrive(on, 'm1', 'STOP', at(10)); await stopped(); await arrive(on, 'm2', 'START', at(20)); await goes();
    line.value.n = '2025550111'; for (const r of await sendAll(over)) expect(r).toMatchObject({ status: 503, held: true });
    await arrive(on, 'm3', 'STOP', at(30)); for (const r of await sendAll(over)) expect('ok' in r).toBe(false);
    expect(out).toEqual([]); expect(line.value.n).toBe('2025550111');
  });
});
