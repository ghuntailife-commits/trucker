// Made-up deals for the private Production preview (T-030). Every name, application, policy, MOD, amount, letter and note
// here is fictional. Dates are relative to "today" so the preview always looks current. No real source is read.
import type { Credit, Deal, SourceCheck } from './deals';
import { attachLetter, emptyBoard, receive, sealLetter, type CarrierOutcome, type LetterFields, type ModBoard, type ModRow, type Need, type PolicyLink, type Rt99Figures, type StatusEvidence } from './modWorkflow';
import { addDays, parts, startOfDay, zoned } from '../rules/time';

const ET = 'America/New_York', ACCOUNT = 'pv-account', WRITER = 'PV-W100', CARRIER = 'Sample Life (made up)';
const pad = (n: number) => String(n).padStart(2, '0');

/** Wall-clock times around today. Nothing "already seen" is ever later than now. */
function clock(now: number, tz: string) {
  const today = startOfDay(now, tz);
  const day = (n: number) => parts(addDays(today, n, tz), tz);
  const at = (n: number, h = 10, mi = 0) => { const p = day(n); return zoned(p.y, p.m, p.d, h, mi, tz); };
  const past = (n: number, h = 10, mi = 0) => Math.min(at(n, h, mi), now - 60_000);
  const iso = (n: number) => { const p = day(n); return `${p.y}-${pad(p.m)}-${pad(p.d)}`; };
  return { at, past, iso, today, seenAws: past(0, 8, 12), seenIcm: past(0, 7, 5), seenMods: past(-2, 8) };
}

export function sampleSources(now: number, tz = ET): SourceCheck[] {
  const { past, seenAws, seenIcm, seenMods } = clock(now, tz);
  return [
    { source: 'dispatch', checkedAt: now, state: 'ok' },
    { source: 'icm', checkedAt: seenIcm, state: 'ok', covers: { from: past(-60), to: seenIcm } },
    { source: 'aws', checkedAt: seenAws, state: 'ok' },
    // The last MODS check hit a sign-in screen: keep the last read items visible and say so plainly.
    { source: 'mods', checkedAt: seenMods, state: 'login' },
    { source: 'reports', checkedAt: past(-4, 9), state: 'ok' },
    { source: 'arc', checkedAt: null, state: 'never' },
  ];
}

