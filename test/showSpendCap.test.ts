import {mkdtempSync,readFileSync,unlinkSync,writeFileSync} from 'node:fs';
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

// Added after Codex's f6e8a69 review (26-C): two runs sharing one record.
it('holds one limit across two runs that opened the record at the same time',async()=>{
  const path=file(),a=openLedger(path,3),b=openLedger(path,3),send=vi.fn(async()=>answer({usage:{input_tokens:20000,output_tokens:2600}}));
  let stopped=0;
  for(let i=0;i<120;i++)for(const [l,n] of [[a,'a'],[b,'b']] as const)
    await l.spend(n+i,request,send).catch(e=>{expect(e).toBeInstanceOf(CapReached);stopped++});
  expect(stopped).toBeGreaterThan(0);
  expect(a.lines).toHaveLength(send.mock.calls.length);
  expect(send.mock.calls.length*1.1*(20000*2+2600*10)/1e6).toBeLessThanOrEqual(3);
  expect(a.committed()).toBe(b.committed());expect(openLedger(path,3).committed()).toBeLessThanOrEqual(3);
  const paid=a.lines[0].id;
  await expect(b.spend(paid,request,send)).rejects.toThrow('Already sent');
});
it('holds one limit across two separate processes',async()=>{
  const path=file(),n=mostItCanCost(request),limit=n*7.5,mod=join(__dirname,'../src/coach/privateFile.ts');
  // Each process tries 20 reservations of the same size through the shared file helper.
  const code=`const {changeFile}=await import(${JSON.stringify(mod)});let sent=0;
    for(let i=0;i<20;i++)changeFile(${JSON.stringify(path)},ls=>{if(ls.reduce((t,l)=>t+l.reserved,0)+${n}<=${limit}){ls.push({id:process.pid+'-'+i,reserved:${n}});sent++}});console.log(sent)`;
  const {execFile}=await import('node:child_process');
  const run=()=>new Promise<number>((ok,no)=>execFile(process.execPath,['--experimental-strip-types','--no-warnings','--input-type=module','-e',code],(e,o)=>e?no(e):ok(+o)));
  const sent=await Promise.all([run(),run(),run()]);
  expect(sent.reduce((a,b)=>a+b)).toBe(7);expect(openLedger(path,limit).lines).toHaveLength(7);
},20000);
it('sends nothing while another run holds the record, and keeps the reserve when a cost can’t be saved',async()=>{
  const path=file(),l=openLedger(path,3),send=vi.fn(async()=>answer());
  writeFileSync(path+'.lock','');
  const now=vi.spyOn(Date,'now');let t=1e12;now.mockImplementation(()=>t+=3000);
  await expect(l.spend('a',request,send)).rejects.toThrow('Another run');
  expect(send).not.toHaveBeenCalled();unlinkSync(path+'.lock');
  const quiet=vi.spyOn(console,'error').mockImplementation(()=>{});
  await expect(l.spend('b',request,async()=>{writeFileSync(path+'.lock','');return answer()})).resolves.toBeTruthy();
  unlinkSync(path+'.lock');now.mockRestore();quiet.mockRestore();
  expect(l.committed()).toBeCloseTo(mostItCanCost(request),9);
});
it('never prints a transcript, even with the provider’s debug logging on',async()=>{
  vi.stubEnv('ANTHROPIC_LOG','debug');vi.stubEnv('ANTHROPIC_API_KEY','placeholder');
  const said:string[]=[],spies=(['log','info','debug','warn','error'] as const).map(k=>vi.spyOn(console,k).mockImplementation((...a)=>{said.push(JSON.stringify(a))}));
  vi.stubGlobal('fetch',vi.fn(async()=>new Response(JSON.stringify({type:'error',error:{type:'invalid_request_error',message:'x'}}),{status:400,headers:{'content-type':'application/json'}})));
  const {aiClient}=await import('../src/ai/spend');
  await expect(aiClient('Coaching','a').messages.create(reviewRequest(model,'PRIVATE WORDS') as never,{maxRetries:0})).rejects.toThrow();
  expect(fetch).toHaveBeenCalledTimes(1);
  for(const x of spies)x.mockRestore();vi.unstubAllGlobals();vi.unstubAllEnvs();
  expect(said.join()).not.toContain('PRIVATE WORDS');
});
