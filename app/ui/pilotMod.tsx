'use client';
// The steps of one MOD on its card (T-030, Part 1): the letter, the COD in ARC, the Impact note and home office's answer.
// George does each one himself and records it here. Nothing on this screen sends anything.
import { useState } from 'react';
import { dayPlus, dayText, usd } from '../../src/productionPilot/basics';
import type { Item } from '../../src/productionPilot/doc';
import { astray, codNow, draftStale, letterHolds, missingFor, modNow, nameOn, NEEDS, noteDone, ownerOf, ownerText, owns, stepped, suggestNote, unsettled, WHERE, type Cod, type Need, type Step } from '../../src/productionPilot/mod';
import { policiesOf } from '../../src/productionPilot/view';
import { useDraft } from './pilotDraft';
import { amount, Field, itemNow, itemSlice, NeedPick, OWED, Quick, type P, type Say } from './pilotForms';
import type { PilotDesk } from './pilotState';
import c from './pilot.module.css';

/** Who leads on the card: the steps, the question what it asks for, or the plain "My part is done". */
export const modLead = (i: Item): 'steps' | 'ask' | 'plain' => (i.kind !== 'mod' ? 'plain' : unsettled(i) || stepped(i) ? 'steps' : !i.mod?.need || i.mod.need === 'unsure' ? 'ask' : 'plain');
type Form = null | { what: 'ask' | 'letter' | 'cod' | 'draft' | 'found' | 'again' | 'owner' } | { what: 'sent'; step: Step; late: boolean };
interface M extends P { item: Item }

