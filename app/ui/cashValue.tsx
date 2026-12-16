'use client';
// Cash value calculator (George, 2026-12-16): like SaleBase's, but on AIL's own 2025 rate book and guaranteed values.
// Opens empty from the profile menu, or prefilled from a contact (name, age from the DOB) or a sale (face, premium).
import { useMemo, useState } from 'react';
import { cashValues, MODE_NAME, PLAN_NAME, type CvRow, type Mode, type Sex } from '../../src/calc/cashValue';
import { Dialog } from './shared';

export interface CvPrefill { name?: string; age?: number; face?: number; premium?: number }
const $0 = (n: number) => '$' + Math.round(n).toLocaleString('en-US');
const $2 = (n: number) => '$' + n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const num = (s: string) => { const n = Number(s.replace(/[$,\s]/g, '')); return s.trim() && Number.isFinite(n) ? n : NaN; };

export function CashValueDialog({ prefill, onClose, say }: { prefill?: CvPrefill; onClose: () => void; say?: (m: string) => void }) {
  const [name, setName] = useState(prefill?.name ?? '');
  const [sex, setSex] = useState<Sex>('M');
  const [tob, setTob] = useState(false);
  const [age, setAge] = useState(prefill?.age != null ? String(prefill.age) : '');
  const [face, setFace] = useState(prefill?.face ? String(prefill.face) : '15000');
  const [mode, setMode] = useState<Mode>('mbd');
  const [prem, setPrem] = useState(prefill?.premium ? prefill.premium.toFixed(2) : '');
  const [proj, setProj] = useState('');
  const a = Math.floor(num(age)), f = num(face), p = num(prem);
  const r = useMemo(() => (Number.isFinite(a) && Number.isFinite(f) ? cashValues({ age: a, sex, tobacco: tob, face: f, mode, premium: p > 0 ? p : undefined }) : null), [a, f, sex, tob, mode, p]);
  const ok = r && !('why' in r) ? r : null;
  const pAge = Math.floor(num(proj));
  const marks = useMemo(() => {
    const m: { label: string; row: CvRow }[] = [];
    if (!ok) return m;
    const add = (label: string, row?: CvRow) => { if (row && !m.some(x => x.row.year === row.year)) m.push({ label, row }); };
    for (const y of [5, 10, 20]) add(`Year ${y}`, ok.rows.find(x => x.year === y));
    for (const g of [65, 70]) add(`Age ${g}`, ok.rows.find(x => x.age === g));
    if (Number.isFinite(pAge)) add(`Age ${pAge}`, ok.rows.find(x => x.age === pAge));
    return m.sort((x, y) => x.row.year - y.row.year);
  }, [ok, pAge]);
  const copy = () => {
    if (!ok) return;
    const lines = [`${name ? name + ' · ' : ''}${PLAN_NAME[ok.plan]} ${$0(f)} · ${$2(ok.premium)} ${MODE_NAME[mode].toLowerCase()}`,
      ...marks.map(x => `${x.label} (age ${x.row.age}): paid in ${$0(x.row.paid)}, cash value ${$0(x.row.cv)}, paid-up ${$0(x.row.pu)}`),
      'Guaranteed values, AIL 2025 rate book.'];
    void navigator.clipboard?.writeText(lines.join('\n')).then(() => say?.('Copied'));
  };
  return (
    <Dialog title={`Cash value${name ? ' · ' + name : ''}`} onClose={onClose} wide="x">
      <div className="cvgrid">
        <label>Client<input value={name} onChange={e => setName(e.target.value)} placeholder="Optional" /></label>
        <label>Sex<span className="seg mini">{(['M', 'F'] as const).map(s => <button key={s} className={sex === s ? 'on' : ''} onClick={() => setSex(s)}>{s === 'M' ? 'Male' : 'Female'}</button>)}</span></label>
        <label>Tobacco<span className="seg mini">{[false, true].map(t => <button key={String(t)} className={tob === t ? 'on' : ''} onClick={() => setTob(t)}>{t ? 'Tobacco' : 'No tobacco'}</button>)}</span></label>
        <label>Issue age<input inputMode="numeric" value={age} onChange={e => setAge(e.target.value)} placeholder="0 to 80" /></label>
        <label>Face amount<input inputMode="numeric" value={face} onChange={e => setFace(e.target.value)} /></label>
        <label>Premium mode<select value={mode} onChange={e => setMode(e.target.value as Mode)}>{(Object.keys(MODE_NAME) as Mode[]).map(m => <option key={m} value={m}>{MODE_NAME[m]}</option>)}</select></label>
        <label>Premium<input inputMode="decimal" value={prem} onChange={e => setPrem(e.target.value)} placeholder={ok ? $2(ok.premium) + ' (rate book)' : 'From the rate book'} /></label>
        <label>Projected age<input inputMode="numeric" value={proj} onChange={e => setProj(e.target.value)} placeholder="Optional, e.g. 85" /></label>
      </div>
      {r && 'why' in r && <p className="hint warn">{r.why}</p>}
      {!r && <p className="hint">Type the client&apos;s age to see their guaranteed cash value.</p>}
      {ok && <>
        <p className="cvsum"><b>{PLAN_NAME[ok.plan]}</b> · {$0(f)} · <b>{$2(ok.premium)}</b> {MODE_NAME[mode].toLowerCase()}
          <span className="hint"> · ${ok.rate.toFixed(2)} a year per $1,000{tob && a < 18 ? ' · children have one rate' : ''}{p > 0 ? ' · your premium' : ''}</span></p>
        <table className="cvtab"><thead><tr><th></th><th>Age</th><th>Paid in</th><th>Cash value</th><th>Paid-up</th><th>Death benefit</th></tr></thead>
          <tbody>{marks.map(x => <tr key={x.row.year}><th>{x.label}</th><td>{x.row.age}</td><td>{$0(x.row.paid)}</td><td><b>{$0(x.row.cv)}</b></td><td>{$0(x.row.pu)}</td><td>{$0(f)}</td></tr>)}</tbody></table>
        <CvChart rows={ok.rows.filter(x => x.age <= Math.max(100, Number.isFinite(pAge) ? pAge : 0))} face={f} />
        <p className="hint">Guaranteed values from AIL&apos;s 2025 rate book (2017 CSO, 4.5%). Paid-up is the whole life the cash value buys with no more premiums. Values are at the end of each policy year.</p>
        <div className="row2 dlfoot"><span /><span><button className="btn" onClick={copy}>Copy for the client</button> <button className="btn primary" onClick={onClose}>Done</button></span></div>
      </>}
    </Dialog>
  );
}

