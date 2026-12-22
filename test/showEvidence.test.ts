// Wrong answers a model could give, checked against what was actually said. Refused evidence is unknown, never a "no".
import {expect,it} from 'vitest';
import {validateObservation} from '../src/coach/showAnalysis';
import {accepts,commits,refuses} from '../src/coach/reply';
import {saidTimes,sameSlot} from '../src/coach/spokenTime';
import type {Cue} from '../src/reports/showInsights';
const A=(s:string)=>'Agent: '+s,C=(s:string)=>'Contact: '+s;
const holds=(key:Cue,turns:number[],lines:string[])=>{
 const r=validateObservation({usable:true,findings:[{key,turns}]},lines);
 if(!('reading' in r))throw Error('skipped');
 expect(r.reading.unknown??[]).toEqual(r.reading.findings.length?[]:[key]);
 return r.reading.findings.length===1;
};
const Q=A('Does Tuesday at six work?');
it.each(['No, I work then.','No, I work then','Nope.','I can’t do Tuesday.','I cant make that','That doesn’t work.','I have to work.','I’m working Tuesday at six.','Yeah, no, I have a shift.','How about seven instead?','Yeah, how about Wednesday at six?',
 'Okay, what is this about?','I think so.','Maybe.','Let me check with my wife.','That’s my day off.','My daughter has practice Tuesday.','Can we do another day?','Well, no.'])('does not take "%s" as agreeing',s=>expect(holds('agree',[1,2],[Q,C(s)])).toBe(false));
