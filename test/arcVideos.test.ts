// Spotter's training videos and linked folders: link parsing and transcript layout. Made-up data.
import { describe, it, expect } from 'vitest';
import { driveId, timedTranscript, clock, videoDocTitle } from '../src/arc/videos';
import { folderId, fileTitle } from '../src/arc/folders';

describe('training videos', () => {
  it('reads Drive file links', () => {
    expect(driveId('https://drive.google.com/file/d/1abcdefghijklmnopqrstuvwxyz/view?usp=drivesdk')).toBe('1abcdefghijklmnopqrstuvwxyz');
    expect(driveId('https://drive.google.com/open?id=1abcdefghijklmnopqrstuvwxyz')).toBe('1abcdefghijklmnopqrstuvwxyz');
    expect(driveId('not a link')).toBeNull();
  });
  it('lays out a timed transcript with a mark about every minute', () => {
    const t = timedTranscript([{ transcript: 'Hello team.', start_time: 0 }, { transcript: 'Ask for referrals.', start_time: 30 }, { transcript: 'Next part.', start_time: 75 }]);
    expect(t).toBe('[0:00] Hello team. Ask for referrals.\n\n[1:15] Next part.');
    expect(clock(3725)).toBe('1:02:05');
  });
  it('titles the two sources', () => {
    expect(videoDocTitle({ title: 'POS workshop', from: 'Pat' })).toBe('Workshop: POS workshop (Pat)');
    expect(videoDocTitle({ title: 'POS workshop', from: '' }, true)).toBe('Transcript: POS workshop');
  });
});

describe('linked folders', () => {
  it('reads folder links and cleans file names', () => {
    expect(folderId('https://drive.google.com/drive/folders/1abcdefghijklmnopqrstuvwxyz?usp=sharing')).toBe('1abcdefghijklmnopqrstuvwxyz');
    expect(fileTitle('2026-01-30 — Weekly show - Vision [YdCY02-LvM8].txt')).toBe('2026-01-30 — Weekly show - Vision');
  });
});

import { readable, thinPdf } from '../src/arc/folders';
describe('linked folders read PDFs and Office files (2026-12-22)', () => {
  it('picks the file kinds it can read', () => {
    expect(readable('application/pdf')).toBe(true);
    expect(readable('application/vnd.openxmlformats-officedocument.presentationml.presentation')).toBe(true);
    expect(readable('application/vnd.google-apps.document')).toBe(true);
    expect(readable('image/png')).toBe(false);
  });
  it('sends screenshot-heavy PDFs to Claude, keeps text PDFs as they are', () => {
    expect(thinPdf('Page 1:\nWGB\n132.60\nLDR\nPage 2:\nTotal 1,250.43')).toBe(true);
    expect(thinPdf(`Page 1:\n${'The advance is calculated every night on the week so far. '.repeat(20)}`)).toBe(false);
    expect(thinPdf('')).toBe(true);
    expect(fileTitle('ICM Advance Reporting PPT.pdf')).toBe('ICM Advance Reporting PPT');
  });
});

import { folderStep } from '../src/arc/folders';
describe('linked folders retry failed reads (2026-12-22)', () => {
  const x = { id: 'a', modifiedTime: 't1' };
  it('skips read and empty files until they change', () => {
    expect(folderStep({ files: { a: 't1' } }, x)).toBe('skip');
    expect(folderStep({ files: { a: 't0' } }, x)).toBe('read');
    expect(folderStep({ files: {}, empty: { a: 't1' } }, x)).toBe('skip');
  });
  it('tries a failed file again, up to 3 runs, and always on Check now', () => {
    const fail = (tries: number, mt = 't1') => ({ files: {}, failed: { a: { name: 'A.pdf', why: 'timeout', tries, mt, at: 0 } } });
    expect(folderStep(fail(1), x)).toBe('read');
    expect(folderStep(fail(3), x)).toBe('skip');
    expect(folderStep(fail(3), x, true)).toBe('read');
    expect(folderStep(fail(3, 't0'), x)).toBe('read');
  });
});
