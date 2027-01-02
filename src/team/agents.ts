import { ROSTER, type RosterRow } from './roster';
import { parseState } from '../contacts/states';
// The team: who signs in, what each role can open, and the settings the admin keeps (was the Rules tab plus
// a few cells per agent). In the database these are the agents and agent_settings tables (migration 0003).
import { DEFAULT_CONFIG, type Config } from '../rules/config';

/** manager (George, 2026-12-14, Victor): sees everyone's results on the Team page, George's too; opens and works every agent's
 *  screen except George's; no contact library, Settings or costs. */
export type Role = 'admin' | 'lead' | 'agent' | 'boss' | 'manager';
/** Agent IDs are first names in lowercase (the roster in roster.ts); the database uses its own UUIDs. */
export type AgentId = string;
export type ViewerId = AgentId | 'boss';
export type Page = 'home' | 'today' | 'phone' | 'appts' | 'contacts' | 'pos' | 'needs' | 'results' | 'production' | 'coach' | 'arc' | 'team' | 'library' | 'settings' | 'status' | 'admin';
/** Pages reached from the profile menu, not the top bar. */
export const MENU_PAGES: Page[] = ['settings', 'status'];

export interface AgentSetting {
  id: AgentId;
  name: string;
  team: string;
  role: Role;
  /** Who this agent is under: they show on that person's Team page (George, 2026-11-26). */
  leadId?: AgentId | null;
  states: string[];
  /** Monthly ALP goal. */
  goal: number;
  /** Texts and call logging through Quo. On for George and Gracie (George, 2026-11-26). */
  quo: boolean;
  /** The agent's Quo number, the "from" on texts. Filled in at go-live. */
  quoNumber: string;
  /** Monday coaching note, for everybody (George, 2026-11-26). */
  coaching: boolean;
  active: boolean;
  /** Calls through Dispatch itself (Twilio), instead of the Quo app (George, 2026-11-27). Off until turned on. */
  twilio?: boolean;
  /** Texts through Dispatch's own local numbers (Twilio) instead of Quo; replies come into Dispatch (George, 2026-11-27). Off until turned on. */
  twilioText?: boolean;
  /** Picture texts (MMS) from Dispatch texting, like a business card (George, 2026-11-28). Off until turned on. */
  twilioMms?: boolean;
  /** This agent's calls go through this carrier instead of the team's (George, 2026-12-01: try Twilio on himself first). */
  carrier?: 'twilio' | 'telnyx';
  /** Incoming calls for this agent go to this phone (their cell) instead of only Dispatch (George, 2026-12-01). */
  forwardTo?: string;
  /** Dispatch texts this agent's booked contacts reminders on its own (George, 2026-12-11). Needs Dispatch texting. */
  autoRemind?: boolean;
  /** Taken off Dispatch (George, 2026-12-20): can't sign in, off every list; data kept. The email comes back on Restore. */
  removedAt?: number;
  removedEmail?: string;
  /** Daily targets on Home (George, 2026-12-20): dials and booked appointments a day. Unset = 100 and 3. */
  dialGoal?: number;
  bookGoal?: number;
  /** Presentations a day on Home's Today strip (George, 2026-12-20). Unset = 2. */
  presGoal?: number;
  /** Yearly ALP goal for Home's Year view (George, 2026-12-20). Its own number: never 12 × the monthly goal. Unset = none. */
  yearGoal?: number;
  /** Rank in the agency (George, 2026-12-20): master general agent, general agent, supervising agent, agent. */
  rank?: Rank;
  /** POS policyholders page (George, 2026-12-21): only agents given POS contacts see it. Off until turned on. */
  pos?: boolean;
  /** The agent's company code, like DVF71. */
  code?: string;
}

export type Rank = 'RGA' | 'MGA' | 'GA' | 'SA' | 'AGT';
export const RANKS: [Rank, string][] = [['RGA', 'Regional General Agent'], ['MGA', 'Master General Agent'], ['GA', 'General Agent'], ['SA', 'Supervising Agent'], ['AGT', 'Agent']];

/** Everyone under `id` in the leadership tree, at any depth (never `id` itself; safe against loops). */
export function descendants(agents: AgentSetting[], id: AgentId): AgentSetting[] {
  const out: AgentSetting[] = [], seen = new Set<AgentId>([id]);
  for (let i = -1; i < out.length; i++) {
    const boss = i < 0 ? id : out[i].id;
    for (const a of agents) if (a.leadId === boss && !seen.has(a.id)) { seen.add(a.id); out.push(a); }
  }
  return out;
}
/** Would putting `id` under `lead` make a loop (lead is id, or is under id)? */
export const makesLoop = (agents: AgentSetting[], id: AgentId, lead: AgentId) => lead === id || descendants(agents, id).some(a => a.id === lead);

