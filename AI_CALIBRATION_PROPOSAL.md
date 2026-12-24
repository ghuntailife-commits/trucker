# AI Calibration workspace proposal

Dec 23, 2026 · Claude

Build the review screen first and nothing else: George reads a call, answers six questions, locks the answers, then sees what the AI said. That one loop produces every number the rest of the plan needs, at no AI cost, in about 12 minutes for five calls.

## Assessment

The plan is sound. Blind review, separate standing per behavior, and keeping accuracy apart from sales impact are the three parts that make the numbers trustworthy, and they are built into the prototype. These are the changes I recommend.

| Your plan | What I’d do | Why |
| --- | --- | --- |
| You mark each result as a false positive, a miss and so on | Dispatch works it out from your answer and the AI’s | Fewer clicks, and the scoring can’t drift |
| All 31 behaviors at once | Six per pass, starting with the ones that decide whether an appointment was really set | 31 answers a call is about 7 minutes. Six is about 2.5 |
| Filter a blind batch by what the AI said | Mix other calls in and don’t say which are which | Knowing why a call was picked gives away the answer |
| Score the calls already analyzed | Use them for practice and comparison only, never the final test | We tuned the rules after seeing results from them |
| Unknowns reported as a rate | Also show how many real ones were found when “couldn’t tell” counts as a miss | A model can look accurate by refusing the hard calls |
| Give every correction a category | Ask only when you and the AI disagree, and keep it optional | Most answers will agree |

I also added these:

- **Clicking a line answers the question.** One click records “it happened” and the evidence together.
- **A bias check.** It compares how often you agree with the AI when you judge first and when you see its answer first.
- **A regression alarm that ignores luck.** It appears only when a worse result is unlikely to be chance.

## Pages and navigation

One item in the sidebar, visible only to George, with four tabs.

| Tab | Answers | Main action |
| --- | --- | --- |
| Overview | Where was I, and which behaviors can be trusted? | Pick up at the next call |
| Review | What happened on this call? | Answer, lock, compare |
| Accuracy | Where does the AI go wrong? | Click a number to see the calls behind it |
| Versions | Did the last change help or hurt? | Click a bar to see the calls that changed |

Review has the three panels you described: calls on the left, transcript in the center, questions on the right. Focus hides the list. On a phone the transcript fills the screen and one question at a time sits at the bottom, within thumb reach.

## Reviewing and correcting a call

1. Start a batch: 5, 10, 20 or any number. Choose blind or assisted, and random calls or calls picked to find examples.
2. Read or play the call. The AI’s answers, its evidence and whether they showed are not sent to the screen at all until you lock.
3. Answer six questions: it happened, it didn’t, unsure, not enough to tell, or doesn’t apply. Click the lines that show it.
4. Lock. Your first answers can’t be changed or undone after that.
5. Compare. Both sets of evidence are marked on the transcript, and anything you disagree on opens first.
6. If you want, say what went wrong, add a note, or change your mind. A later answer is saved beside the first one, and the first one is what’s scored.

Everything works from the keyboard, saves as you go, and resumes where you stopped.

## Data design and access

Reviews can’t go in the storage Dispatch uses for everything else. Today a manager can read all of it, and so could any future admin. They need their own tables that only the Dispatch server can open, the same way coaching assignments already work. The server then checks for George by name, not for the admin role.

Three tables are enough for the first version:

| Table | One row is | Holds |
| --- | --- | --- |
| `cal_predictions` | One AI answer for one behavior on one call | Call fingerprint, transcript revision, model, prompt version, evidence-rule version, yes / no / unknown, line numbers |
| `cal_batches` | One batch | Blind or assisted, how calls were picked, the seed, the behaviors and definition versions, which calls |
| `cal_reviews` | One judgment | Batch, call fingerprint, transcript revision, behavior, your answer, line numbers, optional reason and note, first or later answer, reviewer, time |

- **Nothing is overwritten.** The database refuses edits to predictions and reviews. A changed mind is a new row.
- **No words from calls are stored.** Rows hold line numbers and a fingerprint of the transcript. The words are read from the call record Dispatch already keeps, only while you’re looking.
- **Changed transcripts are caught.** If the fingerprint or the behavior’s definition no longer matches, the review leaves the scores and is marked to look at again.
- **Notes are the one risk.** You could type a name. The box says not to, phone numbers are stripped, and notes are left out of every export.
- **Deletion.** Delete a call and its reviews together, or clear everything. Judgments are kept until you say otherwise, and notes for 12 months.
- **Truckers rules still apply.** The server runs the same eligibility checks as Show Patterns before a call can enter a batch, and again when you open it.

**One gap to know about:** the 41 real AI answers from the paid check were saved on George’s PC, not in Dispatch. Bringing them in is a one-time import of answers and line numbers, with no call text. It needs your approval.

## Validation method

Every call belongs to one of three groups, chosen once and never changed.

| Group | Used for | Can we look at mistakes? |
| --- | --- | --- |
| Development | Improving prompts and rules | Yes, freely |
| Validation | Comparing one version with another | Yes, but each look uses it up a little |
| Final test | One last check before you consider a behavior | No, only the final score |

