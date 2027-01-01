'use client';
// Contacts, the new layouts George is trying out (2026-12-10): smart views, a record panel like the dialer's
// On the line card (details behind Edit), a board by stage and Lost deals (presented, no sale, follow-ups over).
import { smartSearch, contactFields } from '../../src/search/smart';
import { Fragment, useMemo, useState, type ReactNode } from 'react';
import type { useDialer } from '../../src/app-store/useDialer';
import type { Contact } from '../../src/rules/types';
import { saidNotInterested, tagKind } from '../../src/rules/tags';
/** Hung up (the old combined tag): stays on the agent's list to retry (George, 2026-12-21). */
const hungUp = (c: Contact) => tagKind(c.tag) === 'notInterested' && !saidNotInterested(c.tag);
import { md } from '../../src/rules/time';
import { isHistoryNote, splitByNumber } from '../../src/rules/notes';
import { buildBrief, briefKind, type BriefKind } from '../../src/brief/brief';
import { useAiBrief } from '../../src/live/useAiBrief';
import { goodNow, type BestTime } from '../../src/contacts/dialList';
import { needsGroup } from '../../src/contacts/needs';
import { isHeld } from '../../src/rules/hold';
import { factsByTopic, lastCallNotes } from '../../src/brief/profile';
import { HardcardPhotos } from './hcPhotos';
import { BadNote, DncNote, HoldNote } from './contactActions';
import { optedOut } from '../../src/optout/optOut';
import { badToFind } from '../../src/contacts/badNumbers';
import { TZ, ZONE_NAME, NoteText, SpouseLine, localTime } from './shared';
import { PeoplePanel } from './pos';

type D = ReturnType<typeof useDialer>;
export type Layout = 'current' | 'refined' | 'record';
export type View = 'active' | 'fresh' | 'working' | 'missed' | 'past' | 'now' | 'good' | 'all' | 'callback' | 'follow' | 'appt' | 'lost' | 'needs' | 'hard' | 'sold' | 'notint' | 'held' | 'dnc' | 'bad';
const DAY = 86_400_000;
/** How long a lost deal rests before it comes back (George to confirm; 90 days in the mockup). */
export const LOST_WAKE_DAYS = 90;

export interface Lost { at: number; objections: string[]; reason: string; wake: number }

/** Presented, no sale, and the follow-up calls are over (or no follow-up for 30 days): a lost deal. */
export function lostDeals(d: D): Map<string, Lost> {
  const out = new Map<string, Lost>();
  const last = new Map<string, D['noSales'][number]>();
  for (const n of d.noSales) if (!n.again) { const p = last.get(n.contactId); if (!p || n.at > p.at) last.set(n.contactId, n); }
  const now = d.now;
  const bought = new Set(d.sales.map(x => x.contactId));
  for (const c of d.contacts) {
    // George, 2026-12-10: anyone presented with no sale who never bought and isn't booked again, whatever the status now
    const k = tagKind(c.tag), n = last.get(c.id);
    if (bought.has(c.id) || k === 'sold' || k === 'callback' || k === 'noshow' || k === 'calledInto' || k === 'scheduled' || k === 'dnc' || k === 'given') continue;
    if (!n && k !== 'presented') continue;
    const at = n?.at ?? c.lastDialed ?? now;
    if (k === 'presented') {   // still in its follow-up calls: that's Follow-ups, not lost yet
      const over = (c.followUpTries ?? 0) >= d.cfg.followUpTries || now - Math.max(at, c.lastDialed ?? 0) > 30 * DAY;
      if (!over) continue;
    }
    out.set(c.id, { at, objections: n?.objections ?? [], reason: n?.reason ?? '', wake: at + LOST_WAKE_DAYS * DAY });
  }
  return out;
}

