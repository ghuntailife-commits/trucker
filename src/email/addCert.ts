// The free $2,000 AD&D gift certificate, with the agent's side filled in (George, 2026-11-28): sponsor's name, "Agent"
// as the relationship, the agency and its phone, the date it was delivered, the agent line at the bottom
// ("George Hunt DPK67") and the agent's adopted signature on both signature lines. The client's side stays blank
// and fillable. Set up once per agent in "My AD&D" (kv dispatch-add-<agent>).
import { PDFDocument } from 'pdf-lib';

export const AGENCY = 'Simon Arias';
export const AGENCY_PHONE = '(412) 235-2385';

export interface AddProfile { sponsor: string; code: string; /** PNG data URL of the adopted signature */ sig: string }

/** "George Hunt DPK67" */
export const agentLine = (p: AddProfile) => [p.sponsor.trim(), p.code.trim().toUpperCase()].filter(Boolean).join(' ');
export const addReady = (p: AddProfile | null | undefined): p is AddProfile => !!p && !!p.sponsor.trim() && !!p.code.trim() && /^data:image\/png;base64,/.test(p.sig ?? '');

export function cleanAddProfile(v: unknown): AddProfile | { error: string } {
  const o = (v ?? {}) as Partial<AddProfile>;
  const sponsor = String(o.sponsor ?? '').trim().slice(0, 60), code = String(o.code ?? '').trim().slice(0, 20), sig = String(o.sig ?? '');
  if (sig && (!/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(sig) || sig.length > 400_000)) return { error: 'That signature could not be saved. Try again.' };
  return { sponsor, code, sig };
}

/** Where the two signature lines are on the certificate (PDF points, bottom-left origin). */
const SIG_BOXES = { sponsor: { x: 412, y: 343, w: 128, h: 17 }, agent: { x: 412, y: 265, w: 128, h: 17 } };

export async function fillAddCert(blank: Uint8Array, p: AddProfile, delivered: string): Promise<Uint8Array> {
  const doc = await PDFDocument.load(blank);
  const form = doc.getForm();
  const set = (name: string, v: string) => { try { const f = form.getTextField(name); f.setText(v); f.enableReadOnly(); } catch { /* field missing */ } };
  set('Sponsors Name', p.sponsor.trim());
  set('Relationship to Insured', 'Agent');
  set('Date Certificate Delivered', delivered);
  set('Agency', AGENCY);
  set('Agency Phone', AGENCY_PHONE);
  set('Agent', agentLine(p));
  if (p.sig) {
    const png = await doc.embedPng(Buffer.from(p.sig.split(',')[1] ?? '', 'base64'));
    const page = doc.getPages()[0];
    for (const b of Object.values(SIG_BOXES)) {
      const s = Math.min(b.w / png.width, b.h / png.height);
      page.drawImage(png, { x: b.x, y: b.y, width: png.width * s, height: png.height * s });
    }
  }
  return await doc.save();
}
