// Who may open AI Calibration, and what the live side of it reads and writes. Pretend database, no network, made-up calls.
import { readFileSync } from 'node:fs';
import { afterEach,beforeEach,expect,it,vi } from 'vitest';
import { GET,POST } from '../app/api/calibration/route';
import { answersOf } from '../src/calibration/server';
import { FOCUS,type Home,type Opened } from '../src/calibration/service';
import { callKey,forgetScopes } from '../src/coach/showReviewStore';
import { linesOf,turnTimes } from '../src/coach/showAnalysis';
import { revisionOf } from '../src/reports/showInsights';
type R=Record<string,unknown>;
const h=vi.hoisted(()=>({actor:vi.fn(),t:{} as Record<string,Record<string,unknown>[]>,touched:[] as string[],down:'',n:0}));
vi.mock('../src/live/server',()=>({whoIsCalling:h.actor,adminDb:()=>({from:(table:string)=>{
  h.touched.push(table);
  const rows=()=>h.t[table]??=[],where:((r:R)=>boolean)[]=[];let cols='*',from=0,to=Infinity,del=false,put:R[]|null=null;
  const cond=(f:(r:R)=>boolean)=>{where.push(f);return q};
  const run=()=>{
    if(h.down===table)return {data:null,error:{code:'X',message:'SECRET 2025550114'}};
    if(put){
      const key:Record<string,(r:R)=>unknown>={calibration_calls:r=>r.call,calibration_reviews:r=>r.first?[r.batch,r.call,r.behavior].join():{},calibration_predictions:r=>[r.call,r.rev,r.version].join()};
      if(key[table]&&put.some(p=>rows().some(r=>key[table](r)===key[table](p))))return {data:null,error:{code:'23505'}};
      const made=put.map(p=>({id:'row'+ ++h.n,created_at:new Date().toISOString(),...structuredClone(p)}));rows().push(...made);return {data:made,error:null};
    }
    const got=rows().filter(r=>where.every(f=>f(r)));
    if(del){h.t[table]=rows().filter(r=>!got.includes(r));if(table==='calibration_predictions')for(const x of ['calls','reviews','notes'])h.t['calibration_'+x]=(h.t['calibration_'+x]??[]).filter(r=>!got.some(g=>g.call===r.call));return {data:null,error:null}}
    const m=cols.match(/^booking:value->(\d+)$/);
    return {data:got.slice(from,to+1).map(r=>structuredClone(m?{booking:(r.value as unknown[])[+m[1]]}:cols==='key,order:value->order'?{key:r.key,order:(r.value as R).order}:r)),error:null,count:got.length};
  };
  const one=async()=>{const r=run();return {...r,data:(r.data as R[]|null)?.[0]??null}};
  const q:Record<string,unknown>={select:(c:string)=>{cols=c;return q},order:()=>q,limit:(n:number)=>{to=n-1;return q},range:(a:number,b:number)=>{from=a;to=b;return q},
    eq:(k:string,v:unknown)=>cond(r=>r[k]===v),in:(k:string,v:unknown[])=>cond(r=>v.includes(r[k])),like:(k:string,v:string)=>cond(r=>String(r[k]).startsWith(v.replace(/%$/,''))),not:()=>q,lt:(k:string,v:string)=>cond(r=>String(r[k])<v),
    or:()=>cond(()=>false),insert:(p:R|R[])=>{put=[p].flat();return q},delete:()=>{del=true;return q},maybeSingle:one,single:one,then:(f:(v:unknown)=>unknown)=>Promise.resolve(run()).then(f)};
  for(const k of ['update','upsert'])q[k]=()=>{throw Error('nothing may be overwritten')};
  return q;
}})}));
const booked=Date.parse('2026-12-01T00:04Z'),phone='2025550114';
const payload={data:{object:{dialogue:[{userId:'a',start:1,content:'Calling about your benefits. Can we meet Friday at six?'},{start:9,content:'Friday at six works'},{userId:'a',start:14,content:'Can I count on you?'},{content:'I will be there.'}]}}};
const rev=revisionOf(linesOf(payload)),version='0123456789ab';
const file={key:'dispatch-show-ai-calls',part:callKey(phone),value:{token:'t',calls:[{ids:['z'],booked:[booked],revs:[rev],results:{[version]:{rev,at:1,outcome:{reading:{findings:[{key:'agree',turns:[1,2]},{key:'duration',turns:[1]}],unknown:['recap'],turns:4}}}}}]}};
const call=async(body:unknown)=>{const r=await POST(new Request('https://x.test/api/calibration',{method:'POST',body:JSON.stringify(body)}));return {status:r.status,json:await r.json(),cache:r.headers.get('cache-control')}};
const access=async()=>(await GET(new Request('https://x.test/api/calibration'))).json();
beforeEach(()=>{
  vi.restoreAllMocks();forgetScopes();h.touched.length=0;h.down='';h.n=0;vi.stubEnv('AI_CALIBRATION','enabled');
  h.actor.mockResolvedValue({agentId:'george',role:'admin'});
  const kv=(part:string,value:unknown)=>({key:'dispatch-agent-george',part,value,updated_at:'1'});
  h.t={kv:[kv('l:2026-12',[{kind:'Tag',tag:'SCHEDULED',list:'Texas',phone,at:booked,contactId:'c1',first:'Test',last:'Person'}]),kv('c:Texas',[{id:'c1',phone,list:'Texas'}]),kv('rest',{order:['Texas']})],
    quo_events:[{id:'evt',type:'call.transcript.completed',agent_id:'george',payload,phone,at:new Date(booked).toISOString(),call_id:'x'},
      {id:'done',type:'call.completed',agent_id:'george',payload:{data:{object:{duration:45}}},phone,at:new Date(booked).toISOString(),call_id:'x'},
      {id:'rec',type:'call.recording.completed',agent_id:'george',payload:{data:{object:{recordingUrl:'https://x.test/rec'}}},phone,at:new Date(booked).toISOString(),call_id:'x'}]};
});
afterEach(()=>vi.unstubAllEnvs());

