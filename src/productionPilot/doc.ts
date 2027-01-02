// What the pilot saves (T-030). One private document for George, kept apart from Dispatch's own data. Six things stay
// separate on purpose: weekly evidence, ICM report totals, ICM rows matched to a policy, Backend releases, George's own marks, and open work. None of them
// can change another, and none of them can change a sale.
import type { ReleaseMonth } from './bridge';
import type { WeeklyPreview } from './icmSchemas';
import type { ModWork } from './mod';
import type { Close, Insured } from './sales';

/** Month-to-date totals copied from one ICM report. They are running totals, so the newest report is the answer and is never added to an older one. */
export interface Report { id: string; month: string; asOf: string; gross: number | null; net: number | null; note: string; seq: number; at: number; voided: Voided | null }
/** One signed row that explains part of a report. It belongs to one policy at most, and is never added to the total. */
export interface Credit { id: string; month: string; run: string; ref: string; gross: number; net: number; policyId: string | null; maybe: string[]; note: string; seq: number; at: number; voided: Voided | null; was: { gross: number; net: number; at: number; why: string }[]; separateFrom?: string[] }
export interface Voided { at: number; why: string }
/** Policy and application numbers are text, so leading zeros stay. `insuredId` null = held until George confirms who it is. */
export interface Policy { id: string; number: string; app: string; writer: string; insuredId: string | null; at: number }

export const STAGES = [
  { id: 'sent', label: 'Transmitted', hint: 'Only if you have proof of the date' }, { id: 'submitted', label: 'AWS submitted', hint: 'Submitted Date in View Application' },
  { id: 'cleared', label: 'AWS notes cleared', hint: 'Underwriter says good to go' }, { id: 'sga', label: 'SGA approved', hint: 'SGA Approval Date in AWS' }, { id: 'uploaded', label: 'ICM upload', hint: 'ICM Weekly Submit' },
] as const;
export type Stage = (typeof STAGES)[number]['id'];
export const TAGS = [
  { id: 'showing', label: 'Showing in ICM' }, { id: 'netted', label: 'Netted' }, { id: 'nsf', label: 'Insufficient funds' }, { id: 'withdrawn', label: 'Withdrawn' }, { id: 'canceled', label: 'Canceled' },
] as const;
export type Tag = (typeof TAGS)[number]['id'];
export interface Seen { day: string; note: string; at: number }
export interface Track { stages: Partial<Record<Stage, Seen>>; tags: Partial<Record<Tag, Seen>> }

/** Who answers each one. George's words (2026-12-29): underwriting or home office, never anything that sounds like another company. Null = nobody but him. */
export type Desk = 'underwriting' | 'home office';
export const KINDS = {
  note: { label: 'AWS sales note', by: 'underwriting' }, form: { label: 'Questionnaire request', by: 'underwriting' }, mod: { label: 'MOD', by: 'home office' }, conservation: { label: 'Conservation', by: 'home office' },
  delivery: { label: 'Delivery requirement', by: 'home office' }, underwriter: { label: 'Underwriter follow-up', by: 'underwriting' }, eapp: { label: 'eApp follow-up', by: 'underwriting' }, manual: { label: 'My follow-up', by: null },
} as const satisfies Record<string, { label: string; by: Desk | null }>;
export type Kind = keyof typeof KINDS;
export const upper = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
/**
 * One thing to handle. `waiting` means George did his part. Only a recorded answer from underwriting or home office makes it `done`.
 * Seeing it on a list, or not seeing it, is written down and changes nothing.
 */
export interface Item {
  id: string; kind: Kind; insuredId: string | null; policyId: string | null; who: string; ref: string; text: string;
  opened: string | null; due: string | null; state: 'open' | 'waiting' | 'done'; at: number;
  reply: { day: string; what: string; check: string | null; at: number } | null;
  answer: { day: string; proof: string; at: number } | null;
  listed: { on: boolean; day: string; at: number } | null;
  past: { what: string; day: string; at: number }[];
  /** The steps of a MOD. Left out on everything else, and on a MOD saved before the steps existed. */
  mod?: ModWork;
}
/** What Dispatch said about a person when the pilot first kept something on them. It spots a sale that moved or changed name. */
export interface Label { name: string; soldAt: number; contactId: string; spouse: boolean; original: number }

/** Weekly evidence has no payee field. Preserve each report family's own event type. */
type WithoutPayee<T> = T extends WeeklyPreview ? Omit<T, 'payee'> : never;
export type ArchivedWeek = WithoutPayee<WeeklyPreview>;
export const archiveTooLarge = (x: unknown) => new TextEncoder().encode(JSON.stringify(x)).byteLength > 1_500_000;
const shortMonths = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
/** Use the statement year, even for Week 01 printed in December. A different
 * printed date for the same week is a conflict, never a second statement.
 * The calendar day is only for future-date validation, never production credit. */
export function archiveLabel(r: Pick<ArchivedWeek, 'source' | 'period'>) {
  const m = /^(20\d\d), Week (\d{1,2}), ([a-z]{3}) (\d{1,2})$/i.exec(r.period);
  if (!m) return null;
  const week = m[2].padStart(2, '0'), month = m[3][0].toUpperCase() + m[3].slice(1).toLowerCase();
  const calendarYear = Number(m[1]) + (week === '01' && month === 'Dec' ? -1 : week >= '52' && month === 'Jan' ? 1 : 0);
  const day = [calendarYear, String(shortMonths.indexOf(month) + 1).padStart(2, '0'), m[4].padStart(2, '0')].join('-');
  return { key: [r.source, m[1], week].join('|'), period: m[1] + ', Week ' + week + ', ' + month + ' ' + Number(m[4]), day };
}

export interface Doc {
  /** Only explicitly archived Personal statements. No credits or policy links are created. */
  weekly?: Record<string, ArchivedWeek>;
  /** Monthly account summaries, keyed by release month. Omit entirely until the first save. */
  releases?: Record<string, ReleaseMonth>;
  reports: Record<string, Report>; credits: Record<string, Credit>; policies: Record<string, Policy>;
  tracks: Record<string, Track>; items: Record<string, Item>; links: Record<string, string>; labels: Record<string, Label>;
}
export const PARTS = ['reports', 'credits', 'policies', 'tracks', 'items', 'links', 'labels', 'releases', 'weekly'] as const;
export type Part = (typeof PARTS)[number];
export const emptyDoc = (): Doc => ({ reports: {}, credits: {}, policies: {}, tracks: {}, items: {}, links: {}, labels: {} });

export const peopleOf = (closes: Close[]) => new Map(closes.flatMap(c => c.insureds.flatMap(i => (i.id ? [[i.id, i] as [string, Insured]] : []))));
export const labelOf = (i: Insured): Label => ({ name: i.name, soldAt: i.at, contactId: i.contactId, spouse: i.spouse, original: i.original });
/** Does the pilot keep anything on this person? */
export const hasData = (d: Doc, id: string) => !!d.tracks[id] || Object.values(d.items).some(x => x.insuredId === id) || Object.values(d.policies).some(x => x.insuredId === id);
/** People the pilot keeps something on, whose sale is no longer where it was in Dispatch. */
export const orphans = (d: Doc, people: Map<string, Insured>) => Object.keys(d.labels).filter(id => !people.has(id) && hasData(d, id)).sort();
