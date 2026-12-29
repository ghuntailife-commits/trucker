// The steps of one MOD (T-030, Part 1: letter check, notes and CODs). George does every real step himself in ARC and Impact.
// This only keeps track: it never reads, sends, signs or pays. What is still missing is worked out from the saved item each
// time, so a policy that moves, a new deadline or a corrected amount is noticed by itself.
//   - Only home office's answer closes a MOD. A receipt or a note only moves it to Waiting.
//   - A COD and its Impact note are two steps, each with its own record.
//   - A step that may have gone through can't be recorded again until George says what ARC or Impact shows.
//   - A COD, a note and the checklist belong to the policy, person and MOD number they were recorded for. If the MOD moves,
//     they never move with it until George says whose they are.
//   - A note draft belongs to the policy, person, MOD number and amount it was written for. If any of them changes it is kept,
//     but it can't go in until it is written again.
//   - One ARC confirmation is one COD for one person and one amount. The same number on another MOD for somebody else, or for
//     another amount, is held until George says whose it is.
//   - Holds stop the next step, never the truth: a step already done can be recorded as it is, and the history says so.
import { dayText, tidy, usd } from './basics';
import type { Doc, Item } from './doc';

export const NEEDS = {
  note: { label: 'A note', says: 'Asks for a note' }, cod: { label: 'COD', says: 'Asks for a COD' }, amendment: { label: 'Amendment', says: 'Asks for an amendment' },
  both: { label: 'COD and amendment', says: 'Asks for a COD and an amendment' }, rt99: { label: 'RT99', says: 'Offers an RT99' }, unsure: { label: 'Not sure yet', says: 'Not sure yet what it asks for' },
} as const;
export type Need = keyof typeof NEEDS;
export type Step = 'arc' | 'note';

/** What George read on the letter. The letter itself stays in Impact. `same`: the person he confirmed, when the printed name is spelled another way. */
export interface Letter { policy: string; insured: string; ref: string; need: Need; amount: number | null; due: string | null; same: string | null; at: number }
/** Exactly what a record was made for. The number and name are kept as they read that day. */
export interface Owner { policyId: string | null; policy: string; insuredId: string | null; insured: string; ref: string }
/** What has to be true before a COD. Phone numbers and bank details are never asked for here. */
export interface Cod { status: 'pending' | 'issued' | 'other' | ''; statusDay: string | null; accepted: boolean; amount: number | null; callDay: string | null; who: string; relation: string; recode: Form; bank: Form; owner: Owner; at: number }
/** A signed form the COD may need: not needed, needed and in hand, or needed and missing. */
export type Form = 'none' | 'have' | 'missing';
export interface Proof { day: string; proof: string; at: number }
/** One time George did a step. `unsure` means it may have gone through. Nothing here is ever deleted by a later step. */
export interface Sent { id: string; step: Step; round: number; day: string; state: 'sure' | 'unsure' | 'no'; ref: string; text: string; amount: number | null; /** What was still missing when it was recorded. */ skipped: string[]; at: number;
  owner: Owner; /** George said it was for a different policy, person or number than first recorded. Each earlier owner is kept. */ moved: (Proof & { from: Owner })[]; /** George said it does not belong to what the MOD became. */ apart: Proof | null;
  found: Proof | null; /** Home office said this COD also covers a changed amount. */ stands: (Proof & { amount: number | null }) | null; /** Home office asked for a new COD in its place. */ replaced: Proof | null }
/** What the note draft was written for. */
export interface Drafted { owner: Owner; amount: number | null }
export interface ModWork { round: number; need: Need | null; amount: number | null; letter: Letter | null; cod: Cod | null; draft: string; /** Missing on a draft nobody can place, which then has to be written again. */ drafted?: Drafted | null; sent: Sent[] }
export const newWork = (x: Partial<ModWork> = {}): ModWork => ({ round: 1, need: null, amount: null, letter: null, cod: null, draft: '', sent: [], ...x });

