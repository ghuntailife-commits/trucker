// A made-up Dispatch for texting tests: a database that can fail, both carriers with their own logs, the real webhooks and
// the real send. Fictional numbers; nothing leaves the machine. Used by textChronology, carrierLog and twilioRetry tests.
export const THEM = '+18045550999', TW = '+13295550100', TX = '+18045550200';
type Row = Record<string, unknown>;
export type InLog = { sid: string; body: unknown; direction?: string; from?: string; date_created?: string; date_sent?: string };
const made = {
  out: 'twilio', kv: [] as Row[], events: [] as Row[], down: [] as string[], posts: [] as string[], asked: [] as string[],
  /** Twilio's text log, and whether one text can be looked up in it */
  log: [] as InLog[], lookup: true, received: {} as Record<string, string>,
  /** what happens in the middle of one step of a send, once: 'claim', 'setup', 'twilio list', 'telnyx list' */
  during: {} as Record<string, () => Promise<unknown>>, readsDown: false,
  optouts: [] as Row[], twilioList: null as null | (() => Response | Promise<Response>), telnyxList: null as null | ((page: number) => Response | Promise<Response>),
  /** the texting service at Twilio, and how it answers a change */
  service: { sid: 'MG1', friendly_name: 'Dispatch', inbound_request_url: 'https://x/api/twilio/sms-in' } as Row, setups: [] as Record<string, string>[], refuseSetup: false,
};
// one world, also for a server started afresh with vi.resetModules
export const w = ((globalThis as { textWorld?: typeof made }).textWorld ??= made);
export function reset() {
  Object.assign(w, { out: 'twilio', down: [], posts: [], asked: [], log: [], lookup: true, received: {}, during: {}, readsDown: false, optouts: [], twilioList: null, telnyxList: null, setups: [], refuseSetup: false,
    service: { sid: 'MG1', friendly_name: 'Dispatch', inbound_request_url: 'https://x/api/twilio/sms-in' }, events: [],
    kv: [{ key: 'dispatch-library-dnc', part: 'built', value: {} }, { key: 'dispatch-telnyx', part: 'setup', value: { numbers: [TX], msgProfileId: 'mp' } }] });
}
const step = async (name: string) => { const f = w.during[name]; delete w.during[name]; await f?.(); };
export const live = { whoIsCalling: async () => ({ agentId: 'ann', role: 'agent' }), teamSettings: async () => ({ textCarrier: w.out, twilioNumbers: TW, agents: [{ id: 'ann', twilio: true, twilioText: true, twilioMms: true, active: true, quo: true, quoNumber: '+13295550111' }] }),
  adminDb: () => ({ from: (t: string) => {
    const f: ((r: Row) => boolean)[] = [];
    let op = 'select', p: Row = {}, one = false, page: [number, number] | null = null;
    const run = async () => {
      if (w.down.includes(t) && op !== 'select') return { data: null, error: { message: 'storage is down' } };
      if (w.readsDown && op === 'select') return { data: null, error: { message: 'reads are down' } };
      if (op === 'insert' && p.key === 'dispatch-text-once') await step('claim');
      const rows = t === 'kv' ? w.kv : w.events, same = (r: Row) => (t === 'kv' ? r.key === p.key && r.part === p.part : r.id === p.id);
      let hit = rows.filter(r => f.every(x => x(r)));
      if (t === 'quo_events') hit = [...hit].sort((a, b) => String(b.at).localeCompare(String(a.at)));
      const copy = () => JSON.parse(JSON.stringify(p)) as Row;   // as the database keeps it
      if (op === 'insert') { if (rows.some(same)) return { data: null, error: { code: '23505', message: 'dup' } }; rows.push(copy()); }
      if (op === 'upsert' && !rows.some(same)) rows.push(copy());
      if (op === 'update') hit.forEach(r => Object.assign(r, p));
      if (op === 'delete') hit.forEach(r => rows.splice(rows.indexOf(r), 1));
      return { data: one ? hit[0] ?? null : page ? hit.slice(page[0], page[1] + 1) : hit, error: null };
    };
    const q: Row = {}, set = (o: string) => (v?: Row) => { op = o; p = v ?? {}; return q; };
    return Object.assign(q, { select: () => q, order: () => q, limit: () => q, not: () => q, like: () => q, range: (a: number, b: number) => { page = [a, b]; return q; },
      insert: set('insert'), update: set('update'), delete: set('delete'), upsert: set('upsert'),
      eq: (k: string, v: unknown) => { f.push(r => r[k] === v); return q; }, in: (k: string, v: unknown[]) => { f.push(r => v.includes(r[k])); return q; },
      maybeSingle: () => { one = true; return run(); }, then: (a: (v: unknown) => unknown, b?: (e: unknown) => unknown) => run().then(a, b) });
  } }) };
