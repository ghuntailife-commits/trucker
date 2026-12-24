// The AI review route against a small pretend database and a pretend Claude. No network, no real calls.
import {APIConnectionError,APIConnectionTimeoutError,APIError,APIUserAbortError} from '@anthropic-ai/sdk';
import {it,expect,vi,beforeEach,afterEach} from 'vitest';
import {GET,POST} from '../app/api/coach/show-patterns/route';
import {forgetScopes,reviewOn} from '../src/coach/showReviewStore';
import {RETRY_CONSENT,REVIEW_CONSENT} from '../src/reports/showInsights';
const h=vi.hoisted(()=>({actor:vi.fn(),send:vi.fn(),events:[] as Record<string,unknown>[],kv:[] as Record<string,unknown>[],log:[] as string[],fail:'',pageMax:1000,eventMax:1000,failWhen:undefined as undefined|((table:string,cols:string,patch:Record<string,unknown>|null,asked:string)=>boolean)}));
vi.mock('../src/ai/spend',()=>({aiClient:(f:string,a:string)=>{h.log.push('client '+f+' '+a);return {messages:{create:h.send}}}}));
vi.mock('../src/live/server',()=>({whoIsCalling:h.actor,adminDb:()=>({from:(table:string)=>{
  h.log.push('read '+table);
  type R=Record<string,unknown>;
  const where:((r:R)=>boolean)[]=[];
  let cols='',asked='',patch:R|null=null,count=false,from=0,to=Infinity;
  const col=(r:R,k:string)=>k==='value->>token'?(r.value as R)?.token:r[k];
  const pick=(r:R)=>{if(cols==='key,order:value->order')return structuredClone({key:r.key,order:(r.value as R)?.order??null});const m=cols.match(/^booking:value->(\d+)$/);return structuredClone(m?{booking:(r.value as unknown[])[Number(m[1])]}:r)};
  const run=()=>{
    if(h.fail===table||h.failWhen?.(table,cols,patch,asked))return {data:null,error:{message:'down'}};
    const got=(table==='kv'?h.kv:h.events).filter(r=>where.every(f=>f(r)));
    if(patch)for(const r of got)Object.assign(r,structuredClone(patch));
    return {data:got.slice(from,Math.min(to+1,from+(table==='kv'?h.pageMax:h.eventMax))).map(pick),error:null,...(count?{count:got.length}:{})};
  };
  // Every query answers a moment later, so two requests really do overlap.
  const soon=async<T,>(f:()=>T)=>{await new Promise(r=>setTimeout(r,0));return f()};
  const q={
    select:(c:string,o?:{count?:string})=>{cols=c;count=!!o?.count;return q},order:()=>q,limit:()=>q,range:(a:number,b:number)=>{from=a;to=b;return q},
    eq:(k:string,v:unknown)=>{where.push(r=>col(r,k)===v);return q},in:(k:string,v:unknown[])=>{asked+=v.join();where.push(r=>v.includes(r[k]));return q},
    like:(k:string,v:string)=>{where.push(r=>String(r[k]).startsWith(v.replace(/%$/,'')));return q},
    neq:(k:string,v:unknown)=>{where.push(r=>r[k]!==v);return q},
    // The database's own "contains": some element of the saved list has every field asked for.
    or:(s:string)=>{asked=s;const all=JSON.parse('['+s.replaceAll('value.cs.','')+']').map((x:string)=>JSON.parse(x)[0]) as R[];
      where.push(r=>Array.isArray(r.value)&&all.some(w=>(r.value as R[]).some(e=>Object.entries(w).every(([k,v])=>v&&typeof v==='object'?!!e?.[k]&&typeof e[k]==='object':e?.[k]===v))));return q},
    gte:(k:string,v:string)=>{where.push(r=>String(r[k])>=v);return q},lte:(k:string,v:string)=>{where.push(r=>String(r[k])<=v);return q},
    update:(p:R)=>{patch=p;return q},
    insert:(r:R)=>soon(()=>{
      if(h.failWhen?.(table,'insert',r,''))return {error:{message:'down'}};
      if(h.kv.some(x=>x.key===r.key&&x.part===r.part))return {error:{code:'23505',message:'duplicate'}};
      h.kv.push(structuredClone(r));return {error:null}}),
    maybeSingle:()=>soon(()=>{const r=run();return {...r,data:r.data?.[0]??null}}),
    then:(f:(v:unknown)=>unknown,g?:(e:unknown)=>unknown)=>soon(run).then(f,g)
  };
  return q;
}})}));
const payload={data:{object:{dialogue:[{userId:'a',content:'Calling about your benefits. Can we meet?'},{content:'Yes'},{userId:'a',content:'Can I count on you?'},{content:'I will be there.'}]}}};
const booked=Date.parse('2026-12-01T00:04Z'),phone='2025550114';
const event={kind:'Tag',tag:'SCHEDULED',list:'Texas',phone,at:booked,contactId:'c1',first:'Test',last:'Person'};
const row=(o={})=>({id:'evt',type:'call.transcript.completed',agent_id:'a',payload,phone,at:new Date(booked).toISOString(),call_id:'x',...o});
const done=(o={},object={})=>({id:'done-x',type:'call.completed',agent_id:'a',call_id:'x',phone,at:new Date(booked).toISOString(),payload:{data:{object:{duration:45,...object}}},...o});
const saved=()=>h.kv.filter(r=>r.key==='dispatch-show-ai-calls');
type Entry={state:string;at:number;sent:number[];open?:true;ids:string[];results:Record<string,{at:number}>};
const entries=()=>saved().flatMap(r=>(r.value as {calls:Entry[]}).calls);
let stamp=0;
const put=(part:string,value:unknown,key='dispatch-agent-a')=>{h.kv=h.kv.filter(r=>r.key!==key||r.part!==part);h.kv.push({key,part,value,updated_at:'t'+ ++stamp})};
const contacts=(...cs:object[])=>put('c:Texas',[{id:'c1',phone,list:'Texas'},...cs]);
const budget=()=>(h.kv.find(r=>r.key==='dispatch-show-ai-budget')?.value as {sent:number[]}|undefined)?.sent.length??0;
/** Forget every claim and budget, keep the agent's lists. */
const wipe=()=>{h.kv=h.kv.filter(r=>!String(r.key).startsWith('dispatch-show-ai-'));h.send.mockReset()};
const post=async(body={},init={})=>{const r=await POST(new Request('https://example.test/api/coach/show-patterns',{method:'POST',body:JSON.stringify({agent:'a',id:'evt',booked,index:0,consent:REVIEW_CONSENT,outcome:'NO_SHOW_LABEL',transcript:'INJECTED_CONTENT',...body}),...init}));return {status:r.status,json:await r.json()}};
/** A person agreeing to pay again: names the retry the last answer offered. */
const postAgain=async(body={})=>{const retry=(await post(body)).json.retry;return post({...body,again:{consent:RETRY_CONSENT,retry}})};
const tool=(input:unknown)=>({content:[{type:'tool_use',name:'record_observations',input}]});
const good=tool({usable:true,findings:[{key:'promise',turns:[4]}]});
const timeout=()=>new APIConnectionTimeoutError(),server=(s:number)=>APIError.generate(s,{},'x',new Headers());
beforeEach(()=>{
 vi.resetAllMocks();forgetScopes();h.log.length=0;h.fail='';h.failWhen=undefined;h.pageMax=h.eventMax=1000;
 h.events=[row(),done()];h.kv=[];put('l:2026-12',[event]);contacts();put('rest',{order:['Texas']});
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
 expect(sent[1]).toEqual({timeout:80000,maxRetries:0});
 expect(h.log).toContain('client Coaching a');
});
it.each(['POS','Hardcards','Other'])('refuses saved %s bookings',async list=>{
 put('l:2026-12',[{...event,list}]);
 expect((await post()).json).toEqual({skipped:true,reason:'scope'});
 expect(h.send).not.toHaveBeenCalled();
});
it.each([{phone:'2025550100'},{at:booked+1},{tag:'SOLD'}])('refuses mismatched booking rows %o',async patch=>{
 put('l:2026-12',[{...event,...patch}]);
 expect((await post()).json.reason).toBe('scope');
 expect(h.send).not.toHaveBeenCalled();
});
it.each([['a POS policyholder',{id:'p',phone,list:'POS'}],['a Hardcards contact',{id:'p',phone,list:'Hardcards'}],['another Truckers contact',{id:'p',phone,list:'Ohio'}],['a backup number',{id:'p',phone:'',backup:phone,list:'Ohio'}]])('refuses a number shared with %s, from saved records',async(_n,c)=>{
 contacts(c);
 expect((await post()).json).toEqual({skipped:true,reason:'scope'});
 expect(h.send).not.toHaveBeenCalled();
});
const iso=(ms:number)=>new Date(booked+ms).toISOString(),MIN=60000;
it('counts every number in a POS household, whoever it belongs to',async()=>{
 const pos=(o:object)=>({id:'p',phone:'2025550188',list:'POS',pos:{policies:[],...o}});
 for(const c of [pos({people:[{id:'1',name:'A',roles:[],numbers:[{id:'n',num:phone,label:'Mobile'}]}]}),pos({people:[{id:'1',name:'A',roles:[],numbers:[{id:'n',num:phone,label:'Home',last:{at:1,result:'wrong'}}]}]}),
   pos({policies:[{home:'',mobile:phone}]}),pos({service:{referrals:[{name:'B',phone}]}}),{id:'p',phone:'2025550188',list:'Ohio',spouse:{first:'S',last:'P',phone}}]){
   contacts(c);
   expect((await post()).json).toEqual({skipped:true,reason:'scope'});
 }
 contacts();
 // The same household on a teammate's POS list, which this agent's own screen can't see.
 put('c:POS',[pos({people:[{id:'1',name:'A',roles:[],numbers:[{id:'n',num:phone,label:'Mobile'}]}]})],'dispatch-agent-b');
 expect((await post()).json).toEqual({skipped:true,reason:'scope'});
 expect(h.send).not.toHaveBeenCalled();
});
it('uses who has the contact now, not who had it a minute ago',async()=>{
 expect((await post()).json.reading).toBeTruthy();
 wipe();
 put('c:Texas',[{id:'c2',phone:'2025550177',list:'Texas'}]);          // moved to someone else
 expect((await post()).json).toEqual({skipped:true,reason:'moved'});
 contacts();
 put('c:Texas',[{id:'c1',phone:'2025550177',list:'Texas'}]);          // same contact, number replaced
 expect((await post()).json).toEqual({skipped:true,reason:'moved'});
 contacts({id:'p',phone,list:'POS'});                                  // now also a policyholder
 expect((await post()).json).toEqual({skipped:true,reason:'scope'});
 expect(h.send).not.toHaveBeenCalled();
});
it('sends nothing when the saved lists come back short, torn or unreadable',async()=>{
 const blocked=async()=>{forgetScopes();const r=await post();expect(r.status).toBe(502);expect(h.send).not.toHaveBeenCalled()};
 put('rest',{order:['Texas','POS']});await blocked();                  // a list the account says it has is missing
 put('rest',{order:['Texas']});
 put('c:Texas',{not:'a list'});await blocked();
 contacts();
 h.failWhen=(t,c)=>t==='kv'&&/value/.test(c)&&!/booking/.test(c);await blocked();
 h.failWhen=(t,c)=>t==='kv'&&c==='key,part,updated_at';await blocked();
 h.failWhen=undefined;h.kv=h.kv.filter(r=>r.part!=='rest');await blocked();
 put('rest',{order:['Texas']});
 h.pageMax=1;                                                          // the database hands back fewer rows than asked for
 put('c:Ohio',[{id:'p',phone,list:'Ohio'}]);
 h.failWhen=undefined;forgetScopes();
 expect((await post()).json?.reading).toBeUndefined();expect(h.send).not.toHaveBeenCalled();
});
it('reads long part lists to the end',async()=>{
 for(let i=0;i<30;i++)put('c:List'+i,[]);
 put('c:Ztail',[{id:'p',phone,list:'POS'}]);h.pageMax=7;
 expect((await post()).json?.reading).toBeUndefined();
 expect(h.send).not.toHaveBeenCalled();
});
it('goes by when the call happened, never by when its transcript arrived',async()=>{
 const reason=async()=>(await post()).json.reason;
 h.events=[row(),done({at:iso(-24*60*MIN)})];expect(await reason()).toBe('unmatched');           // yesterday's call, transcript just in
 h.events=[row(),done({at:iso(0)},{completedAt:iso(-24*60*MIN)})];expect(await reason()).toBe('unmatched');  // the report itself was late
 h.events=[row({call_id:'z'}),done()];expect(await reason()).toBe('unmatched');                   // another call fits the booking
 h.events=[row(),done(),done({id:'done-y',call_id:'y',at:iso(2*MIN)})];expect(await reason()).toBe('unmatched'); // two calls do
 h.events=[row(),done({phone:'2025550100'})];expect(await reason()).toBe('unmatched');
 h.events=[row({at:iso(20*MIN)})];expect(await reason()).toBe('unmatched');                       // late, and no call to check
 h.events=[row({call_id:null})];expect(await reason()).toBe('unmatched');                         // nothing says which call
 h.events=[row(),done({},{duration:0})];expect(await reason()).toBe('unmatched');                 // nobody answered
 expect(h.send).not.toHaveBeenCalled();
 h.events=[row({at:iso(600*MIN)}),done(),done({id:'na',call_id:'na',at:iso(-MIN)},{duration:0})];  // hours late, right call, one unanswered try before it
 expect((await post()).json.reading).toBeTruthy();
 wipe();h.send.mockResolvedValue(good);
 h.events=[row({call_id:null}),done()];expect((await post()).json.reading).toBeTruthy();           // one call fits, so it is that one
});
it('skips thin transcripts and unclear speakers without paying',async()=>{
 h.events=[row(),done({},{duration:600})];
 expect((await post()).json.reason).toBe('coverage');
 h.events=[row({payload:{data:{object:{...payload.data.object,status:'in-progress'}}}}),done()];
 expect((await post()).json.reason).toBe('incomplete');
 h.events=[row({payload:{data:{object:{dialogue:[...payload.data.object.dialogue,{identifier:'+12025550199',content:'Hi'}]}}}}),done()];
 expect((await post()).json.reason).toBe('speakers');
 expect(h.send).not.toHaveBeenCalled();
});
it('pays once for one call, however many transcript events it has',async()=>{
 h.events=[row(),row({id:'evt2'}),row({id:'evt3',call_id:null}),done()];
 const [a,b]=await Promise.all([post(),post({id:'evt2'})]);             // both at the same moment
 expect([a,b].some(r=>r.json.reading)).toBe(true);
 for(const r of [a,b])expect(r.json.reading?r.status:r.json.reason).toBe(r.json.reading?200:'busy');
 for(const id of ['evt','evt2','evt3'])expect((await post({id})).json).toMatchObject({saved:true,reading:{turns:4}});
 expect(h.send).toHaveBeenCalledTimes(1);expect(budget()).toBe(1);expect(saved()).toHaveLength(1);
});
it('will not reuse turn numbers for different words, even with the same number of turns',async()=>{
 await post();
 const other=structuredClone(payload);other.data.object.dialogue[3].content='I cannot be there.';
 h.events=[row({payload:other}),done()];
 expect((await post()).json).toMatchObject({skipped:true,reason:'changed'});
 expect(h.send).toHaveBeenCalledTimes(1);
});
const older=()=>{entries()[0].at-=200000};
it.each([['a timeout',timeout()],['a dropped connection',new APIConnectionError({message:'x'})],['a server error',server(500)],['an outage page',server(503)],['a gateway timeout',server(504)]])('never sends a call again on its own after %s',async(_n,error)=>{
 h.send.mockRejectedValueOnce(error);
 for(let i=0;i<4;i++){expect((await post()).json).toMatchObject({skipped:true,reason:'unanswered'});older()}
 vi.stubEnv('SHOW_PATTERNS_MODEL','other-model');
 expect((await post()).json.reason).toBe('unanswered');
 entries()[0].sent=[1];                        // days later
 expect((await post()).json.reason).toBe('unanswered');
 expect(h.send).toHaveBeenCalledTimes(1);expect(budget()).toBe(1);
});
it('sends it again only when a person asks for that call, and never a third time in a day',async()=>{
 h.send.mockRejectedValueOnce(timeout()).mockRejectedValueOnce(timeout());
 await post();
 for(const again of ['true',1,{},null])expect((await post({again})).json.reason).toBe('unanswered');
 expect((await postAgain()).json.reason).toBe('unanswered');
 expect(h.send).toHaveBeenCalledTimes(2);
 const last=(await post()).json;expect(last).toEqual({skipped:true,reason:'unanswered'});             // nothing left to offer today
 expect((await postAgain()).json.reason).toBe('unanswered');
 expect(h.send).toHaveBeenCalledTimes(2);expect(budget()).toBe(2);
});
it.each([429,529])('sends once when the provider is too busy (%s), and leaves the call for another day',async status=>{
 h.send.mockRejectedValue(server(status));
 expect((await post()).json.reason).toBe('provider');
 expect(h.send).toHaveBeenCalledTimes(1);expect(budget()).toBe(1);
 expect((await post()).json.reason).toBe('provider');
 expect((await post()).json.reason).toBe('attempts');
 expect(h.send).toHaveBeenCalledTimes(2);
 entries()[0].sent=[1];h.send.mockReset();h.send.mockResolvedValue(good);
 expect((await post()).json.reading).toBeTruthy();                      // it was never worked on, so tomorrow is fine
});
it('remembers an unanswered request even when a later one is turned away',async()=>{
 h.send.mockRejectedValueOnce(timeout()).mockRejectedValue(server(529));
 await post();await postAgain();
 entries()[0].sent=[1];
 expect((await post()).json.reason).toBe('unanswered');
});
it('keeps the answer to a request that was already out when Stop was pressed',async()=>{
 const c=new AbortController();
 h.send.mockImplementationOnce(async()=>{c.abort();return good});
 await post({},{signal:c.signal});
 expect((await post()).json).toMatchObject({saved:true,reading:{turns:4}});
 expect(h.send).toHaveBeenCalledTimes(1);
 wipe();const gone=new AbortController();gone.abort();
 await post({},{signal:gone.signal});
 expect(h.send).not.toHaveBeenCalled();
});
it('knows a call by every id the phone companies gave it, and across agents',async()=>{
 h.events=[row({call_id:'child'})];                                     // the call's own report isn't in yet
 await post();
 h.events.push(done({call_id:'parent'},{id:'child'}),row({id:'evt2',call_id:'parent'}));
 for(const id of ['evt','evt2'])expect((await post({id})).json.saved).toBe(true);
 // The contact, booking and call are moved to another agent.
 for(const r of h.kv)if(r.key==='dispatch-agent-a')r.key='dispatch-agent-b';
 for(const e of h.events)e.agent_id='b';
 vi.stubEnv('SHOW_PATTERNS_AGENTS','a,b');h.actor.mockResolvedValue({agentId:'b',role:'agent'});
 expect((await post({agent:'b'})).json.saved).toBe(true);
 expect(h.send).toHaveBeenCalledTimes(1);
});
it('never retries a refused request, a stopped review or an answer it cannot use',async()=>{
 for(const e of [server(400),server(401),new APIUserAbortError(),Error('private content')]){
   wipe();h.send.mockRejectedValue(e);
   const r=await post();
   expect(r.status).toBe(502);expect(JSON.stringify(r.json)).not.toContain('private content');
   expect(h.send).toHaveBeenCalledTimes(1);
   expect(entries()).toMatchObject([{state:'failed'}]);
   // refused outright costs nothing; anything else might have
   expect(!!entries()[0].open).toBe(!(e instanceof APIError&&!!e.status));
 }
 const used={type:'tool_use',name:'record_observations',input:{usable:false}};
 for(const [answer,reason] of [[{content:[]},'no_tool'],[{content:[used,used]},'multiple'],[{content:[used]},'unusable'],[{content:[],stop_reason:'max_tokens'},'truncated'],[tool({usable:true}),'invalid']] as const){
   wipe();h.send.mockResolvedValue(answer);
   expect((await post()).json).toMatchObject({skipped:true,reason});
   expect(h.send).toHaveBeenCalledTimes(1);
 }
});
it('does not resend a call whose server died, and ignores the old owner once someone takes over',async()=>{
 let release=(_:unknown)=>{};
 h.send.mockReturnValueOnce(new Promise(r=>{release=r}));
 const slow=post();await vi.waitFor(()=>expect(h.send).toHaveBeenCalledTimes(1));
 expect((await postAgain()).json).toEqual({skipped:true,reason:'busy'});
 older();                                                              // three minutes later
 expect((await post()).json).toMatchObject({skipped:true,reason:'unanswered'});
 h.send.mockResolvedValueOnce(tool({usable:true,findings:[]}));
 expect((await postAgain()).json.reading.findings).toEqual([]);
 const kept=structuredClone(saved()[0].value);
 release(good);await slow;
 expect(saved()[0].value).toEqual(kept);
 expect(h.send).toHaveBeenCalledTimes(2);expect(budget()).toBe(2);
});
it('shows a paid answer even when it could not be saved, and does not pay for it again on its own',async()=>{
 h.failWhen=(t,_c,p)=>t==='kv'&&!!(p as {value?:{calls?:Entry[]}}|null)?.value?.calls?.some(x=>x.state==='done');
 expect((await post()).json.reading).toBeTruthy();
 older();
 expect((await post()).json.reason).toBe('unanswered');
 expect(h.send).toHaveBeenCalledTimes(1);
 wipe();h.send.mockResolvedValue(good);let misses=3;
 h.failWhen=(t,_c,p)=>t==='kv'&&!!(p as {value?:{calls?:Entry[]}}|null)?.value?.calls?.some(x=>x.state==='done')&&misses-->0;
 await post();                                                         // a short outage is waited out
 expect((await post()).json.saved).toBe(true);expect(h.send).toHaveBeenCalledTimes(1);
});
it('does not pay again for a new model, new instructions or an unusable answer unless asked',async()=>{
 h.send.mockResolvedValueOnce({content:[]});
 await post();
 for(const r of Object.values(entries()[0].results))r.at=1;
 expect((await post()).json).toMatchObject({saved:true,reason:'no_tool'});
 vi.stubEnv('SHOW_PATTERNS_MODEL','other-model');
 expect((await post()).json).toMatchObject({skipped:true,reason:'older'});
 expect((await postAgain()).json.reading).toBeTruthy();
 expect((await post()).json.saved).toBe(true);
 vi.stubEnv('SHOW_PATTERNS_MODEL','');
 expect((await post()).json).toMatchObject({saved:true,reason:'no_tool'});
 expect(h.send).toHaveBeenCalledTimes(2);
});
it('holds the daily limit exactly when many calls arrive at once, counting requests rather than calls',async()=>{
 vi.stubEnv('SHOW_PATTERNS_DAILY_MAX','3');
 const n=8,log=Array.from({length:n},(_,i)=>({...event,contactId:'k'+i,phone:'20255502'+String(i).padStart(2,'0')}));
 put('l:2026-12',log);put('c:Texas',log.map(e=>({id:e.contactId,phone:e.phone,list:'Texas'})));
 h.events=log.flatMap((e,i)=>[row({id:'t'+i,call_id:'q'+i,phone:e.phone}),done({id:'d'+i,call_id:'q'+i,phone:e.phone})]);
 h.send.mockRejectedValueOnce(timeout());
 const all=await Promise.all(log.map((_,i)=>post({id:'t'+i,index:i})));
 expect(h.send).toHaveBeenCalledTimes(3);expect(budget()).toBe(3);
 expect(all.filter(r=>r.json.reading).length).toBeLessThanOrEqual(3);
 expect(all.filter(r=>r.status===429).length).toBeGreaterThan(3);
});
it('sends nothing when a claim or the budget cannot be written',async()=>{
 h.failWhen=(t,c)=>t==='kv'&&c==='insert';
 expect((await post()).status).toBe(502);
 h.failWhen=(t,c,p)=>t==='kv'&&c==='insert'&&(p as {key?:string}).key==='dispatch-show-ai-budget';
 expect((await post()).status).toBe(502);
 expect(h.send).not.toHaveBeenCalled();
});
// One call, many names. Each story starts from the made-up client's only call and must end with one request.
const words=(last:string)=>{const p=structuredClone(payload);p.data.object.dialogue[3].content=last;return p};
it('keeps one charge when a call changes its name between reports (Codex, 12/22)',async()=>{
 h.events=[row({call_id:'child'})];
 expect((await post()).json.reading).toBeTruthy();
 h.events.push(done({call_id:'parent',at:iso(400000)},{id:'child',completedAt:iso(0)}),row({id:'evt2',call_id:'parent'}));
 expect((await post({id:'evt2'})).json.saved).toBe(true);
 h.events.push(done({id:'late',call_id:'parent',at:iso(60000)},{}),row({id:'evt3',call_id:null}));
 expect((await post({id:'evt3'})).json.saved).toBe(true);
 expect(h.send).toHaveBeenCalledTimes(1);expect(entries()).toHaveLength(1);
});
it('writes down a new name even when it answers from a saved result',async()=>{
 h.events=[row({call_id:'child'})];await post();
 expect(entries()[0].ids).toHaveLength(1);
 h.events.push(done({call_id:'parent',at:iso(400000)},{id:'child',completedAt:iso(0)}));
 expect((await post()).json.saved).toBe(true);
 expect(entries()[0].ids).toHaveLength(2);
 h.failWhen=(t,_c,p)=>t==='kv'&&!!p;                                   // nothing new to write, so nothing to fail
 expect((await post()).json.saved).toBe(true);
});
it('claims a call once when two names for it arrive together, in two tabs or for two agents',async()=>{
 h.events=[row({call_id:'child'}),row({id:'evt2',call_id:'parent'})];
 h.send.mockImplementation(async()=>{await new Promise(r=>setTimeout(r,30));return good});
 await Promise.all([post(),post({id:'evt2'}),post(),post({id:'evt2'})]);
 expect(h.send).toHaveBeenCalledTimes(1);
 wipe();h.send.mockResolvedValue(good);
 for(const r of [...h.kv])if(r.key==='dispatch-agent-a')h.kv.push({...r,key:'dispatch-agent-b'});
 h.events.push(row({id:'b1',agent_id:'b',call_id:'transferred'}));
 vi.stubEnv('SHOW_PATTERNS_AGENTS','a,b');h.actor.mockResolvedValue({agentId:'a',role:'admin'});
 await Promise.all([post(),post({agent:'b',id:'b1'})]);
 expect(h.send).toHaveBeenCalledTimes(1);
});
it('knows the same call from a second booking entry, minutes later and under another name',async()=>{
 await post();
 put('l:2026-12',[event,{...event,at:booked+4*MIN}]);
 h.events=[row({id:'evt2',call_id:'y',at:iso(4*MIN)}),done({id:'done-y',call_id:'y',at:iso(4*MIN)})];
 expect((await post({id:'evt2',index:1,booked:booked+4*MIN})).json.saved).toBe(true);
 // Hours later, unknown name, but word for word the same.
 put('l:2026-12',[event,{...event,at:booked+300*MIN}]);
 h.events=[row({id:'evt3',call_id:'z',at:iso(300*MIN)}),done({id:'done-z',call_id:'z',at:iso(300*MIN)})];
 expect((await post({id:'evt3',index:1,booked:booked+300*MIN})).json.saved).toBe(true);
 expect(h.send).toHaveBeenCalledTimes(1);
});
it('reviews a later call with the same client only when its own time is known',async()=>{
 await post();
 put('l:2026-12',[event,{...event,at:booked+3000*MIN}]);
 const later={index:1,booked:booked+3000*MIN,id:'evt2'},say=row({id:'evt2',call_id:'y',at:iso(3000*MIN),payload:words('See you then, I will be there.')});
 h.events=[say];
 expect((await post(later)).json).toEqual({skipped:true,reason:'unmatched'});                     // no report of that call
 h.events=[say,done({id:'d2',call_id:'y',at:iso(3000*MIN)})];
 expect((await post(later)).json.reason).toBe('unmatched');                                       // a report that doesn't say when
 expect(h.send).toHaveBeenCalledTimes(1);
 h.events=[say,done({id:'d2',call_id:'y',at:iso(3000*MIN)},{completedAt:iso(3000*MIN)})];
 expect((await post(later)).json.reading).toBeTruthy();
 expect(h.send).toHaveBeenCalledTimes(2);expect(entries()).toHaveLength(2);expect(saved()).toHaveLength(1);
 // A report links the two after all. From here on they are one call, and both requests are remembered.
 h.events.push(done({id:'d3',call_id:'y',at:iso(3000*MIN)},{id:'x',completedAt:iso(3000*MIN)}));
 expect((await post(later)).json.saved).toBe(true);
 expect(entries()).toHaveLength(1);expect(entries()[0].sent).toHaveLength(2);
 expect(h.send).toHaveBeenCalledTimes(2);
});
it('sends nothing when a call has more reports than came back',async()=>{
 h.events=[row(),done(),done({id:'done-y',phone:'2025550100'})];h.eventMax=1;
 expect((await post()).json.reason).toBe('unmatched');                  // read to the end: two clients on one call
 let pages=0;h.failWhen=(t,c)=>t==='quo_events'&&c==='id,call_id,at,phone,payload'&&++pages>2;
 expect((await post()).status).toBe(502);
 h.eventMax=0;h.failWhen=undefined;                                     // says there are rows, hands back none
 expect((await post()).json.reading).toBeUndefined();
 expect(h.send).not.toHaveBeenCalled();
});
// Truckers only. Every record below is made up, and each must stop the call before anything is sent.
const HOUSE={id:'p',phone:'(202) 555-0188',list:'POS'},shown='(202) 555-0114';
const person=(n:object)=>({...HOUSE,pos:{policies:[],people:[{id:'1',name:'A',roles:['Beneficiary'],numbers:[n]}]}});
it.each([
 ['a number the household had before',person({id:'n',num:'2025550188',label:'Mobile',past:[{num:phone,why:'edited'}]})],
 ['a number only in the household’s notes',{...HOUSE,notes:'Bad number: '+shown+' | 12/1: No answer'}],
 ['a beneficiary',person({id:'n',num:shown,label:'Mobile'})],
 ['a referral',{...HOUSE,pos:{policies:[],service:{referrals:[{name:'B',relation:'Son',phone:'202.555.0114'}]}}}],
 ['a field added later',{...HOUSE,pos:{policies:[],people:[],someday:[{deep:{phones:['+12025550114']}}]}}],
 ['a spouse on a Hardcards contact',{id:'h',phone:'2025550188',list:'Hardcards',spouse:{first:'S',last:'P',phone:shown}}],
 ['a Hardcards backup',{id:'h',phone:'2025550188',backup:shown,list:'Hardcards'}]
])('refuses %s, on this agent’s lists and on a teammate’s',async(_n,c)=>{
 put('c:'+c.list,[c]);put('rest',{order:['Texas',c.list]});
 expect((await post()).json).toEqual({skipped:true,reason:'scope'});
 h.kv=h.kv.filter(r=>r.part!=='c:'+c.list);put('rest',{order:['Texas']});
 expect((await post()).json.reading).toBeTruthy();h.send.mockClear();wipe();   // gone, so the call is fine
 put('c:'+c.list,[c],'dispatch-agent-b');put('rest',{order:[c.list]},'dispatch-agent-b');
 expect((await post()).json).toEqual({skipped:true,reason:'scope'});
 expect(h.send).not.toHaveBeenCalled();
});
it.each(['c:pos','c:HARDCARDS','c:Hardcards~~1/2','c:Referrals','c:Warm market','c:'])('refuses a teammate’s "%s" list, however it is spelled',async part=>{
 put(part,[{id:'p',phone:shown,list:part.slice(2).split('~~')[0]}],'dispatch-agent-b');
 expect((await post()).json).toEqual({skipped:true,reason:'scope'});
 expect(h.send).not.toHaveBeenCalled();
});
it('refuses a number once worked from another list, even after that contact is gone',async()=>{
 put('l:2026-11',[{...event,list:'POS',phone:shown}],'dispatch-agent-b');
 expect((await post()).json.reason).toBe('scope');
 put('l:2026-11',[{...event,list:'Ohio',phone:shown}],'dispatch-agent-b');
 expect((await post()).json.reading).toBeTruthy();                      // a teammate’s Truckers history is fine
 wipe();h.send.mockResolvedValue(good);
 put('l:2026-11',[{...event,list:'Hardcards',phone:shown}]);
 expect((await post()).json.reason).toBe('scope');
 h.kv=h.kv.filter(r=>r.part!=='l:2026-11');
 put('c:Ohio',[{id:'L',phone:'',backup:shown,hardcard:true}],'dispatch-library-v1');
 expect((await post()).json.reason).toBe('scope');
 put('c:Ohio',[{id:'L',phone:shown}],'dispatch-library-v1');
 expect((await post()).json.reading).toBeTruthy();
});
it('counts contacts waiting in an inbox and accounts saved in one piece',async()=>{
 for(const [key,value] of [['dispatch-inbox-b',{contacts:[HOUSE,{...HOUSE,id:'q',phone:shown}],removed:[]}],['dispatch-inbox-a',{contacts:[],removed:[],changed:[{...HOUSE,phone:shown}]}],
   ['dispatch-inbox-b',{contacts:[],removed:[],patches:[{id:'p',set:{phone:shown}}]}],['dispatch-agent-b',{contacts:[{...HOUSE,phone:shown}]}]] as const){
   put('all',value,key);
   expect((await post()).json.reason).toBe('scope');
   h.kv=h.kv.filter(r=>r.key!==key||r.part!=='all');
 }
 put('all',null,'dispatch-agent-b');put('all',{contacts:[],removed:[]},'dispatch-inbox-b');
 expect((await post()).json.reading).toBeTruthy();
});
it('sends nothing when any teammate record is missing, torn or unreadable',async()=>{
 const blocked=async()=>{forgetScopes();expect((await post()).status).toBe(502);expect(h.send).not.toHaveBeenCalled()};
 put('rest',{order:['Ohio','POS']},'dispatch-agent-b');await blocked();                           // says it has a POS list, none came back
 put('rest',{},'dispatch-agent-b');await blocked();
 put('rest',{order:['Ohio']},'dispatch-agent-b');
 put('all',{contacts:'torn'},'dispatch-inbox-b');await blocked();
 h.kv=h.kv.filter(r=>r.part!=='all');
 put('l:2026-11',[],'dispatch-agent-b');
 h.failWhen=(_t,_c,_p,asked)=>asked.includes('l:2026-11');await blocked();                       // teammates' history
 put('l:2026-11','torn','dispatch-agent-b');h.failWhen=undefined;await blocked();put('l:2026-11',[],'dispatch-agent-b');
 for(const part of ['hardcard','pos']){h.failWhen=(_t,_c,_p,asked)=>asked.includes('\\"'+part+'\\"');await blocked()}          // library hardcards, teammates’ policyholders
 put('all',{items:'torn'},'dispatch-libreturn-b');h.failWhen=undefined;await blocked();h.kv=h.kv.filter(r=>r.part!=='all');
 h.failWhen=undefined;forgetScopes();
 expect((await post()).json.reading).toBeTruthy();
});
it('marks a long quiet stretch in the middle instead of skipping the call',async()=>{
 const p=structuredClone(payload) as {data:{object:{dialogue:Record<string,unknown>[]}}};
 [[0,8],[10,18],[580,588],[590,598]].forEach(([start,end],i)=>Object.assign(p.data.object.dialogue[i],{start,end}));
 h.events=[row({payload:p}),done({},{duration:600})];
 expect((await post()).json.reading).toMatchObject({gap:562});
});
it.each(['O\'Brien','Smith-Jones','D’Angelo','Núñez'])('masks a client named %s and still reviews the call',async last=>{
 put('l:2026-12',[{...event,last}]);
 h.events=[row({payload:words('This is '+last+' and I will be there.')}),done()];
 expect((await post()).status).toBe(200);
 expect(h.send).toHaveBeenCalledTimes(1);
 expect(JSON.stringify(h.send.mock.calls[0])).not.toContain(last);
});

