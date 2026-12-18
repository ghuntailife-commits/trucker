// The objection library for presentations (George, 2026-12-12: "really solid rebuttals to the most common objections
// from experts and different sources, not just the knowledge built from Dispatch agent calls"). Each objection has why
// it really comes up, what to listen for, and several responses to say, each built on a named method. The responses
// are written for AIL presentations in our own words, applying each expert's published method; they are not quotes.
// Used by Spotter (as sources), the Objections button during a presentation, and Coaching. Team answers that closed
// are added on top from presentation transcripts (src/coach/teamRebuttals.ts).

export interface Method { name: string; who: string; from: string }
export const METHODS: Record<string, Method> = {
  label: { name: 'Labeling', who: 'Chris Voss', from: 'Never Split the Difference (2016)' },
  mirror: { name: 'Mirroring', who: 'Chris Voss', from: 'Never Split the Difference (2016)' },
  calibrated: { name: 'Calibrated "how/what" question', who: 'Chris Voss', from: 'Never Split the Difference (2016)' },
  noq: { name: 'No-oriented question', who: 'Chris Voss', from: 'Never Split the Difference (2016)' },
  ledge: { name: 'Ledge: acknowledge, disrupt, ask', who: 'Jeb Blount', from: 'Objections (2018)' },
  feelfelt: { name: 'Feel, felt, found', who: 'Classic sales method (taught by Zig Ziglar and others)', from: 'Secrets of Closing the Sale (1984)' },
  isolate: { name: 'Isolate the real objection', who: 'Classic sales method', from: 'Secrets of Closing the Sale (Ziglar); Sandler Selling System' },
  reverse: { name: 'Reversing (answer with a question)', who: 'David Sandler', from: 'You Can’t Teach a Kid to Ride a Bike at a Seminar (1995)' },
  nepq: { name: 'Clarifying + consequence question', who: 'Jeremy Miner', from: 'NEPQ (Neuro-Emotional Persuasion Questioning)' },
  future: { name: 'Future pacing', who: 'Classic persuasion method', from: 'Common in NLP-based sales training' },
  takeaway: { name: 'Take-away', who: 'Classic closing method', from: 'Ziglar, Secrets of Closing the Sale' },
  option: { name: 'Option (either/or) close', who: 'Classic closing method', from: 'Ziglar, Secrets of Closing the Sale' },
  assume: { name: 'Assumptive next step', who: 'Classic closing method', from: 'Ziglar, Secrets of Closing the Sale' },
  social: { name: 'Social proof', who: 'Robert Cialdini', from: 'Influence (1984)' },
  commit: { name: 'Commitment and consistency', who: 'Robert Cialdini', from: 'Influence (1984)' },
  reciprocity: { name: 'Reciprocity', who: 'Robert Cialdini', from: 'Influence (1984)' },
  loss: { name: 'Loss framing', who: 'Kahneman and Tversky', from: 'Prospect theory (1979)' },
  story: { name: 'Third-party story', who: 'Classic sales method', from: 'Used across life insurance training' },
  scale: { name: '1-to-10 scale question', who: 'Classic sales method', from: 'Sandler and others' },
  downsell: { name: 'Fit the budget (smaller plan)', who: 'Life insurance field method', from: 'Common in final expense and union benefits sales' },
  pain: { name: 'Pain question', who: 'David Sandler', from: 'Sandler Selling System' },
};

export interface Response { say: string; method: keyof typeof METHODS; note?: string }
export interface Objection {
  id: string; label: string;
  /** what the client actually says (for search and the buttons) */
  sounds: string[];
  /** the labels presentation transcripts are tagged with (src/quo/coach.ts OBJECTIONS) */
  tags: string[];
  why: string; listen: string; responses: Response[]; avoid: string;
}

