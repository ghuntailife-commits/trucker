// What a Coach chat question is about, from its words alone (2026-12-29, Codex's C1 and C2 on #72). Two questions:
// is the agent asking about their own selling ("How was my opening with Maria?"), and does it name a client
// ("what is dana's premium?")? Neither may depend on capital letters: agents type fast, and on phones.
// Pure, tested in test/coachRoute.test.ts. What counts as a client fact is in src/arc/clientAsk.ts.

import { forPatterns, isForeign, plainLow, splitWords } from './letters';

const words = (s: string) => new Set(s.split(/\s+/).filter(Boolean));
const plain = (q: string) => forPatterns(q).toLowerCase().replace(/\s+/g, ' ').trim();

// ---- the agent's own selling

/** The parts of selling a coach talks about, after "my" ("my opening", "my last call"). */
const MY_SELLING = /\bmy (?:(?:own|last|latest|recent|first|second|next|whole|overall|entire|cold|phone|zoom|meet|sales|previous|most recent|big|usual|average|weekly|monthly) )*(?:open(?:ing|er)?s?|intro(?:duction)?s?|clos(?:e|es|ing|er)|pitch(?:es)?|present(?:ation|ations|ing)|demo|deliver(?:y)?|tone|tonality|pace|pacing|speed|energy|voice|rapport|script|calls?|follow[- ]?ups?|explanations?|explaining|discovery|questions?|questioning|listening|transitions?|recap|performance|approach|technique|wording|language|body language|confidence|mistakes?|weak\w*|strengths?|skills?|scores?|grades?|ratings?|talk(?:ing)?(?: time| share| speed)?|film|game film|rebuttals?|responses?|handling|numbers|stats|week|month|goals?|sales|selling|close rate|closing rate|show rate|results|job)\b/;
/** Asking how something went, or for a judgement on it. */
const JUDGE = /\b(?:how(?:'s| is| was| were| did| does| do| has| good| bad| well| strong| weak| clear| confident| effective| long| fast| natural)|(?:was|is|were|did|does|has) my|rate|grade|score|critique|review|evaluate|assess|analy[sz]e|feedback|thoughts on|think (?:of|about)|improve\w*|better|wrong with|right with|work on|fix|strengthen|tighten|sharpen|mistakes?|weak\w*|strong\w*)\b/;
const BETTER = /\b(?:improv\w*|better|feedback|critique|pointers|coach me|coaching|go(?:ne|ing)? wrong|went wrong|wrong with my|differently|sharpen|(?:rate|grade|score|evaluate|assess|critique) (?:me|my|how i))\b/;
const SELF = /\b(?:i|i'm|i'd|i've|me|my|myself|we)\b/;
/** "how could I have…", "what should I have said": looking back at their own work. "How can I get Dana's address?" is not. */
const MODAL = /\b(?:could|should|would|might|can|do) (?:i|we)(?: have| 've)?(?: \w+)? (?:done|said|asked|opened|closed|handled|started|explained|answered|responded|approached|tried|changed|made|kept|slowed|do|say|try|change|handle|close|approach|open|start|explain|answer|respond|follow up|slow|build)\b/;
const HOW_I = /\bhow (?:did|do|am|was|could|can|should|would|might) (?:i|we)\b(?! (?:\w+ )?(?:find|see|look|meet|met|reach|know|spell|pronounce|contact)\b)/;
/** Verbs and words that only judge the agent ("did I rush", "was I too pushy", "where did I lose Maria"). */
const DID_I = /\b(?:did|didn't|was|wasn't|am|were|have|had|do|don't|should|could|if|how|when|where|why|because|think) (?:i|we)\b.*\b(?:too|enough|well|poorly|badly|clearly|properly|effectively|correctly|confident\w*|pushy|mess\w* up|bl(?:ow|ew)|screw\w*|rush\w*|ramble\w*|rambling|interrupt\w*|los(?:e|t|ing)|oversell|oversold|pressur\w*|listen\w*|hesitat\w*|rapport|agenda|assumptive|engag\w*|convinc\w*|persuasive|(?:ask|asked|asking) .*\bfor the (?:sale|business|close|decision|order)|ask for (?:the )?(?:sale|referrals))\b/;
/** Weaker signs, which a client fact in the same question overrules ("Did I get the right routing number from Maria?"). */
const DID_I_SOFT = /\b(?:did|didn't|was|wasn't|am|were|do) (?:i|we)\b.*\b(?:right|wrong|good|bad|okay|ok|clear|slow|fast|quick\w*|miss|missed|missing|forget|forgot|do with|handle|close)\b/;
/** "How did I explain the premium to Maria?": how they did it, so what the client's premium is doesn't matter. */
const HOW_I_SOLD = /\bhow(?:'d| (?:(?:well|clearly|smoothly|naturally|badly) )?(?:did|do|could|can|should|would|might)) (?:i|we)(?: have)? (?:\w+ )?(?:explain|present|deliver|open|close|pitch|handle|do|done|sound|come across|bring up|ask|build|introduce|start|transition|show|cover|answer|respond|word|phrase|position|sell)(?:ed)?\b/;
/** The agent's work said another way: "the opening I used", "my Maria call", "how I did", "how would you close her". */
const MY_WORK = /\b(?:the (?:opening|close|pitch|script|rebuttal|tone|approach|line|words) (?:i|we) \w+|how (?:i|we) (?:did|do|was|sounded|handled|closed|opened|explained|presented)|(?:went|go|going|goes) wrong|how would you (?:open|close|handle|approach|pitch|present|explain)|how (?:do|can|could|should|would) (?:i|we) get [\w' -]+ to|how (?:long|much|often) did (?:i|we) (?:talk|speak|listen|interrupt)|why (?:did|didn't|did not|wouldn't|won't) (?!i\b|we\b)[\w' -]+ (?:buy|sign|close|say yes|commit|go with it|move forward))\b/;
const MY_CALL_WITH = /\bhow (?:was|were|did|is) my (?:[\w'-]+ ){1,2}(?:call|presentation|opening|close|pitch|meeting|appointment)\b/;
const ASK_COACH = /^(?:please |can you |could you |will you )?(?:rate|grade|score|critique|review|evaluate|assess|analy[sz]e|coach|help me|give me (?:some )?(?:tips|advice|pointers)|tips|advice|role ?play|practice|teach me)\b/;
/** What a client said, wherever else the question goes: "What did Maria say about my opening?" is in her transcript. */
const CLIENT_SAID = /\b(?:did|does|has|didn't|hasn't) (?!i\b|we\b|my\b|you\b)[\w'-]+(?: (?!i\b|we\b)[\w'-]+)? (?:ever |also |actually |really )?(?:say|said|mention(?:ed)?|tell|told|talk(?:ed)? about|bring up|brought up)\b/;
const LOOKUP = /\b(?:when|what (?:time|day|date)|summar\w*|recap of|what happened)\b/;

/**
 * True when the agent asks about their own selling, even when a client is named: "How was my opening with Maria?",
 * "Where did I lose Dana?", "Rate my close with Maria". `fact` says the question also asks for something on file about
 * a client ("the right routing number", "her doctor"), which outweighs the softer signs.
 */
export function aboutMySelling(q: string, fact: boolean): boolean {
  const t = plain(q);
  if (CLIENT_SAID.test(t)) return false;
  const mine = MY_SELLING.test(t);
  if (mine && JUDGE.test(t) && !(fact && !/\bhow\b.*\bmy\b|\b(?:was|is|were) my\b|\b(?:rate|grade|critique|evaluate|assess|improve\w*|feedback|better)\b/.test(t))) return true;
  if (SELF.test(t) && BETTER.test(t)) return true;
  if (DID_I.test(t) || HOW_I_SOLD.test(t) || MY_WORK.test(t) || MY_CALL_WITH.test(t)) return true;
  if (/\byou (?:have )?(?:done|do|said|say|handled?|opened?|closed?)\b.*\b(?:differently|better|instead)\b/.test(t)) return true;
  if (/\bshould (?:i|we) have\b|\bcould (?:i|we) have\b|\bwould (?:i|we) have\b/.test(t)) return true;
  if (fact) return false;
  if (LOOKUP.test(t)) return false;
  return mine || MODAL.test(t) || HOW_I.test(t) || DID_I_SOFT.test(t) || ASK_COACH.test(t);
}

// ---- a client's name, without knowing who the clients are

/** Words that stand where a name could, and aren't one. */
const NOT_NAME = words(`a an the this that these those it its he she him her his hers they them their theirs i me my mine we us our ours you your yours
  who whom whose what whats which when where why how there here and or but if so than then as by in into on onto at of off to for from with without about over under up down out per via
  is are was were be been being am do does did doing done has have had having can could will would shall should may might must not no yes don't doesn't didn't isn't wasn't
  any some all each every other others another both either neither most more less least much many few several lot lots only just also even ever never still yet again already ago now
  today tonight tomorrow yesterday day days week weeks weekly weekend month months monthly year years yearly annual quarter morning afternoon evening night daily hourly time times date dates
  monday tuesday wednesday thursday friday saturday sunday january february march april june july august september october november december jan feb mar apr jun jul aug sep sept oct nov dec christmas thanksgiving
  new old last next first second third latest recent previous current past average avg total typical usual normal standard minimum maximum max min high higher highest low lower lowest big bigger small smaller good better best bad worst right wrong same different
  one two three four five six seven eight nine ten zero half
  client clients customer customers contact contacts prospect prospects lead leads person people someone somebody anyone anybody everyone everybody nobody member members policyholder policyholders insured owner payer applicant applicants couple couples family families household
  man men woman women male female males females adult adults senior seniors guy guys lady kid kids child children baby son sons daughter daughters wife wives husband husbands spouse spouses partner partners mom mother dad father parent parents brother sister friend friends
  trucker truckers driver drivers union unions worker workers teacher teachers veteran veterans smoker smokers nonsmoker nonsmokers diabetic diabetics agent agents team teams manager managers boss company companies carrier coach claude spotter dispatch globe ail liberty office home
  doctor doctors dr physician clinic hospital hospitals pharmacy pharmacies medication medications medicine medicines meds med pill pills drug drugs prescription prescriptions prescribed insulin diabetes cancer stroke asthma copd blood pressure sugar heart cholesterol health medical condition conditions surgery smoking tobacco vape vaping smoke
  draft drafts drafted premium premiums payment payments pay pays paid paying bank banks routing account accounts coverage covered cover face amount amounts insurance policy policies plan plans number numbers beneficiary beneficiaries email emails address addresses phone birthday birthdate born dob age ages height weight job jobs work works worked working employer employment income salary
  sale sales sell sells selling sold buy buys bought sign signed signing callback callbacks call calls called calling appointment appointments meeting meetings presentation presentations referral referrals quote quotes quoted price prices priced cost costs money cash value dollar dollars budget goal goals alp production commission bonus percent rate rates rating close closed closing opening pitch script objection objections rebuttal rebuttals question questions answer answers
  whole term life accident accidental death ad&d adb wop gio rider riders gold silver bronze supplemental benefit benefits final expense expenses funeral burial icm mod letter certificate application applications app questionnaire questionnaires trial trials decline declined approved group individual child
  say says said saying tell tells told mention mentioned mentions talk talked talks talking speak spoke ask asks asked asking give gives gave given get gets got getting take takes taking took taken make makes made making need needs needed want wants wanted use uses used using pick picks picked choose chose chosen have having see seen show shown know knew known find found look looks set sets change changed changes add added send sent keep kept start starts started stop stopped go goes going went come came bring brought put let help like likes think thinks thought feel felt live lives lived agree agreed decide decided
  freedom choice medicare medicaid ozempic metformin insulin nadolol gabapentin lisinopril metoprolol statin statins covid ups fedex walmart amazon teamsters lincoln heritage colonial aflac mutual omaha prudential social security
  please thanks hi hello hey ok okay sure list info information details detail record records file files notes note transcript transcripts summary recap name names thing things stuff anything something nothing everything else really actually currently usually exactly instead together around before after during since until while because between through
  myself himself herself themselves single married divorced widowed alone back page tab screen texas florida ohio georgia california tennessee
  fiance fiances fiancee fiancees resume resumes cafe cafes cliche naive nee senor senora senores senoras`);

/** An ordinary English word, so not a name by itself. */
export const isOrdinaryWord = (w: string) => NOT_NAME.has(w);
/** Ordinary words English writes with an accent. */
const BORROWED = words('fiance fiances fiancee fiancees resume resumes cafe cafes cliche naive nee senor senora senores senoras');

/** After "did", "is", "has": the word that follows a name in a question about that person. */
const DOES = words(`say said saying mention mentioned tell told talk talked bring brought take takes taking took have having had has got get getting pick picked choose chose want wanted need needed use uses used using sign signed buy bought smoke smokes smoking vape vapes pay pays paying paid
  give gave work works working live lives living like ask asked see weigh weighs on married covered name named list make makes receive received draft born sold agree agreed decide decided set do doing still currently ever already also really actually prescribed diagnosed allergic diabetic insured signed end go going think call called cover start switch change changed drink drive own keep still with`);
const AUX = words(`did does do is was were has had are will would can could should didn't didnt doesn't doesnt isn't isnt wasn't wasnt hasn't hasnt`);
const PREP = words('for about with from on of regarding re');
/** "the premium I gave to dana", but not "the best draft date to offer". */
const GIVEN_TO = words('gave given give quoted quote sold sell said explained offered showed sent told belongs');
const ACTS_ON = words('quote quoted sell sold tell told ask asked give gave call called meet met show showed offer offered write wrote text texted email emailed sign signed insure insured enroll enrolled');
/** Facts someone writes right beside a name with no 's: "dana draft date", "draft date dana". */
const BESIDE = words('draft premium doctor doctors medication medications meds coverage beneficiary beneficiaries bank payment policy birthday dob address email spouse wife husband kids job employer age height weight pharmacy phone');
/** Names that are also ordinary words or months: only where nothing but a name fits. */
const SOMETIMES = words('will april may june mark bill grant rose hope joy faith art sue dean chase rich pat young long king price case love');
const MONTHS = words('april may june');
/** Belongs to a month as easily as to a person: "April's premium", "June's sales". */
const OF_A_MONTH = words('premium premiums sales sale production alp numbers total totals goal goals average results payment payments appointments callbacks policies calls draft drafts');

/** The words in the question that stand where a client's name does, lower case. Never looks at capital letters. */
export function namesInQuestion(q: string): string[] {
  // each word with its punctuation taken off, whether it was a possessive, and whether a clause ends there
  const w = splitWords(q).map(typed => {
    const x = plainLow(typed).replace(/^ad&d\b/, 'adb');
    const end = /[,.;:!?]$/.test(x), s = x.replace(/^[^\p{L}\p{N}$]+|[^\p{L}\p{M}\p{N}']+$/gu, '');
    const poss = /'s$/.test(s) || /s'$/.test(s);
    const bare = s.replace(/'s$/, '').replace(/'$/, '');
    return { s: bare, full: s, poss, end, foreign: isForeign(typed) && !BORROWED.has(bare) };
  }).filter(x => x.s);
  const name = (i: number) => !!w[i] && /^\p{L}[\p{L}\p{M}'-]*$/u.test(w[i].s) && (w[i].foreign || (w[i].s.length > 1 && !NOT_NAME.has(w[i].full) && !NOT_NAME.has(w[i].s)));
  /** How many words the name starting here has: dana · dana lopez · maria jose ortiz. */
  const run = (i: number) => { let n = 1; while (n < 3 && !w[i + n - 1].end && name(i + n) && !DOES.has(w[i + n].s)) n++; return n; };
  const out = new Set<string>();
  const take = (i: number, n: number) => { for (let k = i; k < i + n; k++) out.add(w[k].s); };
  for (let i = 0; i < w.length; i++) {
    const x = w[i], prev = w[i - 1], fresh = !prev || prev.end;
    const sure = name(i) && (x.foreign || !SOMETIMES.has(x.s)), maybe = !sure && SOMETIMES.has(x.s);
    if (!sure && !maybe) continue;
    // dana's premium · will's doctor · dana lopez's draft date (april's premium is the month's)
    if (x.poss) {
      const what = w.slice(i + 1, i + 4).map(y => y.s);
      if (sure || !MONTHS.has(x.s) || (what.length && !what.some(y => OF_A_MONTH.has(y))) || (what[0] === 'draft' && what[1] === 'date')) take(i, 1);
      continue;
    }
    if (fresh) {
      // dana draft date · dana lopez premium · dana: draft date?
      const n = run(i);
      if (sure && (BESIDE.has(w[i + n]?.s ?? '') || w[i + n - 1].end && w[i + n])) take(i, n);
      continue;
    }
    const n = run(i), after = w[i + n], stops = w[i + n - 1].end || !after;
    // did dana mention · is dana lopez taking · who is dana? ("do top sellers write?" ends in a verb, so three words count only after is or was)
    if (AUX.has(prev.full) && (DOES.has(after?.s ?? '') && !w[i + n - 1].end || (stops && sure && (n < 3 || prev.s === 'is' || prev.s === 'was')))) { take(i, n); continue; }
    // the premium for dana · on dana lopez · what I quoted dana
    if ((PREP.has(prev.s) || (prev.s === 'to' && GIVEN_TO.has(w[i - 2]?.s ?? '')) || ACTS_ON.has(prev.s)) && (sure || n > 1 || (maybe && !MONTHS.has(x.s) && (x.s === 'will' || stops)))) {
      if (stops || n > 1 || NOT_NAME.has(after.s) || NOT_NAME.has(after.full)) { take(i, n); continue; }
    }
    // draft date dana
    if (sure && stops && (BESIDE.has(prev.s) || prev.s === 'date' && w[i - 2]?.s === 'draft')) take(i, n);
  }
  return [...out];
}
