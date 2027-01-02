import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { addLog, cleanLog, cleanSettings, defaultSettings, emptyRecord, latch, pathStatus, pathView, signOff, startPath, sumKind, teamRow, tickStep, warmupStreak, warmedUpToday, type Kind, type TrainRecord, SAMPLE_STEPS } from '../src/training/record';
import { CALL_TYPES, MOODS, callPrompt, cleanTurns, personaFor, readClientLine } from '../src/training/calls';
import { cleanSaid, deck, losses, objectionById, sprintScore } from '../src/training/sprint';
import { TARGET_MIN, cleanParts, pace, stagesFor, targetSecs } from '../src/training/run';
import { RULE_CARDS, TOPICS, ruleRound, ruleScore } from '../src/training/rules';
import { SAMPLE_OPENER, openerFor, warmupFor } from '../src/training/warmup';
import { EXERCISES, QUESTIONNAIRES, TIERS, clientCard, coverText, emptyPlans, familyPicks, gradePlans, gradeSize, gradeWritten, limitsBroken, type Exercise, type Plan, type Plans, type Price, type Tier, type Written } from '../src/training/eapp';

const MON = Date.UTC(2026, 11, 14, 17);   // a Monday, noon Eastern
const DAY = 86_400_000;
const log = (kind: Kind, score: number | null, at = MON, part = false) => ({ at, kind, label: '', score, fix: '', secs: 60, ...(part ? { part: true as const } : {}) });
const withLogs = (...l: ReturnType<typeof log>[]): TrainRecord => ({ ...emptyRecord(), logs: l });

describe('practice record', () => {
  it('cleans what comes in and keeps scores between 0 and 10', () => {
    expect(cleanLog({ kind: 'nope' }, MON)).toBeNull();
    expect(cleanLog({ kind: 'call', score: 44, secs: -5, label: ' a\n b ', fix: 'x'.repeat(900), at: 1 }, MON)).toMatchObject({ at: MON, score: 10, secs: 0, label: 'a b' });
    expect(cleanLog({ kind: 'call', score: 'nine' }, MON)!.score).toBeNull();
    expect(cleanLog({ kind: 'call', fix: 'x'.repeat(900) }, MON)!.fix).toHaveLength(300);
  });
  it('keeps the newest 400', () => {
    let r = emptyRecord();
    for (let i = 0; i < 410; i++) r = addLog(r, log('call', 5, i));
    expect(r.logs).toHaveLength(400);
    expect(r.logs[0].at).toBe(10);
  });
  it('averages the last five and compares them with the five before', () => {
    const r = withLogs(...[4, 4, 4, 4, 4, 7, 7, 7, 7, 7].map((s, i) => log('call', s, MON + i)));
    expect(sumKind(r.logs, 'call')).toMatchObject({ n: 10, avg: 7, trend: 3 });
    expect(sumKind(withLogs(log('call', 8)).logs, 'call').trend).toBeNull();
    expect(sumKind([], 'run')).toMatchObject({ n: 0, avg: null, last: null });
  });
  it('a weekend off keeps the warm-up streak, a missed Tuesday ends it', () => {
    const d = (n: number) => log('warmup', null, MON + n * DAY);
    expect(warmupStreak([d(-4), d(-3), d(0)], MON)).toBe(3);        // Thu, Fri, Mon
    expect(warmupStreak([d(-4), d(-3)], MON)).toBe(2);              // Monday's isn't done yet
    expect(warmupStreak([d(0), d(2)], MON + 2 * DAY)).toBe(1);      // Tuesday missed
    expect(warmupStreak([], MON)).toBe(0);
    expect(warmedUpToday([d(0)], MON)).toBe(true);
    expect(warmedUpToday([d(-1)], MON)).toBe(false);
  });
});

