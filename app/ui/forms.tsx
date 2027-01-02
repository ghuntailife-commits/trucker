// The result forms: Sold, Presented (not sold) and Move appointment. Same fields and checks as the sheet's popups,
// with a preview of the note that will be saved before anything is written.
'use client';
import { useEffect, useRef, useState } from 'react';
import type { Contact } from '../../src/rules/types';
import { money, ratedText, wasRated, OBJECTIONS, SOURCE_LABEL, checkSale, checkNoSale, outsideSale, saleNote, noSaleNote, spouseNote, type SaleRecord, type NoSaleRecord, type SaleSource, type SpouseSale } from '../../src/rules/results';
import { parseWhenFor } from '../../src/rules/parseWhen';
import { DAY_MS, zoned, contactTz } from '../../src/rules/time';
import { monthChoices, prodMonth } from '../../src/rules/prodMonth';
import { Dialog, TZ } from './shared';

export type ResultKind = 'sold' | 'presented' | 'reschedule';
export type ResultSave = { sale?: Omit<SaleRecord, 'at' | 'contactId' | 'calledInto'>; noSale?: Omit<NoSaleRecord, 'at' | 'contactId' | 'calledInto'>; when?: number; spouse?: SpouseSale; declined?: boolean; rated?: boolean };

/** Values to start from when changing a result that was already saved. */
export type ResultInitial = { sale?: SaleRecord; noSale?: NoSaleRecord; title?: string; /** this sale already has the spouse's policy */ hasSpouse?: boolean };

export function ResultForm({ kind, contact, now, onClose, onSave, initial, prior }: {
  /** sales already saved for this contact (not spouse records): a new sale asks first, so one sale isn't saved twice */ prior?: SaleRecord[];
  kind: ResultKind; contact?: Contact; now: number; onClose: () => void; onSave: (f: ResultSave) => void; initial?: ResultInitial;
}) {
  const who = contact ? `${contact.first} ${contact.last}` : '';
  const sub = contact ? [contact.phone || contact.backup, [contact.company, contact.job].filter(Boolean).join(' - ')].filter(Boolean).join(' · ') : '';
  if (kind === 'sold') return <SoldForm who={who} sub={sub} email={contact?.email ?? ''} now={now} onClose={onClose} onSave={onSave} init={initial?.sale} title={initial?.title} canSpouse={!initial?.sale?.spouse && !initial?.hasSpouse} last={contact?.last ?? ''} household={contact?.spouse ?? null} prior={initial?.sale ? [] : prior ?? []} />;
  if (kind === 'presented') return <NoSaleForm who={who} sub={sub} now={now} onClose={onClose} onSave={onSave} init={initial?.noSale} title={initial?.title} />;
  return <MoveForm who={who} contact={contact} now={now} onClose={onClose} onSave={onSave} title={initial?.title} />;
}

type P = { who: string; sub: string; now: number; onClose: () => void; onSave: (f: ResultSave) => void };

/** ALP = monthly premium x 12, filled in as the monthly is typed (George, 2026-12-02). Typing your own ALP keeps it. */
export const alpOf = (monthly: string): string => { const m = money(monthly); return m != null && m > 0 ? String(Math.round(m * 12 * 100) / 100) : ''; };
function useAutoAlp(alp: string, setAlp: (v: string) => void, mo: string, setMo: (v: string) => void) {
  const auto = useRef<string | null>(null);   // the ALP we filled in last
  return (v: string) => {
    setMo(v);
    // a saved ALP is often rounded to the dollar ($422 for $35.17 a month): that still follows, so a rating moves both
    const a0 = money(alp), a1 = money(alpOf(mo));
    const followed = alp.trim() === '' || alp === auto.current || (a0 != null && a1 != null && Math.abs(a0 - a1) < 1);
    if (followed) { const a = alpOf(v); auto.current = a; setAlp(a); }
  };
}

function Money({ label, value, set, hint, autoFocus }: { label: string; value: string; set: (v: string) => void; hint?: string; autoFocus?: boolean }) {
  return (
    <label className="fld">
      <span>{label}{hint && <em> {hint}</em>}</span>
      <span className="money"><i>$</i><input inputMode="decimal" autoComplete="off" value={value} onChange={e => set(e.target.value)} autoFocus={autoFocus}
        onBlur={e => { const n = money(e.target.value); if (n != null && /[km]/i.test(e.target.value)) set(String(n)); }} /></span>
    </label>
  );
}

