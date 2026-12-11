// Checks a questionnaire email before it goes out from the agent's Gmail (George, 2026-12-11). Pure; tested.
export interface FormsMail { to: string; cc?: string; subject: string; text: string; files: { name: string; data: string }[] }
export const MAX_FORMS_BYTES = 3_200_000   // Vercel takes about 4.5 MB per request, and base64 adds a third;
const EMAIL = /^[^\s@<>,;"]+@[^\s@<>,;"]+\.[a-z]{2,}$/i;
/** "a@x.com, b@y.com" -> the addresses, or null if any is not an email address. */
export function addresses(s: string): string[] | null {
  const list = s.split(/[,;\s]+/).map(x => x.trim()).filter(Boolean);
  return list.every(x => EMAIL.test(x)) ? list : null;
}
export function checkFormsMail(m: FormsMail): { error: string } | { to: string[]; cc: string[]; subject: string; text: string; files: { name: string; data: Buffer }[] } {
  const to = addresses(m.to ?? ''), cc = addresses(m.cc ?? '');
  if (!to?.length) return { error: 'Add a valid email address to send to.' };
  if (!cc) return { error: 'One of the cc addresses is not a valid email address.' };
  const subject = String(m.subject ?? '').replace(/[\r\n]+/g, ' ').trim().slice(0, 200);
  if (!subject) return { error: 'Add a subject.' };
  if (!Array.isArray(m.files) || !m.files.length) return { error: 'Pick at least one questionnaire.' };
  let total = 0; const files: { name: string; data: Buffer }[] = [];
  for (const f of m.files) {
    const data = Buffer.from(String(f.data ?? ''), 'base64'); total += data.length;
    if (data.subarray(0, 4).toString() !== '%PDF') return { error: 'The questionnaires have to be PDFs.' };
    files.push({ name: String(f.name ?? 'questionnaire.pdf').replace(/[\r\n"\\/]/g, '').slice(0, 120) || 'questionnaire.pdf', data });
  }
  if (total > MAX_FORMS_BYTES) return { error: 'Those questionnaires are too big for one email. Send fewer at a time.' };
  return { to, cc, subject, text: String(m.text ?? '').slice(0, 5000), files };
}
