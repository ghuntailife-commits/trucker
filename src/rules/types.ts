// Core data shapes shared by the rules, the database layer and the screens.

export type NumberStatus = '' | 'Good' | 'Backup' | 'Bad' | 'Do Not Call' | 'Cannot Find';
export type Zone = '' | 'ET' | 'CT' | 'MT' | 'PT' | 'AKT' | 'HT' | '?';

/** What the last automatic number swap changed, so a disposition made right after it can put it back. */
export interface SwapMemo {
  at: number;                 // when the swap happened
  status: NumberStatus;       // number status before the swap
  mark: number | null;        // new-number mark before the swap
  cancelRest: boolean;        // the swap also started a rest that should be cancelled
  noteLine: string;           // the note line the swap added
}

/** The contact's spouse, kept on the same household (George, 2026-12-10): their own name and number, so coverage can be added later. */
export interface Spouse { first: string; last: string; phone: string; email?: string }

export interface Contact {
  id: string;                 // permanent contact ID
  list: string;               // state name, or "Hardcards"
  tag: string;                // disposition tag, exact Rules text, '' = none
  dials: number;
  first: string;
  last: string;
  phone: string;              // main number
  job: string;
  company: string;
  city: string;
  state: string;
  backup: string;             // backup number
  notes: string;              // " | " separated, oldest first
  lastDialed: number | null;  // ms
  status: NumberStatus;
  callAt: number | null;      // callback / appointment time, or the end of a rest
  /** Length the agent set for the booking at `at` (calendar engine, 2026-12-21). Only counts while `at === callAt`, so a
   *  new booking made anywhere else starts at the default length again. Missing = default (appointment 30, callback 10). */
  callLen?: { at: number; mins: number } | null;
  linkedin: string;
  zone: Zone;
  newNumberMark: number | null; // dial count when the current main number arrived; x.5 = no new-number priority
  callbackTries: number;
  noShowTries: number;
  /** No-answer follow-up calls since the last presentation (v2). */
  followUpTries?: number;
  swapMemo: SwapMemo | null;
  /** When a Quo call already counted today's dial for this contact (the next No answer within 15 min uses it). */
  quoDialAt?: number | null;
  /** The call (its end time) that the last tapped result already stands for: a later call is a new dial (George, 2026-12-02). */
  callCovered?: number | null;
  seq: number;                // original order inside its list (keeps the old row order for ties)
  /** When the current appointment was last confirmed (v2). */
  confirmedAt?: number | null;
  /** Quick qualifier tags picked on the call screen: Married, Kids, Union... (v2) */
  quals?: string[];
  /** Email given when booking or selling (calendar invite, policy email). */
  email?: string;
  /** Kept off Today until this time: paused by the agent (until they resume) or resting (George, 2026-11-26). */
  holdUntil?: number | null;
  holdKind?: 'pause' | 'rest';
  /** What the calls taught us about the person (src/brief/profile.ts), gleaned by Claude from transcripts (George, 2026-11-27). */
  profile?: import('../brief/profile').Fact[];
  /** When this contact arrived on this agent's Dispatch: import, library delivery or a move (George, 2026-11-27: "date assigned"). */
  addedAt?: number | null;
  /** Dials by earlier agents, kept out of this agent's sight (src/library/carry.ts, George 2026-12-07). */
  priorDials?: number;
  /** Spouse on the same household (George, 2026-12-10). */
  spouse?: Spouse | null;
  /** Automatic reminders turned off for this appointment: the appointment time they were turned off for (a new time turns them back on). */
  remOffAt?: number | null;
  /** They asked not to be called, and the Do Not Call status was changed or a number replaced since. Calls stay blocked and
   *  `nums` keeps every number they had (src/optout/optOut.ts, George 2026-12-22). Undo takes a slip back. */
  optOut?: { at: number; nums: string[] };
  /** Who put them on Do Not Call and what that replaced, so a mistake can be fixed for 3 days (src/optout/mark.ts). */
  dncMark?: { at: number; by: string; was: Pick<Contact, 'tag' | 'callAt' | 'status' | 'phone' | 'callbackTries' | 'noShowTries' | 'followUpTries'> };
  /** Bad numbers this contact already has a replacement for, or the agent stopped looking (src/contacts/badNumbers.ts). */
  badDone?: string[];
  /** POS contacts (George, 2026-12-21): the existing policyholder's policies, read from Impact (src/pos/policy.ts). */
  pos?: import('../pos/policy').PosRecord;
}

export type EventKind = 'Dial' | 'Tag' | 'Swap' | 'Note' | 'Import';

/** One Activity Log row. */
export interface LogEvent {
  at: number;
  contactId: string;
  list: string;
  first: string;
  last: string;
  phone: string;
  kind: EventKind;
  count: number;
  tag: string;
  dials: number;
  /** Tag rows only: a real person was reached (counts as a connect). */
  reach?: boolean;
}

export interface Result {
  contact: Contact;
  events: LogEvent[];
  message: string;
  ignored?: boolean;          // double click: nothing changed
  promoted?: boolean;         // backup became the main number
  dropped?: boolean;          // backup removed / numbers cleared
  refused?: string;           // reason the action was refused
}
