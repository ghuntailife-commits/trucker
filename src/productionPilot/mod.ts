// The steps of one MOD (T-030, Part 1: letter check, notes and CODs). George does every real step himself in ARC and Impact.
// This only keeps track: it never reads, sends, signs or pays. What is still missing is worked out from the saved item each
// time, so a policy that moves, a new deadline or a corrected amount is noticed by itself.
//   - Only the carrier's answer closes a MOD. A receipt or a note only moves it to Waiting.
//   - A COD and its Impact note are two steps, each with its own record.
//   - A step that may have gone through can't be recorded again until George says what ARC or Impact shows.
//   - Holds stop the next step, never the truth: a step already done can be recorded as it is, and the history says so.
import { dayText, usd } from './basics';
import type { Doc, Item } from './doc';

export const NEEDS = {
  note: { label: 'A note', says: 'Asks for a note' }, cod: { label: 'COD', says: 'Asks for a COD' }, amendment: { label: 'Amendment', says: 'Asks for an amendment' },
  both: { label: 'COD and amendment', says: 'Asks for a COD and an amendment' }, rt99: { label: 'RT99', says: 'Offers an RT99' }, unsure: { label: 'Not sure yet', says: 'Not sure yet what it asks for' },
} as const;
export type Need = keyof typeof NEEDS;
export type Step = 'arc' | 'note';

/** What George read on the letter. The letter itself stays in Impact. `same`: the person he confirmed, when the printed name is spelled another way. */
export interface Letter { policy: string; insured: string; ref: string; need: Need; amount: number | null; due: string | null; same: string | null; at: number }
/** What has to be true before a COD. Phone numbers and bank details are never asked for here. */
export interface Cod { status: 'pending' | 'issued' | 'other' | ''; statusDay: string | null; accepted: boolean; amount: number | null; callDay: string | null; who: string; relation: string; recode: Form; bank: Form; at: number }
/** A signed form the COD may need: not needed, needed and in hand, or needed and missing. */
export type Form = 'none' | 'have' | 'missing';
export interface Proof { day: string; proof: string; at: number }
/** One time George did a step. `unsure` means it may have gone through. Nothing here is ever deleted by a later step. */
export interface Sent { id: string; step: Step; round: number; day: string; state: 'sure' | 'unsure' | 'no'; ref: string; text: string; amount: number | null; /** What was still missing when it was recorded. */ skipped: string[]; at: number;
  found: Proof | null; /** The carrier said this COD also covers a changed amount. */ stands: (Proof & { amount: number | null }) | null; /** The carrier asked for a new COD in its place. */ replaced: Proof | null }
export interface ModWork { round: number; need: Need | null; amount: number | null; letter: Letter | null; cod: Cod | null; draft: string; sent: Sent[] }
export const newWork = (x: Partial<ModWork> = {}): ModWork => ({ round: 1, need: null, amount: null, letter: null, cod: null, draft: '', sent: [], ...x });

const tidy = (s: string) => s.trim().replace(/\s+/g, ' ').toLowerCase();
export const nameOn = (d: Doc, i: Item, people?: Map<string, { name: string }>) => (i.insuredId ? people?.get(i.insuredId)?.name ?? d.labels[i.insuredId]?.name : null) ?? '';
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
/** The COD that counts now. It stays good after a correction, until the carrier asks for another. */
export const codNow = (i: Item) => i.mod?.sent.filter(s => s.step === 'arc' && s.state === 'sure' && !s.replaced).at(-1) ?? null;
/** ARC took one amount and the letter now shows another. */
export function amountMoved(i: Item) { const s = codNow(i), l = i.mod?.letter; return !!s && !!l && i.mod!.need === 'cod' && l.amount !== s.amount && !(s.stands && s.stands.amount === l.amount); }
export const noteDone = (i: Item) => !!i.mod?.sent.some(s => s.step === 'note' && s.state === 'sure' && s.round === i.mod!.round);

export function noteHolds(i: Item): string[] {
  const m = i.mod, out: string[] = [], s = m?.need === 'cod' ? codNow(i) : null;
  if (m?.need === 'cod' && !s) out.push('Record the COD first.');
  if (amountMoved(i)) out.push('The amount due changed after the COD.');
  if (!m?.draft) out.push('Write the note first.');
  else if (s && !m.draft.toLowerCase().includes(s.ref.toLowerCase())) out.push(`The note doesn\u2019t name ARC confirmation ${s.ref}.`);
  return out;
}
/** Wording to start from after a COD. George edits it and pastes it into Impact himself. */
export function suggestNote(i: Item): string {
  const s = i.mod?.need === 'cod' ? codNow(i) : null;
  return s ? `C.O.D. delivery submitted through ARC on ${dayText(s.day)}. Confirmation ${s.ref}.${i.mod!.letter?.amount != null ? ` Amount due ${usd(i.mod!.letter.amount)}.` : ''} Please confirm this requirement.` : '';
}

export type Next = 'ask' | 'letter' | 'fix' | 'cod' | 'arc' | 'find' | 'amount' | 'draft' | 'note' | 'hand' | 'wait' | 'done';
export interface Now { next: Next; text: string; /** Why the step after this one is held. */ holds: string[] }
/** The one thing to do next on a MOD. The queue, the case and the server all read it from here. */
export function modNow(d: Doc, i: Item, name: string, today: string): Now {
  const m = i.mod, at = (next: Next, text: string, holds: string[] = []): Now => ({ next, text, holds });
  if (i.state === 'done') return at('done', 'Closed');
  const open = unsettled(i);
  if (open) return at('find', open.step === 'arc' ? 'Find out if the COD went through before sending another' : 'Find out if the note saved before adding another');
  if (i.state === 'waiting') return at('wait', 'Waiting for the carrier\u2019s answer');
  if (!m?.need || m.need === 'unsure') return at('ask', 'Open the MOD and say what it asks for');
  if (!stepped(i)) return at('hand', 'Finish it by hand in Impact');
  if (!m.letter) return at('letter', 'Check the letter');
  const wrong = letterHolds(d, i, name);
  if (wrong.length) return at('fix', 'The letter doesn\u2019t match this MOD', wrong);
  if (m.need === 'cod') {
    if (amountMoved(i)) return at('amount', 'The amount changed after your COD');
    if (!codNow(i)) { const h = codHolds(i, today); return h.length ? at('cod', 'Finish the COD checklist', h) : at('arc', 'Submit the COD in ARC'); }
  }
  const h = noteHolds(i);
  return h.length ? at('draft', m.need === 'cod' ? 'Write the Impact note for your COD' : 'Write your note', m.draft ? h : []) : at('note', 'Add the note in Impact');
}
/** Everything still missing before this step, for a step recorded after the fact. */
export const missingFor = (d: Doc, i: Item, name: string, step: Step, day: string) => { const l = letterHolds(d, i, name); return step === 'arc' ? [...l, ...(i.mod?.letter ? codHolds(i, day) : [])] : [...l, ...noteHolds(i)]; };
export const WHERE: Record<Step, string> = { arc: 'ARC, Policy Issue, Submission of Delivery Requirements, C.O.D. Only', note: 'Impact, Conservation and MODs, this MOD, Notes/Call History' };
