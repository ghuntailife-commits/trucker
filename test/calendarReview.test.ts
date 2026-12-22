// Codex's review of PR #22 (2026-12-21), kept as permanent regression tests: changes made in Google Calendar coming
// back into Dispatch. Made-up contacts only; fetch, Supabase and React are mocked, so nothing reaches Google.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { contact, TZ } from './helpers';
import { TAGS } from '../src/rules/tags';
import { useGoogleCalendar, wantedEvents } from '../src/live/useGoogleCalendar';
import { planSync, hashOf, recoverRows } from '../src/calendar/google';
import { googleChange } from '../src/calendar/reschedule';
import { clashesAt, eventMins } from '../src/calendar/duration';
import { moveBooking } from '../src/calendar/reschedule';
import { teamRows } from '../src/calendar/team';
import type { Contact } from '../src/rules/types';

vi.mock('react', () => ({ useEffect: () => {}, useRef: <T,>(x: T) => ({ current: x }), useState: <T,>(x: T) => [x, () => {}], useCallback: <T,>(x: T) => x }));
vi.mock('../src/live/supabase', () => ({ LIVE: true, db: () => ({ auth: { getSession: async () => ({ data: {} }) } }) }));
vi.mock('../src/app-store/useMyEvents', () => ({ useMyEvents: () => ({ ready: true, events: [], look: {} }) }));

type Rows = Parameters<typeof planSync>[1];
const at = Date.now() + 86_400_000, next = at + 3_600_000;
const appt = (over: Partial<Contact> = {}) => contact({ tag: TAGS.scheduled, callAt: at, confirmedAt: at - 1000, remOffAt: at, ...over });

/** One sync through the real hook. `mutate` runs while the request is out (another edit landing here meanwhile). */
async function run(item: Contact, moves: object[], mutate: (c: Contact) => void = () => {}) {
  const applied: Contact[] = [];
  vi.stubGlobal('fetch', async () => { mutate(item); return { json: async () => ({ connected: true, moves }) }; });
  await useGoogleCalendar('test', [item], TZ, true, changed => { applied.push(...changed); }).sync();
  return applied;
}
beforeEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

describe('appointment moved in Google Calendar (Codex probes 1-3)', () => {
  it('moves the reminders opt-out to the new time', async () => {
    const c = appt();
    const [v] = await run(c, [{ contactId: c.id, start: next }]);
    expect(v?.callAt).toBe(next);
    expect(v?.remOffAt).toBe(next);
  });
  it('clears the old confirmation', async () => {
    const c = appt();
    const [v] = await run(c, [{ contactId: c.id, start: next }]);
    expect(v?.confirmedAt ?? null).toBeNull();
  });
  it('ignores the answer when the time was changed here while the request was out', async () => {
    const c = appt();
    expect(await run(c, [{ contactId: c.id, start: next }], x => { x.callAt = next + 3_600_000; })).toEqual([]);
  });
  it('ignores the answer when the length was changed here meanwhile', async () => {
    const c = appt();
    expect(await run(c, [{ contactId: c.id, start: next }], x => { x.callLen = { at, mins: 60 }; })).toEqual([]);
  });
  it('ignores the answer for a booking closed meanwhile', async () => {
    const c = appt();
    expect(await run(c, [{ contactId: c.id, start: next }], x => { x.tag = TAGS.sold; })).toEqual([]);
  });
  it('a length change alone keeps the confirmation and the opt-out', async () => {
    const c = appt();
    const [v] = await run(c, [{ contactId: c.id, start: at, mins: 45, uid: `${c.id}:appt`, kind: 'appt' }]);
    expect(v && eventMins(v, 'appt')).toBe(45);
    expect(v?.confirmedAt).toBe(at - 1000);
    expect(v?.remOffAt).toBe(at);
  });
  it('an older answer arriving late never undoes a newer one', () => {
    const c = appt({ remOffAt: null });
    const sent = { kind: 'appt' as const, start: at, end: at + 30 * 60_000 };
    const moved = googleChange(c, { start: next }, sent, Date.now(), TZ);
    expect(moved?.callAt).toBe(next);
    expect(googleChange(moved!, { start: next + 7_200_000 }, sent, Date.now(), TZ)).toBeNull();
  });
});

