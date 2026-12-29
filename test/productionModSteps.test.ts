// The MOD steps on the live Production page (T-030, Part 1). Made-up people only.
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { dayOf } from '../src/productionPilot/basics';
import { changesBetween, Command, replay, run, takeBack, type Change } from '../src/productionPilot/commands';
import { emptyDoc, KINDS, peopleOf, type Doc, type Item } from '../src/productionPilot/doc';
import { codNow, draftStale, modNow, namesRef, suggestNote, unsettled } from '../src/productionPilot/mod';
import { closesFrom, saleFacts } from '../src/productionPilot/sales';
import { addsUp, readBackup, readDoc } from '../src/productionPilot/shape';
import { mark } from '../src/productionPilot/basics';
import { buildPilot, heldOf } from '../src/productionPilot/view';
import type { SaleRecord } from '../src/rules/results';

const TZ = 'America/New_York', AT = Date.parse('2027-01-14T10:20:00-05:00'), DAY = '2027-01-14';
const sale = (at: string, contactId: string, first: string, last: string): SaleRecord => ({ at: Date.parse(`${at}:00-05:00`), contactId, alpType: 'Standard', alp: 1_200, monthly: 100, wholeLife: 0, adb: 0, email: '', note: '', calledInto: false, who: { first, last, phone: '', company: '', list: '' } });
const SALES = [sale('2027-01-05T14:00', 'demo-a', 'Warren', 'Ashby'), sale('2027-01-06T12:00', 'demo-b', 'Nora', 'Quill')];
const [WARREN, NORA] = SALES.map(s => `${s.contactId}|${s.at}|p`);

function desk() {
  let doc: Doc = emptyDoc(), n = 0, now = AT; const log: { changes: Change[] }[] = [], facts = saleFacts(SALES).facts;
  const ctx = () => { const cs = closesFrom(facts, doc, TZ); return { now, today: dayOf(now, TZ), people: peopleOf(cs), held: heldOf(cs), newId: `id-${++n}` }; };
  const no = (x: Command) => { const r = run(doc, Command.parse(x), ctx()); return r.ok ? null : r.error; };
  const go = (x: Command) => { const c = ctx(), r = run(doc, Command.parse(x), c); if (!r.ok) throw new Error(r.error); log.push({ changes: changesBetween(doc, r.doc) }); doc = r.doc; return c.newId; };
  return { go, no, log, get doc() { return doc; }, set day(d: string) { now = Date.parse(`${d}T10:00:00-05:00`); }, pilot: () => buildPilot({ doc, facts, unreadable: 0, now, tz: TZ }), item: (id: string) => doc.items[id],
    next: (id: string) => { const i = doc.items[id]; return modNow(doc, i, i.insuredId === WARREN ? 'Warren Ashby' : 'Nora Quill', dayOf(now, TZ)); } };
}
type D = ReturnType<typeof desk>;
type Of<K extends Command['do']> = Extract<Command, { do: K }>;
const policy = (d: D, number: string, insuredId = WARREN) => d.go({ do: 'policy', number, app: '', writer: '', insuredId, zeros: true });
const mod = (d: D, policyId: string | null, x: Partial<Of<'item'>> = {}) => d.go({ do: 'item', kind: 'mod', insuredId: WARREN, policyId, who: '', ref: '20418', text: 'Rated. Collect the difference', opened: '2027-01-12', due: '2027-01-20', ...x });
const ask = (id: string, policyId: string | null, x: Partial<Of<'modAsk'>> = {}): Command => ({ do: 'modAsk', id, need: 'cod', amount: 21_240, policyId, ...x });
const letter = (id: string, x: Partial<Of<'modLetter'>> = {}): Command => ({ do: 'modLetter', id, policy: 'DEMO-0115', insured: 'Warren Ashby', ref: '20418', need: 'cod', amount: 21_240, due: '2027-01-20', same: false, ...x });
const cod = (id: string, x: Partial<Of<'modCod'>> = {}): Command => ({ do: 'modCod', id, status: 'pending', statusDay: DAY, accepted: true, callDay: DAY, who: 'Warren', relation: 'Insured', recode: 'none', bank: 'none', ...x });
const sent = (id: string, step: 'arc' | 'note', x: Partial<Of<'modSent'>> = {}): Command => ({ do: 'modSent', id, step, day: DAY, ref: step === 'arc' ? 'ARC-778' : '', sure: true, check: '2027-01-16', anyway: false, ...x });
const draft = (id: string, text: string): Command => ({ do: 'modDraft', id, text });
/** A COD MOD with everything ready to submit. */
function ready(d = desk()) { const p = policy(d, 'DEMO-0115'), id = mod(d, p); d.go(ask(id, p)); d.go(letter(id)); d.go(cod(id)); return { d, p, id }; }
/** The same one, through ARC and Impact, waiting on home office. */
function through(d = desk()) { const r = ready(d); d.go(sent(r.id, 'arc')); d.go(draft(r.id, suggestNote(d.item(r.id)))); d.go(sent(r.id, 'note')); return r; }

describe('a COD, start to finish', () => {
  it('walks one step at a time and only home office closes it', () => {
    const d = desk(), p = policy(d, 'DEMO-0115'), id = mod(d, p), seen: string[] = [], look = () => seen.push(d.next(id).next);
    look(); d.go(ask(id, p)); look(); d.go(letter(id)); look(); d.go(cod(id)); look(); d.go(sent(id, 'arc')); look();
    expect(d.item(id).state).toBe('open');   // a receipt is not an answer, and the note is still to do
    d.go(draft(id, suggestNote(d.item(id)))); look(); d.go(sent(id, 'note')); look();
    expect(seen).toEqual(['ask', 'letter', 'cod', 'arc', 'draft', 'note', 'wait']);
    expect(d.item(id)).toMatchObject({ state: 'waiting', reply: { what: 'COD submitted in ARC, note added in Impact', check: '2027-01-16' }, answer: null });
    expect(d.no({ do: 'itemDone', id, day: DAY, proof: 'ARC confirmation', carrier: false })).toMatch(/home office confirmed/);
    d.go({ do: 'itemDone', id, day: DAY, proof: 'MOD shows Completed', carrier: true });
    expect(d.next(id).next).toBe('done');
  });
  it('starts the note with the ARC confirmation, and holds a note that lost it', () => {
    const { d, id } = ready(); d.go(sent(id, 'arc'));
    expect(suggestNote(d.item(id))).toBe('C.O.D. delivery submitted through ARC on Jan 14. Confirmation ARC-778. Amount due $212.40. Please confirm this requirement.');
    d.go(draft(id, 'All done, thanks')); expect(d.next(id)).toMatchObject({ next: 'draft', holds: [expect.stringMatching(/ARC-778/)] });
    expect(d.no(sent(id, 'note'))).toMatch(/ARC-778/);
  });
  it('never takes the note first, or a COD with no number as confirmed', () => {
    const { d, id } = ready();
    expect(d.no(sent(id, 'note', { anyway: true }))).toMatch(/COD first/);
    expect(d.no(sent(id, 'arc', { ref: ' ' }))).toMatch(/confirmation number/);
  });
  it('changes nothing but the item itself', () => {
    const { d } = through(), touched = new Set(d.log.slice(2).flatMap(h => h.changes.map(c => c.part)));
    expect([...touched]).toEqual(['items']);
  });
});

