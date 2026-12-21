'use client';
// Executive Home (George, 2026-12-20, "Executive + Blend"): the navy ALP panel (Month / Year / Custom), its three
// summaries (this week, month vs last month, tomorrow), the Today strip with targets, and the goal editor. The math is
// in src/home/exec.ts and src/home/alpRange.ts; everything here is real data passed in from the page.
import { useState, useRef, useEffect } from 'react';
import { TZ, TZ_ABBR } from './shared';
import { loadState, saveState } from '../../src/app-store/store';
import { alpRange, isoDay, dayStart, type RangeSale } from '../../src/home/alpRange';
import { weekCompare, monthCompare, prevMonthLine, yearSeries, pace, type YearMonth } from '../../src/home/exec';
import { prodMonth, productionWindow } from '../../src/rules/prodMonth';
import { addDays, startOfDay, parts } from '../../src/rules/time';
import type { Goals } from '../../src/team/goals';

const money = (n: number) => '$' + Math.round(n).toLocaleString('en-US');
const signed = (n: number) => (n >= 0 ? '+' : '−') + money(Math.abs(n));
const DAY = 86_400_000;
const fmt = (ms: number, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-US', { timeZone: TZ, ...o }).format(ms + 12 * 3_600_000);
const md = (ms: number) => fmt(ms, { month: 'short', day: 'numeric' });
const timeOf = (ms: number) => new Intl.DateTimeFormat('en-US', { timeZone: TZ, hour: 'numeric', minute: '2-digit' }).format(ms).replace(':00', '');
const spanDates = (a: number, b: number) => a === b ? md(a) : md(a) + ' – ' + md(b);
const salesText = (n: number) => n + (n === 1 ? ' sale' : ' sales');
const ordinal = (n: number) => n + (n % 10 === 1 && n % 100 !== 11 ? 'st' : n % 10 === 2 && n % 100 !== 12 ? 'nd' : n % 10 === 3 && n % 100 !== 13 ? 'rd' : 'th');
const reduce = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

export interface MonthDay { std: number; trial: number; daySales: number; dayAlp: number }

/** Counts up once to a new figure when `key` changes (an explicit range switch), ~400 ms; background updates jump. */
function useCountUp(value: number, key: string) {
  const [shown, setShown] = useState(value);
  const lastKey = useRef(key), from = useRef(value);
  useEffect(() => {
    if (lastKey.current === key || reduce()) { lastKey.current = key; from.current = value; setShown(value); return; }
    lastKey.current = key;
    const a = from.current, b = value, t0 = performance.now(); let raf = 0;
    const step = (t: number) => { const k = Math.min(1, (t - t0) / 400), e = 1 - (1 - k) ** 3; setShown(a + (b - a) * e); if (k < 1) raf = requestAnimationFrame(step); else from.current = b; };
    raf = requestAnimationFrame(step); return () => cancelAnimationFrame(raf);
  }, [value, key]);
  return shown;
}

/** A detail drawer: Escape or the backdrop closes it, and focus goes back to the button that opened it. */
function Drawer({ open, title, sub, onClose, children }: { open: boolean; title: string; sub?: string; onClose: () => void; children: React.ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null), back = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const d = ref.current; if (!d) return;
    if (open && !d.open) { back.current = document.activeElement as HTMLElement; d.showModal(); }
    if (!open && d.open) d.close();
  }, [open]);
  return <dialog ref={ref} className="xdrawer" aria-label={title} onClose={() => { onClose(); back.current?.focus?.(); }}
    onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
    <header><div><h3>{title}</h3>{sub && <small>{sub}</small>}</div><button className="xclose" onClick={onClose} aria-label="Close">✕</button></header>
    {children}
  </dialog>;
}

/** Round a top value up to a friendly axis step. */
function niceStep(max: number) {
  const raw = max / 5, mag = 10 ** Math.floor(Math.log10(Math.max(raw, 1)));
  return [1, 2, 2.5, 5, 10].map(m => m * mag).find(v => v >= raw) ?? raw;
}

