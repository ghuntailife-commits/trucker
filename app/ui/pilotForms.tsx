'use client';
// The pilot's forms (T-030). ICM numbers go through type, preview, confirm. Everything keeps what was typed when a save fails.
import { useId, useState, type ReactNode } from 'react';
import { dayPlus, dayText, dayTextY, mark, monthText, parseCents, usd } from '../../src/productionPilot/basics';
import type { Command, Preview } from '../../src/productionPilot/commands';
import { KINDS, type Doc, type Item, type Kind } from '../../src/productionPilot/doc';
import { NEEDS, type Need } from '../../src/productionPilot/mod';
import { currentReports, type Figure } from '../../src/productionPilot/icm';
import type { Pilot } from '../../src/productionPilot/view';
import { Popup } from './productionParts';
import { Clash, useDraft, useLost, type Draft } from './pilotDraft';
import type { PilotDesk } from './pilotState';
import c from './pilot.module.css';

export type Say = (t: string, tone?: 'warn') => void;

export function Field({ label, hint, bad, wide, children }: { label: string; hint?: string; bad?: string | null; wide?: boolean; children: (id: string) => ReactNode }) {
  const id = useId();
  return <div className={`${c.field} ${wide ? c.wide : ''}`}><label htmlFor={id}>{label}</label>{children(id)}{bad ? <p className={c.bad} role="alert">{bad}</p> : hint ? <p className={c.hint}>{hint}</p> : null}</div>;
}
export const Problem = ({ text }: { text: string | null }) => (text ? <p className={c.problem} role="alert">{text}</p> : null);
export const amount = (v: string): { ok: true; cents: number | null } | { ok: false } => { if (!v.trim()) return { ok: true, cents: null }; const n = parseCents(v); return n == null ? { ok: false } : { ok: true, cents: n }; };
export const BAD = 'Type a dollar amount, like 8,000 or -1,200.50.';

/** Pick a person on a current sale. Held people are left out until they are confirmed. */
export function PersonPick({ id, pilot, value, onChange, none }: { id: string; pilot: Pilot; value: string; onChange: (v: string) => void; none: string }) {
  return <select id={id} value={value} onChange={e => onChange(e.target.value)}><option value="">{none}</option>
    {pilot.closes.flatMap(x => x.insureds.filter(i => i.id).map(i => <option key={i.id} value={i.id!}>{i.name}{i.spouse ? ' (spouse)' : ''}, {usd(i.original)}, sold {dayText(x.day)}</option>))}</select>;
}
export const policyText = (p: Pilot, id: string) => { const x = p.doc.policies[id]; return x ? `${x.number}${x.insuredId ? `, ${p.people.get(x.insuredId)?.name ?? p.doc.labels[x.insuredId]?.name}` : ', not matched'}` : ''; };
const policies = (p: Pilot) => Object.values(p.doc.policies).sort((a, b) => a.number.localeCompare(b.number));

/** ICM month choices: every month already used, and the few around today. The person picks. Nothing is guessed from the date. */
function months(p: Pilot) {
  const [y, m] = p.today.split('-').map(Number), near = [-3, -2, -1, 0, 1].map(n => new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7));
  return [...new Set([...p.months, ...near])].sort().reverse();
}

const Side = ({ name, before, after }: { name: string; before: Figure | null; after: Figure | null }) => <tr><th scope="row">{name}</th>
  <td>{before ? <>{usd(before.value)}<small>as of {dayText(before.asOf)}</small></> : <span className={c.quiet}>Not entered</span>}</td>
  <td><b>{after ? usd(after.value) : 'Not entered'}</b>{after && <small>as of {dayText(after.asOf)}</small>}</td>
  <td className={after && before && after.value < before.value ? c.down : c.up}>{after && before ? (after.value === before.value ? 'No change' : usd(after.value - before.value, true)) : after ? 'First report' : ''}</td></tr>;

