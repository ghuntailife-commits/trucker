'use client';
// Call guide on a POS household (George, 2026-12-29): the brief that fits each insured person and the phone script filled
// in from their policy. The rules and prices are in src/pos/guide/guide.ts, the wording in src/pos/guide/text.json.
import { useContext, useMemo, useState } from 'react';
import type { Contact } from '../../src/rules/types';
import {
  BRIEF_NAME, FINE_PRINT, GRADED_NOTE, briefText, briefsFor, cash, cents, conversionOf, gapOf, guidePeople, notesFor, offersFor, priceFor, scriptFor, showsExample,
  type Block, type BriefId, type Person,
} from '../../src/pos/guide/guide';
import { AilReference, PlanContext } from './ailReference';
import s from './posGuide.module.css';

const LEVELS = ['Gold', 'Silver', 'Bronze'] as const;
const ALL = Object.keys(BRIEF_NAME) as BriefId[];
const num = (x: string) => { const n = Number(x.replace(/[^\d.]/g, '')); return Number.isFinite(n) ? n : 0; };

export function PosGuide({ c, now, agent, main }: { c: Contact; now: number; agent: string; main?: string }) {
  const rules = useContext(PlanContext);
  const day = new Date(now).toDateString();
  // eslint-disable-next-line react-hooks/exhaustive-deps -- ages and dates only move with the day, not every tick
  const people = useMemo(() => guidePeople(c, now, rules), [c, day, rules]);
  const [picked, pick] = useState(main ?? ''), [open, setOpen] = useState(true);
  const p = people.find(x => x.name === picked) ?? people[0];
  if (!p) return null;
  return <section className="panel" tabIndex={-1} id="pos-Guide">
    <div className="phead"><h3>Call guide</h3>
      <button type="button" className={`linkish ${s.fold}`} aria-expanded={open} onClick={() => setOpen(!open)}>{open ? 'Fold' : 'Show'}</button></div>
    {open && <>
      {people.length > 1 && <div className={s.tabs} role="group" aria-label="Who the call is about">
        {people.map(x => <button type="button" key={x.name} aria-pressed={x === p} onClick={() => pick(x.name)}>{x.name}</button>)}</div>}
      {p.blocked && p.stop?.why !== 'optout' && <p className={s.check} role="note"><b>{p.blocked}</b> Check why before you talk with them.</p>}
      {p.stop ? <p className={s.stop} role="note"><b>{p.stop.say}</b>{p.stop.why === 'policy' && <> {p.first}’s policy isn’t in force, or its payments look behind. Check the status and paid-to date in Impact before you talk about new coverage.</>}</p>
        : <Guide key={`${c.id}|${p.name}`} p={p} agent={agent} />}
    </>}
  </section>;
}

