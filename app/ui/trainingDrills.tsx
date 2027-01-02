'use client';
// Objection sprint, presentation run-through, and say this, not that.
import { useEffect, useMemo, useRef, useState } from 'react';
import { PRES_STAGES, type PresStage } from '../../src/meet/present';
import { STAGE_GUIDE, STAGE_PRACTICE } from '../../src/coach/library';
import { FAIR_SECS, LAST_CARD_SECS, SPRINT_SECS, deck, type Card, type Graded, type Loss, type Said } from '../../src/training/sprint';
import { pace, stagesFor, targetSecs, type Part, type RunCard, type RunMode } from '../../src/training/run';
import { ruleRound, ruleScore } from '../../src/training/rules';
import { newId, type Log } from '../../src/training/record';
import { saveLog, scoreMyRun, scoreMySprint } from '../../src/live/trainingClient';
import { Busy, DrillTop, FixCard, Hearing, MicNote, Score, TypeBox, mmss, tone } from './trainingParts';
import { hush, speak, useClock, useEar } from './trainingVoice';
import s from './training.module.css';

interface Common { agent: string; /** page on screen, no real call going */ live: boolean; onBack: () => void; onSaved: () => void }

// ---------- objection sprint ----------
export function Sprint({ agent, live, onBack, onSaved, lost }: Common & { lost: Loss[] | null }) {
  const [phase, setPhase] = useState<'intro' | 'asking' | 'answer' | 'paused' | 'scoring' | 'done'>('intro');
  const [cards, setCards] = useState<Card[]>([]), [at, setAt] = useState(0);
  const [res, setRes] = useState<{ cards: Graded[]; score: number; fix: string } | null>(null), [err, setErr] = useState(''), [unsaved, setUnsaved] = useState(false);
  const said = useRef<Said[]>([]), step = useRef(0), id = useRef(''), began = useRef(0), spentSecs = useRef(0), nextRef = useRef<(t: string) => void>(() => {});
  const clock = useClock(phase === 'answer'), ear = useEar(t => nextRef.current(t), 1500);
  const left = Math.max(0, SPRINT_SECS - clock.secs), card = cards[at]; spentSecs.current = clock.secs;

  const ask = async (c: Card) => {
    const mine = ++step.current;
    setPhase('asking'); ear.stop(); ear.take();
    await speak(c.says, 'm');
    if (step.current !== mine) return;
    began.current = spentSecs.current; setPhase('answer'); ear.take(); ear.start();
  };
  const grade = async () => {
    step.current++; hush(); ear.stop(); ear.take(); setErr('');
    if (!said.current.some(x => x.said)) { setPhase('intro'); setErr('Nothing was heard that time. Check your microphone, or type your answers.'); return; }
    setPhase('scoring');
    const r = await scoreMySprint(agent, id.current, said.current, SPRINT_SECS);
    if (r.error !== undefined) setErr(r.error); else { setRes(r); setUnsaved(!!r.unsaved); if (r.unsaved) setErr(`Scored, but it was not saved: ${r.unsaved}`); onSaved(); }
    setPhase('done');
  };
  nextRef.current = t => {
    if (phase !== 'answer') return;
    const up = clock.secs >= SPRINT_SECS;
    // the clock ran out before they had a fair chance at this one: leave it out instead of scoring it 0
    if (t || !up || clock.secs - began.current >= FAIR_SECS) said.current.push({ id: card.id, says: card.says, said: t });
    if (SPRINT_SECS - clock.secs < LAST_CARD_SECS || at + 1 >= cards.length) { void grade(); return; }
    setAt(at + 1); void ask(cards[at + 1]);
  };
  // time's up: keep what they were in the middle of saying
  useEffect(() => { if (phase === 'answer' && clock.secs >= SPRINT_SECS) { const t = setTimeout(() => nextRef.current(ear.text), ear.text ? 600 : 0); return () => clearTimeout(t); } }, [phase, clock.secs >= SPRINT_SECS]);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!live && (phase === 'asking' || phase === 'answer')) { step.current++; hush(); ear.stop(); setPhase('paused'); } }, [live, phase, ear]);
  useEffect(() => () => { step.current++; hush(); }, []);
  const go = () => { const d = deck(lost ?? [], Math.floor(Math.random() * 1e9), 16); setCards(d); setAt(0); said.current = []; id.current = newId(); setRes(null); setUnsaved(false); setErr(''); clock.reset(); void ask(d[0]); };

  if (phase === 'intro') return <div className={s.drill}>
    <DrillTop title="Objection sprint" onBack={onBack} note={`${SPRINT_SECS} seconds of objections, one after another. Answer out loud. When you stop talking, the next one comes. The clock stops while the client talks.`} />
    {err && <p className="warnline" role="alert">{err}</p>}
    <div className={s.brief}>{lost === null ? 'Looking at your last 60 days of calls…' : lost.length ? <><b>Yours to beat, from your real calls:</b><ul>{lost.slice(0, 3).map(l => <li key={l.id}>{l.label} <span className="muted">lost {l.lost} of {l.heard}</span></li>)}</ul></>
      : 'No lost objections in your last 60 days of calls yet, so you’ll get the common ones.'}</div>
    <div className={s.acts}><button className="btn primary" disabled={lost === null || !live} onClick={go}>Start the clock</button></div>
    <MicNote can={ear.can} err={ear.err} />
  </div>;
  if (phase === 'scoring') return <div className={s.drill}><DrillTop title="Time" onBack={onBack} /><Busy>Grading {said.current.filter(x => x.said).length} answers…</Busy></div>;
  if (phase === 'done') return <div className={s.drill}>
    <DrillTop title="Your sprint" onBack={onBack} />
    {err && <p className="warnline" role="alert">{err}</p>}
    {res && <><div className={s.result}><div className={s.card}><Score n={res.score} label={`${res.cards.filter(c => c.said).length} answered`} /></div><FixCard fix={res.fix} /></div>
      <ol className={s.graded}>{res.cards.map((c, i) => <li key={i}><b className={tone(c.score)}>{c.score}</b><div><h3>“{c.says}”</h3><p>{c.said ? <>You said: {c.said}</> : <span className="muted">No answer</span>}</p>{c.note && <p className="muted">{c.note}</p>}{c.score < 8 && c.better && <p className={s.better}>Try: “{c.better}”</p>}</div></li>)}</ol></>}
    <div className={s.acts}>{(!res || unsaved) && <button className="btn primary" onClick={() => void grade()}>Grade it again</button>}<button className={res ? 'btn primary' : 'btn'} disabled={!live} onClick={go}>Go again</button></div>
  </div>;
  return <div className={s.drill}>
    <div className={`${s.phone} ${s.sprint}`}>
      <div className={s.timebar} role="timer" aria-label={`${Math.ceil(left)} seconds left`}><em style={{ width: `${(left / SPRINT_SECS) * 100}%` }} className={left < 10 ? s.low : ''} /></div>
      <div className={s.caller}><div><p role="status">{phase === 'asking' ? 'The client says' : phase === 'paused' ? 'Paused' : 'Answer it'}{card?.yours ? ' · one you lose on' : ''}</p></div><time>{Math.ceil(left)}</time></div>
      <p className={s.caption}>“{card?.says}”</p>
      {phase === 'answer' && <Hearing text={ear.text} on={ear.on} hint={ear.on ? 'Listening' : 'Type your answer.'} />}
      <div className={s.phoneActs}>
        {phase === 'paused' ? live && <button className={s.pbtn} onClick={() => void ask(card)}>Go on</button> : <button className={s.pbtn} disabled={phase !== 'answer'} onClick={() => nextRef.current(ear.text)}>{ear.text || phase !== 'answer' ? 'Next one' : 'Skip'}</button>}
        <button className={`${s.pbtn} ${s.hang}`} onClick={() => { if (phase === 'answer' && ear.text) said.current.push({ id: card.id, says: card.says, said: ear.text }); void grade(); }}>Stop</button>
      </div>
    </div>
    <MicNote can={ear.can} err={ear.err} onRetry={phase === 'answer' ? ear.start : undefined} />
    {phase === 'answer' && !ear.on && <TypeBox label="Your answer" button="Next" autoFocus onSend={t => nextRef.current(t)} />}
  </div>;
}

