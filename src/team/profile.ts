// Display name and photo per agent (George, 2026-11-28). Pure, tested in test/profile.test.ts.
export interface Profile { display?: string; photo?: string }

/** A profile as sent by a screen, checked: a short name, and a small JPEG/PNG photo or none. */
export function cleanProfile(b: unknown): Profile | { error: string } {
  const o = (b ?? {}) as Record<string, unknown>;
  const display = String(o.display ?? '').replace(/\s+/g, ' ').trim();
  if (display.length > 40) return { error: 'Keep the name to 40 characters.' };
  const photo = String(o.photo ?? '');
  if (photo && !/^data:image\/(jpeg|png);base64,[A-Za-z0-9+/=]+$/.test(photo)) return { error: 'That photo could not be read.' };
  if (photo.length > 120_000) return { error: 'That photo is too big.' };
  return { ...(display ? { display } : {}), ...(photo ? { photo } : {}) };
}

/** The name to show: the display name when set, else the official one. */
export const shownName = (official: string, p?: Profile | null) => p?.display?.trim() || official;
