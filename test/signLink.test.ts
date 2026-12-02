import { describe, expect, it } from 'vitest';
import { buildFollowUp, emailProblems, type NoSaleEmail, type SaleEmail, type Signature } from '../src/email/followUp';

const sig: Signature = { name: 'Test Agent', title: 'Benefits Representative', phone: '', email: 'agent@example.com', npn: '', site: 'ailife.com', photo: '' };
const LINK = 'https://example.com/client-sign/abc123';
const nosale: NoSaleEmail = { kind: 'nosale', first: 'Pat', to: 'pat@example.com', when: 'today', amount: 2000, group: '', cert: 'link', signLink: LINK, childKit: false };

describe('AD&D signing link', () => {
  it('no-cost email: link in the body, no certificate attached', () => {
    const b = buildFollowUp(nosale, sig, Date.UTC(2026, 11, 1, 18));
    expect(b.html).toContain(`href="${LINK}"`);
    expect(b.attachments.some(a => a.filename === 'AD&D Certificate.pdf')).toBe(false);
    expect(emailProblems(nosale, { hasUpload: false })).toEqual([]);
  });
  it('needs an https link', () => {
    expect(emailProblems({ ...nosale, signLink: '' }, { hasUpload: false })).toContain('the AD&D signing link (starting with https://)');
    expect(emailProblems({ ...nosale, signLink: 'javascript:alert(1)' }, { hasUpload: false }).length).toBe(1);
  });
  it('policy summary: link instead of the certificate', () => {
    const sale: SaleEmail = { kind: 'sale', first: 'Pat', to: 'pat@example.com', when: 'today', opening: '', coverage: ['$10,000 whole life'], monthly: 50, draftDay: '3rd',
      trial: false, add: { amount: 4000, group: '', cert: 'link', signLink: LINK }, childKit: false, willKit: false };
    const b = buildFollowUp(sale, sig, Date.UTC(2026, 11, 1, 18));
    expect(b.html).toContain(`href="${LINK}"`);
    expect(b.attachments.some(a => a.filename === 'AD&D Certificate.pdf')).toBe(false);
  });
});