describe('the letter', () => {
  const wrong = (x: Partial<Of<'modLetter'>>) => { const d = desk(), p = policy(d, 'DEMO-0115'), id = mod(d, p); d.go(ask(id, p)); d.go(letter(id, x)); return d.next(id); };
  it.each([
    ['policy', { policy: 'DEMO-0116' }, /policy DEMO-0116/], ['leading zeros', { policy: '0DEMO-0115' }, /policy 0DEMO/], ['insured', { insured: 'June Ashby' }, /June Ashby/], ['MOD', { ref: '20419' }, /MOD 20419/],
    ['need', { need: 'rt99' }, /RT99/], ['amount', { amount: 21_200 }, /\$212 due/], ['missing amount', { amount: null }, /no amount/], ['deadline', { due: '2027-01-19' }, /Jan 19/], ['missing deadline', { due: null }, /no Complete By/],
  ] as const)('is held for a different %s', (_, x, says) => { const n = wrong(x); expect(n.next).toBe('fix'); expect(n.holds).toHaveLength(1); expect(n.holds[0]).toMatch(says); });
  it('ignores capitals and spacing in the name', () => { expect(wrong({ insured: 'WARREN  ASHBY' }).next).toBe('cod'); });
  it('accepts another spelling only once George confirms the person, and only for that person', () => {
    const d = desk(), p = policy(d, 'DEMO-0115'), id = mod(d, p); d.go(ask(id, p)); d.go(letter(id, { insured: 'W. T. Ashby', same: true }));
    expect(d.next(id).next).toBe('cod');
    d.go({ do: 'policyLink', id: p, insuredId: NORA });
    expect(d.next(id)).toMatchObject({ next: 'fix', holds: [expect.stringMatching(/W\. T\. Ashby.*Nora Quill/)] });
  });
  it('is checked again when the MOD itself changes', () => {
    const { d, id } = ready(); expect(d.next(id).next).toBe('arc');
    d.go({ do: 'itemEdit', id, text: 'Rated', ref: '20418', due: '2027-01-18', insuredId: WARREN });
    expect(d.next(id)).toMatchObject({ next: 'fix', holds: [expect.stringMatching(/Jan 20.*Jan 18/)] });
  });
  it('does not need the MOD to show an amount', () => { const d = desk(), p = policy(d, 'DEMO-0115'), id = mod(d, p); d.go(ask(id, p, { amount: null })); d.go(letter(id)); expect(d.next(id).next).toBe('cod'); });
  it('holds a MOD with no policy, and never picks one up by itself', () => {
    const d = desk(), id = mod(d, null); policy(d, 'DEMO-0115'); d.go(ask(id, null)); d.go(letter(id));
    expect(d.item(id).policyId).toBeNull(); expect(d.next(id).holds).toEqual(['This MOD is not tied to a policy yet.']);
    const other = policy(d, 'DEMO-0200', NORA); expect(d.no(ask(id, other))).toMatch(/someone else/);
  });
});

describe('the COD checklist', () => {
  it.each([
    ['issued', { status: 'issued' }, /not pending/], ['not checked', { status: '', statusDay: null }, /still pending/], ['checked on another day', { statusDay: '2027-01-13' }, /Jan 13/], ['not accepted', { accepted: false }, /accepted/],
    ['no call', { who: '' }, /spoke with/], ['no relationship', { relation: '' }, /related/], ['recode form', { recode: 'missing' }, /recode/], ['bank form', { bank: 'missing' }, /bank/],
  ] as const)('holds when %s', (_, x, says) => {
    const { d, id } = ready(); d.go(cod(id, x));
    expect(d.next(id).holds).toHaveLength(1); expect(d.next(id).holds[0]).toMatch(says); expect(d.no(sent(id, 'arc'))).toMatch(/Not ready yet/);
  });
  it('asks for the pending check again the next day', () => { const { d, id } = ready(); d.day = '2027-01-15'; expect(d.next(id)).toMatchObject({ next: 'cod', holds: [expect.stringMatching(/Check again/)] }); });
  it('holds when the amount changed after the client accepted it', () => {
    const { d, p, id } = ready(); d.go(ask(id, p, { amount: 25_000 })); d.go(letter(id, { amount: 25_000 }));
    expect(d.next(id).holds).toEqual(['The amount due is now $250. The client accepted $212.40.']);
  });
  it('still records a COD that was already submitted, and keeps what was missing', () => {
    const { d, id } = ready(); d.go(cod(id, { who: '' }));
    d.go(sent(id, 'arc', { anyway: true }));
    expect(codNow(d.item(id))!.skipped).toEqual([expect.stringMatching(/spoke with/)]);
  });
  it('refuses days that have not happened', () => { const { d, id } = ready(); expect(d.no(cod(id, { callDay: '2027-01-15' }))).toMatch(/future/); expect(d.no(sent(id, 'arc', { day: '2027-01-15' }))).toMatch(/future/); });
});

