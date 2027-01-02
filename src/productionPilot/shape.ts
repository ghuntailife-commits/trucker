// The exact shape of a saved document and of a backup file (T-030). A file has to match all of it, and its own history has
// to add up to its document, before anything is offered for restoring. A damaged or edited file changes nothing.
import { z } from 'zod';
import { isDay, isMonth, mark, MAX_CENTS, same } from './basics';
import { releaseSchema } from './bridge';
import { changesBetween, replay, type Change } from './commands';
import { archiveLabel, archiveTooLarge, KINDS, PARTS, STAGES, TAGS, type ArchivedWeek, type Doc, type Kind } from './doc';
import { weeklyReports } from './icmSchemas';
import { NEEDS, type Need } from './mod';

const day = z.string().refine(isDay), month = z.string().refine(isMonth), cents = z.number().int().min(-MAX_CENTS).max(MAX_CENTS), text = z.string().max(400), id = z.string().min(1).max(200).refine(k => k !== '__proto__');
/** A moment this century, so a broken date can't stop the page from drawing. */
export const moment = z.number().int().min(Date.UTC(2000, 0)).max(Date.UTC(2100, 0));
const at = moment, seq = z.number().int().min(1), voided = z.strictObject({ at, why: text }).nullable(), seen = z.strictObject({ day, note: text, at });
const map = <T extends z.ZodType>(x: T) => z.record(id, x);
const marks = (xs: readonly { id: string }[]) => z.strictObject(Object.fromEntries(xs.map(x => [x.id, seen.optional()])));

const need = z.enum(Object.keys(NEEDS) as [Need, ...Need[]]), form = z.enum(['none', 'have', 'missing']), money = z.number().int().min(0).max(MAX_CENTS).nullable(), proof = { day, proof: text, at }, round = z.number().int().min(1).max(1000), note = z.string().max(2000);
/** What a step was recorded for, as it read that day. It is a note of the past, so its policy may since have been taken back. */
const owner = z.strictObject({ policyId: id.nullable(), policy: text, insuredId: id.nullable(), insured: text, ref: text });
const Mod = z.strictObject({
  round, need: need.nullable(), amount: money, draft: note, drafted: z.strictObject({ owner, amount: money }).nullable().optional(),
  letter: z.strictObject({ policy: text.min(1), insured: text.min(1), ref: text.min(1), need, amount: money, due: day.nullable(), same: id.nullable(), at }).nullable(),
  cod: z.strictObject({ status: z.enum(['pending', 'issued', 'other', '']), statusDay: day.nullable(), accepted: z.boolean(), amount: money, callDay: day.nullable(), who: text, relation: text, recode: form, bank: form, owner, at }).nullable(),
  sent: z.array(z.strictObject({ id, step: z.enum(['arc', 'note']), round, day, state: z.enum(['sure', 'unsure', 'no']), ref: text, text: note, amount: money, skipped: z.array(text).max(30), at, owner, moved: z.array(z.strictObject({ ...proof, from: owner })), apart: z.strictObject(proof).nullable(),
    found: z.strictObject(proof).nullable(), stands: z.strictObject({ ...proof, amount: money }).nullable(), replaced: z.strictObject(proof).nullable() })),
});
/** At most one step in doubt, a confirmed COD always has its number, and nothing is from a later round. */
const modWhole = (m: z.infer<typeof Mod>) => m.sent.filter(s => s.state === 'unsure').length < 2 && m.sent.every(s => s.round <= m.round && (s.step !== 'arc' || s.state !== 'sure' || !!s.ref)) && new Set(m.sent.map(s => s.id)).size === m.sent.length;

const release = releaseSchema.refine(x => x.status === 'matched' && !!x.ledger);
// Keep the same strict event and personal ownership checks on restore.
const week = z.discriminatedUnion('source', [
  weeklyReports.options[0].omit({ payee: true }), weeklyReports.options[1].omit({ payee: true }),
]).refine(x => new Set(x.rows.map(r => r.policy.toUpperCase())).size === x.rows.length);
const namedWeek = (key: string, value: ArchivedWeek) => {
  const label = archiveLabel(value);
  return label?.key === key && value.period === label.period;
};
const Shape = z.strictObject({
  weekly: map(week).refine(x => Object.keys(x).length > 0 && !archiveTooLarge(x) && Object.entries(x).every(([k, v]) => namedWeek(k, v))).optional(),
  releases: z.record(month, release).refine(x => Object.keys(x).length > 0 && Object.entries(x).every(([k, v]) => k === v.month)).optional(),
  reports: map(z.strictObject({ id, month, asOf: day, gross: cents.nullable(), net: cents.nullable(), note: text, seq, at, voided })),
  credits: map(z.strictObject({ id, month, run: day, ref: text, gross: cents, net: cents, policyId: id.nullable(), maybe: z.array(id), note: text, seq, at, voided, was: z.array(z.strictObject({ gross: cents, net: cents, at, why: text })), separateFrom: z.array(id).optional() })),
  policies: map(z.strictObject({ id, number: text.min(1), app: text, writer: text, insuredId: id.nullable(), at })),
  tracks: map(z.strictObject({ stages: marks(STAGES), tags: marks(TAGS) })),
  items: map(z.strictObject({ id, kind: z.enum(Object.keys(KINDS) as [Kind, ...Kind[]]), insuredId: id.nullable(), policyId: id.nullable(), who: text, ref: text, text, opened: day.nullable(), due: day.nullable(), state: z.enum(['open', 'waiting', 'done']), at,
    reply: z.strictObject({ day, what: text, check: day.nullable(), at }).nullable(), answer: z.strictObject({ day, proof: text, at }).nullable(), listed: z.strictObject({ on: z.boolean(), day, at }).nullable(), past: z.array(z.strictObject({ what: z.string().max(500), day, at })), mod: Mod.refine(modWhole).optional() })),
  links: map(id), labels: map(z.strictObject({ name: text, soldAt: at, contactId: id, spouse: z.boolean(), original: cents })),
});

