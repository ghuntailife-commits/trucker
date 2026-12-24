import { describe, expect, it } from 'vitest';
import {
  clearAction, counts, creditTotal, formFor, history, lastVerified, markResponded, milestones, nextAction, ownDeals, queue,
  reviewAll, reviewRequest, statusLine, urgency, type Deal, type SourceCheck,
} from '../src/production/deals';
import { sampleDeals, sampleSources } from '../src/production/sample';

const DAY = 86_400_000;
const today = Date.UTC(2027, 0, 10, 5); // a fixed "start of today"
const ok: SourceCheck[] = (['dispatch', 'aws', 'icm', 'mods'] as const).map(source => ({ source, checkedAt: today, state: 'ok' }));
const at = (n: number) => today + n * DAY + 10 * 3_600_000;

/** POLICY_LIFECYCLE.md synthetic acceptance case, shifted to our fixed dates. */
function acceptance(): Deal {
  return {
    id: 'a', agentId: 'me', insured: 'Test Person', contactId: 'c', appNumber: 'APP-1', plan: 'WL', alp: 1200, alpType: 'Standard',
    evidence: [
      { stage: 'written', at: at(-40), seenAt: at(-40), source: 'dispatch' },
      { stage: 'submitted', at: at(-39), seenAt: at(-39), source: 'aws' },
      { stage: 'awsCleared', at: at(-38), seenAt: at(-38), source: 'aws' },
      { stage: 'sgaApproved', at: at(-37), seenAt: at(-37), source: 'aws' },
      { stage: 'icmUploaded', at: at(-37), seenAt: at(-36), source: 'icm' },
      { stage: 'posted', at: at(-35), seenAt: at(-35), source: 'icm' },
    ],
    actions: [{ id: 'mod', kind: 'mod', source: 'mods', openedAt: at(-4), dueAt: at(2), seenAt: at(-1), summary: 'Underwriting MOD', next: 'Answer it' }],
    requests: [], credits: [{ period: 'Jan', gross: 1200, net: 1200, seenAt: at(-35) }],
  };
}

describe('Production deals', () => {
  it('shows "Netted · MOD open" and keeps credit when a MOD opens after posting', () => {
    const d = acceptance();
    expect(statusLine(d, ok)).toBe('Netted · MOD open');
    expect(creditTotal(d)).toEqual({ gross: 1200, net: 1200 });
    const closed = clearAction(d, 'mod', at(0));
    expect(statusLine(closed, ok)).toBe('Posted');
    expect(creditTotal(closed)).toEqual({ gross: 1200, net: 1200 });
  });

  it('records a later reversal once, as its own signed ICM row', () => {
    const d = acceptance();
    d.credits.push({ period: 'Mar', gross: -1200, net: -1200, seenAt: at(0) });
    expect(creditTotal(d)).toEqual({ gross: 0, net: 0 });
    expect(history(d).filter(h => h.text.startsWith('Mar')).length).toBe(1);
  });

  it('treats missing evidence as unknown, not as passed', () => {
    const d = acceptance();
    d.evidence = d.evidence.filter(e => e.stage !== 'awsCleared');
    const m = milestones(d);
    expect(m.find(x => x.id === 'awsCleared')!.at).toBeNull();
    expect(lastVerified(d).stage).toBe('posted');
  });

  it('says posting is unverified when ICM has not been checked', () => {
    const d = acceptance();
    d.evidence = d.evidence.filter(e => e.stage !== 'icmUploaded' && e.stage !== 'posted');
    d.actions = []; d.credits = [];
    const noIcm = ok.map(s => (s.source === 'icm' ? { ...s, state: 'login' as const } : s));
    expect(statusLine(d, ok)).toBe('SGA approved · awaiting ICM');
    expect(statusLine(d, noIcm)).toBe('SGA approved · posting unverified');
    expect(nextAction(d, ok, today)!.action.kind).toBe('icmCheck');
  });

  it('a prepared response or dropping off a list never clears an item', () => {
    let d = acceptance();
    d = markResponded(d, 'mod', at(0));
    d.actions[0].missingSince = at(0);
    expect(statusLine(d, ok)).toBe('Netted · MOD open');
    expect(queue([d], ok, today)).toHaveLength(1);
  });

  it('orders the queue overdue first, then by due date, then sales notes before Conservation before MODS', () => {
    const base = acceptance();
    const mk = (id: string, kind: 'mod' | 'conservation' | 'salesNote', due: number): Deal =>
      ({ ...base, id, actions: [{ ...base.actions[0], id, kind, dueAt: due }] });
    const q = queue([mk('m', 'mod', at(0)), mk('c', 'conservation', at(0)), mk('s', 'salesNote', at(0)), mk('o', 'mod', at(-1))], ok, today);
    expect(q.map(i => i.deal.id)).toEqual(['o', 's', 'c', 'm']);
    expect(q[0].urgency).toBe('overdue');
    expect(urgency(at(2), today)).toBe('soon');
    expect(urgency(null, today)).toBe('none');
  });

  it('counts actions and unique policies separately', () => {
    const d = acceptance();
    d.actions.push({ ...d.actions[0], id: 'mod2' });
    expect(counts(queue([d], ok, today))).toEqual({ actions: 2, policies: 1 });
  });

  it('leaves out other agents\u2019 deals and requests', () => {
    const mine = acceptance();
    mine.requests = [{ id: 'x', noteId: 'n', agentId: 'other', appNumber: 'APP-1', insured: 'Test Person', forms: ['Drug'], wording: 'explicit', origin: 'carrier', at: at(0) }];
    const theirs = { ...acceptance(), id: 'b', agentId: 'other' };
    const r = ownDeals([mine, theirs], 'me');
    expect(r.deals.map(d => d.id)).toEqual(['a']);
    expect(r.deals[0].requests).toHaveLength(0);
    expect(r.rejected).toBe(2);
  });
});

