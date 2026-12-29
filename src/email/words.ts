// "My emails" (George, 2026-12-21): "allow agents to edit the content of the emails". Every email Dispatch sends for an
// agent (policy summary, no-cost benefits, meeting overview, meeting introduction, questionnaires) is built from these
// pieces of wording. The standard wording is the default; each agent can save their own version of any piece, kept
// per agent under kv dispatch-emails-<agent>. Plain text with {fields}, **bold** and *italic*; a blank line starts a
// new paragraph, and in a list each line is one bullet. Pure; tested in test/emailWords.test.ts.

export type EmailId = 'sale' | 'nosale' | 'meeting' | 'intro' | 'forms';
/** paragraph(s) | one bullet/line inside the email | a bulleted list | lines inside a colored box | subject | plain-text email */
export type WordShape = 'para' | 'line' | 'list' | 'box' | 'subject' | 'plain';
export interface WordDef { key: string; email: EmailId; label: string; shape: WordShape; def: string; fields: string[]; hint?: string }

export const EMAIL_KINDS: { id: EmailId; label: string; when: string }[] = [
  { id: 'sale', label: 'Policy summary', when: 'After a sale' },
  { id: 'nosale', label: 'No-cost benefits', when: 'After a no-sale' },
  { id: 'meeting', label: 'Meeting overview', when: 'After a presentation' },
  { id: 'intro', label: 'Meeting introduction', when: 'Before the meeting' },
  { id: 'forms', label: 'Questionnaires', when: 'To the home office, with the filled questionnaires' },
];

