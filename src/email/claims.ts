// Promises AIL's guides don't support (Codex review of PR #85, E2). The standard wording avoids them, but an agent's saved
// My emails wording, an edit typed into the preview, or an opening Claude wrote can still bring one back. The send
// route checks the finished email and asks the agent to review those sentences first. It never changes the wording.
// Pattern matching, so it can miss a promise worded in a new way. Pure; tested in test/emailClaims.test.ts.

export interface ClaimWarning { quote: string; why: string }

const NUM = '(?:\\d+|one|two|three|four|five|a few|a couple(?: of)?)';
const HOURS_DAYS = new RegExp(`\\b${NUM}\\s*(?:(?:-|–|—|to|or)\\s*${NUM}\\s*)?-?\\s*(?:(?:business|working)\\s+)?(?:hours?|hrs?|days?)\\b|\\b(?:same|next)[- ]day\\b|\\bovernight\\b`, 'i');
const PAYS = /\b(?:pay|pays|paid|paying|payouts?|pay-outs?|payments?|funds|claims?|death benefits?)\b/i;
const TO_FAMILY = /\b(?:pays? out|paid out|payouts?|beneficiar(?:y|ies)|family|death|claims?|funeral)\b/i;
const PREMIUM = /\b(?:premiums?|draft(?:s|ed)?|payment)\b/i;
/** "does not guarantee payment", "is not a guarantee", "does not make the claim pay faster": the honest wording. */
const DENIED = /\b(?:not|never|cannot|\w+n['’]t)\s+(?:\w+\s+){0,5}?(?:guarantee[sd]?|fast(?:er)?|quick(?:er|ly)?|sooner)(?:\s+(?:of\s+)?(?:payment|payouts?))?/gi;

const RULES: { why: string; hit: (s: string) => boolean }[] = [
  { why: 'AIL’s guide says the Freedom of Choice form “does not result in faster payment of the claim.” Take out the time or the promise of speed.',
    hit: s => {
      if (HOURS_DAYS.test(s) && (PAYS.test(s) || /\bmoney\b/i.test(s)) && (!PREMIUM.test(s) || TO_FAMILY.test(s))) return true;
      const t = s.replace(DENIED, ' ');
      return PAYS.test(t) && TO_FAMILY.test(t) && /\b(?:fast(?:er)?|quick(?:er|ly)?|right away|immediately|instantly|without (?:any )?(?:delay|waiting))\b/i.test(t)
        || /\bmonths?\b/i.test(t) && /\b(?:pay out|paid out|payouts?|claim)\b/i.test(t);
    } },
  { why: 'Benefits depend on the policy terms and a claim review. AIL’s guide says the Freedom of Choice form “is not a guarantee of payment of the benefits.”',
    hit: s => {
      const t = s.replace(DENIED, ' ');
      return /\bguarantee[sd]?\b.{0,20}\b(?:pays?|paid|payouts?|payments?)\b|\b(?:pays?|paid|payouts?|payments?)\b.{0,20}\bguaranteed\b/i.test(t)
        || /\bno matter (?:how(?! long)|when|where|what|why)\b/i.test(t);
    } },
  { why: 'There is no source for the 1% term number.',
    hit: s => /(?:^|[^\d.,–-])(?:1|one)\s*(?:%|percent\b)/i.test(s) && /\b(?:term|polic(?:y|ies)|pays?|paid)\b/i.test(s) },
  { why: 'Taxes depend on the person and the policy, so don’t promise tax-free money.',
    hit: s => /\btax[- ]free\b|\b(?:no|without) tax(?:es)?\b|\bnot (?:be )?(?:taxed|taxable|subject to (?:any )?tax(?:es)?)\b/i.test(s) },
  { why: 'A funeral home may accept an assignment, but it doesn’t have to, and it can call AIL to verify the benefits.',
    hit: s => /\b(?:any|every|all) funeral homes?\b|\bfuneral homes? (?:nationwide|everywhere|across the country)\b|\bwithout revealing\b/i.test(s) },
];

/** The sentences to review, in order, each with its reasons. Takes plain text, or My emails wording with ** and *. */
export function claimWarnings(text: string): ClaimWarning[] {
  const out: ClaimWarning[] = [];
  for (const raw of text.replace(/\*+/g, '').replace(/\u00a0/g, ' ').split(/\n+|(?<=[.!?])\s+/)) {
    const quote = raw.replace(/\s+/g, ' ').replace(/^- /, '').trim();
    if (!quote || out.some(w => w.quote === quote)) continue;
    const why = RULES.filter(r => r.hit(quote)).map(r => r.why).join(' ');
    if (why) out.push({ quote, why });
  }
  return out;
}

/** Warnings the agent has not reviewed yet. A sentence changed after the review counts as new. */
export function unreviewed(warnings: ClaimWarning[], reviewed: unknown): ClaimWarning[] {
  const ok = new Set(Array.isArray(reviewed) ? reviewed.filter(x => typeof x === 'string') : []);
  return warnings.filter(w => !ok.has(w.quote));
}
