'use client';
import { ColumnResizer } from './ui/colResize';
import { startIncomingRing, DEFAULT_RING } from '../src/live/ringback';
import { RingPicker } from './ui/ringPick';
import { Suspense, Fragment, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { useDialer } from '../src/app-store/useDialer';
import type { Contact } from '../src/rules/types';
import type { DialerKey } from '../src/rules/engine';
import { notesNewestFirst, isHistoryNote, splitByNumber } from '../src/rules/notes';
import { tagShort, tagKind } from '../src/rules/tags';
import { digits10, fmtPhone } from '../src/contacts/phones';
import { mdTime, md, sameDay, dayKey, contactTz, startOfDay, addDays } from '../src/rules/time';
import type { Goals } from '../src/team/goals';
import { dialStreak, weekAhead } from '../src/home/glance';
import { parseWhenFor } from '../src/rules/parseWhen';
import { callContext } from '../src/brief/callContext';
import { reachByDial } from '../src/rules/stats';
import { QUALIFIERS, promoteBackup } from '../src/rules/engine';

import { ContactsPage } from './ui/contacts';
import { useGoogleCalendar } from '../src/live/useGoogleCalendar';
import { NeedsPage } from './ui/needs';
import { PosPage, PosOnLine } from './ui/pos';
import { allNumbers, callable, dialBlock, startNumber } from '../src/pos/policy';
import { DncContext, DncNote } from './ui/contactActions';
import { optedOut, optOutNote, optOutNumbers } from '../src/optout/optOut';
import { useOptOuts } from '../src/optout/useOptOuts';
import { callGate, type Ask } from '../src/optout/gate';
import { useNumberSheet } from '../src/app-store/useNumberSheet';
import { AppointmentsPage } from './ui/appointments';
import { ResultsPage } from './ui/results';
import { REAL_SEED } from '../src/app-store/realSeed';
import { ResultForm, type ResultKind, type ResultInitial } from './ui/forms';
import type { AmendTarget } from '../src/rules/amend';
import { saleAlp, pAt } from '../src/rules/results';
import { funnel, rangeFor } from '../src/reports/results';
import { pace as productionPace } from '../src/home/exec';
import { prodMonth } from '../src/rules/prodMonth';
import { weekKey, weekStandard, monthStandard } from '../src/team/board';
import { QueueProgress, QueueHint } from './ui/queueProgress';
import { dialLine, priorityDue } from '../src/today/line';
import { meetingLabel } from '../src/today/meetingLabel';
import { upcomingContacts } from '../src/today/queuePreview';
import desk from './ui/todayDesk.module.css';
import queueStyle from './ui/queueProgress.module.css';
import { AllSearch } from './ui/allSearch';
import { ArcPage } from './ui/arc';
import { realPresentations } from '../src/reports/presented';
import { StatusPage } from './ui/status';
import { useUpdateCheck } from '../src/live/useUpdateCheck';
import { MoveContacts } from './ui/transfer';
import { Dialog, TZ, TZ_ABBR, TZ_NAME, ZONE_TZ, chipClass, localTime, Ico, IC, fmtSecs, ZONE_NAME, timeOnly, saveText, NoteText, useBackdropClose, SpouseLine, SwipeAway } from './ui/shared';
import { loadAgentData, useTeam, type Team } from '../src/app-store/useTeam';
import { useMyEvents } from '../src/app-store/useMyEvents';
import { HeadsetDialog } from './ui/headset';
import { occurrencesBetween } from '../src/calendar/myEvents';
import { visibleAgents, descendants, pagesFor, quoNumbers, viewers, type AgentId, type Page, type ViewerId } from '../src/team/agents';
import { TeamPage, HealthList } from './ui/team';
import { AdminPage } from './ui/admin';
import { ResultsHub } from './ui/resultsHub';
import { PilotPage } from './ui/pilotDesk';
import { PilotHome, PilotToday } from './ui/pilotLinks';
import { usePilot, usePilotFresh } from './ui/pilotState';
import pilotLayer from './ui/productionParts.module.css';
import { AddAgentDialog } from './ui/addAgent';
import { Signups } from './ui/signups';
import { QuoText } from './ui/quo';
import { pickFrom } from '../src/quo/localMatch';
import { recentEvents, ago, type Recent } from '../src/home/recent';
import { useTeamFeed } from '../src/live/useTeamFeed';
import { feedText, type Snap, type FeedKind } from '../src/team/feed';
import { FeedToasts } from './ui/feedToasts';
import { SalesCard } from './ui/salesCard';
import { useFeedSocial } from '../src/live/useFeedSocial';
import { LiveWave } from './ui/liveWave';
import { useCellPref, RingCellDialog } from './ui/ringCell';
const NONE: never[] = [];
const FEED_TONE: Record<FeedKind, Recent['tone']> = { leads: 'blue', sale: 'green', presented: 'amber', booked: 'violet', social: 'green' };
const FEED_GO: Record<FeedKind, Recent['go']> = { leads: 'contacts', sale: 'results', presented: 'results', booked: 'appts', social: undefined };

/** Local match for calls (George, 2026-11-27): Quo's app can't be told which line to call from, so the Call button
 *  says which of the agent's numbers is closest to the contact. Only when they have more than one. */
function localLine(me: { quoNumber?: string }, to: string) {
  const mine = quoNumbers(me.quoNumber);
  if (mine.length < 2) return null;
  const p = pickFrom(mine, to), d = p.from.replace(/\D/g, '').slice(-10);
  return { label: `Quo · use ${d.slice(0, 3)} line`, title: `Pick (${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)} in Quo: ${p.why}` };
}
import { CtxMenu, contactEntries, RemoveDialog, TodaySettings } from './ui/contactActions';
import { useSort } from './ui/sort';
import { CoachPage } from './ui/coach';
import { LibraryPage, LicensesDialog } from './ui/library';
import { useLibrary } from '../src/app-store/useLibrary';
import { ProfileMenu, ShortcutsDialog, ProfileDialog } from './ui/profile';
import { useProfiles } from '../src/live/useProfiles';
import { shownName } from '../src/team/profile';
import { buildBrief, briefKind } from '../src/brief/brief';
import { factsByTopic, lastCallNotes, readFacts } from '../src/brief/profile';
import { profileBackfill } from '../src/live/coachClient';
import { TZ_CHOICES, saveMyTz } from '../src/rules/myZone';
import { loadState, saveState } from '../src/app-store/store';
import { useAiBrief } from '../src/live/useAiBrief';
import { MENU_PAGES } from '../src/team/agents';
import { TrainingPage, TrainingTeamPage, type Drill } from './ui/training';
import { CommandCenter } from './ui/commandCenter';
import { Sidebar, useSidebar, Mark, Wordmark } from './ui/sidebar';
import { HomePage, type HomeGlance } from './ui/home';
import { useDialBoard } from '../src/live/useDialBoard';
import { dailyNote, waitingCounts } from '../src/home/dailyNote';
import { mondayNote } from '../src/team/coaching';
import { needsGroup } from '../src/contacts/needs';
import { isOpen as sheetOpen, needsLook as sheetLook } from '../src/numbers/sheet';
import { healthCheck, healthCount } from '../src/team/health';
import { suggestText, type TextKey } from '../src/quo/quo';
import { useMyTexts } from '../src/app-store/useMyTexts';
import { FollowUpEmailDialog, SignatureDialog, type EmailStart } from './ui/followUpEmail';
import { MeetingEmailDialog } from './ui/meetingEmail';
import { IntroEmailDialog } from './ui/introEmail';
import { Reminders } from './ui/reminders';
import { HardcardPhotos } from './ui/hcPhotos';
import { AddToToday } from './ui/contactsNext';
import { DialListBuilder, ListPicker, useListCtx } from './ui/dialList';
import type { Recipe } from '../src/contacts/dialList';
import { QuestionnaireDialog } from './ui/questionnaires';
import { CashValueDialog, type CvPrefill } from './ui/cashValue';
import { ageOf } from '../src/contacts/age';
import { HealthPanel } from './ui/healthPanel';
import { useSupport, SupportDialog } from './ui/support';
import { BusinessCardDialog } from './ui/businessCard';
import { MyAddDialog } from './ui/myAdd';
import { useIncomingCall } from '../src/live/useIncomingCall';
import { useTwilio, type CallEnd } from '../src/live/useTwilio';
import { useTelnyx } from '../src/live/useTelnyx';
import { MyTextsDialog } from './ui/myTexts';
import { MyEmailsDialog } from './ui/myEmails';
import { useMyEmails } from '../src/app-store/useMyEmails';
import { MyRemindersDialog } from './ui/myReminders';
import { useReminderLog } from '../src/app-store/useReminderLog';
import { forsContact, rulesFor } from '../src/reminders/plan';
import { LIVE, signOut, db as supaDb, type Person } from '../src/live/supabase';
import { LiveGate, useSaveStatus } from './ui/live';
import { ChangeNotices } from './ui/changeNotices';
import { useOneTab } from '../src/live/oneTab';
import { newQuoEvents, markQuoApplied, sendQuoText } from '../src/live/quoClient';
import { confirmsAppt } from '../src/rules/confirmText';
import { usePhone } from '../src/live/usePhone';
import { PhonePage, PhoneWindow, phoneBadge, useWho, type PhoneTab } from './ui/phone';
import { VoicemailDialog } from './ui/voicemail';
import { matchContact } from '../src/quo/quo';
import { openExternal, writeNow } from '../src/live/kvStore';

/** Auto-dial when a voicemail machine answers: 'hangup' logs it as No answer and dials the next contact; 'stay' keeps the agent on to leave a message. */
const AUTO_VOICEMAIL: 'hangup' | 'stay' = 'hangup';

/** Calendar changes the toast offers to undo, by their undo label (calendar engine, 2026-12-21). */
const CAL_UNDO: Record<string, string> = { reschedule: 'reschedule', 'Move callback': 'callback move', 'Resize appointment': 'length change', 'Resize callback': 'length change' };
const PAGE_LABEL: Record<Page, string> = { home: 'Home', today: 'Today', phone: 'Phone', appts: 'Appointments', contacts: 'Contacts', pos: 'POS', needs: 'Needs Number', results: 'Results', production: 'Production', coach: 'Coaching', training: 'Training', arc: 'Ask Spotter', team: 'Team', library: 'Contact library', settings: 'Settings', status: 'System status', admin: 'Admin' };
const ROLE_LABEL = { admin: 'admin', lead: 'team lead', agent: 'agent', boss: 'results only', manager: 'manager' } as const;

/** Day or night, remembered in this browser. */
// survives the screen reloading when Search every agent switches to another agent's Dispatch
/** `results`: this person's screen opens on Results, not Home. Set just before switching to them. */
const PENDING: { pick: { agent: string; id: string } | null; results: string | null } = { pick: null, results: null };

function useTheme() {
  const [theme, setTheme] = useState<'light' | 'dark' | null>(null);
  useEffect(() => {
    let t: string | null = null;
    try { t = localStorage.getItem('trucker-theme'); } catch { /* */ }
    setTheme(t === 'dark' || t === 'light' ? t : window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  }, []);
  useEffect(() => {
    if (!theme) return;
    document.documentElement.dataset.theme = theme;
    try { localStorage.setItem('trucker-theme', theme); } catch { /* */ }
  }, [theme]);
  return [theme, setTheme] as const;
}

export default function App() {
  return LIVE ? <LiveGate>{p => <Main person={p} />}</LiveGate> : <Main />;
}

function Main({ person }: { person?: Person }) {
  const t = useTeam(person);
  const [theme, setTheme] = useTheme();
  const [now] = useState(() => Date.now());
  const [addingAgent, setAddingAgent] = useState(false);
  const [mgrPage, setMgrPage] = useState<'team' | 'training'>('team');
  // counts up to load an agent's Dispatch again, so a change starts from their latest copy
  const [opened, setOpened] = useState(0);
  const oneTab = useOneTab(LIVE && person && t.ready && t.viewer === person.agent_id ? `${person.agent_id}` : null);
  if (!t.ready) return <div className="empty dispatch-loading" role="status">Loading Dispatch…</div>;
  if (t.viewer === 'boss') return (
    <div className="shell">
      <div className="demo-banner">Demo: the boss&rsquo;s view. Results and totals for the team, no contact details. Austin&rsquo;s and Gracie&rsquo;s numbers are made up.</div>
      <header className="top">
        <div className="brand"><Mark size={28} /><Wordmark height={22} /><span className="who">Boss · results only</span></div>
        <nav className="nav"><button className="on" aria-current="page">Team</button></nav>
        <div className="tools"><ProfileMenu t={t} theme={theme} setTheme={setTheme} items={[]} /></div>
      </header>
      <TeamPage t={t} now={now} />
    </div>
  );
  // a manager (George, 2026-12-14: Victor) has no lists of their own: the Team page, and View as to open any agent but George
  if (person?.role === 'manager' && t.viewer === person.agent_id && !t.me) return (
    <div className="shell">
      <header className="top">
        <div className="brand"><Mark size={28} /><Wordmark height={22} /><span className="who">{person.name} · manager</span></div>
        <nav className="nav">{([['team', 'Team'], ['training', 'Training']] as const).map(([id, l]) => <button key={id} className={mgrPage === id ? 'on' : ''} aria-current={mgrPage === id ? 'page' : undefined} onClick={() => setMgrPage(id)}>{l}</button>)}</nav>
        <div className="tools">
          <label className="viewas" title="See any agent's Dispatch as they see it">
            <select aria-label="View as" value={t.viewer} onChange={e => t.setViewer(e.target.value as ViewerId)}>
              <option value={person.agent_id}>View as: pick an agent</option>
              {t.team.agents.filter(a => a.active && a.role !== 'admin').map(a => <option key={a.id} value={a.id}>View as: {a.name}</option>)}
            </select>
          </label>
          <button className="btn sm" onClick={() => setAddingAgent(true)}>Add agent</button>
          <ProfileMenu t={t} theme={theme} setTheme={setTheme} items={[]} />
        </div>
      </header>
      {mgrPage === 'training' ? <TrainingTeamPage me={person.agent_id} agents={t.team.agents} now={now} /> : <>
        <div className="rgrid" style={{ padding: '12px 0 0' }}><Signups onApproved={a => t.addAgent(a)} /></div>
        <TeamPage t={t} now={now} onViewAs={id => t.setViewer(id)} />
      </>}
      {addingAgent && <AddAgentDialog agents={t.team.agents} onClose={() => setAddingAgent(false)} onAdded={a => t.addAgent(a)} />}
    </div>
  );
  const agent = t.viewer as AgentId;
  // One tab at a time on your own Dispatch (George, 2026-12-09): a second tab worked from an old copy and undid results
  // and Google Calendar events. The admin looking at someone else saves through their inbox, so that isn't limited.
  if (oneTab.locked) return (
    <div className="onetab"><div className="onetabc">
      <Mark size={36} />
      <h1 className="serif">Dispatch is open in another tab</h1>
      <p>Use one tab at a time, so your results, appointments and Google Calendar stay in step. Close this tab, or use Dispatch here instead.</p>
      <button className="btn primary" onClick={oneTab.takeOver}>Use Dispatch in this tab</button>
    </div></div>
  );
  // a rules change in Settings reloads the dialer with the new rules
  return <Today key={agent + opened + JSON.stringify(t.team.rules)} t={t} agent={agent} theme={theme} setTheme={setTheme} onReopen={() => setOpened(n => n + 1)} />;
}

/** A sale or no-sale whose contact is gone (Production Desk): enough of a contact for the form header. */
function whoContact(m: { initial?: ResultInitial }): Contact | undefined {
  const w = m.initial?.sale?.who ?? m.initial?.noSale?.who;
  return w ? ({ id: '', first: w.first, last: w.last, phone: w.phone, backup: '', company: w.company, job: '', list: w.list } as unknown as Contact) : undefined;
}
type Modal = null | { kind: ResultKind; id: string; amend?: AmendTarget; initial?: ResultInitial };
type QuoModal = null | { id: string; apptAt?: number | null; first?: TextKey | 'reply'; afterBook?: boolean };
const UNDO_LABEL: Record<string, string> = { noanswer: 'No answer', voicemail: 'Voicemail', callback: 'Callback', notint: 'Not interested',
  bad: 'Bad number', appt: 'Appointment', hungup: 'Hung up', calledinto: 'Called into', dnc: 'Do not call', note: 'note', sold: 'Sold', presented: 'Presented', noshow: 'No-show', reschedule: 'Move', confirm: 'Confirmed', tag: 'Qualifier' };
type Filter = 'Priority' | 'All' | 'Callback' | 'FollowUp' | 'NoShow' | 'NewNumber' | 'Retry' | 'Fresh';
const FILTERS: [Filter, string][] = [['All', 'All'], ['Priority', 'Priority'], ['Callback', 'Callbacks'], ['FollowUp', 'Follow-ups'], ['NoShow', 'No-shows'], ['NewNumber', 'New numbers'], ['Retry', 'Retry'], ['Fresh', 'Fresh']];
const baseWhy = (why: string) => why.replace(/^DONE TODAY - /, '');
const groupOf = (why: string): Filter => {
  const k = chipClass(baseWhy(why));
  return k === 'Callback' || k === 'FollowUp' || k === 'NoShow' || k === 'NewNumber' || k === 'Fresh' ? k : 'Retry';
};
const money = (n: number) => '$' + Math.round(n).toLocaleString('en-US');
const hourOf = (t: number) => Number(new Intl.DateTimeFormat('en-US', { timeZone: TZ, hour: 'numeric', hourCycle: 'h23' }).format(t));
const hourLabel = (h: number) => (h % 12 || 12) + (h < 12 ? 'a' : 'p');

function Today({ t, agent, theme, setTheme, onReopen }: { t: Team; agent: AgentId; theme: 'light' | 'dark' | null; setTheme: (x: 'light' | 'dark') => void; onReopen: () => void }) {
  const me = t.team.agents.find(a => a.id === agent)!;
  const d0 = useDialer(agent, useMemo(() => ({ ...t.cfg, tz: TZ }), [t.cfg]));   // the agent's own time zone (profile menu)
  // the monthly goal lives in Settings, so George can set everyone's
  const d = { ...d0, goal: me.goal, setGoal: (g: number) => { t.setAgent(agent, { goal: g }); d0.say(`Monthly goal set to $${g.toLocaleString('en-US')}.`); } };
  const ns = useNumberSheet(agent, d0.contacts ?? [], d0.now, TZ, d0.batch, d0.say, !!d0.ready);
  const lib = useLibrary(agent, { contacts: d0.contacts ?? [], batch: d0.batch }, TZ, !LIVE || t.person?.role === 'admin', t.team.agents.map(a => a.id));
  // Do Not Call across the team: the library's DNC check (the admin's own screen) and what the server says about this
  // agent's numbers. Every call this screen places goes through mayCall (George, 2026-12-22).
  const optOuts = useOptOuts(agent, d0.contacts ?? NONE as Contact[], !!d0.ready);
  const dncElsewhere = useMemo(() => new Set([...optOuts.elsewhere, ...lib.lib.filter(c => c.dncCheck).flatMap(c => [digits10(c.phone), digits10(c.backup)]).filter(n => n.length === 10)]), [lib.lib, optOuts.elsewhere]);
  const posDnc = useMemo(() => [...dncElsewhere], [dncElsewhere]);
  const offNums = useMemo(() => new Set([...optOutNumbers(d0.contacts ?? []), ...dncElsewhere]), [d0.contacts, dncElsewhere]);
  const noCall = (num: string, c?: Contact) => (c?.pos ? dialBlock(c, digits10(num)) : '') || ((c && optedOut(c)) || offNums.has(digits10(num)) ? 'is on Do Not Call' : '');
  const mayCall = (num: string, c?: Contact) => {
    const why = noCall(num, c);
    if (why) d0.say(`That number ${why}. Not dialed.`, 'warn');
    return !why;
  };
  // taking a contact off Do Not Call: the server decides and frees the numbers first, then this screen changes
  const dncDesk = { me: LIVE ? (t.person?.agent_id ?? '') : agent, admin: LIVE ? t.person?.role === 'admin' : agent === 'george', lift: async (c: Contact, reason: string) => {
    const still = await optOuts.lift(c, reason);
    d0.liftDnc(c.id, { byName: t.team.agents.find(a => a.id === (LIVE ? t.person?.agent_id : agent))?.name ?? 'Dispatch', reason });
    d0.say(`${c.first} ${c.last} is off Do Not Call.${still.length ? ` ${still.map(n => fmtPhone(n)).join(', ')} stays blocked: another contact has it on Do Not Call.` : ''}`, still.length ? 'warn' : 'ok');
  } };
  // plain phone links (texts with a number in them, cards without a Call button) follow the same rule
  const mayRef = useRef(mayCall); mayRef.current = mayCall;
  // the server is asked again right before each call. No clear yes: nothing is dialed, auto-dial stops, and only the
  // agent's own Try again starts it (George, 2026-12-22)
  const [checking, setChecking] = useState<string | null>(null);
  const [unchecked, setUnchecked] = useState<{ num: string; why: string; again: () => void } | null>(null);
  const placeRef = useRef<(n: string) => ReturnType<typeof optOuts.mayPlace>>(optOuts.mayPlace);
  placeRef.current = n => optOuts.mayPlace(n, LIVE && me.twilio ? ((me.carrier ?? t.team.carrier) === 'telnyx' ? 'telnyx' : 'twilio') : undefined);
  const gate = useMemo(() => callGate(n => placeRef.current(n), setChecking), []);
  const askRef = useRef<(num: string, o: { place: () => void; again: () => void; blocked?: () => void; contact?: string }) => void>(() => {});
  useEffect(() => () => { gate.cancel(); setUnchecked(null); }, [agent, gate]);
  useEffect(() => {
    const onLink = (e: MouseEvent) => {
      const href = (e.target as HTMLElement)?.closest?.('a[href^="tel:"]')?.getAttribute('href');
      if (!href) return;
      e.preventDefault(); e.stopPropagation();
      const go = () => { if (mayRef.current(href.slice(4))) askRef.current(href.slice(4), { place: () => openExternal(href), again: go }); };
      go();
    };
    document.addEventListener('click', onLink, true);
    return () => document.removeEventListener('click', onLink, true);
  }, []);
  // resting contacts go back to the library's Resting tab: when Dispatch opens and every 10 minutes (George, 2026-12-04)
  const sweepRef = useRef(d0.restSweep); sweepRef.current = d0.restSweep;
  useEffect(() => {
    if (!d0.ready) return;
    const go = () => { if (!document.hidden) void sweepRef.current(me.name).catch(() => {}); };
    const first = setTimeout(go, 5_000), id = setInterval(go, 10 * 60_000);
    return () => { clearTimeout(first); clearInterval(id); };
  }, [d0.ready, agent]); // eslint-disable-line react-hooks/exhaustive-deps
  const [licOpen, setLicOpen] = useState(false);
  const [tzOpen, setTzOpen] = useState(false);
  const [moveIds, setMoveIds] = useState<string[] | null>(null);
  const [quick,setQuick] = useState<'add'|'appt'|'callback'|null>(null);
  const [openAppt, setOpenAppt] = useState<{ id: string; at: number | null } | null>(null);   // Home > appointment > its card   // admin: Contacts tab > Move to another agent
  const [allOpen, setAllOpen] = useState<string | null>(null);   // admin: search every agent
  // admin: bring an agent's old-sheet work into Dispatch; reopens itself after Google's permission screen
  const [pendingPick, setPendingPick0] = useState<{ agent: string; id: string } | null>(() => PENDING.pick);
  const setPendingPick = (v: { agent: string; id: string } | null) => { PENDING.pick = v; setPendingPick0(v); };
  // The agent's time zone follows them to other computers (kv dispatch-tz-<id>); a change reloads so every screen uses it.
  const tzKey = `dispatch-tz-${t.person?.agent_id ?? agent}`;
  useEffect(() => { loadState<string>(tzKey).then(v => { if (v && v !== TZ && saveMyTz(v)) location.reload(); }).catch(() => {}); }, [tzKey]);
  // saved to the account BEFORE the reload: the normal save waits 1.2 s, so a reload at 0.3 s kept the old zone and the
  // load above switched it right back (George, 2026-12-01: "keeps switching to central time after i switch it to eastern")
  const pickTz = async (tz: string) => {
    if (!saveMyTz(tz)) return;
    try { if (LIVE) await writeNow(tzKey, tz); else saveState(tzKey, tz); } catch { saveState(tzKey, tz); return; }
    setTimeout(() => location.reload(), 300);
  };
  const calApply = useCallback((changed: Contact[], msg: string) => d0.batch('Moved in Google Calendar', { changed }, msg), [d0.batch]);
  const dRef0 = useRef(d0); dRef0.current = d0;
  const cal = useGoogleCalendar(agent, d0.contacts ?? [], TZ, !!d0.ready, calApply, moved => {
    for (const m of moved) { const old = matchContact(dRef0.current.contacts ?? [], m.from.phone); if (old && old.id !== m.contact.id) dRef0.current.moveFacts(old.id, m.contact.id, m.from.at, m.note); }
  });
  // matching a presentation to another contact also moves what it taught us about them (George, 2026-12-03)
  const calCoach = useMemo(() => ({ ...cal, meetAssign: (eventId: string, contact: { id: string; n: string; p: string } | 'skip', from?: { phone: string; at: number }) => {
    if (contact !== 'skip' && from) { const old = matchContact(dRef0.current.contacts ?? [], from.phone); if (old && old.id !== contact.id) dRef0.current.moveFacts(old.id, contact.id, from.at); }
    return cal.meetAssign(eventId, contact);
  } }), [cal]);
  // admin "View as" (George, 2026-11-26): any agent's Dispatch, from the top bar
  const selfId = (t.person?.agent_id ?? 'george') as AgentId;
  const canViewAs = !LIVE || t.person?.role === 'admin' || t.person?.role === 'manager';
  const isAdmin = !LIVE || t.person?.role === 'admin';   // search every agent: admin only
  // team calendar on Appointments (George, 2026-12-01): the admin sees every agent, a team lead their own agents
  const myRole = LIVE ? t.person?.role : t.role;
  const teamCal = agent !== selfId ? undefined : myRole === 'admin' ? t.team.agents.filter(a => a.active && a.id !== selfId).map(a => ({ id: a.id, name: a.name }))
    : myRole === 'lead' ? t.team.agents.filter(a => a.active && a.leadId === selfId).map(a => ({ id: a.id, name: a.name })) : undefined;
  // Training (George, 2027-01-01): who this person looks after there, and the drill Coaching sent them to
  const trainTeam = useMemo(() => { const on = t.team.agents.filter(a => a.active); if (myRole === 'admin') return on.map(a => a.id); if (myRole === 'manager') return on.filter(a => a.role !== 'admin').map(a => a.id);
    return myRole === 'lead' ? descendants(t.team.agents, selfId).filter(a => a.active).map(a => a.id) : []; }, [t.team.agents, myRole, selfId]);
  const [drill, setDrill] = useState<Drill | null>(null), clearDrill = useCallback(() => setDrill(null), []);
  // the agent's own events and calendar settings: reminders before events and appointments (George, 2026-12-01)
  const myCal = useMyEvents(agent);
  const occDay = Math.floor(Date.now() / 3_600_000);
  const myOcc = useMemo(() => occurrencesBetween(myCal.events, occDay * 3_600_000 - 86_400_000, occDay * 3_600_000 + 3 * 86_400_000, TZ), [myCal.events, occDay]);
  // George's own pilot (T-030). Every way in waits until the server says it is his. Off unless the build says so
  const pilotGo = useRef<(p: Page) => void>(() => {}), pilot = usePilot({ agent, selfId, isAdmin: LIVE && isAdmin, clock: d0.now, tz: TZ, goTo: p => pilotGo.current(p) });
  // POS policyholders (George, 2026-12-21): a page only for agents given POS access (and the admin, who imports them)
  const pages = pagesFor(t.role).filter(p => (p !== 'coach' || t.role === 'admin' || me.quo || me.twilio) && (p !== 'pos' || isAdmin || !!me.pos));
  if (pilot.open && t.role === 'admin') pages.splice(pages.indexOf('results') + 1, 0, 'production');
  // team feed (George, 2026-11-27): everyone's leads, sales, presentations and bookings
  const feedSnap = useMemo(() => ({ contacts: d0.contacts ?? NONE, log: d0.log ?? NONE, sales: d0.sales ?? NONE, noSales: d0.noSales ?? NONE }) as Snap,
    [d0.contacts, d0.log, d0.sales, d0.noSales]);
  // display name and photo (George, 2026-11-28); the official name stays in Settings and reports
  const prof = useProfiles(agent);
  const myName = shownName(me.name, prof.mine);
  const [profOpen, setProfOpen] = useState(false);
  const feed = useTeamFeed({ id: agent, name: myName }, feedSnap, !!d0.ready, isAdmin);
  const social = useFeedSocial({ id: agent, name: myName }, !!d0.ready, feed.items);   // likes and comments on sales (George, 2026-11-30)
  const quoOn = me.quo;
  /** Texts go through Dispatch's own numbers when that's on for the agent (George, 2026-11-27), else Quo. */
  // agents with both pick in the text box which one sends; Dispatch remembers their last pick (George, 2026-11-28)
  const textBoth = !!me.twilioText && !!quoOn;
  const [textPick, setTextPick] = useState<'dispatch' | 'quo'>(() => {
    try { return localStorage.getItem(`dispatch-textvia-${agent}`) === 'quo' ? 'quo' : 'dispatch'; } catch { return 'dispatch'; } });
  const pickTextVia = (v: 'dispatch' | 'quo') => { setTextPick(v); try { localStorage.setItem(`dispatch-textvia-${agent}`, v); } catch { /* remembered for this visit */ } };
  const textVia: 'dispatch' | 'quo' | null = textBoth ? textPick : me.twilioText ? 'dispatch' : quoOn ? 'quo' : null;
  const textOn = !!textVia;
  const textBtn = textVia === 'dispatch' || textBoth ? 'Text' : 'Text with Quo';
  const [quo, setQuo] = useState<QuoModal>(null);
  const [textIn, setTextIn] = useState<{ id: string; name: string; text: string } | null>(null);
  const [textsOpen, setTextsOpen] = useState(false);
  const [emailsOpen, setEmailsOpen] = useState(false);
  const [remOpen, setRemOpen] = useState(false);
  const myTexts = useMyTexts(agent);
  const myEmails = useMyEmails(agent);
  const remLive = (LIVE ? !!me.autoRemind && !!me.twilioText : true) && !myTexts.texts.reminders?.paused;   // the demo shows them on
  const remSent = useReminderLog(agent, remLive);
  const remProps = me.twilioText || !LIVE ? { rules: rulesFor(myTexts.texts, t.team.autoReminders, agent), sent: remSent, live: remLive, onSetup: () => setRemOpen(true) } : undefined;
  /** The agent's "right after booking" confirmation goes out on its own for this contact (George, 2026-12-11). */
  const autoBooked = (c: Contact) => remLive && !!remProps?.rules.some(r => r.on && r.when.kind === 'booked' && forsContact(r.for, c));
  /** Sends it now instead of at the next 10-minute run (twice, in case the booking hadn't saved yet). */
  const kickReminders = () => { if (!LIVE) return; for (const ms of [5000, 25000]) setTimeout(async () => {
    const { data } = await supaDb().auth.getSession();
    fetch('/api/reminders/now', { method: 'POST', headers: { Authorization: `Bearer ${data.session?.access_token ?? ''}` } }).catch(() => { /* the cron sends it */ });
  }, ms); };
  // follow-up emails after a sale or no-sale, and the signature they end with (George, 2026-11-27)
  const [fuMail, setFuMail] = useState<EmailStart | null>(null);
  const [sigOpen, setSigOpen] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [bcardOpen, setBcardOpen] = useState(false);
  const [cellOpen, setCellOpen] = useState(false);
  const cellPref = useCellPref(agent);
  const [meetMail, setMeetMail] = useState<Contact | null>(null);
  const [introMail, setIntroMail] = useState<Contact | null>(null);
  const [formsFor, setFormsFor] = useState<Contact | null>(null);
  const [formsPreset, setFormsPreset] = useState<string[] | undefined>();
  const [healthFor, setHealthFor] = useState<Contact | null | 'none'>(null);   // health questions panel (George, 2026-12-14)
  const [cvFor, setCvFor] = useState<CvPrefill | null>(null);   // cash value calculator (George, 2026-12-16)
  const mailFor = (c: Contact, kind: 'sale' | 'nosale' | 'meeting' | 'intro' | 'forms' | 'arc' | 'health' | 'cv', sale?: { email?: string; monthly?: number; wholeLife?: number; alpType?: string },
                   spouse?: { first: string; sale: { monthly: number; wholeLife: number; alpType: string } }) => {
    if (kind === 'arc') { setArcFor(c.id); setPage('arc'); return; }   // Ask ARC about this client (George, 2026-12-12)
    // from the contact menu: the latest sale and its spouse policy fill the email (George, 2026-12-10)
    const last = (kind === 'sale' || kind === 'cv') && !sale ? [...d.sales].reverse().find(x => x.contactId === c.id && !x.spouse) : undefined;
    const sp0 = last ? d.sales.find(x => x.spouse && x.contactId === c.id && x.at === last.at) : undefined;
    const s = sale ?? last;
    const sp = spouse ?? (sp0 ? { first: sp0.who?.first ?? '', sale: sp0 } : undefined);
    if (kind === 'forms') { setFormsPreset(undefined); setFormsFor(c); return; }
    if (kind === 'cv') { setCvFor({ name: `${c.first} ${c.last}`.trim(), age: ageOf(c.notes, d.now, TZ)?.years, face: s?.wholeLife || undefined }); return; }
    if (kind === 'health') { setHealthFor(c); return; }
    if (kind === 'intro') setIntroMail(c); else if (kind === 'meeting') setMeetMail(c);
    else setFuMail({ kind, contactId: c.id, first: c.first, last: c.last, email: s?.email || c.email || '', company: c.company,
      monthly: s?.monthly, wholeLife: s?.wholeLife, trial: s?.alpType === 'Trial',
      ...(kind === 'sale' && sp ? { spouse: { first: sp.first, monthly: sp.sale.monthly, wholeLife: sp.sale.wholeLife, trial: sp.sale.alpType === 'Trial' } } : {}) });
  };
  const incoming = useIncomingCall(agent, !!me.quo);   // Quo calls still ring in Quo; Dispatch calling has its own card for its numbers
  const [rowMenu, setRowMenu] = useState<{ id: string; x: number; y: number } | null>(null);
  const [removeIds, setRemoveIds] = useState<string[] | null>(null);
  const [todaySet, setTodaySet] = useState(false);
  const [buildList, setBuildList] = useState<Recipe | 'new' | null>(null);   // make or change a dialing list from Today (George, 2026-12-17)
  const listCtx = useListCtx(d);
  const [healthOpen, setHealthOpen] = useState(false);
  const [supOpen, setSupOpen] = useState(false);
  const support = useSupport(LIVE && !!t.person);
  const healthBg = useBackdropClose(() => setHealthOpen(false));
  const saveSt = useSaveStatus();
  // live Quo: calls, texts, recordings and AI call notes land on the contact's notes (checked every 30 seconds)
  const dRef = useRef(d0); dRef.current = d0;
  const endRef = useRef<(id: string) => void>(() => {});
  const onCallRef = useRef(false);   // a call is going on this screen   // stops the call timer when Quo says the call ended
  useEffect(() => {
    if (!LIVE || !(quoOn || me.twilio || me.twilioText) || !d0.ready) return;
    let stop = false;
    const pull = async () => {
      const evs = await newQuoEvents(agent);
      if (stop || !evs.length) return;
      const textsAdded = new Set<string>();   // Quo can report one sent text twice in the same pull (text plus its attachment): one note (George, 2026-11-30)
      const flat = (t: string) => t.replace(/\s+/g, ' ');
      for (const e of evs) {
        const c = matchContact(dRef.current.contacts ?? [], e.phone);
        // a text sent from Dispatch is already in the notes: Quo's delivered copy is not added again
        const sentCopy = !!c && /^Texted \(Quo\)/.test(e.note) && (flat(c.notes).includes(flat(e.note.slice(0, -1))) || textsAdded.has(`${c.id}|${flat(e.note)}`));
        if (c && /^Texted \(Quo\)/.test(e.note)) textsAdded.add(`${c.id}|${flat(e.note)}`);
        if (c && e.note && !sentCopy) dRef.current.noteFacts(c.id, e.note, e.facts, e.at);
        if (c && /^Text from them: /.test(e.note)) setTextIn({ id: c.id, name: `${c.first} ${c.last}`.trim(), text: e.note.slice(17, -1) });   // pop-up with Reply
        // "Yes" to the reminder: the appointment turns Confirmed on the calendar by itself (George, 2026-12-02)
        if (c && /^Text from them: /.test(e.note) && confirmsAppt(c, e.note.slice(17, -1), Date.now())) {
          dRef.current.confirm(c.id);
          dRef.current.say(`${c.first} ${c.last}`.trim() + ' confirmed by text. Their appointment now shows as Confirmed.');
        }
        if (c && /^(Quo|Dispatch) call: /.test(e.note)) { dRef.current.quoDialed(c.id, e.at, e.note.startsWith('Dispatch') ? 'Dispatch' : 'Quo', (() => { const m = e.note.match(/: (\d+)m (\d+)s/); return m ? +m[1] * 60 + +m[2] : 0; })()); endRef.current(c.id); }   // an outgoing call counts as a dial (George, 2026-11-27)
        else if (e.note && /^Text from/.test(e.note)) dRef.current.say(`A text from ${e.phone}, who is not in your contacts.`, 'warn');
        // Twilio could not call the number at all: Bad number by itself (George, 2026-11-28)
        if (c && e.bad && tagKind(c.tag) !== 'bad') {
          dRef.current.press(c.id, 'bad', { note: "Twilio couldn't call this number (not in service). Marked Bad number automatically.", backupMode: digits10(c.backup) === digits10(e.phone) && digits10(c.phone) !== digits10(e.phone) });
          dRef.current.say(`${c.first} ${c.last}`.trim() + "'s number doesn't exist or is disconnected (code 13224). Marked Bad number.", 'warn');
        }
      }
      await markQuoApplied(evs.map(e => e.id));
    };
    pull();
    // once per computer: read the calls from before "What we know" existed into the contacts (George, 2026-11-27)
    const flag = `dispatch-profile-backfill-v2-${agent}`;
    let first = true; try { first = !localStorage.getItem(flag); } catch { /* */ }
    if (first) (async () => {
      for (let i = 0; i < 15 && !stop; i++) {
        const r = await profileBackfill(agent);
        if (r.error || stop) return;
        for (const f of r.found ?? []) {   // calls whose AI notes were missed: the notes go on the contact now
          const c = matchContact(dRef.current.contacts ?? [], f.phone);
          if (c && f.note) dRef.current.noteFacts(c.id, `Call notes (AI): ${f.note.replace(/\s+/g, ' ')}`, readFacts(f.facts), f.at);
        }
        dRef.current.learnFacts((r.found ?? []).filter(f => !f.note).flatMap(f => { const c = matchContact(dRef.current.contacts ?? [], f.phone); return c ? [{ id: c.id, facts: readFacts(f.facts), at: f.at }] : []; }));
        if (!r.more) { try { localStorage.setItem(flag, String(Date.now())); } catch { /* */ } return; }
      }
    })();
    // every 10 seconds, or every 3 while a call is going, so hanging up in Quo ends the call here quickly (George, 2026-11-27)
    let n = 0;
    // hidden tab: every 30 seconds instead (George, 2026-11-28: Supabase Disk IO warning)
    const id = setInterval(() => { n++; if (onCallRef.current || (document.hidden ? n % 10 === 0 : n % 3 === 0)) void pull(); }, 3_000);
    return () => { stop = true; clearInterval(id); };
  }, [agent, quoOn, me.twilio, me.twilioText, d0.ready]);
  const [keysOpen, setKeysOpen] = useState(false);
  const [picked, setPicked] = useState<string | null>(null);
  const pickedRef = useRef(picked); pickedRef.current = picked;
  // from Search every agent: once that agent's contacts have loaded, open the contact on Today
  useEffect(() => {
    if (!pendingPick || !d.ready || d.agent !== pendingPick.agent || !d.contacts.some(c => c.id === pendingPick.id)) return;
    setPicked(pendingPick.id); setPage('today'); setPendingPick(null);
  }, [pendingPick, d.ready, d.agent, d.contacts]);
  const [pending, setPending] = useState<null | 'callback' | 'appt'>(null);
  const [when, setWhen] = useState('');
  const [email, setEmail] = useState('');
  const [noteText, setNoteText] = useState('');
  const [backupMode, setBackupMode] = useState(false);
  const [q, setQ] = useState('');
  const [modal, setModal] = useState<Modal>(null);
  const [call, setCall] = useState<{ id: string; at: number; displayedNumber?: string; alternate?: boolean } | null>(null);
  // calling inside Dispatch (Twilio), for agents who have it on (George, 2026-11-27)
  const callNow = useRef(call); callNow.current = call;
  // auto-dial logs the calls nobody picks up, and voicemail machines, by itself; it only asks when a person answers (George, 2026-11-28)
  const autoRef = useRef(false);
  const autoLog = useRef<(id: string, machine: boolean) => void>(() => {});
  const onCallEnded = (end?: CallEnd) => {
    const c = callNow.current; if (!c) return;
    // the call never went out: no dial is logged, and auto-dial stops instead of racing down the list (George, 2026-12-14, Jovanni)
    if (end?.failed) {
      callNow.current = null; setCall(null);
      if (autoRef.current) { autoRef.current = false; setAuto(false); setCountdown(null); }
      d0.say(viaTelnyx ? 'That call didn’t go out, so it wasn’t counted. Auto-dial is off while Dispatch reconnects calling: try one call in a few seconds.' : 'That call didn’t go out, so it wasn’t counted. Auto-dial is off. Reload the page, then try one call.', 'warn');
      return;
    }
    // the phone company refused this number: calling still works, so say so and (auto-dial) go on to the next one
    if (end?.blocked) {
      d.press(c.id, 'noanswer', { note: 'Call blocked by the phone company (the number may be flagged or not in service)', backupMode });
      endRef.current(c.id); callNow.current = null; setPicked(null);
      if (autoRef.current) setCountdown(0);
      d0.say('The phone company blocked the call to that number, so it was marked No answer. Calling still works: no need to reload.', 'warn');
      return;
    }
    endRef.current(c.id); callNow.current = null;
    if (end?.auto && autoRef.current && !end.byMe && (!end.answered || end.machine)) autoLog.current(c.id, end.machine);
  };
  const onMachine = () => {
    const c = callNow.current;
    if (c && autoRef.current && AUTO_VOICEMAIL === 'hangup') autoLog.current(c.id, true);
  };
  // Twilio, or Telnyx when Settings says so (George, 2026-11-28: Twilio turned voice off; Telnyx is the backup)
  const viaTelnyx = (me.carrier ?? t.team.carrier) === 'telnyx';   // an agent's own carrier wins (George, 2026-12-01)
  // Calls out go through the agent's carrier. Incoming calls can come in on either carrier's numbers (an agent on Twilio
  // still gets call-backs on the team's Telnyx numbers), so the Telnyx phone stays signed in for answering too
  // (George, 2026-12-01: "trouble answering incoming calls" after switching himself to Twilio).
  const twCalls = useTwilio(LIVE && !!me.twilio && !viaTelnyx, onCallEnded, cellPref.ready, onMachine, me.id);
  const txCalls = useTelnyx(LIVE && !!me.twilio && (viaTelnyx || t.team.carrier === 'telnyx'), onCallEnded, onMachine, me.id);
  const busyOn = (x: typeof twCalls | typeof txCalls) => !!(x.live || x.incoming);
  const tw = busyOn(txCalls) && !busyOn(twCalls) ? txCalls : busyOn(twCalls) && !busyOn(txCalls) ? twCalls : viaTelnyx ? txCalls : twCalls;
  // an incoming call is hard to miss (George, 2026-12-19: "hard to answer the call coming in"): Telnyx calls get a ring
  // sound (Twilio plays its own), and when Dispatch is in the background the tab title flashes and a desktop notice
  // pops up; clicking it brings Dispatch to the front with the Answer button
  const lineRef = useRef({ ringing: false, live: '' }); lineRef.current = { ringing: !!(twCalls.incoming || txCalls.incoming), live: tw.live?.phone ?? '' };
  const ringPhone = txCalls.incoming?.phone ?? twCalls.incoming?.phone ?? '';
  // the ring sound can be turned off (George, 2026-12-19), per computer, from the profile menu or the call card
  const [ringSound, setRingSound] = useState(true);
  useEffect(() => { try { setRingSound(localStorage.getItem('dispatch-ring-sound') !== 'off'); } catch { /* private window */ } }, []);
  const flipRing = () => setRingSound(v => { try { localStorage.setItem('dispatch-ring-sound', v ? 'off' : 'on'); } catch { /* private window */ } return !v; });
  const [ringTone, setRingTone0] = useState(DEFAULT_RING);
  const [ringPickOpen, setRingPickOpen] = useState(false);
  useEffect(() => { try { const v = localStorage.getItem('dispatch-ring-tone'); if (v) setRingTone0(v); } catch { /* private window */ } }, []);
  const setRingTone = (v: string) => { setRingTone0(v); try { localStorage.setItem('dispatch-ring-tone', v); } catch { /* private window */ } };
  useEffect(() => {
    if (!ringPhone || !ringSound) return;
    return startIncomingRing(ringTone);
  }, [ringPhone, ringSound, ringTone]);
  useEffect(() => {
    if (!ringPhone) return;
    const c = matchContact(d.contacts, ringPhone);
    const p = ringPhone.replace(/\D/g, '').slice(-10);
    const who = c ? `${c.first} ${c.last}`.trim() : p.length === 10 ? `(${p.slice(0, 3)}) ${p.slice(3, 6)}-${p.slice(6)}` : ringPhone;
    const title = document.title;
    let flip = false;
    const flash = setInterval(() => { flip = !flip; document.title = flip ? `📞 Incoming call: ${who}` : title; }, 900);
    let note: Notification | null = null;
    try {
      if ((document.hidden || !document.hasFocus()) && 'Notification' in window && Notification.permission === 'granted') {
        note = new Notification('Incoming call', { body: `${who}${c?.company ? ` · ${c.company}` : ''}\nClick to open Dispatch and answer.`, tag: 'dispatch-incoming', requireInteraction: true });
        note.onclick = () => { window.focus(); note?.close(); };
      }
    } catch { /* notices not allowed here */ }
    return () => { clearInterval(flash); document.title = title; note?.close(); };
  }, [ringPhone]); // eslint-disable-line react-hooks/exhaustive-deps
  const [keypad, setKeypad] = useState(false);
  const [posOpen, setPosOpen] = useState<string | null>(null);   // a POS household to open (from Contacts)
  // the call bar opens into a card with the contact, a note box and result buttons, on any page (George, 2026-11-30)
  const [cardOpen, setCardOpen0] = useState(false);
  useEffect(() => { try { setCardOpen0(localStorage.getItem('dispatch-callcard') === '1'); } catch { /* no storage */ } }, []);
  const setCardOpen = (v: boolean) => { setCardOpen0(v); try { localStorage.setItem('dispatch-callcard', v ? '1' : '0'); } catch { /* no storage */ } };
  const callRef = useRef(call); callRef.current = call;
  const infoRef = useRef({ viewing: '', page: '' });
  const stale = useUpdateCheck(() => !!callRef.current || autoRef.current, () => infoRef.current);   // a newer Dispatch is live: reload between calls, never while auto-dial is on (George, 2026-12-01: a reload in the 3-second gap turned auto-dial off)
  const [auto, setAuto] = useState(false);
  const hcCount = useMemo(() => d.contacts.filter(c => c.list === 'Hardcards' && (c.phone || c.backup)).length, [d.contacts]);
  const posCount = useMemo(() => d.contacts.filter(c => c.list === 'POS' && (c.phone || c.backup)).length, [d.contacts]);
  autoRef.current = auto;
  const [countdown, setCountdown] = useState<number | null>(null);
  const [filter, setFilter0] = useState<Filter>('All');
  // Today keeps its tab, sort and Start-here row after a refresh or a trip to another page (George, 2026-12-05)
  const viewKey = `dispatch-today-view:${agent}`;
  const setFilter = (f: Filter) => { setFilter0(f); try { localStorage.setItem(`${viewKey}:filter`, f); } catch { /* no storage */ } };
  const [homeReport, setHomeReport] = useState<{ range?: { from: number; to: number; label: string } } | null>(null);
  const [page, setPage0] = useState<Page>(() => (PENDING.results === agent ? 'results' : 'home'));
  useEffect(() => { PENDING.results = null; }, []);
  const [arcFor, setArcFor] = useState<string | null>(null);
  const [arcAsk, setArcAsk] = useState<string | null>(null);
  const [arcReb, setArcReb] = useState(0);   // Coaching > Library opens Spotter's Rebuttals (2026-12-24)
  useEffect(() => { if (page !== 'arc') setArcReb(0); }, [page]);
  // Spotter on the call screen (George, 2026-12-12): a side drawer on Today and Phone, about the contact on screen
  const [spotOpen, setSpotOpen] = useState(false);
  const [spotAbout, setSpotAbout] = useState<string | null>(null);
  const [rebKey, setRebKey] = useState(0);
  infoRef.current = { viewing: agent, page };
  const setPage = (p: Page) => { if (p !== 'results') setHomeReport(null); if (p !== 'production') pilot.leave(); setPage0(pages.includes(p) ? p : 'today'); window.scrollTo?.(0, 0); };
  pilotGo.current = setPage;
  usePilotFresh(pilot, { onPage: page === 'production', sales: d0.sales, saving: !!saveSt && saveSt.state !== 'saved' });
  const noProduction = page === 'production' && !pages.includes('production');   // switched off or access ended while it was open
  useEffect(() => { if (noProduction) setPage0('home'); }, [noProduction]);
  const spotAway = page === 'production' && !!(pilot.look.person || pilot.look.side);   // a case is open: keep the side tab off it
  const sb = useSidebar();
  const [fullQueue, setFullQueue] = useState(false);
  const [chartBy, setChartBy] = useState<'hour' | 'dial'>('hour');
  const [, tick] = useState(0);
  const whenRef = useRef<HTMLInputElement>(null);
  const noteRef = useRef<HTMLInputElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const tableRef = useRef<HTMLDivElement>(null);


  // "Start dialing here" (George, 2026-12-01): after each result the next contact comes from below this row, not the top.
  // A callback whose time has come still jumps in first. At the bottom it carries on from the top.
  // a row keeps the tab it was under once it's dialed (George, 2026-12-03: dialing from Fresh made each one vanish)
  const seenGroup = useRef(new Map<string, Filter>());
  const groupOfRow = useCallback((r: { contact: { id: string }; why: string; was?: string; done: boolean }): Filter => {
    if (!r.done) { const g = groupOf(r.why); seenGroup.current.set(r.contact.id, g); return g; }
    return seenGroup.current.get(r.contact.id) ?? groupOf(r.was ?? r.why);
  }, []);
  const counts = useMemo(() => {
    const m: Record<Filter, number> = { Priority: 0, All: 0, Callback: 0, FollowUp: 0, NoShow: 0, NewNumber: 0, Retry: 0, Fresh: 0 };
    for (const r of d.today) { m.All++; if (priorityDue(r)) m.Priority++; m[groupOfRow(r)]++; }
    return m;
  }, [d.today, groupOfRow]);
  const rows0 = useMemo(() => d.today.map((r, i) => ({ ...r, n: i + 1 })).filter(r => filter === 'Priority' ? priorityDue(r) : filter === 'All' || groupOfRow(r) === filter), [d.today, filter, groupOfRow]);
  const { sorted: rows, th: qth, sort: sortState } = useSort(rows0, {
    n: r => r.n, why: r => r.why, name: r => `${r.contact.last} ${r.contact.first}`, phone: r => r.contact.phone || r.contact.backup,
    loc: r => `${r.contact.state} ${r.contact.city}`, company: r => r.contact.company, dials: r => r.contact.dials, last: r => r.contact.lastDialed,
    next: r => r.contact.callAt, note: r => notesNewestFirst(r.contact.notes)[0]?.replace(/^\d{1,2}\/\d{1,2}:\s*/, '') ?? '' }, null, `${viewKey}:sort`);
  // The rows from the picked one down are remembered when it's picked, so a result that re-sorts the list or drops a
  // contact off Today never sends it back up (George, 2026-12-01: "started from row 48 ... jumped up to row 40").
  const [anchorIds, setAnchorIds] = useState<string[] | null>(null);
  const [anchorAt, setAnchorAt] = useState(0);
  const anchor = anchorIds?.[0] ?? null;
  useEffect(() => {
    try {
      const f = localStorage.getItem(`${viewKey}:filter`) as Filter | null;
      setFilter0(f && f in { All: 1, Callback: 1, FollowUp: 1, NoShow: 1, NewNumber: 1, Retry: 1, Fresh: 1 } ? f : 'All');
      const a = JSON.parse(localStorage.getItem(`${viewKey}:anchor`) ?? 'null') as { ids: string[]; at: number } | null;
      // a Start-here row holds for the rest of the day
      if (a && Array.isArray(a.ids) && sameDay(a.at, Date.now(), TZ)) { setAnchorIds(a.ids); setAnchorAt(a.at); } else { setAnchorIds(null); }
    } catch { /* no storage */ }
  }, [viewKey]);
  useEffect(() => { try { if (anchorIds) localStorage.setItem(`${viewKey}:anchor`, JSON.stringify({ ids: anchorIds, at: anchorAt })); else localStorage.removeItem(`${viewKey}:anchor`); } catch { /* no storage */ } }, [viewKey, anchorIds, anchorAt]);
  const setAnchor = (id: string | null) => {
    if (!id) { setAnchorIds(null); return; }
    // George (2026-12-03): from that row straight down the list as it shows on screen (his sort and tab), not the rules' order
    const at = rows.findIndex(r => r.contact.id === id);
    setAnchorIds(at < 0 ? null : rows.slice(at).map(r => r.contact.id)); setAnchorAt(Date.now());
  };
  // The order the dialer goes in: from the picked row down when there is one; otherwise top to bottom as the list
  // shows on screen when the agent sorted it by a column or picked a tab, else the rules' order. A timed callback
  // that comes due still goes first.
  const line = useMemo(() => dialLine({ today: d.today, queue: d.queue, rows, now: d.now, anchorIds, anchorAt, sorted: !!sortState, filter }),
    [anchorIds, anchorAt, d.today, d.queue, d.now, rows, sortState, filter]);
  const fromAnchor = anchorIds ? line[0]?.contact : undefined;
  // clicking a row that's still to call starts dialing there and goes on down the list; a done row just opens (George, 2026-12-03)
  const pickRow = (id: string, done: boolean) => { if (done) { setPicked(id); return; } setAnchor(id); setPicked(null); };
  // Entering a focused queue must never initiate a call or carry over an auto-dial timer.
  const changeQueue = (f: Filter) => {
    if (filter === 'Priority' || f === 'Priority') {
      if (call || callRef.current) { d.say('Finish this call before changing the priority queue.'); return; }
      autoRef.current = false; setAuto(false); setCountdown(null); setAnchor(null); setPicked(null);
      if (tableRef.current) tableRef.current.scrollTop = 0;
    }
    if (f === 'Priority') setFilter0(f);
    else setFilter(f);
  };
  useEffect(() => {
    if (filter === 'Priority' && counts.Priority === 0 && !call) {
      autoRef.current = false; setAuto(false); setCountdown(null);
    }
  }, [filter, counts.Priority, call]);
  const current: Contact | undefined = (picked ? d.byId.get(picked) : undefined) ?? line[0]?.contact;
  const currentRef = useRef(current); currentRef.current = current;
  const currentRow = d.today.find(r => r.contact.id === current?.id);
  useEffect(() => { if (page === 'today' && current?.id) setSpotAbout(current.id); }, [page, current?.id]);
  const why = currentRow?.why ?? (current ? tagShort(current.tag) : '');
  // George 2026-11-26: a follow-up after a presentation only has three outcomes
  const isFollowUp = !!current && /^Follow-up/.test(why);
  const position = current ? line.findIndex(r => r.contact.id === current.id) : -1;

  // reset the action area when the contact changes, and keep its row in view inside the table
  useEffect(() => {
    setPending(null); setWhen(''); setEmail(''); setNoteText(''); setBackupMode(false);
    if (!current?.id || !tableRef.current) return;
    const el = tableRef.current.querySelector<HTMLElement>(`[data-row="${current.id}"]`);
    if (el) {
      const motion = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
      const box = tableRef.current, top = el.offsetTop - 44, bottom = el.offsetTop + el.offsetHeight;
      if (top < box.scrollTop) box.scrollTo({ top, behavior: motion });
      else if (bottom > box.scrollTop + box.clientHeight) box.scrollTo({ top: bottom - box.clientHeight + 8, behavior: motion });
    }
  }, [current?.id]);

  /** Text button on client panels: the Quo text box when Quo is on (otherwise the panels use the computer's texting app). */
  // the text that fits opens first: no-show follow-up, 1 hour before, morning of, night before (George, 2026-11-27)
  const textFirst = (c: Contact): TextKey => { const k = tagKind(c.tag), at = k === 'scheduled' ? c.callAt : null;
    if (c.list === 'POS' && at == null) return 'posMissed';
    return suggestText(at, d.now, k === 'noshow', at != null && sameDay(at, d.now, TZ)); };
  const quoFor = (c: Contact) => setQuo({ id: c.id, apptAt: tagKind(c.tag) === 'scheduled' ? c.callAt : null, first: textFirst(c) });
  // the Phone tab (George, 2026-11-28): texts like a messenger app, missed calls, keypad
  const [phoneTab, setPhoneTab] = useState<PhoneTab>('messages');
  const [textWin, setTextWin] = useState<string | null>(null);   // the text window over Appointments
  const phone = usePhone(agent, !!d0.ready && pages.includes('phone'), d0.contacts ?? NONE as Contact[], page === 'phone' || !!textWin);
  const phoneWho = useWho(d0.contacts ?? NONE as Contact[]);
  const phoneN = useMemo(() => phoneBadge(phone.events, phone.st, phoneWho), [phone.events, phone.st, phoneWho]);
  const phoneSend = async (num: string, body: string, pic: string) => {
    if (!textVia) return 'Texting is not turned on for you.';
    if (LIVE) { const e = await sendQuoText(num, body, textVia, pic || undefined); if (e) return e; }
    const text = [pic ? '[a picture]' : '', body].filter(Boolean).join(' ');
    phone.addSent(num, text);
    const c = matchContact(d.contacts, num);
    if (c) d.noteFacts(c.id, `Texted (${textVia === 'dispatch' ? 'Dispatch' : 'Quo'}): "${text.slice(0, 300)}"`, [], Date.now());
    return null;
  };
  const phoneCall = (num: string) => {
    const c = matchContact(d.contacts, num);
    if (c) { setPage('today'); startCall(c, digits10(c.backup) === digits10(num) && digits10(c.phone) !== digits10(num)); return; }
    const n = digits10(num);
    if (!mayCall(n)) return;
    askRef.current(n, { place: () => dialNumber(n), again: () => phoneRef.current(num) });
  };
  const phoneRef = useRef(phoneCall); phoneRef.current = phoneCall;
  const dialNumber = (n: string) => {
    if (tw.ready) void tw.start(n, '');
    else if (LIVE && me.twilio) d0.say(`Dispatch calling isn't connected${tw.error ? `: ${tw.error}` : ''}. Reload the page and allow the microphone, then call again.`, 'warn');
    else openExternal(`tel:${n}`);
  };
  const textContact = textOn ? (id: string) => { const c = d.byId.get(id); if (c) quoFor(c); } : undefined;
  // Text on Appointments opens a small window with the whole conversation (George, 2026-12-02)
  const textInWindow = textOn && pages.includes('phone') ? (id: string) => { if (d.byId.get(id)) setTextWin(id); } : textContact;

  /** Call: opens the phone app (or the web dialer) and starts the call timer. */
  askRef.current = (num, o) => {
    setUnchecked(null);
    const byAuto = autoRef.current, callAt = callRef.current?.at, line = lineRef.current.live;
    setCountdown(null);
    const a: Ask = { num: digits10(num), place: o.place,
      // not if the agent moved on, turned auto-dial off, or got another call while it was being checked
      wanted: () => (!callRef.current || callRef.current.at === callAt) && !lineRef.current.ringing && (!lineRef.current.live || lineRef.current.live === line)
        && (!byAuto || autoRef.current) && (!o.contact || pickedRef.current === o.contact),
      refused: why => {
        if (why === 'blocked') { d0.say('That number is on Do Not Call. Not dialed.', 'warn'); o.blocked?.(); return; }
        autoRef.current = false; setAuto(false); setCountdown(null);
        d0.clearToast(); setUnchecked({ num: digits10(num), why: optOuts.whyHeld(), again: o.again });
      } };
    void gate.ask(a);
  };
  /** `first`: runs once the call is really going out (POS: the number becomes the one the result is about).
   *  `again`: what Try again does when the number could not be checked. */
  const startCall = (c: Contact, useBackup = false, o: { first?: () => void; again?: () => void } = {}) => {
    const num = (useBackup && c.backup ? c.backup : c.phone || c.backup).replace(/[^\d+]/g, '');
    if (!num) return;
    if (noCall(num, c)) {
      setCountdown(null);
      if (autoRef.current && page === 'today') { d.skip(c.id); setPicked(null); setCountdown(1); }   // auto-dial goes on to the next contact
      mayCall(num, c);
      return;
    }
    setPicked(c.id); pickedRef.current = c.id;
    askRef.current(num, { contact: c.id, place: () => { o.first?.(); placeCall(c, num, useBackup); },
      again: o.again ?? (() => { const x = dRef.current.byId.get(c.id); if (x) startRef.current(x, useBackup); }),
      blocked: () => { if (autoRef.current && page === 'today') { d.skip(c.id); setPicked(null); setCountdown(1); } } });
  };
  const startRef = useRef(startCall); startRef.current = startCall;
  // POS: click a number, and it becomes the one the result is about (George, 2026-12-21)
  const posCall = (c: Contact, numId: string) => {
    const no = callable(c).some(x => x.n.id === numId) ? '' : dialBlock(c, allNumbers(c).find(x => x.n.id === numId)?.n.num ?? '') || 'needs a number';
    if (no) { d.say(`That number ${no}. Not dialed.`, 'warn'); return; }
    const c2 = startNumber(c, numId);
    if (!mayCall(c2.phone, c2)) return;
    startCall(c2, false, { first: () => { if (c2 !== c) d.batch('POS call', { changed: [c2] }, `Calling ${c2.first} ${c2.last}…`); },
      again: () => { const now = dRef.current.byId.get(c.id); if (now) posCallRef.current(now, numId); } });
  };
  const posCallRef = useRef(posCall); posCallRef.current = posCall;
  const placeCall = (c: Contact, num: string, useBackup: boolean) => {
    setCall({ id: c.id, at: Date.now(), displayedNumber: useBackup && c.backup ? c.backup : c.phone || c.backup,
      alternate: !!c.backup && (useBackup || !c.phone) }); setCountdown(null);
    const phoneApp = () => openExternal(`tel:${num}`);
    if (tw.ready) void tw.start(num, `${c.first} ${c.last}`.trim(), autoRef.current).then(ok => {
      if (ok === false && !cellPref.ready) phoneApp();
      else if (ok === null) { setCall(null); autoRef.current = false; setAuto(false); }   // refused: there is no call to log
    });
    // Dispatch calling is on but not connected: say why instead of quietly opening the phone app (George, 2026-12-04, Nolan)
    else if (LIVE && me.twilio) { setCall(null); d0.say(`Dispatch calling isn't connected${tw.error ? `: ${tw.error}` : tw.status === 'loading' ? ' yet, still starting' : ''}. Reload the page and allow the microphone, then call again.`, 'warn'); }
    else phoneApp();
  };
  /** Call from Appointments or Contacts: through Dispatch like the dialer (Quo/phone app only when Dispatch calling is off). */
  const callFromPage = (id: string) => { const c = d.byId.get(id); if (c) { setPage('today'); startCall(c); } };
  const endCall = (id: string) => {
    gate.cancel(); setUnchecked(null);   // a result or End: a call still being checked is off
    if (tw.onCall() && call?.id === id) tw.hangup();   // a result or End call hangs up a Dispatch call
    if (call && call.id === id) { d.logCall(id, Math.round((Date.now() - call.at) / 1000)); setCall(null); }
  };
  endRef.current = endCall;
  autoLog.current = (id, machine) => {
    d.press(id, 'noanswer', { note: machine ? 'Voicemail picked up (auto-dial hung up)' : '', backupMode });
    endCall(id); callNow.current = null;
    setPicked(null);
    if (autoRef.current) setCountdown(0);   // no answer / voicemail: straight to the next contact (George, 2026-12-01)
  };
  onCallRef.current = !!call;

  const [vmOpen, setVmOpen] = useState(false);
  const [headsetOpen, setHeadsetOpen] = useState(false);
  const [ciAsk, setCiAsk] = useState<{ id: string; name: string } | null>(null);
  const act = (key: DialerKey) => {
    if (!current) return;
    if ((key === 'callback' || key === 'appt') && !when.trim()) { setPending(key); setTimeout(() => whenRef.current?.focus(), 0); return; }
    d.press(current.id, key, { when: key === 'callback' || key === 'appt' ? when : '', email: key === 'appt' ? email : '', note: noteText, backupMode });
    // just booked: the confirmation text opens to check and send (nothing goes out without Send)
    if (key === 'appt' && (current.phone || current.backup) && autoBooked(current)) { kickReminders(); setTimeout(() => d0.say(`${current.first}'s confirmation text goes out automatically.`), 1500); }
    else if (key === 'appt' && textOn && (current.phone || current.backup)) { const id = current.id; setTimeout(() => setQuo({ id, first: 'booked', afterBook: true }), 0); }
    // called into a presentation: how did it go? (George, 2026-11-28) Sale / No sale count as a presentation
    if (key === 'calledinto') setCiAsk({ id: current.id, name: `${current.first} ${current.last}`.trim() });
    endCall(current.id);
    setPicked(null);
    // after a result: 1 second (was 3), and none after No answer (George, 2026-12-01: "make the dialer quicker")
    if (auto) setCountdown(key === 'noanswer' || key === 'voicemail' ? 0 : 1);
  };

  // call timer, and the auto-dial countdown to the next contact
  useEffect(() => {
    if (!call && countdown == null) return;
    const id = setInterval(() => { tick(t => t + 1); setCountdown(c => (c == null ? c : c - 1)); }, 1000);
    return () => clearInterval(id);
  }, [call, countdown != null]);
  useEffect(() => {
    if (countdown != null && countdown <= 0) {
      setCountdown(null);
      const next = currentRef.current;   // the next one in the dialing order (picked row down, or the sorted list)
      if (auto && autoRef.current && next && !tw.incoming) startCall(next);   // a call ringing in waits for the agent
    }
  }, [countdown]);

  // keys: 1-9 results, C call, N note, / search, U undo, R re-sort, S skip, B backup, Esc
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (document.querySelector('dialog[open]')) return;
      const tag = (e.target as HTMLElement)?.tagName;
      const typing = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (e.target as HTMLElement)?.isContentEditable;
      if (e.defaultPrevented || e.isComposing) return;
      if (e.key === 'Enter' && (e.target as HTMLElement)?.closest?.('button,a,summary,[role="button"]')) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !typing) { e.preventDefault(); d.undo(); return; }
      if (typing || modal || quo || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === '/') { e.preventDefault(); searchRef.current?.focus(); return; }
      if (page !== 'today' || document.querySelector('.modal-bg')) return;
      const k = e.key.toLowerCase();
      const map: Record<string, DialerKey> = { '1': 'noanswer', '2': 'voicemail', '3': 'callback', '4': 'notint', '5': 'bad', '6': 'appt', '7': 'hungup', '8': 'calledinto', '9': 'dnc' };
      if (isFollowUp && current && ['1', '2', '3'].includes(e.key)) { e.preventDefault();
        if (e.key === '1') setModal({ kind: 'sold', id: current.id }); else if (e.key === '2') setModal({ kind: 'presented', id: current.id }); else act('noanswer'); }
      else if (isFollowUp) { /* only Sale, Still no sale and No answer on a follow-up */ }
      else if (map[e.key]) { e.preventDefault(); act(map[e.key]); }
      else if (k === 'n') { e.preventDefault(); noteRef.current?.focus(); }
      else if (k === 'u') d.undo();
      else if (k === 'r') d.reSort();
      else if (k === 's' && current) { d.skip(current.id); setPicked(null); }
      else if ((e.key === 'Enter' || k === 'c') && current && !call) { e.preventDefault(); startCall(current, backupMode); }
      else if ((e.key === 'Enter' || k === 'c') && current && call?.id === current.id) { e.preventDefault(); endCall(current.id); }
      else if (e.key === 'Escape') { setCountdown(null); gate.cancel(); }
      else if (k === 'b' && current?.backup) setBackupMode(b => !b);
      else if (e.key === '/') { e.preventDefault(); searchRef.current?.focus(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const qLate = useDeferredValue(q);   // typing stays smooth on a big list; results follow a moment later
  const results = useMemo(() => (qLate.trim().length >= 2 ? d.find(qLate) : []), [qLate, d.find]); // eslint-disable-line react-hooks/exhaustive-deps
  const hourKey = Math.floor(d.now / 3_600_000);
  const findings = useMemo(() => (d.ready ? healthCheck({ contacts: d.contacts, sales: d.sales, noSales: d.noSales, now: d.now, tz: TZ }) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [d.ready, d.contacts, d.sales, d.noSales, hourKey]);
  const hc = healthCount(findings);
  useEffect(() => {
    if (!healthOpen) return;
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') setHealthOpen(false); };
    addEventListener('keydown', k); return () => removeEventListener('keydown', k);
  }, [healthOpen]);
  const preview = useMemo(() => {
    if (!when.trim()) return '';
    const w = parseWhenFor(when, d.now, TZ, current?.zone ? contactTz(current) : null);
    return !w ? 'Could not read that time' : 'error' in w ? w.error : w.label;
  }, [when, d.now, current]);
  const farOut = useMemo(() => {
    if (pending !== 'appt' || !when.trim()) return false;
    const w = parseWhenFor(when, d.now, TZ, current?.zone ? contactTz(current) : null);
    return !!w && !('error' in w) && w.date - d.now > d.cfg.apptSoonHours * 3_600_000;
  }, [when, d.now, pending, d.cfg.apptSoonHours, current]);

  // today's events: called-into count, ALP and the hourly chart
  const todayLog = useMemo(() => d.log.filter(e => sameDay(e.at, d.now, TZ)), [d.log, d.now]);
  // Top dialers today on Home (George, 2026-11-28)
  const lastDial = useMemo(() => todayLog.reduce((m, e) => (e.kind === 'Dial' && e.at > m ? e.at : m), 0) || null, [todayLog]);
  const wkStd = useMemo(() => weekStandard(d.sales, d.now, TZ), [d.sales, dayKey(d.now, TZ)]); // eslint-disable-line react-hooks/exhaustive-deps
  const moStd = useMemo(() => monthStandard(d.sales, d.now, TZ), [d.sales, dayKey(d.now, TZ)]); // eslint-disable-line react-hooks/exhaustive-deps
  const moFun = useMemo(() => { const f = funnel(d.log, d.sales, rangeFor('month', d.now, TZ)); return { msold: f.sold, mpres: f.presented, mbook: f.scheduled, mdials: f.dials }; },
    [d.log, d.sales, Math.floor(d.now / 300_000)]); // eslint-disable-line react-hooks/exhaustive-deps
  // Past rankings are calculated on demand from the same scope as Team Results.
  // They are never posted back to the shared live board.
  const historyAgents = useMemo(() => visibleAgents({ id: t.viewer, role: t.role }, t.team), [t.viewer, t.role, t.team]);
  const loadRanking = useCallback(async (from: number, to: number) => {
    const rows = await Promise.all(historyAgents.map(async a => {
      // one agent that can't load leaves a blank row instead of failing the whole board
      const data = a.id === agent ? { log: d.log, sales: d.sales } : await loadAgentData(a.id, Date.now(), TZ).catch(() => ({ log: [], sales: [] }));
      const f = funnel(data.log, data.sales, { from, to, label: '' });
      return { agent: a.id, name: a.name, day: 0, at: 0, dials: 0, connects: 0, booked: 0,
        ...monthStandard(data.sales, from, TZ), msold: f.sold, mpres: f.presented, mbook: f.scheduled, mdials: f.dials };
    }));
    return rows;
  }, [agent, historyAgents, d.log, d.sales]);
  const boardRows = useDialBoard({ id: agent, name: myName }, { dials: d.stats?.dials ?? 0, connects: d.stats?.connects ?? 0, booked: d.stats?.scheduled ?? 0, pres: d.stats?.presented ?? 0, last: lastDial, wk: weekKey(d.now, TZ), ...wkStd, ...moStd, ...moFun },
    dayKey(d.now, TZ), !!d.ready);
  // each contact once: tagged Called into today, or still waiting for a result (George, 2026-11-28: one tap counted 2)
  const calledInto = useMemo(() => new Set([...todayLog.filter(e => e.kind === 'Tag' && e.tag.startsWith('CALLED INTO')).map(e => e.contactId),
    ...d.appts.filter(a => tagKind(a.contact.tag) === 'calledInto').map(a => a.contact.id)]).size, [todayLog, d.appts]);
  const salesToday = d.sales.filter(x => sameDay(x.at, d.now, TZ));
  const alp = salesToday.reduce((a, x) => a + saleAlp(x), 0);
  // this production month (src/rules/prodMonth.ts), counting sales moved to another month there (George, 2026-12-03)
  const monthAlp = useMemo(() => { const pm = prodMonth(d.now, TZ);
    return d.sales.filter(x => pAt(x) >= pm.start && pAt(x) < pm.next).reduce((a, x) => a + saleAlp(x), 0); }, [d.sales, d.now]);
  // the agent's own no-show rate over the last 30 days, for the no-show brief
  const noShowRate = useMemo(() => { const from = d.now - 30 * 86_400_000;
    const real = realPresentations(d.log);
    const recent = d.log.filter(e => e.kind === 'Tag' && e.at >= from);
    const ns = recent.filter(e => tagKind(e.tag) === 'noshow').length, shown = recent.filter(e => real.has(e)).length;
    return ns + shown ? ns / (ns + shown) : 0; }, [d.log, d.now]);
  const hours = useMemo(() => {
    const h: { h: number; dials: number; connects: number }[] = [];
    for (let i = 9; i <= 21; i++) h.push({ h: i, dials: 0, connects: 0 });
    for (const e of todayLog) {
      const row = h.find(x => x.h === hourOf(e.at)); if (!row) continue;
      if (e.kind === 'Dial') row.dials += e.count;
      if (e.kind === 'Tag' && e.reach) row.connects++;
    }
    return h;
  }, [todayLog]);
  const best = useMemo(() => {
    let b: typeof hours[0] | null = null;
    for (const x of hours) if (x.dials >= 3 && (!b || x.connects / x.dials > b.connects / b.dials)) b = x;
    return b && b.connects ? `${hourLabel(b.h)}–${hourLabel(b.h + 1)}` : '';
  }, [hours]);

  const soldIds = useMemo(() => new Set(salesToday.map(x => x.contactId)), [salesToday]);

  const exportCsv = () => {
    const esc = (v: unknown) => { const t = String(v ?? ''); return /[",\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t; };
    const head = ['#', 'Why', 'First', 'Last', 'Phone', 'Backup', 'City', 'State', 'Zone', 'Company', 'Job', 'Dials', 'Last dialed', 'Next', 'Latest note'];
    const lines = d.today.map((r, i) => {
      const c = r.contact;
      return [i + 1, r.why, c.first, c.last, c.phone, c.backup, c.city, c.state, c.zone, c.company, c.job, c.dials,
        c.lastDialed ? mdTime(c.lastDialed, TZ) : '', c.callAt ? mdTime(c.callAt, TZ) : r.nextAction ? md(r.nextAction, TZ) : '',
        notesNewestFirst(c.notes)[0] ?? ''].map(esc).join(',');
    });
    saveText(`today-${md(d.now, TZ).replace('/', '-')}.csv`, [head.join(','), ...lines].join('\n'));
  };

  const exportAll = () => {
    const esc = (v: unknown) => { const x = String(v ?? ''); return /[",\n]/.test(x) ? `"${x.replace(/"/g, '""')}"` : x; };
    const head = ['List', 'First', 'Last', 'Phone', 'Backup', 'City', 'State', 'Company', 'Job', 'Tag', 'Dials', 'Last dialed', 'Email', 'Notes'];
    const rowsOut = d.contacts.map(c => [c.list, c.first, c.last, c.phone, c.backup, c.city, c.state, c.company, c.job, tagShort(c.tag), c.dials,
      c.lastDialed ? mdTime(c.lastDialed, TZ) : '', c.email ?? '', c.notes].map(esc).join(','));
    saveText(`contacts-${me.name.toLowerCase()}-${md(d.now, TZ).replace('/', '-')}.csv`, [head.join(','), ...rowsOut].join('\n'));
  };
  // Home
  const sheetRowsAll = ns.sheet?.rows ?? [];
  const sheetLookN = sheetRowsAll.filter(sheetLook).length, sheetWaitN = sheetRowsAll.filter(sheetOpen).length;
  const needsN = useMemo(() => d.contacts.filter(c => { const g = needsGroup(c); return g === 'needs' || g === 'newNumber'; }).length, [d.contacts]);
  const waiting = waitingCounts(d.today);
  const newNums = d.queue.filter(r => /^New Number/.test(r.why)).length;
  const showQ = d.appts.filter(a => a.status.includes('show')).length;
  const coach = useMemo(() => d.ready ? mondayNote({ name: me.name, log: d.log, sales: d.sales, noSales: d.noSales, now: d.now, tz: TZ, goal: me.goal }) : null,
    [d.ready, d.log, d.sales, d.noSales, d.now, me.name, me.goal]);
  // the production month (Dec 2026 starts Nov 30), with sales counted where they were set to count (George, 2026-12-03)
  const { monthDays, daysInMonth, monthStart } = useMemo(() => {
    const pm = prodMonth(d.now, TZ), DAY = 86_400_000;
    const dim = Math.round((pm.next - pm.start) / DAY), today = Math.min(dim, pm.day);
    const idx = (t: number) => Math.round((startOfDay(t, TZ) - pm.start) / DAY);
    const byDay = Array.from({ length: today }, () => ({ std: 0, trial: 0, n: 0 }));
    for (const x of d.sales) { const t = pAt(x); if (t < pm.start || t >= pm.next) continue;
      const b = byDay[idx(t)]; if (!b) continue; b.n++; if (x.alpType === 'Trial') b.trial += saleAlp(x); else b.std += saleAlp(x); }
    let rs = 0, rt = 0;
    return { monthDays: byDay.map(b => ({ std: (rs += b.std), trial: (rt += b.trial), daySales: b.n, dayAlp: b.std + b.trial })), daysInMonth: dim, monthStart: pm.start };
  }, [d.sales, d.now]);
  // Tie celebrations to a new local sale, never a sync, corrected record or goal edit.
  const submittedSale = useRef<{ id: string; count: number; before: number; start: number; expires: number } | null>(null);
  const [milestone, setMilestone] = useState<{ title: string; contact: string; count: number } | null>(null);
  useEffect(() => {
    const pending = submittedSale.current;
    if (!pending) return;
    if (Date.now() > pending.expires) { submittedSale.current = null; return; }
    const count = d.sales.filter(s => s.contactId === pending.id && !s.spouse).length;
    if (count <= pending.count) return;
    submittedSale.current = null;
    const pc = productionPace(me.goal, monthAlp, monthDays.length, daysInMonth, daysInMonth - monthDays.length + 1);
    let title = 'Sale recorded';
    if (pc && pending.start === monthStart) {
      if (pending.before < pc.goal && monthAlp >= pc.goal) title = 'Monthly goal reached';
      else if (pending.before <= pc.expected && monthAlp > pc.expected) title = 'Ahead of pace';
    }
    setMilestone({ title, contact: pending.id, count });
  }, [d.sales, monthAlp, monthStart, monthDays.length, daysInMonth, me.goal]);
  useEffect(() => {
    if (!milestone) return;
    const id = window.setTimeout(() => setMilestone(null), 3400);
    return () => window.clearTimeout(id);
  }, [milestone]);
  const alpSales = useMemo(() => d.sales.map(x => ({ at: pAt(x), alp: saleAlp(x), trial: x.alpType === 'Trial' })), [d.sales]);
  const wins = useMemo(() => [...d.sales].sort((a, b) => b.at - a.at).slice(0, 4).map(x => { const c = d.byId.get(x.contactId);
    return { id: x.contactId, name: c ? `${c.first} ${c.last}` : x.who ? `${x.who.first} ${x.who.last}` : 'Sale', alp: saleAlp(x), at: x.at }; }), [d.sales, d.byId]);
  const nameOf = useCallback((id?: string) => { const c = id ? d.byId.get(id) : undefined; return c ? `${c.first} ${c.last ? c.last[0] + '.' : ''}`.trim() : undefined; }, [d.byId]);
  // Recent: the team feed, plus this agent's own history from before the feed started
  const recent = useMemo(() => {
    const team: Recent[] = feed.items.map(f => { const x = feedText(f, agent, nameOf(f.contactId));
      return { at: f.at, text: x.text, sub: x.sub, tone: FEED_TONE[f.kind], go: FEED_GO[f.kind], mine: x.mine }; });
    const firstMine = Math.min(...feed.items.filter(f => f.agent === agent).map(f => f.at));
    const own = recentEvents(d.contacts, d.log, d.sales.map(x => ({ at: x.at, contactId: x.contactId, alp: saleAlp(x) })), d.now)
      .filter(r => r.at < firstMine - 15 * 60_000).map(r => ({ ...r, mine: true }));
    return [...team, ...own].sort((a, b) => b.at - a.at);
  }, [feed.items, agent, nameOf, d.contacts, d.log, d.sales, d.now]);
  const bk = current ? briefKind(why) : null;
  const brief = current && bk ? buildBrief({ c: current, kind: bk, agent: me.name, now: d.now, tz: TZ, cfg: d.cfg, noShowRate,
    noSale: bk === 'followUp' ? [...d.noSales].reverse().find(n => n.contactId === current.id) : undefined }) : null;
  // George 2026-11-27: the brief also shows the AI notes from the last call and what the calls taught us about the person
  const lastCall = current ? lastCallNotes(current.notes) : null;
  const known = current ? factsByTopic(current.profile, d.now) : [];
  // ...and Claude writes it in its own words (George, 2026-11-27). The rules draft shows until it comes back.
  const talkedBefore = (c?: Contact) => !!c && (!!lastCallNotes(c.notes) || !!c.profile?.length);
  const aiKind = bk ?? (talkedBefore(current) ? 'retry' : null);
  const nextRow = position >= 0 ? line[position + 1] : line[1];
  const nextKind = nextRow ? briefKind(nextRow.why) ?? (talkedBefore(nextRow.contact) ? 'retry' : null) : null;
  const ai = useAiBrief(current, aiKind, me.name, d.now, TZ, brief, nextRow && nextKind ? { c: nextRow.contact, kind: nextKind } : null);
  const shown = ai.b ?? brief;
  if (!d.ready) return <div className="empty dispatch-loading" role="status">Loading Dispatch…</div>;
  const s = d.stats;
  const pct = s.total ? Math.round((s.done / s.total) * 100) : 0;
  // notes from before the main number changed sit apart, closed (George, 2026-12-05: a promoted backup showed the old number's "wrong number" notes)
  const byNum = current ? splitByNumber(current.notes, current.phone || current.backup) : { now: [], old: [], oldNumber: '' };
  const lines = byNum.now;
  const history = lines.filter(isHistoryNote), research = lines.filter(l => !isHistoryNote(l));
  const dialNum = current ? (backupMode && current.backup ? current.backup : current.phone || current.backup) : '';
  const otherNum = current ? (backupMode ? current.phone : current.backup) : '';
  const maxH = Math.max(4, ...hours.map(x => x.dials));
  const byDial = reachByDial(d.log);
  const maxRate = Math.max(0.2, ...byDial.map(x => (x.dials ? x.reached / x.dials : 0)));
  const dateLine = new Intl.DateTimeFormat('en-US', { timeZone: TZ, weekday: 'long', month: 'long', day: 'numeric' }).format(d.now);
  const states = new Set(d.today.map(r => r.contact.state));
  const lastSave = d.log.at(-1)?.at;

  // appointments plus today's closed-out sales and presentations
  type ApptLine = { id: string; at: number | null; name: string; company: string; pill: string; tone: string; open: boolean; ci: boolean; confirm?: boolean; phone?: string; first?: string; tomorrow?: boolean };
  const apptLines: ApptLine[] = [
    ...d.appts.map(a => {
      const c = a.contact, ci = tagKind(c.tag) === 'calledInto';
      const [pill, tone] = ci ? ['Called into', 'blue'] : a.status.includes('show') ? ['Did they show?', 'amber']
        : a.status.includes('Confirmed') ? [a.status.includes('tomorrow') ? 'Confirmed tmrw' : 'Confirmed', 'teal']
        : a.status.includes('Confirm') ? [a.status.includes('tomorrow') ? 'Confirm tmrw' : 'Confirm today', 'amber']
        : [a.status.replace('CALLED - ', ''), 'grey'];
      return { id: c.id, at: c.callAt, name: `${c.first} ${c.last}`, company: c.company, pill, tone, open: true, ci,
        confirm: a.status.includes('Confirm') && !a.status.includes('Confirmed'), phone: c.phone || c.backup, first: c.first,
        tomorrow: a.status.includes('tomorrow') };
    }),
    ...salesToday.map(x => { const c = d.byId.get(x.contactId); return { id: x.contactId, at: x.at, name: c ? `${c.first} ${c.last}` : '', company: c?.company ?? '', pill: 'Sold', tone: 'green', open: false, ci: false }; }),
    ...d.noSales.filter(x => sameDay(x.at, d.now, TZ)).map(x => { const c = d.byId.get(x.contactId); return { id: x.contactId, at: x.at, name: c ? `${c.first} ${c.last}` : '', company: c?.company ?? '', pill: x.again ? 'Follow-up' : 'Presented', tone: 'violet', open: false, ci: false }; }),
  ];

  const homeAppts = apptLines.filter(a => a.at != null && sameDay(a.at, d.now, TZ)).sort((a, b) => (a.at ?? 0) - (b.at ?? 0));
  const nextMeeting = homeAppts.find(a => a.open && !a.ci && a.at != null && a.at >= d.now);
  const upcomingRows = upcomingContacts(line, current?.id);
  const queuePreview = upcomingRows[0];
  // nothing left to run today: show the next day that has appointments, so the card always says what's coming
  const apptsLeftToday = homeAppts.filter(a => a.open && (a.at ?? 0) >= d.now - 30 * 60_000).length;
  const upcoming = d.contacts.filter(c => tagKind(c.tag) === 'scheduled' && c.callAt != null && c.callAt > d.now && !sameDay(c.callAt, d.now, TZ)).sort((a, b) => a.callAt! - b.callAt!);
  const nextDay = upcoming[0]?.callAt ?? null;
  const nextAppts = !apptsLeftToday && nextDay != null ? upcoming.filter(c => sameDay(c.callAt!, nextDay, TZ)).map(c => ({ id: c.id, at: c.callAt, name: `${c.first} ${c.last}`, company: c.company, pill: 'Booked', tone: 'grey' })) : [];
  const nextLabel = nextDay == null ? '' : sameDay(nextDay, d.now + 86_400_000, TZ) ? 'Tomorrow' : new Intl.DateTimeFormat('en-US', { timeZone: TZ, weekday: 'long', month: 'short', day: 'numeric' }).format(nextDay);
  // George 2026-12-20: Home stays as it was for now (Start my day / targets / week ahead held; pass glance={glance} to bring it back)
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const glance: HomeGlance = {
    streak: dialStreak(d.log.filter(e => e.kind === 'Dial').map(e => e.at), d.now, TZ),
    dialGoal: me.dialGoal ?? 100, bookGoal: me.bookGoal ?? 3,
    week: weekAhead(d.contacts.filter(c => tagKind(c.tag) === 'scheduled' && c.callAt != null && c.callAt >= startOfDay(d.now, TZ)).map(c => c.callAt!), d.now, TZ),
    callbacks: waiting.callbacks,
    nextAppt: (() => { const a = homeAppts.find(x => x.open && (x.at ?? 0) >= d.now - 15 * 60_000); return a ? { at: a.at!, name: a.name } : null; })(),
    ...(isAdmin || canViewAs ? { setGoals: (dialGoal: number, bookGoal: number) => t.setAgent(agent, { dialGoal, bookGoal }) } : {}),
  };
  const first = d.today.find(priorityDue);
  // Executive Home (George, 2026-12-20): the viewed agent's own goals (they may change them), tomorrow's active
  // bookings (the viewed agent's contacts, so moves and cancellations are already reflected) and priority calls due now
  const tomorrowStart = addDays(startOfDay(d.now, TZ), 1, TZ), tomorrowEnd = addDays(tomorrowStart, 1, TZ);
  const execHome = {
    agent, dateLine,
    goals: { goal: me.goal, yearGoal: me.yearGoal, dialGoal: me.dialGoal, bookGoal: me.bookGoal, presGoal: me.presGoal },
    setGoals: (g: Goals) => t.setAgent(agent, g),
    tomorrow: d.ready ? d.contacts.filter(c => tagKind(c.tag) === 'scheduled' && c.callAt != null && c.callAt >= tomorrowStart && c.callAt < tomorrowEnd)
      .sort((a, b) => a.callAt! - b.callAt!).map(c => ({ id: c.id, at: c.callAt!, name: `${c.first} ${c.last}`, company: c.company })) : null,
    priority: counts.Priority,
  };
  const note = dailyNote({ name: myName, now: d.now, tz: TZ, goal: me.goal, sales: d.sales, stats: s,
    apptsLeft: d.appts.filter(a => a.contact.callAt != null && a.contact.callAt >= d.now && sameDay(a.contact.callAt, d.now, TZ)).map(a => ({ name: `${a.contact.first} ${a.contact.last}`, at: a.contact.callAt! })).sort((a, b) => a.at - b.at),
    apptsTomorrow: d.contacts.filter(c => tagKind(c.tag) === 'scheduled' && c.callAt != null && sameDay(c.callAt, d.now + 86_400_000, TZ)).length,
    waiting, callFirst: first ? { name: `${first.contact.first} ${first.contact.last}`, why: first.why.split(' · ')[0], at: first.contact.callAt } : undefined });
  return (
    <DncContext.Provider value={dncDesk}>
    <div className="shell">
      <div className={`frame ${sb.wide ? 'swide' : 'snarrow'}`}>
      <Sidebar sb={sb} page={page} go={p => setPage(p)} night={{ on: theme === 'dark', toggle: () => setTheme(theme === 'dark' ? 'light' : 'dark') }} help={{ open: () => setSupOpen(true), unread: support.unread }} who={`${myName} · ${me.team}`} items={pages.filter(p => !MENU_PAGES.includes(p)).map(p => ({ page: p, label: PAGE_LABEL[p],
        ...(p === 'today' ? { badge: s.left } : p === 'phone' && phoneN ? { badge: phoneN, tone: 'red' as const } : p === 'needs' && sheetLookN ? { badge: sheetLookN, tone: 'red' as const } : p === 'appts' && showQ ? { badge: showQ, tone: 'amber' as const } : {}) }))} />
      <div className="mainc">
      {!LIVE && <div className="demo-banner">{REAL_SEED && agent === 'george' ? `Demo with your real contacts, copied from your sheet on ${md(REAL_SEED.builtAt, TZ)}. Changes stay in this browser and never touch your sheet.` : agent !== 'george' ? `Demo: ${me.name}\u2019s screen with made-up contacts on ${me.name}\u2019s states. Changes stay in this browser only.` : 'Demo with made-up contacts. Changes stay in this browser only.'}</div>}
      {LIVE && me.twilio && tw.status !== 'ready' && tw.status !== 'off' && <div className="demo-banner">{tw.status === 'loading' ? 'Dispatch calling is starting…'
        : <>Dispatch calling isn&rsquo;t working, so calls go through your phone app: {tw.error || 'unknown problem'} <button className="linkish" onClick={() => window.location.reload()}>Try again</button></>}</div>}
      {LIVE && me.twilio && tw.ready && tw.error && <div className="demo-banner">Dispatch calling: {tw.error}</div>}
      {stale && <div className="demo-banner">Dispatch was updated. It will reload itself when you step away, or <button className="linkish" onClick={() => window.location.reload()}>reload now</button>.</div>}
      {LIVE && t.person && agent !== t.person.agent_id && <div className="demo-banner">You are looking at {me.name}&rsquo;s Dispatch. Changes you make here are saved to {me.name}&rsquo;s data.</div>}
      <header className="top">
        <button className="menubtn" aria-label="Open the menu" onClick={() => sb.setMobileOpen(true)}>
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16" /></svg></button>
        <button className="brand mob" onClick={() => setPage('home')} aria-label="Dispatch: go to Home"><Mark size={26} /></button>
        <div className="pagetitle">{PAGE_LABEL[page]}</div>
        <div className="tools">
          <div className="search">
            <Ico d="M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM21 21l-4.3-4.3" size={15} />
            <input aria-label="Search contacts" ref={searchRef} placeholder="Search…" title="Find a contact by name, phone, last four digits, company or city" value={q} onChange={e => setQ(e.target.value)}
                   onKeyDown={e => { if (e.key === 'Escape') { setQ(''); (e.target as HTMLInputElement).blur(); } }} />
            <CommandCenter key={agent} blocked={!!call || auto || !!modal || !!quo || !!tw.incoming || !!tw.live}
              items={[
                ...(pages.includes('contacts') && agent===selfId ? [{label:'Add contact',detail:'Open form',run:()=>{setQ('');setQuick('add');setPage('contacts');}}] : []),
                ...(pages.includes('appts') ? (['appt','callback'] as const).map(action=>({
                  label:action==='appt'?'Schedule appointment':'Schedule callback',detail:'Open calendar form',
                  run:()=>{setQ('');setOpenAppt(null);setQuick(action);setPage('appts');}
                })) : []),
                ...pages.filter(p=>!MENU_PAGES.includes(p) && p!=='library' && p!=='admin')
                .map(p=>({label:PAGE_LABEL[p],detail:'Go to page',run:()=>{setQ('');setPage(p);}}))]}
              find={text=>pages.includes('today') ? d.find(text) : []}
              select={id=>{setQ('');setPicked(id);setPage('today');}}/>
            {(results.length > 0 || (isAdmin && q.trim().length >= 2)) && (
              <div className="results">
                {results.map(c => (
                  <button key={c.id} onClick={() => { setPicked(c.id); setQ(''); setPage('today'); }}>
                    <b>{c.first} {c.last}</b> <span className="hint">{c.phone ? ` · ${fmtPhone(c.phone) ?? c.phone}` : ''}{c.company ? ` · ${c.company}` : ''}{c.city || c.state ? ` · ${[c.city, c.state].filter(Boolean).join(', ')}` : ''} · {c.list}{c.tag ? ' · ' + tagShort(c.tag) : ''}</span>
                  </button>
                ))}
                {isAdmin && <button className="allrow" onClick={() => { setAllOpen(q); setQ(''); }}>Search every agent for &ldquo;{q.trim()}&rdquo;</button>}
              </div>
            )}
          </div>
          {isAdmin && <button className="btn allbtn" onClick={() => setAllOpen('')} title="Search every agent's contacts (only you can)">All agents</button>}
          {canViewAs && <label className="viewas" title="See any agent's Dispatch as they see it">
            <select aria-label="View as" value={t.viewer} onChange={e => t.setViewer(e.target.value as ViewerId)}>
              {[...viewers(t.team), ...(t.person?.role === 'manager' && !t.team.agents.some(a => a.id === selfId) ? [{ id: selfId as ViewerId, name: t.person.name, role: 'manager' as const }] : [])].filter(v => (!LIVE || v.id !== 'boss') && (t.person?.role !== 'manager' || v.id === selfId || v.role !== 'admin')).map(v => <option key={v.id} value={v.id}>{v.id === selfId ? `View as: ${v.name} (me)` : `View as: ${v.name}`}</option>)}
            </select>
          </label>}
          <button className={`healthbtn ${hc.fix ? 'h-fix' : hc.check ? 'h-check' : 'h-ok'}`} onClick={() => setHealthOpen(true)}
            title={`Contact health · ${hc.fix} to fix · ${hc.check} to review`}>
            <i />{hc.fix || hc.check ? `${hc.fix + hc.check} to check` : 'All clear'}
          </button>
          <ProfileMenu t={t} me={me} theme={theme} setTheme={setTheme} themeHere={false} profile={prof.mine} items={[
            { group: 'My setup', key: 'profile', label: 'My profile', sub: 'Your photo and the name the team sees', onClick: () => setProfOpen(true) },
            { group: 'My setup', key: 'texts', label: 'My texts', sub: 'Reminders, confirmations and your own texts', onClick: () => setTextsOpen(true), hidden: !textOn && !isAdmin },
            { group: 'My setup', key: 'reminders', label: 'My reminders', sub: me.autoRemind ? 'Your automatic appointment reminder texts' : 'Set up automatic appointment reminder texts', onClick: () => setRemOpen(true), hidden: !me.twilioText && !isAdmin },
            { group: 'My setup', key: 'headset', label: 'My headset', sub: 'Which speaker and microphone calls use', onClick: () => setHeadsetOpen(true), hidden: !me.twilio },
            { group: 'My setup', key: 'vm', label: 'My voicemail greeting', sub: 'What callers hear when you miss a call', onClick: () => setVmOpen(true), hidden: !me.twilio },
            { group: 'My setup', key: 'sig', label: 'My email signature', sub: 'Ends your policy summary and benefits emails', onClick: () => setSigOpen(true) },
            { group: 'My setup', key: 'emails', label: 'My emails', sub: 'Your own wording for the emails Dispatch sends', onClick: () => setEmailsOpen(true) },
            { group: 'My setup', key: 'bcard', label: 'My business card', sub: 'Add it to texts and attach it to emails', onClick: () => setBcardOpen(true) },
            { group: 'My setup', key: 'add', label: 'My AD&D', sub: 'Your side of the free AD&D certificate, signed', onClick: () => setAddOpen(true) },
            { group: 'My setup', key: 'lic', label: 'My licensed states', sub: me.states.length ? `${me.states.length} state${me.states.length === 1 ? '' : 's'}` : 'None set yet', onClick: () => setLicOpen(true) },
            { group: 'My setup', key: 'ring', label: `Incoming call ring: ${ringSound ? 'On' : 'Off'}`, sub: 'Pick your ring, or turn it off on this computer', onClick: () => setRingPickOpen(true) },
            { group: 'My setup', key: 'tz', label: 'My time zone', sub: `${TZ_NAME} (${TZ_ABBR})`, onClick: () => setTzOpen(true) },
            { group: 'My setup', key: 'goal', label: 'My monthly goal', sub: `${money(monthAlp)} of ${money(me.goal)}`, onClick: () => setPage('results') },
            // George 2026-11-28: calls ring the app only for now
            { group: 'My setup', key: 'cell', label: 'Ring my cell', sub: cellPref.ready ? `On · ${cellPref.pref.cell}` : 'Take Dispatch calls on your phone', onClick: () => setCellOpen(true), hidden: true },
            { group: 'Team', key: 'settings', label: 'Settings', sub: 'Agents, calling, rules, coaching', onClick: () => setPage('settings'), hidden: !pages.includes('settings') },
            { group: 'Team', key: 'status', label: 'System status', sub: 'Is everything working for everyone', onClick: () => setPage('status'), hidden: !pages.includes('status') },
            { group: 'More', key: 'cv', label: 'Cash value calculator', sub: 'Guaranteed values from the AIL rate book', onClick: () => setCvFor({}) },
            { group: 'More', key: 'keys', label: 'Keyboard shortcuts', onClick: () => setKeysOpen(true) },
            { group: 'More', key: 'export', label: 'Export my contacts', sub: `${d.contacts.length.toLocaleString('en-US')} as CSV`, onClick: exportAll },
            { group: 'More', key: 'reset', label: 'Reset demo data', sub: 'Restore sample contacts', onClick: d.resetDemo, hidden: LIVE },
            { group: 'More', key: 'out', label: 'Sign out', onClick: () => { signOut(); }, hidden: !LIVE },
          ]} />
        </div>
      </header>
      {canViewAs && t.viewer !== selfId && <div className="viewasbar">
        <span>You&rsquo;re viewing <b>{me.name}&rsquo;s</b> Dispatch as {me.name} sees it. Anything you change here changes {me.name}&rsquo;s lists.</span>
        <button className="btn sm" onClick={() => t.setViewer(selfId)}>Back to mine</button>
      </div>}
      {canViewAs && <ChangeNotices nameOf={id => t.team.agents.find(a => a.id === id)?.name ?? id} onOpen={id => { PENDING.results = id; if (id === agent) onReopen(); else t.setViewer(id as ViewerId); }} />}

      <Suspense fallback={<div className="empty dispatch-loading" role="status">Loading {PAGE_LABEL[page]}…</div>}>
      {page === 'home' && <HomePage salesCard={<SalesCard social={social} items={feed.items} me={{ id: agent, name: myName, admin: isAdmin }} photos={Object.fromEntries(Object.entries(prof.all).filter(([, p]) => p.photo).map(([k, p]) => [k, p.photo!]))} nameOf={nameOf} ago={at => ago(at, d.now, TZ)} />} board={{ loadRanking: historyAgents.length > 1 ? loadRanking : undefined, rows: boardRows, me: agent, day: dayKey(d.now, TZ), now: d.now, photos: Object.fromEntries(Object.entries(prof.all).filter(([, p]) => p.photo).map(([k, p]) => [k, p.photo!])) }} note={note} stats={s} appts={homeAppts} nextAppts={nextAppts} nextLabel={nextLabel} waiting={{ ...waiting, newNumbers: newNums }} coach={coach}
        health={hc} sheet={{ waiting: sheetWaitN, look: sheetLookN, needs: needsN }} wins={wins} recent={recent} ago={x => ago(x, d.now, TZ)} monthDays={monthDays} daysInMonth={daysInMonth} monthStart={monthStart} alpSales={alpSales} exec={execHome}
        production={pilot.open ? <PilotHome desk={pilot} /> : null}
        go={setPage} onPriority={() => { changeQueue('Priority'); setPage('today'); }}
        onResults={range => { setHomeReport({ range }); setPage('results'); }} openHealth={() => setHealthOpen(true)} onDial={id => { setPicked(id); setPage('today'); }} onAppt={(id, at) => { setOpenAppt({ id, at }); setPage('appts'); }} timeOnly={timeOnly} md={x => md(x, TZ)} />}
      {page === 'phone' && <PhonePage me={me} contacts={d.contacts} events={phone.events} st={phone.st} save={phone.save} tz={TZ} now={d.now}
        textVia={textVia} send={phoneSend} call={phoneCall} canCall={!!(LIVE && me.twilio && tw.ready) || !LIVE} inCall={!!tw.live} tone={tw.digits}
        openContact={id => { setPicked(id); setPage('today'); }} tab={phoneTab} setTab={setPhoneTab} onVia={textBoth ? pickTextVia : undefined} />}
      {page === 'contacts' && <ContactsPage addRequested={quick==='add'} onRequested={()=>setQuick(null)} d={d} onOpenPos={pages.includes('pos') ? id => { setPosOpen(id); setPage('pos'); } : undefined} onMail={mailFor} onDial={id => { setPicked(id); setPage('today'); }} onCall={callFromPage} onText={textContact} agentName={me.name}
        allAgents={isAdmin ? t.team.agents.map(a => ({ id: a.id, name: a.name })) : undefined} onMove={isAdmin ? ids => setMoveIds(ids) : undefined}
        whose={isAdmin ? { id: agent, agents: t.team.agents.filter(a => a.active).map(a => ({ id: a.id, name: a.id === selfId ? `${a.name} (me)` : a.name })), onPick: id => t.setViewer(id as ViewerId) } : undefined} />}
      {page === 'arc' && <ArcPage admin={t.role === 'admin'} everyone={t.role === 'admin' || t.role === 'manager'} agent={agent} contacts={d.contacts} now={d.now} about={arcFor} onAbout={setArcFor} start={arcAsk} onStarted={() => setArcAsk(null)} rebKey={arcReb} onHealth={() => setHealthFor((arcFor && d.byId.get(arcFor)) || 'none')} />}
      <TrainingPage on={page === 'training'} me={me} selfId={selfId} role={myRole ?? t.role} agents={t.team.agents} team={trainTeam} inCall={!!call || !!tw.live} now={d.now} drill={drill} onDrill={clearDrill} />
      {page === 'coach' && <CoachPage me={me} admin={t.role === 'admin'} everyone={t.role === 'admin' || t.role === 'manager'} agents={t.team.agents} coachingHour={t.team.coachingHour} contacts={d.contacts} now={d.now} cal={calCoach} onSpotter={q => { setArcAsk(q); setPage('arc'); }} onRebuttals={() => { setArcReb(k => k + 1); setPage('arc'); }} onPractice={x => { setDrill(x); setPage('training'); }} />}
      {page === 'pos' && <PosPage canReview={isAdmin && agent===selfId} d={d} dnc={posDnc} checkDnc={optOuts.check} canImport={isAdmin || !!me.pos} openFirst={posOpen} onOpened={() => setPosOpen(null)}
        api={{
          call: call ? { id: call.id, at: call.at, num: call.displayedNumber } : null, inCall: !!call || !!checking,
          onCallNumber: (c, numId) => posCallRef.current(c, numId),
          onEnd: c => endCall(c.id),
          onResult: (c, key, o) => {   // the same result keys as Today, on the number being called
            d.press(c.id, key, { when: o.when, email: o.email, note: o.note, backupMode: false });
            if (key === 'appt' && (c.phone || c.backup) && autoBooked(c)) { kickReminders(); setTimeout(() => d0.say(`${c.first}'s confirmation text goes out automatically.`), 1500); }
            else if (key === 'appt' && textOn && (c.phone || c.backup)) { const id = c.id; setTimeout(() => setQuo({ id, first: 'booked', afterBook: true }), 0); }
            endCall(c.id);
          },
          onAction: (c, a) => {
            if (a === 'text') { if (textOn) quoFor(c); else if (textContact) textContact(c.id); else d.say('Texting is not on for you yet.', 'warn'); return; }
            if (a === 'sold' || a === 'presented') { setModal({ kind: a, id: c.id }); return; }
            if (a === 'noshow') { d.outcome(c.id, 'noshow'); return; }
            if (a === 'notint') { d.press(c.id, 'notint', { when: '', email: '', note: '', backupMode: false }); if (call?.id === c.id) endCall(c.id); return; }
          },
        }}
        onDialDeck={() => { if (d.deck !== 'pos') d.setDeck('pos'); setPicked(null); setPage('today'); }} />}
      {page === 'needs' && <NeedsPage d={d} ns={ns} states={me.states} agent={agent} />}
      {page === 'team' && <TeamPage t={t} now={d.now} live={{ id: agent, data: { contacts: d.contacts, log: d.log, sales: d.sales, noSales: d.noSales } }}
        onViewAs={id => t.setViewer(id)} onDial={id => { setPicked(id); setPage('today'); }} />}
      {page === 'library' && <LibraryPage here={agent} onHereCleared={d0.liftDnc} onCleared={optOuts.recheck} t={t} lib={lib} now={d.now} say={d.say} onLicenses={() => setLicOpen(true)} mine={d.contacts} />}
      {(page === 'settings' || page === 'status' || page === 'admin') && <AdminPage t={t} lib={lib} say={d.say} now={d.now} start={page === 'settings' ? 'people' : page === 'status' ? 'status' : null} />}
      {page === 'production' && pilot.open && <PilotPage desk={pilot} say={d.say} />}
      {page === 'results' && <ResultsHub homeReport={homeReport} t={t} d={d} agent={agent} self={selfId} onViewAs={canViewAs ? id => t.setViewer(id as ViewerId) : undefined} onOpenSales={canViewAs ? id => { PENDING.results = id; t.setViewer(id as ViewerId); } : undefined} onDial={id => { setPicked(id); setPage('today'); }} onResult={(kind, id, extra) => setModal({ kind, id, ...extra })} onText={textContact} onMail={(c, k) => mailFor(c, k)} />}
      {page === 'appts' && <AppointmentsPage requested={quick==='add'?null:quick} onRequested={()=>setQuick(null)} rem={remProps} agent={agent} agentName={me.name} d={d} cal={cal} teamAgents={teamCal} onMail={mailFor} open={openAppt} onOpened={() => setOpenAppt(null)} onText={textInWindow} onDial={id => { setPicked(id); setPage('today'); }} onCall={callFromPage} onResult={(kind, id, extra) => setModal({ kind, id, ...extra })} 
        onQuoText={textOn ? (id, at, tomorrow) => setQuo({ id, apptAt: at, first: suggestText(at, d.now, false, !tomorrow) }) : undefined} />}
      {/* Spotter side tab on every page (George, 2026-12-20), not on the Spotter page itself */}
      {page !== 'arc' && pages.includes('arc') && <>
        <button style={spotAway ? { display: 'none' } : undefined} className={`spotdock${spotOpen ? ' on' : ''}${page === 'production' && !spotOpen ? ' ' + pilotLayer.phoneHide : ''}`} aria-expanded={spotOpen} onClick={() => setSpotOpen(o => !o)} title="Ask Spotter without leaving the call">Spotter</button>
        <aside style={spotAway ? { display: 'none' } : undefined} className={`spotdrawer${spotOpen ? ' open' : ''}`} aria-hidden={!spotOpen} aria-label="Spotter">
          <div className="spotdrawerhead"><b>Spotter</b><button className="btn sm" onClick={() => setHealthFor((spotAbout && d.byId.get(spotAbout)) || (call ? d.byId.get(call.id) ?? 'none' : 'none'))}>Health questions</button><button className="linkish" onClick={() => setSpotOpen(false)}>Close</button></div>
          <ArcPage compact admin={false} everyone={t.role === 'admin' || t.role === 'manager'} agent={agent} contacts={d.contacts} now={d.now} about={spotAbout} onAbout={setSpotAbout} rebKey={rebKey} />
        </aside>
      </>}
      {page === 'today' && <>
      <section className={`hero ${desk.hero}`}>
        <div className="title">
          <div className="eyebrow">{dateLine} · {states.size > 1 ? 'All states' : [...states][0] ?? 'All states'} · Pass {d.pass}</div>
          <h1>{filter === 'Priority' ? 'Priority calls' : 'Call queue'}</h1>
          {filter === 'Priority' && <div className="priority-context" role="status">
            {counts.Priority ? `${counts.Priority} due · callbacks, follow-ups and no-shows` : 'Priority queue complete'}
            <button className="linkish" onClick={() => changeQueue('All')}>View all {counts.All} →</button>
          </div>}
          <div className="passbar"><div className="progress"><i style={{ width: pct + '%' }} /></div><span><b>{s.done}</b> of {s.total} dialed this pass · {pct}%</span></div>
        </div>
        <div className="strip">
          {([
            ['Left to dial', s.left, ''], ['Dials', s.dials, 'blue'], ['Connects', s.connects, 'blue'], ['Booked', s.scheduled, 'amber'],
            ['Called into', calledInto, ''], ['Presented', s.presented, ''], ['Sold', s.sold, 'green'], ['ALP today', money(alp), 'green'],
          ] as [string, string | number, string][]).map(([l, v, tone]) => (
            <div className="cell" key={l}><span>{l}</span><b className={tone}>{v}{(() => {
              const target = l === 'Dials' ? (me.dialGoal ?? 100) : l === 'Booked' ? (me.bookGoal ?? 3) : l === 'Presented' ? me.presGoal : null;
              return target && target > 0 ? <small title="Daily goal"> / {target}</small> : null;
            })()}</b></div>
          ))}
        </div>
      </section>

      {pilot.open && <PilotToday desk={pilot} />}
      <main className={`work ${desk.work}`}>
        <div className="leftcol">
          <div className={desk.lookahead}>
            <div className={desk.after}>
              <i aria-hidden="true"><Ico d="M3 6h11M3 12h8M3 18h11M16 8l4 4-4 4" size={21}/></i>
              <div><span>Next in queue</span>
                {queuePreview ? <><strong>{queuePreview.contact.first} {queuePreview.contact.last}</strong>
                  <small>{queuePreview.why}{'quiet' in queuePreview && queuePreview.quiet ? ' · Outside hours' : ''}</small></> : <strong>No other contacts</strong>}
              </div>
            </div>
            <button type="button" className={desk.meeting} onClick={() => document.getElementById('today-meetings')?.focus()}>
              <i aria-hidden="true"><Ico d="M5 5h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2M7 3v4m10-4v4M3 10h18M9 15l2 2 4-4" size={20}/></i>
              <div><span>Next appointment</span>
                {nextMeeting?.at ? <><strong>{timeOnly(nextMeeting.at)} · {nextMeeting.name}</strong>
                  <small>{nextMeeting.pill}</small></> : <strong>View today’s schedule</strong>}
              </div>
              {nextMeeting?.at && <b>{meetingLabel(nextMeeting.at,d.now)}</b>}
              <Ico d="M9 6l6 6-6 6" size={16}/>
            </button>
          </div>
          <section className="panel queue">
            <div className="toolbar">
              <div className="tbtns">
                <button disabled={filter === 'Priority' && !counts.Priority && !auto} className={`btn auto ${auto ? 'on' : ''}`} onClick={() => {
                  if (auto) { autoRef.current = false; setAuto(false); setCountdown(null); }
                  else { autoRef.current = true; setAuto(true); if (current && !call) startCall(current); }
                }}><span className="led" />{auto && countdown != null && countdown > 0 &&
                  <span key={countdown} aria-hidden="true" className="dispatch-count" />}{auto ? (countdown != null ? `Next in ${countdown}…` : 'Auto-dial on') : 'Auto-dial'}</button>
                {(hcCount > 0 || posCount > 0 || d.deck !== 'truckers') && <div className="seg mini deck" role="group" aria-label="Which list Today dials">
                  {([['truckers', 'Truckers'], ...(hcCount > 0 || d.deck === 'hardcards' ? [['hardcards', `Hardcards ${hcCount.toLocaleString('en-US')}`]] : []),
                    ...(posCount > 0 || d.deck === 'pos' ? [['pos', `POS ${posCount.toLocaleString('en-US')}`]] : [])] as ['truckers' | 'hardcards' | 'pos', string][]).map(([k, l]) =>
                    <button key={k} className={d.deck === k ? 'on' : ''} aria-pressed={d.deck === k} onClick={() => {
                      if (d.deck === k) return;
                      if (auto) { autoRef.current = false; setAuto(false); setCountdown(null); }
                      setAnchor(null); d.setDeck(k);
                    }}>{l}</button>)}
                </div>}
                {anchor && fromAnchor && <button className="btn on" title="Dialing down from the row you picked. Click to go back to the top of the list." onClick={() => { setAnchor(null); setPicked(null); }}>Dialing down · row {rows.findIndex(r => r.contact.id === fromAnchor.id) + 1} ✕</button>}
                <ListPicker d={d} lost={listCtx.lost} goodNow={listCtx.goodNow} onBuild={r => setBuildList(r ?? 'new')} onPick={() => { if (auto) { autoRef.current = false; setAuto(false); setCountdown(null); } setAnchor(null); }} />
                <AddToToday d={d} />
                <button className="btn" onClick={() => setTodaySet(true)} title="How many contacts, the mix, fresh or retries, time zones, companies first and which lists">My Today</button>
              </div>
              <div className="tabs" role="tablist">
                {FILTERS.map(([f, label]) => (
                  <button key={f} role="tab" aria-selected={filter === f} className={filter === f ? 'on' : ''} onClick={() => changeQueue(f)}>
                    {label} <span>{counts[f]}</span>
                  </button>
                ))}
              </div>
            </div>
            <div className={desk.details}>
                <button type="button" className={desk.toggle} onClick={() => { setAnchor(null); d.reSort(); }}><Ico d="M4 4v6h6M4 10a8 8 0 1 1 1 7" size={15}/> Re-sort</button>
              <button type="button" className={desk.toggle} aria-pressed={fullQueue} onClick={() => setFullQueue(v => !v)}>
                <Ico d="M3 4h18v16H3zM3 9h18M10 9v11M16 9v11" size={15}/> Full table
              </button>
              <button type="button" className={desk.toggle} onClick={exportCsv}>
                <Ico d="M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5" size={15}/> Export CSV
              </button>
              {!fullQueue && sortState && ['loc','company','last','next'].includes(sortState.key) &&
                <small>Sorted by {({loc:'location', company:'company', last:'last dial', next:'next action'} as Record<string,string>)[sortState.key]} {sortState.dir === 1 ? '↑' : '↓'}</small>}
              <QueueProgress rows={rows} label={FILTERS.find(([key])=>key===filter)?.[1] ?? filter}
              priority={counts.Priority} onPriority={()=>changeQueue('Priority')}/>
            </div>
            <div className={`tscroll ${queueStyle.queue} ${fullQueue ? '' : desk.focus}`} ref={tableRef}>
              <table key={fullQueue ? 'full' : 'compact'} className={fullQueue ? 'qt' : 'qt compactToday'}>
                <thead><tr>
                  {qth('n', '#', 'num', 1)}{qth('why', 'Reason')}{qth('name', 'Contact')}{qth('phone', 'Phone')}{fullQueue && <>{qth('loc', 'Location · Zone')}{qth('company', 'Company — Role')}</>}
                  {qth('dials', 'Dials', 'num')}{fullQueue && <>{qth('last', 'Last', 'num')}{qth('next', 'Next', 'num')}</>}{qth('note', 'Latest note')}<th aria-label="Actions" />
                </tr></thead>
                <tbody>
                  {rows.map(r => {
                    const c = r.contact, isCur = c.id === current?.id, sold = soldIds.has(c.id) || c.tag.startsWith('SOLD');
                    const lastNote = notesNewestFirst(c.notes)[0] ?? '';
                    const stamp = lastNote.match(/^(\d{1,2}\/\d{1,2}):\s*/);
                    const label = r.done ? `Done · ${baseWhy(r.why)}` : r.why;
                    return (
                      <tr key={c.id} data-row={c.id} className={`${r.done ? 'done' : ''} ${isCur ? 'cur' : ''} ${sold ? 'sold' : ''} ${r.quiet ? 'quiet' : ''}`}
                          onClick={() => pickRow(c.id, r.done)} tabIndex={0} onKeyDown={e => { if (e.target===e.currentTarget && (e.key === ' ' || (e.key === 'Enter' && !isCur))) { e.preventDefault(); e.stopPropagation(); pickRow(c.id, r.done); } }}
                          onContextMenu={e => { e.preventDefault(); setRowMenu({ id: c.id, x: e.clientX, y: e.clientY }); }}>
                        <td className="num muted">{r.n}</td>
                        <td><span className={`pill ${sold ? 'Sold' : r.done ? 'Done' : chipClass(r.why) || 'Retry'}`}>{sold ? 'Sold' : label}</span>
                          {!fullQueue && !r.done && !sold && tagKind(c.tag)==='callback' && c.callAt!=null &&
                            <small title={mdTime(c.callAt,TZ)}>{sameDay(c.callAt,d.now,TZ) ? timeOnly(c.callAt) : md(c.callAt,TZ)}</small>}
                          {r.quiet && !r.done && <small className="quiettag">{r.quiet === 'late' ? 'after 9 PM there' : 'before 8 AM there'}</small>}</td>
                        <td className="strong">{c.first} {c.last}{!fullQueue && <small title={c.company}>{c.company}</small>}</td>
                        <td className="tnum">{c.phone || c.backup || '—'}{!fullQueue && <small>{[c.city, c.state, c.zone].filter(Boolean).join(' · ')}</small>}</td>
                        {fullQueue && <>
                        <td>{c.city}, {c.state} · {c.zone}</td>
                        <td>{c.company}{c.job ? ` — ${c.job}` : ''}</td>
                        </>}
                        <td className="num">{c.dials}</td>
                        {fullQueue && <>
                        <td className="num muted">{c.lastDialed ? md(c.lastDialed, TZ) : '—'}</td>
                        <td className="num muted">{c.callAt ? md(c.callAt, TZ) : r.nextAction ? md(r.nextAction, TZ) : '—'}</td>
                        </>}
                        <td className="note muted" title={lastNote}>{!lastNote && !fullQueue && <i aria-label="No notes">—</i>}{fullQueue && stamp && stamp[1] + ' '}<span onClick={e => { if ((e.target as Element).closest('a')) e.stopPropagation(); }}><NoteText text={lastNote.slice(stamp?.[0].length ?? 0)} /></span></td>
                        <td className="rowact"><button aria-label={`More for ${c.first} ${c.last}`} onClick={e => { e.stopPropagation(); const r = e.currentTarget.getBoundingClientRect(); setRowMenu({ id: c.id, x: r.left - 160, y: r.bottom }); }}>⋯</button></td>
                      </tr>
                    );
                  })}
                  {!rows.length && <tr><td colSpan={fullQueue ? 11 : 7} className="emptyrow">{filter === 'Priority' ? 'No priority calls left. Choose All to continue.' : 'Nothing in this group right now.'}</td></tr>}
                </tbody>
              </table>
            </div>
            <div className="tfoot">
              <span>Showing {rows.length} of {d.today.length} · {s.done} done today · {(() => { const q = d.queue.filter(r => r.quiet).length;
                return q ? <>{q === d.queue.length ? 'outside calling hours for everyone right now, so this is your list for when hours open' : `${q} outside their calling hours, at the bottom`} · </> : null; })()}<span className="rankstat" title="Fresh contacts are ranked by how often contacts like them have booked, once enough have been dialed.">
                {d.scorer.ready ? 'fresh contacts ranked by your results' : `fresh ranking learns after ${d.scorer.need} dialed (${d.scorer.results} so far)`}</span></span>
              <span className="legend"><i className="sold" />Sold <i className="done" />Done today <i className="cur" />Selected</span>
            </div>
          </section>

          <div className="lower">
            <section className="panel appts" id="today-meetings" tabIndex={-1}>
              <div className="ph"><h2>Appointments &amp; called into</h2><span>{apptLines.length} today</span></div>
              {apptLines.map((a, i) => (
                <div className="aline" key={a.id + i}>
                  <span className="at">{a.at ? timeOnly(a.at) : '—'}</span>
                  <button className="an" onClick={() => setPicked(a.id)}>{a.name}</button>
                  <span className="ac">{a.company}</span>
                  <span className={`spill ${a.tone}`}>{a.pill}</span>
                  {a.open && (
                    <span className="aacts">
                      {a.confirm && <button className="cf" onClick={() => d.confirm(a.id)}>Confirmed</button>}
                      {a.confirm && a.phone && a.at && textOn && <button className="txt" onClick={() => setQuo({ id: a.id, apptAt: a.at, first: suggestText(a.at, d.now, false, !a.tomorrow) })}>{textBtn}</button>}
                      {a.confirm && a.phone && a.at && !textOn && <a className="txt" href={`sms:${a.phone.replace(/[^\d+]/g, '')}?&body=${encodeURIComponent(`Hi ${a.first}, just a reminder about our appointment ${a.tomorrow ? 'tomorrow' : 'today'} at ${timeOnly(a.at)} ${TZ_ABBR}. Talk soon!`)}`}>Text reminder</a>}
                      <button onClick={() => setModal({ kind: 'sold', id: a.id })}>Sold</button>
                      <button onClick={() => setModal({ kind: 'presented', id: a.id })}>Presented</button>
                      <button onClick={() => d.outcome(a.id, 'noshow')}>No-show</button>
                      {!a.ci && <button onClick={() => setModal({ kind: 'reschedule', id: a.id })}>Move</button>}
                    </span>
                  )}
                </div>
              ))}
              {!apptLines.length && <p className="hint pad16">No appointments today.</p>}
            </section>
            <section className="panel chart">
              <div className="ph"><h2>{chartBy === 'hour' ? <>Dials &amp; connects by hour</> : <>Reach by dial number</>}</h2>
                <div className="seg mini">
                  <button className={chartBy === 'hour' ? 'on' : ''} onClick={() => setChartBy('hour')}>By hour</button>
                  <button className={chartBy === 'dial' ? 'on' : ''} onClick={() => setChartBy('dial')}>By dial</button>
                </div></div>
              {chartBy === 'dial' ? <>
                <p className="hint chartnote">Of every 1st, 2nd, 3rd... dial, the share that reached someone. All time, dials 1 to 10 shown on their own.</p>
                <div className="bars dialbars" role="img" aria-label="Reach rate by dial number">
                  {byDial.map(x => {
                    const rate = x.dials ? x.reached / x.dials : 0;
                    return (
                      <div className="bcol" key={x.label} title={`Dial ${x.label}: ${x.reached} reached of ${x.dials} dials`}>
                        {x.dials > 0 && <em>{Math.round(rate * 100)}%</em>}
                        <div className="stack rate" style={{ height: `${(rate / maxRate) * 100}%` }} />
                        <span>{x.label}</span>
                      </div>
                    );
                  })}
                </div>
                <div className="legend"><span>{byDial.reduce((a, x) => a + x.dials, 0)} dials logged · bars under 30 dials are early reads</span></div>
              </> : <>
              <p className="hint chartnote">{best ? `Best window today: ${best}` : 'Today, Eastern time. Fills in as you dial.'}</p>
              <div className="bars" role="img" aria-label="Dials and connects by hour today">
                {hours.map(x => (
                  <div className="bcol" key={x.h} title={`${hourLabel(x.h)}: ${x.dials} dials, ${x.connects} connects`}>
                    <div className="stack" style={{ height: `${(x.dials / maxH) * 100}%` }}>
                      <i className="c" style={{ height: x.dials ? `${(x.connects / x.dials) * 100}%` : 0 }} />
                    </div>
                    <span>{x.h % 2 ? hourLabel(x.h) : ''}</span>
                  </div>
                ))}
              </div>
              <div className="legend"><i className="dl" />Dials <i className="cn" />Connects</div>
              </>}
            </section>
          </div>
        </div>

        <aside className="sidecol">
          <section className="panel line">
            {!current ? (
              <div className="pad16">
                <div className="eyebrow">On the line</div>
                <h2 className="serif">List finished</h2>
                <p className="hint">Everyone on this pass has been dialed. Re-sort to bring back everyone you can call.</p>
                <button className="btn primary" onClick={d.reSort}>Re-sort Today</button>
              </div>
            ) : (<>
              <div className="lhead">
                <div className="eyebrow">{call?.id === current.id ? 'On the line' : 'Selected contact'}{position >= 0 ? ` · ${position + 1} of ${line.length}` : ''}</div>
                {why && <span className={`pill ${chipClass(why) || 'Retry'}`}>{baseWhy(why)}</span>}
              </div>
              <div className={desk.identity}>
                <span aria-hidden="true">{current.first?.[0]}{current.last?.[0]}</span>
                <div>
              <h2 key={current.id} className="serif name dispatch-contact">{current.first} {current.last}</h2>
              <div className="sub">{current.company}{current.job ? ` — ${current.job}` : ''}</div>
              <div className="sub muted">{current.city}, {current.state} · {ZONE_NAME[current.zone] ?? current.zone} · {localTime(current.zone, d.now)} local</div>
                </div>
              </div>
              <QueueHint key={`qh-${current.id}`} reason={baseWhy(why) || 'Selected contact'} done={!!currentRow?.done}
                last={current.lastDialed ? mdTime(current.lastDialed,TZ):''} attempt={current.dials}
                callback={tagKind(current.tag)==='callback' && current.callAt!=null
                  ? (current.callAt<=d.now?'Callback due · ':'Callback · ')+mdTime(current.callAt,TZ):''}/>
              {currentRow?.quiet && <p className="quietnote">{currentRow.quiet === 'late' ? 'After 9 PM' : 'Before 8 AM'} for them right now. Best to call when their hours open.</p>}
              {d.scorer.ready && currentRow?.category === 3 && d.scorer.reason(current) && <div className="match">Good match · {d.scorer.reason(current)}</div>}
              <SpouseLine c={current} />
              <HardcardPhotos agent={agent} c={current} onText={textOn && (current.phone || current.backup) ? () => quoFor(current) : undefined} say={d.say} />
              {current.pos && <PosOnLine key={`pos-${current.id}`} c={current} />}

              {history[0] && <div className={desk.recent}>
                <div><span>Latest note</span><button className="linkish" type="button" onClick={()=>document.getElementById('today-history')?.focus()}>History <span aria-hidden="true">↓</span></button></div>
                <p><NoteText text={history[0]} /></p>
              </div>}
              <div className={desk.reach}>
              {call?.id === current.id ? (
                <button className="callbtn live" title="Hung up? Click to end the call here, then pick how it went" onClick={() => endCall(current.id)}>
                  <span className="cb-ico"><LiveWave level={tw.live && !tw.live.cell ? tw.level : null} /></span>
                  <span className="cb-txt"><small className="cb-lbl">{tw.live?.cell ? 'On your cell' : tw.live && tw.live.state !== 'open' ? (tw.live.state === 'ringing' ? 'Ringing…' : 'Connecting…') : 'On the call'} <b>{fmtSecs(Math.round((Date.now() - call.at) / 1000))}</b></small><span className="cb-num">{call.displayedNumber ?? dialNum}{call.alternate && ' · Backup'}</span></span>
                  <span className="endcall"><Ico d={IC.phone} size={16} /> End</span>
                </button>
              ) : (
                <button className="callbtn" aria-busy={!!checking} disabled={!dialNum || !!noCall(dialNum, current)} onClick={() => startCall(current, backupMode)}>
                  <span className="cb-ico"><Ico d={IC.phone} size={22} /></span>
                  <span className="cb-txt"><small className="cb-lbl">{dialNum && noCall(dialNum, current) ? 'On Do Not Call' : checking && checking === digits10(dialNum) ? 'Checking Do Not Call…' : dialNum ? `Call ${current.first || ''} · ${(backupMode || !current.phone) && current.backup ? 'Backup' : 'Main'}`.trim() : 'No number to call'}
                    {tw.ready && dialNum ? <span className="via" title={cellPref.ready ? `Rings your cell ${cellPref.pref.cell} first, then connects` : 'Calls through Dispatch from your local number'}>{cellPref.ready ? 'Your cell' : 'Dispatch'}</span>
                      : quoOn && dialNum && <span className="via" title={localLine(me, dialNum)?.title}>{localLine(me, dialNum)?.label ?? 'Quo'}</span>}</small>
                    <span className="cb-num">{dialNum || '—'}</span></span>
                </button>
              )}
              {textOn && dialNum && <button type="button" className={desk.text} onClick={() => quoFor(current)}>
                <Ico d="M5 4h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H9l-6 3V6a2 2 0 0 1 2-2M7 9h10M7 13h6" size={19}/>{textBtn}
              </button>}
              </div>
              {optedOut(current) && <DncNote c={current} now={d.now} />}
              {dialNum && !optedOut(current) && noCall(dialNum, current) === 'is on Do Not Call' && <p className="quietnote" role="note">{optedOut(current) ? optOutNote(current)
                : 'This number was marked Do Not Call on another contact or in the library, so it can’t be called from here either.'}</p>}
              {otherNum && <div className="numline">
                <span className="othernum">
                  {/* George 2026-11-27: call the other number right after, without picking a result first */}
                  <button className="btn sm callalt" onClick={() => { const alt = !backupMode; endCall(current.id); setBackupMode(alt); startCall(current, alt); }}
                    title="Ends this call and dials the other number"><Ico d={IC.phone} size={14} /> Call {backupMode ? 'main' : 'backup'} {otherNum}</button>
                  <button className="linkish" onClick={() => setBackupMode(!backupMode)} title="Switch number without calling (B)">switch</button>
                  {/* George 2026-11-30: make the backup the main number by hand (U undoes it) */}
                  <button className="linkish" disabled={!!call} onClick={() => { d.batch('Backup made main', { changed: [promoteBackup(current, Date.now(), TZ)] }, `${current.first} ${current.last}: ${current.backup} is now the main number (U to undo).`); setBackupMode(false); }}
                    title="Swap the numbers: the backup becomes the main number">make {backupMode ? 'this' : 'backup'} main</button>
                </span>
              </div>}

              <div className={desk.result}>Call result</div>
              {isFollowUp ? <div className="keys three">
                <button className="k prime" onClick={() => setModal({ kind: 'sold', id: current.id })}>Sale<small>1</small></button>
                <button className="k" onClick={() => setModal({ kind: 'presented', id: current.id })}>Still no sale<small>2</small></button>
                <button className="k" onClick={() => act('noanswer')}>No answer<small>3</small></button>
                <span className="fuhint">Follow-ups drop off after {d.cfg.followUpTries} no-answer calls, one a day.</span>
              </div> : <div className="keys">
                {([
                  ['noanswer', '1', 'No answer'], ['voicemail', '2', 'Voicemail'], ['callback', '3', 'Callback'],
                  ['notint', '4', 'Not interested'], ['bad', '5', 'Bad number'], ['appt', '6', 'Appointment'],
                  ['hungup', '7', 'Hung up'], ['calledinto', '8', 'Called into'], ['dnc', '9', 'Do not call'],
                ] as [DialerKey, string, string][]).map(([k, n, label]) => (
                  <button key={k} className={`k ${k === 'appt' ? 'prime' : ''} ${pending === k ? 'armed' : ''}`} onClick={() => act(k)}>
                    {label}<small>{n}</small>
                  </button>
                ))}
              </div>}

              {pending && (
                <div className="fieldset">
                  <label>{pending === 'appt' ? 'Appointment' : 'Callback'} time{current?.zone && contactTz(current) !== TZ && <span className="opt"> in their time ({current.zone}) · add &ldquo;et&rdquo; for yours</span>}</label>
                  <div className="row2">
                    <input ref={whenRef} placeholder="e.g. fri 10am" value={when} onChange={e => setWhen(e.target.value)}
                           onKeyDown={e => { if (e.key === 'Enter') act(pending); if (e.key === 'Escape') setPending(null); }} />
                    <button className="btn primary" onClick={() => act(pending)}>Save</button>
                  </div>
                  <div className="sugg">
                    {preview && <span className="hint">{preview}</span>}
                    {farOut && <span className="warnline">More than 2 days out. Try to book it within 2 days.</span>}
                    {['tomorrow 10am', 'tomorrow 6pm', 'fri 2pm', 'mon 9am'].map(x => <button key={x} onClick={() => setWhen(x)}>{x}</button>)}
                  </div>
                  {pending === 'appt' && <>
                    <label>Email for the calendar invite <span className="opt">optional</span></label>
                    <input inputMode="email" autoComplete="off" placeholder="name@example.com" value={email} onChange={e => setEmail(e.target.value)}
                           onKeyDown={e => { if (e.key === 'Enter') act('appt'); if (e.key === 'Escape') setPending(null); }} />
                  </>}
                </div>
              )}
              <div className="fieldset">
                <label>Note</label>
                <input ref={noteRef} placeholder="Add a note about this call…" value={noteText} onChange={e => setNoteText(e.target.value)}
                       onKeyDown={e => {
                         if (e.key === 'Escape') (e.target as HTMLInputElement).blur();
                         if (e.key === 'Enter' && noteText.trim() && !pending) { d.note(current.id, noteText); setNoteText(''); }
                       }} />
                <div className="mini">
                  <span className="hint">Enter to save now or choose a result.</span>
                  <span className="minibtns">
                    <button className="linkish" onClick={() => { d.skip(current.id); setPicked(null); }}>Skip</button>
                    <button className="linkish" onClick={e => { const r = e.currentTarget.getBoundingClientRect(); setRowMenu({ id: current.id, x: r.left, y: r.bottom + 4 }); }}>More</button>
                    <button className="linkish" disabled={!d.canUndo} onClick={d.undo}>Undo</button>
                  </span>
                </div>
              </div>

              <div className="quals" role="group" aria-label="Quick qualifiers">
                {QUALIFIERS.map(q => {
                  const on = current.quals?.includes(q) ?? false;
                  return <button key={q} className={on ? 'on' : ''} aria-pressed={on} onClick={() => d.qual(current.id, q)}>{q}</button>;
                })}
              </div>
              {(shown || lastCall || known.length > 0) && (
                <details className={queueStyle.brief} open>
                  <summary>Call brief and history</summary>
                <div className={`brief b-${brief?.kind ?? 'known'}`} aria-label="Call brief">
                  <div className="bhead"><span className="eyebrow">Call brief</span>
                    <small>{ai.b ? 'written by Claude' : ai.busy ? 'Claude is writing…' : brief ? 'from notes and history' : ''}</small></div>
                  {shown && <>
                    <p><b>Who.</b> {shown.who}</p>
                    <p><b>Where it stands.</b> {shown.stands}</p>
                    <p className="open"><b>Open with.</b> {shown.openWith}</p>
                    {shown.watch.length > 0 && <ul>{shown.watch.map(w => <li key={w}>{w}</li>)}</ul>}
                  </>}
                  {lastCall && <p className="blast"><b>Last call · {lastCall.day}.</b> {lastCall.text}</p>}
                  {known.length > 0 && <div className="bknown">
                    <div className="bkhead"><span className="eyebrow">What we know</span>
                      {/* facts about someone else (a presentation matched to the wrong contact): take a day's facts off at once (George, 2026-12-03) */}
                      {[...new Set(known.flatMap(g => g.items.map(f => md(f.at, TZ))))].map(day => <button key={day} className="bkday" title={`Not about ${current.first}? Remove everything learned on ${day}`}
                        onClick={() => { for (const g of known) for (const f of g.items) if (md(f.at, TZ) === day) d.dropFact(current.id, g.topic, f.fact); d.say(`Removed what was learned on ${day} from ${current.first} ${current.last}.`); }}>From {day} ✕</button>)}</div>
                    <dl>{known.map(g => <Fragment key={g.topic}><dt>{g.topic}</dt><dd>{g.items.map((f, i) => <span key={i} className="bkfact">{i > 0 ? ' · ' : ''}{f.fact}<button className="bkx" aria-label={`Remove: ${f.fact}`} title="Not right or not about them: remove" onClick={() => d.dropFact(current.id, g.topic, f.fact)}>✕</button></span>)}{g.topic === 'That day' ? <small> ({md(g.items[0].at, TZ)})</small> : null}</dd></Fragment>)}</dl>
                  </div>}
                </div>
                </details>
              )}
              <div className="hist" id="today-history" tabIndex={-1}>
                <div className="eyebrow">History</div>
                {history.length ? history.slice(0, 6).map((l, i) => {
                  const m = l.match(/^(\d{1,2}\/\d{1,2}):\s*(.*)$/);
                  return <div className="hl" key={i}><span>{m ? m[1] : ''}</span><p><NoteText text={m ? m[2] : l} /></p></div>;
                }) : <p className="hint">{byNum.old.length ? 'No calls on this number yet.' : 'No calls logged yet.'}</p>}
                {byNum.old.length > 0 && <details className="oldnum" key={current.id}>
                  <summary>Earlier notes on the old number{byNum.oldNumber ? ` ${byNum.oldNumber}` : ''} ({byNum.old.length})</summary>
                  {byNum.old.map((l, i) => { const m = l.match(/^(\d{1,2}\/\d{1,2}):\s*(.*)$/);
                    return <div className="hl" key={i}><span>{m ? m[1] : ''}</span><p><NoteText text={m ? m[2] : l} /></p></div>; })}
                </details>}
                {research.length > 0 && <p className="research">Research · {research.join(' ')}</p>}
              </div>
            </>)}
          </section>

          <section className="panel next">
            <div className="eyebrow">Up next</div>
            {(sortState || filter !== 'All') && <p className="hint">Sorting or filtering changes the dialing order. Due callbacks can move ahead.</p>}
            {upcomingRows.map(r => (
              <button className="nl" key={r.contact.id} onClick={() => setPicked(r.contact.id)}>
                <span>{r.contact.first} {r.contact.last}</span>
                <span className={`tx ${chipClass(r.why) || 'Retry'}`}>{r.why}</span>
              </button>
            ))}
            {!upcomingRows.length && <p className="hint">Nobody else is due right now.</p>}
            {!LIVE && <button className="linkish reset" onClick={d.resetDemo}>Reset demo data</button>}
          </section>
        </aside>
      </main>
      </>}

      </Suspense>
      <footer className="foot">
        {LIVE ? <span><i className={saveSt?.state === 'failed' ? 'dotbad' : 'dotok'} />{saveSt?.state === 'failed' ? `Not saved yet, trying again (${saveSt.error})` : saveSt?.state === 'saving' ? 'Saving…' : `All changes saved${saveSt ? ` · ${timeOnly(saveSt.at)}` : ''}`}</span>
          : <span><i className="dotok" />All changes saved in this browser{lastSave ? ` · last save ${timeOnly(lastSave)}` : ''}</span>}
        {d.canUndo && <button className="linkish undo" onClick={d.undo}>Undo {UNDO_LABEL[d.undoLabel ?? ''] ?? d.undoLabel}</button>}
        {page === 'today' && <span className="keyshelp">{isFollowUp ? '1 Sale · 2 Still no sale · 3 No answer' : '1–9 result · C call / end · B number · N note · / search · U undo · R re-sort · S skip'}</span>}
      </footer>
      </div></div>

      <ColumnResizer />
      {profOpen && <ProfileDialog official={me.name} profile={prof.mine} onSave={prof.save} onClose={() => setProfOpen(false)} />}
      {vmOpen && <VoicemailDialog agent={agent} name={me.name} onClose={() => setVmOpen(false)} onSaved={m => d0.say(m)} />}
      {/* stays until answered: a quick double click on Called into used to close it by landing on the dimmed background (George, 2026-11-30) */}
      {ciAsk && <Dialog title={`How did the presentation with ${ciAsk.name} go?`} onClose={() => { /* only its buttons close it */ }}>
        <div className="ciask">
          <button className="btn primary" onClick={() => { setModal({ kind: 'sold', id: ciAsk.id }); setCiAsk(null); }}>Sale</button>
          <button className="btn" onClick={() => { setModal({ kind: 'presented', id: ciAsk.id }); setCiAsk(null); }}>No sale</button>
          <button className="btn" onClick={() => { d.outcome(ciAsk.id, 'noshow'); setCiAsk(null); }}>No-show</button>
          <button className="btn" onClick={() => setCiAsk(null)}>Answer later</button>
        </div>
        <p className="hint">Sale and No sale count as a presentation. Answer later keeps them under Needs a result on Appointments.</p>
      </Dialog>}
      {modal && <ResultForm kind={modal.kind} contact={d.byId.get(modal.id) ?? whoContact(modal)} now={d.now} initial={modal.initial} prior={modal.amend ? [] : d.sales.filter(x => x.contactId === modal.id && !x.spouse)} onClose={() => setModal(null)}
        onSave={(form) => {
          if (!modal.amend && modal.kind === 'sold' && 'sale' in form && form.sale) {
            submittedSale.current = { id: modal.id, count: d.sales.filter(s => s.contactId === modal.id && !s.spouse).length,
              before: monthAlp, start: monthStart, expires: Date.now() + 5000 };
          }
          if (modal.amend) d.amend(modal.amend, modal.kind === 'reschedule' ? 'scheduled' : modal.kind, form);
          else d.outcome(modal.id, modal.kind, form);
          setModal(null);
          // then the follow-up email, filled in from what was just saved
          const fc = d.byId.get(modal.id) ?? whoContact(modal);
          if (!modal.amend && fc && modal.kind === 'sold' && 'sale' in form && form.sale) mailFor(fc, 'sale', form.sale, form.spouse);
          else if (!modal.amend && fc && modal.kind === 'presented' && 'noSale' in form && form.noSale && !form.noSale.again) mailFor(fc, 'nosale');
        }} />}
      {rowMenu && d.byId.get(rowMenu.id) && <CtxMenu at={rowMenu} onClose={() => setRowMenu(null)}
        entries={[...(page === 'today' && d.queue.some(r => r.contact.id === rowMenu.id) ? [['Start dialing here', () => { setAnchor(rowMenu.id); setPicked(null); d.say('Dialing from here down. Each result moves to the next contact below.'); }] as [string, () => void]] : []), ...contactEntries(d, d.byId.get(rowMenu.id)!, { onToday: d.today.some(r => r.contact.id === rowMenu.id && !r.done), askRemove: ids => setRemoveIds(ids), mail: (c, k) => mailFor(c, k) })
          .map(([l, run, tone]) => [l, () => { run(); if (picked === rowMenu.id && /Replace|Pause|Rest|Take off/.test(l)) setPicked(null); }, tone] as [string, () => void, string?])]} />}
      {removeIds && <RemoveDialog d={d} ids={removeIds} agentName={me.name} onClose={() => { if (removeIds.includes(picked ?? '')) setPicked(null); setRemoveIds(null); }} />}
      {todaySet && <TodaySettings d={d} onClose={() => setTodaySet(false)} />}
      {buildList && <DialListBuilder d={d} lost={listCtx.lost} goodNow={listCtx.goodNow} start={buildList === 'new' ? undefined : buildList} onClose={() => setBuildList(null)}
        onStarted={id => { if (auto) { autoRef.current = false; setAuto(false); setCountdown(null); } setAnchor(null); setPicked(id); }} />}
      {textWin && d.byId.get(textWin) && (() => { const c = d.byId.get(textWin)!; return <PhoneWindow key={textWin} phone={c.phone || c.backup} me={me} contacts={d.contacts} events={phone.events} st={phone.st} save={phone.save} tz={TZ} now={d.now}
        textVia={textVia} send={phoneSend} call={n => { setTextWin(null); phoneCall(n); }} canCall={!!(LIVE && me.twilio && tw.ready) || !LIVE} inCall={!!tw.live} tone={tw.digits}
        openContact={id => { setTextWin(null); setPicked(id); setPage('today'); }} onClose={() => setTextWin(null)} onTemplates={() => quoFor(c)} onVia={textBoth ? pickTextVia : undefined} />; })()}
      {quo && d.byId.get(quo.id) && <QuoText key={`${quo.id}-${quo.first}`} c={d.byId.get(quo.id)!} agent={me} apptAt={quo.afterBook ? d.byId.get(quo.id)!.callAt : quo.apptAt} first={quo.first} backup={current?.id === quo.id && backupMode} via={textVia ?? 'quo'} onVia={textBoth ? pickTextVia : undefined}
        mine={myTexts.texts} onEditTexts={() => setTextsOpen(true)} onClose={() => setQuo(null)}
        onSent={(body, _k, pic) => { d.noteFacts(quo.id, `Texted (${textVia === 'dispatch' ? 'Dispatch' : 'Quo'}): "${[pic ? '[a picture]' : '', body.slice(0, 300)].filter(Boolean).join(' ')}"`, [], Date.now()); }} />}
      {fuMail && <FollowUpEmailDialog agent={agent} agentName={me.name} agentEmail={t.person?.agent_id === agent ? t.person?.email ?? undefined : undefined} start={fuMail} contact={d.byId.get(fuMail.contactId)}
        onClose={() => setFuMail(null)} onSent={(note) => { if (d.byId.has(fuMail.contactId)) d.noteFacts(fuMail.contactId, note, [], Date.now()); d0.say(`${note.replace(/^Emailed: /, 'Sent ')}.`); }} />}
      {cvFor && <CashValueDialog prefill={cvFor} onClose={() => setCvFor(null)} say={d.say} />}
      {formsFor && <QuestionnaireDialog agent={agent} agentName={me.name} contact={d.byId.get(formsFor.id) ?? formsFor} preset={formsPreset} onClose={() => setFormsFor(null)} say={d.say} />}
      {healthFor && <HealthPanel contact={healthFor === 'none' ? null : d.byId.get(healthFor.id) ?? healthFor} onClose={() => setHealthFor(null)}
        onForms={(c, f) => { setHealthFor(null); setFormsPreset(f); setFormsFor(c); }} onNote={(c, text) => d.note(c.id, text)} />}
      {introMail && <IntroEmailDialog agent={agent} agentName={me.name} agentEmail={t.person?.agent_id === agent ? t.person?.email ?? undefined : undefined} contact={d.byId.get(introMail.id) ?? introMail}
        onClose={() => setIntroMail(null)} onSent={(note) => { if (d.byId.has(introMail.id)) d.noteFacts(introMail.id, note, [], Date.now()); d0.say(`${note.replace(/^Emailed: /, 'Sent ')}.`); }} />}
      {meetMail && <MeetingEmailDialog agent={agent} agentName={me.name} agentEmail={t.person?.agent_id === agent ? t.person?.email ?? undefined : undefined} contact={d.byId.get(meetMail.id) ?? meetMail}
        onClose={() => setMeetMail(null)} onSent={(note) => { if (d.byId.has(meetMail.id)) d.noteFacts(meetMail.id, note, [], Date.now()); d0.say(`${note.replace(/^Emailed: /, 'Sent ')}.`); }} />}
      {bcardOpen && <BusinessCardDialog agent={agent} mms={!!me.twilioText && !!me.twilioMms} onClose={() => setBcardOpen(false)} />}
      {addOpen && <MyAddDialog agent={agent} name={me.name} onClose={() => setAddOpen(false)} onSaved={m => d0.say(m)} />}
      {cellOpen && <RingCellDialog pref={cellPref.pref} onSave={p => { cellPref.save(p); d0.say(p.on ? `Dispatch calls will ring ${p.cell}.` : 'Dispatch calls ring the computer again.'); }} onClose={() => setCellOpen(false)} />}
      {sigOpen && <SignatureDialog agent={agent} name={me.name} email={t.person?.email ?? undefined} onClose={() => setSigOpen(false)} />}
      {remOpen && <MyRemindersDialog agentId={agent} agentName={me.name} texts={myTexts.texts} teamOn={t.team.autoReminders} turnedOn={!!me.autoRemind && !!me.twilioText}
        lists={[...new Set(d.contacts.map(c => c.list))].sort()} onSave={x => { myTexts.save(x); d0.say('Your reminders are saved.'); }} onClose={() => setRemOpen(false)} />}
      {emailsOpen && <MyEmailsDialog agent={agent} agentName={me.name} agentEmail={t.person?.agent_id === agent ? t.person?.email ?? undefined : undefined} words={myEmails.words} onSave={async (w, base) => { await myEmails.save(w, base); d0.say('Your emails are saved.'); }} onClose={() => setEmailsOpen(false)} />}
      {textsOpen && <MyTextsDialog agentName={me.name} texts={myTexts.texts} onSave={t => { myTexts.save(t); d0.say('Your texts are saved.'); }} onClose={() => setTextsOpen(false)} />}
      {keysOpen && <ShortcutsDialog onClose={() => setKeysOpen(false)} />}
      {allOpen !== null && <AllSearch agents={t.team.agents.map(a => ({ id: a.id, name: a.name }))} start={allOpen} onClose={() => setAllOpen(null)}
        onOpen={(who, id) => { setAllOpen(null); if (who !== agent) t.setViewer(who as ViewerId); setPendingPick({ agent: who, id }); }} />}
      {moveIds && <MoveContacts t={t} lib={lib} now={d.now} say={d.say} presetFrom={agent} presetPicked={moveIds} onClose={() => setMoveIds(null)} />}
      {tzOpen && <Dialog title="My time zone" onClose={() => setTzOpen(false)}>
        <div className="newev">
          <p className="hint">Every time on your screens shows in this zone, and your day starts at your midnight. Contacts are still only called inside their own hours.</p>
          <div className="tzpick">{TZ_CHOICES.map(z => <button key={z.tz} className={`chip ${z.tz === TZ ? 'on' : ''}`} onClick={() => { setTzOpen(false); if (z.tz !== TZ) pickTz(z.tz); }}>
            {z.name} <small>{new Intl.DateTimeFormat('en-US', { timeZone: z.tz, hour: 'numeric', minute: '2-digit' }).format(d.now)}</small></button>)}</div>
        </div>
      </Dialog>}
      {(tw.live || tw.incoming) && (() => {
        // the call bar for calls inside Dispatch: who, how long, mute, keypad, hang up; or answer an incoming call
        const ph = tw.live?.phone ?? tw.incoming?.phone ?? '';
        const c = (call && d.byId.get(call.id)) || matchContact(d.contacts, ph);
        const p = ph.replace(/\D/g, '').slice(-10);
        const num = p.length === 10 ? `(${p.slice(0, 3)}) ${p.slice(3, 6)}-${p.slice(6)}` : ph;
        if (tw.incoming) return <div className="ringcard" role="alert">
          <div className="ringhead"><span className="ringdot" />Incoming call · {num}</div>
          {c ? <><div className="ringname">{c.first} {c.last}</div><div className="ringsub">{[c.company, c.job].filter(Boolean).join(' — ')}{c.tag ? ` · ${c.tag}` : ''}</div></> : <div className="ringsub">Not in your contacts</div>}
          <div className="ringbar">
            <button className="btn primary sm" onClick={() => { autoRef.current = false; setAuto(false); setCountdown(null); void tw.answer(); if (c) { setPicked(c.id); setPage('today'); setCall({ id: c.id, at: Date.now() }); } }}>{tw.live ? 'End call & answer' : 'Answer'}</button>
            <button className="btn sm" onClick={tw.decline}>Send to voicemail</button>
            <button className="linkish ringmute" onClick={flipRing} title="Turn the ring sound on or off on this computer">{ringSound ? 'Ring sound off' : 'Ring sound on'}</button>
          </div>
        </div>;
        const lv = tw.live!;
        const state = lv.machine ? 'Voicemail picked up' : lv.state === 'connecting' ? 'Connecting…' : lv.state === 'ringing' ? 'Ringing…' : call ? fmtSecs(Math.round((Date.now() - call.at) / 1000)) : 'On the call';
        const controls = <>
          <button className={`btn sm ${lv.muted ? 'primary' : ''}`} onClick={tw.mute}>{lv.muted ? 'Unmute' : 'Mute'}</button>
          <button className="btn sm" onClick={() => setKeypad(k => !k)}>Keypad</button>
          <button className="btn sm danger" onClick={() => { if (call) endCall(call.id); else tw.hangup(); }}>Hang up</button>
        </>;
        const keys = keypad && <span className="cbkeys">{['1','2','3','4','5','6','7','8','9','*','0','#'].map(k => <button key={k} onClick={() => tw.digits(k)}>{k}</button>)}</span>;
        if (!cardOpen || !c) return <div className="callbar" role="status">
          <span className="ringdot" />
          <span className="cbwho"><b>{c ? `${c.first} ${c.last}` : num}</b><small>{state}</small></span>
          {keys}
          {controls}
          {c && <button className="btn sm cbmore" aria-label="Show more about this call" title="Show more" onClick={() => setCardOpen(true)}><Ico d="M6 15l6-6 6 6" /></button>}
        </div>;
        // the bigger card: who they are, the last note, a note box, results and who is next
        const known = factsByTopic(c.profile, d.now).flatMap(g => g.items.map(f => f.fact)).slice(0, 3).join('. ');
        const last = (notesNewestFirst(c.notes).filter(isHistoryNote)[0] ?? '').replace(/^(\d{1,2}\/\d{1,2}):\s*/, '$1: ');
        const nextC = line.find(r => r.contact.id !== c.id)?.contact;
        const openToday = (key?: 'callback' | 'appt') => { setPicked(c.id); setPage('today'); if (key) setTimeout(() => setPending(key), 0); };
        const result = (key: DialerKey) => {
          if (key === 'callback' || key === 'appt') { openToday(key); return; }   // these need a time: Today has the box for it
          d.press(c.id, key, { when: '', email: '', note: noteText, backupMode: current?.id === c.id ? backupMode : false });
          endCall(c.id); setNoteText('');
          if (current?.id === c.id) { setPicked(null); if (auto) setCountdown(3); }
        };
        return <div className="callcard" role="status">
          <div className="cchead">
            <span className="ringdot" />
            <span className="cbwho"><b>{c.first} {c.last}</b><small>{state}</small></span>
            <button className="btn sm cbmore" aria-label="Shrink to the small call bar" title="Shrink" onClick={() => setCardOpen(false)}><Ico d="M6 9l6 6 6-6" /></button>
          </div>
          <div className="ccsub"><span className="ccco">{c.company || ' '}</span><span>{[[c.city, c.state].filter(Boolean).join(', '), c.zone ? `${localTime(c.zone, d.now)} their time` : ''].filter(Boolean).join(' · ')}</span></div>
          {(() => { const cx = callContext(c, d.log, d.now, TZ, d.noSales);
            return <div className={`cccx ${cx.tone}`}>{cx.head && <b>{cx.head}</b>}<span>{cx.facts.join(' · ')}</span></div>; })()}
          {(last || known) && <div className="ccknow">{last && <div><NoteText text={last.length > 180 ? `${last.slice(0, 180)}…` : last} /></div>}{known && <div className="muted">{known}</div>}</div>}
          <input className="ccnote" aria-label="Note for this call" placeholder="Type a note, it saves with the result" value={noteText} onChange={e => setNoteText(e.target.value)} />
          <div className="ccres">
            <button className="btn sm" onClick={() => result('noanswer')}>No answer</button>
            <button className="btn sm" onClick={() => result('voicemail')}>Voicemail</button>
            <button className="btn sm" onClick={() => result('callback')}>Callback</button>
            <button className="btn sm primary" onClick={() => result('appt')}>Appointment</button>
            <button className="btn sm" onClick={() => result('notint')}>Not interested</button>
            <button className="btn sm" onClick={() => openToday()}>More</button>
          </div>
          {keys}
          <div className="ccctl">{controls}</div>
          <div className="ccnext">{nextC ? <>Next up: <b>{nextC.first} {nextC.last}</b> · </> : null}{d.stats?.dials ?? 0} dials today</div>
        </div>;
      })()}
      {incoming.ring && !(incoming.ring.dispatch && LIVE && me.twilio) && (() => {   // Dispatch-number calls ring on the Dispatch card with Answer instead
        // who is calling the agent's Quo number (George, 2026-11-27)
        const c = matchContact(d.contacts, incoming.ring.phone);
        const p = incoming.ring.phone.replace(/\D/g, '').slice(-10);
        const num = p.length === 10 ? `(${p.slice(0, 3)}) ${p.slice(3, 6)}-${p.slice(6)}` : incoming.ring.phone;
        const last = c ? notesNewestFirst(c.notes)[0] : '';
        return <div className="ringcard" role="alert">
          <div className="ringhead"><span className="ringdot" />Incoming call · {num}</div>
          {c ? <>
            <div className="ringname">{c.first} {c.last}</div>
            <div className="ringsub">{[c.company, c.job].filter(Boolean).join(' — ')}{c.list ? ` · ${c.list}` : ''}{c.tag ? ` · ${c.tag}` : ''}</div>
            {last && <div className="ringnote">{last.length > 140 ? last.slice(0, 140) + '…' : last}</div>}
          </> : <div className="ringsub">Not in your contacts</div>}
          <div className="ringbar">
            {c && <button className="btn primary sm" onClick={() => { setPicked(c.id); setPage('today'); incoming.close(); }}>Open contact</button>}
            <button className="btn sm" onClick={incoming.close}>Close</button>
          </div>
        </div>;
      })()}
      {ringPickOpen && <RingPicker on={ringSound} tone={ringTone} setOn={v => { if (v !== ringSound) flipRing(); }} setTone={setRingTone} onClose={() => setRingPickOpen(false)} />}
      {supOpen && <SupportDialog s={support} where={page} onClose={() => setSupOpen(false)} />}
      <Reminders contacts={d.contacts} on={agent === me.id} apptAlerts={myCal.look.apptAlerts} events={myOcc} timeOf={timeOnly} onAppt={(id, at) => { setOpenAppt({ id, at }); setPage('appts'); }} onDial={id => { setAnchor(null); setPicked(id); setPage('today'); }} onCall={id => { setAnchor(null); callFromPage(id); }} onText={textContact} />
      <FeedToasts toasts={[...social.notes, ...feed.toasts]} me={agent} nameOf={nameOf} dismiss={id => { feed.dismiss(id); social.dismiss(id); }} onLeads={() => setPage('contacts')} />
      {headsetOpen && <HeadsetDialog onClose={() => setHeadsetOpen(false)} onSaved={() => d.say('Headset saved. Calls use it now.')} />}
      {licOpen && <LicensesDialog states={me.states} onClose={() => setLicOpen(false)} onSave={st => { t.setAgent(agent, { states: st }); d.say(`Licensed states saved: ${st.length}.`); }} />}
      {healthOpen && (
        <div className="drill-bg" {...healthBg} onKeyDown={e => { if (e.key === 'Escape') setHealthOpen(false); }}>
          <aside className="drill" role="dialog" aria-label="Health check">
            <header><div><div className="eyebrow">Runs every morning</div><h2>Health check</h2>
              <p className="hint">{findings.length ? 'Things in your contacts worth a look. Nothing here changes on its own.' : 'All clear today.'}</p></div>
              <button className="iconbtn" aria-label="Close" onClick={() => setHealthOpen(false)}>✕</button></header>
            <div className="dlist pad16"><HealthList findings={findings} name={id => { const c = d.byId.get(id); return c ? `${c.first} ${c.last}` : id; }}
              onOpen={id => { setHealthOpen(false); setPicked(id); setPage('today'); }}
              onAppt={id => { setHealthOpen(false); setOpenAppt({ id, at: d.byId.get(id)?.callAt ?? null }); setPage('appts'); }} /></div>
          </aside>
        </div>
      )}
      {milestone && d.sales.filter(s => s.contactId === milestone.contact && !s.spouse).length >= milestone.count &&
        <div className="dispatch-win" role="status"><span aria-hidden="true">✦</span>{milestone.title}</div>}
      {unchecked && <div className="toast warn unplaced" role="alert">
        <span><b>Call not placed.</b> {unchecked.why || <>Dispatch couldn’t check {fmtPhone(unchecked.num)} against Do Not Call, so nothing was dialed. If this keeps happening, check your internet connection.</>}</span>
        <button className="dispatch-undo" disabled={!!checking || !!call} onClick={unchecked.again}>Try again</button>
        <button className="dispatch-dismiss" aria-label="Dismiss" onClick={() => setUnchecked(null)}>×</button>
      </div>}
      {d.toast && !unchecked && <SwipeAway key={d.toast.text} base="translateX(-50%)" onGone={d.clearToast} role={d.toast.kind==='warn'?'alert':'status'} className={`toast ${d.toast.kind}`}>
        <span>{d.toast.text}</span>
        {page==='appts' && d.canUndo && d.toast.kind!=='warn' && CAL_UNDO[d.undoLabel ?? ''] && /appointment|callback/i.test(d.toast.text) &&
          <button className="dispatch-undo" onClick={()=>{d.clearToast();d.undo();}}>Undo {CAL_UNDO[d.undoLabel ?? '']}</button>}
        <button className="dispatch-dismiss" aria-label="Dismiss notification" onClick={d.clearToast}>×</button>
      </SwipeAway>}
      {textIn && <SwipeAway onGone={() => setTextIn(null)} className="textin" role="status"><div><b>Text from {textIn.name}</b><span>{textIn.text}</span></div>
        <button className="btn primary sm" onClick={() => { setQuo({ id: textIn.id, apptAt: null, first: 'reply' }); setTextIn(null); }}>Reply</button>
        <button className="linkish" onClick={() => setTextIn(null)} aria-label="Dismiss">✕</button></SwipeAway>}
    </div>
    </DncContext.Provider>
  );
}