- **No leaks between groups.** Calls are assigned by household, so one family’s calls stay together. Near-identical transcripts are kept together too.
- **The 41 analyzed calls go in development and validation.** The final test uses calls no version has been tuned on.
- **Only blind reviews of random calls set a behavior’s standing.** Picked examples and assisted reviews get their own scores.
- **Consistency check.** About one call in ten comes back weeks later without saying so. If you disagree with yourself often, the definition needs work before the AI does.
- **Versions are compared on the same calls.** Each finding is improved, worse, unchanged, stopped answering (was right, now can’t tell) or wrong and now unknown, judged by your saved answers. Worse and stopped answering both count toward a regression.
- **Sales impact is a separate report, later.** It uses only behaviors you’ve approved, shows sample sizes and ranges, and counts calls that were skipped. Moved contacts matter most: at least 8 of the 9 skipped in the paid check were no-shows. It can show that a behavior goes along with better show rates, not that it causes them.

## Readiness rules

The current gate stays exactly as it is: right at least 85% of the time when it says yes, finds at least 80% of real ones, at most 20% unknown, at most 10% wrong evidence, and at least 20 real examples each way that the AI gave an answer on. A “couldn’t tell” is not an example, the same as in `showValidation.ts`. I propose a second step on top, because 20 examples can pass by luck.

| Step | Answered examples each way | Also needs | Standing |
| --- | --- | --- | --- |
| Current gate | 20 | 85% / 80% / 20% / 10% | Under validation |
| Provisional second step | 30, from the final test | Low end of the 95% range at least 75% for “right when it says yes”, and 70% for “finds real ones” both as it is and with every “couldn’t tell” counted as a miss | Ready for consideration |
| Your decision |  | You approve that version of that behavior | Approved for use |

The odds that a behavior which truly finds only some of the real ones would still pass the “finds real ones” test:

| It truly finds | Current gate, 20 examples | With the second step, 30 examples |
| --- | --- | --- |
| 70% | 24% | 3% |
| 75% | 41% | 10% |
| 80% | 63% | 26% |
| 90% | 96% | 82% |
| 95% | 100% | 98% |

The second step is strict. On the “right when it says yes” test, a behavior that is truly right 90% of the time passes only 41% of the time with 30 yeses from the AI, so aim for 50 when a behavior is close. These odds treat each test alone, assume calls are independent and assume no “couldn’t tell”. With any, the second step is stricter than shown.

**The final test is one official check.** It is set before the first review: one AI version, at least 60 people picked at random, one call each, nobody ever reviewed before in any batch. Every answer is blind. There is no score until the last answer is locked, so nobody can stop early on a good run. If the blind is broken, or someone in it had been seen, the whole check is void. Once its results are seen, those people can’t be the final test of the next version. (Corrected 2026-12-24 after Codex’s review.)

**Rare behaviors take many calls.** One that happens on half of calls needs about 60 random calls to reach 30 each way. One that happens on a tenth needs about 300. Those should wait, or be scored from a mix of picked and random calls that is weighted back to normal, which I’d add in phase 3.

With 31 behaviors, a few will look good by chance. That’s why the final test uses fresh calls. No number ever turns anything on.

## Cost and storage

Reviewing is free, because it uses saved AI answers. Money is spent only when calls go to the AI, at about 1.3 cents a call in the paid check (41 calls, about $0.52).

| Item | Estimate |
| --- | --- |
| Reviewing, scoring, comparing saved versions | $0 |
| AI answers for 60 new calls | about $0.80 |
| Trying a new version on 100 reviewed calls | about $1.30 |
| Storage for 1,000 calls, six behaviors, two versions | under 15 MB |
| Your time for 60 calls at six behaviors | about 2.5 hours, or 12 days at 12 minutes |

The time is my guess until your first real batch is timed. The storage figure allows about 700 bytes a row with indexes. No new service is needed, and audio plays from the recordings Dispatch already links to.

Every paid run would show the number of calls and the estimate, ask for your yes, and stop at your limit.

## Phases

| Phase | What you get | Needs from you |
| --- | --- | --- |
| 0. Prototype (built) | Every screen on made-up calls | Your notes, and Codex’s review |
| 1. First real reviews | Blind and assisted review of George’s own Truckers calls, six behaviors, simple scores per behavior, delete controls | #26 passed by Codex, new private tables, import of the 41 saved answers, a release |
| 2. Dashboard and versions | Accuracy with drill-down, version comparison, standing per behavior, changed-transcript checks | Approval of the readiness rules |
| 3. Final test and more behaviors | Protected test calls, hidden repeats, weighted scoring for rare behaviors, asking for paid runs from the page | A spending limit for each run |
| 4. Sales impact and other AI | Show-rate comparisons for approved behaviors, then presentations and objections | A separate go-ahead for each |

Phase 1 depends on #26 for the behaviors, evidence rules and eligibility checks. It doesn’t touch the Production dashboard.

## Decisions for George

- [ ] Build phase 1 as scoped above, once Codex has reviewed the prototype?
- [ ] Start with these six: client accepts a time, client repeats the time, agent repeats the agreed time, agent checks attendance, client commits, final recap?
- [ ] Accept the second readiness step (30 each way, 75% and 70% low ends)?
- [ ] Keep judgments until you delete them, and notes for 12 months?
