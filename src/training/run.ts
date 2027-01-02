// Presentation run-through (George, 2027-01-01): all 12 parts, Opening to DocuSign, against the clock.
// The parts, what each is for and a line to say come from Coaching (src/coach/library.ts), so both teach the same thing.
import { PRES_STAGES, type PresStage } from '../meet/present';

/** Minutes for each part, adding up to the 20 the Opening line promises. A starting target, not a rule. */
export const TARGET_MIN: Record<PresStage, number> = {
  'Opening': 2, 'Grab your letter': 1, 'Letter recap': 1.5, 'About Globe Life': 1.5, 'No-cost benefits': 2, 'Catch-up program': 1.5,
  'Freedom of Choice certificate': 1.5, 'Whole life vs term': 2, 'Qualifying information': 2, 'Benefit plans': 2.5, 'Health questions': 1.5, 'DocuSign': 1,
};
export type RunMode = 'full' | 'quick' | 'one';
/** Quick: the key line of every part, about 20 seconds each. */
export const targetSecs = (stage: PresStage, mode: RunMode) => (mode === 'quick' ? 20 : Math.round(TARGET_MIN[stage] * 60));
export const stagesFor = (mode: RunMode, one?: PresStage): PresStage[] => (mode === 'one' && one ? [one] : [...PRES_STAGES]);
export const isStage = (x: unknown): x is PresStage => (PRES_STAGES as readonly string[]).includes(String(x));

export interface Part { stage: PresStage; said: string; secs: number }
export interface PartGrade { stage: PresStage; score: number; note: string }
export interface RunCard { score: number; worked: string; fix: string; line: string; parts: PartGrade[] }
export function cleanParts(x: unknown): Part[] {
  const seen = new Set<string>();
  return (Array.isArray(x) ? x : []).filter(p => isStage(p?.stage) && !seen.has(p.stage) && seen.add(p.stage)).slice(0, 12)
    .map(p => ({ stage: p.stage as PresStage, said: String(p.said ?? '').replace(/\s+/g, ' ').trim().slice(0, 6000), secs: Math.round(Math.min(3600, Math.max(0, Number(p.secs) || 0))) }));
}
/** Too long or too short against the target, in words. Within a third either way is fine. */
export function pace(secs: number, target: number): 'short' | 'good' | 'long' { return secs < target * 0.67 ? 'short' : secs > target * 1.33 ? 'long' : 'good'; }
export const clock = (secs: number) => `${Math.floor(secs / 60)}:${String(Math.floor(secs % 60)).padStart(2, '0')}`;
