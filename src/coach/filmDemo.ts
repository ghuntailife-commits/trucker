// Made-up game film for the demo's first presentation (Sam Testwell). No real people.
import type { Film } from './film';
import type { Pace } from './pace';

export function demoFilm(id: string): Film | null {
  if (id !== 'demo-p1') return null;
  return { v: 1, madeAt: Date.now(), seconds: 38 * 60, rec: null, moments: [
    { at: 40, stage: 'Opening', kind: 'strong', title: 'You set the agenda and asked them to take notes', who: 'Agent', quote: 'Grab a pen and paper for me, there are a couple of numbers you will want to write down, and it should take about thirty minutes.', tip: 'Clear and warm. Setting the time up front kept them with you the whole way.' },
    { at: 5 * 60 + 10, stage: 'No-cost benefits', kind: 'strong', title: 'You tied the free AD&D to their kids', who: 'Agent', quote: 'So if something happens on the road, this is already there for the girls, and it costs you nothing.', tip: 'Making it about the kids made the no-cost benefit real. Keep doing this.' },
    { at: 14 * 60 + 2, stage: 'Whole life vs term', kind: 'look', title: 'You rushed the 1% point', who: 'Agent', quote: 'So term only pays out about one percent of the time, whole life pays a hundred percent, so anyway let us look at the plans.', tip: 'This is the most important idea in the deck. Let it land before moving on.', better: 'Term only pays about 1% of the time. Did you know that? (pause)' },
    { at: 21 * 60 + 30, stage: 'Benefit plans', kind: 'objection', title: '"That\'s more than I was thinking"', who: 'Client', quote: 'That is more than I was thinking, things are tight right now with Christmas coming.', tip: 'You went straight to a smaller plan. Ask what number they had in mind first, so they pick it.', better: 'Totally fair. What number were you hoping to see?' },
    { at: 24 * 60, stage: 'Benefit plans', kind: 'objection', title: 'Wife wanted to talk it over', who: 'Client', quote: 'I think we need to talk about it together before we decide anything.', tip: 'She was on the call. Ask her what question would help her decide tonight.', better: 'Of course. What would you two want to know to feel good about it?' },
    { at: 31 * 60 + 15, stage: 'Health questions', kind: 'strong', title: 'Smooth health questions', who: 'Agent', quote: 'Just a few quick yes or no questions, the same ones everyone gets.', tip: 'Quick and comfortable. They answered everything without hesitating.' },
    { at: 35 * 60 + 40, stage: 'DocuSign', kind: 'close', title: 'You asked for the decision', who: 'Agent', quote: 'Which of these two options feels right for your family?', tip: 'Good choice-between-two close. They chose to wait, so you booked Friday 6 PM before hanging up.' },
  ] };
}

/** Made-up talking speed for the demo presentations (George, 2026-12-03). */
type DemoPace = Pace & { stages?: { stage: string; wpm: number; minutes: number }[] };
const dp = (agentWpm: number, clientWpm: number, questions: number, longestRun: number, stages: [string, number, number][], mins = 38): DemoPace => ({
  v: 1, agentWpm, clientWpm, overallWpm: Math.round(agentWpm * 0.82), agentMinutes: Math.round(mins * 0.6), questions, clientQuestions: Math.round(questions / 2),
  longestRun, longestRunSec: Math.round(longestRun / (agentWpm / 60)), speaker: 'You',
  segs: Array.from({ length: Math.round(mins / 3) }, (_, i) => ({ from: i * 180, to: i * 180 + 180, wpm: agentWpm + ((i * 37) % 30) - 15, who: i % 4 === 2 ? 'client' as const : 'agent' as const })),
  stages: stages.map(([stage, wpm, minutes]) => ({ stage, wpm, minutes })),
});
export const DEMO_PACE: Record<string, DemoPace> = {
  'demo-p1': dp(176, 148, 12, 640, [['Opening', 158, 3], ['No-cost benefits', 168, 6], ['Whole life vs term', 192, 4], ['Benefit plans', 181, 7], ['Health questions', 162, 3]]),
  'demo-p2': dp(154, 141, 16, 410, [['Opening', 148, 3], ['No-cost benefits', 151, 5], ['Whole life vs term', 149, 5], ['Benefit plans', 160, 8], ['DocuSign', 155, 4]], 41),
  'demo-p3': dp(188, 152, 5, 980, [['Opening', 175, 3], ['No-cost benefits', 194, 6]], 14),
};