/** Month to date: standard and trial ALP stacked, against an even pace to the goal. Hover or drag for each day. */
export function PaceChart({ days, goal, daysInMonth, label, start, soFar = 'Month so far', prev, prevLabel, H = 200 }: { days: MonthDay[]; goal: number; daysInMonth: number; label: string; start?: number; soFar?: string;
  /** Last period's running total by day, drawn as a solid line to compare (Executive Home, 2026-12-20). */
  prev?: { at: number; total: number }[]; prevLabel?: string; H?: number }) {
  // Short production months can also straddle two calendar months.
  const crossMonth = start != null && isoDay(start, TZ).slice(0, 7) !== isoDay(addDays(start, daysInMonth - 1, TZ), TZ).slice(0, 7);
  const long = daysInMonth > 31, hasGoal = goal > 0;
  const dayName = (n: number) => start ? new Intl.DateTimeFormat('en-US', { timeZone: TZ, month: 'long', day: 'numeric' }).format(start + (n - 1) * 86_400_000 + 12 * 3_600_000) : `${label} ${n}`;
  const dayNum = (n: number) => start ? new Intl.DateTimeFormat('en-US', long || crossMonth ? { timeZone: TZ, month: 'numeric', day: 'numeric' } : { timeZone: TZ, day: 'numeric' }).format(start + (n - 1) * 86_400_000 + 12 * 3_600_000) : String(n);
  const [hover, setHover] = useState<number | null>(null);
  const [keyboard, setKeyboard] = useState(false);
  const [explored, setExplored] = useState(false);
  useEffect(() => { if (hover !== null) setExplored(true); }, [hover]);
  // drawn at the real width on screen, so text is always true size (11px) and never scales up
  const box = useRef<HTMLDivElement>(null);
  const [W, setW] = useState(640);
  useEffect(() => {
    const el = box.current; if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(Math.max(280, Math.round(e.contentRect.width))));
    ro.observe(el); return () => ro.disconnect();
  }, []);
  const pad = { l: 44, r: 52, t: 12, b: 22 };
  const last = days.at(-1) ?? { std: 0, trial: 0, daySales: 0, dayAlp: 0 };
  const want = Math.max(goal, last.std + last.trial, prev?.at(-1)?.total ?? 0, 1) * 1.06;
  const step = niceStep(want), top = Math.ceil(want / step) * step;
  const x = (d: number) => pad.l + (d / daysInMonth) * (W - pad.l - pad.r);
  const y = (v: number) => H - pad.b - (v / top) * (H - pad.t - pad.b);
  const pts = (f: (d: MonthDay) => number) => [`${x(0)},${y(0)}`, ...days.map((v, i) => `${x(i + 1)},${y(f(v))}`)];
  const stdTop = pts(d => d.std), allTop = pts(d => d.std + d.trial);
  const base = `${x(days.length)},${y(0)} ${x(0)},${y(0)}`;
  const trialArea = [...allTop, ...[...stdTop].reverse()].join(' ');
  const ticks = Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step);
  const kfmt = (v: number) => v >= 1000 ? `$${(v / 1000).toLocaleString('en-US', { maximumFractionDigits: 1 })}k` : `$${v}`;
  const onMove = (e: React.PointerEvent<SVGRectElement>) => {
    const r = e.currentTarget.ownerSVGElement!.getBoundingClientRect();
    const vx = ((e.clientX - r.left) / r.width) * W;
    const d = Math.round(((vx - pad.l) / (W - pad.l - pad.r)) * daysInMonth);
    setHover(Math.max(1, Math.min(daysInMonth, d)));
  };
  const hd = hover != null ? days[hover - 1] : undefined;
  const paceAt = (d: number) => (goal * d) / daysInMonth;
  const tipLeft = hover != null ? (x(hover) / W) * 100 : 0;
  const every = Math.ceil(daysInMonth / 6);
  const candidates = (long ? Array.from({ length: 6 }, (_, i) => 1 + i * every) : [1, 5, 10, 15, 20, 25]).filter(d => daysInMonth - d > (long ? every / 2 : 2)).concat(daysInMonth);
  // Keep both endpoints, even on a narrow chart with a long date range.
  const gap = crossMonth || long ? 42 : 25;
  const xt = candidates.reduce<number[]>((kept, d) => {
    if (!kept.length || d === daysInMonth || (x(d) - x(kept[kept.length - 1]) >= gap && x(daysInMonth) - x(d) >= gap)) kept.push(d);
    return kept;
  }, []);
  return (
    <div className="pacewrap" ref={box}>
      <div className="plegend" aria-hidden="true">
        {hasGoal ? <span><i className="sw pace" />Even pace to your goal</span> : <span>Running total by day</span>}
        {prev && <span className="prevkey"><i className="sw prev" />{prevLabel ?? 'Last period'}</span>}
        <span className="phint" style={{ opacity: explored && !keyboard ? 0 : 1 }}>{keyboard ? '← → Explore days · Esc to clear' : 'Hover or tap a day'}</span>
      </div>
      <svg className="pace" width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" tabIndex={0}
        onKeyDown={e => {   // arrows walk the days, Home/End jump, Escape clears (consultant review 2026-12-20)
          const last = Math.max(1, days.length), cur = hover ?? last;
          const go = e.key === 'ArrowLeft' ? cur - 1 : e.key === 'ArrowRight' ? cur + 1 : e.key === 'Home' ? 1 : e.key === 'End' ? daysInMonth : null;
          if (e.key === 'Escape') { setHover(null); return; }
          if (go == null) return;
          e.preventDefault(); setHover(Math.max(1, Math.min(daysInMonth, go)));
        }}
        onFocus={e => setKeyboard(e.currentTarget.matches(':focus-visible'))}
        onBlur={() => { setKeyboard(false); setHover(null); }}
        aria-label={`${label} ALP so far: ${money(last.std + last.trial)} (${money(last.std)} standard, ${money(last.trial)} trial) ${hasGoal ? ` against a ${money(goal)} goal` : ''}`}>
        {ticks.map(t => <g key={t}><line x1={pad.l} x2={W - pad.r} y1={y(t)} y2={y(t)} className={t ? 'grid' : 'axis'} />
          <text x={pad.l - 8} y={y(t) + 4} textAnchor="end" className="tick">{kfmt(t)}</text></g>)}
        {hasGoal && <><line x1={pad.l} x2={W - pad.r} y1={y(goal)} y2={y(goal)} className="goalline" />
        <text x={W - pad.r + 6} y={y(goal) + 4} className="goallbl">Goal</text>
        <line x1={x(0)} y1={y(0)} x2={x(daysInMonth)} y2={y(goal)} className="paceline2" /></>}
        {prev && prev.length > 0 && <polyline className="prevline" pathLength={1} points={[`${x(0)},${y(0)}`, ...prev.slice(0, daysInMonth).map((p, i) => `${x(Math.min(i + 1, daysInMonth))},${y(p.total)}`)].join(' ')} />}
        {days.length > 0 && <g className="pdraw">
          <polygon points={`${stdTop.join(' ')} ${base}`} className="area std" />
          {last.trial > 0 && <polygon points={trialArea} className="area trial" />}
          <polyline points={stdTop.join(' ')} className="topline std" />
          {last.trial > 0 && <polyline points={allTop.join(' ')} className="topline trial" />}
          <circle cx={x(days.length)} cy={y(last.std + last.trial)} r={4.5} className={`alpdot ${last.trial > 0 ? "ontrial" : ""}`} />
        </g>}
        {xt.map(d => <text key={d} x={x(d)} y={H - 8} textAnchor="middle" className="tick">{dayNum(d)}</text>)}
        {hover != null && <g className="cross"><line x1={x(hover)} x2={x(hover)} y1={pad.t} y2={H - pad.b} />
          {hd && <circle cx={x(hover)} cy={y(hd.std + hd.trial)} r={4.5} className="alpdot" />}
          {hasGoal && <circle cx={x(hover)} cy={y(paceAt(hover))} r={3.5} className="pacedot" />}</g>}
        <rect x={pad.l} y={0} width={W - pad.l - pad.r} height={H} fill="transparent" style={{ touchAction: 'pan-y' }}
          onPointerMove={onMove} onPointerDown={onMove} onPointerLeave={() => setHover(null)} />
      </svg>
      {hover != null && (
        <div role="status" aria-live="polite" className={`ptip ${tipLeft > 60 ? 'left' : ''}`} style={{ left: tipLeft + '%' }}>
          <b>{dayName(hover)}</b>
          {hd ? <>
            <span>{hd.daySales ? `${hd.daySales} ${hd.daySales === 1 ? 'sale' : 'sales'} that day, ${money(hd.dayAlp)}` : 'No sales that day'}</span>
            <span className="row"><i className="sw std" />Standard<em>{money(hd.std)}</em></span>
            <span className="row"><i className="sw trial" />Trial<em>{money(hd.trial)}</em></span>
            <span className="row tot">{soFar}<em>{money(hd.std + hd.trial)}</em></span>
            {prev?.[hover - 1] && <span className="row prevrow">{prevLabel ?? 'Last period'} by then<em>{money(prev[hover - 1].total)}</em></span>}
            {hasGoal && <span className={hd.std + hd.trial >= paceAt(hover) ? 'up' : 'down'}>{money(Math.abs(hd.std + hd.trial - paceAt(hover)))} {hd.std + hd.trial >= paceAt(hover) ? 'ahead of' : 'behind'} pace</span>}
          </> : <span>{hasGoal ? `Pace by then: ${money(paceAt(hover))}` : 'Still to come'}</span>}
        </div>
      )}
    </div>
  );
}


