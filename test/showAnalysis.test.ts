// The AI review route against a small pretend database and a pretend Claude. No network, no real calls.
import {APIConnectionError,APIConnectionTimeoutError,APIError,APIUserAbortError} from '@anthropic-ai/sdk';
import {it,expect,vi,beforeEach,afterEach} from 'vitest';
import {GET,POST} from '../app/api/coach/show-patterns/route';
import {forgetScopes,reviewOn} from '../src/coach/showReviewStore';
import {REVIEW_CONSENT} from '../src/reports/showInsights';
const h=vi.hoisted(()=>({actor:vi.fn(),send:vi.fn(),events:[] as Record<string,unknown>[],kv:[] as Record<string,unknown>[],log:[] as string[],fail:'',pageMax:1000,failWhen:undefined as undefined|((table:string,cols:string,patch:Record<string,unknown>|null)=>boolean)}));
vi.mock('../src/ai/spend',()=>({aiClient:(f:string,a:string)=>{h.log.push('client '+f+' '+a);return {messages:{create:h.send}}}}));
vi.mock('../src/live/server',()=>({whoIsCalling:h.actor,adminDb:()=>({from:(table:string)=>{
  h.log.push('read '+table);
  type R=Record<string,unknown>;
  const where:((r:R)=>boolean)[]=[];
  let cols='',patch:R|null=null,count=false,from=0,to=Infinity;
  const col=(r:R,k:string)=>k==='value->>token'?(r.value as R)?.token:r[k];
  const pick=(r:R)=>{const m=cols.match(/^booking:value->(\d+)$/);return structuredClone(m?{booking:(r.value as unknown[])[Number(m[1])]}:r)};
  const run=()=>{
    if(h.fail===table||h.failWhen?.(table,cols,patch))return {data:null,error:{message:'down'}};
    const got=(table==='kv'?h.kv:h.events).filter(r=>where.every(f=>f(r)));
    if(patch)for(const r of got)Object.assign(r,structuredClone(patch));
    return {data:got.slice(from,Math.min(to+1,from+h.pageMax)).map(pick),error:null,...(count?{count:got.length}:{})};
  };
  // Every query answers a moment later, so two requests really do overlap.
  const soon=async<T,>(f:()=>T)=>{await new Promise(r=>setTimeout(r,0));return f()};
  const q={
    select:(c:string,o?:{count?:string})=>{cols=c;count=!!o?.count;return q},order:()=>q,limit:()=>q,range:(a:number,b:number)=>{from=a;to=b;return q},
    eq:(k:string,v:unknown)=>{where.push(r=>col(r,k)===v);return q},in:(k:string,v:unknown[])=>{where.push(r=>v.includes(r[k]));return q},
    like:(k:string,v:string)=>{where.push(r=>String(r[k]).startsWith(v.replace(/%$/,'')));return q},
    gte:(k:string,v:string)=>{where.push(r=>String(r[k])>=v);return q},lte:(k:string,v:string)=>{where.push(r=>String(r[k])<=v);return q},
    update:(p:R)=>{patch=p;return q},
    insert:(r:R)=>soon(()=>{
      if(h.failWhen?.(table,'insert',r))return {error:{message:'down'}};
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
let stamp=0;
const put=(part:string,value:unknown,key='dispatch-agent-a')=>{h.kv=h.kv.filter(r=>r.key!==key||r.part!==part);h.kv.push({key,part,value,updated_at:'t'+ ++stamp})};
const contacts=(...cs:object[])=>put('c:Texas',[{id:'c1',phone,list:'Texas'},...cs]);
const budget=()=>(h.kv.find(r=>r.key==='dispatch-show-ai-budget')?.value as {sent:number[]}|undefined)?.sent.length??0;
/** Forget every claim and budget, keep the agent's lists. */
const wipe=()=>{h.kv=h.kv.filter(r=>!String(r.key).startsWith('dispatch-show-ai-'));h.send.mockReset()};
const post=async(body={},init={})=>{const r=await POST(new Request('https://example.test/api/coach/show-patterns',{method:'POST',body:JSON.stringify({agent:'a',id:'evt',booked,index:0,consent:REVIEW_CONSENT,outcome:'NO_SHOW_LABEL',transcript:'INJECTED_CONTENT',...body}),...init}));return {status:r.status,json:await r.json()}};
const tool=(input:unknown)=>({content:[{type:'tool_use',name:'record_observations',input}]});
const good=tool({usable:true,findings:[{key:'promise',turns:[4]}]});
const timeout=()=>new APIConnectionTimeoutError(),server=(s:number)=>APIError.generate(s,{},'x',new Headers());
beforeEach(()=>{
 vi.resetAllMocks();forgetScopes();h.log.length=0;h.fail='';h.failWhen=undefined;h.pageMax=1000;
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
 expect([a,b].filter(r=>r.json.reading)).toHaveLength(1);
 expect([a,b].find(r=>!r.json.reading)!.json).toEqual({skipped:true,reason:'busy'});
 for(const id of ['evt','evt2','evt3'])expect((await post({id})).json).toMatchObject({saved:true,reading:{turns:4}});
 expect(h.send).toHaveBeenCalledTimes(1);expect(budget()).toBe(1);expect(saved()).toHaveLength(1);
});
it('will not reuse turn numbers for different words, even with the same number of turns',async()=>{
 await post();
 const other=structuredClone(payload);other.data.object.dialogue[3].content='I cannot be there.';
 h.events=[row({payload:other}),done()];
 expect((await post()).json).toEqual({skipped:true,reason:'changed'});
 expect(h.send).toHaveBeenCalledTimes(1);
});
const older=()=>{(saved()[0].value as {at:number}).at-=200000};
it.each([['a timeout',timeout()],['a dropped connection',new APIConnectionError({message:'x'})],['a server error',server(500)],['a gateway timeout',server(504)]])('never sends a call again on its own after %s',async(_n,error)=>{
 h.send.mockRejectedValueOnce(error);
 for(let i=0;i<4;i++){expect((await post()).json).toEqual({skipped:true,reason:'unanswered'});older()}
 vi.stubEnv('SHOW_PATTERNS_MODEL','other-model');
 expect((await post()).json.reason).toBe('unanswered');
 (saved()[0].value as {sent:number[]}).sent=[1];                        // days later
 expect((await post()).json.reason).toBe('unanswered');
 expect(h.send).toHaveBeenCalledTimes(1);expect(budget()).toBe(1);
});
it('sends it again only when a person asks for that call, and never a third time in a day',async()=>{
 h.send.mockRejectedValueOnce(timeout()).mockRejectedValueOnce(timeout());
 await post();
 for(const again of ['true',1,{},null])expect((await post({again})).json.reason).toBe('unanswered');
 expect((await post({again:true})).json.reason).toBe('unanswered');
 expect(h.send).toHaveBeenCalledTimes(2);
 expect((await post({again:true})).json.reason).toBe('attempts');
 expect(h.send).toHaveBeenCalledTimes(2);expect(budget()).toBe(2);
});
it.each([429,503,529])('tries once more when the provider was too busy to take it (%s), which is not charged',async status=>{
 h.send.mockRejectedValueOnce(server(status));
 expect((await post()).json.reading).toBeTruthy();
 expect(h.send).toHaveBeenCalledTimes(2);expect(budget()).toBe(2);
 wipe();h.send.mockRejectedValue(server(status));
 expect((await post()).json.reason).toBe('provider');
 expect((await post()).json.reason).toBe('attempts');
 expect(h.send).toHaveBeenCalledTimes(2);
 (saved()[0].value as {sent:number[]}).sent=[1];h.send.mockReset();h.send.mockResolvedValue(good);
 expect((await post()).json.reading).toBeTruthy();                      // nothing was charged, so tomorrow is fine
});
it('remembers an unanswered request even when a later one is turned away',async()=>{
 h.send.mockRejectedValueOnce(timeout()).mockRejectedValue(server(529));
 await post();await post({again:true});
 (saved()[0].value as {sent:number[]}).sent=[1];
 expect((await post()).json.reason).toBe('unanswered');
});
it('does not send the second try if the number became ineligible while it waited',async()=>{
 h.send.mockImplementationOnce(async()=>{contacts({id:'p',phone,list:'POS'});throw server(529)});
 expect((await post()).json).toEqual({skipped:true,reason:'provider'});
 expect(h.send).toHaveBeenCalledTimes(1);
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
   expect(saved()[0].value).toMatchObject({state:'failed'});
   // refused outright costs nothing; anything else might have
   expect(!!(saved()[0].value as {open?:true}).open).toBe(!(e instanceof APIError&&!!e.status));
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
 expect((await post({again:true})).json).toEqual({skipped:true,reason:'busy'});
 older();                                                              // three minutes later
 expect((await post()).json).toEqual({skipped:true,reason:'unanswered'});
 h.send.mockResolvedValueOnce(tool({usable:true,findings:[]}));
 expect((await post({again:true})).json.reading.findings).toEqual([]);
 const kept=structuredClone(saved()[0].value);
 release(good);await slow;
 expect(saved()[0].value).toEqual(kept);
 expect(h.send).toHaveBeenCalledTimes(2);expect(budget()).toBe(2);
});
it('shows a paid answer even when it could not be saved, and does not pay for it again on its own',async()=>{
 h.failWhen=(t,_c,p)=>t==='kv'&&(p as {value?:{state?:string}}|null)?.value?.state==='done';
 expect((await post()).json.reading).toBeTruthy();
 older();
 expect((await post()).json.reason).toBe('unanswered');
 expect(h.send).toHaveBeenCalledTimes(1);
 wipe();h.send.mockResolvedValue(good);let misses=3;
 h.failWhen=(t,_c,p)=>t==='kv'&&(p as {value?:{state?:string}}|null)?.value?.state==='done'&&misses-->0;
 await post();                                                         // a short outage is waited out
 expect((await post()).json.saved).toBe(true);expect(h.send).toHaveBeenCalledTimes(1);
});
it('does not pay again for a new model, new instructions or an unusable answer unless asked',async()=>{
 h.send.mockResolvedValueOnce({content:[]});
 await post();
 (saved()[0].value as {results:Record<string,{at:number}>}).results=Object.fromEntries(Object.entries((saved()[0].value as {results:Record<string,{at:number}>}).results).map(([k,v])=>[k,{...v,at:1}]));
 expect((await post()).json).toMatchObject({saved:true,reason:'no_tool'});
 vi.stubEnv('SHOW_PATTERNS_MODEL','other-model');
 expect((await post()).json).toEqual({skipped:true,reason:'older'});
 expect((await post({again:true})).json.reading).toBeTruthy();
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
