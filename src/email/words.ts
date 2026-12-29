// "My emails" (George, 2026-12-21): "allow agents to edit the content of the emails". Every email Dispatch sends for an
// agent (policy summary, no-cost benefits, meeting overview, meeting introduction, questionnaires) is built from these
// pieces of wording. The standard wording is the default; each agent can save their own version of any piece, kept
// per agent (src/email/myEmailsStore.ts). Plain text with {fields}, **bold**, *italic* and [links](https://…); a blank line starts a
// new paragraph, and in a list each line is one bullet. Pure; tested in test/emailWords.test.ts.

export type EmailId = 'sale' | 'nosale' | 'meeting' | 'intro' | 'forms';
/** paragraph(s) | one bullet/line inside the email | a bulleted list | lines inside a colored box | subject | plain-text email */
export type WordShape = 'para' | 'line' | 'list' | 'box' | 'subject' | 'plain';
export interface WordDef { key: string; email: EmailId; label: string; shape: WordShape; def: string; fields: string[]; hint?: string;
  /** can't be left out of the email */ always?: boolean }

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
  { key: 'sale.greet', email: 'sale', label: 'Greeting', shape: 'line', fields: [...F, 'greeting'], def: '{greeting} {first},' },
  { key: 'sale.thanks', email: 'sale', label: 'Thank-you line', shape: 'line', fields: [...F, 'when'], def: 'Thanks for taking some time with me {when}!',
    hint: 'Starts the first paragraph. Left out when the opening already thanks them.' },
  { key: 'sale.opening', email: 'sale', label: 'Opening (when none is written)', shape: 'line', fields: F, def: 'You made a great decision for your financial future.',
    hint: 'Used when the opening box is left empty. A written or call-notes opening takes its place.' },
  { key: 'sale.intro', email: 'sale', label: 'Policy is in place', shape: 'line', fields: [...F, 'when'],
    def: 'You are in full control of this policy and can adjust it as needed. Feel free to reach out with any concerns or questions as I will be your agent going forward - never hesitate to reach out to me. Below are the details on the policy we set up {when}:',
    hint: 'After the opening, for a standard sale.' },
  { key: 'sale.introTrial', email: 'sale', label: 'Application in underwriting (trial)', shape: 'line', fields: [...F, 'when'],
    def: 'Your application has been submitted and will go through some additional underwriting before a final decision is made. No payment will be drafted while your application is being reviewed, and I will reach out as soon as I have an update. Below are the details on the policy we applied for {when}:',
    hint: 'After the opening, for a trial application.' },
  { key: 'sale.introBoth', email: 'sale', label: 'Both policies are in place', shape: 'line', fields: [...F, 'spouse', 'when'], def: 'You are both in full control of these policies and can adjust them as needed. Feel free to reach out with any concerns or questions as I will be your agent going forward - never hesitate to reach out to me. Below are the details on the policies we set up {when}:',
    hint: 'After the opening, when the sale includes the spouse and both are standard.' },
  { key: 'sale.introBothTrial', email: 'sale', label: 'Both applications in underwriting', shape: 'line', fields: [...F, 'spouse', 'when'], def: 'Your applications have been submitted and will go through some additional underwriting before a final decision is made. No payment will be drafted while they are being reviewed, and I will reach out as soon as I have an update. Below are the details on the policies we applied for {when}:',
    hint: 'After the opening, when the sale includes the spouse and both are trials.' },
  { key: 'sale.introClientTrial', email: 'sale', label: 'Client trial, spouse in place', shape: 'line', fields: [...F, 'spouse', 'when'], def: '{spouse}’s policy is in place, and you are both in full control of your coverage. Your application has been submitted and will go through some additional underwriting before a final decision is made. No payment will be drafted for it while it is being reviewed, and I will reach out as soon as I have an update. Below are the details on both policies from {when}:',
    hint: 'After the opening, when the sale includes the spouse and only the client is a trial.' },
  { key: 'sale.introSpouseTrial', email: 'sale', label: 'Client in place, spouse trial', shape: 'line', fields: [...F, 'spouse', 'when'], def: 'Your policy is in place, and you are in full control of it. {spouse}’s application has been submitted and will go through some additional underwriting before a final decision is made. No payment will be drafted for it while it is being reviewed, and I will reach out as soon as I have an update. Below are the details on both policies from {when}:',
    hint: 'After the opening, when the sale includes the spouse and only the spouse is a trial.' },
  { key: 'sale.policyTitle', email: 'sale', label: 'Policy box: title', shape: 'line', fields: F, def: 'Your Policy' },
  { key: 'sale.policyTitleTrial', email: 'sale', label: 'Policy box: title (trial)', shape: 'line', fields: F, def: 'Your Application' },
  { key: 'sale.pay', email: 'sale', label: 'Policy box: payment', shape: 'line', fields: [...F, 'monthly', 'day', 'starting'], def: '**Payment:** Total of {monthly}/month. Your first premium will draft within the next 1-5 business days, and after that it will be drafted on the {day} of each month {starting}.',
    hint: 'Under the coverage lines you type in. {starting} is "starting in <month>" when you give a first month.' },
  { key: 'sale.payTrial', email: 'sale', label: 'Policy box: payment (trial)', shape: 'line', fields: [...F, 'monthly', 'day'], def: '**Payment:** Once approved, a total of {monthly}/month, drafted on the {day} of each month' },
  { key: 'sale.spTitle', email: 'sale', label: 'Spouse box: title', shape: 'line', fields: [...F, 'spouse'], def: '{spouse}’s Policy' },
  { key: 'sale.spTitleTrial', email: 'sale', label: 'Spouse box: title (trial)', shape: 'line', fields: [...F, 'spouse'], def: '{spouse}’s Application' },
  { key: 'sale.spPay', email: 'sale', label: 'Spouse box: payment', shape: 'line', fields: [...F, 'spouse', 'monthly', 'day'], def: '**Payment:** {monthly}/month, drafted on the {day} of each month.',
    hint: 'When both policies are in place.' },
  { key: 'sale.spPayFirst', email: 'sale', label: 'Spouse box: payment (client is a trial)', shape: 'line', fields: [...F, 'spouse', 'monthly', 'day'], def: '**Payment:** {monthly}/month. The first premium will draft within the next 1-5 business days, and after that drafted on the {day} of each month.' },
  { key: 'sale.spPayTrial', email: 'sale', label: 'Spouse box: payment (spouse is a trial)', shape: 'line', fields: [...F, 'spouse', 'monthly', 'day'], def: '**Payment:** Once approved, {monthly}/month, drafted on the {day} of each month' },
  { key: 'sale.checkin', email: 'sale', label: 'Check-in promise', shape: 'para', fields: F,
    def: 'I will reach out in 6 months to a year to check in and see if you want to increase your investment or adjust anything.', hint: 'Under the policy box (not on trial-only emails).' },
  { key: 'sale.detailsTitle', email: 'sale', label: 'Policy details: heading', shape: 'line', fields: F, def: 'Policy Details' },
  { key: 'sale.detailsTitleTrial', email: 'sale', label: 'Policy details: heading (trial)', shape: 'line', fields: F, def: 'Policy Details (once approved)' },
  { key: 'sale.details', email: 'sale', label: 'Policy details', shape: 'list', fields: F,
    def: 'Pays out to your beneficiary within 24–48 hours after you pass to help cover funeral and final expenses.\n' +
      'Any amount remaining after final expenses is paid out to your family tax-free, typically within 1-3 business days.\n' +
      'Your whole life policy builds cash value over time at a 4.5% interest rate, and you have the ability to borrow against the cash value of your policy if needed.' },
  { key: 'sale.addTitle', email: 'sale', label: 'AD&D box: title', shape: 'line', fields: F, def: 'Your AD&D Benefit – Activated' },
  { key: 'sale.addLines', email: 'sale', label: 'AD&D box: what it pays', shape: 'box', fields: [...F, 'amount', 'half'], def: '**{amount}** paid to the beneficiary of your choice if you pass away from an accident\n**{amount}** paid to you for the loss of both hands, both feet, sight in both eyes, or any combination of the two\n**{half}** paid to you for the loss of one hand, one foot, or sight in one eye',
    hint: '{amount} is the amount you type in, {half} is half of it.' },
  { key: 'sale.cert', email: 'sale', label: 'AD&D certificate (attached)', shape: 'para', fields: [...F, 'group', 'member'], def: 'This is provided to you at no cost {member}, and your AD&D certificate is attached to this email. Please print it and put it somewhere safe so that if something happens, you and your family will have proof of it.',
    hint: '{member} is "for being a member in good standing with <group>", or nothing when no group is typed in.' },
  { key: 'sale.certTrial', email: 'sale', label: 'AD&D certificate (attached, trial)', shape: 'para', fields: [...F, 'group', 'member'], def: 'This is provided to you at no cost {member}, and it is active now regardless of your application. Your AD&D certificate is attached to this email. Please print it and put it somewhere safe so that if something happens, you and your family will have proof of it.',
    hint: '{member} is "for being a member in good standing with <group>", or nothing when no group is typed in.' },
  { key: 'sale.certLink', email: 'sale', label: 'AD&D certificate (signing link)', shape: 'para', fields: [...F, 'group', 'member'], def: 'This is provided to you at no cost {member}. Please use the link below to sign your AD&D certificate. Once it is signed, please keep a copy somewhere safe so that if something happens, you and your family will have proof of it.',
    hint: '{member} is "for being a member in good standing with <group>", or nothing when no group is typed in. The signing link always follows it.' },
  { key: 'sale.certLinkTrial', email: 'sale', label: 'AD&D certificate (signing link, trial)', shape: 'para', fields: [...F, 'group', 'member'], def: 'This is provided to you at no cost {member}, and it is active now regardless of your application. Please use the link below to sign your AD&D certificate. Once it is signed, please keep a copy somewhere safe so that if something happens, you and your family will have proof of it.',
    hint: '{member} is "for being a member in good standing with <group>", or nothing when no group is typed in. The signing link always follows it.' },
  { key: 'sale.signLabel', email: 'sale', label: 'AD&D signing link: words', shape: 'line', fields: F, def: 'Sign your AD&D certificate here',
    hint: 'The words the client clicks. The link itself is the one you paste in.', always: true },
  { key: 'sale.freeTitle', email: 'sale', label: 'Free benefits: heading', shape: 'line', fields: F, def: 'Free Benefits' },
  { key: 'sale.addLater', email: 'sale', label: 'Free benefits: AD&D not ready yet', shape: 'line', fields: [...F, 'amount'], def: 'I am working with the home office to get you your {amount} AD&D (Accidental Death & Dismemberment) benefit, and I will send your certificate as soon as it is ready.' },
  { key: 'sale.ailplus', email: 'sale', label: 'Free benefits: AIL Plus', shape: 'line', fields: F,
    def: 'You should have received a text with a TCPA consent form to enroll in the AIL+ discount card, if you did not please reach out and let me know. Just download the AIL Plus app, and you will be able to see providers in your area that we work with where you can receive discounts!' },
  { key: 'sale.willAttached', email: 'sale', label: 'Free benefits: will kit attached', shape: 'line', fields: F,
    def: 'There is also a complimentary will kit attached to this email, let me know if you have any questions about it.' },
  { key: 'sale.willOffer', email: 'sale', label: 'Free benefits: will kit not attached', shape: 'line', fields: F,
    def: 'There is also a complimentary will kit, let me know if you are interested in hearing more about this.' },
  { key: 'sale.childKit', email: 'sale', label: 'Free benefits: Child Safe Kit', shape: 'line', fields: F,
    def: 'Your Child Safe Kit is also attached. It gives you one place to keep your child\'s personal information, physical description, photo and fingerprints, so you have everything on hand to give to the authorities right away in an emergency. Remember to update it every year.' },
  { key: 'sale.loginTitle', email: 'sale', label: 'Customer login: heading', shape: 'line', fields: F, def: 'Customer Login for Policy' },
  { key: 'sale.login', email: 'sale', label: 'Customer login', shape: 'para', fields: F,
    def: 'Below is the link to create a login to check on your policy\'s performance, cash value and coverages. If you ever have additional questions or want to adjust anything please call me first and we will discuss your options and adjust as necessary.',
    hint: 'The login link follows it.' },
  { key: 'sale.loginLink', email: 'sale', label: 'Customer login: link', shape: 'line', fields: F, def: '[https://myaccount.ailife.com/](https://myaccount.ailife.com/)',
    hint: 'A link is written [words](https://address).' },
  { key: 'sale.closeTrial', email: 'sale', label: 'Closing line (trial)', shape: 'para', fields: F,
    def: 'If you have any questions in the meantime, never hesitate to reach out to me.', hint: 'Ends a trial-only email, in place of the customer login.' },
  { key: 'sale.moreTitle', email: 'sale', label: 'More about us: title', shape: 'line', fields: F, def: 'More About Us' },
  { key: 'sale.more', email: 'sale', label: 'More about us: links', shape: 'para', fields: F, def: '[Globe Life History](https://e806.globelifeinsurance.com/about#historyofglobe)\n[Globe Life Reviews](https://e806.globelifeinsurance.com/globelifereviews#jbf)',
    hint: 'A link is written [words](https://address).' },

  // no-cost benefits (after a no-sale)
  { key: 'nosale.subject', email: 'nosale', label: 'Subject', shape: 'subject', fields: F, def: 'Your No-Cost Benefits' },
  { key: 'nosale.greet', email: 'nosale', label: 'Greeting', shape: 'line', fields: [...F, 'greeting'], def: '{greeting} {first},' },
  { key: 'nosale.thanks', email: 'nosale', label: 'Thank-you line', shape: 'line', fields: [...F, 'when'], def: 'Thanks for taking some time with me {when}!',
    hint: 'Used when there is no call-notes opening.' },
  { key: 'nosale.intro', email: 'nosale', label: 'Benefits introduction', shape: 'line', fields: [...F, 'group'],
    def: 'As a member in good standing with {group}, you have several no-cost benefits provided to you by American Income Life. Your Accidental Death & Dismemberment (AD&D) benefit has been activated, and the details on each of your benefits are below:',
    hint: 'After the thank-you line. The AD&D box follows it.' },
  { key: 'nosale.addTitle', email: 'nosale', label: 'AD&D box: title', shape: 'line', fields: F, def: 'Your AD&D Benefit – Activated' },
  { key: 'nosale.addLines', email: 'nosale', label: 'AD&D box: what it pays', shape: 'box', fields: [...F, 'amount', 'half'], def: '**{amount}** paid to the beneficiary of your choice if you pass away from an accident\n**{amount}** paid to you for the loss of both hands, both feet, sight in both eyes, or any combination of the two\n**{half}** paid to you for the loss of one hand, one foot, or sight in one eye',
    hint: '{amount} is the amount you type in, {half} is half of it.' },
  { key: 'nosale.cert', email: 'nosale', label: 'AD&D certificate (attached)', shape: 'para', fields: F,
    def: 'Your AD&D certificate is attached to this email. Please print it and put it somewhere safe so that if something happens, you and your family will have proof of it. Last year our company paid out over $4 million in these no-cost accidental policies.' },
  { key: 'nosale.certDigital', email: 'nosale', label: 'AD&D certificate (signed by email)', shape: 'para', fields: F,
    def: 'You should have received a separate email to sign your AD&D certificate. Once it is signed, please keep a copy somewhere safe so that if something happens, you and your family will have proof of it. Last year our company paid out over $4 million in these no-cost accidental policies.' },
  { key: 'nosale.certLink', email: 'nosale', label: 'AD&D certificate (signing link)', shape: 'para', fields: F,
    def: 'Please use the link below to sign your AD&D certificate. Once it is signed, please keep a copy somewhere safe so that if something happens, you and your family will have proof of it. Last year our company paid out over $4 million in these no-cost accidental policies.',
    hint: 'The signing link always follows it.' },
  { key: 'nosale.signLabel', email: 'nosale', label: 'AD&D signing link: words', shape: 'line', fields: F, def: 'Sign your AD&D certificate here',
    hint: 'The words the client clicks. The link itself is the one you paste in.', always: true },
  { key: 'nosale.ailplusTitle', email: 'nosale', label: 'AIL Plus Discount Card: heading', shape: 'line', fields: F, def: 'AIL Plus Discount Card' },
  { key: 'nosale.ailplus', email: 'nosale', label: 'AIL Plus Discount Card', shape: 'para', fields: F,
    def: 'The AIL Plus Discount Card is designed to help lower your out-of-pocket medical expenses and will not affect your existing health coverage. This benefit is at no cost to you and everyone in your household, and provides a 10 to 85% discount on prescriptions, vision, hearing, chiropractic services and much more. You access the discount card with the AIL Plus mobile app: plug in your zip code and medications, and you will see all of the local providers and how you can save money for you and your family right away. A flyer with more details is attached.' },
  { key: 'nosale.willTitle', email: 'nosale', label: 'Will Kit: heading', shape: 'line', fields: F, def: 'Will Kit' },
  { key: 'nosale.will', email: 'nosale', label: 'Will Kit', shape: 'para', fields: F,
    def: 'Your complimentary Will Kit is attached. It allows you to create a legally recognized will without the cost of hiring an attorney, potentially saving you $1,000–$2,000 in legal fees. All you need to do is complete the kit and have it notarized according to your state\'s requirements.' },
  { key: 'nosale.childTitle', email: 'nosale', label: 'Child Safe Kit: heading', shape: 'line', fields: F, def: 'Child Safe Kit' },
  { key: 'nosale.childKit', email: 'nosale', label: 'Child Safe Kit', shape: 'para', fields: F,
    def: 'Your Child Safe Kit is also attached. It gives you one place to keep your child\'s personal information, physical description, photo and fingerprints, so you have everything on hand to give to the authorities right away in an emergency. Remember to update it every year.' },
  { key: 'nosale.close', email: 'nosale', label: 'Closing line', shape: 'para', fields: F,
    def: 'If you have any questions about any of these benefits, never hesitate to reach out to me.' },
  { key: 'nosale.moreTitle', email: 'nosale', label: 'More about us: title', shape: 'line', fields: F, def: 'More About Us' },
  { key: 'nosale.more', email: 'nosale', label: 'More about us: links', shape: 'para', fields: F, def: '[Globe Life History](https://e806.globelifeinsurance.com/about#historyofglobe)\n[Globe Life Reviews](https://e806.globelifeinsurance.com/globelifereviews#jbf)',
    hint: 'A link is written [words](https://address).' },

  // meeting overview (after a presentation)
  { key: 'meeting.subject', email: 'meeting', label: 'Subject', shape: 'subject', fields: F, def: 'Meeting Overview & Key Points' },
  { key: 'meeting.subjectOptions', email: 'meeting', label: 'Subject (with coverage options)', shape: 'subject', fields: F, def: 'Meeting Key Points & Coverage Amounts' },
  { key: 'meeting.greet', email: 'meeting', label: 'Greeting', shape: 'line', fields: [...F, 'greeting'], def: '{greeting} {first},' },
  { key: 'meeting.summary', email: 'meeting', label: 'Lead-in to the summary', shape: 'line', fields: F, def: 'Below is a summary of our discussion:', hint: 'Ends the opening paragraph.' },
  { key: 'meeting.focTitle', email: 'meeting', label: 'Freedom of Choice: heading', shape: 'line', fields: F, def: 'The Freedom of Choice Certificate (Fast Payout & Funeral Protection)' },
  { key: 'meeting.foc', email: 'meeting', label: 'Freedom of Choice', shape: 'para', fields: F,
    def: 'Standard life insurance policies often take 3 to 6 months to pay out due to administrative processes: a death claim has to be filed, which typically takes 30–60 days, then the claim must be received, reviewed and certified. After that the money can be sent, and the family has to deposit the check and wait for the funds to become available. This leaves families out of pocket for immediate costs. We realized this was a huge issue for the union families we work with, so our company put this in place.' },
  { key: 'meeting.focList', email: 'meeting', label: 'Freedom of Choice points', shape: 'list', fields: F,
    def: '**24–72 Hour Guaranteed Payout:** Our Freedom of Choice Certificate guarantees a payout within 24 to 72 hours, so immediate final expenses are covered without delay.\n' +
      '**Cost Protection & Control:** Beneficiaries present this certificate directly to the funeral director without revealing the full policy amount. This lets you negotiate a fair price upfront, write the agreed amount on the back, and let us handle the rest so the process is as stress-free and simple as possible.' },
  { key: 'meeting.coreTitle', email: 'meeting', label: 'Term vs. whole life: heading', shape: 'line', fields: F, def: 'Term vs. Whole Life Insurance: The Core Differences' },
  { key: 'meeting.termTitle', email: 'meeting', label: 'Term insurance box: title', shape: 'line', fields: F, def: 'Term Insurance – Temporary' },
  { key: 'meeting.term', email: 'meeting', label: 'Term insurance box', shape: 'box', fields: F,
    def: 'Term stands for terminating or temporary coverage. It expires after a set period, or if you change jobs or retire.\n' +
      'Statistics show term insurance pays out only about **1% of the time**, because most people outlive the policy term.\n' +
      '*Like renting a home:* you pay monthly rent, but once the lease ends you don’t build equity or get any money back.' },
  { key: 'meeting.wholeTitle', email: 'meeting', label: 'Whole life box: title', shape: 'line', fields: F, def: 'Whole Life Insurance – Permanent + Living Benefits' },
  { key: 'meeting.whole', email: 'meeting', label: 'Whole life box', shape: 'box', fields: F,
    def: '**Guaranteed payout:** whole life is 100% guaranteed to pay out no matter how, when, or where you pass away.\n' +
      '**Locked-in rates:** premiums are based on your age and health when you apply. Once locked in, your rate never goes up a single penny, so locking in your health now, before you move into a new age bracket, makes a real difference.\n' +
      '**Cash value & living benefits:** unlike term, whole life builds cash value (tax-deferred growth around 4.5% interest), similar to a savings or 401(k) component attached to a death benefit. You can access the cash value like a savings account, or borrow against it as a loan. When you stop working, the value of the policy can pay the premiums, so you no longer pay in and stay protected for the rest of your life.\n' +
      '*Like buying a home:* your monthly payments build equity, and eventually the policy is fully paid off. Most members end up making money on their policies after paying in for a number of years.' },
  { key: 'meeting.owned', email: 'meeting', label: 'Member-owned', shape: 'para', fields: F,
    def: 'All of these policies are 100% member-owned, meaning you are in full control of the amount you pay into the policy, the cash value (accessing it or borrowing against it) and how much coverage is in place. The most important thing is getting approved while you are the youngest and healthiest you will ever be, locking in your rate.' },
  { key: 'meeting.optTitle', email: 'meeting', label: 'Coverage options: title', shape: 'line', fields: F, def: 'Your Coverage Options' },
  { key: 'meeting.optWhole', email: 'meeting', label: 'Coverage options: whole life only', shape: 'line', fields: [...F, 'whole'], def: '{whole} of Whole Life Coverage' },
  { key: 'meeting.optAdb', email: 'meeting', label: 'Coverage options: with ADB', shape: 'line', fields: [...F, 'whole', 'extra', 'total'], def: '{whole} of Whole Life Coverage, {extra} ADB ({total} if accidental death)' },
  { key: 'meeting.optTerm', email: 'meeting', label: 'Coverage options: with term', shape: 'line', fields: [...F, 'whole', 'extra'], def: '{whole} of Whole Life Coverage, {extra} temporary (term) coverage' },
  { key: 'meeting.optMonth', email: 'meeting', label: 'Coverage options: after the price', shape: 'line', fields: F, def: '/month' },

  // meeting introduction (before the meeting)
  { key: 'intro.subject', email: 'intro', label: 'Subject', shape: 'subject', fields: F, def: 'Your No-Cost Benefits & Our Upcoming Meeting' },
  { key: 'intro.greet', email: 'intro', label: 'Greeting', shape: 'line', fields: [...F, 'greeting'], def: '{greeting} {first},' },
  { key: 'intro.hello', email: 'intro', label: 'Who you are', shape: 'para', fields: [...F, 'through'],
    def: 'My name is {agent}, and I am an agent with Globe Life. I’m reaching out about the benefits available to you {through}. Globe Life has a long history of working with unions and associations across North America, more than 47,000 of them today, and we protect over 17 million policyholders with more than $230 billion in coverage in force.',
    hint: '{through} is "as a member of <union>" for union contacts, or the transportation wording for truckers.' },
  { key: 'intro.meetingTitle', email: 'intro', label: 'About our meeting: title', shape: 'line', fields: F, def: 'About Our Meeting' },
  { key: 'intro.meeting', email: 'intro', label: 'About our meeting', shape: 'line', fields: [...F, 'when'],
    def: 'In our meeting {when}, we will **activate your no-cost benefits** and go over the **permanent benefit** available to you. It only takes about 15–20 minutes, depending on your questions.' },
  { key: 'intro.guests', email: 'intro', label: 'Spouse welcome', shape: 'line', fields: F,
    def: 'Your spouse, or anyone who helps you with financial decisions, is welcome to join us.', hint: 'Added when "spouse or advisor welcome" is ticked.' },
  { key: 'intro.perksTitle', email: 'intro', label: 'No-cost benefits: title', shape: 'line', fields: F, def: 'Your No-Cost Benefits – $0 to you' },
  { key: 'intro.perkAddTitle', email: 'intro', label: 'No-cost benefit: AD&D name', shape: 'line', fields: F, def: 'Accidental Death & Dismemberment (AD&D) Coverage' },
  { key: 'intro.perkAdd', email: 'intro', label: 'No-cost benefit: AD&D', shape: 'line', fields: F,
    def: 'Paid to your family if you pass away from an accident, at no cost to you. Last year our company paid out over $4 million in these no-cost policies.' },
  { key: 'intro.perkPlusTitle', email: 'intro', label: 'No-cost benefit: AIL Plus name', shape: 'line', fields: F, def: 'AIL Plus Discount Card' },
  { key: 'intro.perkPlus', email: 'intro', label: 'No-cost benefit: AIL Plus', shape: 'line', fields: F,
    def: 'Save 10–85% on prescriptions, vision, hearing, chiropractic care and much more, for you and everyone in your household. It works alongside the health coverage you already have.' },
  { key: 'intro.perkWillTitle', email: 'intro', label: 'No-cost benefit: Will Kit name', shape: 'line', fields: F, def: 'Will Kit' },
  { key: 'intro.perkWill', email: 'intro', label: 'No-cost benefit: Will Kit', shape: 'line', fields: F,
    def: 'Create a legally recognized will without hiring an attorney, saving you $1,000–$2,000 in legal fees.' },
  { key: 'intro.permanentTitle', email: 'intro', label: 'The permanent benefit: heading', shape: 'line', fields: F, def: 'The Permanent Benefit' },
  { key: 'intro.permanent', email: 'intro', label: 'The permanent benefit', shape: 'para', fields: F,
    def: 'Beyond the no-cost benefits, you will have the option to lock in permanent coverage for your family. In our meeting I will show you how it works and what fits you best. A few highlights:' },
  { key: 'intro.permanentList', email: 'intro', label: 'Permanent benefit highlights', shape: 'list', fields: F,
    def: '**Fast payout with the Freedom of Choice Certificate:** your family is paid within 24–72 hours, so final expenses are covered right away instead of waiting the 3–6 months a standard claim can take.\n' +
      '**Whole life, not term:** term coverage expires, and only about 1% of term policies ever pay out. Whole life never expires, your rate is locked in for life, and it builds cash value you can use while you’re living.\n' +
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
  spouse: "spouse's first name", monthly: 'monthly price', day: 'draft day, like "12th"', starting: '"starting in <month>", or nothing', amount: 'AD&D amount', half: 'half the AD&D amount',
  member: '"for being a member in good standing with <group>", or nothing', whole: 'whole life amount', extra: 'ADB or term amount', total: 'whole life plus ADB',
};