describe('a step that may have gone through', () => {
  const lost = () => { const r = ready(); r.d.go(sent(r.id, 'arc', { sure: false, ref: '' })); return r; };
  it('blocks another one until George says what ARC shows, even if he insists', () => {
    const { d, id } = lost();
    expect(d.next(id).next).toBe('find'); expect(d.no(sent(id, 'arc'))).toMatch(/may have gone through/); expect(d.no(sent(id, 'arc', { anyway: true }))).toMatch(/may have gone through/); expect(d.no(sent(id, 'note', { anyway: true }))).toMatch(/may have gone through/);
    expect(d.no({ do: 'itemReply', id, day: DAY, what: 'Did it', check: null })).toMatch(/not sure about/);
    expect(d.pilot().todo.find(r => r.key === id)!.warn).toMatch(/before sending another/);
  });
  it('counts once it is found, with its number', () => {
    const { d, id } = lost(), s = unsettled(d.item(id))!.id, found = { do: 'modFound', id, sent: s, day: DAY, went: true, ref: '', proof: 'ARC email copy', check: null } as const;
    expect(d.no(found)).toMatch(/confirmation number/); d.go({ ...found, ref: 'ARC-900' });
    expect(codNow(d.item(id))!.ref).toBe('ARC-900'); expect(d.next(id).next).toBe('draft'); expect(d.no({ ...found, ref: 'ARC-901' })).toMatch(/already settled/); expect(d.no(sent(id, 'arc', { ref: 'ARC-901', anyway: true }))).toMatch(/already confirmed/);
  });
  it('can be sent again only after it is known not to have gone through', () => {
    const { d, id } = lost(); d.go({ do: 'modFound', id, sent: unsettled(d.item(id))!.id, day: DAY, went: false, ref: '', proof: 'ARC has no record', check: null });
    expect(d.next(id).next).toBe('arc'); d.go(sent(id, 'arc')); expect(d.item(id).mod!.sent.map(s => s.state)).toEqual(['no', 'sure']);
  });
  it('works the same for the Impact note', () => {
    const { d, id } = ready(); d.go(sent(id, 'arc')); d.go(draft(id, 'Confirmation ARC-778')); d.go(sent(id, 'note', { sure: false }));
    expect(d.item(id).state).toBe('open'); expect(d.next(id).next).toBe('find');
    d.go({ do: 'modFound', id, sent: unsettled(d.item(id))!.id, day: DAY, went: true, ref: '', proof: 'It is in Notes/Call History', check: '2027-01-16' }); expect(d.item(id).state).toBe('waiting');
  });
});

describe('when home office asks for more', () => {
  const again = () => { const r = through(); r.d.go({ do: 'itemOpen', id: r.id, day: DAY, why: 'They sent a corrected letter', due: '2027-01-22' }); return r; };
  it('starts a new round with a new letter, and keeps the COD that already went in', () => {
    const { d, p, id } = again(), m = d.item(id).mod!;
    expect(m).toMatchObject({ round: 2, need: null, amount: null, letter: null, cod: null, draft: '' }); expect(m.sent).toHaveLength(2); expect(d.item(id).past.some(h => h.what.startsWith('Letter 1: COD, $212.40 due'))).toBe(true);
    d.go(ask(id, p)); d.go(letter(id, { due: '2027-01-22' })); expect(d.next(id).next).toBe('draft'); expect(d.no(sent(id, 'arc', { ref: 'ARC-2', anyway: true }))).toMatch(/ARC-778/);
  });
  it('asks what home office said when the amount changed after the COD', () => {
    const { d, p, id } = again(); d.go(ask(id, p, { amount: 30_000 })); d.go(letter(id, { amount: 30_000, due: '2027-01-22' }));
    expect(d.next(id).next).toBe('amount');
    const keep = structuredClone(d.doc);
    d.go({ do: 'modCodAgain', id, day: DAY, stands: true, proof: 'Policy Issue said the first one covers it' }); expect(d.next(id).next).toBe('draft');
    d.go(ask(id, p, { amount: 31_000 })); d.go(letter(id, { amount: 31_000, due: '2027-01-22' })); expect(d.next(id).next).toBe('amount');   // good for that one amount only
    expect(keep.items[id].mod!.sent[0].stands).toBeNull();
  });
  it('takes a second COD only after home office asked for one', () => {
    const { d, p, id } = again(); d.go(ask(id, p)); d.go(letter(id, { due: '2027-01-22' }));
    d.go({ do: 'modCodAgain', id, day: DAY, stands: false, proof: 'They voided the first one' }); expect(d.next(id).next).toBe('cod');
    d.go(cod(id)); d.go(sent(id, 'arc', { ref: 'ARC-900' })); expect(codNow(d.item(id))!.ref).toBe('ARC-900');
  });
});

describe('other MODs and items already saved', () => {
  it('a note-only MOD needs the letter and the note, never a COD', () => {
    const d = desk(), p = policy(d, 'DEMO-0115'), id = mod(d, p, { mod: { need: 'note', amount: null } });
    expect(d.next(id).next).toBe('letter'); d.go(letter(id, { need: 'note', amount: null })); expect(d.no(cod(id))).toMatch(/not ask for a COD/); expect(d.no(sent(id, 'arc'))).toMatch(/not ask for a COD/);
    d.go(draft(id, 'Client confirmed the address')); d.go(sent(id, 'note')); expect(d.item(id)).toMatchObject({ state: 'waiting', reply: { what: 'Note added in Impact' } });
  });
  it('a MOD saved before the steps existed keeps working as it did', () => {
    const d = desk(), id = mod(d, null); expect('mod' in d.item(id)).toBe(false);
    d.go({ do: 'itemReply', id, day: DAY, what: 'Answered in the MOD', check: null }); expect(d.item(id).state).toBe('waiting');
    d.go({ do: 'itemOpen', id, day: DAY, why: 'More', due: null }); expect('mod' in d.item(id)).toBe(false); expect(readDoc(JSON.parse(JSON.stringify(d.doc)))).not.toBeNull();
  });
  it.each(['amendment', 'both', 'rt99', 'unsure'] as const)('%s is still finished by hand', need => {
    const d = desk(), p = policy(d, 'DEMO-0115'), id = mod(d, p); d.go(ask(id, p, { need })); expect(d.next(id).next).toBe(need === 'unsure' ? 'ask' : 'hand');
    d.go({ do: 'itemReply', id, day: DAY, what: 'Sent back signed', check: null }); expect(d.item(id).state).toBe('waiting');
  });
  it('a stepped MOD can\u2019t skip to Waiting, but home office can close it at any point', () => {
    const { d, id } = ready(); expect(d.no({ do: 'itemReply', id, day: DAY, what: 'Did it', check: null })).toMatch(/own step/); d.go({ do: 'itemDone', id, day: DAY, proof: 'Completed', carrier: true }); expect(d.item(id).state).toBe('done');
    expect(d.no(letter(id))).toMatch(/already closed/);
  });
  it('steps belong to MODs only, and two MODs never share them', () => {
    const { d, p, id } = ready(), two = mod(d, p, { ref: '20500' }), other = d.go({ do: 'item', kind: 'delivery', insuredId: WARREN, policyId: p, who: '', ref: '1', text: 'Sign', opened: null, due: null });
    expect(d.no(ask(other, p))).toMatch(/Only a MOD/); expect(d.no({ do: 'item', kind: 'note', insuredId: WARREN, policyId: p, who: '', ref: '9', text: 'x', opened: null, due: null, mod: { need: 'cod', amount: null } })).toMatch(/Only a MOD/);
    d.go(sent(id, 'arc')); expect(d.next(two).next).toBe('ask'); expect(d.item(two).mod).toBeUndefined();
  });
  it('one ARC number can\u2019t be used on two policies', () => {
    const { d, id } = ready(), p = policy(d, 'DEMO-0300', NORA), two = mod(d, p, { insuredId: NORA, ref: '30001' }); d.go(sent(id, 'arc'));
    d.go(ask(two, p)); d.go(letter(two, { policy: 'DEMO-0300', insured: 'Nora Quill', ref: '30001' })); d.go(cod(two)); expect(d.no(sent(two, 'arc', { ref: 'arc-778' }))).toMatch(/another policy/);
  });
});

