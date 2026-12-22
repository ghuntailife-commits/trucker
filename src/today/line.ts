// The dialing line on Today: the order auto-dial goes in. Moved unchanged out of the `line` memo in app/page.tsx
// (Claude, 2026-12-22, exact move; George approved the extraction). Same inputs, same order, same row objects.
// Rules (George, 2026-12-01 / 12-03): from the picked row down when there is one; otherwise top to bottom as the list
// shows on screen when the agent sorted it by a column or picked a tab, else the rules' order. A timed callback that
// comes due still goes first; one already due when the agent picked a row waits its turn.
import { tagKind } from '../rules/tags';
import type { Contact } from '../rules/types';

export interface LineRow { contact: Contact; why: string; done: boolean; category: number }

/** Callbacks, follow-ups and no-shows still to call: the Priority tab. */
export function priorityDue(row: { done: boolean; category: number; why: string }) {
  return !row.done && row.category === 1 && /^(Callback|Follow-up|No-show)/.test(row.why);
}

export interface LineInput<R extends LineRow> {
  /** d.today: every row the rules built, done ones included. */
  today: readonly R[];
  /** d.queue: today's rows not done, in the rules' order. */
  queue: readonly R[];
  /** The table rows as shown (tab filter and column sort applied). */
  rows: readonly R[];
  now: number;
  /** "Start dialing here": the row ids from the picked one down, as they showed on screen when picked. */
  anchorIds: readonly string[] | null;
  anchorAt: number;
  /** The table is sorted by a column. */
  sorted: boolean;
  /** The tab picked: 'All', 'Priority' or a group. */
  filter: string;
}

export function dialLine<R extends LineRow>({ today, queue, rows, now, anchorIds, anchorAt, sorted, filter }: LineInput<R>): R[] {
  const open = new Map(today.filter(r => !r.done).map(r => [r.contact.id, r]));
  const view = sorted || filter !== 'All' ? rows.filter(r => !r.done) : (queue as R[]);
  let out = view;
  if (anchorIds) {
    const down = anchorIds.map(id => open.get(id)).filter((r): r is NonNullable<typeof r> => !!r);
    if (down.length) {
      const anchored = new Set(anchorIds);
      out = filter === 'Priority' ? [...down.filter(priorityDue), ...view.filter(r => !anchored.has(r.contact.id))] : down;
    }
  }
  // a callback already due when the agent picked a row waits its turn; one that comes due after still cuts in
  const dueCb = queue.find(r => (filter !== 'Priority' || priorityDue(r)) && tagKind(r.contact.tag) === 'callback' && r.contact.callAt != null && r.contact.callAt <= now && (!anchorIds || r.contact.callAt > anchorAt));
  return dueCb ? [dueCb, ...out.filter(r => r.contact.id !== dueCb.contact.id)] : out;
}
