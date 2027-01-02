// Every change George can make in the pilot (T-030), checked in one place on the server. A command either gives a new
// document or says why not. It never touches a sale, a contact, Today, or anything outside the pilot's own document.
import { z } from 'zod';
import { dayText, isDay, isMonth, MAX_CENTS, monthText, same, tidy, usd } from './basics';
import { emptyDoc, KINDS, labelOf, orphans, PARTS, STAGES, TAGS, hasData, type Credit, type Doc, type Item, type Kind, type Policy, type Report, type Stage, type Tag, type Track } from './doc';
import { checkReport, lookalikes, monthView, type MonthView, type Warning } from './icm';
import { amountDue, amountMoved, astray, codNow, coversOf, draftStale, isRef, letterHolds, missingFor, nameOn, NEEDS, newWork, noteDone, ownerOf, ownerText, owns, refKey, sharedProof, stepped, unsettled, type ModWork, type Need, type Sent } from './mod';
import type { Insured } from './sales';

const text = (max: number) => z.string().trim().max(max), need = (max: number) => text(max).min(1), id = z.string().min(1).max(200);
const day = z.string().refine(isDay, 'Pick a real date'), month = z.string().refine(isMonth, 'Pick the ICM month'), cents = z.number().int().min(-MAX_CENTS).max(MAX_CENTS);
const ids = <T extends string>(xs: readonly { id: T }[]) => z.enum(xs.map(x => x.id) as [T, ...T[]]);
const kind = z.enum(Object.keys(KINDS) as [Kind, ...Kind[]]);

const asks = z.enum(Object.keys(NEEDS) as [Need, ...Need[]]), owed = z.number().int().min(0).max(MAX_CENTS).nullable(), form = z.enum(['none', 'have', 'missing']), step = z.enum(['arc', 'note']);

export const Command = z.discriminatedUnion('do', [
  z.strictObject({ do: z.literal('report'), month, asOf: day, gross: cents.nullable(), net: cents.nullable(), note: text(300) }),
  z.strictObject({ do: z.literal('reportVoid'), id, why: need(200) }),
  z.strictObject({ do: z.literal('credit'), month, run: day, ref: text(60), gross: cents, net: cents, policyId: id.nullable(), maybe: z.array(id).max(20), note: text(300), separate: z.boolean() }),
  z.strictObject({ do: z.literal('creditFix'), id, gross: cents, net: cents, why: need(200), separate: z.boolean() }),
  z.strictObject({ do: z.literal('creditMove'), id, policyId: id.nullable() }),
  z.strictObject({ do: z.literal('creditVoid'), id, why: need(200) }),
  z.strictObject({ do: z.literal('policy'), number: need(40), app: text(40), writer: text(40), insuredId: id.nullable(), zeros: z.boolean() }),
  z.strictObject({ do: z.literal('policyLink'), id, insuredId: id.nullable() }),
  z.strictObject({ do: z.literal('stage'), insuredId: id, stage: ids<Stage>(STAGES), day: day.nullable(), note: text(200) }),
  z.strictObject({ do: z.literal('tag'), insuredId: id, tag: ids<Tag>(TAGS), day: day.nullable(), note: text(200) }),
  z.strictObject({ do: z.literal('item'), kind, insuredId: id.nullable(), policyId: id.nullable(), who: text(80), ref: text(60), text: need(400), opened: day.nullable(), due: day.nullable(), /** MOD only, and only what George picked. */ mod: z.strictObject({ need: asks, amount: owed }).optional() }),
  z.strictObject({ do: z.literal('itemEdit'), id, text: need(400), ref: text(60), due: day.nullable(), insuredId: id.nullable() }),
  z.strictObject({ do: z.literal('itemReply'), id, day, what: need(400), check: day.nullable() }),
  z.strictObject({ do: z.literal('itemDone'), id, day, proof: need(400), /** George ticked that underwriting or home office confirmed it. The name stays, so a page left open during a release still works. */ carrier: z.boolean() }),
  z.strictObject({ do: z.literal('itemOpen'), id, day, why: need(400), due: day.nullable() }),
  z.strictObject({ do: z.literal('itemListed'), id, on: z.boolean(), day }),
  z.strictObject({ do: z.literal('modAsk'), id, need: asks, amount: owed, policyId: id.nullable() }),
  z.strictObject({ do: z.literal('modLetter'), id, policy: need(40), insured: need(80), ref: need(60), need: asks, amount: owed, due: day.nullable(), same: z.boolean() }),
  z.strictObject({ do: z.literal('modCod'), id, status: z.enum(['pending', 'issued', 'other', '']), statusDay: day.nullable(), accepted: z.boolean(), callDay: day.nullable(), who: text(80), relation: text(60), recode: form, bank: form }),
  z.strictObject({ do: z.literal('modDraft'), id, text: text(1500) }),
  z.strictObject({ do: z.literal('modSent'), id, step, day, ref: text(60), sure: z.boolean(), check: day.nullable(), /** He already did it, and wants it recorded with things still missing. */ anyway: z.boolean() }),
  z.strictObject({ do: z.literal('modFound'), id, sent: id, day, went: z.boolean(), ref: text(60), proof: need(400), check: day.nullable() }),
  z.strictObject({ do: z.literal('modOwner'), id, day, /** The step was for the MOD as it is now. False: it was for what the MOD was before. */ here: z.boolean(), proof: need(400) }),
  z.strictObject({ do: z.literal('modCodAgain'), id, day, stands: z.boolean(), proof: need(400) }),
  z.strictObject({ do: z.literal('match'), spot: id, insuredId: id }),
  z.strictObject({ do: z.literal('separate'), spot: id }),
]);
export type Command = z.infer<typeof Command>;
/** ICM numbers are always shown first and saved second. */
export const NEEDS_PREVIEW: Command['do'][] = ['report', 'reportVoid', 'credit', 'creditFix', 'creditMove', 'creditVoid'];

