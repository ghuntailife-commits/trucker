// Health questions panel (George, 2026-12-14): the agent keeps it open beside Google Meet and taps what the client
// says (build, tobacco, conditions, medications). Spotter reads its guides and says the likely class (Standard, Trial,
// Decline), why, with the source, and which questionnaires to fill. Pure parts here; the route is /api/arc/precheck.
import { QFORMS } from '../forms/questionnaires';

export interface HealthCond { id: string; name: string; ask: string; forms: string[]; words: string }
/** The conditions agents tap, each with what to ask next and the questionnaire it usually needs. */
export const HEALTH_CONDS: HealthCond[] = [
  { id: 'bp', name: 'High blood pressure', ask: 'Diagnosed when? Hospitalized for it? Last reading?', forms: ['bp'], words: 'high blood pressure hypertension' },
  { id: 'diabetes', name: 'Diabetes', ask: 'Diagnosed when? Insulin, or mg of pills a day? Hospitalized? Last blood sugar?', forms: ['diabetic'], words: 'diabetes diabetic A1C insulin' },
  { id: 'heart', name: 'Heart attack or stents', ask: 'When? Any since?', forms: ['heart'], words: 'heart attack stent bypass coronary' },
  { id: 'afib', name: 'AFib or irregular heartbeat', ask: 'On a blood thinner? Pacemaker?', forms: ['heart'], words: 'atrial fibrillation afib irregular heartbeat' },
  { id: 'chf', name: 'Heart failure', ask: 'When diagnosed?', forms: ['heart'], words: 'congestive heart failure chf' },
  { id: 'murmur', name: 'Heart murmur', ask: 'Any treatment?', forms: ['murmur'], words: 'heart murmur' },
  { id: 'stroke', name: 'Stroke or TIA', ask: 'When? Any lasting effects?', forms: ['heart'], words: 'stroke tia mini stroke' },
  { id: 'cancer', name: 'Cancer or tumor', ask: 'What kind? When did treatment end?', forms: ['cancer'], words: 'cancer tumor chemotherapy radiation' },
  { id: 'copd', name: 'COPD or emphysema', ask: 'Oxygen? Still smoking?', forms: ['respiratory'], words: 'copd emphysema chronic bronchitis oxygen' },
  { id: 'asthma', name: 'Asthma or sleep apnea', ask: 'Inhaler only? CPAP?', forms: ['respiratory'], words: 'asthma sleep apnea inhaler cpap' },
  { id: 'kidney', name: 'Kidney disease', ask: 'Stage? Dialysis?', forms: ['kidney'], words: 'kidney renal dialysis' },
  { id: 'digestive', name: 'Liver, hepatitis or digestive', ask: 'Which one? When?', forms: ['digestive'], words: 'liver hepatitis cirrhosis crohn colitis digestive' },
  { id: 'mental', name: 'Depression, anxiety or bipolar', ask: 'Meds? Ever hospitalized?', forms: ['depression'], words: 'depression anxiety bipolar schizophrenia mental' },
  { id: 'seizure', name: 'Seizures or epilepsy', ask: 'Last seizure? Meds?', forms: ['seizure'], words: 'seizure epilepsy' },
  { id: 'back', name: 'Back or joint problems', ask: 'Surgery? Disability?', forms: ['back'], words: 'back joint arthritis disability' },
  { id: 'drugs', name: 'Drug use', ask: 'What, and when last?', forms: ['drug'], words: 'drug use marijuana cocaine opioid' },
  { id: 'alcohol', name: 'Alcohol treatment', ask: 'When? Sober since?', forms: ['alcohol'], words: 'alcohol treatment rehab' },
  { id: 'arrest', name: 'DUI or arrest', ask: 'When? Probation?', forms: ['arrest'], words: 'dui arrest felony probation' },
];

export interface HealthAnswers {
  ft: string; inch: string; lb: string; age: string; sex: '' | 'male' | 'female';
  tobacco: '' | 'yes' | 'no';
  conds: string[];                       // HEALTH_CONDS ids
  details: Record<string, string>;       // what the client said about each condition
  meds: string[];
  other: string;
}
export const blankHealth = (): HealthAnswers => ({ ft: '', inch: '', lb: '', age: '', sex: '', tobacco: '', conds: [], details: {}, meds: [], other: '' });
export const hasAnswers = (a: HealthAnswers) => !!(a.lb || a.tobacco || a.conds.length || a.meds.length || a.other.trim());

export type Level = 'ok' | 'trial' | 'decline' | 'ask';
export interface PrecheckReason { level: Level; title: string; detail: string; sources: number[] }
export interface Precheck { cls: 'Standard' | 'Trial' | 'Decline' | 'Need more info'; summary: string; reasons: PrecheckReason[]; forms: string[]; ask: string[] }