const amt = (n?: number) => (n ? String(n) : '');
function SoldForm({ who, sub, email: email0, now, onClose, onSave, init, title, canSpouse, last, household, prior = [] }: P & { email: string; init?: SaleRecord; title?: string; canSpouse: boolean; last: string; household: { first: string; last: string } | null; prior?: SaleRecord[] }) {
  // George, 2026-12-15: Sophia's sale got saved twice; a contact who already has a sale asks before a second one
  const [again, setAgain] = useState(false);
  const [type, setType] = useState<string>(init?.alpType ?? '');
  const [alp, setAlp] = useState(amt(init?.alp)); const [mo, setMo] = useState(amt(init?.monthly));
  const setMoA = useAutoAlp(alp, setAlp, mo, setMo); const [wl, setWl] = useState(amt(init?.wholeLife)); const [adb, setAdb] = useState(amt(init?.adb));
  const [email, setEmail] = useState(init?.email || email0); const [note, setNote] = useState(init?.note ?? '');
  const [err, setErr] = useState('');
  // underwriting's answer on a sale already saved (George, 2026-12-26)
  const [declined, setDeclined] = useState(!!init?.declined), [ratedOff, setRatedOff] = useState(false);
  // which production month it counts for (George, 2026-12-03: some sales take a while to go through)
  // a Trial that was just approved (switched to Standard here) counts the day it was approved (George, 2026-12-03)
  const approved = init?.alpType === 'Trial' && type === 'Standard';
  const nowPm = prodMonth(now, TZ), nowKey = `${nowPm.y}-${String(nowPm.m).padStart(2, '0')}`;
  const kept = init?.prodAt && init.prodMonth ? [{ key: 'kept', label: `As saved: counts on ${new Intl.DateTimeFormat('en-US', { timeZone: TZ, month: 'short', day: 'numeric' }).format(init.prodAt)}`, natural: false, prodAt: init.prodAt, month: init.prodMonth }] : [];
  const months = [...kept, ...(approved ? [{ key: 'approved', label: `Approved today: ${nowPm.label} ${nowPm.y}`, natural: false, prodAt: now, month: nowKey }] : []),
    ...monthChoices(init?.at ?? now, TZ).map(m => ({ ...m, month: m.key }))];
  const [month, setMonthRaw] = useState(kept.length ? 'kept' : months.find(m => m.natural)!.key);
  const [touched, setTouched] = useState(false);
  const setMonth = (k: string) => { setTouched(true); setMonthRaw(k); };
  useEffect(() => { if (approved && !touched) setMonthRaw('approved'); if (!approved && month === 'approved') setMonthRaw(months.find(m => m.natural)!.key); }, [approved]); // eslint-disable-line react-hooks/exhaustive-deps
  const pick = months.find(m => m.key === month) ?? months.find(m => m.natural)!;
  const r = checkSale({ type, alp, monthly: mo, wholeLife: wl, adb, email, note });
  const rating = init && !declined && 'ok' in r && wasRated(init, r.ok) ? ratedText(init, r.ok) : null;
  // the spouse's own policy, signed in the same meeting (George, 2026-12-10)
  const [spOn, setSpOn] = useState(false);
  const [spFirst, setSpFirst] = useState(household?.first ?? ''); const [spLast, setSpLast] = useState(household?.last || last);
  const [spType, setSpType] = useState(''); const [spAlp, setSpAlp] = useState(''); const [spMo, setSpMo] = useState('');
  const setSpMoA = useAutoAlp(spAlp, setSpAlp, spMo, setSpMo); const [spWl, setSpWl] = useState(''); const [spAdb, setSpAdb] = useState('');
  const spR = checkSale({ type: spType, alp: spAlp, monthly: spMo, wholeLife: spWl, adb: spAdb, email: '', note: '' });
  const sp: { error: string } | { ok: SpouseSale } | null = !spOn ? null : !spFirst.trim() ? { error: "Enter the spouse's first name." }
    : 'error' in spR ? { error: 'Spouse: ' + spR.error.replace(/^Pick Trial/, 'pick Trial').replace(/^Enter/, 'enter') } : { ok: { first: spFirst.trim(), last: spLast.trim(), sale: spR.ok } };
  const save = () => {
    if ('error' in r) return setErr(r.error);
    if (sp && 'error' in sp) return setErr(sp.error);
    if (prior.length && !again) { setAgain(true); return setErr(''); }
    onSave({ sale: { ...r.ok, ...(pick.natural ? {} : { prodMonth: pick.month, prodAt: pick.prodAt }) }, ...(sp ? { spouse: sp.ok } : {}), ...(init ? { declined } : {}), ...(rating ? { rated: !ratedOff } : {}) });
  };
  return (
    <Dialog title={title ?? `Sale: ${who}`} onClose={onClose}>
      <form className="rform" onSubmit={e => { e.preventDefault(); save(); }}>
        <p className="sub">{sub}</p>
        <label className="fld"><span>ALP type</span></label>
        <div className={init ? 'seg two three' : 'seg two'}>
          {(['Trial', 'Standard'] as const).map(t => <button type="button" key={t} aria-pressed={!declined && type === t} className={!declined && type === t ? 'on' : ''} onClick={() => { setDeclined(false); setType(t); }}>{t}</button>)}
          {init && <button type="button" aria-pressed={declined} className={declined ? 'on no' : ''} onClick={() => { setDeclined(true); setType(init.alpType); }}>Declined</button>}
        </div>
        {declined && <p className="formwarn" role="status">Declined in underwriting. It stays in your sales marked declined, and its ALP and monthly premium stop counting everywhere. The numbers below are kept in case that changes.</p>}
        <div className="grid2">
          <Money label="Monthly premium" value={mo} set={setMoA} />
          <Money label="ALP" hint="monthly × 12" value={alp} set={setAlp} />
          <Money label="Whole life coverage" value={wl} set={setWl} />
          <Money label="ADB amount" hint="blank if none" value={adb} set={setAdb} />
        </div>
        <label className="fld"><span>Email <em>optional</em></span><input inputMode="email" autoComplete="off" value={email} onChange={e => setEmail(e.target.value)} /></label>
        {rating && <label className="check ratedq"><input type="checkbox" checked={!ratedOff} onChange={e => setRatedOff(!e.target.checked)} /> <span><b>Rated in underwriting.</b> {rating}. <small className="muted">Untick if you&rsquo;re only fixing a typo.</small></span></label>}
        {canSpouse && !spOn && <button type="button" className="linkish spadd" onClick={() => setSpOn(true)}>+ Add {household?.first ? `${household.first}’s policy` : 'spouse'} on the same application</button>}
        {spOn && <fieldset className="spouse">
          <legend>Spouse <button type="button" className="linkish" onClick={() => setSpOn(false)}>Remove</button></legend>
          <div className="grid2">
            <label className="fld"><span>First name</span><input autoComplete="off" value={spFirst} onChange={e => setSpFirst(e.target.value)} autoFocus /></label>
            <label className="fld"><span>Last name</span><input autoComplete="off" value={spLast} onChange={e => setSpLast(e.target.value)} /></label>
          </div>
          <label className="fld"><span>Spouse ALP type</span></label>
          <div className="seg two">
            {(['Trial', 'Standard'] as const).map(t => <button type="button" key={t} className={spType === t ? 'on' : ''} onClick={() => setSpType(t)}>{t}</button>)}
          </div>
          <div className="grid2">
            <Money label="Monthly premium" value={spMo} set={setSpMoA} />
            <Money label="ALP" hint="monthly × 12" value={spAlp} set={setSpAlp} />
            <Money label="Whole life coverage" value={spWl} set={setSpWl} />
            <Money label="ADB amount" hint="blank if none" value={spAdb} set={setSpAdb} />
          </div>
        </fieldset>}
        <label className="fld"><span>Counts for <em>production month</em></span>
          <select value={month} onChange={e => setMonth(e.target.value)}>{months.map(m => <option key={m.key} value={m.key}>{m.label}{m.natural ? ' (month it was sold)' : ''}</option>)}</select></label>
        <label className="fld"><span>Notes <em>optional</em></span><textarea rows={2} maxLength={1000} value={note} onChange={e => setNote(e.target.value)} /></label>
        <div className="preview">{'ok' in r ? <>Will save: <b>{declined ? `Declined, was ${type} ALP $${r.ok.alp.toFixed(2)}` : saleNote(r.ok, now, TZ)}{rating && !ratedOff && ' (rated)'}</b>{sp && 'ok' in sp && <><br /><b>{spouseNote(sp.ok, now, TZ)}</b></>}{sp && 'error' in sp && <><br /><span className={err ? 'err' : ''}>{sp.error}</span></>}{!pick.natural && <> · counts for <b>{pick.key === 'approved' ? `today (${nowPm.label})` : pick.label.split(' ')[0]}</b> production</>}</> : <span className={err ? 'err' : ''}>{err || 'Fill in the ALP type and amounts.'}</span>}</div>
        {again && <p className="formwarn" role="alert">{who || 'This client'} already has {prior.length === 1 ? 'a sale' : `${prior.length} sales`} saved: {prior.map(x => `${x.alpType} $${x.alp.toLocaleString('en-US')} on ${new Intl.DateTimeFormat('en-US', { timeZone: TZ, month: 'numeric', day: 'numeric' }).format(x.at)}`).join(', ')}. Only save this if it&rsquo;s a separate policy. To fix the one already saved, use Change this result instead.</p>}
        <div className="bar"><button type="button" className="btn" onClick={onClose}>{again ? 'Don’t save' : 'Skip for now'}</button><button className="btn go">{again ? 'Yes, save another sale' : 'Save sale'}</button></div>
      </form>
    </Dialog>
  );
}

