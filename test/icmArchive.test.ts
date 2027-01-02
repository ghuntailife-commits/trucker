import { afterEach, describe, expect, it, vi } from 'vitest';
import { POST } from '../app/api/production-pilot/route';
import { dayPlus, mark } from '../src/productionPilot/basics';
import { changesBetween, takeBack } from '../src/productionPilot/commands';
import { emptyDoc, type Doc } from '../src/productionPilot/doc';
import { monthView } from '../src/productionPilot/icm';
import { importArchive, importMTD } from '../src/productionPilot/importMTD';
import type { Store, SaveAsk } from '../src/productionPilot/service';
import { addsUp, readBackup, type Line } from '../src/productionPilot/shape';

const now = Date.parse('2027-01-02T17:00:00Z'), payee = 'EXAMPLE-12';
function report(asOf = '2025-03-28', week = 13, gross = 250000, net = 100000) {
  const row = (month: string) => ({
    month, life: { gross: gross - 100, net: net + 200 }, health: { gross: 100, net: -200 }, total: { gross, net },
  });
  const month = asOf.slice(0, 7);
  return {
    scope: 'Personal', payee, selectedPayee: payee, week, selectedWeek: week, asOf,
    months: [row(month), row(dayPlus(month + '-01', -1).slice(0, 7))],
  };
}
function fake() {
  const history: Line[] = [];
  let doc = emptyDoc();
  const record = (next: Doc, kind = 'manual', undoes: number | null = null) => {
    history.push({ kind, undoes, at: now, says: kind, revision: history.length + 1, changes: changesBetween(doc, next) });
    doc = next;
  };
  const save = vi.fn(async (x: SaveAsk) => {
    expect(x.expected).toBe(history.length);
    expect(x.changes).toEqual(changesBetween(doc, x.doc));
    record(x.doc, x.kind);
    return { state: 'saved' as const, revision: history.length };
  });
  const backup = vi.fn(async () => ({ doc, revision: history.length, history }));
  const store: Pick<Store, 'save' | 'backup' | 'find' | 'load'> = { save, backup, load: backup, async find() { return null; } };
  const sync = (reports: unknown, expected = history.length, configured = payee) =>
    importArchive({ action: 'icmArchive', expected, reports }, store, now, configured);
  function manual(asOf: string, gross: number | null = 9900, net: number | null = 5000) {
    const next = structuredClone(doc);
    next.reports.manual = { id: 'manual', month: asOf.slice(0, 7), gross, net, asOf, seq: 999, at: now, note: 'Edited', voided: null };
    record(next);
  }
  return {
    sync, store, backup, save, history, manual, record, get doc() { return doc; },
    undo() {
      const line = history.at(-1)!;
      const t = takeBack(doc, line.changes);
      if (!t.ok) throw Error(t.error);
      record(t.doc, 'undo', line.revision);
    },
  };
}