it.each([['another admin',{agentId:'austin',role:'admin'}],['the manager',{agentId:'victor',role:'manager'}],['a team lead',{agentId:'austin',role:'lead'}],['an agent',{agentId:'gracie',role:'agent'}],['George’s id without the admin role',{agentId:'george',role:'agent'}],['nobody signed in',{error:'No sign-in'}]])('is closed to %s, and doesn’t say it exists',async(_,me)=>{
  h.actor.mockResolvedValue(me);
  for(const body of [{action:'home'},{action:'forgetAll',confirm:'DELETE'},{action:'bring',row:file},{action:'nonsense'}])expect(await call(body)).toMatchObject({status:404,json:{error:'Not found.'}});
  expect(await access()).toEqual({on:false});expect(h.touched).toEqual([]);
});
it('is off unless its own switch is set, even for George',async()=>{
  for(const v of ['','true','ENABLED']){vi.stubEnv('AI_CALIBRATION',v);expect((await call({action:'home'})).status).toBe(404);expect(await access()).toEqual({on:false})}
  expect(h.actor).not.toHaveBeenCalled();
});
it('goes from saved AI answers to a locked blind review, and the AI is never asked',async()=>{
  const net=vi.fn();vi.stubGlobal('fetch',net);
  expect((await call({action:'bring',row:file})).json).toEqual({added:1,already:0,left:{}});
  expect((await call({action:'bring',row:file})).json).toEqual({added:0,already:1,left:{}});
  const kept=JSON.stringify(h.t.calibration_predictions);
  expect(kept).not.toMatch(/Friday|count on|2025550114|Test|Person/);expect(h.t.calibration_predictions[0].household).toBe(file.part);
  const {batch}=(await call({action:'start',mode:'blind',size:5,behaviors:FOCUS})).json,home=(await call({action:'home'})).json as Home,id=home.batches[0].calls[0].call;
  const seen=await call({action:'open',batch,call:id}),o=seen.json as Opened;
  expect(seen.cache).toBe('private, no-store');expect(o.ai).toBeUndefined();expect(o).toMatchObject({secs:45,audio:'https://x.test/rec',lines:[{agent:true,at:1},{agent:false,at:9},{agent:true,at:14},{agent:false,at:null}]});
  const lock={action:'lock',batch,call:id,rev:o.rev,answers:FOCUS.map(behavior=>({behavior,answer:'no',turns:[]}))};
  const done=(await call(lock)).json as Opened;
  expect(done.ai).toMatchObject({agree:{state:'yes',turns:[1,2]},recap:{state:'unknown'},promise:{state:'no'}});
  expect((await call(lock)).status).toBe(409);
  expect(h.t.calibration_reviews).toHaveLength(6);expect(h.t.calibration_reviews[0]).toMatchObject({reviewer:'george',first:true});
  await call({action:'forgetAll',confirm:'DELETE'});
  for(const [k,v] of Object.entries(h.t))if(k.startsWith('calibration_'))expect(v).toEqual([]);
  expect(h.t.quo_events).toHaveLength(3);expect(h.t.kv).toHaveLength(3);expect(net).not.toHaveBeenCalled();
});
it.each([['POS',(o:R)=>{o.list='POS'}],['Hardcards',(o:R)=>{o.list='Hardcards'}],['someone else’s number',(o:R)=>{o.phone='2025550199'}]])('leaves out a booking on %s',async(_,f)=>{
  f((h.t.kv[0].value as R[])[0]);
  const r=(await call({action:'bring',row:file})).json;expect(r.added).toBe(0);expect(Object.keys(r.left)).toHaveLength(1);expect(h.t.calibration_predictions??[]).toEqual([]);
});
it('checks the call again when it is opened',async()=>{
  await call({action:'bring',row:file});const {batch}=(await call({action:'start',mode:'blind',size:1,behaviors:['recap']})).json,id=h.t.calibration_calls[0].call;
  h.t.kv[1].value=[];h.t.kv[1].updated_at='2';
  const r=await call({action:'open',batch,call:id});expect(r.status).toBe(404);expect(JSON.stringify(r.json)).not.toContain('Friday');
});
it('refuses a file that isn’t saved answers, and says nothing about what went wrong inside',async()=>{
  for(const row of [null,{},{...file,key:'dispatch-agent-george'},{...file,part:phone}])expect((await call({action:'bring',row})).status).toBe(400);
  const said=vi.spyOn(console,'error').mockImplementation(()=>{});
  h.down='calibration_reviews';const r=await call({action:'home'});expect(r.status).toBe(502);expect(JSON.stringify(r.json)).not.toMatch(/SECRET|2025550114|calibration_/);expect(said).not.toHaveBeenCalled();
});
it('turns a reading into one state for each of the six',()=>{
  expect(answersOf({findings:[{key:'ask',turns:[3]}],unknown:['repeat']})).toEqual({agree:{state:'no',turns:[]},repeat:{state:'unknown',turns:[]},confirm:{state:'no',turns:[]},ask:{state:'yes',turns:[3]},promise:{state:'no',turns:[]},recap:{state:'no',turns:[]}});
});
it('numbers line times the same way as the lines',()=>{
  const p={data:{object:{dialogue:[{userId:'a',start:0,content:'Hi'},{start:2,content:'  '},{start:4,content:'Hello'}]}}};
  expect(turnTimes(p)).toHaveLength(linesOf(p).length);expect(turnTimes(p)).toEqual([0,4]);
});
it('opens the tables to the server only, and never lets it overwrite',()=>{
  const sql=readFileSync('supabase/migrations/20261224090000_ai_calibration.sql','utf8').replace(/--.*/g,'');
  expect(sql).toMatch(/enable row level security/);expect(sql).toMatch(/revoke all on table[^;]+anon,authenticated,service_role/);
  expect(sql).not.toMatch(/create policy|grant[^;]*update|grant[^;]*(?:anon|authenticated)/i);
});
it('checks saved answers against today’s evidence rules when they come in',async()=>{
  const old=structuredClone(file);old.value.calls[0].results[version].outcome.reading.findings.push({key:'promise',turns:[2]});   // "works" is not a promise to attend
  expect((await call({action:'bring',row:old})).json.added).toBe(1);
  expect(h.t.calibration_predictions[0]).toMatchObject({version:expect.stringContaining(version+'.'),answers:{agree:{state:'yes',turns:[1,2]},promise:{state:'unknown',turns:[]},recap:{state:'unknown'},ask:{state:'no'}}});
});