type Mode = 'month' | 'year' | 'range';
interface View { mode: Mode; from: string; to: string; compare: boolean }

export interface ExecProps {
  agent: string;
  sales: RangeSale[];
  now: number;
  /** Production month to date (from the page), the same numbers as before. */
  monthDays: MonthDay[]; daysInMonth: number; monthStart?: number;
  goals: Goals;
  /** Save the viewed agent's goals; they are the agent's own to change (George, 2026-12-20). */
  setGoals: (g: Goals) => void;
  /** Tomorrow's active bookings, earliest first; null while the calendar is still loading. */
  tomorrow: { id: string; at: number; name: string; company: string }[] | null;
  onAppt: (id: string, at: number | null) => void;
  onResults: (range?: { from: number; to: number; label: string }) => void;
  priority?: number;
  onPriority?: () => void;
  onCalendar?: () => void;
  /** Open the goal editor (Month or Year asked for it). */
  onGoal: (which: 'month' | 'year') => void;
}

export function PeriodNav({ now, selected, select, context }: {
  now: number; selected: number | null; select: (value: number | null) => void; context: string;
}) {
  const period = productionWindow(now, selected, TZ);
  return <div className="period-nav" role="group" aria-label={context + ' production month'}>
    <button type="button" aria-label="Previous production month" onClick={() => select(period.prevStart)}>‹</button>
    <span aria-live="polite">{period.title}</span>
    <button type="button" aria-label="Next production month" disabled={period.current} onClick={() => select(period.next)}>›</button>
    {!period.current && <button type="button" onClick={() => select(null)}>Current</button>}
  </div>;
}

