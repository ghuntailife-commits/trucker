'use client';
// Underwriting questionnaires (George, 2026-12-11): pick the forms, type the answers right on the page, click to check
// boxes, then send the filled PDFs from your Gmail. The client's line reads "Signed virtually - <name>" (George's
// rule) and the agent's line gets their adopted signature from My AD&D.
import { useEffect, useMemo, useRef, useState } from 'react';
import { LIVE, connectGoogleCalendar, db } from '../../src/live/supabase';
import type { Contact } from '../../src/rules/types';
import { QFORMS } from '../../src/forms/questionnaires';
import { fieldKey, fillForm, formFileName, formsSubject, prefill, type Answers, type Common, type Mark, type QForm } from '../../src/forms/fill';
import { addresses } from '../../src/forms/send';
import { loadAddProfile, MyAddDialog } from './myAdd';
import { Dialog } from './shared';

type Tool = 'check' | 'x' | 'text';
const today = () => new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', month: '2-digit', day: '2-digit', year: 'numeric' }).format(Date.now());
const toKey = (agent: string) => `dispatch-qforms-to-${agent}`;
const b64 = (u: Uint8Array) => { let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000)); return btoa(s); };
const fromDataUrl = (u: string) => Uint8Array.from(atob(u.split(',')[1] ?? ''), c => c.charCodeAt(0));
const blank = (): Answers => ({ lines: {}, boxes: {}, marks: [] });