/** The history line, said as something that hasn't happened yet. */
const willSay = (s: string) => { const now = { Saved: 'This saves', Corrected: 'This corrects', Removed: 'This removes' }[s.split(' ')[0]]; return now ? now + s.slice(s.indexOf(' ')) : `After saving: ${s}`; };
/** The step between typing an ICM number and saving it. What it shows is what the server will save. */
function Confirm({ desk, shown, again, working, onBack, onDone, say }: { desk: PilotDesk; shown: NonNullable<Shown>; again: (x: Command) => Promise<void>; working: boolean; onBack: () => void; onDone: () => void; say: Say }) {
  const [sure, setSure] = useState(false), [error, setError] = useState<string | null>(null), { preview: v, command } = shown, total = command.do === 'report' || command.do === 'reportVoid';
  // this preview belongs to one saved version. After any other save, its Now and After could be wrong, so it is worked out again
  const old = desk.data!.revision !== shown.revision && !desk.busy, lost = useLost(desk, says => { say(says); onDone(); });
  const go = async () => { const r = await desk.save(command, { seen: shown.seen, revision: shown.revision, accepted: v.warnings.map(w => w.code) }); if (r.ok) { say(r.says); onDone(); } else if (!r.gone) { lost(r, command); setError(r.error); } };
  return <div className={c.preview}>
    <p className={c.lead}><span className={c.amber}>Not saved yet.</span> {willSay(v.says)}.</p>
    <table className={c.compare}><caption>ICM month to date, {monthText(v.month)}</caption><thead><tr><th scope="col"></th><th scope="col">Now</th><th scope="col">After saving</th><th scope="col">Change</th></tr></thead>
      <tbody><Side name="Gross" before={v.before.gross} after={v.after.gross} /><Side name="Net" before={v.before.net} after={v.after.net} /></tbody></table>
    <p className={c.hint}>{total ? 'The newest report replaces the one before it. Reports are never added together, and your sales don\u2019t change.' : 'A row only explains the total. The ICM total, your marks and your sales don\u2019t change.'}</p>
    {v.warnings.length > 0 && <div className={c.warnbox}><ul>{v.warnings.map(w => <li key={w.code}>{w.text}</li>)}</ul><label className={c.tick}><input type="checkbox" checked={sure} onChange={e => setSure(e.target.checked)} /> I checked this against the ICM report</label></div>}
    <Problem text={old ? 'Something was saved on another screen since this preview. Check it again before saving.' : error} />
    <div className={c.acts}><button className="btn" onClick={onBack} disabled={desk.busy}>Back</button>{old ? <button className="btn primary" onClick={() => { setSure(false); setError(null); void again(command); }} disabled={working}>{working ? 'Checking\u2026' : 'Check it again'}</button>
      : <button className="btn primary" data-first onClick={() => void go()} disabled={desk.busy || (v.warnings.length > 0 && !sure)}>{desk.busy ? 'Saving\u2026' : 'Confirm and save'}</button>}</div>
  </div>;
}
type Shown = { command: Command; preview: Preview; seen: string; revision: number } | null;
function usePreview(desk: PilotDesk) {
  const [shown, setShown] = useState<Shown>(null), [error, setError] = useState<string | null>(null), [working, setWorking] = useState(false);
  const ask = async (command: Command) => { setWorking(true); setError(null); const r = await desk.preview(command); setWorking(false); if (r.ok) setShown({ command, preview: r.preview, seen: r.seen, revision: r.revision }); else if (!r.gone) { setShown(null); setError(r.error); } };
  return { shown, error, working, ask, setError, back: () => setShown(null) };
}