// ---------- presentation run-through ----------
export function RunThrough({ agent, live, onBack, onSaved, stage }: Common & { /** Coaching sent them to practice one part */ stage?: PresStage }) {
  const [mode, setMode] = useState<RunMode>(stage ? 'one' : 'quick'), [one, setOne] = useState<PresStage>(stage ?? 'Opening');
  const [phase, setPhase] = useState<'intro' | 'live' | 'paused' | 'scoring' | 'done'>('intro');
  const [at, setAt] = useState(0), [line, setLine] = useState(false), [typed, setTyped] = useState('');
  const [parts, setParts] = useState<Part[]>([]), [card, setCard] = useState<RunCard | null>(null), [err, setErr] = useState(''), [unsaved, setUnsaved] = useState(false), id = useRef('');
  const clock = useClock(phase === 'live'), ear = useEar(undefined), stages = stagesFor(mode, one), now = stages[at], target = now ? targetSecs(now, mode) : 0;
  const total = (p: Part[]) => p.reduce((a, x) => a + x.secs, 0), nextBtn = useRef<HTMLButtonElement>(null);
  useEffect(() => { if (phase === 'live' && ear.can) nextBtn.current?.focus({ preventScroll: true }); }, [phase, at, ear.can]);   // Enter goes to the next part

  const grade = async (p: Part[]) => {
    hush(); ear.stop(); ear.take(); setErr('');
    if (!p.some(x => x.said)) { setPhase('intro'); setErr('Nothing was heard that time. Check your microphone, or type what you would say.'); return; }
    setPhase('scoring');
    const r = await scoreMyRun(agent, id.current, p, mode, total(p));
    if (r.error !== undefined) setErr(r.error); else { setCard(r.card); setUnsaved(!!r.unsaved); if (r.unsaved) setErr(`Scored, but it was not saved: ${r.unsaved}`); onSaved(); }
    setPhase('done');
  };
  const go = () => { id.current = newId(); setParts([]); setAt(0); setCard(null); setUnsaved(false); setErr(''); setLine(false); setTyped(''); clock.reset(); ear.take(); ear.start(); setPhase('live'); };
  const close = (finish: boolean) => {
    const p = [...parts, { stage: now, said: `${ear.take()} ${typed}`.trim(), secs: Math.round(clock.secs) }];
    setParts(p); setTyped(''); setLine(false); clock.reset();
    if (finish || at + 1 >= stages.length) void grade(p); else setAt(at + 1);
  };
  useEffect(() => { if (!live && phase === 'live') { hush(); ear.stop(); setPhase('paused'); } }, [live, phase, ear]);

  if (phase === 'intro') return <div className={s.drill}>
    <DrillTop title="Presentation run-through" onBack={onBack} note="Give it out loud, from Opening to DocuSign, against the clock. Each part gets a score and your time against the target." />
    {err && <p className="warnline" role="alert">{err}</p>}
    <fieldset className={`${s.pick} ${s.three}`}><legend>How much?</legend>
      {([['quick', 'Quick', 'The key line of every part. About 4 minutes.'], ['full', 'Full', 'The whole presentation. About 20 minutes.'], ['one', 'One part', 'Work on a single part until it’s smooth.']] as [RunMode, string, string][]).map(([id, l, d]) =>
        <label key={id} className={mode === id ? s.on : ''}><input type="radio" name="runmode" checked={mode === id} onChange={() => setMode(id)} /><b>{l}</b><span>{d}</span></label>)}
    </fieldset>
    {mode === 'one' && <label className={s.field}>Which part?<select value={one} onChange={e => setOne(e.target.value as PresStage)}>{PRES_STAGES.map(p => <option key={p}>{p}</option>)}</select></label>}
    <div className={s.acts}><button className="btn primary" disabled={!live} onClick={go}>Start talking</button></div>
    <MicNote can={ear.can} err={ear.err} />
  </div>;
  if (phase === 'scoring') return <div className={s.drill}><DrillTop title="That’s the end" onBack={onBack} /><Busy>Going back over {parts.length === 1 ? 'that part' : `${parts.length} parts`}. This takes up to half a minute…</Busy></div>;
  if (phase === 'done') return <div className={s.drill}>
    <DrillTop title="Your run-through" onBack={onBack} note={`${mmss(total(parts))} in all. Target ${mmss(stages.reduce((a, x) => a + targetSecs(x, mode), 0))}.`} />
    {err && <p className="warnline" role="alert">{err}</p>}
    {card && <div className={s.result}><div className={s.card}><Score n={card.score} /></div><FixCard worked={card.worked} fix={card.fix} line={card.line} /></div>}
    <ol className={s.graded}>{parts.map((p, i) => { const g = card?.parts.find(x => x.stage === p.stage), pc = pace(p.secs, targetSecs(p.stage, mode));
      return <li key={i}><b className={tone(g?.score ?? null)}>{g?.score ?? '–'}</b><div><h3>{p.stage}</h3><p><span className={pc === 'good' ? '' : s.off}>{mmss(p.secs)}{pc === 'short' ? ', short' : pc === 'long' ? ', long' : ''}</span> <span className="muted">target {mmss(targetSecs(p.stage, mode))}</span></p>{g?.note && <p>{g.note}</p>}</div>
        {mode !== 'one' && g && g.score < 7 && <button className="btn sm" onClick={() => { setMode('one'); setOne(p.stage); setPhase('intro'); }}>Practice this part</button>}</li>; })}</ol>
    <div className={s.acts}>{(!card || unsaved) && <button className="btn primary" onClick={() => void grade(parts)}>Grade it again</button>}<button className={card ? 'btn primary' : 'btn'} disabled={!live} onClick={go}>Run it again</button><button className="btn" onClick={() => setPhase('intro')}>Change how much</button></div>
  </div>;
  const over = clock.secs > target * 1.33;
  return <div className={`${s.drill} ${stages.length > 1 ? s.withSteps : ''}`}>
    {stages.length > 1 && <ol className={s.steps} aria-label="Parts">{stages.map((p, i) => <li key={p} className={i < at ? s.did : i === at ? s.now : ''} aria-current={i === at ? 'step' : undefined}><span>{p}</span><i>{i < at ? mmss(parts[i].secs) : mmss(targetSecs(p, mode))}</i></li>)}</ol>}
    <div>
      <div className={s.phone}>
        <div className={s.caller}><div><h2>{now}</h2><p role="status">{phase === 'paused' ? 'Paused' : stages.length > 1 ? `Part ${at + 1} of ${stages.length}` : 'One part'}</p></div><time className={over ? s.overtime : ''}>{mmss(clock.secs)}<small>of {mmss(target)}</small></time></div>
        <p className={s.job}>{STAGE_GUIDE[now]}</p>
        {line ? <p className={s.caption}>“{STAGE_PRACTICE[now]}”</p> : <button className={s.peek} onClick={() => setLine(true)}>Show me a line to say</button>}
        <Hearing text={ear.text.length > 220 ? `…${ear.text.slice(-220)}` : ear.text} on={ear.on} hint={phase === 'paused' ? 'On hold' : ear.on ? 'Listening' : 'Type what you would say below.'} />
        <div className={s.phoneActs}>
          {phase === 'paused' ? live && <button className={s.pbtn} onClick={() => { ear.start(); setPhase('live'); }}>Go on</button> : <button ref={nextBtn} className={s.pbtn} onClick={() => close(false)}>{at + 1 >= stages.length ? 'Finish' : `Next: ${stages[at + 1]}`}</button>}
          {at + 1 < stages.length && <button className={`${s.pbtn} ${s.hang}`} onClick={() => close(true)}>Stop here</button>}
        </div>
      </div>
      <MicNote can={ear.can} err={ear.err} onRetry={phase === 'live' ? ear.start : undefined} />
      {!ear.on && phase === 'live' && <label className={s.field}>What you would say<textarea rows={4} value={typed} onChange={e => setTyped(e.target.value)} /></label>}
    </div>
  </div>;
}

