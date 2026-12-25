// Finding receipt mail: off by default, consent, sender checks, paging, restarts and what gets kept (T-030). Fictional data only.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { checkAccess, fingerprinter, READ_SCOPE, RECEIPTS_OFF, type MailboxGrant } from '../src/production/receipts/access';
import { gmailReader } from '../src/production/receipts/gmail';
import { authStatements, checkSender, oneAddress } from '../src/production/receipts/sender';
import { syncReceipts, type SyncDeps } from '../src/production/receipts/sync';
import { ARC, authFor, copy, DAY, FakeGmail, FakeStore, FORM, grant, LABEL, mail, NOW, PI, reply, SECRET, SOURCES, WHO } from './fixtures/receipts/mail';

const ON = { ...RECEIPTS_OFF, enabled: true };
function setup(g = new FakeGmail(), o: Partial<SyncDeps> & { grants?: () => Promise<MailboxGrant[]> } = {}) {
  const store = new FakeStore();
  const deps: SyncDeps = { who: WHO, grants: async () => [grant()], reader: gmailReader(g.get), store, sources: SOURCES, sends: [], secret: SECRET, now: () => NOW, ...o };
  return { g, store, deps, run: (cfg: Partial<typeof ON> = {}) => syncReceipts(deps, { ...ON, ...cfg }) };
}
const many = (n: number) => Array.from({ length: n }, (_, i) => copy(`m${i}`, { ...FORM, policy: `00${100000 + i}` }, { at: NOW - 3 * DAY - i * 1000 }));
afterEach(() => vi.restoreAllMocks());

