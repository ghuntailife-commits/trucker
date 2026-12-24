// Made-up calls for the demo build and the tests. Every person, call and AI answer here is invented. It runs the same rules as
// the live site over storage that lives in this tab and is gone on reload.
import type { Cue } from '../reports/showInsights';
import { revisionOf } from '../reports/showInsights';
import type { Prediction } from './score';
import { FOCUS,calibrate,definitionOf,type Action,type Answers,type Load,type Predicted,type Saved,type Store } from './service';

type DemoLine={agent:boolean;text:string;at:number};
export type DemoCall={id:string;day:number;secs:number;gaps:boolean;lines:DemoLine[];ai:Answers};
/** Times estimated from the number of words. */
export function timed(raw:string[]):{lines:DemoLine[];secs:number}{
  let at=2;
  const lines=raw.map(s=>{const agent=/^(?:A\||Agent:)/.test(s),text=s.replace(/^(?:[AC]\||(?:Agent|Contact):)\s*/,''),l={agent,text,at:Math.round(at)};at+=text.split(' ').length/2.5+1.1;return l});
  return {lines,secs:Math.round(at)};
}
const y=(...turns:number[]):Prediction=>({state:'yes',turns}),n:Prediction={state:'no',turns:[]},u:Prediction={state:'unknown',turns:[]};
type Six=[Prediction,Prediction,Prediction,Prediction,Prediction,Prediction];
const six=(p:Six)=>Object.fromEntries(FOCUS.map((k,i)=>[k,p[i]])) as Partial<Record<Cue,Prediction>>;
const call=(i:number,day:string,raw:string,v4:Six,_?:undefined,gaps?:string):DemoCall=>
  ({id:'d'+i,day:Date.parse(day+', 2026 15:00 EST'),gaps:!!gaps,...timed(raw.trim().split('\n')),ai:six(v4)});

const CALLS:DemoCall[]=[
call(1,'Dec 9',`
A|Hi, this is Jordan with the union benefits office. Did I catch you at an okay time?
C|Yeah, I'm just parked for lunch. What's this about?
A|Your local set up some no-cost benefits, and I'm the one who goes over them with each member. It takes about twenty minutes on video.
C|Okay. I think I got a card in the mail about that.
A|That's the one. Does Thursday at six work for you?
C|Thursday at six, yeah, that works. I'm home by five.
A|Great, Thursday at six it is. Will anyone else be on with you?
C|My wife might sit in.
A|Perfect. I hold that time just for you two, so can I count on you to be there?
C|Yep, we'll be there.
A|So that's Thursday at six. I'll text you the link tonight. Just tap it when it's time.
C|Sounds good. Talk to you then.`,
[y(5,6),y(5,6),y(6,7),y(9),y(10),y(11)]),
call(2,'Dec 9',`
A|Hey, it's Jordan from the union benefits office. How's the road treating you?
C|Long day. I'm about an hour from the yard.
A|I'll be quick. I need to go over the benefits your local set up for you. Would tonight at seven work?
C|Uh, yeah, I guess that's okay. If I'm back by then.
A|Awesome, I'll put you down for seven tonight.
C|Alright.
A|You'll get a text from me with a link. Tap it at seven and we'll be on video together.
C|Okay, sure.
A|Talk to you tonight.`,
[y(3,4),n,y(4,5),n,n,y(7)]),
call(3,'Dec 10',`
A|Hi, Jordan with the union benefits office. You sent in a card about the member benefits.
C|Right, my buddy told me to. What do you need from me?
A|Just twenty minutes on video. I've got tomorrow at five or tomorrow at seven thirty.
C|Seven thirty's better. I don't get done until six.
A|Seven thirty tomorrow, you got it. Anything that could get in the way?
C|My daughter has practice but her mom's taking her.
A|Good. Is it fair to say you'll be on at seven thirty?
C|I'll be there. I'm writing it on my hand right now.
A|Ha, that works. If anything changes, call me at this number and we'll move it.
C|Will do.`,
[n,n,y(4,5),y(7),y(8),u]),
call(4,'Dec 10',`
A|Hi, this is Jordan with the union benefits office. Is this a bad time?
C|I've got a minute.
A|Your local has some benefits that never got explained to you. I'd like to walk you through them on video.
C|Is this the life insurance thing?
A|That's one part. There's also a no-cost accident benefit and a will kit. Does Friday at six work?
C|Six is fine for a call, but I need eight if we're doing the video.
A|Okay, so Friday then.
C|Friday, yeah. Eight's when the kids are down.
A|Got it. I'll text you a link. Friday at six, just tap the link and we'll get started.
C|Uh huh.
A|And can I count on you to be there?
C|I should be able to, unless they call me in.`,
[y(5,6),n,y(8,9),y(11),n,y(9)]),
call(5,'Dec 11',`
A|Hey, Jordan with the union benefits office. How are you doing today?
C|Can't complain. Who's this again?
A|Jordan. I handle the benefits your local put in place. I just need a few minutes on video to get you set up.
C|Okay. When?
A|What does your Tuesday look like, say noon?
C|I'm on break at noon. That'd work.
A|Perfect. You'd join from your phone. Do you have good signal at work?
C|Yeah, it's fine in the break room.
A|Great. So you're all set for Tuesday at noon. Can you say that back so I know I didn't mumble?
C|Tuesday at noon, break room, on my phone.
A|You nailed it. Look for my text, and tap the link Tuesday at noon.
C|I will. I'll be ready for you.
A|Appreciate you. Drive safe.`,
[y(5,6),y(9,10),y(6,9),n,u,y(11)]),
call(6,'Dec 11',`
A|Hi, Jordan here from the union benefits office. Did you get my message yesterday?
C|I did, I just haven't had time to call back.
A|No problem. Can we get you on for tomorrow at four?
C|Tomorrow at four is my son's game. I can't miss that one.
A|I get it. What about after, around seven?
C|Let me check with my wife and get back to you.
A|I'll pencil you in for seven, and if it doesn't work, just text me.
C|Okay.
A|I'll send the link tomorrow. Seven o'clock.
C|Alright, bye.`,
[u,y(3,4),y(8,9),n,n,y(9)]),
call(7,'Dec 12',`
A|This is Jordan with the union benefits office. I'm calling about the card you mailed in.
C|Oh good, I was wondering when somebody would call.
A|I'd love to go through it with you. Do you have Saturday morning open, maybe ten?
C|Saturday I sleep in. Could you do eleven?
A|Eleven works. Saturday at eleven.
C|Okay, Saturday at eleven. I'll put it in my phone.
A|Is your husband going to join us?
C|He'll be here, yeah.
A|Good. I set that time aside for you. You're not going to leave me hanging, are you?
C|No ma'am. You can count on me.
A|Alright. I'll text the link Saturday morning. Reply yes when you see it, and tap it at eleven.
C|Will do.`,
[n,y(5,6),y(4,5),n,y(10),y(11)]),
call(8,'Dec 12',`
A|Hi, Jordan with the union benefits office. I'm following up on your member benefits.
C|Okay, go ahead.
A|Every member gets a no-cost accident benefit, and I name the beneficiary with you. It's quick.
C|I already have insurance through work.
A|Most folks do. This sits on top and there's no cost for that part. Would Monday at eight work to go over it?
C|Yeah, sure, whatever works.
A|Monday at eight. Do you have something to write with?
C|I'm driving, so no.
A|I'll text it to you. Will you be there Monday?
C|Probably. I'll try.
A|Okay, look for my text.`,
[y(5,6),n,y(6,7),y(9),n,n],undefined,'Some gaps')
];