describe('new agent path', () => {
  const steps = SAMPLE_STEPS;
  it('starts once, counts only practice since the start, and skips practices that were only a piece', () => {
    let r = withLogs(log('call', 9, MON - DAY));
    expect(pathStatus(r, steps)).toBe('none');
    r = startPath(r, 'george', MON);
    expect(startPath(r, 'x', MON + 5)).toBe(r);
    for (const s of [9, 8, 7, 6, 7]) r = addLog(r, log('call', s, MON + 1));
    r = addLog(r, log('run', 10, MON + 1, true));
    const v = (id: string) => pathView(r, steps).steps.find(s => s.step.id === id)!;
    expect(v('calls')).toMatchObject({ done: false, have: 4, want: 5 });
    expect(v('run').have).toBe(0);
    expect(pathStatus(r, steps)).toBe('learning');
  });
  it('is ready when every step before live is done, and only then', () => {
    let r = startPath(emptyRecord(), 'george', MON);
    for (const s of steps) if (s.need) for (let i = 0; i < s.need.count; i++) r = addLog(r, log(s.need.kind, 10, MON + 1));
    for (const s of steps.filter(x => !x.need && x.phase !== 'Live')) { expect(pathStatus(r, steps)).toBe('learning'); r = tickStep(r, steps, s.id, true, 'george', MON + 2)!; }
    expect(pathStatus(r, steps)).toBe('ready');
    r = signOff(r, true, 'george', ' go get them ', MON + 3)!;
    expect(r.path!.signoff).toEqual({ at: MON + 3, by: 'george', note: 'go get them' });
    expect(pathStatus(r, steps)).toBe('signed');
    expect(pathView(r, steps).finished).toBe(false);
    for (const s of steps.filter(x => x.phase === 'Live')) r = tickStep(r, steps, s.id, true, 'george', MON + 4)!;
    expect(pathView(r, steps).finished).toBe(true);
    expect(pathStatus(signOff(r, false, 'george', '', MON)!, steps)).toBe('ready');
  });
  it('can’t tick a practice step by hand, or anything before the path starts', () => {
    expect(tickStep(emptyRecord(), steps, 'licensed', true, 'george', MON)).toBeNull();
    const r = startPath(emptyRecord(), 'george', MON);
    expect(tickStep(r, steps, 'calls', true, 'george', MON)).toBeNull();
    expect(tickStep(r, steps, 'nope', true, 'george', MON)).toBeNull();
    expect(signOff(emptyRecord(), true, 'george', '', MON)).toBeNull();
  });
  it('a finished step stays finished after its practices drop off the list', () => {
    let r = startPath(emptyRecord(), 'george', MON);
    for (let i = 0; i < 3; i++) r = latch(addLog(r, log('warmup', null, MON + i)), steps);
    for (let i = 0; i < 400; i++) r = latch(addLog(r, log('rules', 2, MON + 10 + i)), steps);
    expect(r.logs.some(l => l.kind === 'warmup')).toBe(false);
    expect(pathView(r, steps).steps.find(s => s.step.id === 'warm')).toMatchObject({ done: true, have: 3 });
  });
});

describe('settings', () => {
  it('falls back to the samples and cleans George’s own', () => {
    expect(cleanSettings(undefined)).toEqual(defaultSettings());
    const s = cleanSettings({ steps: [{ id: 'a', phase: 'Live', title: ' T ', detail: '' }, { id: 'a', phase: 'Live', title: 'twice' }, { id: 'b', phase: 'Nope', title: 'x' }, { id: 'c', phase: 'Day one', title: 'C', need: { kind: 'call', count: 999, score: 40 } }], openers: ['', ' hi '], agentDaily: -4, teamUsd: 9999 });
    expect(s.steps).toEqual([{ id: 'a', phase: 'Live', title: 'T', detail: '' }, { id: 'c', phase: 'Day one', title: 'C', detail: '', need: { kind: 'call', count: 50, score: 10 } }]);
    expect(s).toMatchObject({ openers: ['hi'], agentDaily: 0, teamUsd: 200 });
  });
  it('every sample step has its own id', () => { expect(new Set(SAMPLE_STEPS.map(s => s.id)).size).toBe(SAMPLE_STEPS.length); });
});

it('the team row names what is moving and what is weakest', () => {
  const r = withLogs(...[3, 3, 3, 3, 3, 6, 6, 6, 6, 6].map((s, i) => log('call', s, MON - DAY + i)), log('sprint', 5, MON - 9 * DAY), log('rules', 10, MON));
  expect(teamRow('kyle', r, SAMPLE_STEPS, MON + 1)).toMatchObject({ agent: 'kyle', week: 11, prevWeek: 1, moving: { kind: 'call', by: 3 }, weakest: 'sprint', status: 'none' });
  expect(teamRow('new', emptyRecord(), SAMPLE_STEPS, MON)).toMatchObject({ last: null, week: 0, moving: null, weakest: null });
});