export function ModSteps({ desk, item: i, say }: { desk: PilotDesk; item: Item; say: Say }) {
  const p = desk.pilot!, m = i.mod, name = nameOn(p.doc, i, p.people), now = modNow(p.doc, i, name, p.today), [open, setOpen] = useState<Form>(null), form = { desk, say, item: i, onClose: () => setOpen(null) };
  const cod = m?.need === 'cod', arc = codNow(i), lost = unsettled(i), matched = !!m?.letter && !letterHolds(p.doc, i, name).length, live = i.state === 'open', owed = matched ? m!.letter!.amount : m?.amount ?? null, note = noteDone(i), check = m?.cod && owns(i, m.cod) ? m.cod : null, stray = astray(i);
  const copy = async () => { try { await navigator.clipboard.writeText(m!.draft); say('Note copied. Paste it into Impact.'); } catch { say('Could not copy. Select the text instead.', 'warn'); } };
  const list = !stepped(i) ? [] : [
    { id: 'letter', on: matched, label: 'Letter checked', says: m!.letter ? (matched ? `Policy ${m!.letter.policy}, ${m!.letter.insured}${m!.letter.amount != null ? `, ${usd(m!.letter.amount)} due` : ''}` : 'Doesn\u2019t match yet') : 'Compare it with this MOD', edit: m!.letter && live && !lost ? 'letter' as const : null },
    ...(cod ? [{ id: 'cod', on: !!arc || lost?.step === 'arc' || now.next === 'arc', label: 'Ready to submit', says: check?.accepted ? `${check.who || 'Client'} accepted ${usd(check.amount)}${check.callDay ? ` on ${dayText(check.callDay)}` : ''}` : arc && !check ? 'Done before this letter' : 'Pending in AWS, client accepted', edit: check && live && !lost && !arc && !stray.length ? 'cod' as const : null },
      { id: 'arc', on: !!arc && now.next !== 'amount', label: 'COD submitted in ARC', says: arc ? `${dayText(arc.day)}, confirmation ${arc.ref}${arc.stands ? `. Also covers ${usd(arc.stands.amount)}` : ''}` : stray.some(s => s.step === 'arc') ? 'Say which one it was for' : 'Needs its confirmation number', edit: arc && live && !lost && matched && now.next !== 'amount' ? 'again' as const : null }] : []),
    { id: 'note', on: !!note, label: 'Note added in Impact', says: note ? `${dayText(note.day)}` : stray.some(s => s.step === 'note') ? 'Say which one it was for' : m!.draft ? (draftStale(i) ? 'Write it again' : 'Draft saved') : cod ? 'Names the ARC confirmation' : 'Your answer to the MOD', edit: m!.draft && live && !lost && now.next === 'note' ? 'draft' as const : null },
    { id: 'answer', on: false, label: 'Home office answer', says: 'Only this closes the MOD', edit: null },
  ];
  const cur = { letter: 'letter', fix: 'letter', cod: 'cod', arc: 'arc', moved: stray[0]?.step ?? '', amount: 'arc', draft: 'note', note: 'note', wait: 'answer', find: lost?.step ?? '', ask: '', hand: '', done: '' }[now.next];
  const late: Step | null = !live || lost || stray.length > 0 || !stepped(i) ? null : cod && !arc ? (now.next === 'arc' ? null : 'arc') : now.next === 'note' || now.next === 'amount' ? null : 'note';
  return <div className={c.mod}>
    {m?.need && <p className={c.modask}><b>{NEEDS[m.need].says}</b>{owed != null && <> {'\u00b7'} {usd(owed)} due</>}{m.round > 1 && <> {'\u00b7'} letter {m.round}</>}{live && !lost && <button className="linkish" onClick={() => setOpen({ what: 'ask' })}>Change</button>}</p>}
    {list.length > 0 && <ol className={c.steps} aria-label={`Steps for MOD ${i.ref}`}>{list.map(s => <li key={s.id} className={`${s.on ? c.on : ''} ${s.id === cur ? c.cur : ''}`} aria-current={s.id === cur ? 'step' : undefined}><span className={c.dot} aria-hidden /><span><b>{s.label}</b><small>{s.says}</small></span><span className={c.quiet}>{s.on ? 'Done' : s.id === cur ? 'Now' : ''}</span>
      {s.edit ? <button className="linkish" aria-label={s.edit === 'again' ? 'Home office asked for a new COD' : `Change: ${s.label}`} onClick={() => setOpen({ what: s.edit! })}>{s.edit === 'again' ? 'Redo' : 'Change'}</button> : <span />}</li>)}</ol>}

    {now.next === 'ask' && <button className="btn primary sm" onClick={() => setOpen({ what: 'ask' })}>What does it ask for?</button>}
    {now.next === 'hand' && <p className={c.hint}>Finish this one by hand in Impact, then mark your part done.</p>}
    {now.next === 'find' && lost && <div className={c.warnbox}><p><b>{now.text}.</b></p><p>You recorded the {lost.step === 'arc' ? 'COD' : 'note'} on {dayText(lost.day)} and weren&rsquo;t sure it went through.{!owns(i, lost) && ` It was for ${ownerText(lost.owner)}.`} {lost.step === 'arc' ? 'Check your ARC copy email or ask Policy Issue.' : 'Look under Notes/Call History on the MOD.'}</p><div className={c.fix}><button className="btn primary sm" onClick={() => setOpen({ what: 'found' })}>I found out</button></div></div>}
    {now.next === 'moved' && <div className={c.warnbox}><p><b>This MOD changed after you recorded {stray.length > 1 ? 'the COD and the note' : stray[0].step === 'arc' ? 'the COD' : 'the note'}.</b></p><p>{stray[0].step === 'arc' ? `Confirmation ${stray[0].ref} is` : 'The note is'} saved for {ownerText(stray[0].owner)}. This MOD is now for {ownerText(ownerOf(p.doc, i, name))}. Nothing carries over until you say so.</p><div className={c.fix}><button className="btn primary sm" onClick={() => setOpen({ what: 'owner' })}>Say which one it was for</button></div></div>}
    {now.holds.length > 0 && <div className={c.warnbox}><p><b>{now.next === 'fix' ? 'The letter doesn\u2019t match this MOD' : now.next === 'cod' ? 'Before you submit the COD' : 'Before you add the note'}</b></p><ul>{now.holds.map(h => <li key={h}>{h}</li>)}</ul></div>}
    {(now.next === 'draft' || now.next === 'note') && m!.draft && <blockquote className={c.notetext}>{m!.draft}</blockquote>}
    {live && <div className={c.fix}>
      {now.next === 'letter' && <button className="btn primary sm" onClick={() => setOpen({ what: 'letter' })}>Check the letter</button>}
      {now.next === 'fix' && <><button className="btn primary sm" onClick={() => setOpen({ what: 'letter' })}>Fix the letter details</button><button className="btn sm" onClick={() => setOpen({ what: 'ask' })}>Fix the MOD details</button></>}
      {now.next === 'cod' && <button className="btn primary sm" onClick={() => setOpen({ what: 'cod' })}>COD checklist</button>}
      {now.next === 'arc' && <button className="btn primary sm" onClick={() => setOpen({ what: 'sent', step: 'arc', late: false })}>I submitted it in ARC</button>}
      {now.next === 'amount' && <button className="btn primary sm" onClick={() => setOpen({ what: 'again' })}>What did home office say?</button>}
      {now.next === 'draft' && <button className="btn primary sm" onClick={() => setOpen({ what: 'draft' })}>{!m!.draft ? 'Write the note' : draftStale(i) ? 'Write it again' : 'Edit the note'}</button>}
      {now.next === 'note' && <><button className="btn primary sm" onClick={() => setOpen({ what: 'sent', step: 'note', late: false })}>I added it in Impact</button><button className="btn sm" onClick={() => void copy()}>Copy the note</button></>}
      {late && <button className="linkish" onClick={() => setOpen({ what: 'sent', step: late, late: true })}>I already {late === 'arc' ? 'submitted the COD' : 'added the note'}</button>}</div>}
    {(now.next === 'arc' || now.next === 'note') && <p className={c.hint}>Go to {WHERE[now.next]}.</p>}
    {!!m?.sent.length && <details className={c.more}><summary>What was sent ({m.sent.length})</summary><ul>{m.sent.map(s => <li key={s.id}>{dayText(s.day)}: {s.step === 'arc' ? `COD in ARC${s.amount != null ? `, ${usd(s.amount)}` : ''}${s.ref ? `, confirmation ${s.ref}` : ''}` : 'Note in Impact'}. {s.state === 'unsure' ? 'Not sure it went through' : s.state === 'no' ? 'Did not go through' : 'Went through'}{s.found && `: ${s.found.proof}`}.{!owns(i, s) && ` It was for ${ownerText(s.owner)}.`}{s.moved.map(x => ` First recorded for ${ownerText(x.from)}: ${x.proof}.`)}{s.apart && !owns(i, s) && ` It doesn\u2019t count for this MOD: ${s.apart.proof}.`}{s.stands && ` Still counts for ${usd(s.stands.amount)}: ${s.stands.proof}.`}{s.replaced && ` Home office asked for a new one: ${s.replaced.proof}.`}{s.text && <q className={c.sentnote}>{s.text}</q>}{s.skipped.length > 0 && <small>Recorded with this still missing: {s.skipped.join(' ')}</small>}</li>)}</ul></details>}

    {open?.what === 'ask' && <AskForm {...form} />}{open?.what === 'letter' && <LetterForm {...form} name={name} />}{open?.what === 'cod' && <CodForm {...form} />}{open?.what === 'draft' && <DraftForm {...form} />}
    {open?.what === 'sent' && <SentForm {...form} step={open.step} late={open.late} name={name} />}{open?.what === 'found' && lost && <FoundForm {...form} />}{open?.what === 'again' && arc && <AgainForm {...form} />}{open?.what === 'owner' && stray.length > 0 && <OwnerForm {...form} name={name} />}
  </div>;
}

