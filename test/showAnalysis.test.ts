// The AI review route against a small pretend database and a pretend Claude. No network, no real calls.
import {APIConnectionTimeoutError,APIError,APIUserAbortError} from '@anthropic-ai/sdk';
import {it,expect,vi,beforeEach,afterEach} from 'vitest';
import {GET,POST} from '../app/api/coach/show-patterns/route';
import {forgetScopes,reviewOn} from '../src/coach/showReviewStore';
import {REVIEW_CONSENT} from '../src/reports/showInsights';
const h=vi.hoisted(()=>({actor:vi.fn(),send:vi.fn(),events:[] as Record<string,unknown>[],kv:[] as Record<string,unknown>[],log:[] as string[],fail:''}));
vi.mock('../src/ai/spend',()=>({aiClient:(f:string,a:string)=>{h.log.push('client '+f+' '+a);return {messages:{create:h.send}}}}));
vi.mock('../src/live/server',()=>({whoIsCalling:h.actor,adminDb:()=>({from:(table:string)=>{
  h.log.push('read '+table);
  const where:((r:Record<string,unknown>)=>boolean)[]=[];
  let cols='',patch:Record<string,unknown>|null=null,head=false;
  const rows=()=>(table==='kv'?h.kv:h.events).filter(r=>where.every(f=>f(r)));
  const pick=(r:Record<string,unknown>)=>{const m=cols.match(/^booking:value->(\d+)$/);return m?{booking:(r.value as unknown[])[Number(m[1])]}:r};
  const run=()=>{
    if(h.fail===table)return {data:null,error:{message:'down'}};
    const got=rows();
    if(patch)for(const r of got)Object.assign(r,patch);
    return head?{count:got.length,error:null}:{data:got.map(pick),error:null};
  };
  const q={
    select:(c:string,o?:{head?:boolean})=>{cols=c;head=!!o?.head;return q},
    eq:(k:string,v:unknown)=>{where.push(r=>r[k]===v);return q},gte:(k:string,v:string)=>{where.push(r=>String(r[k])>=v);return q},
    update:(p:Record<string,unknown>)=>{patch=p;return q},
    insert:async(r:Record<string,unknown>)=>{
      if(h.kv.some(x=>x.key===r.key&&x.part===r.part))return {error:{message:'duplicate'}};
      h.kv.push({...r});return {error:null}},
    maybeSingle:async()=>{const r=run();return {...r,data:(r as {data:unknown[]|null}).data?.[0]??null}},
    then:(f:(v:unknown)=>unknown)=>Promise.resolve(run()).then(f)
  };
  return q;
}})}));
const payload={data:{object:{dialogue:[{userId:'a',content:'Calling about your benefits. Can we meet?'},{content:'Yes'},{userId:'a',content:'Can I count on you?'},{content:'I will be there.'}]}}};
const booked=Date.parse('2026-12-01T00:04Z'),phone='2025550114';
const event={kind:'Tag',tag:'SCHEDULED',list:'Texas',phone,at:booked,contactId:'c1',first:'Test',last:'Person'};
const row=(o={})=>({id:'evt',type:'call.transcript.completed',agent_id:'a',payload,phone,at:new Date(booked).toISOString(),call_id:null,...o});
const saved=()=>h.kv.filter(r=>String(r.key).startsWith('dispatch-show-ai-'));
const contacts=(...cs:object[])=>h.kv.push({key:'dispatch-agent-a',part:'c:Texas',value:[{id:'c1',phone,list:'Texas'},...cs]});
const post=async(body={},init={})=>{const r=await POST(new Request('https://example.test/api/coach/show-patterns',{method:'POST',body:JSON.stringify({agent:'a',id:'evt',booked,index:0,consent:REVIEW_CONSENT,outcome:'NO_SHOW_LABEL',transcript:'INJECTED_CONTENT',...body}),...init}));return {status:r.status,json:await r.json()}};
const tool=(input:unknown)=>({content:[{type:'tool_use',name:'record_observations',input}]});
const good=tool({usable:true,findings:[{key:'promise',turns:[4]}]});
const timeout=()=>new APIConnectionTimeoutError(),server=(s:number)=>APIError.generate(s,{},'x',new Headers());
beforeEach(()=>{
 vi.resetAllMocks();forgetScopes();h.log.length=0;h.fail='';
 h.events=[row()];h.kv=[{key:'dispatch-agent-a',part:'l:2026-12',value:[event]}];contacts();
 for(const [k,v] of [['SHOW_PATTERNS_AI','enabled'],['ANTHROPIC_API_KEY','placeholder'],['SHOW_PATTERNS_AGENTS','a'],['SHOW_PATTERNS_DAILY_MAX','']])vi.stubEnv(k,v);
 h.actor.mockResolvedValue({agentId:'a',role:'agent'});
 h.send.mockResolvedValue(good);
});
afterEach(()=>vi.unstubAllEnvs());

