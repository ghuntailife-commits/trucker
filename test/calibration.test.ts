import { describe,expect,it } from 'vitest';
import { PROPOSED,callsNeeded,change,clearlyWorse,readiness,signTest,tally,verdict,type Answer,type Pair,type Prediction } from '../src/calibration/score';
import { BATCH,DONE,FOCUS,HISTORY,POOL,VERSIONS,rows } from '../src/calibration/demo';
import { readFileSync } from 'node:fs';
import { GATE } from '../src/coach/showValidation';

const ai=(state:Prediction['state'],...turns:number[]):Prediction=>({state,turns}),mine=(answer:Answer,...turns:number[])=>({answer,turns});
const many=(n:number,a:Pair['mine'],b:Prediction):Pair[]=>Array.from({length:n},()=>({mine:a,ai:b}));
const Y=mine('yes',3),N=mine('no'),yes=ai('yes',3),no=ai('no'),dunno=ai('unknown');
describe('one judgment',()=>{
  it('works out what the AI got right or wrong',()=>{
    expect(verdict(Y,yes)).toBe('correct');expect(verdict(Y,ai('yes',3,4))).toBe('correct');expect(verdict(Y,ai('yes',9))).toBe('evidence');
    expect(verdict(mine('yes'),ai('yes',9))).toBe('correct');   // no lines picked, so nothing to check them against
    expect(verdict(N,yes)).toBe('false');expect(verdict(Y,no)).toBe('missed');expect(verdict(N,no)).toBe('negative');expect(verdict(Y,dunno)).toBe('unknown');
  });
  it.each(['unsure','insufficient','na'] as const)('never scores "%s"',a=>{for(const p of [yes,no,dunno])expect(verdict(mine(a),p)).toBe('excluded')});
});
describe('totals',()=>{
  const t=tally([...many(8,Y,yes),...many(2,N,yes),...many(6,N,no),...many(2,Y,no),...many(3,Y,dunno),...many(1,N,dunno),...many(4,mine('unsure'),yes),...many(1,Y,ai('yes',9))]);
  it('keeps every kind of row apart',()=>{expect(t).toMatchObject({reviewed:27,tp:9,fp:2,tn:6,fn:2,unknown:4,unknownYes:3,excluded:4,yes:14,no:9,cited:9,miscited:1})});
  it('shows what unknowns hide',()=>{
    expect(t.recall.value).toBeCloseTo(9/11);expect(t.caught.value).toBeCloseTo(9/14);expect(t.unknownRate.value).toBeCloseTo(4/23);
    expect(t.recall.lo).toBeLessThan(t.recall.value!);expect(t.recall.hi).toBeGreaterThan(t.recall.value!);
  });
  it('gives no score without examples',()=>{const e=tally([]);expect([e.precision.value,e.recall.value,e.f1,e.unknownRate.value]).toEqual([null,null,null,null])});
});
describe('readiness',()=>{
  const at=(tp:number,fn:number,fp:number,tn:number,unk=0)=>readiness(tally([...many(tp,Y,yes),...many(fn,Y,no),...many(fp,N,yes),...many(tn,N,no),...many(unk,N,dunno)]));
  it('goes one step at a time',()=>{
    expect(readiness(tally([]))).toBe('none');
    expect(at(10,0,0,10)).toBe('few');expect(at(60,0,0,5)).toBe('few');       // a perfect score on lopsided calls proves little
    expect(at(20,0,0,20)).toBe('validating');expect(at(29,1,1,40)).toBe('consider');
    expect(at(15,10,0,30)).toBe('work');expect(at(3,12,0,3)).toBe('work');    // already hopeless, however few
    expect(at(26,4,4,40)).toBe('validating');                                 // over the gate, low end still under the proposed bar
  });
  it('keeps the current gate, including 20% unknown',()=>{
    expect(GATE).toEqual({precision:.85,recall:.8,yes:20,no:20,unknown:.2,miscited:.1});
    expect(at(40,0,0,40,20)).toBe('consider');expect(at(40,0,0,40,21)).toBe('work');
    expect(PROPOSED.yes).toBeGreaterThanOrEqual(GATE.yes);
  });
  it('never approves anything itself, and a regression outranks approval',()=>{
    const best=tally([...many(500,Y,yes),...many(500,N,no)]);
    expect(readiness(best)).toBe('consider');expect(readiness(best,{approved:true})).toBe('approved');expect(readiness(best,{approved:true,regressed:true})).toBe('regressed');
  });
  it('needs the lines to be right too',()=>{expect(readiness(tally([...many(30,Y,yes),...many(5,Y,ai('yes',9)),...many(40,N,no)]))).toBe('work')});
});
describe('two versions',()=>{
  it('says what changed on the same call',()=>{
    expect(change(Y,no,yes)).toBe('improved');expect(change(N,no,yes)).toBe('regressed');expect(change(Y,yes,dunno)).toBe('unknown');
    expect(change(Y,dunno,yes)).toBe('improved');expect(change(Y,ai('yes',9),no)).toBe('same');expect(change(mine('unsure'),yes,no)).toBeNull();
  });
  it('calls a regression only when chance is an unlikely reason',()=>{
    expect(signTest(0,0)).toBe(1);expect(signTest(3,3)).toBe(1);expect(signTest(0,5)).toBeCloseTo(.0625);expect(signTest(0,6)).toBeCloseTo(.03125);
    expect(clearlyWorse(0,5)).toBe(false);expect(clearlyWorse(0,6)).toBe(true);expect(clearlyWorse(6,0)).toBe(false);
  });
});
it('knows how many calls a rare behavior takes',()=>{expect(callsNeeded(.5)).toBe(60);expect(callsNeeded(.1)).toBe(300);expect(callsNeeded(.95)).toBe(600);expect(callsNeeded(0)).toBe(Infinity)});

describe('the prototype',()=>{
  const all=[...BATCH,...HISTORY.map(h=>h.call),...POOL];
  it('cites only lines that exist, and gives every version an answer for every behavior',()=>{
    expect(new Set(all.map(c=>c.id)).size).toBe(all.length);
    for(const c of all)for(const v of VERSIONS)for(const k of FOCUS){const p=c.ai[v.id][k]!;expect(['yes','no','unknown']).toContain(p.state);expect(p.state==='yes').toBe(p.turns.length>0);for(const t of p.turns)expect(c.lines[t-1]).toBeTruthy()}
    for(const [id,d] of Object.entries(DONE))for(const k of FOCUS)for(const t of d[k]!.turns)expect(BATCH.find(c=>c.id===id)!.lines[t-1]).toBeTruthy();
  });
  it('would save no words from a call',()=>{const saved=JSON.stringify(rows(HISTORY));for(const h of HISTORY.slice(0,20))for(const l of h.call.lines)expect(saved).not.toContain(l.text)});
  it('is reachable only in the demo, on George’s own screen, and never calls out',()=>{
    const page=readFileSync('app/page.tsx','utf8');
    expect(page).toContain("(!LIVE && t.role === 'admin' && agent === selfId ? ['calibrate' as const] : [])");expect(page).toContain("{!LIVE && page === 'calibrate' && <CalibrationPage />}");
    for(const f of ['app/ui/calibration.tsx','src/calibration/demo.ts','src/calibration/score.ts'])expect(readFileSync(f,'utf8')).not.toMatch(/\bfetch\(|supabase|anthropic|\/api\//i);
  });
});