/** Results → Sales → Add a sale: a sale from a company lead, referral or other source, not one of the agent's list contacts. */
export function OutsideSaleForm({ now, onClose, onSave }: { now: number; onClose: () => void; onSave: (r: SaleRecord) => void }) {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(now);
  const [source, setSource] = useState<SaleSource>('company');
  const [first, setFirst] = useState(''); const [last, setLast] = useState(''); const [phone, setPhone] = useState(''); const [company, setCompany] = useState('');
  const [day, setDay] = useState(today);
  const [type, setType] = useState<string>('');
  const [alp, setAlp] = useState(''); const [mo, setMo] = useState('');
  const setMoA = useAutoAlp(alp, setAlp, mo, setMo); const [wl, setWl] = useState(''); const [adb, setAdb] = useState('');
  const [email, setEmail] = useState(''); const [note, setNote] = useState('');
  const [err, setErr] = useState('');
  const [y, m, d] = day.split('-').map(Number);
  const at = day === today ? now : y && m && d ? zoned(y, m, d, 12, 0, TZ) : NaN;
  const sale = checkSale({ type, alp, monthly: mo, wholeLife: wl, adb, email, note });
  const r = 'error' in sale ? sale : Number.isNaN(at) ? { error: 'Pick the date of the sale.' } : at > now ? { error: 'The sale date can’t be in the future.' }
    : outsideSale({ source, first, last, phone, company, at, id: now.toString(36) }, sale.ok);
  const save = () => { if ('error' in r) return setErr(r.error); onSave(r.ok); onClose(); };
  return (
    <Dialog title="Add a sale" onClose={onClose}>
      <form className="rform" onSubmit={e => { e.preventDefault(); save(); }}>
        <p className="sub">For sales that didn&rsquo;t come from your lists. They count toward your ALP and goal, not your close rate.</p>
        <label className="fld"><span>Where it came from</span></label>
        <div className="seg three">
          {(Object.keys(SOURCE_LABEL) as SaleSource[]).map(k => <button type="button" key={k} className={source === k ? 'on' : ''} onClick={() => setSource(k)}>{SOURCE_LABEL[k]}</button>)}
        </div>
        <div className="grid2">
          <label className="fld"><span>Client first name</span><input autoComplete="off" value={first} onChange={e => setFirst(e.target.value)} autoFocus /></label>
          <label className="fld"><span>Last name</span><input autoComplete="off" value={last} onChange={e => setLast(e.target.value)} /></label>
          <label className="fld"><span>Phone <em>optional</em></span><input inputMode="tel" autoComplete="off" value={phone} onChange={e => setPhone(e.target.value)} /></label>
          <label className="fld"><span>Union / company <em>optional</em></span><input autoComplete="off" value={company} onChange={e => setCompany(e.target.value)} /></label>
          <label className="fld"><span>Date of sale</span><input type="date" max={today} value={day} onChange={e => setDay(e.target.value)} /></label>
        </div>
        <label className="fld"><span>ALP type</span></label>
        <div className="seg two">
          {(['Trial', 'Standard'] as const).map(t => <button type="button" key={t} className={type === t ? 'on' : ''} onClick={() => setType(t)}>{t}</button>)}
        </div>
        <div className="grid2">
          <Money label="Monthly premium" value={mo} set={setMoA} />
          <Money label="ALP" hint="monthly × 12" value={alp} set={setAlp} />
          <Money label="Whole life coverage" value={wl} set={setWl} />
          <Money label="ADB amount" hint="blank if none" value={adb} set={setAdb} />
        </div>
        <label className="fld"><span>Email <em>optional</em></span><input inputMode="email" autoComplete="off" value={email} onChange={e => setEmail(e.target.value)} /></label>
        <label className="fld"><span>Notes <em>optional</em></span><textarea rows={2} maxLength={1000} value={note} onChange={e => setNote(e.target.value)} /></label>
        <div className="preview">{'ok' in r ? <>Will save: <b>{SOURCE_LABEL[source]} · {r.ok.who!.first} {r.ok.who!.last} · {r.ok.alpType} ALP ${r.ok.alp.toFixed(2)}</b></> : <span className={err ? 'err' : ''}>{err || 'Fill in the client, ALP type and amounts.'}</span>}</div>
        <div className="bar"><button type="button" className="btn" onClick={onClose}>Cancel</button><button className="btn go">Save sale</button></div>
      </form>
    </Dialog>
  );
}