describe('Personal MTD historical catch-up', () => {
  it('accepts 110 weeks out of order, survives a backup and one Undo, and cannot restore an undone batch', async () => {
    const f = fake();
    const reports = Array.from({ length: 110 }, (_, i) => report(dayPlus('2026-12-31', -7 * i), 52 - i % 52, 310000 - i, 223000 - i));
    expect(await f.sync(reports)).toEqual({ status: 200, body: { state: 'saved', added: 220, skipped: 0, conflicts: 0, conflictsList: [] } });
    expect(f.save).toHaveBeenCalledTimes(1);
    expect(f.history[0].changes).toHaveLength(220);
    expect(f.history[0].kind).toBe('icmArchive');
    expect(Object.keys(f.doc.credits)).toHaveLength(0);
    expect(monthView(f.doc, '2026-12').net).toMatchObject({ value: 223000, asOf: '2026-12-31', change: 1 });
    expect(JSON.stringify(f.save.mock.calls)).not.toContain(payee);
    const saved = await f.backup();
    expect(readBackup({ ...saved, kind: 'dispatch-production-pilot', v: 1, at: now, print: mark(saved.doc) }).ok).toBe(true);
    expect((await f.sync(reports.reverse(), 0)).body).toMatchObject({ state: 'unchanged', added: 0, skipped: 220 });
    f.undo();
    expect(f.doc).toEqual(emptyDoc());
    expect(addsUp(await f.backup())).toBe(true);
    expect((await f.sync(reports)).body.state).toBe('review');
    expect((await f.sync(reports.slice(1))).body.state).toBe('review');
    expect(f.save).toHaveBeenCalledTimes(1);
  });
  it('accepts signed decreases, deduplicates exact source repeats and can add missing dates without moving the newest totals', async () => {
    const f = fake(), old = report('2025-03-14', 11), newer = report('2025-03-28', 13, -1000, -4200);
    expect((await f.sync([newer, old, old])).body).toMatchObject({ state: 'saved', added: 4, skipped: 0 });
    expect(monthView(f.doc, '2025-03').net).toMatchObject({ value: -4200, change: -104200 });
    expect((await f.sync([old, report('2025-03-21', 12, 20000, 10000), newer])).body).toMatchObject({ added: 2, skipped: 4 });
    for (const m of ['2025-02', '2025-03']) {
      expect(monthView(f.doc, m).net).toMatchObject({ value: -4200, asOf: newer.asOf, change: -14200 });
      expect(monthView(f.doc, m).gross).toMatchObject({ value: -1000, asOf: newer.asOf, change: -21000 });
    }
    f.undo();
    expect((await f.sync([report('2025-03-21', 12, 20000, 10000)])).body).toMatchObject({ state: 'unchanged', conflicts: 2, skipped: 2 });
    expect(f.save).toHaveBeenCalledTimes(2);
  });
  it('keeps verified net above gross in a mixed archive without relaxing ordinary sync or date checks', async () => {
    const f = fake();
    const reversal = report('2026-12-17', 51, -100, -75), adjustment = report('2026-12-24', 52, 0, 50);
    for (const r of [reversal, adjustment]) {
      const normal = await importMTD({ action: 'icmMTD', expected: 0, report: r }, f.store, now, payee);
      expect(normal.body.state).toBe('review');
    }
    const early = { ...adjustment, asOf: '2026-11-02' };
    expect((await f.sync([early, reversal])).body.state).toBe('review');
    const badTotal = structuredClone(adjustment);
    badTotal.months[0].total.net++;
    expect((await f.sync([reversal, badTotal])).body.state).toBe('invalid');
    expect(f.save).not.toHaveBeenCalled();
    const mixed = [report('2026-12-10', 50), reversal, adjustment, report('2026-12-31', 53)];
    expect((await f.sync(mixed)).body).toMatchObject({ state: 'saved', added: 8, skipped: 0, conflicts: 0 });
    expect(f.save).toHaveBeenCalledTimes(1);
    for (const month of ['2026-11', '2026-12']) {
      const { reports } = monthView(f.doc, month);
      expect(reports[1]).toMatchObject({ asOf: adjustment.asOf, gross: 0, net: 50 });
      expect(reports[2]).toMatchObject({ asOf: reversal.asOf, gross: -100, net: -75 });
    }
  });
  it('skips a superseded edit with an explicit review count, preserving that row and the latest signed totals', async () => {
    const f = fake();
    f.manual('2025-03-14');
    const edit = structuredClone(f.doc.reports.manual);
    await f.sync([report()]);
    const result = await f.sync([report('2025-03-14', 11), report('2025-03-21', 12), report()]);
    expect(result.body).toEqual({
      state: 'saved', added: 3, skipped: 3, conflicts: 1, conflictsList: [{ month: '2025-03', asOf: '2025-03-14' }],
    });
    expect(f.doc.reports.manual).toEqual(edit);
    expect(monthView(f.doc, '2025-03').net?.value).toBe(100000);
  });
  it('never substitutes a partial saved latest figure or an unresolved manual conflict, even after preparing other months', async () => {
    for (const asOf of ['2025-03-28', '2025-03-30']) {
      const f = fake();
      f.manual(asOf, 4390, null);
      const before = structuredClone(f.doc);
      expect(await f.sync([report('2024-01-03'), report()])).toEqual({
        status: 409, body: { state: 'review', month: '2025-03', asOf: '2025-03-28' },
      });
      expect(f.doc).toEqual(before);
      expect(f.save).not.toHaveBeenCalled();
    }
  });
  it('protects removed and restored-away dates, including earlier dates that could revive a missing month', async () => {
    for (const kind of ['reportVoid', 'restore']) {
      const f = fake();
      f.manual('2025-03-28');
      const next = structuredClone(f.doc);
      if (kind === 'reportVoid') next.reports.manual.voided = { why: 'Removed', at: now };
      else delete next.reports.manual;
      f.record(next, kind);
      for (const day of ['2025-03-28', '2025-03-21']) expect((await f.sync([report(day)])).body.state).toBe('review');
      expect(f.save).not.toHaveBeenCalled();
      expect(monthView(f.doc, '2025-03').reports).toHaveLength(0);
    }
  });
  it('rejects contradictory same-day prints, incomplete history and stale revisions without writing', async () => {
    const f = fake();
    const mismatch = report();
    mismatch.months[1].total.net++;
    mismatch.months[1].life.net++;
    expect((await f.sync([report(), mismatch])).body).toEqual({ state: 'review', month: '2025-02', asOf: mismatch.asOf });
    expect((await f.sync([report()], 1)).body.state).toBe('stale');
    f.manual('2025-06-01');
    f.history.length = 0;
    expect((await f.sync([report()])).body.state).toBe('review');
    expect(f.save).not.toHaveBeenCalled();
    const other = fake();
    other.store.save = async () => ({ state: 'stale', revision: 1 });
    expect((await other.sync([report()])).body.state).toBe('stale');
  });
  it('checks every payee, scope, week, printed month and total before reading saved data, without echoing financial data', async () => {
    const f = fake(), good = report();
    expect((await f.sync([good], 0, '')).body).toEqual({ state: 'setup' });
    for (const patch of [{ payee: 'OTHER' }, { selectedPayee: 'OTHER' }]) {
      expect(await f.sync([good, { ...good, ...patch }])).toEqual({ status: 403, body: { state: 'identity' } });
    }
    const broken = report();
    broken.months[0].total.gross++;
    for (const reports of [[], Array(111).fill(good), [good, broken], ...[
      { week: 12 }, { week: 54, selectedWeek: 54 }, { scope: 'Agency' }, { extra: 0 },
      { asOf: '2025-02-29' }, { asOf: '2027-01-03', months: report('2027-01-03').months },
      { months: [good.months[0]] }, { months: good.months.slice().reverse() }, { months: report('2024-04-01').months },
    ].map(patch => [good, { ...good, ...patch }])]) {
      expect(await f.sync(reports)).toEqual({ status: 422, body: { state: 'invalid' } });
    }
    expect(f.backup).not.toHaveBeenCalled();
    expect(f.save).not.toHaveBeenCalled();
  });
  it('keeps ordinary MTD freshness at 31 days', async () => {
    const f = fake();
    const normal = (asOf: string) => importMTD({ action: 'icmMTD', expected: 0, report: report(asOf) }, f.store, now, payee);
    expect((await normal('2026-12-01')).body.state).toBe('invalid');
    expect((await normal('2026-12-02')).body.state).toBe('saved');
    expect((await f.sync([report('2026-12-01')])).body).toMatchObject({ state: 'saved', added: 2 });
  });
  it('does not revive an undone current week when switching between catch-up and ordinary sync', async () => {
    const f = fake(), recent = report('2026-12-24');
    const normal = (r: typeof recent) => importMTD({ action: 'icmMTD', expected: f.history.length, report: r }, f.store, now, payee);
    expect((await f.sync([recent])).body.state).toBe('saved');
    f.undo();
    expect((await normal(recent)).body.state).toBe('review');
    expect(f.doc).toEqual(emptyDoc());
    const latest = report('2026-12-31');
    expect((await normal(latest)).body.state).toBe('saved');
    f.undo();
    expect((await f.sync([latest])).body.state).toBe('review');
    expect(f.doc).toEqual(emptyDoc());
  });
});

