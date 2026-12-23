import {parseHeld,selectHeld} from './held.mjs';
import {inbox,openDetail,details} from './page.mjs';
import {SITES,Refused,fill} from './dispatch.mjs';
import {reconcile} from './batch.mjs';
const $=id=>document.getElementById(id), source=Number(location.hash.slice(1));
const status=t=>$('status').textContent=t;
let batch=null;
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
function active(run){
  if(run!==batch)throw Error('Stopped');
}
async function runIn(run,id,func,...args){
  active(run);
  const [frame]=await chrome.scripting.executeScript({target:{tabId:id},func,args});
  active(run);
  return frame.result;
}
async function wait(run,read){
  for(let i=0;i<40;i++){
    active(run);
    const value=await read();
    if(value)return value;
    await delay(400);
  }
  throw Error('Page did not finish loading');
}
async function getPage(run,from){
  return wait(run,async()=>{
    const x=await runIn(run,source,inbox,'');
    if(x?.error)throw Error(x.error);
    if(x&&x.from===from)return x;
    if(x&&from===1&&!run.started)throw Error('Go to page one before starting.');
  });
}
async function scan(run){
  const seen=new Set();
  let page=await getPage(run,1);
  run.started=true;
  const total=page.total;
  if(run.sample){
    const two=page.rows.filter(row=>row.pos).slice(0,2);
    run.urls=two.map(row=>row.url);
    run.names=two.map(row=>row.name);
    run.total=total;
    if(!run.urls.length)throw Error('No POS entries visible on page one.');
    if(new Set(run.urls).size!==run.urls.length)throw Error('Repeated lead link.');
    $('pos').textContent=run.urls.length;
    return capture(run);
  }
  run.total=total;
  $('total').textContent=total;
  $('progress').max=total;
  while(true){
    if(page.total!==total || page.to>total || page.to<page.from)throw Error('Inbox changed during the scan.');
    for(const row of page.rows){
      if(seen.has(row.url))throw Error('Repeated lead link. Check inbox ordering.');
      seen.add(row.url);
      if(row.pos){run.urls.push(row.url);run.names.push(row.name)}
    }
    $('pos').textContent=run.urls.length;
    $('progress').value=page.to;
    status('Checked '+page.to+' of '+total+' inbox entries.');
    if(page.to===total)break;
    const previous=await runIn(run,source,inbox,'Next');
    if(previous?.from!==page.from || previous?.total!==total)throw Error('Inbox changed during navigation.');
    page=await getPage(run,page.to+1);
  }
  if(seen.size!==total)throw Error('Inbox counts disagree.');
  if(page.from!==1){
    await runIn(run,source,inbox,'1');
    await getPage(run,1);
  }
  if(!run.urls.length)throw Error('No POS entries in this inbox.');
  if(run.requests){
    Object.assign(run,selectHeld(run.requests,run.names,run.urls));
    run.requests=null;
    $('retryList').value='';
    $('capture').textContent='Read '+run.urls.length+' held entries';
    status('Matched '+run.urls.length+' held entries out of '+$('pos').textContent+' POS entries. Check the count before reading.');
  }else status(run.urls.length+' POS entries ready. '+(total-run.urls.length)+' other entries excluded.');
  $('capture').hidden=false;
}
async function readOne(run,url){
  const home='https://mobile.impact.ailife.com/Lead/Inbox';
  const tab=await chrome.tabs.create({url:home,active:false});
  try{
    await wait(run,async()=>{
      const state=await chrome.tabs.get(tab.id);
      if(state.status!=='complete'||state.url==='about:blank')return null;
      if(state.url!==home)throw Error('Impact redirected the inbox. Check your sign-in.');
      return true;
    });
    if(!await runIn(run,tab.id,openDetail,url))throw Error('Impact could not open the detail link.');
    let previous,stale=0;
    return await wait(run,async()=>{
      const state=await chrome.tabs.get(tab.id);
      if(state.status!=='complete')return null;
      if(state.url===home && stale++<3)return null;
      if(state.url!==url)throw Error('Impact redirected the detail page. Check your session and assigned inbox.');
      const page=await runIn(run,tab.id,details,url);
      const snapshot=JSON.stringify(page);
      if(page&&snapshot===previous)return page;
      previous=snapshot;
    });
  }finally{await chrome.tabs.remove(tab.id).catch(()=>{});}
}
// One entry, tried twice. The inbox opened both times, so the session is
// fine and only this entry is the problem: hold it and carry on. Anything
// wrong with the session itself throws a Pause, which keeps what was read.
class Pause extends Error{}
async function readEntry(run,url){
  for(let attempt=0;;attempt++){
    try{return await readOne(run,url)}
    catch(error){
      active(run);
      if(!/^(Impact redirected the detail|Impact could not|Page did not finish)/.test(error.message))
        throw new Pause(error.message);
      if(attempt)return {error:/redirected|could not/.test(error.message)?'Impact would not open it':'Page did not finish loading'};
      await delay(650);
    }
  }
}
async function capture(run){
  $('capture').hidden=$('resume').hidden=true;
  $('progress').max=run.urls.length;
  $('progress').value=run.pages.length;
  let failed=0;
  while(run.pages.length<run.urls.length){
    active(run);
    const i=run.pages.length;
    status('Reading POS entry '+(i+1)+' of '+run.urls.length+'…');
    const page=await readEntry(run,run.urls[i]);
    active(run);
    failed=page.error?failed+1:0;
    // Several in a row is the site or the sign-in, not the entries.
    // Asked once per spot, so entries that really cannot open are held next time.
    if(failed&&failed%3===0&&run.asked!==i){
      run.asked=i;
      run.pages.length-=2;
      $('read').textContent=$('progress').value=run.pages.length;
      throw new Pause('Three entries in a row did not open.');
    }
    run.pages.push(page);
    $('read').textContent=run.pages.length;
    $('progress').value=run.pages.length;
    await delay(650);
  }
  active(run);
  const position=i=>run.positions?.[i]??i+1;
  const pages=run.pages,warnings=pages.flatMap((page,i)=>/additional policies/i.test(page.text||'')?[position(i)]:[]);
  const result=reconcile(pages);
  $('unique').textContent=result.count;
  const notes=[];
  if(result.held.length)notes.push('Held POS entries excluded from transfer · '+result.held.length+'. Check them by hand in Impact.');
  $('held').replaceChildren(...result.held.map(h=>{
    const item=document.createElement('li');
    item.textContent=position(h.position-1)+'. '+(run.names[h.position-1]||'POS entry')+' ('+h.reason+')';
    return item;
  }));
  if(result.pending)notes.push('Pending copies ignored · '+result.pending+'. Kept the earlier policy records.');
  if(warnings.length)notes.push('Impact flags additional policies on POS entries '+warnings.join(', ')+'. Check routing before import. Counts include visible policies only.');
  $('routing').textContent=notes.join(' ');
  $('routing').hidden=!notes.length;
  if(!result.count){clear('All entries held. Nothing transferred or saved.',true);return}
  run.result=result;
  run.urls=[];
  run.pages=[];
  $('testnote').hidden=!run.sample;
  $('review').hidden=false;
  if(run.sample){
    status('Test only. Entries checked · '+pages.length+'. Unique policies · '+result.count+'. Plan rows including repeats · '+result.rows+'. Nothing transferred or saved.');
    return;
  }
  status((run.positions?'Held entries only. Compare with the original batch before saving. ':'Review required. ')+run.result.count+' unique policies and '+run.result.repeats+' identical repeats. No records saved.');
}
function clear(message,keepCounts=false){
  batch=null;
  $('retryPanel').hidden=false;
  $('retryList').value='';
  $('capture').textContent='Read POS details';
  $('review').hidden=$('capture').hidden=$('resume').hidden=$('testnote').hidden=true;
  $('stop').disabled=$('send').disabled=true;
  $('issues').textContent='';
  $('scan').disabled=$('sample').disabled=false;
  $('confirm').checked=false;
  $('progress').value=0;
  if(!keepCounts){$('held').replaceChildren();$('routing').hidden=true}
  if(!keepCounts)for(const key of ['total','pos','read','unique'])$(key).textContent='—';
  status(message);
}
function start(task){
  const run=batch;
  task(run).catch(err=>{
    if(run!==batch)return;
    if(err instanceof Pause){
      // Read entries stay in this tab. Nothing partial is ever offered.
      $('resume').hidden=false;
      status('Paused after '+run.pages.length+' of '+run.urls.length+' POS entries. '+(/^(Impact redirected|Three)/.test(err.message)?err.message:'Check the connection.')+' Sign in to Impact again if needed, open the inbox in the same tab, then press Resume.');
      return;
    }
    const issue=/^(Impact redirected|Impact could not|Page did not finish loading|Open the Impact|Select Me|Clear |Go to page|The inbox|No POS|Repeated lead|Incomplete policy|Missing policy|Conflicting copies|Household boundaries|Policy totals)/.test(err.message)?err.message:'Check the session, page layout and connection.';
    clear('Stopped after '+$('read').textContent+' complete detail pages. No batch transferred. '+issue);
  });
}
$('scan').onclick=()=>begin(false);
$('sample').onclick=()=>begin(true);
$('retry').onclick=()=>{
  try {begin(false,parseHeld($('retryList').value))}
  catch(error){status(error.message)}
};
function begin(sample,requests=null){
  if(!Number.isInteger(source)||source<=0){status('Open your Impact inbox and click the extension there.');return;}
  if(batch)return;
  $('retryPanel').hidden=true;
  $('retryList').value='';
  batch={urls:[],names:[],pages:[],sample,requests};
  $('routing').hidden=true;
  $('held').replaceChildren();
  $('sample').disabled=true;
  for(const key of ['total','pos','read','unique'])$(key).textContent='—';
  $('scan').disabled=true;
  $('stop').disabled=false;
  $('issues').textContent='';
  start(scan);
};
$('capture').onclick=()=>start(capture);
$('resume').onclick=()=>{
  $('resume').hidden=true;
  start(async run=>{
    // Same agent, same filters, same number of entries, or the batch no longer matches the inbox.
    let page;
    try{page=await wait(run,async()=>{
      const x=await runIn(run,source,inbox,'');
      if(x?.error)throw Error(x.error);
      return x;
    })}catch(error){active(run);throw new Pause('Impact redirected the inbox. '+(/^(Select|Clear|Open)/.test(error.message)?error.message:''))}
    if(page.total!==run.total)throw Error('The inbox changed since this batch started. Start again.');
    return capture(run);
  });
};
// A closed tab loses the batch, so ask first while there is something to lose.
addEventListener('beforeunload',event=>{
  if(batch&&!batch.sent&&(batch.pages.length||batch.result))event.preventDefault();
});
$('stop').onclick=()=>clear('Batch discarded. Return Impact to page one before restarting.');
$('confirm').onchange=()=>{$('send').disabled=!$('confirm').checked};
$('send').onclick=async()=>{
  const run=batch;
  if(!run?.result||!$('confirm').checked)return;
  const permission={origins:SITES.map(site=>site+'/*')};
  $('send').disabled=$('confirm').disabled=$('stop').disabled=true;
  $('issues').textContent='';
  try{
    if(!await chrome.permissions.request(permission))throw new Refused('permission');
    await fill(chrome,run.result.text);
    run.sent=true;
    const count=run.result.count;
    // Kept until Stop and clear, so a closed Dispatch dialog does not mean reading Impact again.
    status('Text transferred. Select Read policies in Dispatch and verify '+count+(count===1?' policy':' policies')+' and every household match'+(run.sample?', then press Cancel. This was a test.':' before saving. Press Stop and clear here when you are done.'));
  }catch(error){
    $('issues').textContent=error instanceof Refused?error.message:'Something went wrong and the transfer was not confirmed. Check the Dispatch box before trying again.';
  }finally{
    await chrome.permissions.remove(permission).catch(()=>{});
    $('stop').disabled=$('confirm').disabled=false;
    $('confirm').checked=false;
    $('send').disabled=true;
  }
};
