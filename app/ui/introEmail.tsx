'use client';
// Meeting introduction (George, 2026-12-07): sent to the contact before the meeting. The meeting activates their no-cost
// benefits and goes over the permanent benefit; the email gives an enticing overview of both (nothing attached but the
// meeting letter, which union contacts may have and truckers don't). Previewed, tested, then sent from their Gmail.
import { useEffect, useMemo, useState } from 'react';
import { LIVE, connectGoogleCalendar, db } from '../../src/live/supabase';
import { buildFollowUp, emailProblems, type IntroEmail, type Signature } from '../../src/email/followUp';
import { useMyEmails } from '../../src/app-store/useMyEmails';
import { MyEmailsDialog } from './myEmails';
import type { Contact } from '../../src/rules/types';
import { Dialog } from './shared';
import { SignatureDialog, loadSignature } from './followUpEmail';
import { signoffFor } from './meetingEmail';
import { useEditableEmail } from './emailEdit';
import { ClaimReview } from './claimReview';
import type { ClaimWarning } from '../../src/email/claims';

const TZ = 'America/New_York';
/** "on Thursday at 6pm" from the booked time, or '' when nothing is booked. */
export function meetingWhen(callAt: number | null | undefined, now: number, tz = TZ): string {
  if (!callAt || callAt < now) return '';
  const time = new Intl.DateTimeFormat('en-US', { timeZone: tz, hour: 'numeric', minute: '2-digit' }).format(callAt).replace(':00', '').replace(' ', '').toLowerCase();
  const day = (t: number) => new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(t);
  if (day(callAt) === day(now)) return `today at ${time}`;
  if (day(callAt) === day(now + 86_400_000)) return `tomorrow at ${time}`;
  return `on ${new Intl.DateTimeFormat('en-US', { timeZone: tz, weekday: 'long', ...(callAt - now >= 6 * 86_400_000 ? { month: 'long', day: 'numeric' } : {}) }).format(callAt)} at ${time}`;
}
const LETTER_KEY = (agent: string) => `dispatch-intro-letter:${agent}`;
const pdfToB64 = (f: File) => new Promise<string>((ok, bad) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1] ?? ''); r.onerror = bad; r.readAsDataURL(f); });