/** Paid in vs cash value by policy year on one dollar axis; point at it for any year. */
function CvChart({ rows, face }: { rows: CvRow[]; face: number }) {
  const [hov, setHov] = useState<number | null>(null);
  if (rows.length < 2) return null;
  const W = 1100, H = 300, L = 56, R = 12, T = 12, B = 26;
  const max = Math.max(face, ...rows.map(x => Math.max(x.paid, x.cv))) * 1.05;
  const x = (i: number) => L + (i / (rows.length - 1)) * (W - L - R), y = (v: number) => T + (1 - v / max) * (H - T - B);
  const path = (k: 'paid' | 'cv') => rows.map((r, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(r[k]).toFixed(1)}`).join('');
  const step = max > 40000 ? 10000 : max > 8000 ? 2000 : 500;
  const ticks = Array.from({ length: Math.floor(max / step) + 1 }, (_, i) => i * step).filter((_, i, all) => all.length <= 7 || i % 2 === 0);
  const every = rows.length > 60 ? 10 : 5;
  const h = hov != null ? rows[hov] : null;
  return (
    <div className="cvchart">
      <div className="cvleg"><span><i style={{ background: 'var(--k1)' }} />Paid in</span><span><i style={{ background: 'var(--s-sold)' }} />Cash value</span><span><i className="dash" />Face amount</span></div>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Paid in and cash value by year"
        onMouseLeave={() => setHov(null)}
        onMouseMove={e => { const b = e.currentTarget.getBoundingClientRect(); const px = (e.clientX - b.left) / b.width * W; setHov(Math.max(0, Math.min(rows.length - 1, Math.round((px - L) / (W - L - R) * (rows.length - 1))))); }}>
        {ticks.map(t => <g key={t}><line x1={L} x2={W - R} y1={y(t)} y2={y(t)} stroke="var(--line2)" /><text x={L - 6} y={y(t) + 4} textAnchor="end" className="cvax">{t ? `$${(t / 1000).toLocaleString('en-US')}k` : '$0'}</text></g>)}
        {rows.map((r, i) => r.year % every === 0 && <text key={r.year} x={x(i)} y={H - 8} textAnchor="middle" className="cvax">{r.age}</text>)}
        <line x1={L} x2={W - R} y1={y(face)} y2={y(face)} stroke="var(--faint)" strokeDasharray="4 4" />
        <path d={path('paid')} fill="none" stroke="var(--k1)" strokeWidth={2} />
        <path d={path('cv')} fill="none" stroke="var(--s-sold)" strokeWidth={2} />
        {h && hov != null && <g><line x1={x(hov)} x2={x(hov)} y1={T} y2={H - B} stroke="var(--muted)" strokeWidth={1} />
          <circle cx={x(hov)} cy={y(h.paid)} r={4} fill="var(--k1)" stroke="var(--panel)" strokeWidth={2} />
          <circle cx={x(hov)} cy={y(h.cv)} r={4} fill="var(--s-sold)" stroke="var(--panel)" strokeWidth={2} /></g>}
      </svg>
      <div className="cvtip">{h ? <>Age {h.age} (year {h.year}) · paid in <b>{$0(h.paid)}</b> · cash value <b>{$0(h.cv)}</b> · paid-up {$0(h.pu)}</> : 'Point at the chart for any year. Ages run along the bottom.'}</div>
    </div>
  );
}
