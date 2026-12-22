import {it,expect} from 'vitest';
import {reviewItems,policiesFor,policyHistory} from '../app/ui/posWorkspace';
import {insuredBriefs,type PosPolicy} from '../src/pos/policy';
import type {Contact} from '../src/rules/types';
function record(name:string,stage='Active'){
  return {name,fields:{Stage:stage},beneficiary:'Parker Lane',requirements:'',alerts:[],plans:[],owner:'',payer:'',owners:''} as unknown as PosPolicy;
}
const all=[record('HAYES, DANIEL'),record('HAYES, MORGAN'),record('HAYES, DANIEL','Lapsed')];
it('matches displayed insured names to the original records, including inactive ones',()=>{
  const brief=insuredBriefs({pos:{policies:all}} as Contact,Date.now());
  expect(policiesFor(all,brief[0].name)).toEqual([all[0],all[2]]);
  expect(policiesFor(all,brief[1].name)).toEqual([all[1]]);
});
it('retains original household order and handles empty households',()=>{
 expect(policiesFor(all,'')).toBe(all);expect(reviewItems([])).toEqual([]);
});
it('keeps service flags tied to one record',()=>{
 const p={...all[0],beneficiary:'',requirements:'Verify',alerts:['Verify']};
 expect(reviewItems([...all,p])).toEqual([{p:all[2],flags:['Lapsed']},{p,flags:['No beneficiary shown on file','Verify']}]);
});
it('keeps pending separate from active and does not make flags for clean records',()=>{
 expect(reviewItems([record('LEE, J','Pending'),all[0]]).map(x=>x.flags)).toEqual([['Pending']]);
});
it('shows a decline only on the affected card even when Impact files it as lapsed',()=>{
 const p=record('HAYES, CASEY','Lapsed');
 Object.assign(p.fields,{StatusCode:'Declined',IssueDate:'01/01/18',MonthlyBilling:'94'});
 const policies=[...all,p],now=Date.now();
 const brief=insuredBriefs({pos:{policies}} as Contact,now);
 const history=brief.map(b=>policyHistory(policiesFor(policies,b.name),now));
 expect(history.map(h=>h.declines.length)).toEqual([0,0,1]);
 expect(history[2]).toMatchObject({lapsed:0,since:null});
 expect(brief[2]).toMatchObject({active:0,monthly:0,wl:0});
 expect(reviewItems([p])[0].flags).toContain('Declined');
 const active=record('HAYES, CASEY');
 active.fields.IssueDate='05/01/22';
 expect(policyHistory([active,p],now).since).toEqual(policyHistory([active],now).since);
 expect(policyHistory(policies,now).lapsed).toBe(1);
});
