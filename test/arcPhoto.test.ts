import { describe, expect, it } from 'vitest';
import { photosFrom, imageParts } from '../src/arc/photo';

describe('photos posted to Spotter (George, 2026-12-17)', () => {
  it('keeps up to 3 small pictures and drops anything else', () => {
    const jpg = 'data:image/jpeg;base64,' + 'A'.repeat(400);
    const got = photosFrom([jpg, 'data:text/html;base64,AAAA', 'not a url', 'data:image/png;base64,QUJD', jpg, jpg]);
    expect(got.map(p => p.media_type)).toEqual(['image/jpeg', 'image/png', 'image/jpeg']);
    expect(photosFrom([jpg, jpg, jpg, jpg])).toHaveLength(3);
    expect(photosFrom(['data:image/jpeg;base64,' + 'A'.repeat(1_000_000)])).toHaveLength(0);
    expect(photosFrom('nope')).toEqual([]);
    expect(imageParts(got)[0]).toMatchObject({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg' } });
  });
});
