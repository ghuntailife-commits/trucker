// A contact's age, worked out from the birthday in their notes (Hardcards imports write "Age 73 (DOB 7/27/1953)").
// George, 2026-12-05: an Age column on Contacts he can sort by. The DOB gives today's age; a card with only
// "Age 58" keeps that number (marked approximate). Pure, tested in test/age.test.ts.
import { parts } from '../rules/time';

export interface Age { years: number; dob: string | null; exact: boolean }

export function ageOf(notes: string | undefined, now = Date.now(), tz = 'America/New_York'): Age | null {
  const n = notes ?? '';
  const m = n.match(/\b(?:DOB|Birthday|Born|Date of birth)[:\s]*\(?(\d{1,2})[/-](\d{1,2})[/-](\d{2}|\d{4})\b/i);
  if (m) {
    let y = +m[3]; const mo = +m[1], d = +m[2];
    const t = parts(now, tz);
    if (y < 100) y += y > t.y % 100 ? 1900 : 2000;
    if (mo >= 1 && mo <= 12 && d >= 1 && d <= 31 && y > 1900 && y <= t.y) {
      const years = t.y - y - (t.m < mo || (t.m === mo && t.d < d) ? 1 : 0);
      return { years, dob: `${mo}/${d}/${y}`, exact: true };
    }
  }
  // "Age 58" from Hardcards, or a lookup note like "age 52 fits UPS since 2015" (not a range like "age 40-55 search")
  const a = n.match(/\bAge (\d{1,3})\b/) ?? n.match(/\bage:? (\d{2})\b(?!\s*[-–]\s*\d)/i);
  return a && +a[1] > 0 && +a[1] < 120 ? { years: +a[1], dob: null, exact: false } : null;
}