/** `me` = the agent whose preview this is. One deal belongs to someone else to prove it is left out. */
export function sampleDeals(now: number, me: string, tz = ET): Deal[] {
  const { at, past, today, seenAws, seenIcm, seenMods } = clock(now, tz);
  // The month each made-up ICM row says it is for. A real reader takes it from the report. It is never Dispatch's production month.
  const p = parts(today, tz);
  const icmMonth = (back: number) => { const x = new Date(Date.UTC(p.y, p.m - 1 - back, 15)); return { month: `${x.getUTCFullYear()}-${pad(x.getUTCMonth() + 1)}`, period: new Intl.DateTimeFormat('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' }).format(x) }; };
  const credit = (id: string, back: number, amount: number, postedAt: number, seenAt: number): Credit => ({ id, revision: 1, ...icmMonth(back), gross: amount, net: amount, postedAt, seenAt });
  const deal = (d: Partial<Deal> & Pick<Deal, 'id' | 'insured' | 'appNumber' | 'alp'>): Deal => ({ agentId: me, accountId: ACCOUNT, writerId: WRITER, contactId: `${d.id}-c`, policyNumber: null,
    plan: 'Whole life', alpType: 'Standard', evidence: [], actions: [], requests: [], credits: [], ...d });
  const written = (n: number) => ({ stage: 'written' as const, at: past(n), seenAt: past(n), source: 'dispatch' as const });
  const aws = (stage: 'submitted' | 'awsCleared' | 'sgaApproved', n: number, seenAt = past(n + 1), h = 10) => ({ stage, at: past(n, h), seenAt: Math.max(seenAt, past(n, h)), source: 'aws' as const });
  const icm = (stage: 'icmUploaded' | 'posted', n: number, seenAt = past(n + 1)) => ({ stage, at: past(n), seenAt, source: 'icm' as const });
  const posted = (n: number) => [written(n - 5), aws('submitted', n - 4), aws('awsCleared', n - 3), aws('sgaApproved', n - 2), icm('icmUploaded', n - 1), icm('posted', n)];
  const ask = (dealId: string, n: number, noteId: string, appNumber: string, insured: string, forms: string[], day: number, over: object = {}) =>
    ({ id: `${dealId}-r${n}`, noteId, agentId: me, writerId: WRITER, appNumber, insured, forms, wording: 'explicit' as const, origin: 'carrier' as const, at: past(day, 15), ...over });

  const haskinsNote = { id: 'pv-haskins-n1', kind: 'salesNote' as const, source: 'aws' as const, openedAt: past(-1, 13), dueAt: at(2, 12), seenAt: seenAws,
    summary: 'Underwriter has a question about current medications', next: 'Read the note, then draft a reply' };
  const oakesOld = { id: 'pv-oakes-n1', kind: 'questionnaire' as const, source: 'aws' as const, openedAt: past(-6), dueAt: at(-2, 12), seenAt: past(-3, 9), summary: 'Underwriting asked for a Drug questionnaire', next: 'Cleared in AWS' };
  const vossReversal = credit('pv-icm-552', 0, -1_320, past(-3), past(-2));

  return [
    deal({ id: 'pv-quint', insured: 'Marla Quint', appNumber: 'PV-40112', policyNumber: '0040112', plan: 'Whole life 20 pay', alp: 1_464,
      evidence: [written(-6), aws('submitted', -5)],
      actions: [{ id: 'pv-quint-n1', kind: 'questionnaire', source: 'aws', openedAt: past(-2, 15), dueAt: at(1, 12), seenAt: seenAws,
        summary: 'Underwriting asks for the Diabetic and High blood pressure questionnaires', next: 'Review questionnaire' }],
      requests: [
        ask('pv-quint', 1, 'pv-quint-n1', 'PV-40112', 'Marla Quint', ['Diabetic', 'High blood pressure'], -2),
        ask('pv-quint', 2, 'spotter', 'PV-40112', 'Marla Quint', ['Habits addendum'], -1, { origin: 'spotter' }),
      ] }),
    // Two MODs on one policy (they come from sampleBoard). Clearing one leaves the other open.
    deal({ id: 'pv-petty', insured: 'Rosalind Petty', appNumber: 'PV-39877', policyNumber: '0039877', alp: 1_200, evidence: posted(-33), credits: [credit('pv-icm-501', 1, 1_200, past(-33), past(-32))] }),
    deal({ id: 'pv-grane', insured: 'Tobias Grane', appNumber: 'PV-39410', policyNumber: '0039410', plan: 'Final expense', alp: 876, evidence: posted(-46),
      actions: [{ id: 'pv-grane-c1', kind: 'conservation', source: 'mods', openedAt: past(-4, 9), dueAt: at(-1, 12), seenAt: seenMods,
        summary: 'Conservation notice: payment missed, policy at risk', next: 'Reach the client and set up the missed payment' }],
      credits: [credit('pv-icm-488', 1, 876, past(-46), past(-45))] }),
    // Two readings of one note disagree about the due date, and "joint application" is not the Back / joint form.
    deal({ id: 'pv-haskins', insured: 'Dewey Haskins', appNumber: 'PV-40188', alp: 2_040, evidence: [written(-4), aws('submitted', -3)],
      actions: [haskinsNote, { ...haskinsNote, dueAt: at(3, 12), seenAt: past(-1, 14) }],
      requests: [ask('pv-haskins', 1, 'pv-haskins-n1', 'PV-40188', 'Dewey Haskins', ['joint application'], -1)] }),
    // An old copy of a cleared note shows up again. It stays closed.
    deal({ id: 'pv-oakes', insured: 'Priya Oakes', appNumber: 'PV-40055', policyNumber: '0040055', plan: 'Whole life 10 pay', alp: 1_788, evidence: [written(-9), aws('submitted', -8)],
      actions: [{ ...oakesOld, seenAt: past(-2, 9), clearedAt: past(-2, 9) }, oakesOld,
        { id: 'pv-oakes-n2', kind: 'questionnaire', source: 'aws', openedAt: past(-3, 16), dueAt: at(3, 12), seenAt: seenAws, summary: 'Underwriting asks for the Respiratory and Drug questionnaires', next: 'Review questionnaire' }],
      requests: [
        ask('pv-oakes', 1, 'pv-oakes-n1', 'PV-40055', 'Priya Oakes', ['Drug'], -6),
        ask('pv-oakes', 2, 'pv-oakes-n2', 'PV-40055', 'Priya Oakes', ['Respiratory'], -3),
        ask('pv-oakes', 3, 'pv-oakes-n2', 'PV-40055', 'Priya Oakes', ['Drug'], -3),
      ] }),
    deal({ id: 'pv-calder', insured: 'Inez Calder', appNumber: 'PV-39952', policyNumber: '0039952', alp: 960, alpType: 'Trial',
      evidence: [written(-14), aws('submitted', -13), aws('awsCleared', -10), aws('sgaApproved', -8)] }),
    deal({ id: 'pv-moss', insured: 'Calvin Moss', appNumber: 'PV-40131', policyNumber: '0040131', plan: 'Final expense', alp: 720, evidence: [written(-5), aws('submitted', -4)],
      actions: [{ id: 'pv-moss-n1', kind: 'questionnaire', source: 'aws', openedAt: past(-1), dueAt: at(4, 12), seenAt: seenAws, summary: 'Questionnaire request, but the note names a different insured', next: 'Check who the note is about' }],
      requests: [ask('pv-moss', 1, 'pv-moss-n1', 'PV-40131', 'Carla Moss', ['Heart'], -1)] }),
    deal({ id: 'pv-tolliver', insured: 'Wes Tolliver', appNumber: 'PV-40160', alp: 1_320, evidence: [written(-9), aws('submitted', -8)],
      actions: [
        { id: 'pv-tolliver-n1', kind: 'questionnaire', source: 'aws', openedAt: past(-2, 11), dueAt: at(5, 12), seenAt: seenAws, summary: 'Underwriting asks for an Aviation questionnaire', next: 'Get the form from ARC' },
        { id: 'pv-tolliver-u1', kind: 'uwFollowUp', source: 'aws', openedAt: past(-6, 11), dueAt: null, seenAt: seenAws, summary: 'No answer yet to the job duties reply posted six days ago', next: 'Draft a follow-up for the same note' },
      ],
      requests: [ask('pv-tolliver', 1, 'pv-tolliver-n1', 'PV-40160', 'Wes Tolliver', ['Aviation'], -2)] }),
    // Still pending, so a C.O.D. through ARC is possible (the MOD comes from sampleBoard).
    deal({ id: 'pv-hale', insured: 'Juniper Hale', appNumber: 'PV-39990', policyNumber: '0039990', alp: 1_560, evidence: [written(-11), aws('submitted', -10), aws('awsCleared', -7)],
      actions: [{ id: 'pv-hale-e1', kind: 'eapp', source: 'aws', openedAt: past(-2, 14), dueAt: at(6, 12), seenAt: seenAws, summary: 'The eApp needs one more signature from the client', next: 'Go through the eApp steps' }] }),
    deal({ id: 'pv-bramble', insured: 'Hollis Bramble', appNumber: 'PV-39702', policyNumber: '0039702', alp: 1_104, evidence: posted(-9), credits: [credit('pv-icm-540', 0, 1_104, past(-9), past(-8))] }),
    // Approved after the last ICM read, with a MOD open too. Both show.
    deal({ id: 'pv-ashby', insured: 'Verne Ashby', appNumber: 'PV-40077', policyNumber: '0040077', alp: 1_380,
      evidence: [written(-12), aws('submitted', -11), aws('awsCleared', -6), { stage: 'sgaApproved', at: Math.max(past(0, 7, 40), seenIcm + 1), seenAt: seenAws, source: 'aws' }] }),
    // Credit posted, then reversed. The reversal was read three times and still counts once.
    deal({ id: 'pv-voss', insured: 'Nadia Voss', appNumber: 'PV-39655', policyNumber: '0039655', alp: 1_320, evidence: posted(-36),
      credits: [credit('pv-icm-497', 1, 1_320, past(-36), past(-35)), vossReversal, { ...vossReversal, seenAt: past(-1) }, { ...vossReversal, seenAt: seenIcm }] }),
    deal({ id: 'pv-finch', insured: 'Odessa Finch', appNumber: 'PV-40201', alp: 1_008, evidence: [written(-1)] }),
    deal({ id: 'pv-lorne', insured: 'Edith Lorne', appNumber: 'PV-40210', alp: 840 }),
    // Someone else's deal: must never show up in this agent's preview.
    deal({ id: 'pv-other', agentId: 'another-agent', insured: 'Not Yours', appNumber: 'PV-49999', alp: 999, evidence: [written(-2)],
      actions: [{ id: 'pv-other-n1', kind: 'salesNote', source: 'aws', openedAt: past(-1), dueAt: at(0, 12), seenAt: seenAws, summary: 'Other agent', next: 'n/a' }] }),
  ];
}

