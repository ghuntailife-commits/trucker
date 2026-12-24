// More answers a model could give, added after Codex's f6e8a69 review (26-D): counteroffers, work hours, questions,
// accepted slots and closing recaps. Refused evidence is unknown, never a "no". Every line is made up.
import {expect,it} from 'vitest';
import {validateObservation} from '../src/coach/showAnalysis';
import type {Cue} from '../src/reports/showInsights';
const A=(s:string)=>'Agent: '+s,C=(s:string)=>'Contact: '+s,Q=A('Does Tuesday at six work?');
const holds=(key:Cue,turns:number[],lines:string[])=>{const r=validateObservation({usable:true,findings:[{key,turns}]},lines);return 'reading' in r&&r.reading.findings.length===1};
let wrong:string[]=[];
const T=(want:boolean,key:Cue,turns:number[],lines:string[])=>{if(holds(key,turns,lines)!==want)wrong.push(`${key} should ${want?'':'not '}hold: ${lines.join(' / ')}`)};
it('tells an accepted slot from a counteroffer, work hours or a question',()=>{
 wrong=[];
 for(const s of ['Tuesday works, but seven is when I’m free.','Yeah, Tuesday, only at seven.','Good, but it has to be seven.','Sure, seven-thirty though.','Yes, if we make it seven.','Okay, how’s seven?','Tuesday sounds good. Seven?','Yeah, Tuesday. What about seven?','Fine, but closer to eight.','Okay, Tuesday, seven.','That’s good but after seven.','Yeah, anytime after seven.','Sure, any time past seven thirty.','Yes, between seven and eight.','Yeah, seven or later.','Six is too early, seven is good.','Okay, but Wednesday’s easier.','Perfect. Actually make it Wednesday.','Yes. Actually, no.','Sure, unless Wednesday is open.','Alright, but at lunch instead.','Yeah, but only in the morning.','Okay, mornings are better.','Yes, evenings work except Tuesday.','Yeah, I could do seven.','Okay, I’m free at seven.','Good, I’m open from seven on.','Tuesday’s good, I’m available at eight.','Yeah, call me at seven.','Okay, call me at seven Tuesday.'])T(false,'agree',[1,2],[Q,C(s)]);
 for(const s of ['Yeah, I work until seven Tuesday.','Okay, I work five to nine.','Yeah, I work from four to midnight.','Sure, I’m on from five till ten.','Yeah, my shift is five to eleven.','Okay, my shift ends at seven.','Yeah, my shift starts at five.','Sure, I clock out at seven.','Yeah, I finish at seven.','Okay, I’m done at seven.','Yeah, I don’t get home till eight.','Yeah, I get out at seven.','Good, I leave at five for my run.','Yeah, I’m working nights.','Okay, I work second shift.','Yeah, I work Tuesdays.','Yeah, I’m on the clock then.','Okay, I’ve got to work Tuesday.'])T(false,'agree',[1,2],[Q,C(s)]);
 for(const s of ['Okay, and what is this for?','Yes, but what’s it about?','Right, so who are you with?','Good question, is this free?','Okay, is that Eastern?','Yeah? How long does it take?','Okay, so is it in person?','Yes? Hello?','Tuesday at six?','Six?','Okay, Tuesday at six what?'])T(false,'agree',[1,2],[Q,C(s)]);
 for(const s of ['Yeah, I work until five, so six works.','Okay, my shift ends at four.','Yes, I’m off at three that day, so yeah.','Sure, I get done at five. Six is good.','Yeah, I clock out at five, that works.','Yes, that’s perfect. What do I need?','Yeah, that works. How long is it?','Okay, that’s good. Is it on Zoom?','Yes, six works better than seven.','Tuesday at six, yes sir.','Yeah, Tuesday’s fine, my wife’s off at five too.','Yeah, six is fine, I start at eight.','Yep, that works, call me at six.','Sure, any time after five is good.','Yeah, I’m free from five on.','Yeah, anytime Tuesday works.'])T(true,'agree',[1,2],[Q,C(s)]);
 const R=(a:string)=>[Q,C('Yes, that works.'),A(a),C('Okay, bye.')];
 for(const s of ['All right, Tuesday at six, and I’ll text you the link.','So I’ll see you Tuesday at six, okay?','Tuesday at six it is. Just click the link in my text.','At six, open the link I send you.'])T(true,'recap',[3],R(s));
 for(const s of ['Would Tuesday at seven be better?','How about Wednesday at six?','I have a six or a seven.','My last call was at five.','Great, Wednesday at six, I’ll text you.'])T(false,'recap',[3],R(s));
 T(false,'recap',[1],R('Great.'));T(false,'recap',[1],[A('I have Tuesday at six open and I will text you the link.'),C('What is this about?'),A('Your benefits.')]);
 T(false,'recap',[1],[A('I have you down for Tuesday at six.'),C('No, I work then.'),A('Okay, bye.')]);
 T(false,'recap',[3],[Q,C('Yes.'),A('Great, Tuesday at six, check the text.'),C('Actually, can we do seven?'),A('Sure, Tuesday at seven.'),C('Good.')]);
 T(false,'recap',[3],[Q,C('No, I work then.'),A('Okay, Tuesday at six, I will text you.')]);
 T(true,'recap',[3],[A('What day is good?'),C('Tuesday at six.'),A('Perfect, Tuesday at six, look for my text.')]);
 for(const s of ['So does Tuesday at six still work?','Did you say Tuesday at six?','Tuesday at six or Wednesday at six?','I have a meeting Tuesday at six, let me look.'])T(false,'confirm',[2,3],R(s));
 for(const s of ['Tuesday at six it is.','Okay, Tuesday at six then?','So we’re set for Tuesday at six, all right?','Great, six o’clock Tuesday.'])T(true,'confirm',[2,3],R(s));
 T(false,'confirm',[2,3],[Q,C('What is this about?'),A('Tuesday at six we go over your benefits.')]);T(false,'confirm',[2,3],[Q,C('Hmm.'),A('Tuesday at six.')]);T(false,'confirm',[2,3],[Q,C('I work till seven.'),A('Tuesday at six.')]);T(false,'confirm',[2,3],[Q,C('Tuesday is good, but I need seven.'),A('Tuesday at seven.')].slice(0,2).concat(A('Tuesday at six it is.')));
 T(true,'confirm',[2,3],[Q,C('Can we do seven?'),A('Sure, Tuesday at seven.')]);T(true,'confirm',[2,3],[A('Six or seven?'),C('Seven.'),A('Seven it is, seven o’clock.')]);
 for(const s of ['Tuesday at six?','Did you say Tuesday at six?','Tuesday at six, is that Eastern?','Wait, Tuesday at six or Wednesday?','Is Tuesday at six the only time?'])T(false,'repeat',[1,2],[A('You’re booked for Tuesday at six.'),C(s)]);
 for(const s of ['Okay, Tuesday at six.','Tuesday at six, got it.','Tuesday at six. How long is it?','Six o’clock Tuesday, right?'])T(true,'repeat',[1,2],[A('You’re booked for Tuesday at six.'),C(s)]);
 for(const s of ['Are you home Tuesday at six?','I got your card Tuesday at six.','We spoke Tuesday at six.','I called you Tuesday at six.','What time do you get off Tuesday?','You get off at six Tuesday?'])T(s.startsWith('Are'),'offer',[1],[A(s),C('Yes.')]);
 for(const s of ['Seven?','Is seven okay for you?','What’s the difference?','Seven is when I start work.','I work at seven.','Seven won’t work.'])T(false,'choice',[1,2],[A('Six or seven?'),C(s)]);
 expect(wrong).toEqual([]);
});
it('still counts the ways agents and clients really settle and repeat a time',()=>{
 wrong=[];
 for(const s of ['I’ve got you down for Tuesday at six.','Okay so Tuesday at six, I’ll give you a call then.','All right, I’m going to put you down for Tuesday at six o’clock.','Is there anything else? If not, I’ll talk to you Tuesday at six.','Awesome, I’ll shoot you a text and then we’ll meet Tuesday at six.','Can you write down Tuesday at six for me?','My name is Sam and I’ll call you Tuesday at six.','So Tuesday at six, and it’s about twenty minutes, is that okay?','Do me a favor and write down Tuesday at six.','I have an appointment set for you Tuesday at six.','We’ll do it Tuesday at six. What’s your email?'])for(const y of ['Yeah, that works.','Okay.','Mm-hmm.','Tuesday is good.','Yes sir.','Sounds good.'])for(const k of ['confirm','recap'] as Cue[])T(true,k,k==='confirm'?[2,3]:[3],[A('How about Tuesday at six?'),C(y),A(s),C('No, that’s it.')]);
 for(const [c,a] of [['How about seven?','Seven works, Tuesday at seven.'],['I can do Wednesday.','Perfect, Wednesday at six.'],['After seven is better.','Okay, Tuesday at seven thirty.'],['Evening.','Great, Tuesday evening at six.'],['I get home around five.','Okay, let’s do Tuesday at six.']])T(a!=='Okay, let’s do Tuesday at six.'&&!c.startsWith('After'),'confirm',[2,3],[A('How about Tuesday at six?'),C(c),A(a)]);
 for(const s of ['I’ve got Tuesday at six open.','Let’s do Tuesday at six.','I called to see if Tuesday at six works.','I tried you last week. I have Tuesday at six.','Are you off Tuesday around six?','What about after work, say six on Tuesday?','When you get off Tuesday, could we talk at six?','I’m in your area tomorrow.'])T(true,'offer',[1],[A(s),C('Yes.')]);
 for(const s of ['Tuesday at six, okay.','Okay so Tuesday at six. What do I need?','Alright, Tuesday six o’clock.','So that’s Tuesday at six, correct?','Got it, six on Tuesday.','Tuesday at six, right? Okay.'])T(true,'repeat',[1,2],[A('You’re booked for Tuesday at six.'),C(s)]);
 for(const s of ['Seven. Is that okay?','Seven, I guess.','Let’s do seven.','I’d say seven.','The later one.','Seven, please?'])T(!/please/.test(s),'choice',[1,2],[A('Six or seven?'),C(s)]);
 for(const s of ['Yeah, I’m off from four on, six works.','Yeah, from six on is good.','Okay, after five is good.','Yeah, I finish at five.','Yes, evenings are better.','Yeah, I’m done by four.','Yes, six works.'])T(true,'agree',[1,2],[A('Does Tuesday at six work?'),C(s)]);
 expect(wrong).toEqual([]);
});

