'use client';
// One person's case in the Production pilot (T-030): amounts, open work, George's own marks, policies and dates, each kept
// apart. Closing one item never closes another, and a mark never moves an ICM total.
import { useEffect, useRef, useState } from 'react';
import { dayText, dayTextY, monthText, usd } from '../../src/productionPilot/basics';
import { KINDS, STAGES, TAGS, upper, type Item, type Stage, type Tag } from '../../src/productionPilot/doc';
import { personCredit } from '../../src/productionPilot/icm';
import { assignedMonth, offWhy } from '../../src/productionPilot/sales';
import { dueText, policiesOf, urgency } from '../../src/productionPilot/view';
import { AddItem, AddPolicy, AddRow, CloseItem, DateNote, EditItem, IcmChange, LinkPolicy, ReopenItem, ReplyItem, type Say } from './pilotForms';
import type { IcmSnapshots } from '../../src/productionPilot/icmPreview';
import { SaleHistory } from './saleHistory';
import { Pill, Status } from './pilotDesk';
import { ModSteps, modLead } from './pilotMod';
import { Drawer } from './productionParts';
import type { PilotDesk } from './pilotState';
import { TZ } from './shared';
import c from './pilot.module.css';

type Open = null | { what: 'item' | 'policy' } | { what: 'row' | 'link' | 'fixRow' | 'moveRow' | 'voidRow'; id: string } | { what: 'edit' | 'reply' | 'close' | 'reopen'; item: Item } | { what: 'tag'; tag: Tag } | { what: 'stage'; stage: Stage };