describe('a step stays with the policy, person and MOD number it was recorded for', () => {
  const B = { policy: 'DEMO-0116' }, owner = (id: string, here: boolean): Command => ({ do: 'modOwner', id, day: DAY, here, proof: 'Looked it up in ARC' });
  /** The COD went in for DEMO-0115, then the MOD is put on DEMO-0116 with a matching letter for the same amount. */
  const moved = (r = ready(), arc: Partial<Of<'modSent'>> = {}) => { r.d.go(sent(r.id, 'arc', arc)); const p2 = policy(r.d, 'DEMO-0116'); r.d.go(ask(r.id, p2)); r.d.go(letter(r.id, B)); return { ...r, p2 }; };
  it('does not count one policy\u2019s COD for another', () => {
    const { d, id } = moved(); expect(codNow(d.item(id))).toBeNull(); expect(d.next(id).next).toBe('moved');
    for (const x of [sent(id, 'arc', { ref: 'ARC-900', anyway: true }), sent(id, 'note', { anyway: true }), cod(id), { do: 'modCodAgain', id, day: DAY, stands: false, proof: 'x' } as Command]) expect(d.no(x)).toMatch(/for this MOD or the one before/);
    expect(d.pilot().todo.find(r => r.key === id)!.warn).toMatch(/your COD was for this MOD/); expect(d.item(id).mod!.sent[0]).toMatchObject({ ref: 'ARC-778', owner: { policy: 'DEMO-0115', insured: 'Warren Ashby', ref: '20418' } });
  });
  it('needs its own checklist and COD when the first one was for the other policy, and keeps the first', () => {
    const { d, id } = moved(); d.go(owner(id, false)); expect(d.next(id)).toMatchObject({ next: 'cod', holds: ['Fill in the COD checklist.'] });
    d.go(cod(id)); expect(d.no(sent(id, 'arc'))).toMatch(/already saved here for policy DEMO-0115/); d.go(sent(id, 'arc', { ref: 'ARC-900' }));
    expect(d.item(id).mod!.sent.map(s => [s.ref, s.owner.policy, s.state])).toEqual([['ARC-778', 'DEMO-0115', 'sure'], ['ARC-900', 'DEMO-0116', 'sure']]); expect(codNow(d.item(id))!.ref).toBe('ARC-900');
    expect(suggestNote(d.item(id))).toContain('ARC-900');
  });
  it('counts once George says the details were wrong before, and keeps what it said first', () => {
    const { d, id } = moved(); d.go(owner(id, true)); expect(d.next(id).next).toBe('draft');
    expect(codNow(d.item(id))).toMatchObject({ ref: 'ARC-778', owner: { policy: 'DEMO-0116' }, moved: [{ from: { policy: 'DEMO-0115' }, proof: 'Looked it up in ARC' }] }); expect(d.no(owner(id, true))).toMatch(/already for this MOD/);
  });
  it('counts again by itself when the MOD goes back, so nothing is sent twice', () => {
    const { d, p, id } = moved(); d.go(owner(id, false)); d.go(ask(id, p)); d.go(letter(id));
    expect(codNow(d.item(id))!.ref).toBe('ARC-778'); expect(d.next(id).next).toBe('draft'); expect(d.no(sent(id, 'arc', { ref: 'ARC-900', anyway: true }))).toMatch(/already confirmed/);
  });
  it('holds a COD that may have gone through, and does not move it once it is found', () => {
    const { d, id } = moved(ready(), { sure: false, ref: '' }); expect(d.next(id).next).toBe('find'); expect(d.no(owner(id, true))).toMatch(/may have gone through/);
    d.go({ do: 'modFound', id, sent: unsettled(d.item(id))!.id, day: DAY, went: true, ref: 'ARC-778', proof: 'ARC email copy', check: null }); expect(codNow(d.item(id))).toBeNull(); expect(d.next(id).next).toBe('moved');
  });
  it('asks for the checklist again when the MOD moves before the COD', () => {
    const { d, id } = ready(), p2 = policy(d, 'DEMO-0116'); d.go(ask(id, p2)); d.go(letter(id, B));
    expect(d.next(id)).toMatchObject({ next: 'cod', holds: [expect.stringMatching(/checklist was for policy DEMO-0115/)] }); expect(d.no(sent(id, 'arc'))).toMatch(/Not ready yet/);
  });
  it('also notices another MOD number, and the policy moving to another person', () => {
    const a = ready(); a.d.go(sent(a.id, 'arc')); a.d.go({ do: 'itemEdit', id: a.id, text: 'Rated', ref: '20999', due: '2027-01-20', insuredId: WARREN }); a.d.go(letter(a.id, { ref: '20999' })); expect(a.d.next(a.id).next).toBe('moved');
    const b = ready(); b.d.go(sent(b.id, 'arc')); b.d.go({ do: 'policyLink', id: b.p, insuredId: NORA }); b.d.go(letter(b.id, { insured: 'Nora Quill' })); expect(b.d.next(b.id).next).toBe('moved');
    b.d.go({ do: 'policyLink', id: b.p, insuredId: null }); expect(b.d.no(owner(b.id, true))).toMatch(/person and policy first/);
  });
  it('is not fooled by capitals or spaces in the MOD number', () => { const d = desk(), p = policy(d, 'DEMO-0115'), id = mod(d, p, { ref: 'M 20418' }); d.go(ask(id, p)); d.go(letter(id, { ref: 'M 20418' })); d.go(cod(id)); d.go(sent(id, 'arc')); d.go({ do: 'itemEdit', id, text: 'Rated', ref: 'm  20418', due: '2027-01-20', insuredId: WARREN }); expect(codNow(d.item(id))).not.toBeNull(); });
  it('stops waiting on home office when the MOD moves, and waits again if it moves back', () => {
    const { d, p, id } = through(), p2 = policy(d, 'DEMO-0116'); d.go(ask(id, p2)); expect(d.item(id)).toMatchObject({ state: 'open', reply: null }); expect(d.item(id).past.at(-1)!.what).toMatch(/COD submitted in ARC/); expect(d.next(id).next).toBe('moved');
    expect(readDoc(JSON.parse(JSON.stringify(d.doc)))).not.toBeNull(); d.go(ask(id, p)); expect(d.item(id).state).toBe('waiting');
  });
  it('waits again once both are confirmed for the new policy and its letter matches', () => {
    const { d, id } = through(), p2 = policy(d, 'DEMO-0116'); d.go(ask(id, p2)); d.go(owner(id, true)); expect(d.next(id).next).toBe('fix'); expect(d.no(sent(id, 'note'))).toBeTruthy(); d.go(letter(id, B)); expect(d.item(id).state).toBe('waiting');
  });
  it('asks even if an older version of the page moved it and left it waiting', () => {
    const { d, id } = through(), p2 = policy(d, 'DEMO-0116'); d.doc.items[id].policyId = p2;
    expect(d.item(id).state).toBe('waiting'); expect(d.next(id).next).toBe('moved'); expect(d.pilot().waiting[0].warn).toMatch(/for this MOD or the one before/);
    d.go(owner(id, false)); expect(d.item(id)).toMatchObject({ state: 'open', reply: null });
  });
  it('works the same for a note-only MOD', () => {
    const d = desk(), p = policy(d, 'DEMO-0115'), id = mod(d, p, { mod: { need: 'note', amount: null } }), p2 = policy(d, 'DEMO-0116'), n = { need: 'note', amount: null } as const; d.go(letter(id, n)); d.go(draft(id, 'Address confirmed')); d.go(sent(id, 'note'));
    d.go(ask(id, p2, n)); d.go(letter(id, { ...n, ...B })); expect(d.next(id).next).toBe('moved'); d.go(owner(id, false)); expect(d.next(id).next).toBe('draft'); expect(d.item(id).mod!.draft).toBe('');
  });
  it('can\u2019t change what a waiting MOD asks for without opening it again', () => { const { d, p, id } = through(); expect(d.no(ask(id, p, { amount: 30_000 }))).toMatch(/open it again first/); expect(d.no(ask(id, p, { need: 'note' }))).toMatch(/open it again first/); });
  it('takes back cleanly, and the history still adds up', () => { const { d, id } = moved(), before = structuredClone(d.doc); d.go(owner(id, true)); expect(takeBack(d.doc, d.log.at(-1)!.changes)).toMatchObject({ ok: true, doc: before }); expect(replay(d.log)).toEqual(d.doc); });
});

