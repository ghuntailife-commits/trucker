'use client';
// Production (T-030, private preview, 2026-12-24): what posted, what changed and what needs the agent next.
// Fictional deals only. Nothing here reads AWS, ICM or MODS, and nothing sends, submits or creates Today tasks.
// The deal rules live in src/production/deals.ts so a real source can replace src/production/sample.ts later.
import { useEffect, useMemo, useState } from 'react';
import {
  ACTION_LABEL, SOURCE_LABEL, counts, creditTotal, history, isOpen, lastChecked, lastVerified, markResponded, milestones,
  nextAction, ownDeals, queue, reviewAll, statusLine, type Deal, type QueueItem, type Review, type SourceCheck, type Urgency,
} from '../../src/production/deals';
import { sampleDeals, sampleSources } from '../../src/production/sample';
import { QFORMS } from '../../src/forms/questionnaires';
import type { Contact } from '../../src/rules/types';
import { startOfDay } from '../../src/rules/time';
import { QuestionnaireDialog } from './questionnaires';
import { Dialog, TZ } from './shared';
import s from './productionDesk.module.css';

const DAY = 86_400_000;
const fmt = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-US', { timeZone: TZ, ...o });
const mdF = fmt({ month: 'short', day: 'numeric' }), wdF = fmt({ weekday: 'short' }), tF = fmt({ hour: 'numeric', minute: '2-digit' });
const money = (v: number) => (v < 0 ? '-' : '') + '$' + Math.abs(v).toLocaleString('en-US');
const formTitle = (id: string) => QFORMS.find(f => f.id === id)?.title ?? id;

function when(t: number | null, today: number) {
  if (!t) return 'Never';
  const day = startOfDay(t, TZ);
  if (day === today) return `Today ${tF.format(t)}`;
  if (day === today - DAY) return `Yesterday ${tF.format(t)}`;
  if (day > today - 6 * DAY && day < today) return `${wdF.format(t)} ${tF.format(t)}`;
  return mdF.format(t);
}
function dueText(t: number | null, today: number) {
  if (t == null) return 'No due date';
  const day = startOfDay(t, TZ), n = Math.round((day - today) / DAY);
  if (n < 0) return `${-n} day${n === -1 ? '' : 's'} overdue`;
  if (n === 0) return 'Due today';
  if (n === 1) return 'Due tomorrow';
  if (n < 7) return `Due ${wdF.format(t)}`;
  return `Due ${mdF.format(t)}`;
}
const URG_LABEL: Record<Urgency, string> = { overdue: 'Overdue', today: 'Today', soon: 'Next 2 days', later: 'Later', none: 'Check' };

type Filter = 'action' | 'notes' | 'cons' | 'approved' | 'posted' | 'all';