/** The agent's own wording, by piece. Missing or blank = the standard. */
export type MyEmails = Record<string, string>;

/** Saved for a piece the agent leaves out of the email. Blank means the standard wording, so this is an invisible
 *  character: a version of Dispatch that doesn't know it would show nothing. */
export const LEFT_OUT = '\u200b';
export const canLeaveOut = (w: WordDef) => !w.always && w.shape !== 'subject' && w.shape !== 'plain';

/** Keeps only real changes: known pieces, trimmed, different from the standard, not too long. */
export function cleanMyEmails(v: unknown): MyEmails {
  const out: MyEmails = {};
  if (!v || typeof v !== 'object') return out;
  for (const [k, raw] of Object.entries(v as Record<string, unknown>)) {
    const w = WORD[k]; if (!w || typeof raw !== 'string') continue;
    const t = raw.replace(/\r\n?/g, '\n').trim().slice(0, 4000);
    if (t === LEFT_OUT && !canLeaveOut(w)) continue;
    if (t && t !== w.def) out[k] = t;
  }
  return out;
}
export const isMine = (mine: MyEmails | undefined, key: string) => !!mine?.[key]?.trim() && mine[key].trim() !== WORD[key]?.def;
const raw = (mine: MyEmails | undefined, key: string) => {
  const t = isMine(mine, key) ? mine![key].trim() : WORD[key]?.def ?? '';
  return t !== LEFT_OUT ? t : WORD[key] && canLeaveOut(WORD[key]) ? '' : WORD[key]?.def ?? '';
};

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
/** Fills {fields}; a field with nothing in it leaves no stray space before punctuation or doubled spaces. */
function fill(t: string, vars: Record<string, string>, enc: (s: string) => string): string {
  return t.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? enc(vars[k] ?? '') : m))
    .replace(/[ \t]{2,}/g, ' ').replace(/[ \t]+([,.!?;:])/g, '$1');
}
/** One piece of wording as email HTML (no paragraph tags): escaped, fields filled, [links](https://…), **bold** and *italic*. */
export function inlineHtml(t: string, vars: Record<string, string>): string {
  // links are set aside while bold and italics are done, so a * in an address stays
  const links: string[] = [];
  const h = esc(t).replace(/\[([^\]\n]+)\]\((https:\/\/[^\s()<>]+)\)/g, (_m, words: string, u: string) => `\u0001${links.push(`<a href="${u}" style="color:#00558C">${fill(words, vars, esc)}</a>`) - 1}\u0001`);
  return fill(h, vars, esc).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/(^|[^*])\*(?!\s)([^*]+?)\*(?!\*)/g, '$1<i>$2</i>').replace(/\n/g, '<br>')
    .replace(/\u0001(\d+)\u0001/g, (_m, n: string) => links[Number(n)] ?? '').trim();
}

