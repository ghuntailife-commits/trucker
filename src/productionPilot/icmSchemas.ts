import { z } from 'zod';
import { isDay, isMonth, MAX_CENTS } from './basics';

const identifier = z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,39}$/);
export const payee = identifier.min(2);
const word = z.string().trim().min(1).max(40);
const amount = z.number().int().min(-MAX_CENTS).max(MAX_CENTS);
const date = z.string().refine(isDay);
const monthName = z.enum(['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']);
// A reporting week can cross New Year. Its label remains verbatim and never
// assigns a production month or an accounting date.
const period = z.string().max(48).refine(s => {
  const m = /^(20\d\d), Week (0?[1-9]|[1-4]\d|5[0-3]), ([a-z]{3}) (\d{1,2})$/i.exec(s);
  if (!m) return false;
  const month = monthName.options.findIndex(x => x.slice(0, 3).toLowerCase() === m[3].toLowerCase()) + 1;
  return month > 0 && isDay(m[1] + '-' + String(month).padStart(2, '0') + '-' + m[4].padStart(2, '0'));
});
const common = { type: word, line: word, trailer: z.string().max(80), alp: amount };
const advance = z.strictObject({
  ...common, section: z.enum(['Submit', 'Adjustment', 'Returned Initial Premium', 'Decline Counter', 'Decline Counter Offer', 'Lost Business']),
  run: date, plan: z.string().max(40).optional(), impact: amount,
});
const submit = z.strictObject({
  ...common, section: z.enum(['Immediate Release', 'Released from Hold Queue', 'Business in Hold Queue']),
  run: z.union([date, z.literal('')]), submitted: date,
});
const personal = { policy: identifier, writer: identifier, person: z.string().trim().min(1).max(80).regex(/^[^\d@\x00-\x1f\x7f]+$/), own: z.literal(true) };
const weekly = { kind: z.literal('weeklyPreview'), payee, period };
export const weeklyReports = z.discriminatedUnion('source', [
  z.strictObject({ ...weekly, source: z.literal('advance'), rows: z.array(z.strictObject({ ...personal, events: z.array(advance).min(1) })).max(500) }),
  z.strictObject({ ...weekly, source: z.literal('submit'), rows: z.array(z.strictObject({ ...personal, events: z.array(submit).min(1) })).max(500) }),
]).refine(x => new Set(x.rows.map(r => r.policy.toUpperCase())).size === x.rows.length);
const bps = z.number().int().min(-100_000).max(100_000);
export const wgb = z.strictObject({
  kind: z.literal('wgbPreview'), payee, period, month: monthName, net: amount, benchmark: amount, eligible: amount, weekly: amount,
  qualityType: z.enum(['NTG', 'Retention']), qualityBps: bps, adjustmentBps: bps, paid: amount,
});
export type WeeklyPreview = z.infer<typeof weeklyReports>;
export type WgbPreview = z.infer<typeof wgb>;

const pair = z.strictObject({ gross: amount, net: amount });
const month = z.strictObject({ month: z.string().refine(isMonth), life: pair, health: pair, total: pair });
const week = z.number().int().min(1).max(53);
export const mtd = z.strictObject({
  payee, selectedPayee: payee, scope: z.literal('Personal'), week, selectedWeek: week, asOf: date, months: z.tuple([month, month]),
});