export const OBJECTIONS_LIBRARY: Objection[] = [
  {
    id: 'spouse', label: 'I need to talk to my spouse', tags: ['Need to talk to spouse'],
    sounds: ['I need to talk to my wife', 'I have to run it by my husband', 'my wife handles the money', 'let me ask my spouse'],
    why: 'Usually one of three things: the spouse really does share money decisions, the client is unsure and the spouse is a safe exit, or the price felt high and they won’t say it.',
    listen: 'Whether they liked the plan. If they did, it’s logistics. If they’re vague, it’s doubt: find it first.',
    responses: [
      { method: 'label', say: 'It sounds like you two make these decisions together, and you don’t want her to feel left out of this. That’s a good thing. Is she around right now? I’d be glad to walk her through it, it takes ten minutes.' },
      { method: 'isolate', say: 'Totally fair. Let me ask you this: if she were sitting right here and said "looks good to me", is this something you’d want to get started today? ... Then what do you think her biggest question would be? Let’s make sure you have that answer.' },
      { method: 'calibrated', say: 'What do you think she’ll want to know first: what it costs, or what it pays her if something happens to you?' },
      { method: 'assume', say: 'Let’s do this: we’ll set it up so the coverage is in place, and you two look it over tonight. If she has any concern, you call me and we change it. When’s a good time tomorrow for a two-minute call with both of you?' },
    ],
    avoid: 'Don’t argue that they don’t need permission. Don’t leave without a set time to talk to both of them.',
  },
  {
    id: 'think', label: 'I need to think about it', tags: ['Not interested'],
    sounds: ['let me think about it', 'I want to sleep on it', 'I’ll get back to you', 'give me some time'],
    why: 'Almost never about time. It means a question is unanswered or a worry wasn’t said out loud (price, trust, need).',
    listen: 'Silence or hesitation right before it. Ask what part they want to think about.',
    responses: [
      { method: 'ledge', say: 'I appreciate that, it’s a real decision. Usually when someone wants to think about it, there’s one part that doesn’t sit right yet. What part is it for you: the coverage, the price, or something else?' },
      { method: 'scale', say: 'Fair. On a scale of 1 to 10, where 10 is "let’s do it", where are you right now? ... What would get you to a 10?' },
      { method: 'noq', say: 'Would it be a bad idea to take two minutes right now and go over whatever you’d be thinking about, while I’m here to answer it?' },
      { method: 'loss', say: 'Of course. Just so you know what thinking it over costs: your rate is based on today’s age and health, and the coverage starts only once it’s in place. What would you want your family to have if something happened while you’re thinking it over?' },
    ],
    avoid: 'Don’t say "okay, I’ll call you next week" with no time set. Don’t repeat the whole pitch.',
  },
  {
    id: 'price', label: 'It’s too expensive', tags: ['Price too high', 'Money is tight'],
    sounds: ['that’s too much', 'I can’t afford that', 'that’s more than I figured', 'money is tight right now'],
    why: 'Either the value isn’t clear yet, or the number is truly above the budget. Find out which before changing anything.',
    listen: 'Whether they still want the coverage. "I want it but it’s a lot" is a budget problem; "I don’t see why" is a value problem.',
    responses: [
      { method: 'calibrated', say: 'I hear you. What number did you have in mind for protecting your family each month?' },
      { method: 'downsell', say: 'Let’s make it fit. We can keep the most important part, the permanent coverage, and trim the rest. Would around $X a month work better for you?', note: 'Keep the whole life piece; cut face amount before cutting the permanent benefit.' },
      { method: 'reverse', say: 'Too expensive compared to what? ... If something happened to you next month, what would your family pay for the funeral and the bills without this?' },
      { method: 'story', say: 'I had a member last month say the same thing. We set her up at a smaller amount she was comfortable with. Two months later she called to add her husband. Starting small is better than starting never.' },
    ],
    avoid: 'Don’t drop the price right away; it tells them the first number wasn’t real. Don’t apologize for the price.',
  },
  {
    id: 'work', label: 'I already have coverage through work', tags: ['Already has coverage'],
    sounds: ['I have insurance through my job', 'my work covers me', 'I already have life insurance', 'I have a policy already'],
    why: 'Most people don’t know what their work policy pays, that it usually ends when the job ends, or that it doesn’t build cash value.',
    listen: 'How sure they are of the amount. If they don’t know it, ask.',
    responses: [
      { method: 'pain', say: 'That’s great, a lot of members do. Do you know how much it pays, and what happens to it if you retire, get laid off or change jobs?' },
      { method: 'label', say: 'It sounds like you want to make sure you’re not paying twice for the same thing. That makes sense. This is the part that’s yours: it stays with you no matter where you work, and it doesn’t go up as you get older.' },
      { method: 'feelfelt', say: 'I understand how you feel. A lot of our members felt the same way, until they found out their work coverage was only one or two years’ pay and ended when they retired. That’s why most keep both.' },
      { method: 'calibrated', say: 'How long do you plan to stay at this job? ... And after that, what covers your family?' },
    ],
    avoid: 'Don’t tell them to cancel their work policy. Position this as the coverage they own and keep.',
  },
  {
    id: 'union', label: 'My union already covers me', tags: ['Union already covers me'],
    sounds: ['the union gives me insurance', 'I get a death benefit from the union', 'I’m covered through the local'],
    why: 'Union death benefits are often small and tied to membership. Members also may not know the no-cost benefits we activate are separate.',
    listen: 'Whether they know the amount, and whether they plan to stay in the union until they pass.',
    responses: [
      { method: 'calibrated', say: 'Good, that’s one of the reasons we’re here: to make sure your union benefits are active. Do you know what the union’s death benefit pays, and if it continues after you retire?' },
      { method: 'reciprocity', say: 'Either way, let’s get your no-cost benefits set up first, they’re yours whether you do anything else or not. Then I’ll show you how the permanent benefit sits on top of what the union gives you.' },
      { method: 'social', say: 'Most members in your local who have the union benefit still add a permanent policy, because the union benefit covers the funeral at best, not the bills after.' },
    ],
    avoid: 'Don’t criticize the union or its benefits.',
  },
  {
    id: 'shop', label: 'I want to shop around', tags: ['Wants to shop around'],
    sounds: ['I want to compare prices', 'let me look at other quotes', 'I’ll check online'],
    why: 'They want to feel sure they’re not overpaying, or they want a polite exit.',
    listen: 'What they’d compare: price, company, or type of coverage.',
    responses: [
      { method: 'calibrated', say: 'That’s smart. What would you be looking for when you compare, so I can show you how this stacks up right now?' },
      { method: 'label', say: 'It sounds like you want to make sure you’re getting a fair deal. Here’s what most online quotes don’t include: the no-cost benefits, the union pricing, and a rate that never goes up.' },
      { method: 'takeaway', say: 'You’re welcome to. Just know this union pricing is only available through the union program, so it may not show up on any site.' },
    ],
    avoid: 'Don’t badmouth other companies. Make specific, true comparisons only.',
  },
  {
    id: 'later', label: 'Call me back later / Not right now', tags: ['Too busy / bad time'],
    sounds: ['now’s not a good time', 'call me next month', 'after the holidays', 'when I get my tax refund'],
    why: 'Timing is real sometimes, but "later" often never comes: in LIMRA’s research, about 23% of people without coverage say they just haven’t gotten around to it.',
    listen: 'Whether there’s a real date (a paycheck, a job start) or just a delay.',
    responses: [
      { method: 'calibrated', say: 'What would be different next month that makes it a better time?' },
      { method: 'assume', say: 'No problem. Let’s get the application in today so your health questions lock in, and we set the first draft for the date that works for you. Which date is better, the 1st or the 15th?' },
      { method: 'option', say: 'Would it be better to start with the smaller plan today and add to it after the holidays, or wait and do the full plan then?' },
    ],
    avoid: 'Don’t accept "later" without a date and time on the calendar.',
  },
  {
    id: 'young', label: 'I’m young and healthy, I don’t need it', tags: ['Not interested'],
    sounds: ['I’m young', 'I’m healthy', 'I don’t need it yet', 'I’ll get it when I’m older'],
    why: 'They see insurance as for old or sick people. Young and healthy is exactly when it’s cheapest and easiest to get.',
    listen: 'Family: kids, a partner, a mortgage.',
    responses: [
      { method: 'loss', say: 'That’s the best time to get it. Your health is what qualifies you. If that changes, you could pay more or not qualify at all. Right now you lock in today’s rate for life.' },
      { method: 'pain', say: 'If something happened tomorrow, who would be stuck with the bills and the funeral?' },
      { method: 'future', say: 'Picture yourself at 55. Would you rather be paying today’s rate, or the rate for a 55-year-old with whatever health you have then?' },
    ],
    avoid: 'Don’t use scare tactics or graphic examples.',
  },
  {
    id: 'savings', label: 'I’d rather save or invest the money', tags: ['Not interested'],
    sounds: ['I’ll just put it in savings', 'I invest instead', 'I have money saved'],
    why: 'A fair point for some people. Savings take years to build; a policy is there on day one.',
    listen: 'How much they actually have saved, and for what.',
    responses: [
      { method: 'calibrated', say: 'That’s a good habit. How long would it take to save what this would pay your family on day one?' },
      { method: 'label', say: 'It sounds like you want your money working for you, not just going out the door. That’s why the permanent plan builds cash value you can use later.' },
      { method: 'feelfelt', say: 'A lot of members felt the same way and found the best answer was both: a small permanent plan so the savings stay savings and don’t get spent on a funeral.' },
    ],
    avoid: 'Don’t call life insurance an investment or promise returns.',
  },
  {
    id: 'trust', label: 'Is this a scam? / I don’t trust it', tags: ['Suspicious / is this a scam'],
    sounds: ['how do I know this is real', 'is this legit', 'I don’t give my bank info out', 'I’ve been burned before'],
    why: 'They’ve seen scams. Trust has to be earned with facts they can check.',
    listen: 'What specifically worries them: the company, giving bank details, or you.',
    responses: [
      { method: 'label', say: 'It sounds like you’ve been burned before, or know someone who has. I’d be careful too. Here’s how you can check us: American Income Life has been around since 1951, and you can look us up and call the company directly.' },
      { method: 'reverse', say: 'That’s a fair question. What would you need to see to feel good about it?' },
      { method: 'social', say: 'We work with unions and associations across the country. Your policy comes in the mail and you have a free-look period to review it and cancel for a full refund.', note: 'Check the free-look period for the client’s state before quoting it.' },
    ],
    avoid: 'Don’t get defensive. Never pressure someone to give bank information.',
  },
  {
    id: 'health', label: 'I won’t qualify because of my health', tags: ['Health concerns', 'Uninsurable (health)'],
    sounds: ['I have diabetes', 'I’ve had a heart attack', 'they won’t take me', 'I take a lot of medications'],
    why: 'They expect a no. Many conditions are still insurable, sometimes as a trial or with a questionnaire.',
    listen: 'The exact condition, when it was diagnosed, and the medications. Ask Spotter about the trial list.',
    responses: [
      { method: 'label', say: 'It sounds like you’ve been turned down before, or expect to be. Let’s find out. A lot of people with that condition still qualify. Tell me when you were diagnosed and what you take for it.' },
      { method: 'calibrated', say: 'What would it mean for your family if we could get you covered anyway?' },
      { method: 'assume', say: 'Let’s put the application in and let underwriting decide. If there’s a questionnaire for it, I’ll fill it out with you right now.' },
    ],
    avoid: 'Never promise approval. Check the trial list and questionnaires in Spotter.',
  },
  {
    id: 'info', label: 'Just send me the information', tags: ['Send me info instead'],
    sounds: ['email it to me', 'send me a brochure', 'can you mail me something'],
    why: 'A polite way to end the conversation. Information alone rarely leads to a decision.',
    listen: 'Whether they’d actually read it, and what they want to check.',
    responses: [
      { method: 'calibrated', say: 'Happy to. So I send the right thing, what would you be looking for when you read it?' },
      { method: 'reciprocity', say: 'I’ll send you a summary of everything we went over, including your no-cost benefits. Let’s also set a quick time to go over any questions, how’s Thursday evening?' },
      { method: 'noq', say: 'Would it be crazy to go over the one or two questions you’d have right now, while we’re both here?' },
    ],
    avoid: 'Don’t send information without a follow-up time set.',
  },
  {
    id: 'kids', label: 'My kids will take care of it', tags: ['Not interested'],
    sounds: ['my kids will handle it', 'my family will cover it', 'they’ll take care of the funeral'],
    why: 'They don’t want to think about it, or don’t know what it costs. Funerals often cost more than people expect.',
    listen: 'Whether the kids have talked about it, and if they could pay without strain.',
    responses: [
      { method: 'calibrated', say: 'That’s good to have family like that. Have they said how they’d pay for it? A funeral alone often runs $8,000 to $12,000.', note: 'Check the current average for the client’s state before quoting a number.' },
      { method: 'label', say: 'It sounds like you don’t want to be a burden on them. This is how you make sure you won’t be.' },
      { method: 'future', say: 'Picture your kids the week after. Would you rather they be figuring out money, or just being together as a family?' },
    ],
    avoid: 'Don’t guilt-trip. Keep it about their wishes for their family.',
  },
  {
    id: 'notneeded', label: 'I don’t need life insurance', tags: ['Not interested'],
    sounds: ['I don’t need it', 'I’m not worried about it', 'not interested', 'I’m not looking for insurance right now'],
    why: 'They haven’t connected it to anyone they care about yet.',
    listen: 'Who depends on them: spouse, kids, grandkids, parents.',
    responses: [
      { method: 'pain', say: 'Fair enough. Let me ask you: if something happened to you, who would it affect most?' },
      { method: 'reverse', say: 'What makes you say that?' },
      { method: 'social', say: 'You’d be surprised: LIMRA’s research finds about 38% of American adults say they need life insurance or more of it. A lot of them just never got around to it.' },
    ],
    avoid: 'Don’t argue. Ask questions until they tell you their reason.',
  },
  {
    id: 'oldage', label: 'I’m too old for this', tags: ['Not interested'],
    sounds: ['at my age', 'I’m too old', 'it’s too late for me'],
    why: 'They assume it’s unaffordable or unavailable at their age.',
    listen: 'Their age and health. Ask Spotter what plans fit their age.',
    responses: [
      { method: 'label', say: 'It sounds like you figured that ship had sailed. It hasn’t. There are plans made for exactly your age.' },
      { method: 'calibrated', say: 'What would you want taken care of when the time comes?' },
      { method: 'loss', say: 'Every year you wait, the rate goes up. Today is the youngest you’ll ever be.' },
    ],
    avoid: 'Check age limits for each plan in Spotter before offering.',
  },
  {
    id: 'bank', label: 'I don’t want to give my bank information', tags: ['Suspicious / is this a scam'],
    sounds: ['I don’t give out my bank info', 'can I pay another way', 'I’ll mail a check'],
    why: 'Safety. They want to know who sees it and when money moves.',
    listen: 'Whether it’s about safety or about timing of the draft.',
    responses: [
      { method: 'label', say: 'It sounds like you’re careful with your information. Good. It goes straight to the insurance company on a secure application, and nothing is drafted until the date you choose.' },
      { method: 'option', say: 'Would you rather set the draft for the 1st or the 15th, right after payday?' },
      { method: 'calibrated', say: 'What would make you comfortable with it?' },
    ],
    avoid: 'Never pressure. Offer the payment options the company allows.',
  },
  {
    id: 'cancel', label: 'Can I cancel if I change my mind?', tags: ['Other'],
    sounds: ['what if I want to cancel', 'am I locked in', 'is there a contract'],
    why: 'A buying signal: they’re picturing owning it and want a safety net.',
    listen: 'This is good news. Answer simply and move to the next step.',
    responses: [
      { method: 'assume', say: 'Yes, you can review the policy when it arrives and cancel during the free-look period for a full refund. So let’s get it started, and you’ll have it in hand to look over.', note: 'Check the free-look period for the client’s state.' },
      { method: 'commit', say: 'Of course. Sounds like you’re pretty sure this is right for you, you just want a safety net. Let’s get you set up.' },
    ],
    avoid: 'Don’t oversell the cancel option; answer and move forward.',
  },
  {
    // George, 2026-12-17: 12 of our 114 presentations that didn't close had a client who thought the whole package was free
    id: 'free', label: 'I thought this was all free', tags: ['Other'],
    sounds: ['I thought it was free', 'you said it was no cost', 'I didn’t know I had to pay', 'why do I have to pay for this'],
    why: 'The no-cost benefits were explained first, and the paid coverage wasn’t made clear early. They feel switched, not sold.',
    listen: 'Whether they’re upset about the surprise or about the price. The surprise goes first.',
    responses: [
      { method: 'label', say: 'It sounds like you felt caught off guard, and that’s fair. The benefits I went over first are yours at no cost no matter what you decide today. What we’re looking at now is the optional coverage that most members add on top. Does that make sense?' },
      { method: 'calibrated', say: 'Setting the no-cost part aside, which of the protection we talked about matters most to you for your family?' },
      { method: 'downsell', say: 'You keep the no-cost benefits either way. If adding coverage fits, we can start small, a few dollars a week, and grow it later. Which feels better, the basic plan or the one with the extra protection?' },
    ],
    avoid: 'Don’t argue that you were clear. Own it, separate the free part from the paid part, and next time say it in the first five minutes.',
  },
  {
    id: 'spot', label: 'I don’t make decisions on the spot', tags: ['Not interested'],
    sounds: ['I never decide on the spot', 'I don’t make snap decisions', 'I need to read it over first', 'I’m not an impulse buyer'],
    why: 'A careful buyer protecting themselves from pressure. Usually one question is still open, and they don’t want to say which.',
    listen: 'Whether they liked the plan. If they did, it’s about feeling safe; if not, find the doubt.',
    responses: [
      { method: 'label', say: 'It sounds like you’re someone who thinks things through, and I respect that. Most careful people I talk to say the same. What part would you want to look over again: the coverage, the price, or the company?' },
      { method: 'assume', say: 'Here’s what I’d suggest: we start the application today so your rate and health answers are locked in, and you have the free-look period to read every page. If anything doesn’t sit right, you cancel and pay nothing. Fair enough?', note: 'Check the free-look period for the client’s state.' },
      { method: 'reverse', say: 'That makes sense. If you were going to read it over tonight, what would you be looking for?' },
    ],
    avoid: 'Don’t push for a yes right now. Lower the risk of saying yes, and never leave without a set time to talk again.',
  },
  {
    id: 'stall-close', label: 'Everything sounds good, but... (silence at the close)', tags: ['Other'],
    sounds: ['hmm', 'I don’t know', 'yeah...'],
    why: 'They need a small, clear next step.',
    listen: 'Their tone. Ask a simple either/or question.',
    responses: [
      { method: 'option', say: 'Would you like the plan we talked about, or the one with a little more coverage?' },
      { method: 'assume', say: 'Great. Let me get your beneficiary set up. Who would you like to receive the benefit?' },
      { method: 'scale', say: 'On a 1 to 10, how good does this feel for your family? ... What would make it a 10?' },
    ],
    avoid: 'Don’t fill the silence with more features.',
  },
];