export interface Ctx { now: number; today: string; people: Map<string, Insured>; /** People still held, by the spot they sit in. */ held: Map<string, Insured>; newId: string }
export type Outcome = { ok: true; doc: Doc; says: string } | { ok: false; error: string };
class No extends Error {}
const no = (why: string): never => { throw new No(why); };
const past = (d: string, c: Ctx, what = 'That date') => { if (d > c.today) no(`${what} is in the future.`); };

/** The person, who must be on a current sale. First use also remembers what Dispatch said about them. */
function person(d: Doc, c: Ctx, insuredId: string): Insured {
  const p = c.people.get(insuredId) ?? no('That person is not on a current Dispatch sale. Reload, then confirm the match.');
  if (!own(d.labels, insuredId) || !hasData(d, insuredId)) d.labels[insuredId] = labelOf(p);
  return p;
}
const own = <T>(part: Record<string, T>, x: string): T | undefined => (Object.hasOwn(part, x) ? part[x] : undefined);
const policy = (d: Doc, x: string) => own(d.policies, x) ?? no('That policy is not saved here.');
const item = (d: Doc, x: string) => own(d.items, x) ?? no('That item is not saved here.');
const nextSeq = (xs: Record<string, { seq: number }>) => Math.max(0, ...Object.values(xs).map(x => x.seq)) + 1;
const nameFor = (d: Doc, c: Ctx, insuredId: string | null) => (insuredId ? c.people.get(insuredId)?.name ?? d.labels[insuredId]?.name : null) ?? 'someone not matched yet';
const clean = (t: Track) => !Object.keys(t.stages).length && !Object.keys(t.tags).length;
const PART_NO = (s: string) => s.replace(/^0+/, '');

export function run(doc: Doc, x: Command, c: Ctx): Outcome {
  const d: Doc = structuredClone(doc);
  try {
    const says = act(d, x, c), had = new Set(pairs(Object.values(doc.items), itemKey).map(([a, b]) => pairKey(a, b))), twin = pairs(Object.values(d.items), itemKey).find(([a, b]) => !had.has(pairKey(a, b)));
    if (twin) no(`${what(twin[1])} is already tracked for this policy. Open it instead.`);   // adding, editing and moving all read the number the same way. Two already saved alike can still be worked on
    return { ok: true, says, doc: d };
  } catch (e) { if (e instanceof No) return { ok: false, error: e.message }; throw e; }
}

