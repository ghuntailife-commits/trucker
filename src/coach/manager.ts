import { notAPresentation, type PresRow, PRES_STAGES } from '../meet/present';
export type Meeting = PresRow & { agentId: string };
export function reviewFor(agentId: string, rows: Meeting[], start: number, now: number) {
  const seen = new Set<string>();
  const meetings = rows
    .filter(
      (r) =>
        r.agentId === agentId &&
        r.at >= start &&
        r.at <= now &&
        r.tags?.kind === 'presentation' &&
        !notAPresentation(r.note, r.tags),
    )
    .sort((a, b) => b.at - a.at)
    .filter((r) => {
      const key = r.doc || r.id;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  const stages = PRES_STAGES.map((stage) => {
    const examples = meetings.flatMap((m) => {
      const x = m.tags?.stages?.find((s) => s.stage === stage);
      return x?.covered && x.score >= 1 && x.score <= 5 ? [{ meeting: m, score: x.score, note: x.note }] : [];
    });
    const low = examples.filter((x) => x.score <= 3);
    return { stage, examples, low, avg: examples.reduce((n, x) => n + x.score, 0) / (examples.length || 1) };
  }).filter((x) => x.examples.length >= 3);
  const focus = stages
    .filter((x) => x.low.length >= 2 && x.avg < 4)
    .sort((a, b) => a.avg - b.avg || b.low.length - a.low.length)[0];
  const strong = stages.filter((x) => x.avg >= 4).sort((a, b) => b.avg - a.avg)[0];
  return {
    meetings,
    focus,
    strong,
    scored: stages.length > 0,
    sold: meetings.filter((m) => m.tags?.presOutcome === 'Sold').length,
  };
}
