import {expect,it,vi} from 'vitest';
import {changeBook,emptyBook,indexRules} from '../src/pos/decisions';
import {classifiedKind,houseFacts,insuredBriefs,unclassifiedPlans} from '../src/pos/policy';
import {policyFacts} from '../src/pos/brief';
import type {Contact} from '../src/rules/types';
import {GET,POST} from '../app/api/pos/codes/route';
import {adminDb,whoIsCalling} from '../src/live/server';
vi.mock('../src/live/server',()=>({adminDb:vi.fn(),whoIsCalling:vi.fn()}));
const input={version:0,code:' qz12xy ',kind:'wl',meaning:'Example',source:'Sample form'};
const add=(patch={})=>changeBook(emptyBook,{...input,...patch},'admin',42);
const p={name:'EXAMPLE, ALEX',beneficiary:'',alerts:[],fields:{Stage:'Active'},plans:[{plan:'QZ12XY',coverage:5000}]};
const c={notes:'',pos:{policies:[p,{...p,fields:{Stage:'Lapsed'}}]}} as unknown as Contact;
it.each(['wl','term','adb','adAndD','otherAccident','exclude'])('counts the exact approved category %s only while active',kind=>{
 const rules=indexRules(add({kind}));
 const life=kind==='term'||kind==='wl',acc=!life&&kind!=='exclude';
 const b=insuredBriefs(c,42,rules)[0];
 expect(houseFacts(c,42,rules).coverage).toBe(life?5000:0);
 expect(b.acc).toBe(acc?5000:0);
 if(kind!=='exclude')expect(b[kind as keyof typeof b]).toBe(5000);
 expect(unclassifiedPlans(c.pos!.policies,rules)).toEqual([]);
 expect(classifiedKind('QZ12XY2',rules)).toBeNull();
 expect(policyFacts(c,42,rules)).toContain('owner unrecorded, payer unrecorded');
 expect(policyFacts(c,42,rules)).toContain('total in-force life $'+(life?5000:0));
});
it.each([{code:'SRGWL4FN'},{code:'A71MRIFL'},{code:'ADB'},{code:'WP'},{code:'TLCH'},{code:'*'},{source:''},{kind:'constructor'},{version:1}])('rejects unsafe decisions %o',patch=>expect(()=>add(patch)).toThrow());
it('retains audit and resets previously approved amounts',()=>{
 const before=add(),after=changeBook(before,{...input,version:1,kind:'reset'},'admin',50);
 expect(after.history[0].previous).toEqual(before.entries[0]);
 expect(houseFacts(c,42,indexRules(after)).coverage).toBe(0);
});
const req=()=>new Request('https://example.invalid',{method:'POST',body:JSON.stringify(input)});
it.each(['agent','lead','manager'])('blocks writes by %s',async role=>{
 vi.mocked(whoIsCalling).mockResolvedValue({role,agentId:'demo'});
 expect((await POST(req())).status).toBe(403);
});
it('requires authentication',async()=>{
 vi.mocked(whoIsCalling).mockResolvedValue({error:'no'});
 expect((await GET(req())).status).toBe(401);
});
it('keeps history out of agent reads and rejects stale writes',async()=>{
 const q={from:()=>q,select:()=>q,match:()=>q,maybeSingle:()=>({data:{value:add()}})};
 vi.mocked(adminDb).mockReturnValue(q as never);
 vi.mocked(whoIsCalling).mockResolvedValue({role:'agent',agentId:'demo'});
 expect((await (await GET(req())).json()).history).toEqual([]);
 vi.mocked(whoIsCalling).mockResolvedValue({role:'admin',agentId:'demo'});
 expect((await POST(req())).status).toBe(409);
});
it('saves first decision and uses a conditional write for later edits',async()=>{
 let stored:any=null,expected='',race=false;
 const q={
  from:()=>q,match:()=>q,select:()=>q,maybeSingle:()=>({data:stored}),
  insert:(row:any)=>{stored=row;return q},
  update:()=>q,
  eq:(key:string,version:string)=>{
    expect(key).toBe('value->>version');expected=version;
    return {select:()=>({maybeSingle:()=>({data:race?null:{part:'all'}})})};
  }
 };
 vi.mocked(adminDb).mockReturnValue(q as never);
 vi.mocked(whoIsCalling).mockResolvedValue({role:'admin',agentId:'demo'});
 expect((await POST(req())).status).toBe(200);
 expect(stored.owner).toBe('shared');
 expect(stored.value.history[0].by).toBe('demo');
 const update=()=>POST(new Request('https://example.invalid',{method:'POST',body:JSON.stringify({...input,version:1,kind:'term'})}));
 expect((await (await update()).json()).entries[0].kind).toBe('term');
 expect(expected).toBe('1');
 race=true;
 expect((await update()).status).toBe(409);
});
