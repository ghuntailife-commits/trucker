// AI Calibration on made-up calls: what may be seen before a lock, what can never change, and how answers are scored.
import { beforeEach,describe,expect,it } from 'vitest';
import { GATE } from '../src/coach/showValidation';
import { tally,verdict,type Answer,type Pair,type Prediction } from '../src/calibration/score';
import { Action,FOCUS,calibrate,cleanNote,definitionOf,type Home,type Loaded,type Mine,type Opened,type Saved } from '../src/calibration/service';
import { demoCalls,demoLoad,demoSaved,memory,predicted } from '../src/calibration/demo';

const ai=(state:Prediction['state'],...turns:number[]):Prediction=>({state,turns}),mine=(answer:Answer,...turns:number[])=>({answer,turns});
const many=(n:number,a:Pair['mine'],b:Prediction):Pair[]=>Array.from({length:n},()=>({mine:a,ai:b}));
const Y=mine('yes',3),N=mine('no'),yes=ai('yes',3),no=ai('no'),dunno=ai('unknown');
describe('scoring',()=>{
  it('works out what the AI got right or wrong',()=>{
    expect(verdict(Y,yes)).toBe('correct');expect(verdict(Y,ai('yes',3,4))).toBe('correct');expect(verdict(Y,ai('yes',9))).toBe('evidence');
    expect(verdict(mine('yes'),ai('yes',9))).toBe('correct');
    expect(verdict(N,yes)).toBe('false');expect(verdict(Y,no)).toBe('missed');expect(verdict(N,no)).toBe('negative');expect(verdict(Y,dunno)).toBe('unknown');
    for(const a of ['unsure','insufficient','na'] as const)for(const p of [yes,no,dunno])expect(verdict(mine(a),p)).toBe('excluded');
  });
  it('keeps every kind of row apart, and shows what unknowns hide',()=>{
    const t=tally([...many(8,Y,yes),...many(2,N,yes),...many(6,N,no),...many(2,Y,no),...many(3,Y,dunno),...many(1,N,dunno),...many(4,mine('unsure'),yes),...many(1,Y,ai('yes',9))]);
    expect(t).toMatchObject({reviewed:27,tp:9,fp:2,tn:6,fn:2,unknown:4,unknownYes:3,excluded:4,yes:14,no:9,judgedYes:11,judgedNo:8,cited:9,miscited:1});
    expect(t.recall.value).toBeCloseTo(9/11);expect(t.caught.value).toBeCloseTo(9/14);expect(t.unknownRate.value).toBeCloseTo(4/23);
    const e=tally([]);expect([e.precision.value,e.recall.value,e.f1,e.unknownRate.value]).toEqual([null,null,null,null]);
  });
  it('leaves the existing gate alone',()=>{expect(GATE).toMatchObject({precision:.85,recall:.8,yes:20,no:20,unknown:.2,miscited:.1})});
});

