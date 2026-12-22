import {it,expect,vi,beforeEach,afterEach} from 'vitest';
import {POST} from '../app/api/coach/show-patterns/route';
const {actor,query,send,source}=vi.hoisted(()=>({actor:vi.fn(),query:vi.fn(),send:vi.fn(),source:vi.fn()}));
vi.mock('../src/live/server',()=>({whoIsCalling:actor,adminDb:()=>({from:query})}));
vi.mock('../src/ai/spend',()=>({aiClient:()=>({messages:{create:send}})}));
const payload={data:{object:{dialogue:[{userId:'a',content:'Can we meet?'},{content:'Yes'},{userId:'a',content:'Can I count on you?'},{content:'I will be there.'}]}}};
const booked=Date.parse('2026-12-01T00:04Z'),phone='2025550114';
const event={kind:'Tag',tag:'SCHEDULED',list:'Texas',phone,at:booked};
const record={agent_id:'a',payload,phone,at:new Date(booked).toISOString()};
const post=(agent='a')=>POST(new Request('https://example.test/api/coach/show-patterns',{method:'POST',body:JSON.stringify({agent,id:'evt',booked,index:3,outcome:'NO_SHOW_LABEL',transcript:'INJECTED_CONTENT'})}));
beforeEach(()=>{
 vi.resetAllMocks();
 vi.stubEnv('SHOW_PATTERNS_AI','enabled');vi.stubEnv('ANTHROPIC_API_KEY','placeholder');
 actor.mockResolvedValue({agentId:'a',role:'agent'});
 const q={select:vi.fn().mockReturnThis(),eq:vi.fn().mockReturnThis(),maybeSingle:source};
 query.mockReturnValue(q);
 source.mockResolvedValue({data:{...record,booking:event}});
 send.mockResolvedValue({content:[{type:'tool_use',name:'record_observations',input:{usable:true,findings:[{key:'promise',turns:[4]}]}}]});
});
afterEach(()=>vi.unstubAllEnvs());
it('blocks unauthenticated, cross-agent and unscoped requests before reading transcripts',async()=>{
 actor.mockResolvedValueOnce({error:'denied'});
 expect((await post()).status).toBe(401);
 expect((await post('b')).status).toBe(403);
 actor.mockResolvedValueOnce({agentId:'a',role:'admin'});
 expect((await post('all')).status).toBe(403);
 expect(query).not.toHaveBeenCalled();expect(send).not.toHaveBeenCalled();
});
it('defaults to off without explicit enablement',async()=>{
 vi.stubEnv('SHOW_PATTERNS_AI','');
 expect((await post()).status).toBe(503);
 expect(send).not.toHaveBeenCalled();
});
it('uses only server-loaded dialogue and returns validated line IDs, never raw dialogue',async()=>{
 const response=await post(),json=await response.json();
 expect(json.reading.findings[0]).toEqual({key:'promise',turns:[4]});
 expect(JSON.stringify(send.mock.calls[0][0])).not.toMatch(/NO_SHOW_LABEL|INJECTED_CONTENT/);
 expect(JSON.stringify(json)).not.toContain('I will be there');
 expect(query.mock.results[0].value.eq.mock.calls).toEqual([['agent_id','a'],['type','call.transcript.completed'],['id','evt'],['key','dispatch-agent-a'],['part','l:2026-12']]);
});
it('rejects mismatched records and malformed citations',async()=>{
 source.mockResolvedValueOnce({data:{agent_id:'b',payload}});
 expect(await (await post()).json()).toEqual({skipped:true,reason:'unavailable'});
 expect(send).not.toHaveBeenCalled();
 send.mockResolvedValueOnce({content:[{type:'tool_use',name:'record_observations',input:{usable:true,findings:[{key:'promise',turns:[1]}]}}]});
 expect(await (await post()).json()).toEqual({skipped:true,reason:'citation'});
});
it('does not disclose model errors',async()=>{
 send.mockRejectedValueOnce(Error('private content'));
 const r=await post();expect(r.status).toBe(502);expect(await r.text()).not.toContain('private content');
});
it.each(['POS','Hardcards','Other'])('refuses persisted %s bookings before model use',async list=>{
 source.mockResolvedValueOnce({data:record}).mockResolvedValueOnce({data:{booking:{...event,list}}});
 expect(await (await post()).json()).toEqual({skipped:true,reason:'scope'});
 expect(send).not.toHaveBeenCalled();
});
it('checks delayed transcripts against the completed call and uses automatic tool selection',async()=>{
 source.mockResolvedValueOnce({data:{...record,call_id:'x',at:new Date(booked+900000).toISOString()}})
   .mockResolvedValueOnce({data:{booking:event}}).mockResolvedValueOnce({data:record});
 expect((await (await post()).json()).reading).toBeTruthy();
 expect(send.mock.calls[0][0].tool_choice).toEqual({type:'auto'});
 expect(send.mock.calls[0][0].system).toContain('Always call record_observations exactly once');
});
it.each([{phone:'2025550100'},{at:booked+1},{tag:'SOLD'}])('rejects mismatched booking rows %o',async patch=>{
 source.mockResolvedValueOnce({data:record}).mockResolvedValueOnce({data:{booking:{...event,...patch}}});
 expect((await (await post()).json()).reason).toBe('scope');
 expect(send).not.toHaveBeenCalled();
});
it('continues with an explicit reason for each unusable model response',async()=>{
 const tool={type:'tool_use',name:'record_observations',input:{usable:false}};
 for(const [content,reason] of [[[],'no_tool'],[[tool,tool],'multiple'],[[tool],'unusable']] as const){
   send.mockResolvedValueOnce({content});
   expect(await (await post()).json()).toEqual({skipped:true,reason});
 }
 send.mockResolvedValueOnce({content:[],stop_reason:'max_tokens'});
 expect((await (await post()).json()).reason).toBe('truncated');
});