/** Navy ALP panel + the three summaries under it. */
export function ExecOverview(p: ExecProps) {
  const { sales, now } = p;
  const viewKey = `dispatch-homeview-${p.agent}`;
  const [v, setV] = useState<View>(() => ({ mode: 'month', from: isoDay(now - 29 * DAY, TZ), to: isoDay(now, TZ), compare: false }));
  const [explicit, setExplicit] = useState(0);   // bumps only on a person's switch (count-up key)
  // remembered per account (kv, the agent's own row), not per browser; Month until they pick something else
  useEffect(() => { let on = true; loadState<Partial<View>>(viewKey).then(s => { if (on && s && (s.mode === 'month' || s.mode === 'year' || s.mode === 'range'))
    setV(x => ({ ...x, ...s, compare: !!s.compare })); }); return () => { on = false; }; }, [viewKey]);
  const [selected, setSelected] = useState<number | null>(null);
  const pick = (c: Partial<View>) => { if (c.mode) setSelected(null); setV(x => { const n = { ...x, ...c }; saveState(viewKey, n); return n; }); setExplicit(k => k + 1); };
  const [drawer, setDrawer] = useState<null | 'week' | 'month' | 'tomorrow'>(null);
  const pm = productionWindow(now, v.mode === 'month' ? selected : null, TZ);
  const history = pm.current ? null : alpRange(sales, isoDay(pm.start, TZ), isoDay(pm.next - 1, TZ), now, TZ);
  const previous = prodMonth(pm.prevStart, TZ);
  const nav = <PeriodNav now={now} selected={selected} select={setSelected} context="ALP" />;
  const since = sales.length ? Math.min(...sales.map(s => s.at)) : null;
  const wk = weekCompare(sales, now, TZ), mo = monthCompare(sales, now, TZ);
  const tmr = addDays(startOfDay(now, TZ), 1, TZ);

  return <section className="hcard xover" aria-label="Production">
    <div className="xpanel">
      {v.mode === 'year' ? <YearView {...p} since={since} countKey={`y${explicit}`} onGoal={() => p.onGoal('year')} switcher={<Switch v={v} pick={pick} />} />
        : v.mode === 'range' ? <RangeView {...p} v={v} pick={pick} since={since} countKey={`r${explicit}`} switcher={<Switch v={v} pick={pick} />} />
        : history ? <Figures label="Closed production month" range={spanDates(pm.start, addDays(pm.next, -1, TZ))}
            shown={history.std + history.trial} std={history.std} trial={history.trial} pc={null} nav={nav}
            switcher={<Switch v={v} pick={pick} />}
            extra={<p className="closed-stats">{salesText(history.sales)} · {history.sales ? money((history.std + history.trial) / history.sales) + ' per sale' : 'No recorded sales'}</p>}
            chart={<>
              <div className="xctop">{since != null && since < pm.start && <button type="button" className="xcmp" aria-pressed={v.compare}
                onClick={() => pick({ compare: !v.compare })}>Compare {previous.label}</button>}</div>
              <PaceChart key={pm.start} days={history.shown} daysInMonth={pm.days} goal={0} label={pm.title} start={pm.start}
                soFar="Running ALP" H={190} prevLabel={previous.label}
                prev={v.compare && since != null && since < pm.start ? prevMonthLine(sales, pm.start, TZ) : undefined} />
              <div className="xcfoot"><small>{pm.days} production days</small>
                <button className="xlink" type="button" onClick={() => p.onResults({ from: pm.start, to: pm.next, label: pm.title })}>View results →</button></div>
            </>} />
        : <MonthView {...p} nav={nav} pmLabel={pm.label} compare={v.compare} toggleCompare={() => pick({ compare: !v.compare })} prevLabel={mo.prevLabel} prevKnown={mo.known}
            countKey={`m${explicit}`} onGoal={() => p.onGoal('month')} switcher={<Switch v={v} pick={pick} />} />}
    </div>
    {history && <div className="live-caption">Live overview · {md(now)}</div>}
    <div className="xsum">
      <button type="button" className="xs" onClick={() => setDrawer('week')} aria-haspopup="dialog">
        <span className="xsl">This week&rsquo;s ALP</span>
        <span className="xsn"><b>{money(wk.cur.alp)}</b>{wk.diff !== 0 && wk.pct != null && <em className={wk.diff >= 0 ? 'up' : 'down'}>{wk.diff >= 0 ? '↗' : '↘'} {Math.abs(wk.pct)}%</em>}</span>
        <small>{wk.cur.sales} {wk.cur.sales === 1 ? 'sale' : 'sales'} · {wk.diff === 0 ? 'Even with' : money(Math.abs(wk.diff)) + (wk.diff > 0 ? ' above' : ' below')} last week{wk.partial ? ' so far' : ''}</small>
        <span className="xbars" aria-hidden="true">{Array.from({ length: 7 }, (_, i) => { const d = wk.byDay[i], m = Math.max(1, ...wk.byDay.map(x => x.std + x.trial));
          return <i key={i} className={!d ? 'later' : i === wk.days - 1 ? 'now' : ''} style={{ height: d ? `${Math.max(6, ((d.std + d.trial) / m) * 100)}%` : '6%' }} />; })}</span>
      </button>
      <button type="button" className="xs" onClick={() => setDrawer('month')} aria-haspopup="dialog">
        <span className="xsl">{mo.label} vs {mo.prevLabel}</span>
        {mo.known ? <>
          <span className="xsn"><b className={mo.diff >= 0 ? '' : 'neg'}>{mo.diff === 0 ? 'Even' : signed(mo.diff)}</b>{mo.diff !== 0 && mo.pct != null && <em className={mo.diff >= 0 ? 'up' : 'down'}>{mo.diff >= 0 ? '+' : '−'}{Math.abs(mo.pct)}%</em>}</span>
          <small>{mo.opening ? `Day ${mo.day} · ${md(mo.through)} vs ${md(mo.prevThrough)}` : mo.carry || parts(mo.prevThrough, TZ).d !== parts(now, TZ).d ? `Through ${md(mo.through)} vs ${md(mo.prevThrough)}` : `${money(mo.cur.alp)} vs ${money(mo.prev.alp)} by the ${ordinal(parts(now, TZ).d)}`}</small>
        </> : <><span className="xsn"><b className="muted">—</b></span><small>No {mo.prevLabel} sales in Dispatch to compare</small></>}
        <Spark sales={sales} now={now} />
      </button>
      <button type="button" className="xs" onClick={() => setDrawer('tomorrow')} aria-haspopup="dialog">
        <span className="xsl">Tomorrow&rsquo;s appointments</span>
        {p.tomorrow == null ? <><span className="xsn"><b className="muted">…</b></span><small>Loading your calendar</small></>
          : <><span className="xsn"><b>{p.tomorrow.length}</b><span className="xsu">booked</span></span>
            <small>{p.tomorrow.length === 1 ? timeOf(p.tomorrow[0].at) : p.tomorrow.length ? `First at ${timeOf(p.tomorrow[0].at)} · Last at ${timeOf(p.tomorrow.at(-1)!.at)}` : 'Nothing booked yet'}</small></>}
        <span className="xcal" aria-hidden="true"><b>{fmt(tmr, { weekday: 'short' }).toUpperCase()}</b>{fmt(tmr, { day: 'numeric' })}</span>
      </button>
    </div>

    <Drawer open={drawer === 'week'} onClose={() => setDrawer(null)} title="This week's ALP"
      sub={`${spanDates(wk.from, addDays(wk.to, -1, TZ))}${wk.partial ? ' (so far)' : ''} vs ${spanDates(wk.prevFrom, addDays(wk.prevTo, -1, TZ))}`}>
      <table className="xtab"><thead><tr><th>Day</th><th>This week</th><th>Standard / Trial</th><th>Sales</th><th>Last week</th></tr></thead>
        <tbody>{wk.byDay.map((d, i) => { const pv = wk.prevByDay[i]; return <tr key={i}><td>{fmt(d.at, { weekday: 'short', month: 'short', day: 'numeric' })}</td>
          <td>{money(d.std + d.trial)}</td><td className="muted">{money(d.std)} / {money(d.trial)}</td><td>{d.sales}</td><td className="muted">{money(pv.std + pv.trial)}</td></tr>; })}</tbody>
        <tfoot><tr><td>Total</td><td>{money(wk.cur.alp)}</td><td className="muted">{money(wk.cur.std)} / {money(wk.cur.trial)}</td><td>{wk.cur.sales}</td><td className="muted">{money(wk.prev.alp)}</td></tr></tfoot></table>
      <p className="xnote">{wk.diff === 0 ? 'Even with the same days last week.' : wk.pct == null ? `${signed(wk.diff)} vs last week (nothing then to take a percent of).` : `${signed(wk.diff)} (${wk.diff >= 0 ? '+' : '−'}${Math.abs(wk.pct)}%) vs the same days last week.`}</p>
    </Drawer>
    <Drawer open={drawer === 'month'} onClose={() => setDrawer(null)} title={`${mo.label} vs ${mo.prevLabel}`}
      sub={`${spanDates(mo.from, mo.through)} vs ${spanDates(mo.prevFrom, mo.prevThrough)}`}>
      <div className="xpair">
        <div><span>{mo.label} so far</span><b>{money(mo.cur.alp)}</b><small>{money(mo.cur.std)} standard · {money(mo.cur.trial)} trial · {salesText(mo.cur.sales)}</small></div>
        <div><span>{mo.prevLabel} by then</span><b>{mo.known ? money(mo.prev.alp) : '—'}</b><small>{mo.known ? `${money(mo.prev.std)} standard · ${money(mo.prev.trial)} trial · ${salesText(mo.prev.sales)}` : 'Not in Dispatch'}</small></div>
      </div>
      <p className="xnote">{mo.opening ? 'Comparing equal numbers of production days. ' : mo.carry ? 'The prior period stays at the opening comparison until the calendar catches up. ' : ''}Each month runs from its production start, so {mo.label} counts from {md(mo.from)}. Last month stops at the end of {fmt(mo.prevThrough, { month: 'long', day: 'numeric' })}.</p>
      {mo.known && <button className="btn primary" onClick={() => { setDrawer(null); setSelected(null); pick({ mode: 'month', compare: true }); }}>Show {mo.prevLabel} on the chart</button>}
    </Drawer>
    <Drawer open={drawer === 'tomorrow'} onClose={() => setDrawer(null)} title="Tomorrow's appointments" sub={fmt(tmr, { weekday: 'long', month: 'long', day: 'numeric' }) + ' · ' + TZ_ABBR}>
      {p.tomorrow == null ? <p className="xnote">Still loading your calendar.</p> : p.tomorrow.length ? <ul className="xlist">{p.tomorrow.map(a =>
        <li key={a.id + a.at}><button onClick={() => { setDrawer(null); p.onAppt(a.id, a.at); }}><time>{timeOf(a.at)}</time><b>{a.name}</b><small>{a.company}</small><span>Open ›</span></button></li>)}</ul>
        : <><p className="xnote">Nothing booked for tomorrow yet.</p>
          <div className="xacts">
            {!!p.priority && p.onPriority && <button className="btn primary" onClick={() => { setDrawer(null); p.onPriority?.(); }}>Priority calls ({p.priority})</button>}
            {p.onCalendar && <button className="btn" onClick={() => { setDrawer(null); p.onCalendar?.(); }}>View calendar</button>}
          </div></>}
    </Drawer>
  </section>;
}

