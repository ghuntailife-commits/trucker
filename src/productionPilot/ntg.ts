import type { Doc, Report } from './doc';
import { currentReports, icmMonths } from './icm';

// Signed ICM amounts on a single dated Personal snapshot. Mixing unpaired
// figures from two dates silently invents a ratio when one side is missing.
export function netToGross(r?: Pick<Report, 'gross'|'net'>): number | null {
  return r?.gross != null && r.gross > 0 && r.net != null ? r.net / r.gross : null;
}
export const percent = (value: number | null) => value === null ? '—' : (value * 100).toFixed(1) + '%';

export function ntgTrend(doc: Doc, month?: string) {
  const reports = month ? currentReports(doc, month).reverse()
    : icmMonths(doc).flatMap(m => currentReports(doc, m).slice(-1));
  return reports.map(report => ({ ...report, ratio: netToGross(report) }));
}
