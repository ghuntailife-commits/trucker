'use client';
// "My emails" (George, 2026-12-21): "allow agents to edit the content of the emails". Each agent rewrites any piece
// of any email Dispatch sends for them; the standard wording stays the default and is one click away. The preview is
// the whole email as a client would get it, with a made-up client. Every piece can be changed or left out (George,
// 2026-12-29: "allow them to be fully edited").
import { useEffect, useMemo, useState } from 'react';
import { buildFollowUp, type FollowUp, type Signature } from '../../src/email/followUp';
import { EMAIL_KINDS, FIELD_HINT, LEFT_OUT, WORD, WORDS, canLeaveOut, isMine, type EmailId, type MyEmails } from '../../src/email/words';
import { formsBody } from '../../src/forms/fill';
import { QFORMS } from '../../src/forms/questionnaires';
import { loadSignature } from './followUpEmail';
import { Dialog, TZ } from './shared';

const SAMPLE = { first: 'Jordan', to: 'jordan@example.com' };

/** A made-up email that shows the piece being edited. */
function sampleEmail(key: string, words: MyEmails): FollowUp | null {
  const w = WORD[key]; if (!w) return null;
  if (w.email === 'sale') {
    // the made-up sale that uses this piece: trial or not, with or without a spouse, which certificate
    const trial = ['sale.introTrial', 'sale.introBothTrial', 'sale.introClientTrial', 'sale.closeTrial', 'sale.policyTitleTrial', 'sale.payTrial', 'sale.spPayFirst', 'sale.detailsTitleTrial', 'sale.certTrial', 'sale.certLinkTrial'].includes(key);
    const spTrial = ['sale.introBothTrial', 'sale.introSpouseTrial', 'sale.spTitleTrial', 'sale.spPayTrial'].includes(key);
    const spouse = spTrial || ['sale.introBoth', 'sale.introClientTrial', 'sale.spTitle', 'sale.spPay', 'sale.spPayFirst'].includes(key);
    const cert = key === 'sale.addLater' ? 'later' : ['sale.certLink', 'sale.certLinkTrial', 'sale.signLabel'].includes(key) ? 'link' : 'blank';
    return { kind: 'sale', ...SAMPLE, when: 'today', opening: '', words,
      coverage: ['$25,000 guaranteed whole life coverage', '$100,000 of temporary death benefit'], monthly: 61.94, draftDay: '12', startMonth: 'January',
      spouse: spouse ? { first: 'Sam', coverage: ['$15,000 guaranteed whole life coverage'], monthly: 45.1, trial: spTrial } : null,
      trial, add: { amount: 4000, group: 'Teamsters Local 100', cert, signLink: 'https://example.com/sign' }, childKit: true, willKit: key !== 'sale.willOffer' };
  }
  if (w.email === 'nosale') return { kind: 'nosale', ...SAMPLE, when: 'today', opening: '', amount: 4000, group: 'Teamsters Local 100', words,
    cert: key === 'nosale.certLink' || key === 'nosale.signLabel' ? 'link' : key === 'nosale.certDigital' ? 'digital' : 'blank', signLink: 'https://example.com/sign', childKit: true };
  if (w.email === 'meeting') return { kind: 'meeting', ...SAMPLE, words, opening: 'It was great speaking with you and your wife this evening.', foc: true, termWhole: true,
    tiers: key === 'meeting.subject' ? [] : [{ name: 'Gold', whole: 25000, extra: 100000, extraKind: 'adb', monthly: 61.94 }, { name: 'Silver', whole: 25000, extra: 50000, extraKind: 'term', monthly: 48.2 }, { name: 'Bronze', whole: 25000, extra: 0, extraKind: 'adb', monthly: 40 }],
    nextStep: 'I will call you Thursday at 6:00 PM to go over any questions.', signoff: 'Have a wonderful day,' };
  if (w.email === 'intro') return { kind: 'intro', ...SAMPLE, words, audience: 'union', group: 'Teamsters Local 100', when: 'on Thursday at 6:00 PM', guests: true, letter: true, signoff: 'Have a wonderful day,' };
  return null;
}

