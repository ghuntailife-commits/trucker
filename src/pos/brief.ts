// AI policy brief for POS households (George, 2026-12-21 9:56 PM): make sense of what the agent is looking at on an
// Impact policy (codes like RATED 1, PERM TABL, POL MD, DLR, AP1GO, NOWOP NOADB) from the AIL material already in
// Spotter, and lay out a plan for the call (adding coverage, ADB match) from the workshop and 50 Mil God's Way POS
// material. Only policy facts go to Claude: no address, email, phone or full date of birth.
import type { Contact } from '../rules/types';
import { recordedOwner, insuredBriefs, ownerDisplay, lifeTotal, policiesFor, policyHistory, policyStatus, draftedOf, type PosPolicy } from './policy';

const first = (nm: string) => { const n = ownerDisplay(nm); return n.split(' ')[0] || ''; };

/** The policies as plain lines for Claude: plans, status, billing, owner/payer by first name, comments and codes. */
import type {Rules} from './decisions';
export function policyFacts(c: Contact, now = Date.now(),rules?:Rules): string {
  const pols = c.pos?.policies ?? [];
  const main = pols.find(p => !p.assocOf) ?? pols[0];
  const lines: string[] = [];
  const briefs = insuredBriefs(c, now,rules);
  lines.push(`Household of ${c.first} (main policy: ${main ? `${first(main.name)}'s #${main.policyNumber}` : 'unknown'}), ${pols.length} policies, state ${c.state || main?.state || '?'}.`);
  for (const b of briefs) {
    const history=policyHistory(policiesFor(pols,b.name), now);
    lines.push(`Insured ${b.name.split(' ')[0]}, age ${b.age || '?'}, ${b.gender || ''}: total in-force life $${lifeTotal(b)}, whole life $${b.wl}, term $${b.term}, additional accidental $${b.acc}, premium $${b.monthly.toFixed(2)}/mo; ${b.active} active, ${b.pending} pending, ${history.lapsed} lapsed, ${history.declines.length} previously declined.`);
  }
  for (const p of pols) {
    const f = p.fields;
    const plans = p.plans.map(x => `${x.plan} cov ${x.coverage} annprem ${x.annPrem} cease ${x.cease} age ${x.age}`).join('; ');
    lines.push([
      `Policy #${p.policyNumber}${p === main ? ' (MAIN)' : ''}: insured ${first(p.name)} age ${p.age}`,
      `status ${policyStatus(p)} (Stage ${f.Stage ?? ''}, StatusCode ${f.StatusCode ?? ''})`,
      `issued ${f.IssueDate ?? ''}, paid to ${f.Paidto ?? ''}, ${f.FormCode ?? ''} ${f.BillingMode ?? ''}, due day ${f.DueDay ?? ''}`,
      `${draftedOf(p) ? `premium ${draftedOf(p).toFixed(2)}/mo by bank draft` : `monthly ${f.MonthlyBilling ?? ''}`}, annual ${f.AnnualBilling ?? ''}, loan value ${f.LoanValue ?? ''}, susp ${f.Susp ?? ''}, entry ${f.Entry ?? ''}`,
      `owner ${recordedOwner(p)?first(recordedOwner(p)):"unrecorded"}, payer ${p.payer?first(p.payer):"unrecorded"}, beneficiary ${p.beneficiary ? first(p.beneficiary.split(/[\/&]/)[0]) : 'none'}`,
      `affiliation ${f.AffiliationName ?? ''}, written by ${f.AgentName && !/not available/i.test(f.AgentName) ? 'another agent' : 'unknown'}`,
      `plans: ${plans || 'none'}`,
      `comments: ${p.comments || 'none'}`, `requirements: ${p.requirements || 'none'}`,
      ...(p.alerts.length ? [`alerts: ${p.alerts.join(' | ')}`] : []),
    ].join('\n  '));
  }
  return lines.join('\n');
}

/** The odd words and codes on these policies: what the agent needs decoded, and what Spotter's search looks for. */
export function policyCodes(c: Contact): string[] {
  const out = new Set<string>();
  for (const p of c.pos?.policies ?? []) {
    for (const x of p.plans) out.add(x.plan.toUpperCase());
    const words = `${p.comments} ${p.requirements} ${p.fields.AffiliationName ?? ''} ${p.fields.Entry ? `ENTRY ${p.fields.Entry}` : ''}`.toUpperCase();
    for (const m of words.matchAll(/\b(RATED\s*\d*|PERM\s+TABL\w*|TABLE\s*\w+|POL\s+MD|DLR|AP1\w*|UWLT\w*|PSRET|NOWOP|NOADB|NOGIO|LOAN|UN-[A-Z]+|PO-POS|P-POS|RF-REF|ENTRY\s+[A-Z]{2}|[A-Z]{2,}\d*[A-Z]*)(?==|\b)/g)) {
      const w = m[1].replace(/\s+/g, ' ').trim();
      if (w.length >= 2 && !/^(THE|AND|FOR|POL|MD|TO|OF)$/.test(w)) out.add(w);
    }
  }
  return [...out].slice(0, 40);
}

/** Cache key: changes when a policy is re-imported (activity date) or its status changes. */
export const posBriefKey = (c: Contact) => `pos:${c.id}:${(c.pos?.policies ?? []).map((p: PosPolicy) => `${p.policyNumber}.${p.fields.ActivityDate ?? ''}.${p.fields.Stage ?? ''}${policyStatus(p)==='Declined'?'.declined':''}`).join(',')}`;

export interface PosBrief {
  codes: { code: string; meaning: string }[];
  snapshot: string[]; opportunities: string[]; plan: string[]; watch: string[];
  sources: { n: number; title: string }[];
  at: number;
}

/** Reads Claude's answer: CODES / SNAPSHOT / OPPORTUNITIES / PLAN / WATCH OUT sections. */
export function parsePosBrief(text: string): Omit<PosBrief, 'sources' | 'at'> {
  const out = { codes: [] as PosBrief['codes'], snapshot: [] as string[], opportunities: [] as string[], plan: [] as string[], watch: [] as string[] };
  let sec: keyof typeof out | null = null;
  for (const raw of text.split('\n')) {
    const ln = raw.trim();
    const h = ln.replace(/[*#:]/g, '').trim().toUpperCase();
    if (/^CODES?\b/.test(h) && ln.length < 30) { sec = 'codes'; continue; }
    if (/^SNAPSHOT\b/.test(h) && ln.length < 30) { sec = 'snapshot'; continue; }
    if (/^OPPORTUNIT/.test(h) && ln.length < 30) { sec = 'opportunities'; continue; }
    if (/^(CALL )?PLAN\b/.test(h) && ln.length < 30) { sec = 'plan'; continue; }
    if (/^WATCH/.test(h) && ln.length < 30) { sec = 'watch'; continue; }
    if (!ln || !sec) continue;
    const item = ln.replace(/^([-*•]|\d+[.)])\s*/, '').replace(/\*\*/g, '');
    if (sec === 'codes') {
      const m = item.match(/^(.{1,40}?)\s*(?:—|–|-|:)\s+(.+)$/);
      if (m) out.codes.push({ code: m[1].trim(), meaning: m[2].trim() });
    } else out[sec].push(item);
  }
  return out;
}

export const POS_BRIEF_SYSTEM = `You write the policy brief an American Income Life (AIL) agent reads right before calling an existing policyholder household (a POS lead) from Impact. The goal of the call is to add coverage to their policy (and collect referrals).

Use the numbered passages (AIL agency material, the ARCbot library, workshops, 50 Mil God's Way POS training, Dispatch's own notes, the ADB match material). Rules:
- Decode every code and odd word on the policies that an agent might not know (plan codes, rider codes, RATED / table ratings, PERM TABL, POL MD, DLR, requirement codes like AP1/AP1GO/UWLT3/PSRET, NOWOP/NOADB, LOAN=, affiliation codes like PO-POS or UN-WILLKIT, Entry codes, form codes, status codes). Cite the passage like [3] when a passage explains it. When no passage explains it, give your best reading and end it with "(not in our guides, check with your manager)". Never present a guess as fact.
- Prioritize the main policy. Review the other household policies separately. Keep each insured’s total life coverage and monthly premium together across issue years. Keep accidental coverage separate. Use the recorded billing terms and paid-to date only. Have the agent verify payment status in Impact.
- A declined application is not a lapse. Never describe a decline as previously in force or suggest reinstating it, even if its stage reads Lapsed.
- Underwriting statements (rated, trial, decline, limits) only from the ARCbot library or Dispatch rulings, cited.
- The plan is practical and short: who to reach first (the owner and payer decide), what to review, what to offer (for example an ADB match, more whole life, coverage for a spouse or child who has none, reinstating a lapsed policy), and how to ask for referrals. Base offers on the passages and the actual numbers on the policies.
- Never name George; credit his material as (Dispatch / our team).
- Plain words, short lines. No address, phone or email in the answer.

Use exactly these section headings, each on its own line, with "- " bullets under each (numbered steps under PLAN):
CODES
(each line: CODE — what it means [n])
SNAPSHOT
(3 to 5 bullets: who is covered, how much and what kind, how long they have been clients, anything off like lapsed, rated, loans or wrong numbers)
OPPORTUNITIES
(2 to 5 bullets)
PLAN
(4 to 7 numbered steps for the call)
WATCH OUT
(0 to 3 bullets)`;