export const nameOn = (d: Doc, i: Item, people?: Map<string, { name: string }>) => (i.insuredId ? people?.get(i.insuredId)?.name ?? d.labels[i.insuredId]?.name : null) ?? '';
export const ownerOf = (d: Doc, i: Item, name: string): Owner => ({ policyId: i.policyId, policy: (i.policyId ? d.policies[i.policyId]?.number : null) ?? '', insuredId: i.insuredId, insured: name || i.who, ref: i.ref });
export const ownerText = (o: Owner) => [o.policy ? `policy ${o.policy}` : 'no policy', o.insured, o.ref ? `MOD ${o.ref}` : 'a MOD with no number'].filter(Boolean).join(', ');
/** Is this MOD still the one the record was made for? */
export const owns = (i: Item, x: { owner: Owner }) => x.owner.policyId === i.policyId && x.owner.insuredId === i.insuredId && tidy(x.owner.ref) === tidy(i.ref);
/** Does Dispatch walk through this one step by step? The others are finished by hand. */
export const stepped = (i: Item) => i.kind === 'mod' && (i.mod?.need === 'note' || i.mod?.need === 'cod');
const amountText = (n: number | null) => (n == null ? 'no amount' : usd(n));

/** Every way the letter differs from the MOD it is meant for. Empty = it matches. */
export function letterHolds(d: Doc, i: Item, name: string): string[] {
  const m = i.mod, l = m?.letter, out: string[] = [];
  if (!m || !l) return ['Check the letter first.'];
  const policy = i.policyId ? d.policies[i.policyId]?.number : null;
  if (!policy) out.push('This MOD is not tied to a policy yet.');
  else if (l.policy !== policy) out.push(`The letter is for policy ${l.policy}. This MOD is on ${policy}.`);
  if (!name) out.push('This MOD is not matched to a person yet.');
  else if (tidy(l.insured) !== tidy(name) && l.same !== i.insuredId) out.push(`The letter names ${l.insured}. This MOD is for ${name}.`);
  if (tidy(l.ref) !== tidy(i.ref)) out.push(`The letter is for MOD ${l.ref}. This one is ${i.ref ? `MOD ${i.ref}` : 'saved without a number'}.`);
  if (l.need !== m.need) out.push(`The letter asks for something else: ${NEEDS[l.need].label}.`);
  if (m.amount != null && l.amount !== m.amount) out.push(`The letter shows ${amountText(l.amount)} due. The MOD shows ${amountText(m.amount)}.`);
  if (l.due !== i.due) out.push(`The letter says ${l.due ? `complete by ${dayText(l.due)}` : 'no Complete By date'}. This MOD has ${i.due ? dayText(i.due) : 'no date'}.`);
  return out;
}
/** What still has to be settled before a COD on `day`. ARC takes one only while the application is pending. */
export function codHolds(i: Item, day: string): string[] {
  const m = i.mod, x = m?.cod, due = m?.letter?.amount ?? null, out: string[] = [];
  if (due == null) out.push('The letter shows no amount due.');
  if (!x) return [...out, 'Fill in the COD checklist.'];
  if (!owns(i, x)) return [...out, `The checklist was for ${ownerText(x.owner)}. Go through it again for this one.`];
  if (!x.status || !x.statusDay) out.push('Check in AWS that the application is still pending.');
  else if (x.status !== 'pending') out.push('The application is not pending, so ARC won\u2019t take a COD for it.');
  else if (x.statusDay !== day) out.push(`You checked that it was pending on ${dayText(x.statusDay)}. Check again the day you submit.`);
  if (!x.accepted) out.push('The client hasn\u2019t accepted the amount and terms.');
  else if (due != null && x.amount !== due) out.push(`The amount due is now ${usd(due)}. The client accepted ${amountText(x.amount)}.`);
  if (!x.callDay || !x.who || !x.relation) out.push('Say who you spoke with, how they are related and when.');
  if (x.recode === 'missing') out.push('A recode needs the signed request or authorized staff.');
  if (x.bank === 'missing') out.push('Moving to bank draft needs the signed bank form.');
  return out;
}