export function IntroEmailDialog({ agent, agentName, agentEmail, contact, onClose, onSent }: {
  agent: string; agentName: string; agentEmail?: string; contact: Contact; onClose: () => void; onSent: (note: string, email: string) => void;
}) {
  const now = useMemo(() => Date.now(), []);
  const [sig, setSig] = useState<Signature | null>(null);
  const [sigOpen, setSigOpen] = useState(false);
  useEffect(() => { void loadSignature(agent, agentName, agentEmail).then(setSig); }, [agent, agentName, agentEmail]);
  const myWords = useMyEmails(agent);
  const [wordsOpen, setWordsOpen] = useState(false);
  const [first, setFirst] = useState(contact.first);
  const [to, setTo] = useState(contact.email ?? '');
  const [cc, setCc] = useState('');
  // Hardcards come from union cards; everyone else is a trucker contact
  const [audience, setAudience0] = useState<'union' | 'trucker'>(contact.list === 'Hardcards' ? 'union' : 'trucker');
  const [group, setGroup] = useState('');
  const [when, setWhen] = useState(meetingWhen(contact.callAt, now));
  const [guests, setGuests] = useState(true);
  const [signoff, setSignoff] = useState(signoffFor(now));
  // the meeting letter is the same for every member, so this browser keeps the last one (George, 2026-12-07)
  const [letter, setLetter] = useState<{ name: string; b64: string } | null>(null);
  const [useLetter, setUseLetter] = useState(false);
  useEffect(() => { try { const v = JSON.parse(localStorage.getItem(LETTER_KEY(agent)) ?? 'null'); if (v?.b64) { setLetter(v); setUseLetter(audience === 'union'); } } catch { /* none */ } }, [agent]); // eslint-disable-line react-hooks/exhaustive-deps
  // truckers never got a letter: switching to Trucker unticks it
  const setAudience = (a: 'union' | 'trucker') => { setAudience0(a); setUseLetter(a === 'union' && !!letter); };
  const pick = async (f: File | undefined) => {
    if (!f) return;
    const b64 = await pdfToB64(f);
    const v = { name: f.name, b64 };
    setLetter(v); setUseLetter(true);
    try { localStorage.setItem(LETTER_KEY(agent), JSON.stringify(v)); } catch { /* too big to keep: used for this email only */ }
  };
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  const [reconnect, setReconnect] = useState(false);
  const [sent, setSent] = useState('');

  const email: IntroEmail = { kind: 'intro', words: myWords.words, first, to, cc, audience, group, when, guests, letter: useLetter, signoff };
  const problems = emailProblems(email, { hasUpload: !!letter });
  const testProblems = problems.filter(p => p !== 'a valid email address' && p !== 'a valid cc address');
  const built = useMemo(() => (sig ? buildFollowUp(email, sig, now) : null), [JSON.stringify(email), sig]); // eslint-disable-line react-hooks/exhaustive-deps
  const preview = built ? built.html.replace(/cid:siglogo/g, '/email/logo.png').replace(/cid:sigphoto/g, sig?.photo ?? '') : '';
  const ed = useEditableEmail(preview, sig?.photo);

  const [review, setReview] = useState<ClaimWarning[]>([]);
  const send = async (test: boolean, reviewed: ClaimWarning[] = []) => {
    if (!sig || (test ? testProblems : problems).length) return;
    setErr(''); setReview([]); setReconnect(false); setSent(''); setBusy(test ? 'Sending a test to you…' : 'Sending…');
    try {
      const { data } = await db().auth.getSession();
      const r = await fetch('/api/email/send', { method: 'POST', headers: { Authorization: `Bearer ${data.session?.access_token ?? ''}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, html: ed.html(), signature: sig, certificate: useLetter && letter ? letter.b64 : undefined, test, reviewed: reviewed.map(w => w.quote) }) });
      const j = await r.json().catch(() => ({})) as { error?: string; reconnect?: boolean; to?: string; subject?: string; review?: ClaimWarning[] };
      if (r.status === 409 && j.review?.length) { setReview([...reviewed, ...j.review]); return; }
      if (!r.ok) { setErr((j.error ?? `Could not send (${r.status})`).replace('The certificate has to be a PDF.', 'The meeting letter has to be a PDF.')); setReconnect(!!j.reconnect); return; }
      if (test) { setSent(`Test sent to ${j.to}. Check your inbox, then send it to ${first}.`); return; }
      onSent(`Emailed: "${j.subject}" to ${[to.trim(), cc.trim()].filter(Boolean).join(', ')}`, to.trim());
      onClose();
    } catch (e) { setErr((e as Error).message); } finally { setBusy(''); }
  };

  return <Dialog title={`Meeting introduction email: ${contact.first} ${contact.last}`} onClose={busy ? () => {} : onClose} wide="x">
    <div className="fuemail">
      <div className="fuform rform">
        <div className="grid2">
          <label className="fld"><span>First name</span><input value={first} onChange={e => setFirst(e.target.value)} /></label>
          <label className="fld"><span>{audience === 'union' ? 'Union' : 'Company or association'} <em>optional</em></span><input value={group} onChange={e => setGroup(e.target.value)} placeholder={audience === 'union' ? 'your union' : 'the transportation industry'} /></label>
        </div>
        <div className="chips mini">{([['union', 'Union contact'], ['trucker', 'Trucker']] as const).map(([k, l]) =>
          <button type="button" key={k} className={audience === k ? 'on' : ''} onClick={() => setAudience(k)}>{l}</button>)}</div>
        <label className="fld"><span>To</span><input type="email" inputMode="email" value={to} onChange={e => setTo(e.target.value)} placeholder="client@email.com" /></label>
        <label className="fld"><span>Cc <em>optional (commas between)</em></span><input value={cc} onChange={e => setCc(e.target.value)} /></label>
        <label className="fld"><span>Meeting time <em>optional</em></span><input value={when} onChange={e => setWhen(e.target.value)} placeholder="on Thursday at 6pm" /></label>
        <label className="chk"><input type="checkbox" checked={guests} onChange={e => setGuests(e.target.checked)} /> Say a spouse or financial helper is welcome to join</label>

        <label className="chk"><input type="checkbox" checked={useLetter} disabled={!letter} onChange={e => setUseLetter(e.target.checked)} /> Attach the meeting letter{letter ? ` (${letter.name})` : ''}</label>
        <label className="fld"><span>{letter ? 'Use a different letter' : 'Meeting letter (PDF)'} <em>optional, remembered on this computer</em></span>
          <input type="file" accept="application/pdf" onChange={e => void pick(e.target.files?.[0])} /></label>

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
    {sigOpen && <SignatureDialog agent={agent} name={agentName} email={agentEmail} onClose={() => setSigOpen(false)} onSaved={setSig} />}
    {wordsOpen && <MyEmailsDialog agent={agent} agentName={agentName} agentEmail={agentEmail} words={myWords.words} onSave={myWords.save} onClose={() => setWordsOpen(false)} />}
  </Dialog>;
}