const auth = vi.hoisted(() => ({ who: vi.fn(), store: vi.fn() }));
vi.mock('../src/live/server', () => ({ adminDb: () => ({}), whoIsCalling: auth.who }));
vi.mock('../src/productionPilot/server', () => ({ supabaseStore: auth.store }));
const send = (body: unknown, viewing = 'george') => POST(new Request('https://dispatch.invalid/api/production-pilot', {
  method: 'POST', headers: { 'x-dispatch-viewing': viewing }, body: JSON.stringify(body),
}));
describe('archive route with mocked authentication', () => {
  afterEach(() => { vi.unstubAllEnvs(); vi.clearAllMocks(); });
  it('guards both archive actions before any store access and limits payloads in bytes', async () => {
    for (const action of ['icmArchive', 'icmArchiveWeekly']) {
      vi.stubEnv('PRODUCTION_PILOT', 'off');
      expect((await send({ action })).status).toBe(404);
      vi.stubEnv('PRODUCTION_PILOT', 'on');
      auth.who.mockResolvedValue({ error: 'missing' });
      expect((await send({ action })).status).toBe(401);
      auth.who.mockResolvedValue({ role: 'admin', agentId: 'other-admin' });
      expect((await send({ action })).status).toBe(403);
      auth.who.mockResolvedValue({ role: 'admin', agentId: 'george' });
      expect((await send({ action }, 'other-agent')).status).toBe(403);
    }
    expect(auth.store).not.toHaveBeenCalled();
    for (const action of ['icmArchive', 'icmArchiveWeekly']) {
      vi.stubEnv('PRODUCTION_ICM_PAYEE_ID', '');
      expect((await send({ action })).status).toBe(403);
      const payload = 'ø'.repeat(action === 'icmArchiveWeekly' ? 750000 : 65536);
      expect((await send({ action, payload })).status).toBe(413);
    }
  });
  it('keeps weekly evidence intact when adding MTD history without exposing any payee or financial data', async () => {
    vi.stubEnv('PRODUCTION_PILOT', 'on');
    vi.stubEnv('PRODUCTION_ICM_PAYEE_ID', payee);
    vi.spyOn(Date, 'now').mockReturnValue(now);
    try {
      const f = fake();
      auth.who.mockResolvedValue({ role: 'admin', agentId: 'george' });
      auth.store.mockReturnValue(f.store);
      const week = { kind: 'weeklyPreview', source: 'advance', payee, period: '2025, Week 13, Mar 28', rows: [] };
      const weekly = await send({ action: 'icmArchiveWeekly', expected: 0, payee, reports: [week] });
      expect(weekly.status).toBe(200);
      expect(await weekly.json()).toEqual({ state: 'saved', added: 1, skipped: 0 });
      const before = structuredClone(f.doc.weekly);
      const mtd = await send({ action: 'icmArchive', expected: 1, reports: [report()] });
      expect(mtd.status).toBe(200);
      expect(mtd.headers.get('cache-control')).toContain('no-store');
      expect(await mtd.json()).toEqual({ state: 'saved', added: 2, skipped: 0, conflicts: 0, conflictsList: [] });
      expect(f.doc.weekly).toEqual(before);
      f.undo();
      expect(f.doc.weekly).toEqual(before);
      expect(addsUp(await f.backup())).toBe(true);
    } finally { vi.restoreAllMocks(); }
  });
});
