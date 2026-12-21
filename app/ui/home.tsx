'use client';
// Home (George, 2026-11-26): the daily production note front and center, then cards with what matters today.
import { useState, useRef, useEffect, useLayoutEffect } from 'react';
import type { Page } from '../../src/team/agents';
import type { DailyNote } from '../../src/home/dailyNote';
import type { CoachNote } from '../../src/team/coaching';
import { NAV_ICON } from './sidebar';
import type { Recent } from '../../src/home/recent';
import { rankBoard, rankMonth, monthTotal, metricValue, MONTH_METRICS, CLOSE_MIN_PRES, initials, isLive, type BoardRow, type MonthMetric } from '../../src/team/board';
import { productionWindow } from '../../src/rules/prodMonth';
import { Dialog, TZ } from './shared';
import type { WeekDay } from '../../src/home/glance';
import type { RangeSale } from '../../src/home/alpRange';
import { PeriodNav, ExecOverview, TodayStrip, GoalDialog, PaceChart, type MonthDay } from './homeExec';
import type { Goals } from '../../src/team/goals';

const money = (n: number) => '$' + Math.round(n).toLocaleString('en-US');
const Icon = ({ p }: { p: Page }) => <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={NAV_ICON[p]} /></svg>;

export interface HomeAppt { id: string; at: number | null; name: string; company: string; pill: string; tone: string; confirmed?: boolean; open?: boolean }
export interface HomeProps {
  note: DailyNote;
  stats: { dials: number; connects: number; scheduled: number; presented: number; sold: number; left: number };
  appts: HomeAppt[];
  waiting: { callbacks: number; followUps: number; noShows: number; newNumbers: number };
  coach: CoachNote | null;
  health: { fix: number; check: number };
  sheet: { waiting: number; look: number; needs: number };
  wins: { id: string; name: string; alp: number; at: number }[];
  /** Recent news: deliveries, bookings, sales (George, 2026-11-27). */
  recent: Recent[];
  /** Live sales with likes and comments (George, 2026-11-30). */
  salesCard?: React.ReactNode;
  ago: (ms: number) => string;
  /** Running standard and trial ALP at the end of each day this month so far. */
  monthDays: MonthDay[];
  /** Every sale as (counts-at, ALP, trial?) for the custom range on the ALP panel (George, 2026-12-20). */
  alpSales?: RangeSale[];
  /** When the production month started (day 1 of the chart), so each day shows its real date. */
  monthStart?: number;
  /** When nothing is left today: the next day's appointments and its label. */
  nextAppts: HomeAppt[]; nextLabel: string;
  daysInMonth: number;
  go: (p: Page) => void;
  onPriority?: () => void;
  onQueue?: (filter: 'Callback' | 'FollowUp' | 'NoShow' | 'NewNumber') => void;
  onResults?: (range?: { from: number; to: number; label: string }) => void;
  openHealth: () => void;
  onDial: (id: string) => void;
  /** appointments open their card on the Appointments page (George, 2026-11-27) */
  onAppt?: (id: string, at: number | null) => void;
  timeOnly: (ms: number) => string;
  md: (ms: number) => string;
  /** Top dialers today: everyone's numbers (George, 2026-11-28). */
  board?: { loadRanking?: (from: number, to: number) => Promise<BoardRow[]>; rows: BoardRow[]; me: string; day: number; now: number; photos?: Record<string, string> };
  /** Executive Home (George, 2026-12-20): the viewed agent, their goals, tomorrow's bookings, priority calls. */
  exec?: { agent: string; goals: Goals; setGoals: (g: Goals) => void; tomorrow: { id: string; at: number; name: string; company: string }[] | null; priority: number; dateLine: string };
  glance?: HomeGlance;
}

/** Start my day, streak and targets, week ahead (George, 2026-12-20: Home ideas 1, 4 and 6). */
export interface HomeGlance {
  streak: { days: number; today: boolean };
  dialGoal: number; bookGoal: number;
  week: WeekDay[];
  callbacks: number;
  nextAppt: { at: number; name: string } | null;
  /** Admin and leaders set an agent's targets. */
  setGoals?: (dials: number, booked: number) => void;
}

export type { MonthDay };