/** A step that may have gone through, from any round. Nothing else can be recorded until it is settled. */
export const unsettled = (i: Item) => i.mod?.sent.find(s => s.state === 'unsure') ?? null;
/** The COD that counts now, only while the MOD is still the one it was sent for. It stays good after a correction, until home office asks for another. */
export const codNow = (i: Item) => i.mod?.sent.filter(s => s.step === 'arc' && s.state === 'sure' && !s.replaced && owns(i, s)).at(-1) ?? null;
/** Steps that went through for what this MOD was before it moved. Nothing else is recorded until George says whose they are. */
export const astray = (i: Item) => (stepped(i) ? i.mod!.sent.filter(s => s.state === 'sure' && !s.replaced && !s.apart && !owns(i, s) && (s.step === 'arc' ? i.mod!.need === 'cod' : s.round === i.mod!.round)) : []);
/** ARC took one amount and the letter now shows another. */
export function amountMoved(i: Item) { const s = codNow(i), l = i.mod?.letter; return !!s && !!l && i.mod!.need === 'cod' && l.amount !== s.amount && !(s.stands && s.stands.amount === l.amount); }
/** The amount a note written now would be about. */
export const amountDue = (m: ModWork) => m.letter?.amount ?? m.amount;
/** The draft was written for another policy, person, MOD number or amount. */
export const draftStale = (i: Item) => { const m = i.mod; return !!m?.draft && !(m.drafted && owns(i, m.drafted) && m.drafted.amount === amountDue(m)); };
export const noteDone = (i: Item) => i.mod?.sent.filter(s => s.step === 'note' && s.state === 'sure' && s.round === i.mod!.round && owns(i, s)).at(-1) ?? null;

/** A confirmation number as it is compared: capitals, extra spaces and the kind of hyphen don't matter. Every letter and digit does. */
export const refKey = (s: string) => tidy(s.normalize('NFKC').replace(/[\u2010\u2011]/g, '-'));
export const isRef = (s: string) => /[\p{L}\p{N}]/u.test(s);
/** Does the note name this exact number? It has to stand alone between spaces: only a bracket, quote or # may touch the front
 *  and only closing punctuation the end. ARC-7789, ARC-778-2, ARC-778+2, ARC-778.A and XARC-778 are other numbers. */