export function CasePanel({ desk, id, say, data }: { data: IcmSnapshots; desk: PilotDesk; id: string; say: Say }) {
  const p = desk.pilot!, i = p.people.get(id), was = p.doc.labels[id], [open, setOpen] = useState<Open>(null), focus = useRef<HTMLDivElement>(null);
  const leave = () => desk.setLook({ person: null, item: null }), done = () => setOpen(null), form = { desk, say, onClose: done };
  useEffect(() => { if (desk.look.item) focus.current?.scrollIntoView({ block: 'nearest' }); }, [desk.look.item]);
  if (!i && !was) return null;
  const sale = p.closes.find(x => x.insureds.some(y => y.id === id)), others = sale?.insureds.filter(y => y.id && y.id !== id) ?? [], t = p.doc.tracks[id];
  const items = Object.values(p.doc.items).filter(x => x.insuredId === id), order = { open: 0, waiting: 1, done: 2 }, list = items.sort((a, b) => order[a.state] - order[b.state] || (a.due ?? '9').localeCompare(b.due ?? '9')), openN = items.filter(x => x.state === 'open').length;
  const taken = i ? undefined : [...p.held.values()].find(x => x.claims === id);
  const months = personCredit(p.doc, id), pols = policiesOf(p.doc, id);
  return <Drawer label={i?.name ?? was!.name} onClose={leave}>
    <header className={c.dh}><div><h2>{i?.name ?? was!.name}</h2><p className={c.hint}>{sale ? <>Sold {dayTextY(sale.day)} {'\u00b7'} {sale.from} {'\u00b7'} counts in {monthText(assignedMonth(i!, TZ))} production</> : taken ? `On hold. ${taken.name} now has this spot in Dispatch. Say who it is under To confirm.` : 'This sale is not in Dispatch where it was. Match it under To confirm.'}</p>
      {others.map(o => <p key={o.id} className={c.hint}>Same close as <button className="linkish" onClick={() => desk.setLook({ person: o.id, item: null })}>{o.name}</button>. Each has their own amount and policy.</p>)}</div>
      <button className="iconbtn" aria-label="Close" onClick={leave} data-first>{'\u2715'}</button></header>
    <div className={c.db}>
      {i && <div className={c.top}><Status p={p} id={id} /></div>}
      {i && <dl className={`${c.figures} ${c.mini}`}><div><dt>Original ALP</dt><dd>{usd(i.original)}</dd><dd className={c.small}>{i.type}</dd></div><div><dt>Counts in Dispatch</dt><dd>{usd(i.countable)}</dd><dd className={c.small}>{offWhy(i) ? `Marked ${offWhy(i)} in Results` : 'as submitted'}</dd></div>
        <div><dt>ICM net by row</dt><dd>{months.length ? usd(months[0].net) : <span className={c.missing}>No row</span>}</dd><dd className={c.small}>{months.length ? monthText(months[0].month) : 'nothing matched yet'}</dd></div></dl>}

      <SaleHistory p={p} id={id} data={data} expand={!desk.look.item} />
      <h3>Open work {openN > 0 && <span className={c.count}>{openN}</span>}<button className="linkish" disabled={!i} onClick={() => setOpen({ what: 'item' })}>Add note or MOD</button></h3>
      {!list.length && <p className={c.quiet}>Nothing tracked for {i?.name ?? 'this person'}.</p>}
      {list.map(x => <div key={x.id} ref={desk.look.item === x.id ? focus : undefined} className={`${c.item} ${desk.look.item === x.id ? c.picked : ''} ${x.state === 'done' ? c.closedItem : ''}`}>
        <div className={c.itop}><span className={`${c.kind} ${c[`k_${x.kind}`] ?? ''}`}>{KINDS[x.kind].label}{x.ref && ` ${x.ref}`}</span>{x.state === 'done' ? <span className={`${c.pill} ${c.closed}`}>Closed</span> : <Pill u={urgency(x.due, p.today)} waiting={x.state === 'waiting'} />}<span className={c.idue}>{x.state !== 'done' && dueText(x.due, p.today)}</span></div>
        <p>{x.text}</p>
        <small>{[x.opened && `Opened ${dayText(x.opened)}`, x.policyId ? `Policy ${p.doc.policies[x.policyId]?.number}` : 'Not tied to one policy'].filter(Boolean).join(' \u00b7 ')}</small>
        {x.state === 'waiting' && x.reply && <p className={c.wait}><b>{KINDS[x.kind].by ? `Waiting on ${KINDS[x.kind].by}` : 'Waiting for an answer'}.</b> You did your part {dayText(x.reply.day)}: {x.reply.what}.{x.reply.check && ` Check back ${dayText(x.reply.check)}.`}</p>}
        {x.answer && <p className={c.ok}>Closed {dayText(x.answer.day)}: {x.answer.proof}</p>}
        {x.listed && x.state !== 'done' && <small>{x.listed.on ? 'Still on' : 'Not on'} the list {dayText(x.listed.day)}. That doesn&rsquo;t change where it stands.</small>}
        {x.past.length > 0 && <details className={c.more}><summary>Earlier on this one ({x.past.length})</summary><ul>{x.past.map((h, n) => <li key={n}>{dayText(h.day)}: {h.what}</li>)}</ul></details>}
        {x.kind === 'mod' && x.state !== 'done' && <ModSteps desk={desk} item={x} say={say} />}
        <div className={c.fix}>
          {x.state === 'open' && <>{modLead(x) !== 'steps' && <button className={`btn ${modLead(x) === 'ask' ? '' : 'primary'} sm`} onClick={() => setOpen({ what: 'reply', item: x })}>My part is done</button>}<button className="btn sm" onClick={() => setOpen({ what: 'close', item: x })}>{KINDS[x.kind].by ? `${upper(KINDS[x.kind].by!)} closed it` : 'Close it'}</button></>}
          {x.state === 'waiting' && <><button className="btn primary sm" onClick={() => setOpen({ what: 'close', item: x })}>{KINDS[x.kind].by ? `${upper(KINDS[x.kind].by!)} answered` : 'Close it'}</button><button className="btn sm" onClick={() => setOpen({ what: 'reopen', item: x })}>Needs more from me</button></>}
          {x.state === 'done' ? <button className="linkish" onClick={() => setOpen({ what: 'reopen', item: x })}>Open again</button> : <><button className="linkish" onClick={() => setOpen({ what: 'edit', item: x })}>Edit</button>
            {KINDS[x.kind].by && <button className="linkish" disabled={desk.busy} onClick={() => void desk.save({ do: 'itemListed', id: x.id, on: x.listed ? !x.listed.on : false, day: p.today }).then(r => { if (r.ok) say(r.says); else if (!r.gone) say(r.error, 'warn'); })}>{x.listed && !x.listed.on ? 'It is on the list again' : 'It dropped off the list'}</button>}</>}</div>
      </div>)}

      <h3>My marks</h3><p className={c.hint}>What you see in ICM. A mark never changes an ICM total or the sale.</p>
      <div className={c.marks}>{TAGS.map(x => { const on = t?.tags[x.id]; return <button key={x.id} aria-pressed={!!on} disabled={!i} className={on ? c.on : ''} onClick={() => setOpen({ what: 'tag', tag: x.id })}>{x.label}{on && <small>{dayText(on.day)}</small>}</button>; })}</div>

      <h3>Policies<button className="linkish" disabled={!i} onClick={() => setOpen({ what: 'policy' })}>Add a policy</button></h3>
      {!pols.length && <p className={c.quiet}>No policy number yet. In AWS, open View Application and read Pol#.</p>}
      {pols.map(x => { const rows = months.flatMap(m => m.rows).filter(r => r.policyId === x.id); return <div key={x.id} className={c.pol}><div className={c.itop}><b className={c.mono}>{x.number}</b>{x.app && <small>App {x.app}</small>}<span className={c.idue}><button className="linkish" onClick={() => setOpen({ what: 'link', id: x.id })}>Change person</button></span></div>
        {rows.length > 0 && <table className={c.table}><thead><tr><th>ICM row</th><th className={c.n}>Gross</th><th className={c.n}>Net</th><th></th></tr></thead><tbody>{rows.map(r => <tr key={r.id}><td>{dayText(r.run)}<small>{monthText(r.month)}{r.ref && ` \u00b7 row ${r.ref}`}{r.was.length > 0 && ' \u00b7 corrected'}</small></td><td className={c.n}>{usd(r.gross)}</td><td className={`${c.n} ${r.net < 0 ? c.down : ''}`}>{usd(r.net)}</td>
          <td className={c.rowacts}><button className="linkish" onClick={() => setOpen({ what: 'fixRow', id: r.id })}>Correct</button><button className="linkish" onClick={() => setOpen({ what: 'moveRow', id: r.id })}>Move</button><button className="linkish" onClick={() => setOpen({ what: 'voidRow', id: r.id })}>Remove</button></td></tr>)}</tbody></table>}
        <button className="linkish" onClick={() => setOpen({ what: 'row', id: x.id })}>Add an ICM row</button></div>; })}

      <h3>Dates</h3><p className={c.hint}>Only dates you saw. The sale date is not proof of when it was transmitted.</p>
      <ol className={c.steps}>{STAGES.map(s => { const on = t?.stages[s.id]; return <li key={s.id} className={on ? c.on : ''}><span className={c.dot} aria-hidden /><span><b>{s.label}</b><small>{on ? on.note || s.hint : s.hint}</small></span><span>{on ? dayTextY(on.day) : <span className={c.quiet}>Not recorded</span>}</span><button className="linkish" disabled={!i} aria-label={`${on ? 'Change' : 'Add'} ${s.label}`} onClick={() => setOpen({ what: 'stage', stage: s.id })}>{on ? 'Change' : 'Add'}</button></li>; })}</ol>
    </div>

    {open?.what === 'item' && <AddItem {...form} insuredId={id} />}
    {open?.what === 'policy' && <AddPolicy {...form} insuredId={id} />}
    {open?.what === 'row' && <AddRow {...form} month={p.months[0] ?? null} policyId={open.id} />}
    {open?.what === 'link' && <LinkPolicy {...form} id={open.id} />}
    {open?.what === 'edit' && <EditItem {...form} item={open.item} />}{open?.what === 'reply' && <ReplyItem {...form} item={open.item} />}{open?.what === 'close' && <CloseItem {...form} item={open.item} />}{open?.what === 'reopen' && <ReopenItem {...form} item={open.item} />}
    {open?.what === 'tag' && <DateNote {...form} title={TAGS.find(x => x.id === open.tag)!.label} note="Your own mark. It changes no total. If ICM shows money moving, save that as a report or a row." read={d => d.tracks[id]?.tags[open.tag]} make={(day, note) => ({ do: 'tag', insuredId: id, tag: open.tag, day, note })} />}
    {open?.what === 'stage' && <DateNote {...form} title={STAGES.find(x => x.id === open.stage)!.label} note={`${STAGES.find(x => x.id === open.stage)!.hint}. Use the date you saw, not a guess.`} read={d => d.tracks[id]?.stages[open.stage]} make={(day, note) => ({ do: 'stage', insuredId: id, stage: open.stage, day, note })} />}
    {open?.what === 'fixRow' && <IcmChange {...form} title="Correct this ICM row" ask="Use this when ICM changed the row or it was typed wrong. The old amounts stay in the history." fields={['amounts', 'why']} make={v => ({ do: 'creditFix', id: open.id, gross: v.gross, net: v.net, why: v.why, separate: v.separate })} />}
    {open?.what === 'moveRow' && <IcmChange {...form} title="Move this ICM row" ask="It leaves this policy and counts on the one you pick. The ICM total stays the same." fields={['policy']} make={v => ({ do: 'creditMove', id: open.id, policyId: v.policyId })} />}
    {open?.what === 'voidRow' && <IcmChange {...form} title="Remove this ICM row?" ask="For a row typed by mistake. If ICM reversed it, add the reversal as its own negative row." fields={['why']} make={v => ({ do: 'creditVoid', id: open.id, why: v.why })} />}
  </Drawer>;
}
