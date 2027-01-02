// The live eApp exercise (George, 2027-01-01: challenges, "Trial or not?" and "Build the plan" as one). A family comes in
// with a budget: size them up, build Gold, Silver and Bronze, then write it in the practice eApp. Worth 3 + 3 + 4 points.
// Everyone here is made up. Prices come from the practice eApp's own rate engine (assets/eapp), never from this file.

export const QUESTIONNAIRES = [
  { id: 'diabetes', label: 'Diabetes', code: 'AG_2230' }, { id: 'bp', label: 'High blood pressure', code: 'AG_2200' },
  { id: 'heart', label: 'Heart', code: 'AG_2229' }, { id: 'mood', label: 'Depression', code: 'AG_2252_4_R04' },
  { id: 'drug', label: 'Drug or marijuana use', code: 'AG_2199' }, { id: 'cancer', label: 'Cancer or tumor', code: 'AG_2236_R0495' },
] as const;
export type QId = typeof QUESTIONNAIRES[number]['id'];
export type Key = 'a' | 'b' | 'c1' | 'c2';
export interface Member { key: Key; first: string; last: string; role: string; sex: 'M' | 'F'; dob: string; /** false = uses tobacco */ ntu: boolean; about: string; /** underwriting limit on this person */ maxLife?: number; noAdb?: boolean }
export interface Exercise { id: string; title: string; level: 1 | 2 | 3; budget: number; state: string; brief: string; people: Member[]; cls: 'S' | 'T'; why: string; forms: QId[]; facts: string[] }

