'use client';
// One MOD: the letter next to the agent's own response, then each step with its own proof (T-030, private preview).
// Dispatch never opens, fills in, sends, signs or pays anything. The agent does each step on the carrier's own screen and
// records what they saw. The rules are all in src/production/modWorkflow.ts. This file only shows them.
import { useRef, useState, type ReactNode } from 'react';
import { dueFromDay } from '../../src/production/deals';
import type { ModOnDeal } from '../../src/production/desk';
import {
  approve, arcReceipt, beginAttempt, codHolds, currentLetter, destinationOf, latestDraft, nextStep, prepareRt99, reconcile, recordHandled, recordReceipt, recordTimeout, resolveAmountChange, rt99Now,
  saveDraft, standing, suggestNote, updateRt99, type Attempt, type CodRequest, type Handled, type Hold, type ModCase, type Need, type Rt99Figures, type Step,
} from '../../src/production/modWorkflow';
import { SAMPLE_RT99_LETTER, SAMPLE_RT99_OFFER } from '../../src/production/sample';
import { parts, zoned } from '../../src/rules/time';
import type { Pretend, Production } from './productionState';
import { cents, dueText, Holds, money, ProofLine, shortDay, when } from './productionParts';
import { TZ } from './shared';
import s from './productionDesk.module.css';

const NEED: Record<Need, string> = { note: 'A written answer', cod: 'C.O.D. delivery', amendment: 'Signed amendment (L-86)', codAndAmendment: 'C.O.D. and signed amendment', rt99: 'RT99 decision', unknown: 'Not clear from the letter' };
const ARC_CHOICE: Partial<Record<Need, string>> = { amendment: 'Signed Amendment Only', codAndAmendment: 'COD AND Signed Amendment' };

