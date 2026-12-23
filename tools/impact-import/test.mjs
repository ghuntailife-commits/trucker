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
 for(const rider of ['ADB 100 1.00 01/50 40','ADB 100.00 1.00','AD&D 100.00 1.00 01/50','BAD&D 100.00 1.00 01/50 40',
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

const sent=await build({absWorkingDir:here,entryPoints:['dispatch.mjs'],bundle:true,format:'esm',write:false,platform:'node'});
const {fill,SAY,SITES}=await import('data:text/javascript;base64,'+Buffer.from(sent.outputFiles[0].text).toString('base64'));
/** Tabs as Chrome lists them. Each has what its import box looks like: none, empty, text… */
function chromeWith(tabs,{between}={}){
  const log={sent:[],asked:0,front:null,window:null};
  return {log,
    tabs:{query:async({url})=>{log.sites=url;return tabs.map((t,i)=>({id:i+1,windowId:t.window||1,discarded:t.asleep}))},
      get:async id=>{const t=tabs[id-1];if(t.state==='closed')throw Error('No tab with id: '+id+'.');if(t.get)return t.get(id);return {id,url:t.state==='left'?'https://example.com/':'https://dispatchdialer.com/'}},
      update:async id=>{log.front=id;return {id,windowId:tabs[id-1].movedTo||tabs[id-1].window||1}}},
    windows:{update:async(id,o)=>{if(o.focused)log.window=id}},
    scripting:{executeScript:async({target,args})=>{
      const t=tabs[target.tabId-1];
      if(t.state==='error page')throw Error('Frame with ID 0 is showing error page');
      if(t.state==='closed')throw Error('No tab with id: '+target.tabId);
      if(t.state==='left'||t.state==='denied'||t.get)throw Error('Cannot access contents of the page');
      if(t.state==='hangs')return new Promise(()=>{});
      if(!args.length){log.asked++;assert.equal(target.documentIds,undefined);const r=[{result:t.state,documentId:t.page||'page'+target.tabId}];if(log.asked===tabs.filter(x=>!x.asleep).length)between?.(tabs);return r}
      if(target.documentIds[0]!==(t.page||'page'+target.tabId))throw Error('No document with id');
      if(t.state==='empty'){log.sent.push([target.tabId,args[0]]);t.state='text';return [{result:'filled'}]}
      return [{result:t.state}];
    }}};
}
const refused=async(tabs,why,options)=>{const c=chromeWith(tabs,options);await assert.rejects(fill(c,'POLICY',30),error=>error.why===why&&error.message===SAY[why]);assert.deepEqual(c.log.sent,[]);assert.equal(c.log.front,null)};
test('several Dispatch tabs and windows: only the one with the open, empty box gets the text, and it comes to the front',async()=>{
  const c=chromeWith([{state:'none'},{state:'none',window:2},{state:'empty',window:3},{state:'none',window:3},{state:'closed'},{state:'left'},{state:'none',asleep:true}]);
  await fill(c,'POLICY',30);
  assert.deepEqual(c.log.sent,[[3,'POLICY']]);assert.deepEqual([c.log.front,c.log.window],[3,3]);
  assert.deepEqual(c.log.sites,['https://dispatchdialer.com/*','https://www.dispatchdialer.com/*']);assert.equal(SITES.length,2);
});
test('nothing is sent when the right box is not certain',async()=>{
  await refused([],'notab');
  await refused([{state:'none',asleep:true}],'notab');
  await refused([{state:'none'},{state:'none'}],'none');
  await refused([{state:'empty'},{state:'empty',window:2}],'several');
  await refused([{state:'empty'},{state:'text'}],'several');
  await refused([{state:'empty'},{state:'preview'}],'several');
  await refused([{state:'several'}],'several');
  await refused([{state:'empty'},{state:'hangs'}],'silent');
});
test('a Dispatch tab that cannot be checked stops the fill unless Chrome confirms it closed or left Dispatch',async()=>{
  await refused([{state:'empty'},{state:'denied'}],'blocked');
  await refused([{state:'empty'},{state:'error page'}],'blocked');
  await refused([{state:'denied'},{state:'empty',window:2}],'blocked');
  for(const away of ['closed','left']){const c=chromeWith([{state:'empty'},{state:away}]);await fill(c,'POLICY',30);assert.deepEqual(c.log.sent,[[1,'POLICY']])}
});
test('only a positive answer from Chrome lets a tab that could not be checked be skipped',async()=>{
  const cases={
    'generic error':()=>{throw Error('Something went wrong')},
    'transient error':()=>{throw Error('Tabs cannot be edited right now (user may be dragging a tab).')},
    'no tab object':()=>undefined,
    'missing url':id=>({id}),
    'empty url':id=>({id,url:''}),
    'redacted url, pending elsewhere':id=>({id,pendingUrl:'https://example.com/'}),
    'leaving, still loading Dispatch':id=>({id,url:'https://example.com/',pendingUrl:'https://www.dispatchdialer.com/pos'}),
    'still on Dispatch':id=>({id,url:'https://dispatchdialer.com/pos'}),
    'bare Dispatch address':id=>({id,url:'https://www.dispatchdialer.com'}),
  };
  for(const [name,get] of Object.entries(cases)){
    const c=chromeWith([{state:'empty'},{state:'x',get}]);
    await assert.rejects(fill(c,'POLICY',30),error=>error.why==='blocked',name);assert.deepEqual(c.log.sent,[],name);
  }
  const away={
    'confirmed closed':null,
    'confirmed departure':id=>({id,url:'https://example.com/'}),
    'departed, loading elsewhere':id=>({id,url:'https://mobile.impact.ailife.com/Lead/Inbox',pendingUrl:'https://example.com/'}),
    'look-alike host':id=>({id,url:'https://dispatchdialer.com.example.net/'}),
  };
  for(const [name,get] of Object.entries(away)){
    const c=chromeWith([{state:'empty'},get?{state:'x',get}:{state:'closed'}]);
    await fill(c,'POLICY',30);assert.deepEqual(c.log.sent,[[1,'POLICY']],name);
  }
});
test('text that is already there, a preview, or a busy box is left alone, each with its own message',async()=>{
  for(const state of ['text','preview','locked'])await refused([{state:'none'},{state}],state);
  assert.equal(new Set(Object.values(SAY)).size,Object.keys(SAY).length);
});
test('the page is checked again right before the text goes in',async()=>{
  await refused([{state:'empty'}],'changed',{between:t=>{t[0].page='reloaded'}});
  await refused([{state:'empty'}],'changed',{between:t=>{t[0].state='none'}});
  await refused([{state:'empty'}],'text',{between:t=>{t[0].state='text'}});
});
test('a large batch keeps every policy',()=>{
  const n=1500,result=reconcile(Array.from({length:n},(_,i)=>fixture(String(2000000+i)).replace('20 TEST',i+' TEST')));
  assert.equal(result.count,n);assert.equal(new Set(result.text.match(/PolicyNumber \d+/g)).size,n);
});

import {parseHeld,selectHeld} from './held.mjs';
test('retry reads only requested, verified positions even with Combined names',()=>{
 const names=Array.from({length:175},(_,i)=>'TEST, PERSON '+(i+1)+' Combined (1)');
 const urls=names.map((_,i)=>'url-'+i);
 const indexes=Array.from({length:26},(_,i)=>i*6+2);
 const list=indexes.map(i=>(i+1)+'. '+names[i]+' (Plan row mismatch)').join('\r\n');
 const requested=parseHeld(list);
 const result=selectHeld(requested,names,urls);
 assert.deepEqual(result.urls,indexes.map(i=>urls[i]));
 assert.deepEqual(result.positions,indexes.map(i=>i+1));
 assert.throws(()=>selectHeld(requested,names.slice(1),urls));
 assert.throws(()=>selectHeld(requested,[...names,names[2]],urls));
 assert.throws(()=>parseHeld(list+'\n'+list));
 assert.throws(()=>parseHeld('3, 9, 15'));
 assert.throws(()=>parseHeld(''));
});
test('AD&D rows preserve the original code, amount and zero premium',()=>{
 const text=a.replace('Comments:', 'AD&D 50000.00 0.00 01/50 40\nComments:');
 assert.equal(reconcile([{text,rows:[2]}]).count,1);
 assert.deepEqual(checkPage({text,rows:[2]})[0].plans[1],{plan:'AD&D',coverage:50000,annPrem:0,cease:'01/50',age:'40'});
});