export function namesRef(note: string, ref: string) {
  if (!isRef(ref)) return false;
  const all = refKey(note), exact = refKey(ref);
  for (let at = all.indexOf(exact); at >= 0; at = all.indexOf(exact, at + 1)) {
    const front = /\S*$/.exec(all.slice(0, at))![0], end = /^\S*/.exec(all.slice(at + exact.length))![0];
    if (/^[#([{"'\u201c\u2018]*$/.test(front) && /^[)\]}"'\u201d\u2019.,;:!?]*$/.test(end)) return true;
  }
  return false;
}
const inNote = (note: string) => new Set([...note.matchAll(/\$\s*(\d[\d,]*(?:\.\d{1,2})?)/g)].map(x => Math.round(Number(x[1].replace(/,/g, '')) * 100)));
/** The amounts a COD is good for: what ARC took, and one home office said it also covers. */
export const coversOf = (s: Sent) => [s.amount, s.stands?.amount ?? null];
/**
 * The same ARC confirmation on another MOD that it can't also be for: another policy, another person, or another amount. The person is
 * the one that COD was recorded for, even if the policy has moved since, until George says otherwise on that MOD.
 * `mine`: the record being looked at. `from`: who it was for until now, when it moves together with the others on its policy.
 */
export function sharedProof(d: Doc, i: Item, ref: string, to: Pick<Owner, 'policyId' | 'insuredId'>, covers: (number | null)[], mine?: Sent, from?: string | null) {
  for (const x of Object.values(d.items)) if (x.id !== i.id) for (const s of x.mod?.sent ?? []) {
    if (s === mine || s.step !== 'arc' || s.state !== 'sure' || refKey(s.ref) !== refKey(ref)) continue;
    if (!to.policyId || s.owner.policyId !== to.policyId) return { on: x, sent: s, why: 'policy' as const };
    const along = from !== undefined && s.owner.insuredId === from && x.insuredId === to.insuredId && !s.apart;   // it moved the same way and still has its own question waiting
    if (s.owner.insuredId !== to.insuredId && !along) return { on: x, sent: s, why: 'person' as const };
    if (!coversOf(s).some(n => n != null && covers.includes(n))) return { on: x, sent: s, why: 'amount' as const };
  }
  return null;
}
const clashText = (d: Doc, i: Item) => {
  const s = i.mod?.need === 'cod' ? codNow(i) : null, hit = s && sharedProof(d, i, s.ref, s.owner, coversOf(s), s);
  return hit ? [`Confirmation ${s.ref} is also saved on MOD ${hit.on.ref || 'with no number'} for ${hit.why !== 'amount' ? ownerText(hit.sent.owner) : amountText(hit.sent.amount)}. Find out which one it is for.`] : [];
};

export function noteHolds(i: Item): string[] {
  const m = i.mod, out: string[] = [], s = m?.need === 'cod' ? codNow(i) : null;
  const had = noteDone(i);
  if (m?.need === 'cod' && !s) out.push('Record the COD first.');
  if (had) out.push(`A note is already recorded for this MOD, on ${dayText(had.day)}.`);
  if (amountMoved(i)) out.push('The amount due changed after the COD.');
  if (!m?.draft) out.push('Write the note first.');
  else if (draftStale(i)) out.push(m.drafted ? `This note was written for ${ownerText(m.drafted.owner)}, ${amountText(m.drafted.amount)}. Write it again for this one.` : 'This note was written before the details changed. Write it again for this one.');
  else if (s && !namesRef(m.draft, s.ref)) out.push(`The note doesn\u2019t name ARC confirmation ${s.ref}, exactly as ARC gave it.`);
  // the COD that stands went in for an older amount: the note can say so, but not without the amount due now
  else if (s && m.letter?.amount != null) { const said = inNote(m.draft), old = m.sent.find(x => x.step === 'arc' && x.amount != null && x.amount !== m.letter!.amount && said.has(x.amount)); if (old && !said.has(m.letter.amount)) out.push(`The note says ${usd(old.amount!)}. The amount due is now ${usd(m.letter.amount)}.`); }
  return out;
}
/** Wording to start from after a COD. George edits it and pastes it into Impact himself. */
export function suggestNote(i: Item): string {
  const s = i.mod?.need === 'cod' ? codNow(i) : null;
  return s ? `C.O.D. delivery submitted through ARC on ${dayText(s.day)}. Confirmation ${s.ref}.${i.mod!.letter?.amount != null ? ` Amount due ${usd(i.mod!.letter.amount)}.` : ''} Please confirm this requirement.` : '';
}

export type Next = 'ask' | 'letter' | 'fix' | 'cod' | 'arc' | 'find' | 'moved' | 'amount' | 'draft' | 'note' | 'hand' | 'wait' | 'done';
export interface Now { next: Next; text: string; /** Why the step after this one is held. */ holds: string[] }
/** The one thing to do next on a MOD. The queue, the case and the server all read it from here. */
export function modNow(d: Doc, i: Item, name: string, today: string): Now {
  const m = i.mod, at = (next: Next, text: string, holds: string[] = []): Now => ({ next, text, holds });
  if (i.state === 'done') return at('done', 'Closed');
  const open = unsettled(i);
  if (open) return at('find', open.step === 'arc' ? 'Find out if the COD went through before sending another' : 'Find out if the note saved before adding another');
  const lost = astray(i);
  if (lost.length) return at('moved', `Say if your ${lost[0].step === 'arc' ? 'COD' : 'note'} was for this MOD or the one before`);
  if (i.state === 'waiting') return at('wait', 'Waiting on home office');
  if (!m?.need || m.need === 'unsure') return at('ask', 'Open the MOD and say what it asks for');
  if (!stepped(i)) return at('hand', 'Finish it by hand in Impact');
  if (!m.letter) return at('letter', 'Check the letter');
  const wrong = letterHolds(d, i, name);
  if (wrong.length) return at('fix', 'The letter doesn\u2019t match this MOD', wrong);
  if (m.need === 'cod') {
    if (amountMoved(i)) return at('amount', 'The amount changed after your COD');
    if (!codNow(i)) { const h = codHolds(i, today); return h.length ? at('cod', 'Finish the COD checklist', h) : at('arc', 'Submit the COD in ARC'); }
  }
  const h = [...clashText(d, i), ...noteHolds(i)];
  return h.length ? at('draft', m.need === 'cod' ? 'Write the Impact note for your COD' : 'Write your note', m.draft ? h : []) : at('note', 'Add the note in Impact');
}
/** Everything still missing before this step, for a step recorded after the fact. */
export const missingFor = (d: Doc, i: Item, name: string, step: Step, day: string) => { const l = letterHolds(d, i, name); return step === 'arc' ? [...l, ...(i.mod?.letter ? codHolds(i, day) : [])] : [...l, ...clashText(d, i), ...noteHolds(i)]; };
export const WHERE: Record<Step, string> = { arc: 'ARC, Policy Issue, Submission of Delivery Requirements, C.O.D. Only', note: 'Impact, Conservation and MODs, this MOD, Notes/Call History' };
