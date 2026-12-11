'use client';
// Costs on Team (George, 2026-12-08), admin only: Twilio, Telnyx and Claude spend today / this month / last month,
// the month at today's pace, and the monthly bills George types in, so he can project what a month costs.
import { useEffect, useState } from 'react';
import { LIVE, db } from '../../src/live/supabase';
import { project, totals, type Bill, type Line } from '../../src/costs/costs';
import { Panel, Kpi } from './charts';
import { saveText } from './shared';
import { RATES, addUse, blankUse, byTeam, listCost, split, sumDays, teamNames, type DayUse } from '../../src/costs/byAgent';

type Report = { at: number; lines: Line[]; bills: Bill[]; billsSaved: boolean; sum: ReturnType<typeof totals> };
const money = (v: number | null | undefined) => v == null ? '—' : `$${v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** Made-up numbers for the demo. */
function demo(now: number): Report {
  const lines: Line[] = [
    { key: 'twilio', label: 'Twilio', today: 18.4, month: 131.22, lastMonth: 402.5, parts: [{ name: 'Calls', usd: 88.1 }, { name: 'Numbers', usd: 31.5 }, { name: 'Texts', usd: 11.62 }], note: "From Twilio's bill. Can lag about an hour." },
    { key: 'telnyx', label: 'Telnyx', today: 9.1, month: 64.75, lastMonth: 120.3, parts: [{ name: 'Calls', usd: 58.2 }, { name: 'Texts', usd: 6.55 }], note: "From Telnyx's usage reports." },
    { key: 'claude', label: 'Claude (AI)', today: 2.3, month: 17.9, lastMonth: 61.2, parts: [{ name: 'Call notes', usd: 12.4 }, { name: 'Coaching', usd: 5.5 }] },
  ];
  const bills = [{ name: 'Vercel (website)', usd: 20 }, { name: 'Supabase (database)', usd: 25 }];
  return { at: now, lines, bills, billsSaved: true, sum: totals(lines, bills, now) };
}

async function call(method: 'GET' | 'POST', body?: unknown, fresh = false) {
  const { data } = await db().auth.getSession();
  const r = await fetch(`/api/admin/costs${fresh ? '?fresh=1' : ''}`, { method, headers: { Authorization: `Bearer ${data.session?.access_token ?? ''}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined });
  const j = await r.json().catch(() => ({})) as Report & { error?: string };
  if (!r.ok || j.error) throw new Error(j.error || `Error ${r.status}`);
  return j;
}

