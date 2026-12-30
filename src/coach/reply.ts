// What a client's reply amounts to: yes, no, or not sure. Only used to refuse evidence that contradicts itself, such as
// "No, I work then" cited as agreement. Anything it can't place is left undecided, never turned into a yes or a no. Pure.
const plain=(s:string)=>s.replace(/^(?:Agent|Contact):\s*/,'').toLowerCase().replace(/’/g,"'").replace(/\s+/g,' ').trim();
// Words that look like a no and aren't.
const FRIENDLY=[
  /\bdon'?t see why not\b/g,/\bno (?:problem|worries|doubt)\b/g,/\bnot a problem\b/g,/\bdon'?t worry\b/g,/\b(?:can'?t|cannot) wait\b/g,/\bwon'?t (?:forget|miss)\b/g,/\bwouldn'?t miss\b/g,/\bnever miss(?:ed)?\b/g,
  /\bwhy not\b/g,/\b(?:can'?t|cannot) talk (?:right now|now|long)\b/g,/\bnot (?:doing|going) anything\b/g,
  /\bnothing(?:'s| is| will)? ?(?:going to |gonna )?(?:stop|keep|come up)\b/g,
  /(?:^|(?<=[.?!,] ))(?:(?:yes|yeah|oh|okay|sure),? )?no,? (?=(?:that(?:'s| is| should be| would be| will be|'ll be) (?:fine|good|okay|ok|perfect|great)|that works|it'?s (?:fine|good|okay|ok)|i'?m (?:off|free|open|available|good|home)|i am (?:off|free|open|available)|nothing|i don'?t (?:have anything|work)|yeah|yes|yep|you'?re (?:fine|good))\b)/g
];
// The first few are a yes in their own right. The rest say nothing either way.
const clear=(s:string)=>FRIENDLY.reduce((t,re,i)=>t.replace(re,i<5?' okay ':' '),plain(s));
// "Yeah, that's when my shift starts", "Okay, but that's my bowling night": the time on offer is taken. "That's when I'm
// free" and "that's when I get off" are not.
const THAT="\\b(?:that|it)(?:'s| is|'ll be| will be| would be|'d be) (?:(?:right|exactly|usually|normally|about|also|actually|kind of|just) )*";
const TAKEN=new RegExp(THAT+"(?:when (?!you\\b|(?:i|we)(?:'m| am|'re| are|'ll be| will be| get| usually get| normally get) (?:usually |normally |always |all )?(?:off|home|done|free|back|out|available|open|around|finished|here|ready|not)\\b|(?:i|we) (?:was|were|can|could|would|prefer|want|wanted|like|hoped|meant|said|have (?:the )?time|don't)\\b|(?:we|we'll|we're|we are|we will) (?:be |going to )?(?:meet|talk|meeting|talking|doing (?:it|this))\\b|(?:it|that) works\\b|(?:the|our|my) (?:meeting|call|appointment|zoom)\\b)"
  +"|(?:in the middle of|during|while|the same time as) |(?:my|our|his|her|their) (?!(?:\\w+ )?(?:good|best|only|free|favorite|day|time|schedule|number|cell|phone|email|address|name|appointment|meeting|call|zoom|preference|plan|off)\\b))"
  +"|\\b(?:conflicts?|overlaps?|interferes?|clash(?:es)?) with\\b");
const CONFLICT=/(?<!(?:n't|\b(?:not|never|no|without|any)) )\b(?:have|having|has|got|there's|there is|is) (?:a |another |some )?(?:(?:schedul\w+|time|work|family) )?conflicts?\b|\b(?:something|(?:an |family )?emergency) (?:else )?(?:just |has |has just |'s |'s just )?(?:came|come) up\b/;
const REFUSES=[
  TAKEN,CONFLICT,
  /(?:^|[.?!] )(?:(?:uh|um|well|oh|sorry|actually|yeah|ah|hmm|hey)[,. ]+)*(?:no|nope|nah)\b/,
  /\b(?:can'?t|cannot|can not|couldn'?t|won'?t|will not|wouldn'?t|don'?t think|doesn'?t|does not|isn'?t going|not (?:going to|gonna|able|available|free|good|interested|really)|unable|no good|too (?:early|late)|instead|rather|another (?:time|day)|some other|have to cancel|need to cancel|reschedule)\b/,
  /\b(?:absolutely|definitely|certainly|probably|of course|maybe) not\b|\bnot (?:coming|joining|there|doing|happening|sure)\b|\bnever\b|\bdon'?t (?:want|know|need|like|have time)\b/,
  /\b(?:i|we) (?:have to |gotta |got to |still |usually |always )?work\b(?! (?:till|til|until)\b)|\bhave work\b/,
  // Tied up, unless they mean right now or until some earlier time. "I'm not working then" and "I'm done working" are fine.
  /\b(?:i|we)(?:'m| am|'re| are|'ll be| will be)(?! (?:not|never|done|finished|off)\b)(?: \w+){0,2} (?:stuck|tied up|swamped|slammed|booked|busy|working|driving|asleep|sleeping|travell?ing|on the road|at work|at church|in class|in school|in a meeting|on shift|on duty|on call|out of town|away|gone)\b(?![^,.;!?]*\b(?:now|till|til|until|at the moment)\b)/,
  /\b(?:is|'s|are|would be|looks) (?:(?:kind of|kinda|a|pretty|really|too|just) )*(?:bad|out|tough|rough|hard|terrible|tight|full|booked|taken|impossible)\b(?! of (?:the way|work))/,
  /\balready (?:have|got|had)\b(?! (?:it|that) (?:down|written|on))/,
  // "Good, except the kids have soccer". Leaving out some other day is fine and is read by ruledOut.
  /\b(?:except|(?:only|the) (?:thing|problem) is)\b(?! (?:for |on )?(?:mon|tues|wednes|thurs|fri|satur|sun)day)/,
  /\bbut\W*$/,   // "Yeah, but..." and then nothing
  /\b(?:i|i've|we|we've) (?:have|got|already have) (?:a |an |my |another |something )?(?:shift|appointment|meeting|practice|class|game|going on)\b/
];
export const refuses=(s:string)=>{const t=clear(s);return REFUSES.some(re=>re.test(t))};
// Agrees in form and may well mean the opposite: "Yeah, right.", "Fine, whatever." Nobody can tell from the words.
const DRY=/\b(?:yeah|sure|oh|okay),? right\b(?=\s*(?:[.!]|$))|\bwhatever\b(?! (?:works|time|day|you|is|the))|\b(?:oh )?(?:great|joy|wonderful|perfect|lucky me),? (?:another|just what|just great|just perfect)\b|\b(?:like|as if) i (?:have|got|had) (?:a choice|nothing better)\b/;
// Thinking out loud before the answer, and "that should be fine", which is how people say yes.
const settled=(s:string)=>plain(s).replace(/\blet me (?:see|look|check|think)(?: (?:here|real quick|my calendar))?[.,!]+ (?=\w)/g,'').replace(/\b(?:that|it|six|which) should be (?=(?:fine|good|okay|ok|great|perfect|all right|alright)\b)/g,'is ');
export const unsure=(s:string)=>/\b(?:i think|maybe|probably|perhaps|possibly|might|i guess|not sure|depends|depending|unless|hopefully|should be|i'?ll try|try to|try and|let me (?:check|see|look|ask)|(?:have|need) to (?:check|ask|see)|we'?ll see|only if|if (?:i|my|we|he|she|they|nothing)|could be|supposed to|as long as|provided|assuming|once i|i suppose|(?:i )?(?:don'?t|dunno) know|dunno|play it by ear|if you say so|tentative(?:ly)?|(?:most|more than) likely|not positive|can'?t promise|no promises|have to see|gotta (?:check|ask|see))\b/.test(settled(s))||DRY.test(plain(s));
const YES=/\b(?:yes|yeah|yep|yup|ok|okay|sure|alright|all right|right(?! now)|correct|perfect|great|good|fine|cool|absolutely|definitely|of course|works|(?:will|would|can|'ll|should) work|let'?s do|i can do|do that|i'?ll take|i(?:'m| am) (?:off|free|open|available|home)|mm-?hmm|mhm+|make (?:that|it|this) work|uh-?huh|will do|deal|count (?:me|us) in|you got it(?! (?:wrong|backwards?|all|mixed))|you bet|bet|let'?s (?:do|go with|plan on|make it)|go ahead|(?:i|we)(?:'m| am|'re| are) (?:down|in|game|on board|good to go)(?! (?:the|a|my|bed|town|here))|(?:put|sign|pencil|book|lock|mark) (?:me|us|it|that) (?:down|up|in|for)|book it|sounds like a plan|by all means|certainly|affirmative|roger|copy that|ten[ -]four|10-4|ya|yea|yes ?sir|yessir|yes ?ma'?am|alrighty|okie dokie|okey dokey|it'?s a (?:date|deal|plan)|for sure|(?:one )?hundred percent|100 ?(?:%|percent)|that'?(?:ll| will) (?:do|be))(?![\w'])/;
// "Yeah, I hear you" and "Okay, I'm listening" follow the conversation. They don't agree to anything.
const FOLLOWS=/\b(?:(?:yes|yeah|yep|okay|ok|sure|fine|right),? )?(?:but )?(?:i hear (?:you|ya)|i'?m listening|i remember|make it quick|i (?:got|get|saw|received) (?:your|the|that|a) (?:letter|card|message|text|voicemail|call|mail))\b[^.?!]*/g;
const statements=(s:string)=>(clear(s).replace(FOLLOWS,' ').match(/[^.?!]+[.?!]*/g)??[]).filter(x=>!x.includes('?'));
/** Plainly a yes. A question ("Okay, what's this about?") is not. */
export const accepts=(s:string)=>!refuses(s)&&!unsure(s)&&statements(s).some(x=>YES.test(x));
const ATTENDS=/\b(?:(?:i|we)(?:'ll| will)(?: both| all| definitely| for sure)? be (?:there|on|ready|here|available|home|waiting|online)|(?:i|we) will(?! (?:reply|text|call|write|let|get back|think|check|see|look|have to))|(?:i|we) can (?:make it|be there|commit)|count on (?:me|us)|(?:i|we)(?:'m| am|'re| are) (?:committed|in|coming)\b|you have my word|i promise|absolutely|definitely|for sure|won'?t miss|wouldn'?t miss|make sure (?:i'm|i am|to be) (?:there|on)|(?:i|we)(?:'ll| will) make it|stop me|keep me from)/;
/** Says they will attend, in words. "I cannot make it", "I'll try" and "I'll reply" do not. */
export const commits=(s:string)=>!refuses(s)&&!unsure(s)&&(plain(s).match(/[^.?!]+[.?!]*/g)??[]).some(x=>!x.includes('?')&&ATTENDS.test(x));
const THEN="(?:then|that (?:day|night|evening|morning|afternoon|time)|(?:mon|tues|wednes|thurs|fri|satur|sun)day|today|tonight|tomorrow|morning|afternoon|evening|night|(?:at |around )?(?:\\d{1,2}(?::\\d\\d)?|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|noon)\\b(?: thirty| fifteen| twenty| forty(?: five)?)?(?: ?[ap]\\.?m\\.?)?)";
const NOT_THEN=new RegExp("\\b(?:not|except|besides|other than|any ?(?:thing|day|time) but)(?: (?:for|on|at|around|this|next|before|until|till))* ((?:"+THEN+"[ ]?(?:at |on |in the )?)+)",'g');
/** The days and times a person rules out: "just not Tuesday", "any day but Friday", "not at six". */
export const ruledOut=(s:string)=>[...plain(s).matchAll(NOT_THEN)].map(m=>m[1].trim());
/** The same words without what they ruled out, so "Thursday, not Wednesday" names only Thursday. */
export const withoutRuledOut=(s:string)=>s.replace(/’/g,"'").replace(new RegExp(NOT_THEN.source,'gi'),' ');
const GLAD=/\b(?:free|open|available|home|around|ready|waiting|can|could|be there|be on|works(?! (?:then|that|tues|mon|wednes|thurs|fri|satur|sun|at|nights))|(?:not|done|never|finished) (?:working|busy|on call|on shift)|don'?t (?:work|have anything)|good|fine|great|perfect|okay|ok|see|talk|do|down|put|write|wrote|mark|have it|got it|take|said|say)\b|(?<!\b(?:get|gets|getting|got) )\boff\b/;
/** Clauses about someone's own day that say nothing welcoming: "I'm stuck at work then", "my daughter has practice
 *  Tuesday". Next to a "yeah" these are more likely the reason it doesn't work, so the caller should not count a yes. */
export const ownPlans=(s:string)=>clear(s).split(/[,.;!?]+|\b(?:but|and|so|because|cause)\b/).filter(x=>
  /\b(?:i|i'm|i've|i'll|my|we|we're|we've|our|he|he's|she|she's|they|they're)\b/.test(x)&&!GLAD.test(x));
/** Says they did or will note it down, not that they can't or didn't. */
export const notesDown=(s:string)=>{
  const t=clear(s);
  return !/\b(?:can'?t|cannot|won'?t|don'?t|didn'?t|haven'?t|not|never|no)\b/.test(t)
    &&/\b(?:writ|wrote|calendar|remind|alarm|block|put|sav|note|pencil|mark|phone|jot|fridge|schedule|planner|got it down|set aside|book)/.test(t);
};
// Taking the day or the idea while asking for something else: "Tuesday is good, but I need seven", "Sure, a little later though".
const HOURS='(?:(?:1[3-9]|2[0-3]):[0-5]\\d|1[0-2]|[1-9]|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)(?::[0-5]\\d| (?:thirty|fifteen|forty[ -]five|o.?clock))?(?: ?[ap]\\.?m\\b)?';
const COUNTED='(?! ?(?:%|percent|dollars?|bucks|minutes?|mins?|hours?|hrs?|days?|weeks?|months?|years?|kids?|children|people|times|more|other|questions?|things?|of (?:us|them|you)|or two))';
const WANTS=new RegExp("\\b(?:need|want|prefer|rather|like|do|make|say|take|try|than|(?:has|have|needs|need|got|gotta|gonna have) to be|to) (?:it |that |to be |to do |it to |to make it |more like |closer to |at |for |around |about )*("+HOURS+")\\b"+COUNTED+"|\\b("+HOURS+")\\b (?:instead|is better|works better|would be better|be better|(?:is |would be )?(?:easier|best))",'g');
// Insisting on an hour counts even next to the one on offer: "Six is fine for a call, but I need eight for the meeting".
const NEEDS=new RegExp("\\b(?<!(?:don't|didn't|not) )(?:need|want|prefer|(?:i'd|i would|we'd) (?:rather|like)(?: to)?|(?:has|have|needs|got) to be|gotta be|make it|change it to|move it to) (?:it |that |to be |to do |to make it |do |more like |closer to |at |for |around |about )*("+HOURS+")\\b"+COUNTED,'g');
const BUSY_TILL=new RegExp("\\b(?:till|until|after|past|between|from|(?:off|out|done|over|ends?|finish(?:es|ed)?|home|back|leave) (?:work )?(?:at|around|about|by)|there at|by|around|about) ("+HOURS+")\\b"+COUNTED+"|\\b("+HOURS+")\\b (?:or (?:later|after)|on(?! (?:the dot|\\w+day|to\\w+)\\b)|is when i(?:'m| am| get| can))",'g');
const STARTS=new RegExp("\\b(?:start|starts|go in|leave|leave for work|clock in|be at work|have to be there) (?:work )?(?:at|around|by) ("+HOURS+")\\b",'g');
const hours=(re:RegExp,s:string)=>[...plain(s).matchAll(re)].map(m=>m[1]??m[2]).filter(h=>h!=='one');
/** Hours a client names without quite proposing a slot: ones they ask for, when they get free, and when work starts. */
export const asksFor=(s:string)=>({needs:hours(NEEDS,s),wants:hours(WANTS,s),freeAt:hours(BUSY_TILL,s),starts:hours(STARTS,s)});
const MOVES=/\bnot (?:until|till|before) |\b(?:(?:a )?(?:little|bit|hour|half hour|tad|couple hours|few hours|day|week) (?:bit )?(?:later|earlier|sooner|after|before)|(?:later|earlier|sooner) (?:is|would be|works|than that|in the (?:day|week|evening|morning|afternoon)|that (?:day|week|night)|if|though|on)|(?:can|could|would|do|have|got|need|want|make) (?:\w+ ){0,4}(?:later|earlier|sooner)(?! (?:on )?(?:today )?to )|(?:next|the following) week|week after|(?:different|other|another) (?:day|time|night)|(?:push|move|switch|bump|shift|slide|nudge|scoot|delay|postpone|bring|kick|back) (?:it|that|this|the (?:time|call|meeting|appointment))(?! (?:to|on) (?:my|the) calendar)|(?:add|give me|give it|tack on) (?:me )?(?:another|an extra|about|like|a|an|half|\w+)? ?(?:\w+ )?(?:minutes|mins|hour)|(?:minutes|mins) (?:later|earlier|sooner|after|before)|(?:minutes|mins|hour) (?:back|up|forward)|change (?:it|that|the time|the day)|weekend(?:s)? (?:is|are|would be|works?) better)\b/;
/** Wants the time moved. "See you later" and "I'll call you later" are goodbyes. */
export const moves=(s:string)=>MOVES.test(plain(s).replace(/\b(?:see|talk to|call|text|catch|speak to) (?:you|ya|me|y'all) (?:a (?:little|bit) )?later\b|\b(?:text|send|call|email|remind) [^.?!]{0,30}later\b/g,' '));
const PART_ONLY=/\bonly (?:in the |on |the )?(morning|afternoon|evening|night)s?\b|\b(morning|afternoon|evening|night)s? (?:is|are|would be|works?|work) (?:a lot |much )?(?:better|best|easier)\b/g;
/** The part of the day a client says it has to be: "only in the morning", "mornings are better". */
export const partOnly=(s:string)=>[...plain(s).matchAll(PART_ONLY)].map(m=>m[1]??m[2]);
/** What someone states rather than asks. "Tuesday at six, right?" still states it. "Tuesday at six?" does not. */
export const stated=(s:string)=>(s.replace(/,?\s*\b(?:right|okay|ok|correct|yeah|all right|alright|sound good|sounds good|got it|then)\s*\?/gi,'.').match(/[^.?!]+[.?!]*/g)??[]).filter(x=>!x.includes('?')).join('');
const DAYNAME='(?:(?:mon|tues|wednes|thurs|fri|satur|sun)day|today|tonight|tomorrow)';
const BOOKED=new RegExp("\\b(?:my|our|the) (?:appointment|meeting|call|zoom)\\b|\\b(?:i|we)(?:'ve| have|'ll have)?(?: got)? (?:you |us |it |that |me )?(?:down )?(?:for |on |at )?(?:"+DAYNAME+"|"+HOURS+")\\b",'i');
const EVENT=/(?:\bis|'s) (?:when\b|(?:my|our|his|her|their|a|an|the) (?!(?:good|great|perfect|fine|date|deal|plan|time|day|one|best|appointment|meeting|call)\b))/;
/** Clauses that say the time is taken by something else: "Friday at six is my daughter's recital". */
export const takenBy=(s:string)=>plain(s).split(/[;!?]+|[,.](?=\s|$)|\b(?:but|and|so|because|cause)\b/).filter(x=>EVENT.test(x)||/\b(?:i|he|she|they|my (?!schedule|day|calendar|time)\w+) works?(?= *$| (?:then|late|nights?|that|till|until)\b)/.test(x)||(ownPlans(x).length>0&&!BOOKED.test(x)));
const CANCEL=/\bcancel(?:l?ing|l?ed)? (?:that|this|the|my|our) (?:(?!(?:old|other|last|insurance|policy)\b)\w+ ){0,2}?(?:appointment|appt|meeting|call|zoom|visit|booking|slot)\b|\bcancel(?:l?ing|l?ed)?(?: (?:it|that|this|(?:the|my|our) (?:appointment|meeting|call|zoom)|on you|please|the whole thing))?(?=\s*(?:[.,!?]|$|for|then|please|altogether|instead))|\bnever ?mind\b|\bforget (?:it|about it|the whole)\b|\bcall (?:it|this|that|the whole thing) off\b|\bchanged my mind\b|\b(?:not|no longer) interested\b|\btake me off\b|\bdon'?t (?:want|need) (?:it|this|to do (?:it|this)|the (?:meeting|appointment))\b|\b(?:can'?t|cannot|won'?t|not going to|not gonna) (?:be able to )?(?:make (?:it|that)|do (?:it|that|this)|be there)\b|\b(?:that|it) won'?t work\b/;
// "If I have to cancel I'll text you", "What if I can't make it?", "I won't cancel", "Never mind the dog": nothing is called off.
const SUPPOSING=/\b(?:if|unless|in case|before you|do i|can i|could i|how do|would i|won'?t cancel|not cancel|don'?t cancel|never cancel|other|insurance)\b|\bnever ?mind (?:the|my|that noise|him|her|them)\b/;
const said=(s:string)=>(plain(s).match(/[^.?!]+[.?!]*/g)??[]).filter(x=>!SUPPOSING.test(x));
// "Actually, scratch that." On its own it takes the plan back. "Scratch that, make it seven" only corrects it, and is read as a move.
const SCRATCH=/^\W*(?:(?:oh|ah|um|uh|well|no|wait|actually|sorry|hold on|hang on|you know what|okay|ok|so|and|but|hey)\W+)*(?:let's |we can |you can |just |go ahead and )*(?:scratch|strike|scrap|forget|drop) (?:that|it|this)\b/;
const NAMES=new RegExp("\\b(?:"+DAYNAME+"|"+HOURS+")\\b",'g');
const scratches=(s:string)=>SCRATCH.test(plain(s))&&!(plain(s).match(NAMES)??[]).some(x=>x!=='one');
/** Calls the appointment off. */
export const cancels=(s:string)=>said(s).some(x=>CANCEL.test(x)||CONFLICT.test(x))||scratches(s);
/** Only "No." It answers a question, or turns the time down. The words can't say which. */
export const bareNo=(s:string)=>/^\W*(?:(?:uh|um|oh|well)\W+)*(?:no|nope|nah)(?:,? (?:no|nope|sir|ma'am))*\W*$/.test(plain(s));
/** Turns down what was just recapped, leaving out what they only suppose. */
export const backsOut=(s:string)=>cancels(s)||refuses(said(s).join(' ').replace(/^\W*(?:no|nope|nah)\b[,.\s]*/i,''));