export function UpdateIcm({ desk, month, onClose, say }: { desk: PilotDesk; month: string | null; onClose: () => void; say: Say }) {
  const p = desk.pilot!, v = usePreview(desk);
  const [f, setF] = useState({ month: month ?? '', asOf: '', gross: '', net: '', note: '' }), [bad, setBad] = useState<Record<string, string>>({});
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => { setF({ ...f, [k]: e.target.value }); setBad({}); };
  const last = f.month ? currentReports(p.doc, f.month).at(-1) : undefined;
  const next = () => {
    const g = amount(f.gross), n = amount(f.net), b: Record<string, string> = {};
    if (!f.month) b.month = 'Pick the month printed on the report.';
    if (!f.asOf) b.asOf = 'Pick the date printed on the report.';
    if (!g.ok) b.gross = BAD; if (!n.ok) b.net = BAD;
    setBad(b);
    if (!Object.keys(b).length && g.ok && n.ok) void v.ask({ do: 'report', month: f.month, asOf: f.asOf, gross: g.cents, net: n.cents, note: f.note });
  };
  return <Popup title={v.shown ? 'Check it before it saves' : 'Update ICM'} onClose={onClose}>
    {v.shown ? <Confirm desk={desk} shown={v.shown} again={v.ask} working={v.working} onBack={v.back} onDone={onClose} say={say} /> : <form className={c.form} onSubmit={e => { e.preventDefault(); next(); }}>
      <p className={`${c.hint} ${c.wide}`}>Copy the month-to-date totals from ICM exactly, under Personal. A blank box means you didn&rsquo;t read it. Type 0 only if the report shows zero.</p>
      <Field label="ICM month" bad={bad.month}>{id => <select id={id} data-first value={f.month} onChange={set('month')}><option value="">Pick the month</option>{months(p).map(m => <option key={m} value={m}>{monthText(m)}</option>)}</select>}</Field>
      <Field label="Report date" bad={bad.asOf} hint={last ? `Last one saved: ${dayTextY(last.asOf)}` : undefined}>{id => <input id={id} type="date" max={p.today} value={f.asOf} onChange={set('asOf')} />}</Field>
      <Field label="Gross, month to date" bad={bad.gross} hint={last?.gross != null ? `Was ${usd(last.gross)}` : undefined}>{id => <input id={id} inputMode="text" autoComplete="off" placeholder="8,000.00" value={f.gross} onChange={set('gross')} />}</Field>
      <Field label="Net, month to date" bad={bad.net} hint={last?.net != null ? `Was ${usd(last.net)}` : undefined}>{id => <input id={id} inputMode="text" autoComplete="off" placeholder="8,000.00" value={f.net} onChange={set('net')} />}</Field>
      <Field label="Note (optional)" wide>{id => <input id={id} maxLength={300} value={f.note} onChange={set('note')} />}</Field>
      <Problem text={v.error} />
      <div className={c.acts}><button type="button" className="btn" onClick={onClose}>Cancel</button><button className="btn primary" disabled={v.working}>{v.working ? 'Checking\u2026' : 'Preview'}</button></div>
    </form>}
  </Popup>;
}

export function AddRow({ desk, month, policyId, onClose, say }: { desk: PilotDesk; month: string | null; policyId?: string; onClose: () => void; say: Say }) {
  const p = desk.pilot!, v = usePreview(desk), all = policies(p);
  const [f, setF] = useState({ month: month ?? '', run: '', ref: '', gross: '', net: '', note: '' }), [on, setOn] = useState<string[]>(policyId ? [policyId] : []), [separate, setSeparate] = useState(false), [bad, setBad] = useState<Record<string, string>>({});
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => { setF({ ...f, [k]: e.target.value }); setBad({}); setSeparate(false); };
  const next = () => {
    const g = amount(f.gross), n = amount(f.net), b: Record<string, string> = {};
    if (!f.month) b.month = 'Pick the ICM month.'; if (!f.run) b.run = 'Pick the run date.';
    if (!g.ok || g.cents == null) b.gross = BAD; if (!n.ok || n.cents == null) b.net = BAD;
    setBad(b);
    if (!Object.keys(b).length && g.ok && n.ok) void v.ask({ do: 'credit', month: f.month, run: f.run, ref: f.ref, gross: g.cents!, net: n.cents!, policyId: on.length === 1 ? on[0] : null, maybe: on.length > 1 ? on : [], note: f.note, separate });
  };
  return <Popup title={v.shown ? 'Check it before it saves' : 'Add an ICM row'} onClose={onClose}>
    {v.shown ? <Confirm desk={desk} shown={v.shown} again={v.ask} working={v.working} onBack={v.back} onDone={onClose} say={say} /> : <form className={c.form} onSubmit={e => { e.preventDefault(); next(); }}>
      <p className={`${c.hint} ${c.wide}`}>One line from Weekly Advance Details. It shows which policy a change came from. It is never added to the ICM total.</p>
      <Field label="ICM month" bad={bad.month}>{id => <select id={id} data-first value={f.month} onChange={set('month')}><option value="">Pick the month</option>{months(p).map(m => <option key={m} value={m}>{monthText(m)}</option>)}</select>}</Field>
      <Field label="Run date" bad={bad.run}>{id => <input id={id} type="date" max={p.today} value={f.run} onChange={set('run')} />}</Field>
      <Field label="Gross on this row" bad={bad.gross}>{id => <input id={id} autoComplete="off" placeholder="900.00 or -900.00" value={f.gross} onChange={set('gross')} />}</Field>
      <Field label="Net on this row" bad={bad.net}>{id => <input id={id} autoComplete="off" placeholder="900.00 or -900.00" value={f.net} onChange={set('net')} />}</Field>
      <Field label="Row number (if shown)" hint="Stops the same row from being saved twice">{id => <input id={id} maxLength={60} value={f.ref} onChange={set('ref')} />}</Field>
      <Field label="Note (optional)">{id => <input id={id} maxLength={300} value={f.note} onChange={set('note')} />}</Field>
      <fieldset className={`${c.wide} ${c.picks}`}><legend>Which policy?</legend>
        {all.length ? all.map(x => <label key={x.id} className={c.tick}><input type="checkbox" checked={on.includes(x.id)} onChange={e => setOn(e.target.checked ? [...on, x.id] : on.filter(y => y !== x.id))} /> {policyText(p, x.id)}</label>) : <p className={c.hint}>No policies saved yet. You can save the row now and match it later.</p>}
        <p className={c.hint}>{on.length === 1 ? 'It counts on this policy only.' : on.length > 1 ? 'Not sure which? It is held and counts on none of them until you confirm one.' : 'Leave empty to hold it until you know.'}</p></fieldset>
      <Problem text={v.error} />
      <Separate v={v} on={separate} set={setSeparate} />
      <div className={c.acts}><button type="button" className="btn" onClick={onClose}>Cancel</button><button className="btn primary" disabled={v.working}>{v.working ? 'Checking\u2026' : 'Preview'}</button></div>
    </form>}
  </Popup>;
}