describe('callbacks and lengths from Google Calendar (Codex probe 4)', () => {
  const plan1 = (c: Contact, g: { start: number; end: number }) => {
    const w = wantedEvents([c], Date.now())[0];
    const rows: Rows = [{ uid: w.uid, google_id: 'g', contact_id: c.id, start_at: at, hash: hashOf(w) }];
    return { w, plan: planSync([w], rows, new Map([['g', { ...g, cancelled: false }]]), Date.now()) };
  };
  it('a callback resized from 10 to 20 minutes comes back as 20', () => {
    const c = contact({ tag: TAGS.callback, callAt: at });
    const { w, plan } = plan1(c, { start: at, end: at + 1_200_000 });
    expect(plan.moves[0]?.mins).toBe(20);
    expect(plan.moves[0]?.kind).toBe('callback');
    const back = googleChange(c, plan.moves[0], { kind: 'callback', start: w.start, end: w.end }, Date.now(), TZ);
    expect(back && eventMins(back, 'callback')).toBe(20);
  });
  it('lengths under 5 minutes or over 8 hours are not taken', () => {
    expect(plan1(appt(), { start: at, end: at + 60_000 }).plan.moves).toEqual([]);
    expect(plan1(appt(), { start: at, end: at + 10 * 3_600_000 }).plan.moves).toEqual([]);
  });
});

describe('recovery', () => {
  it('a row lost to a failed database write is found again from Google, so no second event is made', () => {
    const c = appt();
    const w = wantedEvents([c], Date.now())[0];
    const rows = recoverRows([w], [], new Map([['g1', { start: at, cancelled: false, uid: w.uid }]]));
    expect(rows).toEqual([{ uid: w.uid, google_id: 'g1', contact_id: c.id, start_at: at, hash: '' }]);
    const plan = planSync([w], rows, new Map([['g1', { start: at, end: w.end, cancelled: false }]]), Date.now());
    expect(plan.moves).toEqual([]);
    expect(recoverRows([w], [], new Map([['g2', { start: at, cancelled: true, uid: w.uid }]]))).toEqual([]);
    expect(recoverRows([w], [], new Map([['g3', { start: at, cancelled: false, uid: 'someone-else:appt' }]]))).toEqual([]);
  });
  it('a failed sync does not throw, and the next sync applies the change', async () => {
    const c = appt();
    let calls = 0;
    const applied: Contact[] = [];
    vi.stubGlobal('fetch', async () => { if (calls++ === 0) throw new Error('network down'); return { json: async () => ({ connected: true, moves: [{ contactId: c.id, start: next }] }) }; });
    const hook = useGoogleCalendar('test', [c], TZ, true, ch => { applied.push(...ch); });
    await hook.sync();
    expect(applied).toEqual([]);
    await hook.sync();
    expect(applied.map(x => x.callAt)).toEqual([next]);
  });
});

describe('reschedule form and resizing (Codex items 5 and 7)', () => {
  it('the reschedule form is refused for a time already past, and nothing changes', () => {
    const c = appt();
    const r = moveBooking(c, 'appt', { at: Date.now() - 3_600_000 }, Date.now(), TZ);
    expect(r.refused).toMatch(/already passed/);
    expect(r.contact).toBe(c);
  });
  it('a reschedule for a booking already closed is refused', () => {
    const c = appt({ tag: TAGS.sold });
    expect(moveBooking(c, 'appt', { at: next }, Date.now(), TZ).refused).toBeTruthy();
  });
  it('a longer booking is checked against everything it would now run into', () => {
    const busy = [{ start: at + 30 * 60_000, end: at + 60 * 60_000, label: 'Appointment or callback' }];
    expect(clashesAt(busy, at, 30 * 60_000)).toEqual([]);            // ends as the next one starts: fine
    expect(clashesAt(busy, at, 45 * 60_000)).toHaveLength(1);         // stretched to 45 minutes: overlaps
  });
  it('team calendar blocks carry each booking\'s real length', () => {
    const rows = teamRows('a1', [appt({ callLen: { at, mins: 60 } }), contact({ tag: TAGS.callback, callAt: at + 1 })], at - 1, at + 86_400_000);
    expect(rows.map(r => r.m)).toEqual([60, 10]);
  });
});