const owedText = (n: number | null | undefined) => (n == null ? '' : (n / 100).toFixed(2)), plain = (_: unknown, v: string) => v;
const need = (v: string) => (v ? NEEDS[v as Need].label : 'not picked');

function AskForm({ desk, item, onClose, say }: M) {
  const p = desk.pilot!, read = (i: Item) => ({ need: i.mod?.need ?? '', owed: owedText(i.mod?.amount), policyId: i.policyId ?? '' }), mine = item.insuredId ? policiesOf(p.doc, item.insuredId) : [];
  const [f, setF, draft] = useDraft(desk, { slice: itemSlice(item.id), now: l => read(l.doc.items[item.id]), about: itemNow(item.id), labels: { need: 'What it asks for', owed: 'The amount due', policyId: 'The policy' }, show: (k, v) => (k === 'need' ? need(v) : k === 'policyId' ? p.doc.policies[v]?.number ?? v : `$${v}`) }, read(item));
  return <Quick desk={desk} draft={draft} title={`MOD ${item.ref}: what does it ask for?`} button="Save" onClose={onClose} say={say} note="From the MOD in Impact. The MOD number and Complete By date are under Edit."
    make={() => { const a = amount(f.owed); return !f.need ? 'Pick what it asks for.' : !a.ok || (a.cents ?? 0) < 0 ? OWED : { do: 'modAsk', id: item.id, need: f.need as Need, amount: a.cents, policyId: f.policyId || null }; }}>
    <Field label="It asks for">{id => <NeedPick id={id} first value={f.need} onChange={v => setF({ ...f, need: v })} none="Pick one" />}</Field>
    <Field label="Amount due" hint="Leave empty if the MOD doesn’t show one">{id => <input id={id} inputMode="decimal" autoComplete="off" value={f.owed} onChange={e => setF({ ...f, owed: e.target.value })} />}</Field>
    <Field label="Policy" wide hint={mine.length ? 'Pick it yourself. A policy is never tied to a MOD for you.' : 'No policy is saved for this person yet. Add it under Policies first.'}>{id => <select id={id} value={f.policyId} onChange={e => setF({ ...f, policyId: e.target.value })}><option value="">Not tied to one policy</option>{mine.map(x => <option key={x.id} value={x.id}>{x.number}</option>)}</select>}</Field></Quick>;
}

