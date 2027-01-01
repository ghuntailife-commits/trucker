// All currency is integer cents. Ledger balances keep the statement's signs.
// The website independently reconciles every monthly summary it displays.
import { z } from 'zod';
import { isDay, isMonth, MAX_CENTS } from './basics';

const amount = z.number().int().min(-MAX_CENTS).max(MAX_CENTS);
const gross = amount.nonnegative();
const count = z.number().int().min(0).max(5000);
const day = z.string().refine(isDay).nullable();
const month = z.string().regex(/^20\d\d-/).refine(isMonth);
const serial = (v:string) => Number(v.slice(0,4))*12+Number(v.slice(-2));
const text = (n: number) => z.string().trim().max(n).regex(/^[^\u0000-\u001F\u007f<>]*$/);
const source = z.enum(['Applications','MODs','Conservation']);
const ledger = z.strictObject({
  opening: amount, backend: gross, backendDebit: gross, appointment: amount,
  vote: amount, fees: amount, act: amount, att: amount, other: amount
});
export const releaseSchema = z.strictObject({
  month, prior:month, status:z.enum(['matched','conflict','missing']),
  payment:z.enum(['matched','review','absent']), payDate:day, cycle:day,
  net:amount.nullable(), ach:z.boolean().nullable(), cleared:z.boolean().nullable(),
  cash:gross, prepaid:amount, firstPrepaid:amount, initial:amount, ending:amount,
  transfer:gross, renewal:amount, aal:amount, accounts:z.number().int().min(1).max(100),
  ledger:ledger.nullable()
}).refine(m => {
  if(serial(m.month)!==serial(m.prior)+1 || m.cash>Math.max(-m.ending,0)) return false;
  if([m.payDate,m.cycle].some(d=>d && d.slice(0,7)!==m.month)) return false;
  if(m.payment==='matched' ? (!m.cash || !m.payDate || !m.cycle || m.net===null)
    : (m.cycle!==null || m.net!==null || m.ach!==null)) return false;
  if(m.cleared && !m.cash) return false;
  const l=m.ledger;
  if(!l) return m.status!=='matched';
  return m.status==='matched' && m.ending===l.opening-l.backend+l.backendDebit-m.renewal+
    m.aal+l.appointment+l.vote+l.fees+l.act+l.att+l.other;
});

const summary = z.strictObject({title:text(100).min(1),period:text(60).min(1),
  lines:z.array(z.tuple([text(130).min(1),text(180).min(1)])).min(1).max(1600)});
const sourceCheck=z.strictObject({source,partial:z.boolean(),count,skipped:count});
const policyCheck=z.strictObject({source,tail:z.string().regex(/^[A-Z0-9_.-]{0,4}$/),
  status:text(100),match:z.enum(['exact','review','unmatched']),reason:text(200).min(1),
  icmStatus:text(140),followUp:text(200).min(1)});
export const reviewSchema = z.strictObject({
  kind:z.literal('bridgePreview'),payee:z.string().regex(/^\d{2,16}$/),
  months:z.array(releaseSchema).max(36),reports:z.array(summary).max(16),
  sources:z.array(sourceCheck).max(3),cases:z.array(policyCheck).max(3000)
}).refine(x => x.months.length+x.reports.length+x.sources.length>0 &&
  new Set(x.months.map(m=>m.month)).size===x.months.length &&
  new Set(x.sources.map(s=>s.source)).size===x.sources.length &&
  x.cases.every(c=>x.sources.some(s=>s.source===c.source) && (c.match!=='exact'||!!c.tail)) &&
  x.sources.every(s=>x.cases.filter(c=>c.source===s.source).length<=s.count));
export type ReleaseMonth=z.infer<typeof releaseSchema>;
export type Summary=z.infer<typeof summary>;
export type SourceCheck=z.infer<typeof sourceCheck>;
export type PolicyCheck=z.infer<typeof policyCheck>;
export type BridgeReview=z.infer<typeof reviewSchema>;