describe('the confirmation number in the note', () => {
  it.each(['ARC-7789', 'ARC-77', 'XARC-778', 'ARC-778-2', '2-ARC-778', 'ARC-778/2', 'ARC-778_B', 'ARC-778.5', 'ARC-778+2', '2+ARC-778', 'ARC-778.A', 'A.ARC-778', 'ARC-778(2)', 'ARC-778:B', 'ARC-778#2', 'ARC-778*2', 'ARC-778&2', 'ARC-778~2', 'ARC-778=A', 'ARC-778\u200b2', 'ARC-778\u22122', 'ARC-778.Please', 'ARC 778', '', 'ARC'])('%s is not ARC-778', t => { expect(namesRef(`Confirmation ${t}`, 'ARC-778')).toBe(false); });
  it.each(['Confirmation ARC-778.', 'arc-778', '(ARC-778)', 'COD in, #ARC-778, thanks', 'ARC-778\nPlease confirm', 'Not ARC-7789 but ARC-778', 'ARC\u2011778', '\u201cARC-778\u201d.', 'Not ARC-778+2 but ARC-778', 'ARC-778, ARC-778.A'])('%s names it', t => { expect(namesRef(t, 'ARC-778')).toBe(true); });
  it('treats the number as plain text, and an empty one as no number', () => { expect(namesRef('A1B', 'A.B')).toBe(false); expect(namesRef('Ref (12+3)', '(12+3)')).toBe(true); expect([namesRef('anything', ''), namesRef('a - b', '-')]).toEqual([false, false]); });
  it('holds the note, unless George already added it and says so', () => {
    const { d, id } = ready(); expect(d.no(sent(id, 'arc', { ref: '--' }))).toMatch(/confirmation number/); d.go(sent(id, 'arc')); d.go(draft(id, 'Confirmation ARC-7789'));
    expect(d.next(id).next).toBe('draft'); expect(d.no(sent(id, 'note'))).toMatch(/ARC-778, exactly/); d.go(sent(id, 'note', { anyway: true })); expect(d.item(id).mod!.sent[1].skipped).toEqual([expect.stringMatching(/ARC-778/)]);
  });
});