/** The rules an admin can change from Settings. Everything else stays as approved in config.ts. */
export type RuleKey = 'retryDays' | 'restDays' | 'backupDials' | 'callbackTries' | 'noShowTries' | 'listSize'
  | 'freshShareByBlock' | 'pmStartHour' | 'autoPmRetry' | 'confirmMorningOf' | 'apptSoonHours';
export type RuleSettings = Pick<Config, RuleKey>;

export interface TeamSettings {
  v: 1;
  agents: AgentSetting[];
  rules: RuleSettings;
  /** When the Monday coaching note goes out, Eastern. */
  coachingHour: number;
  /** Who gets a copy of every coaching note (the admin). */
  coachingCopyTo: AgentId | null;
  /** The team's Twilio numbers, shared: each call goes out from the one local to the contact. */
  twilioNumbers?: string;
  /** Record Dispatch calls (default on), and play "This call may be recorded" to the contact first (default on). */
  twilioRecord?: boolean;
  twilioNotice?: boolean;
  /** calls one number makes a day before it rests and the next-best number takes over (spam watch; default 100) */
  twilioDailyCap?: number;
  /** transcribe recorded Dispatch calls for notes and coaching (Twilio Voice Intelligence; default on) */
  twilioTranscribe?: boolean;
  /** which carrier Dispatch calls go through: Twilio (default) or Telnyx, the backup (George, 2026-11-28) */
  carrier?: 'twilio' | 'telnyx';
  /** which carrier Dispatch texts go through (George, 2026-11-30); Telnyx needs its 10DLC approval first */
  textCarrier?: 'twilio' | 'telnyx';
  /** Which automatic appointment reminders go out (src/reminders/plan.ts DEFAULT_REMINDERS when unset). */
  autoReminders?: { confirmTomorrow: boolean; confirmToday: boolean; hour: boolean };
  /** Who was under whom, and their rank, in each production month ("2027-01"), kept so Results can show how the tree
   *  grew (George, 2026-12-21). The admin's screen records the current month as the tree changes. */
  treeHistory?: Record<string, TreeShape>;
}
/** One month's tree: each active person's leader and rank. */
export type TreeShape = Record<string, { lead: string | null; rank: Rank }>;

export const RULE_KEYS: RuleKey[] = ['retryDays', 'restDays', 'backupDials', 'callbackTries', 'noShowTries', 'listSize',
  'freshShareByBlock', 'pmStartHour', 'autoPmRetry', 'confirmMorningOf', 'apptSoonHours'];

export function defaultRules(): RuleSettings {
  const out = {} as Record<RuleKey, unknown>;
  for (const k of RULE_KEYS) out[k] = structuredClone(DEFAULT_CONFIG[k]);
  return out as RuleSettings;
}

export function defaultTeam(): TeamSettings {
  return {
    v: 1,
    agents: ROSTER.map(rosterAgent),
    rules: defaultRules(),
    coachingHour: 8,
    coachingCopyTo: 'george',
  };
}

const GOALS: Record<string, number> = { george: 20000, austin: 12000, gracie: 15000 };
/** A roster row as the team settings start out. Quo on for George and Gracie only; coaching for everybody. */
export function rosterAgent(r: RosterRow): AgentSetting {
  return { id: r.id, name: r.name, team: r.team, role: r.role, leadId: r.lead, goal: GOALS[r.id] ?? 10000, quo: r.id === 'george' || r.id === 'gracie',
    quoNumber: '', coaching: true, active: r.id !== 'cameron',
    states: r.states.split(',').map(x => parseState(x.trim())?.name).filter((x): x is string => !!x) };
}
/** Adds anyone on the roster who is missing from saved settings, and fills in who they are under. */
export function withRoster(t: TeamSettings): TeamSettings {
  const have = new Map(t.agents.map(a => [a.id, a]));
  const agents = ROSTER.map(r => { const base = rosterAgent(r), saved = have.get(r.id);
    return saved ? { ...base, ...saved, leadId: saved.leadId === undefined ? base.leadId : saved.leadId, role: saved.role === 'agent' && base.role === 'lead' ? 'lead' as Role : saved.role } : base; });
  return { ...t, agents: [...agents, ...t.agents.filter(a => !ROSTER.some(r => r.id === a.id))] };
}

/** The rules in force: the approved defaults with the admin's changes on top. */
export function configFor(rules: Partial<RuleSettings> | undefined): Config {
  return { ...DEFAULT_CONFIG, ...(rules ?? {}) };
}

