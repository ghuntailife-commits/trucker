import { describe, expect, it } from 'vitest';
import { mark } from '../src/productionPilot/basics';
import { changesBetween, takeBack } from '../src/productionPilot/commands';
import { emptyDoc } from '../src/productionPilot/doc';
import type { Store } from '../src/productionPilot/service';
import { describeRestore, readBackup, readDoc, type Line } from '../src/productionPilot/shape';
import { importArchiveWeekly } from '../src/productionPilot/weekArchive';

const now = Date.parse('2027-01-02T17:00Z'), payee = 'DEMO-PAYEE';
const first = '2027, Week 1, DEC 31', prior = '2026, Week 52, Dec 24', older = '2026, Week 51, Dec 17';
const row = { policy:'00013', writer:'EXAMPLE', person:'EXAMPLE, ALEX', own:true };
const event = { section:'Adjustment', line:'LIFE', type:'REV', run:'2026-12-15', alp:11000, impact:-7500, trailer:'' };
const advance = (period=first, impact=-7500) => ({ kind:'weeklyPreview', source:'advance', payee, period,
  rows:[{...row, events:[{...event, impact}]}] });
const submit = { kind:'weeklyPreview', source:'submit', payee, period:first,
  rows:[{...row, events:[{section:'Business in Hold Queue', line:'LIFE', type:'NEW', run:'', submitted:'2026-12-15', alp:11000, trailer:''}]}] };
