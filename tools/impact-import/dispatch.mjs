import {preview} from './page.mjs';
// Finds the one Dispatch tab with an open, empty Import policies box, whatever else is open in any window, and fills it.
export const SITES=['https://dispatchdialer.com','https://www.dispatchdialer.com'];
const OPEN='In Dispatch, go to POS and press Import policies. Then press Fill Dispatch preview again.';
export const SAY={
  outdated:'This Dispatch tab needs the AD&D update. Nothing was filled. After the update is live, refresh Dispatch and reopen Import policies.',
  permission:'Chrome needs your permission to reach Dispatch. Press Fill Dispatch preview again and choose Allow.',
  notab:'Dispatch is not open in this Chrome. Open it and sign in. '+OPEN,
  none:'Dispatch is open, but the Import policies box is not. '+OPEN,
  several:'The Import policies box is open more than once. Close the extra ones so only one is left, then try again.',
  text:'The Import policies box already has text in it, so nothing was changed. Clear it or press Cancel and open it again, then try again.',
  preview:'The Import policies box already shows policies to review, so nothing was changed. Finish or cancel that one first, then try again.',
  locked:'The Import policies box is busy. Wait a moment, then try again.',
  silent:'A Dispatch tab did not answer, so the right one could not be confirmed. Reload or close that tab, then try again.',
  blocked:'A Dispatch tab could not be checked (it may be showing an error page), so nothing was filled. Reload or close that tab, then try again.',
  changed:'The Dispatch page changed before the text was sent, so nothing was filled. '+OPEN,
  failed:'Dispatch did not take the whole text. Press Cancel in Dispatch, open Import policies again, then try again.',
};
export class Refused extends Error{constructor(why){super(SAY[why]);this.why=why}}
const within=(ms,work)=>new Promise((resolve,reject)=>{
  const timer=setTimeout(()=>resolve('silent'),ms);
  work.then(resolve,reject).finally(()=>clearTimeout(timer));
});

/** A tab that could not be read counts as out of the way only when Chrome positively says so: it has no tab with that id
 *  (closed), or it shows a readable address, and any address it is loading, that is off both Dispatch addresses (left).
 *  Any other answer (another error, no tab object, an address Chrome won't show, a page still loading Dispatch) could still
 *  hold an open box, so the fill stops. */
export async function gone(api,tab){
  let now;
  try{now=await api.tabs.get(tab.id)}
  catch(error){return /^No tab with id\b/i.test(String(error?.message??error))}
  if(!now||typeof now.url!=='string'||!/^[a-z][a-z0-9+.-]*:/i.test(now.url))return false;
  const onDispatch=url=>SITES.some(site=>url===site||url.startsWith(site+'/'));
  if(onDispatch(now.url))return false;
  if(now.pendingUrl!=null&&(typeof now.pendingUrl!=='string'||onDispatch(now.pendingUrl)||!/^[a-z][a-z0-9+.-]*:/i.test(now.pendingUrl)))return false;
  return true;
}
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
    }catch{return {tab,state:await gone(api,tab)?'gone':'blocked'}}
  }));
  const open=found.filter(x=>!['none','gone','silent','blocked'].includes(x.state));
  if(open.length>1)throw new Refused('several');
  if(open.length&&open[0].state!=='empty')throw new Refused(open[0].state);
  if(found.some(x=>x.state==='blocked'))throw new Refused('blocked');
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
