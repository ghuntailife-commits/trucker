// Dialer costs by agent and by team (George, 2026-12-11: "track estimated dialer costs by user as well and by team.
// and have a running record of it"). Each day's Dispatch calls and texts per agent are counted from quo_events and
// kept in kv dispatch-costs/use:<YYYY-MM-DD> (the running record). The carriers bill the team as a whole, so each
// agent's share of the real Twilio + Telnyx bill is split by what their own calls and texts would cost at list
// prices. Pure, tested in test/costsByAgent.test.ts.

/** What one agent did through Dispatch's own numbers in a day. Quo calls and texts are on Quo's flat plan, not here. */
export interface Use { dials: number; calls: number; mins: number; texts: number; carrier: { twilio: number; telnyx: number } }
export type DayUse = Record<string, Use>;   // agent id -> use
export const blankUse = (): Use => ({ dials: 0, calls: 0, mins: 0, texts: 0, carrier: { twilio: 0, telnyx: 0 } });

/** List prices, US dollars (about; the real bill decides the split). Minutes are rounded up per call. */
export const RATES = {
  twilio: { min: 0.014 + 0.004 + 0.0025, text: 0.0083 + 0.003 },  // phone leg + browser leg + recording; text + carrier fee
  telnyx: { min: 0.007 + 0.002 + 0.002, text: 0.004 + 0.003 },
  dial: 0.002,                                                     // ringing, voicemail checks and short calls
};

export interface Row { agent_id: string | null; type: string; payload: { source?: string; carrier?: string; data?: { object?: { duration?: number } } } | null }

/** One day's usage per agent from its quo_events rows (Dispatch's own: source 'twilio', carrier Twilio or Telnyx). */
export function useFrom(rows: Row[]): DayUse {
  const out: DayUse = {};
  for (const r of rows) {
    if (!r.agent_id || r.payload?.source !== 'twilio') continue;
    const u = out[r.agent_id] ??= blankUse();
    const tel = r.payload.carrier === 'telnyx';
    if (r.type === 'call.dialed') u.dials++;
    else if (r.type === 'call.completed') {
      const secs = Number(r.payload.data?.object?.duration) || 0;
      if (secs > 0) { const m = Math.ceil(secs / 60); u.calls++; u.mins += m; u.carrier[tel ? 'telnyx' : 'twilio'] += m * RATES[tel ? 'telnyx' : 'twilio'].min; }
    } else if (r.type === 'message.sent') { u.texts++; u.carrier[tel ? 'telnyx' : 'twilio'] += RATES[tel ? 'telnyx' : 'twilio'].text; }
  }
  for (const u of Object.values(out)) { u.carrier.twilio = round(u.carrier.twilio, 4); u.carrier.telnyx = round(u.carrier.telnyx, 4); }
  return out;
}

/** What an agent's use costs at list prices. */
export const listCost = (u: Use) => u.carrier.twilio + u.carrier.telnyx + u.dials * RATES.dial;

export function addUse(a: Use, b: Use): Use {
  return { dials: a.dials + b.dials, calls: a.calls + b.calls, mins: a.mins + b.mins, texts: a.texts + b.texts,
    carrier: { twilio: a.carrier.twilio + b.carrier.twilio, telnyx: a.carrier.telnyx + b.carrier.telnyx } };
}
/** Several days added up, per agent. */
export function sumDays(days: DayUse[]): DayUse {
  const out: DayUse = {};
  for (const d of days) for (const [a, u] of Object.entries(d)) out[a] = addUse(out[a] ?? blankUse(), u);
  return out;
}

export interface AgentCost { id: string; name: string; team: string; use: Use; list: number; cost: number; share: number; perDial: number | null }

/** Each agent's part of the real carrier bill (when known) by their share of the list-price cost; else list price. */
export function split(use: DayUse, bill: number | null, names: Record<string, { name: string; team: string }>): AgentCost[] {
  const rows = Object.entries(use).map(([id, u]) => ({ id, u, list: listCost(u) })).filter(x => x.list > 0 || x.u.dials > 0);
  const total = rows.reduce((s, x) => s + x.list, 0);
  return rows.map(({ id, u, list }) => {
    const share = total > 0 ? list / total : 0;
    const cost = round(bill != null && total > 0 ? bill * share : list, 2);
    return { id, name: names[id]?.name ?? id, team: names[id]?.team ?? 'No team', use: u, list: round(list, 2), cost, share, perDial: u.dials ? round(cost / u.dials, 3) : null };
  }).sort((a, b) => b.cost - a.cost);
}

/** Teams: the agent at the top of each lead chain names the team (George's team, Braga's team...). */
export function teamNames(agents: { id: string; name: string; leadId?: string | null }[]): Record<string, { name: string; team: string }> {
  const byId = new Map(agents.map(a => [a.id, a]));
  const leads = new Set(agents.map(a => a.leadId).filter(Boolean) as string[]);
  const top = (id: string) => { let a = byId.get(id); for (let i = 0; a?.leadId && byId.has(a.leadId) && i < 10; i++) a = byId.get(a.leadId); return a; };
  return Object.fromEntries(agents.map(a => {
    const t = top(a.id);
    const team = t && (t.id !== a.id || leads.has(a.id)) ? `${t.name.split(' ')[0]}'s team` : 'No team';
    return [a.id, { name: a.name, team }];
  }));
}

export interface TeamCost { team: string; agents: number; dials: number; mins: number; texts: number; cost: number; share: number }
export function byTeam(rows: AgentCost[]): TeamCost[] {
  const m = new Map<string, TeamCost>();
  for (const r of rows) {
    const t = m.get(r.team) ?? { team: r.team, agents: 0, dials: 0, mins: 0, texts: 0, cost: 0, share: 0 };
    t.agents++; t.dials += r.use.dials; t.mins += r.use.mins; t.texts += r.use.texts; t.cost = round(t.cost + r.cost, 2); t.share += r.share;
    m.set(r.team, t);
  }
  return [...m.values()].sort((a, b) => b.cost - a.cost);
}

function round(v: number, d: number) { const f = 10 ** d; return Math.round(v * f) / f; }