export function MyEmailsDialog({ agent, agentName, agentEmail, words, onSave, onClose }: {
  agent: string; agentName: string; agentEmail?: string; words: MyEmails; onSave: (w: MyEmails, base: MyEmails) => Promise<void>; onClose: () => void;
}) {
  const [base] = useState<MyEmails>(words);   // as it was when this opened: only what changes here is saved
  const [edits, setEdits] = useState<MyEmails>(() => ({ ...words }));
  const [saving, setSaving] = useState<'' | 'busy' | 'failed'>('');
  const [kind, setKind] = useState<EmailId>('sale');
  const [sel, setSel] = useState('sale.thanks');
  const [sig, setSig] = useState<Signature | null>(null);
  useEffect(() => { void loadSignature(agent, agentName, agentEmail).then(setSig); }, [agent, agentName, agentEmail]);
  // what a piece said before it was left out, so putting it back keeps the agent's words
  const [before, setBefore] = useState<MyEmails>({});
  const w = WORD[sel];
  const out = edits[sel] === LEFT_OUT;
  const cur = out ? before[sel] ?? w.def : edits[sel] ?? w.def;
  const leaveOut = (on: boolean) => { if (on) setBefore(b => ({ ...b, [sel]: cur })); setEdits(e => ({ ...e, [sel]: on ? LEFT_OUT : cur })); };
  const setCur = (v: string) => setEdits(e => ({ ...e, [sel]: v }));
  const pieces = WORDS.filter(x => x.email === kind);
  const pickKind = (k: EmailId) => { setKind(k); setSel(WORDS.find(x => x.email === k)!.key); };
  const changed = (k: string) => isMine(edits, k);
  const count = (k: EmailId) => WORDS.filter(x => x.email === k && changed(x.key)).length;

  const preview = useMemo(() => {
    if (w.email === 'forms') return null;
    const e = sampleEmail(sel, edits); if (!e || !sig) return null;
    const b = buildFollowUp(e, sig, Date.now());
    return { subject: b.subject, html: b.html.replace(/cid:siglogo/g, '/email/logo.png').replace(/cid:sigphoto/g, sig.photo ?? '') };
  }, [sel, edits, sig, w.email]);
  const formsText = w.email === 'forms' ? formsBody(QFORMS.slice(0, 1), 'Jordan Sample', '12345678', Date.now(), TZ, edits, agentName) : '';

  const insert = (f: string) => setCur(`${cur}${cur.endsWith(' ') || cur.endsWith('\n') || !cur ? '' : ' '}{${f}}`);
  const shapeHint = w.shape === 'list' ? 'One bullet per line.' : w.shape === 'box' ? 'One line per row in the box. A row that starts in *italics* is set in grey.'
    : w.shape === 'para' ? 'A blank line starts a new paragraph.' : w.shape === 'subject' ? 'One line.' : w.shape === 'plain' ? 'Plain text, sent as you type it.' : '';
  const save = async () => {
    setSaving('busy');
    try { await onSave(edits, base); onClose(); } catch { setSaving('failed'); }
  };
  return <Dialog title="My emails" onClose={onClose} wide="x">
    <p className="hint" style={{ marginTop: 0 }}>Change any part of the emails Dispatch sends for you, or leave a part out. Anything you don&rsquo;t change stays the standard. You can still edit each email before it goes out. Your name, photo and contact details are in My email signature.</p>
    <div className="seg" role="tablist" style={{ marginBottom: 10, flexWrap: 'wrap' }}>
      {EMAIL_KINDS.map(k => <button key={k.id} role="tab" aria-selected={kind === k.id} className={`btn sm ${kind === k.id ? 'on' : ''}`} onClick={() => pickKind(k.id)} title={k.when}>
        {k.label}{count(k.id) ? ` · ${count(k.id)} changed` : ''}</button>)}
    </div>
    <div className="mytexts myemails">
      <div className="mtlist">
        <div className="eyebrow">{EMAIL_KINDS.find(k => k.id === kind)?.when}</div>
        {pieces.map(p => <button key={p.key} className={`mtitem ${sel === p.key ? 'on' : ''}`} onClick={() => setSel(p.key)}>
          <b>{p.label}</b><small>{edits[p.key] === LEFT_OUT ? 'Left out' : changed(p.key) ? 'Your version' : 'Standard'}</small></button>)}
      </div>
      <div className="mtedit">
        <h3>{w.label}</h3>
        {w.hint && <p className="hint" style={{ margin: 0 }}>{w.hint}</p>}
        {w.shape === 'subject'
          ? <input value={cur} disabled={out} onChange={e => setCur(e.target.value.replace(/[\r\n]+/g, ' '))} aria-label="Subject" />
          : <textarea rows={w.def.length < 90 && w.shape === 'line' ? 2 : w.shape === 'line' || w.shape === 'para' ? 5 : 9} value={cur} disabled={out} onChange={e => setCur(e.target.value)} aria-label={w.label} />}
        <div className="chips"><span className="hint">Add:</span>{w.fields.map(f => <button key={f} className="chip" disabled={out} title={FIELD_HINT[f]} onClick={() => insert(f)}>{`{${f}}`}</button>)}
          <span className="hint">{shapeHint}{w.shape !== 'subject' && w.shape !== 'plain' ? ` **bold**, *italics*${w.always ? '' : ', [link words](https://address)'}.` : ''}</span></div>
        {canLeaveOut(w) && <label className="chk"><input type="checkbox" checked={out} onChange={e => leaveOut(e.target.checked)} /> Leave this out of the email</label>}
        <div className="bar"><span className="muted" />
          {changed(sel) && <button className="linkish" onClick={() => setEdits(e => { const n = { ...e }; delete n[sel]; return n; })}>Back to the standard</button>}
        </div>
        <div className="eyebrow">Preview (a made-up client)</div>
        {w.email === 'forms'
          ? <pre className="myemails-plain">{formsText}</pre>
          : preview ? <>
            <div className="hint"><b>Subject:</b> {preview.subject}</div>
            <iframe className="myemails-frame" title="Email preview" srcDoc={`<!doctype html><body style="margin:16px;background:#fff">${preview.html}</body>`} sandbox="" />
          </> : <p className="hint">Loading…</p>}
      </div>
    </div>
    {saving === 'failed' && <p className="errline">Your changes could not be saved. Check your internet and press Save again.</p>}
    <div className="bar"><span className="muted" />
      <button className="btn" onClick={onClose}>Cancel</button>
      <button className="btn primary" disabled={saving === 'busy'} onClick={() => void save()}>{saving === 'busy' ? 'Saving…' : 'Save my emails'}</button>
    </div>
  </Dialog>;
}