function NoSaleForm({ who, sub, now, onClose, onSave, init, title }: P & { init?: NoSaleRecord; title?: string }) {
  const [on, setOn] = useState<string[]>(init?.objections ?? []);
  const [reason, setReason] = useState(init?.reason ?? ''); const [fu, setFu] = useState(init?.followUp ?? ''); const [fuNote, setFuNote] = useState(init?.followUpNote ?? '');
  const [err, setErr] = useState('');
  const r = checkNoSale({ objections: on, reason, followUp: fu, followUpNote: fuNote });
  const save = () => { if ('error' in r) return setErr(r.error); onSave({ noSale: r.ok }); };
  const flip = (o: string) => setOn(v => (v.includes(o) ? v.filter(x => x !== o) : [...v, o]));
  return (
    <Dialog title={title ?? `No sale: ${who}`} onClose={onClose}>
      <form className="rform" onSubmit={e => { e.preventDefault(); save(); }}>
        <p className="sub">{sub}</p>
        <label className="fld"><span>Objections encountered</span></label>
        <div className="chips">{OBJECTIONS.map(o => <button type="button" key={o} className={on.includes(o) ? 'on' : ''} aria-pressed={on.includes(o)} onClick={() => flip(o)}>{o}</button>)}</div>
        <label className="fld"><span>Reason it did not close</span><textarea rows={2} maxLength={1000} placeholder="What actually stopped the sale?" value={reason} onChange={e => setReason(e.target.value)} /></label>
        <div className="grid2">
          <label className="fld"><span>Follow-up date <em>optional</em></span><input type="date" value={fu} onChange={e => setFu(e.target.value)} /></label>
          <label className="fld"><span>Follow-up notes <em>optional</em></span><input value={fuNote} maxLength={1000} onChange={e => setFuNote(e.target.value)} /></label>
        </div>
        <div className="preview">{'ok' in r ? <>Will save: <b>{noSaleNote(r.ok, now, TZ)}</b></> : <span className={err ? 'err' : ''}>{err || 'Pick an objection or write what stopped it.'}</span>}</div>
        <div className="bar"><button type="button" className="btn" onClick={onClose}>Skip for now</button><button className="btn primary">Save</button></div>
      </form>
    </Dialog>
  );
}

