'use client';
// "Meeting Overview & Key Points" email (George, 2026-11-29): after a presentation, Claude writes the opening from
// the call and Meet notes (or the agent types it), the key points follow in George's wording, then the coverage
// options if there are any, the next step and the agent's signature. Previewed, tested, then sent from their Gmail.
import { useEffect, useMemo, useState } from 'react';
import { LIVE, connectGoogleCalendar, db } from '../../src/live/supabase';
import { buildFollowUp, emailProblems, type MeetingEmail, type Signature, type Tier } from '../../src/email/followUp';
import { useMyEmails } from '../../src/app-store/useMyEmails';
import { MyEmailsDialog } from './myEmails';
import { contactForClaude } from '../../src/brief/text';
import type { Contact } from '../../src/rules/types';
import { Dialog } from './shared';
import { SignatureDialog, loadSignature, num } from './followUpEmail';
import { BusinessCardDialog, EmailCardCheck, useEmailCard } from './businessCard';
import { useEditableEmail } from './emailEdit';
import { ClaimReview } from './claimReview';
import type { ClaimWarning } from '../../src/email/claims';

const TZ = 'America/New_York';
const blankTier = (name: string): Tier => ({ name, whole: 0, extra: 0, extraKind: 'adb', monthly: 0 });
type TierText = { name: string; whole: string; extra: string; extraKind: 'adb' | 'term'; monthly: string };
const tierText = (name: string): TierText => ({ name, whole: '', extra: '', extraKind: 'adb', monthly: '' });
const fmt = (n: number) => (n ? n.toLocaleString('en-US') : '');

/** "I will call you at 3pm on Friday to …" from the booked time, or '' when nothing is booked. */
export function nextStepFor(callAt: number | null | undefined, now: number, tz = TZ): string {
  if (!callAt || callAt < now) return '';
  const time = new Intl.DateTimeFormat('en-US', { timeZone: tz, hour: 'numeric', minute: '2-digit' }).format(callAt).replace(':00', '').replace(' ', '').toLowerCase();
  const sameDay = (a: number, b: number) => new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(a) === new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(b);
  const day = sameDay(callAt, now) ? 'today' : sameDay(callAt, now + 86_400_000) ? 'tomorrow'
    : callAt - now < 6 * 86_400_000 ? `on ${new Intl.DateTimeFormat('en-US', { timeZone: tz, weekday: 'long' }).format(callAt)}`
    : `on ${new Intl.DateTimeFormat('en-US', { timeZone: tz, weekday: 'long', month: 'long', day: 'numeric' }).format(callAt)}`;
  return `I will call you at ${time} ${day} to complete the application with you at a level that is comfortable for you, so we can see if you can get approved.`;
}
/** "Have a wonderful weekend," on Friday and Saturday, "evening" after 5 PM, otherwise "day". */
export function signoffFor(now: number, tz = TZ): string {
  const wd = new Intl.DateTimeFormat('en-US', { timeZone: tz, weekday: 'short' }).format(now);
  const h = Number(new Intl.DateTimeFormat('en-US', { timeZone: tz, hour: 'numeric', hourCycle: 'h23' }).format(now));
  return wd === 'Fri' || wd === 'Sat' ? 'Have a wonderful weekend,' : h >= 17 ? 'Have a wonderful evening,' : 'Have a wonderful day,';
}

