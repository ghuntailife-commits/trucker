import { describe, expect, it } from 'vitest';
import { importMTD } from '../src/productionPilot/importMTD';
import { mayUsePilot } from '../src/productionPilot/access';
import { emptyDoc } from '../src/productionPilot/doc';
import { addsUp } from '../src/productionPilot/shape';
import { takeBack } from '../src/productionPilot/commands';
import { monthView } from '../src/productionPilot/icm';
import type { Store, SaveAsk } from '../src/productionPilot/service';

const now = Date.parse('2027-01-02T17:00:00Z'), payee = 'EXAMPLE-12';
const row = (month: string) => ({ month, life: { gross: 230000, net: 112440 }, health: { gross: 3000, net: -5000 }, total: { gross: 233000, net: 107440 } });
const report = () => ({
  payee, selectedPayee: payee, scope: 'Personal', week: 52, selectedWeek: 52,
  asOf: '2026-12-24', months: [row('2026-12'), row('2026-11')],
});
function fake() {
  const history: SaveAsk[] = [];
  let doc = emptyDoc();
  const store: Pick<Store, 'load'|'find'|'save'> = {
    async load() { return { doc, revision: history.length }; },
    async find(op) { const i = history.findIndex(x => x.op === op); return i < 0 ? null : { revision: i+1, print:history[i].print }; },
    async save(x) {
      if (x.expected !== history.length) return { state:'stale', revision:history.length };
      doc = x.doc;
      return { state:'saved', revision:history.push(x) };
    },
  };
  const sync = (r = report(), expected = history.length) => importMTD({ action:'icmMTD', expected, report:r },store,now,payee);
  return { sync, history, store, get doc(){return doc;}, undo(){const t=takeBack(doc,history.at(-1)!.changes); if (!t.ok) throw Error(t.error); doc=t.doc;} };
}
describe('George only, private ICM monthly snapshot', () => {
  it('rejects sign-out, other agents, other admins and delegated views', () => {
    for (const [agentId,role,viewing] of [['pat','agent','pat'],['pat','admin','george'],['george','admin','pat'],['george','agent','george']])
      expect(mayUsePilot({agentId,role},viewing).ok).toBe(false);
    expect(mayUsePilot({error:'missing'},'george').ok).toBe(false);
    expect(mayUsePilot({agentId:'george',role:'admin'},'george').ok).toBe(true);
  });
  it('checks the exact configured ID before exchanging amounts and never echoes it',async()=>{
    const f=fake();
    for(const id of [undefined,'',' ']) expect((await importMTD({action:'icmReady'},f.store,now,id)).status).toBe(403);
    expect(await importMTD({action:'icmIdentity',payee},f.store,now,payee)).toEqual({status:200,body:{state:'matched'}});
    expect((await importMTD({action:'icmIdentity',payee:'EXAMPLE-2'},f.store,now,payee)).status).toBe(403);
    expect(f.history).toHaveLength(0);
  });
  it('saves both months atomically in cents, can undo, and stays undone on replay',async()=>{
    const f=fake();
    expect((await f.sync()).body.state).toBe('saved');
    expect(f.history).toHaveLength(1);
    expect(f.history[0].changes).toHaveLength(2);
    expect(JSON.stringify(f.history)).not.toContain(payee);
    expect(addsUp({revision:1,doc:f.doc,history:[{revision:1,changes:f.history[0].changes}]})).toBe(true);
    expect(monthView(f.doc,'2026-12').net?.value).toBe(107440);
    expect((await f.sync(report(),0)).body.state).toBe('unchanged');
    f.undo();
    expect(f.doc).toEqual(emptyDoc());
    expect((await f.sync()).body.state).toBe('review');
    expect(f.history).toHaveLength(1);
  });
  it('a later signed snapshot supersedes totals without adding or changing sales',async()=>{
    const f=fake();await f.sync();
    const n=report();n.asOf='2026-12-31';n.week=n.selectedWeek=53;
    n.months[0].life.net+=3000;n.months[0].total.net+=3000;
    expect((await f.sync(n)).status).toBe(200);
    expect(monthView(f.doc,'2026-12').net).toMatchObject({value:110440,change:3000});
    expect(monthView(f.doc,'2026-11').gross?.change).toBe(0);
    expect(f.doc.credits).toEqual({});
  });
  it('holds stale revisions, manual corrections and conflicting prior months as a unit',async()=>{
    const f=fake();
    expect((await f.sync(report(),9)).status).toBe(409);
    f.doc.reports.manual={id:'manual',month:'2026-11',asOf:'2026-12-24',seq:1,at:now,voided:null,gross:30000,net:30000,note:'Manual'};
    expect((await f.sync()).status).toBe(409);
    expect(Object.keys(f.doc.reports)).toEqual(['manual']);
    expect(f.history).toHaveLength(0);
  });
  it('refuses invalid dates, wrong month pairs, ambiguous scope, partial balances and mismatches',async()=>{
    const f=fake();
    for (const patch of [{week:51},{selectedWeek:42},{payee:'OTHER'},{selectedPayee:'OTHER'},{scope:'Agency'},{scope:'Personal Total'},{extra:'field'},
      {asOf:'2027-01-12'},{asOf:'2026-12-32'},{asOf:'2023-01-01'}, {months:[row('2026-08'),row('2026-07')]},
      {months:[row('2026-12')]},{months:[row('2026-12'),row('2026-10')]},{months:[row('2026-12'),row('2026-12')]}])
      expect((await f.sync({...report(),...patch})).status).not.toBe(200);
    for (const n of [1.02,107441,0,Number.NaN]) {
      const r=report();r.months[1].total.net=n;
      expect((await f.sync(r)).status).toBe(422);
    }
    expect(f.history).toHaveLength(0);
  });
});
