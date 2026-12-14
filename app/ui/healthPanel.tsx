'use client';
// Health questions panel (George, 2026-12-14): kept open beside Google Meet. The agent taps what the client says;
// Spotter answers with the likely class from the guides, why, and the questionnaires to fill. Answers are kept per
// contact on this computer, so closing and reopening keeps them.
import { useEffect, useMemo, useRef, useState } from 'react';
import { LIVE } from '../../src/live/supabase';
import type { Contact } from '../../src/rules/types';
import { MEDS } from '../../src/arc/meds';
import { HEALTH_CONDS, blankHealth, formsFor, hasAnswers, healthText, type HealthAnswers, type Precheck } from '../../src/arc/precheck';
import { QFORMS } from '../../src/forms/questionnaires';
import { call } from './arc';
import { Dialog } from './shared';

type Src = { n: number; title: string; text: string };
type Result = Precheck & { sources?: Src[] };
const key = (id: string) => `dispatch-health-${id}`;
const load = (id?: string): HealthAnswers => { if (!id) return blankHealth(); try { return { ...blankHealth(), ...JSON.parse(localStorage.getItem(key(id)) ?? '{}') }; } catch { return blankHealth(); } };
const LEVEL: Record<string, string> = { ok: 'OK', trial: 'Trial', decline: 'Decline', ask: 'Ask' };
const CLS: Record<string, string> = { Standard: 'ok', Trial: 'trial', Decline: 'decline', 'Need more info': 'ask' };
const DEMO: Result = { cls: 'Standard', summary: 'Both controlled with no trial triggers: Standard, $20,000 or less with no ADB, WOP or GIO riders.', forms: ['bp', 'diabetic'], ask: ['Diabetes medication: how many mg a day?'],
  reasons: [{ level: 'ok', title: 'Diabetes on pills, controlled', detail: 'Standard unless diagnosed within 6 months, hospitalized within 3 years, 1,500 mg+ a day or insulin.', sources: [1] }, { level: 'ok', title: 'Build', detail: 'Inside Standard.', sources: [] }],
  sources: [{ n: 1, title: 'Life Insurance Underwriting: Automatic Trial List', text: 'Demo passage.' }] };