const bank = (city: string, acct: string, day: string) => `Practice Bank, ${city}. ABA 999000001, checking ${acct}. Draft on the ${day}.`;
export const EXERCISES: Exercise[] = [
  { id: 'single', title: 'Healthy and single', level: 1, budget: 60, state: 'FL', cls: 'S', forms: [],
    brief: 'Tasha is 34, single, no kids, no health problems. She wants to leave something for her sister.',
    why: 'No health flags and a normal build. Nothing here points to a trial, and no questionnaire is needed.',
    people: [{ key: 'a', first: 'Tasha', last: 'Merrill', role: 'Tasha', sex: 'F', dob: '06/12/1992', ntu: true, about: '5\'5", 142 lbs. No tobacco, no medicine.' }],
    facts: ['Single, no dependents. Union member.', 'Born in Florida. 65", 142 lbs. Never used tobacco.', 'SS# 000-41-7710. License M000-555-92-712-0, FL. Dispatcher at Sample Freight.', '31 Example Ct, Tampa FL 33602. Phone and cell (813) 555-0144. tasha.merrill@example.com', 'Beneficiary: Nicole Merrill, sister. Contingent: Estate.', 'Physical 08/2026 with Dr. Ellis Grant, 40 Sample Blvd, Tampa FL 33602, (813) 555-0110. No medication.', bank('Tampa FL', '1000771', '5th'), 'Take home $3,100 a month.'] },
  { id: 'four', title: 'Family of four, dad has diabetes', level: 2, budget: 120, state: 'FL', cls: 'S', forms: ['diabetes'],
    brief: 'Ray is 41 and Angela is 39, with two kids, 11 and 7. Ray takes Metformin 500 mg once a day for type 2 diabetes. They own a home and have $120 a month.',
    why: 'Diabetes on a low dose, no insulin, a good reading and more than six months since he was diagnosed stays standard. Keep Ray at $20,000 or less of life with no accident rider.',
    people: [
      { key: 'a', first: 'Ray', last: 'Dalton', role: 'Dad', sex: 'M', dob: '05/20/1985', ntu: true, about: '5\'10", 195 lbs. Type 2 diabetes since 03/2021, Metformin 500 mg once a day, last reading 128.', maxLife: 20000, noAdb: true },
      { key: 'b', first: 'Angela', last: 'Dalton', role: 'Mom', sex: 'F', dob: '09/02/1987', ntu: true, about: '5\'4", 140 lbs. Healthy.' },
      { key: 'c1', first: 'Mason', last: 'Dalton', role: 'Son, 11', sex: 'M', dob: '03/15/2015', ntu: true, about: 'Healthy.' },
      { key: 'c2', first: 'Ella', last: 'Dalton', role: 'Daughter, 7', sex: 'F', dob: '07/08/2019', ntu: true, about: 'Healthy.' }],
    facts: ['Married. Policyholder lead. Own a home, $188,000 left at 6%, 26 years.', 'Ray: born in Georgia, 70", 195 lbs, no tobacco. SS# 000-52-3301. License D000-111-85-180-0, FL. Driver at Sample Freight.', 'Spouse Angela Dalton: F, 09/02/1987, born in Florida, 64", 140 lbs, no tobacco. SS# 000-52-3302. License D000-222-87-322-0, FL. Teacher aide at Example Elementary.', 'Child Mason Dalton: M, 03/15/2015, 57", 84 lbs. Child Ella Dalton: F, 07/08/2019, 48", 52 lbs. Both born in Florida and healthy.', '12 Practice Ln, Orlando FL 32801. (407) 555-0171. dalton.family@example.com', 'Ray has type 2 diabetes, diagnosed 03/2021. Metformin 500 MG, 1 time a day. Last sugar reading 128. Never hospitalized, no insulin.', 'Ray sees Dr. Owen Hale every 6 months, 300 Sample Rd, Orlando FL 32801, (407) 555-0126. Last visit 10/2026.', 'Beneficiaries: each other. Contingent: the children.', bank('Orlando FL', '1000852', '5th'), 'Take home $4,900 a month together.'] },
  { id: 'bp', title: 'Couple, blood pressure medicine', level: 2, budget: 180, state: 'FL', cls: 'S', forms: ['bp'],
    brief: 'Warren is 52 and Gail is 50. The kids are grown. Warren takes Lisinopril and his last reading was 126/80. They want final expenses covered and have $180 a month.',
    why: 'Blood pressure that is controlled and was diagnosed years ago stays standard. Warren still needs the blood pressure questionnaire.',
    people: [
      { key: 'a', first: 'Warren', last: 'Pike', role: 'Warren', sex: 'M', dob: '04/11/1974', ntu: true, about: '5\'11", 205 lbs. High blood pressure since 2018, Lisinopril 10 mg, last reading 126/80.' },
      { key: 'b', first: 'Gail', last: 'Pike', role: 'Gail', sex: 'F', dob: '08/23/1976', ntu: true, about: '5\'5", 150 lbs. Healthy.' }],
    facts: ['Married. Union member.', 'Warren: born in Ohio, 71", 205 lbs, no tobacco. SS# 000-63-4410. License P000-333-74-131-0, FL. Mechanic at Metro Transit.', 'Spouse Gail Pike: F, 08/23/1976, born in Ohio, 65", 150 lbs, no tobacco. SS# 000-63-4411. License P000-444-76-803-0, FL. Clerk at Example Parts.', '9 Training Ct, Jacksonville FL 32202. (904) 555-0179. pike.family@example.com', 'Warren has high blood pressure, diagnosed 05/2018. Lisinopril 10 MG, once a day. Last reading 126/80. Under control, never hospitalized.', 'Warren sees Dr. Owen Hale every 6 months, 300 Sample Rd, Jacksonville FL 32202, (904) 555-0126. Last visit 11/2026.', 'Beneficiaries: each other. Contingent: Kyle Pike, son.', bank('Jacksonville FL', '1000963', '1st'), 'Take home $5,200 a month together.'] },
  { id: 'dose', title: 'Diabetes, higher dose', level: 2, budget: 90, state: 'FL', cls: 'T', forms: ['diabetes', 'bp'],
    brief: 'Leon is 55 and single. He takes Metformin 1,000 mg twice a day and Amlodipine for blood pressure. He has $90 a month.',
    why: 'Metformin 1,000 mg twice a day adds up to 2,000 mg. The automatic trial list says 1,500 mg or more a day is a trial. He needs both questionnaires.',
    people: [{ key: 'a', first: 'Leon', last: 'Abbott', role: 'Leon', sex: 'M', dob: '02/27/1971', ntu: true, about: '5\'9", 198 lbs. Type 2 diabetes since 2017, Metformin 1,000 mg twice a day. Blood pressure 130/84 on Amlodipine 5 mg.', maxLife: 20000, noAdb: true }],
    facts: ['Single. Globe lead.', 'Born in Alabama. 69", 198 lbs. No tobacco.', 'SS# 000-63-7725. License A000-555-71-067-0, FL. Yard driver at Sample Freight.', '640 Example Ave, Pensacola FL 32501. (850) 555-0162. leon.abbott@example.com', 'Beneficiary: Carla Abbott, daughter. Contingent: Estate.', 'Type 2 diabetes, diagnosed 06/2017. Metformin 1000 MG, 2 times a day. Last sugar reading 151. Never hospitalized, no insulin.', 'High blood pressure, diagnosed 02/2019. Amlodipine 5 MG, once a day. Last reading 130/84. Under control.', 'Sees Dr. Miles Avery every 3 months, 21 Example Plaza, Pensacola FL 32501, (850) 555-0101. Last visit 12/2026.', bank('Pensacola FL', '1001044', '3rd'), 'Take home $3,400 a month.'] },
  { id: 'weekend', title: 'Young driver, weekend marijuana', level: 3, budget: 75, state: 'TX', cls: 'T', forms: ['drug'],
    brief: 'Cole is 27 and single. He vapes, and he uses marijuana most weekends. He thinks he can’t get anything. He has $75 a month.',
    why: 'Marijuana once or twice a week is a trial. Tobacco has to be Yes too: marijuana Yes with tobacco No gets the application cancelled. Keep him at $20,000 or less.',
    people: [{ key: 'a', first: 'Cole', last: 'Barrett', role: 'Cole', sex: 'M', dob: '10/05/1999', ntu: false, about: '6\'0", 176 lbs. Vapes daily. Marijuana 1 to 2 times a week. No arrests.', maxLife: 20000 }],
    facts: ['Single, no dependents. Union member.', 'Born in Texas. 72", 176 lbs. Uses a nicotine vape every day.', 'Uses marijuana 1 to 2 times a week. Never treated for it, no arrests.', 'SS# 000-74-5516. License 00058813, TX. Driver at Lone Example Lines.', '1400 Example Pkwy Apt 9, Austin TX 78701. (512) 555-0191. cole.barrett@example.com', 'Beneficiary: Dana Barrett, mother. Contingent: Estate.', 'Last doctor visit 04/2025, Dr. Lena Ortiz, 88 Sample Way, Austin TX 78701, (512) 555-0104. No medication.', bank('Austin TX', '4000718', '20th'), 'Take home $3,000 a month.'] },
  { id: 'momtwo', title: 'Single mom, sees a psychiatrist', level: 3, budget: 110, state: 'FL', cls: 'T', forms: ['mood'],
    brief: 'Renee is 36 with two kids, 12 and 9. She takes Sertraline and sees a psychiatrist twice a year. She has never missed work. She has $110 a month.',
    why: 'Depression medicine together with a psychiatrist or psychologist is a trial, even when she is doing well. She needs the depression questionnaire.',
    people: [
      { key: 'a', first: 'Renee', last: 'Foster', role: 'Renee', sex: 'F', dob: '11/18/1990', ntu: true, about: '5\'6", 155 lbs. Depression since 2020, Sertraline 50 mg, sees a psychiatrist twice a year.' },
      { key: 'c1', first: 'Jalen', last: 'Foster', role: 'Son, 12', sex: 'M', dob: '02/09/2014', ntu: true, about: 'Healthy.' },
      { key: 'c2', first: 'Maya', last: 'Foster', role: 'Daughter, 9', sex: 'F', dob: '06/30/2017', ntu: true, about: 'Healthy.' }],
    facts: ['Single with two dependents. Union member.', 'Renee: born in Florida, 66", 155 lbs, no tobacco. SS# 000-85-1180. License F000-777-90-918-0, FL. Bus driver at Metro Transit.', 'Child Jalen Foster: M, 02/09/2014, 60", 95 lbs. Child Maya Foster: F, 06/30/2017, 53", 64 lbs. Both born in Florida and healthy.', '77 Sample St, Miami FL 33101. (305) 555-0158. renee.foster@example.com', 'Depression, diagnosed 03/2020. Sertraline 50 MG, once a day. Sees psychiatrist Dr. Iris Cole twice a year. Never hospitalized, never missed work, not disabled.', 'Dr. Iris Cole, 15 Example Plaza, Miami FL 33101, (305) 555-0118. Last visit 11/2026.', 'Beneficiary: Gloria Foster, mother. Contingent: the children.', bank('Miami FL', '1001155', '5th'), 'Take home $3,700 a month.'] },
  { id: 'heart', title: 'Couple, heart attack in 2024', level: 3, budget: 200, state: 'FL', cls: 'T', forms: ['heart'],
    brief: 'Curtis is 57 and Lorraine is 55. Curtis had a heart attack and a stent in February 2024. He feels fine now. They have $200 a month.',
    why: 'A heart attack or stent within five years is a trial. Keep Curtis at $20,000 or less, and he needs the heart questionnaire.',
    people: [
      { key: 'a', first: 'Curtis', last: 'Vaughn', role: 'Curtis', sex: 'M', dob: '03/14/1969', ntu: true, about: '5\'10", 200 lbs. Heart attack and stent 02/2024. Takes Atorvastatin and Clopidogrel.', maxLife: 20000 },
      { key: 'b', first: 'Lorraine', last: 'Vaughn', role: 'Lorraine', sex: 'F', dob: '12/01/1971', ntu: true, about: '5\'3", 138 lbs. Healthy.' }],
    facts: ['Married. Association lead.', 'Curtis: born in Tennessee, 70", 200 lbs, no tobacco. SS# 000-96-2203. License V000-888-69-094-0, FL. Driver at Sample Freight.', 'Spouse Lorraine Vaughn: F, 12/01/1971, born in Florida, 63", 138 lbs, no tobacco. SS# 000-96-2204. License V000-999-71-901-0, FL. Cashier at Example Market.', '560 Sample Shores Dr, Sarasota FL 34236. (941) 555-0137. vaughn.family@example.com', 'Curtis had a heart attack with angioplasty and a stent, 02/2024, at Sample General Hospital, Sarasota FL. Atorvastatin 40 MG and Clopidogrel 75 MG, each once a day. No chest pain since.', 'Curtis sees Dr. Miles Avery every 6 months, 21 Example Plaza, Sarasota FL 34236, (941) 555-0101. Last visit 10/2026.', 'Beneficiaries: each other. Contingent: Estate.', bank('Sarasota FL', '5001266', '3rd'), 'Take home $5,000 a month together.'] },
];
export const exerciseById = (id: string) => EXERCISES.find(e => e.id === id);