export function QuestionnaireDialog({ agent, agentName, contact, appNumber = '', onClose, say }: {
  agent: string; agentName: string; contact: Contact; appNumber?: string; onClose: () => void; say: (s: string) => void }) {
  const [step, setStep] = useState<'pick' | 'fill' | 'send'>('pick');
  const [pick, setPick] = useState<Set<string>>(new Set());
  const [common, setCommon] = useState({ name: `${contact.first} ${contact.last}`.trim(), app: appNumber, date: today() });
  const [ans, setAns] = useState<Record<string, Answers>>({});
  const [cur, setCur] = useState('');
  const [tool, setTool] = useState<Tool>('check');
  const [sig, setSig] = useState<string>('');
  const [addOpen, setAddOpen] = useState(false);
  const [to, setTo] = useState(''); const [cc, setCc] = useState('');
  const [subject, setSubject] = useState(''); const [subjEdited, setSubjEdited] = useState(false); const [text, setText] = useState('');
  const [busy, setBusy] = useState(''); const [err, setErr] = useState(''); const [reconnect, setReconnect] = useState(false);
  useEffect(() => { void loadAddProfile(agent).then(p => setSig(p?.sig ?? '')); }, [agent, addOpen]);
  useEffect(() => { try { const v = JSON.parse(localStorage.getItem(toKey(agent)) ?? 'null') as { to?: string; cc?: string } | null; if (v) { setTo(v.to ?? ''); setCc(v.cc ?? ''); } } catch { /* none */ } }, [agent]);
  const forms = QFORMS.filter(f => pick.has(f.id));
  const form = forms.find(f => f.id === cur) ?? forms[0];
  const autoSubject = formsSubject(common.name, forms, common.app);
  useEffect(() => { if (!subjEdited) setSubject(autoSubject); }, [autoSubject, subjEdited]);
  const com: Common = { ...common, sig: sig ? fromDataUrl(sig) : null };

  const start = () => {
    // name, app number, date and the client's virtual signature go in first; anything typed already stays
    setAns(a => { const n = { ...a }; for (const f of forms) { const pre = prefill(f, com); const old = n[f.id] ?? blank();
      n[f.id] = { ...old, lines: { ...pre, ...Object.fromEntries(Object.entries(old.lines).filter(([, v]) => v.trim())) } }; } return n; });
    setCur(forms[0]?.id ?? ''); setStep('fill');
    setText(t => t || `Attached ${forms.length === 1 ? 'is the questionnaire' : 'are the questionnaires'} for ${common.name}${common.app ? `, policy ${common.app}` : ''}:\n${forms.map(f => `- ${f.title}`).join('\n')}\n\nThank you,\n${agentName}`);
  };
  const set = (fid: string, fn: (a: Answers) => Answers) => setAns(a => ({ ...a, [fid]: fn(a[fid] ?? blank()) }));

  const build = async () => Promise.all(forms.map(async f => {
    const pdf = await fetch(`/forms/${f.id}.pdf`).then(r => r.arrayBuffer());
    return { name: formFileName(common.name, f), data: await fillForm(pdf, f, ans[f.id] ?? blank(), com) };
  }));
  const preview = async () => {
    setBusy('Building the PDFs…'); setErr('');
    try { for (const f of await build()) window.open(URL.createObjectURL(new Blob([f.data as BlobPart], { type: 'application/pdf' })), '_blank'); }
    catch (e) { setErr((e as Error).message); } finally { setBusy(''); }
  };
  const download = async () => {
    setBusy('Building the PDFs…'); setErr('');
    try { for (const f of await build()) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([f.data as BlobPart], { type: 'application/pdf' })); a.download = f.name; a.click(); } }
    catch (e) { setErr((e as Error).message); } finally { setBusy(''); }
  };
  const send = async () => {
    if (!addresses(to)?.length) { setErr('Add a valid email address to send to.'); return; }
    setBusy('Sending…'); setErr(''); setReconnect(false);
    try {
      const files = (await build()).map(f => ({ name: f.name, data: b64(f.data) }));
      const { data } = await db().auth.getSession();
      const r = await fetch('/api/forms/send', { method: 'POST', headers: { Authorization: `Bearer ${data.session?.access_token ?? ''}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ to, cc, subject, text, files, fromName: agentName }) });
      const j = await r.json().catch(() => ({})) as { error?: string; reconnect?: boolean };
      if (!r.ok) { setErr(j.error ?? `Could not send (${r.status})`); setReconnect(!!j.reconnect); return; }
      try { localStorage.setItem(toKey(agent), JSON.stringify({ to, cc })); } catch { /* no storage */ }
      say(`Questionnaires sent to ${to}.`); onClose();
    } catch (e) { setErr((e as Error).message); } finally { setBusy(''); }
  };
  const missingAgentSig = forms.some(f => f.pages.some(p => p.fields.some(x => x.k === 'asig'))) && !sig;

  return (
    <Dialog title={`Questionnaires · ${contact.first} ${contact.last}`} onClose={onClose} wide="x">
      {step === 'pick' && <>
        <div className="qcommon">
          <label>Proposed insured<input value={common.name} onChange={e => setCommon(c => ({ ...c, name: e.target.value }))} /></label>
          <label>Policy number<input value={common.app} onChange={e => setCommon(c => ({ ...c, app: e.target.value }))} placeholder="Goes on the forms and in the subject" /></label>
          <label>Date<input value={common.date} onChange={e => setCommon(c => ({ ...c, date: e.target.value }))} /></label>
        </div>
        <p className="hint">Pick the questionnaires this application needs. The name, application number and date go on each one, and the client's line reads "Signed virtually - {common.name || 'their name'}".</p>
        <div className="qpick">{QFORMS.map(f => <label key={f.id} className={pick.has(f.id) ? 'on' : ''}><input type="checkbox" checked={pick.has(f.id)}
          onChange={e => setPick(p => { const n = new Set(p); if (e.target.checked) n.add(f.id); else n.delete(f.id); return n; })} /> {f.title}</label>)}</div>
        <div className="row2 dlfoot"><span className="muted">{pick.size} picked</span>
          <span className="tbtns"><button className="btn" onClick={onClose}>Cancel</button><button className="btn primary" disabled={!pick.size || !common.name.trim()} onClick={start}>Fill them in</button></span></div>
      </>}
      {step === 'fill' && form && <>
        <div className="qtabs" role="tablist">{forms.map(f => <button key={f.id} role="tab" aria-selected={f.id === form.id} className={f.id === form.id ? 'on' : ''} onClick={() => setCur(f.id)}>{f.title}</button>)}</div>
        <div className="qtools"><span className="muted">Click the form to mark a box:</span>
          {([['check', '✓ Check'], ['x', '✗ X'], ['text', 'T Text']] as const).map(([k, l]) => <button key={k} className={`btn sm ${tool === k ? 'on' : ''}`} aria-pressed={tool === k} onClick={() => setTool(k)}>{l}</button>)}
          <span className="muted">Click a mark again to remove it. Type on the lines.</span></div>
        {missingAgentSig && <div className="nonum">Your signature isn't set up yet, so the agent line stays blank. <button className="linkish" onClick={() => setAddOpen(true)}>Set up my signature</button></div>}
        <div className="qpages">{form.pages.map((_, pi) => <QPageView key={`${form.id}-${pi}`} form={form} pi={pi} a={ans[form.id] ?? blank()} sig={sig} tool={tool} set={fn => set(form.id, fn)} />)}</div>
        <div className="row2 dlfoot"><span><button className="btn" onClick={() => setStep('pick')}>Back</button></span>
          <span className="tbtns"><button className="btn" disabled={!!busy} onClick={preview}>Preview PDF</button><button className="btn" disabled={!!busy} onClick={download}>Download</button>
            <button className="btn primary" onClick={() => setStep('send')}>Next: email it</button></span></div>
      </>}
      {step === 'send' && <>
        <div className="qsend">
          <label>To<input value={to} onChange={e => setTo(e.target.value)} placeholder="Where questionnaires go" /></label>
          <label>Cc<input value={cc} onChange={e => setCc(e.target.value)} placeholder="Optional" /></label>
          <label>Subject<input value={subject} onChange={e => { setSubject(e.target.value); setSubjEdited(true); }} /></label>
          <label>Message<textarea rows={7} value={text} onChange={e => setText(e.target.value)} /></label>
          <p className="hint">Attaching {forms.map(f => formFileName(common.name, f)).join(', ')}. It goes out from your Gmail, and Dispatch remembers the To and Cc for next time.</p>
        </div>
        <div className="row2 dlfoot"><span><button className="btn" onClick={() => setStep('fill')}>Back</button></span>
          <span className="tbtns"><button className="btn" disabled={!!busy} onClick={preview}>Preview PDF</button>
            <button className="btn primary" disabled={!!busy || !LIVE} onClick={send} title={LIVE ? '' : 'Sending works on the live app'}>Send</button></span></div>
      </>}
      {busy && <p className="hint">{busy}</p>}
      {err && <p className="err">{err} {reconnect && <button className="linkish" onClick={() => void connectGoogleCalendar()}>Connect Google again</button>}</p>}
      {addOpen && <MyAddDialog agent={agent} name={agentName} onClose={() => setAddOpen(false)} onSaved={say} />}
    </Dialog>
  );
}

/** One page: the scan, an input on each answer line, text boxes in tables, and the marks. */
function QPageView({ form, pi, a, sig, tool, set }: { form: QForm; pi: number; a: Answers; sig: string; tool: Tool; set: (fn: (a: Answers) => Answers) => void }) {
  const p = form.pages[pi];
  const box = useRef<HTMLDivElement>(null);
  const [k, setK] = useState(1);   // px per PDF point
  useEffect(() => { const el = box.current; if (!el) return; const ro = new ResizeObserver(() => setK(el.clientWidth / p.w)); ro.observe(el); return () => ro.disconnect(); }, [p.w]);
  const marks = useMemo(() => a.marks.map((m, i) => ({ m, i })).filter(x => x.m.page === pi), [a.marks, pi]);
  const click = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.target !== e.currentTarget && !(e.target as HTMLElement).classList.contains('qimg')) return;
    const r = e.currentTarget.getBoundingClientRect(); const x = (e.clientX - r.left) / k, y = (e.clientY - r.top) / k;
    const m: Mark = { page: pi, x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10, t: tool, ...(tool === 'text' ? { text: '' } : {}) };
    set(v => ({ ...v, marks: [...v.marks, m] }));
  };
  const S = (x: number, y: number, w: number, h: number): React.CSSProperties => ({ left: x * k, top: y * k, width: w * k, height: h * k, fontSize: 10 * k });
  return (
    <div className="qpage" ref={box} onClick={click} style={{ aspectRatio: `${p.w} / ${p.h}`, cursor: 'crosshair' }}>
      <img className="qimg" src={`/forms/${form.id}-${pi + 1}.png`} alt={`${form.title}, page ${pi + 1}`} draggable={false} />
      {p.fields.map((f, i) => {
        const key = fieldKey(pi, i);
        if (f.k === 'asig') return <div key={key} className="qasig" style={S(f.x + 4, f.y - 16, f.w - 8, 16)}>{sig ? <img src={sig} alt="Your signature" /> : <span>Your signature</span>}</div>;
        const left = f.k === 'nameR' ? f.x + f.w * 0.66 : f.x + 1, w = f.k === 'nameR' ? f.w * 0.33 : f.w - 2;
        return <input key={key} className={`qin ${f.k ? `k-${f.k}` : ''}`} style={S(left, f.y - 13, w, 13)} value={a.lines[key] ?? ''} aria-label={f.k ?? `Line ${i + 1}`}
          onChange={e => { const v = e.target.value; set(x => ({ ...x, lines: { ...x.lines, [key]: v } })); }} />;
      })}
      {(p.boxes ?? []).map((b, i) => { const key = fieldKey(pi, i);
        return <textarea key={key} className="qbox" style={S(b.x, b.y, b.w, b.h)} value={a.boxes[key] ?? ''}
          onChange={e => { const v = e.target.value; set(x => ({ ...x, boxes: { ...x.boxes, [key]: v } })); }} />; })}
      {marks.map(({ m, i }) => m.t === 'text'
        ? <input key={i} autoFocus={!m.text} className="qin qmark-t" style={{ left: m.x * k, top: (m.y - 7) * k, width: 140 * k, height: 13 * k, fontSize: 10 * k }} value={m.text ?? ''}
            onChange={e => { const v = e.target.value; set(x => ({ ...x, marks: x.marks.map((y, j) => (j === i ? { ...y, text: v } : y)) })); }}
            onBlur={e => { if (!e.target.value.trim()) set(x => ({ ...x, marks: x.marks.filter((_, j) => j !== i) })); }} />
        : <button key={i} className="qmark" style={{ left: (m.x - 7) * k, top: (m.y - 7) * k, width: 14 * k, height: 14 * k, fontSize: 12 * k }} aria-label="Remove this mark"
            onClick={e => { e.stopPropagation(); set(x => ({ ...x, marks: x.marks.filter((_, j) => j !== i) })); }}>{m.t === 'check' ? '✓' : '✗'}</button>)}
    </div>
  );
}