export function MeetingEmailDialog({ agent, agentName, agentEmail, contact, onClose, onSent }: {
  agent: string; agentName: string; agentEmail?: string; contact: Contact; onClose: () => void; onSent: (note: string, email: string) => void;
}) {
  const now = useMemo(() => Date.now(), []);
  const [sig, setSig] = useState<Signature | null>(null);
  const [sigOpen, setSigOpen] = useState(false);
  const [cardOpen, setCardOpen] = useState(false); const [cardRev, setCardRev] = useState(0);
  const bcard = useEmailCard(agent, cardRev);
  useEffect(() => { void loadSignature(agent, agentName, agentEmail).then(setSig); }, [agent, agentName, agentEmail]);
  const myWords = useMyEmails(agent);
  const [wordsOpen, setWordsOpen] = useState(false);
  const [first, setFirst] = useState(contact.first);
  const [to, setTo] = useState(contact.email ?? '');
  const [cc, setCc] = useState('');
  const [opening, setOpening] = useState('');
  const [hint, setHint] = useState('');
  const [ai, setAi] = useState<{ state: 'idle' | 'busy' | 'none' | 'done' | 'err'; msg?: string; notes?: number }>({ state: 'idle' });
  const [hasTiers, setHasTiers] = useState(true);
  const [tiers, setTiers] = useState<TierText[]>([tierText('Gold'), tierText('Silver'), tierText('Bronze')]);
  const [foc, setFoc] = useState(true);
  const [termWhole, setTermWhole] = useState(true);
  const [nextStep, setNextStep] = useState(nextStepFor(contact.callAt, now));
  const [signoff, setSignoff] = useState(signoffFor(now));
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  const [reconnect, setReconnect] = useState(false);
  const [sent, setSent] = useState('');

  const write = async () => {
    setAi({ state: 'busy' });
    if (!LIVE) { await new Promise(r => setTimeout(r, 600));
      setOpening(`It was great meeting with you earlier! I completely understand wanting to take some time to think it over. Keep in mind the coverage amount and the monthly payment are almost entirely customizable, so we will find a plan that makes sense for you.`);
      setAi({ state: 'done', notes: 2 }); return; }
    try {
      const { data } = await db().auth.getSession();
      const r = await fetch('/api/email/opening', { method: 'POST', headers: { Authorization: `Bearer ${data.session?.access_token ?? ''}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ first, phones: [contact.phone, contact.backup].filter(Boolean), contactId: contact.id, contactText: contactForClaude(contact, now, TZ), hint }) });
      const j = await r.json().catch(() => ({})) as { opening?: string; error?: string; notes?: number };
      if (j.error === 'none') { setAi({ state: 'none' }); return; }
      if (!r.ok || !j.opening) { setAi({ state: 'err', msg: j.error ?? `Could not write it (${r.status})` }); return; }
      setOpening(j.opening); setAi({ state: 'done', notes: j.notes ?? 0 });
    } catch (e) { setAi({ state: 'err', msg: (e as Error).message }); }
  };
  useEffect(() => { void write(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const email: MeetingEmail = { kind: 'meeting', words: myWords.words, first, to, cc, opening, foc, termWhole, nextStep, signoff,
    tiers: hasTiers ? tiers.map(t => ({ ...blankTier(t.name), whole: num(t.whole), extra: num(t.extra), extraKind: t.extraKind, monthly: num(t.monthly) })) : [] };
  const problems = emailProblems(email, { hasUpload: false });
  const testProblems = problems.filter(p => p !== 'a valid email address' && p !== 'a valid cc address');
  const built = useMemo(() => (sig ? buildFollowUp(email, sig, now) : null), [JSON.stringify(email), sig]); // eslint-disable-line react-hooks/exhaustive-deps
  const preview = built ? built.html.replace(/cid:siglogo/g, '/email/logo.png').replace(/cid:sigphoto/g, sig?.photo ?? '') : '';
  const ed = useEditableEmail(preview, sig?.photo);

  const setTier = (i: number, k: keyof TierText, v: string) => setTiers(ts => ts.map((t, j) => (j === i ? { ...t, [k]: v } : t)));
  const tidy = (i: number, k: 'whole' | 'extra' | 'monthly') => setTiers(ts => ts.map((t, j) => { if (j !== i) return t; const n = num(t[k]); return { ...t, [k]: k === 'monthly' ? (n ? String(Math.round(n * 100) / 100) : t[k]) : (n ? fmt(n) : t[k]) }; }));

  const [review, setReview] = useState<ClaimWarning[]>([]);
  const send = async (test: boolean, reviewed: ClaimWarning[] = []) => {
    if (!sig || (test ? testProblems : problems).length) return;
    setErr(''); setReview([]); setReconnect(false); setBusy(test ? 'Sending a test to you…' : 'Sending…');
    try {
      const { data } = await db().auth.getSession();
      const r = await fetch('/api/email/send', { method: 'POST', headers: { Authorization: `Bearer ${data.session?.access_token ?? ''}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, html: ed.html(), signature: sig, card: bcard.attach ? bcard.card : undefined, test, reviewed: reviewed.map(w => w.quote) }) });
      const j = await r.json().catch(() => ({})) as { error?: string; reconnect?: boolean; to?: string; subject?: string; review?: ClaimWarning[] };
      if (r.status === 409 && j.review?.length) { setReview([...reviewed, ...j.review]); return; }
      if (!r.ok) { setErr(j.error ?? `Could not send (${r.status})`); setReconnect(!!j.reconnect); return; }
      if (test) { setSent(`Test sent to ${j.to}. Check your inbox, then send it to ${first}.`); return; }
      onSent(`Emailed: "${j.subject}" to ${to.trim()}`, to.trim());
      onClose();
    } catch (e) { setErr((e as Error).message); } finally { setBusy(''); }
  };

  return <Dialog title={`Meeting overview email: ${contact.first} ${contact.last}`} onClose={busy ? () => {} : onClose} wide="x">
    <div className="fuemail">
      <div className="fuform rform">
        <div className="grid2">
          <label className="fld"><span>First name</span><input value={first} onChange={e => setFirst(e.target.value)} /></label>
          <label className="fld"><span>Cc <em>optional</em></span><input type="email" value={cc} onChange={e => setCc(e.target.value)} /></label>
        </div>
        <label className="fld"><span>To</span><input type="email" inputMode="email" value={to} onChange={e => setTo(e.target.value)} placeholder="client@email.com" /></label>

        <label className="fld"><span>Opening paragraph <em>{ai.state === 'done' ? `written by Claude from ${ai.notes ? `${ai.notes} call note${ai.notes === 1 ? '' : 's'}` : 'their record'}, edit freely` : 'about them and the meeting'}</em></span>
          <textarea rows={6} value={opening} onChange={e => setOpening(e.target.value)} placeholder={ai.state === 'busy' ? 'Claude is reading the call notes…' : 'It was great meeting with you earlier! …'} /></label>
        {ai.state === 'none' && <p className="hint">No call notes or transcripts for {first || 'this contact'} yet, so type your own opening (or tell Claude a few words below).</p>}
        {ai.state === 'err' && <p className="warnline">{ai.msg}</p>}
        <div className="mtai">
          <input value={hint} onChange={e => setHint(e.target.value)} placeholder="Optional: tell Claude what to mention, e.g. wants to talk to his wife first" aria-label="What to mention" />
          <button type="button" className="btn sm" disabled={ai.state === 'busy'} onClick={() => void write()}>{ai.state === 'busy' ? 'Writing…' : opening ? 'Rewrite with Claude' : 'Write with Claude'}</button>
        </div>
        <p className="hint">The email adds &ldquo;Below is a summary of our discussion:&rdquo; after it.</p>

        <label className="fld"><span>Key points</span></label>
        <label className="chk"><input type="checkbox" checked={foc} onChange={e => setFoc(e.target.checked)} /> Freedom of Choice Certificate (help with funeral costs)</label>
        <label className="chk"><input type="checkbox" checked={termWhole} onChange={e => setTermWhole(e.target.checked)} /> Term vs. Whole Life</label>

        <label className="chk"><input type="checkbox" checked={hasTiers} onChange={e => setHasTiers(e.target.checked)} /> Coverage options</label>
        {hasTiers && <div className="fubox mttiers">
          {tiers.map((t, i) => <div className="mttier" key={i}>
            <div className="mtrow1">
              <input className="mtname" value={t.name} onChange={e => setTier(i, 'name', e.target.value)} aria-label="Option name" />
              {tiers.length > 1 && <button type="button" className="linkish" onClick={() => setTiers(ts => ts.filter((_, j) => j !== i))}>Remove</button>}
            </div>
            <div className="grid3">
              <label className="fld"><span>Whole life</span><input inputMode="decimal" value={t.whole} placeholder="225k" onChange={e => setTier(i, 'whole', e.target.value)} onBlur={() => tidy(i, 'whole')} /></label>
              <label className="fld"><span><select value={t.extraKind} onChange={e => setTier(i, 'extraKind', e.target.value)} aria-label="Extra coverage kind"><option value="adb">+ ADB</option><option value="term">+ Term</option></select> <em>optional</em></span>
                <input inputMode="decimal" value={t.extra} placeholder="200k" onChange={e => setTier(i, 'extra', e.target.value)} onBlur={() => tidy(i, 'extra')} /></label>
              <label className="fld"><span>Monthly</span><input inputMode="decimal" value={t.monthly} placeholder="162" onChange={e => setTier(i, 'monthly', e.target.value)} onBlur={() => tidy(i, 'monthly')} /></label>
            </div>
          </div>)}
          {tiers.length < 4 && <button type="button" className="linkish" onClick={() => setTiers(ts => [...ts, tierText(['Gold', 'Silver', 'Bronze', 'Platinum'].find(n => !ts.some(t => t.name === n)) ?? `Option ${ts.length + 1}`)])}>+ Another option</button>}
          <p className="hint">ADB adds the &ldquo;if accidental death&rdquo; total for you. Leave an option blank to skip it.</p>
        </div>}

        <label className="fld"><span>Next step <em>optional</em></span><textarea rows={2} value={nextStep} onChange={e => setNextStep(e.target.value)} placeholder="I will call you at 5pm on Monday to complete the application…" /></label>
        <label className="fld"><span>Sign-off</span><input value={signoff} onChange={e => setSignoff(e.target.value)} /></label>
        <div className="chips mini">{['Have a wonderful day,', 'Have a wonderful evening,', 'Have a wonderful weekend,', 'Talk soon,'].map(s =>
          <button type="button" key={s} className={signoff === s ? 'on' : ''} onClick={() => setSignoff(s)}>{s.replace(/,$/, '')}</button>)}</div>
        <p className="hint">Signed as {sig?.name ?? '…'} · <button type="button" className="linkish" onClick={() => setSigOpen(true)}>Edit my signature</button> · <button type="button" className="linkish" onClick={() => setWordsOpen(true)}>Change my standard wording</button></p>
      </div>
      <div className="fuprev">
        <div className="eyebrow">Preview · {built?.subject}{ed.note}</div>
        <iframe ref={ed.frame} title="Email preview (click to edit)" />
      </div>
    </div>
    {review.length > 0 && <ClaimReview items={review} busy={!!busy} onFix={() => setReview([])} onSend={() => void send(false, review)} />}
    {err && <div className="warnbox"><p>{err}</p>{reconnect && <button className="btn sm" onClick={() => void connectGoogleCalendar()}>Connect Google</button>}</div>}
    {sent && <p className="okline">{sent}</p>}
    <div className="bar">
      <span className="muted">{busy || (problems.length ? `Still needed: ${problems.join(', ')}` : !LIVE ? 'Sending works on the live Dispatch.' : '')}</span>
      <button className="btn" disabled={!!busy} onClick={onClose}>Not now</button>
      <button className="btn" disabled={!!busy || !!testProblems.length || !LIVE} onClick={() => void send(true)}>Send me a test</button>
      <button className="btn primary" disabled={!!busy || !!problems.length || !LIVE} onClick={() => void send(false)}>Send to {first || 'client'}</button>
    </div>
    {cardOpen && <BusinessCardDialog agent={agent} mms onClose={() => { setCardOpen(false); setCardRev(r => r + 1); }} />}
    {sigOpen && <SignatureDialog agent={agent} name={agentName} email={agentEmail} onClose={() => setSigOpen(false)} onSaved={setSig} />}
    {wordsOpen && <MyEmailsDialog agent={agent} agentName={agentName} agentEmail={agentEmail} words={myWords.words} onSave={myWords.save} onClose={() => setWordsOpen(false)} />}
  </Dialog>;
}
