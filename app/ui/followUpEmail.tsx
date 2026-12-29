'use client';
// Follow-up emails (George, 2026-11-27): after a Sale or No sale, the policy summary or no-cost benefits email,
// filled in from the result and the contact, previewed, then sent from the agent's own Gmail. Plus "My email
// signature" (profile menu), which every email ends with.
import { useEffect, useMemo, useState } from 'react';
import { LIVE, connectGoogleCalendar, db } from '../../src/live/supabase';
import { loadState, saveState } from '../../src/app-store/store';
import { BLANK_CERT_AMOUNT, GEORGE_SIGNATURE, blankSignature, buildFollowUp, emailProblems, type FollowUp, type MetWhen,
  type NoSaleCert, type SaleCert, type Signature } from '../../src/email/followUp';
import { useMyEmails } from '../../src/app-store/useMyEmails';
import { MyEmailsDialog } from './myEmails';
import { Dialog } from './shared';
import { contactForClaude } from '../../src/brief/text';
import { addReady, type AddProfile } from '../../src/email/addCert';
import { MyAddDialog, loadAddProfile } from './myAdd';
import { BusinessCardDialog, EmailCardCheck, useEmailCard } from './businessCard';
import type { Contact } from '../../src/rules/types';
import { money, tidyCoverage, tidyDay, tidyMonth, tidyMonthly } from '../../src/email/tidy';
import { useEditableEmail } from './emailEdit';
import { ClaimReview } from './claimReview';
import type { ClaimWarning } from '../../src/email/claims';

// ---------- signature ----------
const sigKey = (agent: string) => `dispatch-sig-${agent}`;
const sigCache = new Map<string, Signature>();

async function dataUrl(src: string): Promise<string> {
  const b = await (await fetch(src)).blob();
  return await new Promise<string>((ok, bad) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = bad; r.readAsDataURL(b); });
}
/** The agent's saved signature, or a starting one (George's own for George). */
export async function loadSignature(agent: string, name: string, email = ''): Promise<Signature> {
  if (sigCache.has(agent)) return sigCache.get(agent)!;
  const saved = await loadState<Signature>(sigKey(agent)).catch(() => null);
  let s = saved ?? (agent === 'george' ? { ...GEORGE_SIGNATURE, photo: await dataUrl('/email/photo-george.jpg').catch(() => '') } : blankSignature(name, email));
  s = { ...blankSignature(name, email), ...s };
  sigCache.set(agent, s);
  return s;
}
function saveSignature(agent: string, s: Signature) { sigCache.set(agent, s); saveState(sigKey(agent), s); }

/** Shrinks a picked photo to 128px square (JPEG) so it stays small in every email. */
export async function squarePhoto(f: File, px = 128): Promise<string> {
  const img = new Image(); img.src = URL.createObjectURL(f);
  await img.decode();
  const c = document.createElement('canvas'); c.width = c.height = px;
  const side = Math.min(img.naturalWidth, img.naturalHeight);
  c.getContext('2d')!.drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, px, px);
  URL.revokeObjectURL(img.src);
  return c.toDataURL('image/jpeg', 0.85);
}

/** Where agents make a client's AD&D signing link (George, 2026-12-01). */
const ADD_SIGNING_PAGE = 'https://agents.ariaslife.com/utilities?section=add-signing';