const monthName = (p: string) => (/^\d{4}-\d\d$/.test(p) ? new Intl.DateTimeFormat('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(p + '-15T00:00:00Z')) : p);

export function ModView({ m, prod, say, onQueue }: { m: ModOnDeal; prod: Production; say: (t: string) => void; onQueue: () => void }) {
  const c = m.board, st = standing(c), entry = m.entry, closed = entry.stage === 'cleared';
  const [holds, setHolds] = useState<Hold[]>([]);
  const letter = useRef<HTMLElement>(null), response = useRef<HTMLElement>(null), proof = useRef<HTMLElement>(null);
  const go = (r: typeof letter) => { r.current?.scrollIntoView({ block: 'start' }); r.current?.focus({ preventScroll: true }); };
  const step: RunStep = async (f, done) => { const h = await prod.mod(f); setHolds(h); if (!h.length && done) say(done); return !h.length; };
  const due = dueFromDay(entry.completeBy, TZ);
  return (
    <div className={s.mod}>
      <dl className={s.modhead}>
        <div><dt>Insured</dt><dd>{c.link.insured}</dd></div>
        <div><dt>Policy</dt><dd className={s.mono}>{c.link.policyNumber}</dd></div>
        <div><dt>MOD</dt><dd className={s.mono}>{c.modId} <span className={s.muted}>version {st.revision ?? '?'}</span></dd></div>
        <div><dt>Complete by</dt><dd className={due != null && due < prod.today + 86_400_000 && !closed ? s.hot : ''}>{due == null ? 'No date given' : `${shortDay(due)} \u00b7 ${closed ? 'closed' : dueText(due, prod.today)}`}</dd></div>
        <div><dt>Needs</dt><dd>{NEED[st.row.need]}{st.row.amountDueCents != null && ` \u00b7 ${cents(st.row.amountDueCents)}`}</dd></div>
      </dl>
      <nav className={s.jump} aria-label="Parts of this MOD">
        <button onClick={onQueue}>Queue</button><button onClick={() => go(letter)}>Letter</button><button onClick={() => go(response)}>Response</button><button onClick={() => go(proof)}>Proof</button></nav>
      <div className={s.nextline}><b>Next:</b> {entry.next}{st.row.exposure && !closed && <span className={s.sub}>{money(st.row.exposure.cents / 100)} at risk for {monthName(st.row.exposure.period)} if this is missed. Kept apart from posted ICM credit.</span>}</div>
      <div className={s.modcols}>
        <section ref={letter} tabIndex={-1} aria-label="Original letter"><Letter c={c} today={prod.today} /></section>
        <section ref={response} tabIndex={-1} aria-label="Your response"><h3>Your response</h3>
          <Response key={`${c.id}|${st.round}|${entry.stage}`} c={c} entry={entry} prod={prod} step={step} />
          <Holds holds={holds} /></section>
      </div>
      <section ref={proof} tabIndex={-1} aria-label="Proof of each step"><Proof c={c} today={prod.today} /></section>
      <Pretending on={w => void prod.pretend(c.id, w).then(() => { setHolds([]); say('Made-up change applied in this preview.'); })} closed={closed} />
    </div>
  );
}
type Fn = Parameters<Production['mod']>[0];
type RunStep = (f: Fn, done?: string) => Promise<boolean>;

function Letter({ c, today }: { c: ModCase; today: number }) {
  const l = currentLetter(c, standing(c));
  if (!l) return <><h3>Letter</h3><p className={s.reqhold}>No letter that matches this exact insured, policy, MOD and version. The response waits for it.</p></>;
  const text = new TextDecoder().decode(Uint8Array.from(atob(l.contentBase64), x => x.charCodeAt(0)));
  return <><h3>Letter <span className={s.tag}>Original, can&rsquo;t be edited</span></h3>
    <pre className={s.letter}>{text}</pre>
    <p className={s.sub}>Made-up letter, saved {when(l.receivedAt, today)}. Insured, policy, MOD, version, amount and date all match. The real letter layout has not been seen yet.</p></>;
}

/** The one thing to do now, or why nothing can be done. */
function Response({ c, entry, prod, step }: { c: ModCase; entry: ModOnDeal['entry']; prod: Production; step: RunStep }) {
  const st = standing(c), me = prod.agent, open = c.attempts.find(a => a.state === 'started' || a.state === 'unknown'), rt = rt99Now(c, st), can = nextStep(c);
  if (st.closed) return <><p className={s.okline}>The carrier cleared this MOD on {shortDay(st.clearedAt)}. Nothing to do.</p>{entry.review.length > 0 && <Review c={entry.review} />}</>;
  if (entry.stage === 'cleared') return <><p className={s.okline}>This MOD was already cleared, so there is nothing to answer here.</p><Review c={entry.review} /></>;
  if (open) return <Verify c={c} a={open} prod={prod} step={step} />;
  if (entry.review.length) return <>
    <Review c={entry.review} />
    {entry.review.some(h => h.code === 'amountChangedAfterCod') && !st.review.length && <>
      <p>ARC took {cents(arcReceipt(c)!.amountDueCents)} (confirmation {arcReceipt(c)!.confirmationId}). The MOD now shows {cents(st.row.amountDueCents)}. The Impact note stays blocked until you ask the carrier.</p>
      <ProofLine label="The carrier says the first delivery still stands" ask="Who told you, and how" button="Record it" onSave={t => void step((b, at) => resolveAmountChange(b, c.id, { by: me, at, evidenceRef: t }), 'Recorded for this amount only.')} />
      <p className={s.sub}>If more money is due, leave this here. A second delivery needs a person at the carrier.</p></>}
  </>;
  if (entry.stage === 'waiting') return <p className={s.okline}>Your part is done. Waiting for the carrier to confirm. This MOD stays open until the carrier clears it, and nothing else closes it.</p>;
  if (rt && rt.election !== 'declined') return <Rt99 c={c} prod={prod} step={step} />;
  if (st.row.need === 'rt99' && !rt) return <Rt99 c={c} prod={prod} step={step} />;
  if (can) return <Write key={can} c={c} kind={can} prod={prod} step={step} />;
  if (st.row.need === 'amendment' || st.row.need === 'codAndAmendment') return <Finish c={c} document={st.row.need} me={me} step={step}>
    <ol className={s.steps}><li>Go over the change with {c.link.insured.split(' ')[0]} and get the L-86 signed outside Dispatch.</li>
      <li>Check the name, policy {c.link.policyNumber}, date and signature against the letter.</li>
      <li>In ARC, open Policy Issue, Submission of Delivery Requirements, and choose <b>{ARC_CHOICE[st.row.need]}</b>. Attach the signed form there.</li></ol>
    <p className={s.sub}>An RT99 or a C.O.D. alone never replaces a signed amendment.</p></Finish>;
  return <p className={s.reqhold}>Read the letter and find out what the carrier needs. Dispatch can&rsquo;t tell from this one.</p>;
}
const Review = ({ c }: { c: Hold[] }) => <div className={s.reqhold}><b>Needs a look</b><ul className={s.holds}>{c.map(h => <li key={h.code}>{h.detail}</li>)}</ul></div>;

const inputTime = (ms: number | null) => { if (ms == null) return ''; const p = parts(ms, TZ), z = (n: number) => String(n).padStart(2, '0'); return `${p.y}-${z(p.m)}-${z(p.d)}T${z(p.h)}:${z(p.mi)}`; };
const fromInput = (v: string) => { const m = v.match(/^(\d{4})-(\d\d)-(\d\d)T(\d\d):(\d\d)/); return m ? zoned(+m[1], +m[2], +m[3], +m[4], +m[5], TZ) : null; };
const toCents = (v: string): number | null => { const n = Number(v.replace(/[$,\s]/g, '')); return v.trim() && Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : null; };

/** Write, save, approve one exact version, then go do it outside Dispatch. Used for the ARC C.O.D. and for Impact notes. */
function Write({ c, kind, prod, step }: { c: ModCase; kind: Step; prod: Production; step: RunStep }) {
  const st = standing(c), saved = latestDraft(c, st, kind), key = `${c.id}|${kind}|${st.round}`, arc = arcReceipt(c);
  const start = kind === 'arc' ? `C.O.D. delivery for MOD ${c.modId}\nPolicy ${c.link.policyNumber}, ${c.link.insured}\nAmount due ${cents(st.row.amountDueCents)}\n\n[Write who you called, when, and what they said.]`
    : suggestNote(c)?.body ?? `MOD ${c.modId}, policy ${c.link.policyNumber}, ${c.link.insured}\n\n[Write what the client told you.]`;
  const text = (prod.work[key] as string | undefined) ?? saved?.body ?? start;
  const cod = (prod.work[key + '|cod'] as CodRequest | undefined) ?? saved?.cod ?? { amountDueCents: null, clientAccepted: false, call: { numberCalled: '', at: null, reached: '', relationship: '' }, recode: false, recodeProof: null, bankChange: false, bankAuthorization: false };
  const changed = !saved || saved.body !== text || (kind === 'arc' && JSON.stringify(saved.cod) !== JSON.stringify(cod));
  const blank = /\[[^\]]+\]/.test(text), approval = c.approvals.find(a => a.step === kind && a.round === st.round && !a.usedBy && a.version === saved?.version && prod.now < a.expiresAt);
  const missing = kind === 'arc' ? codHolds(c, cod, prod.status, prod.now) : [];
  const me = prod.agent, dest = destinationOf(c, kind), place = kind === 'arc' ? 'ARC' : 'Impact';
  const save = () => step((b, at) => saveDraft(b, c.id, { step: kind, destination: dest, body: text, cod: kind === 'arc' ? cod : null, by: me, at, baseVersion: saved?.version ?? 0 }));
  return <>
    {arc && kind === 'impactNote' && st.row.need === 'cod' && <p className={s.okline}>ARC confirmed the C.O.D. ({arc.confirmationId}). This Impact note is a separate step with its own approval.</p>}
    {kind === 'arc' && <Cod c={c} cod={cod} set={v => prod.put(key + '|cod', v)} prod={prod} />}
    <label className={s.field}><span>{kind === 'arc' ? 'What you will enter in ARC' : 'Your note'}</span>
      <textarea className={s.draft} rows={kind === 'arc' ? 6 : 8} value={text} onChange={x => prod.put(key, x.target.value)} /></label>
    <p className={s.sub}>Your working copy. The letter never changes.{saved && ` Version ${saved.version} saved ${when(saved.at, prod.today)}.`}</p>
    <div className={s.dest}><span>Goes to</span><b>{dest}</b></div>
    {kind === 'arc' && missing.length > 0 && <Holds holds={missing} />}
    {blank && <p className={s.warnline}>Fill in the part in [brackets] first.</p>}
    <div className={s.iact}>
      {changed ? <button className="btn primary" disabled={blank} onClick={() => void save()}>Save draft</button>
        : !approval ? <button className="btn primary" disabled={blank || missing.length > 0} onClick={() => void step((b, at) => approve(b, c.id, { step: kind, version: saved.version, by: me, at, status: prod.status }))}>Approve version {saved.version}</button>
        : <button className="btn primary" onClick={() => void step((b, at) => beginAttempt(b, c.id, { step: kind, approvalId: approval.id, by: me, at, status: prod.status }))}>I&rsquo;m entering it in {place} now</button>}
    </div>
    {approval && !changed && <p className={s.okline}>You approved version {approval.version}, for one try in the next 15 minutes. Dispatch does not send it. Enter it in {place} yourself.</p>}
  </>;
}

function Cod({ c, cod, set, prod }: { c: ModCase; cod: CodRequest; set: (v: CodRequest) => void; prod: Production }) {
  const proof = prod.status.find(x => x.applicationId === c.link.applicationId && x.policyNumber === c.link.policyNumber), up = (v: Partial<CodRequest>) => set({ ...cod, ...v }), call = (v: Partial<CodRequest['call']>) => up({ call: { ...cod.call, ...v } });
  const [amount, setAmount] = useState(cod.amountDueCents == null ? '' : (cod.amountDueCents / 100).toFixed(2));
  return <fieldset className={s.form}><legend>Before a C.O.D.</legend>
    <p className={proof ? s.okline : s.warnline}>{proof ? `Application ${proof.applicationId} is ${proof.status}. AWS checked ${when(proof.asOf, prod.today)}.` : 'No verified status for this application.'}</p>
    <label><span>Amount due, from the letter</span><input inputMode="decimal" value={amount} placeholder="0.00" onChange={x => { setAmount(x.target.value); up({ amountDueCents: toCents(x.target.value) }); }} /></label>
    <label><span>Number called</span><input value={cod.call.numberCalled} placeholder="555-0100" onChange={x => call({ numberCalled: x.target.value })} /></label>
    <label><span>When</span><input type="datetime-local" max={inputTime(prod.now)} value={inputTime(cod.call.at)} onChange={x => call({ at: fromInput(x.target.value) })} /></label>
    <label><span>Who answered</span><input value={cod.call.reached} placeholder={c.link.insured} onChange={x => call({ reached: x.target.value })} /></label>
    <label><span>Relationship</span><input value={cod.call.relationship} placeholder="Self" onChange={x => call({ relationship: x.target.value })} /></label>
    <label className={s.chk}><input type="checkbox" checked={cod.clientAccepted} onChange={x => up({ clientAccepted: x.target.checked })} /> The client accepts these terms</label>
    <label className={s.chk}><input type="checkbox" checked={cod.recode} onChange={x => up({ recode: x.target.checked, recodeProof: null })} /> This needs a recode</label>
    {cod.recode && <label><span>Recode proof</span><select value={cod.recodeProof ?? ''} onChange={x => up({ recodeProof: (x.target.value || null) as CodRequest['recodeProof'] })}><option value="">Choose one</option><option value="authorizedPersonnel">Authorized personnel</option><option value="signedRequest">Signed request attached</option></select></label>}
    <label className={s.chk}><input type="checkbox" checked={cod.bankChange} onChange={x => up({ bankChange: x.target.checked, bankAuthorization: false })} /> Changing to bank draft</label>
    {cod.bankChange && <label className={s.chk}><input type="checkbox" checked={cod.bankAuthorization} onChange={x => up({ bankAuthorization: x.target.checked })} /> The signed bank authorization is attached</label>}
  </fieldset>;
}

/** It may have gone through. Nothing can be sent again until the agent finds out. */
function Verify({ c, a, prod, step }: { c: ModCase; a: Attempt; prod: Production; step: RunStep }) {
  const [id, setId] = useState(''), [same, setSame] = useState(false), place = a.step === 'arc' ? 'ARC' : 'Impact', me = prod.agent;
  return <>
    <p className={s.reqhold}><b>Did it go through in {place}?</b> You started {when(a.startedAt, prod.today)}. Don&rsquo;t enter it again until you know.{a.state === 'unknown' && ' Marked as not sure.'}</p>
    <form className={s.form} onSubmit={e => { e.preventDefault(); void step((b, at) => recordReceipt(b, c.id, a.id, { channel: a.step === 'arc' ? 'arc' : 'impact', confirmationId: id, policyNumber: c.link.policyNumber, insured: c.link.insured, modId: c.modId, choice: a.step === 'arc' ? 'C.O.D. Only' : null, amountDueCents: a.amountDueCents, at }),
      `${place} confirmation saved. It proves delivery, not clearance.`); }}>
      <label><span>{place} confirmation number</span><input value={id} onChange={e => setId(e.target.value)} placeholder={a.step === 'arc' ? 'ARC-555001 (made up)' : 'NOTE-555001 (made up)'} /></label>
      <label className={s.chk}><input type="checkbox" checked={same} onChange={e => setSame(e.target.checked)} /> It shows {c.link.insured}, policy {c.link.policyNumber}{a.amountDueCents != null ? `, ${cents(a.amountDueCents)}` : ''}</label>
      <div className={s.iact}><button className="btn primary" disabled={!id.trim() || !same}>Save the confirmation</button>
        {a.state === 'started' && <button type="button" className="btn" onClick={() => void step(b => recordTimeout(b, c.id, a.id), 'Kept open until you find out.')}>I&rsquo;m not sure yet</button>}</div>
    </form>
    <ProofLine label={`It did not go through`} ask={`What you checked in ${place}`} button="Record and allow another try" onSave={t => void step((b, at) => reconcile(b, c.id, a.id, { kind: 'notDelivered', by: me, at, evidenceRef: t }), 'You can approve it again.')} />
  </>;
}

function Finish({ c, document, me, step, children }: { c: ModCase; document: Handled['document']; me: string; step: RunStep; children?: ReactNode }) {
  return <>{children}<ProofLine label={document === 'rt99' ? 'I returned the signed RT99 on the carrier\u2019s side' : 'I finished this on the carrier\u2019s side'} ask="Confirmation number or what shows it" button="Record it"
    onSave={t => void step((b, at) => recordHandled(b, c.id, { document, by: me, at, evidenceRef: t }), 'Recorded. Waiting for the carrier to confirm.')} /></>;
}

const RT_ROWS: [keyof Rt99Figures, string, 'money' | 'text'][] = [['originalPremiumCents', 'Original premium', 'money'], ['offeredPremiumCents', 'Offered premium', 'money'], ['originalFaceCents', 'Original face amount', 'money'],
  ['reducedFaceCents', 'Reduced face amount', 'money'], ['optionalCoverage', 'Optional coverage', 'text'], ['completeBy', 'Deadline', 'text'], ['returnInstructions', 'Return instructions', 'text']];
const showFig = (v: Rt99Figures[keyof Rt99Figures], k: 'money' | 'text') => (v == null ? '' : k === 'money' ? ((v as number) / 100).toFixed(2) : String(v));

/** The RT99 form next to the letter. The client decides and signs outside Dispatch. */
function Rt99({ c, prod, step }: { c: ModCase; prod: Production; step: RunStep }) {
  // The letter's figures are made up here. A real reader would take them from the letter, or leave them blank.
  const st = standing(c), h = rt99Now(c, st), key = `${c.id}|rt99|${st.round}`, me = prod.agent, letter = SAMPLE_RT99_LETTER(st.row.completeBy);
  const typed = (prod.work[key] as Record<string, string> | undefined) ?? Object.fromEntries(RT_ROWS.map(([k, , t]) => [k, showFig((h?.offer ?? SAMPLE_RT99_OFFER(st.row.completeBy))[k], t)]));
  const offer = Object.fromEntries(RT_ROWS.map(([k, , t]) => [k, t === 'money' ? toCents(typed[k]) : typed[k].trim() || null])) as unknown as Rt99Figures;
  const same = (k: keyof Rt99Figures) => offer[k] != null && offer[k] === letter[k], ready = RT_ROWS.every(([k]) => same(k)), compared = !!h && JSON.stringify(h.offer) === JSON.stringify(offer), locked = h?.election === 'rt99';
  return <>
    <p>The RT99 lets the client keep the policy with less coverage. Check the form against the letter first. The client decides.</p>
    <table className={s.rt}><thead><tr><th>Figure</th><th>On the RT99 form</th><th>On the letter</th></tr></thead><tbody>
      {RT_ROWS.map(([k, name, t]) => <tr key={k} className={same(k) ? '' : s.bad}><th scope="row">{name}</th>
        <td><input aria-label={`${name} on the RT99 form`} aria-invalid={!same(k)} value={typed[k]} disabled={locked} onChange={e => prod.put(key, { ...typed, [k]: e.target.value })} /></td>
        <td>{showFig(letter[k], t)}{!same(k) && <span className={s.sub}>{offer[k] == null ? 'Missing on the form' : 'Different'}</span>}</td></tr>)}</tbody></table>
    {!compared ? <div className={s.iact}><button className="btn primary" onClick={() => void step((b, at) => prepareRt99(b, c.id, { offer, letter, notes: '', by: me, at }), ready ? 'The figures match.' : 'Saved with the differences marked.')}>Save this comparison</button></div>
      : h.election === 'undecided' ? <>
        {!ready && <p className={s.warnline}>Correct or explain the marked figures before the client chooses the RT99.</p>}
        <div className={s.iact}><button className="btn primary" disabled={!ready} onClick={() => void step(b => updateRt99(b, c.id, { election: 'rt99' }))}>The client wants the RT99</button>
          <button className="btn" onClick={() => void step(b => updateRt99(b, c.id, { election: 'declined' }))}>The client said no</button></div></>
      : <>
        <p className={s.okline}>The client chose the RT99. Signatures are collected and kept outside Dispatch.</p>
        {h.signature === 'notCollected' && <button className="btn primary" onClick={() => void step(b => updateRt99(b, c.id, { signature: 'inReview' }))}>I have the signed form</button>}
        {h.signature === 'inReview' && <button className="btn primary" onClick={() => void step(b => updateRt99(b, c.id, { signature: 'reviewed' }))}>I checked every signature and date</button>}
        {h.signature === 'reviewed' && <Finish c={c} document="rt99" me={me} step={step} />}</>}
  </>;
}

/** Each step has its own line and its own proof. One never stands in for another. */
function Proof({ c, today }: { c: ModCase; today: number }) {
  const st = standing(c), need = st.row.need, l = currentLetter(c, st), rt = rt99Now(c, st), arc = arcReceipt(c), here = <T extends { round: string }>(xs: T[]) => xs.filter(x => x.round === st.round);
  const d = (k: Step) => here(c.drafts).filter(x => x.step === k).at(-1), ap = (k: Step) => (k === 'arc' ? c.approvals : here(c.approvals)).filter(x => x.step === k).at(-1), note = here(c.attempts).find(a => a.step === 'impactNote' && a.receipt)?.receipt, done = here(c.handled).at(-1);
  const rows: [string, string | null][] = [['Letter matched', l ? when(l.receivedAt, today) : null]];
  if (need === 'cod') rows.push(['ARC C.O.D. approved by you', ap('arc') ? `version ${ap('arc')!.version}, ${when(ap('arc')!.at, today)}` : null], ['ARC confirmation', arc ? `${arc.confirmationId}, ${cents(arc.amountDueCents)}` : null]);
  if (need === 'rt99') rows.push(['RT99 figures compared', rt ? when(rt.at, today) : null], ['Client\u2019s choice', rt && rt.election !== 'undecided' ? (rt.election === 'rt99' ? 'Wants the RT99' : 'Said no') : null], ['Signatures checked', rt?.signature === 'reviewed' ? 'By you, outside Dispatch' : null]);
  if (need === 'note' || need === 'cod' || (need === 'rt99' && rt?.election === 'declined')) rows.push(['Impact note written', d('impactNote') ? `version ${d('impactNote')!.version}, ${when(d('impactNote')!.at, today)}` : null],
    ['Impact note approved by you', ap('impactNote') ? `version ${ap('impactNote')!.version}, ${when(ap('impactNote')!.at, today)}` : null], ['Impact note posted', note ? note.confirmationId : null]);
  else rows.push([need === 'rt99' ? 'Signed RT99 returned' : 'Signed documents delivered', done ? `${done.evidenceRef}, ${when(done.at, today)}` : null]);
  rows.push(['Cleared by the carrier', st.closed ? shortDay(st.clearedAt) : null]);
  return <><h3>Proof of each step</h3><ol className={s.track}>{rows.map(([name, v]) => <li key={name} className={v ? s.done : ''}><span className={s.dot} aria-hidden /><span className={s.ml}>{name}</span><span className={s.md}>{v ?? <span className={s.muted}>Not yet</span>}</span></li>)}</ol></>;
}

const PRETEND: [Pretend, string, 'open' | 'any'][] = [['cleared', 'Carrier clears it', 'open'], ['denied', 'Carrier turns it down', 'any'], ['correction', 'Carrier wants a correction', 'any'], ['oldCopy', 'An old copy shows up again', 'any'], ['missing', 'It drops off the list', 'any']];
function Pretending({ on, closed }: { on: (w: Pretend) => void; closed: boolean }) {
  return <details className={s.pretend}><summary>Preview only: pretend the carrier answers</summary><p className={s.sub}>Made-up events, so you can see what changes. In the real version these only come from the carrier.</p>
    <div className={s.iact}>{PRETEND.filter(([, , w]) => w === 'any' || !closed).map(([k, name]) => <button key={k} className="btn sm" onClick={() => on(k)}>{name}</button>)}</div></details>;
}