function act(d: Doc, x: Command, c: Ctx): string {
  switch (x.do) {
    case 'report': {
      const r = checkReport(d, x, c.today);
      if (!r.ok) return no(r.error);
      d.reports[c.newId] = { id: c.newId, month: x.month, asOf: x.asOf, ...r.row, note: x.note, seq: nextSeq(d.reports), at: c.now, voided: null };
      return `${r.replaces ? 'Corrected' : 'Saved'} the ${dayText(x.asOf)} ICM report for ${monthText(x.month)}: gross ${usd(r.row.gross)}, net ${usd(r.row.net)}`;
    }
    case 'reportVoid': {
      const r = own(d.reports, x.id) ?? no('That report is not saved here.');
      if (r.voided) no('That report was already removed.');
      r.voided = { at: c.now, why: x.why };
      return `Removed the ${dayText(r.asOf)} ICM report for ${monthText(r.month)}: ${x.why}`;
    }
    case 'credit': {
      past(x.run, c, 'That run date');
      if (x.gross === 0 && x.net === 0) no('That row is zero, so it explains nothing. Record what happened as a mark or a MOD.');
      if (x.policyId) policy(d, x.policyId);
      x.maybe.forEach(p => policy(d, p));
      const { sameRef, alike } = lookalikes(d, x);
      if (sameRef) no(sameRef.gross === x.gross && sameRef.net === x.net ? `ICM row ${sameRef.ref} is already saved${sameRef.policyId ? ` on policy ${d.policies[sameRef.policyId]?.number}` : ''}. One row counts on one policy only. Move it instead of adding it again.`
        : `ICM row ${sameRef.ref} is already saved with other amounts. Correct that row instead.`);
      if (alike.length && !x.separate) twice(d, alike[0]);
      const on = x.policyId;   // null when more than one policy could own it: it sits on none until George says which
      d.credits[c.newId] = { id: c.newId, month: x.month, run: x.run, ref: x.ref, gross: x.gross, net: x.net, policyId: on, maybe: on ? [] : [...new Set(x.maybe)], note: x.note, seq: nextSeq(d.credits), at: c.now, voided: null, was: [], ...(alike.length ? { separateFrom: alike.map(o => o.id) } : {}) };
      return `Saved an ICM row, ${usd(x.net, true)} net on ${dayText(x.run)}, ${on ? `on policy ${d.policies[on].number}` : 'held until its policy is confirmed'}`;
    }
    case 'creditFix': {
      const r = credit(d, x.id);
      if (r.gross === x.gross && r.net === x.net) no('Those are the amounts already saved.');
      if (x.gross === 0 && x.net === 0) no('A row of zero explains nothing. Remove the row instead.');
      const { alike } = lookalikes(d, { ...r, gross: x.gross, net: x.net }, r.id);
      if (alike.length && !x.separate) twice(d, alike[0]);
      wereTwo(d, r); r.was.push({ gross: r.gross, net: r.net, at: c.now, why: x.why }); r.gross = x.gross; r.net = x.net;
      if (alike.length) r.separateFrom = [...new Set([...(r.separateFrom ?? []), ...alike.map(o => o.id)])];
      return `Corrected an ICM row to ${usd(x.gross)} gross, ${usd(x.net)} net: ${x.why}`;
    }
    case 'creditMove': {
      const r = credit(d, x.id);
      if (r.policyId === x.policyId) no('It is already there.');
      const from = r.policyId ? policy(d, r.policyId).number : null;
      r.policyId = x.policyId ? policy(d, x.policyId).id : null; r.maybe = [];
      return `ICM row of ${usd(r.net)} net ${from ? `moved from policy ${from} ` : ''}${r.policyId ? `now on policy ${policy(d, r.policyId).number}` : 'is held until its policy is confirmed'}`;
    }
    case 'creditVoid': { const r = credit(d, x.id); wereTwo(d, r); r.voided = { at: c.now, why: x.why }; return `Removed an ICM row of ${usd(r.net)} net: ${x.why}`; }
    case 'policy': {
      const all = Object.values(d.policies), had = all.find(p => p.number === x.number);
      if (had) no(`Policy ${x.number} is already saved for ${nameFor(d, c, had.insuredId)}. One policy belongs to one person.`);
      const near = all.find(p => PART_NO(p.number) === PART_NO(x.number));
      if (near && !x.zeros) no(`Policy ${near.number} differs only by leading zeros. If it is a different policy, say so.`);
      if (x.insuredId) person(d, c, x.insuredId);
      d.policies[c.newId] = { id: c.newId, number: x.number, app: x.app, writer: x.writer, insuredId: x.insuredId, at: c.now } satisfies Policy;
      return x.insuredId ? `Policy ${x.number} linked to ${nameFor(d, c, x.insuredId)}` : `Policy ${x.number} saved and held until you confirm who it is for`;
    }
    case 'policyLink': {
      const p = policy(d, x.id);
      if (p.insuredId === x.insuredId) no('It is already linked that way.');
      if (x.insuredId) person(d, c, x.insuredId);
      // work filed on this policy goes where the policy goes, so an item is never left on the wrong person
      const was = nameFor(d, c, p.insuredId);
      for (const i of Object.values(d.items)) if (i.policyId === p.id) { i.insuredId = x.insuredId; i.who = x.insuredId ? '' : `${was}, policy ${p.number}`.slice(0, 80); follow(d, i, c); }
      p.insuredId = x.insuredId;
      return x.insuredId ? `Policy ${p.number} linked to ${nameFor(d, c, x.insuredId)}` : `Policy ${p.number} held until you confirm who it is for`;
    }
    case 'stage': case 'tag': {
      const p = person(d, c, x.insuredId), t: Track = d.tracks[x.insuredId] ?? { stages: {}, tags: {} };
      if (x.day) past(x.day, c);
      const isStage = x.do === 'stage', bag = (isStage ? t.stages : t.tags) as Record<string, unknown>, key = isStage ? x.stage : x.tag;
      const name = isStage ? STAGES.find(s => s.id === key)!.label : TAGS.find(s => s.id === key)!.label;
      if (!x.day && !bag[key]) no('There is nothing to take off.');
      if (x.day) bag[key] = { day: x.day, note: x.note, at: c.now }; else delete bag[key];
      if (clean(t)) delete d.tracks[x.insuredId]; else d.tracks[x.insuredId] = t;
      return x.day ? `${p.name}: ${name}, ${dayText(x.day)}` : `${p.name}: took off ${name}`;
    }
    case 'item': {
      if (x.insuredId) person(d, c, x.insuredId);
      const p = x.policyId ? policy(d, x.policyId) : null;
      if (p && p.insuredId !== x.insuredId) no('That policy belongs to someone else, or is not confirmed yet.');
      if (!x.insuredId && !x.who) no('Say who it is for, so it can be matched later.');
      if (x.opened) past(x.opened, c, 'The opened date');
      if (x.mod && x.kind !== 'mod') no('Only a MOD has steps.');
      d.items[c.newId] = { id: c.newId, kind: x.kind, insuredId: x.insuredId, policyId: x.policyId, who: x.insuredId ? '' : x.who, ref: x.ref, text: x.text, opened: x.opened, due: x.due, state: 'open', at: c.now, reply: null, answer: null, listed: null, past: [], ...(x.mod ? { mod: newWork(x.mod) } : {}) } satisfies Item;
      return `Added ${KINDS[x.kind].label}${x.ref ? ` ${x.ref}` : ''} for ${x.insuredId ? nameFor(d, c, x.insuredId) : x.who}`;
    }
    case 'itemEdit': {
      const i = item(d, x.id);
      if (x.insuredId !== i.insuredId) {
        if (i.policyId) no('Move the policy first. This item sits on it.');
        if (x.insuredId) person(d, c, x.insuredId); else no('Pick who it is for.');
      }
      const next = { ...i, text: x.text, ref: x.ref, due: x.due, insuredId: x.insuredId, who: x.insuredId ? '' : i.who };
      if (same(next, i)) no('Nothing changed.');
      d.items[x.id] = next; follow(d, next, c);
      return `Edited ${what(i)} for ${nameFor(d, c, x.insuredId)}`;
    }
    case 'itemReply': {
      const i = item(d, x.id); past(x.day, c);
      if (i.state === 'done') no('This one is already closed.');
      if (unsettled(i)) no('First say what happened with the step you were not sure about.');
      if (stepped(i) && i.state === 'open') no('Record the COD or the note as its own step. It moves to Waiting after the note.');
      if (i.reply && i.state === 'waiting') i.past.push({ what: `You did: ${i.reply.what}`, day: i.reply.day, at: i.reply.at });
      i.reply = { day: x.day, what: x.what, check: x.check, at: c.now }; i.state = 'waiting';
      return `${what(i)} for ${nameFor(d, c, i.insuredId)}: your part is done, waiting for an answer`;
    }
    case 'itemDone': {
      const i = item(d, x.id); past(x.day, c);
      if (i.state === 'done') no('This one is already closed.');
      if (KINDS[i.kind].by && !x.carrier) no(`Only close it when ${KINDS[i.kind].by} confirmed it. A reply you sent, or the item dropping off a list, is not an answer.`);
      i.answer = { day: x.day, proof: x.proof, at: c.now }; i.state = 'done';
      return `Closed ${what(i)} for ${nameFor(d, c, i.insuredId)}: ${x.proof}`;
    }
    case 'itemOpen': {
      const i = item(d, x.id); past(x.day, c);
      if (i.state === 'open') no('This one is already open.');
      if (i.reply) i.past.push({ what: `You did: ${i.reply.what}`, day: i.reply.day, at: i.reply.at });
      if (i.answer) i.past.push({ what: `Closed: ${i.answer.proof}`, day: i.answer.day, at: i.answer.at });
      i.past.push({ what: `Opened again: ${x.why}`, day: x.day, at: c.now });
      i.reply = null; i.answer = null; i.state = 'open'; i.due = x.due;
      if (i.mod) nextRound(i, x.day, c);
      return `Opened ${what(i)} again for ${nameFor(d, c, i.insuredId)}: ${x.why}`;
    }
    case 'itemListed': {
      const i = item(d, x.id); past(x.day, c);
      i.listed = { on: x.on, day: x.day, at: c.now };   // written down only. The state never moves
      return `${what(i)} for ${nameFor(d, c, i.insuredId)}: ${x.on ? 'still on the list' : 'not on the list'} ${dayText(x.day)}. Its status did not change`;
    }
    case 'modAsk': {
      const i = modItem(d, x.id, true), m = i.mod ?? newWork(), next = { ...i, policyId: x.policyId, mod: { ...m, need: x.need, amount: x.amount } };
      if (x.policyId && policy(d, x.policyId).insuredId !== i.insuredId) no('That policy belongs to someone else, or is not confirmed yet.');
      if (x.policyId && !i.insuredId) no('Say who this MOD is for first.');
      if (i.state === 'waiting' && m.need && (x.need !== m.need || x.amount !== m.amount)) no('This one is waiting on home office. If what they ask for changed, open it again first.');
      if (same(next, i)) no('Nothing changed.');
      d.items[i.id] = next; follow(d, next, c);
      return `${what(i)} for ${nameFor(d, c, i.insuredId)}: ${NEEDS[x.need].says.toLowerCase().replace('cod', 'COD').replace('rt99', 'RT99')}${x.amount != null ? `, ${usd(x.amount)} due` : ''}`;
    }
    case 'modLetter': {
      const i = modItem(d, x.id), m = work(i), name = nameOn(d, i, c.people);
      m.letter = { policy: x.policy, insured: x.insured, ref: x.ref, need: x.need, amount: x.amount, due: x.due, same: x.same ? i.insuredId : null, at: c.now };
      const wrong = letterHolds(d, i, name); follow(d, i, c);
      return `Checked the letter for ${what(i)}, ${nameFor(d, c, i.insuredId)}: ${wrong.length ? `${wrong.length} ${wrong.length === 1 ? 'thing does' : 'things do'} not match` : 'it matches'}`;
    }
    case 'modCod': {
      const i = modItem(d, x.id), m = work(i);
      if (m.need !== 'cod') no('This MOD does not ask for a COD.');
      if (!m.letter) no('Check the letter first.');
      if (astray(i).length) no(WHOSE);
      if (x.statusDay) past(x.statusDay, c, 'The day you checked AWS'); if (x.callDay) past(x.callDay, c, 'The day you spoke');
      const { do: _do, id: _id, ...rest } = x;
      m.cod = { ...rest, amount: x.accepted ? m.letter!.amount : null, owner: ownerOf(d, i, nameOn(d, i, c.people)), at: c.now };   // the client said yes to this amount, not to a later one
      return `Saved the COD checklist for ${what(i)}, ${nameFor(d, c, i.insuredId)}`;
    }
    case 'modDraft': {
      const i = modItem(d, x.id), m = work(i);
      const stale = draftStale(i), was = m.drafted, due = amountDue(m), me = ownerOf(d, i, nameOn(d, i, c.people));
      if (m.draft === x.text && !stale) no('Nothing changed.');
      // a corrected MOD number can keep the same words. Another person, policy or amount can't
      if (m.draft && m.draft === x.text && !(was && was.owner.policyId === i.policyId && was.owner.insuredId === i.insuredId && was.amount === due)) no(`That is still the note from before the details changed. Write it for ${ownerText(me)}.`);
      if (m.draft && stale) i.past.push({ what: `Earlier note, never recorded as added${was ? ` (${ownerText(was.owner)})` : ''}: ${m.draft}`.slice(0, 500), day: c.today, at: c.now });
      m.draft = x.text; m.drafted = x.text ? { owner: me, amount: due } : null;
      return `Saved the note draft for ${what(i)}, ${nameFor(d, c, i.insuredId)}`;
    }
    case 'modSent': {
      const i = modItem(d, x.id), m = work(i), arc = x.step === 'arc'; past(x.day, c);
      if (unsettled(i)) no('An earlier one may have gone through. Say what you found first.');
      if (astray(i).length) no(WHOSE);
      if (arc && m.need !== 'cod') no('This MOD does not ask for a COD.');
      const had = codNow(i);
      if (!arc && m.need === 'cod' && !had) no('Record the COD first. The note names its confirmation number.');
      if (arc && had) no(`ARC already confirmed this COD, number ${had.ref}. Only record another if home office asked for a new one.`);
      if (arc && x.sure && !isRef(x.ref)) no('Type the ARC confirmation number. If there isn\u2019t one, say you are not sure.');
      if (arc && x.ref) otherCod(d, i, x.ref, i, [amountDue(m)]);
      const skipped = missingFor(d, i, nameOn(d, i, c.people), x.step, x.day);
      if (skipped.length && !x.anyway) no(`Not ready yet. ${skipped[0]}`);
      m.sent.push({ id: c.newId, step: x.step, round: m.round, day: x.day, state: x.sure ? 'sure' : 'unsure', ref: x.ref, text: arc ? '' : m.draft, amount: arc ? amountDue(m) : null, skipped, at: c.now, owner: ownerOf(d, i, nameOn(d, i, c.people)), moved: [], apart: null, found: null, stands: null, replaced: null });
      if (!arc && x.sure) toWaiting(i, x.day, x.check, c);
      const late = skipped.length ? `. Recorded with ${skipped.length} ${skipped.length === 1 ? 'thing' : 'things'} still missing` : '';
      return `${what(i)} for ${nameFor(d, c, i.insuredId)}: ${arc ? (x.sure ? `COD submitted in ARC, confirmation ${x.ref}` : 'COD may have gone through, find out first') : x.sure ? 'note added in Impact, waiting on home office' : 'note may have saved, find out first'}${late}`;
    }
    case 'modFound': {
      const i = modItem(d, x.id, true), s = i.mod?.sent.find(o => o.id === x.sent) ?? no('That step is not saved here.'), arc = s.step === 'arc'; past(x.day, c);
      if (s.state !== 'unsure') no('That one is already settled.');
      if (x.day < s.day) no('That is before you did it.');
      if (x.went && arc && !isRef(x.ref)) no('Type the ARC confirmation number you found.');
      if (x.went && arc) otherCod(d, i, x.ref, s.owner, coversOf(s));
      s.state = x.went ? 'sure' : 'no'; s.found = { day: x.day, proof: x.proof, at: c.now }; if (x.went && arc) s.ref = x.ref;
      if (x.went && !arc && i.state === 'open' && s.round === i.mod!.round && owns(i, s) && !astray(i).length) toWaiting(i, s.day, x.check, c);
      return `${what(i)} for ${nameFor(d, c, i.insuredId)}: the ${arc ? 'COD' : 'note'} ${x.went ? 'did go through' : 'did not go through'}: ${x.proof}`;
    }
    case 'modOwner': {
      const i = modItem(d, x.id, true), m = work(i), lost = astray(i), to = ownerOf(d, i, nameOn(d, i, c.people)); past(x.day, c);
      if (unsettled(i)) no('An earlier one may have gone through. Say what you found first.');
      if (!lost.length) no('Everything recorded here is already for this MOD.');
      if (lost.some(s => x.day < s.day)) no('That is before you did it.');
      if (x.here && (!i.policyId || !i.insuredId)) no('Tie this MOD to its person and policy first.');
      follow(d, i, c);   // never left waiting on someone else's step, even if an older version of the page moved it
      for (const s of lost) {
        if (!x.here) { s.apart = { day: x.day, proof: x.proof, at: c.now }; continue; }
        if (s.step === 'arc') otherCod(d, i, s.ref, i, coversOf(s), s, s.owner.insuredId);
        s.moved.push({ from: s.owner, day: x.day, proof: x.proof, at: c.now }); s.owner = to;
      }
      if (!x.here) { m.cod = null; m.draft = ''; m.drafted = null; }   // both were about the one before
      follow(d, i, c);
      const which = lost.map(s => (s.step === 'arc' ? `COD ${s.ref}` : 'the note')).join(' and ');
      return `${what(i)} for ${nameFor(d, c, i.insuredId)}: ${which} ${x.here ? 'was for this MOD' : `stays with ${ownerText(lost[0].owner)}`}: ${x.proof}`;
    }
    case 'modCodAgain': {
      if (astray(modItem(d, x.id)).length) no(WHOSE);
      const i = modItem(d, x.id), s = codNow(i) ?? no('There is no confirmed COD on this MOD.'), m = work(i); past(x.day, c);
      if (unsettled(i)) no('An earlier one may have gone through. Say what you found first.');
      if (x.day < s.day) no('That is before the COD.');
      if (x.stands && !amountMoved(i)) no('The amount has not changed, so the COD still counts.');
      if (x.stands) s.stands = { day: x.day, proof: x.proof, amount: m.letter!.amount, at: c.now }; else { s.replaced = { day: x.day, proof: x.proof, at: c.now }; m.cod = null; m.draft = ''; m.drafted = null; }
      return `${what(i)} for ${nameFor(d, c, i.insuredId)}: ${x.stands ? `COD ${s.ref} still counts for ${usd(m.letter!.amount)}` : `home office asked for a new COD in place of ${s.ref}`}: ${x.proof}`;
    }
    case 'match': {   // this sale owns that saved record
      const all = [...c.people.values(), ...c.held.values()], h = all.find(i => i.spot === x.spot) ?? no('That sale is not in Dispatch any more. Reload and try again.'), id = x.insuredId, was = own(d.labels, id)?.name;
      if (h.hold === 'copies') no('Dispatch has this sale saved twice. Fix it in Results first.');
      if (h.claims && h.claims !== id) no(`First say whether ${h.name} is still ${d.labels[h.claims]?.name}.`);
      if (h.claims !== id && !orphans(d, c.people).includes(id)) no('That record is already matched to a sale.');
      if (h.id && h.id !== id && hasData(d, h.id)) no(`${h.name} already has a record of their own. Move it by hand so nothing is mixed up.`);
      for (const o of all) if (o !== h && (o.id === id || o.claims === id)) {   // whoever else could claim it starts a record of their own
        if (o.hold === 'copies') no('Another sale with this record is saved twice. Fix it in Results first.');
        if (o.spot === id) d.links[o.spot] = fresh(d, o.spot); else delete d.links[o.spot];
      }
      if (h.id && h.id !== id) delete d.labels[h.id];
      d.links[h.spot] = id; d.labels[id] = labelOf(h);
      return `Confirmed the match: ${was && was !== h.name ? `${was}\u2019s record` : 'this record'} belongs to ${h.name}`;
    }
    case 'separate': {   // not the person the saved record is about, or a real second sale
      const h = [...c.held.values(), ...c.people.values()].find(i => i.spot === x.spot) ?? no('That sale is not in Dispatch any more. Reload and try again.');
      if (h.hold === 'copies' || h.hold === 'clash') no(h.hold === 'copies' ? 'Dispatch has this sale saved twice. Fix it in Results first.' : 'Say which sale the record belongs to.');
      if (h.hold === 'renamed') { d.links[h.spot] = fresh(d, h.spot); return `Confirmed ${h.name} is not ${d.labels[h.claims!].name}. The earlier record is kept on its own`; }
      if (h.hold === 'twins') { d.links[h.spot] = h.spot; return `Confirmed ${h.name} as a separate person on this sale`; }
      if (!h.again) no('That is already confirmed.');
      d.links[h.spot] = h.id!; return `Confirmed ${h.name}\u2019s second sale is real`;
    }
  }
}
const what = (i: Item) => `${KINDS[i.kind].label}${i.ref ? ` ${i.ref}` : ''}`;
// ---------- The steps of a MOD. The rules are in mod.ts ----------
/** A MOD that can still be worked on. `settling` also allows one that is waiting, only to say what happened or what it asks for. */
function modItem(d: Doc, x: string, settling = false): Item {
  const i = item(d, x);
  if (i.kind !== 'mod') no('Only a MOD has steps.');
  if (i.state === 'done') no('This one is already closed.');
  if (i.state === 'waiting' && !settling) no('This one is waiting on home office. If it needs more from you, open it again first.');
  return i;
}
const work = (i: Item): ModWork => i.mod?.need ? i.mod : no('First say what the MOD asks for.');
function toWaiting(i: Item, on: string, check: string | null, c: Ctx) { i.reply = { day: on, what: i.mod!.need === 'cod' ? 'COD submitted in ARC, note added in Impact' : 'Note added in Impact', check, at: c.now }; i.state = 'waiting'; }
const WHOSE = 'This MOD changed after a step was recorded. First say if that step was for this MOD or the one before.';
/** After a MOD changes hands: a finished step doesn't come along, so it needs George again. If it changes back, it is waiting again. */
function follow(d: Doc, i: Item, c: Ctx) {
  if (!stepped(i) || i.state === 'done') return;
  const lost = astray(i).length > 0;
  if (i.state === 'waiting') { if (lost && i.reply) { i.past.push({ what: `You did: ${i.reply.what}`, day: i.reply.day, at: i.reply.at }); i.reply = null; i.state = 'open'; } return; }
  const n = noteDone(i);
  if (!n || lost || unsettled(i) || amountMoved(i) || (i.mod!.need === 'cod' && !codNow(i)) || (i.mod!.letter && letterHolds(d, i, nameOn(d, i, c.people)).length)) return;
  toWaiting(i, n.day, null, c);
}
/** One ARC confirmation belongs to one policy and person, and to one COD for one amount. See sharedProof for `mine` and `from`. */
function otherCod(d: Doc, i: Item, ref: string, to: Pick<Item, 'policyId' | 'insuredId'>, covers: (number | null)[], mine?: Sent, from?: string | null) {
  const own = i.mod?.sent.find(s => s !== mine && s.step === 'arc' && s.state === 'sure' && refKey(s.ref) === refKey(ref)), o = sharedProof(d, i, ref, to, covers, mine, from);
  if (own) no(`Confirmation ${ref} is already saved here for ${ownerText(own.owner)}. A new COD has its own number.`);
  if (o) no(o.why === 'policy' ? `Confirmation ${ref} is already saved on ${what(o.on)} for another policy. Check the number.`
    : o.why === 'person' ? `Confirmation ${ref} is already saved on ${what(o.on)} for ${o.sent.owner.insured || 'someone not matched yet'}. ${o.sent.apart || o.sent.replaced || owns(o.on, o.sent) ? 'Check the number.' : o.on.state === 'done' ? `Open ${what(o.on)} again to say whose COD it was.` : astray(o.on).includes(o.sent) ? `First say on ${what(o.on)} whose COD it was.` : 'Check the number.'}`
    : `Confirmation ${ref} is already saved on ${what(o.on)} for ${o.sent.amount == null ? 'no amount' : usd(o.sent.amount)}. This one is for ${covers[0] == null ? 'no amount' : usd(covers[0])}. Check which COD it is.`);
}
/** Home office asked for more. The letter, checklist and draft start over. What was sent stays, because it still happened. */
function nextRound(i: Item, on: string, c: Ctx) {
  const m = i.mod!, l = m.letter;
  if (l) i.past.push({ what: `Letter ${m.round}: ${NEEDS[l.need].label}${l.amount != null ? `, ${usd(l.amount)} due` : ''}${l.due ? `, complete by ${dayText(l.due)}` : ''}`, day: on, at: c.now });
  i.mod = newWork({ round: m.round + 1, sent: m.sent });
}
/** The same amounts on the same run date are one row until George says the report shows two. */
function twice(d: Doc, a: Credit): never { return no(`A row for ${usd(a.gross)} gross, ${usd(a.net)} net on ${dayText(a.run)} is already saved${a.policyId ? ` on policy ${d.policies[a.policyId]?.number}` : ''}. If the report really shows two, say it is a separate row.`); }
/** An id nothing uses yet, for a new person in a spot that already had a record. */
function fresh(d: Doc, spot: string) { const used = new Set([...Object.keys(d.labels), ...Object.values(d.links)]); let n = 2; while (used.has(`${spot}#${n}`)) n++; return `${spot}#${n}`; }
function credit(d: Doc, x: string): Credit { const r = own(d.credits, x) ?? no('That row is not saved here.'); if (r.voided) no('That row was already removed.'); return r; }

