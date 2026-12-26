// Which saved result is which (George, 2026-12-26). Results have no id of their own: a sale, a no-sale or a history line is
// known by when it happened and whose it is. A place in the list is never enough, because a sale added with an earlier date
// moves every one after it. Pure, tested in test/changes.test.ts and test/amend.test.ts.
export type RecordList = 'log' | 'sales' | 'noSales';

/** The same record before and after an edit. A spouse's policy is its own sale. */
export function recordKey(list: RecordList, x: unknown): string {
  const r = x as { at?: number; contactId?: string; kind?: string; spouse?: boolean };
  return [r?.at, r?.contactId, list === 'log' ? r?.kind : list === 'sales' && r?.spouse ? 'spouse' : ''].join('|');
}

/** The same value, whatever order the database put its fields in. A field that is missing counts the same as undefined. */
export function sameRecord(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || !a || !b || Array.isArray(a) !== Array.isArray(b)) return false;
  const x = a as Record<string, unknown>, y = b as Record<string, unknown>;
  if (Array.isArray(a) && a.length !== (b as unknown[]).length) return false;
  return [...new Set([...Object.keys(x), ...Object.keys(y)])].every(k => sameRecord(x[k], y[k]));
}
