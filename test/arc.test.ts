// Ask ARC search. The passages are made up.
import { describe, it, expect } from 'vitest';
import { buildIndex, retrieve, citedIn, terms, chunk } from '../src/arc/kb';

const docs = [
  { title: 'Life Insurance Underwriting: Automatic Trial List', text: 'All applicants who have the following will be automatically trialed.\nDiabetes on insulin: automatic trial, requires the Diabetic questionnaire.\nStroke within 2 years: trial.' },
  { title: 'Height & Weight Auto Decline Sheet', text: 'A man 5 ft 9 in over 260 pounds is an automatic decline.' },
  { title: '2026 Presidents Club', text: 'Qualify with 150,000 net ALP in the year.' },
];
describe('ARC search', () => {
  const ix = buildIndex(docs);
  it('finds the trial rule for insulin first', () => { expect(retrieve(ix, 'is an application trialed if they take insulin?')[0].title).toMatch(/Trial List/); });
  it('finds height and weight', () => { expect(retrieve(ix, 'weight limit 5 9 man')[0].title).toMatch(/Height/); });
  it('stems words', () => { expect(terms('trialed trials')).toEqual(['trial', 'trial']); });
  it('reads citations', () => { expect(citedIn('Trial [1]. Needs the form [1, 3] [9]', 3)).toEqual([1, 3]); });
  it('cuts long text into passages', () => { expect(chunk([{ title: 't', text: Array(50).fill('x'.repeat(100)).join('\n') }]).length).toBeGreaterThan(2); });
});
import { parseBuild } from '../src/arc/kb';
describe('height and weight', () => {
  it('reads common ways of typing a build', () => {
    expect(parseBuild("5'9 245 male 52")).toEqual({ inches: 69, lbs: 245, age: 52, sex: 'male' });
    expect(parseBuild('5 ft 4 in 190 lbs female')).toEqual({ inches: 64, lbs: 190, sex: 'female' });
    expect(parseBuild('6’ 210')).toEqual({ inches: 72, lbs: 210 });
    expect(parseBuild('is 5-11 and 300 pounds ok?')).toEqual({ inches: 71, lbs: 300 });
    expect(parseBuild('Is an application trialed if they take insulin?')).toBeNull();
  });
});
import { rankTeam, objectionDocs } from '../src/coach/teamRebuttals';
import { OBJECTIONS_LIBRARY, objectionFor, METHODS } from '../src/coach/objections';
describe('objection library', () => {
  it('every response names a known method', () => { for (const o of OBJECTIONS_LIBRARY) for (const r of o.responses) expect(METHODS[r.method]).toBeTruthy(); });
  it('maps transcript labels and words to an objection', () => {
    expect(objectionFor('Need to talk to spouse')?.id).toBe('spouse');
    expect(objectionFor('Other', 'I have to ask my wife')?.id).toBe('spouse');
    expect(objectionFor('Money is tight')?.id).toBe('price');
  });
  it('ranks what closed for the team first', () => {
    const ex = (said: string, result: 'saved' | 'lost') => ({ objection: 'Need to talk to spouse', contactSaid: 'my wife', agentSaid: said, result });
    const t = rankTeam([
      { agent: 'a', at: 1, tags: { presOutcome: 'No sale', exchanges: [ex('Okay, call me back', 'lost')] } as never },
      { agent: 'b', at: 2, tags: { presOutcome: 'Sold', exchanges: [ex('Is she home? Let us bring her in', 'saved')] } as never },
    ]);
    const s = t.find(x => x.id === 'spouse')!;
    expect(s.heard).toBe(2); expect(s.best[0].agent).toBe('b'); expect(s.best.length).toBe(1);
    expect(objectionDocs(t).find(d => d.title.includes('spouse'))!.text).toContain('Is she home?');
  });
});

import { answerParts } from '../src/arc/kb';
describe('answerParts', () => {
  it('splits verdict, main and more', () => {
    const p = answerParts('VERDICT: Auto-Trial\nInsulin is a trial [1].\n- Reason [1]\nMORE\nExtra detail');
    expect(p.verdict).toBe('Trial'); expect(p.main).toBe('Insulin is a trial [1].\n- Reason [1]'); expect(p.more).toBe('Extra detail');
  });
  it('leaves plain answers alone', () => {
    const p = answerParts('"Say this."\n- why');
    expect(p.verdict).toBeUndefined(); expect(p.more).toBe(''); expect(p.main).toBe('"Say this."\n- why');
  });
  it('reads Standard and Need more info', () => {
    expect(answerParts('VERDICT: Standard\nok').verdict).toBe('Standard');
    expect(answerParts('VERDICT: **Need more info**\nask').verdict).toBe('Need more info');
  });
});

import { splitNext } from '../src/arc/kb';
describe('splitNext', () => {
  it('takes the follow-up questions off the end', () => {
    const r = splitNext('VERDICT: Trial\nInsulin is a trial [1].\nNEXT: Which questionnaire? | What about metformin? | Can I add riders?');
    expect(r.text).toBe('VERDICT: Trial\nInsulin is a trial [1].');
    expect(r.next).toEqual(['Which questionnaire?', 'What about metformin?', 'Can I add riders?']);
  });
  it('leaves answers without one alone', () => { expect(splitNext('Plain answer').next).toEqual([]); });
});

