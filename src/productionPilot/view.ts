// One reading of the pilot for every screen (T-030). The Production page, the Home card and the Today line all take the
// same queue from here, so they can't disagree. Home and Today only link to it. Nothing becomes a task.
import { dayOf, dayText, daysBetween, monthText, usd, weekday } from './basics';
import { hasData, KINDS, orphans, peopleOf, TAGS, type Doc, type Item, type Kind, type Policy, type Tag } from './doc';
import { explained, icmMonths, liveCredits, monthView, personCredit, type Explained, type MonthView } from './icm';
import { modNow } from './mod';
import { closesFrom, type Close, type Insured, type SaleFact } from './sales';

export type Urgency = 'overdue' | 'today' | 'soon' | 'later' | 'none';
const RANK: Record<Urgency, number> = { overdue: 0, today: 1, soon: 2, later: 3, none: 4 };
const KIND_RANK: Record<Kind | 'icm', number> = { note: 0, form: 0, conservation: 1, mod: 2, underwriter: 3, eapp: 4, delivery: 5, manual: 6, icm: 7 };
export function urgency(due: string | null, today: string): Urgency {
  if (!due) return 'none';
  const n = daysBetween(today, due);
  return n < 0 ? 'overdue' : n === 0 ? 'today' : n < 3 ? 'soon' : 'later';   // PROPOSED: "soon" is the next 2 days, as on the Production preview
}
export function dueText(due: string | null, today: string) {
  if (!due) return 'No due date';
  const n = daysBetween(today, due);
  return n < 0 ? `${-n} ${n === -1 ? 'day' : 'days'} overdue` : n === 0 ? 'Due today' : n === 1 ? 'Due tomorrow' : n < 7 ? `Due ${weekday(due)}` : `Due ${dayText(due)}`;
}

/** One line of the queue: a tracked item, or the reminder to look for an approved sale in ICM. */
export interface Row { key: string; kind: Kind | 'icm'; item: Item | null; insuredId: string | null; name: string; policy: Policy | null; title: string; text: string; next: string; due: string | null; urgency: Urgency; /** Waiting with a date close, a step that may have gone through, or one recorded before the MOD changed. */ warn: string | null }
/** Something only George can settle. It never counts as an action. */
export interface Check { key: string; title: string; text: string; insuredId: string | null;
  fix: null | { do: 'match'; insuredId: string; choices: { spot: string; label: string }[] } | { do: 'separate'; spot: string } | { do: 'renamed'; spot: string; insuredId: string; was: string; now: string } | { do: 'again'; spot: string } | { do: 'policy'; id: string } | { do: 'credit'; id: string; choices: string[] } | { do: 'item'; id: string } }

export interface Pilot {
  today: string; closes: Close[]; people: Map<string, Insured>; held: Map<string, Insured>; doc: Doc;
  todo: Row[]; waiting: Row[]; checks: Check[]; done: Item[]; months: string[]; unreadable: number;
}
export const heldOf = (closes: Close[]) => new Map(closes.flatMap(c => c.insureds.filter(i => !i.id).map(i => [i.spot, i] as [string, Insured])));
export const policiesOf = (d: Doc, insuredId: string) => Object.values(d.policies).filter(p => p.insuredId === insuredId).sort((a, b) => a.number.localeCompare(b.number));

const NEXT: Record<Kind, string> = { note: 'Answer in the same AWS note', form: 'Send the form, then answer the AWS note', mod: 'Open the MOD and say what it asks for', conservation: 'Work the Conservation item', delivery: 'Finish the delivery requirement', underwriter: 'Follow up on the AWS note', eapp: 'Fix it in eApp', manual: 'Your own follow-up' };
const byDue = (a: Row, b: Row) => RANK[a.urgency] - RANK[b.urgency] || (a.due ?? '9').localeCompare(b.due ?? '9') || KIND_RANK[a.kind] - KIND_RANK[b.kind] || a.key.localeCompare(b.key);