export function ProductionPage({ agent, agentName, now, say }: { agent: string; agentName: string; now: number; say: (s: string) => void }) {
  const today = startOfDay(now, TZ);
  // the preview keeps its own copy, so a "response noted" stays until reload and nothing leaves the browser
  const [all, setAll] = useState<Deal[]>(() => sampleDeals(today, agent, TZ));
  const sources = useMemo(() => sampleSources(today), [today]);
  const { deals, rejected } = useMemo(() => ownDeals(all, agent), [all, agent]);
  const reviews = useMemo(() => reviewAll(deals, agent), [deals, agent]);
  const q = useMemo(() => queue(deals, sources, today), [deals, sources, today]);
  const [filter, setFilter] = useState<Filter>('action');
  const [openId, setOpenId] = useState<string | null>(null);
  const [qFor, setQFor] = useState<{ deal: Deal; forms: string[]; actionId: string } | null>(null);
  const [confirm, setConfirm] = useState<{ deal: Deal; actionId: string } | null>(null);
  const [draft, setDraft] = useState<{ deal: Deal; kind: 'uw' | 'eapp' } | null>(null);
  const open = deals.find(d => d.id === openId) ?? null;
  const update = (next: Deal) => setAll(xs => xs.map(x => (x.id === next.id ? next : x)));

  const pick = (f: Filter) => (i: QueueItem) =>
    f === 'action' ? true
      : f === 'notes' ? ['salesNote', 'questionnaire', 'uwFollowUp', 'eapp'].includes(i.action.kind)
      : f === 'cons' ? i.action.kind === 'mod' || i.action.kind === 'conservation'
      : f === 'approved' ? i.action.kind === 'icmCheck' : false;
  const now2 = q.filter(i => i.urgency === 'overdue' || i.urgency === 'today');
  const tiles: { f: Filter; label: string; value: string; sub: string; tone?: string }[] = [
    { f: 'action', label: 'Needs you', value: String(counts(now2).actions), sub: `due today or overdue · ${counts(q).actions} open on ${counts(q).policies} policies`, tone: now2.length ? 'red' : '' },
    { f: 'notes', label: 'AWS sales notes', value: String(q.filter(pick('notes')).length), sub: 'notes, questionnaires, underwriter and eApp' },
    { f: 'cons', label: 'Conservation & MODS', value: String(q.filter(pick('cons')).length), sub: 'open, on posted or pending policies', tone: q.some(pick('cons')) ? 'amber' : '' },
    { f: 'approved', label: 'Approved · awaiting ICM', value: String(q.filter(pick('approved')).length), sub: 'SGA approved, no posting seen' },
    { f: 'posted', label: 'Posted credit', value: money(deals.reduce((t, d) => t + creditTotal(d).net, 0)), sub: `net from ICM · ${deals.filter(d => d.credits.length).length} policies` },
  ];
  const listed = filter === 'posted' || filter === 'all' ? [] : q.filter(pick(filter));
  const ledger = filter === 'posted' ? deals.filter(d => d.credits.length) : deals;

  return (
    <div className={`respage ${s.page}`}>
      <section className="hero">
        <div className="title">
          <div className="eyebrow">Private preview · made-up deals · {agentName}</div>
          <h1>Production</h1>
        </div>
        <SourceBar sources={sources} today={today} />
      </section>
      <div className={s.note} role="note">
        Sample data only. Nothing here comes from AWS, ICM or MODS yet, and nothing is sent, submitted or added to Today.
        {rejected > 0 && <> {rejected} record{rejected === 1 ? '' : 's'} from another agent {rejected === 1 ? 'was' : 'were'} left out.</>}
      </div>

      <div className={s.tiles} role="tablist" aria-label="Filter the queue">
        {tiles.map(t => (
          <button key={t.f} role="tab" aria-selected={filter === t.f} className={`${s.tile} ${filter === t.f ? s.on : ''} ${t.tone ? s[t.tone] : ''}`} onClick={() => setFilter(t.f)}>
            <span className={s.tlabel}>{t.label}</span><b>{t.value}</b><span className={s.tsub}>{t.sub}</span>
          </button>
        ))}
      </div>

      {filter !== 'posted' && filter !== 'all' && (
        <section className={`panel ${s.queue}`} aria-label="Action queue">
          <header className={s.ph}><h2>{filter === 'action' ? 'Next up' : tiles.find(t => t.f === filter)!.label}</h2>
            <span className={s.muted}>{listed.length} item{listed.length === 1 ? '' : 's'} · most urgent first</span>
            {filter !== 'action' && <button className="linkish" onClick={() => setFilter('action')}>Show everything</button>}</header>
          {listed.length === 0 ? <p className={s.empty}>Nothing open here.</p> : (
            <ol className={s.rows}>
              {listed.map(i => <QueueRow key={i.action.id} i={i} today={today} sources={sources} onOpen={() => setOpenId(i.deal.id)} />)}
            </ol>
          )}
        </section>
      )}

      <section className={`panel ${s.ledger}`} aria-label="All deals">
        <header className={s.ph}><h2>{filter === 'posted' ? 'Posted policies' : 'All deals'}</h2><span className={s.muted}>{ledger.length} policies · click a row for the full history</span>
          {filter !== 'all' && filter !== 'posted' ? null : <button className="linkish" onClick={() => setFilter('action')}>Back to the queue</button>}</header>
        <div className={s.tablewrap}>
          <table className={s.table}>
            <thead><tr><th>Client</th><th className={s.hideS}>Application</th><th className={s.num}>ALP</th><th className={s.hideS}>Last verified</th><th>Status</th><th>Next action</th><th>Due</th><th className={s.hideS}>Last checked</th></tr></thead>
            <tbody>
              {ledger.map(d => {
                const lv = lastVerified(d), na = nextAction(d, sources, today);
                return (
                  <tr key={d.id} tabIndex={0} onClick={() => setOpenId(d.id)} onKeyDown={e => { if (e.key === 'Enter') setOpenId(d.id); }}>
                    <td className={s.name}>{d.insured}<span className={`${s.sub} ${s.showS}`}>{d.appNumber}</span></td>
                    <td className={`${s.mono} ${s.hideS}`}>{d.appNumber}</td>
                    <td className={s.num}>{money(d.alp)}{d.alpType === 'Trial' && <em className={s.trial}>Trial</em>}</td>
                    <td className={s.hideS}>{lv.label}<span className={s.sub}>{mdF.format(lv.at)} · {SOURCE_LABEL[lv.source]}</span></td>
                    <td><Status text={statusLine(d, sources)} /></td>
                    <td>{na ? na.action.next : <span className={s.muted}>Nothing open</span>}</td>
                    <td className={na && (na.urgency === 'overdue' || na.urgency === 'today') ? s.hot : ''}>{na ? dueText(na.action.dueAt, today) : ''}</td>
                    <td className={`${s.muted} ${s.hideS}`}>{when(lastChecked(d), today)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {open && <CaseDrawer deal={open} today={today} sources={sources} reviews={reviews} onClose={() => setOpenId(null)}
        onReview={actionId => setConfirm({ deal: open, actionId })}
        onDraft={kind => setDraft({ deal: open, kind })}
        onResponded={actionId => { update(markResponded(open, actionId, Date.now())); say('Noted in this preview. It stays open until the source confirms it is cleared.'); }} />}

      {confirm && <ConfirmQuestionnaire deal={confirm.deal} actionId={confirm.actionId} reviews={reviews} agentName={agentName} onClose={() => setConfirm(null)}
        onConfirm={forms => { setQFor({ deal: confirm.deal, forms, actionId: confirm.actionId }); setConfirm(null); }} />}

      {qFor && <QuestionnaireDialog agent={agent} agentName={agentName} contact={fakeContact(qFor.deal)} appNumber={qFor.deal.appNumber} preset={qFor.forms}
        isolated onClose={() => setQFor(null)} say={say}
        previewOnly={{ note: 'Preview: no PDF is emailed. In the live version this is where you would send, and the AWS note stays open until AWS shows it cleared.',
          done: () => { update(markResponded(qFor.deal, qFor.actionId, Date.now())); say('Questionnaire prepared in the preview. Nothing was sent.'); } }} />}

      {draft && <DraftDialog deal={draft.deal} kind={draft.kind} agentName={agentName} onClose={() => setDraft(null)} say={say} />}
    </div>
  );
}

function SourceBar({ sources, today }: { sources: SourceCheck[]; today: number }) {
  return (
    <ul className={s.sources} aria-label="Where this comes from">
      {sources.filter(x => x.source !== 'dispatch').map(x => (
        <li key={x.source} className={x.state === 'ok' ? '' : s.warn}>
          <b>{SOURCE_LABEL[x.source]}</b>
          <span>{x.state === 'login' ? 'Sign-in needed' : x.state === 'never' ? 'Not checked yet' : 'Checked'}</span>
          <span className={s.muted}>{x.state === 'ok' ? when(x.checkedAt, today) : `last ${when(x.checkedAt, today)}`}</span>
        </li>
      ))}
    </ul>
  );
}

function Status({ text }: { text: string }) {
  const tone = /MOD open|Conservation open/.test(text) ? s.amber : /note open/.test(text) ? s.blue : /^Posted/.test(text) ? s.green : /unverified/.test(text) ? s.grey : s.violet;
  return <span className={`${s.status} ${tone}`}>{text}</span>;
}

function QueueRow({ i, today, sources, onOpen }: { i: QueueItem; today: number; sources: SourceCheck[]; onOpen: () => void }) {
  const src = sources.find(x => x.source === i.action.source);
  return (
    <li>
      <button className={s.row} onClick={onOpen}>
        <span className={`${s.urg} ${s['u_' + i.urgency]}`}>{URG_LABEL[i.urgency]}</span>
        <span className={s.who}><b>{i.deal.insured}</b><span className={s.sub}>{i.deal.appNumber} · {statusLine(i.deal, sources)}</span></span>
        <span className={s.what}><span className={`${s.kind} ${s['k_' + i.action.kind]}`}>{ACTION_LABEL[i.action.kind]}</span><span>{i.action.next}</span>
          {i.action.respondedAt && <span className={s.sub}>Response prepared · waiting for {SOURCE_LABEL[i.action.source]} to confirm</span>}</span>
        <span className={s.due}>{dueText(i.action.dueAt, today)}</span>
        <span className={s.seen}>{src?.state === 'login' ? <span className={s.warnText}>{SOURCE_LABEL[i.action.source]} sign-in needed</span> : 'Checked'}
          <span className={s.sub}>{when(i.action.seenAt, today)}</span></span>
        <span className={s.chev} aria-hidden>›</span>
      </button>
    </li>
  );
}

function CaseDrawer({ deal, today, sources, reviews, onClose, onReview, onDraft, onResponded }: {
  deal: Deal; today: number; sources: SourceCheck[]; reviews: Map<string, Review>; onClose: () => void;
  onReview: (actionId: string) => void; onDraft: (kind: 'uw' | 'eapp') => void; onResponded: (actionId: string) => void }) {
  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); }; window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k); }, [onClose]);
  const ms = milestones(deal), credit = creditTotal(deal), lv = lastVerified(deal);
  const openActions = deal.actions.filter(isOpen), closed = deal.actions.filter(a => !isOpen(a));
  const srcOf = (id: string) => sources.find(x => x.source === id);
  return (
    <>
      <div className={s.scrim} onClick={onClose} />
      <aside className={s.drawer} role="dialog" aria-modal="true" aria-label={`${deal.insured}, ${deal.appNumber}`}>
        <header className={s.dh}>
          <div><div className={s.eyebrow}>{deal.appNumber} · {deal.plan}</div><h2>{deal.insured}</h2>
            <div className={s.sub}>{money(deal.alp)} ALP · {deal.alpType} · written {mdF.format(ms[0].at ?? 0)}</div></div>
          <button className="iconbtn" aria-label="Close" onClick={onClose} autoFocus>✕</button>
        </header>
        <div className={s.dbody}>
          <div className={s.statusrow}><Status text={statusLine(deal, sources)} /><span className={s.muted}>Last verified: {lv.label}, {mdF.format(lv.at)} ({SOURCE_LABEL[lv.source]})</span></div>

          <h3>Milestones</h3>
          <ol className={s.track}>
            {ms.map(m => {
              const src = srcOf(m.source);
              return (
                <li key={m.id} className={m.at ? s.done : ''}>
                  <span className={s.dot} aria-hidden />
                  <span className={s.ml}>{m.label}</span>
                  <span className={s.md}>{m.at ? <>{mdF.format(m.at)} <em className={s.src}>{SOURCE_LABEL[m.from!]}</em></>
                    : <span className={s.muted}>{src?.state === 'login' ? `Unknown · ${SOURCE_LABEL[m.source]} sign-in needed` : 'Unknown · not seen yet'}</span>}</span>
                </li>
              );
            })}
          </ol>

          <h3>ICM credit</h3>
          {deal.credits.length ? (
            <div className={s.credit}><div><span className={s.muted}>Gross</span><b>{money(credit.gross)}</b></div><div><span className={s.muted}>Net</span><b>{money(credit.net)}</b></div>
              <div className={s.sub}>{deal.credits.map(c => c.period).join(', ')} · open MODS or Conservation never change this. Only a signed ICM row does.</div></div>
          ) : <p className={s.muted}>No posting seen in ICM yet. Posting unverified.</p>}

          <h3>Open items {openActions.length > 0 && <span className={s.count}>{openActions.length}</span>}</h3>
          {openActions.length === 0 && <p className={s.muted}>Nothing open.</p>}
          {openActions.map(a => {
            const reqs = deal.requests.filter(r => r.noteId === a.id);
            const offered = reqs.filter(r => reviews.get(r.id)?.ok);
            const src = srcOf(a.source);
            return (
              <div key={a.id} className={s.item}>
                <div className={s.itop}><span className={`${s.kind} ${s['k_' + a.kind]}`}>{ACTION_LABEL[a.kind]}</span>
                  <span className={a.dueAt != null && a.dueAt < today + DAY ? s.hot : s.muted}>{dueText(a.dueAt, today)}</span></div>
                <p>{a.summary}</p>
                <div className={s.sub}>Opened {mdF.format(a.openedAt)} · {SOURCE_LABEL[a.source]} checked {when(a.seenAt, today)}
                  {src?.state === 'login' && <> · <span className={s.warnText}>sign-in needed, may be out of date</span></>}</div>
                {a.respondedAt && <div className={s.okline}>Response prepared {when(a.respondedAt, today)}. Still open until {SOURCE_LABEL[a.source]} shows it cleared.</div>}
                {reqs.map(r => { const v = reviews.get(r.id)!; return (
                  <div key={r.id} className={v.ok ? s.reqok : s.reqhold}>
                    <b>{v.ok ? 'Carrier request' : 'Held for review'}</b> · {r.forms.join(', ')}{!v.ok && <> · {v.detail}</>}
                  </div>); })}
                <div className={s.iact}>
                  {a.kind === 'questionnaire' && offered.length > 0 && <button className="btn primary" onClick={() => onReview(a.id)}>Review questionnaire</button>}
                  {a.kind === 'uwFollowUp' && <button className="btn primary" onClick={() => onDraft('uw')}>Draft underwriter email</button>}
                  {a.kind === 'eapp' && <button className="btn primary" onClick={() => onDraft('eapp')}>Review eApp follow-up</button>}
                  {(a.kind === 'mod' || a.kind === 'conservation' || a.kind === 'salesNote') && !a.respondedAt &&
                    <button className="btn" onClick={() => onResponded(a.id)}>I handled this</button>}
                </div>
              </div>
            );
          })}

          {deal.requests.some(r => r.origin === 'spotter') && <>
            <h3>Spotter suggestions</h3>
            {deal.requests.filter(r => r.origin === 'spotter').map(r => (
              <div key={r.id} className={s.reqhold}><b>Suggestion, not a carrier request</b> · {r.forms.join(', ')}. Only send it if underwriting asks.</div>))}
          </>}

          {closed.length > 0 && <>
            <h3>Cleared</h3>
            {closed.map(a => <div key={a.id} className={s.cleared}>{ACTION_LABEL[a.kind]} · {a.summary} · cleared {mdF.format(a.clearedAt!)} ({SOURCE_LABEL[a.source]})</div>)}
          </>}

          <h3>History</h3>
          <ol className={s.hist}>
            {history(deal).map((h, n) => <li key={n}><span className={s.hd}>{mdF.format(h.at)}</span><em className={s.src}>{SOURCE_LABEL[h.source]}</em><span>{h.text}</span>
              {h.seenAt - h.at > DAY && <span className={s.sub}>seen {mdF.format(h.seenAt)}</span>}</li>)}
          </ol>
        </div>
      </aside>
    </>
  );
}