describe('phone roleplay', () => {
  it('the same number is always the same person, and any number works', () => {
    expect(personaFor(1234)).toEqual(personaFor(1234));
    for (const n of [0, -7, 3.5, NaN, 2 ** 31]) expect(personaFor(n).name).toBeTruthy();
    expect(new Set(Array.from({ length: 60 }, (_, i) => JSON.stringify(personaFor(i * 977)))).size).toBeGreaterThan(50);
  });
  it('catches the hang-up and keeps stage directions away from the voice', () => {
    expect(readClientLine('Alright, six works. *sighs* Bye. [HANGS UP]')).toEqual({ text: 'Alright, six works. Bye.', over: true });
    expect(readClientLine('[hang up]')).toEqual({ text: '', over: true });
    expect(readClientLine('I might hang up on you.')).toEqual({ text: 'I might hang up on you.', over: false });
  });
  it('every call and mood builds a prompt with the person in it', () => {
    for (const t of CALL_TYPES) for (const m of MOODS) { const p = personaFor(5); expect(callPrompt(t, m, p)).toContain(p.name); }
  });
  it('limits what can be sent', () => {
    expect(cleanTurns('x')).toEqual([]);
    const long = cleanTurns(Array.from({ length: 300 }, (_, i) => ({ who: 'agent', text: `${i} ${'a'.repeat(5000)}` })));
    expect(long).toHaveLength(120); expect(long[7].text.length).toBe(1200);
    expect(long.map(t => parseInt(t.text))).toEqual([0, 1, 2, 3, 4, 5, ...Array.from({ length: 114 }, (_, i) => 186 + i)]);   // how it opened, and what came last
    expect(cleanTurns([{ who: 'system', text: 'hi' }, { who: 'client', text: '  ' }])).toEqual([{ who: 'agent', text: 'hi' }]);
  });
});

describe('objection sprint', () => {
  const heard = [{ objection: 'Spouse', result: 'lost' as const }, { objection: 'my wife handles that', result: 'lost' as const }, { objection: 'too expensive', contactSaid: 'I can’t afford it', result: 'lost' as const }, { objection: 'busy', result: 'saved' as const }, { objection: 'zzz', result: 'lost' as const }];
  it('finds what this agent loses on, worst first', () => {
    const l = losses(heard);
    expect(l[0]).toMatchObject({ id: 'spouse', lost: 2 });
    expect(l.map(x => x.id)).not.toContain('later');   // saved, not lost
  });
  it('deals the worst ones first and again, with no card twice in a row', () => {
    const l = losses(heard), d = deck(l, 42);
    expect(d).toHaveLength(12);
    expect(d[0]).toMatchObject({ id: 'spouse', yours: true });
    expect(d.filter(c => c.id === 'spouse').length).toBe(2);
    for (let i = 1; i < d.length; i++) expect(d[i].id).not.toBe(d[i - 1].id);
    expect(deck(l, 42)).toEqual(d);
  });
  it('works for a new agent with no calls yet', () => {
    const d = deck([], 7);
    expect(d).toHaveLength(12);
    expect(new Set(d.map(c => c.id)).size).toBe(12);
    expect(d.every(c => !c.yours && c.says && objectionById(c.id))).toBe(true);
    expect(deck([], 7, 1)).toHaveLength(1);
  });
  it('a card that was reached and not answered counts as zero', () => {
    expect(sprintScore([{ score: 8 }, { score: 0 }])).toBe(4);
    expect(sprintScore([])).toBe(0);
    expect(cleanSaid([{ id: 'nope', said: 'x' }, { id: 'spouse', says: 'a', said: ' b  c ' }])).toEqual([{ id: 'spouse', says: 'a', said: 'b c' }]);
  });
});

describe('presentation run-through', () => {
  it('has 12 parts that add up to the 20 minutes the opening promises', () => {
    expect(stagesFor('full')).toHaveLength(12);
    expect(Object.values(TARGET_MIN).reduce((a, b) => a + b, 0)).toBe(20);
    expect(stagesFor('one', 'DocuSign')).toEqual(['DocuSign']);
    expect(targetSecs('Opening', 'quick')).toBe(20);
  });
  it('reads the pace and cleans what was said', () => {
    expect([30, 60, 100].map(s => pace(s, 60))).toEqual(['short', 'good', 'long']);
    expect(cleanParts([{ stage: 'Opening', said: ' hi  there ', secs: 5.4 }, { stage: 'Opening', said: 'twice' }, { stage: 'Nope', said: 'x' }])).toEqual([{ stage: 'Opening', said: 'hi there', secs: 5 }]);
  });
});

