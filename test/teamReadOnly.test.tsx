// Team results hold other people's records, so nothing opened from them may change one (George, 2026-12-26).
import { createElement as h, type ComponentProps } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { AgentOf, Drill, OpenAgent } from '../app/ui/results';
import { ChangeNoticeList } from '../app/ui/changeNotices';
import { mergeSeeds, readOnly } from '../app/ui/resultsHub';
import type { AgentSetting } from '../src/team/agents';
import type { SaleRecord } from '../src/rules/results';
import { contact } from './helpers';

type D = ComponentProps<typeof Drill>['d'];
const NOW = Date.UTC(2026, 11, 26, 20);
const sale = (contactId: string, at: number): SaleRecord => ({ at, contactId, alpType: 'Trial', alp: 1200, monthly: 100, wholeLife: 25000, adb: 0, email: '', note: '', calledInto: false, who: { first: 'Avery', last: contactId, phone: '(214) 555-0150', company: '', list: 'Truckers' } });
const seed = (id: string, at: number) => ({ contacts: [contact({ id })], log: [], sales: [sale(id, at)], noSales: [] });
const real = () => ({ amend: vi.fn(), setNoProd: vi.fn(), addOutsideSale: vi.fn(), setGoal: vi.fn(), outcome: vi.fn(), undo: vi.fn(), batch: vi.fn(), now: NOW, goal: 1000, contacts: [], log: [], sales: [], noSales: [], byId: new Map() });
const people = [{ id: 'george', name: 'George' }, { id: 'austin', name: 'Austin' }] as unknown as AgentSetting[];
const book = (d: object) => mergeSeeds(d as D, people, { george: seed('g', NOW - 2000), austin: seed('x', NOW - 1000) } as never);
const none = () => {};

describe('the team book', () => {
  it('has every action turned off, whatever it is called', () => {
    const d = real(), team = book(d) as unknown as Record<string, unknown>;
    expect(team.sales).toHaveLength(2);
    for (const v of Object.values(team)) if (typeof v === 'function') (v as (x: unknown) => void)({ from: 'sold', index: 1 });
    for (const v of Object.values(d)) if (vi.isMockFunction(v)) expect(v).not.toHaveBeenCalled();
    expect(Object.values(readOnly(d as unknown as D)).filter(v => typeof v === 'function')).toHaveLength(7);
  });
});

describe('a sale opened from a team chart', () => {
  const show = (team: boolean, can = true) => {
    const d = team ? book(real()) : { ...book(real()), ...real(), sales: book(real()).sales, byId: book(real()).byId } as D;
    const x = d.sales.find(s => s.contactId === 'austin:x')!;
    const drill = h(Drill, { team, d, t: { title: 'December', sales: [x], noSales: [] }, who: () => x.who as never, onClose: none, onDial: none, onResult: none as never, onText: none, onMail: none as never });
    return renderToStaticMarkup(h(OpenAgent.Provider, { value: { can: () => can, open: none } }, h(AgentOf.Provider, { value: (id: string) => people.find(p => p.id === id.split(':')[0])!.name }, drill)));
  };
  const EDITS = ['Edit sale', 'No prod', 'Change this result', 'No-show', 'Open in dialer', 'Fill questionnaires'];
  it('offers no way to change it, only the way to its owner', () => {
    const html = show(true);
    for (const t of EDITS) expect(html).not.toContain(t);
    expect(html).toContain('Sold by Austin');
    expect(html).toContain('Open Austin’s sales to change it');
    expect(show(true, false)).not.toContain('to change it');
  });
  it('can still be changed on your own page', () => {
    const html = show(false);
    for (const t of EDITS) expect(html).toContain(t);
  });
});

it('a change that was turned down says whose, what and why, with a way to open it again', () => {
  const html = renderToStaticMarkup(h(ChangeNoticeList, { nameOf: () => 'Austin', onOpen: none, onDismiss: none, list: [{ agent: 'austin', why: 'changed',
    change: { v: 2, id: '1', at: 1, contactId: 'x', name: 'Avery Sample', records: [{ list: 'sales', was: sale('x', 1), now: { ...sale('x', 1), alp: 1800 } }] } }] }));
  for (const t of ['Avery Sample', 'Sale of $1,200 Trial changed to $1,800 Trial', 'changed on the agent’s own screen first', 'Open Austin’s results', 'Dismiss']) expect(html).toContain(t);
});
