// Made-up presentations for the demo's Coaching > Presentations tab. No real people.
import { PRES_STAGES, type PresRow, type PresTags, type StageScore } from './present';

const H = 3_600_000;
const NOTES: Record<string, string> = { Opening: 'Warm, set a clear agenda', 'No-cost benefits': 'Clear, tied the AD&D to their family', 'Whole life vs term': 'Rushed the 100% vs 1% point',
  'Benefit plans': 'Gave three options but led with price', 'Qualifying information': 'Asked about kids and mortgage', 'Health questions': 'Smooth and quick', 'About Globe Life': 'Good credibility, mentioned the Cowboys' };
const card = (scores: number[]): StageScore[] => PRES_STAGES.map((stage, i) => ({ stage, covered: scores[i] > 0, score: scores[i], note: scores[i] ? NOTES[stage] ?? '' : '' }));
const tag = (t: Partial<PresTags>): PresTags => ({ kind: 'presentation', presOutcome: 'No sale', outcome: 'Presented', objections: [], whyNot: [], closeAsked: true, closeHow: '',
  products: [], wentWell: '', tryNext: '', exchanges: [], facts: [], ...t });

export function demoPresentations(agent: string, now: number): (PresRow & { agentId: string })[] {
  return [
    { id: 'demo-p1', agentId: agent, at: now - 26 * H, phone: '+15555550141', title: 'Presentation: Sam Testwell', doc: undefined,
      note: 'Sam (UPS driver, two kids) joined with his wife. Liked the no-cost AD&D and the cancer plan, worried about the monthly cost. Agreed to decide after payday; follow-up set for Friday 6 PM.',
      tags: tag({ presOutcome: 'Follow-up set', outcome: 'Callback set', objections: ['Money is tight', 'Need to talk to spouse'], closeHow: '"Which of these two options feels right for your family?" They chose to wait until payday.',
        whyNot: ['Price came before the value of the coverage was clear', 'Did not offer a smaller starter plan', 'Spouse had questions about the waiting period that were not answered'],
        products: ['Whole life', 'Cancer', 'AD&D no-cost'], wentWell: 'Brought the spouse in early and used the kids to make it real.', tryNext: 'When price comes up, show the smallest plan that still covers the mortgage before stepping back.',
        v: 2, stages: card([5, 4, 4, 4, 5, 3, 3, 2, 4, 3, 4, 0]), score: 6, minutes: 38, talkShare: 72, planOffered: 'Silver', planChosen: 'None', monthly: 64.5, spouse: true, referralsAsked: false, referrals: 0,
        signals: ['Asked how fast it pays out', 'Wife asked about the kids'], strengths: ['Brought the spouse in early', 'Explained the no-cost benefits clearly'], improve: ['Slow down on whole life vs term', 'Show the Bronze plan before stepping back', 'Ask for referrals even without a sale'],
        exchanges: [{ objection: 'Money is tight', contactSaid: "That's more than I was thinking, things are tight right now.", agentSaid: 'Totally fair. What would you be comfortable with each week?', result: 'unclear' }] }) },
    { id: 'demo-p2', agentId: agent, at: now - 3 * 24 * H, phone: '+15555550142', title: 'Presentation: Pat Example',
      note: 'Pat (USPS carrier) went through the union benefits and took the whole life plus accident plan.',
      tags: tag({ presOutcome: 'Sold', outcome: 'Sold', objections: ['Already has coverage'], closeHow: 'Assumed the sale: "Let\'s get your beneficiary set up."', products: ['Whole life', 'Accident'],
        v: 2, stages: card([5, 5, 4, 4, 5, 4, 4, 5, 4, 5, 4, 5]), score: 9, minutes: 41, talkShare: 61, planOffered: 'Gold', planChosen: 'Gold', monthly: 88, spouse: false, referralsAsked: true, referrals: 4,
        signals: ['Asked about the beneficiary', 'Said "that makes sense"'], strengths: ['Strong whole life vs term comparison', 'Assumed the sale at the end', 'Got 4 referrals'], improve: ['Shorten the letter recap'],
        wentWell: 'Compared the job coverage to what stays with them if they leave USPS.', tryNext: 'Ask for referrals right after the application, while they are excited.',
        exchanges: [{ objection: 'Already has coverage', contactSaid: 'I already have life insurance through work.', agentSaid: 'Great, does it go with you if you retire or change jobs?', result: 'saved' }] }) },
    { id: 'demo-p3', agentId: agent, at: now - 5 * 24 * H, phone: '+15555550143', title: 'Presentation: Lee Sample',
      note: 'Lee (rail conductor) was distracted and short on time. Heard the no-cost benefits but cut the presentation short. Said no to coverage.',
      tags: tag({ presOutcome: 'No sale', closeAsked: false, objections: ['Too busy / bad time', 'Not interested'], closeHow: 'Ran out of time before asking.',
        whyNot: ['Presentation started without confirming they had 30 minutes', 'Never asked for the sale', 'No follow-up time was set'], wentWell: 'Kept a calm, friendly tone when Lee got impatient.',
        v: 2, stages: card([2, 3, 3, 3, 4, 0, 0, 2, 0, 0, 0, 0]), score: 3, minutes: 14, talkShare: 85, planOffered: 'None', planChosen: 'None', spouse: false, referralsAsked: false, referrals: 0,
        signals: [], strengths: ['Stayed calm and friendly'], improve: ['Confirm 30 minutes at the start', 'Ask questions instead of talking through', 'Book a follow-up before hanging up'],
        tryNext: 'Confirm the time at the start, and reschedule rather than rush when they are distracted.' }) },
  ];
}