export const VIEWS: [View, string][] = [['active', 'All active'], ['fresh', 'Fresh'], ['working', 'Working'], ['now', 'Call now'], ['good', 'Good time now'], ['callback', 'Callbacks'], ['follow', 'Follow-ups'], ['appt', 'Appointments'], ['missed', 'No-shows'], ['lost', 'Lost deals'],
  ['needs', 'Needs number'], ['hard', 'Hardcards'], ['sold', 'Clients'], ['past', 'Past presentations'], ['held', 'Paused'], ['all', 'All records']];

/** Shown under Review in the sidebar (George, 2027-01-01). */
export const REVIEW_VIEWS: [View, string][] = [['bad', 'Bad numbers'], ['dnc', 'Do Not Call']];
export const ALL_VIEWS = [...VIEWS, ...REVIEW_VIEWS];

/** Each view's own color on the Contacts buttons (George, 2026-12-20: option B, color-coded). */
export const VIEW_COLOR: Record<View, string> = { active: '#2c4a86', fresh: '#087869', working: '#3e689a', past: '#52627f', missed: '#ad4350', now: '#1f9d55', good: '#0d9488', callback: '#d97706', follow: '#ca8a04', appt: '#7c3aed', lost: '#db2777',
  needs: '#64748b', hard: '#0369a1', sold: '#16a34a', notint: '#9f1239', held: '#6366f1', dnc: '#b91c1c', bad: '#9a3412', all: '#2c4a86' };

export function inView(v: View, c: Contact, ctx: { onToday: Set<string>; lost: Map<string, Lost>; now: number; good?: Set<string>; clients?: Set<string>; past?: Set<string> }): boolean {
  const k = tagKind(c.tag), held = isHeld(c, ctx.now);
  switch (v) {
    case 'all': return true;
    case 'past': return !!ctx.past?.has(c.id);
    case 'fresh': return !held && k === 'none' && !c.dials && !!(c.phone || c.backup) && !ctx.lost.has(c.id);
    case 'working': return !held && (k === 'none' || hungUp(c)) && c.dials > 0 && !ctx.lost.has(c.id);
    case 'missed': return k === 'noshow' && !held;
    case 'active': return !held && !ctx.lost.has(c.id) && !saidNotInterested(c.tag) && !['sold','dnc','given'].includes(k);
    case 'now': return ctx.onToday.has(c.id) && !held && !ctx.lost.has(c.id);
    case 'good': return !!ctx.good?.has(c.id) && !ctx.lost.has(c.id);
    case 'callback': return k === 'callback' && !held;
    case 'follow': return k === 'presented' && !ctx.lost.has(c.id);
    case 'appt': return !held && (k === 'scheduled' || k === 'calledInto');
    case 'lost': return ctx.lost.has(c.id);
    case 'needs': return k === 'bad' || needsGroup(c) === 'needs' || needsGroup(c) === 'cannotFind';
    case 'hard': return c.list === 'Hardcards';
    case 'sold': return k === 'sold' || !!ctx.clients?.has(c.id);
    case 'notint': return saidNotInterested(c.tag);
    case 'held': return held;
    case 'dnc': return optedOut(c);
    case 'bad': return badToFind(c).length > 0;
  }
}

/** The next thing to do with a contact, in a few words. */
export function nextStep(c: Contact, lost: Lost | undefined, now: number): string {
  if (lost) return 'Lost deal · history';
  if (isHeld(c, now)) return 'Paused or resting';
  if (!c.phone) return c.status === 'Cannot Find' ? 'Cannot find a number' : 'Needs a number';
  const k = tagKind(c.tag);
  const at = c.callAt ? md(c.callAt, TZ) + ' ' + new Date(c.callAt).toLocaleTimeString('en-US', { timeZone: TZ, hour: 'numeric', minute: '2-digit' }) : '';
  if (k === 'callback') return at ? `Call back ${at}` : 'Call back';
  if (k === 'scheduled') return at ? `Meeting ${at}` : 'Meeting booked';
  if (k === 'noshow') return 'No-show · rebook';
  if (k === 'presented') return `Follow-up · try ${(c.followUpTries ?? 0) + 1}`;
  if (k === 'sold') return 'Client';
  if (hungUp(c)) return `Hung up · retry, dial ${c.dials + 1}`;
  if (k === 'notInterested') return 'Not interested · back to library';
  if (k === 'dnc' || k === 'bad' || k === 'given') return '—';
  return c.dials ? `Dial ${c.dials + 1}` : 'First dial';
}

