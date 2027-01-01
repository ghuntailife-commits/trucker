// One entry per tracked requirement. A response stays open until an answer is
// recorded. A check-back is a reminder, never a new deadline from home office.
import type { RequiredAction } from './actions';
import { dayText, daysBetween } from './basics';
import { KINDS } from './doc';
import { dueText, type Pilot, type Row } from './view';

export type WorkKind = 'mod' | 'note' | 'other';
export type Work = {
  key: string; kind: WorkKind; label: string; name: string; text: string; next: string;
  day: string | null; timing: string; urgent: boolean; waiting: boolean;
  task?: Row; preview?: RequiredAction;
};
export function isRequirement(a: RequiredAction) {
  return a.source === 'Impact review' && a.key.startsWith('impact|') &&
    (a.name === 'MODs' || /\bsales notes?\b/i.test(a.title));
}

export function buildWorklist(p: Pilot, checks: RequiredAction[]) {
  const open: Work[] = [], waiting: Work[] = [];
  for (const task of [...p.todo, ...p.waiting]) {
    // A saved task lives here. A generated ICM check lives in Reconcile.
    if (task.kind === 'icm' || !task.item) continue;
    const { item, name, key, due, text } = task;
    const pending = item.state === 'waiting', check = pending && item.reply?.check;
    const kind = item.kind === 'mod' ? 'mod' : ['note','underwriter','form'].includes(item.kind) ? 'note' : 'other';
    const remind = check && (!due || check < due);
    const day = remind && check ? check : due;
    const late = day ? daysBetween(day, p.today) : 0;
    const timing = remind && day ? (late > 0 ? 'Check overdue' : late === 0 ? 'Check today' : 'Check ' + dayText(day)) :
      due ? dueText(due, p.today) : pending ? 'Awaiting reply' : 'No due date';
    const next = pending && item.reply ? task.next + (remind && due ? ' · ' + 'due ' + dayText(due) : ' · replied ' + dayText(item.reply.day))
      : task.warn || task.next;
    const row: Work = { kind, key, task, name, text, next, day, timing, waiting: pending, urgent: !!day && day <= p.today,
      label: kind === 'mod' ? 'MOD' : item.kind === 'form' ? 'Questionnaire' : kind === 'note' ? 'Sales note' : KINDS[item.kind].label };
    if (pending) waiting.push(row);
    if (!pending || row.urgent || task.warn) open.push(row);
  }
  // Masked source entries cannot safely be merged with a Dispatch sale.
  for (const preview of checks.filter(isRequirement)) {
    const mod = preview.name === 'MODs';
    open.push({ key: preview.key, preview, name: preview.policy || 'Unmatched', kind: mod ? 'mod' : 'note',
      text: preview.title, label: mod ? 'MOD' : 'Sales note', next: preview.next,
      day: null, timing: 'Verify in Impact', urgent: false, waiting: false });
  }
  const order = (x: Work) => x.urgent ? 0 : x.kind !== 'other' && (!x.day || daysBetween(p.today,x.day) <= 2) ? 1 : 2;
  const compare = (a: Work,b: Work) => order(a) - order(b) || (a.day ?? '9999').localeCompare(b.day ?? '9999') || a.name.localeCompare(b.name);
  return { open: open.sort(compare), waiting: waiting.sort(compare),
    checks: checks.filter(a => !a.task && !isRequirement(a)) };
}
