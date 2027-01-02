// Made-up practice for the demo (no sign-in): one record per demo agent, all invented.
import { addLog, emptyRecord, latch, signOff, startPath, tickStep, type Kind, type TrainRecord, type TrainSettings } from './record';
import { rng } from './sprint';

const H = 3_600_000, DAY = 24 * H;
const FIX: Record<Kind, string> = {
  call: 'Offer two times sooner, before they ask how long it takes.', sprint: 'End each answer with a question.', run: 'Ask one question in every part.',
  rules: '', eapp: 'You missed the diabetes questionnaire.', warmup: '',
};
const LABEL: Record<Kind, string[]> = {
  call: ['Booking call, busy', 'Callback, skeptical', 'No-show, friendly', 'Referral, already covered'], sprint: ['9 answered', '7 answered'], run: ['Quick, all 12 parts', 'Full presentation'],
  rules: ['8 situations'], eapp: ['Family of four, dad has diabetes', 'Healthy and single'], warmup: ['Warm-up'],
};
/** n: which demo agent. 0 steady, 1 new and climbing, 2 has gone quiet, 3 ready for sign-off, then repeats. */
export function demoRecord(n: number, s: TrainSettings, now: number): TrainRecord {
  const r = rng(n + 11), kind = n % 4; let rec = emptyRecord();
  if (kind === 1) rec = startPath(rec, 'george', now - 9 * DAY);
  if (kind === 3) rec = startPath(rec, 'george', now - 21 * DAY);
  const days = kind === 2 ? [24, 22, 19, 16, 13] : kind === 1 ? [8, 7, 6, 5, 2, 1] : [18, 15, 14, 11, 10, 9, 8, 7, 4, 3, 2, 1];
  days.forEach((d, i) => {
    const at = now - d * DAY + Math.floor(r() * 3 * H), lift = (i / days.length) * (kind === 1 ? 4 : kind === 2 ? 0 : 2.5);
    (['warmup', 'call', 'sprint', 'rules', 'run', 'eapp'] as Kind[]).forEach((k, j) => {
      if (k !== 'warmup' && (i + j) % (kind === 3 ? 2 : 3)) return;
      const base = k === 'rules' ? 8 : kind === 3 ? 7.4 : kind === 1 ? 4 : 6;
      rec = latch(addLog(rec, { at: at + j * 600_000, kind: k, label: LABEL[k][(i + n) % LABEL[k].length], score: k === 'warmup' ? null : Math.min(10, Math.round((base + lift + r() * 1.2) * 10) / 10), fix: FIX[k], secs: 200 + Math.floor(r() * 400) }), s.steps);
    });
  });
  if (kind === 1) rec = tickStep(rec, s.steps, 'licensed', true, 'george', now - 9 * DAY) ?? rec;
  if (kind === 3) {
    for (const st of s.steps) if (st.phase !== 'Live') {
      if (!st.need) rec = tickStep(rec, s.steps, st.id, true, 'george', now - 2 * DAY) ?? rec;
      else for (let i = 0; i < st.need.count; i++) rec = latch(addLog(rec, { at: now - DAY + i * 60_000, kind: st.need.kind, label: LABEL[st.need.kind][0], score: st.need.kind === 'warmup' ? null : 9, fix: FIX[st.need.kind], secs: 300 }), s.steps);
    }
    if (n > 4) rec = signOff(rec, true, 'george', 'Ready. Start with callbacks.', now - DAY) ?? rec;
  }
  return rec;
}
