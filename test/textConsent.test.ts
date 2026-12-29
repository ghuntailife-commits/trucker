// A STOP must hold from the moment it is sent, whatever goes wrong on the way in (Codex S1 and S2, 2026-12-29). Real webhook
// routes and the real send, with a made-up database and carriers. Fictional numbers; nothing is sent.
import { beforeEach, describe, expect, it, vi } from 'vitest';

const THEM = '+18045550999', TW = '+13295550100', TX = '+18045550200';
type Row = Record<string, unknown>;
const st = vi.hoisted(() => ({ out: 'twilio', kv: [] as Record<string, unknown>[], events: [] as Record<string, unknown>[], down: [] as string[], twilioTime: '' as string }));
vi.mock('../src/live/server', () => ({
  teamSettings: async () => ({ textCarrier: st.out, twilioNumbers: '+13295550100', agents: [{ id: 'ann', twilio: true, twilioText: true, active: true }] }),
  adminDb: () => ({ from: (t: string) => {
    const f: ((r: Row) => boolean)[] = [];
    let op = 'select', p: Row = {}, one = false, page: [number, number] | null = null;
    const run = async () => {
      if (st.down.includes(t) && op !== 'select') return { data: null, error: { message: 'storage is down' } };
      const rows = t === 'kv' ? st.kv : st.events, same = (r: Row) => (t === 'kv' ? r.key === p.key && r.part === p.part : r.id === p.id);
      let hit = rows.filter(r => f.every(x => x(r)));
      if (t === 'quo_events') hit = [...hit].sort((a, b) => String(b.at).localeCompare(String(a.at)));
      if (op === 'insert') { if (rows.some(same)) return { data: null, error: { code: '23505', message: 'dup' } }; rows.push({ ...p }); }
      if (op === 'upsert' && !rows.some(same)) rows.push({ ...p });
      if (op === 'update') hit.forEach(r => Object.assign(r, p));
      if (op === 'delete') hit.forEach(r => rows.splice(rows.indexOf(r), 1));
      return { data: one ? hit[0] ?? null : page ? hit.slice(page[0], page[1] + 1) : hit, error: null };
    };
    const q: Record<string, unknown> = {}, set = (o: string) => (v?: Row) => { op = o; p = v ?? {}; return q; };
    return Object.assign(q, { select: () => q, order: () => q, limit: () => q, not: () => q, like: () => q, range: (a: number, b: number) => { page = [a, b]; return q; },
      insert: set('insert'), update: set('update'), delete: set('delete'), upsert: set('upsert'),
      eq: (k: string, v: unknown) => { f.push(r => r[k] === v); return q; }, in: (k: string, v: unknown[]) => { f.push(r => v.includes(r[k])); return q; },
      maybeSingle: () => { one = true; return run(); }, then: (a: (v: unknown) => unknown, b?: (e: unknown) => unknown) => run().then(a, b) });
  } }),
}));
vi.mock('../src/twilio/twilio', async o => ({ ...(await o<object>()), validTwilio: () => true, twilioEnv: () => ({ accountSid: 'AC1', apiKey: 'k', apiSecret: 's', authToken: 't' }) }));
vi.mock('../src/telnyx/server', async o => ({ ...(await o<object>()), validTelnyx: async () => true }));
import { sendText, SMS_IN_RETRY } from '../src/twilio/sendText';
import { textedStop } from '../src/optout/consent';
import { adminDb } from '../src/live/server';
import { POST as twilioIn } from '../app/api/twilio/sms-in/route';
import { POST as telnyxIn } from '../app/api/telnyx/events/route';