let saved:Saved,at=1e12;
const go=<T,>(a:Action,load=demoLoad)=>calibrate(memory(saved,()=>++at),load,a,{random:()=>0,now:at,today:1e12}) as Promise<T>;
const open=(call:string,batch='one')=>go<Opened>({action:'open',batch,call});
const all=(x:Mine=mine('no'))=>FOCUS.map(behavior=>({behavior,...x}));
beforeEach(()=>{at=1e12;saved=demoSaved()});
describe('blind review',()=>{
  it('sends nothing the AI said until the answers are locked',async()=>{
    const before=await open('cd4'),text=JSON.stringify(before);
    expect(before).toMatchObject({mode:'blind',locked:false});
    expect(Object.keys(before).sort()).toEqual(['behaviors','call','day','lines','locked','mode','name','rev','secs']);
    expect(text).not.toMatch(/state|unknown|prediction|version|"ai"|turns/);
    const after=await go<Opened>({action:'lock',batch:'one',call:'cd4',rev:before.rev,answers:all()});
    expect(after.ai).toEqual(demoCalls[3].ai);expect(after.locked).toBe(true);
  });
  it('gives nothing away on the overview either',async()=>{
    const h=await go<Home>({action:'home'}),open=h.batches[0].calls.filter(c=>!c.done);
    expect(open).toHaveLength(3);
    for(const c of open)expect(Object.keys(c).sort()).toEqual(['call','done','name']);
    // Two sets of AI answers for the calls not judged yet: the overview must be the same for both.
    for(const p of saved.predictions.slice(3))for(const k of FOCUS)p.answers[k]={state:'unknown',turns:[]};
    expect(await go<Home>({action:'home'})).toEqual(h);
  });
  it('shows them at once in an assisted batch, and keeps those scores apart',async()=>{
    const {batch}=await go<{batch:string}>({action:'start',mode:'assisted',size:1,behaviors:['recap']}),call=saved.calls.at(-1)!.call,x=await open(call,batch);
    expect(x.ai).toEqual({recap:saved.predictions.find(p=>p.call===call)!.answers.recap});
    const before=await go<Home>({action:'home'});
    await go({action:'lock',batch,call,rev:x.rev,answers:[{behavior:'recap',...mine('no')}]});
    const h=await go<Home>({action:'home'}),recap=(y:Home)=>y.scores.find(s=>s.behavior==='recap')!;
    expect(recap(h).blind).toEqual(recap(before).blind);expect(recap(h).assisted.reviewed).toBe(1);
  });
});
describe('locking',()=>{
  const lock=async(o={})=>go<Opened>({action:'lock',batch:'one',call:'cd4',rev:(await open('cd4')).rev,answers:all(),...o} as Action);
  it('locks once, whole, even when two tabs press it together',async()=>{
    const got=await Promise.allSettled([lock(),lock({answers:all(mine('unsure'))})]);
    expect(got.map(x=>x.status).sort()).toEqual(['fulfilled','rejected']);
    expect(saved.reviews.filter(r=>r.call==='cd4')).toHaveLength(6);
    await expect(lock()).rejects.toThrow('already locked');
  });
  it('needs one answer for every behavior, about lines that exist',async()=>{
    for(const answers of [all().slice(1),[...all().slice(1),all()[1]],all(mine('yes',99)),all(mine('no',2)),all(mine('yes',2,2))])await expect(lock({answers})).rejects.toThrow();
    expect(saved.reviews.filter(r=>r.call==='cd4')).toHaveLength(0);
  });
  it('keeps a change of mind beside the first answer, and scores only the first',async()=>{
    const x=await open('cd1'),before=await go<Home>({action:'home'}),first=structuredClone(saved.reviews);
    const y=await go<Opened>({action:'later',batch:'one',call:'cd1',rev:x.rev,behavior:'agree',...mine('no'),why:'Other'});
    expect(y.mine!.agree).toEqual(mine('yes',5,6));expect(y.later!.agree).toMatchObject({...mine('no'),why:'Other'});
    expect(saved.reviews.slice(0,first.length)).toEqual(first);
    expect((await go<Home>({action:'home'})).scores).toEqual(before.scores);
  });
  it('refuses notes and later answers before the lock',async()=>{
    const {rev}=await open('cd4');
    await expect(go({action:'note',batch:'one',call:'cd4',behavior:'recap',note:'x'})).rejects.toThrow('Lock');
    await expect(go({action:'later',batch:'one',call:'cd4',rev,behavior:'recap',...mine('no')})).rejects.toThrow('Lock');
  });
});
describe('batches',()=>{
  it('reviews a call once, however many batches are started',async()=>{
    await go({action:'start',mode:'blind',size:5,behaviors:FOCUS});
    expect(saved.calls.map(c=>c.call).sort()).toEqual(saved.predictions.map(p=>p.call).sort());
    await expect(go({action:'start',mode:'blind',size:5,behaviors:FOCUS})).rejects.toThrow('No calls are waiting');
  });
  it('uses the newest saved answers for a call',async()=>{
    saved.predictions.push({...predicted(demoCalls[7],0),id:'newer',version:'v2',at:9e12});
    await go({action:'start',mode:'blind',size:50,behaviors:FOCUS});
    expect(saved.calls.filter(c=>c.call==='cd8')).toMatchObject([{prediction:'newer'}]);
  });
  it('never brings up a second call from someone already reviewed',async()=>{
    const more=(n:number,household:string)=>saved.predictions.push({...predicted(demoCalls[7],0),id:'x'+n,call:'x'+n,household});
    more(1,'hd1');more(2,'hd8');more(3,'hd4');   // d1 was judged, d4 is in an open batch, and d8 is still waiting
    expect((await go<Home>({action:'home'})).waiting).toBe(2);
    await go({action:'start',mode:'blind',size:50,behaviors:FOCUS});
    expect(new Set(saved.calls.map(c=>c.household)).size).toBe(saved.calls.length);expect(saved.calls).toHaveLength(8);
    expect(await memory(saved).addBatch({mode:'blind',behaviors:FOCUS},[{call:'x9',household:'hd1',prediction:'x1'}])).toBe('taken');
  });
  it('a call seen with the AI’s answer never comes back for a blind review',async()=>{
    const {batch}=await go<{batch:string}>({action:'start',mode:'assisted',size:1,behaviors:FOCUS}),{call}=saved.calls.find(c=>c.batch===batch)!;
    saved.predictions.push({...predicted(demoCalls[7],0),id:'other',call:'other',household:saved.predictions.find(p=>p.call===call)!.household});
    expect((await open(call,batch)).ai).toBeDefined();
    await expect(go({action:'drop',batch,call})).rejects.toThrow('can still be judged');
    const before=(await go<Home>({action:'home'})).waiting;
    await go({action:'drop',batch,call},async()=>({gone:'Moved'}));
    expect((await go<Home>({action:'home'})).waiting).toBe(before);expect(saved.predictions.some(p=>p.call===call||p.call==='other')).toBe(false);
  });
  it('takes out a call that can’t be judged any more, but not a judged one',async()=>{
    await expect(go({action:'drop',batch:'one',call:'cd4'})).rejects.toThrow('can still be judged');
    await go({action:'drop',batch:'one',call:'cd4'},async()=>({gone:'Moved'}));expect(saved.calls.some(c=>c.call==='cd4')).toBe(false);
    await expect(go({action:'drop',batch:'one',call:'cd1'})).rejects.toThrow('already judged');
  });
});
describe('calls that change',()=>{
  const changed=async(s:Parameters<typeof demoLoad>[0])=>({...await demoLoad(s) as Loaded,rev:'other'});
  it('stops when the words are different from what the AI read',async()=>{
    const {rev}=await open('cd4');
    await expect(go({action:'open',batch:'one',call:'cd4'},changed)).rejects.toMatchObject({status:404});
    await expect(go({action:'lock',batch:'one',call:'cd4',rev,answers:all()},changed)).rejects.toMatchObject({status:404});
    await expect(go({action:'lock',batch:'one',call:'cd4',rev:'old',answers:all()})).rejects.toThrow('changed');
  });
  it('stops when the contact is no longer eligible',async()=>{await expect(go({action:'open',batch:'one',call:'cd4'},async()=>({gone:'Moved'}))).rejects.toThrow('Moved')});
  it('leaves out answers given under an older wording',async()=>{
    for(const r of saved.reviews)if(r.behavior==='ask')r.definition='old';
    const h=await go<Home>({action:'home'});expect(h.stale).toBe(3);expect(h.scores.find(x=>x.behavior==='ask')!.blind.reviewed).toBe(0);
    expect(definitionOf('ask')).not.toBe(definitionOf('recap'));
  });
});
describe('privacy',()=>{
  it('saves no words from a call',async()=>{
    const x=await open('cd4');
    await go({action:'lock',batch:'one',call:'cd4',rev:x.rev,answers:all(mine('yes',5,6))});
    const text=JSON.stringify(saved);for(const l of x.lines)if(l.text.length>8)expect(text).not.toContain(l.text);
  });
  it('takes numbers and emails out of notes, and forgets them after a year',async()=>{
    expect(cleanNote('Call (202) 555-0114 or a.b@c.com, line 5, at 6:30')).toBe('Call [removed] or [removed] line 5, at 6:30');
    expect(cleanNote('born 04/12/1980')).toBe('born [removed]');expect(cleanNote('x'.repeat(999))).toHaveLength(300);
    await go({action:'note',batch:'one',call:'cd1',behavior:'recap',note:'202 555 0114 was wrong'});
    expect(saved.notes[0].note).toBe('[removed] was wrong');expect((await open('cd1')).notes).toEqual({recap:'[removed] was wrong'});
    at+=366*864e5;expect((await open('cd1')).notes).toEqual({});
  });
  it('forgets one call everywhere, or everything',async()=>{
    await go({action:'forget',call:'cd1'});expect(JSON.stringify(saved)).not.toContain('cd1');expect(saved.reviews).toHaveLength(12);
    await go({action:'forgetAll',confirm:'DELETE'});expect(Object.values(saved).flat()).toEqual([]);
  });
  it('accepts nothing it doesn’t know',()=>{
    for(const a of [{action:'home',agent:'b'},{action:'forgetAll'},{action:'start',mode:'blind',size:51,behaviors:['recap']},{action:'start',mode:'blind',size:1,behaviors:['duration']},{action:'lock',batch:'a',call:'b',rev:'r',answers:[],ai:{}},{action:'predictions'},null])expect(Action.safeParse(a).success).toBe(false);
  });
});
