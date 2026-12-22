import {test} from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {fileURLToPath} from 'node:url';
const here=fileURLToPath(new URL('.',import.meta.url));
process.chdir(here);
const compiled=await build({absWorkingDir:here,entryPoints:['batch.mjs'],bundle:true,format:'esm',write:false,platform:'node'});
const {checkPage,reconcile}=await import('data:text/javascript;base64,'+Buffer.from(compiled.outputFiles[0].text).toString('base64'));
const fixture=(id,plan='WLEX4FN')=>`Policy Details
LANE, AVERY 40 Female
Owner(s):
LANE, AVERY
Insured
LANE AVERY
20 TEST ST MIAMI FL 33127
Mobile: 3055550132
MonthlyBilling 10.00
PolicyNumber ${id}
Stage Active
Plan Coverage AnnPrem Cease Age
${plan} 10000.00 120.00 01/50 40
Comments: Sample
Requirements:`;
const a=fixture('1234567'), b=fixture('1234568');
test('one primary and one associated policy',()=>{
 const pair=a+'\nAssociated Household Policies\n'+b.slice(b.indexOf('Insured'));
 assert.equal(reconcile([pair]).count,2);
});
test('separate primary pages retain their own policy numbers',()=>assert.equal(reconcile([a,b]).count,2));
test('count identical repeats once',()=>assert.equal(reconcile([a,a]).repeats,1));
test('hold both conflicting copies but pass the independent household',()=>{
 const result=reconcile([a,fixture('1234567','TERM'),b]);
 assert.equal(result.count,1);
 assert.deepEqual(result.held.map(h=>h.position),[1,2]);
 assert.doesNotMatch(result.text,/1234567/);
});
test('reject incomplete, empty or unparsed records',()=>{
 for(const t of ['',a.replace('Requirements:',''),a.replace('1234567',''),a.replace('WLEX4FN','?'),a.replace('Stage Active','')])assert.throws(()=>checkPage(t));
});

test('two visible households with eleven plan rows retain their grouping and routing warning',()=>{
  function page(index,counts){
    const blocks=counts.map((n,i)=>{
      const entry=fixture(String(1200000+index*100+i)).replace('Comments:', 'ADB 2500.00 4.00 01/50 40\n'.repeat(n-1)+'Comments:');
      return i?entry.slice(entry.indexOf('Insured')):entry;
    });
    return blocks[0]+'\nAssociated Household Policies\n'+blocks.slice(1).join('\n');
  }
  const first=page(0,[3,2])+'\nThis household has additional policies routing to a different office.';
  const second=page(1,[4,1,1]).replaceAll('LANE','PARK').replaceAll('AVERY','RILEY').replaceAll('20 TEST','36 SAMPLE').replaceAll('3055550132','3055550178');
  const result=reconcile([first,second]);
  assert.equal(result.count,5);
  assert.deepEqual([first,second].flatMap(page=>checkPage(page).map(p=>p.plans.length)),[3,2,4,1,1]);
  assert.ok(checkPage(first).some(p=>p.alerts.some(a=>a.includes('additional policies'))));
});
test('keep issued policy over its marked pending copy, including a copy without Requirements',()=>{
 const pending=a.slice(a.indexOf('Insured')).replace('Stage Active','StatusCode Submitted').replace('Requirements:','');
 const text=a+'\nPolicy Pending data\n'+pending;
 const result=reconcile([{text,rows:[1,1]},b]);
 assert.equal(result.count,2);
 assert.equal(result.pending,1);
 assert.doesNotMatch(result.text,/Submitted|Pending data/);
 assert.match(result.text,/Stage Active/);
 assert.equal(reconcile([text.replace('Policy Pending data',''),b]).held.length,1);
 assert.equal(reconcile([text.replace('LANE AVERY\n20','OTHER NAME\n20').replace('Submitted','Active'),b]).held.length,1);
});
test('exclude malformed riders in any policy without discarding unrelated pages',()=>{
 for(const rider of ['ADB 100 1.00 01/50 40','ADB 100.00 1.00','AD&D 100.00 1.00 01/50 40',
    'ABCDEFGHIJK 100.00 1.00 01/50 40','ADB $100.00 1.00 01/50 40']){
   const text=a.replace('Comments:',rider+'\nComments:');
   const result=reconcile([{text,rows:[2]},b]);
   assert.equal(result.count,1);
   assert.deepEqual(result.held,[{position:1,reason:'Plan row mismatch'}]);
   assert.doesNotMatch(result.text,/1234567/);
 }
});
test('reject missing plan tables even if the policy text alone parses',()=>{
 const result=reconcile([{text:a,rows:[]}]);
 assert.equal(result.count,0);
 assert.equal(result.text,'');
 assert.equal(result.held.length,1);
});
test('marked pending copy tolerates Impact midnight formatting without accepting conflicting dates',()=>{
 const page=dob=>a.replace('Mobile:', 'Dob: 02/04/81\nMobile:')+'\nPolicy Pending data\n'+
   a.slice(a.indexOf('Insured')).replace('Stage Active','StatusCode Submitted').replace('Mobile:', 'Dob: '+dob+'\nMobile:');
 assert.equal(reconcile([page('02/04/1981 12:00:00 AM')]).pending,1);
 assert.equal(reconcile([page('02/05/1981 12:00:00 AM')]).held.length,1);
});
test('reciprocal primary and associated views keep one household and preserve own-field conflicts',()=>{
 const second=b.replaceAll('AVERY','CASEY');
 const pair=(x,y)=>x+'\nAssociated Household Policies\n'+y.slice(y.indexOf('Insured'));
 const one=pair(a,second),two=pair(second,a);
 const result=reconcile([one,two]);
 assert.equal(result.count,2);
 assert.equal(result.repeats,2);
 assert.deepEqual(result.held,[]);
 assert.equal(reconcile([one,two.replace('MonthlyBilling 10.00','MonthlyBilling 11.00')]).held.length,2);
 assert.equal(reconcile([one,two.replace('Stage Active','Stage Lapsed')]).held.length,2);
});
test('a third associated member can appear under either reciprocal primary',()=>{
 const second=b.replaceAll('AVERY','CASEY'),third=fixture('1234569').replaceAll('AVERY','TERRY');
 const associated=p=>p.slice(p.indexOf('Insured'));
 const page=(x,y)=>x+'\nAssociated Household Policies\n'+associated(y)+'\n'+associated(third);
 const result=reconcile([page(a,second),page(second,a)]);
 assert.equal(result.count,3);
 assert.equal(result.held.length,0);
});

test('an entry that could not be read is held and the rest carry on',()=>{
  const result=reconcile([{error:'Impact would not open it'},a]);
  assert.equal(result.count,1);
  assert.deepEqual(result.held,[{position:1,reason:'Impact would not open it'}]);
});