function Switch({ v, pick }: { v: View; pick: (c: Partial<View>) => void }) {
  return <div className="xswitch" role="group" aria-label="Period">
    {([['month', 'Month'], ['year', 'Year'], ['range', 'Custom']] as [Mode, string][]).map(([k, l]) =>
      <button key={k} type="button" aria-pressed={v.mode === k} onClick={() => v.mode !== k && pick({ mode: k })}>{l}</button>)}
  </div>;
}

/** Month: this production month's figures and chart (the same numbers Home always showed). */
function MonthView(p: Omit<ExecProps, 'onGoal'> & { nav: React.ReactNode; pmLabel: string; compare: boolean; toggleCompare: () => void; prevLabel: string; prevKnown: boolean; countKey: string; onGoal: () => void; switcher: React.ReactNode }) {
  const { now } = p, pm = prodMonth(now, TZ);
  const last = p.monthDays.at(-1) ?? { std: 0, trial: 0 };
  const alp = last.std + last.trial;
  const days = p.daysInMonth, elapsed = Math.min(days, pm.day), left = Math.max(0, days - elapsed + 1);
  const pc = pace(p.goals.goal, alp, elapsed, days, left);
  const shown = useCountUp(alp, p.countKey);
  const sales = p.sales.filter(s => s.at >= pm.start && s.at < pm.next).length;
  const prev = p.compare && p.prevKnown ? prevMonthLine(p.sales, now, TZ) : undefined;
  return <Figures nav={p.nav} label="Production ALP" range={`${md(pm.start)} – ${md(pm.next - DAY)}`} shown={shown} std={last.std} trial={last.trial}
    opening={elapsed === 1 && alp === 0 && parts(now, TZ).h < 12} pc={pc} goalWord="monthly" onGoal={p.onGoal} switcher={p.switcher}
    chart={<>
      <div className="xctop">{p.prevKnown && <button type="button" className="xcmp" aria-pressed={p.compare} onClick={p.toggleCompare}>Compare {p.prevLabel}</button>}</div>
      <PaceChart days={p.monthDays} goal={p.goals.goal ?? 0} daysInMonth={days} label={p.pmLabel} start={p.monthStart} prev={prev} prevLabel={p.prevLabel} H={190} />
      <div className="xcfoot"><small>{sales} {sales === 1 ? 'sale' : 'sales'}{sales ? ` · ${money(alp / sales)} per sale` : ''}{pc ? ` · pace over ${days} production days, ${md(pm.start)} – ${md(pm.next - DAY)}` : ''}</small>
        <button type="button" className="xlink" onClick={() => p.onResults()}>View results →</button></div>
    </>} />;
}

/** Year: production months of this production year, with its own yearly goal (never 12 × the monthly one). */
function YearView(p: Omit<ExecProps, 'onGoal'> & { since: number | null; countKey: string; onGoal: () => void; switcher: React.ReactNode }) {
  const y = yearSeries(p.sales, p.now, TZ, p.since);
  const pc = pace(p.goals.yearGoal, y.ytd.alp, y.elapsedDays, y.totalDays, y.daysLeft);
  const shown = useCountUp(y.ytd.alp, p.countKey);
  return <Figures label={`${y.y} ALP`} range={`${md(y.start)} – ${md(startOfDay(p.now, TZ))} · Year to date`} shown={shown} std={y.ytd.std} trial={y.ytd.trial}
    pc={pc} goalWord="yearly" onGoal={p.onGoal} switcher={p.switcher}
    chart={<>
      <div className="xctop" />
      <YearChart months={y.months} goal={p.goals.yearGoal ?? 0} now={p.now} />
      <div className="xcfoot"><small>{y.ytd.sales} {y.ytd.sales === 1 ? 'sale' : 'sales'} · 12 production months{pc ? ` · pace over ${y.totalDays} days` : ''}</small>
        <button type="button" className="xlink" onClick={() => p.onResults({ from: y.start, to: addDays(startOfDay(p.now, TZ), 1, TZ), label: y.y + ' YTD' })}>View results →</button></div>
    </>} />;
}