export function HealthPanel({ contact, onClose, onForms, onNote }: { contact?: Contact | null; onClose: () => void;
  onForms?: (c: Contact, forms: string[]) => void; onNote?: (c: Contact, text: string) => void }) {
  const [a, setA] = useState<HealthAnswers>(() => load(contact?.id));
  const [res, setRes] = useState<Result | null>(null);
  const [busy, setBusy] = useState(false), [err, setErr] = useState(''), [stale, setStale] = useState(false);
  const [med, setMed] = useState(''), [open, setOpen] = useState<number | null>(null), [saved, setSaved] = useState(false);
  const seq = useRef(0);
  const sig = JSON.stringify(a);
  useEffect(() => { if (contact?.id) try { localStorage.setItem(key(contact.id), sig); } catch { /* */ } }, [contact?.id, sig]);
  // Spotter checks again 2 seconds after the agent stops tapping
  useEffect(() => {
    if (!hasAnswers(a)) { setRes(null); return; }
    setStale(true); setSaved(false);
    const t = setTimeout(() => void check(), 2000);
    return () => clearTimeout(t);
  }, [sig]);   // eslint-disable-line react-hooks/exhaustive-deps
  const check = async () => {
    const n = ++seq.current;
    setBusy(true); setErr('');
    if (!LIVE) { setRes(DEMO); setBusy(false); setStale(false); return; }
    const r = await call<Result>('POST', '/api/arc/precheck', { answers: a });
    if (n !== seq.current) return;
    setBusy(false); setStale(false);
    if (r.error) setErr(r.error); else setRes(r);
  };
  const set = (ch: Partial<HealthAnswers>) => setA(x => ({ ...x, ...ch }));
  const toggle = (id: string) => set({ conds: a.conds.includes(id) ? a.conds.filter(x => x !== id) : [...a.conds, id] });
  const sug = useMemo(() => { const q = med.trim().toLowerCase(); if (q.length < 2) return [];
    return MEDS.filter(m => m.names.some(n => n.toLowerCase().startsWith(q))).slice(0, 5); }, [med]);
  const addMed = (name: string) => { const v = name.trim(); if (v && !a.meds.some(m => m.toLowerCase() === v.toLowerCase())) set({ meds: [...a.meds, v] }); setMed(''); };
  const medInfo = (m: string) => MEDS.find(x => x.names.some(n => n.toLowerCase() === m.toLowerCase()));
  const inches = Number(a.ft) * 12 + Number(a.inch || 0), bmi = inches > 0 && Number(a.lb) > 0 ? Number(a.lb) / (inches * inches) * 703 : 0;
  const forms = res?.forms.length ? res.forms : formsFor(a);
  const formName = (id: string) => QFORMS.find(f => f.id === id)?.title ?? id;
  const name = contact ? `${contact.first} ${contact.last}`.trim() : '';
  const note = () => {
    if (!contact || !onNote) return;
    // one line, and no @ (a note with @ sets a callback time)
    const line = `Health check${res ? ` (likely ${res.cls})` : ''}: ${healthText(a).split('\n').join('; ')}`;
    onNote(contact, line.replace(/@/g, ' at '));
    setSaved(true);
  };
  return (
    <Dialog title={name ? `Health questions: ${name}` : 'Health questions'} onClose={onClose} wide="x">
      <div className="hq">
        <div className="hqin">
          <section className="hqsec"><h3>Build</h3>
            <div className="hqrow">
              <label>Feet<input inputMode="numeric" value={a.ft} onChange={e => set({ ft: e.target.value.replace(/\D/g, '').slice(0, 1) })} /></label>
              <label>Inches<input inputMode="numeric" value={a.inch} onChange={e => set({ inch: e.target.value.replace(/\D/g, '').slice(0, 2) })} /></label>
              <label>Pounds<input inputMode="numeric" value={a.lb} onChange={e => set({ lb: e.target.value.replace(/\D/g, '').slice(0, 3) })} /></label>
              <label>Age<input inputMode="numeric" value={a.age} onChange={e => set({ age: e.target.value.replace(/\D/g, '').slice(0, 3) })} /></label>
              <div className="seg sm">{(['male', 'female'] as const).map(s => <button key={s} aria-pressed={a.sex === s} onClick={() => set({ sex: a.sex === s ? '' : s })}>{s === 'male' ? 'M' : 'F'}</button>)}</div>
              {bmi > 0 && <span className="hint">BMI {bmi.toFixed(1)}</span>}
            </div>
          </section>
          <section className="hqsec"><h3>Tobacco or nicotine, last 12 months</h3>
            <div className="seg sm">{(['no', 'yes'] as const).map(v => <button key={v} aria-pressed={a.tobacco === v} onClick={() => set({ tobacco: a.tobacco === v ? '' : v })}>{v === 'no' ? 'No' : 'Yes'}</button>)}</div>
          </section>
          <section className="hqsec"><h3>What has a doctor told them?</h3>
            <div className="hqchips">{HEALTH_CONDS.map(c => <button key={c.id} className="hqchip" aria-pressed={a.conds.includes(c.id)} onClick={() => toggle(c.id)}>{c.name}</button>)}</div>
            {a.conds.map(id => { const c = HEALTH_CONDS.find(x => x.id === id)!; return (
              <label key={id} className="hqdet"><span>{c.name}</span>
                <input value={a.details[id] ?? ''} placeholder={c.ask} onChange={e => set({ details: { ...a.details, [id]: e.target.value } })} /></label>); })}
          </section>
          <section className="hqsec"><h3>Medications</h3>
            <input value={med} placeholder="Brand or generic name, then Enter" aria-label="Medication" onChange={e => setMed(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addMed(sug[0] && sug[0].names.some(n => n.toLowerCase() === med.trim().toLowerCase()) ? sug[0].names[0] : med); } }} />
            {sug.length > 0 && <div className="hqsug">{sug.map(m => <button key={m.generic} className="linkish" onClick={() => addMed(m.names[0])}>{m.names[0]} <small>({m.generic})</small></button>)}</div>}
            {a.meds.length > 0 && <div className="hqmeds">{a.meds.map(m => { const i = medInfo(m); return (
              <span key={m} className="hqmed">{m} <small>{i ? `${i.generic} · ${i.kind}` : 'not in Spotter’s list'}</small>
                <button aria-label={`Remove ${m}`} onClick={() => set({ meds: a.meds.filter(x => x !== m) })}>×</button></span>); })}</div>}
          </section>
          <section className="hqsec"><h3>Anything else they said</h3>
            <textarea rows={2} value={a.other} placeholder="Surgeries, hospital stays, pending tests…" onChange={e => set({ other: e.target.value })} />
          </section>
          <button className="linkish" onClick={() => { setA(blankHealth()); setRes(null); }}>Clear all answers</button>
        </div>
        <aside className={`hqout ${res ? CLS[res.cls] : ''}`} aria-live="polite">
          {!hasAnswers(a) ? <p className="hint">Tap what the client tells you. Spotter checks the guides and shows the likely class here.</p> : <>
            <div className="hqk">Likely class {busy || stale ? <span className="hint">· checking…</span> : null}</div>
            <div className="hqcls">{res?.cls ?? '…'}</div>
            {res?.summary && <p className="hqsum">{res.summary}</p>}
            {err && <p className="preview err">{err} <button className="linkish" onClick={() => void check()}>Try again</button></p>}
            {res && <ul className="hqwhy">{res.reasons.map((r, i) => (
              <li key={i}><span className={`hqtag ${r.level}`}>{LEVEL[r.level]}</span><b>{r.title}</b><div>{r.detail}</div>
                {r.sources.length > 0 && <div className="hqsrc">From: {r.sources.map(n => { const s = res.sources?.find(x => x.n === n); return s ? <button key={n} className="linkish" onClick={() => setOpen(open === n ? null : n)}>{s.title}</button> : null; })}</div>}
                {r.sources.includes(open ?? -1) && <pre className="hqpass">{res.sources?.find(x => x.n === open)?.text}</pre>}
              </li>))}</ul>}
            {res && res.ask.length > 0 && <div className="hqask"><b>Still ask</b><ul>{res.ask.map(q => <li key={q}>{q}</li>)}</ul></div>}
            {forms.length > 0 && <div className="hqforms"><b>Questionnaires to fill</b><div>{forms.map(f => <span key={f}>{formName(f)}</span>)}</div></div>}
            <div className="bar">
              {contact && onForms && forms.length > 0 && <button className="btn primary" onClick={() => onForms(contact, forms)}>Fill the questionnaires</button>}
              {contact && onNote && <button className="btn" disabled={saved} onClick={note}>{saved ? 'Saved to notes' : 'Save to notes'}</button>}
              <button className="btn" disabled={busy} onClick={() => void check()}>Check again</button>
            </div>
            <p className="hint">Spotter reads the team&rsquo;s underwriting guides. The final decision is underwriting&rsquo;s.</p>
          </>}
        </aside>
      </div>
    </Dialog>
  );
}