function ConfirmQuestionnaire({ deal, actionId, reviews, agentName, onClose, onConfirm }: {
  deal: Deal; actionId: string; reviews: Map<string, Review>; agentName: string; onClose: () => void; onConfirm: (forms: string[]) => void }) {
  const reqs = deal.requests.filter(r => r.noteId === actionId);
  const forms = [...new Set(reqs.flatMap(r => { const v = reviews.get(r.id); return v?.ok ? v.forms : []; }))];
  const held = reqs.filter(r => !reviews.get(r.id)?.ok);
  const [ok, setOk] = useState(false);
  return (
    <Dialog title="Review questionnaire request" onClose={onClose}>
      <p className="hint">Underwriting asked for this in an AWS sales note. Check that everything matches before you fill anything in.</p>
      <dl className={s.match}>
        <dt>Application</dt><dd className={s.mono}>{deal.appNumber}</dd>
        <dt>Client</dt><dd>{deal.insured}</dd>
        <dt>Writing agent</dt><dd>{agentName}</dd>
        <dt>Forms asked for</dt><dd>{forms.map(formTitle).join(', ')}</dd>
        <dt>Where it came from</dt><dd>Carrier request · AWS sales note</dd>
      </dl>
      {held.length > 0 && <div className={s.reqhold}><b>Not included</b> · {held.map(r => `${r.forms.join(', ')}: ${(reviews.get(r.id) as { detail: string }).detail}`).join(' ')}</div>}
      <label className={`chk ${s.confirm}`}><input type="checkbox" checked={ok} onChange={e => setOk(e.target.checked)} /> The application, client and forms match the note.</label>
      <p className="hint">The forms start clean: no answers, recipient or policy number from another client carry over.</p>
      <div className="row2 dlfoot"><span />
        <span className="tbtns"><button className="btn" onClick={onClose}>Cancel</button><button className="btn primary" disabled={!ok || !forms.length} onClick={() => onConfirm(forms)}>Open the forms</button></span></div>
    </Dialog>
  );
}

