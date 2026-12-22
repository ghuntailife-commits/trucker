import {mkdtempSync,readFileSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {expect,it,vi} from 'vitest';
import {CapReached,mostItCanCost,openLedger} from '../src/coach/showSpendCap';
import {prompt,reviewRequest} from '../src/coach/showAnalysis';
const model='claude-sonnet-5-5',file=()=>join(mkdtempSync(join(tmpdir(),'cap-')),'ledger.json');
const request=reviewRequest(model,'x'.repeat(26000)),answer=(o={})=>({model,usage:{input_tokens:6000,output_tokens:500},...o});
it('sets aside more than the longest call could cost',()=>{
  expect(mostItCanCost(request)).toBeGreaterThan(.1);expect(mostItCanCost(request)).toBeLessThan(.25);
  // Every byte a token, all written to the cache, the longest answer: still under the reserve.
  expect(mostItCanCost(request)).toBeGreaterThan((JSON.stringify(request).length*2.5+2600*10)/1e6);
  const small=reviewRequest(model,prompt(['Agent: Six?','Contact: Yes.']));
  expect(mostItCanCost(small)).toBeLessThan(mostItCanCost(request));
  for(const bad of [{...request,model:'claude-opus-5-5'},{...request,max_tokens:0},{...request,max_tokens:undefined as unknown as number}])expect(()=>mostItCanCost(bad)).toThrow();
});
it('never passes the limit, even when every charge is unknown',async()=>{
  const path=file(),send=vi.fn(async()=>{throw Error('timeout')}),limit=3;let n=0;
  for(let i=0;i<200;i++){
    const l=openLedger(path,limit);                                     // a fresh start every time, as after a crash
    try{await l.spend('c'+i,request,send)}catch(e){if(e instanceof CapReached)break;n++}
  }
  expect(send).toHaveBeenCalledTimes(n);
  expect(n*mostItCanCost(request)).toBeLessThanOrEqual(limit);
  expect(openLedger(path,limit).committed()).toBeLessThanOrEqual(limit);
});
it('counts real charges, holds the reserve while a request is out, and never sends one twice',async()=>{
  const path=file(),l=openLedger(path,mostItCanCost(request)*1.5);
  let go=(_:unknown)=>{};
  const first=l.spend('a',request,()=>new Promise<ReturnType<typeof answer>>(r=>{go=()=>r(answer())}));
  await expect(l.spend('b',request,async()=>answer())).rejects.toThrow(CapReached);
  go(0);await first;
  expect(l.confirmed()).toBeCloseTo(1.1*(6000*2+500*10)/1e6,9);
  await l.spend('b',request,async()=>answer());
  await expect(l.spend('a',request,async()=>answer())).rejects.toThrow('Already sent');
  expect(openLedger(path,3).lines).toHaveLength(2);
});
it('keeps the whole reserve when the charge can’t be read, and stops if the record is damaged',async()=>{
  const path=file(),l=openLedger(path,3);
  await l.spend('a',request,async()=>answer({usage:{}}));
  await l.spend('b',request,async()=>answer({model:'something-else'}));
  expect(l.unconfirmed()).toHaveLength(2);expect(l.committed()).toBeCloseTo(2*mostItCanCost(request),9);
  expect(readFileSync(path,'utf8')).not.toContain('xxx');
  writeFileSync(path,'[{"id":1}]');expect(()=>openLedger(path,3)).toThrow();
});