describe('one confirmation, one COD', () => {
  /** A second MOD on the same policy, ready for its own COD. */
  const second = (r: ReturnType<typeof ready>, amount: number, policyId = r.p) => { const { d } = r, id = mod(d, policyId, { ref: '20500' }); d.go(ask(id, policyId, { amount })); d.go(letter(id, { ref: '20500', amount })); d.go(cod(id)); return id; };
  it('refuses the same number on the same policy for another amount, even if he insists', () => {
    const r = ready(); r.d.go(sent(r.id, 'arc')); const two = second(r, 9_900);
    for (const ref of ['ARC-778', ' arc\u2011778 ']) for (const anyway of [false, true]) expect(r.d.no(sent(two, 'arc', { ref, anyway }))).toMatch(/already saved on MOD 20418 for \$212\.40\. This one is for \$99/);
    r.d.go(sent(two, 'arc', { ref: 'ARC-900' })); expect(r.d.next(two).next).toBe('draft'); expect(r.d.next(r.id).next).toBe('draft');
  });
  it('refuses it when an unsure one is found, and when a COD is moved to that policy', () => {
    const r = ready(); r.d.go(sent(r.id, 'arc')); const two = second(r, 9_900); r.d.go(sent(two, 'arc', { sure: false, ref: '' }));
    expect(r.d.no({ do: 'modFound', id: two, sent: unsettled(r.d.item(two))!.id, day: DAY, went: true, ref: 'ARC-778', proof: 'x', check: null })).toMatch(/for \$212\.40/);
  });
  it('still takes one COD for two MODs at the same amount, or an amount home office said it covers', () => {
    const r = ready(); r.d.go(sent(r.id, 'arc')); const two = second(r, 21_240); r.d.go(sent(two, 'arc')); expect(codNow(r.d.item(two))!.ref).toBe('ARC-778');
    const s = ready(); s.d.go(sent(s.id, 'arc')); s.d.go(ask(s.id, s.p, { amount: 9_900 })); s.d.go(letter(s.id, { amount: 9_900 })); s.d.go({ do: 'modCodAgain', id: s.id, day: DAY, stands: true, proof: 'Policy Issue said so' });
    const three = second(s, 9_900); s.d.go(sent(three, 'arc'));
    for (const id of [s.id, three]) { s.d.go(draft(id, suggestNote(s.d.item(id)))); expect(s.d.next(id).next).toBe('note'); }
  });
  it('holds both notes when a clash got in another way, such as an undo', () => {
    const r = ready(); r.d.go(sent(r.id, 'arc')); const two = second(r, 9_900); r.d.go(sent(two, 'arc', { ref: 'ARC-900' })); r.d.doc.items[two].mod!.sent[0].ref = 'ARC-778';
    for (const id of [r.id, two]) { r.d.go(draft(id, suggestNote(r.d.item(id)))); expect(r.d.next(id)).toMatchObject({ next: 'draft', holds: [expect.stringMatching(/ARC-778 is also saved on MOD/)] }); expect(r.d.no(sent(id, 'note'))).toMatch(/also saved on MOD/); }
    expect(r.d.item(r.id).mod!.sent).toHaveLength(1);
  });
});

describe('a MOD is tracked once', () => {
  const edit = (id: string, x: Partial<Of<'itemEdit'>> = {}): Command => ({ do: 'itemEdit', id, text: 'Rated', ref: '20418', due: '2027-01-20', insuredId: WARREN, ...x });
  it('an edit can\u2019t give it a number already tracked for the policy', () => {
    const d = desk(), p = policy(d, 'DEMO-0115'), one = mod(d, p, { ref: 'M 20418' }), two = mod(d, p, { ref: '20500' });
    for (const ref of ['M 20418', 'm  20418']) expect(d.no(edit(two, { ref }))).toMatch(/already tracked for this policy/);
    expect(d.no({ do: 'item', kind: 'mod', insuredId: WARREN, policyId: p, who: '', ref: 'm  20418', text: 'x', opened: null, due: null })).toMatch(/already tracked/);
    expect(d.no(edit(two, { ref: '20501' }))).toBeNull(); expect(d.no(edit(one, { ref: 'M 20418', text: 'New words' }))).toBeNull();
    const other = mod(d, policy(d, 'DEMO-0116'), { ref: '20500' }); expect(d.no(edit(other, { ref: 'M 20418' }))).toBeNull();   // another policy
  });
  it('nor can giving it to a person who already has it', () => {
    const d = desk(), one = mod(d, null), two = mod(d, null, { insuredId: NORA }); expect(d.no(edit(two))).toMatch(/already tracked/); expect(d.no(edit(two, { ref: '20501' }))).toBeNull(); expect(d.item(one).insuredId).toBe(WARREN);
  });
  it('two saved alike before can still have their words and dates corrected', () => {
    const d = desk(), p = policy(d, 'DEMO-0115'), two = (mod(d, p), mod(d, p, { ref: '20500' })); d.doc.items[two].ref = '20418'; expect(d.no(edit(two, { due: '2027-01-22' }))).toBeNull();
  });
});

describe('a note draft belongs to what it was written for', () => {
  const NOTE = { need: 'note', amount: null } as const;
  it('is held after the policy goes to another person, and kept', () => {
    const d = desk(), p = policy(d, 'DEMO-0115'), id = mod(d, p, { mod: NOTE }); d.go(letter(id, NOTE)); d.go(draft(id, 'Warren confirmed his address')); expect(d.next(id).next).toBe('note');
    d.go({ do: 'policyLink', id: p, insuredId: NORA }); d.go(letter(id, { ...NOTE, insured: 'Nora Quill' }));
    expect(d.next(id)).toMatchObject({ next: 'draft', holds: [expect.stringMatching(/written for policy DEMO-0115, Warren Ashby/)] }); expect(d.no(sent(id, 'note'))).toMatch(/Write it again/);
    expect(d.no(draft(id, 'Warren confirmed his address'))).toMatch(/still the note from before/); expect(d.item(id).mod!.draft).toMatch(/Warren/);
    d.go(draft(id, 'Nora confirmed her address')); expect(d.next(id).next).toBe('note'); expect(d.item(id).past.at(-1)!.what).toMatch(/Earlier note.*Warren Ashby.*Warren confirmed his address/);
    d.go(sent(id, 'note')); expect(d.item(id).mod!.sent[0].text).toBe('Nora confirmed her address'); expect(readDoc(JSON.parse(JSON.stringify(d.doc)))).not.toBeNull();
  });
  it('is held after the amount changes, also when the COD still stands', () => {
    const { d, p, id } = ready(); d.go(sent(id, 'arc')); d.go(draft(id, suggestNote(d.item(id)))); expect(d.next(id).next).toBe('note');
    d.go(ask(id, p, { amount: 9_900 })); d.go(letter(id, { amount: 9_900 })); d.go({ do: 'modCodAgain', id, day: DAY, stands: true, proof: 'Policy Issue said it covers it' });
    expect(d.next(id)).toMatchObject({ next: 'draft', holds: [expect.stringMatching(/\$212\.40\. Write it again/)] }); expect(d.no(sent(id, 'note'))).toMatch(/Write it again/);
    d.go(draft(id, 'Confirmation ARC-778. Amount due $212.40.')); expect(d.no(sent(id, 'note'))).toBeTruthy();
  });
  it('can\u2019t be written again with only the old amount in it', () => {
    const { d, p, id } = ready(); d.go(sent(id, 'arc')); d.go(ask(id, p, { amount: 9_900 })); d.go(letter(id, { amount: 9_900 })); d.go({ do: 'modCodAgain', id, day: DAY, stands: true, proof: 'Policy Issue said it covers it' });
    d.go(draft(id, 'ARC-778 in for $212.40')); expect(d.next(id).holds).toEqual(['The note says $212.40. The amount due is now $99.']);
    d.go(draft(id, 'ARC-778 went in for $212.40. It covers the $99 due')); expect(d.next(id).next).toBe('note'); d.go(draft(id, suggestNote(d.item(id)))); expect(d.item(id).mod!.draft).toContain('$99'); expect(d.next(id).next).toBe('note');
  });
  it('is held for another policy too, and counts again if everything goes back', () => {
    const d = desk(), p = policy(d, 'DEMO-0115'), id = mod(d, p, { mod: NOTE }), p2 = policy(d, 'DEMO-0116'); d.go(letter(id, NOTE)); d.go(draft(id, 'Address confirmed'));
    d.go(ask(id, p2, NOTE)); d.go(letter(id, { ...NOTE, policy: 'DEMO-0116' })); expect(d.next(id).next).toBe('draft'); d.go(ask(id, p, NOTE)); d.go(letter(id, NOTE)); expect(d.next(id).next).toBe('note');
  });
  it('can keep its words after only the MOD number was corrected, once he saves it again', () => {
    const d = desk(), p = policy(d, 'DEMO-0115'), id = mod(d, p, { mod: NOTE }); d.go(letter(id, NOTE)); d.go(draft(id, 'Address confirmed'));
    d.go({ do: 'itemEdit', id, text: 'Rated', ref: '20999', due: '2027-01-20', insuredId: WARREN }); d.go(letter(id, { ...NOTE, ref: '20999' })); expect(d.next(id).next).toBe('draft');
    d.go(draft(id, 'Address confirmed')); expect(d.next(id).next).toBe('note'); expect(d.no(draft(id, 'Address confirmed'))).toBe('Nothing changed.');
  });
  it('one saved before this was kept has to be written again, and its document still opens', () => {
    const { d, id } = ready(); d.go(sent(id, 'arc')); d.go(draft(id, suggestNote(d.item(id)))); delete d.doc.items[id].mod!.drafted;
    expect(readDoc(JSON.parse(JSON.stringify(d.doc)))).not.toBeNull(); expect(draftStale(d.item(id))).toBe(true); expect(d.next(id).next).toBe('draft');
    d.go(draft(id, 'Confirmation ARC-778')); expect(d.next(id).next).toBe('note');
  });
});