function Guide({ p: known, agent }: { p: Person; agent: string }) {
  // What the client says fills a gap for prices only. It isn't saved and never picks a brief or an opening.
  const [saidSex, setSaidSex] = useState<Person['sex']>(null), [saidAge, setSaidAge] = useState('');
  const p = known, sex = p.sex ?? saidSex, age = p.age ?? (saidAge ? Number(saidAge) : null);
  const fits = briefsFor(p), gap = gapOf(p);
  const [chosen, choose] = useState<BriefId | null>(null), [view, setView] = useState<'script' | 'brief' | 'every'>('script');
  const [amounts, setAmounts] = useState(['', '', '']), [tob, setTob] = useState<boolean | null>(null);
  const [funeralText, setFuneral] = useState('');
  const [cleared, setCleared] = useState(false), [pickedAt, setPicked] = useState<number | null>(null);
  const brief = chosen ?? fits[0] ?? 'full';
  const final = brief === 'inflation' && p.senior, funeral = final ? num(funeralText) || null : null;
  // Gold starts at the full match, and a graded client's three amounts at the shortfall. Typing over one is remembered.
  const start = brief === 'adb' && gap ? [gap] : brief === 'inflation' ? offersFor(p, funeral) : [];
  const adds = amounts.map((a, i) => (a ? num(a) : start[i] ?? 0));
  // A conversion can't be larger than the term that moves. The rest is new coverage, so it is never part of the price.
  const splits = adds.map(a => (brief === 'term' ? conversionOf(p, a) : { moves: a, extra: 0 }));
  const prices = splits.map(({ moves: a }) => (a > 0 && age != null && sex && tob != null ? priceFor(age, sex, tob, a) : null));
  const good = prices.map(x => (x && 'monthly' in x ? x : null));
  const got = pickedAt == null ? null : good[pickedAt], extra = pickedAt == null ? 0 : splits[pickedAt].extra;
  const child = p.age == null && saidAge.length > 1 && Number(saidAge) < 18, noTerm = brief === 'term' && !p.converts;
  const script = scriptFor(p, brief, agent, { cleared, funeral, picked: got && { amount: got.amount + extra, monthly: got.monthly }, prices: good.flatMap(x => (x ? [x.monthly] : [])) });
  const pickBrief = (b: BriefId) => { choose(b); setAmounts(['', '', '']); setPicked(null); };
  const need = [age == null && 'age', !sex && 'gender', tob == null && 'tobacco use'].filter(Boolean) as string[];
  return <>
    {p.check.length > 0 && <p className={s.check} role="note"><b>Check this plan:</b> {p.check.map((x, i) => <span key={x}>{i > 0 && ', '}<AilReference code={x} /></span>)}. {fits.length ? 'It isn’t used to pick a brief.' : 'Its coverage isn’t confirmed, so no brief is picked. You can choose one yourself.'}</p>}
    <div className={s.tabs} role="group" aria-label="Brief">
      {ALL.map(b => <button type="button" key={b} aria-pressed={b === brief} className={fits.includes(b) ? s.fits : undefined} onClick={() => pickBrief(b)}>{BRIEF_NAME[b]}{fits.includes(b) && <small>Fits</small>}</button>)}</div>
    {p.readAt != null && <p className={s.read}>From the Impact page saved {new Date(p.readAt).toLocaleDateString('en-US')}. Check the status and paid-to date before you dial.</p>}
    {brief === 'term' && <p className={s.check} role="note">Check page 3 or 3A for the conversion date.</p>}

    <div className={s.options}>
      <div className={s.optHead}><h4>{brief === 'term' ? 'Amount to move to whole life' : 'Whole life to add'}</h4>
        <div className={s.asks}>
          {final && <label className={`${s.age} ${s.price}`}>Local funeral price <input inputMode="numeric" placeholder="$" value={funeralText} onChange={e => { const v = e.target.value.replace(/\D/g, '').slice(0, 6); setFuneral(v ? Number(v).toLocaleString('en-US') : ''); setPicked(null); }} /></label>}
          {p.age == null && <label className={s.age}>Age <input inputMode="numeric" value={saidAge} onChange={e => setSaidAge(e.target.value.replace(/\D/g, '').slice(0, 2))} /></label>}
          {!p.sex && <span className={s.seg} role="group" aria-label="Gender">{(['F', 'M'] as const).map(x => <button type="button" key={x} aria-pressed={saidSex === x} onClick={() => setSaidSex(x)}>{x === 'F' ? 'Female' : 'Male'}</button>)}</span>}
          <span className={s.seg} role="group" aria-label="Tobacco use">{[false, true].map(t => <button type="button" key={String(t)} aria-pressed={tob === t} onClick={() => setTob(t)}>{t ? 'Tobacco' : 'No tobacco'}</button>)}</span></div></div>
      {noTerm && <p className={s.hint}>No term is confirmed here that can move without health questions. {p.first} would be applying for new coverage, so price it under another brief.</p>}
      {!noTerm && need.length > 0 && <p className={s.hint}>Ask the client, then set {need.join(' and ')} above to see prices.</p>}
      {!noTerm && <div className={s.levels}>{LEVELS.map((name, i) => {
        const x = prices[i], ok = good[i];
        return <div key={name} className={`${s.level} ${pickedAt === i && ok ? s.on : ''}`}>
          <label><span>{name}</span><input inputMode="numeric" placeholder="Amount" aria-label={`${name} amount`} value={amounts[i] || (start[i] ? start[i].toLocaleString('en-US') : '')}
            onChange={e => { const v = e.target.value.replace(/[^\d]/g, '').slice(0, 7); setAmounts(a => a.map((y, j) => (j === i ? (v ? Number(v).toLocaleString('en-US') : start[i] ? '0' : '') : y))); if (pickedAt === i) setPicked(null); }} /></label>
          {splits[i].extra > 0 && <p className={s.better}>Only {cash(splits[i].moves)} can move without health questions. The other {cash(splits[i].extra)} is new coverage and needs underwriting, so it isn’t in this price.</p>}
          {ok ? <>
            <strong>{cents(ok.monthly)}<small>/mo added</small></strong>
            <dl>{brief === 'term' ? <div><dt>New monthly total</dt><dd>Get it from AIL</dd></div>
                : <div><dt>{p.payment == null && p.estimate != null ? 'Estimated total' : 'New monthly total'}</dt><dd>{p.payment != null ? cents(p.payment + ok.monthly) : p.estimate != null ? `About ${cents(p.estimate + ok.monthly)}` : 'Ask what they pay now'}</dd></div>}
              {!p.check.length && <div><dt>New whole life total</dt><dd>{cash(p.wl + ok.amount)}</dd></div>}
              {ok.nextAge != null && <div><dt>At {age! + 1}</dt><dd>{cents(ok.nextAge)}/mo</dd></div>}
              <div><dt>Plan</dt><dd>{ok.plan}</dd></div></dl>
            {ok.better && <p className={s.better}>{cash(ok.better.amount)} costs less than {cash(ok.amount)}: {cents(ok.better.monthly)} a month.</p>}
            <button type="button" className="btn sm" aria-pressed={pickedAt === i} onClick={() => setPicked(pickedAt === i ? null : i)}>{pickedAt === i ? 'Picked ✓' : 'They picked this'}</button>
          </> : x && 'why' in x ? <p className={s.better}>{x.graded ? 'Senior graded plan. Not priced here.' : x.why}</p> : null}
        </div>; })}</div>}
      {brief !== 'term' && age != null && age >= 60 && adds.some(a => a > 0 && a < 35_000) && <p className={s.check} role="note"><b>New coverage under $35,000 is graded.</b> {GRADED_NOTE}</p>}
      {good.some(Boolean) && <p className={s.hint}>2025 rate book, monthly bank draft, no riders.{brief === 'term' ? ' The term that moves comes off the old premium, so the two can’t be added together.'
        : p.payment == null && p.estimate != null ? ` The estimate uses the annual or plan premium on file. Check what ${p.first} really pays before you say a total.` : ''}</p>}
    </div>

    <div className={s.bar}>
      <div className={s.seg} role="group" aria-label="Show">{([['script', 'Phone script'], ['brief', `${BRIEF_NAME[brief]} brief`], ['every', 'Every call']] as const).map(([k, label]) =>
        <button type="button" key={k} aria-pressed={view === k} onClick={() => setView(k)}>{label}</button>)}</div>
      {(view === 'every' || (view === 'script' && brief !== 'term')) && <label className={s.clear}><input type="checkbox" checked={cleared} onChange={e => setCleared(e.target.checked)} /> Underwriting bot cleared {p.first}</label>}
    </div>

    {view !== 'script' && p.verify.length > 0 && <div className={s.ask}><b>Check first</b><ul>{p.verify.map(x => <li key={x}>{x}</li>)}</ul></div>}
    {child ? <p className={s.stop} role="note"><b>{p.first} is under 18. Talk with the owner of the policy.</b></p> : view === 'script' ? <>
      {script.ask.length > 0 && <div className={s.ask}><b>Before you can say every line</b><ul>{script.ask.map(x => <li key={x}>{x}</li>)}</ul></div>}
      <ol className={s.script}>{script.lines.map((l, i) => <li key={l.part + i}><b>{l.part}</b><div><Say text={l.say} />{l.notes.map(n => <small key={n} className={s.note}>{n}</small>)}</div></li>)}</ol>
    </> : view === 'brief' ? <>
      {showsExample(brief, p) && <p className={s.check} role="note"><b>Teaching example.</b> The amounts and coverage below aren’t {p.first}’s. Use it to study, not to read out.</p>}
      {p.graded && <p className={s.check} role="note"><b>Graded plan on file.</b> {GRADED_NOTE}</p>}
      <Text blocks={briefText(brief, p, cleared, funeral)} />
      {brief === 'adb' && <details className={s.more}><summary>Longer way to teach the match</summary><Text blocks={briefText('adbLong', p)} /></details>}
    </> : <><Text blocks={briefText('everyCall', p, cleared)} /><Text blocks={briefText('everyObjections', p)} /></>}
    {final && <div className={s.fine}>{FINE_PRINT.map(x => <p key={x}>{x}</p>)}</div>}
  </>;
}