// ---------- Preview ----------

export interface Preview { says: string; warnings: Warning[]; before: MonthView; after: MonthView; month: string; replaces: Pick<Report, 'asOf' | 'gross' | 'net'> | null }
/** What an ICM change will do, worked out by the same code that saves it. */
export function preview(doc: Doc, x: Command, c: Ctx): { ok: true; preview: Preview } | { ok: false; error: string } {
  const r = run(doc, x, c);
  if (!r.ok) return r;
  const m = 'month' in x ? x.month : 'id' in x ? (doc.reports[x.id] ?? doc.credits[x.id])?.month ?? '' : '', check = x.do === 'report' ? checkReport(doc, x, c.today) : null;
  return { ok: true, preview: { says: r.says, month: m, warnings: check?.ok ? check.warnings : [], before: monthView(doc, m), after: monthView(r.doc, m), replaces: check?.ok && check.replaces ? { asOf: check.replaces.asOf, gross: check.replaces.gross, net: check.replaces.net } : null } };
}

// ---------- What changed, and taking it back ----------

export interface Change { part: (typeof PARTS)[number]; id: string; before: unknown; after: unknown }
export function changesBetween(a: Doc, b: Doc): Change[] {
  return PARTS.flatMap(part => [...new Set([...Object.keys(a[part] ?? {}), ...Object.keys(b[part] ?? {})])].sort().filter(k => !same(a[part]?.[k], b[part]?.[k])).map(k => ({ part, id: k, before: a[part]?.[k] ?? null, after: b[part]?.[k] ?? null })));
}
/** Both show a row number, or George said they are two rows. */
const areTwo = (a: Credit, b: Credit) => (!!a.ref.trim() && !!b.ref.trim()) || !!a.separateFrom?.includes(b.id) || !!b.separateFrom?.includes(a.id);
/** Rows he kept apart before that was written down. Said on the other row as this one changes, so taking the change back is known to bring back two. */
function wereTwo(d: Doc, r: Credit) { for (const o of lookalikes(d, r, r.id).alike) if (!areTwo(o, r)) o.separateFrom = [...(o.separateFrom ?? []), r.id]; }
/** Every two things with the same key. */
function pairs<T>(xs: T[], key: (x: T) => string | null): [T, T][] {
  const by = new Map<string, T[]>(), out: [T, T][] = [];
  for (const x of xs) { const k = key(x); if (k == null) continue; const at = by.get(k) ?? []; at.forEach(o => out.push([o, x])); by.set(k, [...at, x]); }
  return out;
}
const pairKey = (a: { id: string }, b: { id: string }) => `twin|${[a.id, b.id].sort().join('|')}`;
/** One MOD, note or requirement of one person and policy. Nothing without a number. */
const itemKey = (i: Item) => (tidy(i.ref) ? JSON.stringify([i.kind, tidy(i.ref), i.insuredId, i.policyId]) : null);
/**
 * What an undo must never leave behind, because no other command would allow it: work on a policy that is gone or on one that belongs
 * to somebody else, one policy number saved twice, one MOD tracked twice, or one ICM row counted twice.
 */