/** Two rows with the same amounts on one date are held back until George says the report really shows both. */
const Separate = ({ v, on, set }: { v: { error: string | null; setError: (e: null) => void }; on: boolean; set: (x: boolean) => void }) => (on || v.error?.includes('separate row')) && <label className={`${c.tick} ${c.wide}`}><input type="checkbox" checked={on} onChange={e => { set(e.target.checked); v.setError(null); }} /> The report shows this as a separate row</label>;

/** Move, correct or remove something from ICM. Same preview and confirm as adding it. */
export function IcmChange({ desk, title, make, ask, fields, onClose, say }: { desk: PilotDesk; title: string; make: (v: { why: string; gross: number; net: number; policyId: string | null; separate: boolean }) => Command; ask: string; fields: ('why' | 'amounts' | 'policy')[]; onClose: () => void; say: Say }) {
  const p = desk.pilot!, v = usePreview(desk), [why, setWhy] = useState(''), [gross, setGross] = useState(''), [net, setNet] = useState(''), [to, setTo] = useState(''), [separate, setSeparate] = useState(false), [bad, setBad] = useState<string | null>(null);
  const next = () => {
    const g = amount(gross), n = amount(net);
    if (fields.includes('amounts') && (!g.ok || g.cents == null || !n.ok || n.cents == null)) { setBad(BAD); return; }
    if (fields.includes('why') && !why.trim()) { setBad('Say why, for the history.'); return; }
    if (fields.includes('policy') && !to) { setBad('Pick the policy.'); return; }
    setBad(null); void v.ask(make({ why, gross: g.ok ? g.cents ?? 0 : 0, net: n.ok ? n.cents ?? 0 : 0, policyId: to === 'hold' ? null : to || null, separate }));
  };
  return <Popup title={v.shown ? 'Check it before it saves' : title} onClose={onClose}>{v.shown ? <Confirm desk={desk} shown={v.shown} again={v.ask} working={v.working} onBack={v.back} onDone={onClose} say={say} /> : <form className={c.form} onSubmit={e => { e.preventDefault(); next(); }}>
    <p className={`${c.hint} ${c.wide}`}>{ask}</p>
    {fields.includes('amounts') && <><Field label="Gross on this row">{id => <input id={id} data-first value={gross} onChange={e => { setGross(e.target.value); setSeparate(false); }} />}</Field><Field label="Net on this row">{id => <input id={id} value={net} onChange={e => { setNet(e.target.value); setSeparate(false); }} />}</Field></>}
    {fields.includes('policy') && <Field label="Policy" wide>{id => <select id={id} data-first value={to} onChange={e => setTo(e.target.value)}><option value="">Pick one policy</option>{policies(p).map(x => <option key={x.id} value={x.id}>{policyText(p, x.id)}</option>)}<option value="hold">Hold it, not sure yet</option></select>}</Field>}
    {fields.includes('why') && <Field label="Why" wide>{id => <input id={id} maxLength={200} value={why} onChange={e => setWhy(e.target.value)} placeholder="For example: typed the wrong month" />}</Field>}
    <Problem text={bad ?? v.error} /><Separate v={v} on={separate} set={setSeparate} />
    <div className={c.acts}><button type="button" className="btn" onClick={onClose}>Cancel</button><button className="btn primary" disabled={v.working}>Preview</button></div></form>}</Popup>;
}

