// Notes are stored oldest first. On screen, the dated call history comes first (newest first), then research notes,
// so the latest result is what the agent reads during a call. Same as v27's Today list.
const HIST = /^(\d{1,2}\/\d{1,2}\D|Bad number:)/;

export function notesNewestFirst(notes: string): string[] {
  const s = String(notes || '');
  if (!s.trim()) return [];
  const p = s.split(' | ').map(x => x.trim()).filter(Boolean);
  const hist: string[] = [], other: string[] = [];
  for (const x of p) (HIST.test(x) ? hist.unshift(x) : other.push(x));
  return [...hist, ...other];
}

export const isHistoryNote = (line: string) => HIST.test(line);

const d10 = (s: string) => s.replace(/\D/g, '').slice(-10);
/** A line that says the main number changed (George, 2026-12-05: after a backup is promoted, the old number's
 *  "wrong number" and "bad number" notes read as if they were about the number being called now). */
const SWITCH = /^(?:\d{1,2}\/\d{1,2}:\s*)?(?:Bad number:\s*(.+)|.*\bis now the main number\b.*|New main number\b.*)$/i;

/** The call history split where the main number last changed: lines about the number being dialed now, and the
 *  older ones (about the old number), both newest first. Research lines (not dated) stay with "now". */
export function splitByNumber(notes: string, phone: string): { now: string[]; old: string[]; oldNumber: string } {
  const p = String(notes || '').split(' | ').map(x => x.trim()).filter(Boolean);
  const cur = d10(phone || '');
  let at = -1, oldNumber = '';
  p.forEach((l, i) => {
    const m = l.match(SWITCH);
    if (!m) return;
    if (m[1] && cur && d10(m[1]) === cur) return;      // "Bad number" for an older number that is the main number now? not a switch
    at = i; oldNumber = m[1]?.trim() || (l.match(/\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}/g) ?? []).find(n => d10(n) !== cur) || oldNumber;
  });
  if (at < 0) return { now: notesNewestFirst(notes), old: [], oldNumber: '' };
  const now: string[] = [], old: string[] = [];
  p.forEach((l, i) => (i <= at && isHistoryNote(l) && !(cur && d10(l).length === 10 && l.replace(/\D/g, '').includes(cur)) ? old : now).push(l));
  return { now: notesNewestFirst(now.join(' | ')), old: notesNewestFirst(old.join(' | ')), oldNumber };
}

/** The day of the latest text sent to this contact ("12/9"), from Quo or Dispatch, or null if never texted
 *  (George 2026-12-09: a Texted mark on the Contacts list, mostly for Hardcards texted from Quo). */
export function lastTexted(notes: string): string | null {
  for (const x of notesNewestFirst(notes)) {
    const m = x.match(/^(\d{1,2}\/\d{1,2})(?: .*?)?: Texted \((?:Quo|Dispatch)\)/);
    if (m) return m[1];
  }
  return null;
}
