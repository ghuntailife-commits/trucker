import { describe, expect, it } from 'vitest';
import { containment, fileKind, resourcePart, resourceTitle, rtfText, shingles } from '../src/arc/resource';

describe('resource center files', () => {
  it('names files from the link label, or the file name when the label is generic', () => {
    expect(resourceTitle('Build Chart', '/userfiles/files/forms/UW/BuildChart.pdf')).toBe('Build Chart');
    expect(resourceTitle('Word', '/userfiles/files/forms/pi/top5questions.doc')).toBe('top5questions');
    expect(resourceTitle('PDF', '/userfiles/files/pdf/ICM/2.1%20Weekly%20Submit%20Report.pdf')).toBe('2.1 Weekly Submit Report');
    expect(resourceTitle('Click here to get an AG-2385', '/userfiles/files/forms/Actuarial/AG/AG-2385.pdf')).toBe('AG-2385');
  });
  it('keeps resource parts apart from the notebook numbers', () => {
    const p = resourcePart('/userfiles/files/forms/UW/BuildChart.pdf');
    expect(p.startsWith('d:r')).toBe(true);
    expect(p.length).not.toBe(6);
  });
  it('tells file kinds by their first bytes', () => {
    expect(fileKind('a.doc', new TextEncoder().encode('%PDF-1.4'))).toBe('pdf');
    expect(fileKind('a.doc', new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0, 0]))).toBe('ole');
    expect(fileKind('a.doc', new TextEncoder().encode('{\\rtf1 hello'))).toBe('rtf');
    expect(fileKind('a.doc', new TextEncoder().encode('<html><body>x'))).toBe('html');
  });
  it('reads RTF text', () => {
    expect(rtfText('{\\rtf1\\ansi {\\b Bold} text\\par next}')).toContain('Bold text\n');
  });
  it('spots the same document under another name', () => {
    const a = 'The agent must collect the first month premium only when the applicant is approved for the plan and the draft date is set by the home office.';
    expect(containment(shingles(a), shingles('Intro. ' + a + ' More words here.'))).toBeGreaterThan(0.9);
    expect(containment(shingles(a), shingles('Something entirely different about union leads and referrals for the agency team.'))).toBe(0);
  });
});