/** Takes web addresses out of words that are already a link, so the link they sit in is the only one. */
export const withoutAddresses = (t: string) => t.replace(/\[([^\]\n]*)\]\([^)\n]*\)/g, '$1')
  .replace(/(?:https?:\/\/|www\.)\S+|\b(?:[\w-]+\.)+(?:[a-z]{2,}\/\S*|(?:com|org|net|us|gov|edu|io|co|info|biz|app|link|me)\b)/gi, '').replace(/[ \t]{2,}/g, ' ').trim();

/** The wording for one email, the agent's own where they have it. */
export function emailWords(mine: MyEmails | undefined, base: Record<string, string>) {
  const v = (more?: Record<string, string>) => ({ ...base, ...(more ?? {}) });
  return {
    /** inline HTML for one line / bullet */
    line: (key: string, more?: Record<string, string>) => inlineHtml(raw(mine, key), v(more)),
    /** inline HTML for the words of a link whose address is fixed (the client's signing link) */
    label: (key: string) => inlineHtml(withoutAddresses(raw(mine, key)) || WORD[key].def, v()).replace(/<\/?a\b[^>]*>/g, ''),
    /** inline HTML of each paragraph (split on blank lines) */
    paras: (key: string, more?: Record<string, string>) => raw(mine, key).split(/\n\s*\n/).map(p => inlineHtml(p, v(more))).filter(Boolean),
    /** inline HTML of each bullet / box line (one per line) */
    items: (key: string, more?: Record<string, string>) => raw(mine, key).split('\n').map(l => l.replace(/^\s*[-•*]\s+/, '')).map(l => inlineHtml(l, v(more))).filter(Boolean),
    /** plain text (subject, questionnaire message) */
    text: (key: string, more?: Record<string, string>) => fill(raw(mine, key), v(more), s => s),
  };
}