// ---------- MODs and their letters ----------

const linkOf = (d: Deal): PolicyLink => ({ fictional: true, accountId: d.accountId!, carrier: CARRIER, agentId: d.agentId, writerId: d.writerId!, clientId: d.contactId, insuredId: `${d.id}-i`,
  insured: d.insured, applicationId: d.appNumber, policyNumber: d.policyNumber! });

function sampleRows(now: number, tz: string) {
  const { past, iso, seenMods, today } = clock(now, tz);
  const p = parts(today, tz), period = `${p.y}-${pad(p.m)}`;
  const row = (policyNumber: string, insured: string, modId: string, need: Need, days: number, due: number, summary: string, over: Partial<ModRow> = {}): ModRow => ({ fictional: true, type: 'row',
    accountId: ACCOUNT, writerId: WRITER, policyNumber, insured, modId, revision: 1, issuedAt: past(days, 11), seenAt: seenMods, status: 'Assigned', need, rt99Offered: false, amountDueCents: null,
    completeBy: iso(due), summary, exposure: null, ...over });
  const bramble = row('0039702', 'Hollis Bramble', 'PV-M2188', 'note', -8, -2, 'Beneficiary spelling needs to be confirmed');
  return {
    open: [
      row('0039877', 'Rosalind Petty', 'PV-M2201', 'note', -3, 0, 'Bank draft was returned. New account details are needed', { exposure: { period, cents: 120_000 } }),
      row('0039877', 'Rosalind Petty', 'PV-M2214', 'amendment', -2, 4, 'Signed amendment (L-86) needed for a corrected birth date', { exposure: { period, cents: 120_000 } }),
      row('0039990', 'Juniper Hale', 'PV-M2230', 'cod', -3, 1, 'Collect the balance due before the policy can be issued', { amountDueCents: 8_450 }),
      row('0040077', 'Verne Ashby', 'PV-M2236', 'rt99', -3, 3, 'Reduced face amount offered at a higher rate', { rt99Offered: true }),
      row('0039655', 'Nadia Voss', 'PV-M2190', 'note', -5, 2, 'Carrier asks why the first payment was stopped'),
    ],
    // Cleared, then a newer version is listed: stays closed and is shown as something to check.
    cleared: [bramble, { fictional: true, type: 'outcome', kind: 'cleared', accountId: ACCOUNT, writerId: WRITER, policyNumber: '0039702', insured: 'Hollis Bramble', modId: 'PV-M2188', revision: 1,
      effectiveAt: past(-5), evidenceRef: 'made-up history line', seenAt: past(-4) } as CarrierOutcome, { ...bramble, revision: 2, issuedAt: past(-3), summary: 'Beneficiary relationship needs to be confirmed' }],
    // Names an insured who is not on that policy: held, never guessed.
    held: [row('0040131', 'Carla Moss', 'PV-M2241', 'note', -2, 5, 'Made-up question')],
  };
}

