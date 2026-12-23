# Spotter knowledge workshop

This branch (`spotter-knowledge`) is where training material for Spotter, the
Coaching tab and Rebuttals is collected and worked on. It is kept apart from
Dispatch releases on purpose: nothing here is merged into `main` or deployed
as part of software work.

## Folders

- `catalog.md` - every training, where it came from, and how far along it is.
- `transcripts/` - full word-for-word transcripts with time marks.
- `drafts/` - what we pull out of each transcript for George to review:
  sales tips for Spotter, rebuttal candidates, and coaching card ideas.

## Where approved material goes

| Kind | Lives in | Agents see it |
| --- | --- | --- |
| Spotter sales tips / workshop notes | Dispatch live data (Spotter sources, `u:` parts) | As soon as it is saved, no release needed |
| Rebuttals | Dispatch live data (Rebuttals list) | As soon as it is saved |
| Coaching cards | Code (`src/coach/benchmarks.ts`) | Only after a Dispatch release George approves |

## Rules (from George)

- Underwriting answers come only from the ARCbot library and George's rulings.
  Trainings are sales tips only; never let a training decide an underwriting
  question.
- Spotter gives only saved rebuttals. Drafts are marked "not approved yet".
- Spotter never names George; credit "Dispatch / our team".
- Say "contacts", never "leads", in anything agents see.

## Routine for a new training

1. Get the video (Drive link or file) and transcribe it with Dispatch's
   training video tool, or a transcript George supplies.
2. Save the transcript in `transcripts/` and add a row to `catalog.md`.
3. Write `drafts/<name>.md`: sales tips, rebuttals (word for word), coaching
   card ideas with the source and time mark.
4. George reviews. Approved items are loaded into Spotter / Rebuttals, and
   coaching cards go out with the next Dispatch release he approves.
