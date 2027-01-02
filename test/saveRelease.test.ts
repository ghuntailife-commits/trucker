// Fictional account totals only. All writes go to a per-test in-memory store.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { POST } from '../app/api/production-pilot/route';
import { mark } from '../src/productionPilot/basics';
import type { ReleaseMonth } from '../src/productionPilot/bridge';
import { changesBetween, takeBack } from '../src/productionPilot/commands';
import { emptyDoc } from '../src/productionPilot/doc';
import { saveRelease } from '../src/productionPilot/saveRelease';
import { handle, type Store, type SaveAsk } from '../src/productionPilot/service';
import { addsUp, describeRestore, readBackup, readDoc, type Backup, type Line } from '../src/productionPilot/shape';

const auth = vi.hoisted(() => ({ who: vi.fn(), store: vi.fn() }));
vi.mock('../src/live/server', () => ({ adminDb: () => ({}), whoIsCalling: auth.who }));
vi.mock('../src/productionPilot/server', () => ({ supabaseStore: auth.store }));
afterEach(() => { vi.unstubAllEnvs(); vi.useRealTimers(); vi.clearAllMocks(); });

const now = Date.parse('2027-01-02T17:00:00Z'), payee = '98001234', tz = 'America/New_York';
const month: ReleaseMonth = {
  month: '2026-12', prior: '2026-11', status: 'matched', payment: 'matched',
  payDate: '2026-12-15', cycle: '2026-12-16', net: 77500, ach: true, cleared: true,
  cash: 77500, prepaid: 140000, firstPrepaid: -43000, initial: -14000, ending: -77500,
  transfer: 0, renewal: 0, aal: 8000, accounts: 2,
  ledger: { opening: -4000, backend: 90000, backendDebit: 0, appointment: 3500, vote: 1000, fees: 0, act: 4000, att: 0, other: 0 },
};
const body = (expected = 0, row = month) => ({ action: 'saveRelease', expected, payee, month: row });
const send = (viewing: string, x: unknown) => POST(new Request('https://dispatch.invalid/api/production-pilot', {
  method: 'POST', headers: { 'x-dispatch-viewing': viewing }, body: JSON.stringify(x),
}));

function setup() {
  const writes: SaveAsk[] = [], history: Line[] = [];
  let doc = emptyDoc();
  const store: Store = {
    async load() { return { doc, revision: history.length }; },
    async sales() { return []; },
    async history() { return []; },
    async backup() { return { doc, revision: history.length, history: [...history] }; },
    async find(op) {
      const i = writes.findIndex(x => x.op === op);
      return i < 0 ? null : { revision: i + 1, print: writes[i].print };
    },
    async changes(revision) {
      const x = history[revision - 1];
      return !x ? null : { changes: x.changes, says: x.says, undone: history.some(y => y.undoes === revision) };
    },
    async save(x) {
      if (x.expected !== history.length) return { state: 'stale', revision: history.length };
      writes.push(x);
      doc = x.doc;
      const revision = history.push({ revision: writes.length, changes: x.changes, at: now, kind: x.kind, says: x.says, undoes: x.undoes });
      return { state: 'saved', revision };
    },
  };
  const save = (x: unknown = body(history.length)) => saveRelease(x, store, now, payee);
  const backup = async () => (await handle({ action: 'backup' }, store, 'george', now, tz)).body.backup as Backup;
  return { save, store, backup, writes, history, get doc() { return doc; } };
}