// ---------- Tracking ----------

/** A short form that saves straight away. ICM numbers never use this one. `draft` ties it to the version it was opened on. */
export function Quick({ desk, title, note, button, make, onClose, say, children, wrong, draft, extra }: { desk: PilotDesk; title: string; note?: ReactNode; button: string; make: () => Command | string; onClose: () => void; say: Say; children: ReactNode; wrong?: (e: string) => ReactNode; draft?: Draft; extra?: (send: (x: Command) => Promise<void>, busy: boolean) => ReactNode }) {
  const [error, setError] = useState<string | null>(null), [stuck, setStuck] = useState(false);
  const lost = useLost(desk, (says, sent) => {
    const x = make();
    if (typeof x !== 'string' && mark(x) !== sent && !draft) { setStuck(true); setError(`Your first try did save: ${says}. Close this and change it from there, so it is not added twice.`); return; }
    if (typeof x !== 'string' && mark(x) !== sent) { setError(`Your first try did save: ${says}. What is typed here is newer.`); return; }
    say(says); onClose();
  });
  const send = async (x: Command) => { const r = await desk.save(x, draft); if (r.ok) { say(r.says); onClose(); } else if (!r.gone) { lost(r, x); setError(r.error); } };
  const go = async () => { const x = make(); if (typeof x === 'string') setError(x); else await send(x); }, held = desk.busy || stuck || !!draft?.clash;
  return <Popup title={title} onClose={onClose}><form className={c.form} onSubmit={e => { e.preventDefault(); if (!held) void go(); }}>{note && <p className={`${c.hint} ${c.wide}`}>{note}</p>}{children}{extra?.(send, held)}<Clash d={draft} />{!draft?.clash && <Problem text={error} />}{error && wrong?.(error)}
    <div className={c.acts}><button type="button" className="btn" onClick={onClose}>Cancel</button><button className="btn primary" disabled={held}>{desk.busy ? 'Saving\u2026' : button}</button></div></form></Popup>;
}
export const seeDay = (v: string) => dayText(v), itemSlice = (id: string) => (l: { doc: { items: Record<string, Item> } }) => l.doc.items[id];
const STATE = { open: 'It needs you', waiting: 'It is waiting for an answer', done: 'It is closed' };
/** What the saved item says now, for the forms that only add to it. */
export const itemNow = (id: string) => (l: { doc: { items: Record<string, Item> } }) => { const i = l.doc.items[id]; return `${STATE[i.state]}. ${KINDS[i.kind].label}${i.ref ? ` ${i.ref}` : ''}: ${i.text}.${i.due ? ` Complete by ${dayText(i.due)}.` : ''}`; };
export interface P { desk: PilotDesk; onClose: () => void; say: Say }

export const OWED = 'Type the amount due as dollars, like 212.40.';
export const NeedPick = ({ id, value, onChange, none, first }: { id: string; value: string; onChange: (v: string) => void; none: string; first?: boolean }) => <select id={id} data-first={first || undefined} value={value} onChange={e => onChange(e.target.value)}><option value="">{none}</option>{(Object.keys(NEEDS) as Need[]).map(k => <option key={k} value={k}>{NEEDS[k].label}</option>)}</select>;