function DraftDialog({ deal, kind, agentName, onClose, say }: { deal: Deal; kind: 'uw' | 'eapp'; agentName: string; onClose: () => void; say: (s: string) => void }) {
  const first = deal.insured.split(' ')[0];
  const [text, setText] = useState(kind === 'uw'
    ? `Subject: ${deal.insured} - ${deal.appNumber} - medication follow-up\n\nHello,\n\nFollowing up on the note for ${deal.insured}, application ${deal.appNumber}. [Write what the client told you about their current medications: name, dose, what it is for, since when.]\n\nPlease let me know if you need anything else.\n\nThank you,\n${agentName}`
    : `eApp follow-up for ${deal.insured} (${deal.appNumber})\n\n1. Open the application in eApp and find the amendment.\n2. Check the change with ${first} before sending it.\n3. Send it for ${first}'s signature.\n4. Leave the AWS item open until AWS shows it cleared.`);
  return (
    <Dialog title={kind === 'uw' ? 'Underwriter email · draft' : 'eApp follow-up · checklist'} onClose={onClose}>
      <textarea className={s.draft} rows={12} value={text} onChange={e => setText(e.target.value)} aria-label="Draft" />
      <p className="hint">Preview: this is a draft only. Nothing is emailed or submitted from here.</p>
      <div className="row2 dlfoot"><span />
        <span className="tbtns"><button className="btn" onClick={onClose}>Close</button>
          <button className="btn primary" onClick={() => { void navigator.clipboard?.writeText(text).catch(() => {}); say('Draft copied.'); }}>Copy draft</button></span></div>
    </Dialog>
  );
}

/** The questionnaire dialog wants a contact; the preview's clients only exist here. */
function fakeContact(d: Deal): Contact {
  const [first, ...rest] = d.insured.split(' ');
  return { id: d.contactId, list: 'Preview', tag: '', dials: 0, first, last: rest.join(' '), phone: '', job: '', company: '', city: '', state: '', backup: '', notes: '',
    lastDialed: null, status: '' as Contact['status'], callAt: null, linkedin: '', zone: '' as Contact['zone'], newNumberMark: null, callbackTries: 0, noShowTries: 0,
    swapMemo: null, seq: 0 } as Contact;
}