/** The library as text for a source (Spotter) or a prompt (Coaching). */
export function objectionText(o: Objection): string {
  return [
    `Objection: ${o.label}`,
    `What it sounds like: ${o.sounds.join('; ')}`,
    `Why it really comes up: ${o.why}`,
    `Listen for: ${o.listen}`,
    ...o.responses.map(r => { const m = METHODS[r.method]; return `Response (${m.name}, ${m.who}, ${m.from}): "${r.say}"${r.note ? ` Note: ${r.note}` : ''}`; }),
    `Avoid: ${o.avoid}`,
  ].join('\n');
}

/** The objection an exchange's label or the client's words belong to. */
export function objectionFor(label: string, said = ''): Objection | null {
  const t = `${label} ${said}`.toLowerCase();
  const byWords: [RegExp, string][] = [
    [/spouse|wife|husband|partner/, 'spouse'], [/thought (it|this|the whole|everything)[^.;]{0,30}free|(it|this) was (all )?free|didn.t know[^.;]{0,30}pay|paid part/, 'free'], [/on the spot|snap decision|impulse|read it over/, 'spot'], [/bank|routing|account number|card info/, 'bank'], [/think|sleep on|get back/, 'think'], [/price|afford|expensive|money|tight|budget|cost/, 'price'],
    [/union/, 'union'], [/work|job|already (have|has)|coverage/, 'work'], [/shop|compare|quote/, 'shop'], [/busy|later|bad time|next month|holiday/, 'later'],
    [/scam|trust|legit|suspicious/, 'trust'], [/health|diabet|heart|qualif|medic|uninsurable/, 'health'], [/send|info|email|mail/, 'info'],
    [/kids|children|family will/, 'kids'], [/old|age/, 'oldage'], [/young|healthy/, 'young'], [/save|invest/, 'savings'], [/cancel/, 'cancel'],
  ];
  for (const [re, id] of byWords) if (re.test(t)) return OBJECTIONS_LIBRARY.find(o => o.id === id) ?? null;
  return OBJECTIONS_LIBRARY.find(o => o.tags.includes(label)) ?? null;
}
