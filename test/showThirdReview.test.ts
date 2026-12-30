// Codex's third review of the AI call check: numbers that must stay out, and a yes or a recap that didn't hold.
import {describe,expect,it} from 'vitest';
import {validateObservation} from '../src/coach/showAnalysis';
import {phonesIn} from '../src/contacts/phones';
import {numberScope,traceNumbers} from '../src/reports/showPatterns';
import type {Contact,LogEvent} from '../src/rules/types';

const N='2025550114',contact=(o:object)=>({id:'x',list:'POS',...o}) as unknown as Contact;
const offer='Agent: Could we do Friday at six pm?';
const kept=(key:string,turns:number[],lines:string[])=>{const r=validateObservation({usable:true,findings:[{key,turns}]},lines);return 'reading' in r&&r.reading.findings.length>0};

describe('numbers that keep a client out',()=>{
  it.each(['202     555     0114 ext 53','202\n\n555 \t 0114','(202)   555 - 0114','202\u00a0\u00a0\u00a0\u00a0\u00a0555\u00a00114','202-----555-----0114','202\u200b555\u200b0114','+1   (202)     555     0114     x     53','202 555 0114 extension 1234'])('reads %j',s=>expect(phonesIn(s)).toContain(N));
  it.each([N+'123','1'+N+'53','+1'+N+'7'])('a phone field with an extension typed straight on, %s, stays out',s=>{
    expect(traceNumbers(contact({phone:s}))).toContain(N);
    expect(numberScope([{kind:'Call',at:1,list:'POS',contactId:'b',phone:s} as unknown as LogEvent],[contact({id:'t',list:'Texas',phone:N})]).unique(N)).toBe(false);
  });
  it('and never helps a Truckers contact qualify',()=>{
    const scope=numberScope([],[contact({id:'t',list:'Texas',phone:N+'123'})]);
    expect(scope.unique(N)).toBe(false);expect(scope.holds('t',N)).toBe(false);
  });
  it('a long number in a note is not split into a phone',()=>expect(traceNumbers(contact({notes:'Reference '+N+'123'}))).not.toContain(N));
  it('dates and policy numbers are not phones',()=>{
    for(const o of [{createdAt:+N},{updated_at:+N},{at:+N},{lastCallAt:N},{policyNumber:N},{notes:'Policy number 202-555-0114'},{notes:'Policy number 202     555     0114'},{notes:'policy 2025550114'}])expect(traceNumbers(contact(o)),JSON.stringify(o)).not.toContain(N);
  });
  it('a real number under a new or odd field still counts',()=>{
    for(const o of [{cell:+N},{chat:N},{format:N},{lastCallAt:'202-555-0114'},{update:'call 202 555 0114'}])expect(traceNumbers(contact(o)),JSON.stringify(o)).toContain(N);
  });
});

describe('a yes that comes with a conflict',()=>{
  it.each(['Yes, but that is when I start work.','Yeah, that is when my shift starts.','Yeah, that’s when church lets in.','Okay, that’s my bowling night.','Sure, that’s right when we eat dinner.','Yes, that’s during my shift.','Yeah, I have a conflict.','Okay, that conflicts with my son’s game.','Yes, that’s when I pick up my son.'])('%s',s=>expect(kept('agree',[1,2],[offer,'Contact: '+s])).toBe(false));
  it.each(['Yes, that’s when I’m free.','Yeah, that’s when I get off work, perfect.','Yes, that is when I am usually home.','Yeah, that’s perfect.','Yes, that’s my day off.','Okay, that’s my best time.','Sure, I don’t have a conflict.','Yes, no conflicts.','Yes, that’s when we’ll talk.','Yeah, that’s when I wanted.'])('still a yes: %s',s=>expect(kept('agree',[1,2],[offer,'Contact: '+s])).toBe(true));
  it('nor does saying the time back count when it is taken',()=>expect(kept('repeat',[1,2],[offer,'Contact: Friday at six pm, that’s when my shift starts.'])).toBe(false));
});

describe('a recap that was taken back',()=>{
  const lines=(...after:string[])=>[offer,'Contact: Yes.','Agent: See you Friday at six pm.',...after];
  it.each([['Contact: Actually cancel that appointment.'],['Contact: Actually, scratch that. I have a conflict.'],['Contact: Scratch that.'],['Contact: Please cancel my Friday appointment.'],['Contact: Oh wait, something came up.'],['Contact: No.'],
    ['Contact: Great.','Agent: Thanks.','Contact: You know what, scratch that.'],['Contact: Great.','Contact: Hold on, I have a conflict.'],['Contact: Great.','Agent: Thanks.','Contact: Go ahead and cancel that call.'],['Contact: Actually, scratch that, make it seven.']])('%j',(...after)=>expect(kept('recap',[3],lines(...after))).toBe(false));
  it.each([['Contact: Great.'],['Contact: Sounds good. I already cancelled my old policy.'],['Contact: Okay. If something comes up I’ll call you.'],['Contact: My address is 12 Oak, scratch that, 14 Oak.'],['Contact: Great, no conflicts.'],['Contact: That’s when I’m home, perfect.']])('still stands: %j',(...after)=>expect(kept('recap',[3],lines(...after))).toBe(true));
  it('"No" to a question leaves it standing',()=>expect(kept('recap',[3],[offer,'Contact: Yes.','Agent: See you Friday at six pm. Any questions?','Contact: No.'])).toBe(true));
  it('a new time after a cancellation can be recapped',()=>{
    const l=lines('Contact: I have a conflict, can we do Saturday at eight pm?','Agent: Saturday at eight pm it is.','Contact: Great.');
    expect(kept('recap',[3],l)).toBe(false);expect(kept('recap',[5],l)).toBe(true);
  });
});