const F = ['first', 'agent'];
export const WORDS: WordDef[] = [
  // policy summary (after a sale)
  { key: 'sale.subject', email: 'sale', label: 'Subject', shape: 'subject', fields: F, def: 'Your Policy Summary & No-Cost Benefits' },
  { key: 'sale.thanks', email: 'sale', label: 'Thank-you line', shape: 'line', fields: [...F, 'when'], def: 'Thanks for taking some time with me {when}!',
    hint: 'Starts the first paragraph. Left out when the opening already thanks them.' },
  { key: 'sale.opening', email: 'sale', label: 'Opening (when none is written)', shape: 'line', fields: F, def: 'You made a great decision for your financial future.',
    hint: 'Used when the opening box is left empty. A written or call-notes opening takes its place.' },
  { key: 'sale.intro', email: 'sale', label: 'Policy is in place', shape: 'line', fields: [...F, 'when'],
    def: 'You are in full control of this policy and can adjust it as needed. Feel free to reach out with any concerns or questions as I will be your agent going forward - never hesitate to reach out to me. Below are the details on the policy we set up {when}:',
    hint: 'After the opening, for a standard sale. Spouse sales keep the standard wording.' },
  { key: 'sale.introTrial', email: 'sale', label: 'Application in underwriting (trial)', shape: 'line', fields: [...F, 'when'],
    def: 'Your application has been submitted and will go through some additional underwriting before a final decision is made. No payment will be drafted while your application is being reviewed, and I will reach out as soon as I have an update. Below are the details on the policy we applied for {when}:',
    hint: 'After the opening, for a trial application.' },
  { key: 'sale.checkin', email: 'sale', label: 'Check-in promise', shape: 'para', fields: F,
    def: 'I will reach out in 6 months to a year to check in and see if you want to increase your investment or adjust anything.', hint: 'Under the policy box (not on trial-only emails).' },
  { key: 'sale.details', email: 'sale', label: 'Policy details', shape: 'list', fields: F,
    def: 'Pays out to your beneficiary to help cover funeral and final expenses, subject to the policy terms and claim review and approval.\n' +
      'Any benefit that remains after final expenses is handled under the terms of the policy.\n' +
      'Your whole life policy builds cash value over time at a 4.5% interest rate, and you have the ability to borrow against the cash value of your policy if needed.' },
  { key: 'sale.ailplus', email: 'sale', label: 'Free benefits: AIL Plus', shape: 'line', fields: F,
    def: 'You should have received a text with a TCPA consent form to enroll in the AIL+ discount card, if you did not please reach out and let me know. Just download the AIL Plus app, and you will be able to see providers in your area that we work with where you can receive discounts!' },
  { key: 'sale.willAttached', email: 'sale', label: 'Free benefits: will kit attached', shape: 'line', fields: F,
    def: 'There is also a complimentary will kit attached to this email, let me know if you have any questions about it.' },
  { key: 'sale.willOffer', email: 'sale', label: 'Free benefits: will kit not attached', shape: 'line', fields: F,
    def: 'There is also a complimentary will kit, let me know if you are interested in hearing more about this.' },
  { key: 'sale.childKit', email: 'sale', label: 'Free benefits: Child Safe Kit', shape: 'line', fields: F,
    def: 'Your Child Safe Kit is also attached. It gives you one place to keep your child\'s personal information, physical description, photo and fingerprints, so you have everything on hand to give to the authorities right away in an emergency. Remember to update it every year.' },
  { key: 'sale.login', email: 'sale', label: 'Customer login', shape: 'para', fields: F,
    def: 'Below is the link to create a login to check on your policy\'s performance, cash value and coverages. If you ever have additional questions or want to adjust anything please call me first and we will discuss your options and adjust as necessary.',
    hint: 'The myaccount.ailife.com link always follows it.' },
  { key: 'sale.closeTrial', email: 'sale', label: 'Closing line (trial)', shape: 'para', fields: F,
    def: 'If you have any questions in the meantime, never hesitate to reach out to me.', hint: 'Ends a trial-only email, in place of the customer login.' },

  // no-cost benefits (after a no-sale)
  { key: 'nosale.subject', email: 'nosale', label: 'Subject', shape: 'subject', fields: F, def: 'Your No-Cost Benefits' },
  { key: 'nosale.thanks', email: 'nosale', label: 'Thank-you line', shape: 'line', fields: [...F, 'when'], def: 'Thanks for taking some time with me {when}!',
    hint: 'Used when there is no call-notes opening.' },
  { key: 'nosale.intro', email: 'nosale', label: 'Benefits introduction', shape: 'line', fields: [...F, 'group'],
    def: 'As a member in good standing with {group}, you have several no-cost benefits provided to you by American Income Life. Your Accidental Death & Dismemberment (AD&D) benefit has been activated, and the details on each of your benefits are below:',
    hint: 'After the thank-you line. The AD&D box follows it.' },
  { key: 'nosale.cert', email: 'nosale', label: 'AD&D certificate (attached)', shape: 'para', fields: F,
    def: 'Your AD&D certificate is attached to this email. Please print it and put it somewhere safe so that if something happens, you and your family will have proof of it. Last year our company paid out over $4 million in these no-cost accidental policies.' },
  { key: 'nosale.certDigital', email: 'nosale', label: 'AD&D certificate (signed by email)', shape: 'para', fields: F,
    def: 'You should have received a separate email to sign your AD&D certificate. Once it is signed, please keep a copy somewhere safe so that if something happens, you and your family will have proof of it. Last year our company paid out over $4 million in these no-cost accidental policies.' },
  { key: 'nosale.certLink', email: 'nosale', label: 'AD&D certificate (signing link)', shape: 'para', fields: F,
    def: 'Please use the link below to sign your AD&D certificate. Once it is signed, please keep a copy somewhere safe so that if something happens, you and your family will have proof of it. Last year our company paid out over $4 million in these no-cost accidental policies.',
    hint: 'The signing link always follows it.' },
  { key: 'nosale.ailplus', email: 'nosale', label: 'AIL Plus Discount Card', shape: 'para', fields: F,
    def: 'The AIL Plus Discount Card is designed to help lower your out-of-pocket medical expenses and will not affect your existing health coverage. This benefit is at no cost to you and everyone in your household, and provides a 10 to 85% discount on prescriptions, vision, hearing, chiropractic services and much more. You access the discount card with the AIL Plus mobile app: plug in your zip code and medications, and you will see all of the local providers and how you can save money for you and your family right away. A flyer with more details is attached.' },
  { key: 'nosale.will', email: 'nosale', label: 'Will Kit', shape: 'para', fields: F,
    def: 'Your complimentary Will Kit is attached. It allows you to create a legally recognized will without the cost of hiring an attorney, potentially saving you $1,000–$2,000 in legal fees. All you need to do is complete the kit and have it notarized according to your state\'s requirements.' },
  { key: 'nosale.childKit', email: 'nosale', label: 'Child Safe Kit', shape: 'para', fields: F,
    def: 'Your Child Safe Kit is also attached. It gives you one place to keep your child\'s personal information, physical description, photo and fingerprints, so you have everything on hand to give to the authorities right away in an emergency. Remember to update it every year.' },
  { key: 'nosale.close', email: 'nosale', label: 'Closing line', shape: 'para', fields: F,
    def: 'If you have any questions about any of these benefits, never hesitate to reach out to me.' },

  // meeting overview (after a presentation)
  { key: 'meeting.subject', email: 'meeting', label: 'Subject', shape: 'subject', fields: F, def: 'Meeting Overview & Key Points' },
  { key: 'meeting.subjectOptions', email: 'meeting', label: 'Subject (with coverage options)', shape: 'subject', fields: F, def: 'Meeting Key Points & Coverage Amounts' },
  { key: 'meeting.summary', email: 'meeting', label: 'Lead-in to the summary', shape: 'line', fields: F, def: 'Below is a summary of our discussion:', hint: 'Ends the opening paragraph.' },
  { key: 'meeting.foc', email: 'meeting', label: 'Freedom of Choice', shape: 'para', fields: F,
    def: 'When someone passes away, the family often has to plan a funeral before the life insurance claim is finished. The Freedom of Choice Certificate is a form that helps with that step. It gives your beneficiary and the funeral home the contact information they need to verify the coverage, and your beneficiary can use it to assign eligible policy benefits to a funeral home.\n\n' +
      'It is not extra insurance, it does not guarantee payment and it does not make the claim pay faster. It does not take the place of a death certificate or claim form, and any claim in the first two years of a policy is subject to investigation. All benefits are subject to the terms of the policy.' },
  { key: 'meeting.focList', email: 'meeting', label: 'Freedom of Choice points', shape: 'list', fields: F,
    def: '**Working with the funeral home:** A funeral home may accept an assignment of eligible policy benefits, subject to claim review and approval. It may also ask your beneficiary to complete its own form.\n' +
      '**The amount assigned:** Your beneficiary agrees on a price with the funeral director and writes the amount to assign on the form. Any benefit that is not assigned is handled under the terms of the policy.' },
  { key: 'meeting.term', email: 'meeting', label: 'Term insurance box', shape: 'box', fields: F,
    def: 'Term stands for terminating or temporary coverage. It expires after a set period, or if you change jobs or retire.\n' +
      'It only pays if you pass away **while the coverage is in place**. If you outlive the term, the coverage ends.\n' +
      '*Like renting a home:* you pay monthly rent, but once the lease ends you don’t build equity or get any money back.' },
  { key: 'meeting.whole', email: 'meeting', label: 'Whole life box', shape: 'box', fields: F,
    def: '**Coverage for life:** whole life has no end date. The death benefit is payable upon your death regardless of how long you live, as long as the policy is in force, subject to its terms and claim review.\n' +
      '**Locked-in rates:** premiums are based on your age and health when you apply. Once locked in, your rate never goes up a single penny, so locking in your health now, before you move into a new age bracket, makes a real difference.\n' +
      '**Cash value & living benefits:** unlike term, whole life builds cash value (tax-deferred growth around 4.5% interest), similar to a savings or 401(k) component attached to a death benefit. You can access the cash value like a savings account, or borrow against it as a loan. When you stop working, the value of the policy can pay the premiums, so you no longer pay in and stay protected for the rest of your life.\n' +
      '*Like buying a home:* your monthly payments build equity, and eventually the policy is fully paid off. Most members end up making money on their policies after paying in for a number of years.' },
  { key: 'meeting.owned', email: 'meeting', label: 'Member-owned', shape: 'para', fields: F,
    def: 'All of these policies are 100% member-owned, meaning you are in full control of the amount you pay into the policy, the cash value (accessing it or borrowing against it) and how much coverage is in place. The most important thing is getting approved while you are the youngest and healthiest you will ever be, locking in your rate.' },

  // meeting introduction (before the meeting)
  { key: 'intro.subject', email: 'intro', label: 'Subject', shape: 'subject', fields: F, def: 'Your No-Cost Benefits & Our Upcoming Meeting' },
  { key: 'intro.hello', email: 'intro', label: 'Who you are', shape: 'para', fields: [...F, 'through'],
    def: 'My name is {agent}, and I am an agent with Globe Life. I’m reaching out about the benefits available to you {through}. Globe Life has a long history of working with unions and associations across North America, more than 47,000 of them today, and we protect over 17 million policyholders with more than $230 billion in coverage in force.',
    hint: '{through} is "as a member of <union>" for union contacts, or the transportation wording for truckers.' },
  { key: 'intro.meeting', email: 'intro', label: 'About our meeting', shape: 'line', fields: [...F, 'when'],
    def: 'In our meeting {when}, we will **activate your no-cost benefits** and go over the **permanent benefit** available to you. It only takes about 15–20 minutes, depending on your questions.' },
  { key: 'intro.guests', email: 'intro', label: 'Spouse welcome', shape: 'line', fields: F,
    def: 'Your spouse, or anyone who helps you with financial decisions, is welcome to join us.', hint: 'Added when "spouse or advisor welcome" is ticked.' },
  { key: 'intro.perkAdd', email: 'intro', label: 'No-cost benefit: AD&D', shape: 'line', fields: F,
    def: 'Paid to your family if you pass away from an accident, at no cost to you. Last year our company paid out over $4 million in these no-cost policies.' },
  { key: 'intro.perkPlus', email: 'intro', label: 'No-cost benefit: AIL Plus', shape: 'line', fields: F,
    def: 'Save 10–85% on prescriptions, vision, hearing, chiropractic care and much more, for you and everyone in your household. It works alongside the health coverage you already have.' },
  { key: 'intro.perkWill', email: 'intro', label: 'No-cost benefit: Will Kit', shape: 'line', fields: F,
    def: 'Create a legally recognized will without hiring an attorney, saving you $1,000–$2,000 in legal fees.' },
  { key: 'intro.permanent', email: 'intro', label: 'The permanent benefit', shape: 'para', fields: F,
    def: 'Beyond the no-cost benefits, you will have the option to lock in permanent coverage for your family. In our meeting I will show you how it works and what fits you best. A few highlights:' },
  { key: 'intro.permanentList', email: 'intro', label: 'Permanent benefit highlights', shape: 'list', fields: F,
    def: '**Help with funeral costs:** with the Freedom of Choice Certificate, your beneficiary can assign eligible policy benefits to a funeral home that accepts the assignment, subject to claim review and approval.\n' +
      '**Whole life, not term:** term coverage only pays if you pass away during the term. Whole life has no end date while the policy is in force, your rate is locked in for life, and it builds cash value you can use while you’re living.\n' +
      '**Fully yours:** you control how much you pay in, how much coverage you have, and when you use the cash value.' },
  { key: 'intro.letter', email: 'intro', label: 'Meeting letter line', shape: 'para', fields: F,
    def: 'I have also attached the letter that went out about this meeting.', hint: 'Only when a meeting letter is attached.' },
  { key: 'intro.close', email: 'intro', label: 'Closing line', shape: 'para', fields: [...F, 'when'],
    def: 'I look forward to meeting with you {when}! If you have any questions before then, never hesitate to reach out to me.' },

  // questionnaires (to the home office)
  { key: 'forms.body', email: 'forms', label: 'Message', shape: 'plain', fields: ['greeting', 'forms', 'name', 'policy', 'agent'],
    def: '{greeting},\n\nHope all is well with y\'all! I am attaching {forms} for my client, please let me know if you have any questions.\n\nINSURED NAME: {name}\nPOLICY NUMBER: {policy}\n\nThank you for all of your hard work!',
    hint: 'Your email signature goes under it. The subject is always "Name - X Q - Policy#".' },
];
export const WORD = Object.fromEntries(WORDS.map(w => [w.key, w])) as Record<string, WordDef>;
/** What each field becomes, for the editor. */
export const FIELD_HINT: Record<string, string> = {
  first: "client's first name", agent: 'your name', when: '"today", "last night", or the meeting day and time', group: 'their union or group',
  through: 'how they qualify (union or trucker wording)', greeting: 'Good Morning / Afternoon / Evening', forms: 'which questionnaires are attached',
  name: "insured's name in capitals", policy: 'policy number',
};