describe('one ARC confirmation belongs to one person', () => {
  const answer = (id: string, here: boolean): Command => ({ do: 'modOwner', id, day: DAY, here, proof: 'ARC shows who paid' }), NQ = { insured: 'Nora Quill', ref: '20419' };
  /** A COD for Warren, then the policy goes to Nora and she gets a MOD of her own, ready for a COD of the same amount. */
  const relinked = () => { const r = ready(); r.d.go(sent(r.id, 'arc')); r.d.go({ do: 'policyLink', id: r.p, insuredId: NORA }); const two = mod(r.d, r.p, { insuredId: NORA, ref: '20419' }); r.d.go(ask(two, r.p)); r.d.go(letter(two, NQ)); r.d.go(cod(two)); return { ...r, two }; };
  it('refuses Warren\u2019s number for Nora on the same policy at the same amount, even if he insists', () => {
    const { d, id, two } = relinked(); expect(d.next(id).next).toBe('moved'); expect(d.next(two).next).toBe('arc');
    for (const anyway of [false, true]) expect(d.no(sent(two, 'arc', { anyway }))).toBe('Confirmation ARC-778 is already saved on MOD 20418 for Warren Ashby. First say on MOD 20418 whose COD it was.');
    d.go(sent(two, 'arc', { ref: '', sure: false })); expect(d.no({ do: 'modFound', id: two, sent: unsettled(d.item(two))!.id, day: DAY, went: true, ref: 'arc-778', proof: 'x', check: null })).toMatch(/for Warren Ashby/);
  });
  it('allows it once George says the first COD was Nora\u2019s, and never when it stays with Warren', () => {
    const a = relinked(); a.d.go(answer(a.id, true)); a.d.go(sent(a.two, 'arc')); expect(codNow(a.d.item(a.two))!.ref).toBe('ARC-778'); a.d.go(draft(a.two, 'Confirmation ARC-778')); expect(a.d.next(a.two).next).toBe('note');
    const b = relinked(); b.d.go(answer(b.id, false)); expect(b.d.no(sent(b.two, 'arc'))).toBe('Confirmation ARC-778 is already saved on MOD 20418 for Warren Ashby. Check the number.'); b.d.go(sent(b.two, 'arc', { ref: 'ARC-900' })); expect(codNow(b.d.item(b.two))!.ref).toBe('ARC-900');
  });
  it('says to open a closed MOD again, and that is enough to settle it', () => {
    const { d, p, id, two } = relinked(); d.go({ do: 'itemDone', id, day: DAY, proof: 'Completed', carrier: true }); expect(d.no(sent(two, 'arc'))).toMatch(/Open MOD 20418 again/);
    d.go({ do: 'itemOpen', id, day: DAY, why: 'Wrong person', due: '2027-01-20' }); d.go(ask(id, p)); d.go(answer(id, true)); expect(d.no(sent(two, 'arc'))).toBeNull();
  });
  it('is held at the note too, if it got in another way', () => {
    const { d, id, two } = relinked(); d.go(answer(id, false)); d.go(sent(two, 'arc', { ref: 'ARC-900' })); d.go(draft(two, 'Confirmation ARC-778')); d.doc.items[two].mod!.sent[0].ref = 'ARC-778';
    expect(d.next(two)).toMatchObject({ next: 'draft', holds: [expect.stringMatching(/ARC-778 is also saved on MOD 20418 for policy DEMO-0115, Warren Ashby, MOD 20418\. Find out/)] }); expect(d.no(sent(two, 'note'))).toMatch(/Not ready yet/);
  });
  it('still lets one COD serve two MODs of the same person, and move along with both after one answer each', () => {
    const { d, p, id } = ready(), two = mod(d, p, { ref: '20419' }); d.go(sent(id, 'arc')); d.go(ask(two, p)); d.go(letter(two, { ref: '20419' })); d.go(cod(two)); d.go(sent(two, 'arc')); expect(d.next(two).next).toBe('draft');
    d.go({ do: 'policyLink', id: p, insuredId: NORA }); expect([d.next(id).next, d.next(two).next]).toEqual(['moved', 'moved']);
    d.go(answer(id, true)); d.go(letter(id, { insured: 'Nora Quill' })); d.go(draft(id, 'Confirmation ARC-778')); expect(d.next(id)).toMatchObject({ next: 'draft', holds: [expect.stringMatching(/also saved on MOD 20419 .*Warren Ashby/)] });
    expect(d.no(sent(id, 'note'))).toMatch(/Not ready yet/); const kept = structuredClone(d.doc), r = run(kept, sent(id, 'note', { anyway: true }), { now: AT, today: DAY, people: new Map(), held: new Map(), newId: 'x' });   // what he already did is recorded, with what was missing
    expect(r.ok && r.doc.items[id]).toMatchObject({ state: 'waiting', mod: { sent: [{}, { step: 'note', skipped: [expect.stringMatching(/also saved on MOD 20419/)] }] } });
    d.go(answer(two, true)); expect(d.next(id).next).toBe('note'); expect(d.item(two).mod!.sent[0]).toMatchObject({ owner: { insured: 'Nora Quill' }, moved: [{ from: { insured: 'Warren Ashby' } }] });
  });
});