/** What each role can open. The boss sees results and totals only, never contact details. */
export function pagesFor(role: Role): Page[] {
  // Team lives inside Results now, and Admin holds settings, status, numbers and costs (George, 2026-12-20)
  // POS sits right under Today (George, 2026-12-21)
  // 'pos' shows only for agents with POS turned on (page.tsx checks AgentSetting.pos)
  if (role === 'admin') return ['home', 'today', 'pos', 'phone', 'appts', 'contacts', 'needs', 'results', 'coach', 'arc', 'library', 'admin', 'settings', 'status'];
  // a manager starts on the Team page and opens agents with View as. With POS turned on they work their own policyholders
  // too, so they also get the pages those calls, texts and appointments land on (George, 2026-12-29: Victor)
  if (role === 'manager') return ['team', 'pos', 'today', 'phone', 'appts', 'contacts', 'arc'];
  if (role === 'lead') return ['home', 'today', 'pos', 'phone', 'appts', 'contacts', 'needs', 'results', 'coach', 'arc'];
  if (role === 'agent') return ['home', 'today', 'pos', 'phone', 'appts', 'contacts', 'needs', 'results', 'coach', 'arc'];
  return ['team'];
}
export const canSeeContacts = (role: Role) => role !== 'boss';
/** Whose numbers a viewer can see on the Team page. Agents see only their own (no Team page); a team lead sees
 *  themselves and the agents under them; the admin and the boss see everyone. */
export function visibleAgents(viewer: { id: ViewerId; role: Role }, team: TeamSettings): AgentSetting[] {
  if (viewer.role === 'agent') return team.agents.filter(a => a.id === viewer.id);
  // a leader sees their whole tree, every level down (George, 2026-12-20)
  if (viewer.role === 'lead') { const under = new Set(descendants(team.agents, viewer.id).map(a => a.id)); return team.agents.filter(a => a.active && (a.id === viewer.id || under.has(a.id))); }
  return team.agents.filter(a => a.active);
}

/** A manager's own row in the team settings, made when the admin turns on POS for them (George, 2026-12-29). They stay a
 *  manager. Without a row they have no lists and see only the Team page. */
export const managerRow = (p: { agent_id: string; name: string }): AgentSetting => ({ id: p.agent_id, name: p.name, team: 'Direct', role: 'manager',
  leadId: null, states: [], goal: 10000, quo: false, quoNumber: '', twilio: true, coaching: false, active: true, pos: true });
/** Only the Team page: a manager who has no POS of their own. */
export const managerOnlyTeam = (me: AgentSetting | undefined) => !me?.pos;

export interface Viewer { id: ViewerId; name: string; role: Role }
/** Whom a manager may open: every active agent except the admin. */
export const managerMayView = (team: TeamSettings, id: string) => team.agents.some(a => a.id === id && a.role !== 'admin');
export function viewers(team: TeamSettings): Viewer[] {
  return [...team.agents.filter(a => a.active).map(a => ({ id: a.id, name: a.name, role: a.role })), { id: 'boss' as const, name: 'Boss', role: 'boss' as const }];
}

/** Checks the admin's rule changes before they are saved. Returns what is wrong, in plain words. */
export function checkRules(r: RuleSettings): string[] {
  const bad: string[] = [];
  const whole = (n: number, lo: number, hi: number) => Number.isInteger(n) && n >= lo && n <= hi;
  if (r.retryDays.length !== 8 || !r.retryDays.every(n => whole(n, 0, 60))) bad.push('Days between tries need 8 whole numbers from 0 to 60.');
  if (!whole(r.restDays, 1, 90)) bad.push('Rest after both numbers needs a whole number of days from 1 to 90.');
  if (!whole(r.backupDials, 1, 20)) bad.push('Dials before the backup number needs a number from 1 to 20.');
  if (!whole(r.callbackTries, 1, 10)) bad.push('Callback tries needs a number from 1 to 10.');
  if (!whole(r.noShowTries, 1, 10)) bad.push('No-show tries needs a number from 1 to 10.');
  if (!whole(r.listSize, 20, 1000)) bad.push('List size needs a number from 20 to 1,000.');
  if (r.freshShareByBlock && !r.freshShareByBlock.every(n => n >= 0 && n <= 1)) bad.push('Fresh share needs percentages from 0 to 100.');
  if (!whole(r.pmStartHour, 11, 20)) bad.push('Afternoon starts needs an hour from 11 AM to 8 PM.');
  if (!(r.apptSoonHours >= 12 && r.apptSoonHours <= 24 * 14)) bad.push('Far-out warning needs 12 hours to 14 days.');
  return bad;
}