export function buildPilot(p: { doc: Doc; facts: SaleFact[]; unreadable: number; now: number; tz: string }): Pilot {
  const { doc, tz } = p, today = dayOf(p.now, tz), closes = closesFrom(p.facts, doc, tz), people = peopleOf(closes), held = heldOf(closes);
  const nameOf = (id: string | null, who = '') => (id ? people.get(id)?.name ?? doc.labels[id]?.name : who) || 'Not matched yet';
  const row = (i: Item): Row => {
    const w = i.state === 'waiting', step = i.kind === 'mod' ? modNow(doc, i, i.insuredId ? nameOf(i.insuredId) : '', today) : null, check = i.reply?.check ?? null, u = urgency(i.due, today);
    return { key: i.id, kind: i.kind, item: i, insuredId: i.insuredId, name: nameOf(i.insuredId, i.who), policy: i.policyId ? doc.policies[i.policyId] ?? null : null,   // only what George saved. A policy added later is never assumed
      title: `${KINDS[i.kind].label}${i.ref ? ` ${i.ref}` : ''}`, text: i.text,
      next: w && step?.next !== 'moved' ? (KINDS[i.kind].by ? `Waiting on ${KINDS[i.kind].by}` : 'Waiting') : step?.text ?? NEXT[i.kind], due: i.due, urgency: u,
      warn: step?.next === 'find' || step?.next === 'moved' ? step.text : !w ? null : u === 'overdue' || u === 'today' || u === 'soon' ? `${dueText(i.due, today)}, no answer yet` : check && check <= today ? `Check back today${check < today ? `, planned for ${dayText(check)}` : ''}` : null };
  };
  const items = Object.values(doc.items), todo = items.filter(i => i.state === 'open').map(row);
  for (const [id, i] of people) {   // approved, and nothing about ICM on file: look for it. George's own mark or a matched row answers it
    const t = doc.tracks[id], sga = t?.stages.sga;
    if (sga && !t.tags.showing && !t.tags.netted && !t.tags.withdrawn && !t.tags.canceled && !personCredit(doc, id).length)
      todo.push({ key: `icm|${id}`, kind: 'icm', item: null, insuredId: id, name: i.name, policy: null, title: 'Look in ICM', text: `SGA approved ${dayText(sga.day)}. Nothing recorded from ICM yet.`, next: 'Check ICM Weekly Submit', due: null, urgency: 'none', warn: null });
  }
  return { today, closes, people, held, doc, todo: todo.sort(byDue), waiting: items.filter(i => i.state === 'waiting').map(row).sort((a, b) => Number(!a.warn) - Number(!b.warn) || byDue(a, b)), done: items.filter(i => i.state === 'done').sort((a, b) => b.answer!.at - a.answer!.at),
    checks: checksFor(doc, closes, people, held, p.unreadable, tz), months: icmMonths(doc), unreadable: p.unreadable };
}