let posts: string[] = [], hook: Record<string, string> = {}, n = 0;
const min = (m: number, s = 0) => new Date(Date.UTC(2026, 11, 20, 12, m, s)).toISOString();
/** One delivery to the real webhook, arriving at `arrives`. `sent` is the carrier's own time for it. */
const arrive = (carrier: string, id: string, text: string, o: { sent?: string; arrives: string; pics?: number }) => {
  vi.setSystemTime(new Date(o.arrives));
  const urls = Array.from({ length: o.pics ?? 0 }, (_, i) => `https://x/${i}`);
  if (carrier === 'telnyx') return telnyxIn(new Request('https://x/api/telnyx/events', { method: 'POST', body: JSON.stringify({ data: { event_type: 'message.received', occurred_at: o.sent,
    payload: { id, text, from: { phone_number: THEM }, to: [{ phone_number: TX }], media: urls.map(url => ({ url })) } } }) }));
  st.twilioTime = o.sent ? new Date(o.sent).toUTCString() : '';
  return twilioIn(new Request('https://x/api/twilio/sms-in', { method: 'POST', body: new URLSearchParams({ MessageSid: id, From: THEM, To: TW, Body: text, NumMedia: String(urls.length), ...Object.fromEntries(urls.map((u, i) => [`MediaUrl${i}`, u])) }).toString() }));
};
const send = (out: string) => { st.out = out; return sendText({ agentId: 'ann', base: 'https://x', to: THEM, content: 'See you soon', via: 'reminder', key: `reminder:ann:${n++}` }); };
const blocked = async () => { for (const out of ['twilio', 'telnyx']) expect(await send(out)).toMatchObject({ refused: 'stop' }); expect(posts).toEqual([]); };
const allowed = async () => { for (const out of ['twilio', 'telnyx']) expect(await send(out)).toMatchObject({ ok: true }); expect(posts).toHaveLength(2); };

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  for (const k of ['TELNYX_API_KEY', 'TELNYX_PUBLIC_KEY']) vi.stubEnv(k, 'k');
  st.kv.length = 0; st.events.length = 0; st.down = []; posts = []; hook = {};
  st.kv.push({ key: 'dispatch-library-dnc', part: 'built', value: {} }, { key: 'dispatch-telnyx', part: 'setup', value: { numbers: [TX], msgProfileId: 'mp' } });
  vi.stubGlobal('fetch', async (u: string, i?: { method?: string; body?: string }) => {
    if (i?.method === 'POST' && u.endsWith('/Messages.json')) { posts.push('twilio'); return Response.json({ sid: `SM${n}` }); }
    if (i?.method === 'POST' && u.endsWith('/messages')) { posts.push('telnyx'); return Response.json({ data: { id: `tx${n}` } }); }
    if (u.includes('/messaging_optouts')) return Response.json({ data: [], meta: { total_pages: 1 } });
    if (u.includes('/Messages.json?From=')) return Response.json({ messages: [] });
    if (/\/Messages\/.+\.json$/.test(u)) return st.twilioTime ? Response.json({ date_created: st.twilioTime, date_sent: new Date().toUTCString() }) : Response.json({ message: 'busy' }, { status: 500 });
    if (u.includes('/10dlc/')) return Response.json({ phoneNumber: TX, assignmentStatus: 'ASSIGNED' });   // Telnyx approved the number for texting
    if (u.includes('/PhoneNumbers')) return Response.json({ phone_numbers: [{ phone_number: TW }] });
    if (i?.method === 'POST' && /\/Services\/MG1$/.test(u)) hook = Object.fromEntries(new URLSearchParams(i.body));
    return Response.json({ services: [{ sid: 'MG1', friendly_name: 'Dispatch', inbound_request_url: 'https://x/api/twilio/sms-in' }] });
  });
});

