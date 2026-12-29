// An old version of Dispatch left open can't erase newer email settings (Codex review of PR #90, F2). Made-up wording.
import { describe, expect, it } from 'vitest';
import { emailsKey, inUse, loadMyEmails, oldEmailsKey, saveMyEmails, withEdits } from '../src/email/myEmailsStore';
import { LEFT_OUT, WORD, type MyEmails } from '../src/email/words';
import { ownerOf } from '../src/live/parts';

/** The pieces the version before this one knows (main at 2831faa), and how it saves: the whole object, unknown pieces dropped. */
const OLD_KEYS = 'sale.subject sale.thanks sale.opening sale.intro sale.introTrial sale.checkin sale.details sale.ailplus sale.willAttached sale.willOffer sale.childKit sale.login sale.closeTrial nosale.subject nosale.thanks nosale.intro nosale.cert nosale.certDigital nosale.certLink nosale.ailplus nosale.will nosale.childKit nosale.close meeting.subject meeting.subjectOptions meeting.summary meeting.foc meeting.focList meeting.term meeting.whole meeting.owned intro.subject intro.hello intro.meeting intro.guests intro.perkAdd intro.perkPlus intro.perkWill intro.permanent intro.permanentList intro.letter intro.close forms.body'.split(' ');
const oldClean = (v: unknown): MyEmails => Object.fromEntries(Object.entries((v ?? {}) as MyEmails).filter(([k, t]) => OLD_KEYS.includes(k) && typeof t === 'string' && t.trim() && t.trim() !== WORD[k].def).map(([k, t]) => [k, t.trim()]));

function setup(first: MyEmails = {}) {
  const kv = new Map<string, unknown>(Object.keys(first).length ? [[oldEmailsKey('sam'), first]] : []);
  const load = async (k: string) => structuredClone(kv.get(k) ?? null), save = async (k: string, v: unknown) => { kv.set(k, structuredClone(v)); };
  return { kv, now: () => loadMyEmails('sam', load),
    /** an open tab: what it loaded, and a save of its own edits */
    async newTab() { let mine = await loadMyEmails('sam', load); return { edit: async (e: MyEmails) => { mine = await saveMyEmails('sam', mine, { ...mine, ...e }, load, save); } }; },
    oldTab() { let mine = oldClean(kv.get(oldEmailsKey('sam'))); return { edit: async (e: MyEmails) => { mine = oldClean({ ...mine, ...e }); await save(oldEmailsKey('sam'), mine); } }; } };
}

