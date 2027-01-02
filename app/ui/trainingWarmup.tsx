'use client';
// The daily warm-up: one script, one objection, one call. About ten minutes, before dialing.
import { useEffect, useRef, useState } from 'react';
import type { Warmup } from '../../src/training/warmup';
import { moodOf, typeOf } from '../../src/training/calls';
import type { Graded } from '../../src/training/sprint';
import { newId } from '../../src/training/record';
import { saveLog, scoreMySprint } from '../../src/live/trainingClient';
import { CallPractice } from './trainingCall';
import { Busy, DrillTop, Hearing, MicNote, TypeBox, tone } from './trainingParts';
import { hush, speak, useEar } from './trainingVoice';
import s from './training.module.css';

const STEPS = ['Say your script', 'One objection', 'One call'];
/** How much of the script was said, by its longer words. Good enough to tell a real read from a mumble. */
export function covered(script: string, said: string): number {
  const w = (t: string) => t.toLowerCase().replace(/[’']/g, '').match(/[a-z]{4,}/g) ?? [];
  const need = [...new Set(w(script))], got = new Set(w(said));
  return need.length ? Math.round((need.filter(x => got.has(x)).length / need.length) * 100) : 0;
}

export function WarmUp({ agent, mine, live, w, onBack, onSaved, onDone }: { agent: string; mine: boolean; live: boolean; w: Warmup; onBack: () => void; onSaved: () => void; onDone: () => void }) {
  const [at, setAt] = useState(0), [err, setErr] = useState(''), from = useRef(Date.now()), id = useRef(newId()), busy = useRef(false);
  const finish = async (secs: number) => {
    if (busy.current) return; busy.current = true;
    if (mine) { const r = await saveLog(agent, { id: id.current, kind: 'warmup', label: 'Warm-up', secs: Math.max(secs, Math.round((Date.now() - from.current) / 1000)) }); busy.current = false; if (r.error !== undefined) { setErr(`Your warm-up was not saved: ${r.error} Press finish to try again.`); return; } }
    onSaved(); onDone();
  };
  const bar = <ol className={s.three3} aria-label="Warm-up steps">{STEPS.map((t, i) => <li key={t} className={i < at ? s.did : i === at ? s.now : ''} aria-current={i === at ? 'step' : undefined}>{t}</li>)}</ol>;
  return <div>{bar}{err && <p className="warnline" role="alert">{err}</p>}
    {at === 0 ? <Script w={w} live={live} onBack={onBack} onNext={() => setAt(1)} />
      : at === 1 ? <OneObjection agent={agent} w={w} live={live} onBack={onBack} onNext={() => setAt(2)} />
        : <CallPractice agent={agent} live={live} preset={{ type: w.typeId, mood: w.moodId }} onBack={onBack} onSaved={onSaved} onFinish={secs => void finish(secs)} />}
  </div>;
}

function Script({ w, live, onBack, onNext }: { w: Warmup; live: boolean; onBack: () => void; onNext: () => void }) {
  const ear = useEar(), [best, setBest] = useState<number | null>(null);
  useEffect(() => { if (!live) { ear.stop(); hush(); } }, [live, ear]);
  const stop = () => { ear.stop(); const t = ear.take(); if (t) setBest(covered(w.opener.line, t)); };
  return <div className={s.drill}>
    <DrillTop title="Say your script out loud" onBack={onBack} note={`Twice, standing up, like someone just picked up. ${w.opener.from === 'Sample' ? 'This is sample wording. George can put your team’s own here.' : w.opener.from === 'George' ? 'George’s script.' : `From your team’s calls. ${w.opener.note}`}`} />
    <blockquote className={s.script}>{w.opener.line}</blockquote>
    {ear.on && <div className={s.soft}><Hearing text={ear.text} on hint="Listening" /></div>}
    {best != null && <p role="status"><b className={tone(best / 10)}>{best}%</b> of the words came through. {best >= 75 ? 'Solid. Say it once more without looking.' : 'Slow down and say it again.'}</p>}
    <div className={s.acts}>{ear.can && (ear.on ? <button className="btn primary" onClick={stop}>I’m done</button> : <button className={best == null ? 'btn primary' : 'btn'} disabled={!live} onClick={() => { ear.take(); ear.start(); }}>{best == null ? 'Start talking' : 'Say it again'}</button>)}
      <button className={!ear.can || (best != null && !ear.on) ? 'btn primary' : 'btn'} onClick={() => { ear.stop(); onNext(); }}>{best == null ? 'I said it. Next' : 'Next'}</button></div>
    <MicNote can={ear.can} err={ear.err} />
  </div>;
}

function OneObjection({ agent, w, live, onBack, onNext }: { agent: string; w: Warmup; live: boolean; onBack: () => void; onNext: () => void }) {
  const ear = useEar(), [res, setRes] = useState<Graded | null>(null), [busy, setBusy] = useState(false), [err, setErr] = useState('');
  const step = useRef(0);   // moves on when they skip, leave, type an answer or a real call starts, so the microphone never opens late
  useEffect(() => { if (!live) { step.current++; ear.stop(); hush(); } }, [live, ear]);
  const grade = async (said: string) => {
    step.current++; hush(); ear.stop(); ear.take(); if (!said) { setErr('Nothing was heard. Try once more, or type it.'); return; }
    setErr(''); setBusy(true);
    const r = await scoreMySprint(agent, newId(), [{ id: w.card.id, says: w.card.says, said }], 30, true);
    setBusy(false); if (r.error !== undefined) setErr(r.error); else setRes(r.cards[0]);
  };
  const start = () => { const mine = ++step.current; setRes(null); setErr(''); void speak(w.card.says).then(() => { if (step.current !== mine) return; ear.take(); ear.start(); }); };
  useEffect(() => () => { step.current++; hush(); }, []);
  return <div className={s.drill}>
    <DrillTop title="Answer this one" onBack={onBack} note={w.card.yours ? 'One you’ve lost on real calls lately.' : 'One you’ll hear today.'} />
    <p className={s.ask}>“{w.card.says}”</p>
    {busy ? <Busy>Grading your answer…</Busy> : res ? <ol className={s.graded}><li><b className={tone(res.score)}>{res.score}</b><div><p>You said: {res.said}</p><p className="muted">{res.note}</p><p className={s.better}>Try: “{res.better}”</p></div></li></ol>
      : <div className={s.soft}><Hearing text={ear.text} on={ear.on} hint={ear.on ? 'Listening' : ear.can ? 'Press start, and answer out loud.' : 'Type your answer.'} /></div>}
    {err && <p className="warnline" role="alert">{err}</p>}
    {!busy && <div className={s.acts}>
      {ear.on ? <button className="btn primary" onClick={() => void grade(ear.text)}>Done talking</button> : ear.can && <button className={res ? 'btn' : 'btn primary'} disabled={!live} onClick={start}>{res ? 'Try it again' : 'Start'}</button>}
      <button className={res ? 'btn primary' : 'btn'} onClick={() => { ear.stop(); hush(); onNext(); }}>{res ? `Next: ${typeOf(w.typeId)!.label.toLowerCase()}, ${moodOf(w.moodId)!.label.toLowerCase()}` : 'Skip'}</button></div>}
    {!busy && !res && !ear.on && <TypeBox label="Or type your answer" button="Grade it" onSend={t => void grade(t)} />}
    <MicNote can={ear.can} err={ear.err} />
  </div>;
}