/** The agent's own wording, by piece. Missing or blank = the standard. */
export type MyEmails = Record<string, string>;

/** Keeps only real changes: known pieces, trimmed, different from the standard, not too long. */
export function cleanMyEmails(v: unknown): MyEmails {
  const out: MyEmails = {};
  if (!v || typeof v !== 'object') return out;
  for (const [k, raw] of Object.entries(v as Record<string, unknown>)) {
    const w = WORD[k]; if (!w || typeof raw !== 'string') continue;
    const t = raw.replace(/\r\n?/g, '\n').trim().slice(0, 4000);
    if (t && t !== w.def) out[k] = t;
  }
  return out;
}
export const isMine = (mine: MyEmails | undefined, key: string) => !!mine?.[key]?.trim() && mine[key].trim() !== WORD[key]?.def;
const raw = (mine: MyEmails | undefined, key: string) => (isMine(mine, key) ? mine![key].trim() : WORD[key]?.def ?? '');

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
/** Fills {fields}; a field with nothing in it leaves no stray space before punctuation or doubled spaces. */
function fill(t: string, vars: Record<string, string>, enc: (s: string) => string): string {
  return t.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? enc(vars[k] ?? '') : m))
    .replace(/[ \t]{2,}/g, ' ').replace(/[ \t]+([,.!?;:])/g, '$1');
}
/** One piece of wording as email HTML (no paragraph tags): escaped, fields filled, **bold** and *italic*. */
export function inlineHtml(t: string, vars: Record<string, string>): string {
  return fill(esc(t), vars, esc).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/(^|[^*])\*(?!\s)([^*]+?)\*(?!\*)/g, '$1<i>$2</i>').replace(/\n/g, '<br>').trim();
}

/** The wording for one email, the agent's own where they have it. */
export function emailWords(mine: MyEmails | undefined, base: Record<string, string>) {
  const v = (more?: Record<string, string>) => ({ ...base, ...(more ?? {}) });
  return {
    /** inline HTML for one line / bullet */
    line: (key: string, more?: Record<string, string>) => inlineHtml(raw(mine, key), v(more)),
    /** inline HTML of each paragraph (split on blank lines) */
    paras: (key: string, more?: Record<string, string>) => raw(mine, key).split(/\n\s*\n/).map(p => inlineHtml(p, v(more))).filter(Boolean),
    /** inline HTML of each bullet / box line (one per line) */
    items: (key: string, more?: Record<string, string>) => raw(mine, key).split('\n').map(l => l.replace(/^\s*[-•*]\s+/, '')).map(l => inlineHtml(l, v(more))).filter(Boolean),
    /** plain text (subject, questionnaire message) */
    text: (key: string, more?: Record<string, string>) => fill(raw(mine, key), v(more), s => s),
  };
}
