// Numbers Twilio can't call (George, 2026-11-28: debugger errors 13224 "invalid number" and 13227 "outside the
// allowed countries"). Dispatch says why before dialing instead of the call failing with an error.
import { AREA } from '../contacts/zones';

/** Why this number can't be called from Dispatch, or null when it's fine. */
export function dialProblem(phone: string): string | null {
  let d = String(phone ?? '').replace(/\D/g, '');
  if (d.length === 11 && d.startsWith('1')) d = d.slice(1);
  if (d.length !== 10) return `${phone || 'This number'} isn't a full 10-digit number. Fix it on the contact, then call.`;
  if (!/^[2-9]\d{2}[2-9]\d{6}$/.test(d)) return `${phone} isn't a real phone number (area code or prefix is wrong). Fix it on the contact, then call.`;
  if (!AREA.has(d.slice(0, 3))) return `${phone} isn't a US number (area code ${d.slice(0, 3)} is Puerto Rico, Canada or the Caribbean), so Dispatch can't call it. Use your cell if you need to reach them.`;
  return null;
}
