// AI Calibration on the live site: storage, and reading a call. Server only.
import type { SupabaseClient } from '@supabase/supabase-js';
import { digits10 } from '../contacts/phones';
import { EVIDENCE_RULES,linesOf,recheck,turnTimes } from '../coach/showAnalysis';
import { eligibleCall } from '../coach/showEligible';
import { callKey,every } from '../coach/showReviewStore';
import { revisionOf,skipLabels,type Reading,type Cue } from '../reports/showInsights';
import type { LogEvent } from '../rules/types';
import { tagKind } from '../rules/tags';
import { phoneForms } from '../twilio/server';
import { FOCUS,type Answers,type Batch,type Load,type Note,type Placed,type Predicted,type Review,type Source,type Store } from './service';

/** One person, by who they are and not by their role. Other admins and managers get nothing. */
export const OWNER='george';
export const calibrationOn=(env:Record<string,string|undefined>=process.env)=>env.AI_CALIBRATION==='enabled';
export const mayCalibrate=(me:{agentId:string;role:string}|{error:string}):me is {agentId:string;role:string}=>!('error' in me)&&me.agentId===OWNER&&me.role==='admin';

const T=(t:'predictions'|'batches'|'calls'|'reviews'|'notes')=>'calibration_'+t;
type Raw=Record<string,unknown>&{created_at:string};
export function calibrationStore(db:SupabaseClient):Store{
  const read=async(t:Parameters<typeof T>[0],by:string)=>{
    const rows=await every<Raw>((from,to)=>db.from(T(t)).select('*',{count:'exact'}).order(by).order(t==='calls'?'call':'id').range(from,to));
    if(!rows)throw Error('Could not read '+T(t));
    return rows;
  };
  const must=({error}:{error:unknown})=>{if(error)throw Error('Could not save')};
  const dup=(e:unknown)=>(e as {code?:string}|null)?.code==='23505';
  return {
    async all(){
      const [p,b,c,r,n]=await Promise.all([read('predictions','created_at'),read('batches','created_at'),read('calls','batch'),read('reviews','created_at'),read('notes','created_at')]);
      const at=(x:Raw)=>({...x,at:Date.parse(x.created_at)});
      return {predictions:p.map(at) as unknown as Predicted[],batches:b.map(at) as unknown as Batch[],calls:c as unknown as Placed[],reviews:r.map(at) as unknown as Review[],notes:n.map(at) as unknown as Note[]};
    },
    async addBatch(batch,calls){
      const {data,error}=await db.from(T('batches')).insert(batch).select('id').single();
      if(error||!data)throw Error('Could not save');
      const put=await db.from(T('calls')).insert(calls.map((c,place)=>({...c,batch:data.id,place})));
      if(!put.error)return data.id as string;
      await db.from(T('batches')).delete().eq('id',data.id);
      if(dup(put.error))return 'taken';
      throw Error('Could not save');
    },
    async addReviews(rows){
      const {error}=await db.from(T('reviews')).insert(rows.map(r=>({...r,reviewer:OWNER})));
      if(dup(error))return 'taken';
      must({error});return 'ok';
    },
    addNote:async n=>must(await db.from(T('notes')).insert(n)),
    drop:async(batch,call)=>must(await db.from(T('calls')).delete().eq('batch',batch).eq('call',call)),
    async forget(household){
      // Everything judged about a call hangs from its AI answers, so removing those removes it all in one step.
      const gone=db.from(T('predictions')).delete();
      must(await (household?gone.eq('household',household):gone.not('id','is',null)));
      if(!household)must(await db.from(T('batches')).delete().not('id','is',null));
    }
  };
}
/** Removes notes past their 12 months. */
export const expireNotes=async(db:SupabaseClient,days:number,now=Date.now())=>!(await db.from(T('notes')).delete().lt('created_at',new Date(now-days*86_400_000).toISOString())).error;

