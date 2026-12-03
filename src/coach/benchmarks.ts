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
}

const GONG_TALK = { name: 'Gong: talk-to-listen ratio (326,000 calls)', url: 'https://www.gong.io/blog/talk-to-listen-conversion-ratio' };
const GONG_TIPS = { name: 'Gong: sales call tips (about 2 million calls)', url: 'https://www.gong.io/blog/sales-call-tips' };
const GONG_ELEM = { name: 'Gong Labs: effective sales conversations (1 million+ calls)', url: 'https://www.gong.io/resources/labs/elements-of-effective-sales-conversations/' };
const GONG_RAPPORT = { name: 'Gong: rapport and speaking speed (20,858 calls)', url: 'https://www.gong.io/blog/this-is-the-worst-way-to-build-rapport-according-to-new-data' };
const GONG_25K = { name: 'Gong: 25,537 sales calls', url: 'https://www.gong.io/blog/taking-the-guesswork-out-of-sales-call-effectiveness' };
const SALESLION = { name: 'Sales Insights Lab, via SalesLion: top performers speak slower', url: 'https://saleslion.io/sales-statistics/71-words-per-minute-the-surprising-speech-speed-of-top-performers-who-speak-6-slower-than-their-peers' };
const UMICH = { name: 'University of Michigan: how we talk sways listeners (1,380 calls)', url: 'https://news.umich.edu/persuasive-speech-the-way-we-um-talk-sways-our-listeners' };
const WHARTON = { name: 'Wharton: the power of speaking slower', url: 'https://knowledge.wharton.upenn.edu/article/how-speaking-slower-influences-consumer-behavior/' };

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
    try: 'Offer a late-afternoon or early-evening slot, and call it "about 30 minutes".', sources: [GONG_TIPS] },
];

/** The benchmarks as a short block for the coach's prompts. */
export const BENCHMARKS_TEXT = `What the research says top sellers do (use these as the yardstick, gently; they come from studies of phone and video sales calls):
${BENCHMARKS.map(b => `- ${b.topic} (${b.number}): ${b.what} Try: ${b.try}`).join('\n')}`;