it('blocks unauthenticated, cross-agent and unscoped requests before reading anything',async()=>{
 h.actor.mockResolvedValueOnce({error:'denied'});
 expect((await post()).status).toBe(401);
 expect((await post({agent:'b'})).status).toBe(403);
 h.actor.mockResolvedValueOnce({agentId:'m',role:'manager'});
 expect((await post()).status).toBe(403);
 h.actor.mockResolvedValueOnce({agentId:'a',role:'admin'});
 expect((await post({agent:'all'})).status).toBe(403);
 expect(h.log).toEqual([]);expect(h.send).not.toHaveBeenCalled();
});
it('is off unless the switch, the key and this agent are all set',async()=>{
 const on={SHOW_PATTERNS_AI:'enabled',ANTHROPIC_API_KEY:'k',SHOW_PATTERNS_AGENTS:'george, austin'};
 expect(reviewOn('george',on)).toBe(true);expect(reviewOn('austin',on)).toBe(true);
 for(const env of [{...on,SHOW_PATTERNS_AI:'true'},{...on,ANTHROPIC_API_KEY:''},{...on,SHOW_PATTERNS_AGENTS:''},{...on,SHOW_PATTERNS_AGENTS:undefined},{...on,SHOW_PATTERNS_AGENTS:'georgette'},{...on,SHOW_PATTERNS_AGENTS:'*'}])expect(reviewOn('george',env)).toBe(false);
 vi.stubEnv('SHOW_PATTERNS_AGENTS','george');
 expect((await post()).status).toBe(503);
 h.actor.mockResolvedValueOnce({agentId:'george',role:'admin'});   // an allowed admin can't open up an agent who isn't
 expect((await post()).status).toBe(503);
 expect(h.log).toEqual([]);
 const get=async()=>(await GET(new Request('https://example.test/api/coach/show-patterns?agent=a'))).json();
 expect(await get()).toEqual({on:false});
 vi.stubEnv('SHOW_PATTERNS_AGENTS','a');
 expect(await get()).toEqual({on:true});
});
it('needs the current consent on every request',async()=>{
 for(const consent of [undefined,false,true,'show-review-0'])expect((await post({consent})).status).toBe(400);
 expect(h.log).toEqual([]);
});
it('sends only server-loaded, masked dialogue and returns turn numbers, never words',async()=>{
 const {json}=await post(),sent=h.send.mock.calls[0];
 expect(json.reading.findings).toEqual([{key:'promise',turns:[4]}]);
 expect(JSON.stringify(sent[0])).not.toMatch(/NO_SHOW_LABEL|INJECTED_CONTENT/);
 expect(JSON.stringify([json,saved()])).not.toContain('I will be there');
 expect(sent[0]).toMatchObject({tool_choice:{type:'auto'},system:[{cache_control:{type:'ephemeral'}}]});
 expect(sent[0].system[0].text).toContain('Always call record_observations exactly once');
 expect(sent[1]).toMatchObject({timeout:45000,maxRetries:0});
 expect(h.log).toContain('client Coaching a');
});
it.each(['POS','Hardcards','Other'])('refuses saved %s bookings',async list=>{
 h.kv[0].value=[{...event,list}];
 expect((await post()).json).toEqual({skipped:true,reason:'scope'});
 expect(h.send).not.toHaveBeenCalled();
});
it.each([{phone:'2025550100'},{at:booked+1},{tag:'SOLD'}])('refuses mismatched booking rows %o',async patch=>{
 h.kv[0].value=[{...event,...patch}];
 expect((await post()).json.reason).toBe('scope');
 expect(h.send).not.toHaveBeenCalled();
});
it.each([['a POS policyholder',{id:'p',phone,list:'POS'}],['a Hardcards contact',{id:'p',phone,list:'Hardcards'}],['another Truckers contact',{id:'p',phone,list:'Ohio'}],['a backup number',{id:'p',phone:'',backup:phone,list:'Ohio'}]])('refuses a number shared with %s, from saved records',async(_n,c)=>{
 contacts(c);h.kv.splice(1,1);
 expect((await post()).json).toEqual({skipped:true,reason:'scope'});
 expect(h.send).not.toHaveBeenCalled();
});
it('checks a late transcript against the call it came from',async()=>{
 h.events=[row({call_id:'x',at:new Date(booked+900000).toISOString()})];
 expect((await post()).json.reason).toBe('scope');
 const call={type:'call.completed',agent_id:'a',call_id:'x',phone,at:new Date(booked).toISOString(),payload:{data:{object:{duration:30}}}};
 h.events.push({...call,phone:'2025550100'});
 expect((await post()).json.reason).toBe('scope');
 h.events[1]=call;
 expect((await post()).json.reading).toBeTruthy();
});
it('skips thin transcripts and unclear speakers without paying',async()=>{
 h.events=[row({call_id:'x'}),{type:'call.completed',agent_id:'a',call_id:'x',phone,at:new Date(booked).toISOString(),payload:{data:{object:{duration:400}}}}];
 expect((await post()).json.reason).toBe('incomplete');
 h.events=[row({payload:{data:{object:{dialogue:[...payload.data.object.dialogue,{identifier:'+12025550199',content:'Hi'}]}}}})];
 expect((await post()).json.reason).toBe('speakers');
 expect(h.send).not.toHaveBeenCalled();
});
it('retries once when no answer comes back, then gives the reason and moves on',async()=>{
 h.send.mockRejectedValueOnce(timeout());
 expect((await post()).json.reading).toBeTruthy();
 expect(h.send).toHaveBeenCalledTimes(2);
 h.kv.splice(2);h.send.mockReset();h.send.mockRejectedValue(timeout());
 expect((await post()).json).toEqual({skipped:true,reason:'timeout'});
 expect(h.send).toHaveBeenCalledTimes(2);
 h.kv.splice(2);h.send.mockReset();h.send.mockRejectedValue(server(529));
 expect((await post()).json).toEqual({skipped:true,reason:'provider'});
 expect(h.send).toHaveBeenCalledTimes(2);
});
it('never retries a refused request, a stopped review or an answer it cannot use',async()=>{
 for(const e of [server(400),server(401),new APIUserAbortError(),Error('private content')]){
   h.kv.splice(2);h.send.mockReset();h.send.mockRejectedValue(e);
   const r=await post();
   expect(r.status).toBe(502);expect(JSON.stringify(r.json)).not.toContain('private content');
   expect(h.send).toHaveBeenCalledTimes(1);
   expect(saved()[0].value).toMatchObject({state:'failed'});
 }
 const used={type:'tool_use',name:'record_observations',input:{usable:false}};
 for(const [answer,reason] of [[{content:[]},'no_tool'],[{content:[used,used]},'multiple'],[{content:[used]},'unusable'],[{content:[],stop_reason:'max_tokens'},'truncated'],[tool({usable:true}),'invalid']] as const){
   h.kv.splice(2);h.send.mockReset();h.send.mockResolvedValue(answer);
   expect((await post()).json).toEqual({skipped:true,reason});
   expect(h.send).toHaveBeenCalledTimes(1);
 }
});
it('pays for a call once: a repeat returns the saved answer, and two tabs cannot both send it',async()=>{
 const first=await post(),again=await post();
 expect(again.json).toEqual({...first.json,saved:true});
 expect(h.send).toHaveBeenCalledTimes(1);
 h.kv.splice(2);h.send.mockReset();
 let release=(_:unknown)=>{};
 h.send.mockReturnValue(new Promise(r=>{release=r}));
 const one=post();await vi.waitFor(()=>expect(h.send).toHaveBeenCalledTimes(1));
 expect((await post()).json).toEqual({skipped:true,reason:'busy'});
 release(good);
 expect((await one).json.reading).toBeTruthy();
 expect(h.send).toHaveBeenCalledTimes(1);
});
it('stops after two failed runs in a day, and asks again when the model or instructions change',async()=>{
 h.send.mockRejectedValue(timeout());
 await post();await post();
 expect((await post()).json).toEqual({skipped:true,reason:'attempts'});
 expect(h.send).toHaveBeenCalledTimes(4);
 vi.stubEnv('SHOW_PATTERNS_MODEL','other-model');h.send.mockReset();h.send.mockResolvedValue(good);
 expect((await post()).json.reading).toBeTruthy();
});
it('holds each agent to a daily limit, and sends nothing when the records cannot be read',async()=>{
 vi.stubEnv('SHOW_PATTERNS_DAILY_MAX','1');
 await post();
 h.events.push(row({id:'evt2'}));
 expect((await post({id:'evt2'})).status).toBe(429);
 expect((await post()).json.saved).toBe(true);
 expect(h.send).toHaveBeenCalledTimes(1);
 forgetScopes();h.fail='kv';
 expect((await post({id:'evt2'})).status).toBe(502);
 expect(h.send).toHaveBeenCalledTimes(1);
});
