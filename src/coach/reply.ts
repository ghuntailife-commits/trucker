// What a client's reply amounts to: yes, no, or not sure. Only used to refuse evidence that contradicts itself, such as
// "No, I work then" cited as agreement. Anything it can't place is left undecided, never turned into a yes or a no. Pure.
const plain=(s:string)=>s.replace(/^(?:Agent|Contact):\s*/,'').toLowerCase().replace(/’/g,"'").replace(/\s+/g,' ').trim();
// Words that look like a no and aren't.
const FRIENDLY=[
  /\bno (?:problem|worries|doubt)\b/g,/\bnot a problem\b/g,/\bdon'?t worry\b/g,/\b(?:can'?t|cannot) wait\b/g,/\bwon'?t (?:forget|miss)\b/g,/\bwouldn'?t miss\b/g,/\bnever miss(?:ed)?\b/g,
  /\bwhy not\b/g,/\b(?:can'?t|cannot) talk (?:right now|now|long)\b/g,/\bnot (?:doing|going) anything\b/g,
  /\bnothing(?:'s| is| will)? ?(?:going to |gonna )?(?:stop|keep|come up)\b/g,
  /(?:^|(?<=[.?!,] ))(?:(?:yes|yeah|oh|okay|sure),? )?no,? (?=(?:that(?:'s| is| should be| would be| will be|'ll be) (?:fine|good|okay|ok|perfect|great)|that works|it'?s (?:fine|good|okay|ok)|i'?m (?:off|free|open|available|good|home)|i am (?:off|free|open|available)|nothing|i don'?t (?:have anything|work))\b)/g
];
// The first few are a yes in their own right. The rest say nothing either way.
const clear=(s:string)=>FRIENDLY.reduce((t,re,i)=>t.replace(re,i<4?' okay ':' '),plain(s));
const REFUSES=[
  /(?:^|[.?!] )(?:(?:uh|um|well|oh|sorry|actually|yeah|ah|hmm|hey)[,. ]+)*(?:no|nope|nah)\b/,
  /\b(?:can'?t|cannot|can not|couldn'?t|won'?t|will not|wouldn'?t|don'?t think|doesn'?t|does not|isn'?t going|not (?:going to|gonna|able|available|free|good|interested|really)|unable|no good|too (?:early|late)|instead|rather|another (?:time|day)|some other|have to cancel|need to cancel|reschedule)\b/,
  /\b(?:absolutely|definitely|certainly|probably|of course|maybe) not\b|\bnot (?:coming|joining|there|doing|happening|sure)\b|\bnever\b|\bdon'?t (?:want|know|need|like|have time)\b/,
  /\b(?:i|we) (?:have to |gotta |got to |still |usually |always )?work\b(?! (?:till|til|until)\b)|\bhave work\b/,
  // Tied up, unless they mean right now or until some earlier time. "I'm not working then" and "I'm done working" are fine.
  /\b(?:i|we)(?:'m| am|'re| are|'ll be| will be)(?! (?:not|never|done|finished|off)\b)(?: \w+){0,2} (?:stuck|tied up|swamped|slammed|booked|busy|working|driving|asleep|sleeping|travell?ing|on the road|at work|at church|in class|in school|in a meeting|on shift|on duty|on call|out of town|away|gone)\b(?![^,.;!?]*\b(?:now|till|til|until|at the moment)\b)/,
  /\b(?:is|'s|are|would be|looks) (?:(?:kind of|kinda|a|pretty|really|too|just) )*(?:bad|out|tough|rough|hard|terrible|tight|full|booked|taken|impossible)\b(?! of (?:the way|work))/,
  /\bbut\W*$/,   // "Yeah, but..." and then nothing
  /\b(?:i|i've|we|we've) (?:have|got|already have) (?:a |an |my |another |something )?(?:shift|appointment|meeting|practice|class|game|going on)\b/
];
export const refuses=(s:string)=>{const t=clear(s);return REFUSES.some(re=>re.test(t))};
export const unsure=(s:string)=>/\b(?:i think|maybe|probably|perhaps|possibly|might|i guess|not sure|depends|depending|unless|hopefully|should be|i'?ll try|try to|try and|let me (?:check|see|look|ask)|(?:have|need) to (?:check|ask|see)|we'?ll see|only if|if (?:i|my|we|he|she|they|nothing)|could be|supposed to)\b/.test(plain(s));
const YES=/\b(?:yes|yeah|yep|yup|ok|okay|sure|alright|all right|right(?! now)|correct|perfect|great|good|fine|cool|absolutely|definitely|of course|works|(?:will|would|can|'ll|should) work|let'?s do|i can do|do that|i'?ll take|i(?:'m| am) (?:off|free|open|available|home)|mm-?hmm|uh-?huh|will do|deal)\b/;
const statements=(s:string)=>(clear(s).match(/[^.?!]+[.?!]*/g)??[]).filter(x=>!x.includes('?'));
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