describe('say this, not that', () => {
  it('every round has all the topics, one right line each, in a fresh order', () => {
    for (let seed = 1; seed < 60; seed++) {
      const r = ruleRound(seed);
      expect(r).toHaveLength(8);
      expect(new Set(r.map(q => q.card.topic)).size).toBe(TOPICS.length);
      expect(new Set(r.map(q => q.card.id)).size).toBe(8);
      for (const q of r) expect(q.lines.filter(l => l.ok)).toHaveLength(1);
    }
    expect(ruleRound(3)).toEqual(ruleRound(3));
    const where = Array.from({ length: 200 }, (_, i) => ruleRound(i + 1)[0].lines.findIndex(l => l.ok));
    for (const p of [0, 1, 2]) expect(where.filter(w => w === p).length).toBeGreaterThan(35);
  });
  it('the cards are complete and not copies of each other', () => {
    expect(new Set(RULE_CARDS.map(c => c.id)).size).toBe(RULE_CARDS.length);
    for (const c of RULE_CARDS) { expect(new Set(c.lines).size).toBe(3); expect(c.why.length).toBeGreaterThan(20); }
    expect(ruleScore(7, 8)).toBe(8.8);
  });
});

describe('daily warm-up', () => {
  const pb = { openers: [{ id: 'a', line: 'rare', note: '', tried: 2, good: 2 }, { id: 'b', line: 'good one', note: '', tried: 20, good: 9 }, { id: 'c', line: 'weak', note: '', tried: 30, good: 3 }] };
  it('is the same all day and changes tomorrow', () => {
    expect(warmupFor('2026-12-14', 'kyle', [], pb, [])).toEqual(warmupFor('2026-12-14', 'kyle', [], pb, []));
    const week = Array.from({ length: 7 }, (_, i) => { const w = warmupFor(`2026-12-${14 + i}`, 'kyle', [], pb, []); return `${w.card.id}|${w.typeId}|${w.moodId}`; });
    expect(new Set(week).size).toBeGreaterThan(4);
  });
  it('uses George’s line first, then the team’s best real one, then the sample', () => {
    expect(openerFor(['mine'], pb, 3)).toMatchObject({ line: 'mine', from: 'George' });
    expect(openerFor([], pb, 3)).toMatchObject({ line: 'good one', note: 'Worked on 9 of 20 real calls.' });
    expect(openerFor([], null, 3).line).toBe(SAMPLE_OPENER);
  });
  it('picks an objection the agent loses on', () => {
    const lost = [{ id: 'bank', label: '', lost: 3, heard: 3 }];
    expect(warmupFor('2026-12-14', 'kyle', [], null, lost).card.id).toBe('bank');
  });
});

