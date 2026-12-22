import {it,expect,vi,beforeEach,afterEach} from 'vitest';
import {POST} from '../app/api/coach/show-patterns/route';
const {actor,query,send,source}=vi.hoisted(()=>({actor:vi.fn(),query:vi.fn(),send:vi.fn(),source:vi.fn()}));
vi.mock('../src/live/server',()=>({whoIsCalling:actor,adminDb:()=>({from:query})}));
vi.mock('../src/ai/spend',()=>({aiClient:()=>({messages:{create:send}})}));
const payload={data:{object:{dialogue:[{userId:'a',content:'Can we meet?'},{content:'Yes'},{userId:'a',content:'Can I count on you?'},{content:'I will be there.'}]}}};
const post=(agent='a')=>POST(new Request('https://example.test/api/coach/show-patterns',{method:'POST',body:JSON.stringify({agent,id:'evt',outcome:'NO_SHOW_LABEL',transcript:'INJECTED_CONTENT'})}));
beforeEach(()=>{
 vi.resetAllMocks();
 vi.stubEnv('SHOW_PATTERNS_AI','enabled');vi.stubEnv('ANTHROPIC_API_KEY','placeholder');
 actor.mockResolvedValue({agentId:'a',role:'agent'});
 const q={select:vi.fn().mockReturnThis(),eq:vi.fn().mockReturnThis(),maybeSingle:source};
 query.mockReturnValue(q);
 source.mockResolvedValue({data:{agent_id:'a',payload}});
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
 expect(query.mock.results[0].value.eq.mock.calls).toEqual([['agent_id','a'],['type','call.transcript.completed'],['id','evt']]);
});
it('rejects mismatched records and malformed citations',async()=>{
 source.mockResolvedValueOnce({data:{agent_id:'b',payload}});
 expect(await (await post()).json()).toEqual({skipped:true});
 expect(send).not.toHaveBeenCalled();
 send.mockResolvedValueOnce({content:[{type:'tool_use',name:'record_observations',input:{usable:true,findings:[{key:'promise',turns:[1]}]}}]});
 expect(await (await post()).json()).toEqual({skipped:true});
});
it('does not disclose model errors',async()=>{
 send.mockRejectedValueOnce(Error('private content'));
 const r=await post();expect(r.status).toBe(502);expect(await r.text()).not.toContain('private content');
});