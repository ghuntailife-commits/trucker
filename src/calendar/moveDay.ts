import { parts, zoned } from '../rules/time';

/** Keep the appointment's local hour across DST. Missing spring-forward hours require a new choice. */
export function moveDay(at: number, target: number, tz: string): number | null {
  const t = parts(at, tz), day = parts(target, tz);
  if (t.y === day.y && t.m === day.m && t.d === day.d) return at;
  const next = zoned(day.y, day.m, day.d, t.h, t.mi, tz);
  const check = parts(next, tz);
  return check.y === day.y && check.m === day.m && check.d === day.d && check.h === t.h && check.mi === t.mi ? next : null;
}
