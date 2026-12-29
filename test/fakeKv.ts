// A small stand-in for the database's kv and quo_events tables: filters, paging, and one row per key and part.
export type Row = Record<string, unknown>;
export const store = () => ({ kv: [] as Row[], events: [] as Row[], down: '' as '' | 'kv' | 'quo_events',
  /** tables that can be read but not written */ noSave: [] as string[],
  /** runs as each request reaches the database, before it is answered */ on: null as null | ((t: string, op: string, key: string) => unknown) });
export function fakeDb(st: ReturnType<typeof store>) {
  return { from: (t: 'kv' | 'quo_events') => {
    const f: ((r: Row) => boolean)[] = []; let op = 'select', key = '', p: Row = {}, skip = false, one = false, a = 0, b = 999;
    const run = async () => {
      await new Promise(r => setTimeout(r, 0));   // lets two callers really overlap
      await st.on?.(t, op, String(p.key ?? key));
      if (st.down === t) return { data: null, error: { message: 'busy' } };
      if (op !== 'select' && st.noSave.includes(t)) return { data: null, error: { message: 'could not save' } };
      const rows = t === 'kv' ? st.kv : st.events, hit = rows.filter(r => f.every(x => x(r)));
      if (op === 'insert' || op === 'upsert') {
        const old = rows.find(r => (t === 'kv' ? r.key === p.key && r.part === p.part : !!p.id && r.id === p.id));
        if (old && op === 'insert') return { data: null, error: { code: '23505', message: 'dup' } };
        if (old) { if (!skip) Object.assign(old, p); } else rows.push({ ...p });
      }
      if (op === 'update') hit.forEach(r => Object.assign(r, p));
      if (op === 'delete') hit.forEach(r => rows.splice(rows.indexOf(r), 1));
      const sorted = t === 'quo_events' ? [...hit].sort((x, y) => String(y.at).localeCompare(String(x.at))) : hit;
      return { data: one ? sorted[0] ?? null : sorted.slice(a, b + 1), error: null };
    };
    const q: Row = {}, set = (o: string) => (v?: Row, x?: { ignoreDuplicates?: boolean }) => { op = o; p = v ?? {}; skip = !!x?.ignoreDuplicates; return q; };
    return Object.assign(q, { select: () => q, order: () => q, limit: (n: number) => { b = n - 1; return q; }, range: (x: number, y: number) => { a = x; b = y; return q; },
      insert: set('insert'), update: set('update'), delete: set('delete'), upsert: set('upsert'),
      eq: (k: string, v: unknown) => { if (k === 'key') key = String(v); f.push(r => r[k] === v); return q; }, in: (k: string, v: unknown[]) => { f.push(r => v.includes(r[k])); return q; },
      gte: () => q, lt: () => q, not: () => q, like: () => q, maybeSingle: () => { one = true; return run(); }, then: (x: (v: unknown) => unknown, y?: (e: unknown) => unknown) => run().then(x, y) });
  } };
}
