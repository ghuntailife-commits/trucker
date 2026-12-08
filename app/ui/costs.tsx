'use client';
// Costs on Team (George, 2026-12-08), admin only: Twilio, Telnyx and Claude spend today / this month / last month,
// the month at today's pace, and the monthly bills George types in, so he can project what a month costs.
import { useEffect, useState } from 'react';
import { LIVE, db } from '../../src/live/supabase';
import { project, totals, type Bill, type Line } from '../../src/costs/costs';
import { Panel, Kpi } from './charts';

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