function LetterForm({ desk, item, onClose, say, name }: M & { name: string }) {
  const read = (i: Item) => { const l = i.mod?.letter; return { policy: l?.policy ?? '', insured: l?.insured ?? '', ref: l?.ref ?? '', need: l?.need ?? '', owed: owedText(l?.amount), due: l?.due ?? '', same: l?.same && l.same === i.insuredId ? 'yes' : '' }; };
  const [f, setF, draft] = useDraft(desk, { slice: itemSlice(item.id), now: l => read(l.doc.items[item.id]), about: itemNow(item.id), labels: { policy: 'Policy number', insured: 'Insured', ref: 'MOD number', need: 'What it asks for', owed: 'Amount due', due: 'Complete By', same: 'Same person' }, show: (k, v) => (k === 'need' ? need(v) : k === 'due' ? dayText(v) : v) }, read(item));
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value, ...(k === 'insured' ? { same: '' } : {}) }), other = !!name && !!f.insured.trim() && f.insured.trim().replace(/\s+/g, ' ').toLowerCase() !== name.trim().replace(/\s+/g, ' ').toLowerCase();
  return <Quick desk={desk} draft={draft} title="Check the letter" button="Check it" onClose={onClose} say={say} note="In Impact, open the MOD and use Print Letter. Type what the letter says, not what you expect. Dispatch compares it with this MOD."
    make={() => { const a = amount(f.owed); return !f.policy.trim() || !f.insured.trim() || !f.ref.trim() ? 'Type the policy number, insured and MOD number from the letter.' : !f.need ? 'Pick what the letter asks for.' : !a.ok || (a.cents ?? 0) < 0 ? OWED : { do: 'modLetter', id: item.id, policy: f.policy, insured: f.insured, ref: f.ref, need: f.need as Need, amount: a.cents, due: f.due || null, same: other && f.same === 'yes' }; }}>
    <Field label="Policy number" hint="Exactly, with any leading zeros">{id => <input id={id} data-first autoComplete="off" maxLength={40} value={f.policy} onChange={set('policy')} />}</Field>
    <Field label="MOD number">{id => <input id={id} autoComplete="off" maxLength={60} value={f.ref} onChange={set('ref')} />}</Field>
    <Field label="Insured" wide>{id => <input id={id} autoComplete="off" maxLength={80} value={f.insured} onChange={set('insured')} />}</Field>
    {other && <label className={`${c.tick} ${c.wide}`}><input type="checkbox" checked={f.same === 'yes'} onChange={e => setF({ ...f, same: e.target.checked ? 'yes' : '' })} /> Dispatch has {name}. This is the same person</label>}
    <Field label="It asks for" wide>{id => <NeedPick id={id} value={f.need} onChange={v => setF({ ...f, need: v })} none="Pick one" />}</Field>
    <Field label="Amount due" hint="Leave empty if there isn’t one">{id => <input id={id} inputMode="decimal" autoComplete="off" value={f.owed} onChange={set('owed')} />}</Field>
    <Field label="Complete by" hint="Leave empty if there is no date">{id => <input id={id} type="date" value={f.due} onChange={set('due')} />}</Field></Quick>;
}