/** One day's appointments. The next one coming up is marked (consultant review 2026-12-20); a long list opens in place. */
function ApptList({ list, h, next }: { list: HomeAppt[]; h: HomeProps; next?: string }) {
  const [all, setAll] = useState(false);
  const shown = all ? list : list.slice(0, 6);
  return <><ul className="hlist">{shown.map((a, i) => { const isNext = next === a.id + '@' + a.at;
    const mins = a.at == null ? null : Math.ceil((a.at - (h.board?.now ?? Date.now())) / 60000);
    const timing = mins == null || mins > 60 ? 'Next' : mins <= 0 ? 'Due now' : 'In ' + mins + ' min';
    return <li key={a.id + i} className={isNext ? 'next' : ''}><button onClick={() => (h.onAppt ? h.onAppt(a.id, a.at ?? null) : h.onDial(a.id))}><span className="t">{a.at ? h.timeOnly(a.at) : '—'}</span><b>{a.name}</b><small>{a.company}</small>
      <span className="appointment-flags">{isNext && <span className="spill nextpill">{timing}</span>}
        {a.pill && <span className={`spill ${a.tone}`}>{a.pill}</span>}</span></button></li>; })}</ul>
    {list.length > 6 && <button className="linkish hmore" aria-expanded={all} onClick={() => setAll(v => !v)}>{all ? 'Show fewer' : `See all ${list.length} appointments`}</button>}</>;
}

