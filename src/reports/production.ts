import { pAt, isClose, SOURCE_LABEL, type SaleRecord } from '../rules/results';
import { prodMonth } from '../rules/prodMonth';
import { addDays, parts, startOfDay } from '../rules/time';
import { funnel, type Range } from './results';
import type { LogEvent } from '../rules/types';

export type Interval = 'Day' | 'Week' | 'Month';
export function totals(rows: SaleRecord[]) {
  let standard = 0,
    trial = 0,
    closes = 0,
    excluded = 0;
  for (const row of rows) {
    if (isClose(row)) closes++;
    if (row.noProd) {
      excluded++;
      continue;
    }
    const cents = Math.round(row.alp * 100);
    if (row.alpType === 'Trial') trial += cents;
    else standard += cents;
  }
  return {
    standard: standard / 100,
    trial: trial / 100,
    total: (standard + trial) / 100,
    closes,
    excluded,
    policies: rows.length,
  };
}

export function production(sales: SaleRecord[], log: LogEvent[], range: Range) {
  const rows = sales.filter((s) => pAt(s) >= range.from && pAt(s) < range.to);
  const groups = new Map<string, SaleRecord[]>();
  for (const sale of rows) {
    const label = sale.source ? SOURCE_LABEL[sale.source] : sale.who?.list || 'Unspecified';
    const group = groups.get(label) ?? [];
    group.push(sale);
    groups.set(label, group);
  }
  const sources = Array.from(groups, ([label, items]) => ({ label, items, ...totals(items) })).sort(
    (a, b) => b.total - a.total,
  );
  return { ...totals(rows), rows, sources, activity: funnel(log, sales, range) };
}

// Accept the selected ledger rows. Empty dates are part of the trend.
export function buckets(rows: SaleRecord[], range: Range, interval: Interval, tz: string) {
  const sorted = [...rows].sort((a, b) => pAt(a) - pAt(b));
  const result = [];
  let i = 0;
  for (let from = range.from; from < range.to;) {
    const day = startOfDay(from, tz);
    const month = interval === 'Month' ? prodMonth(from, tz) : null;
    const next = month
      ? month.next
      : addDays(day, interval === 'Day' ? 1 : 7 - ((parts(day, tz).wd + 6) % 7), tz);
    const to = Math.min(next, range.to);
    const items: SaleRecord[] = [];
    while (i < sorted.length && pAt(sorted[i]) < to) {
      if (pAt(sorted[i]) >= from) items.push(sorted[i]);
      i++;
    }
    result.push({
      from,
      to,
      items,
      month: month && month.label.slice(0, 3) + ' ' + month.y,
      ...totals(items),
    });
    from = to;
  }
  return result;
}