/** Custom: any two dates (George, 2026-12-20), no goal. */
function RangeView(p: Omit<ExecProps, 'onGoal'> & { v: View; pick: (c: Partial<View>) => void; since: number | null; countKey: string; switcher: React.ReactNode }) {
  const { now, v } = p, today = isoDay(now, TZ);
  const preset = (n: number) => ({ from: isoDay(now - (n - 1) * DAY, TZ), to: today });
  const pm = prodMonth(now, TZ), prev = prodMonth(pm.start - DAY, TZ);
  const presets: [string, { from: string; to: string }][] = [['7 days', preset(7)], ['30 days', preset(30)], ['90 days', preset(90)], ['Last month', { from: isoDay(prev.start, TZ), to: isoDay(pm.start - DAY, TZ) }]];
  const r = alpRange(p.sales, v.from, v.to, now, TZ);
  const tot = r ? r.std + r.trial : 0;
  const shown = useCountUp(tot, p.countKey + v.from + v.to);
  const sinceDay = p.since != null ? dayStart(isoDay(p.since, TZ), TZ) ?? p.since : null;
  const cmp = r && sinceDay != null && r.prevStart >= sinceDay;
  return <Figures label="Custom range" range={r ? `${md(r.start)} – ${md(r.start + (r.days - 1) * DAY)} · ${r.days} ${r.days === 1 ? 'day' : 'days'}` : 'Pick two dates'}
    shown={shown} std={r?.std ?? 0} trial={r?.trial ?? 0} pc={null} switcher={p.switcher}
    extra={<div className="xrange">
      <label>From<input type="date" value={v.from} max={v.to} onChange={e => e.target.value && p.pick({ from: e.target.value })} /></label>
      <label>To<input type="date" value={v.to} min={v.from} onChange={e => e.target.value && p.pick({ to: e.target.value })} /></label>
      <div className="xpre">{presets.map(([l, x]) => <button key={l} type="button" aria-pressed={x.from === v.from && x.to === v.to} onClick={() => p.pick(x)}>{l}</button>)}</div>
      {r && <small className="xrnote">{r.sales} {r.sales === 1 ? 'sale' : 'sales'}{cmp ? ` · ${signed(tot - r.prev)} vs the ${r.days} days before` : ''}</small>}
    </div>}
    chart={<>
      <div className="xctop" />
      {r ? <PaceChart key={v.from + v.to} days={r.shown} goal={0} daysInMonth={r.days} label="Range" start={r.start} soFar="Range so far" H={190} /> : null}
      <div className="xcfoot"><small>{sinceDay != null && r && r.start < sinceDay ? `Dispatch has sales from ${md(sinceDay)} on` : ''}</small>
        <button type="button" className="xlink" disabled={!r} onClick={() => r && p.onResults({ from: r.start, to: addDays(r.start, r.days, TZ), label: 'Custom' })}>View results →</button></div>
    </>} />;
}

/** The left side of the panel: label, big figure, pace, goal bar, split, and To goal / Daily need / Days left. */
function Figures({ nav, opening, label, range, shown, std, trial, pc, goalWord, onGoal, switcher, chart, extra }: { label: string; range: string; shown: number; std: number; trial: number;
  nav?: React.ReactNode; opening?: boolean; pc: ReturnType<typeof pace>; goalWord?: string; onGoal?: () => void; switcher: React.ReactNode; chart: React.ReactNode; extra?: React.ReactNode }) {
  const tot = std + trial, of = pc ? Math.max(pc.goal, tot) : Math.max(tot, 1);
  return <>
    <div className="xhead">
      <div>{nav}<h2>{label}</h2><small>{range}</small></div>
      <div className="xctl">{onGoal && <button type="button" className="xlink" onClick={onGoal}>{pc ? `Edit ${goalWord} goal` : `Set a ${goalWord} goal`}</button>}{switcher}</div>
    </div>
    <div className="xsheet">
      <div className="xfig">
        <b className="xbig" aria-live="off">{money(shown)}</b>
        {pc && (pc.surplus > 0 ? <span className="xpace up">Goal hit · {money(pc.surplus)} over</span>
          : !pc.toGo ? <span className="xpace up">Goal reached</span>
          : opening ? <span className="xpace up" title={money(pc.expected) + ' by the end of today'}>New month · {money(pc.dailyNeed)} daily target</span>
          : pc.ahead === 0 ? <span className="xpace up">On pace</span>
          : <span className={`xpace ${pc.ahead >= 0 ? 'up' : 'under'}`}>{money(Math.abs(pc.ahead))} {pc.ahead >= 0 ? 'ahead of' : 'behind'} today’s pace</span>)}
        {extra}
        {pc ? <div className="xgoal"><span>Goal {money(pc.goal)}</span><b>{pc.pct}%</b></div> : null}
        <div className="xbar" role="img" aria-label={`${money(std)} standard and ${money(trial)} trial${pc ? `, ${pc.pct}% of ${money(pc.goal)}` : ''}`}>
          <i className="std" style={{ width: `${(std / of) * 100}%` }} /><i className="trial" style={{ width: `${(trial / of) * 100}%` }} />
        </div>
        <div className="xleg"><span><i className="sw std" />Standard {money(std)}</span><span><i className="sw trial" />Trial {money(trial)}</span></div>
        {pc ? <div className="xstats">
          {pc.surplus > 0 ? <div><span>Over goal</span><b>{money(pc.surplus)}</b></div> : <div><span>To goal</span><b>{money(pc.toGo)}</b></div>}
          <div><span>Daily need</span><b>{pc.surplus > 0 || !pc.toGo ? '—' : money(pc.dailyNeed)}</b></div>
          <div><span>Days left</span><b>{pc.daysLeft}</b></div>
        </div> : onGoal ? <p className="xnogoal">No {goalWord} goal set, so there&rsquo;s no pace yet. <button type="button" className="xlink" onClick={onGoal}>Set one</button></p> : null}
      </div>
      <div className="xchart">{chart}</div>
    </div>
  </>;
}

