import { describe, expect, it } from 'vitest';
import { contact } from './helpers';
import { editFieldsOf, planEdit } from '../src/contacts/edit';
import { contactForClaude } from '../src/brief/text';

const TZ = 'America/New_York';
const base = () => contact({ id: 'h1', first: 'Sam', last: 'Rivers', phone: '(214) 555-0101' });

describe('spouse on the household', () => {
  it('adds a spouse with their own number', () => {
    const c = base();
    const f = { ...editFieldsOf(c, TZ), spFirst: 'Dana', spLast: 'Rivers', spPhone: '214 555 0199' };
    const p = planEdit(c, f, [c], TZ);
    expect(p.error).toBe('');
    expect(p.contact.spouse).toEqual({ first: 'Dana', last: 'Rivers', phone: '(214) 555-0199' });
    expect(p.changes.map(x => x.field)).toEqual(['spFirst', 'spLast', 'spPhone']);
  });
  it('a last name alone is not a change', () => {
    const c = base();
    const p = planEdit(c, { ...editFieldsOf(c, TZ), spLast: 'Rivers' }, [c], TZ);
    expect(p.changes).toEqual([]);
    expect(p.contact.spouse).toBeUndefined();
  });
  it('refuses bad or clashing numbers and a number without a name', () => {
    const c = base(), o = contact({ id: 'h2', first: 'Pat', last: 'Lee', phone: '(214) 555-0150' });
    const f = editFieldsOf(c, TZ);
    expect(planEdit(c, { ...f, spFirst: 'Dana', spPhone: '555' }, [c, o], TZ).error).toMatch(/10-digit/);
    expect(planEdit(c, { ...f, spFirst: 'Dana', spPhone: '(214) 555-0101' }, [c, o], TZ).error).toMatch(/same as this contact/);
    expect(planEdit(c, { ...f, spFirst: 'Dana', spPhone: '(214) 555-0150' }, [c, o], TZ).error).toMatch(/already on/);
    expect(planEdit(c, { ...f, spPhone: '(214) 555-0199' }, [c, o], TZ).error).toMatch(/first name/);
  });
  it('clearing the first name removes the spouse, and Claude sees them', () => {
    const c = { ...base(), spouse: { first: 'Dana', last: 'Rivers', phone: '(214) 555-0199' } };
    expect(contactForClaude(c, Date.now(), TZ)).toContain('Spouse (same household): Dana Rivers');
    const p = planEdit(c, { ...editFieldsOf(c, TZ), spFirst: '', spLast: '', spPhone: '' }, [c], TZ);
    expect(p.error).toBe('');
    expect(p.contact.spouse).toBeNull();
  });
});