export function sampleBoard(now: number, me: string, deals: Deal[], tz = ET): ModBoard {
  const r = sampleRows(now, tz);
  return [...r.open, ...r.cleared, ...r.held].reduce(receive, emptyBoard(me, deals.filter(d => d.agentId === me && d.policyNumber).map(linkOf)));
}

const usd = (cents: number) => `$${(cents / 100).toLocaleString('en-US', { minimumFractionDigits: 2 })}`;
const longDay = (iso: string) => new Intl.DateTimeFormat('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' }).format(new Date(iso + 'T12:00:00Z'));
export const SAMPLE_RT99_LETTER = (completeBy: string | null): Rt99Figures => ({ originalPremiumCents: 11_500, offeredPremiumCents: 11_500, originalFaceCents: 2_500_000, reducedFaceCents: 1_800_000,
  optionalCoverage: 'None', completeBy, returnInstructions: 'Return the signed form through Policy Issue' });
/** What was typed from the RT99 form. One figure is wrong on purpose, so the comparison has something to catch. */
export const SAMPLE_RT99_OFFER = (completeBy: string | null): Rt99Figures => ({ ...SAMPLE_RT99_LETTER(completeBy), reducedFaceCents: 1_600_000, optionalCoverage: null });

const ASK: Record<string, string[]> = {
  'PV-M2201': ['The first bank draft was returned. Please contact the client and get the correct account details.', 'Reply in the notes for this MOD once the client has confirmed them. Do not write the account number in the note.'],
  'PV-M2214': ['The birth date on the application was corrected during review.', 'A signed amendment (form L-86) is required before this change is final.'],
  'PV-M2230': ['The policy was approved with a balance due.', 'Collect the balance and submit the delivery requirement. The application must still be pending.'],
  'PV-M2236': ['The policy can stay at the original premium with a reduced face amount.', 'Original face amount $25,000. Reduced face amount $18,000. Premium $115.00 a month either way. Optional coverage: None.', 'The client decides. If they accept, return the signed RT99 through Policy Issue.'],
  'PV-M2190': ['The first payment was stopped by the bank.', 'Please tell us what the client wants to do next.'],
};