/** Year chart: running ALP by production month against an even pace to the yearly goal. Months before Dispatch
 *  are shaded and labelled instead of reading as $0. Hover, tap or arrow keys for each month. */
function YearChart({ months, goal, now }: { months: YearMonth[]; goal: number; now: number }) {
  const box = useRef<HTMLDivElement>(null);
  const [W, setW] = useState(600), [hover, setHover] = useState<number | null>(null);
  useEffect(() => { const el = box.current; if (!el) return; const ro = new ResizeObserver(([e]) => setW(Math.max(280, Math.round(e.contentRect.width)))); ro.observe(el); return () => ro.disconnect(); }, []);
  const H = 190, pad = { l: 48, r: 44, t: 12, b: 24 };
  let run = 0; const cum = months.map(m => (m.future ? null : (run += m.alp)));
  const top0 = Math.max(goal, run, 1) * 1.08, step = niceStep(top0), top = Math.ceil(top0 / step) * step;
  const x = (i: number) => pad.l + (i / 12) * (W - pad.l - pad.r), y = (v: number) => H - pad.b - (v / top) * (H - pad.t - pad.b);
  const pts = cum.map((c, i) => (c == null ? null : `${x(i + 1)},${y(c)}`)).filter(Boolean) as string[];
  const firstKnown = months.findIndex(m => !m.before);
  const lastI = cum.findLastIndex(c => c != null);
  const kfmt = (v: number) => (v >= 1000 ? `$${(v / 1000).toLocaleString('en-US', { maximumFractionDigits: 0 })}k` : `$${v}`);
  const hm = hover != null ? months[hover] : null;
  return <div className="pacewrap" ref={box}>
    <div className="plegend" aria-hidden="true">{goal > 0 ? <span><i className="sw pace" />Even pace to your yearly goal</span> : <span>Running total by month</span>}<span className="phint">Hover or tap a month</span></div>
    <svg className="pace" width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" tabIndex={0} aria-label={`Year to date ${money(run)}${goal ? ` against a ${money(goal)} yearly goal` : ''}`}
      onKeyDown={e => { const c = hover ?? Math.max(0, lastI); const n = e.key === 'ArrowLeft' ? c - 1 : e.key === 'ArrowRight' ? c + 1 : e.key === 'Home' ? 0 : e.key === 'End' ? 11 : null;
        if (e.key === 'Escape') { setHover(null); return; } if (n == null) return; e.preventDefault(); setHover(Math.max(0, Math.min(11, n))); }}
      onBlur={() => setHover(null)}>
      {Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step).map(t => <g key={t}><line x1={pad.l} x2={W - pad.r} y1={y(t)} y2={y(t)} className={t ? 'grid' : 'axis'} />
        <text x={pad.l - 8} y={y(t) + 4} textAnchor="end" className="tick">{kfmt(t)}</text></g>)}
      {firstKnown > 0 && <g className="before"><rect x={x(0)} y={pad.t} width={x(firstKnown) - x(0)} height={H - pad.t - pad.b} />
        <text x={(x(0) + x(firstKnown)) / 2} y={H / 2} textAnchor="middle">Before Dispatch</text></g>}
      {goal > 0 && <><line x1={pad.l} x2={W - pad.r} y1={y(goal)} y2={y(goal)} className="goalline" /><text x={W - pad.r + 6} y={y(goal) + 4} className="goallbl">Goal</text>
        <line x1={x(0)} y1={y(0)} x2={x(12)} y2={y(goal)} className="paceline2" /></>}
      {pts.length > 0 && <g className="pdraw"><polygon className="area std" points={`${x(0)},${y(0)} ${pts.join(' ')} ${x(lastI + 1)},${y(0)}`} />
        <polyline className="topline std" points={`${x(0)},${y(0)} ${pts.join(' ')}`} />
        <circle className="alpdot" cx={x(lastI + 1)} cy={y(run)} r={4.5} /></g>}
      {months.map((m, i) => <text key={m.m} x={x(i + 0.5)} y={H - 8} textAnchor="middle" className={`tick${m.start <= now && now < m.next ? ' cur' : ''}`}>{m.label}</text>)}
      {hover != null && <line className="cross1" x1={x(hover + 1)} x2={x(hover + 1)} y1={pad.t} y2={H - pad.b} />}
      {months.map((m, i) => <rect key={m.m} x={x(i)} y={0} width={x(i + 1) - x(i)} height={H} fill="transparent" onPointerEnter={() => setHover(i)} onPointerDown={() => setHover(i)} onPointerLeave={() => setHover(null)} />)}
    </svg>
    {hm && <div role="status" aria-live="polite" className={`ptip ${hover! > 6 ? 'left' : ''}`} style={{ left: `${(x(hover! + 1) / W) * 100}%` }}>
      <b>{new Intl.DateTimeFormat('en-US', { month: 'long', timeZone: 'UTC' }).format(Date.UTC(2000, hm.m - 1, 15))}</b>
      <span>{md(hm.start)} – {md(hm.next - DAY)}</span>
      {hm.future ? <span>Still to come</span> : hm.before && !hm.sales ? <span>Before Dispatch: not in Dispatch</span> : <>
        <span className="row"><i className="sw std" />Standard<em>{money(hm.std)}</em></span>
        <span className="row"><i className="sw trial" />Trial<em>{money(hm.trial)}</em></span>
        <span className="row tot">{hm.sales} {hm.sales === 1 ? 'sale' : 'sales'}<em>{money(hm.alp)}</em></span>
        <span className="row">Year so far<em>{money(cum[hover!] ?? 0)}</em></span>
        {goal > 0 && <span className={(cum[hover!] ?? 0) >= (goal * (hover! + 1)) / 12 ? 'up' : 'down'}>Pace by then {money((goal * (hover! + 1)) / 12)}</span>}</>}
    </div>}
  </div>;
}

