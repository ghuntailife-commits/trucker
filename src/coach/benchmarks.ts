// What top sellers do (George, 2026-12-03): research from sales call studies and coaches, in plain words, with the
// source for each. Shown in Coaching > Library and given to the coach (game film, Coach chat, practice, weekly note)
// as the yardstick. Numbers are from the studies as published; the studies are mostly B2B phone and video calls,
// so they are a guide for a kitchen-table presentation, not a rule.
export interface Benchmark {
  id: string;
  topic: string;
  number: string;      // the headline number
  what: string;        // what the research found, in our words
  try: string;         // what to do on the next presentation
  measured?: string;   // where Dispatch shows it for you
  sources: { name: string; url: string }[];
  group?: BenchGroup;  // default 'call'
  added?: string;      // YYYY-MM-DD, shows a New badge for a week
}
export type BenchGroup = 'team' | 'call' | 'dial' | 'after';
export const BENCH_GROUPS: [BenchGroup, string][] = [['team', 'From our team'], ['call', 'On the presentation'], ['dial', 'Dialing and follow-up'], ['after', 'After the sale']];
export const groupOf = (b: Benchmark): BenchGroup => b.group ?? 'call';

const GONG_TALK = { name: 'Gong: talk-to-listen ratio (326,000 calls)', url: 'https://www.gong.io/blog/talk-to-listen-conversion-ratio' };
const GONG_TIPS = { name: 'Gong: sales call tips (about 2 million calls)', url: 'https://www.gong.io/blog/sales-call-tips' };
const GONG_ELEM = { name: 'Gong Labs: effective sales conversations (1 million+ calls)', url: 'https://www.gong.io/resources/labs/elements-of-effective-sales-conversations/' };
const GONG_RAPPORT = { name: 'Gong: rapport and speaking speed (20,858 calls)', url: 'https://www.gong.io/blog/this-is-the-worst-way-to-build-rapport-according-to-new-data' };
const GONG_25K = { name: 'Gong: 25,537 sales calls', url: 'https://www.gong.io/blog/taking-the-guesswork-out-of-sales-call-effectiveness' };
const SALESLION = { name: 'Sales Insights Lab, via SalesLion: top performers speak slower', url: 'https://saleslion.io/sales-statistics/71-words-per-minute-the-surprising-speech-speed-of-top-performers-who-speak-6-slower-than-their-peers' };
const UMICH = { name: 'University of Michigan: how we talk sways listeners (1,380 calls)', url: 'https://news.umich.edu/persuasive-speech-the-way-we-um-talk-sways-our-listeners' };
const GONG_WORDS = { name: 'Gong Labs: words and phrases that win (500,000+ calls)', url: 'https://www.gong.io/blog/want-to-be-a-top-performer-these-words-and-phrases-are-proven-to-win-deals' };
const GONG_PRICE = { name: 'Gong Labs: when to talk price (11,331 deals)', url: 'https://www.gong.io/blog/data-reveals-the-best-time-to-talk-price-and-budget' };
const LH_COST = { name: 'Life Happens / LIMRA: 2025 Insurance Barometer (young adults and cost)', url: 'https://lifehappens.org/press/adults-age-30-and-younger-overestimate-life-insurance-cost-by-10-12-times/' };
const LIMRA_TIP = { name: 'LIMRA MarketFacts: Trust, Influence and Price (2025)', url: 'https://www.limra.com/en/trending-topics/publications/marketfacts/2025/the-tip-in-tipping-point-trust-influence-and-price' };
const LIMRA_FACTS = { name: 'LIMRA: 2026 Facts About Life Insurance (Insurance Barometer)', url: 'https://www.limra.com/siteassets/newsroom/liam/2026/facts-about-life-insurance.pdf' };
const SPIN = { name: 'Neil Rackham, SPIN Selling (35,000+ calls studied), summarized by Saylor Academy', url: 'https://saylordotorg.github.io/text_the-power-of-selling/s13-04-how-to-use-spin-selling-in-you.html' };
const VOSS = { name: 'Chris Voss on tactical empathy and mirroring (World Economic Forum)', url: 'https://www.weforum.org/stories/2022/01/tactical-empathy-key-workplace-negotiations-voss/' };
const MIT = { name: 'MIT / InsideSales: lead response study (15,000+ leads, 100,000+ calls)', url: 'https://www.mortech.com/hs-fs/hub/25649/file-13535879-pdf/docs/mit_study.pdf' };
const VELOCIFY = { name: 'Velocify: contact strategy study (about 3.5 million leads)', url: 'https://natlawreview.com/article/study-reveals-best-contact-strategies-optimal-lead-conversion' };
const VELOCIFY_TIME = { name: 'Velocify: time of day matters less than follow-up', url: 'https://prnewswire.com/news-releases/velocify-research-shows-time-of-day-has-minimal-impact-on-sales-effectiveness-consider-quick-and-strategic-follow-up-instead-300275320.html' };
const REFERRAL_TTU = { name: 'Texas Tech, Advisor Impact and Schwab: why clients do and don\'t refer', url: 'https://www.wealthmanagement.com/client-relations/clients-aren-t-pulling-trigger-on-referrals-survey-says' };
const CIALDINI = { name: 'Robert Cialdini, Influence at Work: the principles of persuasion', url: 'https://www.influenceatwork.com/6-principles-of-persuasion/' };
const OPTIMISM = { name: 'Learned optimism: Schulman (Wharton) study of insurance sales agents', url: 'https://en.wikipedia.org/wiki/Learned_optimism' };
const LIMRA_WORK = { name: 'LIMRA Buyer-Nonbuyer study: shopping for life insurance at work (2012)', url: 'https://limra.com/en/newsroom/news-releases/2012/limra-nearly-one-in-five-americans-who-shopped-for-life-insurance-went-through-their-place-of-work' };
const GRANT = { name: 'Adam Grant (Wharton): the ambivert advantage, 300+ salespeople (Psychological Science, 2013)', url: 'https://www.psychologicalscience.org/news/releases/in-sales-confidence-and-charisma-may-not-seal-the-deal.html' };
const TOWELS = { name: 'Goldstein, Cialdini & Griskevicius: hotel towel social-norms study (2008)', url: 'https://www.sciencedaily.com/releases/2008/08/080822160338.htm' };
const LABELS = { name: 'The Black Swan Group (Chris Voss): how to use labels to defuse negative emotions', url: 'https://www.blackswanltd.com/newsletter/how-to-use-labels-to-neutralize-negative-emotions-in-a-negotiation' };
const LIMRA_2026 = { name: 'LIMRA / Life Happens: 2026 Insurance Barometer, understanding the life insurance consumer', url: 'https://www.limra.com/en/newsroom/industry-trends/2026/limra-understanding-the-elusive-life-insurance-consumer/' };
const WHARTON = { name: 'Wharton: the power of speaking slower', url: 'https://knowledge.wharton.upenn.edu/article/how-speaking-slower-influences-consumer-behavior/' };
const JAM = { name: 'Iyengar & Lepper: the jam study, 24 vs 6 flavors (summarized by Lumen / UCF)', url: 'https://pressbooks.online.ucf.edu/lumenpsychology/chapter/assignment-thinking-and-intelligence-the-paradox-of-choice/' };
const LOSS = { name: 'Kahneman & Tversky: loss aversion (prospect theory, 1979)', url: 'https://en.wikipedia.org/wiki/Loss-averse' };
const PEAKEND = { name: 'Kahneman et al.: peak-end rule, "When More Pain Is Preferred to Less" (1993)', url: 'https://en.wikipedia.org/wiki/Peak%E2%80%93end_rule' };
const FOOTDOOR = { name: 'Freedman & Fraser, "Compliance Without Pressure: The Foot-in-the-Door Technique" (1966)', url: 'https://web.mit.edu/curhan/www/docs/Articles/15341_Readings/Influence_Compliance/Freedman_Fraser_Foot-in-the-door.pdf' };
const BECAUSE = { name: 'Langer, Blank & Chanowitz, the copy machine study (1978)', url: 'https://jamesclear.com/wp-content/uploads/2015/03/copy-machine-study-ellen-langer.pdf' };
const LIMRA26 = { name: 'LIMRA and Life Happens, 2026 Insurance Barometer: Facts About Life Insurance', url: 'https://www.limra.com/siteassets/newsroom/liam/2026/facts-about-life-insurance.pdf' };
const CALIBRATED = { name: 'The Black Swan Group (Chris Voss): The Power of Calibrated Questions', url: 'https://www.blackswanltd.com/newsletter/the-power-of-calibrated-questions-shaping-conversations-with-precision' };
const CALIBRATED2 = { name: 'MasterClass: How to Use Calibrated Questions (Chris Voss)', url: 'https://www.masterclass.com/articles/how-to-use-calibrated-questions-to-negotiate-strategically' };
const AUTHORITY = { name: 'Influence at Work (Robert Cialdini): The Science of Persuasion, Authority', url: 'https://www.influenceatwork.com/6-principles-of-persuasion/' };
const LOSSAV = { name: 'Scientific American: What Is Loss Aversion? (Russell Poldrack)', url: 'https://www.scientificamerican.com/article/what-is-loss-aversion/' };
const WEI = { name: 'Gong Labs: Persuasive Language Techniques Used by Top Sales Reps (23,363 deals)', url: 'https://www.gong.io/resources/labs/persuasive-language-techniques/' };
const LIMRAGAP = { name: 'LIMRA and Bain: How to Convert Intent to Action, Closing the Life Insurance Coverage Gap (2025)', url: 'https://www.limra.com/en/newsroom/industry-trends/2025/how-to-convert-intent-to-action-closing-the-life-insurance-coverage-gap/' };
const PERSPECTIVE = { name: 'Association for Psychological Science: It Pays to Know Your Opponent (Galinsky et al., 2008)', url: 'https://www.psychologicalscience.org/news/releases/it-pays-to-know-your-opponent-success-in-negotiations-improved-by-perspective-taking-but-limited-by-empathy.html' };
const OWNNAME = { name: 'Dale Carnegie\'s name principle, explained by Michigan State University Extension', url: 'https://www.canr.msu.edu/news/using_a_persons_name_in_conversation' };