/** Letter bytes for one MOD row. Plain text stands in for the PDF, whose real layout has not been seen yet. */
function sampleLetter(r: ModRow, by: string, receivedAt: number) {
  const text = [CARRIER, 'SAMPLE LETTER. NOT A REAL DOCUMENT.', '', `Insured: ${r.insured}`, `Policy number: ${r.policyNumber}`, `MOD: ${r.modId}, version ${r.revision}`, `Writing agent: ${r.writerId}`, '',
    ...(ASK[r.modId!] ?? [`${r.summary}.`]), '', ...(r.amountDueCents != null ? [`Amount due: ${usd(r.amountDueCents)}`] : []), ...(r.completeBy ? [`Complete by: ${longDay(r.completeBy)}`] : [])].join('\n');
  const fields: LetterFields = { carrier: CARRIER, writerId: r.writerId, policyNumber: r.policyNumber, insured: r.insured, modId: r.modId, revision: r.revision, need: r.need,
    amountDueCents: r.amountDueCents, completeBy: r.completeBy, pages: 1, blankPages: 0, duplicateFields: [] };
  return sealLetter({ fictional: true, bytes: new TextEncoder().encode(text), receivedAt, by, fields });
}

/** Save the matching made-up letter on every open MOD that has none for its current version. */
export async function attachSampleLetters(b: ModBoard, now: number): Promise<ModBoard> {
  let board = b;
  for (const c of b.cases) {
    const top = [...c.rows].sort((x, y) => (y.revision ?? 0) - (x.revision ?? 0))[0];
    if (c.letters.some(l => l.fields.revision === top.revision)) continue;
    const r = await attachLetter(board, c.id, await sampleLetter(top, b.agentId, Math.min(now, top.seenAt + 60_000)));
    if (r.ok) board = r.board;
  }
  return board;
}

/** AWS status readings the C.O.D. check needs. Only Juniper Hale's application is verified as pending. */
export function sampleStatus(now: number, tz = ET): StatusEvidence[] {
  const { seenAws } = clock(now, tz);
  return [{ applicationId: 'PV-39990', policyNumber: '0039990', status: 'pending', asOf: seenAws, evidenceRef: 'made-up AWS status line' }];
}