/** Plain-words list of what an admin changed against the approved defaults (shown in the Save preview). */
export function ruleChanges(r: RuleSettings, base: RuleSettings = defaultRules()): string[] {
  const d = base, out: string[] = [];
  for (const k of RULE_KEYS) {
    const a = JSON.stringify(d[k]), b = JSON.stringify(r[k]);
    if (a !== b) out.push(`${RULE_LABEL[k]}: ${show(k, d[k])} → ${show(k, r[k])}`);
  }
  return out;
}
export const RULE_LABEL: Record<RuleKey, string> = {
  retryDays: 'Days between tries (by dials so far)', restDays: 'Days a contact rests after 8 dials with nobody reached', backupDials: 'Dials before the backup number (old rule, off: the backup is dialed after the 8-dial rest)',
  callbackTries: 'Callback tries before it goes back to the list', noShowTries: 'No-show tries (old rule, off: a no-show goes back to the library after 5 tries or 14 days)', listSize: "Today's list size",
  freshShareByBlock: 'Fresh contacts by time of day', pmStartHour: 'Afternoon starts at', autoPmRetry: 'Morning no-answers come back after the afternoon starts',
  confirmMorningOf: 'Second confirm on the morning of', apptSoonHours: 'Warn when an appointment is booked further out than',
};
export function show(k: RuleKey, v: unknown): string {
  if (k === 'freshShareByBlock') return v ? (v as number[]).map(n => Math.round(n * 100) + '%').join(' / ') : 'off';
  if (k === 'pmStartHour') { const h = v as number; return `${h % 12 || 12} ${h < 12 ? 'AM' : 'PM'}`; }
  if (k === 'apptSoonHours') return `${v} hours`;
  if (typeof v === 'boolean') return v ? 'on' : 'off';
  if (Array.isArray(v)) return v.join(', ');
  return String(v);
}

/** Plain-words list of agent changes (goal, Quo, coaching...) for the Save preview. */
export function agentChanges(before: AgentSetting[], after: AgentSetting[]): string[] {
  const out: string[] = [];
  for (const a of after) {
    const b = before.find(x => x.id === a.id);
    if (!b) { out.push(a.role === 'manager' ? `${a.name}: POS policyholders page and Dispatch calling on. Still a manager` : `${a.name}: added`); continue; }
    if ((a.leadId ?? null) !== (b.leadId ?? null)) out.push(`${a.name}: now under ${after.find(x => x.id === a.leadId)?.name ?? 'nobody'}`);
    if (a.role !== b.role) out.push(`${a.name}: role ${b.role} to ${a.role}`);
    if (a.goal !== b.goal) out.push(`${a.name}: monthly goal $${b.goal.toLocaleString('en-US')} → $${a.goal.toLocaleString('en-US')}`);
    if (a.quo !== b.quo) out.push(`${a.name}: Quo ${a.quo ? 'on' : 'off'}`);
    if (a.quoNumber !== b.quoNumber) out.push(`${a.name}: Quo number ${a.quoNumber || '(none)'}`);
    if (!!a.twilio !== !!b.twilio) out.push(`${a.name}: Dispatch calling ${a.twilio ? 'on' : 'off'}`);
    if (!!a.twilioText !== !!b.twilioText) out.push(`${a.name}: Dispatch texting ${a.twilioText ? 'on' : 'off'}`);
    if (!!a.autoRemind !== !!b.autoRemind) out.push(`${a.name}: automatic reminders ${a.autoRemind ? 'on' : 'off'}`);
    if (!!a.twilioMms !== !!b.twilioMms) out.push(`${a.name}: picture texts ${a.twilioMms ? 'on' : 'off'}`);
    if ((a.forwardTo ?? '') !== (b.forwardTo ?? '')) out.push(`${a.name}: incoming calls forward to ${a.forwardTo || '(Dispatch only)'}`);
    if ((a.carrier ?? '') !== (b.carrier ?? '')) out.push(`${a.name}: calls go through ${a.carrier === 'telnyx' ? 'Telnyx' : a.carrier === 'twilio' ? 'Twilio' : 'the team carrier'}`);
    if (!!a.pos !== !!b.pos) out.push(`${a.name}: POS policyholders page ${a.pos ? 'on' : 'off'}`);
    if (a.coaching !== b.coaching) out.push(`${a.name}: Monday coaching note ${a.coaching ? 'on' : 'off'}`);
    if (a.states.join() !== b.states.join()) out.push(`${a.name}: states ${a.states.join(', ') || '(none)'}`);
    if (a.active !== b.active) out.push(`${a.name}: ${a.active ? 'active' : 'paused'}`);
  }
  return out;
}

/** An agent can have several Quo numbers (e.g. one per state), typed comma-separated. The first is the one texts go from. */
export const quoNumbers = (v: string | undefined): string[] => (v ?? '').split(/[,;\n]+/).map(x => x.trim()).filter(Boolean);
