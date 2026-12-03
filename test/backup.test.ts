import { describe, expect, it } from 'vitest';
import { fileFor, keepFile, pack, unpack, summarize } from '../src/backup/backup';

describe('nightly backups', () => {
  const now = Date.UTC(2026, 11, 3, 7);
  it('names the file by the Eastern day and keeps 14 days', () => {
    expect(fileFor(now)).toBe('kv-2026-12-03.json.gz');
    expect(keepFile('kv-2026-11-20.json.gz', now)).toBe(true);
    expect(keepFile('kv-2026-11-18.json.gz', now)).toBe(false);
    expect(keepFile('before-restore-1.json.gz', now)).toBe(true);
  });
  it('packs and unpacks rows, and counts contacts per list', () => {
    const rows = [{ key: 'dispatch-library-v1', part: 'all', owner: null, value: { contacts: [{ id: 'a' }, { id: 'b' }] }, updated_at: '2026-12-03T01:00:00Z' }];
    expect(unpack(pack(rows))).toEqual(rows);
    expect(summarize(rows)[0]).toMatchObject({ key: 'dispatch-library-v1', parts: 1, contacts: 2 });
  });
});
