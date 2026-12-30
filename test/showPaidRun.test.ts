// One private run of the real review route over George's own past Truckers bookings (authorized 2026-12-22, $3.00 in total).
// Skipped everywhere unless asked for on a private computer:
//   SHOW_RUN=dry   everything up to the request, sends nothing     SHOW_RUN=live   sends, within the limit
//   SHOW_RUN_DIR=<private folder>   SHOW_RUN_SAMPLE=<private file with the 50 frozen calls>
// It uses the same code, model, instructions and checks as the site. The live database is only read: the review's own
// records go to a file in the private folder, and any other write stops the run. The site's switch is never touched.
// It prints counts only. Transcripts, numbers, names and call ids stay in the private folder or are never written at all.
import {createHash} from 'node:crypto';
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import Anthropic from '@anthropic-ai/sdk';
import {expect,it,vi} from 'vitest';
import type {SupabaseClient} from '@supabase/supabase-js';
import {changeFile} from '../src/coach/privateFile';

const MODE=process.env.SHOW_RUN,DIR=process.env.SHOW_RUN_DIR??'',SAMPLE=process.env.SHOW_RUN_SAMPLE??'';
const LIMIT=3,MAX_CALLS=50,AGENT='george',MODEL='claude-sonnet-5-5',STOP_AFTER_UNKNOWN=3;
type Row={key:string;part:string;value:{token?:string}};
const h=vi.hoisted(()=>({db:null as unknown,send:null as unknown}));
vi.mock('../src/live/server',async o=>({...await o<object>(),adminDb:()=>h.db,whoIsCalling:async()=>({agentId:'george',role:'admin'})}));
vi.mock('../src/live/supabase',()=>({db:()=>h.db}));
vi.mock('../src/ai/spend',async o=>({...await o<object>(),aiClient:()=>({messages:{create:h.send}})}));

/** The live database, read only. The review's claims and daily count are kept in a private file instead. */
export function readOnly(real:SupabaseClient,path:string){
  // Read from the file every time, so a second run sees the first one's claims.
  const ours=(key:unknown)=>String(key).startsWith('dispatch-show-ai-');
  const refuse=()=>{throw Error('This run may not write to the live database')};
  return {from:(table:string)=>({
    insert:async(row:Row)=>{
      if(table!=='kv'||!ours(row.key))refuse();
      return changeFile<Row,{error:null|{code:string}}>(path,kept=>{
        if(kept.some(r=>r.key===row.key&&r.part===row.part))return {error:{code:'23505'}};
        kept.push(structuredClone(row));return {error:null};
      });
    },
    update:(patch:object)=>{
      const where:Record<string,unknown>={},q={eq:(k:string,v:unknown)=>{where[k]=v;return q},select:async()=>{
        if(table!=='kv'||!ours(where.key))refuse();
        return changeFile<Row,{data:{part:string}[];error:null}>(path,kept=>{
          const hit=kept.filter(r=>r.key===where.key&&r.part===where.part&&r.value.token===where['value->>token']);
          for(const r of hit)Object.assign(r,structuredClone(patch));
          return {data:hit.map(r=>({part:r.part})),error:null};
        });
      }};
      return q;
    },
    upsert:refuse,delete:refuse,
    select:(...a:Parameters<ReturnType<SupabaseClient['from']>['select']>)=>{
      const query=real.from(table).select(...a),eq=query.eq.bind(query);
      query.eq=((k:string,v:unknown)=>{
        if(table!=='kv'||k!=='key'||!ours(v))return eq(k,v as string);
        const q={eq:(_:string,part:unknown)=>({maybeSingle:async()=>({data:changeFile<Row,Row|null>(path,kept=>kept.find(r=>r.key===v&&r.part===part)??null,false),error:null})})};
        return q;
      }) as unknown as typeof query.eq;
      return query;
    }
  }),rpc:refuse,auth:{getSession:refuse}} as unknown as SupabaseClient;
}
it('lets the private run read, and stops it from writing anywhere but its own file',async()=>{
  const {mkdtempSync}=await import('node:fs'),{tmpdir}=await import('node:os');
  const real={from:()=>({select:()=>({eq:()=>'live read'})})} as unknown as SupabaseClient;
  const db=readOnly(real,join(mkdtempSync(join(tmpdir(),'run-')),'claims.json')) as unknown as {from:(t:string)=>Record<string,(...a:unknown[])=>any>;rpc:()=>void}; // eslint-disable-line @typescript-eslint/no-explicit-any
  expect(db.from('kv').select('value').eq('key','dispatch-agent-george')).toBe('live read');
  await expect(db.from('kv').insert({key:'dispatch-agent-george',part:'rest',value:{}})).rejects.toThrow('may not write');
  await expect(db.from('quo_events').update({ai_note:''}).eq('key','dispatch-show-ai-calls').select()).rejects.toThrow('may not write');
  for(const f of ['upsert','delete'])expect(()=>db.from('kv')[f]({})).toThrow('may not write');
  expect(()=>db.rpc()).toThrow('may not write');
  const {claim}=await import('../src/coach/showReviewStore'),w={number:'2025550114',ids:['x'],booked:1e12,rev:'r',timed:true};
  const first=await claim(db as unknown as SupabaseClient,'a',w,'v');
  expect(first).toMatchObject({claimed:true});
  if(!('claimed' in first))return;
  expect(await first.attempt()).toBe('ok');
  expect(await first.finish({skipped:true,reason:'no_tool'})).toBe(true);
  expect(await claim(db as unknown as SupabaseClient,'a',w,'v')).toMatchObject({saved:{skipped:true,reason:'no_tool'}});
  // A second run on the same folder sees the first one's claims, even if both had already started.
  const path=join(mkdtempSync(join(tmpdir(),'run-')),'claims.json'),[one,two]=[readOnly(real,path),readOnly(real,path)];
  const both=await Promise.all([one,two].map(d=>claim(d,'a',w,'v')));
  expect(both.filter(x=>'claimed' in x)).toHaveLength(1);expect(both).toContainEqual({blocked:'busy'});
});