/** Spoken words stay plain; [bracketed] parts are things to do. */
function Say({ text }: { text: string }) {
  return <p>{text.split(/(\[[^\]]+\])/).filter(Boolean).map((x, i) => (x.startsWith('[') ? <em key={i}>{x.slice(1, -1)}</em> : x))}</p>;
}
function Text({ blocks }: { blocks: Block[] }) {
  return <div className={s.text}>{blocks.map((b, i) => {
    if ('table' in b) { const [head, ...rows] = b.table; return <div key={i} className={head.length > 2 ? s.wide : s.pairs}><table><thead><tr>{head.map(h => <th key={h} scope="col">{h}</th>)}</tr></thead>
      <tbody>{rows.map(r => <tr key={r[0]}>{r.map((x, j) => (j ? <td key={j}>{x}{notesFor(x).map(n => <small key={n} className={s.note}>{n}</small>)}</td> : <th key={j} scope="row">{x}</th>))}</tr>)}</tbody></table></div>; }
    if ('list' in b) return <ul key={i}>{b.list.map(x => <li key={x}>{x}</li>)}</ul>;
    if ('t' in b) return <h4 key={i}>{b.t}</h4>;
    const m = b.p.match(/^([^:.]{3,30}):\s(.+)$/s);
    return b.p === 'Avoid' || b.p.endsWith(':') ? <h4 key={i}>{b.p.replace(/:$/, '')}</h4> : <p key={i}>{m ? <><b>{m[1]}:</b> {m[2]}</> : b.p}</p>;
  })}</div>;
}