// ---------- say this, not that ----------
export function Rules({ agent, mine, onBack, onSaved }: Common & { mine: boolean }) {
  const [seed, setSeed] = useState(() => 1 + Math.floor(Math.random() * 1e9)), [picks, setPicks] = useState<number[]>([]), [show, setShow] = useState(false), [err, setErr] = useState(''), id = useRef(newId());
  const qs = useMemo(() => ruleRound(seed), [seed]), from = useRef(Date.now()), next = useRef<HTMLButtonElement>(null);
  const i = show ? picks.length - 1 : picks.length, q = qs[i], done = !show && picks.length === qs.length, right = qs.filter((x, n) => x.lines[picks[n]]?.ok).length;
  useEffect(() => { if (show) next.current?.focus(); }, [show]);
  const go = () => { setShow(false); if (picks.length === qs.length) void save(); };
  const save = async () => {
    if (!mine) return; setErr('');
    const miss = qs.find((x, n) => !x.lines[picks[n]]?.ok);
    const r = await saveLog(agent, { id: id.current, kind: 'rules', label: `${qs.length} situations`, fix: miss ? `“${miss.card.client}” Say: “${miss.card.lines[0]}”` : '', secs: Math.round((Date.now() - from.current) / 1000) }, { seed, picks });
    if (r.error !== undefined) setErr(`Your score was not saved: ${r.error}`); else onSaved();
  };
  const again = () => { setSeed(1 + Math.floor(Math.random() * 1e9)); setPicks([]); setShow(false); setErr(''); from.current = Date.now(); id.current = newId(); };
  if (done) { const score = ruleScore(right, qs.length), miss = qs.filter((x, n) => !x.lines[picks[n]]?.ok);
    return <div className={s.drill}><DrillTop title={miss.length ? `${right} of ${qs.length} right` : 'All of them right'} onBack={onBack} />
      {err && <p className="warnline" role="alert">{err} <button className="linkish" onClick={() => void save()}>Save it again</button></p>}
      <div className={s.card}><Score n={score} /></div>
      {miss.length > 0 && <ol className={s.graded}>{miss.map(x => <li key={x.card.id}><div><h3>“{x.card.client}”</h3><p className={s.better}>Say: “{x.card.lines[0]}”</p><p className="muted">{x.card.why}</p></div></li>)}</ol>}
      <div className={s.acts}><button className="btn primary" onClick={again}>Another round</button><button className="btn" onClick={onBack}>All practice</button></div></div>; }
  const picked = show ? picks[i] : null;
  return <div className={s.drill}>
    <DrillTop title="Say this, not that" onBack={onBack} note="What would you say? These are practice cards. The company’s own rules always come first."><span className={s.count}>{i + 1} of {qs.length}</span></DrillTop>
    <div className={s.quiz} key={q.card.id}>
      <span className={s.topic}>{q.card.topic}</span><p className={s.ask}>“{q.card.client}”</p>
      <div className={s.choices}>{q.lines.map((l, n) => <button key={n} disabled={show} className={show ? (l.ok ? s.right : n === picked ? s.wrong : s.dim) : ''} onClick={() => { setPicks([...picks, n]); setShow(true); }}>{l.text}{show && (l.ok || n === picked) && <b>{l.ok ? 'Say this' : 'Not that'}</b>}</button>)}</div>
      {show && <div className={s.why} role="status"><p><b>{q.lines[picked!].ok ? 'Right.' : 'Not that one.'}</b> {q.card.why}</p><button ref={next} className="btn primary" onClick={go}>{picks.length === qs.length ? 'See my score' : 'Next'}</button></div>}
    </div>
  </div>;
}
