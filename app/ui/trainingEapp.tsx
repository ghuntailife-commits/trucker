'use client';
// Live eApp: size up a made-up family, build Gold, Silver and Bronze for their budget, then write it in the practice eApp.
// The practice eApp runs in its own frame, so its styles and keys never mix with Dispatch's. There is one frame for the
// whole Training page: hidden it gives prices, shown it is where the application gets written. It is never rebuilt, so a
// half-done sale survives a visit to another page.
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { loadEapp } from '../../src/live/eappClient';
import { saveLog } from '../../src/live/trainingClient';
import { EXERCISES, QUESTIONNAIRES, TIERS, clientCard, coverText, emptyPlans, familyPicks, firstMiss, gradePlans, gradeSize, gradeWritten, money, type Cover, type Exercise, type Key, type Plans, type Price, type QId, type StepGrade, type Tier, type Written } from '../../src/training/eapp';
import { newId, type Log } from '../../src/training/record';
import { DrillTop, Score, tone } from './trainingParts';
import s from './training.module.css';

const MIN_W = 1160, MIN_H = 640;   // it is built for a computer screen; a smaller spot shrinks it to fit
interface Engine { price(people: unknown[], state: string): Price; start(client: unknown, onDone: (w: Written) => void): void; stop(): void }
export interface Sim { html: string; err: string; ready: boolean; load(): void; engine(): Engine | null; attach(w: HTMLIFrameElement | null): void; onLoad(): void }
/** load never changes, so an effect can wait on it alone. Waiting on the whole thing would load again after every failure. */
export function useSim(): Sim {
  const [html, setHtml] = useState(''), [err, setErr] = useState(''), [ready, setReady] = useState(false);
  const frame = useRef<HTMLIFrameElement | null>(null), asked = useRef(false);
  const load = useCallback(() => {
    if (asked.current) return; asked.current = true; setErr('');
    void loadEapp().then(r => { if ('error' in r) { asked.current = false; setErr(r.error); } else setHtml(r.html); });
  }, []);
  const engine = useCallback(() => (frame.current?.contentWindow as unknown as { Exercise?: Engine } | null)?.Exercise ?? null, []);
  return useMemo(() => ({ html, err, ready, load, engine, attach: (w: HTMLIFrameElement | null) => { frame.current = w; }, onLoad: () => setReady(!!engine()) }), [html, err, ready, load, engine]);
}

/** The practice eApp's frame. Off screen it keeps a full size, because a frame with no size can't lay itself out. */
export function SimFrame({ sim, show, bar }: { sim: Sim; show: boolean; bar?: ReactNode }) {
  const { load } = sim, box = useRef<HTMLDivElement>(null), [size, setSize] = useState({ w: MIN_W, h: MIN_H });
  useEffect(() => {
    const el = box.current; if (!el) return;
    const ro = new ResizeObserver(() => { if (el.clientWidth) setSize({ w: el.clientWidth, h: el.clientHeight }); });   // a hidden page measures 0: keep the last size
    ro.observe(el); return () => ro.disconnect();
  }, []);
  useEffect(() => { if (show) load(); }, [show, load]);
  const k = Math.min(1, size.w / MIN_W, size.h / MIN_H);
  return <div className={show ? s.sim : s.simOff} aria-hidden={!show} inert={!show}>
    <div className={s.simBar}>{bar ?? <span className="hint">Practice only. Nothing here is sent or saved to Dispatch. Use made-up people.</span>}
      {sim.html && <button className="btn sm" onClick={() => void box.current?.requestFullscreen?.()}>Full screen</button>}</div>
    <div ref={box} className={s.simBox}>
      {sim.html ? <iframe ref={sim.attach} onLoad={sim.onLoad} title="eApp practice simulator" srcDoc={sim.html} style={{ width: size.w / k, height: size.h / k, transform: `scale(${k})` }} />
        : <div className="empty" role="status">{sim.err ? <><p>{sim.err}</p><button className="btn sm" onClick={sim.load}>Try again</button></> : 'Opening the practice eApp…'}</div>}
    </div>
  </div>;
}