export function HomePage(h: HomeProps) {
  const recentGroups: (Recent & { count: number })[] = [];
  for (const r of h.recent) {
    const last = recentGroups.at(-1);
    if (last && last.text === r.text && last.sub === r.sub && last.go === r.go &&
        last.mine === r.mine && last.tone === r.tone && h.ago(last.at) === h.ago(r.at)) last.count++;
    else if (recentGroups.length < 8) recentGroups.push({ ...r, count: 1 });
    else break;
  }
  const { note, stats: s } = h, m = note.month;
  const g = Math.max(m.goal, 1), stdW = Math.min(100, (m.std / g) * 100), trialW = Math.min(100 - stdW, (m.trial / g) * 100);
  const narrow = useNarrow(915);
  const [goalOpen, setGoalOpen] = useState<null | 'month' | 'year'>(null);
  const now = h.board?.now ?? Date.now();
  // the first appointment still to come (today, else the next booked day) gets the "Next" mark
  const up = h.appts.find(a => a.open !== false && a.at != null && a.at >= now - 15 * 60_000 && a.tone !== 'green' && a.tone !== 'violet') ?? (h.appts.some(a => a.open !== false && (a.at ?? 0) >= now) ? undefined : h.nextAppts[0]);
  const [chooseAt, setChooseAt] = useState<number | null>(null);
  const activeToday = h.appts.filter(a => a.open !== false && a.at != null && a.tone !== 'green' && a.tone !== 'violet');
  const shortcut = up && h.appts.includes(up) ? up : activeToday.find(a => a.at! < now);
  const atTime = (at: number | null) => activeToday.filter(a => a.at === at).sort((a,b) => Number(!!b.confirmed) - Number(!!a.confirmed));
  const group = atTime(shortcut?.at ?? null);
  const choices = atTime(chooseAt);
  const openSlot = (a: HomeAppt) => { setChooseAt(null); if (h.onAppt) h.onAppt(a.id, a.at); else h.go('appts'); };
  const nextKey = up ? up.id + '@' + up.at : undefined;

  const hero = <section className="hcard note" key="hero">
    <div className={`ntheme ${note.theme.tone}`}><span className="tchip">{note.theme.name}</span><p>{note.theme.message}</p></div>
    <div className="nhello"><h1>{note.hello}</h1>
      <button className="btn primary nopen" onClick={() => h.go('today')} title="Opens Today. Nothing dials until you press Call."><Icon p="phone" />Open dialer</button></div>
    <MorningWisdom w={note.quote} />
    <div className="nhead"><b className={m.alp >= m.goal && m.goal ? 'green' : ''}>{money(m.alp)}</b>
      <span>{m.label} so far · <em>{m.pct}%</em> of your {money(m.goal)} goal · {m.daysLeft} {m.daysLeft === 1 ? 'day' : 'days'} left</span></div>
    <div className="goalbar" role="img" aria-label={`${m.pct}% of the monthly goal: ${money(m.std)} standard and ${money(m.trial)} trial`}>
      <i className="std" style={{ width: stdW + '%' }} />
      {m.trial > 0 && <i className="trial" style={{ width: trialW + '%' }} />}
    </div>
    <div className="glegend"><span><i className="sw std" />Standard {money(m.std)}</span><span><i className="sw trial" />Trial {money(m.trial)}</span>
      <span className="gpct">{m.pct}% of {money(m.goal)}</span></div>
    <PaceChart days={h.monthDays} goal={m.goal} daysInMonth={h.daysInMonth} label={m.label} start={h.monthStart} />
    <div className="ntiles" style={{ gridTemplateColumns: `repeat(${note.tiles.length === 4 ? 2 : 3}, minmax(0, 1fr))` }}>
      {note.tiles.map(t => <button key={t.key} type="button" className={`ntile ${t.tone ?? ''}`} title={`Open ${TILE_PAGE[t.key]?.[1] ?? 'Results'}`}
        onClick={() => h.go(TILE_PAGE[t.key]?.[0] ?? 'results')}><span>{t.label}<i aria-hidden>›</i></span><b>{t.big}</b><small>{t.sub}</small></button>)}
    </div>
    <div className="nbtns"><button className="linkish nres" onClick={() => h.go('results')}>See results →</button></div>
  </section>;

  const today = <section className="hcard today" key="today">
    <header><Icon p="today" /><h2>Today</h2><button className="linkish" onClick={() => h.go('today')}>Open</button></header>
    <div className="hstats">
      {([['Left to dial', s.left], ['Dials', s.dials], ['Connects', s.connects], ['Booked', s.scheduled], ['Presented', s.presented], ['Sold', s.sold]] as [string, number][])
        .map(([l, v]) => <div key={l}><span>{l}</span><b>{v.toLocaleString('en-US')}</b></div>)}
    </div>
  </section>;

  const appts = <section className="hcard appts" key="appts">
    <header><Icon p="appts" /><h2>Appointments today</h2><button className="linkish" onClick={() => h.go('appts')}>Open</button></header>
    {h.appts.length ? <ApptList list={h.appts} h={h} next={nextKey} /> : <p className="hint">Nothing booked today.</p>}
    {h.nextAppts.length > 0 && <>
      <div className="nextday">{h.nextLabel} · {h.nextAppts.length} booked</div>
      <ApptList list={h.nextAppts} h={h} next={nextKey} />
    </>}
  </section>;

  const week = h.glance ? <WeekAhead key="week" week={h.glance.week} go={() => h.go('appts')} /> : null;
  const dial = h.board ? <DialBoard key="dial" {...h.board} /> : null;

  const waiting = <section className="hcard waiting" key="waiting">
    <header><Icon p="today" /><h2>Waiting on Today</h2></header>
    <div className="wgrid">
      {([['Callbacks', h.waiting.callbacks, 'amber'], ['Follow-ups', h.waiting.followUps, 'violet'], ['No-shows', h.waiting.noShows, 'red'], ['New numbers', h.waiting.newNumbers, 'blue']] as [string, number, string][])
        .map(([l, v, t], i) => <button key={l} className={`w-${t}`} onClick={() => h.onQueue ? h.onQueue((['Callback','FollowUp','NoShow','NewNumber'] as const)[i]) : h.go('today')}><b>{v}</b><span>{l}</span></button>)}
    </div>
  </section>;

  const coach = h.coach && !h.coach.quiet ? <section className="hcard coach" key="coach">
    <header><Icon p="results" /><h2>This week&rsquo;s focus</h2></header>
    <b className="ftitle">{h.coach.focus.title}</b>
    <p>{h.coach.focus.why}</p>
    {h.coach.bestTime && <p className="hint">{h.coach.bestTime}</p>}
  </section> : null;

  const sales = h.salesCard ? <div className="hsales" key="sales">{h.salesCard}</div> : null;
  const alpBoard = h.board ? <AlpBoard key="alpb" {...h.board} /> : null;

  const recent = <section className="hcard recent" key="recent">
    <header><Icon p="team" /><h2>Recent</h2><span className="hint">The whole team</span></header>
    {h.recent.length ? <ul className="rfeed">{recentGroups.map((r, i) => <li key={i} className={r.mine ? 'mine' : ''}><button onClick={() => r.go && h.go(r.go)}>
      <i className={`dot ${r.tone}`} /><b>{r.text}{r.count > 1 && ` ×${r.count}`}</b>{r.sub && <small>{r.sub}</small>}<span className="t">{h.ago(r.at)}</span></button></li>)}</ul>
      : <p className="hint">Nothing new this week yet.</p>}
  </section>;

  const wins = <section className="hcard wins" key="wins">
    <header><Icon p="results" /><h2>Recent sales</h2><button className="linkish" onClick={() => h.go('results')}>Results</button></header>
    {h.wins.length ? <ul className="hlist">{h.wins.map((w, i) => <li key={i}><button onClick={() => h.onDial(w.id)}><span className="t">{h.md(w.at)}</span><b>{w.name}</b><span className="alp">{money(w.alp)}</span></button></li>)}</ul>
      : <p className="hint">No sales yet.</p>}
  </section>;

  const health = <section className="hcard health" key="health">
    <header><Icon p="contacts" /><h2>Health check</h2></header>
    <p>{h.health.fix + h.health.check ? <><b>{h.health.fix}</b> to fix and <b>{h.health.check}</b> to look at in your contacts.</> : 'All clear today.'}</p>
    <button className="btn sm" onClick={h.openHealth}>Open health check</button>
  </section>;

  const sheet = <section className="hcard sheet" key="sheet">
    <header><Icon p="needs" /><h2>Numbers</h2><button className="linkish" onClick={() => h.go('needs')}>Needs Number</button></header>
    <div className="wgrid three">
      <button onClick={() => h.go('needs')}><b>{h.sheet.needs.toLocaleString('en-US')}</b><span>Need a number</span></button>
      <button onClick={() => h.go('needs')}><b>{h.sheet.waiting}</b><span>On your number sheet</span></button>
      <button className={h.sheet.look ? 'w-red' : ''} onClick={() => h.go('needs')}><b>{h.sheet.look}</b><span>Need a look</span></button>
    </div>
  </section>;

  // Executive Home (George, 2026-12-20, "Executive + Blend"): greeting, the navy ALP panel with its three summaries and
  // the Today strip across the top; then the same cards as before in two columns. Nothing removed: the tiles' facts
  // live in the panel (to goal, pace, days left), the summaries (this week, vs last month) and the strip (today).
  if (h.exec) {
    const x = h.exec;
    const minutes = shortcut?.at != null ? Math.ceil((shortcut.at - now) / 60000) : null;
    const head = <div className="xhello" key="head">
      <div className="xh1">
        <div className="xeye"><span className="xdate">{x.dateLine}</span><span className={`tchip ${note.theme.tone}`}>{note.theme.name}</span></div>
        <h1>{note.hello}</h1>
        <p className="xmotto">{note.theme.message}</p>
      </div>
      <div className="xacts">
        {shortcut && shortcut.at != null && minutes != null &&
          <button type="button" className={`btn dispatch-next${minutes <= 10 ? ' soon' : ''}`}
            aria-haspopup={group.length > 1 ? 'dialog' : undefined}
            title={group.length > 1 ? 'Choose an appointment' : 'Open appointment'}
            onClick={() => group.length > 1 ? setChooseAt(shortcut.at) : openSlot(shortcut)}>
            <Icon p="appts" /><span>{group.length > 1 && group.length + ' appointments · '}{minutes < -15 ? 'Needs result' : minutes <= 0 ? 'Due now' : minutes <= 60 ? 'In ' + minutes + ' min' : 'Next today'}</span>
            <b>{h.timeOnly(shortcut.at)}</b>
          </button>}
        {chooseAt != null && <Dialog title={'Appointments · ' + h.timeOnly(chooseAt)} onClose={() => setChooseAt(null)}>
          <div className="slot-choices">{choices.map(a => <button key={a.id} type="button" onClick={() => openSlot(a)}>
            <b>{a.name}</b><span>{a.confirmed ? 'Confirmed' : a.pill}</span><small>{a.company}</small></button>)}
            <button type="button" onClick={() => setChooseAt(null)}>Close</button>
            {!choices.length && <p>No open appointments remain at this time.</p>}
            <button type="button" onClick={() => { setChooseAt(null); h.go('appts'); }}>Open calendar →</button>
          </div>
        </Dialog>}
        {x.priority > 0 && <button type="button" className="btn xprio" onClick={h.onPriority ?? (() => h.go('today'))} title="Callbacks, follow-ups and no-shows due now"><i aria-hidden="true" />{x.priority} priority {x.priority === 1 ? 'call' : 'calls'}</button>}
        <button className="btn primary nopen" onClick={() => h.go('today')} title="Opens Today. Nothing dials until you press Call."><Icon p="phone" />Open dialer</button>
      </div>
    </div>;
    const over = <ExecOverview key="over" agent={x.agent} sales={h.alpSales ?? []} now={now} monthDays={h.monthDays} daysInMonth={h.daysInMonth} monthStart={h.monthStart}
      goals={x.goals} setGoals={x.setGoals} tomorrow={x.tomorrow} onAppt={(id, at) => (h.onAppt ? h.onAppt(id, at) : h.onDial(id))} priority={x.priority} onPriority={h.onPriority} onCalendar={() => h.go('appts')}
      onResults={h.onResults ?? (() => h.go('results'))} onGoal={w => setGoalOpen(w)} />;
    const strip = <TodayStrip key="strip" s={s} dialGoal={x.goals.dialGoal ?? 100} presGoal={x.goals.presGoal ?? 2} go={p => h.go(p)} onGoals={() => setGoalOpen('month')} />;
    const wisdom = <section className="hcard xwis" key="wis"><MorningWisdom w={note.quote} /></section>;
    const sched = <section className="hcard appts" key="appts">
      <header><Icon p="appts" /><h2>Your schedule</h2><button className="linkish" onClick={() => h.go('appts')}>Open</button></header>
      {h.appts.length ? <ApptList list={h.appts} h={h} next={nextKey} /> : <p className="hint">Nothing booked today.</p>}
      {h.nextAppts.length > 0 && <>
        <div className="nextday">{h.nextLabel} · {h.nextAppts.length} booked</div>
        <ApptList list={h.nextAppts} h={h} next={nextKey} />
      </>}
    </section>;
    const goalsDlg = <GoalDialog key="goals" open={goalOpen} goals={x.goals} onClose={() => setGoalOpen(null)} onSave={g => { x.setGoals(g); setGoalOpen(null); }} />;
    if (narrow) return <div className="home home2 home3 one">{head}{over}{strip}{sched}{wisdom}{waiting}{coach}{dial}{sales}{wins}{recent}{health}{sheet}{alpBoard}{goalsDlg}</div>;
    return <div className="home home2 home3">
      {head}{over}{strip}
      <div className="xcols">
        <div className="hcol main">
          {wisdom}
          <div className={`hpair${coach ? '' : ' solo'}`}>{waiting}{coach}</div>
          {recent}
          <div className="hpair">{health}{sheet}</div>
          {alpBoard}
        </div>
        <div className="hcol rail">{sched}{week}{dial}{sales}{wins}</div>
      </div>
      {goalsDlg}
    </div>;
  }

  // Two independent columns (consultant review 2026-12-20): no shared rows, so no half-empty panels. On a phone it is
  // one column in reading order (real DOM order, so the keyboard never jumps), with Today and appointments up top.
  if (narrow) return <div className="home home2 one">
    {h.glance && <StartDay g={h.glance} s={s} h={h} />}
    {hero}{today}{appts}{week}{waiting}{coach}{dial}{sales}{wins}{recent}{health}{sheet}{alpBoard}
  </div>;
  return (
    <div className="home home2">
      {h.glance && <StartDay g={h.glance} s={s} h={h} />}
      <div className="hcol main">
        {hero}
        <div className={`hpair${coach ? '' : ' solo'}`}>{waiting}{coach}</div>
        {recent}
        <div className="hpair">{health}{sheet}</div>
        {alpBoard}
      </div>
      <div className="hcol rail">
        {today}{appts}{week}{dial}{sales}{wins}
      </div>
    </div>
  );
}

