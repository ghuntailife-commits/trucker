// The whole send, on Twilio, Telnyx and Quo, with the carrier's answer made up (George D7). Nothing is sent.
import { beforeEach, describe, expect, it, vi } from 'vitest';

const THEM = '+18045550999';
type Row = Record<string, unknown>;
const st = vi.hoisted(() => ({ carrier: 'twilio', kv: [] as Record<string, unknown>[], events: [] as Record<string, unknown>[], failNote: false, order: [] as string[], answer: (() => Response.json({})) as () => Response | Promise<Response> }));
vi.mock('../src/live/server', () => ({
  whoIsCalling: async () => ({ agentId: 'ann', role: 'agent' }),
  teamSettings: async () => ({ textCarrier: st.carrier, twilioNumbers: '+13295550100', agents: [{ id: 'ann', twilioText: true, quo: true, quoNumber: '+13295550111' }] }),
  adminDb: () => ({ from: (t: string) => {
    const f: ((r: Row) => boolean)[] = [];
    let op = 'select', p: Row = {}, one = false;
    const run = async () => {
      const rows = t === 'kv' ? st.kv : st.events, hit = rows.filter(r => f.every(x => x(r)));
      if (op === 'select' && t === 'quo_events' && f.length) st.order.push('check');
      if (op === 'insert') { if (rows.some(r => r.key === p.key && r.part === p.part)) return { data: null, error: { code: '23505', message: 'dup' } }; rows.push({ ...p }); st.order.push('claim'); }
      if (op === 'upsert') { if (st.failNote) throw new Error('lost'); rows.push({ ...p }); }
      if (op === 'update') hit.forEach(r => Object.assign(r, p));
      if (op === 'delete') hit.forEach(r => rows.splice(rows.indexOf(r), 1));
      return { data: one ? hit[0] ?? null : hit, error: null };
    };
    const q: Record<string, unknown> = {};
    const set = (o: string) => (v?: Row) => { op = o; p = v ?? {}; return q; };
    return Object.assign(q, { select: () => q, order: () => q, limit: () => q, range: () => q, like: () => q, gte: () => q, insert: set('insert'), update: set('update'), delete: set('delete'), upsert: set('upsert'),
      eq: (k: string, v: unknown) => { f.push(r => r[k] === v); return q; }, in: (k: string, v: unknown[]) => { f.push(r => v.includes(r[k])); return q; },
      maybeSingle: () => { one = true; return run(); }, then: (a: (v: unknown) => unknown, b?: (e: unknown) => unknown) => run().then(a, b) });
  } }),
}));
vi.mock('../src/twilio/twilio', async o => ({ ...(await o<object>()), twilioEnv: () => ({ accountSid: 'AC1', apiKey: 'k', apiSecret: 's', authToken: 't' }) }));
vi.mock('../src/quo/keys', () => ({ quoKeyFor: () => 'k' }));
import { sendText } from '../src/twilio/sendText';
import { inboundRow } from '../src/twilio/sms';
import { telnyxInboundRow } from '../src/telnyx/sms';
import { TAGS } from '../src/rules/tags';
import { runAgent } from '../src/reminders/run';
import { adminDb } from '../src/live/server';
import { POST as quoSend } from '../app/api/quo/send/route';

let posts = 0;
const LIST = { key: 'dispatch-library-dnc', part: 'built', value: {} };
const texted = (text: string) => ({ type: 'message.received', at: '2026-12-20T10:00:00Z', phone: THEM, payload: { data: { resource: { text } } } });
type Out = { ok?: boolean; error?: string; duplicate?: boolean; unsure?: boolean; held?: boolean; refused?: string };
const send = async (): Promise<Out> => (st.carrier === 'quo'
  ? await (await quoSend(new Request('https://x', { method: 'POST', body: JSON.stringify({ to: THEM, content: 'Hi' }) }))).json()
  : await sendText({ agentId: 'ann', base: 'https://x', to: THEM, content: 'Hi' })) as Out;

const yes: Record<string, () => Response> = { twilio: () => Response.json({ sid: 'SM1' }), telnyx: () => Response.json({ data: { id: 'tx1' } }), quo: () => Response.json({ data: { id: 'q1' } }, { status: 202 }) };
beforeEach(() => {
  for (const k of ['TELNYX_API_KEY', 'TELNYX_PUBLIC_KEY']) vi.stubEnv(k, 'k');
  st.kv.length = 0; st.events.length = 0; st.order.length = 0; st.failNote = false; posts = 0;
  st.kv.push(LIST, { key: 'dispatch-telnyx', part: 'setup', value: { numbers: ['+18045550200'], msgProfileId: 'mp' } });
  vi.stubGlobal('fetch', async (u: string, i?: { method?: string }) => {
    if (i?.method === 'POST' && /messages(\.json)?$/i.test(u)) { posts++; st.order.push('carrier'); return st.answer(); }
    if (u.includes('/messaging_optouts')) return Response.json({ data: [], meta: { total_pages: 1 } });
    if (u.includes('/Messages.json?From=')) return Response.json({ messages: [] });
    if (u.includes('/10dlc/')) return Response.json({ phoneNumber: '+18045550200', assignmentStatus: 'ASSIGNED' });
    if (u.includes('/PhoneNumbers')) return Response.json({ phone_numbers: [{ phone_number: '+13295550100' }] });
    return Response.json({ services: [{ sid: 'MG1', friendly_name: 'Dispatch', inbound_request_url: 'https://x/api/twilio/sms-in' }] });
  });
});

