// The screen's side of the AI conversation review. It sends where a call is, never what was said.
import {db} from './supabase';
import {REVIEW_CONSENT,revisionOf,skipLabels,type Case,type Reading,type SkipReason} from '../reports/showInsights';

async function token(){
  const {data}=await db().auth.getSession();
  if(!data.session)throw Error('Sign in again to continue.');
  return 'Bearer '+data.session.access_token;
}
/** Is the review turned on for this agent's calls? Anything but a clear yes is a no. */
export async function reviewAccess(agent:string,signal:AbortSignal):Promise<boolean>{
  try{
    const res=await fetch('/api/coach/show-patterns?agent='+encodeURIComponent(agent),{signal,headers:{Authorization:await token()}});
    return res.ok&&(await res.json()).on===true;
  }catch{return false}
}
/** One call. A reason means skip it and carry on. A thrown error means stop. It never asks for a call to be sent again:
 *  the server allows that only with RETRY_CONSENT and the retry it returned, and no screen offers it yet. */
export async function reviewOne(agent:string,row:Case,signal:AbortSignal):Promise<Reading|SkipReason>{
  const res=await fetch('/api/coach/show-patterns',{method:'POST',signal,
    headers:{'Content-Type':'application/json',Authorization:await token()},
    body:JSON.stringify({agent,id:row.id,consent:REVIEW_CONSENT,booked:row.sample.source?.booked,index:row.sample.source?.logIndex})});
  if(!res.ok)throw Error(res.status===503?'AI review is disabled. Standard reports still work.':
    res.status===403?'This agent’s calls are unavailable.':res.status===429?'Daily AI review limit reached. Continue tomorrow.':'Review interrupted. Retry the remaining calls.');
  const value=await res.json();
  if(value.skipped)return Object.hasOwn(skipLabels,value.reason)?value.reason:'invalid';
  if(!value.reading||value.rev!==revisionOf(row.lines))throw Error('A transcript changed. Reload this report.');
  return value.unsaved===true?{...value.reading,unsaved:true}:value.reading;
}
