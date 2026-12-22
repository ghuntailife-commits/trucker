import {inbox,openDetail,details,fillPreview} from './page.mjs';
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
    run.urls=page.rows.filter(row=>row.pos).slice(0,2).map(row=>row.url);
    if(!run.urls.length)throw Error('No POS entries visible on page one.');
    if(new Set(run.urls).size!==run.urls.length)throw Error('Repeated lead link.');
    $('pos').textContent=run.urls.length;
    return capture(run);
  }
  $('total').textContent=total;
  $('progress').max=total;
  while(true){
    if(page.total!==total || page.to>total || page.to<page.from)throw Error('Inbox changed during the scan.');
    for(const row of page.rows){
      if(seen.has(row.url))throw Error('Repeated lead link. Check inbox ordering.');
      seen.add(row.url);
      if(row.pos)run.urls.push(row.url);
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
  status(run.urls.length+' POS entries ready. '+(total-run.urls.length)+' other entries excluded.');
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
async function capture(run){
  $('capture').hidden=true;
  $('progress').value=0;
  $('progress').max=run.urls.length;
  const pages=[],warnings=[];
  for(const [i,url] of run.urls.entries()){
    active(run);
    status('Reading POS entry '+(i+1)+' of '+run.urls.length+'…');
    const page=await readOne(run,url);
    active(run);
    if(/additional policies/i.test(page.text))warnings.push(i+1);
    pages.push(page);
    $('read').textContent=i+1;
    $('progress').value=i+1;
    await delay(650);
  }
  active(run);
  const result=reconcile(pages);
  $('unique').textContent=result.count;
  const notes=[];
  if(result.held.length)notes.push('Held POS entries excluded from transfer · '+result.held.map(h=>h.position+' ('+h.reason+')').join(', ')+'.');
  if(result.pending)notes.push('Pending copies ignored · '+result.pending+'. Kept the earlier policy records.');
  if(warnings.length)notes.push('Impact flags additional policies on POS entries '+warnings.join(', ')+'. Check routing before import. Counts include visible policies only.');
  $('routing').textContent=notes.join(' ');
  $('routing').hidden=!notes.length;
  if(run.sample){
    const rows=result.rows;
    clear('Test only. Entries checked · '+pages.length+'. Unique policies · '+result.count+'. Plan rows including repeats · '+rows+'. Text discarded. Nothing transferred or saved.',true);
    return;
  }
  if(!result.count){clear('All entries held. Nothing transferred or saved.',true);return}
  run.result=result;
  run.urls=[];
  $('review').hidden=false;
  status('Review required. '+run.result.count+' unique policies and '+run.result.repeats+' identical repeats. No records saved.');
}
function clear(message,keepCounts=false){
  batch=null;
  $('review').hidden=$('capture').hidden=true;
  $('stop').disabled=$('send').disabled=true;
  $('scan').disabled=$('sample').disabled=false;
  $('confirm').checked=false;
  $('progress').value=0;
  if(!keepCounts)for(const key of ['total','pos','read','unique'])$(key).textContent='—';
  status(message);
}
function start(task){
  const run=batch;
  task(run).catch(err=>{
    if(run!==batch)return;
    const issue=/^(Impact redirected|Impact could not|Page did not finish loading|Open the Impact|Select Me|Clear |Go to page|The inbox|No POS|Repeated lead|Incomplete policy|Missing policy|Conflicting copies|Household boundaries|Policy totals)/.test(err.message)?err.message:'Check the session, page layout and connection.';
    clear('Stopped after '+$('read').textContent+' complete detail pages. No batch transferred. '+issue);
  });
}
$('scan').onclick=()=>begin(false);
$('sample').onclick=()=>begin(true);
function begin(sample){
  if(!Number.isInteger(source)||source<=0){status('Open your Impact inbox and click the extension there.');return;}
  if(batch)return;
  batch={urls:[],sample};
  $('routing').hidden=true;
  $('sample').disabled=true;
  for(const key of ['total','pos','read','unique'])$(key).textContent='—';
  $('scan').disabled=true;
  $('stop').disabled=false;
  $('issues').textContent='';
  start(scan);
};
$('capture').onclick=()=>start(capture);
$('stop').onclick=()=>clear('Batch discarded. Return Impact to page one before restarting.');
$('confirm').onchange=()=>{$('send').disabled=!$('confirm').checked};
$('site').onchange=()=>{$('confirm').checked=false;$('send').disabled=true};
$('send').onclick=async()=>{
  const run=batch,origin='https://'+$('site').value;
  if(run?.sample||!run?.result||!$('confirm').checked)return;
  const permission={origins:[origin+'/*']};
  $('send').disabled=$('site').disabled=$('confirm').disabled=true;
  try{
    if(!await chrome.permissions.request(permission))throw Error();
    active(run);
    const tabs=await chrome.tabs.query({url:origin+'/*'});
    if(tabs.length!==1)throw Error();
    $('stop').disabled=true;
    const ok=await runIn(run,tabs[0].id,fillPreview,origin,run.result.text);
    if(!ok)throw Error();
    const count=run.result.count;
    clear('Text transferred. Select Read policies in Dispatch and verify '+count+(count===1?' policy':' policies')+' and every household match before saving.');
    await chrome.tabs.update(tabs[0].id,{active:true}).catch(()=>{});
  }catch{
    if(batch===run){
      $('issues').textContent='Check Dispatch for existing text. Use one tab with an empty Import POS policies dialog and allow access to the correct site.';
      $('stop').disabled=false;
    }
  }finally{
    await chrome.permissions.remove(permission).catch(()=>{});
    $('site').disabled=$('confirm').disabled=false;
    $('confirm').checked=false;
  }
};