export function CostsReport({ now }: { now: number }) {
  const [rep, setRep] = useState<Report | null>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [edit, setEdit] = useState<{ name: string; usd: string }[] | null>(null);
  const [saveErr, setSaveErr] = useState('');
  const load = async (fresh = false) => {
    if (!LIVE) { setRep(demo(Date.now())); return; }
    setBusy(true); setErr('');
    try { setRep(await call('GET', undefined, fresh)); } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  useEffect(() => { void load(); }, []);   // eslint-disable-line react-hooks/exhaustive-deps

  const save = async () => {
    if (!edit || !rep) return;
    const bills = edit.map(b => ({ name: b.name.trim(), usd: Number(b.usd.replace(/[$,\s]/g, '')) })).filter(b => b.name && Number.isFinite(b.usd));
    setSaveErr('');
    try {
      const saved = LIVE ? (await call('POST', { bills })).bills ?? bills : bills;
      setRep({ ...rep, bills: saved, billsSaved: true, sum: totals(rep.lines, saved, Date.now()) }); setEdit(null);
    } catch (e) { setSaveErr((e as Error).message); }
  };

  if (err) return <div className="rgrid"><Panel span={4} title="Costs"><p className="hint">Could not load the costs: {err}</p>
    <button className="btn" onClick={() => void load()}>Try again</button></Panel></div>;
  if (!rep) return <div className="rgrid"><Panel span={4} title="Costs"><p className="hint">Adding up this month&apos;s costs… The first time takes about 30 seconds while Telnyx adds up its side.</p></Panel></div>;
  const s = rep.sum;
  const mon = new Date(now).toLocaleString('en-US', { month: 'long', timeZone: 'America/New_York' });
  return (
    <div className="rgrid costrep">
      <div className="span4 kgrid" aria-label="Cost totals">
        <Kpi label="Spent today" value={money(s.today)} sub="Twilio + Telnyx + Claude" />
        <Kpi label={`${mon} so far`} value={money(s.usage)} sub="usage, without the monthly bills" />
        <Kpi label={`${mon} projected`} value={money(s.projected)} tone="c-sold" sub={`${money(s.pace)} usage at today's pace + ${money(s.fixed)} bills`} />
        <Kpi label="Last month" value={money(s.lastMonth + s.fixed)} sub={`${money(s.lastMonth)} usage + ${money(s.fixed)} bills`} />
      </div>
      <Panel span={4} title="Where the money goes" meta={<button className="linkish" disabled={busy} onClick={() => void load(true)}>{busy ? 'Refreshing… (Telnyx takes about 30 seconds)' : 'Refresh'}</button>}>
        <div className="tscroll">
          <table className="rt costt">
            <thead><tr><th>Service</th><th className="num">Today</th><th className="num">{mon} so far</th><th className="num">At this pace</th><th className="num">Last month</th></tr></thead>
            <tbody>
              {rep.lines.map(l => <tr key={l.key}>
                <td><b>{l.label}</b>
                  {!!l.parts?.length && <div className="muted costparts">{l.parts.map(p => `${p.name} ${money(p.usd)}`).join(' · ')}</div>}
                  {l.note && <div className="muted costparts">{l.note}</div>}</td>
                <td className="num">{money(l.today)}</td>
                <td className="num">{money(l.month)}</td>
                <td className="num">{money(project(l.month, now))}</td>
                <td className="num">{money(l.lastMonth)}</td>
              </tr>)}
              {rep.bills.map((b, i) => <tr key={`b${i}`}><td>{b.name} <span className="muted">monthly bill</span></td>
                <td className="num muted">—</td><td className="num">{money(b.usd)}</td><td className="num">{money(b.usd)}</td><td className="num">{money(b.usd)}</td></tr>)}
              <tr className="costsum"><td><b>Total</b></td><td className="num"><b>{money(s.today)}</b></td><td className="num"><b>{money(s.usage + s.fixed)}</b></td>
                <td className="num"><b>{money(s.projected)}</b></td><td className="num"><b>{money(s.lastMonth + s.fixed)}</b></td></tr>
            </tbody>
          </table>
        </div>
        <p className="hint">&ldquo;At this pace&rdquo; takes what was spent so far this month and stretches it over the whole month. It gets steadier as the month goes on. Monthly bills count in full.</p>
      </Panel>
      <AgentCosts rep={rep} />
      <Panel span={4} title="Monthly bills" meta={edit ? undefined : <button className="linkish" onClick={() => setEdit(rep.bills.map(b => ({ name: b.name, usd: String(b.usd) })))}>Edit</button>}>
        {!edit ? <>
          {rep.bills.length ? <p>{rep.bills.map(b => `${b.name} ${money(b.usd)}`).join(' · ')}</p> : <p className="hint">No monthly bills added yet.</p>}
          <p className="hint">{rep.billsSaved ? 'Flat monthly charges that are not usage, like the website, the database or Quo seats.' : 'Vercel Pro is filled in to start. Add the rest (database, Quo, anything else you pay for each month).'}</p>
        </> : <div className="billedit">
          {edit.map((b, i) => <div key={i} className="billrow">
            <input aria-label="Bill name" placeholder="Name, like Quo" value={b.name} onChange={e => setEdit(edit.map((x, j) => j === i ? { ...x, name: e.target.value } : x))} />
            <input aria-label="Dollars a month" inputMode="decimal" placeholder="$ a month" value={b.usd} onChange={e => setEdit(edit.map((x, j) => j === i ? { ...x, usd: e.target.value } : x))} />
            <button className="linkish danger" onClick={() => setEdit(edit.filter((_, j) => j !== i))}>Remove</button>
          </div>)}
          <div className="billtools">
            <button className="linkish" onClick={() => setEdit([...edit, { name: '', usd: '' }])}>+ Add a bill</button>
            <span><button className="btn" onClick={() => setEdit(null)}>Cancel</button> <button className="btn primary" onClick={() => void save()}>Save</button></span>
          </div>
          {saveErr && <p className="hint">Could not save: {saveErr}</p>}
        </div>}
      </Panel>
    </div>
  );
}

// ---------- Dialer costs by agent and team (George, 2026-12-11) ----------
type Period = 'today' | 'month' | 'last';
type AgentsRep = { period: Period; from: string; to: string; days: Record<string, DayUse>; missing: string[]; total: DayUse; agents: { id: string; name: string; leadId: string | null }[]; ai?: Record<string, number>; aiSince?: string };

/** Made-up use for the demo. */
function demoAgents(period: Period, now: number): AgentsRep {
  const agents = [{ id: 'george', name: 'George Hunt', leadId: null }, { id: 'gracie', name: 'Gracie Lane', leadId: 'george' }, { id: 'austin', name: 'Austin Ford', leadId: 'george' },
    { id: 'braga', name: 'Braga Silva', leadId: null }, { id: 'ayden', name: 'Ayden Cole', leadId: 'braga' }, { id: 'seth', name: 'Seth Park', leadId: null }];
  const n = period === 'today' ? 1 : period === 'month' ? 11 : 30;
  const days: Record<string, DayUse> = {};
  for (let i = 0; i < n; i++) {
    const day = new Date(now - i * 86_400_000).toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
    days[day] = Object.fromEntries(agents.map((a, j) => {
      const dials = 40 + ((i * 7 + j * 13) % 90), mins = Math.round(dials * (0.6 + j / 10)), texts = 3 + ((i + j) % 9);
      return [a.id, { dials, calls: Math.round(dials / 4), mins, texts, carrier: { twilio: mins * RATES.twilio.min + texts * RATES.twilio.text, telnyx: j % 2 ? mins * 0.004 : 0 } }];
    }));
  }
  const keys = Object.keys(days).sort();
  const ai = Object.fromEntries([...agents.map((a, j) => [a.id, n * (0.4 + j * 0.15)] as const), ['_team', n * 0.3] as const]);
  return { period, from: keys[0], to: keys[keys.length - 1], days, missing: [], total: sumDays(Object.values(days)), agents, ai };
}

export function AgentCosts({ rep }: { rep: Report }) {
  const [period, setPeriod] = useState<Period>('month');
  const [data, setData] = useState<AgentsRep | null>(null);
  const [err, setErr] = useState('');
  useEffect(() => {
    let live = true; setErr('');
    (async () => {
      if (!LIVE) { setData(demoAgents(period, Date.now())); return; }
      const { data: s } = await db().auth.getSession();
      const r = await fetch(`/api/admin/costs/agents?period=${period}`, { headers: { Authorization: `Bearer ${s.session?.access_token ?? ''}` } });
      const j = await r.json().catch(() => ({})) as AgentsRep & { error?: string };
      if (!r.ok || j.error) throw new Error(j.error || `Error ${r.status}`);
      if (live) setData(j);
    })().catch(e => { if (live) setErr((e as Error).message); });
    return () => { live = false; };
  }, [period]);
  const carrier = rep.lines.filter(l => l.key === 'twilio' || l.key === 'telnyx');
  const pick = (l: Line) => (period === 'today' ? l.today : period === 'month' ? l.month : l.lastMonth);
  const bill = carrier.some(l => pick(l) != null) ? carrier.reduce((s, l) => s + (pick(l) ?? 0), 0) : null;
  const names = data ? teamNames(data.agents) : {};
  const ai = data?.ai ?? {};
  const rows0 = data ? split(data.total, bill, names) : [];
  // agents with only AI spend (no Dispatch calls) still get a row
  const rows = [...rows0, ...Object.keys(ai).filter(id => id !== '_team' && ai[id] >= 0.005 && !rows0.some(r => r.id === id))
    .map(id => ({ id, name: names[id]?.name ?? id, team: names[id]?.team ?? 'No team', use: blankUse(), list: 0, cost: 0, share: 0, perDial: null }))]
    .map(r => ({ ...r, ai: ai[r.id] ?? 0, all: r.cost + (ai[r.id] ?? 0) })).sort((a, b) => b.all - a.all);
  const teams = byTeam(rows).map(t => { const aiT = rows.filter(r => r.team === t.team).reduce((s, r) => s + r.ai, 0); return { ...t, ai: aiT, all: t.cost + aiT }; }).sort((a, b) => b.all - a.all);
  const teamAi = ai._team ?? 0;
  const listTotal = data ? Object.values(data.total).reduce((s, u) => s + listCost(u), 0) : 0;
  const scale = bill != null && listTotal > 0 ? bill / listTotal : 1;
  const dayRows = data ? Object.entries(data.days).sort((a, b) => b[0].localeCompare(a[0])).map(([day, u]) => {
    const t = Object.values(u).reduce((a, x) => addUse(a, x), blankUse());
    const top = Object.entries(u).sort((a, b) => listCost(b[1]) - listCost(a[1]))[0];
    return { day, t, est: Object.values(u).reduce((s, x) => s + listCost(x), 0) * scale, top: top ? names[top[0]]?.name ?? top[0] : '' };
  }) : [];
  const csv = () => {
    if (!data) return;
    const q = (v: string | number) => (/[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));
    const lines = [['Day', 'Agent', 'Team', 'Dials', 'Calls', 'Talk minutes', 'Texts', 'Est. cost'].join(',')];
    for (const [day, u] of Object.entries(data.days).sort()) for (const [id, x] of Object.entries(u))
      lines.push([day, names[id]?.name ?? id, names[id]?.team ?? '', x.dials, x.calls, x.mins, x.texts, (listCost(x) * scale).toFixed(2)].map(q).join(','));
    saveText(`dialer-costs-${data.from}-to-${data.to}.csv`, lines.join('\n'), 'text/csv');
  };
  const pct = (v: number) => `${Math.round(v * 100)}%`;
  return <>
    <Panel span={4} title="Costs by team and agent" meta={<span className="seg mini" role="group" aria-label="Period">
      {([['today', 'Today'], ['month', 'This month'], ['last', 'Last month']] as const).map(([k, l]) => <button key={k} className={period === k ? 'on' : ''} onClick={() => setPeriod(k)}>{l}</button>)}</span>}>
      {err ? <p className="hint">Could not load the dialer costs: {err}</p> : !data ? <p className="hint">Counting calls and texts… The first time counts each day once, then keeps it.</p> : <>
        <p className="hint">{bill != null ? <>Twilio + Telnyx bill for this period: <b>{money(bill)}</b>, split by each agent&rsquo;s dials, talk minutes and texts.</> : 'The carriers’ bill is not in yet, so these are list prices.'} Quo calls and texts are on Quo&rsquo;s flat plan and aren&rsquo;t counted here. AI is Claude&rsquo;s cost for each agent&rsquo;s call notes, briefs, coaching, emails and presentations{data.aiSince && data.from < data.aiSince ? <>, counted per agent from {new Date(`${data.aiSince}T12:00:00Z`).toLocaleDateString('en-US', { month: 'numeric', day: 'numeric', timeZone: 'UTC' })} on</> : ''}.{data.missing.length > 0 && <> Still counting {data.missing.length} older day{data.missing.length > 1 ? 's' : ''}: switch periods or reload in a minute.</>}</p>
        <div className="tscroll"><table className="rt costt">
          <thead><tr><th>Team</th><th className="num">Agents</th><th className="num">Dials</th><th className="num">Talk min</th><th className="num">Texts</th><th className="num">Dialer</th><th className="num">AI</th><th className="num">Total</th><th className="num">Dialer share</th></tr></thead>
          <tbody>{teams.map(t => <tr key={t.team}><td><b>{t.team}</b></td><td className="num">{t.agents}</td><td className="num">{t.dials.toLocaleString()}</td><td className="num">{t.mins.toLocaleString()}</td><td className="num">{t.texts.toLocaleString()}</td><td className="num">{money(t.cost)}</td><td className="num">{money(t.ai)}</td><td className="num"><b>{money(t.all)}</b></td><td className="num">{pct(t.share)}</td></tr>)}
            {teamAi >= 0.005 && <tr><td><b>Team-wide AI</b> <span className="muted">Playbook and other shared work</span></td><td /><td /><td /><td /><td className="num">—</td><td className="num">{money(teamAi)}</td><td className="num"><b>{money(teamAi)}</b></td><td /></tr>}
            {!teams.length && <tr><td colSpan={9} className="muted">No Dispatch calls or texts in this period.</td></tr>}</tbody>
        </table></div>
        {rows.length > 0 && <div className="tscroll"><table className="rt costt">
          <thead><tr><th>Agent</th><th>Team</th><th className="num">Dials</th><th className="num">Talk min</th><th className="num">Texts</th><th className="num">Dialer</th><th className="num">AI</th><th className="num">Total</th><th className="num">Dialer per dial</th></tr></thead>
          <tbody>{rows.map(r => <tr key={r.id}><td><b>{r.name}</b></td><td className="muted">{r.team}</td><td className="num">{r.use.dials.toLocaleString()}</td><td className="num">{r.use.mins.toLocaleString()}</td><td className="num">{r.use.texts.toLocaleString()}</td>
            <td className="num">{money(r.cost)}</td><td className="num">{money(r.ai)}</td><td className="num"><b>{money(r.all)}</b></td><td className="num muted">{r.perDial != null ? `$${r.perDial.toFixed(3)}` : '—'}</td></tr>)}</tbody>
        </table></div>}
      </>}
    </Panel>
    {data && dayRows.length > 1 && <Panel span={4} title="Daily record" meta={<button className="linkish" onClick={csv}>Export CSV (every agent, every day)</button>}>
      <div className="tscroll"><table className="rt costt">
        <thead><tr><th>Day</th><th className="num">Dials</th><th className="num">Talk min</th><th className="num">Texts</th><th className="num">Est. cost</th><th>Most use</th></tr></thead>
        <tbody>{dayRows.map(r => <tr key={r.day}><td>{new Date(`${r.day}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'short', month: 'numeric', day: 'numeric', timeZone: 'UTC' })}</td>
          <td className="num">{r.t.dials.toLocaleString()}</td><td className="num">{r.t.mins.toLocaleString()}</td><td className="num">{r.t.texts.toLocaleString()}</td><td className="num">{money(r.est)}</td><td className="muted">{r.top}</td></tr>)}</tbody>
      </table></div>
      <p className="hint">Each finished day is counted once and kept, so this record stays even after old call records are cleaned up. Est. cost spreads the period&rsquo;s bill over the days by use.</p>
    </Panel>}
  </>;
}