// ---------- 1. size them up (3 points) ----------
export interface Check { ok: boolean; text: string }
export interface StepGrade { points: number; of: number; checks: Check[] }
const half = (n: number) => Math.round(n * 2) / 2;
const names = (ids: readonly QId[]) => ids.map(i => QUESTIONNAIRES.find(q => q.id === i)!.label.toLowerCase()).join(' and ');
export function gradeSize(e: Exercise, a: { cls: 'S' | 'T' | null; forms: QId[] }): StepGrade {
  const right = a.cls === e.cls, missed = e.forms.filter(f => !a.forms.includes(f)), extra = a.forms.filter(f => !e.forms.includes(f));
  const formPts = Math.max(0, 1 - missed.length / Math.max(1, e.forms.length) - extra.length * 0.5);
  return { of: 3, points: half((right ? 2 : 0) + formPts), checks: [
    { ok: right, text: `${right ? 'Right' : 'Not this time'}: this is a ${e.cls === 'T' ? 'Trial Without Money' : 'Standard Submit'}. ${e.why}` },
    { ok: !missed.length && !extra.length, text: !missed.length && !extra.length ? (e.forms.length ? `Right questionnaires: ${names(e.forms)}.` : 'Right, no questionnaires needed.')
      : [missed.length ? `You missed the ${names(missed)} questionnaire.` : '', extra.length ? `Not needed: ${names(extra)}.` : ''].filter(Boolean).join(' ') },
  ] };
}