describe('Private Backend months', () => {
  it('checks owner, view, gate and payee before writing, with a minimal response', async () => {
    vi.useFakeTimers(); vi.setSystemTime(now);
    const f = setup();
    auth.store.mockReturnValue(f.store);
    vi.stubEnv('PRODUCTION_PILOT', 'off');
    expect((await send('george', body())).status).toBe(404);
    vi.stubEnv('PRODUCTION_PILOT', 'on');
    for (const [agentId, role, viewing] of [['other', 'admin', 'george'], ['george', 'agent', 'george'], ['george', 'admin', 'other']]) {
      auth.who.mockResolvedValue({ agentId, role });
      expect((await send(viewing, body())).status).toBe(403);
    }
    expect(auth.store).not.toHaveBeenCalled();
    vi.stubEnv('PRODUCTION_ICM_PAYEE_ID', '');
    expect(await (await send('george', body())).json()).toEqual({ state: 'setup' });
    vi.stubEnv('PRODUCTION_ICM_PAYEE_ID', payee);
    expect(await (await send('george', { ...body(), payee: '99001010' })).json()).toEqual({ state: 'identity' });
    expect((await send('george', { ...body(), other: 'x'.repeat(4100) })).status).toBe(413);
    expect(f.writes).toHaveLength(0);
    const ok = await send('george', body());
    expect(ok.headers.get('cache-control')).toContain('no-store');
    expect(await ok.json()).toEqual({ state: 'saved' });
    expect(JSON.stringify(f.writes)).not.toContain(payee);
    expect(f.writes[0].changes).toEqual([{ part: 'releases', id: month.month, before: null, after: month }]);
    expect(f.doc.reports).toEqual({});
    expect(f.doc.credits).toEqual({});
  });

  it('refuses incomplete evidence, extra data, incorrect balances, future months and wrong dates', async () => {
    const f = setup();
    for (const x of [
      { status: 'conflict', ledger: null }, { status: 'missing', ledger: null },
      { ledger: null }, { ending: -77501 }, { cash: 77501 }, { policy: 'example' },
      { month: '2027-02', prior: '2027-01', cycle: '2027-02-15', payDate: '2027-02-15' },
      { prior: '2026-10' }, { cycle: '2026-11-22' }, { payDate: null },
      { renewal: 0.125 }, { ledger: { ...month.ledger, backend: 90001 } },
    ]) expect((await f.save({ ...body(), month: { ...month, ...x } })).body.state).toBe('invalid');
    expect((await f.save({ ...body(), reports: [] })).body.state).toBe('invalid');
    expect(f.writes).toHaveLength(0);
  });

  it('saves a credit with no cash independently from a confirmed payment', async () => {
    const f = setup();
    const pending: ReleaseMonth = { ...month, month: '2027-01', prior: '2026-12', cash: 0,
      payment: 'absent', net: null, cycle: null, payDate: null, ach: null, cleared: null };
    await f.save();
    expect((await f.save(body(1, pending))).body.state).toBe('saved');
    expect(f.doc.releases).toEqual({ '2026-12': month, '2027-01': pending });
    expect(readBackup(await f.backup()).ok).toBe(true);
    const undo = takeBack(f.doc, f.writes[0].changes);
    expect(undo).toEqual({ ok: true, doc: { ...emptyDoc(), releases: { '2027-01': pending } } });
  });

  it('deduplicates retries, holds changes and supports deliberate correction after undo', async () => {
    const f = setup();
    const edited = { ...month, net: 76200 };
    expect((await f.save(body(2))).body.state).toBe('stale');
    expect((await f.save()).body.state).toBe('saved');
    expect((await f.save(body())).body.state).toBe('unchanged');
    expect((await f.save(body(1, edited))).body.state).toBe('review');
    expect(f.writes).toHaveLength(1);
    await handle({ action: 'undo', expected: 1, revision: 1, op: 'undo-backend-00001' }, f.store, 'george', now, tz);
    expect(f.doc).toStrictEqual(emptyDoc());
    expect(mark(f.doc)).toBe(mark(emptyDoc()));
    expect((await f.save(body())).body.state).toBe('stale');
    expect((await f.save(body(2, edited))).body.state).toBe('saved');
    expect(f.writes[2].op).not.toBe(f.writes[0].op);
    expect(addsUp(await f.store.backup())).toBe(true);
  });

  it('round-trips old and new backups and rejects invalid history, mismatched keys and empty release maps', async () => {
    const f = setup();
    // A nonempty legacy month with existing MTD figures is preserved byte-for-
    // byte through the new history branch, including its original fingerprint.
    const oldDoc = emptyDoc();
    oldDoc.reports.r = { id: 'r', month: '2026-11', asOf: '2026-11-18', gross: 25000, net: 17000,
      note: 'Manual entry', seq: 1, at: now, voided: null };
    await f.store.save({ expected: 0, op: 'example-legacy-save', print: mark(oldDoc), kind: 'report',
      says: 'Manual report', doc: oldDoc, changes: changesBetween(emptyDoc(), oldDoc), undoes: null });
    const old = await f.backup();
    expect(old.doc).toStrictEqual(oldDoc);
    expect(old.doc).not.toHaveProperty('releases');
    expect(readBackup(old).ok).toBe(true);
    await f.save();
    const after = await f.backup();
    expect(readBackup(after).ok).toBe(true);
    expect(describeRestore(old.doc, after).holds).toContainEqual({ label: 'Backend months', count: 1 });
    expect(changesBetween(old.doc, after.doc)).toEqual(f.writes[1].changes);
    expect(readDoc({ ...emptyDoc(), releases: {} })).toBeNull();
    expect(readDoc({ ...emptyDoc(), releases: { '2026-01': month } })).toBeNull();
    expect(readDoc({ ...emptyDoc(), releases: { [month.month]: { ...month, status: 'missing', ledger: null } } })).toBeNull();
    const restore = async (b: Backup) => handle({ action: 'restore', expected: f.history.length,
      op: 'restore-backup-' + f.history.length, backup: { at: b.at, revision: b.revision, print: b.print, doc: b.doc } }, f.store, 'george', now, tz);
    expect((await restore(old)).status).toBe(200);
    expect(f.doc).toStrictEqual(old.doc);
    const bad = structuredClone(await f.backup());
    bad.history[1].changes[0].after = bad.history[2].changes[0].before = { ...month, extra: 'invalid' };
    expect(readBackup(bad).ok).toBe(false);
    expect((await restore(after)).status).toBe(200);
    expect(f.doc).toStrictEqual(after.doc);
    expect(readBackup(await f.backup()).ok).toBe(true);
  });
});