// Added after Codex's 4f2928f review. The offer is Friday at 6 PM.
const F=A('Does Friday at 6 PM work?'),say=(want:boolean,key:Cue,turns:number[],before:string[],xs:string[],after:string[]=[])=>{for(const s of xs)T(want,key,turns,[...before,C(s),...after])};
it('does not take a second time as a yes to the first',()=>{
 wrong=[];
 say(false,'agree',[1,2],[F],['Sure, six pm is fine for a call but I need eight for the meeting','Yeah, just bump that by thirty minutes','Sure, Friday works at 18:30','Six is okay to talk, but I want eight for the meeting.','Yes, but let’s shift it to seven.','Sure, slide it back an hour.','Okay, give me another thirty minutes though.','Yeah, thirty minutes later.',
  'Sure, Friday at 1900.','Yeah, at eighteen thirty.','Okay, nineteen hundred hours.','Good, but make it 7:15.','Yeah, Friday, it’s gotta be eight.','Fine, but push it back an hour.','Sure, I’d rather do eight.','Yes, can we nudge it to 6:30?','Friday’s fine. I need it to be 8 PM.','Okay, delay it fifteen minutes.','Yeah, Friday at six is my daughter’s game.','Sure, but Friday at six is when I pick up my son.','Yeah, I get off at 11 PM.','Okay, my shift ends at 7:30 pm.','Yeah, I start work at 5 pm.','Sure, 6 AM works.']);
 say(true,'agree',[1,2],[F],['Yes, I’m free from 5 pm onward.','Yeah, I get off at five pm.','Sure, my shift ends at 5:45 pm.','Yes, I finish at 5:30 pm, that works.','Okay, I’m done at 4 pm Friday.','Yeah, after 5 pm is good.','Sure, Friday works at 18:00.','Yes, 1800 hours is fine.','Yeah, six pm is good, I need to eat first.','Perfect, I finish work at four pm.','I need seven hours of sleep but yeah, six works.','Yeah, I’ll move that to my calendar.','Yes, I get off at 11 AM.']);
 expect(wrong).toEqual([]);
});
it('does not take someone’s own plans at that time as saying the slot back',()=>{
 wrong=[];const B=A('You’re booked for Friday at 6 PM.');
 say(false,'repeat',[1,2],[B],['Friday at six pm is my daughter’s recital','Friday at six pm is my daughter\'s recital','Friday at six is when I pick up my kids.','Friday at six I have church.','My son has a game Friday at six.','Friday at six is the big game.','Friday at six is our anniversary dinner.','Oh, Friday at six my wife works.','Friday at six I’m usually driving.']);
 say(true,'repeat',[1,2],[B],['Okay, Friday at six pm.','So my appointment is Friday at six.','I have it down, Friday at six.','I’ve got Friday at six.','Friday at six is good.','I’ll talk to you Friday at six.','Friday at six is a good time.','I’m writing it down, Friday at six.','Friday at 18:00, got it.','Friday at six, my wife will be here too.']);
 expect(wrong).toEqual([]);
});
it('reads when a client gets off work as availability, not as a time they picked',()=>{
 wrong=[];
 say(true,'confirm',[2,3],[F],['Perfect, I finish work at four pm','Yeah, I get off at five pm.','Sure, I’m free from 5 pm onward.','Yes, my shift ends at 5:45 pm.'],[A('Great, Friday at six it is.')]);
 say(false,'confirm',[2,3],[F],['I finish work at seven pm.','Sure, but I need eight.','Friday at six is my daughter’s recital.'],[A('Great, Friday at six it is.')]);
 expect(wrong).toEqual([]);
});
it('checks a recap against the time last settled, not any time said before',()=>{
 wrong=[];
 const eight=[F,C('Can we do Friday at eight?'),A('Sure, Friday at eight.'),C('Friday at eight, perfect.')],recap=(want:boolean,lines:string[],last:string,after:string[]=[])=>T(want,'recap',[lines.length+1],[...lines,A(last),...after]);
 recap(false,eight,'So Friday at six, and I’ll text you the link.');recap(true,eight,'So Friday at eight, and I’ll text you the link.');
 recap(false,[F,C('I need eight.'),A('That works.'),C('Good.')],'Okay, Friday at six, look for my link.');recap(true,[F,C('I need eight.'),A('That works.'),C('Good.')],'Okay, Friday at eight, look for my link.');
 recap(false,[F,C('Yes.'),A('Actually, does Saturday at noon work instead?'),C('Sure, that works.')],'Great, Friday at six, look for my link.');
 recap(true,[F,C('Yes.'),A('Actually, does Saturday at noon work instead?'),C('Sure, that works.')],'Great, Saturday at noon, look for my link.');
 recap(true,[F,C('How about eight?'),A('I only have six.'),C('Okay, six is fine.')],'Great, Friday at six, look for my link.');
 recap(true,[A('Is Friday good?'),C('Yes.'),A('At six?'),C('Sure.')],'Great, Friday at six, look for my link.');recap(false,[A('Is Friday good?'),C('Yes.'),A('At six?'),C('Sure.')],'Great, Thursday at six, look for my link.');
 recap(true,[A('Six or seven?'),C('Seven.')],'Seven it is, at seven tap my link.');recap(false,[A('Six or seven?'),C('Seven.')],'Okay, at six tap my link.');
 recap(true,[F,C('Yeah, I finish at four pm.')],'Friday at six, look for my link.');recap(true,[F,C('Sure.'),A('I’ll text you tonight at nine. Is this your cell?'),C('Yes.')],'Friday at six, look for my link.');
 const ok=[F,C('Yes, that works.')],R='Friday at six, look for my link.';
 for(const s of ['Actually, cancel it.','Never mind, I’m not interested.','You know what, cancel the appointment.','Actually I can’t make it.','Forget it.','I changed my mind.','No, I can’t do Friday.','Actually, let’s do eight.','Can we make it Saturday?','I don’t want the meeting.','Actually, call it off.'])recap(false,ok,R,[C(s)]);
 recap(false,ok,R,[C('Okay.'),A('Anything else?'),C('Actually, please cancel that.'),A('Okay, I canceled it.')]);
 for(const s of ['Okay.','No, that’s it.','If I have to cancel I’ll text you.','Do I need to cancel my other insurance?','Never mind the dog, he’s loud. Friday at six is good.','I won’t cancel.','Okay, I get off at four.','What if I can’t make it?','Great, talk to you Friday.'])recap(true,ok,R,[C(s)]);
 expect(wrong).toEqual([]);
});