function MoveForm({ who, contact, now, onClose, onSave, title }: { who: string; contact?: Contact; now: number; onClose: () => void; onSave: (f: ResultSave) => void; title?: string }) {
  const [when, setWhen] = useState(''); const [err, setErr] = useState('');
  const w = when.trim() ? parseWhenFor(when, now, TZ, contact?.zone ? contactTz(contact) : null) : null;
  const ok = w && !('error' in w) ? w : null;
  const save = () => { if (!ok) return setErr(w && 'error' in w ? w.error : 'Type a time like thu 6pm.'); onSave({ when: ok.date }); };
  return (
    <Dialog title={title ?? `Move appointment: ${who}`} onClose={onClose}>
      <form className="rform" onSubmit={e => { e.preventDefault(); save(); }}>
        {contact?.callAt != null && <p className="sub">Now booked for {new Intl.DateTimeFormat('en-US', { timeZone: TZ, weekday: 'short', month: 'numeric', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(contact.callAt)}</p>}
        <label className="fld"><span>New appointment time</span><input value={when} onChange={e => { setWhen(e.target.value); setErr(''); }} placeholder="e.g. thu 6pm" autoFocus /></label>
        <div className="preview">{ok ? <>Will move to <b>{ok.label}</b>{ok.date - now > 2 * DAY_MS && <span className="warnline"> · more than 2 days out</span>}</> : <span className={err ? 'err' : ''}>{err || 'The calendar event moves with it.'}</span>}</div>
        <div className="bar"><button type="button" className="btn" onClick={onClose}>Cancel</button><button className="btn primary">Move</button></div>
      </form>
    </Dialog>
  );
}
