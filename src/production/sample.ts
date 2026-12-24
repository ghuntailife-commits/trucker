// Made-up deals for the private Production preview (T-030). Every name, application number, amount and note here is
// fictional. Dates are relative to "today" so the preview always looks current. No real source is read.
import type { Deal, SourceCheck } from './deals';
import { prodMonth } from '../rules/prodMonth';

const DAY = 86_400_000, H = 3_600_000;

export function sampleSources(today: number): SourceCheck[] {
  return [
    { source: 'dispatch', checkedAt: today + 9 * H, state: 'ok' },
    { source: 'aws', checkedAt: today + 8 * H + 12 * 60_000, state: 'ok' },
    { source: 'icm', checkedAt: today - 1 * DAY + 14 * H, state: 'ok' },
    // MODS last check hit a sign-in screen: keep the last verified stage and open items visible, say so plainly.
    { source: 'mods', checkedAt: today - 2 * DAY + 8 * H, state: 'login' },
  ];
}

/** `me` = the agent whose preview this is. One deal belongs to someone else to prove it is left out. */
export function sampleDeals(today: number, me: string, tz = 'America/New_York'): Deal[] {
  const period = (t: number) => { const m = prodMonth(t, tz); return `${m.label} ${m.y} production`; };
  const d = (n: number, h = 10) => today + n * DAY + h * H;
  const seenAws = today + 8 * H + 12 * 60_000, seenIcm = today - DAY + 14 * H, seenMods = today - 2 * DAY + 8 * H;
  return [
    {
      id: 'pv-quint', agentId: me, insured: 'Marla Quint', contactId: 'pv-c1', appNumber: 'PV-40112', plan: 'Whole life 20 pay', alp: 1_464, alpType: 'Standard',
      evidence: [{ stage: 'written', at: d(-6), seenAt: d(-6), source: 'dispatch' }, { stage: 'submitted', at: d(-5), seenAt: seenAws, source: 'aws' }],
      actions: [{ id: 'pv-quint-n1', kind: 'questionnaire', source: 'aws', openedAt: d(-2, 15), dueAt: d(1, 17), seenAt: seenAws,
        summary: 'Underwriting asks for Diabetic and High blood pressure questionnaires', next: 'Review questionnaire' }],
      requests: [
        { id: 'pv-quint-r1', noteId: 'pv-quint-n1', agentId: me, appNumber: 'PV-40112', insured: 'Marla Quint', forms: ['Diabetic', 'Blood pressure'], wording: 'explicit', origin: 'carrier', at: d(-2, 15) },
        { id: 'pv-quint-r2', noteId: 'spotter', agentId: me, appNumber: 'PV-40112', insured: 'Marla Quint', forms: ['Habits addendum'], wording: 'explicit', origin: 'spotter', at: d(-1, 9) },
      ],
      credits: [],
    },
    {
      id: 'pv-petty', agentId: me, insured: 'Rosalind Petty', contactId: 'pv-c2', appNumber: 'PV-39877', plan: 'Whole life', alp: 1_200, alpType: 'Standard',
      evidence: [
        { stage: 'written', at: d(-38), seenAt: d(-38), source: 'dispatch' }, { stage: 'submitted', at: d(-37), seenAt: d(-36), source: 'aws' },
        { stage: 'awsCleared', at: d(-36), seenAt: d(-35), source: 'aws' }, { stage: 'sgaApproved', at: d(-35), seenAt: d(-35), source: 'aws' },
        { stage: 'icmUploaded', at: d(-35), seenAt: d(-33), source: 'icm' }, { stage: 'posted', at: d(-33), seenAt: d(-33), source: 'icm' },
      ],
      actions: [{ id: 'pv-petty-m1', kind: 'mod', source: 'mods', openedAt: d(-3, 11), dueAt: d(0, 17), seenAt: seenMods,
        summary: 'Banking MOD: first draft returned, new account details needed', next: 'Call client, get new bank details, answer the MOD' }],
      requests: [], credits: [{ period: period(d(-33)), gross: 1_200, net: 1_200, seenAt: d(-33) }],
    },
    {
      id: 'pv-grane', agentId: me, insured: 'Tobias Grane', contactId: 'pv-c3', appNumber: 'PV-39410', plan: 'Final expense', alp: 876, alpType: 'Standard',
      evidence: [
        { stage: 'written', at: d(-52), seenAt: d(-52), source: 'dispatch' }, { stage: 'submitted', at: d(-51), seenAt: d(-50), source: 'aws' },
        { stage: 'awsCleared', at: d(-50), seenAt: d(-49), source: 'aws' }, { stage: 'sgaApproved', at: d(-49), seenAt: d(-49), source: 'aws' },
        { stage: 'icmUploaded', at: d(-48), seenAt: d(-47), source: 'icm' }, { stage: 'posted', at: d(-46), seenAt: d(-46), source: 'icm' },
      ],
      actions: [{ id: 'pv-grane-c1', kind: 'conservation', source: 'mods', openedAt: d(-4, 9), dueAt: d(-1, 17), seenAt: seenMods,
        summary: 'Conservation notice: payment missed, policy at risk', next: 'Reach client and set up the missed payment' }],
      requests: [], credits: [{ period: period(d(-46)), gross: 876, net: 876, seenAt: d(-46) }],
    },
    {
      id: 'pv-haskins', agentId: me, insured: 'Dewey Haskins', contactId: 'pv-c4', appNumber: 'PV-40188', plan: 'Whole life', alp: 2_040, alpType: 'Standard',
      evidence: [{ stage: 'written', at: d(-4), seenAt: d(-4), source: 'dispatch' }, { stage: 'submitted', at: d(-3), seenAt: seenAws, source: 'aws' }],
      actions: [
        { id: 'pv-haskins-n1', kind: 'salesNote', source: 'aws', openedAt: d(-1, 13), dueAt: d(2, 17), seenAt: seenAws,
          summary: 'Underwriter has a question about current medications', next: 'Read the note, then answer the underwriter' },
        { id: 'pv-haskins-u1', kind: 'uwFollowUp', source: 'dispatch', openedAt: d(-1, 13), dueAt: d(2, 17), seenAt: d(-1, 13),
          summary: 'Reply to the underwriter about medications', next: 'Draft underwriter email' },
      ],
      requests: [{ id: 'pv-haskins-r1', noteId: 'pv-haskins-n1', agentId: me, appNumber: 'PV-40188', insured: 'Dewey Haskins', forms: ['medications'], wording: 'unclear', origin: 'carrier', at: d(-1, 13) }],
      credits: [],
    },
    {
      id: 'pv-oakes', agentId: me, insured: 'Priya Oakes', contactId: 'pv-c5', appNumber: 'PV-40055', plan: 'Whole life 10 pay', alp: 1_788, alpType: 'Standard',
      evidence: [{ stage: 'written', at: d(-9), seenAt: d(-9), source: 'dispatch' }, { stage: 'submitted', at: d(-8), seenAt: seenAws, source: 'aws' }],
      actions: [
        { id: 'pv-oakes-n1', kind: 'questionnaire', source: 'aws', openedAt: d(-6, 10), dueAt: d(-2, 17), seenAt: d(-2, 9), clearedAt: d(-2, 9),
          summary: 'Underwriting asked for a Drug questionnaire', next: 'Cleared in AWS' },
        { id: 'pv-oakes-n2', kind: 'questionnaire', source: 'aws', openedAt: d(-3, 16), dueAt: d(3, 17), seenAt: seenAws,
          summary: 'Underwriting asks for Respiratory and Drug questionnaires', next: 'Review questionnaire' },
      ],
      requests: [
        { id: 'pv-oakes-r1', noteId: 'pv-oakes-n1', agentId: me, appNumber: 'PV-40055', insured: 'Priya Oakes', forms: ['Drug'], wording: 'explicit', origin: 'carrier', at: d(-6, 10) },
        { id: 'pv-oakes-r2', noteId: 'pv-oakes-n2', agentId: me, appNumber: 'PV-40055', insured: 'Priya Oakes', forms: ['Respiratory'], wording: 'explicit', origin: 'carrier', at: d(-3, 16) },
        { id: 'pv-oakes-r3', noteId: 'pv-oakes-n2', agentId: me, appNumber: 'PV-40055', insured: 'Priya Oakes', forms: ['Drug'], wording: 'explicit', origin: 'carrier', at: d(-3, 16) },
      ],
      credits: [],
    },
    {
      id: 'pv-calder', agentId: me, insured: 'Inez Calder', contactId: 'pv-c6', appNumber: 'PV-39952', plan: 'Whole life', alp: 960, alpType: 'Trial',
      evidence: [
        { stage: 'written', at: d(-14), seenAt: d(-14), source: 'dispatch' }, { stage: 'submitted', at: d(-13), seenAt: d(-12), source: 'aws' },
        { stage: 'awsCleared', at: d(-10), seenAt: d(-9), source: 'aws' }, { stage: 'sgaApproved', at: d(-8), seenAt: seenAws, source: 'aws' },
      ],
      actions: [], requests: [], credits: [],
    },
    {
      id: 'pv-moss', agentId: me, insured: 'Calvin Moss', contactId: 'pv-c7', appNumber: 'PV-40131', plan: 'Final expense', alp: 720, alpType: 'Standard',
      evidence: [{ stage: 'written', at: d(-5), seenAt: d(-5), source: 'dispatch' }, { stage: 'submitted', at: d(-4), seenAt: seenAws, source: 'aws' }],
      actions: [{ id: 'pv-moss-n1', kind: 'questionnaire', source: 'aws', openedAt: d(-1, 10), dueAt: d(4, 17), seenAt: seenAws,
        summary: 'Questionnaire request, but the note names a different insured', next: 'Check who the note is about' }],
      requests: [{ id: 'pv-moss-r1', noteId: 'pv-moss-n1', agentId: me, appNumber: 'PV-40131', insured: 'Carla Moss', forms: ['Heart'], wording: 'explicit', origin: 'carrier', at: d(-1, 10) }],
      credits: [],
    },
    {
      id: 'pv-tolliver', agentId: me, insured: 'Wes Tolliver', contactId: 'pv-c8', appNumber: 'PV-40160', plan: 'Whole life', alp: 1_320, alpType: 'Standard',
      evidence: [{ stage: 'written', at: d(-7), seenAt: d(-7), source: 'dispatch' }, { stage: 'submitted', at: d(-6), seenAt: seenAws, source: 'aws' }],
      actions: [{ id: 'pv-tolliver-n1', kind: 'questionnaire', source: 'aws', openedAt: d(-2, 11), dueAt: d(5, 17), seenAt: seenAws,
        summary: 'Underwriting asks for an Aviation questionnaire', next: 'Get the form from ARC' }],
      requests: [{ id: 'pv-tolliver-r1', noteId: 'pv-tolliver-n1', agentId: me, appNumber: 'PV-40160', insured: 'Wes Tolliver', forms: ['Aviation'], wording: 'explicit', origin: 'carrier', at: d(-2, 11) }],
      credits: [],
    },
    {
      id: 'pv-hale', agentId: me, insured: 'Juniper Hale', contactId: 'pv-c9', appNumber: 'PV-39990', plan: 'Whole life', alp: 1_560, alpType: 'Standard',
      evidence: [
        { stage: 'written', at: d(-11), seenAt: d(-11), source: 'dispatch' }, { stage: 'submitted', at: d(-10), seenAt: d(-9), source: 'aws' },
        { stage: 'awsCleared', at: d(-7), seenAt: d(-6), source: 'aws' },
      ],
      actions: [{ id: 'pv-hale-e1', kind: 'eapp', source: 'aws', openedAt: d(-2, 14), dueAt: d(6, 17), seenAt: seenAws,
        summary: 'eApp amendment needs the client\u2019s signature', next: 'Send the amendment for signature' }],
      requests: [], credits: [],
    },
    {
      id: 'pv-bramble', agentId: me, insured: 'Hollis Bramble', contactId: 'pv-c10', appNumber: 'PV-39702', plan: 'Whole life', alp: 1_104, alpType: 'Standard',
      evidence: [
        { stage: 'written', at: d(-30), seenAt: d(-30), source: 'dispatch' }, { stage: 'submitted', at: d(-29), seenAt: d(-28), source: 'aws' },
        { stage: 'awsCleared', at: d(-27), seenAt: d(-26), source: 'aws' }, { stage: 'sgaApproved', at: d(-26), seenAt: d(-26), source: 'aws' },
        { stage: 'icmUploaded', at: d(-26), seenAt: d(-24), source: 'icm' }, { stage: 'posted', at: d(-24), seenAt: seenIcm, source: 'icm' },
      ],
      actions: [], requests: [], credits: [{ period: period(d(-24)), gross: 1_104, net: 1_104, seenAt: d(-24) }],
    },
    {
      id: 'pv-written', agentId: me, insured: 'Odessa Finch', contactId: 'pv-c11', appNumber: 'PV-40201', plan: 'Whole life', alp: 1_008, alpType: 'Standard',
      evidence: [{ stage: 'written', at: d(-1), seenAt: d(-1), source: 'dispatch' }],
      actions: [], requests: [], credits: [],
    },
    // Someone else's deal: must never show up in this agent's preview.
    {
      id: 'pv-other', agentId: 'another-agent', insured: 'Not Yours', contactId: 'pv-x', appNumber: 'PV-49999', plan: 'Whole life', alp: 999, alpType: 'Standard',
      evidence: [{ stage: 'written', at: d(-2), seenAt: d(-2), source: 'dispatch' }],
      actions: [{ id: 'pv-other-n1', kind: 'salesNote', source: 'aws', openedAt: d(-1), dueAt: d(0), seenAt: d(0), summary: 'Other agent', next: 'n/a' }],
      requests: [], credits: [],
    },
  ];
}
