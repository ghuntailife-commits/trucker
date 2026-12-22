import {preview} from './page.mjs';
// Finds the one Dispatch tab with an open, empty Import policies box, whatever else is open in any window, and fills it.
export const SITES=['https://dispatchdialer.com','https://www.dispatchdialer.com'];
const OPEN='In Dispatch, go to POS and press Import policies. Then press Fill Dispatch preview again.';
export const SAY={
  permission:'Chrome needs your permission to reach Dispatch. Press Fill Dispatch preview again and choose Allow.',
  notab:'Dispatch is not open in this Chrome. Open it and sign in. '+OPEN,
  none:'Dispatch is open, but the Import policies box is not. '+OPEN,
  several:'The Import policies box is open more than once. Close the extra ones so only one is left, then try again.',
  text:'The Import policies box already has text in it, so nothing was changed. Clear it or press Cancel and open it again, then try again.',
  preview:'The Import policies box already shows policies to review, so nothing was changed. Finish or cancel that one first, then try again.',
  locked:'The Import policies box is busy. Wait a moment, then try again.',
  silent:'A Dispatch tab did not answer, so the right one could not be confirmed. Reload or close that tab, then try again.',
  changed:'The Dispatch page changed before the text was sent, so nothing was filled. '+OPEN,
  failed:'Dispatch did not take the whole text. Press Cancel in Dispatch, open Import policies again, then try again.',
};
export class Refused extends Error{constructor(why){super(SAY[why]);this.why=why}}
const within=(ms,work)=>new Promise((resolve,reject)=>{
  const timer=setTimeout(()=>resolve('silent'),ms);
  work.then(resolve,reject).finally(()=>clearTimeout(timer));
});

/** Asks each Dispatch tab what its import box looks like. No policy text is sent. */
export async function findBox(api,ms=4000){
  // a tab Chrome put to sleep has no page in it, so it can have no box open either
  const tabs=(await api.tabs.query({url:SITES.map(site=>site+'/*')})).filter(tab=>!tab.discarded);
  if(!tabs.length)throw new Refused('notab');
  const found=await Promise.all(tabs.map(async tab=>{
    try{
      const got=await within(ms,api.scripting.executeScript({target:{tabId:tab.id},func:preview,args:[]}));
      if(got==='silent')return {tab,state:'silent'};
      return {tab,state:got?.[0]?.result||'silent',page:got?.[0]?.documentId};
    }catch{return {tab,state:'gone'}}   // closed meanwhile, or an error page instead of Dispatch
  }));
  const open=found.filter(x=>!['none','gone','silent'].includes(x.state));
  if(open.length>1)throw new Refused('several');
  if(open.length&&open[0].state!=='empty')throw new Refused(open[0].state);
  if(found.some(x=>x.state==='silent'))throw new Refused('silent');
  if(!open.length)throw new Refused('none');
  if(!open[0].page)throw new Refused('silent');
  return open[0];
}
/** Fills that box, on that same page only: a tab that was reloaded or went elsewhere since is refused. */
export async function fill(api,text,ms){
  const box=await findBox(api,ms);
  let state;
  try{
    const [got]=await api.scripting.executeScript({target:{tabId:box.tab.id,documentIds:[box.page]},func:preview,args:[text]});
    state=got?.result;
  }catch{throw new Refused('changed')}
  if(state!=='filled')throw new Refused(!state||state==='none'||state==='empty'?'changed':state);
  const tab=await api.tabs.update(box.tab.id,{active:true}).catch(()=>null);
  await api.windows.update((tab||box.tab).windowId,{focused:true}).catch(()=>{});
}
