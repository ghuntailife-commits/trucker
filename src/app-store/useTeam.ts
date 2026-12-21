'use client';
// The team settings (agents, goals, Quo, coaching, rules) and who is signed in. In the demo there is no sign-in:
// a "Viewing as" switch shows each person's screen. With the database connected, the role comes from Google sign-in.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { GOAL_FIELDS, pickGoals, cleanGoals } from '../team/goals';
import { defaultTeam, withRoster, managerMayView, type TeamSettings, type ViewerId, type AgentId, type AgentSetting, type RuleSettings, configFor } from '../team/agents';
import { loadState, saveState } from './store';
import { LIVE, db, type Person } from '../live/supabase';
import { agentSeed, storageKey } from './agentSeeds';
import type { Seed } from './agentSeeds';

const KEY = 'trucker-team-v1', VIEW = 'trucker-viewer';

/** `person`: who is signed in (live). The demo has no sign-in and remembers the "Viewing as" choice instead. */
export function useTeam(person?: Person) {
  const [team, setTeam] = useState<TeamSettings | null>(null);
  const [viewer, setViewerState] = useState<ViewerId>(person?.agent_id ?? 'george');
  useEffect(() => {
    let live = true;
    loadState<TeamSettings>(KEY).then(t => {
      if (!live) return;
      let team = t && t.v === 1 ? withRoster({ ...defaultTeam(), ...t }) : defaultTeam();
      setTeam(team);
      // live: each agent keeps their own licensed states (the team settings are the admin's to change)
      if (LIVE) db().from('kv').select('key,value').like('key', 'dispatch-lic-%').then(({ data }) => {
        if (!live || !data?.length) return;
        const lic = new Map(data.map((r: { key: string; value: unknown }) => [r.key.slice('dispatch-lic-'.length), r.value as string[]]));
        team = { ...team, agents: team.agents.map(a => (Array.isArray(lic.get(a.id)) ? { ...a, states: lic.get(a.id)! } : a)) };
        setTeam(team);
      });
      // live: each agent sets their own goals (George, 2026-12-20), saved apart from the admin's team settings
      if (LIVE) db().from('kv').select('key,value').like('key', 'dispatch-goals-%').then(({ data }) => {
        if (!live || !data?.length) return;
        const g = new Map(data.map((r: { key: string; value: unknown }) => [r.key.slice('dispatch-goals-'.length), cleanGoals(r.value)]));
        setTeam(t => (t ? { ...t, agents: t.agents.map(a => (g.has(a.id) ? { ...a, ...g.get(a.id) } : a)) } : t));
      });
      if (!person) try { const v = localStorage.getItem(VIEW); if (v && (v === 'boss' || team.agents.some(a => a.id === v))) setViewerState(v); } catch { /* */ }
    });
    return () => { live = false; };
  }, []);
  useEffect(() => { if (team) saveState(KEY, team); }, [team]);

  // live: only the admin can look at someone else's screen
  // a manager may look at anyone but the admin (George, 2026-12-14)
  const setViewer = useCallback((v: ViewerId) => {
    if (person && person.role !== 'admin' && !(person.role === 'manager' && (v === person.agent_id || (team && managerMayView(team, v))))) return;
    setViewerState(v); if (!person) try { localStorage.setItem(VIEW, v); } catch { /* */ }
  }, [person, team]);
  const setAgent = useCallback((id: AgentId, change: Partial<AgentSetting>) => {
    if (LIVE && change.states) saveState(`dispatch-lic-${id}`, change.states);
    setTeam(t => {
      if (!t) return t;
      const agents = t.agents.map(a => (a.id === id ? { ...a, ...change } : a));
      // goals are the agent's own to change (George, 2026-12-20): kept in their own row so they can save them
      if (LIVE && GOAL_FIELDS.some(f => f in change)) { const a = agents.find(x => x.id === id); if (a) queueMicrotask(() => saveState(`dispatch-goals-${id}`, pickGoals(a))); }
      return { ...t, agents };
    });
  }, []);
  /** Settings > Team > Add agent (George, 2026-11-30). */
  const addAgent = useCallback((a: AgentSetting) => setTeam(t => (t && !t.agents.some(x => x.id === a.id) ? { ...t, agents: [...t.agents, a] } : t)), []);
  const setRules = useCallback((rules: RuleSettings) => setTeam(t => (t ? { ...t, rules } : t)), []);
  const setTeamField = useCallback((change: Partial<Pick<TeamSettings, 'coachingHour' | 'coachingCopyTo' | 'twilioNumbers' | 'twilioRecord' | 'twilioNotice' | 'twilioDailyCap' | 'twilioTranscribe' | 'carrier' | 'textCarrier' | 'autoReminders' | 'treeHistory'>>) => setTeam(t => (t ? { ...t, ...change } : t)), []);
  const reset = useCallback(() => setTeam(defaultTeam()), []);

  // agents always show A to Z, in every list and picker (George, 2026-12-20)
  const sorted = useMemo(() => (team ? { ...team, agents: byName(team.agents) } : defaultTeam()), [team]);
  const me = team?.agents.find(a => a.id === viewer);
  const role = viewer === 'boss' ? 'boss' : me?.role ?? (person?.agent_id === viewer ? person.role : 'agent');
  return { ready: !!team, team: sorted, viewer, role, me, person, setViewer, setAgent, addAgent, setRules, setTeamField, reset,
    cfg: configFor(team?.rules) } as const;
}
export type Team = ReturnType<typeof useTeam>;

/** Agents in alphabetical order by name. */
export const byName = <T extends { name: string }>(list: T[]): T[] => [...list].sort((a, b) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base' }));

/** Each agent's saved lists for the Team page (log, sales, no-sales, contacts), straight from this browser. */
export async function loadAgentData(id: AgentId, now: number, tz: string): Promise<Seed> {
  const got = await loadState<Seed & { v?: number }>(storageKey(id));
  if (got && got.contacts) return { contacts: got.contacts, log: got.log ?? [], sales: got.sales ?? [], noSales: got.noSales ?? [] };
  return agentSeed(id, now, tz);
}
