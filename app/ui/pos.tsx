'use client';
// POS (George, 2026-12-21): existing policyholders handed over as Impact policy pages. A Today-style list where each
// row opens to show the policy the way Impact lays it out, with Call on every row and a switch to dial them in Today.
// Policies come in through Import: paste the policy text (one or many), preview, then save.
import { Fragment, useMemo, useState } from 'react';
import type { useDialer } from '../../src/app-store/useDialer';
import type { Contact } from '../../src/rules/types';
import { tagKind, tagShort } from '../../src/rules/tags';
import { fmtPhone } from '../../src/contacts/phones';
import { notesNewestFirst } from '../../src/rules/notes';
import { md, mdTime } from '../../src/rules/time';
import { GRID_LEFT, GRID_RIGHT, isPos, parsePolicies, planPosImport, posImportChanges, policyLine, totalCoverage, type PosImportLine, type PosPolicy } from '../../src/pos/policy';
import { Dialog, TZ, NoteText } from './shared';

type D = ReturnType<typeof useDialer>;
type Tab = 'all' | 'fresh' | 'called' | 'booked' | 'nonum';
const TABS: [Tab, string][] = [['all', 'All'], ['fresh', 'Not called yet'], ['called', 'Called'], ['booked', 'Callbacks & booked'], ['nonum', 'No number']];

let idSeq = 0;
const newId = () => `pos-${Date.now().toString(36)}-${(idSeq++).toString(36)}`;
const phone = (s: string) => (s ? fmtPhone(s) ?? s : '');
const money = (n: number) => `$${n.toLocaleString('en-US', { maximumFractionDigits: 0 })}`;
const hasNum = (c: Contact) => !!(c.phone || c.backup);
const open = (c: Contact) => ['callback', 'scheduled', 'noshow'].includes(tagKind(c.tag));
function inTab(c: Contact, t: Tab) {
  if (t === 'fresh') return hasNum(c) && !c.dials;
  if (t === 'called') return c.dials > 0;
  if (t === 'booked') return open(c);
  if (t === 'nonum') return !hasNum(c);
  return true;
}
/** Today-style order: due callbacks first, then never called, then fewest dials, longest since the last dial. */
function rank(c: Contact, now: number) {
  const k = tagKind(c.tag);
  if ((k === 'callback' || k === 'scheduled') && c.callAt != null && c.callAt <= now + 30 * 60_000) return 0;
  if (!hasNum(c)) return 5;
  if (['sold', 'dnc', 'notInterested', 'bad'].includes(k)) return 4;
  if (open(c)) return 3;
  return c.dials ? 2 : 1;
}