it.each(['Yes.','Yeah, that works.','Tuesday at six.','Okay.','Tuesday at six is good.','No problem.','No, that’s fine.','No, I’m off that day.','Sure, I can’t wait.','Six works.','I don’t work then, so yes.','Tuesday at 6 PM, okay.','I work till five, so six is good.'])('takes "%s" as agreeing',s=>expect(holds('agree',[1,2],[Q,C(s)])).toBe(true));
it('looks at what happened between the offer and the yes',()=>{
 expect(holds('agree',[1,4],[Q,C('No, I work then.'),A('Can I still text you?'),C('Okay.')])).toBe(false);
 expect(holds('agree',[1,4],[Q,C('Hmm.'),A('Or Wednesday at seven?'),C('Okay.')])).toBe(false);
 expect(holds('agree',[3,4],[Q,C('Hmm.'),A('Or Wednesday at seven?'),C('Okay.')])).toBe(true);
 expect(holds('agree',[1,2],[A('Would six or seven work?'),C('Yeah.')])).toBe(false);
});
it.each(['I cannot make it.','I can’t make it','I will not be there.','I won’t be there','I’ll try to be there.','I should be there.','I’ll be there unless I get called in.','Yes, I’ll reply.','I’ll be at work.','Will I be there?','Okay.','I think I’ll be there.','I’m not going to be there.'])('does not take "%s" as a commitment',s=>expect(holds('promise',[2],[A('Can I count on you?'),C(s)])).toBe(false));
it.each(['I’ll be there.','You can count on me.','Yes, I will.','We’ll both be there Thursday.','I won’t miss it.','Definitely.','No problem, I’ll be there.','Nothing will stop me.'])('takes "%s" as a commitment',s=>expect(holds('promise',[2],[A('Can I count on you?'),C(s)])).toBe(true));
it.each([
 ['Tuesday at six AM.','Tuesday at six PM.',false],['Tuesday at six in the morning.','Tuesday at six in the evening.',false],['Tuesday at 6 a.m.','Tuesday evening at six.',false],
 ['Tuesday at six PM.','Tuesday at six.',true],['Tuesday at six in the evening.','Tuesday at 6 PM.',true],['tomorrow at noon.','tomorrow at 12 PM.',true],['tomorrow at noon.','tomorrow at midnight.',false],
 ['Thursday at six twenty.','Thursday at six.',false],['Thursday at six.','Thursday at six twenty.',false],['Thursday at six twenty.','Thursday at 6:20.',true],['Thursday at 6:45.','Thursday at quarter to seven.',true],
 ['Thursday at six oh five.','Thursday at 6:05.',true],['Thursday at six forty five.','Thursday at 6:45 PM.',true],['Thursday at twenty past six.','Thursday at 6:20.',true],['Thursday at six thirty five.','Thursday at six thirty.',false],
 ['Thursday at six.','Thursday after six.',false],['Thursday at six.','Thursday six-ish.',false],['Thursday at six.','Friday at six.',false],['Thursday at six.','I can’t do Thursday at six.',false],['Thursday at six.','I work Thursday at six.',false]
])('"%s" said back as "%s": %s',(slot,back,ok)=>{
 expect(holds('repeat',[1,2],[A('You’re booked for '+slot),C(back)])).toBe(ok);
 if(!/can’t|I work/.test(back))expect(holds('confirm',[2,3],[A('How about '+slot),C('Okay.'),A('Great, '+back)])).toBe(ok);
});
it('checks a read-back against the latest slot and the day said earlier, not just the turns cited',()=>{
 expect(holds('repeat',[1,4],[A('Tuesday at six.'),C('Hmm.'),A('Sorry, Wednesday at six.'),C('Tuesday at six.')])).toBe(false);
 expect(holds('repeat',[3,4],[A('Is Tuesday good?'),C('Yes.'),A('At six.'),C('Wednesday at six.')])).toBe(false);
 expect(holds('repeat',[3,4],[A('Is Tuesday good?'),C('Yes.'),A('At six.'),C('Tuesday at six.')])).toBe(true);
});
it('needs a real pick from what was offered',()=>{
 const two=A('Would six or seven be better?');
 for(const [s,ok] of [['Seven.',true],['The second one.',true],['Seven works.',true],['Either is fine.',false],['Six or seven.',false],['Neither, I can’t.',false],['Eight.',false],['Okay.',false]] as const)expect(holds('choice',[1,2],[two,C(s)]),s).toBe(ok);
 expect(holds('choice',[1,2],[Q,C('Six works.')])).toBe(false);
 expect(holds('choice',[1,2],[A('Morning or evening?'),C('Evening.')])).toBe(true);
});
it('keeps reserving, joining, texting and tentative replies apart from their opposites',()=>{
 expect(holds('hold',[2],[Q,C('I put it on my calendar.')])).toBe(true);
 for(const s of ['I didn’t write it down.','I don’t have a calendar.','Okay, I will.'])expect(holds('hold',[2],[Q,C(s)]),s).toBe(false);
 expect(holds('link',[1,2],[A('Do you see the link?'),C('No, it won’t open.')])).toBe(false);
 expect(holds('text',[1,2],[A('Will you reply yes to my text?'),C('No, don’t text me.')])).toBe(false);
 expect(holds('text',[1,2],[A('Will you reply yes to my text?'),C('Yes.')])).toBe(true);
 expect(holds('solved',[1,2],[A('Would Friday get around that?'),C('No, I work Friday.')])).toBe(false);
 expect(holds('hesitant',[2],[Q,C('I think so.')])).toBe(true);
 expect(holds('hesitant',[2],[Q,C('I can’t make it.')])).toBe(false);
 expect(holds('hesitant',[2],[Q,C('I’ll be there.')])).toBe(false);
});
it('never calls the same words both a yes and a no',()=>{
 for(const s of ['No, I work then','I cannot make it','No problem','Yes','I’ll be there','I can’t do six but seven works'])expect(refuses(s)&&(accepts(s)||commits(s)),s).toBe(false);
});
it('does not read lengths, heights and ranges as clock times',()=>{
 for(const s of ['It takes five ten minutes.','I have six twenty dollar bills.','I’m on for six hours.'])expect(saidTimes(s).times,s).toEqual([]);
 expect(sameSlot(saidTimes('I get off at six Tuesday'),saidTimes('Tuesday at six'))).toBe(false);
});

