// Team tree on Results > Team (George, 2026-12-21): who is under whom, colored by rank, with each person's submitted
// ALP for a production month and their whole team's total. Past months use the tree as it stood then when Dispatch
// recorded it (TeamSettings.treeHistory); before that, today's tree.
import type { AgentSetting, Rank, TreeShape } from './agents';

export const RANK_ORDER: Record<Rank, number> = { RGA: 0, MGA: 1, GA: 2, SA: 3, AGT: 4 };
export const monthKey = (y: number, m: number) => `${y}-${String(m).padStart(2, '0')}`;

/** Today's tree: every active person's leader and rank (AGT when unset). */
export function shapeOf(agents: AgentSetting[]): TreeShape {
  const out: TreeShape = {};
  for (const a of agents) if (a.active && !a.removedAt) out[a.id] = { lead: a.leadId ?? null, rank: a.rank ?? 'AGT' };
  return out;
}
export function sameShape(a: TreeShape | undefined, b: TreeShape): boolean {
  if (!a) return false;
  const ka = Object.keys(a), kb = Object.keys(b);
  return ka.length === kb.length && kb.every(k => a[k] && a[k].lead === b[k].lead && a[k].rank === b[k].rank);
}

export interface TreeNode { id: string; name: string; rank: Rank; own: number | null; prev: number | null; team: number; people: number; children: TreeNode[] }

/** Builds the tree for the people shown. Someone whose leader isn't shown hangs under the nearest shown leader above,
 *  or at the top. Loops in the data are cut. Leaders first by rank, then by team ALP. */
export function buildTree(people: { id: string; name: string }[], shape: TreeShape,
  alpOf: (id: string) => number | null, prevOf: (id: string) => number | null = () => null): TreeNode[] {
  const shown = new Set(people.map(p => p.id));
  const parentOf = (id: string): string | null => {
    const seen = new Set([id]);
    let up = shape[id]?.lead ?? null;
    while (up && !seen.has(up)) { if (shown.has(up)) return up; seen.add(up); up = shape[up]?.lead ?? null; }
    return null;
  };
  const nodes = new Map(people.map(p => [p.id, { id: p.id, name: p.name, rank: shape[p.id]?.rank ?? 'AGT', own: alpOf(p.id), prev: prevOf(p.id),
    team: 0, people: 0, children: [] } as TreeNode]));
  const parent = new Map([...nodes.keys()].map(id => [id, parentOf(id)]));
  // a loop (A under B under A) would hide everyone in it: lift one of them to the top
  for (const id of nodes.keys()) {
    const seen = new Set<string>();
    for (let at: string | null = id; at; at = parent.get(at) ?? null) {
      if (seen.has(at)) { parent.set(at, null); break; }
      seen.add(at);
    }
  }
  const roots: TreeNode[] = [];
  for (const n of nodes.values()) { const p = parent.get(n.id); (p ? nodes.get(p)!.children : roots).push(n); }
  const total = (n: TreeNode, depth = 0): void => {
    if (depth > 50) return;
    n.children.forEach(c => total(c, depth + 1));
    n.team = (n.own ?? 0) + n.children.reduce((s, c) => s + c.team, 0);
    n.people = 1 + n.children.reduce((s, c) => s + c.people, 0);
    n.children.sort(byRank);
  };
  roots.forEach(r => total(r));
  return roots.sort(byRank);
}
const byRank = (a: TreeNode, b: TreeNode) => RANK_ORDER[a.rank] - RANK_ORDER[b.rank] || b.team - a.team || a.name.localeCompare(b.name);