export const BENCHMARKS: Benchmark[] = [
  { id: 'pace', topic: 'Talking speed', number: '130–170 words a minute',
    what: 'Top performers talk a little slower than the rest of their team (about 171 vs 182 words a minute in one study). Slowing down slightly, still within a normal range, made customers rate calls about 7% better. Reps who panic at an objection speed up to around 188.',
    try: 'Aim for a steady 140–160. Slow right down for the price, the whole life vs term point, and any objection.',
    measured: 'Game film, My Coach and Numbers show your pace, part by part.', sources: [SALESLION, WHARTON, GONG_TIPS] },
  { id: 'pause', topic: 'Pauses', number: '4–5 short pauses a minute',
    what: 'People who paused naturally a few times a minute got more yeses than people who spoke perfectly smoothly; zero pauses did worst. Top reps also wait about two seconds after the client stops before answering.',
    try: 'After you give the price, stop talking. After the client finishes, count "one, two" before you answer.', sources: [UMICH, GONG_TALK] },
  { id: 'talk', topic: 'Who does the talking', number: 'Rep talks about 43–57%',
    what: 'On won calls the seller talks less (about 57%) than on lost calls (about 62%); the best reps sit near 43–46% on discovery calls. Getting the buyer from 22% to 33% of the talking lifts win rates sharply. A presentation is more talking by design, but the same idea holds.',
    try: 'Aim for the client doing at least a third of the talking. Ask about their family and job early and let them tell the story.',
    measured: '"Client talking" on Game film and My Coach.', sources: [GONG_TALK, GONG_25K] },
  { id: 'questions', topic: 'Questions', number: '11–16 questions, spread out',
    what: 'Won calls average about 15–16 questions; lost calls about 20, which starts to feel like an interrogation. The best discovery covers 3–4 topics with 11–14 good questions, spread through the call, not fired off in a row.',
    try: 'Plan your questions around 3 or 4 things: family, job and union, current coverage, what they want to leave behind.',
    measured: 'Game film counts every real question you ask (not "right?" check-ins), including the health and qualifying ones, so a full presentation runs higher. What counts here is the questions about their family and needs before the plans.', sources: [GONG_TALK, GONG_TIPS] },
  { id: 'monologue', topic: 'Long monologues', number: 'Check in every minute or two',
    what: 'Lost deals tend to have long stretches of the seller talking without stopping. Successful calls are about twice as back-and-forth.',
    try: 'After each slide, ask a check-in: "Does that make sense for your family?" or "How does that compare to what you have now?"',
    measured: 'Longest stretch talking, on Game film.', sources: [GONG_TALK, GONG_TIPS] },
  { id: 'mirror', topic: 'Setting the pace', number: 'Clients match top reps 13%',
    what: 'With top reps, clients shift their speaking speed about 13% toward the rep, while the rep barely changes (under 2%). Average reps do the opposite and chase the client. The two usually fall into rhythm by minute 2 or 3.',
    try: 'Open calm and steady and let them come to you. Don\'t rush to match someone who talks fast.', sources: [GONG_RAPPORT, GONG_ELEM] },
  { id: 'objection', topic: 'Objections', number: 'Pause, then ask',
    what: 'The reps who handle objections well pause longer than feels natural, don\'t speed up, and answer with a question instead of a speech.',
    try: '"Totally fair. What part feels like too much?" Then listen. Your team\'s best answers are in the Playbook below.',
    measured: 'Objection moments on Game film.', sources: [GONG_TIPS] },
  { id: 'value', topic: 'Value before price', number: '52% more time on value',
    what: 'Top reps spend about half again as much time on what the coverage does for the buyer, and about 39% less on features. They bring up money later in the call, after the value is clear.',
    try: 'Tie each benefit to their family by name before you show any plan. Keep the plans for after whole life vs term has landed.', sources: [GONG_ELEM, GONG_25K] },
  { id: 'nextstep', topic: 'Next steps', number: '12.7% more time on next steps',
    what: 'Top performers spend more time agreeing on what happens next. Words that take away the client\'s risk were linked to about 32% higher win rates.',
    try: 'Never hang up without a time on the calendar. Say plainly what protects them if they change their mind, using only what the policy really offers.', sources: [GONG_TIPS, GONG_ELEM] },
  { id: 'timing', topic: 'Booking the meeting', number: '4 PM beats 8 AM by 30%',
    what: 'Meetings set for late afternoon were about 30% more likely to be attended than early morning ones, and 30-minute meetings more than 60-minute ones.',
    try: 'Offer a late-afternoon or early-evening slot, and call it "about 30 minutes".', sources: [GONG_TIPS], group: 'dial' },
  // ---------------- Added 2026-12-04
  { id: 'you', topic: 'Talk about them', number: '"You" 29% more often',
    what: 'Top sellers say "you", "your" and "your family" about 29% more than average reps. The call stays about the client\'s life, not about the company or the product.',
    try: 'Swap "our plan does" for "this means your wife would". Use their names and their kids\' names when you explain a benefit.', sources: [GONG_WORDS], added: '2026-12-04' },
  { id: 'proof', topic: 'People like them', number: 'Stories of others 42% more',
    what: 'Top sellers bring up other customers like this one about 42% more often. A short true story about a family in the same spot lands better than a list of features.',
    try: 'Keep two or three real (unnamed) stories ready: a trucker\'s family a policy helped, someone who waited too long. Tell one when it fits, in a sentence or two.', sources: [GONG_WORDS], added: '2026-12-04' },
  { id: 'because', topic: 'Explain the why', number: '"Which means" 31% more',
    what: 'Top sellers use explaining words, such as "for example", "which means", "imagine" and "because", about 31% more. Words about the problem and the fix also show up about 36% more.',
    try: 'After each point, add "which means…" and finish it in their words: "which means the house is paid off if something happens to you."', sources: [GONG_WORDS], added: '2026-12-04' },
  { id: 'price', topic: 'When to give the price', number: 'About three-quarters in',
    what: 'Deals where price came up on the first call were won 42% of the time, against 5% when it never came up. The best reps bring it up late in the call, about three-quarters of the way through, once the value is clear.',
    try: 'Never end without showing the numbers, but give them after whole life vs term and their needs are on the table, not at the start.',
    sources: [GONG_PRICE], added: '2026-12-04' },
  { id: 'speed', topic: 'Call back fast', number: '5 minutes, not 30',
    what: 'Calling a new inquiry within 5 minutes instead of 30 made reaching them about 100 times more likely and qualifying them about 21 times more likely. Calling within the first minute made a sale about four times more likely in another study.',
    try: 'When someone texts back, calls in or fills out a form, call them right then. A missed call or a "yes" by text is the hottest contact on your list.',
    sources: [MIT, VELOCIFY], group: 'dial', added: '2026-12-04' },
  { id: 'attempts', topic: 'How many times to dial', number: '93% reached by call 6',
    what: '93% of the people who ended up buying were reached by the sixth call. Half of all contacts are only ever called once. Past about seven calls the odds drop sharply (45% less likely to buy).',
    try: 'Give every contact at least six real tries, spread over different days and times, before you let them rest. Don\'t give up after one or two.',
    measured: 'Contact library > Agents\' lists shows how many times each list has been dialed and how much is worn (8+ dials).', sources: [VELOCIFY], group: 'dial', added: '2026-12-04' },
  { id: 'when', topic: 'When to dial', number: 'Wed–Thu, 4–6 PM best',
    what: 'In one study, Wednesday and Thursday were the best days and 4–6 PM the best time to reach people (about twice as good as late morning). A later study found the time of day mattered far less than calling fast and following up several times.',
    try: 'Save your best list for late afternoon and early evening, but never skip a dial session waiting for the right hour. More tries beat perfect timing.',
    sources: [MIT, VELOCIFY_TIME], group: 'dial', added: '2026-12-04' },
  { id: 'referrals', topic: 'Referrals', number: '83% willing, 29% do',
    what: 'Most happy clients say they would refer you (83–91%), but only about 29% ever do. Almost nobody refers just because they were asked for names (2%). People refer to return a favor, or when a friend mentions a problem the agent solved.',
    try: 'Do something extra first (the no-cost benefits, a quick review), then say who you help: "If anyone at work ever worries about leaving bills behind, I\'m the one to call." Make it easy with a text they can forward.',
    sources: [REFERRAL_TTU], group: 'after', added: '2026-12-04' },
  // ---------------- Added 2026-12-05
  { id: 'costguess', topic: 'They guess the price high', number: 'Young adults guess 10–12x',
    what: 'In the 2025 Insurance Barometer, healthy adults 30 and under guessed a basic term policy costs about 10 to 12 times what it really does. Most people overestimate, and about half say their guess was a gut feeling.',
    try: 'Before you show plans, ask "What would you guess something like this costs a month?" Then show the real number. The gap does the selling.',
    sources: [LH_COST, LIMRA_TIP], group: 'call', added: '2026-12-05' },
  { id: 'gap', topic: 'Most know they need it', number: '38% need more (92 million)',
    what: 'About half of adults own any life insurance, and 38% (around 92 million people) say they need some or more. The need is there already; the job is helping them act on it.',
    try: '"Most folks I talk to at work already know they\'re short. Did you ever look at what the job coverage pays if you leave or retire?"',
    sources: [LIMRA_FACTS], group: 'call', added: '2026-12-05' },
  { id: 'later', topic: 'Never got around to it', number: '23% just never got to it',
    what: 'Next to cost and other bills, a big reason people go without is simply putting it off: about 23% of those without coverage say they haven\'t gotten around to buying it. Nearly a quarter don\'t know how much or what kind they need.',
    try: 'Make today the easy day: "You\'ve been meaning to get this done. We can finish it in ten minutes while I\'ve got you." Tell them exactly how much and which plan.',
    sources: [LIMRA_FACTS], group: 'call', added: '2026-12-05' },
  { id: 'spin', topic: 'Ask what it would mean', number: '35,000 calls: implication Qs',
    what: 'Neil Rackham\'s team studied over 35,000 sales calls. Successful calls leaned on implication questions (what happens if this problem stays) and need-payoff questions (what would fixing it mean), which make the client feel the need in their own words.',
    try: 'After they say the work policy is small, ask "If something happened tomorrow, what would your wife have to cover first?" then "What would it mean for her if the house were paid off?"',
    sources: [SPIN], group: 'call', added: '2026-12-05' },
  { id: 'mirror', topic: 'Repeat their last words', number: 'Mirror 1–3 words',
    what: 'Former FBI negotiator Chris Voss teaches mirroring: repeat the last one to three words the person said, as a soft question. They explain more, and they feel heard without you arguing.',
    try: 'Client: "I need to talk to my wife." You: "Talk to your wife?" Then stay quiet and let them tell you what she would worry about.',
    sources: [VOSS], group: 'call', added: '2026-12-05' },
  // ---------------- Added 2026-12-09
  { id: 'reciprocity', topic: 'Give something first', number: 'Personal extra: tips +23%',
    what: 'In Robert Cialdini\'s restaurant study, one mint with the bill raised tips about 3% and two mints 14%. When the waiter gave one mint, turned back and offered a second "for you nice people," tips rose 23%. What you give matters less than it feeling personal and unexpected.',
    try: 'Lead with the no-cost benefits as a gift for them, not a step in the process: "Before anything else, your union set this up for you, and I want to make sure your family has it."',
    sources: [CIALDINI], group: 'call', added: '2026-12-09' },
  { id: 'writeit', topic: 'Have them write it down', number: '18% fewer no-shows',
    what: 'Health centers cut missed appointments by 18% just by having the patient, not the staff, write the appointment details on the card. People keep commitments they make actively and in their own hand.',
    try: 'When you book, say "Grab a pen real quick and write down Thursday, 6 PM, with my name, and put it on the fridge." Then have them read it back to you.',
    sources: [CIALDINI], group: 'dial', added: '2026-12-09' },
  { id: 'common', topic: 'Find what you share', number: 'Agreement 55% to 90%',
    what: 'In a negotiation study, students told to get straight to business reached agreement about 55% of the time. Those who first swapped a bit of personal background and found something in common reached agreement 90% of the time, with deals worth 18% more to both sides.',
    try: 'Spend the first minute finding one real thing in common: the local, the route, kids, hometown. "You\'re out of the Memphis hub? My cousin drove that run for years."',
    sources: [CIALDINI], group: 'call', added: '2026-12-09' },
  { id: 'bounce', topic: 'Bounce back from no', number: 'Optimists sold 35% more',
    what: 'A Wharton study of insurance agents found that those with an optimistic way of explaining setbacks sold 35% more, and the pessimists were twice as likely to quit in their first year. The difference is how you explain a no to yourself: temporary and specific, not permanent and personal.',
    try: 'After a hard no, say it the optimist\'s way: "Bad timing for him today. Next dial." Not "Nobody wants this" or "I\'m bad at this." Then make the next call right away.',
    sources: [OPTIMISM], group: 'dial', added: '2026-12-09' },
  { id: 'workfollow', topic: 'Follow up at work', number: 'Nearly half: no follow-up',
    what: 'In LIMRA\'s buyer study, 75% of people who shopped for life insurance through work bought it, and 30% shopped just because it was offered there. But nearly half said the agent never followed up, 4 in 10 said the agent ignored what they could afford, and a third of non-buyers weren\'t done shopping yet.',
    try: 'Before you hang up with a "let me think about it," set the next call: "I\'ll call you Thursday at 6 to finish this. What monthly amount would feel comfortable so I bring the right plan?"',
    sources: [LIMRA_WORK], group: 'after', added: '2026-12-09' },
  // ---------------- Added 2026-12-12
  { id: 'ambivert', topic: 'Be a bit of both', number: 'Ambiverts sold 24% more',
    what: 'In Adam Grant\'s study of 300+ salespeople over three months, those in the middle of the outgoing scale brought in about 24% more revenue than introverts and 32% more than strong extroverts. They talk enough to lead, then listen enough to learn what the person needs.',
    try: 'Lead with energy for the first minute, then switch to asking and listening: "Tell me about your route. Who\'s at home counting on that paycheck?" Then let them talk.',
    sources: [GRANT], group: 'call', added: '2026-12-12' },
  { id: 'socialproof', topic: 'Others like them did it', number: '35% to 44% with "most guests"',
    what: 'Hotel cards asking guests to reuse towels "to help the environment" got 35% to do it. Cards saying most other guests reuse their towels got 44%, and naming people in the same room did even better. People follow what others like them are doing.',
    try: 'Make it about people like them: "A lot of the drivers I sit down with set this up for their families. Let me show you what they usually pick." Only say what is true for your clients.',
    sources: [TOWELS, CIALDINI], group: 'call', added: '2026-12-12' },
  { id: 'label', topic: 'Name the worry', number: '"It seems like…"',
    what: 'Chris Voss\'s team teaches labeling: say out loud the feeling or worry you hear, starting with "It seems like" or "It sounds like," with an upward tone. Naming a fear calmly takes the heat out of it, and people open up when they feel understood. Label what they feel, not a criticism of them.',
    try: 'Client sounds tense about money: "It sounds like things have been tight lately and you don\'t want one more bill." Then stop and let them answer.',
    sources: [LABELS], group: 'call', added: '2026-12-12' },
  { id: 'livingbenefits', topic: 'Benefits while living', number: 'Half want living benefits',
    what: 'LIMRA\'s 2026 Insurance Barometer found half of consumers would be interested in a policy that also helps while they are alive, like retirement income, long-term care, critical illness costs or emergency money, and a majority look to life insurance to cover final expenses. People also say they want an expert to walk them through it.',
    try: 'Ask what it should do for them, not just their family: "Besides taking care of the funeral and the family, what would you want this to do for you while you\'re living?"',
    sources: [LIMRA_2026], group: 'call', added: '2026-12-12' },
  // ---------------- Added 2026-12-15
  { id: 'fewchoices', topic: 'Give fewer choices', number: '30% vs 3% bought',
    what: 'In the famous jam study, a table with 24 flavors drew more shoppers, but only 3% of them bought. A table with 6 flavors drew fewer, and 30% of them bought. Too many options makes people put off deciding.',
    try: 'Show two or three plans, not every combination: "Most families like yours pick one of these three. Which one fits your budget best?"',
    sources: [JAM], group: 'call', added: '2026-12-15' },
  { id: 'lossframe', topic: 'Say what they\'d lose', number: 'Losses weigh about 2x',
    what: 'Kahneman and Tversky found people feel a loss about twice as strongly as a gain of the same size. So "what your family would lose" moves people more than "what you could get," as long as it is calm and true, not a scare tactic.',
    try: 'Put it in their terms: "If your paycheck stopped tomorrow, your family loses about $4,000 a month. This keeps that from coming out of their pocket."',
    sources: [LOSS], group: 'call', added: '2026-12-15' },
  { id: 'peakend', topic: 'End on a high', number: 'Peak and end are remembered',
    what: 'In Kahneman\'s 1993 study, people would rather repeat a longer cold-water trial that ended slightly warmer than a shorter one. We remember an experience by its best or worst moment and how it ended, not by how long it took.',
    try: 'Finish the sale on a warm note, not paperwork: "You just made sure the kids are covered no matter what. That\'s a big deal." Then walk through next steps.',
    sources: [PEAKEND], group: 'after', added: '2026-12-15' },
  { id: 'usename', topic: 'Use their name', number: 'Carnegie: the sweetest sound',
    what: 'Dale Carnegie taught that a person\'s own name is the sound they most like to hear. Using it shows respect and that you see them, not a list. Overdo it and it starts to sound like a sales trick, so use it a few times at the moments that count.',
    try: 'Say their name at the moments that matter: "Mike, this is the part most drivers care about most," and again when you ask them to decide.',
    sources: [OWNNAME], group: 'call', added: '2026-12-15' },
  // ---------------- Added 2026-12-18
  { id: 'smallyes', topic: 'Small yes first', number: '22% → 53% said yes',
    what: 'Freedman and Fraser asked homemakers to let a team catalog their household products. Only 22% agreed when asked cold, but 53% agreed if they had first said yes to a short phone survey. One small yes makes the bigger one feel consistent with who they are.',
    try: 'Start with easy yeses before the big one: "Can I ask you a couple of quick questions about your family?" then "Would it make sense to see what that costs?"',
    sources: [FOOTDOOR], group: 'call', added: '2026-12-18' },
  { id: 'realreason', topic: 'Give a real reason', number: 'Big ask: 24% → 42%',
    what: 'In Langer\'s copy machine study, any "because" helped on a small favor. On a big favor, a fake reason ("because I have to make copies") did nothing (24%), but a real reason raised yes to 42%. The bigger the ask, the more the reason has to mean something.',
    try: 'Tie the ask to their own words: "Because you said Sarah couldn\'t cover the mortgage on her own, I\'d start with the $100,000 plan."',
    sources: [BECAUSE], group: 'call', added: '2026-12-18' },
  { id: 'sixmonths', topic: 'Six months of runway', number: '47% struggle within 6 months',
    what: 'The 2026 Insurance Barometer found 47% of households would have trouble paying everyday bills within six months if the main earner died, and only 29% would be secure past two years. Most families have far less runway than they think.',
    try: 'Ask it plainly: "If your check stopped, how many months could the family cover the rent and the truck payment?" Then let them answer.',
    sources: [LIMRA26], group: 'call', added: '2026-12-18' },
  { id: 'howwhat', topic: 'Ask how and what', number: 'Voss: calibrated questions',
    what: 'Chris Voss, the former FBI hostage negotiator, uses open "how" and "what" questions to get the other side solving the problem with you. They keep the client in control and bring out the real concern, where yes-or-no questions invite a quick no.',
    try: 'When they stall, ask: "What would need to be true for this to work for your family?" or "How would your wife want us to handle this?"',
    sources: [CALIBRATED, CALIBRATED2], group: 'call', added: '2026-12-18' },
  // ---------------- Added 2026-12-20
  { id: 'authority', topic: 'Let others vouch', number: 'Appointments up 20%',
    what: 'In a study Cialdini describes, a real estate office had the person answering the phone mention each agent\'s experience before passing the call on. Appointments rose 20% and signed contracts 15%. Credentials land better when someone else says them, and early.',
    try: 'When a teammate books for you, have them say your real experience: "I\'m putting you with Maria, she\'s been helping drivers\' families get covered for years." Do the same for your teammates, and keep it true.',
    sources: [AUTHORITY], group: 'dial', added: '2026-12-20' },
  { id: 'lossframe', topic: 'Show what they lose', number: 'Losses feel about 2x gains',
    what: 'Since Kahneman and Tversky, studies keep finding that most people need a possible win about twice the size of a possible loss before they take a coin-flip bet. Losing something weighs more than gaining the same thing.',
    try: 'Frame the gap as a loss, not a bonus: "Right now, if something happened, your family loses your paycheck and the house payment goes with it. This keeps that from happening."',
    sources: [LOSSAV], group: 'call', added: '2026-12-20' },
  { id: 'wethenI', topic: 'Say we, then I', number: '"We": 2.1 vs 1.4 a minute',
    what: 'Gong studied 23,363 sales deals. Winning sellers said "we" more early in calls, and when other options came up (2.1 times a minute vs 1.4 for losing sellers). Later, and at price, they switched to "I", so the buyer feels they are dealing with a person, not a company.',
    try: 'Open with "we": "We work with a lot of union drivers." At the price, make it personal: "I\'d start you at this one, and I\'ll be the one you call."',
    sources: [WEI], group: 'call', added: '2026-12-20' },
  { id: 'teachfirst', topic: 'Teach before you sell', number: '90% want to understand first',
    what: 'LIMRA and Bain found 90% of people who need life insurance say they need to understand it better before they buy, but only two thirds ever try to learn. Two thirds of these prospects name cost or other money priorities as the reason they haven\'t bought.',
    try: 'Take two minutes to teach before any price: "Let me show you how this works in plain English, then you can decide if it fits." Then check: "Does that make sense so far?"',
    sources: [LIMRAGAP], group: 'call', added: '2026-12-20' },
  { id: 'theirshoes', topic: 'Think like them', number: 'Perspective-takers won more',
    what: 'In Galinsky\'s 2008 negotiation studies, people told to imagine what the other side was thinking reached the most deals, more than people told to feel for the other side. Feeling for them made them liked, but working out their real need closed the deal.',
    try: 'Before you present, ask yourself what this driver is really weighing (the truck note, the kids, the union plan) and say it first: "I bet you\'re thinking you already have the union policy."',
    sources: [PERSPECTIVE], group: 'call', added: '2026-12-20' },
];

/** The benchmarks as a short block for the coach's prompts. */
export const BENCHMARKS_TEXT = `What the research says top sellers do (use these as the yardstick, gently; they come from studies of phone and video sales calls):
${BENCHMARKS.map(b => `- ${b.topic} (${b.number}): ${b.what} Try: ${b.try}`).join('\n')}`;