const saleText = (i: Pick<Insured, 'name' | 'original' | 'at'>, tz: string) => `${i.name}, ${usd(i.original)} sold ${dayText(dayOf(i.at, tz))}`;
function checksFor(doc: Doc, closes: Close[], people: Map<string, Insured>, held: Map<string, Insured>, unreadable: number, tz: string): Check[] {
  const out: Check[] = [], free = [...[...people].filter(([id]) => !hasData(doc, id)).map(([, i]) => i), ...[...held.values()].filter(i => i.hold === 'twins')], seen = new Set<string>();
  if (unreadable) out.push({ key: 'unreadable', title: `${unreadable} saved ${unreadable === 1 ? 'sale' : 'sales'} could not be read`, text: 'They are missing a date, a contact or an amount, so they are not in the totals here.', insuredId: null, fix: null });
  for (const i of held.values()) {
    if (i.hold === 'twins') out.push({ key: `twins|${i.spot}`, title: `Confirm ${i.name}`, text: `More than one ${i.spouse ? 'spouse' : 'person'} is saved on this sale. Confirm ${i.name} (${usd(i.original)}) is a separate person before tracking a policy.`, insuredId: null, fix: { do: 'separate', spot: i.spot } });
    if (i.hold === 'clash') out.push({ key: `clash|${i.spot}`, title: 'Two sales claim one record', text: `Does the saved record belong to ${saleText(i, tz)}?`, insuredId: null, fix: { do: 'match', insuredId: i.claims!, choices: [{ spot: i.spot, label: saleText(i, tz) }] } });
    if (i.hold === 'copies' && !seen.has(i.spot)) { seen.add(i.spot); out.push({ key: `copies|${i.spot}`, title: `${i.name} is saved twice in Dispatch`, text: i.counted || [...closes.flatMap(c => c.insureds)].some(x => x.spot === i.spot && x.counted) ? 'It is counted once here. Home counts both until you remove one in Results. Tracking is held until then.' : 'The two entries don\u2019t match, so neither is counted here. Home counts both. Fix it in Results.', insuredId: null, fix: null }); }
    if (i.hold === 'renamed') { const was = doc.labels[i.claims!].name; out.push({ key: `renamed|${i.spot}`, title: `${was} is now ${i.name} in Dispatch`, text: `Same contact and time, different name. ${was}\u2019s policies, MODs, marks and ICM rows stay on hold under ${was} until you say who this is.`, insuredId: i.claims!, fix: { do: 'renamed', spot: i.spot, insuredId: i.claims!, was, now: i.name } }); }
  }
  for (const c of closes) for (const i of c.insureds) if (i.hold === 'noMain') out.push({ key: `alone|${i.spot}`, title: `${i.name} is a spouse sale without its main sale`, text: 'The amount counts, but not as a close. Check it in Results.', insuredId: i.id, fix: null });
  const claimed = new Set([...held.values()].map(i => i.claims));
  for (const id of orphans(doc, people)) if (!claimed.has(id)) {
    const was = doc.labels[id], close = (i: Insured) => Number(i.contactId === was.contactId) * 2 + Number(i.name.toLowerCase() === was.name.toLowerCase());
    // likely ones first. The list is a suggestion. Nothing is matched until George picks
    const choices = [...free].sort((a, b) => close(b) - close(a) || Math.abs(a.at - was.soldAt) - Math.abs(b.at - was.soldAt)).slice(0, 8).map(i => ({ spot: i.spot, label: saleText(i, tz) }));
    out.push({ key: `orphan|${id}`, title: `${was.name}\u2019s sale moved or was removed in Dispatch`, text: `You kept notes on a ${usd(was.original)} sale. Pick the sale they belong to now. Nothing is matched for you.`, insuredId: id, fix: choices.length ? { do: 'match', insuredId: id, choices } : null });
  }
  for (const c of closes) for (const i of c.insureds) if (i.again && i.id) out.push({ key: `again|${i.spot}`, title: `${i.name} looks entered twice`, text: `Two sales of ${usd(i.original)} within a day. Both are counted. If one is a repeat, remove it in Results.`, insuredId: i.id, fix: { do: 'again', spot: i.spot } });
  for (const x of Object.values(doc.policies)) if (!x.insuredId) out.push({ key: `policy|${x.id}`, title: `Policy ${x.number} is not matched`, text: 'Pick the person it is for. A name or an amount alone is not proof.', insuredId: null, fix: { do: 'policy', id: x.id } });
  for (const c of liveCredits(doc)) if (!c.policyId) out.push({ key: `credit|${c.id}`, title: `ICM row of ${usd(c.net)} is not on a policy`, text: `${c.maybe.length > 1 ? `It could be ${c.maybe.map(m => doc.policies[m]?.number).join(' or ')}. ` : ''}It counts on none until you confirm. The ICM total already includes it.`, insuredId: null, fix: { do: 'credit', id: c.id, choices: c.maybe } });
  for (const i of Object.values(doc.items)) if (!i.insuredId && i.state !== 'done') out.push({ key: `item|${i.id}`, title: `${KINDS[i.kind].label}${i.ref ? ` ${i.ref}` : ''} is not matched to a sale`, text: `You wrote: ${i.who}. It stays in the queue either way.`, insuredId: null, fix: { do: 'item', id: i.id } });
  return out;
}