export function PosPage({ d, onCall, onDialDeck, canImport }: { d: D; onCall: (id: string) => void; onDialDeck: () => void; canImport: boolean }) {
  const [tab, setTab] = useState<Tab>('all');
  const [q, setQ] = useState('');
  const [openId, setOpenId] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const all = useMemo(() => d.contacts.filter(isPos), [d.contacts]);
  const counts = useMemo(() => Object.fromEntries(TABS.map(([t]) => [t, all.filter(c => inTab(c, t)).length])) as Record<Tab, number>, [all]);
  const rows = useMemo(() => {
    const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const digits = q.replace(/\D/g, '');
    return all.filter(c => inTab(c, tab)).filter(c => {
      if (!words.length) return true;
      const pols = c.pos?.policies ?? [];
      const hay = `${c.first} ${c.last} ${c.city} ${c.state} ${c.email ?? ''} ${pols.map(p => `${p.policyNumber} ${p.plans.map(x => x.plan).join(' ')} ${p.beneficiary}`).join(' ')}`.toLowerCase();
      return words.every(w => hay.includes(w)) || (digits.length >= 4 && `${c.phone} ${c.backup}`.includes(digits));
    }).sort((a, b) => rank(a, d.now) - rank(b, d.now) || (a.callAt ?? Infinity) - (b.callAt ?? Infinity) || a.dials - b.dials
      || (a.lastDialed ?? 0) - (b.lastDialed ?? 0) || a.seq - b.seq);
  }, [all, tab, q, d.now]);
  const calledToday = all.filter(c => c.lastDialed != null && c.lastDialed >= new Date(d.now).setHours(0, 0, 0, 0)).length;
  const cover = all.reduce((s, c) => s + totalCoverage(c.pos), 0);

  return (
    <>
      <section className="hero">
        <div className="title">
          <div className="eyebrow">Existing policyholders from Impact</div>
          <h1>POS</h1>
          <div className="passbar"><span>Open a row to see the policy. Call from the row, or dial the whole list in Today.</span></div>
        </div>
        <div className="strip s4">
          {([['Policyholders', all.length, 'blue'], ['Not called yet', counts.fresh, 'green'], ['Called today', calledToday, ''],
            ['Coverage on file', cover ? money(cover) : '—', 'amber']] as [string, number | string, string][])
            .map(([l, v, tone]) => <div className="cell" key={l}><span>{l}</span><b className={tone}>{typeof v === 'number' ? v.toLocaleString('en-US') : v}</b></div>)}
        </div>
      </section>

      <main className="work single">
        <section className="panel queue">
          <div className="toolbar">
            <div className="tabs" role="tablist">
              {TABS.map(([t, label]) => <button key={t} role="tab" aria-selected={tab === t} className={tab === t ? 'on' : ''} onClick={() => setTab(t)}>{label} <span>{counts[t]}</span></button>)}
            </div>
            <div className="tbtns">
              <input className="libq" type="search" placeholder="Search name, policy #, phone, city" value={q} onChange={e => setQ(e.target.value)} aria-label="Search POS" />
              {canImport && <button className="btn" onClick={() => setImporting(true)}>Import policies</button>}
              <button className="btn primary" disabled={!all.some(hasNum)} onClick={onDialDeck} title="Today switches to your POS list, with auto-dial and the usual result keys">Dial POS in Today</button>
            </div>
          </div>
          {!all.length ? <div className="empty posempty">
            <b>No POS policyholders yet.</b>
            <p>{canImport ? 'Press Import policies and paste the policy text from Impact. Paste one policy or many at once; you see every one before anything saves.' : 'Your POS policyholders show here once they are imported.'}</p>
          </div> : <div className="tscroll tall">
            <table className="qt pos">
              <thead><tr><th /><th>Policyholder</th><th>Phone</th><th>Location</th><th>Policy</th><th>Paid to</th><th className="num">Dials</th><th>Last called</th><th>Result</th><th /></tr></thead>
              <tbody>
                {rows.map(c => {
                  const pols = c.pos?.policies ?? [], p = pols[0], isOpen = openId === c.id;
                  return <Fragment key={c.id}>
                    <tr className={isOpen ? 'cur' : ''} onClick={() => setOpenId(isOpen ? null : c.id)} aria-expanded={isOpen}>
                      <td className="posarrow">{isOpen ? '▾' : '▸'}</td>
                      <td className="strong">{c.first} {c.last}{p?.age && <small className="muted"> · {p.age}</small>}{pols.length > 1 && <span className="pill">{pols.length} policies</span>}</td>
                      <td className="tnum">{phone(c.phone) || <span className="muted">No number</span>}{p?.dnc.length ? <span className="posdnc" title={`${p.dnc.map(k => (k === 'home' ? 'Home' : 'Mobile')).join(' and ')} marked DO NOT CALL on the policy`}>DNC</span> : null}</td>
                      <td>{[c.city, c.state].filter(Boolean).join(', ')}</td>
                      <td title={pols.map(policyLine).join('\n')}>{p ? policyLine(p) : ''}</td>
                      <td className="tnum">{p?.fields.Paidto ?? ''}</td>
                      <td className="num">{c.dials}</td>
                      <td className="tnum">{c.lastDialed ? mdTime(c.lastDialed, TZ) : <span className="muted">Never</span>}</td>
                      <td>{c.tag ? <span className="pill">{tagShort(c.tag)}{c.callAt && open(c) ? ` · ${md(c.callAt, TZ)}` : ''}</span> : ''}</td>
                      <td onClick={e => e.stopPropagation()}><button className="btn sm callgo" disabled={!hasNum(c)} onClick={() => onCall(c.id)}>Call</button></td>
                    </tr>
                    {isOpen && <tr className="posopen"><td colSpan={10}>
                      {pols.map(pp => <PolicyCard key={pp.policyNumber} p={pp} />)}
                      <PosNotes c={c} d={d} />
                    </td></tr>}
                  </Fragment>;
                })}
                {!rows.length && <tr><td colSpan={10} className="muted">Nobody here{q ? ' for that search' : ''}.</td></tr>}
              </tbody>
            </table>
          </div>}
        </section>
      </main>
      {importing && <PosImport d={d} onClose={() => setImporting(false)} />}
    </>
  );
}

