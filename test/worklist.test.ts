import { describe, expect, it } from 'vitest';
import { emptyDoc, type Item } from '../src/productionPilot/doc';
import { newWork, ownerOf, type Step } from '../src/productionPilot/mod';
import type { SaleFact } from '../src/productionPilot/sales';
import { buildPilot, summarize } from '../src/productionPilot/view';
import { buildWorklist, workSummary } from '../src/productionPilot/worklist';

const now = Date.parse('2027-01-02T12:00:00Z');
const sale: SaleFact = { name:'Test Sale', at:Date.parse('2026-12-15T18:00Z'), spouse:false, original:80000,
  contactId:'test', type:'Standard', countable:80000, from:'POS', month:null, countsAt:null, noProdAt:null, declinedAt:null };
const pilot = (doc = emptyDoc()) => buildPilot({ doc, now, facts:[sale], unreadable:0, tz:'America/New_York' });
const waiting = (id:string, due: string | null, check: string | null): Item => ({
  id, who:'Test Person', kind:'mod', insuredId:null, policyId:null, text:'Check the letter', opened:'2026-12-29',
  due, reply:{day:'2026-12-30',what:'Contacted home office',check,at:now}, state:'waiting',
  ref:'M-11', at:now, answer:null, listed:null, past:[],
});

describe('Action required and Home', () => {
  it.each([
    ['2027-01-01','1 day overdue',1,0],
    ['2027-01-02','Due today',0,1],
    ['2026-12-30','3 days overdue',1,0],
  ] as const)('keeps a waiting deadline of %s ahead of a missed reminder', (due,timing,overdue,dueToday) => {
    const d=emptyDoc();
    d.items.m=waiting('m',due,'2026-12-31');
    const p=pilot(d), w=buildWorklist(p,[]);
    expect(w.open[0]).toMatchObject({day:due, timing, urgent:true, waiting:true});
    expect(w.waiting[0]).toBe(w.open[0]);
    expect(workSummary(p,summarize(p))).toMatchObject({open:1, overdue, dueToday, first:{timing}});
  });
  it.each([
    ['arc','Find out if the COD went through before sending another'],
    ['note','Find out if the note saved before adding another'],
  ] as [Step,string][])('prioritizes an uncertain %s even when the reply is pending', (step,next) => {
    const d=emptyDoc();
    d.items.old=waiting('old','2026-12-30',null);
    const m=d.items.m=waiting('m','2027-01-08','2027-01-06');
    m.mod=newWork({need:'cod',sent:[{id:'s',step,round:1,day:'2026-12-30',state:'unsure',ref:'',text:'',amount:null,
      skipped:[],at:now,owner:ownerOf(d,m,m.who),moved:[],apart:null,found:null,stands:null,replaced:null}]});
    const p=pilot(d), w=buildWorklist(p,[]);
    expect(w.open[0]).toMatchObject({key:'m',safety:true,waiting:true,next});
    expect(w.waiting[0]).toBe(w.open[0]);
    expect(workSummary(p,summarize(p))).toMatchObject({open:2,overdue:1,first:{key:'m',next}});
  });
  it('keeps the SGA check linked to its sale and counts it alongside waiting alerts, excluding temporary flags', () => {
    const d=emptyDoc(), id=[...pilot().people.keys()][0];
    d.tracks[id]={tags:{},stages:{sga:{day:'2026-12-30',note:'Approved',at:now}}};
    d.items.reminder=waiting('reminder',null,'2027-01-01');
    d.items.later=waiting('later',null,'2027-01-05');
    const p=pilot(d), w=buildWorklist(p,[{key:'impact|1',name:'MODs',policy:'••••0001',group:'impact',
      source:'Impact review',rank:4,when:'Review',title:'Needs review',date:'',next:'Verify',evidence:[]}]);
    const saved=w.open.filter(x=>!x.preview);
    expect(saved).toHaveLength(2);
    expect(saved.find(x=>x.task?.kind==='icm')).toMatchObject({task:{insuredId:id,item:null},next:'Check ICM Weekly Submit'});
    expect(workSummary(p,summarize(p))).toMatchObject({open:saved.length, waiting:2,overdue:0,dueToday:0});
  });
});