type Any=any; // eslint-disable-line @typescript-eslint/no-explicit-any
/** One call, under the same rules as the AI review. Reads only. */
export const loadCall=(db:SupabaseClient):Load=>async source=>{
  const got=await eligibleCall(db,OWNER,source);
  if('error' in got)throw Error(got.error);
  if('skip' in got)return {gone:skipLabels[got.skip]};
  const {data,lines,call,covers}=got,times=turnTimes(data.payload);
  const heard=await db.from('quo_events').select('payload').eq('agent_id',OWNER).eq('type','call.recording.completed').in('call_id',call.ids).limit(1);
  const r:Any=(heard.data?.[0] as Any)?.payload?.data,o:Any=r?.resource??r?.object??{};
  const audio=[...(o.recordings??[]),...(o.media??[])].map((m:Any)=>m?.url).find(Boolean)??o.recordingUrl;
  return {rev:revisionOf(lines),day:source.booked,secs:call.seconds??null,...(typeof audio==='string'&&/^https:\/\//.test(audio)?{audio}:{}),...(covers==='unmeasured'?{gaps:true as const}:{}),
    lines:lines.map((l,i)=>({agent:l.startsWith('Agent:'),text:l.replace(/^(?:Agent|Contact):\s*/,''),at:times[i]??null}))};
};

/** The AI's saved reading as one state per behavior. */
export function answersOf(r:Pick<Reading,'findings'|'unknown'>):Answers{
  return Object.fromEntries(FOCUS.map((k:Cue)=>{const f=r.findings.find(x=>x.key===k);
    return [k,f?{state:'yes',turns:f.turns}:{state:r.unknown?.includes(k)?'unknown':'no',turns:[]}]})) as Answers;
}
/** One client's saved reviews, exactly as the AI review keeps them: fingerprints, booking times and line numbers. */
export type SavedRow={key:'dispatch-show-ai-calls';part:string;value:{calls:{booked:number[];results:Record<string,{rev:string;at:number;outcome:unknown}>}[]}};
/** Brings in answers the AI already gave. For each one it finds the booking and transcript in George's own records and
 *  checks every rule again, including today's evidence rules, so an answer they now refuse counts as "couldn't tell". Anything that no longer matches exactly is left out. Nothing is sent to the AI. */
export async function bringIn(db:SupabaseClient,row:SavedRow):Promise<{added:number;already:number;left:Record<string,number>}>{
  const out={added:0,already:0,left:{} as Record<string,number>},leave=(why:string)=>{out.left[why]=(out.left[why]??0)+1};
  for(const c of row.value.calls)for(const [version,saved] of Object.entries(c.results)){
    const reading=(saved.outcome as {reading?:Reading}).reading;
    if(!reading)continue;
    let found=false,why='Could not find the booking';
    for(const booked of c.booked){
      const month=new Date(booked).toISOString().slice(0,7);
      const log=await db.from('kv').select('value').eq('key','dispatch-agent-'+OWNER).eq('part','l:'+month).maybeSingle();
      if(log.error)throw Error('Could not read the bookings');
      const index=((log.data?.value??[]) as LogEvent[]).findIndex(e=>e.at===booked&&e.kind==='Tag'&&tagKind(e.tag)==='scheduled'&&callKey(digits10(e.phone))===row.part);
      if(index<0)continue;
      const number=digits10((log.data!.value as LogEvent[])[index].phone);
      const texts=await every<{id:string;payload:unknown}>((from,to)=>db.from('quo_events').select('id,payload',{count:'exact'}).eq('agent_id',OWNER).eq('type','call.transcript.completed').in('phone',phoneForms(number)).order('id').range(from,to));
      if(!texts)throw Error('Could not read the calls');
      const same=texts.filter(t=>revisionOf(linesOf(t.payload))===saved.rev);
      if(!same.length){why='The transcript changed';continue}
      for(const t of same){
        const source:Source={id:t.id,booked,index},got=await eligibleCall(db,OWNER,source);
        if('error' in got)throw Error(got.error);
        if('skip' in got){why=skipLabels[got.skip];continue}
        const {error}=await db.from(T('predictions')).insert({call:callKey(got.call.ids[0]),household:row.part,source,rev:saved.rev,version:version+'.'+EVIDENCE_RULES,answers:answersOf(recheck(reading,got.lines))});
        if(error&&error.code!=='23505')throw Error('Could not save');
        found=true;if(error)out.already++;else out.added++;
        break;
      }
      if(found)break;
    }
    if(!found)leave(why);
  }
  return out;
}