const fmt2 = (n: number) => n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
/** The policy laid out like Impact's page: banner, insured block, billing grid, plan table, comments and alerts. */
export function PolicyCard({ p }: { p: PosPolicy }) {
  const ph = (num: string, which: 'home' | 'mobile') => (p.dnc.includes(which) ? <b className="posdnctext">DO NOT CALL</b> : num ? phone(num) : '');
  const grid = (keys: readonly string[]) => keys.map(k => <Fragment key={k}><dt>{k}</dt><dd className={k === 'Stage' && /active/i.test(p.fields[k] ?? '') ? 'posactive' : ''}>{p.fields[k] ?? ''}</dd></Fragment>);
  return <div className="poscard">
    <div className="posban"><b>{p.name} &nbsp;{p.age} &nbsp;{p.gender}</b><span><small>Owner(s):</small> {p.owners || p.owner}</span><small className="posnum">Policy {p.policyNumber}</small></div>
    <div className="posins">
      <div>
        <b>Insured</b>
        <div>{p.last.toUpperCase()} {p.first.toUpperCase()}</div>
        <div>{p.address}</div>
        <dl className="poskv">
          <dt>Dob</dt><dd>{p.dob}</dd><dt>Home</dt><dd>{ph(p.home, 'home')}</dd>
          <dt>Age</dt><dd>{p.age}</dd><dt>Mobile</dt><dd>{ph(p.mobile, 'mobile')}</dd>
          <dt>Gender</dt><dd>{p.gender}</dd><dt>Email</dt><dd>{p.email}</dd>
        </dl>
      </div>
      <dl className="poskv one">
        <dt>Payer</dt><dd>{p.payer}</dd><dt>Owner</dt><dd>{p.owner}</dd><dt>Beneficiary</dt><dd>{p.beneficiary}</dd>
        <dt>Spouse Dob</dt><dd>{p.spouseDob}</dd><dt>Spouse Gender</dt><dd>{p.spouseGender}</dd><dt>Spouse Name</dt><dd>{p.spouseName}</dd><dt>Language</dt><dd>{p.language}</dd>
      </dl>
    </div>
    <div className="posbody">
      <dl className="posgrid">{grid(GRID_LEFT)}</dl>
      <dl className="posgrid">{grid(GRID_RIGHT)}</dl>
      {p.plans.length > 0 && <table className="posplans"><thead><tr><th>Plan</th><th>Coverage</th><th>AnnPrem</th><th>Cease</th><th>Age</th></tr></thead>
        <tbody>{p.plans.map((x, i) => <tr key={i}><td>{x.plan}</td><td>{fmt2(x.coverage)}</td><td>{fmt2(x.annPrem)}</td><td>{x.cease}</td><td>{x.age}</td></tr>)}</tbody></table>}
    </div>
    <div className="posfoot">
      <div><span className="muted">Comments:</span> {p.comments}</div>
      <div><span className="muted">Requirements:</span> {p.requirements}</div>
      {p.alerts.map((a, i) => <div key={i} className="posalert">{a}</div>)}
    </div>
  </div>;
}

function PosNotes({ c, d }: { c: Contact; d: D }) {
  const [text, setText] = useState('');
  const notes = notesNewestFirst(c.notes).slice(0, 8);
  return <div className="posnotes">
    <div className="row2"><b>Notes</b><span className="muted">{c.dials} dial{c.dials === 1 ? '' : 's'}{c.email ? ` · ${c.email}` : ''}</span></div>
    <ul>{notes.map((n, i) => <li key={i}><NoteText text={n} /></li>)}</ul>
    <form onSubmit={e => { e.preventDefault(); if (text.trim()) { d.note(c.id, text.trim()); setText(''); } }}>
      <input value={text} onChange={e => setText(e.target.value)} placeholder="Add a note" aria-label={`Note for ${c.first} ${c.last}`} />
      <button className="btn sm" disabled={!text.trim()}>Save note</button>
    </form>
  </div>;
}