/** True on narrow screens (phones), so Home can lay out one column in reading order. */
function useNarrow(px: number) {
  const [n, setN] = useState(false);
  useEffect(() => {
    const q = window.matchMedia(`(max-width: ${px}px)`);
    const f = () => setN(q.matches); f();
    q.addEventListener('change', f); return () => q.removeEventListener('change', f);
  }, [px]);
  return n;
}

/** Morning Wisdom (George, 2026-11-26): the quote with its source, what it means, a reflection and today's intention. */
function MorningWisdom({ w }: { w: DailyNote['quote'] }) {
  // open by default; someone who folds it keeps it folded (this browser only)
  const [open, setOpen] = useState(true);
  useEffect(() => { try { if (localStorage.getItem('dispatch-mw-folded') === '1') setOpen(false); } catch {} }, []);
  const fold = (v: boolean) => { setOpen(v); try { localStorage.setItem('dispatch-mw-folded', v ? '0' : '1'); } catch {} };
  return <figure className="nquote mw">
    <div className="mwhead"><span className="mwlabel">Morning Wisdom</span><span className="qtheme">{w.themeName}</span></div>
    <blockquote>&ldquo;{w.text}&rdquo;</blockquote>
    <figcaption><b>{w.by}</b>{w.source !== w.by && <span className="mwsrc">{w.source}</span>}</figcaption>
    <p className="mwintent"><span>Today</span>{w.intent}</p>
    {open ? <div className="mwmore">
      <p><b>What it means.</b> {w.meaning}</p>
      <p><b>For you today.</b> {w.reflect}</p>
      <button className="linkish" onClick={() => fold(false)}>Hide the reflection</button>
    </div> : <button className="linkish mwbtn" onClick={() => fold(true)}>Read the reflection</button>}
  </figure>;
}