import { buildIndex as bi2, coreChunks as cc2, retrieve as rt2 } from '../src/arc/kb';
describe('core sheets and rare words', () => {
  const docs = [
    { title: 'Height & Weight _Auto Decline Sheet', text: 'Asthma X X X\nHIV/AIDS – positive test X X X' },
    { title: 'Simon Arias: decline the excuses', text: 'trial and error' },
    ...Array.from({ length: 40 }, (_, i) => ({ title: `Auto Trial List part ${i}`, text: `trial trial trial medication list ${i} insulin trial` })),
  ];
  const ix = bi2(docs);
  it('picks the decline and trial sheets, not Simon Arias', () => {
    const titles = cc2(ix).map(c => c.title);
    expect(titles).toContain('Height & Weight _Auto Decline Sheet');
    expect(titles.some(t => t.startsWith('Simon'))).toBe(false);
  });
  it('a rare word brings its passage first', () => {
    expect(rt2(ix, 'is hiv a trial', 3)[0].text).toContain('HIV');
  });
});

import { pack, unpack, closeness, unit, fuse } from '../src/arc/vectors';
describe('meaning search parts', () => {
  it('packs and compares fingerprints', () => {
    const a = pack([1, 0, 0]), b = pack([0.9, 0.1, 0]);
    expect(closeness(unit([1, 0, 0]), unpack(a))).toBeCloseTo(1, 1);
    expect(closeness(unit([0, 1, 0]), unpack(b))).toBeLessThan(0.3);
  });
  it('fuses two rankings', () => { expect(fuse([[1, 2, 3], [3, 1, 4]])[0]).toBe(1); });
  it('meaning finds a passage with no shared words', () => {
    const ix = bi2([{ title: 'Diabetes', text: 'diabetes mellitus rules' }, { title: 'Other', text: 'commission bonus' }]);
    ix.vecs = [unpack(pack([1, 0])), unpack(pack([0, 1]))];
    expect(rt2(ix, 'my sugar is high', 1, 30000, unit([1, 0]))[0].title).toBe('Diabetes');
  });
});

import { passagesText as pt3, chunk as ch3, buildIndex as bi3, coreChunks as cc3 } from '../src/arc/kb';
describe('source kinds', () => {
  it('labels each passage with where it came from', () => {
    const t = pt3([{ doc: 0, title: 'Automatic Trial List', text: 'Insulin', from: 'd' }, { doc: 1, title: 'Trials video', text: 'x', from: 'w' }]);
    expect(t).toContain('[1] Source: Automatic Trial List (ARCbot underwriting library)');
    expect(t).toContain("[2] Source: Trials video (50 Mil God's Way training)");
  });
  it('core sheets come only from ARCbot and George', () => {
    const ix = bi3([{ title: 'Automatic Trial List', text: 'Insulin is a trial.', from: 'd' }, { title: 'Automatic trial cheat sheet', text: 'HBP and diabetes trial.', from: 'w' }]);
    expect(cc3(ix).map(c => c.from)).toEqual(['d']);
    expect(ch3([{ title: 'A', text: 'b', from: 'f' }])[0].from).toBe('f');
  });
});

import { answerCard, cardOutcome } from '../src/arc/kb';
describe('answer card', () => {
  const t = `VERDICT: Need more info\nLIKELY: Standard\nOzempic alone doesn't trial him [1].\nLIMITS: $20,000 face amount max [2] | No ADB, WOP or GIO riders [2]\n- A bullet\nDECIDE: What is the pill? || Metoprolol => Standard || Nadolol => Trial || Doesn't know => ?\nDECIDE: Heart attack when? || Never => Standard || Last 6 months => Decline\nTRIAL IF:\n- Nadolol [1]\nDECLINE IF:\n- Angina in 6 months [4]\nMORE\nmore text`;
  it('splits the pieces', () => {
    const c = answerCard(t);
    expect(c.verdict).toBe('Need more info'); expect(c.likely).toBe('Standard');
    expect(c.lead).toBe("Ozempic alone doesn't trial him [1].");
    expect(c.limits).toEqual(['$20,000 face amount max [2]', 'No ADB, WOP or GIO riders [2]']);
    expect(c.decide[0]).toEqual({ q: 'What is the pill?', opts: [{ t: 'Metoprolol', v: 'Standard' }, { t: 'Nadolol', v: 'Trial' }, { t: "Doesn't know", v: null }] });
    expect(c.rules.trial).toEqual(['Nadolol [1]']); expect(c.rules.decline).toEqual(['Angina in 6 months [4]']);
    expect(c.body).toBe('- A bullet'); expect(c.more).toBe('more text');
  });
  it('moves the meter with the picks', () => {
    const c = answerCard(t);
    expect(cardOutcome(c, {})).toEqual({ at: 'Standard', settled: false });
    expect(cardOutcome(c, { 0: 1 })).toEqual({ at: 'Trial', settled: false });
    expect(cardOutcome(c, { 0: 0, 1: 0 })).toEqual({ at: 'Standard', settled: true });
    expect(cardOutcome(c, { 1: 1 })).toEqual({ at: 'Decline', settled: true });
  });
  it('old answers still read', () => {
    const c = answerCard('VERDICT: Trial\nInsulin is a trial [1].\n- why');
    expect(c.lead).toBe('Insulin is a trial [1].'); expect(cardOutcome(c, {})).toEqual({ at: 'Trial', settled: true });
  });
});
