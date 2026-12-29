// Taking back a saved policy on the live Production page (T-046). Made-up people only.
import { describe, expect, it } from 'vitest';
import { changesBetween, Command, run, takeBack, type Change } from '../src/productionPilot/commands';
import { mark } from '../src/productionPilot/basics';
import { emptyDoc, peopleOf, type Doc } from '../src/productionPilot/doc';
import { closesFrom, saleFacts } from '../src/productionPilot/sales';
import { readBackup } from '../src/productionPilot/shape';
import type { SaleRecord } from '../src/rules/results';

const DAY = '2027-01-14', AT = Date.parse('2027-01-14T10:20:00-05:00');
const SALES = [['2027-01-05', 'demo-a', 'Warren', 'Ashby'], ['2027-01-06', 'demo-b', 'Nora', 'Quill']].map(([on, contactId, first, last]) => ({ at: Date.parse(`${on}T14:00:00-05:00`), contactId, alpType: 'Standard', alp: 1_200, monthly: 100, wholeLife: 0, adb: 0, email: '', note: '', calledInto: false, who: { first, last, phone: '', company: '', list: '' } }) as SaleRecord);
const [WARREN, NORA] = SALES.map(s => `${s.contactId}|${s.at}|p`), facts = saleFacts(SALES).facts;
function desk() {
  let doc: Doc = emptyDoc(), n = 0; const log: Change[][] = [];
  const keep = (next: Doc) => { log.push(changesBetween(doc, next)); doc = next; return log.length - 1; };
  return { log, get doc() { return doc; }, set doc(d: Doc) { doc = d; },
    go(x: Command) { const r = run(doc, Command.parse(x), { now: AT, today: DAY, people: peopleOf(closesFrom(facts, doc, 'America/New_York')), held: new Map(), newId: `id-${++n}` }); if (!r.ok) throw new Error(r.error); return { id: `id-${n}`, at: keep(r.doc) }; },
    undo(at: number) { const t = takeBack(doc, log[at]); return t.ok ? { ok: true as const, at: keep(t.doc) } : t; },
    /** Can a backup made right now be restored? */
    restores: () => readBackup(JSON.parse(JSON.stringify({ kind: 'dispatch-production-pilot', v: 1, revision: log.length, at: AT, print: mark(doc), doc, history: log.map((changes, k) => ({ revision: k + 1, at: AT, kind: 'x', says: 'x', undoes: null, changes })) }))).ok };
}
type D = ReturnType<typeof desk>;
const policy = (d: D, number = 'DEMO-0115') => d.go({ do: 'policy', number, app: '', writer: '', insuredId: null, zeros: true });
const mod = (d: D, policyId: string) => d.go({ do: 'item', kind: 'mod', insuredId: null, policyId, who: 'Warren Ashby', ref: '20418', text: 'Rated', opened: null, due: null });
const credit = (d: D, policyId: string | null, maybe: string[] = []) => d.go({ do: 'credit', month: '2027-01', run: DAY, ref: '', gross: 90_000, net: 90_000, policyId, maybe, note: '', separate: false });

describe('taking back a saved policy', () => {
  it('is refused while a MOD sits on it, so the next backup still restores', () => {
    const d = desk(), p = policy(d), m = mod(d, p.id);
    expect(d.undo(p.at)).toEqual({ ok: false, error: 'Policy DEMO-0115 still has work on it: MOD 20418. Undo that first.' }); expect(d.restores()).toBe(true);
    expect(d.undo(m.at).ok).toBe(true); expect(d.undo(p.at).ok).toBe(true); expect(d.doc).toEqual(emptyDoc()); expect(d.restores()).toBe(true);
  });
  it('is refused for an ICM row on it, one that might be on it, and one that was removed', () => {
    for (const row of [(d: D, id: string) => credit(d, id), (d: D, id: string) => credit(d, null, [id, policy(d, 'DEMO-0200').id]), (d: D, id: string) => { d.go({ do: 'creditVoid', id: credit(d, id).id, why: 'Typed twice' }); }]) {
      const d = desk(), p = policy(d); row(d, p.id); expect(d.undo(p.at)).toMatchObject({ ok: false, error: expect.stringMatching(/DEMO-0115 still has work on it: an ICM row/) }); expect(d.restores()).toBe(true);
    }
  });
  it('still works for a policy with nothing on it', () => { const d = desk(), p = policy(d); policy(d, 'DEMO-0200'); expect(d.undo(p.at).ok).toBe(true); expect(d.restores()).toBe(true); });
  it('can\u2019t put a row back on a policy that is gone', () => {
    const d = desk(), a = policy(d), b = policy(d, 'DEMO-0200'), r = credit(d, a.id), moved = d.go({ do: 'creditMove', id: r.id, policyId: b.id }), gone = d.undo(a.at);
    expect(gone.ok).toBe(true); expect(d.undo(moved.at)).toMatchObject({ ok: false, error: expect.stringMatching(/Bring the policy back first/) }); expect(d.restores()).toBe(true);
    if (gone.ok) expect(d.undo(gone.at).ok).toBe(true); expect(d.undo(moved.at).ok).toBe(true); expect(d.restores()).toBe(true);
  });
  it('repairs one taken back before this rule: undo that undo, and other undos are not blocked meanwhile', () => {
    const d = desk(), p = policy(d); mod(d, p.id); const other = policy(d, 'DEMO-0200'), old = structuredClone(d.doc); delete old.policies[p.id];
    d.log.push(changesBetween(d.doc, old)); d.doc = old; const undoAt = d.log.length - 1; expect(d.restores()).toBe(false);
    expect(d.undo(other.at).ok).toBe(true); expect(d.undo(undoAt).ok).toBe(true); expect(d.doc.policies[p.id].number).toBe('DEMO-0115'); expect(d.restores()).toBe(true);
  });
});