// ---------- 2. build the plan (3 points) ----------
export const TIERS = ['Gold', 'Silver', 'Bronze'] as const;
export type Tier = typeof TIERS[number];
/** Dollar amounts on one person. Children carry life only. */
export interface Cover { life: number; term: number; adb: number }
export type Plan = Partial<Record<Key, Cover>>;
export type Plans = Record<Tier, Plan>;
/** What the practice eApp says a plan costs. problems: amounts it would not accept. */
export interface Price { total: number; problems: string[] }
export const money = (n: number) => `$${n.toLocaleString('en-US', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 })}`;
const covered = (c?: Cover) => !!c && c.life + c.term > 0;
export const emptyPlans = (): Plans => ({ Gold: {}, Silver: {}, Bronze: {} });

/** Underwriting limits this plan breaks. */
export function limitsBroken(e: Exercise, p: Plan): string[] {
  return e.people.flatMap(m => {
    const c = p[m.key]; if (!c) return [];
    return [m.maxLife && c.life > m.maxLife ? `${m.first} should stay at ${money(m.maxLife)} or less of whole life.` : '', m.noAdb && c.adb > 0 ? `No accident rider on ${m.first}.` : ''].filter(Boolean);
  });
}
/** The family takes the best plan that fits the budget, or the cheapest one when none do. */
export function familyPicks(budget: number, price: Record<Tier, Price>): Tier {
  return TIERS.find(t => price[t].total > 0 && price[t].total <= budget * 1.05) ?? [...TIERS].filter(t => price[t].total > 0).sort((a, b) => price[a].total - price[b].total)[0] ?? 'Bronze';
}
export function gradePlans(e: Exercise, plans: Plans, price: Record<Tier, Price>): StepGrade {
  const [g, s, b] = TIERS.map(t => price[t].total), pick = familyPicks(e.budget, price), won = price[pick].total;
  const ladder = b > 0 && g > s && s > b;
  const fits = won > 0 && won <= e.budget * 1.05 && won >= e.budget * 0.7;
  const left = e.people.filter(m => !covered(plans[pick][m.key])).map(m => m.first);
  const broken = [...new Set(TIERS.flatMap(t => limitsBroken(e, plans[t])))], bad = [...new Set(TIERS.flatMap(t => price[t].problems))];
  const safe = !broken.length && !bad.length && !left.length;
  return { of: 3, points: (ladder ? 1 : 0) + (fits ? 1 : 0) + (safe ? 1 : 0), checks: [
    { ok: ladder, text: ladder ? 'Three real choices, each one a step down in price.' : 'Gold should cost the most and Bronze the least, with all three priced.' },
    { ok: fits, text: fits ? `${pick} is ${money(won)} a month, a good fit for ${money(e.budget)}.` : won > e.budget * 1.05 || !won ? `Nothing fits ${money(e.budget)} a month. Bronze should always be one they can say yes to.` : `${pick} is only ${money(won)} of a ${money(e.budget)} budget. There is room to cover more.` },
    { ok: safe, text: safe ? 'Everyone is covered, inside the underwriting limits.' : [...broken, ...bad, left.length ? `${pick} leaves out ${left.join(' and ')}.` : ''].filter(Boolean).join(' ') },
  ] };
}