it.skipIf(MODE!=='dry'&&MODE!=='live')('runs the private validation once',async()=>{
  if(!DIR||!SAMPLE)throw Error('Set SHOW_RUN_DIR and SHOW_RUN_SAMPLE');
  if(MODE==='live'&&!process.env.ANTHROPIC_API_KEY)throw Error('No Anthropic key here');
  if(process.env.ANTHROPIC_BASE_URL)throw Error('Unset ANTHROPIC_BASE_URL');
  const dir=join(DIR,MODE!);mkdirSync(dir,{recursive:true,mode:0o700});
  const {createClient}=await import('@supabase/supabase-js');
  const url=(process.env.NEXT_PUBLIC_SUPABASE_URL??'').trim().replace(/\/(rest\/v1\/?)?$/,'').replace(/\/+$/,'');
  h.db=readOnly(createClient(url,process.env.SUPABASE_SECRET_KEY!,{auth:{persistSession:false,autoRefreshToken:false}}),join(dir,'claims.json'));
  // Only this process sees these. The site's own settings are not read or changed.
  for(const [k,v] of [['SHOW_PATTERNS_AI','enabled'],['SHOW_PATTERNS_AGENTS',AGENT],['SHOW_PATTERNS_MODEL',MODEL],['SHOW_PATTERNS_DAILY_MAX',String(MAX_CALLS)],['ANTHROPIC_API_KEY',process.env.ANTHROPIC_API_KEY||'dry']] as const)vi.stubEnv(k,v);
  const {openLedger,mostItCanCost,CapReached}=await import('../src/coach/showSpendCap');
  const {POST}=await import('../app/api/coach/show-patterns/route');
  const {join:joinParts}=await import('../src/live/parts'),{every}=await import('../src/coach/showReviewStore');
  const {bookings,analyze}=await import('../src/reports/showPatterns'),{showEvidence}=await import('../src/live/showEvidence');
  const {candidates,comparison,cues,REVIEW_CONSENT,selectCases}=await import('../src/reports/showInsights');
  const {validateObservation}=await import('../src/coach/showAnalysis'),{evaluate,table}=await import('../src/coach/showValidation');
  type Cue=typeof cues[number][0];type Reviewed=Parameters<typeof comparison>[0][number];
  const db=h.db as SupabaseClient,sha=(x:string)=>createHash('sha256').update(x).digest('hex');
  const frozen:[number,string,number,boolean][]=JSON.parse(readFileSync(SAMPLE,'utf8').match(/const cases:\[number,string,number,boolean\]\[\]=(\[\[.*?\]\])\s*\n/s)![1]);
  expect(frozen).toHaveLength(50);

  // The same cohort the Show Patterns screen would offer.
  const saved=await every<{part:string;value:unknown}>((a,b)=>db.from('kv').select('part,value',{count:'exact'}).eq('key','dispatch-agent-'+AGENT).order('part').range(a,b));
  if(!saved?.length)throw Error('Could not load the saved contacts');
  const state=joinParts(Object.fromEntries(saved.map(r=>[r.part,r.value]))) as {contacts:Parameters<typeof bookings>[1];log:Parameters<typeof bookings>[0]};
  const range={from:Date.parse('2026-11-01T00:00:00-04:00'),to:Date.parse('2026-12-23T00:00:00-05:00'),label:'validation'};
  const cohort=bookings(state.log,state.contacts,range,'America/New_York');
  const pool=candidates(analyze(cohort.rows,await showEvidence(AGENT,cohort.rows,new AbortController().signal)));
  const byHash=new Map(pool.map(c=>[sha(c.id),c])),number=new Map(frozen.map(f=>[f[1],f[0]]));
  const labeled=frozen.flatMap(f=>byHash.get(f[1])??[]);
  // Fill up to 50 with other eligible bookings, evenly spread and without looking at outcomes.
  const chosen=[...labeled,...selectCases(pool.filter(c=>!number.has(sha(c.id))),MAX_CALLS-labeled.length)];
  expect(chosen.length).toBeLessThanOrEqual(MAX_CALLS);expect(new Set(chosen.map(c=>c.id)).size).toBe(chosen.length);

  const ledger=openLedger(join(dir,'ledger.json'),LIMIT),real=MODE==='live'?new Anthropic({apiKey:process.env.ANTHROPIC_API_KEY,baseURL:'https://api.anthropic.com',maxRetries:0,logLevel:'off'}):null;
  let current='',capped=false,wouldSend=0,worst=0;
  h.send=async(request:Parameters<typeof mostItCanCost>[0],options:object)=>{
    wouldSend++;worst+=mostItCanCost(request);
    if(!real)throw Error('dry run');
    try{return await ledger.spend(current,request,()=>real.messages.create(request as never,options) as never)}
    catch(e){if(e instanceof CapReached)capped=true;throw e}
  };
  const out:{n:string;shown:boolean;skip?:string;reviewed?:Reviewed;ms:number}[]=[];
  for(const c of chosen){
    const hash=sha(c.id),n=number.has(hash)?String(number.get(hash)):'new-'+(out.length+1);
    if(capped||ledger.unconfirmed().length>=STOP_AFTER_UNKNOWN){out.push({n,shown:c.sample.shown,skip:'not sent: limit or too many unanswered',ms:0});continue}
    current=hash;const before=wouldSend,start=Date.now();
    const res=await POST(new Request('https://private.test/',{method:'POST',body:JSON.stringify({agent:AGENT,id:c.id,consent:REVIEW_CONSENT,booked:c.sample.source?.booked,index:c.sample.source?.logIndex})}));
    const value=await res.json(),ms=Date.now()-start;
    if(value.reading)out.push({n,shown:c.sample.shown,reviewed:{...c,...value.reading},ms});
    else out.push({n,shown:c.sample.shown,skip:!real&&wouldSend>before?'would send':capped?'not sent: limit':value.reason??'stopped: '+res.status+' '+value.error,ms});
  }
  // Labels carried over from the first benchmark. Only what they covered is scored; everything else has no label.
  // Meeting length means the same as it did then. The other two changed meaning, so they are compared but not scored: "ask"
  // was about obstacles, and the old read-back labels point at the agent repeating the time, which is now "confirm".
  const refs:Partial<Record<Cue,number[]>>={duration:frozen.map(f=>f[0]).filter(i=>i!==17&&i!==19)};
  const compared:Partial<Record<Cue,number[]>>={...refs,ask:[7,15,43],confirm:[7,8,34,44,51,53]},readback=compared.confirm!;
  const known=out.filter(o=>!o.n.startsWith('new-'));
  const gold=known.map(o=>({id:o.n,yes:Object.fromEntries(Object.entries(refs).filter(([,is])=>is!.includes(+o.n)).map(([k])=>[k,[] as number[]])),unlabeled:cues.map(c=>c[0]).filter(k=>!refs[k])}));
  const runs=new Map(known.map(o=>[o.n,{answer:o.reviewed?{reading:o.reviewed}:{skipped:true as const,reason:(o.skip??'invalid') as 'invalid'},ms:o.ms}]));
  const reviewed=out.flatMap(o=>o.reviewed??[]);
  // Do the old labels fit today's definitions? Look for any pair of turns the rules would accept.
  const fits=(key:Cue,i:number)=>{
    const lines=byHash.get(frozen.find(f=>f[0]===i)![1])?.lines;if(!lines)return null;
    return lines.some((_,b)=>lines.slice(0,b).some((_,a)=>{const r=validateObservation({usable:true,findings:[{key,turns:[a+1,b+1]}]},lines);return 'reading' in r&&r.reading.findings.length>0}));
  };
  const count=(xs:(string|undefined)[])=>xs.reduce<Record<string,number>>((m,x)=>x?{...m,[x]:(m[x]??0)+1}:m,{});
  const report={mode:MODE,model:MODEL,frozenFound:labeled.length,frozenMissing:frozen.filter(f=>!byHash.has(f[1])).map(f=>f[0]),bookings:cohort.rows.length,sharedNumbers:cohort.ambiguous,unmatched:cohort.unmatched,pool:pool.length,chosen:chosen.length,added:chosen.length-labeled.length,
    analyzed:reviewed.length,shows:reviewed.filter(r=>r.sample.shown).length,leftOut:{calls:out.length-reviewed.length,shows:out.filter(o=>!o.reviewed&&o.shown).length},outcomeChanged:known.filter(o=>frozen.find(f=>String(f[0])===o.n)![3]!==o.shown).map(o=>o.n),skipped:count(out.map(o=>o.skip)),skippedCalls:out.filter(o=>o.skip&&o.skip!=='would send').map(o=>[o.n,o.skip]),
    wouldSend,worstIfAllSent:+worst.toFixed(3),spend:{confirmed:+ledger.confirmed().toFixed(4),committed:+ledger.committed().toFixed(4),unconfirmed:ledger.unconfirmed().length,requests:ledger.lines.length,limit:LIMIT,capped,
      tokens:ledger.lines.reduce((t,l)=>({input:t.input+(l.usage?.input_tokens??0),cached:t.cached+(l.usage?.cache_read_input_tokens??0),written:t.written+(l.usage?.cache_creation_input_tokens??0),output:t.output+(l.usage?.output_tokens??0)}),{input:0,cached:0,written:0,output:0})},
    seconds:{total:Math.round(out.reduce((n,o)=>n+o.ms,0)/1000),slowest:Math.round(Math.max(...out.map(o=>o.ms))/1000)},
    coverage:{noLength:reviewed.filter(r=>r.unmeasured).length,longQuiet:reviewed.filter(r=>r.gap).length,refusedFindings:reviewed.reduce((n,r)=>n+(r.dropped??0),0)},
    oldLabelsFit:{repeatAsClient:readback.map(i=>[i,fits('repeat',i)]),repeatAsAgent:readback.map(i=>[i,fits('confirm',i)])},
    behaviors:cues.map(([key])=>{const x=comparison(reviewed,key);return {key,seen:x.a.n,seenShows:x.a.yes,notSeen:x.b.n,notSeenShows:x.b.yes,unknown:x.excluded,gap:x.gap==null?null:+(100*x.gap).toFixed(1),lo:x.lo==null?null:+(100*x.lo).toFixed(1),hi:x.hi==null?null:+(100*x.hi).toFixed(1),enough:x.enough}}),
    wrong:Object.keys(compared).map(k=>({key:k,extra:known.filter(o=>o.reviewed?.findings.some(f=>f.key===k)&&!compared[k as Cue]!.includes(+o.n)).map(o=>o.n),missed:known.filter(o=>o.reviewed&&compared[k as Cue]!.includes(+o.n)&&!o.reviewed.findings.some(f=>f.key===k)).map(o=>o.n)}))};
  writeFileSync(join(dir,'answers.json'),JSON.stringify(out.map(o=>({n:o.n,shown:o.shown,skip:o.skip,ms:o.ms,...(o.reviewed?{reading:{findings:o.reviewed.findings,unknown:o.reviewed.unknown,gap:o.reviewed.gap,unmeasured:o.reviewed.unmeasured}}:{})}))),{mode:0o600});
  writeFileSync(join(dir,'report.json'),JSON.stringify(report,null,1),{mode:0o600});
  writeFileSync(join(dir,'scores.md'),table(evaluate(gold,runs,'labeled calls')),{mode:0o600});
  console.log(JSON.stringify(report));
  expect(ledger.committed()).toBeLessThanOrEqual(LIMIT);
},3_000_000);