/** The answers written out for Claude (and for the contact's notes). */
export function healthText(a: HealthAnswers): string {
  const lines: string[] = [];
  const inches = Number(a.ft) * 12 + Number(a.inch || 0);
  if (inches > 0 || a.lb) lines.push(`Build: ${a.ft || '?'}'${a.inch || 0}" , ${a.lb || '?'} lb${inches > 0 ? ` (${inches} inches)` : ''}`);
  if (a.age || a.sex) lines.push(`Age/sex: ${[a.age && `age ${a.age}`, a.sex].filter(Boolean).join(', ')}`);
  if (a.tobacco) lines.push(`Tobacco or nicotine in the last 12 months: ${a.tobacco}`);
  for (const id of a.conds) {
    const c = HEALTH_CONDS.find(x => x.id === id);
    if (c) lines.push(`${c.name}${a.details[id]?.trim() ? `: ${a.details[id].trim()}` : ''}`);
  }
  if (a.meds.length) lines.push(`Medications: ${a.meds.join(', ')}`);
  if (a.other.trim()) lines.push(`Other: ${a.other.trim()}`);
  return lines.join('\n');
}

/** Words to search the guides with: every condition, medication and the build. */
export function healthSearches(a: HealthAnswers, medWords: string): string[] {
  const out = a.conds.map(id => HEALTH_CONDS.find(x => x.id === id)?.words ?? '').filter(Boolean);
  if (a.conds.length > 1) out.push(`${a.conds.map(id => HEALTH_CONDS.find(x => x.id === id)?.name ?? '').join(' ')} combination together automatic trial`);
  if (medWords.trim()) out.push(medWords);
  if (a.other.trim()) out.push(a.other);
  if (a.lb) out.push('height weight build chart decline');
  if (a.tobacco === 'yes') out.push('tobacco nicotine rates');
  return out;
}

export const formsList = () => QFORMS.map(f => `${f.id} = ${f.title}`).join('; ');

export const PRECHECK_SYSTEM = `You are Spotter, the underwriting assistant inside Dispatch for American Income Life (AIL) agents.
An agent is on a presentation and has tapped in what the client told them. Using ONLY the numbered passages from the team's guides
(underwriting guides, the automatic trial list, the build chart, George's rulings), say the likely class for the whole application.
George's rulings and answers win over the guides when they differ. Combinations matter: check whether two conditions together
change the class (check the multiple-impairment rules), and check age rules (for example older applicants on prescriptions).
Include face amount or rider limits the guides give for these conditions in the reason's detail.
Classes: Standard (regular policy), Trial (automatic trial / graded), Decline, or Need more info (a missing detail would decide it).
Reasons: one per condition, medication, the build, and any combination rule. Level ok, trial, decline, or ask (needs a detail).
Cite the passage numbers each reason rests on. Never invent a rule; if the passages don't cover something, give that reason level "ask"
and say the guides don't cover it. forms: the questionnaire ids this client needs, from this list only: {FORMS}.
ask: up to 4 short questions the agent should still ask the client.
Reply with JSON only: {"cls":"Trial","summary":"one sentence","reasons":[{"level":"trial","title":"short","detail":"the rule in one or two sentences","sources":[1]}],"forms":["bp"],"ask":["..."]}`;

const CLS = ['Standard', 'Trial', 'Decline', 'Need more info'] as const;
const LEVELS: Level[] = ['ok', 'trial', 'decline', 'ask'];

export function parsePrecheck(raw: string, nSources: number): Precheck | null {
  const m = raw.match(/\{[\s\S]*\}/);
  if (!m) return null;
  let v: Record<string, unknown>;
  try { v = JSON.parse(m[0]); } catch { return null; }
  const cls = CLS.find(c => c.toLowerCase() === String(v.cls ?? '').toLowerCase());
  if (!cls) return null;
  const ids = new Set(QFORMS.map(f => f.id));
  const reasons = (Array.isArray(v.reasons) ? v.reasons : []).flatMap(r => {
    const o = r as Record<string, unknown>;
    const level = LEVELS.find(l => l === o.level) ?? 'ask';
    if (typeof o.title !== 'string') return [];
    const sources = (Array.isArray(o.sources) ? o.sources : []).map(Number).filter(n => Number.isInteger(n) && n >= 1 && n <= nSources);
    return [{ level, title: o.title.slice(0, 120), detail: String(o.detail ?? '').slice(0, 600), sources }];
  });
  const order: Record<Level, number> = { decline: 0, trial: 1, ask: 2, ok: 3 };
  reasons.sort((a, b) => order[a.level] - order[b.level]);
  return {
    cls, summary: String(v.summary ?? '').slice(0, 300), reasons,
    forms: [...new Set((Array.isArray(v.forms) ? v.forms : []).map(String).filter(f => ids.has(f)))],
    ask: (Array.isArray(v.ask) ? v.ask : []).map(String).filter(Boolean).slice(0, 4),
  };
}

/** The questionnaires the tapped conditions usually need, before Spotter answers. */
export const formsFor = (a: HealthAnswers) => [...new Set(a.conds.flatMap(id => HEALTH_CONDS.find(x => x.id === id)?.forms ?? []))];
