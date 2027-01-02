'use client';
// Phone roleplay: pick a call, talk out loud, get a score and one thing to fix.
// One turn: the trucker speaks (microphone off, so it never hears itself), then the agent talks, and a short silence sends it.
import { useCallback, useEffect, useRef, useState } from 'react';
import { CALL_TYPES, CARD_PARTS, MOODS, moodOf, personaFor, typeOf, type CallCard, type Turn } from '../../src/training/calls';
import { newId } from '../../src/training/record';
import { askClient, scoreMyCall, type CallSetup } from '../../src/live/trainingClient';
import { Busy, DrillTop, FixCard, Hearing, Meter, MicNote, Score, TypeBox, mmss } from './trainingParts';
import { hush, speak, useClock, useEar } from './trainingVoice';
import s from './training.module.css';

type Phase = 'pick' | 'talking' | 'listening' | 'thinking' | 'paused' | 'stuck' | 'scoring' | 'done';
const IN_CALL: Phase[] = ['talking', 'listening', 'thinking', 'paused', 'stuck'];

export function CallPractice({ agent, live, preset, onBack, onSaved, onFinish }: {
  agent: string; /** this page is on screen and no real call is going */ live: boolean;
  /** the warm-up picks the call, and takes over when it ends */ preset?: { type: string; mood: string }; onBack: () => void; onSaved: () => void; onFinish?: (secs: number) => void;
}) {
  const [type, setType] = useState(preset?.type ?? 'book'), [mood, setMood] = useState(preset?.mood ?? 'busy');
  const [setup, setSetup] = useState<CallSetup | null>(null);
  const [phase, setPhase] = useState<Phase>('pick');
  const [turns, setTurns] = useState<Turn[]>([]);
  const [card, setCard] = useState<CallCard | null>(null);
  const [err, setErr] = useState(''), [aloud, setAloud] = useState(true), [unsaved, setUnsaved] = useState(false);
  const [down, setDown] = useState(false);   // the AI failed them, so the warm-up can still be finished
  const all = useRef<Turn[]>([]), step = useRef(0), id = useRef('');   // step: anything still on its way from an older step is ignored
  const clock = useClock(IN_CALL.includes(phase) && phase !== 'paused');
  const secs = useRef(0); secs.current = Math.round(clock.secs);   // a call can end long after the line that ends it was asked for
  const sendRef = useRef<(t: string) => void>(() => {});
  const ear = useEar(t => sendRef.current(t));
  const inCall = IN_CALL.includes(phase), who = setup ? personaFor(setup.seed) : null;
  const put = (t: Turn[]) => { all.current = t; setTurns(t); };

  const listen = useCallback(() => { setPhase('listening'); ear.take(); ear.start(); }, [ear]);
  const score = useCallback(async (c: CallSetup) => {
    step.current++; hush(); ear.stop(); ear.take(); setErr('');
    if (all.current.filter(t => t.who === 'agent').length < 2) { setPhase('pick'); setErr(down && onFinish ? 'The practice AI couldn’t take this call, so there’s no score. You can still finish your warm-up.' : 'That call was too short to score. Say at least a couple of things, then end it.'); return; }
    setPhase('scoring');
    const r = await scoreMyCall(agent, id.current, c, `${typeOf(c.type)!.label}, ${moodOf(c.mood)!.label.toLowerCase()}`, all.current, secs.current);
    if (r.error !== undefined) { setErr(r.error); setDown(true); setPhase('done'); return; }
    setCard(r.card); setPhase('done'); setUnsaved(!!r.unsaved); if (r.unsaved) setErr(`Scored, but it was not saved: ${r.unsaved}`); onSaved();
  }, [agent, ear, onSaved, down, onFinish]);

  const hear = async (c: CallSetup, text: string, over: boolean) => {
    const mine = ++step.current;
    setPhase('talking');
    if (aloud) await speak(text, personaFor(c.seed).voice); else await new Promise(r => setTimeout(r, 300));
    if (step.current !== mine) return;
    if (over) void score(c); else listen();
  };
  const reply = async (c: CallSetup) => {
    const mine = ++step.current;
    setErr(''); setPhase('thinking');
    const r = await askClient(agent, c, all.current);
    if (step.current !== mine) return;
    if (r.error !== undefined) { setErr(r.error); setDown(true); setPhase('stuck'); return; }
    if (r.text) put([...all.current, { who: 'client', text: r.text }]);
    void hear(c, r.text, r.over);
  };
  sendRef.current = t => { if (!setup || phase !== 'listening') return; ear.stop(); ear.take(); put([...all.current, { who: 'agent', text: t }]); void reply(setup); };

  const begin = (again?: CallSetup) => {
    const m = mood === 'any' ? MOODS[Math.floor(Math.random() * MOODS.length)].id : mood;
    const c = again ?? { type, mood: m, seed: Math.floor(Math.random() * 1e9) };
    id.current = newId(); setSetup(c); setCard(null); setUnsaved(false); setErr(''); clock.reset();
    const open = typeOf(c.type)!.opens; put([{ who: 'client', text: open }]); void hear(c, open, false);
  };
  // another page, or a real call: stop talking and listening at once
  useEffect(() => {
    if (live || !inCall || phase === 'paused' || phase === 'stuck') return;
    step.current++; hush(); ear.stop(); setPhase('paused');
  }, [live, inCall, phase, ear]);
  useEffect(() => () => { step.current++; hush(); }, []);

  const over = onFinish && down && !card && <button className="btn" onClick={() => onFinish(Math.round(clock.secs))}>Finish without a score</button>;
  if (phase === 'pick') return <div className={s.drill}>
    <DrillTop title={preset ? 'Your call' : 'Phone roleplay'} onBack={onBack} note="You dial. A made-up trucker picks up and talks back. End it when you have your next step, and you get a score." />
    {err && <p className="warnline" role="alert">{err}</p>}
    {!preset && <>
      <fieldset className={s.pick}><legend>Which call?</legend>
        {CALL_TYPES.map(t => <label key={t.id} className={type === t.id ? s.on : ''}><input type="radio" name="calltype" checked={type === t.id} onChange={() => setType(t.id)} /><b>{t.label}</b><span>{t.know}</span></label>)}
      </fieldset>
      <fieldset className={`${s.pick} ${s.small}`}><legend>What mood are they in?</legend>
        {[...MOODS, { id: 'any', label: 'Surprise me' }].map(m => <label key={m.id} className={mood === m.id ? s.on : ''}><input type="radio" name="mood" checked={mood === m.id} onChange={() => setMood(m.id)} /><b>{m.label}</b></label>)}
      </fieldset>
    </>}
    {preset && <p className={s.brief}><b>{typeOf(type)!.label}.</b> {typeOf(type)!.know}</p>}
    <p className={s.goal}><b>Your goal:</b> {typeOf(type)!.goal}</p>
    <div className={s.acts}><button className="btn primary" disabled={!live} onClick={() => begin()}>Dial</button>{over}
      <label className={s.check}><input type="checkbox" checked={aloud} onChange={e => setAloud(e.target.checked)} /> Hear the client out loud</label></div>
    <MicNote can={ear.can} err={ear.err} />
  </div>;

  if (phase === 'scoring') return <div className={s.drill}><DrillTop title="Call over" onBack={onBack} /><Busy>Listening back to your call…</Busy></div>;
  if (phase === 'done') return <div className={s.drill}>
    <DrillTop title={card ? (card.reached ? 'You got the next step' : 'No next step this time') : 'Call over'} onBack={onFinish && card ? () => onFinish(Math.round(clock.secs)) : onBack} note={`${typeOf(setup!.type)!.label}, ${moodOf(setup!.mood)!.label.toLowerCase()}. ${mmss(clock.secs)} with ${who!.name}.`} />
    {err && <p className="warnline" role="alert">{err}</p>}
    {card && <div className={s.result}>
      <div className={s.card}><Score n={card.score} />{CARD_PARTS.map(([k, l]) => <Meter key={k} label={l} n={card.parts[k]} />)}</div>
      <FixCard worked={card.worked} fix={card.fix} line={card.line} />
    </div>}
    <div className={s.acts}>
      {(!card || unsaved) && <button className="btn primary" onClick={() => void score(setup!)}>Score it again</button>}{over}
      {onFinish ? card && <button className="btn primary" onClick={() => onFinish(Math.round(clock.secs))}>Finish warm-up</button>
        : <><button className={card ? 'btn primary' : 'btn'} onClick={() => begin(setup!)}>Same call again</button><button className="btn" onClick={() => setPhase('pick')}>Pick another call</button></>}
    </div>
    <Words turns={turns} name={who!.name} open={!card} />
  </div>;

  const last = [...turns].reverse().find(t => t.who === 'client');
  const say = { talking: `${who!.name} is talking`, listening: ear.on ? 'Your turn. Just talk' : 'Your turn', thinking: `${who!.name} is about to answer`, paused: 'Paused', stuck: 'The line dropped' }[phase as 'talking'];
  return <div className={s.drill}>
    <div className={s.phone}>
      <div className={s.caller}>
        <span className={`${s.face} ${phase === 'talking' ? s.talk : phase === 'listening' && ear.on ? s.hear : ''}`} aria-hidden="true">{who!.name[0]}</span>
        <div><h2>{who!.name}</h2><p role="status">{say}</p></div>
        <time>{mmss(clock.secs)}</time>
      </div>
      <p className={s.caption}>{last?.text}</p>
      {phase === 'listening' && <Hearing text={ear.text} on={ear.on} hint={ear.on ? 'Listening. Stop talking when you’re done and it answers.' : 'Type what you would say.'} />}
      {phase === 'paused' && <p className={s.hearing}>{live ? 'You stepped away, so the call is on hold.' : 'On hold until your real call is over.'}</p>}
      {phase === 'stuck' && <p className={s.hearing} role="alert">{err}</p>}
      <div className={s.phoneActs}>
        {phase === 'listening' && ear.on && <button className={s.pbtn} disabled={!ear.text} onClick={() => sendRef.current(ear.text)}>Done talking</button>}
        {phase === 'paused' && live && <button className={s.pbtn} onClick={listen}>Pick it back up</button>}
        {phase === 'stuck' && <button className={s.pbtn} onClick={() => void reply(setup!)}>Try that again</button>}
        <button className={`${s.pbtn} ${s.hang}`} onClick={() => void score(setup!)}>End call</button>
      </div>
    </div>
    <p className={s.goal}><b>Your goal:</b> {typeOf(setup!.type)!.goal} {typeOf(setup!.type)!.know}</p>
    <MicNote can={ear.can} err={ear.err} onRetry={phase === 'listening' ? ear.start : undefined} />
    {phase === 'listening' && <TypeBox label="Or type what you say" button="Say it" autoFocus={!ear.can} onSend={t => sendRef.current(t)} />}
    <Words turns={turns} name={who!.name} />
  </div>;
}

function Words({ turns, name, open = false }: { turns: Turn[]; name: string; open?: boolean }) {
  return <details className={s.words} open={open}><summary>What was said</summary>
    <ol>{turns.map((t, i) => <li key={i} className={t.who === 'agent' ? s.mine : ''}><b>{t.who === 'agent' ? 'You' : name}</b>{t.text}</li>)}</ol></details>;
}