describe('off by default', () => {
  it('touches nothing unless a caller turns it on', async () => {
    const { g, store, deps } = setup(new FakeGmail(copy('m1')), { grants: async () => { throw new Error('should not be asked'); } });
    expect((await syncReceipts(deps)).status).toBe('off');
    expect((await syncReceipts(deps, { ...ON, enabled: 'true' as unknown as boolean })).status).toBe('off');
    expect(g.log).toEqual([]); expect(store.cursors.size).toBe(0);
    expect(RECEIPTS_OFF.enabled).toBe(false); expect(Object.isFrozen(RECEIPTS_OFF)).toBe(true);
  });
  it('is not used by any route, job or screen, and uses no network, AI or shared storage', () => {
    const files = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap(e => (e.isDirectory() ? files(join(d, e.name)) : /\.(tsx?|mjs)$/.test(e.name) ? [join(d, e.name)] : []));
    const outside = [...files('src'), ...files('app')].filter(f => !f.includes(join('production', 'receipts')) && /production\/receipts/.test(readFileSync(f, 'utf8')));
    expect(outside).toEqual([]);
    for (const f of files('src/production/receipts')) {
      const code = readFileSync(f, 'utf8'), from = [...code.matchAll(/from '([^']+)'/g)].map(m => m[1]);
      expect(from.filter(x => !x.startsWith('./') && x !== 'node:crypto'), f).toEqual([]);
      expect(code, f).not.toMatch(/\bfetch\(|console\.|process\.env|import\(|require\(/);
    }
  });
});

describe('who may read which mailbox', () => {
  const why = (g: MailboxGrant[], who = WHO) => { const a = checkAccess(who, g, NOW); return a.ok ? 'ok' : a.reason; };
  it('needs this agent, this mailbox and a live consent', () => {
    expect(why([grant()])).toBe('ok');
    expect(why([])).toBe('noGrant');
    expect(why([grant({ agentId: 'agent-b' })])).toBe('noGrant');
    expect(why([grant({ mailboxId: 'box-2' })])).toBe('noGrant');
    expect(why([grant({ revokedAt: NOW - 1 })])).toBe('revoked');
    expect(why([grant({ expiresAt: NOW })])).toBe('expired');
    expect(why([grant({ grantedAt: NOW + 1 })])).toBe('expired');
    expect(why([grant(), grant({ labelId: 'Label_other' })])).toBe('ambiguousGrant');
    expect(why([grant({ writerNumbers: [' '] })])).toBe('noWriters');
    expect(why([grant({ labelId: 'INBOX' })])).toBe('noLabel');
  });
  it('keeps the send-only consent separate', () => {
    const SEND = 'https://www.googleapis.com/auth/gmail.send';
    for (const scopes of [[SEND], [READ_SCOPE, SEND], ['https://www.googleapis.com/auth/gmail.modify'], []]) expect(why([grant({ scopes })])).toBe('wrongConsent');
    expect(why([grant({ purpose: 'calendar' as never })])).toBe('noGrant');
  });
  it('stops before reading when consent or the mailbox is wrong', async () => {
    const no = setup(new FakeGmail(copy('m1')), { grants: async () => [] });
    expect(await no.run()).toMatchObject({ status: 'denied', reason: 'noGrant' }); expect(no.g.log).toEqual([]);
    const other = setup(new FakeGmail(copy('m1'))); other.g.address = 'someone.else@mail.example';
    expect((await other.run()).status).toBe('wrongMailbox'); expect(other.g.log.map(l => l.path)).toEqual(['profile']);
  });
  it('stops half way when consent is taken back, before the next body', async () => {
    let live = true; const g = new FakeGmail(...many(3));
    const s = setup(g, { grants: async () => [grant(live ? {} : { revokedAt: NOW })] });
    g.before = (_p, q) => { if (q.format === 'full') live = false; };
    expect(await s.run()).toMatchObject({ status: 'denied', reason: 'revoked', added: 0 });
    expect(g.bodiesRead()).toHaveLength(1); expect(s.store.rows.size).toBe(0);
  });
  it('leaves out a form for a writer this agent may not see, and gives each agent separate records', async () => {
    const g = new FakeGmail(copy('mine'), copy('theirs', { ...FORM, agent: '0B900' })), store = new FakeStore();
    await setup(g, { store }).run();
    expect(store.all().map(r => r.messageId)).toEqual(['mine']);
    await setup(g, { store, who: { agentId: 'agent-b', mailboxId: 'box-1' }, grants: async () => [grant({ agentId: 'agent-b', writerNumbers: ['0B900'] })] }).run();
    expect(store.all().map(r => [r.agentId, r.messageId])).toEqual([['agent-a', 'mine'], ['agent-b', 'theirs']]);
    // The agent number is text: 0A417 and A417 are different writers.
    const zero = setup(new FakeGmail(copy('z')), { grants: async () => [grant({ writerNumbers: ['A417'] })] });
    await zero.run(); expect(zero.store.rows.size).toBe(0);
  });
});

describe('who sent it', () => {
  const check = (o: Parameters<typeof mail>[1]) => checkSender(mail('x', o).payload, SOURCES).state;
  it('accepts only Gmail\u2019s own pass for an approved address', () => {
    expect(check({})).toBe('verified');
    expect(check({ from: `"ARC Forms" <${ARC}>` })).toBe('verified');
    for (const o of [{ dmarc: 'fail' }, { dmarc: 'none' }, { dkim: 'fail' }, { d: 'mailservice.example' }, { d: 'notarc.example' }]) expect(check({ auth: [authFor(ARC, o)] }), JSON.stringify(o)).toBe('unverified');
    expect(check({ auth: [] })).toBe('unverified');
    expect(check({ auth: [authFor(ARC).replace('mx.google.com', 'mx.other.example')] })).toBe('unverified');
    expect(check({ auth: [authFor(ARC).replace('header.from=arc.example', 'header.from=evil.example')] })).toBe('unverified');
  });
  it('is not fooled by names, look-alikes or planted results', () => {
    expect(check({ from: `"${ARC}" <x@evil.example>` })).toBe('notListed');
    expect(check({ from: `"ARC <${ARC}>" <x@evil.example>` })).toBe('notListed');
    expect(check({ from: 'other@arc.example' })).toBe('notListed');
    expect(oneAddress([`${ARC}, x@evil.example`])).toBeNull();
    expect(oneAddress([ARC, ARC])).toBeNull();
    // A second result that claims to be Gmail's
    expect(check({ auth: [authFor(ARC, { dmarc: 'fail' }), authFor(ARC)] })).toBe('unverified');
    expect(check({ auth: [authFor(ARC), authFor(ARC, { dmarc: 'fail' })] })).toBe('unverified');
    // Smuggled in through a comment or a quoted return address
    expect(check({ auth: ['mx.google.com; spf=pass (x; dkim=pass header.i=@arc.example; dmarc=pass header.from=arc.example) smtp.mailfrom=x@evil.example'] })).toBe('unverified');
    expect(check({ auth: ['mx.google.com; spf=pass smtp.mailfrom="a; dkim=pass header.i=@arc.example ; dmarc=pass header.from=arc.example "@evil.example'] })).toBe('unverified');
    expect(check({ auth: [`${authFor(ARC, { dmarc: 'fail' })}; dmarc=pass header.from=arc.example`] })).toBe('unverified');
    for (const broken of ['mx.google.com; dmarc=pass (', 'mx.google.com; "', 'mx.google.com )']) expect(authStatements(broken)).toBeNull();
  });
  it('never reads the body of mail that is not proven', async () => {
    const s = setup(new FakeGmail(copy('spoof', FORM, { auth: [authFor(ARC, { dmarc: 'fail' })] }), copy('stranger', FORM, { from: 'x@evil.example' }),
      mail('arias', { from: 'weekly@arias.example', subject: 'Weekly production summary', text: 'numbers' }), copy('trash', FORM, { labels: [LABEL, 'TRASH'] })));
    const r = await s.run();
    expect(s.g.bodiesRead()).toEqual([]);
    expect(r).toMatchObject({ status: 'done', added: 1, held: 1, ignored: 3 });
    expect(s.store.get('spoof')).toMatchObject({ kind: 'unknown', holds: ['senderUnverified'], fields: null });
  });
});

describe('paging, repeats and restarts', () => {
  it('reads every page and saves the position taken before the first one', async () => {
    const s = setup(new FakeGmail(...many(7)));
    let late = false;
    s.g.before = (p, q) => { if (p === 'messages' && q.pageToken && !late) { late = true; s.g.arrive(copy('late', { ...FORM, policy: '00999999' }, { at: NOW - DAY })); } };
    expect(await s.run({ pageSize: 3 })).toMatchObject({ status: 'done', pages: 3 });
    expect(s.store.cursors.values().next().value!.cursor).toMatchObject({ historyId: '1000', pass: null, completedAt: NOW });
    expect(await s.run({ pageSize: 3 })).toMatchObject({ status: 'done' });
    expect(s.store.rows.size).toBe(8);
  });
  it('stops at the page limit and carries on next time', async () => {
    const s = setup(new FakeGmail(...many(7)));
    expect(await s.run({ pageSize: 2, maxPages: 2 })).toMatchObject({ status: 'more', pages: 2, added: 4 });
    expect(s.store.cursors.values().next().value!.cursor.historyId).toBeNull();
    expect(await s.run({ pageSize: 2, maxPages: 2 })).toMatchObject({ status: 'done', added: 3 });
  });
  it('gives the same result wherever it is interrupted', async () => {
    const whole = setup(new FakeGmail(...many(5))); await whole.run({ pageSize: 2 });
    const calls = whole.g.log.length, want = JSON.stringify(whole.store.all().map(r => r.messageId).sort());
    for (let at = 1; at <= calls; at++) {
      const s = setup(new FakeGmail(...many(5))); let n = 0;
      s.g.before = () => { if (++n === at) { if (at % 2) throw new Error('00123456 Testa Sample'); return 503; } };
      expect((await s.run({ pageSize: 2 })).status, `call ${at}`).toBe('interrupted');
      expect(s.store.cursors.values().next().value?.cursor.historyId ?? null).toBeNull();
      expect((await s.run({ pageSize: 2 })).status, `call ${at}`).toBe('done');
      expect(JSON.stringify(s.store.all().map(r => r.messageId).sort())).toBe(want);
    }
    for (const which of ['failAdd', 'failCursor'] as const) for (let at = 1; at <= 4; at++) {
      const s = setup(new FakeGmail(...many(5))); s.store[which] = at;
      expect(await s.run({ pageSize: 2 })).toMatchObject({ status: 'interrupted', reason: 'storage' });
      expect((await s.run({ pageSize: 2 })).status).toBe('done');
      expect(JSON.stringify(s.store.all().map(r => r.messageId).sort())).toBe(want);
    }
  });
  it('picks up new and newly labelled mail across history pages, once', async () => {
    const s = setup(new FakeGmail(copy('m1'))); await s.run();
    for (let i = 0; i < 5; i++) s.g.arrive(copy(`n${i}`, { ...FORM, policy: `0055500${i}` }), i % 2 ? 'labelsAdded' : 'messagesAdded');
    s.g.history.push({ at: ++s.g.position, id: 'n0', how: 'labelsAdded' }, { at: ++s.g.position, id: 'gone', how: 'messagesAdded' });
    let late = false;
    s.g.before = (p, q) => { if (p === 'history' && q.pageToken && !late) { late = true; s.g.arrive(copy('during', { ...FORM, policy: '00777777' })); } };
    expect(await s.run({ pageSize: 2, maxPages: 2 })).toMatchObject({ status: 'more', added: 4 });
    expect(await s.run({ pageSize: 2 })).toMatchObject({ status: 'done' });
    await s.run();
    expect(s.store.all().map(r => r.messageId).sort()).toEqual(['during', 'm1', 'n0', 'n1', 'n2', 'n3', 'n4']);
    expect(s.g.log.some(l => l.path === 'messages/not-this-field')).toBe(false);
    expect(await s.run()).toMatchObject({ status: 'done', seen: 0 });
  });
  it('never moves the position past mail that arrived during an unfinished scan', async () => {
    const position = (s: ReturnType<typeof setup>) => s.store.cursors.values().next().value!.cursor.historyId;
    const s = setup(new FakeGmail(...many(4))); await s.run({ pageSize: 2, maxPages: 1 });
    s.g.arrive(copy('between', { ...FORM, policy: '00888888' }, { at: NOW - 1 }));
    await s.run({ pageSize: 2 }); expect(position(s)).toBe('1000');
    await s.run(); expect(s.store.get('between')).toBeTruthy(); expect(position(s)).toBe('1001');
    for (let i = 0; i < 3; i++) s.g.arrive(copy(`h${i}`, { ...FORM, policy: `0044400${i}` }));
    await s.run({ pageSize: 2, maxPages: 1 }); s.g.position += 5;
    await s.run({ pageSize: 2 }); expect(position(s)).toBe('1004');
  });
  it('does not open a message again once it is saved', async () => {
    const s = setup(new FakeGmail(copy('m1'))); await s.run(); s.g.arrive(s.g.mail.pop()!, 'labelsAdded');
    expect(await s.run()).toMatchObject({ seen: 1, duplicates: 1, added: 0 }); expect(s.g.bodiesRead()).toEqual(['m1']);
  });
  it('restarts a pass once when Gmail no longer accepts a saved page', async () => {
    const s = setup(new FakeGmail(...many(5))); await s.run({ pageSize: 2, maxPages: 1 });
    let bad = 1; s.g.before = (_p, q) => { if (q.pageToken && bad-- > 0) return 400; };
    expect(await s.run({ pageSize: 2 })).toMatchObject({ status: 'done', added: 3, duplicates: 2 });
    const t = setup(new FakeGmail(...many(5))); await t.run({ pageSize: 2, maxPages: 1 });
    t.g.before = (_p, q) => (q.pageToken ? 400 : undefined);
    expect(await t.run({ pageSize: 2 })).toMatchObject({ status: 'interrupted', reason: 'badPage' });
  });
  it('scans again, within limits, when Gmail has dropped its history, and reports time it could not cover', async () => {
    let now = NOW; const s = setup(new FakeGmail(copy('m1')), { now: () => now }); await s.run();
    s.g.arrive(copy('m2', { ...FORM, policy: '00222222' }, { at: NOW + DAY })); s.g.position = 5000; s.g.oldest = 4000; now = NOW + 10 * DAY;
    expect(await s.run()).toMatchObject({ status: 'done', resynced: true, gap: true, openGaps: 1, added: 1 });
    s.g.position = 9000; s.g.oldest = 8000; now = NOW + 60 * DAY;
    expect(await s.run()).toMatchObject({ status: 'done', resynced: true, gap: true, openGaps: 2 });
    expect(s.store.cursors.values().next().value!.cursor).toMatchObject({ historyId: '9000', gaps: [{ from: NOW, to: NOW + 10 * DAY }, { from: NOW + 10 * DAY, to: NOW + 60 * DAY }] });
  });
  it('lets only one of two runs move the position', async () => {
    const g = new FakeGmail(...many(4)), store = new FakeStore();
    const r = await Promise.all([setup(g, { store }).run({ pageSize: 2 }), setup(g, { store }).run({ pageSize: 2 })]);
    expect(r.map(x => x.status).sort()).toEqual(['busyElsewhere', 'done']);
    expect(store.rows.size).toBe(4);
  });
});

describe('what is asked for and what is kept', () => {
  it('makes only the four read calls, and never asks for raw mail or an attachment', async () => {
    const pdf = { mimeType: 'application/pdf', filename: 'amendment.pdf', headers: [], body: { attachmentId: 'ATT-1', size: 900_000 } };
    const s = setup(new FakeGmail(copy('m1', FORM, { extraParts: [pdf] }), reply('m2', 'COD received.'))); await s.run(); s.g.arrive(copy('m3')); await s.run();
    for (const { path, query } of s.g.log) {
      expect(path).toMatch(/^(profile|messages|history|messages\/m\d)$/); expect(query.format ?? 'full').toMatch(/^(metadata|full)$/); expect(path).not.toContain('attachments');
    }
    expect(s.store.get('m1')).toMatchObject({ kind: 'deliveryCopy', holds: [] });
  });
  it('keeps no form value, address, subject, body, snippet or thread, and logs nothing', async () => {
    const spies = (['log', 'info', 'warn', 'error', 'debug'] as const).map(k => vi.spyOn(console, k));
    const s = setup(new FakeGmail(copy('m1'), reply('m2', 'COD received. The signed amendment is still required.'), copy('m3', FORM, { html: '<p>broken', text: null })));
    const reports = [await s.run()];
    s.g.before = () => 500; reports.push(await s.run()); s.g.before = () => {}; s.store.failCursor = 1; reports.push(await s.run());
    const kept = JSON.stringify([reports, s.store.all(), [...s.store.cursors.values()]]).toLowerCase();
    expect(s.store.rows.size).toBe(3);
    for (const v of [...Object.values(FORM).filter(x => x.length > 3), 'FICTIONAL-BANK', 'mail.example', 'arc.example', 'carrier.example', 'SNIPPET', 'thread-of', 'Submission of', 'still required', 'SECRET-IN', '1084'])
      expect(kept, v).not.toContain(v.toLowerCase());
    for (const spy of spies) expect(spy).not.toHaveBeenCalled();
  });
  it('fingerprints differ by agent, field and secret, and a short secret is refused', () => {
    const a = fingerprinter(SECRET, 'agent-a');
    expect(a('policyNumber', '00123456')).toBe(fingerprinter(SECRET, 'agent-a')('policyNumber', '00123456'));
    expect(new Set([a('policyNumber', '00123456'), a('policyNumber', '123456'), a('agentNumber', '00123456'), fingerprinter(SECRET, 'agent-b')('policyNumber', '00123456'), fingerprinter(new Uint8Array(32), 'agent-a')('policyNumber', '00123456')]).size).toBe(5);
    expect(() => fingerprinter(new Uint8Array(8), 'agent-a')).toThrow('RECEIPTS_SECRET_TOO_SHORT');
  });
  it('counts an outgoing questionnaire only when Dispatch recorded that exact send', async () => {
    const out = (id: string) => mail(id, { from: 'agent.a@mail.example', auth: [], labels: [LABEL, 'SENT'], subject: 'Testa Sample - High Blood Pressure Q - 00123456', text: 'attached' });
    const s = setup(new FakeGmail(out('sent-1'), out('sent-2')), { sends: [{ attemptId: 'try-1', messageId: 'sent-1' }] });
    expect(await s.run()).toMatchObject({ added: 1, ignored: 1 });
    expect(s.store.get('sent-1')).toMatchObject({ kind: 'questionnaireAccepted', attemptId: 'try-1', fields: null });
    expect(s.g.bodiesRead()).toEqual([]);
  });
  it('treats Policy Issue as unable to supply an original copy', async () => {
    const s = setup(new FakeGmail(copy('m1', FORM, { from: PI }))); await s.run();
    expect(s.store.get('m1')!.holds).toContain('wrongSource');
  });
});