/** Where each Home tile opens (George, 2026-11-26: the tiles should be clickable). */
const TILE_PAGE: Record<string, [Page, string]> = {
  goal: ['results', 'Results'], vs: ['results', 'Results'], week: ['results', 'Results'],
  today: ['today', 'Today'], wait: ['today', 'Today'], appts: ['appts', 'Appointments'],
};

/** Top dialers today: a podium for the top three, then the rest, with a bar against the leader (George, 2026-11-28). */
function DialBoard({ rows, me, day, now, photos = {} }: { rows: BoardRow[]; me: string; day: number; now: number; photos?: Record<string, string> }) {
  const face = (r: BoardRow) => photos[r.agent] ? <img src={photos[r.agent]} alt="" /> : initials(r.name);
  const list = rankBoard(rows, day);
  const top = list.slice(0, 3), rest = list.slice(3, 10);
  const lead = Math.max(1, list[0]?.dials ?? 1);
  const live = list.filter(r => isLive(r, now)).length;
  const mine = list.findIndex(r => r.agent === me);
  // Measure within this board only when the order changes, never on clock ticks.
  const boardRef = useRef<HTMLElement>(null);
  const previous = useRef(new Map<string, { x: number; y: number }>());
  const order = JSON.stringify(list.slice(0, 10).map(r => r.agent));
  useLayoutEffect(() => {
    const root = boardRef.current;
    if (!root) return;
    const origin = root.getBoundingClientRect();
    const positions = new Map<string, { x: number; y: number }>();
    const motion = typeof matchMedia === 'function' && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    root.querySelectorAll<HTMLElement>('[data-rank-agent]').forEach(el => {
      const id = el.dataset.rankAgent!, old = previous.current.get(id);
      const rect = el.getBoundingClientRect();
      const x = rect.left - origin.left, y = rect.top - origin.top;
      positions.set(id, { x, y });
      if (!motion || !old || !el.animate) return;
      const dx = old.x - x, dy = old.y - y;
      if (Math.abs(dx) + Math.abs(dy) < 2) return;
      const from = Math.hypot(dx, dy) > 145 ? 'translateY(' + Math.sign(dy) * 12 + 'px)' : 'translate(' + dx + 'px,' + dy + 'px)';
      el.animate([{ transform: from, opacity: .65 }, { transform: 'none', opacity: 1 }], { duration: 260, easing: 'cubic-bezier(.2,.75,.25,1)' });
    });
    previous.current = positions;
  }, [order]);
  const podium = [top[1], top[0], top[2]];          // 2nd, 1st, 3rd, like a real podium
  return (
    <section className="hcard board" ref={boardRef}>
      <header><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0V4ZM7 6H4a3 3 0 0 0 3 4M17 6h3a3 3 0 0 1-3 4" /></svg>
        <h2>Top dialers today</h2>{live > 0 && <span className="blive"><i />{live} dialing now</span>}</header>
      {!list.length ? <p className="hint">No dials yet today. The first dial takes the top spot.</p> : <>
        <div className="podium">
          {podium.map((r, i) => {
            const place = i === 1 ? 1 : i === 0 ? 2 : 3;
            if (!r) return <div key={i} className={`pod p${place} empty`} />;
            return <div key={r.agent} data-rank-agent={r.agent} className={`pod p${place} ${r.agent === me ? 'me' : ''}`} title={`${r.name}: ${r.dials} dials · ${r.connects} reached · ${r.booked} booked · ${r.pres ?? 0} presented`}>
              {place === 1 && <span className="crown" aria-hidden>♛</span>}
              <span className="av">{face(r)}{isLive(r, now) && <i className="ldot" />}</span>
              <b className="nm">{r.agent === me ? 'You' : r.name.split(' ')[0]}</b>
              <span className="dl">{r.dials}</span>
              <small>{r.connects} reached · <b className="bk">{r.booked} booked</b></small>
              <small><b className="pr">{r.pres ?? 0} presented</b></small>
              <div className="step"><span>{place}</span></div>
            </div>;
          })}
        </div>
        {rest.length > 0 && <ol className="brest" start={4}>
          {rest.map((r, i) => <li key={r.agent} data-rank-agent={r.agent} className={r.agent === me ? 'me' : ''}>
            <span className="rk">{i + 4}</span><span className="av sm">{face(r)}{isLive(r, now) && <i className="ldot" />}</span>
            <b>{r.agent === me ? 'You' : r.name}</b>
            <span className="bbar"><i style={{ width: `${Math.max(4, (r.dials / lead) * 100)}%` }} /></span>
            <span className="n">{r.dials}</span>
            <span className="bkn" title={`${r.booked} booked today`}>{r.booked} booked</span>
            <span className="bkn pr" title={`${r.pres ?? 0} presented today`}>{r.pres ?? 0} presented</span>
          </li>)}
        </ol>}
        {mine > 9 && <p className="hint">You&rsquo;re #{mine + 1} with {list[mine].dials} dials. {list[9].dials - list[mine].dials + 1} more to reach the top 10.</p>}
        {mine < 0 && <p className="hint">Make your first dial to get on the board.</p>}
      </>}
    </section>
  );
}

/** This production month's leaderboard (George, 2026-12-02 weekly ALP; 2026-12-08 monthly, rank by ALP, sales,
 *  presentations, booked, dials or close rate). The pick is remembered per browser. */
function AlpBoard({ rows, me, now, photos = {}, loadRanking }: Omit<NonNullable<HomeProps['board']>, 'day'>) {
  const face = (r: BoardRow) => photos[r.agent] ? <img src={photos[r.agent]} alt="" /> : initials(r.name);
  const [metric, setMetric] = useState<MonthMetric>(() => {
    try { const v = localStorage.getItem('dispatch-board-metric'); return MONTH_METRICS.some(m => m.key === v) ? v as MonthMetric : 'alp'; } catch { return 'alp'; }
  });
  const pick = (m: MonthMetric) => { setMetric(m); try { localStorage.setItem('dispatch-board-metric', m); } catch { /* private window */ } };
  const [selected, select] = useState<number | null>(null);
  const pm = productionWindow(now, loadRanking ? selected : null, TZ);
  const [history, setHistory] = useState<{ start: number; source: typeof loadRanking; data: BoardRow[] | null } | null>(null);
  useEffect(() => {
    if (pm.current || !loadRanking) return;
    let active = true;
    const handle = setTimeout(() => {
      const finish = (data: BoardRow[] | null) => { if (active) setHistory({ start: pm.start, source: loadRanking, data }); };
      loadRanking(pm.start, pm.next).then(finish, () => finish(null));
    }, 180);
    return () => { active = false; clearTimeout(handle); };
  }, [pm.current, pm.start, pm.next, loadRanking]);
  const source = pm.current ? rows : history?.start === pm.start && history.source === loadRanking ? history.data : undefined;
  const ranked = rankMonth(source ?? [], pm.y * 100 + pm.m, metric), list = ranked.slice(0, 10);
  const val = (r: BoardRow) => metricValue(r, metric);
  const lead = Math.max(0.0001, list[0] ? val(list[0]) : 1);
  const usd = (n = 0) => `$${Math.round(n).toLocaleString('en-US')}`;
  const show = (r: BoardRow) => metric === 'alp' ? usd(r.mstd) : metric === 'close' ? `${Math.round(val(r) * 100)}%` : val(r).toLocaleString('en-US');
  const sub = (r: BoardRow) => {
    const s = r.msold ?? r.mstdN ?? 0, p = r.mpres ?? 0;
    if (metric === 'alp') return `${r.mstdN ?? 0} sale${r.mstdN === 1 ? '' : 's'}`;
    if (metric === 'sold') return `${usd(r.mstd)} ALP`;
    if (metric === 'pres' || metric === 'close') return `${s} sold of ${p}`;
    if (metric === 'book') return `${p} presented`;
    return `${r.mbook ?? 0} booked`;
  };
  const meta = MONTH_METRICS.find(m => m.key === metric)!;
  const flip = useFlip(metric);
  const total = monthTotal(ranked, metric) ?? 0;   // the whole team, not just the 10 shown
  const of = ranked.length > list.length ? ` · top ${list.length} of ${ranked.length}` : '';
  const teamNote = source == null ? '' : metric === 'alp' ? `Standard + trial · ${usd(total)} team${of}` : metric === 'close' ? `${CLOSE_MIN_PRES}+ presentations to rank`
    : `${total.toLocaleString('en-US')} for the team${of}`;
  const empty = source === undefined ? 'Loading production month…' : source === null ? 'Could not load this month. Return to Current and try again.' :
    !pm.current ? 'No qualifying results in your team for this period.' : metric === 'alp' ? 'No sales yet this month. The first one takes the top spot.' : `No ${meta.title.toLowerCase()} on the board yet this month.`;
  return (
    <section className="hcard board alpboard">
      <header><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M3 3v18h18M7 15l4-4 3 3 5-6" /></svg>
        <h2>{pm.label} {metric === 'alp' ? 'ALP' : 'leaders'}</h2><span className="alpsub">{teamNote}</span></header>
      {loadRanking && <PeriodNav now={now} selected={selected} select={select} context="Team" />}
      {!pm.current && <small className="hint">Your Results team · historical totals</small>}
      <div className="seg mini alpmetric" role="group" aria-label="Rank by">
        {MONTH_METRICS.map(m => <button key={m.key} aria-pressed={metric === m.key} className={metric === m.key ? 'on' : ''} title={`Rank by ${m.title.toLowerCase()}`} onClick={() => pick(m.key)}>{m.label}</button>)}
      </div>
      {!list.length ? <p className="hint">{empty}</p> :
        <ol className="alpb" ref={flip}>{list.map((r, i) => <li key={r.agent} data-k={r.agent} className={`${r.agent === me ? 'me' : ''} ${i === 0 ? 'top' : ''}`}>
          <span className="rk">{i + 1}</span><span className="av sm">{face(r)}</span>
          <span className="who"><b>{r.agent === me ? 'You' : r.name}</b><small>{sub(r)}</small></span>
          <span className="bbar"><i style={{ width: `${Math.max(3, (val(r) / lead) * 100)}%` }} /></span>
          <span className="n">{show(r)}</span>
        </li>)}</ol>}
    </section>
  );
}

/** A ring that fills toward a daily target. */
function Ring({ v, of, label, tone }: { v: number; of: number; label: string; tone: string }) {
  const r = 26, c = 2 * Math.PI * r, f = Math.min(1, of > 0 ? v / of : 0);
  return <div className={`sdring ${tone}${f >= 1 ? ' done' : ''}`} title={`${v} of ${of} ${label} today`}>
    <svg width="64" height="64" viewBox="0 0 64 64" aria-hidden="true">
      <circle cx="32" cy="32" r={r} className="trk" />
      <circle cx="32" cy="32" r={r} className="val" strokeDasharray={`${(f * c).toFixed(1)} ${c.toFixed(1)}`} transform="rotate(-90 32 32)" />
    </svg>
    <span className="rn"><b>{v}</b><small>of {of}</small></span>
    <span className="rl">{f >= 1 ? '✓ ' : ''}{label}</span>
  </div>;
}

/** Start my day: one button into Today, what's waiting, today's targets and the dial streak. */
function StartDay({ g, s, h }: { g: HomeGlance; s: HomeProps['stats']; h: HomeProps }) {
  const [edit, setEdit] = useState(false);
  const [dg, setDg] = useState(String(g.dialGoal));
  const [bg, setBg] = useState(String(g.bookGoal));
  const bits = [`${s.left.toLocaleString('en-US')} to dial`,
    g.callbacks ? `${g.callbacks} callback${g.callbacks === 1 ? '' : 's'} waiting` : '',
    g.nextAppt ? `next appointment ${h.timeOnly(g.nextAppt.at)} with ${g.nextAppt.name.split(' ')[0]}` : 'no more appointments today'].filter(Boolean);
  const save = () => { const a = Math.round(Number(dg)), b = Math.round(Number(bg)); if (a > 0 && b >= 0) g.setGoals?.(a, b); setEdit(false); };
  return <section className="hcard startday">
    <div className="sdmain">
      <button className="sdgo" onClick={() => h.go('today')}><span className="sdplay" aria-hidden>▶</span>{s.dials ? 'Keep dialing' : 'Start my day'}</button>
      <p className="sdline">{bits.join(' · ')}</p>
    </div>
    <div className="sdgoals">
      <Ring v={s.dials} of={g.dialGoal} label="dials" tone="rdial" />
      <Ring v={s.scheduled} of={g.bookGoal} label="booked" tone="rbook" />
      <div className={`sdstreak${g.streak.days ? '' : ' cold'}`} title="Workdays in a row with at least one dial (Sundays don't count against it)">
        <span className="fl" aria-hidden>{g.streak.days ? '🔥' : '·'}</span>
        <b>{g.streak.days}</b><small>day dial streak</small>
        {!g.streak.today && g.streak.days > 0 && <em>Dial today to keep it</em>}
      </div>
      {g.setGoals && (edit
        ? <div className="sdedit"><label>Dials<input inputMode="numeric" value={dg} onChange={e => setDg(e.target.value)} /></label>
            <label>Booked<input inputMode="numeric" value={bg} onChange={e => setBg(e.target.value)} /></label>
            <button className="btn sm primary" onClick={save}>Save</button><button className="linkish" onClick={() => setEdit(false)}>Cancel</button></div>
        : <button className="linkish sdset" onClick={() => setEdit(true)}>Set targets</button>)}
    </div>
  </section>;
}

/** Week ahead: booked appointments per day, so empty days stand out. */
function WeekAhead({ week, go }: { week: WeekDay[]; go: () => void }) {
  const top = Math.max(1, ...week.map(d => d.count));
  const total = week.reduce((a, d) => a + d.count, 0);
  return <section className="hcard weekahead">
    <header><Icon p="appts" /><h2>Week ahead</h2><span className="hint">{total} booked</span><button className="linkish" onClick={go}>Open</button></header>
    <div className="wkdays">{week.map(d => <button key={d.key} className={`wkday${d.count ? '' : ' empty'}${d.today ? ' today' : ''}`} onClick={go}
      title={d.count ? `${d.count} booked` : 'Nothing booked yet'}>
      <span className="wkl">{d.label}</span><span className="wkd">{d.date}</span>
      <span className="wkbar"><i style={{ height: `${d.count ? Math.max(14, (d.count / top) * 100) : 0}%` }} /></span>
      <b>{d.count}</b><small>{d.count ? 'booked' : 'open'}</small>
    </button>)}</div>
  </section>;
}

/** Rows glide to their new rank when the ranking changes (FLIP, by stable agent id, ~260 ms). Only on a user's switch,
 *  never on live refreshes; off for reduced motion. */
function useFlip(key: string) {
  const ref = useRef<HTMLOListElement>(null);
  const last = useRef<Map<string, number>>(new Map());
  const prevKey = useRef(key);
  useLayoutEffect(() => {
    const el = ref.current; if (!el) return;
    const rows = [...el.querySelectorAll<HTMLElement>('li[data-k]')];
    const now = new Map(rows.map(r => [r.dataset.k!, r.offsetTop]));
    const reduce = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prevKey.current !== key && !reduce) {
      for (const r of rows) {
        const was = last.current.get(r.dataset.k!);
        const dy = was == null ? 0 : was - r.offsetTop;
        if (was == null) r.animate?.([{ opacity: 0 }, { opacity: 1 }], { duration: 220, easing: 'ease-out' });
        else if (dy) r.animate?.([{ transform: `translateY(${dy}px)` }, { transform: 'translateY(0)' }], { duration: 260, easing: 'cubic-bezier(.2,.7,.2,1)' });
      }
    }
    prevKey.current = key; last.current = now;
  });
  return ref;
}