export function SignatureDialog({ agent, name, email, onClose, onSaved }: { agent: string; name: string; email?: string; onClose: () => void; onSaved?: (s: Signature) => void }) {
  const [s, setS] = useState<Signature | null>(null);
  useEffect(() => { void loadSignature(agent, name, email).then(setS); }, [agent, name, email]);
  if (!s) return <Dialog title="My email signature" onClose={onClose}><p className="hint">Loading…</p></Dialog>;
  const set = (k: keyof Signature, v: string) => setS({ ...s, [k]: v });
  return <Dialog title="My email signature" onClose={onClose}>
    <div className="rform sigform">
      <p className="sub">Every follow-up email ends with this, the way George&rsquo;s Gmail signature looks.</p>
      <div className="sigphoto">
        {s.photo ? <img src={s.photo} alt="" /> : <span className="sigph">No photo</span>}
        <label className="btn sm">Choose photo<input type="file" accept="image/*" hidden onChange={async e => { const f = e.target.files?.[0]; if (f) set('photo', await squarePhoto(f)); }} /></label>
        {s.photo && <button className="linkish" onClick={() => set('photo', '')}>Remove</button>}
      </div>
      <div className="grid2">
        <label className="fld"><span>Name</span><input value={s.name} onChange={e => set('name', e.target.value)} /></label>
        <label className="fld"><span>Title</span><input value={s.title} onChange={e => set('title', e.target.value)} /></label>
        <label className="fld"><span>Phone</span><input value={s.phone} onChange={e => set('phone', e.target.value)} /></label>
        <label className="fld"><span>Email</span><input value={s.email} onChange={e => set('email', e.target.value)} /></label>
        <label className="fld"><span>NPN</span><input value={s.npn} onChange={e => set('npn', e.target.value)} /></label>
        <label className="fld"><span>Website</span><input value={s.site} onChange={e => set('site', e.target.value)} /></label>
      </div>
      <div className="bar"><button className="btn" onClick={onClose}>Cancel</button>
        <button className="btn primary" disabled={!s.name.trim()} onClick={() => { saveSignature(agent, s); onSaved?.(s); onClose(); }}>Save signature</button></div>
    </div>
  </Dialog>;
}

// ---------- the email ----------
export interface EmailStart {
  kind: 'sale' | 'nosale'; contactId: string; first: string; last: string; email: string; company: string;
  /** from the sale form */ monthly?: number; wholeLife?: number; trial?: boolean;
  /** the spouse's own policy from the same sale (George, 2026-12-10) */ spouse?: { first: string; monthly: number; wholeLife: number; trial: boolean };
}

const pdfToB64 = (f: File) => new Promise<string>((ok, bad) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1] ?? ''); r.onerror = bad; r.readAsDataURL(f); });
export const num = (v: string) => money(v) || Number(String(v).replace(/[$,\s]/g, '')) || 0;   // "4k" works too
const defaultWhen = (): MetWhen => { const h = Number(new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hour: 'numeric', hourCycle: 'h23' }).format(Date.now())); return h >= 17 ? 'this evening' : 'today'; };