// Added after Codex's f6e8a69 review (26-A, 26-B).
it('remembers corrected words even when it sends nothing, so a new id for them is still the same call',async()=>{
 await post();
 h.events=[row({payload:words('Yes, I will be there.')}),done()];
 expect((await post()).json.reason).toBe('changed');
 // The same corrected words under an unrelated id, booked again 16 minutes later, with a trusted end time.
 put('l:2026-12',[event,{...event,at:booked+16*MIN}]);
 const second={index:1,id:'evt2',booked:booked+16*MIN};
 h.events=[row({id:'evt2',call_id:'new',at:iso(16*MIN),payload:words('Yes, I will be there.')}),done({id:'d2',call_id:'new',at:iso(16*MIN)},{completedAt:iso(16*MIN)})];
 expect((await post(second)).json).toMatchObject({skipped:true,reason:'changed'});
 expect(h.send).toHaveBeenCalledTimes(1);expect(entries()).toHaveLength(1);
});
it.each(['202 – 555 – 0114','202/555/0114','(202)555.0114 x12','+1 (202) 555-0114 ext. 4','1-202-555-0114','202 555 01 14','２０２５５５０１１４','cell:2025550114/2025550199'])('recognizes "%s" on a policyholder',async typed=>{
 for(const c of [{...HOUSE,phone:typed},{...HOUSE,notes:'Call '+typed+' after 5'}]){
  put('c:POS',[c],'dispatch-agent-b');
  expect((await post()).json).toEqual({skipped:true,reason:'scope'});
 }
 expect(h.send).not.toHaveBeenCalled();
});
it.each(['202.555.0114','202-555-0114','(202)555-0114','1-202-555-0114','+1 202 555 0114','+1 (202) 555-0114','202 555 0114'])('finds "%s" in a teammate’s old POS calls',async typed=>{
 put('l:2026-11',[{...event,list:'POS',phone:typed}],'dispatch-agent-b');
 expect((await post()).json.reason).toBe('scope');expect(h.send).not.toHaveBeenCalled();
});
it('refuses a policyholder a teammate keeps on a state list, on its way back to the library, or on a union hardcard’s old number',async()=>{
 const pos=person({id:'n',num:shown,label:'Mobile'});
 for(const [part,value,key] of [['c:Ohio',[{...pos,list:'Ohio'}],'dispatch-agent-b'],['all',{items:[{contact:pos,by:'b',at:1}]},'dispatch-libreturn-b'],
   ['c:Ohio',[{id:'L',phone:'2025550188',notes:'Old number '+shown,hardcard:true}],'dispatch-library-v1'],['c:Ohio',[{id:'L',phone:'2025550188',backup:'202.555.0114',hardcard:true}],'dispatch-library-v1']] as const){
  put(part,value,key);
  expect((await post()).json,key).toEqual({skipped:true,reason:'scope'});
  h.kv=h.kv.filter(r=>r.key!==key);
 }
 expect(h.send).not.toHaveBeenCalled();
 // A teammate’s ordinary Ohio contact and an ordinary library contact don’t count.
 put('c:Ohio',[{id:'o',phone:shown,list:'Ohio',pos:null}],'dispatch-agent-b');put('c:Ohio',[{id:'L',phone:shown},{id:'M',phone:'2025550188',hardcard:true}],'dispatch-library-v1');
 expect((await post()).json.reading).toBeTruthy();
});
it('does not mistake a policy number or a record id for a phone number',async()=>{
 const policy={policyNumber:phone,home:'2025550188',mobile:'',fields:{'Policy Number':phone},comments:'Replaces '+phone};
 for(const c of [{...HOUSE,pos:{policies:[policy]}},{...HOUSE,id:phone},{...HOUSE,notes:'Policy # '+phone+' lapsed'},{...HOUSE,importedAt:Number(phone+'000')}]){
  wipe();h.send.mockResolvedValue(good);
  put('c:POS',[c],'dispatch-agent-b');
  expect((await post()).json.reading,JSON.stringify(c)).toBeTruthy();
 }
 wipe();h.send.mockResolvedValue(good);
 put('c:POS',[{...HOUSE,phone:shown,pos:{policies:[policy]}}],'dispatch-agent-b');   // the same digits really are their phone too
 expect((await post()).json.reason).toBe('scope');
});

