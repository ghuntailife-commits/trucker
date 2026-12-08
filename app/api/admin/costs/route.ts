// Costs on Team (George, 2026-12-08), admin only: what Dispatch costs so far today, this month and last month, from
// Twilio, Telnyx and Claude, plus the monthly bills George types in, and the month at today's pace.
//  GET                  the costs
//  POST {bills:[{name, usd}]}   saves the monthly bills (kv dispatch-costs/fixed)
import { NextResponse, after } from 'next/server';
import { adminDb, whoIsCalling } from '../../../../src/live/server';
import { twilioApi } from '../../../../src/twilio/server';
import { twilioEnv } from '../../../../src/twilio/twilio';
import { telnyxApi } from '../../../../src/telnyx/server';
import { telnyxEnv } from '../../../../src/telnyx/telnyx';
import { cleanBills, moneyMetrics, periods, sumAi, sumReport, totals, type Bill, type Line } from '../../../../src/costs/costs';

export const maxDuration = 120;
const TZ = 'America/New_York';

async function admin(req: Request) {
  const db = adminDb();
  const me = await whoIsCalling(db, req.headers.get('authorization'));
  if ('error' in me) return { error: NextResponse.json({ error: me.error }, { status: 401 }) };
  if (me.role !== 'admin') return { error: NextResponse.json({ error: 'Only the admin can see costs.' }, { status: 403 }) };
  return { db };
}

const TWILIO_PARTS: [string, string][] = [['calls', 'Calls'], ['calls-client', 'Browser phone'], ['answering-machine-detection', 'Voicemail detection'],
  ['voice-intelligence', 'Transcripts'], ['transcriptions', 'Transcripts (old)'], ['sms', 'Texts'], ['sms-messages-carrierfees', 'Text carrier fees'], ['mms', 'Picture texts'],
  ['phonenumbers', 'Numbers'], ['recordings', 'Recordings'], ['recordingstorage', 'Recording storage']];

async function twilio(): Promise<Line> {
  const line: Line = { key: 'twilio', label: 'Twilio', today: null, month: null, lastMonth: null };
  if (!twilioEnv()) return { ...line, note: 'Twilio is not set up on Vercel.' };
  type U = { usage_records?: { category?: string; price?: string }[] };
  const total = (j: U | null) => { const p = j?.usage_records?.find(r => r.category === 'totalprice')?.price; return p != null ? Number(p) : null; };
  const [t, m, l, all] = await Promise.all([...['Today', 'ThisMonth', 'LastMonth'].map(p => `/Usage/Records/${p}.json?Category=totalprice`), '/Usage/Records/ThisMonth.json?PageSize=1000']
    .map(u => twilioApi<U>(u).catch(() => null)));
  const price = (c: string) => Number(all?.usage_records?.find(r => r.category === c)?.price ?? 0);
  const parts = TWILIO_PARTS.map(([c, name]) => ({ name, usd: Math.round(price(c) * 100) / 100 })).filter(p => p.usd >= 0.01);
  const month = total(m);
  if (month != null) { const other = Math.round((month - parts.reduce((s, p) => s + p.usd, 0)) * 100) / 100; if (other >= 0.01) parts.push({ name: 'Other', usd: other }); }
  return { ...line, today: total(t), month, lastMonth: total(l), parts, note: m ? "From Twilio's bill. Can lag about an hour." : 'Could not reach Twilio.' };
}

/** The Telnyx products Dispatch uses (calls, browser phone, recordings, transcripts, texts, lookups). */
const TELNYX_PRODUCTS = ['call-control', 'call-control-features', 'webrtc', 'sip-trunking', 'recording', 'media-storage', 'media-streaming', 'messaging',
  'speech-to-text', 'text-to-speech', 'number-lookup', 'conference', 'numbers', 'amd', 'forking', 'branded-calling', 'number-reputation'];
const iso = (t: number) => new Date(t).toISOString().replace(/\.\d{3}Z$/, 'Z');
const nice = (p: string) => ({ 'call-control': 'Calls', 'call-control-features': 'Call features', webrtc: 'Browser phone', 'sip-trunking': 'Calls (SIP)',
  messaging: 'Texts', 'number-lookup': 'Number lookups', 'speech-to-text': 'Transcripts', recording: 'Recordings', 'media-storage': 'Recording storage', numbers: 'Numbers' } as Record<string, string>)[p] ?? p.replace(/[-_]/g, ' ').replace(/^./, c => c.toUpperCase());