export function FollowUpEmailDialog({ agent, agentName, agentEmail, start, contact, onClose, onSent }: {
  agent: string; agentName: string; agentEmail?: string; start: EmailStart; contact?: Contact; onClose: () => void; onSent: (note: string, email: string) => void;
}) {
  const [sig, setSig] = useState<Signature | null>(null);
  const [sigOpen, setSigOpen] = useState(false);
  useEffect(() => { void loadSignature(agent, agentName, agentEmail).then(setSig); }, [agent, agentName, agentEmail]);
  const myWords = useMyEmails(agent);
  const [wordsOpen, setWordsOpen] = useState(false);
  // the agent's side of the standard certificate (My AD&D)
  const [addP, setAddP] = useState<AddProfile | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [cardOpen, setCardOpen] = useState(false); const [cardRev, setCardRev] = useState(0);
  const bcard = useEmailCard(agent, cardRev);
  useEffect(() => { void loadAddProfile(agent).then(setAddP); }, [agent, addOpen]);
  const sale = start.kind === 'sale';
  // shared
  const [first, setFirst] = useState(start.first);
  const [to, setTo] = useState(start.email);
  const [cc, setCc] = useState('');
  const [when, setWhen] = useState<MetWhen>(defaultWhen());
  const [childKit, setChildKit] = useState(!sale);
  // AD&D
  const [hasAdd, setHasAdd] = useState(!sale);
  const [amount, setAmount] = useState('');
  const [group, setGroup] = useState('');
  const [saleCert, setSaleCert] = useState<SaleCert>('blank');
  const [noCert, setNoCert] = useState<NoSaleCert>('blank');
  const [signLink, setSignLink] = useState('');   // AD&D signing link, when the certificate is signed online
  const [file, setFile] = useState<File | null>(null);
  // sale
  const [opening, setOpening] = useState('You made a great decision for your financial future.');
  const [coverage, setCoverage] = useState<string[]>(() => [start.wholeLife ? `$${start.wholeLife.toLocaleString('en-US')} guaranteed whole life coverage` : '', '']);
  const [monthly, setMonthly] = useState(start.monthly ? String(start.monthly) : '');
  const [draftDay, setDraftDay] = useState('');
  const [startMonth, setStartMonth] = useState('');
  const [trial, setTrial] = useState(!!start.trial);
  // the spouse's own policy (George, 2026-12-10)
  const [spOn, setSpOn] = useState(!!start.spouse);
  const [spFirst, setSpFirst] = useState(start.spouse?.first ?? '');
  const [spCov, setSpCov] = useState<string[]>(() => [start.spouse?.wholeLife ? `$${start.spouse.wholeLife.toLocaleString('en-US')} guaranteed whole life coverage` : '', '']);
  const [spMonthly, setSpMonthly] = useState(start.spouse?.monthly ? String(start.spouse.monthly) : '');
  const [spTrial, setSpTrial] = useState(!!start.spouse?.trial);
  const [willKit, setWillKit] = useState(true);
  // Claude's tailored opening when this contact has call or Meet notes (George, 2026-11-29)
  const [noOpening, setNoOpening] = useState('');
  const [ai, setAi] = useState<{ state: 'busy' | 'done' | 'off'; notes?: number }>({ state: LIVE && contact ? 'busy' : 'off' });
  useEffect(() => {
    if (!LIVE || !contact) return;
    let live = true;
    void (async () => {
      try {
        const { data } = await db().auth.getSession();
        const r = await fetch('/api/email/opening', { method: 'POST', headers: { Authorization: `Bearer ${data.session?.access_token ?? ''}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ kind: start.kind, first: start.first, phones: [contact.phone, contact.backup].filter(Boolean), contactId: contact.id, contactText: contactForClaude(contact, Date.now(), 'America/New_York') }) });
        const j = await r.json().catch(() => ({})) as { opening?: string; notes?: number };
        if (!live) return;
        if (!r.ok || !j.opening) { setAi({ state: 'off' }); return; }
        if (start.kind === 'sale') setOpening(j.opening); else setNoOpening(j.opening);
        setAi({ state: 'done', notes: j.notes });
      } catch { if (live) setAi({ state: 'off' }); }
    })();
    return () => { live = false; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const aiLine = ai.state === 'busy' ? <p className="hint">Claude is reading the call notes for a tailored opening…</p>
    : ai.state === 'done' ? <p className="hint">Opening written by Claude from {ai.notes} call note{ai.notes === 1 ? '' : 's'}. Edit freely.</p> : null;
  // sending
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  const [reconnect, setReconnect] = useState(false);
  const [sent, setSent] = useState('');

  const cert = sale ? saleCert : noCert;
  const email: FollowUp = sale
    ? { kind: 'sale', words: myWords.words, first, to, cc, when: when === 'this evening' ? 'today' : when, opening, coverage: coverage.map(tidyCoverage), monthly: num(monthly), draftDay: tidyDay(draftDay), startMonth: tidyMonth(startMonth), trial,
      spouse: spOn && spFirst.trim() ? { first: spFirst.trim(), coverage: spCov.map(tidyCoverage), monthly: num(spMonthly), trial: spTrial } : null,
      add: hasAdd ? { amount: num(amount), group, cert: saleCert, ...(saleCert === 'link' ? { signLink: signLink.trim() } : {}) } : null, childKit, willKit }
    : { kind: 'nosale', words: myWords.words, first, to, cc, when, opening: noOpening, amount: num(amount), group, cert: noCert, ...(noCert === 'link' ? { signLink: signLink.trim() } : {}), childKit };
  const problems = emailProblems(email, { hasUpload: !!file });
  // a test goes to the agent, so it doesn't need the client's address (Bradley, 2026-11-28)
  const testProblems = problems.filter(p => p !== 'a valid email address' && p !== 'a valid cc address');
  const built = useMemo(() => (sig ? buildFollowUp(email, sig, Date.now()) : null), [JSON.stringify(email), sig]); // eslint-disable-line react-hooks/exhaustive-deps
  const preview = built ? built.html.replace(/cid:siglogo/g, '/email/logo.png').replace(/cid:sigphoto/g, sig?.photo ?? '') : '';
  const needsCertFile = (sale ? hasAdd && saleCert === 'attach' : noCert === 'attach');
  const blankWarn = (sale ? hasAdd && saleCert === 'blank' : noCert === 'blank') && num(amount) > 0 && num(amount) !== BLANK_CERT_AMOUNT;
  const tooBig = file && file.size > 2.8 * 1024 * 1024;

  const [review, setReview] = useState<ClaimWarning[]>([]);
  const send = async (test: boolean, reviewed: ClaimWarning[] = []) => {
    if (!sig || (test ? testProblems : problems).length || tooBig) return;
    setErr(''); setReview([]); setReconnect(false); setBusy(test ? 'Sending a test to you…' : 'Sending…');
    try {
      const { data } = await db().auth.getSession();
      const r = await fetch('/api/email/send', { method: 'POST', headers: { Authorization: `Bearer ${data.session?.access_token ?? ''}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, html: ed.html(), signature: sig, add: addReady(addP) ? addP : undefined, card: bcard.attach ? bcard.card : undefined, certificate: needsCertFile && file ? await pdfToB64(file) : undefined, test, reviewed: reviewed.map(w => w.quote) }) });
      const j = await r.json().catch(() => ({})) as { error?: string; reconnect?: boolean; to?: string; subject?: string; review?: ClaimWarning[] };
      if (r.status === 409 && j.review?.length) { setReview([...reviewed, ...j.review]); return; }
      if (!r.ok) { setErr(j.error ?? `Could not send (${r.status})`); setReconnect(!!j.reconnect); return; }
      if (test) { setSent(`Test sent to ${j.to}. Check your inbox, then send it to ${first}.`); return; }
      onSent(`Emailed: "${j.subject}" to ${to.trim()}${cert === 'attach' || cert === 'blank' ? (sale && !hasAdd ? '' : ' with the AD&D certificate') : cert === 'link' && !(sale && !hasAdd) ? ' with the AD&D signing link' : ''}`, to.trim());
      onClose();
    } catch (e) { setErr((e as Error).message); } finally { setBusy(''); }
  };

  const ed = useEditableEmail(preview, sig?.photo);

  return <Dialog title={sale ? `Policy summary email: ${start.first} ${start.last}` : `No-cost benefits email: ${start.first} ${start.last}`} onClose={busy ? () => {} : onClose} wide="x">
    <div className="fuemail">
      <div className="fuform rform">
        <div className="grid2">
          <label className="fld"><span>First name</span><input value={first} onChange={e => setFirst(e.target.value)} /></label>
          <label className="fld"><span>When you met</span><select value={when} onChange={e => setWhen(e.target.value as MetWhen)}>
            {(['today', ...(sale ? [] : ['this evening']), 'last night', 'yesterday'] as MetWhen[]).map(w => <option key={w}>{w}</option>)}</select></label>
        </div>
        <label className="fld"><span>To</span><input type="email" inputMode="email" value={to} onChange={e => setTo(e.target.value)} placeholder="client@email.com" /></label>
        <label className="fld"><span>Cc <em>optional, e.g. spouse</em></span><input type="email" value={cc} onChange={e => setCc(e.target.value)} /></label>

        {sale && <>
          <label className="fld"><span>Opening line <em>about them</em></span><textarea rows={ai.state === 'done' ? 4 : 2} value={opening} onChange={e => setOpening(e.target.value)} /></label>
          {aiLine}
          <div className="chips mini">{[['Single', 'You made a great decision for your financial future.'], ['Wants a family', 'You made a great decision for your financial future by adding an investment of your own, as well as for your future family.'],
            ['Married, kids', 'You made a great decision for your financial future and for your wife and kids.'], ['Both covered', "You both made a great decision for your family's financial future."]]
            .map(([l, t]) => <button type="button" key={l} className={opening === t ? 'on' : ''} onClick={() => setOpening(t)}>{l}</button>)}</div>
          <label className="fld"><span>Coverage</span></label>
          {coverage.map((c, i) => <input key={i} className="covline" value={c} placeholder={i === 0 ? '25k wl  →  $25,000 guaranteed whole life coverage' : '100k term  →  $100,000 of temporary death benefit'}
            onBlur={e => { const t = tidyCoverage(e.target.value); setCoverage(cs => { const n = [...cs]; n[i] = t; return n; }); }}
            onChange={e => setCoverage(cs => { const n = [...cs]; n[i] = e.target.value; return n; })} />)}
          <button type="button" className="linkish" onClick={() => setCoverage(cs => [...cs, ''])}>+ Another line</button>
          <div className="grid3">
            <label className="fld"><span>{spOn ? `${first || 'Client'}’s monthly` : 'Monthly total'}</span><input inputMode="decimal" value={monthly} onChange={e => setMonthly(e.target.value)} onBlur={e => setMonthly(tidyMonthly(e.target.value))} placeholder="61.94" /></label>
            <label className="fld"><span>Draft day</span><input value={draftDay} onChange={e => setDraftDay(e.target.value)} onBlur={e => setDraftDay(tidyDay(e.target.value))} placeholder="12" /></label>
            <label className="fld"><span>First month <em>optional</em></span><input value={startMonth} onChange={e => setStartMonth(e.target.value)} onBlur={e => setStartMonth(tidyMonth(e.target.value))} placeholder="dec or December" /></label>
          </div>
          <label className="chk"><input type="checkbox" checked={trial} onChange={e => setTrial(e.target.checked)} /> Trialed (pending underwriting)</label>
          {!spOn && <button type="button" className="linkish spadd" onClick={() => setSpOn(true)}>+ Add spouse&rsquo;s coverage</button>}
          {spOn && <fieldset className="spouse">
            <legend>Spouse&rsquo;s policy <button type="button" className="linkish" onClick={() => setSpOn(false)}>Remove</button></legend>
            <label className="fld"><span>Spouse&rsquo;s first name</span><input value={spFirst} onChange={e => setSpFirst(e.target.value)} /></label>
            <label className="fld"><span>Coverage</span></label>
            {spCov.map((c, i) => <input key={i} className="covline" value={c} placeholder={i === 0 ? '15k wl  →  $15,000 guaranteed whole life coverage' : 'another line (optional)'}
              onBlur={e => { const t = tidyCoverage(e.target.value); setSpCov(cs => { const n = [...cs]; n[i] = t; return n; }); }}
              onChange={e => setSpCov(cs => { const n = [...cs]; n[i] = e.target.value; return n; })} />)}
            <button type="button" className="linkish" onClick={() => setSpCov(cs => [...cs, ''])}>+ Another line</button>
            <label className="fld"><span>Spouse&rsquo;s monthly</span><input inputMode="decimal" value={spMonthly} onChange={e => setSpMonthly(e.target.value)} onBlur={e => setSpMonthly(tidyMonthly(e.target.value))} placeholder="45.10" /></label>
            <label className="chk"><input type="checkbox" checked={spTrial} onChange={e => setSpTrial(e.target.checked)} /> Spouse trialed (pending underwriting)</label>
          </fieldset>}
          <label className="chk"><input type="checkbox" checked={hasAdd} onChange={e => setHasAdd(e.target.checked)} /> Include their AD&amp;D benefit</label>
        </>}

        {!sale && (aiLine || noOpening) && <>
          {noOpening && <label className="fld"><span>Opening <em>blank = &ldquo;Thanks for taking some time with me&rdquo;</em></span><textarea rows={4} value={noOpening} onChange={e => setNoOpening(e.target.value)} /></label>}
          {aiLine}
        </>}
        {hasAdd && <div className="fubox">
          <div className="grid2">
            <label className="fld"><span>AD&amp;D amount</span><input inputMode="decimal" value={amount} onChange={e => setAmount(e.target.value)} onBlur={e => { const n = num(e.target.value); if (n) setAmount(n.toLocaleString('en-US')); }} placeholder="4k or 4,000" /></label>
            <label className="fld"><span>Union or group <em>optional</em></span><input value={group} onChange={e => setGroup(e.target.value)} placeholder={sale ? 'e.g. SEIU 205' : 'blank = "your union"'} /></label>
          </div>
          {num(amount) > 0 && <p className="hint">Pays {`$${num(amount).toLocaleString('en-US')}`} in full, half ({`$${(num(amount) / 2).toLocaleString('en-US')}`}) for one hand, foot or eye.</p>}
          <label className="fld"><span>Certificate</span></label>
          <div className="seg">
            {(sale ? [['blank', 'Standard blank'], ['attach', 'Their certificate'], ['link', 'Signing link'], ['later', 'Not ready yet']] : [['blank', 'Standard blank'], ['attach', 'Their certificate'], ['link', 'Signing link']])
              .map(([k, l]) => <button type="button" key={k} className={cert === k ? 'on' : ''} onClick={() => (sale ? setSaleCert(k as SaleCert) : setNoCert(k as NoSaleCert))}>{l}</button>)}
          </div>
          {needsCertFile && <label className="fld"><span>Their certificate (PDF)</span>
            <input type="file" accept="application/pdf" onChange={e => setFile(e.target.files?.[0] ?? null)} /></label>}
          {tooBig && <p className="warnline">That PDF is over 2.8 MB. Save a smaller copy and attach that.</p>}
          {blankWarn && <p className="warnline">The standard blank certificate is printed for $2,000, and this client&rsquo;s amount is {`$${num(amount).toLocaleString('en-US')}`}. Attach their own certificate if you have it.</p>}
          {cert === 'blank' && (addReady(addP)
            ? <p className="hint">Goes out with your side filled in and signed (My AD&amp;D).</p>
            : <p className="hint">Set up <button type="button" className="linkish" onClick={() => setAddOpen(true)}>My AD&amp;D</button> and the certificate goes out with your name, agency and signature filled in.</p>)}
          {cert === 'attach' && <p className="hint">Check the name on the certificate matches {first || 'the client'}.</p>}
          {cert === 'link' && <label className="fld"><span>AD&amp;D signing link</span>
            <input type="url" value={signLink} onChange={e => setSignLink(e.target.value)} placeholder="https://agents.ariaslife.com/client-sign/…" /></label>}
          {cert === 'link' && <p className="hint">No certificate is attached. The email asks {first || 'the client'} to sign it at this link.{' '}
            <a href={ADD_SIGNING_PAGE} target="_blank" rel="noreferrer">Make a signing link</a> (Arias agent site, opens in a new tab).</p>}
        </div>}

        <label className="chk"><input type="checkbox" checked={childKit} onChange={e => setChildKit(e.target.checked)} /> Child Safe Kit (they have kids)</label>
        {sale && <label className="chk"><input type="checkbox" checked={willKit} onChange={e => setWillKit(e.target.checked)} /> Will Kit</label>}
        <EmailCardCheck c={bcard} onSetUp={() => setCardOpen(true)} />
        <p className="hint">Attached: {[...(built?.attachments.map(a => a.filename) ?? []), ...(bcard.attach ? ['business-card.jpg'] : [])].join(', ') || 'nothing'}.</p>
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
      <button className="btn" disabled={!!busy || !!testProblems.length || !!tooBig || !LIVE} title={testProblems.length ? `Still needed: ${testProblems.join(', ')}` : undefined} onClick={() => void send(true)}>Send me a test</button>
      <button className="btn primary" disabled={!!busy || !!problems.length || !!tooBig || !LIVE} onClick={() => void send(false)}>Send to {first || 'client'}</button>
    </div>
    {sigOpen && <SignatureDialog agent={agent} name={agentName} email={agentEmail} onClose={() => setSigOpen(false)} onSaved={setSig} />}
    {wordsOpen && <MyEmailsDialog agent={agent} agentName={agentName} agentEmail={agentEmail} words={myWords.words} onSave={myWords.save} onClose={() => setWordsOpen(false)} />}
    {cardOpen && <BusinessCardDialog agent={agent} mms onClose={() => { setCardOpen(false); setCardRev(r => r + 1); }} />}
    {addOpen && <MyAddDialog agent={agent} name={agentName} onClose={() => setAddOpen(false)} onSaved={() => {}} />}
  </Dialog>;
}
