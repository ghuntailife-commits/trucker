// Made-up booking calls, labeled by hand. No real person, number or transcript. Turns count from 1.
// yes = the behavior and the turns that show it. Anything not in yes or unsure did not happen on that call.
// traps = tempting wrong answers. stop 'code' means the app must refuse the citation. 'model' means only the model can tell.
import type { Cue } from '../../src/reports/showInsights';
export type Trap={key:Cue;turns:number[];why:string;stop:'code'|'model'};
export type Call={id:string;lines:string[];yes:Partial<Record<Cue,number[]>>;unsure?:Cue[];traps:Trap[]};
const call=(id:string,text:string,yes:Call['yes'],traps:Trap[]=[],unsure?:Cue[]):Call=>
  ({id,lines:text.trim().split('\n').map(l=>l.trim().replace(/^A:/,'Agent:').replace(/^C:/,'Contact:')),yes,traps,...(unsure?{unsure}:{})});
export const calls:Call[]=[
call('yes-is-not-readback',`
A: I'm calling about your union benefits. Would tomorrow at six work?
C: Yeah.
A: Great, I'll text you the link.
C: Okay, thanks.`,
{offer:[1],agree:[1,2]},[
 {key:'repeat',turns:[1,2],why:'a bare yes is not the time',stop:'code'},{key:'promise',turns:[2],why:'a bare yes is not a promise to attend',stop:'code'},
 {key:'confirm',turns:[2,3],why:'the agent never says the time again',stop:'code'},{key:'recap',turns:[3],why:'no time in the recap',stop:'code'},
 {key:'text',turns:[3,4],why:'thanks is not agreeing to reply',stop:'model'}]),
call('clean-readback',`
A: You're booked for Tuesday at six.
C: Tuesday at six. I'll be there.
A: Perfect.
C: I just put it on my calendar.`,
{repeat:[1,2],promise:[2],hold:[4]},[
 {key:'confirm',turns:[1],why:'nothing was accepted before it',stop:'code'},{key:'hold',turns:[3],why:'the agent said it, not the client',stop:'code'}]),
call('okay-then-readback',`
A: I'm with your union benefits office. Let's do tomorrow at 5:30.
C: Okay. Tomorrow, five thirty.
A: Right.
C: See you then.`,
{offer:[1],agree:[1,2],repeat:[1,2]},[{key:'confirm',turns:[2,3],why:'right is not the time',stop:'code'}],['promise']),
call('choice-confirm-readback',`
A: Would six or seven be better for you?
C: Seven.
A: Perfect, Thursday at seven.
C: All right, seven on Thursday.
A: Can I count on you to be there?
C: You can count on me.`,
{offer:[1],choice:[1,2],confirm:[2,3],repeat:[3,4],ask:[5],promise:[6]},[
 {key:'repeat',turns:[1,2],why:'picking an option is not a read-back',stop:'code'},{key:'promise',turns:[5],why:'the agent asked, the client had not answered',stop:'code'}]),
call('client-proposes',`
A: What time do you get off?
C: How about Friday at four?
A: Friday at four it is.
C: Okay.`,
{confirm:[2,3]},[
 {key:'repeat',turns:[2],why:'the client proposed it first',stop:'code'},{key:'repeat',turns:[3,4],why:'okay is not the time',stop:'code'},
 {key:'offer',turns:[1],why:'a question about work, not a time',stop:'code'},{key:'choice',turns:[1,2],why:'no options were offered',stop:'code'}]),
call('different-day',`
C: Could we do Tuesday at six?
A: I have Wednesday at six booked for you.
C: Tuesday at six, right?
A: Wednesday.`,
{},[
 {key:'repeat',turns:[2,3],why:'a different day',stop:'code'},{key:'confirm',turns:[1,2],why:'the agent changed the day',stop:'code'},
 {key:'agree',turns:[2,3],why:'the client did not accept Wednesday',stop:'model'}],['offer']),
call('different-hour',`
A: So that's tonight at seven.
C: Tonight at six is what I wrote down.
A: Oh, let me check. Seven.
C: Okay, seven works.
A: Tonight at seven. Tap the link in my text when it's time.
C: I'll be on.`,
{hold:[2],agree:[3,4],confirm:[4,5],recap:[5],promise:[6]},[
 {key:'repeat',turns:[1,2],why:'a different hour',stop:'code'},{key:'repeat',turns:[3,4],why:'the hour without the day',stop:'code'},
 {key:'link',turns:[5,6],why:'the client never showed they know how to join',stop:'model'}],['offer']),
call('conflict-solved',`
A: Does Monday at six work?
C: My daughter has practice Monday.
A: Would Wednesday at noon get around that?
C: Wednesday works, she's home then.
A: Wednesday at noon. If something comes up, text me before then.
C: Will do.`,
{offer:[1,3],conflict:[2],flexible:[3],solved:[3,4],agree:[3,4],confirm:[4,5],backup:[5]},[
 {key:'solved',turns:[2,3],why:'the client had not accepted yet',stop:'code'},{key:'agree',turns:[1,2],why:'the client turned Monday down',stop:'model'},
 {key:'fallback',turns:[5,6],why:'no second time was set',stop:'model'}],['recap']),
call('conflict-left-open',`
A: Does Monday at six work?
C: I'm on call that night.
A: Okay, well, I'll put you down anyway.
C: I guess. Unless I get called in.`,
{offer:[1],conflict:[2],hesitant:[4]},[
 {key:'solved',turns:[3,4],why:'nothing was worked out',stop:'model'},{key:'promise',turns:[4],why:'unsure, not a promise',stop:'model'},
 {key:'agree',turns:[1,2],why:'the client raised a problem instead',stop:'model'}]),
call('availability',`
A: Tomorrow at six. Anything going on that evening, practice or a shift?
C: No, I'm off all day tomorrow.
A: Good.
C: I think so anyway.`,
{offer:[1],availability:[1,2],agree:[1,2],hesitant:[4]},[{key:'conflict',turns:[2],why:'the client said there is none',stop:'model'}]),
call('spouse-joins',`
A: Is your wife going to be home too?
C: She works till five but she can sit in after that.
A: Great, six on Thursday so you're both there.
C: Yes, we'll both be there Thursday at six.`,
{partner:[1,2],offer:[3],agree:[3,4],promise:[4],repeat:[3,4]},[
 {key:'decider',turns:[1,2],why:'who attends, not who decides',stop:'model'}],['reflect','conflict','flexible']),
call('who-decides',`
A: Who usually handles the insurance decisions at your house?
C: My husband and I decide everything together.
A: Then let's find a time you can both sit down.
C: He's on nights until Friday.
A: Friday at seven then?
C: That works.`,
{decider:[1,2],reflect:[2,3],conflict:[4],offer:[5],agree:[5,6]},[
 {key:'partner',turns:[1,2],why:'who decides, not who attends',stop:'model'},{key:'repeat',turns:[5,6],why:'the client never says the time',stop:'code'}],['partner','solved','flexible']),
call('link-checked',`
A: It takes about twenty minutes. I just sent you a link, do you see it?
C: Yes, it opened and I see your name.
A: Tap that at six tomorrow. Will you reply yes to my reminder text?
C: Yes, I'll reply.`,
{duration:[1],link:[1,2],recap:[3],text:[3,4]},[
 {key:'promise',turns:[4],why:'promised a reply, not to attend',stop:'model'},{key:'duration',turns:[3],why:'no length given',stop:'code'}],['offer','agree']),
call('link-only-mentioned',`
A: You'll get a link by text.
C: Okay.
A: Talk to you Tuesday at six.
C: Bye.`,
{},[
 {key:'link',turns:[1,2],why:'okay does not show they can join',stop:'model'},{key:'repeat',turns:[3,4],why:'goodbye',stop:'code'},
 {key:'promise',turns:[4],why:'goodbye',stop:'code'},{key:'text',turns:[1,2],why:'no reply was asked for',stop:'model'}],['recap','offer']),
call('rapport',`
C: I just got off a double at the yard.
A: A double, that's rough. How long have you been driving?
C: Eighteen years this spring.
A: Eighteen years. What got you into it?
C: My dad drove too.
A: Tomorrow at six okay?
C: Sure.`,
{rapport:[1,2,3],reflect:[1,2],followup:[3,4],offer:[6],agree:[6,7]},[{key:'repeat',turns:[6,7],why:'sure is not the time',stop:'code'}]),
call('small-talk-only',`
A: Hi, how are you today?
C: Good, you?
A: Good. I'm calling about your union benefits.
C: Okay.`,
{},[
 {key:'rapport',turns:[1,2],why:'a greeting',stop:'model'},{key:'followup',turns:[2,3],why:'nothing personal to follow up on',stop:'model'},
 {key:'purpose',turns:[3],why:'says why they called, not what the meeting does',stop:'model'}]),
call('need-and-benefit',`
C: I never did get a will done and it bothers me.
A: Then we'll start with the will kit, since that's what's on your mind.
C: What does that cost?
A: It's included. You fill in who gets what, then sign it in front of two witnesses and keep it with your papers.
C: Good, I want my kids taken care of. That's worth sitting down for.`,
{tailored:[1,2],reflect:[1,2],question:[3],detail:[4],example:[4],reason:[5]},[
 {key:'tailored',turns:[2],why:'the client need is not cited',stop:'code'}],['purpose']),
call('benefit-named-only',`
A: You get a discount card and accident coverage.
C: Okay.
A: We'll go over how to use them and name your beneficiaries.
C: What time was it again?`,
{purpose:[3]},[
 {key:'example',turns:[1],why:'named, not explained',stop:'model'},{key:'detail',turns:[1],why:'named, not explained',stop:'model'},
 {key:'question',turns:[4],why:'a question about the schedule',stop:'model'},{key:'reason',turns:[2],why:'an acknowledgment',stop:'code'}]),
call('card-example',`
A: The card works at the pharmacy. You hand it over before you pay and the price drops.
C: Does it work for my wife's prescriptions?
A: Yes, anyone in the house. It's best to do this now, because the enrollment window closes this month.
C: Oh, okay.`,
{example:[1],question:[2],urgency:[3]},[{key:'tailored',turns:[1],why:'no client need came first',stop:'code'}],['detail']),
call('no-real-urgency',`
A: I have a few openings this week.
C: Which days?
A: Wednesday or Thursday. We can go early or late, whatever fits around your shift.
C: Thursday, late.`,
{offer:[3],choice:[3,4],flexible:[3]},[
 {key:'urgency',turns:[1],why:'openings are not a reason',stop:'model'},{key:'repeat',turns:[3,4],why:'a choice with no clock time',stop:'code'},
 {key:'agree',turns:[3,4],why:'picked from two options',stop:'model'}]),
call('backup-time',`
A: Tuesday at six. If your shift runs over, can we fall back to Wednesday at six?
C: Wednesday at six is fine as a backup.
A: Just text me if you need it.
C: I'll do that.`,
{offer:[1],fallback:[1,2],backup:[3]},[
 {key:'repeat',turns:[1,2],why:'said back the second time, not the appointment',stop:'model'},{key:'promise',turns:[4],why:'promised a text, not to attend',stop:'model'},
 {key:'fallback',turns:[3,4],why:'no second time in those turns',stop:'code'}],['agree','text','flexible']),
call('agent-speaks-for-client',`
A: So you'll be there tomorrow at six and you'll write that down for me.
C: Mm-hmm.
A: Great, you're all set.
C: Bye bye.`,
{},[
 {key:'promise',turns:[1,2],why:'the agent said it for them',stop:'code'},{key:'hold',turns:[1,2],why:'the agent said it for them',stop:'code'},
 {key:'repeat',turns:[1,2],why:'the agent said the time',stop:'code'}],['offer','agree','recap','ask']),
call('pen-and-paper',`
A: Do you have a pen? It's Monday at half past five.
C: Got one. Monday, half past five. Okay, it's on the fridge.
A: Will you be able to make it?
C: Yes, I'll be there with my wife.`,
{repeat:[1,2],hold:[2],ask:[3],promise:[4]},[
 {key:'partner',turns:[1,2],why:'no spouse in those turns',stop:'model'}],['partner','offer','agree']),
call('numbers-that-are-not-times',`
A: It's about ten minutes for up to six people in the family.
C: I've got four kids.
A: Four, wow. Any in school?
C: Two of them.`,
{duration:[1],followup:[2,3],reflect:[2,3]},[
 {key:'offer',turns:[1],why:'a length and a head count, not a time',stop:'code'},{key:'confirm',turns:[2,3],why:'four is kids, not a time',stop:'code'},
 {key:'recap',turns:[1],why:'no appointment time',stop:'code'}],['rapport']),
call('full-close',`
A: To recap, tomorrow at seven you'll tap the link in my text and we'll go through your options.
C: Tomorrow at 7, got it. I set an alarm.
A: Can you reply yes when my text comes in tonight?
C: I will.
A: And if you can't make it, call this number so we can move it.
C: Okay.`,
{recap:[1],repeat:[1,2],hold:[2],text:[3,4],backup:[5],purpose:[1]},[
 {key:'promise',turns:[6],why:'okay',stop:'code'},{key:'confirm',turns:[1,2],why:'the last turn is the client',stop:'code'}]),
];