it.each(['Yeah, but I cannot do six.', 'Sure, if I get off in time.', 'Yes, I can do seven instead.', 'Yes, but only on Friday.', 'Sure, but I might be driving.'])('withholds agreement for "%s"',s=>{
 expect(holds('agree',[1,2],[Q,C(s)])).toBe(false);
});
it.each(['Six works for me.', 'I can do that.', 'That works for me, put me down.', "I'm good with that."])('recognizes agreement in "%s"',s=>{
 expect(holds('agree',[1,2],[Q,C(s)])).toBe(true);
});
it.each(["I'll be there if I can.", "I'll be there, unless I'm still driving."])('withholds a conditional promise for "%s"',s=>{
 expect(holds('promise',[2],[Q,C(s)])).toBe(false);
});
it.each(["I'll be there for sure.", "I promise I'll be there.", 'You can count on me.'])('recognizes the promise in "%s"',s=>{
 expect(holds('promise',[2],[Q,C(s)])).toBe(true);
});
it.each(['Six is fine, just not Tuesday.', "Yeah, I'm stuck at work then."])('rejects the offered slot for "%s"',s=>{
 expect(holds('agree',[1,2],[Q,C(s)])).toBe(false);
});
it('rejects a promise that excludes the offered time',()=>{
 expect(holds('promise',[2],[Q,C('I will be there, just not at six.')])).toBe(false);
});

it.each(['Six is fine, but not Tuesday.','Any day but Tuesday.','Yeah, anything except Tuesday.','Tuesday is fine, just not at six.','Okay, not then though.','Sure, not Tuesday at six though.','Yeah, I’ll be stuck at work.','Yeah, my daughter has ballet then.','Yeah, I pick up the kids then.','Yeah, my wife works then.',
 'Okay, I’m usually driving then.','Yeah, Tuesday’s bad.','Yeah, Tuesday is tough for me.','Six is okay but seven is better.','Yeah, but...','Of course not.','Sure, only if my wife can.','Yeah, I never know my schedule.','Okay, I don’t know.','Yeah, I get off at six.'])('does not take "%s" as agreeing to Tuesday at six',s=>expect(holds('agree',[1,2],[Q,C(s)])).toBe(false));
it.each(['Not Monday, but Tuesday works.','Yeah, just not Wednesday.','Tuesday’s good, I’m not working then.','I’m stuck at work right now, but yes, Tuesday works.','I’m driving right now but that works.','Yeah, I’m off then.','Okay, I’ll see you then.','Okay then.','Yes, I can talk then.','Yeah, my wife will be home then.','I’m at work until five, so six is fine.','Sure, not a problem.','Yes, I’ll put it down for Tuesday.','Six is better for me, yeah.','Not bad, that works.','Yeah, I’m done working by then, that’s good.'])('still takes "%s" as agreeing to Tuesday at six',s=>expect(holds('agree',[1,2],[Q,C(s)])).toBe(true));
it.each(['I’ll be there, but not Tuesday.','I will be there, any day but Tuesday.','I’ll be there at seven.','I’ll be there Wednesday.','I’m definitely not coming.','Absolutely not.','I’ll be there, just not then.','I never said I’ll be there.','I’d love to be there for sure, but'])('does not take "%s" as a commitment to Tuesday at six',s=>expect(holds('promise',[2],[Q,C(s)])).toBe(false));
it.each(['I’ll be there Tuesday.','I’ll be there at six.','I’ll be there, not Monday, Tuesday.','I’ll be there. I get off at five.','I’m not working then, I’ll be there.','I never miss, I’ll be there.','I’ll be there. If something comes up I’ll text you.'])('still takes "%s" as a commitment to Tuesday at six',s=>expect(holds('promise',[2],[Q,C(s)])).toBe(true));
it('leaves out a day that was ruled out when reading a pick or a read-back',()=>{
 expect(holds('choice',[1,2],[A('Wednesday or Thursday?'),C('Thursday, not Wednesday.')])).toBe(true);
 expect(holds('repeat',[1,2],[A('You’re booked for Tuesday at six.'),C('Tuesday at six, not Wednesday.')])).toBe(true);
 expect(holds('repeat',[1,2],[A('You’re booked for Tuesday at six.'),C('Not Tuesday at six.')])).toBe(false);
});
