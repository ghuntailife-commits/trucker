// Questions ARC's guides don't answer go to George (George, 2026-12-12, idea 6). His answer goes back to the agent and
// becomes one of ARC's sources, so the next agent who asks gets it. Kept in kv 'dispatch-arc-asks', one part per question.
export const ASKS_KEY = 'dispatch-arc-asks';
export interface ArcAsk { id: string; q: string; agent: string; at: number; draft?: string; answer?: string; answeredAt?: number }
/** George's answers as ARC sources (part 'g:<id>' of the sources key; an import of the notebook never clears them). */
export const answerDoc = (a: ArcAsk) => ({ title: `George's answers: ${a.q.slice(0, 80)}`, text: `Question from the field: ${a.q}\nGeorge's answer: ${a.answer ?? ''}` });
