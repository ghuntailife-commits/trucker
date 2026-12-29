// Letters of any alphabet, for finding names in what people type (2026-12-29, Codex's re-review of #72: "What is
// José's premium?" stayed in Coach). JavaScript's \b, \w and [a-z] know only unaccented English letters, and the same
// é can arrive as one character or as e plus an accent. Everything that looks for a name or a word goes through here.
// Pure, tested in test/coachNames.test.ts.

/** Letters that don't come apart into a plain letter and an accent. */
const WHOLE: Record<string, string> = { ß: 'ss', æ: 'ae', Æ: 'AE', œ: 'oe', Œ: 'OE', ø: 'o', Ø: 'O', ł: 'l', Ł: 'L', đ: 'd', Đ: 'D', ð: 'd', Ð: 'D', þ: 'th', Þ: 'TH', ı: 'i' };
const tidy = (s: string) => s.replace(/[’‘‛ʼʻ`´′＇]/g, "'").replace(/[‐‑‒–−]/g, '-').replace(/[\u200B-\u200D\u2060\uFEFF\u00AD]/g, '').normalize('NFC');

/** The text with straight apostrophes and hyphens, and accents taken off: "José" → "Jose", "D’Ángelo" → "D'Angelo".
 * Letters of other alphabets stay as they are. */
export const unaccent = (s: string) => tidy(s).normalize('NFKD').replace(/[\u0300-\u036F]/g, '').normalize('NFC').replace(/[ßæÆœŒøØłŁđĐðÐþÞı]/g, c => WHOLE[c]);

/** The same in lower case, to compare (Greek σ is written ς at the end of a word; they are one letter). */
export const plainLow = (s: string) => unaccent(s).toLowerCase().replace(/ς/g, 'σ');

/** Has a letter English doesn't: an accent, or another alphabet. Such a word is never one of our English words, so
 * "Thế" is a name and "the" isn't. */
export const isForeign = (s: string) => /[^\x00-\x7F]/.test(tidy(s).replace(/[^\p{L}\p{M}]/gu, ''));

/** The text for \b and \w patterns: each word with such a letter becomes x's of the same length. It can't match a
 * keyword by accident, and no longer ends a word halfway. */
export const forPatterns = (s: string) => tidy(s).replace(/[\p{L}\p{M}]+/gu, w => (isForeign(w) ? 'x'.repeat([...w].length) : w));

/** The text split into words, with accents still on. */
export const splitWords = (s: string) => tidy(s).split(/[\s"“”„«»()]+/).filter(Boolean);
