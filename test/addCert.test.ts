import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { PDFDocument } from 'pdf-lib';
import { addReady, agentLine, cleanAddProfile, fillAddCert } from '../src/email/addCert';

// a 2x1 transparent PNG
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAYAAAD0In+KAAAAC0lEQVR4nGNgQAcAAA4AAZeYuHIAAAAASUVORK5CYII=';
const prof = { sponsor: 'Test Agent', code: 'abc12', sig: PNG };

describe('AD&D certificate', () => {
  it('fills the agent side and keeps the client side blank', async () => {
    const out = await fillAddCert(readFileSync('assets/email/add-certificate-blank.pdf'), prof, '11/28/2026');
    const f = (await PDFDocument.load(out)).getForm();
    expect(f.getTextField('Sponsors Name').getText()).toBe('Test Agent');
    expect(f.getTextField('Relationship to Insured').getText()).toBe('Agent');
    expect(f.getTextField('Agency').getText()).toBe('Simon Arias');
    expect(f.getTextField('Agency Phone').getText()).toBe('(412) 235-2385');
    expect(f.getTextField('Agent').getText()).toBe('Test Agent ABC12');
    expect(f.getTextField('Date Certificate Delivered').getText()).toBe('11/28/2026');
    expect(f.getTextField('Insureds Name').getText() ?? '').toBe('');
  });
  it('knows when the setup is done', () => {
    expect(agentLine(prof)).toBe('Test Agent ABC12');
    expect(addReady(prof)).toBe(true);
    expect(addReady({ ...prof, sig: '' })).toBe(false);
    expect(cleanAddProfile({ sponsor: 'x', code: 'y', sig: 'data:image/jpeg;base64,AAAA' })).toHaveProperty('error');
  });
});
