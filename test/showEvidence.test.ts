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

// Everything below was added after Codex's 7b42401 review. Offer: Tuesday at six, unless a line says otherwise.
it.each(['Tuesday is good, but I need seven.','Tuesday is good but I need seven','Tuesday works, but could we do seven?','Yeah, Tuesday, but make it seven.','Okay, but more like seven.','Sure, seven would be better though.','Yes, can we do a little later?','Yeah, an hour later would be great.','Tuesday’s fine, just later in the evening is better.',
 'Sure, but can we push it to Thursday?','That’s good, but I’d rather do seven thirty.','Okay, next week though.','Yeah, a different day would be good.','Yes, but not until seven.','Perfect, but can you make it eight?','Yeah, could you do earlier?','Okay, let’s say seven.','Sure, let’s move it to Friday.','Good, but I want to do five instead.','Great, but the weekend is better.'])
 ('hears a counteroffer in "%s", not a yes to six',s=>expect(holds('agree',[1,2],[Q,C(s)])).toBe(false));
it.each(['Count me in.','You got it.','You bet.','I’m down.','I’m in.','Let’s do it.','Sounds like a plan.','Book it.','Put me down for it.','Yes sir.','Yessir.','Yes ma’am.','Ten four.','10-4.','Roger that.','Copy that.','That’ll do.','That’ll be fine.','For sure.','Alrighty.','It’s a date.','Go ahead and put me down.','Okie dokie.','Certainly.','A hundred percent.','Yeah man, that’ll work.','Bet.','Let’s do six.','Sure, whatever works for you.','Okay, see you later.','Yep, talk to you later.','Yeah, six is better than seven.','Sure, I need to eat first but six is good.','Okay, I have two kids but that works.'])
 ('takes a casual "%s" as agreeing to a clear offer',s=>expect(holds('agree',[1,2],[Q,C(s)])).toBe(true));
it('needs a clear offer behind a casual yes, and does not turn it into a promise or a read-back',()=>{
 for(const s of ['Count me in.','You got it.','You bet.']){
  expect(holds('agree',[1,2],[A('We help members with their benefits.'),C(s)]),s).toBe(false);
  expect(holds('agree',[1,2],[A('Would six or seven work?'),C(s)]),s).toBe(false);
  expect(holds('repeat',[1,2],[Q,C(s)]),s).toBe(false);
  expect(holds('promise',[2],[Q,C(s)]),s).toBe(false);
 }
 expect(holds('agree',[1,2],[Q,C('You got it wrong, I said Monday.')])).toBe(false);
});
it.each(['Yeah, as long as my wife is home.','Sure, provided I’m off.','Okay, assuming I’m not on the road.','Yes, once I check my schedule.','Yeah, if I’m home.','I suppose.','I guess so.','Uh, I don’t know, maybe.','Most likely, yeah.','Okay, but no promises.','Yeah, we’ll play it by ear.','Yeah, I gotta check with my dispatcher.','Yeah, hopefully.','Sure, tentatively.'])
 ('holds back on "%s", and lets it count as tentative',s=>{
  expect(holds('agree',[1,2],[Q,C(s)])).toBe(false);expect(holds('promise',[2],[Q,C(s)])).toBe(false);expect(holds('hesitant',[2],[Q,C(s)])).toBe(true);
 });
