import { describe, expect, it } from 'vitest';
import { buildTree, sameShape, shapeOf } from '../src/team/tree';
import type { AgentSetting, TreeShape } from '../src/team/agents';

const shape: TreeShape = {
  g: { lead: null, rank: 'GA' }, au: { lead: 'g', rank: 'SA' }, ad: { lead: 'au', rank: 'AGT' },
  gr: { lead: 'g', rank: 'SA' }, so: { lead: 'gr', rank: 'AGT' }, aa: { lead: 'g', rank: 'AGT' },
};
const people = Object.keys(shape).map(id => ({ id, name: id }));
const alp: Record<string, number> = { g: 1000, au: 500, ad: 300, gr: 800, so: 100, aa: 50 };

describe('team tree', () => {
  it('rolls each leader up with everyone below', () => {
    const [root] = buildTree(people, shape, id => alp[id]);
    expect(root.id).toBe('g');
    expect(root.team).toBe(2750);
    expect(root.people).toBe(6);
    // SAs before AGTs, then bigger team first
    expect(root.children.map(c => c.id)).toEqual(['gr', 'au', 'aa']);
    expect(root.children[1].team).toBe(800);
  });
  it('hangs someone under the nearest shown leader when theirs is hidden', () => {
    const roots = buildTree(people.filter(p => p.id !== 'au'), shape, id => alp[id]);
    expect(roots[0].children.map(c => c.id)).toContain('ad');
  });
  it('survives a loop in the data', () => {
    const loop: TreeShape = { a: { lead: 'b', rank: 'AGT' }, b: { lead: 'a', rank: 'AGT' } };
    const roots = buildTree([{ id: 'a', name: 'a' }, { id: 'b', name: 'b' }], loop, () => 0);
    expect(roots.length).toBeGreaterThan(0);
  });
  it('records only active people, AGT by default, and compares shapes', () => {
    const agents = [{ id: 'x', active: true, leadId: null }, { id: 'y', active: false }, { id: 'z', active: true, leadId: 'x', rank: 'SA' }] as unknown as AgentSetting[];
    const s = shapeOf(agents);
    expect(s).toEqual({ x: { lead: null, rank: 'AGT' }, z: { lead: 'x', rank: 'SA' } });
    expect(sameShape(s, { ...s })).toBe(true);
    expect(sameShape(s, { ...s, z: { lead: null, rank: 'SA' } })).toBe(false);
    expect(sameShape(undefined, s)).toBe(false);
  });
});