export async function net(u: string, i?: { method?: string; body?: string }): Promise<Response> {
  const busy = () => Response.json({ message: 'busy' }, { status: 500 });
  if (i?.method === 'POST' && u.endsWith('/Messages.json')) { w.posts.push('twilio'); return Response.json({ sid: `SMout${w.posts.length}` }); }
  if (i?.method === 'POST' && u.endsWith('/v2/messages')) { w.posts.push('telnyx'); return Response.json({ data: { id: `tx${w.posts.length}` } }); }
  if (i?.method === 'POST' && u.includes('openphone')) { w.posts.push('quo'); return Response.json({ data: { id: `q${w.posts.length}` } }, { status: 202 }); }
  w.asked.push(u);
  if (u.includes('/messaging_optouts')) await step('telnyx list');
  if (u.includes('/Messages.json?')) await step('twilio list');
  if (u.includes('/Services?')) await step('setup');
  if (u.includes('/messaging_optouts')) return w.telnyxList ? w.telnyxList(Number(/page\[number\]=(\d+)/.exec(u)?.[1])) : Response.json({ data: w.optouts, meta: { total_pages: 1 } });
  if (u.includes('/Messages.json?')) return w.twilioList ? w.twilioList() : Response.json({ messages: w.log, next_page_uri: null });
  const sid = /\/Messages\/(.+)\.json$/.exec(u)?.[1], tid = /\/v2\/messages\/(.+)$/.exec(u)?.[1];
  if (sid) { const m = w.log.find(x => x.sid === sid); return w.lookup && m ? Response.json(m) : busy(); }
  if (tid) return w.lookup && w.received[tid] ? Response.json({ data: { received_at: w.received[tid] } }) : busy();
  if (u.includes('/10dlc/')) return Response.json({ phoneNumber: decodeURIComponent(u.split('/').pop()!), assignmentStatus: 'ASSIGNED' });
  if (u.includes('/PhoneNumbers')) return Response.json({ phone_numbers: [{ phone_number: TW }] });
  if (i?.method === 'POST' && /\/Services\/MG1$/.test(u)) {
    if (w.refuseSetup) return Response.json({ message: 'Invalid InboundRequestUrl' }, { status: 400 });
    const s = Object.fromEntries(new URLSearchParams(i.body)); w.setups.push(s); w.service.inbound_request_url = s.InboundRequestUrl; return Response.json(w.service);
  }
  return Response.json({ services: [w.service] });
}
/** 12:mm:ss that day. */
export const t = (m: number, s = 0) => new Date(Date.UTC(2026, 11, 20, 12, m, s)).toISOString();
export const telnyxReq = (id: string, text: string, o: { at?: string; pics?: number }) => new Request('https://x/api/telnyx/events', { method: 'POST', body: JSON.stringify({ data: { event_type: 'message.received', occurred_at: o.at,
  payload: { id, text, from: { phone_number: THEM }, to: [{ phone_number: TX }], media: Array.from({ length: o.pics ?? 0 }, (_, i) => ({ url: `https://x/${i}` })) } } }) });
export const twilioForm = (id: string, text: string, pics = 0) => ({ MessageSid: id, From: THEM, To: TW, Body: text, NumMedia: String(pics), ...Object.fromEntries(Array.from({ length: pics }, (_, i) => [`MediaUrl${i}`, `https://x/${i}`])) });
export const twilioReq = (form: Record<string, string>, sig = '') => new Request('https://x/api/twilio/sms-in', { method: 'POST', headers: { 'x-twilio-signature': sig }, body: new URLSearchParams(form).toString() });
/** Puts a text in Twilio's log: when Twilio got it, and when it called Dispatch about it. */
export const inLog = (sid: string, body: string, created: string, sent = created) => { if (!w.log.some(m => m.sid === sid)) w.log.push({ sid, body, direction: 'inbound', from: THEM, date_created: new Date(created).toUTCString(), date_sent: new Date(sent).toUTCString() }); };