it.each(['Yeah, right.','Oh sure, right.','Fine, whatever.','Whatever.','Oh great, another insurance call.','Sure, like I have a choice.','Okay, if you say so.'])('does not read a sour "%s" as a yes',s=>expect(holds('agree',[1,2],[Q,C(s)])).toBe(false));
it.each(['Yeah, my son has a game Tuesday.','Okay, but I pick up my kids at six.','Tuesday I have my grandkids.','Yeah, we have church then.','Sure, but I’m on nights that week.','I’m usually asleep then.'])('takes "%s" as an obligation, not a yes',s=>expect(holds('agree',[1,2],[Q,C(s)])).toBe(false));
it('keeps up when an appointment is moved',()=>{
 const moved=[Q,C('Yes.'),A('Great, Tuesday at six.'),C('Actually, can we do Thursday?'),A('Sure, Thursday at six?'),C('That works.'),A('All right, Thursday at six.'),C('Thursday at six.')];
 expect(holds('agree',[1,2],moved)).toBe(true);
 expect(holds('agree',[5,6],moved)).toBe(true);
 expect(holds('agree',[1,6],moved)).toBe(false);        // the later yes was to Thursday
 expect(holds('agree',[1,4],moved)).toBe(false);
 expect(holds('confirm',[6,7],moved)).toBe(true);
 expect(holds('repeat',[7,8],moved)).toBe(true);
 expect(holds('repeat',[3,8],moved)).toBe(false);
});
it('tells the agent repeating the time from the client repeating it',()=>{
 const call=[Q,C('Yes.'),A('Tuesday at six it is.'),C('Tuesday at six.')];
 expect(holds('confirm',[2,3],call)).toBe(true);expect(holds('confirm',[2,4],call)).toBe(false);
 expect(holds('repeat',[3,4],call)).toBe(true);expect(holds('repeat',[1,3],call)).toBe(false);
 expect(holds('promise',[4],call)).toBe(false);
});
// Ways people really talk on these calls. The first list must count, the second must not.
it.each(['Yeah, that should be fine.','That’d be good.','Uh, yeah, six o’clock is fine.','Yeah that’s fine with me.','I’ll be home, so yeah.','Mhm.','Yeah, go ahead.','Tuesday’s perfect.','Works for me.','Sure thing.','Okay, sounds good to me.','Yeah, we can do that.','That’s cool.','Yeah, I get off at four so that works.','Yeah, I’m home all day Tuesday.','Six is good. My wife will be here too.','Okay, that’ll work, I work till five.','Yeah, Tuesday at six, that’s fine, I’ll be home from work.','I can make that work.','Sure, why not.','Yeah, no, that’s good.','All right, I’ll do that.','I don’t see why not.','That’ll be perfect, thank you.','Yeah, let’s go ahead and do that.','Yeah that’s my day off so yeah.','Okay, I’ll make sure I’m home.','Fine by me.','Six on the dot.','Yeah, I need to be in bed by nine but six is good.','Okay. Can you text me the link later?','Yes. Is it on Zoom?','Yeah, that’s after work, so that’s fine.','I’m free.','Yeah buddy.','Let me see. Yeah, that works.','It should be okay.','Yeah, I’m good Tuesday.','No, yeah, Tuesday works.'])('takes everyday "%s" as agreeing',s=>expect(holds('agree',[1,2],[Q,C(s)])).toBe(true));
it.each(['Tuesday I get home around seven.','I’m usually not home until seven.','Yeah, except I don’t get off till seven.','Okay, but can we do Thursday?','Well, seven would be easier.','I got a doctor’s appointment.','Six might be cutting it close.','I’ll be on the road.','Yeah, Tuesday’s my bowling night.','Oh, that’s when I sleep.','Could you just mail it?','I’m not interested.','Yeah, I already have insurance.','Yeah, who is this again?','I’d have to see.','Eh.','What day?','Six in the morning?','My wife handles all that.','Yeah, I’m at the terminal till eight.','Okay, well I start at five.','Good, except the kids have soccer.','Fine, but make it quick, I got ten minutes now.','Yeah, how much does it cost?','I’m tied up Tuesday, but okay, what about Wednesday?','Yeah, I hear you.','Okay, I’m listening.','Yeah, I remember that.','Yeah, I got your letter.',"Yeah, I think that’s good."])('does not take everyday "%s" as agreeing',s=>expect(holds('agree',[1,2],[Q,C(s)])).toBe(false));