/** Paste policy text (one or many) or pick .txt files, see what each policy will do, then save them all as one step. */
function PosImport({ d, onClose }: { d: D; onClose: () => void }) {
  const [text, setText] = useState('');
  const [plan, setPlan] = useState<PosImportLine[] | null>(null);
  const read = () => setPlan(planPosImport(parsePolicies(text, Date.now()), d.contacts, { now: Date.now(), nextId: newId }));
  const pick = async (files: FileList | null) => {
    if (!files?.length) return;
    const parts: string[] = [];
    for (const f of [...files]) parts.push(await f.text());
    setText(t => [t, ...parts].filter(Boolean).join('\n\n')); setPlan(null);
  };
  const good = plan?.filter(l => l.action !== 'skip') ?? [];
  const save = () => {
    if (!plan) return;
    const { added, changed } = posImportChanges(plan);
    const events = added.length ? [{ at: Date.now(), contactId: '', list: 'POS', first: '', last: '', phone: '', kind: 'Import' as const, count: added.length, tag: '', dials: 0 }] : [];
    d.batch('POS import', { added, changed, events }, `POS: added ${added.length} policyholder${added.length === 1 ? '' : 's'}${changed.length ? `, updated ${changed.length}` : ''}${plan.length - good.length ? `, skipped ${plan.length - good.length}` : ''}.`);
    onClose();
  };
  return <Dialog title="Import POS policies" onClose={onClose} wide="x">
    {!plan ? <>
      <p className="hint">Paste the policy text from Impact. One policy or many in a row is fine. Phone numbers come from Home and Mobile; a number marked DO NOT CALL is left off. Nothing saves until you check the list on the next step.</p>
      <textarea className="posta" value={text} onChange={e => setText(e.target.value)} placeholder="Paste policy text here" aria-label="Policy text" autoFocus />
      <div className="row2 dlfoot">
        <label className="btn">Add .txt files<input type="file" accept=".txt,text/plain" multiple hidden onChange={e => { void pick(e.target.files); e.target.value = ''; }} /></label>
        <span><button className="btn" onClick={onClose}>Cancel</button> <button className="btn primary" disabled={!text.trim()} onClick={read}>Read policies</button></span>
      </div>
    </> : <>
      <p className="hint">{plan.length ? `Found ${plan.length} polic${plan.length === 1 ? 'y' : 'ies'}. ${good.length} will save.` : 'No policies found in that text. Check that it includes the PolicyNumber line.'}</p>
      <div className="tscroll" style={{ maxHeight: 420 }}>
        <table className="rt">
          <thead><tr><th>Policyholder</th><th>Policy</th><th>Phone</th><th>Backup</th><th>What happens</th></tr></thead>
          <tbody>{plan.map((l, i) => {
            const p = l.contact?.pos?.policies.find(x => x.policyNumber === l.policyNumber);
            return <tr key={i} className={l.action === 'skip' ? 'muted' : ''}>
              <td><b>{l.name}</b>{p?.age && <small className="muted"> · {p.age}</small>}</td>
              <td>{l.policyNumber}{p && <small className="muted"> · {policyLine(p)}</small>}</td>
              <td>{l.action === 'new' ? phone(l.contact?.phone ?? '') : ''}</td>
              <td>{l.action === 'new' ? phone(l.contact?.backup ?? '') : ''}</td>
              <td>{l.result}</td>
            </tr>;
          })}</tbody>
        </table>
      </div>
      <div className="row2 dlfoot"><button className="btn" onClick={() => setPlan(null)}>Back</button>
        <span><button className="btn" onClick={onClose}>Cancel</button> <button className="btn primary" disabled={!good.length} onClick={save}>Save {good.length}</button></span></div>
    </>}
  </Dialog>;
}

/** On the Today call panel for a POS contact: the policy in one line, and the full page a click away. */
export function PosOnLine({ c }: { c: Contact }) {
  const [show, setShow] = useState(false);
  const pols = c.pos?.policies ?? [];
  if (!pols.length) return null;
  const p = pols[0];
  return <div className="posline">
    <div className="row2"><span className="eyebrow">POS policy{pols.length > 1 ? ` · ${pols.length} policies` : ''}</span>
      <button className="btn sm" onClick={() => setShow(s => !s)} aria-expanded={show}>{show ? 'Hide policy' : 'Show policy'}</button></div>
    {pols.map(x => <div key={x.policyNumber} className="sub"><b>{x.policyNumber}</b> · {policyLine(x)}{x.fields.Paidto ? ` · paid to ${x.fields.Paidto}` : ''}</div>)}
    <div className="sub muted">{[p.beneficiary && `Beneficiary ${p.beneficiary}`, p.dob && `DOB ${p.dob}`, p.dnc.length ? `${p.dnc.map(k => (k === 'home' ? 'Home' : 'Mobile')).join(' and ')}: DO NOT CALL` : ''].filter(Boolean).join(' · ')}</div>
    {show && pols.map(x => <PolicyCard key={x.policyNumber} p={x} />)}
  </div>;
}