describe('live eApp exercise', () => {
  const ex = (id: string) => EXERCISES.find(e => e.id === id)!;
  const four = ex('four');
  const price = (g: number, s: number, b: number): Record<Tier, Price> => ({ Gold: { total: g, problems: [] }, Silver: { total: s, problems: [] }, Bronze: { total: b, problems: [] } });
  const c = (life: number, term = 0, adb = 0) => ({ life, term, adb });
  const good: Plan = { a: c(15000, 25000), b: c(15000, 25000, 50000), c1: c(10000), c2: c(10000) };
  const plans = (silver = good): Plans => ({ Gold: { ...silver, b: c(20000, 50000, 100000) }, Silver: silver, Bronze: { a: c(10000), b: c(10000), c1: c(5000), c2: c(5000) } });

  it('grades the size-up', () => {
    expect(gradeSize(four, { cls: 'S', forms: ['diabetes'] }).points).toBe(3);
    expect(gradeSize(four, { cls: 'T', forms: ['diabetes'] }).points).toBe(1);
    expect(gradeSize(four, { cls: 'S', forms: [] })).toMatchObject({ points: 2, checks: [{ ok: true }, { ok: false, text: 'You missed the diabetes questionnaire.' }] });
    expect(gradeSize(ex('single'), { cls: 'S', forms: [] }).points).toBe(3);
    expect(gradeSize(ex('dose'), { cls: null, forms: [] }).points).toBe(0);
  });
  it('the family takes the best plan they can afford', () => {
    expect(familyPicks(120, price(160, 105, 50))).toBe('Silver');
    expect(familyPicks(120, price(125, 105, 50))).toBe('Gold');   // a few dollars over is still a yes
    expect(familyPicks(120, price(300, 200, 150))).toBe('Bronze');
  });
  it('grades the three plans', () => {
    expect(gradePlans(four, plans(), price(161, 105, 50)).points).toBe(3);
    expect(gradePlans(four, plans(), price(105, 161, 50)).checks[0].ok).toBe(false);
    expect(gradePlans(four, plans(), price(300, 200, 150)).checks[1].text).toMatch(/Nothing fits/);
    expect(gradePlans(four, plans(), price(40, 30, 20)).checks[1].text).toMatch(/room to cover more/);
    expect(gradePlans(four, plans({ ...good, a: c(30000, 0, 50000) }), price(161, 105, 50)).checks[2].text).toMatch(/Ray should stay at \$20,000.*No accident rider on Ray/);
    expect(gradePlans(four, plans({ a: good.a, b: good.b, c1: good.c1 }), price(161, 105, 50)).checks[2].text).toMatch(/leaves out Ella/);
    expect(gradePlans(four, emptyPlans(), price(0, 0, 0)).points).toBe(0);
    expect(limitsBroken(four, good)).toEqual([]);
  });
  const written = (over: Partial<Written> = {}): Written => ({ action: 'S', total: 105, forms: ['AG_2549_3', 'AG_2230'], blanks: {}, fixes: [],
    people: four.people.map(m => ({ key: m.key, name: `${m.last}, ${m.first}`.toUpperCase(), dob: m.dob, sex: m.sex, ntu: m.ntu, ...good[m.key]! })), ...over });
  it('grades the finished application', () => {
    expect(gradeWritten(four, good, written()).points).toBe(4);
    expect(gradeWritten(four, good, written({ action: 'T' })).points).toBe(2.5);
    expect(gradeWritten(four, good, written({ forms: ['AG_2549_3'] })).checks[1].text).toBe('Missing questionnaire: Diabetes.');
    expect(gradeWritten(four, good, written({ blanks: { AG_2230: 3 } })).checks[1].ok).toBe(false);
    const p = written().people;
    expect(gradeWritten(four, good, written({ people: p.slice(0, 3) })).checks[2].text).toMatch(/Ella is not on the application/);
    expect(gradeWritten(four, good, written({ people: [{ ...p[0], dob: '05/20/1986', ntu: false, life: 5000 }, ...p.slice(1)] })).checks).toMatchObject([{ ok: true }, { ok: true }, { ok: false }, { ok: false, text: 'Check Ray’s birth date, Ray’s tobacco answer.' }]);
  });
  it('tells them what to write, without a real person in sight', () => {
    expect(clientCard(four, 'Silver', good).goal).toContain('Ray $15,000 whole life, $25,000 term');
    expect(coverText(c(0))).toBe('nothing');
    for (const e of EXERCISES) {
      const all = e.facts.join(' ');
      for (const m of all.match(/\d{3}-\d{2}-\d{4}/g) ?? []) expect(m).toMatch(/^000-/);
      for (const m of all.match(/\(\d{3}\) \d{3}-\d{4}/g) ?? []) expect(m).toMatch(/555-01\d\d$/);
      for (const m of all.match(/[\w.]+@[\w.]+/g) ?? []) expect(m).toMatch(/@example\.com$/);
      expect(all).toContain('ABA 999000001');
    }
  });

  // The answer key against the practice eApp itself: its own underwriting rules, its own questionnaires, its own prices.
  const html = readFileSync('assets/eapp/eapp-practice.html', 'utf8');
  const box: Record<string, unknown> = { console, localStorage: { getItem: () => null, setItem() {}, removeItem() {} }, addEventListener() {}, setTimeout, document: { getElementById: () => null, addEventListener() {}, querySelectorAll: () => [], createElement: () => ({}) } };
  box.window = box; vm.createContext(box);
  for (const m of html.matchAll(/<script>([\s\S]*?)<\/script>/g)) { try { vm.runInContext(m[1], box); } catch { /* the screens need a browser; the rules and prices don't */ } }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { Core, Review, Exercise } = box as any;

  const SAY: Record<string, (q: Record<string, unknown>, f: Record<string, unknown>, sel: Record<string, unknown>, e: Exercise) => void> = {
    diabetes: (q, f, sel, e) => { const d = e.facts.join(' ').match(/Metformin (\d+) MG, (\d)/)!; f.q24a = 'Y'; sel.q24a = { a: [0] }; q.AG_2230 = { dx: '01/01/2020', oraldose: `METFORMIN ${d[1]} MG ${d[2]} X DAY`, reading: '130', hosp: 'N' }; },
    bp: (q, f, sel) => { f.q23 = 'Y'; sel.q23 = { a: [0] }; q.AG_2200 = { dx: '05/01/2018', reading: '126/80', hosp: 'N' }; },
    heart: (q, f, sel) => { f.q23 = 'Y'; sel.q23 = { a: [3] }; q.AG_2229 = { ha: 'Y' }; },
    mood: (q, f, sel) => { f.q24b = 'Y'; sel.q24b = { a: [1] }; q.AG_2252_4_R04 = { psych: 'Y', med: 'Y' }; },
    drug: (q, f, sel) => { f.q19 = 'Y'; f.q33 = 'Y'; f.q35 = 'Y'; sel.q19 = { a: [0] }; sel.q35 = { a: [0] }; q.AG_2199 = { mj12: true }; },
  };
  it.each(EXERCISES.map(e => [e.id, e] as const))('%s: the eApp agrees on trial or not, and on the questionnaires', (_id, e) => {
    const pkg = Core.newPackage(); pkg.w.state = e.state; pkg.f.q13 = 'Y';
    for (const m of e.people) { const [, ft, inch, lb] = m.about.match(/(\d)'(\d+)", (\d+) lbs/) ?? []; Object.assign(pkg.f, { [`${m.key}_name`]: `${m.last}, ${m.first}`, [`${m.key}_dob`]: m.dob, [`${m.key}_sex`]: m.sex, [`${m.key}_ntu`]: m.ntu, [`${m.key}_ssn`]: '000-00-0000', [`${m.key}_dl`]: 'X', [`${m.key}_ht`]: ft ? Number(ft) * 12 + Number(inch) : 60, [`${m.key}_wt`]: lb ?? 100 }); }
    for (const id of e.forms) SAY[id](pkg.q, pkg.f, pkg.sel, e);
    for (const q of Object.keys(pkg.sel)) Core.addForms(pkg, Core.popupForms(pkg, q));
    Core.recalc(pkg);
    expect(Review.review(pkg).recommended).toBe(e.cls);
    for (const q of QUESTIONNAIRES) expect(pkg.forms.includes(q.code)).toBe((e.forms as string[]).includes(q.id));
  });
  it.each(EXERCISES.map(e => [e.id, e] as const))('%s: full marks are possible inside the budget', (_id, e) => {
    const plan = (life: number, term: number, adb: number, kid: number): Plan => Object.fromEntries(e.people.map(m => [m.key, m.key[0] === 'c' ? c(kid) : c(Math.min(life, m.maxLife ?? life), term, m.noAdb ? 0 : adb)]));
    const ask = (p: Plan): Price => Exercise.price(e.people.map(m => ({ ...m, ...p[m.key] })), e.state);
    let best = 0;
    for (const [life, term, adb] of [[10000, 0, 0], [10000, 10000, 25000], [15000, 10000, 50000], [15000, 25000, 50000], [20000, 25000, 50000], [20000, 50000, 100000], [20000, 100000, 100000]] as const) {
      const p: Plans = { Gold: plan(life + 5000, term + 75000, adb, 15000), Silver: plan(life, term, adb, 10000), Bronze: plan(5000, 0, 0, 5000) };
      best = Math.max(best, gradePlans(e, p, Object.fromEntries(TIERS.map(t => [t, ask(p[t])])) as Record<Tier, Price>).points);
    }
    expect(best).toBe(3);
  });
  it('the price engine refuses what the eApp would', () => {
    const m = four.people[0];
    expect(Exercise.price([{ ...m, life: 0, term: 25000, adb: 0 }], 'FL').problems[0]).toMatch(/needs whole life first/);
    expect(Exercise.price([{ ...m, life: 500, term: 0, adb: 0 }], 'FL').problems).toHaveLength(1);
    expect(Exercise.price([{ ...m, life: 10000, term: 0, adb: 0 }], 'FL')).toMatchObject({ problems: [] });
  });
});
