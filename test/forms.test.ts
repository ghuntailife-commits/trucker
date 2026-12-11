import { describe, expect, it } from 'vitest';
import { readFileSync, writeFileSync } from 'node:fs';
import { QFORMS } from '../src/forms/questionnaires';
import { fieldKey, fillForm, formFileName, prefill, virtualSig } from '../src/forms/fill';

const common = { name: 'Jane Sample', app: 'A1234567', date: '12/11/2026', sig: null };

describe('questionnaires', () => {
  it('has every form with its PDF and page images', () => {
    expect(QFORMS.length).toBe(17);
    for (const f of QFORMS) {
      expect(readFileSync(`public/forms/${f.id}.pdf`).subarray(0, 4).toString()).toBe('%PDF');
      f.pages.forEach((_, i) => expect(readFileSync(`public/forms/${f.id}-${i + 1}.png`).length).toBeGreaterThan(1000));
    }
  });
  it('every form has the client signature line, and the name where there is one', () => {
    for (const f of QFORMS) {
      const kinds = f.pages.flatMap(p => p.fields.map(x => x.k));
      expect(kinds, f.id).toContain('sig');
      if (f.id !== 'medical') expect(kinds.some(k => k === 'name' || k === 'nameR'), f.id).toBe(true);   // the medical sheet takes the name in its table
    }
  });
  it('prefills name, app number, date and the virtual signature', () => {
    const bp = QFORMS.find(f => f.id === 'bp')!;
    const pre = prefill(bp, common);
    const val = (k: string) => bp.pages[0].fields.map((x, i) => [x.k, pre[fieldKey(0, i)]]).find(([kk]) => kk === k)?.[1];
    expect(val('name')).toBe('Jane Sample');
    expect(val('app')).toBe('A1234567');
    expect(val('sig')).toBe('Signed virtually - Jane Sample');
    expect(virtualSig('  ')).toBe('');
  });
  it('writes a PDF', async () => {
    for (const id of ['bp', 'medical', 'habits']) {
      const f = QFORMS.find(x => x.id === id)!;
      const out = await fillForm(readFileSync(`public/forms/${f.id}.pdf`), f, { lines: { ...prefill(f, common), [fieldKey(0, 3)]: 'Lisinopril 10 mg' },
        boxes: { [fieldKey(0, 1)]: 'High blood pressure, takes Lisinopril daily since 2019, well controlled' }, marks: [{ page: 0, x: 300, y: 300, t: 'check' }, { page: 0, x: 320, y: 300, t: 'x' }] }, common);
      expect(Buffer.from(out).subarray(0, 4).toString()).toBe('%PDF');
      if (process.env.FORMS_OUT) writeFileSync(`${process.env.FORMS_OUT}/${id}.pdf`, out);
    }
    expect(formFileName('Jane Sample', QFORMS.find(x => x.id === 'bp')!)).toBe('Jane Sample - High blood pressure questionnaire.pdf');
  });
});

describe('questionnaire email subject', () => {
  it('is name - form - policy number', async () => {
    const { formsSubject } = await import('../src/forms/fill');
    const { QFORMS } = await import('../src/forms/questionnaires');
    const bp = QFORMS.filter(f => f.id === 'bp'); const two = QFORMS.filter(f => f.id === 'bp' || f.id === 'drug');
    expect(formsSubject('Pat Sample', bp, '0123456')).toBe('Pat Sample - High Blood Pressure Q - 0123456');
    expect(formsSubject('Pat Sample', two, '')).toBe('Pat Sample - High Blood Pressure Q, Drug Q');
    expect(QFORMS.every(f => formsSubject('A', [f], '1').split(' - ')[1].length > 2)).toBe(true);
  });
});

describe('questionnaire email body', () => {
  it("George's wording, greeting by time of day", async () => {
    const { formsBody, formsPhrase, greeting } = await import('../src/forms/fill');
    const f = (id: string) => QFORMS.find(x => x.id === id)!;
    const body = formsBody([f('diabetic')], 'John Overton', '21508808', Date.UTC(2026, 11, 11, 19), 'America/New_York');
    expect(body).toBe("Good afternoon,\n\nHope all is well with y'all! I am attaching the diabetic questionnaire for my client, please let me know if you have any questions.\n\nINSURED NAME: JOHN OVERTON\nPOLICY NUMBER: 21508808\n\nThank you for all of your hard work!");
    expect(greeting(Date.UTC(2026, 11, 11, 14), 'America/New_York')).toBe('Good morning');
    expect(greeting(Date.UTC(2026, 11, 11, 23), 'America/New_York')).toBe('Good evening');
    expect(formsPhrase([f('medical'), f('drug'), f('bp')])).toBe('the drug and high blood pressure questionnaires and the medical info sheet');
  });
});