// Added after Codex's 4f2928f review (26-A, 26-B).
it('hands back a usable answer instead of paying again, however the retry is asked for',async()=>{
 await post();
 for(const again of [true,{consent:RETRY_CONSENT},{consent:RETRY_CONSENT,retry:'x'},{consent:REVIEW_CONSENT,retry:'x'}])expect((await post({again})).json).toMatchObject({saved:true,reading:{turns:4}});
 const r=await postAgain();expect(r.json).toMatchObject({saved:true});expect(r.json.retry).toBeUndefined();
 expect(h.send).toHaveBeenCalledTimes(1);expect(budget()).toBe(1);
});
it('spends one yes on one request: a replayed or stale retry sends nothing',async()=>{
 h.send.mockRejectedValueOnce(timeout());
 await post();const {retry}=(await post()).json,again={consent:RETRY_CONSENT,retry};
 expect(retry).toBeTruthy();
 expect((await post({again:{retry}})).json.reason).toBe('unanswered');                               // no fresh consent
 expect((await post({again:{consent:REVIEW_CONSENT,retry}})).json.reason).toBe('unanswered');         // agreed to something else
 h.send.mockResolvedValueOnce({content:[]});
 const both=await Promise.all([post({again}),post({again})]);                                         // a double click
 expect(h.send).toHaveBeenCalledTimes(2);for(const r of both)expect(r.json.reading).toBeUndefined();
 entries()[0].sent=[1,2];                                                                             // the next day, from the old page
 expect((await post({again})).json).toMatchObject({saved:true,reason:'no_tool'});
 expect(h.send).toHaveBeenCalledTimes(2);
 expect((await postAgain()).json.reading).toBeTruthy();                                               // a new yes, and a usable answer
 expect((await postAgain()).json).toMatchObject({saved:true,reading:{turns:4}});
 expect(h.send).toHaveBeenCalledTimes(3);
});
it('ties a retry to one call and its words',async()=>{
 await post();
 h.events=[row({payload:words('Yes, I will be there.')}),done()];
 const {retry}=(await post()).json;
 h.events=[row({payload:words('Yes, I’ll be there.')}),done()];
 expect((await post({again:{consent:RETRY_CONSENT,retry}})).json.reason).toBe('changed');
 expect(h.send).toHaveBeenCalledTimes(1);
});
it('says when a paid answer could not be saved',async()=>{
 expect((await post()).json.unsaved).toBeUndefined();wipe();h.send.mockResolvedValue(good);
 h.failWhen=(t,_c,p)=>t==='kv'&&!!(p as {value?:{calls?:Entry[]}}|null)?.value?.calls?.some(x=>x.state==='done');
 expect((await post()).json).toMatchObject({unsaved:true,reading:{turns:4}});
});
it.each(['202 555 01 14','+1-202-555-0114','202.555.0114 x12','2025550114 ',' 2025550114','202 – 555 – 0114','1.202.555.0114','(202)  555 - 0114 cell','202-555-0114 / 202-555-0177','２０２５５５０１１４'])('finds "%s" in a teammate’s old POS row',async typed=>{
 put('l:2026-10',[{...event,list:'Ohio',phone:'2025550199'},{...event,list:'POS',phone:typed}],'dispatch-agent-b');
 expect((await post()).json).toEqual({skipped:true,reason:'scope'});
 expect(h.send).not.toHaveBeenCalled();
});
it('reads a teammate’s month again only when it changed, and takes a newer copy saved meanwhile',async()=>{
 put('l:2026-10',[],'dispatch-agent-b');await post();
 const reads=()=>h.log.filter(x=>x==='read kv').length;h.log.length=0;await post();const cached=reads();
 put('l:2026-10',[{...event,list:'POS'}],'dispatch-agent-b');h.log.length=0;
 expect((await post()).json.reason).toBe('scope');expect(reads()).toBeGreaterThan(cached-4);
 put('l:2026-10',[],'dispatch-agent-b');
 expect((await post()).json.saved).toBe(true);
});
it.each(['Policy number 202-555-0114','Policy no. (202) 555-0114','policy #: 202 555 0114','Acct number is 202-555-0114','Certificate id 202.555.0114'])('reads "%s" in a note as a policy number',async note=>{
 put('c:POS',[{...HOUSE,notes:'12/1: Sold. '+note+' lapsed'}],'dispatch-agent-b');
 expect((await post()).json.reading).toBeTruthy();
});
it.each(['Policy number 202-555-0114, cell 202-555-0114','Policy holder 202-555-0114','policy (202) 555-0114','Policy number A123, call 202-555-0114','family member 2025550114','ref 2025550114','Policy phone number 202-555-0114','no. 202-555-0114'])('still reads "%s" as a phone number',async note=>{
 put('c:POS',[{...HOUSE,notes:note}],'dispatch-agent-b');
 expect((await post()).json.reason).toBe('scope');expect(h.send).not.toHaveBeenCalled();
});