describe.each(['twilio', 'telnyx', 'quo'])('a text through %s', carrier => {
  beforeEach(() => { st.carrier = carrier; st.answer = yes[carrier]; });
  it('goes once, checked and claimed right before the carrier; a repeat says it already went', async () => {
    expect(await send()).toMatchObject({ ok: true });
    expect(st.order.slice(-4)).toEqual(['check', 'claim', 'check', 'carrier']);
    expect(await send()).toMatchObject({ ok: true, duplicate: true }); expect(posts).toBe(1);
  });
  it('two presses at once reach the carrier once', async () => { await Promise.all([send(), send()]); expect(posts).toBe(1); });
  it('no answer or a carrier fault: not sent again, and never called sent', async () => {
    for (const bad of [() => Promise.reject(new Error('socket hang up')), () => new Response('oops', { status: 503 })]) {
      st.kv.splice(2); posts = 0; st.answer = bad;
      expect(await send()).toMatchObject({ unsure: true });
      st.answer = yes[carrier];
      expect(await send()).toMatchObject({ unsure: true }); expect(posts).toBe(1);
    }
  });
  it('a clear refusal can be tried again', async () => {
    st.answer = () => Response.json({ code: 21211, message: 'bad', errors: [{ title: 'bad' }] }, { status: 400 });
    const r = await send(); expect(r.error).toBeTruthy(); expect(r.unsure).toBeUndefined();
    st.answer = yes[carrier]; expect(await send()).toMatchObject({ ok: true }); expect(posts).toBe(2);
  });
  it('held or refused never reaches the carrier', async () => {
    st.events.push(texted('STOP')); expect(await send()).toMatchObject({ refused: 'stop' });
    st.events.length = 0; st.kv.splice(0, 1); expect(await send()).toMatchObject({ held: true });
    expect(posts).toBe(0);
  });
});
it.each(['twilio', 'telnyx'])('%s took it but the record failed: still sent, still once', async c => {
  st.carrier = c; st.answer = yes[c]; st.failNote = true;
  expect(await send()).toMatchObject({ ok: true }); await send(); expect(posts).toBe(1);
});

// Codex, 2026-12-29: a STOP sent with a photo was kept as "STOP [a picture]" and missed
describe.each(['twilio', 'telnyx'])('a STOP with pictures, through %s', carrier => {
  const got = (text: string, pics: number, at: string): Row => {
    const urls = Array.from({ length: pics }, (_, i) => `https://x/${i}`);
    const row = carrier === 'twilio'
      ? inboundRow({ MessageSid: at, From: THEM, To: '+13295550100', Body: text, NumMedia: String(pics), ...Object.fromEntries(urls.map((u, i) => [`MediaUrl${i}`, u])) }, 'ann', at)
      : telnyxInboundRow({ id: at, from: { phone_number: THEM }, to: [{ phone_number: '+18045550200' }], text, media: urls.map(url => ({ url })) }, 'ann', at);
    return { ...row!, at };
  };
  const NOON = Date.UTC(2026, 11, 29, 17), appt = NOON + 60 * 60_000 /* the 1-hour reminder */;
  const remind = async () => {
    st.kv.push({ key: 'dispatch-agent-ann', part: 'c:1', value: [{ id: 'c1', first: 'Pat', phone: THEM, state: 'VA', list: 'VA', tag: TAGS.scheduled, callAt: appt }] },
      { key: 'dispatch-reminders', part: 'ann', value: { sent: {}, seen: { [`c1|${appt}`]: 0 } } });
    const db = adminDb() as unknown as Parameters<typeof runAgent>[0];
    return runAgent(db, { id: 'ann', name: 'Ann' }, { base: 'https://x', now: NOON, on: {} });
  };
  beforeEach(() => { st.carrier = carrier; st.answer = yes[carrier]; });
  it('blocks a typed text and a reminder', async () => {
    for (const [text, pics] of [['STOP', 1], ['stop.', 3], ['STOP', 0]] as const) {
      st.events.length = 0; st.events.push(got(text, pics, '2026-12-20T10:00:00Z'));
      expect(await send()).toMatchObject({ refused: 'stop' });
    }
    expect(await remind()).toMatchObject({ sent: 0, failed: [expect.stringContaining('STOP')] }); expect(posts).toBe(0);
  });
  it('START allows texts again, with or without a picture', async () => {
    st.events.push(got('START', 1, '2026-12-21T10:00:00Z'), got('STOP', 1, '2026-12-20T10:00:00Z'));
    expect(await send()).toMatchObject({ ok: true });
  });
  it('an ordinary photo, or a sentence with the word in it, is not a STOP; the reminder goes', async () => {
    st.events.push(got('', 1, '2026-12-21T10:00:00Z'), got('Stop by any time', 2, '2026-12-20T10:00:00Z'));
    expect(await remind()).toMatchObject({ sent: 1, held: 0 }); expect(posts).toBe(1);
  });
});
