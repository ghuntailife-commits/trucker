// Say this, not that (George, 2027-01-01): what to say about replacing coverage, honest health answers, and what an agent
// can't promise. Right or wrong is decided here, not by AI, so it costs nothing and never changes its mind.
// A starter set written for practice. The company's own compliance rules always win over these cards.
import { shuffle } from './sprint';

export const TOPICS = ['Replacing coverage', 'Honest health answers', 'Promises', 'Who we are', 'Signing and pressure'] as const;
export type Topic = typeof TOPICS[number];
/** lines[0] is always the one to say; the screen shuffles them. */
export interface RuleCard { id: string; topic: Topic; client: string; lines: [string, string, string]; why: string }

export const RULE_CARDS: RuleCard[] = [
  { id: 'drop', topic: 'Replacing coverage', client: 'I’ve got a policy with somebody else. Should I cancel it?',
    lines: ['Don’t cancel anything. Let’s see what you have first, and where this fits.', 'Yeah, call them today and drop it. This one’s better.', 'That’s up to you, but you can’t have two policies.'],
    why: 'Never tell someone to drop coverage. If they cancel and the new policy isn’t issued, their family has nothing.' },
  { id: 'othercov', topic: 'Replacing coverage', client: 'Do you need to know about my other policy?',
    lines: ['Yes. The application asks, so give me the company and the amount and I’ll put it down.', 'No, we can leave that off. It only slows things down.', 'Only if it’s a big one.'],
    why: 'The application asks about other life insurance. Leaving it off is a false answer, and replacement forms may be needed.' },
  { id: 'replace', topic: 'Replacing coverage', client: 'I want this one to take the place of my old one.',
    lines: ['Okay. That makes it a replacement, so there are extra forms, and you keep the old one until this is approved.', 'Let’s just say on the application that you’re keeping it.', 'Perfect, stop paying them this week and we’ll start this.'],
    why: 'A replacement has to be marked as one. The old policy stays in force until the new one is issued.' },
  { id: 'badmouth', topic: 'Replacing coverage', client: 'Is my other company any good?',
    lines: ['I can’t speak for them. Let’s put the two side by side so you see what each one does.', 'I’ve heard they fight every claim.', 'They’re about to go under, from what I hear.'],
    why: 'Compare facts you can show. Running down another company isn’t allowed, and it costs you trust.' },

  { id: 'smoke', topic: 'Honest health answers', client: 'I only smoke on weekends. Can we put no?',
    lines: ['We have to put yes. It may change the price, and it keeps the claim clean for your family.', 'Weekends don’t really count, I’ll put no.', 'I’ll leave it blank and they can ask you later.'],
    why: 'Any tobacco use is a yes. A wrong answer can hurt the claim when the family needs it.' },
  { id: 'sugar', topic: 'Honest health answers', client: 'My diabetes is under control. Do I have to bring it up?',
    lines: ['Yes, and under control is good news. Tell me what you take and when you were diagnosed.', 'If it’s under control you don’t have it. I’ll put no.', 'Let’s skip it. They’ll only turn you down.'],
    why: 'Under control is still a yes. Plenty of people with diabetes get covered when the form is filled out right.' },
  { id: 'unsure', topic: 'Honest health answers', client: 'I don’t know what that question means.',
    lines: ['No problem. I’ll read it again slowly, and you tell me what’s true for you.', 'Just say no to all of these.', 'It’s only legal stuff. Everybody says no.'],
    why: 'Read it again as written. The answer has to be the client’s, not yours.' },
  { id: 'remember', topic: 'Honest health answers', client: 'Oh, I forgot. I was in the hospital last spring.',
    lines: ['Glad you said so. Let’s go back and fix that answer before it goes in.', 'We’re past that page, so don’t worry about it.', 'If they ask about it, tell them you forgot.'],
    why: 'Once you know, it goes on the application. Fixing it now takes a minute.' },
  { id: 'spousehealth', topic: 'Honest health answers', client: 'My wife’s at work. I can answer the health questions for her.',
    lines: ['She needs to answer those herself. When could she hop on for five minutes?', 'Sure, you know her better than anybody.', 'I’ll put no for her, and she can fix it later.'],
    why: 'Each adult answers their own health questions and signs for themselves.' },

  { id: 'approved', topic: 'Promises', client: 'So I’m approved?',
    lines: ['The home office decides that. I’ll send it in and call you as soon as I hear.', 'You’re approved. I’ve never had one turned down.', 'With your health? It’s a sure thing.'],
    why: 'Agents don’t approve anyone. Promise the follow-up, not the decision.' },
  { id: 'tonight', topic: 'Promises', client: 'Am I covered starting tonight?',
    lines: ['Your receipt spells out when coverage starts. Let’s read that part together.', 'Yes, you’re covered the second you sign.', 'Nobody’s ever asked me that. You should be fine.'],
    why: 'When coverage starts depends on the receipt and the underwriting. Read the words. Don’t guess.' },
  { id: 'rates', topic: 'Promises', client: 'Will my price ever go up?',
    lines: ['The whole life part stays level. The term part changes when the term runs out. I’ll show you which is which.', 'No, nothing on here ever goes up.', 'Everything goes up, that’s just life.'],
    why: 'Whole life and term work differently. “Never goes up” is false when there is term on the policy.' },
  { id: 'invest', topic: 'Promises', client: 'So this is like an investment?',
    lines: ['No, it’s life insurance. It builds some cash value, and the policy shows you exactly how much.', 'It’s better than the stock market, and it can’t lose.', 'Pretty much. Think of it as a savings account.'],
    why: 'Never sell life insurance as an investment or a savings account, and never promise a return.' },
  { id: 'nomatter', topic: 'Promises', client: 'They pay my family no matter what, right?',
    lines: ['They pay as long as it’s in force and the answers are true. A few things are left out, and I’ll show you those.', 'No matter what. Guaranteed, every time.', 'Claims always get paid by the next day.'],
    why: 'Every policy has exclusions. Show them now, so nobody is surprised later.' },

  { id: 'union', topic: 'Who we are', client: 'Are you with the union?',
    lines: ['No, I’m a licensed agent with Globe Life’s American Income Division. I’m calling about the card you sent in.', 'Yes, I work for your local.', 'The union told me to get you signed up.'],
    why: 'Say who you are and who you work for. Never let someone think you are the union.' },
  { id: 'free', topic: 'Who we are', client: 'This is all free, isn’t it?',
    lines: ['Part of it costs you nothing. The rest is optional, and you’ll see the price before you decide.', 'Yep, it’s all free with your membership.', 'Let’s not worry about money right now.'],
    why: 'Split the free part from the paid part early. “I thought this was free” is what kills the sale later.' },
  { id: 'gov', topic: 'Who we are', client: 'Is this from Social Security or something?',
    lines: ['No, this isn’t the government. I’m a licensed insurance agent, and I can give you my license number.', 'It’s connected to that, yes.', 'It’s kind of a government benefit for workers.'],
    why: 'Never let anyone think you’re from the government. Offer your license number.' },

  { id: 'signforme', topic: 'Signing and pressure', client: 'I’m driving. Can you just sign it for me?',
    lines: ['I can’t, it has to be you. Park first, and call me when you’re ready. What time works?', 'Sure, I’ll click it for you.', 'Give me your email login and I’ll take care of it.'],
    why: 'Only the client signs. And nobody signs while driving.' },
  { id: 'firstmonth', topic: 'Signing and pressure', client: 'I’d do it if you covered my first month.',
    lines: ['I’m not allowed to do that. What I can do is build one that fits your budget.', 'Deal. I’ll send you the cash today.', 'I’ll cover it if you send me two friends.'],
    why: 'Paying someone’s premium to get the sale is called rebating, and it can cost you your license.' },
  { id: 'deadline', topic: 'Signing and pressure', client: 'Can I do this next week?',
    lines: ['You can. Your rate goes by your age and health that day. What day next week works?', 'No, this offer ends tonight.', 'If you wait, they’ll take away your union benefits.'],
    why: 'No made-up deadlines and no threats. A real reason and a set time do the job.' },
];

export const ROUND = 8;
export interface RuleQ { card: RuleCard; lines: { text: string; ok: boolean }[] }
/** Eight cards, at least one from every topic, with the lines in a fresh order. */
export function ruleRound(seed: number, n = ROUND): RuleQ[] {
  const all = shuffle(RULE_CARDS, seed);
  const one = TOPICS.flatMap(t => all.find(c => c.topic === t) ?? []);
  const picked = [...one, ...all.filter(c => !one.includes(c))].slice(0, n);
  return shuffle(picked, seed + 7).map((card, i) => ({ card, lines: shuffle(card.lines.map((text, j) => ({ text, ok: j === 0 })), seed + 31 * (i + 1)) }));
}
export const ruleScore = (right: number, of: number) => (of ? Math.round((right / of) * 100) / 10 : 0);