async function telnyx(now: number): Promise<Line> {
  const line: Line = { key: 'telnyx', label: 'Telnyx', today: null, month: null, lastMonth: null };
  if (!telnyxEnv()) return { ...line, note: 'Telnyx is not set up on Vercel.' };
  const p = periods(now, TZ);
  type Opt = { product: string; product_dimensions?: string[]; product_metrics?: string[] };
  const opts = await telnyxApi<{ data?: Opt[] }>('/usage_reports/options').catch(e => ({ error: (e as Error).message }));
  if ('error' in opts) return { ...line, note: `Could not read Telnyx usage: ${opts.error}` };
  const products = (opts.data ?? []).map(o => ({ product: o.product, dim: o.product_dimensions?.includes('date') ? 'date' : o.product_dimensions?.[0], metrics: moneyMetrics(o.product_metrics ?? []) }))
    .filter(o => o.dim && o.metrics.length && TELNYX_PRODUCTS.includes(o.product));
  const sum = async (o: typeof products[number], from: number, to: number) => {
    const q = new URLSearchParams({ product: o.product, dimensions: o.dim!, metrics: o.metrics.join(','), start_date: iso(from), end_date: iso(to), 'page[size]': '5000', format: 'json' });
    let j: { data?: Record<string, unknown>[] } = {};
    for (let i = 0; ; i++) {   // Telnyx allows only a few report requests at a time
      try { j = await telnyxApi<{ data?: Record<string, unknown>[] }>(`/usage_reports?${q}`); break; }
      catch (e) { if (i >= 3 || !/too many/i.test((e as Error).message)) throw e; await new Promise(r => setTimeout(r, 1200 * (i + 1))); }
    }
    return sumReport(j.data ?? [], o.metrics);
  };
  let failed = 0;
  const jobs = products.flatMap(o => ([[p.today, now], [p.month, now], [p.last, p.month]] as const).map(([from, to]) => ({ o, from, to, usd: 0 })));
  let next = 0;
  await Promise.all([0, 1].map(async () => {
    while (next < jobs.length) {
      const jb = jobs[next++];
      jb.usd = await sum(jb.o, jb.from, jb.to).catch(e => { failed++; console.warn('telnyx usage', jb.o.product, (e as Error).message); return 0; });
    }
  }));
  const per = products.map((o, i) => ({ name: nice(o.product), t: jobs[i * 3].usd, m: jobs[i * 3 + 1].usd, l: jobs[i * 3 + 2].usd }));
  const r2 = (n: number) => Math.round(n * 100) / 100;
  const add = (f: (x: typeof per[number]) => number) => r2(per.reduce((s, x) => s + f(x), 0));
  const parts = per.filter(x => x.m >= 0.01).map(x => ({ name: x.name, usd: r2(x.m) })).sort((a, b) => b.usd - a.usd);
  return { ...line, today: add(x => x.t), month: add(x => x.m), lastMonth: add(x => x.l), parts,
    note: failed ? `Telnyx did not answer for ${failed} of ${jobs.length} parts, so this may be low.` : "From Telnyx's usage reports. Monthly number fees show only in the Telnyx portal." };
}

async function claude(db: ReturnType<typeof adminDb>, now: number): Promise<Line> {
  const p = periods(now, TZ);
  const { data } = await db.from('kv').select('part,value').eq('key', 'dispatch-ai-spend').gte('part', `${p.lastKey}-01`);
  const days = ((data ?? []) as { part: string; value: Record<string, { usd?: number }> }[]).map(r => ({ day: r.part, by: r.value }));
  const by: Record<string, number> = {};
  for (const d of days) if (d.day.startsWith(p.monthKey)) for (const [f, v] of Object.entries(d.by ?? {})) by[f] = (by[f] ?? 0) + (v?.usd ?? 0);
  return { key: 'claude', label: 'Claude (AI)', today: sumAi(days, d => d === p.todayKey), month: sumAi(days, d => d.startsWith(p.monthKey)),
    lastMonth: sumAi(days, d => d.startsWith(p.lastKey)) || null,
    parts: Object.entries(by).map(([name, usd]) => ({ name, usd: Math.round(usd * 100) / 100 })).filter(x => x.usd >= 0.01).sort((a, b) => b.usd - a.usd),
    note: "Dispatch's own count at list prices. Anthropic's Console is the bill." };
}

/** Telnyx's reports are slow (about 30 seconds), so the last answer is kept in kv dispatch-costs/telnyx and refreshed
 *  after the page has its answer whenever it is over 15 minutes old. */
const STALE = 15 * 60_000;
async function telnyxCached(db: ReturnType<typeof adminDb>, now: number, fresh: boolean): Promise<Line> {
  const { data } = await db.from('kv').select('value').eq('key', 'dispatch-costs').eq('part', 'telnyx').maybeSingle();
  const c = data?.value as { at: number; month: string; line: Line } | undefined;
  const save = async () => {
    const line = await telnyx(Date.now());
    if (!/did not answer|Could not/.test(line.note ?? '')) await db.from('kv').upsert({ key: 'dispatch-costs', part: 'telnyx', owner: 'george',
      value: { at: Date.now(), month: periods(Date.now(), TZ).monthKey, line }, updated_at: new Date().toISOString() }, { onConflict: 'key,part' });
    return line;
  };
  if (!c || fresh || c.month !== periods(now, TZ).monthKey) return save();
  if (now - c.at > STALE) after(() => save().then(() => undefined, () => undefined));
  const mins = Math.round((now - c.at) / 60_000);
  return { ...c.line, note: `${c.line.note ?? ''} Checked ${mins < 1 ? 'just now' : `${mins} min ago`}.`.trim() };
}

async function readBills(db: ReturnType<typeof adminDb>): Promise<Bill[] | null> {
  const { data } = await db.from('kv').select('value').eq('key', 'dispatch-costs').eq('part', 'fixed').maybeSingle();
  return data ? cleanBills(data.value) : null;
}

export async function GET(req: Request) {
  const a = await admin(req); if ('error' in a) return a.error;
  try {
    const now = Date.now();
    const [lines, saved] = await Promise.all([Promise.all([twilio(), telnyxCached(a.db, now, !!new URL(req.url).searchParams.get('fresh')), claude(a.db, now)]), readBills(a.db)]);
    const bills = saved ?? [{ name: 'Vercel (website)', usd: 20 }];
    return NextResponse.json({ at: now, lines, bills, billsSaved: saved != null, sum: totals(lines, bills, now, TZ) }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (e) { return NextResponse.json({ error: (e as Error).message }, { status: 500 }); }
}

export async function POST(req: Request) {
  const a = await admin(req); if ('error' in a) return a.error;
  const body = await req.json().catch(() => ({})) as { bills?: unknown };
  const bills = cleanBills(body.bills);
  const { error } = await a.db.from('kv').upsert({ key: 'dispatch-costs', part: 'fixed', owner: 'george', value: bills, updated_at: new Date().toISOString() }, { onConflict: 'key,part' });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true, bills });
}