const LIFE = [0, 5000, 10000, 15000, 20000, 25000, 30000, 35000, 50000, 75000, 100000], KID = [0, 5000, 10000, 15000, 20000, 25000];
const TERM = [0, 10000, 25000, 50000, 75000, 100000, 150000, 200000, 250000], ADB = [0, 25000, 50000, 100000, 150000, 200000, 300000];
const ROWS: [keyof Cover, string, number[]][] = [['life', 'Whole life', LIFE], ['term', 'Term', TERM], ['adb', 'Accident', ADB]];
const ZERO: Cover = { life: 0, term: 0, adb: 0 };
const NONE: Price = { total: 0, problems: [] };
const noPrices = (): Record<Tier, Price> => ({ Gold: NONE, Silver: NONE, Bronze: NONE });

export function EappExercise({ agent, mine, logs, sim, onWrite, onBack, onSaved }: {
  agent: string; mine: boolean; logs: Log[]; sim: Sim; /** shows or hides the practice eApp, with this bar above it */ onWrite: (bar: ReactNode | null) => void; onBack: () => void; onSaved: () => void;
}) {
  const [e, setE] = useState<Exercise | null>(null), [step, setStep] = useState<'size' | 'plan' | 'sold' | 'write' | 'done'>('size');
  const [cls, setCls] = useState<'S' | 'T' | null>(null), [forms, setForms] = useState<QId[]>([]), [size, setSize] = useState<StepGrade | null>(null);
  const [plans, setPlans] = useState<Plans>(emptyPlans), [prices, setPrices] = useState(noPrices), [plan, setPlan] = useState<StepGrade | null>(null), [look, setLook] = useState<StepGrade | null>(null);
  const [pick, setPick] = useState<Tier>('Silver'), [wrote, setWrote] = useState<StepGrade | null>(null), [err, setErr] = useState('');
  const from = useRef(0), log = useRef<Partial<Log> | null>(null), { load } = sim;
  useEffect(() => { load(); }, [load]);
  useEffect(() => () => { sim.engine()?.stop(); onWrite(null); }, []);   // eslint-disable-line react-hooks/exhaustive-deps

  // the practice eApp itself works out every price
  useEffect(() => {
    const x = sim.engine(); if (!e || !x || step !== 'plan') return;
    setPrices(Object.fromEntries(TIERS.map(t => [t, x.price(e.people.filter(m => Object.values(plans[t][m.key] ?? ZERO).some(Boolean)).map(m => ({ ...m, ...plans[t][m.key] })), e.state)])) as Record<Tier, Price>);
  }, [e, plans, sim, sim.ready, step]);

  const open = (x: Exercise) => { setE(x); setStep('size'); setCls(null); setForms([]); setSize(null); setPlans(emptyPlans()); setPrices(noPrices()); setPlan(null); setLook(null); setWrote(null); setErr(''); from.current = Date.now(); log.current = null; };
  const finish = async (w: StepGrade | null) => {
    setWrote(w); setStep('done'); onWrite(null);
    if (!mine || !e || !size || !plan) return;
    const pts = size.points + plan.points + (w?.points ?? 0), of = w ? 10 : 6;
    log.current = { id: newId(), kind: 'eapp', label: e.title, score: Math.round((pts / of) * 100) / 10, fix: firstMiss(size, plan, w), secs: Math.round((Date.now() - from.current) / 1000), ...(w ? {} : { part: true as const }) };
    await save();
  };
  const save = async () => {
    if (!log.current) return; setErr('');
    const r = await saveLog(agent, log.current);
    if (r.error !== undefined) setErr(`Your score was not saved: ${r.error}`); else onSaved();
  };
  const write = () => {
    if (!e) return; const card = clientCard(e, pick, plans[pick]);
    setStep('write');
    onWrite(<><span className={s.simTell}><b>{e.people[0].first} picked {pick}.</b> The coverage and their details are on the client card. Finish the whole sale to get your grade.</span><button className="btn sm" onClick={() => { sim.engine()?.stop(); setStep('sold'); onWrite(null); }}>Back to the plan</button></>);
    // wait for the frame to be on screen at its real size, then open the sale
    requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(() => sim.engine()?.start(card, w => void finish(gradeWritten(e, plans[pick], w))), 60)));
  };

  if (!e) return <div className={s.drill}>
    <DrillTop title="Live eApp" onBack={onBack} note="A family comes in with a budget. Decide standard or trial, build three plans, then write it in the practice eApp. Everyone is made up." />
    <div className={s.families}>{EXERCISES.map(x => { const best = logs.filter(l => l.kind === 'eapp' && l.label === x.title && l.score != null).reduce<number | null>((a, l) => Math.max(a ?? 0, l.score!), null);
      return <button key={x.id} onClick={() => open(x)}><b>{x.title}</b><span>{x.brief}</span><small>{['Warm-up', 'Middle', 'Tricky'][x.level - 1]} · {money(x.budget)} a month{best != null && <> · <em className={tone(best)}>best {best}</em></>}</small></button>; })}</div>
  </div>;

  const Family = <section className={s.family}><p className={s.brief}>{e.brief}</p><ul>{e.people.map(m => <li key={m.key}><b>{m.first}</b> <span className="muted">born {m.dob}</span><br />{m.about}</li>)}</ul></section>;
  const top = (title: string, note?: string) => <DrillTop title={title} note={note} onBack={() => { sim.engine()?.stop(); setE(null); }} back="All families"><span className={s.count}>{step === 'done' ? e.title : `Step ${step === 'size' ? 1 : step === 'plan' ? 2 : 3} of 3`}</span></DrillTop>;

  if (step === 'size') return <div className={s.drill}>{top('Size them up', size ? undefined : 'Before you quote anything: how does this one go in, and which questionnaires come with it?')}
    {Family}
    <fieldset className={`${s.pick} ${s.two}`} disabled={!!size}><legend>How does it go in?</legend>
      {([['S', 'Standard Submit', 'Money with the application.'], ['T', 'Trial Without Money', 'No money until the home office says yes.']] as const).map(([id, l, d]) => <label key={id} className={cls === id ? s.on : ''}><input type="radio" name="cls" checked={cls === id} onChange={() => setCls(id)} /><b>{l}</b><span>{d}</span></label>)}
    </fieldset>
    <fieldset className={`${s.pick} ${s.small}`} disabled={!!size}><legend>Which questionnaires? Leave them blank if none.</legend>
      {QUESTIONNAIRES.map(q => <label key={q.id} className={forms.includes(q.id) ? s.on : ''}><input type="checkbox" checked={forms.includes(q.id)} onChange={() => setForms(f => (f.includes(q.id) ? f.filter(x => x !== q.id) : [...f, q.id]))} /><b>{q.label}</b></label>)}
    </fieldset>
    {size && <Checks g={size} />}
    <div className={s.acts}>{size ? <button className="btn primary" onClick={() => setStep('plan')}>Build their plans</button> : <button className="btn primary" disabled={!cls} onClick={() => setSize(gradeSize(e, { cls, forms }))}>Check it</button>}</div>
  </div>;

  const set = (t: Tier, k: Key, f: keyof Cover, v: number) => { setLook(null); setPlans(p => ({ ...p, [t]: { ...p[t], [k]: { ...ZERO, ...p[t][k], [f]: v } } })); };
  if (step === 'plan') { const check = () => { const g = gradePlans(e, plans, prices); setLook(g); setPlan(p => p ?? g); setPick(familyPicks(e.budget, prices)); }, sold = look && prices[pick].total > 0;
    return <div className={s.drill}>{top('Build Gold, Silver and Bronze', `They can do ${money(e.budget)} a month. Prices come from the practice eApp.`)}
      {!sim.ready ? <div className="empty" role="status">{sim.err ? <><p>{sim.err}</p><div className={s.acts} style={{ justifyContent: 'center' }}><button className="btn sm" onClick={sim.load}>Try again</button></div></> : 'Getting prices ready…'}</div> : <>
        <div className={s.tablewrap}><table className={s.plans}>
          <thead><tr><th scope="col"><span className="sr">Coverage</span></th>{TIERS.map((t, i) => <th key={t} scope="col">{t}{i > 0 && <button className="linkish" onClick={() => { setLook(null); setPlans(p => ({ ...p, [t]: structuredClone(p[TIERS[i - 1]]) })); }}>Copy {TIERS[i - 1]}</button>}</th>)}</tr>
            <tr className={s.total}><th scope="row">A month</th>{TIERS.map(t => { const n = prices[t].total; return <td key={t}><b className={n && n <= e.budget * 1.05 ? s.good : ''}>{n ? money(n) : '–'}</b>{n > 0 && <small>{n <= e.budget ? `${money(Math.round((e.budget - n) * 100) / 100)} to spare` : `${money(Math.round((n - e.budget) * 100) / 100)} over`}</small>}{prices[t].problems.map(x => <small key={x} className={s.low}>{x}</small>)}</td>; })}</tr></thead>
          {e.people.map(m => <tbody key={m.key}><tr className={s.who}><th scope="rowgroup" colSpan={4}>{m.first} <span>{m.role === m.first ? '' : m.role}</span></th></tr>
            {ROWS.filter(([f]) => f === 'life' || m.key[0] !== 'c').map(([f, l, list]) => <tr key={f}><th scope="row">{l}</th>{TIERS.map(t => <td key={t}><select aria-label={`${t}, ${m.first}, ${l.toLowerCase()}`} value={plans[t][m.key]?.[f] ?? 0} onChange={x => set(t, m.key, f, Number(x.target.value))}>{(f === 'life' && m.key[0] === 'c' ? KID : list).map(v => <option key={v} value={v}>{v ? money(v) : 'None'}</option>)}</select></td>)}</tr>)}</tbody>)}
        </table></div>
        {look && <><Checks g={look} />{plan !== look && <p className="muted">Your first try is the one that counts.</p>}</>}
        <div className={s.acts}>{look ? <><button className="btn primary" disabled={!sold} onClick={() => setStep('sold')}>Offer it</button><span className="muted">Or change the plans above and check again.</span></> : <button className="btn primary" disabled={!TIERS.some(t => prices[t].total > 0)} onClick={check}>Check my plans</button>}</div>
      </>}
    </div>; }

  if (step === 'sold' || step === 'write') return <div className={s.drill}>{top(`They picked ${pick}`, `${money(prices[pick].total)} a month. Now write it.`)}
    <ul className={s.sold}>{e.people.map(m => <li key={m.key}><b>{m.first}</b> {coverText(plans[pick][m.key] ?? ZERO)}</li>)}</ul>
    <p>The practice eApp opens with their client card. Go all the way through signing and the DocuSign. You’ll be graded on the action, the questionnaires, the coverage and the details.</p>
    <div className={s.acts}><button className="btn primary" onClick={write}>Write it in the eApp</button><button className="btn" onClick={() => void finish(null)}>Stop here and score it</button></div>
    <p className="hint">Stopping here is a quick round. It doesn’t count toward a new agent’s path.</p>
  </div>;

  const parts: [string, StepGrade | null][] = [['Sizing them up', size], ['Building the plans', plan], ['Writing it', wrote]], pts = parts.reduce((a, [, g]) => a + (g?.points ?? 0), 0);
  return <div className={s.drill}>{top(wrote ? 'Graded' : 'Quick round')}
    {err && <p className="warnline" role="alert">{err} <button className="linkish" onClick={() => void save()}>Save it again</button></p>}
    <div className={s.card}><Score n={Math.round((pts / (wrote ? 10 : 6)) * 100) / 10} /></div>
    {parts.map(([l, g]) => g && <section key={l} className={s.part}><h3>{l} <span className={tone((g.points / g.of) * 10)}>{g.points} of {g.of}</span></h3><Checks g={g} /></section>)}
    <div className={s.acts}><button className="btn primary" onClick={() => setE(null)}>Another family</button><button className="btn" onClick={() => open(e)}>Same family again</button></div>
  </div>;
}

function Checks({ g }: { g: StepGrade }) {
  return <ul className={s.checks} role="status">{g.checks.map((c, i) => <li key={i} className={c.ok ? s.yes : s.no}><i aria-hidden="true">{c.ok ? '✓' : '✕'}</i><span><span className="sr">{c.ok ? 'Right. ' : 'Missed. '}</span>{c.text}</span></li>)}</ul>;
}