const raw = (reports:unknown[], expected=0) => ({action:'icmArchiveWeekly',expected,payee,reports});
function fake() {
  const history: Line[] = [];
  let doc = emptyDoc();
  const store: Pick<Store,'load'|'save'|'backup'> = {
    async load() { return {doc,revision:history.length}; },
    async backup() { return {doc,revision:history.length,history}; },
    async save({expected,doc:next,changes,kind,says,undoes}) {
      if (expected!==history.length) return {state:'stale',revision:history.length};
      const revision=history.length+1;
      history.push({revision,kind,says,undoes,at:now,changes});
      doc=next;
      return {state:'saved',revision};
    },
  };
  const sync = (reports: unknown[], expected=history.length) => importArchiveWeekly(raw(reports,expected),store,now,payee);
  const backup = () => structuredClone({kind:'dispatch-production-pilot',v:1,revision:history.length,at:now,print:mark(doc),doc,history});
  const undo = (revision: number) => {
    const x=takeBack(doc,history[revision-1].changes);
    if (!x.ok) throw new Error(x.error);
    history.push({kind:'undo',says:'Undone',at:now,revision:history.length+1,undoes:revision,changes:changesBetween(doc,x.doc)});
    doc=x.doc;
  };
  return {store,sync,history,backup,undo,get doc(){return doc;}};
}
describe('Personal weekly archive', () => {
  it('archives signed evidence only, preserving source, statement year and leading zeros', async()=>{
    const f=fake();
    expect((await f.sync([advance(),advance(older)])).body).toEqual({state:'saved',added:2,skipped:0});
    expect(f.history).toHaveLength(1);
    expect(f.history[0].changes).toHaveLength(2);
    expect(f.doc.weekly?.['advance|2027|01']).toMatchObject({period:'2027, Week 01, Dec 31',rows:[{policy:'00013',events:[{impact:-7500}]}]});
    expect((await f.sync([submit])).body.state).toBe('saved');
    expect(f.doc.weekly?.['submit|2027|01']).toMatchObject({source:'submit'});
    expect(JSON.stringify(f.backup())).not.toMatch(/payee/i);
    expect({...f.doc,weekly:undefined}).toEqual(emptyDoc());
    expect(readBackup(f.backup()).ok).toBe(true);
    expect(describeRestore(emptyDoc(),f.backup()).back).toBe(3);
  });
  it('fills gaps and skips unchanged statements. Any changed date or event stops the whole batch', async()=>{
    const f=fake();
    await f.sync([advance()]);
    expect((await f.sync([advance('2027, Week 01, Dec 31')],0)).body).toEqual({state:'unchanged',added:0,skipped:1});
    expect((await f.sync([advance(),advance(prior)])).body).toEqual({state:'saved',added:1,skipped:1});
    expect((await f.sync([advance(older),advance(first,7500)])).body.state).toBe('review');
    expect((await f.sync([advance('2027, Week 1, Dec 30')])).body.state).toBe('review');
    expect((await f.sync([advance(older)],1)).body.state).toBe('stale');
    expect(f.history).toHaveLength(2);
    expect(f.doc.weekly?.['advance|2026|51']).toBeUndefined();
  });
  it('uses the calendar side of the statement year boundary and the Eastern day for every event',async()=>{
    const testAt = (report: unknown, utc: string) => importArchiveWeekly(raw([report]),fake().store,Date.parse(utc),payee);
    // Dec 31 belongs to the previous calendar year on this Week 01 statement.
    expect((await testAt(advance(), '2026-12-31T04:59Z')).body.state).toBe('invalid');
    expect((await testAt(advance(), '2026-12-31T05:00Z')).body.state).toBe('saved');
    for (const week of [52,53]) {
      const r=advance('2026, Week '+week+', Jan 2');
      expect((await testAt(r, '2027-01-02T04:59Z')).body.state).toBe('invalid');
      expect((await testAt(r, '2027-01-02T05:00Z')).body.state).toBe('saved');
    }
    const future = '2027-01-03', e = submit.rows[0].events[0];
    const f=fake();
    for (const report of [
      advance('2027, Week 02, Jan 3'),
      {...advance(),rows:[{...row,events:[event,{...event,run:future}]}]},
      {...submit,rows:[{...row,events:[{...e,run:future}]}]},
      {...submit,rows:[{...row,events:[{...e,submitted:future}]}]},
    ]) expect((await f.sync([report])).body.state).toBe('invalid');
    expect(f.history).toHaveLength(0);
  });
  it('checks setup, each personal payee and each request before loading any data', async()=>{
    const f=fake();
    f.store.load=async()=>{throw Error('must not load');};
    const send=(x:unknown, owner:string|undefined)=>importArchiveWeekly(x,f.store,now,owner);
    expect((await send(raw([advance()]),undefined)).body.state).toBe('setup');
    expect((await send({...raw([advance()]),payee:'OTHER'},payee)).body.state).toBe('identity');
    expect((await f.sync([advance(),{...advance(prior),payee:'OTHER'}])).body.state).toBe('identity');
    for (const reports of [
      [], [advance(),submit], [advance(),advance('2027, Week 01, Dec 31')], [advance('2027, Week 54, Jan 1')],
      [{...advance(),rows:[{...row,own:false,events:[event]}]}], [advance(first,0.1)],
      [{...advance(),rows:[...advance().rows,...advance().rows]}], [{...advance(),unrecognized:'x'}],
      [{...advance(),rows:[{...row,events:[{...event,payee}]}]}], Array(111).fill(advance()),
    ]) expect((await f.sync(reports)).body.state).toBe('invalid');
    expect((await f.sync([{...advance(),extra:'é'.repeat(760000)}])).status).toBe(413);
  });
  it('keeps unrelated weeks across undo, then restores the original document and protects removed keys',async()=>{
    const f=fake();
    await f.sync([advance(),advance(prior)]);
    await f.sync([submit]);
    f.undo(1);
    expect(Object.keys(f.doc.weekly!)).toEqual(['submit|2027|01']);
    expect((await f.sync([advance(older),advance(prior)])).body.state).toBe('review');
    f.undo(2);
    expect(f.doc).toStrictEqual(emptyDoc());
    expect(readBackup(f.backup()).ok).toBe(true);
    expect((await f.sync([advance()])).body.state).toBe('review');
    const file=f.backup();
    // Tamper with both images of a subsequently erased record: replay alone would still balance.
    for (const c of file.history.flatMap(h=>h.changes)) {
      if (c.after) Object.assign(c.after,{payee});
      if (c.before) Object.assign(c.before,{payee});
    }
    expect(readBackup(file).ok).toBe(false);
  });
  it('refuses noncanonical keys or unowned data on restore, and refuses undo over newer edits',async()=>{
    const f=fake();
    await f.sync([advance()]);
    const key='advance|2027|01', w=f.doc.weekly![key];
    for(const weekly of [{},{wrong:w},{[key]:{...w,payee}},{[key]:{...w,period:first}},
      {[key]:{...w,rows:w.rows.map(r=>({...r,own:false}))}},{[key]:{...w,rows:[...w.rows,...w.rows]}}])
      expect(readDoc({...f.doc,weekly})).toBeNull();
    const changed={...f.doc,weekly:{[key]:{...w,period:'2027, Week 01, Dec 30'}}};
    expect(takeBack(changed,f.history[0].changes).ok).toBe(false);
  });
  it('does not report success when another revision wins during validation or commit',async()=>{
    const f=fake();
    await f.sync([advance()]);
    f.store.backup=async()=>({revision:2,doc:f.doc,history:f.history});
    expect((await f.sync([submit])).body.state).toBe('stale');
    const g=fake();
    g.store.save=async()=>({state:'stale',revision:1});
    expect((await g.sync([submit])).body.state).toBe('stale');
  });
});