describe.each(['twilio', 'telnyx'])('S1: a STOP on %s when saving fails', carrier => {
  it.each([0, 1, 3])('with %i pictures: the carrier is not told it was received, and both carriers stay blocked', async pics => {
    st.down = ['quo_events'];
    expect((await arrive(carrier, 'm1', 'STOP', { sent: min(10), arrives: min(10), pics })).status).toBe(503);
    st.down = [];
    await blocked();
    // the carrier tries again, twice: kept once, still blocked
    for (const s of [5, 9]) expect((await arrive(carrier, 'm1', 'STOP', { sent: min(10), arrives: min(10, s), pics })).status).toBe(200);
    expect(st.events.filter(e => e.type === 'message.received')).toHaveLength(1);
    await blocked();
  });
  it('the small row can\'t be saved: the text itself is enough', async () => {
    st.down = ['kv'];
    expect((await arrive(carrier, 'm1', 'STOP', { sent: min(10), arrives: min(10) })).status).toBe(200);
    st.down = []; await blocked();
  });
  it('nothing can be saved: never acknowledged, and blocked once the retry lands', async () => {
    st.down = ['kv', 'quo_events'];
    expect((await arrive(carrier, 'm1', 'STOP', { sent: min(10), arrives: min(10) })).status).toBe(503);
    st.down = [];
    expect((await arrive(carrier, 'm1', 'STOP', { sent: min(10), arrives: min(10, 8) })).status).toBe(200);
    await blocked();
  });
  it('a START that couldn\'t be saved is retried too, and an old STOP delivered again after it changes nothing', async () => {
    await arrive(carrier, 'm1', 'STOP', { sent: min(10), arrives: min(10) });
    st.down = ['kv', 'quo_events'];
    expect((await arrive(carrier, 'm2', 'START', { sent: min(20), arrives: min(20) })).status).toBe(503);
    st.down = []; await blocked();
    await arrive(carrier, 'm2', 'START', { sent: min(20), arrives: min(20, 5) });
    expect((await arrive(carrier, 'm1', 'STOP', { sent: min(10), arrives: min(25) })).status).toBe(200);
    await allowed();
  });
  it('an ordinary text that wasn\'t saved is delivered again too', async () => {
    st.down = ['quo_events'];
    expect((await arrive(carrier, 'm1', 'Hello', { arrives: min(10) })).status).toBe(503);
  });
});

describe.each(['twilio', 'telnyx'])('S2: a START on %s counts from when it was sent', carrier => {
  const stop = () => arrive('telnyx', 's1', 'STOP', { sent: min(10), arrives: min(10), pics: 1 });
  it('sent before the STOP but delivered after it: still blocked', async () => {
    await stop(); await blocked();
    await arrive(carrier, 's2', 'START', { sent: min(0), arrives: min(10, 40) });
    await blocked();
  });
  it('sent at the same moment: still blocked', async () => {
    await stop(); await arrive(carrier, 's2', 'START', { sent: min(10), arrives: min(11) }); await blocked();
  });
  it('really sent later: allowed, even seconds later, with or without pictures', async () => {
    await stop(); await arrive(carrier, 's2', 'START', { sent: min(10, 3), arrives: min(10, 4), pics: 1 }); await allowed();
  });
  it('no time from the carrier: blocked however much later it arrives, until the carrier can say', async () => {
    await stop();
    await arrive(carrier, 's2', 'START', { arrives: min(10, 10) }); await blocked();
    await arrive(carrier, 's3', 'START', { arrives: min(59) }); await blocked();
    await arrive(carrier, 's4', 'START', { sent: min(20), arrives: min(59) }); await allowed();
  });
  it('a STOP that arrives late still counts from when it was sent on Telnyx, and a newer one blocks again', async () => {
    await arrive(carrier, 's2', 'START', { sent: min(20), arrives: min(20) });
    await arrive('telnyx', 's1', 'STOP', { sent: min(10), arrives: min(21) }); await allowed();
    posts = []; await arrive(carrier, 's4', 'STOP', { sent: min(30), arrives: min(30) }); await blocked();
  });
});

it('a STOP known only from the small row does not hide a later START, or a later STOP, kept with the texts', async () => {
  const db = adminDb() as unknown as Parameters<typeof textedStop>[0];
  st.down = ['quo_events']; await arrive('telnyx', 's1', 'STOP', { sent: min(10), arrives: min(10) });
  st.down = ['kv']; await arrive('telnyx', 's2', 'START', { sent: min(20), arrives: min(20) });
  expect(await textedStop(db, THEM)).toBe(false);
  await arrive('telnyx', 's3', 'STOP', { sent: min(30), arrives: min(30) });
  expect(await textedStop(db, THEM)).toBe(true);
});
it('asks Twilio to deliver a text again when Dispatch could not save it', async () => {
  expect(SMS_IN_RETRY).toBe('#rc=5&rp=all');
  vi.resetModules(); st.out = 'twilio';
  await (await import('../src/twilio/sendText')).sendText({ agentId: 'ann', base: 'https://y', to: THEM, content: 'Hi' });
  expect(hook.InboundRequestUrl).toBe('https://y/api/twilio/sms-in#rc=5&rp=all');
});