export function AddItem({ desk, onClose, say, insuredId, kind: k0 }: P & { insuredId?: string; kind?: Kind }) {
  const p = desk.pilot!, [f, setF] = useState({ kind: k0 ?? 'note', insuredId: insuredId ?? '', policyId: '', who: '', ref: '', text: '', opened: p.today, due: '', need: '', owed: '' });
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value, ...(k === 'insuredId' ? { policyId: '' } : {}) }), mine = policies(p).filter(x => x.insuredId === f.insuredId && f.insuredId);
  return <Quick desk={desk} title="Track something" button="Add to the queue" onClose={onClose} say={say} note="It joins the Production queue. Home and Today link to that same queue. No task is added to Today."
    make={() => { const owed = amount(f.owed), mod = f.kind === 'mod' && f.need; return !f.text.trim() ? 'Say what they asked for.' : mod && (!owed.ok || (owed.cents ?? 0) < 0) ? OWED : ({ do: 'item', kind: f.kind as Kind, insuredId: f.insuredId || null, policyId: f.policyId || null, who: f.who, ref: f.ref, text: f.text, opened: f.opened || null, due: f.due || null, ...(mod && owed.ok ? { mod: { need: f.need as Need, amount: owed.cents } } : {}) }); }}>
    <Field label="What is it?">{id => <select id={id} data-first value={f.kind} onChange={set('kind')}>{(Object.keys(KINDS) as Kind[]).map(k => <option key={k} value={k}>{KINDS[k].label}</option>)}</select>}</Field>
    <Field label={f.kind === 'mod' ? 'MOD number' : 'Reference (if any)'}>{id => <input id={id} maxLength={60} value={f.ref} onChange={set('ref')} />}</Field>
    <Field label="Who is it for?" wide>{id => <PersonPick id={id} pilot={p} value={f.insuredId} onChange={v => set('insuredId')({ target: { value: v } })} none="Not sure yet, hold it" />}</Field>
    {!f.insuredId && <Field label="Name or policy on it" wide hint="So you can match it later">{id => <input id={id} maxLength={80} value={f.who} onChange={set('who')} />}</Field>}
    {mine.length > 0 && <Field label="Policy" wide>{id => <select id={id} value={f.policyId} onChange={set('policyId')}><option value="">Not tied to one policy</option>{mine.map(x => <option key={x.id} value={x.id}>{x.number}</option>)}</select>}</Field>}
    <Field label="What do they want?" wide>{id => <textarea id={id} rows={2} maxLength={400} value={f.text} onChange={set('text')} />}</Field>
    {f.kind === 'mod' && <><Field label="What does the MOD ask for?" hint="Leave it for later if you haven’t opened it">{id => <NeedPick id={id} value={f.need} onChange={v => set('need')({ target: { value: v } })} none="Later" />}</Field>
      <Field label="Amount due on the MOD" hint="Leave empty if it doesn’t show one">{id => <input id={id} inputMode="decimal" autoComplete="off" disabled={!f.need} value={f.owed} onChange={set('owed')} />}</Field></>}
    <Field label="Opened">{id => <input id={id} type="date" max={p.today} value={f.opened} onChange={set('opened')} />}</Field>
    <Field label="Complete by" hint="Leave empty if there is no date">{id => <input id={id} type="date" value={f.due} onChange={set('due')} />}</Field>
  </Quick>;
}
export function EditItem({ desk, onClose, say, item }: P & { item: Item }) {
  const p = desk.pilot!, read = (i: Item) => ({ text: i.text, ref: i.ref, due: i.due ?? '', insuredId: i.insuredId ?? '' }), name = (id: string) => p.people.get(id)?.name ?? p.doc.labels[id]?.name ?? 'someone else';
  const [f, setF, draft] = useDraft(desk, { slice: itemSlice(item.id), now: l => read(l.doc.items[item.id]), about: itemNow(item.id), labels: { text: 'What they want', ref: item.kind === 'mod' ? 'MOD number' : 'Reference', due: 'Complete by', insuredId: 'The person' }, show: (k, v) => (k === 'due' ? seeDay(v) : k === 'insuredId' ? name(v) : v) }, read(item));
  return <Quick desk={desk} draft={draft} title={`Edit ${KINDS[item.kind].label}`} button="Save" onClose={onClose} say={say} make={() => ({ do: 'itemEdit', id: item.id, text: f.text, ref: f.ref, due: f.due || null, insuredId: f.insuredId || null })}>
    {!item.policyId && <Field label="Who is it for?" wide>{id => <PersonPick id={id} pilot={p} value={f.insuredId} onChange={v => setF({ ...f, insuredId: v })} none="Pick the person" />}</Field>}
    <Field label={item.kind === 'mod' ? 'MOD number' : 'Reference'}>{id => <input id={id} maxLength={60} value={f.ref} onChange={e => setF({ ...f, ref: e.target.value })} />}</Field>
    <Field label="Complete by">{id => <input id={id} type="date" value={f.due} onChange={e => setF({ ...f, due: e.target.value })} />}</Field>
    <Field label="What do they want?" wide>{id => <textarea id={id} rows={2} maxLength={400} value={f.text} onChange={e => setF({ ...f, text: e.target.value })} />}</Field></Quick>;
}
export function ReplyItem({ desk, onClose, say, item }: P & { item: Item }) {
  const p = desk.pilot!, [{ day, did, check }, setF, draft] = useDraft(desk, { slice: itemSlice(item.id), about: itemNow(item.id) }, { day: p.today, did: '', check: dayPlus(p.today, 2) }), f = { day, did, check };
  return <Quick desk={desk} draft={draft} title="My part is done" button="Move to Waiting" onClose={onClose} say={say} note={'It moves to Waiting and stays there until you record the answer. The deadline stays on it.'}
    make={() => did.trim() ? { do: 'itemReply', id: item.id, day, what: did, check: check || null } : 'Say what you did.'}>
    <Field label="What did you do?" wide>{id => <textarea id={id} data-first rows={2} maxLength={400} value={did} onChange={e => setF({ ...f, did: e.target.value })} placeholder="For example: answered in the AWS note, form emailed" />}</Field>
    <Field label="When">{id => <input id={id} type="date" max={p.today} value={day} onChange={e => setF({ ...f, day: e.target.value })} />}</Field>
    <Field label="Check back on">{id => <input id={id} type="date" value={check} onChange={e => setF({ ...f, check: e.target.value })} />}</Field></Quick>;
}
export function CloseItem({ desk, onClose, say, item }: P & { item: Item }) {
  const p = desk.pilot!, carrier = KINDS[item.kind].carrier, [sure, setSure] = useState(false), [f, setF, draft] = useDraft(desk, { slice: itemSlice(item.id), about: itemNow(item.id) }, { day: p.today, proof: '' }), { day, proof } = f;
  return <Quick desk={desk} draft={draft} title={carrier ? 'The carrier answered' : 'Close this follow-up'} button="Close it" onClose={onClose} say={say} note={carrier ? 'Only close it on a clear answer for this one item. Dropping off a list, a reply you sent, or ICM posting is not an answer. Other items on the policy stay open.' : undefined}
    make={() => !proof.trim() ? 'Say what shows it is closed.' : carrier && !sure ? 'Tick the box once the carrier confirmed it.' : { do: 'itemDone', id: item.id, day, proof, carrier: sure }}>
    <Field label={carrier ? 'What did they say, and where?' : 'What happened?'} wide>{id => <textarea id={id} data-first rows={2} maxLength={400} value={proof} onChange={e => setF({ ...f, proof: e.target.value })} placeholder={carrier ? 'For example: note says good to go' : ''} />}</Field>
    <Field label="Date">{id => <input id={id} type="date" max={p.today} value={day} onChange={e => setF({ ...f, day: e.target.value })} />}</Field>
    {carrier && <label className={`${c.tick} ${c.wide}`}><input type="checkbox" checked={sure} onChange={e => setSure(e.target.checked)} /> The carrier confirmed this one is resolved</label>}</Quick>;
}
export function ReopenItem({ desk, onClose, say, item }: P & { item: Item }) {
  const p = desk.pilot!, [f, setF, draft] = useDraft(desk, { slice: itemSlice(item.id), about: itemNow(item.id) }, { why: '', due: item.due ?? '' }), { why, due } = f;
  return <Quick desk={desk} draft={draft} title="It needs more from me" button="Back to the queue" onClose={onClose} say={say} make={() => why.trim() ? { do: 'itemOpen', id: item.id, day: p.today, why, due: due || null } : 'Say what they want now.'}>
    <Field label="What do they want now?" wide>{id => <textarea id={id} data-first rows={2} maxLength={400} value={why} onChange={e => setF({ ...f, why: e.target.value })} />}</Field>
    <Field label="Complete by">{id => <input id={id} type="date" value={due} onChange={e => setF({ ...f, due: e.target.value })} />}</Field></Quick>;
}
export function AddPolicy({ desk, onClose, say, insuredId }: P & { insuredId: string | null }) {
  const p = desk.pilot!, [f, setF] = useState({ number: '', app: '', writer: '', insuredId: insuredId ?? '' }), [zeros, setZeros] = useState(false), set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  return <Quick desk={desk} title="Add a policy" button="Save policy" onClose={onClose} say={say} note="From Impact, AWS, View Application. Type the policy number exactly, with any leading zeros."
    make={() => f.number.trim() ? { do: 'policy', number: f.number, app: f.app, writer: f.writer, insuredId: f.insuredId || null, zeros } : 'Type the policy number.'}
    wrong={e => e.includes('leading zeros') ? <label className={`${c.tick} ${c.wide}`}><input type="checkbox" checked={zeros} onChange={x => setZeros(x.target.checked)} /> It is a different policy</label> : null}>
    <Field label="Policy number (Pol#)">{id => <input id={id} data-first autoComplete="off" maxLength={40} value={f.number} onChange={set('number')} />}</Field>
    <Field label="Application number (optional)">{id => <input id={id} autoComplete="off" maxLength={40} value={f.app} onChange={set('app')} />}</Field>
    <Field label="Who is it for?" wide hint="On a couple, pick the person this policy insures.">{id => <PersonPick id={id} pilot={p} value={f.insuredId} onChange={v => setF({ ...f, insuredId: v })} none="Not sure yet, hold it" />}</Field></Quick>;
}
export function LinkPolicy({ desk, onClose, say, id: pid }: P & { id: string }) {
  const p = desk.pilot!, x = p.doc.policies[pid], whose = (v: string) => p.people.get(v)?.name ?? p.doc.labels[v]?.name ?? 'someone else';
  const [{ to }, setF, draft] = useDraft(desk, { slice: l => l.doc.policies[pid], now: l => ({ to: l.doc.policies[pid].insuredId ?? '' }), labels: { to: 'The person' }, show: (_, v) => whose(v) }, { to: x?.insuredId ?? '' });
  return <Quick desk={desk} draft={draft} title={`Who is policy ${x?.number} for?`} button="Confirm the match" onClose={onClose} say={say} note="Check the insured, the writer and the application in AWS. A matching name or amount alone is not proof." make={() => (to || x?.insuredId ? { do: 'policyLink', id: pid, insuredId: to || null } : 'Pick the person.')}>
    <Field label="Person" wide>{id => <PersonPick id={id} pilot={p} value={to} onChange={v => setF({ to: v })} none="Hold it, not sure yet" />}</Field></Quick>;
}
/** A date and a short note for one of George's own marks or one step. */
export function DateNote({ desk, onClose, say, title, note, read, make }: P & { title: string; note: string; /** The saved date, from whichever version is on screen. */ read: (d: Doc) => { day: string; note: string } | null | undefined; make: (day: string | null, note: string) => Command }) {
  const p = desk.pilot!, had = read(p.doc), of = (x: ReturnType<typeof read>) => ({ day: x?.day ?? '', txt: x?.note ?? '' });
  const [f, setF, draft] = useDraft(desk, { slice: l => read(l.doc) ?? 'none', now: l => of(read(l.doc)), labels: { day: 'The date', txt: 'The note' }, show: (k, v) => (k === 'day' ? seeDay(v) : v) }, of(had));
  return <Quick desk={desk} draft={draft} title={title} button="Save" onClose={onClose} say={say} note={note} make={() => (f.day ? make(f.day, f.txt) : 'Pick the date it shows. Leave it off if you don\u2019t have one.')}
    extra={(send, busy) => had && <button type="button" className={`linkish ${c.wide}`} onClick={() => void send(make(null, ''))} disabled={busy}>Take it off</button>}>
    <Field label="Date">{id => <input id={id} type="date" data-first max={p.today} value={f.day} onChange={e => setF({ ...f, day: e.target.value })} />}</Field>
    <Field label="Where you saw it (optional)">{id => <input id={id} maxLength={200} value={f.txt} onChange={e => setF({ ...f, txt: e.target.value })} />}</Field></Quick>;
}
