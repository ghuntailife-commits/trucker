import type { CallTags } from './coach';
import type { StudyCall, learnInput } from './playbook';

export type EventRow = { id: string; at: string; created_at: string; type: string; ai_tags: CallTags | null };
export interface Checkpoint {
  // Before installation, events through the legacy watermark were already studied.
  baseline: number; installed: string; stamp: string; offset: number;
  withoutTags: number; more: boolean;
}
export function planBatch(rows: EventRow[], cp: Checkpoint, limit = 80) {
  const calls: StudyCall[] = [];
  let units = 0, used = 0, missing = 0;
  for (const r of rows) {
    const t = r.ai_tags;
    if (t && Array.isArray(t.exchanges)) {
      const meeting = r.type === 'meet.presentation';
      const opener = meeting || ['Wrong number', 'Voicemail', 'No answer'].includes(t.outcome) ? '' : t.opener;
      const n = t.exchanges.length + (opener ? 1 : 0);
      if (units && units + n > limit) break;
      units += n;
      calls.push({ id: r.id, at: Date.parse(r.at), agent: '', note: '', stage: t.stage,
        outcome: meeting ? 'Meet presentation — ' + t.outcome : t.outcome, exchanges: t.exchanges, opener });
    } else missing++;
    used++;
  }
  const stamp = rows[used - 1]?.created_at ?? cp.stamp;
  let offset = stamp === cp.stamp ? cp.offset : 0;
  for (let i = used - 1; i >= 0 && rows[i].created_at === stamp; i--) offset++;
  return { calls, used, units, checkpoint: { ...cp, stamp, offset, withoutTags: cp.withoutTags + missing, more: used < rows.length } };
}

// Never advance on a truncated or duplicated filing.
export function completeFiling(input: ReturnType<typeof learnInput>, result: unknown) {
  const o = result as Record<string, unknown> | null;
  function covers(key: string, field: string, expected: { id: string }[]) {
    const entries = o?.[key];
    const ids = new Set(expected.map(x => x.id));
    return Array.isArray(entries) && entries.every(e => e && ids.delete(e[field])) && !ids.size;
  }
  return covers('exchanges', 'x', input.xs) && covers('openers', 'c', input.cs);
}

// Keep the prompt bounded as the library grows. Preserve the full book when applying results.
export function relevantBook(book: import('./playbook').Playbook, calls: StudyCall[]) {
  const words = (s: string) => s.toLowerCase().match(/[a-z0-9']+/g) ?? [];
  function rank<T extends { line: string; tried: number }>(rows: T[], samples: string[], cap: number) {
    if (rows.length <= cap) return rows;
    const grams = (s: string) => {
      const w = words(s);
      return w.map((x,i) => x + ' ' + (w[i+1] ?? ''));
    };
    const seen = new Set(samples.flatMap(grams));
    const exact = new Set(samples.map(s => s.trim().toLowerCase()));
    const score = (r: T) => {
      if (exact.has(r.line.trim().toLowerCase())) return 2;
      const g = grams(r.line);
      return g.filter(x => seen.has(x)).length / Math.max(1,g.length);
    };
    return rows.map(r => ({ r, n: score(r) })).sort((a,b) => b.n - a.n || b.r.tried - a.r.tried)
      .slice(0,cap).map(x => x.r);
  }
  return { ...book, openers: rank(book.openers, calls.map(c => c.opener ?? ''), 110),
    rebuttals: rank(book.rebuttals, calls.flatMap(c => c.exchanges.map(e => e.agentSaid)), 140) };
}
