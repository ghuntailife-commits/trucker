// Picture texts (George, 2026-11-28).
import { describe, expect, it } from 'vitest';
import { pictureId, pictureKey, pictureUrl, readPicture, MMS_MAX_BYTES } from '../src/twilio/mms';
import { smsProblem } from '../src/twilio/sms';

describe('picture texts', () => {
  const ok = 'data:image/jpeg;base64,' + Buffer.from('made-up picture').toString('base64');
  it('reads a JPEG data URL', () => {
    const p = readPicture(ok);
    expect('error' in p).toBe(false);
    expect((p as { type: string }).type).toBe('image/jpeg');
  });
  it('turns down other files and pictures that are too big', () => {
    expect('error' in readPicture('data:text/html;base64,PGI+')).toBe(true);
    expect('error' in readPicture(42)).toBe(true);
    const big = 'data:image/png;base64,' + 'A'.repeat(Math.ceil(MMS_MAX_BYTES * 4 / 3) + 8);
    expect((readPicture(big) as { error: string }).error).toMatch(/too big/);
  });
  it('gives the same picture the same id and a key that cannot be guessed', () => {
    const p = readPicture(ok) as Parameters<typeof pictureId>[0];
    expect(pictureId(p)).toBe(pictureId({ ...p }));
    expect(pictureId(p)).toMatch(/^[0-9a-f]{24}$/);
    expect(pictureKey('s1', 'abc')).not.toBe(pictureKey('s2', 'abc'));
    expect(pictureUrl('https://x.test', 's', 'abc')).toBe(`https://x.test/api/twilio/media/abc?k=${pictureKey('s', 'abc')}`);
  });
  it('explains picture errors', () => {
    expect(smsProblem(30019)).toMatch(/too big/);
    expect(smsProblem(21620)).toMatch(/picture/);
  });
});