/** Tiny running-total line: this month against last month by day. */
function Spark({ sales, now }: { sales: RangeSale[]; now: number }) {
  const pm = prodMonth(now, TZ), prev = prevMonthLine(sales, now, TZ);
  const n = Math.round((pm.next - pm.start) / DAY), today = Math.min(n, pm.day);
  let run = 0; const cur = Array.from({ length: today }, (_, i) => { const a = pm.start + i * DAY; return (run += sales.filter(s => s.at >= a && s.at < a + DAY).reduce((t, s) => t + s.alp, 0)); });
  const len = Math.max(n, prev.length), top = Math.max(1, run, prev.at(-1)?.total ?? 0);
  const path = (v: number[]) => v.map((t, i) => `${((i + 1) / len) * 100},${30 - (t / top) * 28}`).join(' ');
  return <svg className="xspark" viewBox="0 0 100 32" preserveAspectRatio="none" aria-hidden="true">
    {prev.length > 0 && <polyline className="p" points={path(prev.map(p => p.total))} />}
    <polyline className="c" points={path(cur)} /></svg>;
}

/** Goals: each agent sets their own monthly and yearly goals and daily targets (George, 2026-12-20). Clearing the
 *  yearly goal never touches the monthly one. */
export function GoalDialog({ open, goals, onClose, onSave }: { open: null | 'month' | 'year'; goals: Goals; onClose: () => void; onSave: (g: Goals) => void }) {
  const [f, setF] = useState<Record<string, string>>({});
  useEffect(() => { if (open) setF({ goal: String(goals.goal ?? ''), yearGoal: goals.yearGoal ? String(goals.yearGoal) : '', dialGoal: String(goals.dialGoal ?? 100), presGoal: String(goals.presGoal ?? 2), bookGoal: String(goals.bookGoal ?? 3) }); }, [open]); // eslint-disable-line react-hooks/exhaustive-deps -- fill only when it opens, so a background refresh never wipes what is being typed
  const num = (k: string) => Math.round(Number(String(f[k] ?? '').replace(/[$,\s]/g, '')));
  const bad = (k: string, min: number) => f[k] !== '' && !(num(k) >= min);
  const err = bad('goal', 1) || bad('yearGoal', 0) || bad('dialGoal', 1) || bad('presGoal', 1) || bad('bookGoal', 1);
  const field = (k: string, l: string, hint?: string, money = false) => <label className="xfield"><span>{l}</span>
    <input inputMode="numeric" value={f[k] ?? ''} onChange={e => setF(x => ({ ...x, [k]: e.target.value }))} placeholder={money ? '$' : ''} aria-invalid={bad(k, k === 'yearGoal' ? 0 : 1)} />
    {hint && <small>{hint}</small>}</label>;
  return <Drawer open={!!open} onClose={onClose} title="Your goals" sub="Saved to your account. Changing one goal never clears another.">
    <form className="xgoals" onSubmit={e => { e.preventDefault(); if (err) return;
      const g: Goals = { yearGoal: f.yearGoal === '' ? 0 : num('yearGoal') };
      for (const k of ['goal', 'dialGoal', 'presGoal', 'bookGoal'] as const) if (f[k] !== '') g[k] = num(k);
      onSave(g); }}>
      {field('goal', 'Monthly ALP goal', 'Each production month.', true)}
      {field('yearGoal', 'Yearly ALP goal', 'Its own number, not 12 × the monthly goal. Leave blank for none.', true)}
      <div className="xtrip">{field('dialGoal', 'Dials a day')}{field('presGoal', 'Presentations a day')}{field('bookGoal', 'Booked a day')}</div>
      {err && <p className="xerr">Use whole numbers.</p>}
      <div className="xact"><button type="button" className="btn" onClick={onClose}>Cancel</button><button type="submit" className="btn primary" disabled={err}>Save goals</button></div>
    </form>
  </Drawer>;
}

/** Today strip (Executive Home): dials and presentations against the agent's daily targets, the rest as counts.
 *  Booked today and presented today stay separate. The queue is one click away. */
export function TodayStrip({ s, dialGoal, presGoal, go, onGoals }: { s: { dials: number; connects: number; scheduled: number; presented: number; sold: number; left: number };
  dialGoal: number; presGoal: number; go: (p: 'today' | 'appts' | 'results') => void; onGoals?: () => void }) {
  const ticks = (v: number, of: number, n: number) => <span className="xticks" aria-hidden="true">{Array.from({ length: n }, (_, i) => <i key={i} className={v >= ((i + 1) * of) / n ? 'on' : ''} />)}</span>;
  return <section className="hcard xtoday" aria-label="Today">
    <div className="xtt"><h2>Today</h2><button type="button" className="xlink" onClick={() => go('today')}>Queue →</button>
      {onGoals && <button type="button" className="xlink xedit" onClick={onGoals}>Targets</button>}</div>
    <div className="xm">
      <button type="button" onClick={() => go('today')} title={`Daily target ${dialGoal} dials`}><small>Dials</small><b>{s.dials.toLocaleString('en-US')}<span> / {dialGoal}</span></b>{ticks(s.dials, dialGoal, 20)}</button>
      <button type="button" onClick={() => go('today')}><small>Connects</small><b>{s.connects}</b></button>
      <button type="button" onClick={() => go('appts')} title="Appointments booked today"><small>Booked</small><b>{s.scheduled}</b></button>
      <button type="button" onClick={() => go('appts')} title={`Presentations held today · target ${presGoal}`}><small>Presented</small><b>{s.presented}<span> / {presGoal}</span></b>{ticks(s.presented, presGoal, Math.min(10, Math.max(1, presGoal)))}</button>
      <button type="button" className="sold" onClick={() => go('results')}><small>Sold</small><b>{s.sold}</b></button>
      <button type="button" onClick={() => go('today')}><small>To dial</small><b>{s.left.toLocaleString('en-US')}</b></button>
    </div>
  </section>;
}