/** The plain status for one person. Money and open work are said side by side, never netted against each other. */
export function statusOf(p: Pilot, id: string): { text: string; base: string; tone: 'bad' | 'warn' | 'good' | 'info' | 'quiet' } {
  const t = p.doc.tracks[id], has = (x: Tag) => !!t?.tags[x], rows = personCredit(p.doc, id);
  const open = Object.values(p.doc.items).filter(i => i.insuredId === id && i.state !== 'done');
  const words = [...new Set(open.map(i => (i.kind === 'mod' ? 'MOD' : i.kind === 'conservation' ? 'Conservation' : i.kind === 'manual' ? 'follow-up' : 'AWS note')))];
  const first = (['canceled', 'withdrawn', 'nsf', 'netted', 'showing'] as Tag[]).find(has), base = first ? TAGS.find(x => x.id === first)!.label : rows.length ? 'ICM row matched' : t?.stages.uploaded ? 'Uploaded' : t?.stages.sga ? 'SGA approved' : t?.stages.cleared ? 'AWS notes cleared' : t?.stages.submitted ? 'In AWS' : 'Sold in Dispatch';
  const text = [base, p.people.get(id)?.noProdAt ? 'No prod' : '', words.length ? `${words.join(' and ')} open` : ''].filter(Boolean).join(' \u00b7 ');
  return { text, base, tone: first === 'canceled' || first === 'withdrawn' || first === 'nsf' ? 'bad' : words.length ? 'warn' : first ? 'good' : base === 'Sold in Dispatch' ? 'quiet' : 'info' };
}

export type Filter = 'todo' | 'waiting' | 'checks' | 'sales';
export interface Summary { overdue: number; dueToday: number; open: number; people: number; waiting: number; warn: Row[]; checks: number; next: Row | null; tone: 'overdue' | 'today' | 'later' | 'clear'; title: string; detail: string; filter: Filter; icm: MonthView | null }
/** What Home and Today show. Both read this one result. */
export function summarize(p: Pilot): Summary {
  const n = (u: Urgency) => p.todo.filter(r => r.urgency === u).length, overdue = n('overdue'), dueToday = n('today'), warn = p.waiting.filter(r => r.warn), icm = p.months[0] ? monthView(p.doc, p.months[0]) : null;
  const say = [overdue && `${overdue} overdue`, dueToday && `${dueToday} due today`].filter(Boolean).join(', '), open = p.todo.length;
  const title = say || (open ? `${open} open, none due today` : p.checks.length ? 'Nothing due. Something needs confirming' : p.waiting.length ? 'Nothing for you to do. Waiting on answers' : 'Nothing open in what you entered');
  const detail = [p.waiting.length && `${p.waiting.length} waiting${warn.length ? `, ${warn.length} with a date close` : ''}`, p.checks.length && `${p.checks.length} to confirm`].filter(Boolean).join(' \u00b7 ');
  return { overdue, dueToday, open, people: new Set(p.todo.map(r => r.insuredId ?? r.name)).size, waiting: p.waiting.length, warn, checks: p.checks.length, next: p.todo[0] ?? null,
    tone: overdue ? 'overdue' : dueToday || warn.length ? 'today' : open || p.checks.length || p.waiting.length ? 'later' : 'clear', title, detail, filter: open ? 'todo' : p.checks.length ? 'checks' : p.waiting.length ? 'waiting' : 'todo', icm };
}

/** Everything the ICM panel says, with its own month and date on it. */
export function icmPanel(p: Pilot, month: string): { view: MonthView; net: Explained | null; label: string } {
  return { view: monthView(p.doc, month), net: explained(p.doc, month, 'net'), label: monthText(month) };
}