const NOTE_KINDS: [string, string, RegExp | null][] = [['all', 'Timeline', null], ['calls', 'Calls', /call|dial|no answer|voicemail|follow-up|hung up|talk/i],
  ['texts', 'Texts', /text|sms/i], ['results', 'Results', /sold|sale|presented|no-show|booked|appointment|callback|not interested|lost/i]];

/** The record panel: who they are and what happened, with the edit form behind a button. */
/** Which call brief fits this contact: its Today reason first, else its tag (George, 2026-12-10: notes as rich as Today's). */
export function recordBriefKind(c: Contact, why: string | undefined, lost: boolean): BriefKind | null {
  const fromToday = why ? briefKind(why) : null;
  if (fromToday) return fromToday;
  const k = tagKind(c.tag);
  if (k === 'callback') return 'callback';
  if (k === 'noshow') return 'noshow';
  if (k === 'presented' || lost) return 'followUp';
  return null;
}

export function RecordPanel({ c, d, pill, lost, onDial, onCall, onText, onMail, onOpenPos, wide, onWide, onClose, editor, onToday, agentName = 'agent', best }: {
  agentName?: string; best?: BestTime | null; c: Contact; d: D; pill: [string, string]; lost?: Lost; onDial: (id: string) => void; onCall?: (id: string) => void; onText?: (id: string) => void;
  onMail?: (c: Contact, kind: 'sale' | 'nosale' | 'meeting' | 'intro' | 'forms' | 'arc' | 'health' | 'cv') => void; onOpenPos?: (id: string) => void; wide: boolean; onWide: () => void; onClose: () => void; editor: ReactNode; onToday: boolean }) {
  const [edit, setEdit] = useState(false);
  const [tab, setTab] = useState('all');
  const [note, setNote] = useState('');
  const [mail, setMail] = useState(false);
  const known = useMemo(() => factsByTopic(c.profile, d.now), [c.profile, d.now]);
  // the same call brief, last call and history the Today tab shows (George, 2026-12-10)
  const why = d.today.find(r => r.contact.id === c.id)?.why;
  const bk = recordBriefKind(c, why, !!lost);
  const brief = useMemo(() => bk ? buildBrief({ c, kind: bk, agent: agentName, now: d.now, tz: TZ, cfg: d.cfg,
    noSale: bk === 'followUp' ? [...d.noSales].reverse().find(n => n.contactId === c.id) : undefined }) : null, [c, bk, agentName, d.now, d.cfg, d.noSales]);
  const lastCall = lastCallNotes(c.notes);
  const sold = tagKind(c.tag) === 'sold' || d.sales.some(x => x.contactId === c.id);
  const aiKind = bk ?? (lastCall || c.profile?.length ? 'retry' : null);
  const ai = useAiBrief(c, aiKind, agentName, d.now, TZ, brief, null);
  const shown = ai.b ?? brief;
  const byNum = useMemo(() => splitByNumber(c.notes, c.phone || c.backup), [c.notes, c.phone, c.backup]);
  const research = byNum.now.filter(l => !isHistoryNote(l));
  const lines = useMemo(() => { const re = NOTE_KINDS.find(x => x[0] === tab)?.[2];
    return byNum.now.filter(l => isHistoryNote(l) && (!re || re.test(l))); }, [byNum, tab]);
  const phone = c.phone || c.backup;
  return (
    <section className="panel line rec2">
      <div className="lhead"><div className="eyebrow">{c.list} · {c.dials} dials{c.lastDialed ? ` · last ${md(c.lastDialed, TZ)}` : ''}{c.addedAt ? ` · assigned ${md(c.addedAt, TZ)}` : ''}</div>
        <span className="rtools"><button className="linkish" onClick={onWide}>{wide ? 'Side panel' : 'Expand'}</button>
          <button className="closex" aria-label="Close" onClick={onClose}>×</button></span></div>
      <h2 className="serif name">{c.first} {c.last}</h2>
      <div className="sub">{[c.job, c.company].filter(Boolean).join(', ')}</div>
      <div className="sub muted">{[c.city, c.state].filter(Boolean).join(', ')}{c.zone ? ` · ${ZONE_NAME[c.zone] ?? c.zone} · ${localTime(c.zone, d.now)} local` : ''}</div>
      <div className="rpill"><span className={`pill ${pill[1]}`}>{pill[0]}</span> <span className="muted">{nextStep(c, lost, d.now)}</span></div>
      {best && <div className="besttime"><b>Best time to call:</b> {best.label} <span className="muted">({best.why})</span>{goodNow(c, best, d.now) && <span className="pill good">Good time now</span>}</div>}
      <HoldNote d={d} c={c} />
      <DncNote c={c} now={d.now} />
      <BadNote c={c} d={d} />
      {!phone ? <div className="nonum"><b>{c.status === 'Cannot Find' ? 'Marked cannot find.' : 'No number yet.'}</b> Add one with Edit details below, or find it on the Needs number tab.</div>
        : <div className="dact">
          <button className="callbtn sm" onClick={() => (onCall ? onCall(c.id) : onDial(c.id))}>Call {phone}</button>
          <button className="btn" onClick={() => onDial(c.id)}>Open in dialer</button>
          {onText && <button className="btn" onClick={() => onText(c.id)}>Text</button>}
          {onMail && <span className="mailwrap"><button className="btn" onClick={() => setMail(m => !m)}>Email</button>
            {mail && <span className="mailmenu">{([['sale', 'Policy summary'], ['nosale', 'No-cost benefits'], ['meeting', 'Meeting overview'], ['intro', 'Meeting introduction'], ['forms', 'Questionnaires']] as const).map(([k, l]) =>
              <button key={k} onClick={() => { setMail(false); onMail(c, k); }}>{l}</button>)}</span>}</span>}
        </div>}
      {/* after a sale the paperwork is one click away (George, 2026-12-11: "i dont see the fill questionnaires in the contacts tab") */}
      {onMail && sold && <div className="dact">
        <button className="btn primary" onClick={() => onMail(c, 'forms')}>Fill questionnaires</button>
        <button className="btn" onClick={() => onMail(c, 'sale')}>Email policy summary</button></div>}
      <div className="dact">
        {onMail && !sold && <button className="btn" onClick={() => onMail(c, 'forms')}>Fill questionnaires</button>}
        {onMail && <button className="btn" onClick={() => onMail(c, 'cv')}>Cash value</button>}
        <button className="btn" disabled={onToday} onClick={() => d.pin(c.id)}>{onToday ? 'On Today' : 'Add to Today'}</button>
        <button className="btn" onClick={() => d.pin(c.id, true)}>Call next</button>
        {!isHeld(c, d.now) && <button className="btn" onClick={() => d.hold(c.id, 'pause')}>Pause</button>}
      </div>
      <SpouseLine c={c} />
      {c.list === 'POS' && <div className="posincontact">
        <div className="lhead"><b>Household</b>{onOpenPos && <button className="btn sm" onClick={() => onOpenPos(c.id)}>Open household page</button>}</div>
        <PeoplePanel c={c} d={d} />
      </div>}
      {lost && <div className="lostbox"><b>Lost deal.</b> Presented {md(lost.at, TZ)}{lost.objections.length ? ` · ${lost.objections.join(', ')}` : ''}{lost.reason ? `: ${lost.reason}` : ''}.
        Suggested review {md(lost.wake, TZ)}. <button className="linkish" onClick={() => d.pin(c.id, true)}>Add to Today</button></div>}
      {(shown || lastCall || known.length > 0) && (
        <div className={`brief b-${brief?.kind ?? 'known'}`} aria-label="Call brief">
          <div className="bhead"><span className="eyebrow">Call brief</span>
            <small>{ai.b ? 'written by Claude' : ai.busy ? 'Claude is writing…' : brief ? 'from notes and history' : ''}</small></div>
          {shown && <>
            <p><b>Who.</b> {shown.who}</p>
            <p><b>Where it stands.</b> {shown.stands}</p>
            <p className="open"><b>Open with.</b> {shown.openWith}</p>
            {shown.watch.length > 0 && <ul>{shown.watch.map(w => <li key={w}>{w}</li>)}</ul>}
          </>}
          {lastCall && <p className="blast"><b>Last call · {lastCall.day}.</b> {lastCall.text}</p>}
          {known.length > 0 && <div className="bknown">
            <div className="bkhead"><span className="eyebrow">What we know</span>
              {[...new Set(known.flatMap(g => g.items.map(f => md(f.at, TZ))))].map(day => <button key={day} className="bkday" title={`Not about ${c.first}? Remove everything learned on ${day}`}
                onClick={() => { for (const g of known) for (const f of g.items) if (md(f.at, TZ) === day) d.dropFact(c.id, g.topic, f.fact); d.say(`Removed what was learned on ${day} from ${c.first} ${c.last}.`); }}>From {day} ✕</button>)}</div>
            <dl>{known.map(g => <Fragment key={g.topic}><dt>{g.topic}</dt><dd>{g.items.map((f, i) => <span key={i} className="bkfact">{i > 0 ? ' · ' : ''}{f.fact}<button className="bkx" aria-label={`Remove: ${f.fact}`}
              title="Not right or not about this person? Remove it" onClick={() => d.dropFact(c.id, g.topic, f.fact)}>✕</button></span>)}</dd></Fragment>)}</dl>
          </div>}
        </div>
      )}
      <HardcardPhotos agent={d.agent} c={c} onText={onText && phone ? () => onText(c.id) : undefined} say={d.say} />
      <div className="row2 noteadd">
        <input value={note} placeholder="Add a note, press Enter" onChange={e => setNote(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter' && note.trim()) { d.note(c.id, note); setNote(''); } }} />
        <button className="btn" disabled={!note.trim()} onClick={() => { d.note(c.id, note); setNote(''); }}>Add</button>
      </div>
      <div className="rtabs" role="tablist">{NOTE_KINDS.map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>)}</div>
      <div className="hist tl2">
        {lines.length ? lines.slice(0, 40).map((l, i) => { const m = l.match(/^(\d{1,2}\/\d{1,2})(?: [\d:]+ ?[AP]M)?:\s*(.*)$/);
          return <div className="hl" key={i}><span>{m ? m[1] : ''}</span><p><NoteText text={m ? m[2] : l} /></p></div>; }) : <p className="hint">{byNum.old.length ? 'No calls on this number yet.' : 'Nothing here yet.'}</p>}
        {byNum.old.length > 0 && <details className="oldnum">
          <summary>Earlier notes on the old number{byNum.oldNumber ? ` ${byNum.oldNumber}` : ''} ({byNum.old.length})</summary>
          {byNum.old.map((l, i) => { const m = l.match(/^(\d{1,2}\/\d{1,2}):\s*(.*)$/);
            return <div className="hl" key={i}><span>{m ? m[1] : ''}</span><p><NoteText text={m ? m[2] : l} /></p></div>; })}
        </details>}
        {research.length > 0 && <p className="research">Research · {research.join(' ')}</p>}
      </div>
      <button className="btn editbtn" onClick={() => setEdit(e => !e)}>{edit ? 'Hide details' : 'Edit details'}</button>
      {edit && <div className="editwrap">{editor}</div>}
    </section>
  );
}

const STAGES: [string, string, (c: Contact, lost: Map<string, Lost>) => boolean][] = [
  ['work', 'Working', (c,l) => !l.has(c.id) && (!c.tag || tagKind(c.tag) === 'none')], ['cb', 'Callbacks', c => tagKind(c.tag) === 'callback'],
  ['appt', 'Appointments', c => ['scheduled', 'calledInto'].includes(tagKind(c.tag))], ['missed', 'No-shows', c => tagKind(c.tag) === 'noshow'], ['pres', 'Follow-ups', (c, l) => tagKind(c.tag) === 'presented' && !l.has(c.id)],
  ['sold', 'Sold', c => tagKind(c.tag) === 'sold'], ['lost', 'Lost deals', (c, l) => l.has(c.id)]];

/** The same contacts as columns by stage; click a card to open it. */
/** The board's cards in reading order (column by column), for shift-click ranges. */
export function boardOrder(rows: Contact[], lost: Map<string, Lost>): string[] {
  return STAGES.flatMap(([, , f]) => rows.filter(c => f(c, lost)).slice(0, 60).map(c => c.id));
}

/** Click opens a card; Shift-click picks a range, Ctrl/Cmd-click picks one more; drag the picked cards to the dialing list or Paused (George, 2026-12-10). */
export function Board({ rows, lost, sel, onOpen, now, picked, onPick, dragType }: { rows: Contact[]; lost: Map<string, Lost>; sel: string | null; onOpen: (id: string) => void; now: number;
  picked?: Set<string>; onPick?: (id: string, on: boolean) => void; dragType?: string }) {
  return (
    <div className="board2">
      {STAGES.map(([k, label, f]) => { const cs = rows.filter(c => f(c, lost));
        return <div className="kcol" key={k}><div className="bh"><span>{label}</span><span>{cs.length}</span></div>
          {cs.slice(0, 60).map(c => { const on = !!picked?.has(c.id);
            return <button key={c.id} className={`kcard ${c.id === sel ? 'cur' : ''} ${on ? 'picked' : ''}`} aria-pressed={on}
              onClick={e => { if (onPick && (e.shiftKey || e.ctrlKey || e.metaKey)) { e.preventDefault(); onPick(c.id, e.shiftKey ? true : !on); } else onOpen(c.id); }}
              draggable={!!dragType} onDragStart={e => { if (!dragType) return; const ids = on && picked ? [...picked] : [c.id];
                e.dataTransfer.setData(dragType, ids.join(',')); e.dataTransfer.effectAllowed = 'copyMove'; }}>
              <b>{c.first} {c.last}</b><small>{nextStep(c, lost.get(c.id), now)}</small></button>; })}
          {cs.length > 60 && <span className="hint">+ {cs.length - 60} more</span>}</div>; })}
    </div>
  );
}

/** Today: find any contact and put them on today's list (George, 2026-12-10). */
export function AddToToday({ d }: { d: D }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const on = useMemo(() => new Set(d.today.filter(r => !r.done).map(r => r.contact.id)), [d.today]);
  const hits = useMemo(() => {
    return smartSearch(d.contacts, q, contactFields, 8).hits;
  }, [q, d.contacts]);
  return (
    <span className="addtoday">
      <button className="btn" onClick={() => setOpen(o => !o)} aria-expanded={open}>+ Add to Today</button>
      {open && <div className="atpop" onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); setOpen(false); } }}>
        <input autoFocus placeholder="Name, company or phone" value={q} onChange={e => setQ(e.target.value)} aria-label="Find a contact to add to Today" />
        {hits.map(c => <div className="atrow" key={c.id}>
          <span><b>{c.first} {c.last}</b><small>{[c.company, c.phone || 'no number'].filter(Boolean).join(' · ')}</small></span>
          {on.has(c.id) ? <small className="muted">On Today</small> : !(c.phone || c.backup) ? <small className="muted">No number</small>
            : <span><button className="btn sm" onClick={() => d.pin(c.id)}>Add</button> <button className="btn sm" onClick={() => { d.pin(c.id, true); setOpen(false); setQ(''); }}>Call next</button></span>}
        </div>)}
        {q.trim() && !hits.length && <p className="hint">No contact matches.</p>}
        <p className="hint">Added contacts go after the others you added by hand. On Contacts you can tick many and press Add to Today.</p>
      </div>}
    </span>
  );
}