describe('who answers', () => {
  it('says underwriting or home office, never carrier', () => {
    const by = Object.fromEntries(Object.entries(KINDS).map(([k, v]) => [k, v.by]));
    expect(by).toEqual({ note: 'underwriting', form: 'underwriting', underwriter: 'underwriting', eapp: 'underwriting', mod: 'home office', conservation: 'home office', delivery: 'home office', manual: null });
    const d = desk(), id = d.go({ do: 'item', kind: 'note', insuredId: WARREN, policyId: null, who: '', ref: '', text: 'Dose', opened: null, due: null });
    d.go({ do: 'itemReply', id, day: DAY, what: 'Answered', check: null }); expect(d.pilot().waiting[0].next).toBe('Waiting on underwriting');
  });
  it('no words on the page say carrier', () => {
    const files = ['src/productionPilot', 'app/ui'].flatMap(dir => readdirSync(dir).filter(f => dir !== 'app/ui' || f.startsWith('pilot')).map(f => `${dir}/${f}`));
    const left = files.flatMap(f => readFileSync(f, 'utf8').split('\n').filter(l => /carrier/i.test(l.replace(/\bcarrier: (z\.boolean\(\)|sure)|x\.carrier/g, ''))).map(l => `${f}: ${l.trim()}`));
    expect(left).toEqual([]);
  });
});

describe('undo keeps a MOD with its person and its number (from #88)', () => {
  const undo = (d: D, n: number) => takeBack(d.doc, d.log[n].changes), last = (d: D) => d.log.length - 1;
  it('can\u2019t take back a policy match once the new person has a COD and a note on it', () => {
    const d = desk(), p = policy(d, 'DEMO-0115'); d.go({ do: 'policyLink', id: p, insuredId: NORA }); const link = last(d), id = mod(d, p, { insuredId: NORA });
    d.go(ask(id, p)); d.go(letter(id, { insured: 'Nora Quill' })); d.go(cod(id, { who: 'Nora' })); d.go(sent(id, 'arc')); d.go(draft(id, 'Confirmation ARC-778')); expect(d.next(id).next).toBe('note');
    expect(undo(d, link)).toEqual({ ok: false, error: 'That would leave policy DEMO-0115 with Warren Ashby and its MOD 20418 with Nora Quill. Link the policy to the right person instead, and its work moves along.' });
    d.go({ do: 'policyLink', id: p, insuredId: WARREN }); expect(d.item(id).insuredId).toBe(WARREN); expect(d.next(id).next).toBe('moved'); expect(d.no(sent(id, 'note', { anyway: true }))).toBeTruthy();   // the way it points to asks whose COD it was
  });
  it('can\u2019t take back a new MOD number once the first number is in use again, however it is typed', () => {
    for (const again of ['M 20418', 'm  20418']) {
      const d = desk(), p = policy(d, 'DEMO-0115'), id = mod(d, p, { ref: 'M 20418' }); d.go({ do: 'itemEdit', id, insuredId: WARREN, ref: 'M 20419', text: 'Rated', due: '2027-01-20' }); const edit = last(d), two = mod(d, p, { ref: again });
      expect(undo(d, edit)).toMatchObject({ ok: false, error: expect.stringMatching(/is already tracked for this policy\. Undo the newer one first\./) }); expect(Object.values(d.doc.items).map(i => i.ref)).toEqual(['M 20419', again]);
      const t = undo(d, last(d)); if (!t.ok) throw new Error(t.error); expect(t.doc.items[two]).toBeUndefined(); expect(takeBack(t.doc, d.log[edit].changes)).toMatchObject({ ok: true });
    }
  });
});

describe('history, undo and backup', () => {
  it('every step can be taken back, and the history rebuilds the same document', () => {
    const { d, id } = through(); expect(replay(d.log)).toEqual(d.doc);
    let doc = d.doc; for (const h of [...d.log].reverse()) { const t = takeBack(doc, h.changes); if (!t.ok) throw new Error(t.error); doc = t.doc; }
    expect(doc).toEqual(emptyDoc()); expect(d.item(id).state).toBe('waiting');
  });
  it('a backup with steps restores, and a damaged one is refused', () => {
    const { d, id } = through(), history = d.log.map((h, n) => ({ revision: n + 1, at: AT, kind: 'x', says: 'x', undoes: null, changes: h.changes })), file = (doc: Doc) => JSON.parse(JSON.stringify({ kind: 'dispatch-production-pilot', v: 1, revision: history.length, at: AT, print: mark(doc), doc, history }));
    expect(addsUp({ revision: history.length, doc: d.doc, history })).toBe(true); expect(readBackup(file(d.doc)).ok).toBe(true);
    const bad = (f: (i: Item) => void) => { const x = structuredClone(d.doc); f(x.items[id]); return readDoc(JSON.parse(JSON.stringify(x))); };
    expect([bad(i => { i.mod!.sent[0].ref = ''; }), bad(i => { i.mod!.sent.forEach(s => { s.state = 'unsure'; }); }), bad(i => { i.mod!.sent[0].round = 5; }), bad(i => { i.kind = 'note'; }), bad(i => { (i.mod as unknown as Record<string, unknown>).bankAccount = '1'; })]).toEqual([null, null, null, null, null]);
  });
});