/** The document, when every part of it is what the pilot itself would have saved. Null otherwise. */
export function readDoc(x: unknown): Doc | null {
  const r = Shape.safeParse(x);
  if (!r.success) return null;
  const d = r.data as unknown as Doc, named = (part: Record<string, { id: string }>) => Object.entries(part).every(([k, v]) => v.id === k);
  const known = (p: string | null) => p == null || Object.hasOwn(d.policies, p);
  const whole = named(d.reports) && named(d.credits) && named(d.policies) && named(d.items) && Object.values(d.credits).every(c => known(c.policyId) && c.maybe.every(known))
    && Object.values(d.items).every(i => known(i.policyId) && (!i.mod || i.kind === 'mod') && (i.state === 'waiting') === (!!i.reply && !i.answer) && (i.state === 'done') === !!i.answer);
  return whole ? d : null;
}

export interface Line { revision: number; at: number; kind: string; says: string; undoes: number | null; changes: Change[] }
/** Everything the pilot holds at one revision: the document and the whole history that made it. */
export interface Backup { kind: 'dispatch-production-pilot'; v: 1; revision: number; at: number; print: string; doc: Doc; history: Line[] }
const File = z.strictObject({ kind: z.literal('dispatch-production-pilot'), v: z.literal(1), revision: z.number().int().min(0), at, print: z.string().max(40), doc: z.unknown(),
  history: z.array(z.strictObject({ revision: z.number().int().min(1), at, kind: z.string().max(40), says: z.string().max(2000), undoes: z.number().int().min(1).nullable(), changes: z.array(z.strictObject({ part: z.enum(PARTS), id, before: z.unknown(), after: z.unknown() })) })) });

/** The history runs 1, 2, 3 up to this revision and gives exactly this document. */
export const addsUp = (x: { revision: number; doc: Doc; history: Pick<Line, 'revision' | 'changes'>[] }) => { const made = x.history.length === x.revision && x.history.every((h, n) => h.revision === n + 1) ? replay(x.history) : null; return !!made && same(made, x.doc); };

/** Reads whatever was in the file. Never throws, whatever it is given. */
export function readBackup(x: unknown): { ok: true; backup: Backup } | { ok: false; error: string } {
  const r = File.safeParse(x);
  if (!r.success) return { ok: false, error: 'That file is not a Production backup, or part of it is missing. Nothing was changed.' };
  // An undone statement may appear only in the history. Check both sides
  // before accepting the file, even if replay eventually removes it.
  for (const h of r.data.history) for (const c of h.changes) if (c.part === 'weekly') {
    const valid = (value: unknown) => {
      if (value === null) return true;
      const v = week.safeParse(value);
      return v.success && namedWeek(c.id, v.data) && same(v.data, value);
    };
    if (!valid(c.before) || !valid(c.after) || same(c.before, c.after))
      return { ok: false, error: 'A weekly ICM history entry is invalid. Nothing was changed.' };
  } else if (c.part === 'releases') {
    const valid = (value: unknown) => {
      if (value === null) return true;
      const v = release.safeParse(value);
      return v.success && v.data.month === c.id;
    };
    if (!isMonth(c.id) || !valid(c.before) || !valid(c.after) || same(c.before, c.after))
      return { ok: false, error: 'A Backend history entry is invalid. Nothing was changed.' };
  }
  const doc = readDoc(r.data.doc), b = { ...r.data, doc } as unknown as Backup;
  if (!doc || mark(doc) !== b.print || !addsUp(b)) return { ok: false, error: 'That backup is damaged or was edited. Nothing was changed.' };
  return { ok: true, backup: b };
}

/** What a restore would do, in plain counts, worked out before anything is saved. */
export interface RestoreView { holds: { label: string; count: number }[]; back: number; changed: number; removed: number; /** Confirmed matches between a sale and its record that would change. */ matches: number }
export function describeRestore(now: Doc, b: Pick<Backup, 'doc'>): RestoreView {
  const n = (x: object) => Object.keys(x).length, d = b.doc, all = changesBetween(now, d), ch = all.filter(c => c.part !== 'labels' && c.part !== 'links');
  return { holds: [...(d.weekly ? [{ label: 'Weekly ICM statements', count: n(d.weekly) }] : []), ...(d.releases ? [{ label: 'Backend months', count: n(d.releases) }] : []), { label: 'ICM reports', count: n(d.reports) }, { label: 'ICM rows', count: n(d.credits) }, { label: 'policies', count: n(d.policies) }, { label: 'tracked items', count: n(d.items) }, { label: 'people with marks or dates', count: n(d.tracks) }],
    back: ch.filter(c => c.before == null).length, changed: ch.filter(c => c.before != null && c.after != null).length, removed: ch.filter(c => c.after == null).length, matches: new Set(all.filter(c => c.part === 'links' || (c.part === 'labels' && c.before != null && c.after != null)).map(c => c.id)).size };   // a name written down with new work is not a match
}