describe('Questionnaire requests', () => {
  const deal = (): Deal => ({ ...acceptance(), actions: [], credits: [], evidence: acceptance().evidence.slice(0, 2) });
  const req = (over: Partial<Parameters<typeof reviewRequest>[0]> = {}) =>
    ({ id: 'r', noteId: 'n', agentId: 'me', appNumber: 'APP-1', insured: 'Test Person', forms: ['Diabetic', 'blood pressure'], wording: 'explicit' as const, origin: 'carrier' as const, at: at(0), ...over });

  it('offers Review questionnaire for an explicit, matching, supported carrier request', () => {
    const v = reviewRequest(req(), [deal()], 'me', new Set());
    expect(v.ok && v.forms).toEqual(['diabetic', 'bp']);
  });
  it.each([
    [{ agentId: 'other' }, 'otherAgent'],
    [{ appNumber: 'APP-9' }, 'noMatch'],
    [{ insured: 'Someone Else' }, 'identity'],
    [{ wording: 'unclear' as const }, 'unclear'],
    [{ origin: 'spotter' as const }, 'unclear'],
    [{ forms: ['Aviation'] }, 'unsupported'],
  ])('holds %o as %s', (over, reason) => {
    const v = reviewRequest(req(over), [deal()], 'me', new Set());
    expect(v.ok).toBe(false);
    if (!v.ok) expect(v.reason).toBe(reason);
  });
  it('holds a second request for the same form on the same application as a duplicate', () => {
    const d = deal();
    d.requests = [req({ id: 'r1', forms: ['Drug'] }), req({ id: 'r2', noteId: 'n2', forms: ['Drug'], at: at(1) })];
    const v = reviewAll([d], 'me');
    expect(v.get('r1')!.ok).toBe(true);
    const second = v.get('r2')!;
    expect(!second.ok && second.reason).toBe('duplicate');
  });
  it('clearing one note does not close a separate request', () => {
    const d = deal();
    d.actions = [
      { id: 'n1', kind: 'questionnaire', source: 'aws', openedAt: at(-2), dueAt: at(1), seenAt: at(0), summary: '', next: '' },
      { id: 'n2', kind: 'questionnaire', source: 'aws', openedAt: at(-1), dueAt: at(2), seenAt: at(0), summary: '', next: '' },
    ];
    const after = clearAction(d, 'n1', at(0));
    expect(queue([after], ok, today).map(i => i.action.id)).toEqual(['n2']);
  });
  it('maps note words to the forms Dispatch has', () => {
    expect(formFor('Hypertension')).toBe('bp');
    expect(formFor('COPD')).toBe('respiratory');
    expect(formFor('Aviation')).toBeNull();
  });
});

describe('Preview sample', () => {
  it('has only fictional, own-agent deals once filtered, and the expected holds', () => {
    const t = today;
    const all = sampleDeals(t, 'george');
    const { deals, rejected } = ownDeals(all, 'george');
    expect(rejected).toBe(1);
    const v = reviewAll(deals, 'george');
    const reasons = [...v.values()].map(x => (x.ok ? 'ok' : x.reason)).sort();
    expect(reasons).toEqual(['duplicate', 'identity', 'ok', 'ok', 'ok', 'unclear', 'unclear', 'unsupported']);
    const q = queue(deals, sampleSources(t), t);
    expect(q[0].action.kind).toBe('conservation'); // overdue
    expect(q.some(i => i.deal.agentId !== 'george')).toBe(false);
  });
});