describe('an undo never leaves what no other command allows', () => {
  const link = (d: D, id: string, insuredId: string | null) => d.go({ do: 'policyLink', id, insuredId });
  const own = (d: D, insuredId: string) => d.go({ do: 'policy', number: 'DEMO-0115', app: '', writer: '', insuredId, zeros: true });
  const work = (d: D, policyId: string, insuredId: string) => d.go({ do: 'item', kind: 'mod', insuredId, policyId, who: '', ref: '20418', text: 'Rated', opened: null, due: null });
  it('keeps a policy and its MOD with the same person', () => {
    const d = desk(), p = own(d, WARREN), moved = link(d, p.id, NORA), m = work(d, p.id, NORA), before = structuredClone(d.doc);
    expect(d.undo(moved.at)).toEqual({ ok: false, error: 'That would leave policy DEMO-0115 with Warren Ashby and its MOD 20418 with Nora Quill. Link the policy to the right person instead, and its work moves along.' }); expect(d.doc).toEqual(before);
    link(d, p.id, WARREN); expect([d.doc.policies[p.id].insuredId, d.doc.items[m.id].insuredId]).toEqual([WARREN, WARREN]);
  });
  it('also when the policy had no person before', () => { const d = desk(), p = policy(d), linked = link(d, p.id, NORA); work(d, p.id, NORA); expect(d.undo(linked.at)).toMatchObject({ ok: false, error: expect.stringMatching(/someone not matched yet/) }); });
  it('still takes back a link when its work came along', () => {
    const d = desk(), p = own(d, WARREN), m = work(d, p.id, WARREN), moved = link(d, p.id, NORA); expect(d.undo(moved.at).ok).toBe(true); expect([d.doc.policies[p.id].insuredId, d.doc.items[m.id].insuredId]).toEqual([WARREN, WARREN]);
    const e = desk(), q = own(e, WARREN), alone = link(e, q.id, NORA); expect(e.undo(alone.at).ok).toBe(true);
  });
  it('never brings back a policy whose number was saved again', () => {
    const d = desk(); d.go({ do: 'tag', insuredId: WARREN, tag: 'showing', day: DAY, note: '' }); const p = own(d, WARREN), gone = d.undo(p.at), again = own(d, WARREN), m = work(d, again.id, WARREN); if (!gone.ok) throw new Error('undo');
    expect(d.undo(gone.at)).toMatchObject({ ok: false, error: expect.stringMatching(/DEMO-0115 was saved again since/) });
    expect(d.undo(m.at).ok).toBe(true); expect(d.undo(again.at).ok).toBe(true); expect(d.undo(gone.at).ok).toBe(true); expect(Object.values(d.doc.policies).map(x => x.number)).toEqual(['DEMO-0115']);
  });
  it('never tracks one MOD twice', () => {
    const d = desk(), p = own(d, WARREN), gone = d.undo(work(d, p.id, WARREN).at); work(d, p.id, WARREN); if (!gone.ok) throw new Error('undo');
    expect(d.undo(gone.at)).toMatchObject({ ok: false, error: expect.stringMatching(/MOD 20418 is already tracked/) }); expect(Object.keys(d.doc.items)).toHaveLength(1);
  });
  it('never counts one ICM row twice, after an undo or after a removal', () => {
    const add = (d: D) => d.go({ do: 'credit', month: '2027-01', run: DAY, ref: 'R-7', gross: 90_000, net: 90_000, policyId: null, maybe: [], note: '', separate: false });
    const d = desk(), gone = d.undo(add(d).at); add(d); if (!gone.ok) throw new Error('undo'); expect(d.undo(gone.at)).toMatchObject({ ok: false, error: expect.stringMatching(/R-7 was saved again since/) });
    const e = desk(), row = add(e), off = e.go({ do: 'creditVoid', id: row.id, why: 'Wrong month' }); add(e); expect(e.undo(off.at)).toMatchObject({ ok: false, error: expect.stringMatching(/counted twice/) });
  });
  it('one of these left from before this rule does not block other undos, and can be repaired', () => {
    const d = desk(), p = own(d, WARREN), m = work(d, p.id, WARREN), old = structuredClone(d.doc); old.policies[p.id].insuredId = NORA; d.log.push(changesBetween(d.doc, old)); d.doc = old; const at = d.log.length - 1;
    const other = policy(d, 'DEMO-0200'); expect(d.undo(other.at).ok).toBe(true); expect(d.undo(at).ok).toBe(true); expect(d.doc.items[m.id].insuredId).toBe(d.doc.policies[p.id].insuredId);
  });
});