const said=(c:DemoCall)=>c.lines.map(l=>(l.agent?'Agent: ':'Contact: ')+l.text);
export const demoLoad:Load=async s=>{const c=CALLS.find(c=>c.id===s.id);return c?{lines:c.lines,rev:revisionOf(said(c)),day:c.day,secs:c.secs,...(c.gaps?{gaps:true as const}:{})}:{gone:'Call unavailable'}};
export const demoCalls=CALLS;
/** The same promises the real tables make: whole or not at all, one first answer each, one batch per call. */
export function memory(saved:Saved,clock:()=>number=Date.now):Store{
  let n=0;const id=()=>'m'+ ++n;
  return {
    all:async()=>structuredClone(saved),
    async addBatch(b,calls){
      if(calls.some(c=>saved.calls.some(x=>x.call===c.call||x.household===c.household)))return 'taken';
      const batch=id();saved.batches.push({...b,id:batch,at:clock()});saved.calls.push(...calls.map((c,place)=>({...c,batch,place})));return batch;
    },
    async addReviews(rows){
      if(rows.some(r=>r.first&&saved.reviews.some(x=>x.first&&x.batch===r.batch&&x.call===r.call&&x.behavior===r.behavior)))return 'taken';
      saved.reviews.push(...rows.map(r=>({...r,at:clock()})));return 'ok';
    },
    async addNote(n){saved.notes.push({...n,at:clock()})},
    async drop(batch,call){for(const k of ['calls','reviews','notes'] as const)(saved[k] as {batch:string;call:string}[])=(saved[k] as {batch:string;call:string}[]).filter(x=>x.batch!==batch||x.call!==call)},
    async forget(home){const theirs=new Set(saved.predictions.filter(p=>p.household===home).map(p=>p.call));for(const k of ['predictions','calls','reviews','notes'] as const)(saved[k] as {call:string}[])=home?(saved[k] as {call:string}[]).filter(x=>!theirs.has(x.call)):[];if(!home)saved.batches=[]}
  };
}
export const predicted=(c:DemoCall,i:number):Predicted=>({id:'p'+c.id,call:'c'+c.id,household:'h'+c.id,source:{id:c.id,booked:c.day,index:i},rev:revisionOf(said(c)),version:'demo',answers:c.ai,at:c.day});
const yes=(...turns:number[])=>({answer:'yes' as const,turns}),no={answer:'no' as const,turns:[] as number[]};
const DONE=[[yes(5,6),yes(5,6),yes(6,7),yes(9),yes(10),yes(11)],[yes(3,4),no,yes(4,5),no,no,yes(7)],[no,no,yes(4,5),yes(7),yes(8),no]];
/** Three calls judged, three to go, two waiting. */
export function demoSaved():Saved{
  const predictions=CALLS.map(predicted),now=Date.now();
  return {predictions,batches:[{id:'one',mode:'blind',behaviors:FOCUS,at:now}],notes:[],calls:predictions.slice(0,6).map((p,place)=>({batch:'one',call:p.call,household:p.household,prediction:p.id,place})),
    reviews:DONE.flatMap((d,i)=>FOCUS.map((behavior,j)=>({batch:'one',call:predictions[i].call,behavior,definition:definitionOf(behavior),...d[j],first:true,at:now})))};
}
let store:Store|undefined;
export const demoAsk=(a:Action)=>calibrate(store??=memory(demoSaved()),demoLoad,a);
/** For looking at the first day, before anything is brought in. */
export const demoEmpty=()=>{store=memory({predictions:[],batches:[],calls:[],reviews:[],notes:[]})};