// ---------- 3. write it (4 points) ----------
/** What the practice eApp hands back when the sale is finished. No Social Security, license or bank numbers, ever. */
export interface Written { action: 'S' | 'T'; total: number; forms: string[]; blanks: Record<string, number>; fixes: string[];
  people: { key: string; name: string; dob: string; sex: string; ntu: boolean; life: number; term: number; adb: number }[] }
const letters = (s: string) => s.toUpperCase().replace(/[^A-Z]/g, '');
export function gradeWritten(e: Exercise, plan: Plan, w: Written): StepGrade {
  const act = w.action === e.cls;
  const need = e.forms.map(f => QUESTIONNAIRES.find(q => q.id === f)!), missing = need.filter(q => !w.forms.includes(q.code)), blank = need.filter(q => w.blanks[q.code] > 0);
  const wrongCover: string[] = [], wrongWho: string[] = [];
  for (const m of e.people) {
    const p = w.people.find(x => x.key === m.key), c = plan[m.key];
    if (!p || !p.name) { if (covered(c)) { wrongCover.push(`${m.first} is not on the application.`); } continue; }
    if (!letters(p.name).includes(letters(m.first)) || !letters(p.name).includes(letters(m.last))) wrongWho.push(`${m.first}’s name`);
    if (p.dob !== m.dob) wrongWho.push(`${m.first}’s birth date`);
    if (p.sex !== m.sex) wrongWho.push(`${m.first}’s sex`);
    if ((m.key === 'a' || m.key === 'b') && p.ntu !== m.ntu) wrongWho.push(`${m.first}’s tobacco answer`);
    if (c && (p.life !== c.life || p.term !== c.term || p.adb !== c.adb)) wrongCover.push(`${m.first}: the plan was ${coverText(c)}, the application has ${coverText(p)}.`);
  }
  const formsOk = !missing.length && !blank.length;
  return { of: 4, points: (act ? 1.5 : 0) + (formsOk ? 1 : 0) + (!wrongCover.length ? 1 : 0) + (!wrongWho.length ? 0.5 : 0), checks: [
    { ok: act, text: act ? `Right action: ${e.cls === 'T' ? 'Trial Without Money' : 'Standard Submit'}.` : `This one should go in as ${e.cls === 'T' ? 'Trial Without Money' : 'Standard Submit'}.` },
    { ok: formsOk, text: formsOk ? (need.length ? 'Every questionnaire attached and filled out.' : 'No questionnaires needed, none missed.')
      : [missing.length ? `Missing questionnaire: ${missing.map(q => q.label).join(', ')}.` : '', blank.length ? `Left blank lines on: ${blank.map(q => q.label).join(', ')}.` : ''].filter(Boolean).join(' ') },
    { ok: !wrongCover.length, text: wrongCover.length ? wrongCover.join(' ') : 'The coverage matches the plan they picked.' },
    { ok: !wrongWho.length, text: wrongWho.length ? `Check ${wrongWho.join(', ')}.` : 'Names, birth dates and tobacco answers are right.' },
  ] };
}
export const coverText = (c: Cover) => [c.life ? `${money(c.life)} whole life` : '', c.term ? `${money(c.term)} term` : '', c.adb ? `${money(c.adb)} accident` : ''].filter(Boolean).join(', ') || 'nothing';
/** The one thing to fix: the first miss, hardest step last. */
export const firstMiss = (...g: (StepGrade | null)[]) => g.flatMap(x => x?.checks ?? []).find(c => !c.ok)?.text ?? '';
/** The client card the practice eApp shows while they write it. */
export function clientCard(e: Exercise, tier: Tier, plan: Plan) {
  const a = e.people[0];
  return { id: `ex-${e.id}`, title: e.title, level: 'Exercise', first: a.first, last: a.last, sex: a.sex, dob: a.dob, state: e.state,
    goal: `They picked ${tier}. Write: ${e.people.filter(m => covered(plan[m.key])).map(m => `${m.first} ${coverText(plan[m.key]!)}`).join('. ')}.`, facts: e.facts };
}