const FORMS: [Cod['recode'], string][] = [['none', 'Not needed'], ['have', 'Needed, and I have it signed'], ['missing', 'Needed, still missing']];
function CodForm({ desk, item, onClose, say }: M) {
  const p = desk.pilot!, due = item.mod!.letter?.amount ?? null, read = (i: Item) => { const x = i.mod?.cod && owns(i, i.mod.cod) ? i.mod.cod : null; return { status: x?.status ?? '', statusDay: x?.statusDay ?? '', accepted: x?.accepted && x.amount === (i.mod?.letter?.amount ?? null) ? 'yes' : '', callDay: x?.callDay ?? '', who: x?.who ?? '', relation: x?.relation ?? '', recode: x?.recode ?? 'none', bank: x?.bank ?? 'none' }; };
  const [f, setF, draft] = useDraft(desk, { slice: itemSlice(item.id), now: l => read(l.doc.items[item.id]), about: itemNow(item.id), labels: { status: 'Status in AWS', statusDay: 'The day you checked', accepted: 'Client accepted', callDay: 'The day you spoke', who: 'Who you spoke with', relation: 'Relationship', recode: 'Recode', bank: 'Bank draft' }, show: (k, v) => (k === 'statusDay' || k === 'callDay' ? dayText(v) : k === 'recode' || k === 'bank' ? FORMS.find(x => x[0] === v)![1] : v) }, read(item));
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  return <Quick desk={desk} draft={draft} title="COD checklist" button="Save checklist" onClose={onClose} say={say} note="You can save it unfinished and come back. ARC also asks for the number you called and the time. Type those there, not here."
    make={() => ({ do: 'modCod', id: item.id, status: f.status as Cod['status'], statusDay: f.status ? f.statusDay || p.today : null, accepted: f.accepted === 'yes', callDay: f.callDay || null, who: f.who, relation: f.relation, recode: f.recode as Cod['recode'], bank: f.bank as Cod['bank'] })}>
    <Field label="Application status in AWS">{id => <select id={id} data-first value={f.status} onChange={e => setF({ ...f, status: e.target.value as Cod['status'], statusDay: e.target.value ? p.today : '' })}><option value="">Not checked yet</option><option value="pending">Pending</option><option value="issued">Issued</option><option value="other">Something else</option></select>}</Field>
    <Field label="Checked on" hint="Check it the day you submit">{id => <input id={id} type="date" max={p.today} value={f.statusDay} onChange={set('statusDay')} />}</Field>
    <label className={`${c.tick} ${c.wide}`}><input type="checkbox" checked={f.accepted === 'yes'} onChange={e => setF({ ...f, accepted: e.target.checked ? 'yes' : '' })} /> The client accepted {due == null ? 'the terms' : `${usd(due)} due`} and the terms on the letter</label>
    <Field label="Who you spoke with">{id => <input id={id} autoComplete="off" maxLength={80} value={f.who} onChange={set('who')} />}</Field>
    <Field label="Relationship to the insured">{id => <input id={id} autoComplete="off" maxLength={60} placeholder="Insured, spouse, owner" value={f.relation} onChange={set('relation')} />}</Field>
    <Field label="Spoke on">{id => <input id={id} type="date" max={p.today} value={f.callDay} onChange={set('callDay')} />}</Field>
    <span />
    <Field label="Recode request">{id => <select id={id} value={f.recode} onChange={e => setF({ ...f, recode: e.target.value as Cod['recode'] })}>{FORMS.map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select>}</Field>
    <Field label="Moving to bank draft form">{id => <select id={id} value={f.bank} onChange={e => setF({ ...f, bank: e.target.value as Cod['bank'] })}>{FORMS.map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select>}</Field></Quick>;
}

function DraftForm({ desk, item, onClose, say }: M) {
  const read = (i: Item) => (draftStale(i) ? '' : i.mod?.draft ?? '');   // a note for other details is never the starting point
  const [f, setF, draft] = useDraft(desk, { slice: itemSlice(item.id), now: l => ({ txt: read(l.doc.items[item.id]) }), about: itemNow(item.id), labels: { txt: 'The note' }, show: plain }, { txt: read(item) || suggestNote(item) }), arc = item.mod!.need === 'cod' ? codNow(item) : null;
  return <Quick desk={desk} draft={draft} title="Note for Impact" button="Save the note" onClose={onClose} say={say} note={arc ? `A starting point from your COD. Keep confirmation ${arc.ref} in it.` : 'Answer exactly what the letter asks. Dispatch does not send it. You copy it into Impact.'} make={() => (f.txt.trim() ? { do: 'modDraft', id: item.id, text: f.txt } : 'Write the note.')}>
    <Field label="Your note" wide>{id => <textarea id={id} data-first rows={6} maxLength={1500} value={f.txt} onChange={e => setF({ txt: e.target.value })} />}</Field></Quick>;
}

function SentForm({ desk, item, onClose, say, step, late, name }: M & { step: Step; late: boolean; name: string }) {
  const p = desk.pilot!, arc = step === 'arc', [f, setF, draft] = useDraft(desk, { slice: itemSlice(item.id), about: itemNow(item.id) }, { day: p.today, ref: '', sure: '', check: dayPlus(p.today, 2) }), [anyway, setAnyway] = useState(false), missing = missingFor(p.doc, item, name, step, f.day || p.today);
  const ask = late || missing.length > 0;
  return <Quick desk={desk} draft={draft} title={arc ? 'I submitted the COD in ARC' : 'I added the note in Impact'} button={arc ? 'Save the COD' : 'Save the note'} onClose={onClose} say={say} note={arc ? 'The confirmation only shows that ARC took it. The MOD stays open for the Impact note and home office\u2019s answer.' : 'The MOD moves to Waiting. Only home office\u2019s answer closes it.'}
    make={() => !f.sure ? (arc ? 'Say if ARC gave you a confirmation number.' : 'Say if you see the note in Impact.') : !f.day ? 'Pick the day you did it.' : arc && f.sure === 'yes' && !f.ref.trim() ? 'Type the ARC confirmation number.' : missing.length && !anyway ? 'Tick the box if you already did it.' : { do: 'modSent', id: item.id, step, day: f.day, ref: arc && f.sure === 'yes' ? f.ref : '', sure: f.sure === 'yes', check: f.check || null, anyway: missing.length > 0 && anyway }}>
    <Field label={arc ? 'Did ARC give you a confirmation number?' : 'Do you see it under Notes/Call History?'} wide>{id => <select id={id} data-first value={f.sure} onChange={e => setF({ ...f, sure: e.target.value })}><option value="">Pick one</option><option value="yes">Yes</option><option value="no">No, or I&rsquo;m not sure it went through</option></select>}</Field>
    {arc && f.sure === 'yes' && <Field label="ARC confirmation number" wide>{id => <input id={id} autoComplete="off" maxLength={60} value={f.ref} onChange={e => setF({ ...f, ref: e.target.value })} />}</Field>}
    {f.sure === 'no' && <p className={`${c.hint} ${c.wide}`}>It is saved as not sure. You can&rsquo;t record another one until you say what {arc ? 'ARC' : 'Impact'} shows, so nothing goes in twice.</p>}
    <Field label="When">{id => <input id={id} type="date" max={p.today} value={f.day} onChange={e => setF({ ...f, day: e.target.value })} />}</Field>
    {arc ? <span /> : <Field label="Check back on">{id => <input id={id} type="date" value={f.check} onChange={e => setF({ ...f, check: e.target.value })} />}</Field>}
    {ask && missing.length > 0 && <div className={`${c.warnbox} ${c.wide}`}><p><b>Still missing here</b></p><ul>{missing.map(x => <li key={x}>{x}</li>)}</ul><label className={c.tick}><input type="checkbox" checked={anyway} onChange={e => setAnyway(e.target.checked)} /> I already did it. Record it with these missing</label></div>}</Quick>;
}

function FoundForm({ desk, item, onClose, say }: M) {
  const p = desk.pilot!, s = unsettled(item)!, arc = s.step === 'arc', [f, setF, draft] = useDraft(desk, { slice: itemSlice(item.id), about: itemNow(item.id) }, { went: '', ref: '', proof: '', day: p.today, check: dayPlus(p.today, 2) });
  return <Quick desk={desk} draft={draft} title={`Did the ${arc ? 'COD' : 'note'} go through?`} button="Save what I found" onClose={onClose} say={say}
    make={() => !f.went ? 'Pick what you found.' : f.went === 'yes' && arc && !f.ref.trim() ? 'Type the ARC confirmation number you found.' : !f.proof.trim() ? 'Say how you know.' : { do: 'modFound', id: item.id, sent: s.id, day: f.day, went: f.went === 'yes', ref: f.went === 'yes' && arc ? f.ref : '', proof: f.proof, check: f.check || null }}>
    <Field label="What did you find?" wide>{id => <select id={id} data-first value={f.went} onChange={e => setF({ ...f, went: e.target.value })}><option value="">Pick one</option><option value="yes">It went through</option><option value="no">It did not go through</option></select>}</Field>
    {arc && f.went === 'yes' && <Field label="ARC confirmation number" wide>{id => <input id={id} autoComplete="off" maxLength={60} value={f.ref} onChange={e => setF({ ...f, ref: e.target.value })} />}</Field>}
    <Field label="How do you know?" wide>{id => <textarea id={id} rows={2} maxLength={400} value={f.proof} placeholder={arc ? 'For example: Policy Issue looked it up' : 'For example: it is in Notes/Call History'} onChange={e => setF({ ...f, proof: e.target.value })} />}</Field>
    <Field label="When you found out">{id => <input id={id} type="date" min={s.day} max={p.today} value={f.day} onChange={e => setF({ ...f, day: e.target.value })} />}</Field>
    {!arc && f.went === 'yes' && <Field label="Check back on">{id => <input id={id} type="date" value={f.check} onChange={e => setF({ ...f, check: e.target.value })} />}</Field>}</Quick>;
}

/** The MOD moved to another policy, person or number after a step was recorded. Only George knows which one that step was for. */
function OwnerForm({ desk, item, onClose, say, name }: M & { name: string }) {
  const p = desk.pilot!, lost = astray(item), s = lost[0], it = lost.length > 1 ? 'the COD and the note' : s.step === 'arc' ? 'the COD' : 'the note', min = lost.map(x => x.day).sort().at(-1), [f, setF, draft] = useDraft(desk, { slice: itemSlice(item.id), about: itemNow(item.id) }, { here: '', proof: '', day: p.today });
  return <Quick desk={desk} draft={draft} title={`Which one ${lost.length > 1 ? 'were' : 'was'} ${it} for?`} button="Save" onClose={onClose} say={say} note={`Before: ${ownerText(s.owner)}. Now: ${ownerText(ownerOf(p.doc, item, name))}.${s.step === 'arc' ? ` Check confirmation ${s.ref} in ARC or your copy email first.` : ''}`}
    make={() => !f.here ? 'Pick which one it was for.' : !f.proof.trim() ? 'Say how you know.' : { do: 'modOwner', id: item.id, day: f.day, here: f.here === 'yes', proof: f.proof }}>
    <Field label="It was for" wide>{id => <select id={id} data-first value={f.here} onChange={e => setF({ ...f, here: e.target.value })}><option value="">Pick one</option><option value="yes">This MOD as it is now. The details were wrong before</option><option value="no">The one before. This MOD needs its own</option></select>}</Field>
    <Field label="How do you know?" wide>{id => <textarea id={id} rows={2} maxLength={400} value={f.proof} onChange={e => setF({ ...f, proof: e.target.value })} />}</Field>
    <Field label="When you checked">{id => <input id={id} type="date" min={min} max={p.today} value={f.day} onChange={e => setF({ ...f, day: e.target.value })} />}</Field></Quick>;
}

/** The COD already went in, and now the amount changed or home office wants another. Only home office can say which. */
function AgainForm({ desk, item, onClose, say }: M) {
  const p = desk.pilot!, s = codNow(item)!, due = item.mod!.letter?.amount ?? null, moved = due !== s.amount, [f, setF, draft] = useDraft(desk, { slice: itemSlice(item.id), about: itemNow(item.id) }, { stands: moved ? '' : 'no', proof: '', day: p.today });
  return <Quick desk={desk} draft={draft} title={moved ? 'The amount changed after your COD' : 'Home office wants a new COD'} button="Save" onClose={onClose} say={say} note={moved ? `ARC took ${s.amount == null ? 'the COD' : usd(s.amount)}, confirmation ${s.ref}. The letter now shows ${due == null ? 'no amount' : usd(due)}. Ask home office before doing anything else.` : `Only if home office asked for one. COD ${s.ref} stays in the history and no longer counts.`}
    make={() => !f.stands ? 'Pick what home office said.' : !f.proof.trim() ? 'Say who told you, and how.' : { do: 'modCodAgain', id: item.id, day: f.day, stands: f.stands === 'yes', proof: f.proof }}>
    {moved && <Field label="What did home office say?" wide>{id => <select id={id} data-first value={f.stands} onChange={e => setF({ ...f, stands: e.target.value })}><option value="">Pick one</option><option value="yes">The first COD still counts</option><option value="no">They want a new COD</option></select>}</Field>}
    <Field label="Who told you, and how?" wide>{id => <textarea id={id} rows={2} maxLength={400} value={f.proof} onChange={e => setF({ ...f, proof: e.target.value })} />}</Field>
    <Field label="When">{id => <input id={id} type="date" min={s.day} max={p.today} value={f.day} onChange={e => setF({ ...f, day: e.target.value })} />}</Field></Quick>;
}