describe('email wording kept across versions', () => {
  it("Codex's case: custom payment line and left-out login link survive an old version's save", async () => {
    const s = setup(); const old = s.oldTab(), tab = await s.newTab();
    await tab.edit({ 'sale.pay': 'You pay {monthly}.', 'sale.loginLink': LEFT_OUT });
    await old.edit({ 'sale.intro': 'From the old version.' });
    expect(await s.now()).toEqual({ 'sale.pay': 'You pay {monthly}.', 'sale.loginLink': LEFT_OUT, 'sale.intro': 'From the old version.' });
  });
  it('a stale old tab does not undo a piece both versions know: edited, left out or reset here', async () => {
    const s = setup({ 'sale.intro': 'First.', 'sale.login': 'My login.', 'sale.checkin': 'My check-in.' }); const old = s.oldTab(), tab = await s.newTab();
    await tab.edit({ 'sale.intro': 'Second.', 'sale.login': LEFT_OUT, 'sale.checkin': WORD['sale.checkin'].def });
    await old.edit({ 'nosale.close': 'Bye.' });
    expect(await s.now()).toEqual({ 'sale.intro': 'Second.', 'sale.login': LEFT_OUT, 'nosale.close': 'Bye.' });
    // and again after a second edit here
    await tab.edit({ 'sale.intro': 'Third.' }); await old.edit({ 'nosale.close': 'Bye now.' });
    expect(await s.now()).toMatchObject({ 'sale.intro': 'Third.', 'nosale.close': 'Bye now.' });
  });
  it('really changing that piece in the old version still counts, and can be changed back here', async () => {
    const s = setup({ 'sale.intro': 'First.' }); const old = s.oldTab(), tab = await s.newTab();
    await tab.edit({ 'sale.intro': 'Second.' }); await old.edit({ 'sale.intro': 'Old version, new words.' });
    expect(await s.now()).toEqual({ 'sale.intro': 'Old version, new words.' });
    await (await s.newTab()).edit({ 'sale.intro': 'Fourth.' }); await old.edit({ 'sale.thanks': 'Thanks!' });
    expect(await s.now()).toEqual({ 'sale.intro': 'Fourth.', 'sale.thanks': 'Thanks!' });
  });
  it('reset removes a new-only setting for good', async () => {
    const s = setup(); const old = s.oldTab(), tab = await s.newTab();
    await tab.edit({ 'sale.pay': 'Mine.', 'sale.freeTitle': LEFT_OUT }); await tab.edit({ 'sale.pay': WORD['sale.pay'].def, 'sale.freeTitle': '' });
    await old.edit({ 'sale.thanks': 'Hi.' });
    expect(await s.now()).toEqual({ 'sale.thanks': 'Hi.' });
  });
  it('two tabs of this version keep each other\'s edits', async () => {
    const s = setup(); const a = await s.newTab(), b = await s.newTab();
    await a.edit({ 'sale.pay': 'A.' }); await b.edit({ 'sale.more': 'B.' });
    expect(await s.now()).toEqual({ 'sale.pay': 'A.', 'sale.more': 'B.' });
  });
  it('known limits: two saves at the same moment keep only the later one, and a rollback shows the earlier wording', async () => {
    const s = setup({ 'sale.intro': 'First.' }); const a = await s.newTab(), b = await s.newTab();
    await Promise.all([a.edit({ 'sale.pay': 'A.' }), b.edit({ 'sale.more': 'B.' })]);
    const kept = await s.now(); expect([kept['sale.pay'], kept['sale.more']].filter(Boolean)).toHaveLength(1);
    // saving the lost one again brings it back and keeps the other
    await a.edit({ 'sale.pay': 'A again.' }); if (!kept['sale.more']) await b.edit({ 'sale.more': 'B again.' });
    expect(Object.keys(await s.now()).sort()).toEqual(['sale.intro', 'sale.more', 'sale.pay']);
    // rolled back: the old version still has what was saved before the release; released again: nothing was lost
    expect(oldClean(s.kv.get(oldEmailsKey('sam')))).toEqual({ 'sale.intro': 'First.' });
    await s.oldTab().edit({ 'sale.thanks': 'Hi.' }); expect(await s.now()).toMatchObject({ 'sale.intro': 'First.', 'sale.thanks': 'Hi.', 'sale.pay': 'A again.' });
  });
  it('the old copy is never written, and pieces from a later version are kept', async () => {
    const s = setup({ 'sale.intro': 'First.' }); s.kv.set(emailsKey('sam'), { 'later.piece': { v: 'x', was: [null] } });
    await (await s.newTab()).edit({ 'sale.intro': 'Second.' });
    expect(s.kv.get(oldEmailsKey('sam'))).toEqual({ 'sale.intro': 'First.' });
    expect(s.kv.get(emailsKey('sam'))).toHaveProperty(['later.piece']);
  });
  it('writes nothing when the saved copy can\'t be read', async () => {
    let writes = 0;
    await expect(saveMyEmails('sam', {}, { 'sale.pay': 'x' }, async () => { throw new Error('offline'); }, async () => { writes++; })).rejects.toThrow('offline');
    expect(writes).toBe(0);
  });
  it('bad data is ignored, no edit changes nothing, and the new key belongs to the agent', () => {
    expect(inUse({ 'sale.intro': 'Hi.' }, { 'sale.pay': 'text', 'sale.intro': { v: 1 } })).toEqual({ 'sale.intro': 'Hi.' });
    expect(inUse(null, [1])).toEqual({});
    expect(withEdits({}, null, { 'sale.pay': 'x' }, { 'sale.pay': 'x' })).toEqual({});
    expect(ownerOf(emailsKey('sam'))).toBe('sam'); expect(ownerOf(oldEmailsKey('sam'))).toBe('sam');
  });
});