function faults(d: Doc, was: Doc) {
  const out: { key: string; says: string }[] = [], items = Object.values(d.items), who = (x: string | null) => (x ? d.labels[x]?.name ?? was.labels[x]?.name : null) ?? 'someone not matched yet';
  const gone = (key: string, policyId: string, name: string) => out.push({ key, says: own(was.policies, policyId) ? `Policy ${was.policies[policyId].number} still has work on it: ${name}. Undo that first.` : `That would put ${name} on a policy that was taken back. Bring the policy back first.` });
  const twins = <T extends { id: string }>(xs: T[], same: (x: T) => string | null, says: (x: T) => string, fine: (a: T, b: T) => boolean = () => false) => { for (const [a, b] of pairs(xs, same)) if (!fine(a, b)) out.push({ key: pairKey(a, b), says: says(b) }); };
  for (const i of items) if (i.policyId) {
    const p = own(d.policies, i.policyId);
    if (!p) gone(`gone|${i.id}|${i.policyId}`, i.policyId, what(i));
    else if (p.insuredId !== i.insuredId) out.push({ key: `owner|${i.id}|${i.policyId}`, says: `That would leave policy ${p.number} with ${who(p.insuredId)} and its ${what(i)} with ${who(i.insuredId)}. Link the policy to the right person instead, and its work moves along.` });
  }
  for (const r of Object.values(d.credits)) for (const p of new Set([...(r.policyId ? [r.policyId] : []), ...r.maybe])) if (!own(d.policies, p)) gone(`gone|${r.id}|${p}`, p, 'an ICM row');
  twins(Object.values(d.policies), p => p.number, p => `Policy ${p.number} was saved again since. One policy can\u2019t be saved twice. Undo the newer one first.`);
  twins(items, itemKey, i => `${what(i)} is already tracked for this policy. Undo the newer one first.`);
  twins(Object.values(d.credits).filter(r => !r.voided), r => (r.ref.trim() ? JSON.stringify([r.month, r.ref.trim().toLowerCase()]) : null), r => `ICM row ${r.ref} was saved again since. Undo the newer one first, so it isn\u2019t counted twice.`);
  // the rule of lookalikes() in icm.ts: the same day and amounts, unless both show a row number or George already said they are two
  twins(Object.values(d.credits).filter(r => !r.voided), r => JSON.stringify([r.run, r.gross, r.net]), r => `An ICM row for ${usd(r.gross)} gross, ${usd(r.net)} net on ${dayText(r.run)} was saved again since. Undo the newer one first. If the report really shows two, add it as a separate row instead.`, areTwo);
  return out;
}
// Removing the last row of an optional section restores the original keys
// exactly, including during backup replay and restore.
type Parts = Partial<Record<Change['part'], Record<string, unknown>>>;
function applyValue(d: Parts, c: Change, value: unknown) {
  if (value == null) {
    delete d[c.part]?.[c.id];
    const part = d[c.part];
    if ((c.part === 'releases' || c.part === 'weekly') && part && !Object.keys(part).length) delete d[c.part];
  } else {
    const part = d[c.part] ??= {};
    part[c.id] = value;
  }
}
/** Put back what one change replaced. Refused when any of it has changed since, so newer work is never lost, or when it would leave something no other command allows. */
export function takeBack(doc: Doc, changes: Change[]): { ok: true; doc: Doc } | { ok: false; error: string } {
  const d = structuredClone(doc) as unknown as Record<string, Record<string, unknown>>;
  for (const c of changes) {
    if (!same(d[c.part]?.[c.id] ?? null, c.after)) return { ok: false, error: 'Something here changed after that. Undo the newer change first, or edit it by hand.' };
    applyValue(d, c, c.before);
  }
  const after = d as unknown as Doc, before = new Set(faults(doc, doc).map(x => x.key));   // one left over from an earlier undo doesn't block other undos
  for (const [a, b] of pairs(changes.filter(c => c.before != null), c => c.part)) before.add(pairKey(a, b));   // nor do two that this same change found side by side
  const bad = faults(after, doc).find(x => !before.has(x.key));
  if (bad) return { ok: false, error: bad.says };
  return { ok: true, doc: after };
}
/** Run every saved change again from nothing. It must give the current document exactly. */
export function replay(history: { changes: Change[] }[]): Doc | null {
  const d = emptyDoc() as unknown as Parts;
  for (const h of history) for (const c of h.changes) {
    if (!PARTS.includes(c.part) || c.id === '__proto__' || !same(d[c.part]?.[c.id] ?? null, c.before)) return null;
    applyValue(d, c, c.after);
  }
  return d as unknown as Doc;
}
