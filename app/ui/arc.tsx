'use client';
import { AilReference } from './ailReference';
// Ask ARC (George, 2026-12-12): the team's underwriting bot inside Dispatch. Answers come from ARC's sources (the
// ARCbot notebook: underwriting guides, trial list, policy and agent guidelines, bonus and commission reports) with the
// source named under each answer; sales and rebuttal questions also use the team's coaching cards.
// George updates the sources from the notebook: Dispatch opened with ?arcImport=1 from the notebook page receives them.
import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { LIVE, db } from '../../src/live/supabase';
import type { Contact } from '../../src/rules/types';
import { smartSearch, contactFields } from '../../src/search/smart';
import { contactForClaude } from '../../src/brief/text';
import type { ArcAsk } from '../../src/arc/asks';
import { answerCard, cardOutcome, rebuttalCard, type Outcome } from '../../src/arc/kb';
import type { ArcVideo } from '../../src/arc/videos';
import { TZ } from './shared';
import { ObjectionsPick } from './objections';
import { textPicture } from './quo';
import { type ArcConflict } from '../../src/arc/extras';
import { CashValueCalc } from './cashValue';
import { askCalls, type AskResult } from '../../src/live/coachClient';
import { contactsInQuestion, distinctPeople } from '../../src/coach/ask';
import { followsUp, looksLikeClientFact, routeQuestion } from '../../src/arc/clientAsk';
import { demoAnswer } from './transcriptSearch';

/** The bot's name in the app (George picks it; one place to change). */
export const BOT = 'Spotter';

type Src = { n: number; title: string; text: string; kind?: string };
type Msg = { from: 'me' | 'arc' | 'note'; text: string; /** an answer from the client's own presentations and calls (George, 2026-12-23) */ facts?: AskResult; /** photos the agent posted (George, 2026-12-17) */ pics?: string[]; /** what Spotter read in them */ seen?: string; sources?: Src[]; asked?: boolean; q?: string; rated?: boolean; next?: string[]; /** the answer being written right now */ sid?: string };
const STARTERS = [
  'Is an application trialed if they take insulin?',
  'Which questionnaire do I need for high blood pressure?',
  '5’9 245 lb man, age 52: approve, trial or decline?',
  'Best rebuttal for “I need to think about it”?',
  'How do chargebacks hit my ledger?',
  'What does the Cancer Detection Rider pay?',
];
/** Starters once a client is picked: what they said on their presentation (George, 2026-12-23) */
const CLIENT_STARTERS = (n: string) => [`What coverage amount did ${n} pick?`, `What's ${n}'s monthly premium and draft date?`, `Who is ${n}'s doctor?`, `What medications is ${n} taking?`, `Who are ${n}'s beneficiaries?`];
type Pick = { id: string; agentId: string; name: string };

const NOTEBOOK = 'https://notebook.google.com';

async function token() { const { data } = await db().auth.getSession(); return data.session?.access_token ?? ''; }
export async function call<T>(method: 'GET' | 'POST', path: string, body?: unknown): Promise<T & { error?: string }> {
  const t = await token();
  if (!t) return { error: 'Your sign-in ran out. Sign out and back in, then try again.' } as T & { error?: string };
  try {
    const r = await fetch(path, { method, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${t}` }, ...(body ? { body: JSON.stringify(body) } : {}) });
    const j = await r.json().catch(() => ({}));
    return r.ok ? j : { ...j, error: j.error ?? `${BOT} could not be reached (${r.status})` };
  } catch (e) { return { error: (e as Error).message } as T & { error?: string }; }
}

type AskReply = { answer?: string; sources?: Src[]; asked?: string; next?: string[]; seen?: string; error?: string };
/** Asks Spotter and shows the answer as it is written (George, 2026-12-19: faster Spotter). onText gets the text so far. */
async function askStream(body: unknown, onText: (t: string) => void): Promise<AskReply> {
  const t = await token();
  if (!t) return { error: 'Your sign-in ran out. Sign out and back in, then try again.' };
  try {
    const r = await fetch('/api/arc/ask', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${t}` }, body: JSON.stringify({ ...(body as object), stream: true }) });
    if (!r.ok || !r.body || !/ndjson/.test(r.headers.get('content-type') ?? '')) { const j = await r.json().catch(() => ({})) as AskReply; return r.ok ? j : { ...j, error: j.error ?? `${BOT} could not be reached (${r.status})` }; }
    const rd = r.body.getReader(), dec = new TextDecoder();
    let buf = '', text = '', last = 0, fin: AskReply | null = null;
    for (;;) {
      const { value, done } = await rd.read();
      if (value) buf += dec.decode(value, { stream: true });
      let i: number;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i); buf = buf.slice(i + 1);
        if (!line.trim()) continue;
        const o = JSON.parse(line) as AskReply & { d?: string; done?: boolean };
        if (o.d) { text += o.d; if (Date.now() - last > 80) { last = Date.now(); onText(shownSoFar(text)); } }
        if (o.done) fin = o;
      }
      if (done) break;
    }
    return fin ?? { error: 'No answer came back. Try again.' };
  } catch (e) { return { error: (e as Error).message }; }
}
/** The answer while it is still being written: without the follow-up questions line and the "not in the guides" flag. */
export const shownSoFar = (t: string) => t.replace(/\n?\s*\**NEXT\**:[\s\S]*$/i, '').replace(/^\s*NOT_IN_GUIDES\s*$/gm, '').replace(/\n?\s*N(O(T(_(I(N(_(G(U(I(D(E(S?)?)?)?)?)?)?)?)?)?)?)?)?\s*$/, '').replace(/\n\s*\**N(E(XT?)?)?$/i, '').trim();

const DEMO_REBUTTAL = `KEY: The key is to **agree with them without agreeing that the conversation is unnecessary**. You don't want them feeling they have to defend their decision.
APPROACH: The natural, low-pressure rebuttal (Dispatch / our team)
SAY: "Absolutely, and I wouldn't expect you to be. Most of the people I speak with weren't actively looking either. My job is simply to show you what's available to you, so you can make an educated decision on whether it makes sense for your family. Fair enough?" [1]
WHY: It agrees first, lowers the pressure, and ends on "Fair enough?" so they say yes before you go on.
APPROACH: The investigative approach (Dispatch / our team)
SAY: "I can appreciate that. Just out of curiosity, when you say you're not looking right now, is that because you're comfortable with what you have in place, or is it just something you haven't given much thought to lately?" [1]
WHY: It gets them talking, so you find the real objection instead of rebutting a guessed one.
APPROACH: The eligibility approach (Starter set)
SAY: "I completely understand. The interesting thing about life insurance is that when people finally decide they need it, they're not always in a position to qualify. That's why it makes sense to understand your options while you're still eligible."
MEMORIZE: "I completely understand. Now, when you say you're not looking right now, is that because you've already taken care of everything for your family, or is it simply not something that's been at the front of your mind?"
TIP: Then stop talking.`;

const LEVELS: Outcome[] = ['Standard', 'Trial', 'Decline'];
/** The answer card (George, 2026-12-14 redesign): outcome meter, verdict, the answer line, limits, the questions that
 *  decide it (tap what the client says and the meter moves), the rules by outcome, then **bold**, bullets and [n] cites. */
function Answer({ text, sources, onCite, foot }: { text: string; sources?: Src[]; onCite: (s: Src) => void; foot?: React.ReactNode }) {
  const card = useMemo(() => answerCard(text), [text]);
  const reb = useMemo(() => rebuttalCard(text), [text]);
  const [picks, setPicks] = useState<Record<number, number>>({});
  const cite = (s: string, k: string) => s.split(/(\[\d+(?:\s*,\s*\d+)*\]|\*\*[^*]+\*\*)/g).map((p, i) => {
    const m = p.match(/^\[(\d+(?:\s*,\s*\d+)*)\]$/);
    if (m) return <Fragment key={k + i}>{m[1].split(',').map(x => parseInt(x, 10)).map(n => { const src = sources?.find(z => z.n === n);
      return src ? <sup key={n}><a href="#" className="arccite" title={src.title} onClick={e => { e.preventDefault(); onCite(src); }}>{n}</a></sup> : null; })}</Fragment>;
    if (/^\*\*[^*]+\*\*$/.test(p)) return <b key={k + i}>{p.slice(2, -2)}</b>;
    return <Fragment key={k + i}>{p}</Fragment>;
  });
  const block = (txt: string, pre: string) => {
    const lines = txt.split('\n');
    const out: React.ReactNode[] = [];
    let list: string[] = [];
    const flush = (k: number) => { if (list.length) out.push(<ul key={`${pre}u${k}`}>{list.map((l, i) => <li key={i}>{cite(l, `${pre}l${k}-${i}-`)}</li>)}</ul>); list = []; };
    lines.forEach((l, i) => {
      const b = l.match(/^\s*(?:[-*•]|\d+\.)\s+(.*)$/);
      if (b) { list.push(b[1]); return; }
      flush(i);
      const h = l.match(/^#+\s*(.*)$/);
      if (l.trim()) out.push(<p key={pre + i} className={/^ask the client:?\s*$/i.test(l.trim()) ? 'arcaskc' : undefined}>{h ? <b>{h[1]}</b> : cite(l, `${pre}p${i}-`)}</p>);
    });
    flush(lines.length);
    return out;
  };
  if (reb) return <article className="arcans arcreb">
    {reb.key && <p className="rbkey">{cite(reb.key, 'k')}</p>}
    {reb.approaches.map((a, i) => <section key={i} className="rbitem">
      <h4><span>{i + 1}. {a.name || 'Say this'}</span>{a.from && <small className={/spotter|not approved/i.test(a.from) || /spotter/i.test(a.name) ? 'rbai' : 'rbours'}>{a.from}</small>}</h4>
      <p className="rbsay">{cite(a.say, `s${i}-`)}</p>
      {a.why && <p className="rbwhy">{cite(a.why, `w${i}-`)}</p>}
    </section>)}
    {reb.memorize && <section className="rbmem"><h3>The one to memorize</h3><p className="rbsay strong">{cite(reb.memorize, 'm')}</p>{reb.tip && <p>{cite(reb.tip, 't')}</p>}</section>}
    {!reb.memorize && reb.tip && <p className="rbwhy">{cite(reb.tip, 't')}</p>}
    {reb.rest && block(reb.rest, 'r')}
    {foot && <div className="arcfoot">{foot}</div>}
  </article>;
  const uw = !!card.verdict;
  const { at, settled } = cardOutcome(card, picks);
  const seg = at === 'Rated' ? 'Trial' : at;
  const cls = (o: Outcome | null) => (o === 'Standard' ? 'o-ok' : o === 'Decline' ? 'o-no' : o ? 'o-tr' : 'o-na');
  const picked = Object.keys(picks).length > 0;
  const cols = ([['standard', 'Standard if', 'o-ok'], ['trial', 'Trial if', 'o-tr'], ['decline', 'Decline if', 'o-no']] as const).filter(([k]) => card.rules[k].length);
  return <article className={`arcans${uw ? ' arccard' : ''}`}>
    {uw && <div className="arcmeter" aria-label={`Outcome: ${at ?? 'depends'}`}>{LEVELS.map(n => <div key={n} className={seg === n ? `on ${cls(n)}` : ''}>
      <span>{n === 'Trial' && at === 'Rated' ? 'Rated' : n}</span><span>{seg === n ? (settled ? '✓' : 'likely') : ''}</span></div>)}</div>}
    <div className="arcbody">
      {uw && <h3 className={`arcv ${cls(at)}`}>{at && settled ? <span>{at}</span> : at ? <>Depends: likely <span>{at}</span></> : 'Depends on a few answers'}</h3>}
      {uw && picked && <p className="arcpicked">From what the client said{settled ? '' : ' so far'}.</p>}
      {card.lead && <p className="arclead">{cite(card.lead, 'ld')}</p>}
      {card.limits.length > 0 && <div className="arclims">{card.limits.map((l, i) => <span key={i} className="arclim">{cite(l, `lm${i}-`)}</span>)}</div>}
      {card.body && block(card.body, 'm')}
    </div>
    {card.decide.length > 0 && <section className="arcsec">
      <div className="arcsech"><span>Decide it now: tap what the client says</span>{picked && <button className="linkish" onClick={() => setPicks({})}>Reset</button>}</div>
      {card.decide.map((d, i) => <div key={i} className="arcdq"><b>{d.q}</b><div className="arcopts">{d.opts.map((o, j) =>
        <button key={j} className="arcopt" aria-pressed={picks[i] === j} title={o.v ? `This answer: ${o.v}` : 'Still unclear'} onClick={() => setPicks(p => { const n = { ...p }; if (n[i] === j) delete n[i]; else n[i] = j; return n; })}><i className={`arcdot ${cls(o.v ?? null)}`} />{o.t}</button>)}</div></div>)}
      {/* the result right under the questions, so a tap visibly answers (George, 2026-12-18: "it just sits there") */}
      {picked && <div className={`arcres ${cls(at)}`} role="status">
        <b>{settled ? at : at ? `So far: likely ${at}` : 'Still unclear'}</b>
        <span>{(() => { const why = card.decide.map((d, i) => (picks[i] === undefined ? null : d.opts[picks[i]])).filter(Boolean) as { t: string; v?: Outcome | null }[];
          const worst = why.filter(o => o.v === at);
          const left = card.decide.length - why.length;
          return `${worst.length ? `Because: ${worst.map(o => o.t).join('; ')}.` : ''}${!settled && left ? ` ${left} more question${left === 1 ? '' : 's'} to answer.` : ''}`; })()}</span>
      </div>}
    </section>}
    {cols.length > 0 && <section className="arcsec"><div className="arcsech"><span>The rules, by outcome</span></div>
      <div className="arccols">{cols.map(([k, h, c]) => <div key={k} className={`arccol ${c}${picked && at ? ((k === 'standard' && at === 'Standard') || (k === 'decline' && at === 'Decline') || (k === 'trial' && at !== 'Standard' && at !== 'Decline') ? ' on' : ' dim') : ''}`}><h4>{h}</h4><ul>{card.rules[k].map((r, i) => <li key={i}>{cite(r, `${k}${i}-`)}</li>)}</ul></div>)}</div></section>}
    {card.more && <details className="arcmore"><summary>More detail</summary>{block(card.more, 'x')}</details>}
    {foot && <div className="arcfoot">{foot}</div>}
  </article>;
}

export function ArcPage({ admin, agent, contacts, now, about, onAbout, start, onStarted, compact, onHealth, rebKey = 0, everyone = admin }: { admin: boolean; agent: string; contacts: Contact[]; now: number; about: string | null; onAbout: (id: string | null) => void;
  /** client questions can be about anyone's client on the team (the admin); agents ask about their own */ everyone?: boolean;
  start?: string | null; onStarted?: () => void; /** the call-screen drawer: no side column */ compact?: boolean; /** opens the health questions panel */ onHealth?: () => void;
  /** the Rebuttals pop-out (George, 2026-12-17): bumps to open straight on Rebuttals with the search ready */ rebKey?: number }) {
  const client = about ? contacts.find(c => c.id === about) ?? null : null;
  const [pick, setPick] = useState('');
  const hits = useMemo(() => (pick.trim() ? smartSearch(contacts, pick, contactFields, 6).hits : []), [contacts, pick]);
  const [asks, setAsks] = useState<ArcAsk[]>([]);
  const loadAsks = () => { if (LIVE) void call<{ asks?: ArcAsk[] }>('GET', '/api/arc/asks').then(r => setAsks(r.asks ?? [])); };
  useEffect(loadAsks, []); // eslint-disable-line react-hooks/exhaustive-deps
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [q, setQ] = useState('');
  const [pics, setPics] = useState<string[]>([]);   // photos waiting to go with the next question (George, 2026-12-17)
  const [picErr, setPicErr] = useState('');
  const addPics = async (files: File[]) => {
    setPicErr('');
    for (const f of files.filter(f => f.type.startsWith('image/')).slice(0, 3)) {
      try { const d = await textPicture(f); setPics(p => [...p, d].slice(-3)); } catch (e) { setPicErr((e as Error).message); }
    }
  };
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState<Src | null>(null);
  const [srcMsg, setSrcMsg] = useState<number | null>(null);
  const [meta, setMeta] = useState<{ count: number; updatedAt: number } | null>(null);
  const [tab, setTab] = useState<'ask' | 'obj' | 'cv'>('ask');
  useEffect(() => { if (rebKey) setTab('obj'); }, [rebKey]);
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { end.current?.scrollIntoView({ block: 'nearest' }); }, [msgs, busy]);
  useEffect(() => { if (LIVE) void call<{ meta: { count: number; updatedAt: number } | null }>('GET', '/api/arc/kb').then(r => setMeta(r.meta ?? null)); }, []);
  const add = (...m: Msg[]) => setMsgs(x => [...x, ...m]);
  // the client the chat is on, so "who is her doctor?" after "what's Maria's draft date?" stays on Maria
  const [lastClient, setLastClient] = useState<Pick | null>(null);
  useEffect(() => { setLastClient(null); }, [agent]);
  const history = () => { const out: { q: string; a: string }[] = []; for (let i = 0; i < msgs.length - 1; i++) if (msgs[i].from === 'me' && msgs[i + 1].from === 'arc') out.push({ q: msgs[i + 1].seen ? `${msgs[i].text}\n(The photo showed: ${msgs[i + 1].seen})` : msgs[i].text, a: msgs[i + 1].text }); return out.slice(-4); };

  /** Ask about a client from their presentations, calls and notes (the old Coaching "Ask your calls"). False = not a
   * client question after all (nobody by that name), so the guides answer instead. */
  const askFacts = async (t: string, pick: Pick | null): Promise<boolean> => {
    if (!LIVE) { const d = demoAnswer(); add({ from: 'arc', text: d.answer!.answer, facts: d, q: t }); return true; }
    setBusy(true);
    const r = await askCalls(pick ? pick.agentId : everyone ? 'all' : agent, t, pick?.id, 'spotter');
    setBusy(false);
    if (r.noContact) return false;
    if (r.error) { add({ from: 'note', text: r.error }); return true; }
    if (r.contact) setLastClient({ id: r.contact.id, agentId: r.contact.agentId, name: r.contact.name });
    if (r.choices) { add({ from: 'arc', text: 'Which client do you mean?', facts: r, q: t }); return true; }
    if (r.noSources) { add({ from: 'note', text: `${BOT} has no presentation or call transcripts with ${r.contact?.name ?? 'this client'} yet, and no notes to read.` }); return true; }
    if (r.answer) add({ from: 'arc', text: r.answer.answer, facts: r, q: t });
    else add({ from: 'note', text: 'No answer came back. Try again.' });
    return true;
  };

  const send = async (text = q, opts: { force?: 'guides' | 'facts'; pick?: Pick } = {}) => {
    const photos = pics;
    const t = text.trim() || (photos.length ? 'What does this mean for underwriting?' : ''); if (!t || busy) return;
    setQ(''); setPics([]); setPicErr(''); add({ from: 'me', text: t, ...(photos.length ? { pics: photos } : {}) });
    // a question about what a client said goes to their transcripts (src/arc/clientAsk.ts); rules go to the guides
    if (!photos.length && opts.force !== 'guides') {
      let pick: Pick | null = opts.pick ?? (client ? { id: client.id, agentId: agent, name: `${client.first} ${client.last}`.trim() } : null);
      if (!pick) {
        const named = distinctPeople(contactsInQuestion(t, contacts.map(c => ({ contact: c, agentId: agent }))));
        if (named.length > 1 && (opts.force === 'facts' || routeQuestion(t, true) === 'facts')) {
          add({ from: 'arc', text: 'Which client do you mean?', q: t, facts: { choices: named.slice(0, 8).map(p => ({ id: p.contact.id, agentId: agent, name: `${p.contact.first} ${p.contact.last}`.trim(),
            where: [p.contact.city, p.contact.state].filter(Boolean).join(', '), phone: p.contact.phone, tag: p.contact.tag })) } });
          return;
        }
        if (named.length === 1) pick = { id: named[0].contact.id, agentId: agent, name: `${named[0].contact.first} ${named[0].contact.last}`.trim() };
        else if (!named.length && lastClient && followsUp(t)) pick = lastClient;
      }
      const facts = opts.force === 'facts' || (pick ? routeQuestion(t, true) === 'facts' : everyone && looksLikeClientFact(t) && /\b[A-Z][a-z]+/.test(t.slice(1)));
      if (facts && (pick || opts.force === 'facts' || everyone) && await askFacts(t, pick)) return;
    }
    if (!LIVE && /rebut|objection|not looking|what do i say/i.test(t)) { add({ from: 'arc', q: t, text: DEMO_REBUTTAL, next: ['What do I say if they already have coverage through work?', 'How do I handle "call me back later"?', 'What if they say they\'re young and healthy?'] }); return; }
    if (!LIVE) { add({ from: 'arc', q: t, text: `VERDICT: Need more info\nLIKELY: Standard\nOzempic alone doesn't trial him; the heart pill and why he takes it decide it [1].\nLIMITS: Diabetes: $20,000 face amount max [2] | No ADB, WOP or GIO riders [2]\nDECIDE: What is the heart pill called? || Metoprolol or another blood pressure pill => Standard || Nadolol or Imdur => Trial || Doesn't know => ?\nDECIDE: What is it for? || Blood pressure => Standard || AFib or fast heartbeat => Trial || After a heart attack or stent => Trial\nDECIDE: Any heart attack, stent or angina, and when? || Never => Standard || Over 6 months ago => Trial || In the last 6 months => Decline\nSTANDARD IF:\n- Heart pill is for blood pressure only, controlled\n- Ozempic or pills under 1,500 mg a day, no insulin [2]\nTRIAL IF:\n- Pill is Nadolol or Imdur [1]\n- AFib, tachycardia, WPW or cardiomyopathy [3]\n- Heart attack, stent or stroke within 5 years [3]\nDECLINE IF:\n- Heart attack, angioplasty or angina in the last 6 months [4]\n- Diabetes with kidney disease [4]\nMORE\nIf it goes trial, upload the eApp as an automatic trial and collect no money [5].`, next: ['Which questionnaire does he need?', 'What if he takes insulin too?', 'Can I add the Cancer Detection Rider?'],
      sources: [{ n: 1, title: 'Automatic trial medications', kind: 'ARCbot underwriting library', text: 'Demo passage: Nadolol, Imdur…' }, { n: 2, title: 'Life Insurance Underwriting: Automatic Trial List', kind: 'ARCbot underwriting library', text: 'Demo passage: diabetes rules, $20,000 face max, no ADB, WOP, GIO.' },
        { n: 3, title: 'Automatic Trial List: Heart', kind: 'ARCbot underwriting library', text: 'Demo passage.' }, { n: 4, title: 'Height & Weight Auto Decline Sheet', kind: 'ARCbot underwriting library', text: 'Demo passage.' }, { n: 5, title: 'Trials & Declines', kind: "50 Mil God's Way training", text: 'Demo passage.' }] }); return; }
    setBusy(true);
    const hist = history();
    const sid = `s${Date.now()}`;   // the answer being written, found again by this id
    const r = await askStream({ q: t, history: hist, ...(photos.length ? { photos } : {}),
      ...(client ? { about: { agent, contactId: client.id, text: contactForClaude(client, now, TZ) } } : {}) }, so => {
      if (!so) return;
      setMsgs(x => (x.some(m => m.sid === sid) ? x.map(m => (m.sid === sid ? { ...m, text: so } : m)) : [...x, { from: 'arc', text: so, q: t, sid }]));
    });
    setBusy(false);
    const final: Msg = r.error || !r.answer ? { from: 'note', text: r.error ?? 'No answer came back. Try again.' } : { from: 'arc', text: r.answer, sources: r.sources, asked: !!r.asked, q: t, next: r.next, ...(r.seen ? { seen: r.seen } : {}) };
    setMsgs(x => (x.some(m => m.sid === sid) ? x.map(m => (m.sid === sid ? final : m)) : [...x, final]));
    if (r.asked) loadAsks();
  };

  const rate = (i: number, good: boolean) => {
    const m = msgs[i]; if (!m?.q) return;
    setMsgs(x => x.map((y, j) => (j === i ? { ...y, rated: good } : y)));
    if (LIVE) void call('POST', '/api/arc/feedback', { q: m.q, a: m.text, good });
  };

  // a question handed over from the Objections button
  useEffect(() => { if (start) { onStarted?.(); void send(start); } }, [start]); // eslint-disable-line react-hooks/exhaustive-deps

  const lastArc = msgs.map((m, i) => (m.from === 'arc' && m.sources?.length ? i : -1)).filter(i => i >= 0).pop() ?? -1;
  const srcAt = srcMsg !== null && msgs[srcMsg]?.sources?.length ? srcMsg : lastArc;
  const shownSrcs = srcAt >= 0 ? (msgs[srcAt].sources ?? []) : [];
  const cite = (i: number) => (s: Src) => { setOpen(s); setSrcMsg(i); };
  const tabs = ([['ask', 'Ask'], ['obj', 'Rebuttals'], ['cv', 'Cash value']] as [typeof tab, string][]);
  const clientBox = client
    ? <div className="arcclient"><b>{client.first} {client.last}</b><span className="muted">{[client.city, client.state].filter(Boolean).join(' · ')}</span>
      <span className="muted small">{BOT} reads their notes, calls and presentations.</span><button className="linkish" onClick={() => onAbout(null)}>Not about a client</button></div>
    : <span className="arcpick"><input className="input" placeholder={compact ? 'About a client? Type a name or phone (optional)' : 'Pick a client (optional)'} value={pick} onChange={e => setPick(e.target.value)} />
      {hits.length > 0 && <span className="archits">{hits.map(c => <button key={c.id} onClick={() => { onAbout(c.id); setPick(''); }}><b>{c.first} {c.last}</b> <span className="muted">{[c.city, c.state].filter(Boolean).join(', ')}</span></button>)}</span>}</span>;
  const waiting = asks.filter(a => !a.answer).length;

  return <div className={`cchat arc${compact ? ' compact' : ' arc2'}${tab === 'cv' ? ' cvwide' : ''}`}>
    {!compact && <nav className="arcrail" aria-label={BOT}>
      <div className="arcbrand"><span className="arclogo" aria-hidden>S</span>{BOT}</div>
      {tabs.map(([k, l]) => <button key={k} className={`arctab${tab === k ? ' on' : ''}`} aria-current={tab === k} onClick={() => setTab(k)}>{l}</button>)}
      {onHealth && <button className="arctab" onClick={onHealth}>Health check</button>}
      <AilReference className="arctab" />
      <div className="arcrailh">About this client</div>
      {clientBox}
      <QuestionsFold admin={admin} waiting={waiting} has={asks.length > 0}><Asks asks={asks} admin={admin} onChange={loadAsks} /></QuestionsFold>
      {admin && <details className="arcgeorge"><summary>For George: sources and tools</summary>
        <p className="muted small">{meta ? `${meta.count} sources from the ARCbot notebook, updated ${new Date(meta.updatedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}.` : LIVE ? 'Loading sources…' : ''}</p>
        {LIVE && <ArcImport onDone={m => setMeta(m)} />}
        <Teach /><Videos /><Folders /><Links /><Conflicts /><Faq /><MeaningSearch /><Report asks={asks} />
      </details>}
      <p className="muted small">Always double-check anything you put on an application.</p>
    </nav>}
    <main className="cchatmain">
      {compact && <div className="arctabs"><AilReference className="btn sm" /> <span className="seg mini" role="tablist">
        {tabs.map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>)}</span>
      </div>}
      {tab === 'cv' ? <div className="arccv"><CashValueCalc key={client?.id ?? "none"} prefill={client ? { name: `${client.first} ${client.last}`.trim() } : undefined} /></div> : tab === 'obj' ? <ObjectionsPick admin={admin} focusKey={rebKey} onAsk={t => { setTab('ask'); void send(t); }} /> : <>
      {compact && <div className="arcabout">{clientBox}</div>}
      <div className="cchatlog" aria-live="polite">
        {!msgs.length && <div className="cchatempty"><h3>Ask {BOT}</h3><p className="muted">Underwriting, trial or decline, questionnaires, height and weight, policy rules, commissions and bonuses, rebuttals. Ask it like you&rsquo;d ask a manager, or type a build like &ldquo;5&rsquo;9 245 male 52&rdquo;. Ask about a client by name, like &ldquo;What&rsquo;s Maria&rsquo;s draft date?&rdquo; or &ldquo;Who is her doctor?&rdquo;, and {BOT} reads their presentations, calls and notes. Anything the guides don&rsquo;t cover goes to Dispatch.</p>
          <div className="arcnext">{(client ? CLIENT_STARTERS(client.first || `${client.first} ${client.last}`.trim()) : STARTERS).map(t => <button key={t} className="chip" disabled={busy} onClick={() => void send(t)}>{t}</button>)}</div></div>}
        {msgs.map((m, i) => <div key={i} className={`cmsg ${m.from === 'arc' ? 'coach' : m.from}`}>
          {m.from === 'arc' && m.facts ? <FactsAnswer r={m.facts} everyone={everyone} last={i === msgs.length - 1 && !busy}
            onPick={c => void send(m.q ?? '', { force: 'facts', pick: c })} onGuides={() => void send(m.q ?? '', { force: 'guides' })} />
            : m.from === 'arc' ? <Answer text={m.text} sources={m.sources} onCite={cite(i)} foot={<>
            {i === msgs.length - 1 && !busy && !!m.next?.length && <div className="arcnext">{m.next.map(n => <button key={n} className="chip" onClick={() => void send(n)}>{n}</button>)}</div>}
            <div className="arcfootrow">
              {onHealth && /^\s*VERDICT:/i.test(m.text) && <button className="chip" onClick={onHealth}>Open health check</button>}
              {client && m.q && i === msgs.length - 1 && !busy && <button className="chip" onClick={() => void send(m.q!, { force: 'facts' })}>Answer from {client.first}&rsquo;s calls instead</button>}
              <span className="arcsp" />
              {m.q && (m.rated === undefined ? <span className="arcrate">Helpful?
                <button className="linkish" aria-label="Helpful" onClick={() => rate(i, true)}>&#128077;</button><button className="linkish" aria-label="Not helpful" onClick={() => rate(i, false)}>&#128078;</button></span>
                : <span className="arcrate">{m.rated ? 'Thanks.' : 'Thanks. Dispatch will look at this one.'}</span>)}
            </div>
            {admin && m.q && <Correct q={m.q} onSaved={t => add({ from: 'note', text: `Saved. ${BOT} will use this from now on: ${t}` })} />}
            {!!m.sources?.length && <div className="arcsrcs">Sources: {m.sources.filter((s, k, all) => all.findIndex(x => x.title === s.title) === k).map((s, k) => <Fragment key={s.n}>{k > 0 && ' · '}<a href="#" onClick={e => { e.preventDefault(); cite(i)(s); }}>{s.n}. {s.title}</a></Fragment>)}</div>}
          </>} /> : <>{!!m.pics?.length && <div className="arcpics">{m.pics.map((src, k) => <a key={k} href={src} target="_blank" rel="noreferrer"><img src={src} alt="Photo sent to Spotter" /></a>)}</div>}<p>{m.text}</p></>}
          {m.asked && <p className="muted small">The guides don&rsquo;t cover this, so it went to Dispatch. The answer will show under &ldquo;Your questions to Dispatch&rdquo; and {BOT} will know it from then on.</p>}
        </div>)}
        {busy && !msgs.some(m => m.sid) && <div className="cmsg coach"><p className="muted">Looking through the guides and transcripts…</p></div>}
        <div ref={end} />
      </div>
      {open && <div className="arcpass"><div className="arcpasshead"><b>{open.n}. {open.title}</b><button className="linkish" onClick={() => setOpen(null)}>Close</button></div><p>{open.text}{open.text.length >= 1200 ? '…' : ''}</p></div>}
      {(pics.length > 0 || picErr) && <div className="arcpicq">{pics.map((src, k) => <span key={k} className="arcpicw"><img src={src} alt="" /><button type="button" aria-label="Remove photo" onClick={() => setPics(p => p.filter((_, j) => j !== k))}>×</button></span>)}
        {picErr ? <span className="hint warn">{picErr}</span> : <span className="muted small">{BOT} reads the photo with your question. Add one, or just press Ask.</span>}</div>}
      <form className="cchatform" onSubmit={e => { e.preventDefault(); void send(); }}
        onDragOver={e => { if (e.dataTransfer.types.includes('Files')) e.preventDefault(); }} onDrop={e => { if (e.dataTransfer.files.length) { e.preventDefault(); void addPics([...e.dataTransfer.files]); } }}>
        <label htmlFor="arcq" className="sr">Ask {BOT}</label>
        <label className="btn arcphoto" title="Add a photo: a pill bottle, medication list, hardcard or screenshot">
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M4 7h3l2-3h6l2 3h3v12H4z" /><circle cx="12" cy="13" r="3.5" /></svg>
          <span className="sr">Add a photo</span>
          <input type="file" accept="image/*" multiple hidden onChange={e => { void addPics([...(e.target.files ?? [])]); e.target.value = ''; }} /></label>
        <input id="arcq" className="input" value={q} onChange={e => setQ(e.target.value)} onPaste={e => { const f = [...e.clipboardData.files]; if (f.length) { e.preventDefault(); void addPics(f); } }} placeholder={pics.length ? 'What do you want to know about this photo? (optional)' : client ? `e.g. What's ${client.first}'s draft date? Will ${client.first} be trialed?` : 'Ask a rule, a rebuttal, or about a client by name…'} autoComplete="off" />
        <Mic onText={t => setQ(t)} onDone={t => void send(t)} />
        <button className="btn primary" disabled={busy || (!q.trim() && !pics.length)}>Ask</button>
        {msgs.length > 0 && <button type="button" className="btn" disabled={busy} onClick={() => { setMsgs([]); setOpen(null); setSrcMsg(null); }}>New chat</button>}
      </form>
      </>}
    </main>
    {!compact && tab === 'ask' && <aside className="arcsources" aria-label="Sources">
      <h3>Sources for this answer</h3>
      {!shownSrcs.length && <p className="muted small">Each answer&rsquo;s sources show here. Click a number in an answer to open that source.</p>}
      {shownSrcs.filter((s, k, all) => all.findIndex(x => x.n === s.n) === k).map(s => <button key={s.n} className={`arcscard${open?.n === s.n && srcAt === srcMsg ? ' on' : ''}`} onClick={() => { setOpen(open?.n === s.n ? null : s); setSrcMsg(srcAt); }}>
        <span className="arcsk">{s.n}{s.kind ? ` · ${s.kind}` : ''}</span><b>{s.title}</b>
        <span className="arcssnip">{open?.n === s.n ? s.text : `${s.text.slice(0, 180)}${s.text.length > 180 ? '…' : ''}`}</span></button>)}
    </aside>}
  </div>;
}

const dfmt = new Intl.DateTimeFormat('en-US', { timeZone: TZ, month: 'short', day: 'numeric', year: 'numeric' });
/** An answer from the client's own presentations, calls and notes, with the words it came from (George, 2026-12-23).
 * Kept apart from the guides' answers: these are what the client said, never an underwriting rule. */
function FactsAnswer({ r, everyone, last, onPick, onGuides }: { r: AskResult; everyone: boolean; last: boolean; onPick: (c: Pick) => void; onGuides: () => void }) {
  const src = new Map((r.sources ?? []).map(x => [x.n, x]));
  if (r.choices) return <div className="arcfacts">
    <p>Which client do you mean?</p>
    <div className="arcnext">{r.choices.map(c => <button key={`${c.agentId}:${c.id}`} className="chip" disabled={!last} onClick={() => onPick({ id: c.id, agentId: c.agentId, name: c.name })}>
      <b>{c.name}</b>{c.where && <span className="muted"> · {c.where}</span>}{everyone && <span className="muted"> · {c.agentId}</span>}</button>)}</div>
  </div>;
  const a = r.answer;
  if (!a) return null;
  const read = r.counts ? `Read ${r.counts.pres} presentation${r.counts.pres === 1 ? '' : 's'} and ${r.counts.calls} call${r.counts.calls === 1 ? '' : 's'}` : '';
  return <div className="arcfacts">
    <div className="arcfactsh"><span className="arcsk">From the client&rsquo;s calls</span><b>{r.contact?.name}</b>{read && <span className="muted small">{read}</span>}</div>
    <p className={a.found ? '' : 'muted'}>{a.answer}</p>
    {a.quotes.map((x, k) => { const s = src.get(x.source); return <blockquote key={k} className="askquote">
      <span>&ldquo;{x.quote}&rdquo;</span>
      <cite>{x.who ? `${x.who}, ` : ''}{s ? `${s.kind === 'pres' ? 'presentation' : s.kind === 'call' ? 'phone call' : 'notes'}${s.at ? ` ${dfmt.format(s.at)}` : ''}` : ''}
        {s?.doc && <> · <a href={s.doc} target="_blank" rel="noreferrer">Open the transcript</a></>}</cite></blockquote>; })}
    <p className="muted small">From what was said, not the underwriting guides. Meet can mishear names and medications, so check the quote.{last && <> <button className="linkish" onClick={onGuides}>Ask the guides instead</button></>}</p>
  </div>;
}

function ArcImport({ onDone }: { onDone: (m: { count: number; updatedAt: number }) => void }) {
  const [st, setSt] = useState('');
  useEffect(() => {
    if (typeof window === 'undefined' || !new URLSearchParams(window.location.search).has('arcImport')) return;
    let got = 0;
    const on = async (e: MessageEvent) => {
      if (e.origin !== NOTEBOOK || !e.data || typeof e.data !== 'object') return;
      const d = e.data as { type?: string; docs?: { title: string; text: string; guide?: string }[]; from?: number; total?: number };
      const reply = (m: unknown) => (e.source as Window | null)?.postMessage(m, NOTEBOOK);
      if (d.type === 'arc-begin') { setSt('Receiving sources…'); const r = await call('POST', '/api/arc/kb', { action: 'begin' }); reply(r.error ? { type: 'arc-error', error: r.error } : { type: 'arc-ack', step: 'begin' }); if (r.error) setSt(r.error); return; }
      if (d.type === 'arc-docs') {
        const r = await call<{ added?: number }>('POST', '/api/arc/kb', { action: 'add', docs: d.docs, from: d.from });
        if (r.error) { setSt(r.error); reply({ type: 'arc-error', error: r.error }); return; }
        got += r.added ?? 0; setSt(`Saved ${got} of ${d.total ?? '?'} sources…`); reply({ type: 'arc-ack', step: 'docs', from: d.from }); return;
      }
      if (d.type === 'arc-end') {
        const r = await call('POST', '/api/arc/kb', { action: 'end', count: got });
        setSt(r.error ?? `Done: ${got} sources saved. Agents can ask ${BOT} now.`); reply(r.error ? { type: 'arc-error', error: r.error } : { type: 'arc-ack', step: 'end', count: got });
        if (!r.error) onDone({ count: got, updatedAt: Date.now() });
      }
    };
    window.addEventListener('message', on);
    window.opener?.postMessage({ type: 'arc-ready' }, NOTEBOOK);
    setSt('Waiting for the notebook to send its sources…');
    return () => window.removeEventListener('message', on);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return st ? <p className="preview small">{st}</p> : null;
}

/** The questions panel on the left folds away (George, 2026-12-17); remembered per browser. */
function QuestionsFold({ admin, waiting, has, children }: { admin: boolean; waiting: number; has: boolean; children: React.ReactNode }) {
  const [open, setOpen] = useState<boolean>(() => { try { return localStorage.getItem('dispatch-arc-qfold') !== 'closed'; } catch { return true; } });
  const toggle = () => { const v = !open; setOpen(v); try { localStorage.setItem('dispatch-arc-qfold', v ? 'open' : 'closed'); } catch { /* private window */ } };
  if (!has) return null;
  return <div className="arcqfold">
    <button className="arcrailh arcfoldbtn" aria-expanded={open} onClick={toggle}><span aria-hidden>{open ? '▾' : '▸'}</span>{admin ? 'Questions for you' : 'Your questions to Dispatch'}{waiting ? <span className="arcbadge">{waiting}</span> : null}</button>
    {open && children}
  </div>;
}

/** Questions the guides didn't cover. Agents see theirs with George's answer; George answers them here. */
function Asks({ asks, admin, onChange }: { asks: ArcAsk[]; admin: boolean; onChange: () => void }) {
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState('');
  const open = asks.filter(a => !a.answer), done = asks.filter(a => a.answer).slice(0, 10);
  if (!asks.length) return null;
  const save = async (a: ArcAsk, dismiss = false) => {
    setBusy(a.id);
    const r = await call('POST', '/api/arc/asks', dismiss ? { id: a.id, dismiss: true } : { id: a.id, answer: draft[a.id] ?? '' });
    setBusy(''); if (!r.error) onChange();
  };
  return <div className="arcasks">
    {admin ? <>
      {!open.length && <p className="muted small">None waiting.</p>}
      {open.map(a => <div key={a.id} className="arcask">
        <p><b>{a.agent}</b> <span className="muted small">{new Date(a.at).toLocaleDateString('en-US', { month: 'numeric', day: 'numeric' })}</span><br />{a.q}</p>
        {a.draft && /^\s*["“]/.test(a.draft) && draft[a.id] === undefined && <p className="small"><span className="muted">{BOT}&rsquo;s draft:</span> {a.draft} <button className="linkish" onClick={() => setDraft({ ...draft, [a.id]: a.draft ?? '' })}>Use it</button></p>}
        <textarea rows={3} className="input" placeholder={`Your answer. ${BOT} will use it from now on.`} value={draft[a.id] ?? ''} onChange={e => setDraft({ ...draft, [a.id]: e.target.value })} />
        <span className="bar"><button className="btn primary" disabled={busy === a.id || !(draft[a.id] ?? '').trim()} onClick={() => void save(a)}>Answer</button>
          <button className="linkish" disabled={busy === a.id} onClick={() => void save(a, true)}>No answer needed</button></span>
      </div>)}
    </> : <>
      {asks.slice(0, 10).map(a => <div key={a.id} className="arcask"><p>{a.q}</p>{a.answer ? <p><b>Dispatch:</b> {a.answer}</p> : <p className="muted small">Waiting for an answer from Dispatch.</p>}</div>)}
    </>}
    {admin && done.length > 0 && <details><summary className="muted small">Answered ({done.length})</summary>{done.map(a => <div key={a.id} className="arcask"><p>{a.q}</p><p><b>You:</b> {a.answer}</p></div>)}</details>}
  </div>;
}

/** Admin: "Add to Spotter": paste a script, notes or a transcript; Spotter uses it from then on, credited. */
function Teach() {
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ title: '', from: '', text: '' });
  const [items, setItems] = useState<{ id: string; title: string; text: string; at: number }[]>([]);
  const [msg, setMsg] = useState('');
  const load = () => { if (LIVE) void call<{ items?: typeof items }>('GET', '/api/arc/teach').then(r => setItems(r.items ?? [])); };
  useEffect(load, []);
  const save = async () => {
    if (!LIVE) { setMsg('Demo: in the live app this is saved for Spotter.'); return; }
    setMsg('Saving…');
    const r = await call('POST', '/api/arc/teach', f);
    setMsg(r.error ?? 'Saved. Spotter knows it now.'); if (!r.error) { setF({ title: '', from: '', text: '' }); load(); }
  };
  return <div className="arcasks">
    <button className="cchatpick" onClick={() => setOpen(o => !o)}>{open ? '−' : '+'} Add to {BOT} (scripts, rebuttals, notes)</button>
    {open && <div className="arcask">
      <input className="input" placeholder="Title, e.g. Spouse rebuttals" value={f.title} onChange={e => setF({ ...f, title: e.target.value })} />
      <input className="input" placeholder="From (credited), e.g. Marshall" value={f.from} onChange={e => setF({ ...f, from: e.target.value })} />
      <textarea className="input" rows={6} placeholder="Paste the script, notes or transcript" value={f.text} onChange={e => setF({ ...f, text: e.target.value })} />
      <span className="bar"><button className="btn primary" disabled={!f.title.trim() || f.text.trim().length < 20} onClick={() => void save()}>Add</button><span className="muted small">{msg}</span></span>
      {items.map(t => <div key={t.id} className="small" style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}><span>{t.title}</span>
        <button className="linkish" onClick={() => { if (window.confirm(`Remove "${t.title}" from ${BOT}?`)) void call('POST', '/api/arc/teach', { remove: t.id }).then(load); }}>Remove</button></div>)}
    </div>}
  </div>;
}

const VSTATUS: Record<ArcVideo['status'], string> = { queued: 'Starting…', audio: 'Taking the sound out of the video…', transcribing: 'Twilio is writing the transcript (about a third of the video’s length)…',
  writing: 'Writing the notes…', done: 'In Spotter', failed: 'Failed' };

/** Admin: "Add a training video": a Drive link becomes a transcript and field notes Spotter quotes from. */
function Videos() {
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ link: '', title: '', from: '' });
  const [vids, setVids] = useState<ArcVideo[]>([]);
  const [msg, setMsg] = useState('');
  const load = () => { if (LIVE) void call<{ videos?: ArcVideo[] }>('GET', '/api/arc/video').then(r => setVids(r.videos ?? [])); };
  useEffect(load, []);
  const busy = vids.some(v => !['done', 'failed'].includes(v.status));
  useEffect(() => { if (!busy) return; const t = setInterval(load, 20_000); return () => clearInterval(t); }, [busy]); // eslint-disable-line react-hooks/exhaustive-deps
  const add = async () => {
    if (!LIVE) { setMsg('Demo: in the live app the video is transcribed and added to Spotter.'); return; }
    setMsg('Starting…');
    const r = await call('POST', '/api/arc/video', f);
    setMsg(r.error ?? 'Started. This takes a while for a long workshop; you can leave the page.'); if (!r.error) { setF({ link: '', title: '', from: '' }); load(); }
  };
  return <div className="arcasks">
    <button className="cchatpick" onClick={() => setOpen(o => !o)}>{open ? '−' : '+'} Add a training video{vids.length ? ` (${vids.filter(v => v.status === 'done').length} in)` : ''}</button>
    {open && <div className="arcask">
      <input className="input" placeholder="Google Drive link to the video" value={f.link} onChange={e => setF({ ...f, link: e.target.value })} />
      <input className="input" placeholder="Workshop name, e.g. POS workshop part 1" value={f.title} onChange={e => setF({ ...f, title: e.target.value })} />
      <input className="input" placeholder="Who gave it (credited), e.g. Mario" value={f.from} onChange={e => setF({ ...f, from: e.target.value })} />
      <span className="bar"><button className="btn primary" disabled={!f.link.trim() || !f.title.trim()} onClick={() => void add()}>Add video</button><span className="muted small">{msg}</span></span>
      {vids.map(v => <div key={v.id} className="arcvid small">
        <b>{v.title}</b>{v.from ? ` · ${v.from}` : ''}{v.minutes ? ` · ${v.minutes} min` : ''}
        <div className={v.status === 'failed' ? 'c-red' : v.status === 'done' ? 'c-green' : 'muted'}>{VSTATUS[v.status]}{v.status === 'audio' && v.pieces ? ` (${v.piecesDone ?? 0} of ${v.pieces} pieces)` : ''}{v.error ? `: ${v.error}` : ''}</div>
        <span className="bar">{v.status !== 'done' && <button className="linkish" onClick={() => void call('POST', '/api/arc/video', { retry: v.id }).then(load)}>{v.status === 'failed' ? 'Try again' : 'Start over'}</button>}
          <button className="linkish" onClick={() => { if (window.confirm(`Remove "${v.title}" and its notes from ${BOT}?`)) void call('POST', '/api/arc/video', { remove: v.id }).then(load); }}>Remove</button></span>
      </div>)}
    </div>}
  </div>;
}

type Rating = { q: string; a: string; good: boolean; agent: string; at: number };
/** Admin: what agents asked that Spotter couldn't answer, and the answers they marked unhelpful, this week. */
function Report({ asks }: { asks: ArcAsk[] }) {
  const [rs, setRs] = useState<Rating[]>([]);
  useEffect(() => { if (LIVE) void call<{ ratings?: Rating[] }>('GET', '/api/arc/feedback').then(r => setRs(r.ratings ?? [])); }, []);
  const week = Date.now() - 7 * 86400_000;
  const r7 = rs.filter(r => r.at >= week), up = r7.filter(r => r.good).length, down = r7.filter(r => !r.good);
  const gaps = asks.filter(a => a.at >= week);
  if (!r7.length && !gaps.length) return null;
  return <details className="arcasks arcreport">
    <summary className="cheye">This week in {BOT}</summary>
    <p className="small">{up} helpful &middot; {down.length} not helpful &middot; {gaps.length} the guides didn&rsquo;t cover</p>
    {!!gaps.length && <><div className="muted small">Not in the guides (record or write these next)</div><ul className="small">{gaps.slice(0, 15).map(a => <li key={a.id}>{a.q}</li>)}</ul></>}
    {!!down.length && <><div className="muted small">Marked not helpful</div><ul className="small">{down.slice(0, 15).map((r, i) => <li key={i} title={r.a}>{r.q} <span className="muted">({r.agent})</span></li>)}</ul></>}
  </details>;
}

type FolderRow = { id: string; name: string; from: string; count: number; syncedAt?: number; error?: string; pending?: number; failed?: { name: string; why: string; tries: number }[] };
/** Admin: Drive folders Spotter reads and keeps up to date every morning (new transcripts and notes come in by themselves). */
function Folders() {
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ link: '', from: '' });
  const [rows, setRows] = useState<FolderRow[]>([]);
  const [msg, setMsg] = useState('');
  const load = () => { if (LIVE) void call<{ folders?: FolderRow[] }>('GET', '/api/arc/folders').then(r => setRows(r.folders ?? [])); };
  useEffect(load, []);
  const reading = rows.some(r => !r.syncedAt || (r.pending ?? 0) > 0);
  useEffect(() => { if (!reading) return; const t = setInterval(load, 15_000); return () => clearInterval(t); }, [reading]); // eslint-disable-line react-hooks/exhaustive-deps
  const add = async () => {
    if (!LIVE) { setMsg('Demo: in the live app the folder is read into Spotter.'); return; }
    setMsg('Linking…');
    const r = await call('POST', '/api/arc/folders', f);
    setMsg(r.error ?? 'Linked. Reading the files now; new ones come in every morning.'); if (!r.error) { setF({ link: '', from: '' }); load(); }
  };
  const when = (t?: number) => (t ? new Date(t).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '');
  return <div className="arcasks">
    <button className="cchatpick" onClick={() => setOpen(o => !o)}>{open ? '−' : '+'} Linked Drive folders{rows.length ? ` (${rows.length})` : ''}</button>
    {open && <div className="arcask">
      <p className="muted small">Google Docs, PDFs, Word, PowerPoint, Excel and text files in the folder (and its subfolders) go into {BOT}. It checks for new and changed files every morning.</p>
      <input className="input" placeholder="Google Drive folder link" value={f.link} onChange={e => setF({ ...f, link: e.target.value })} />
      <input className="input" placeholder="Credit, e.g. Simon Arias" value={f.from} onChange={e => setF({ ...f, from: e.target.value })} />
      <span className="bar"><button className="btn primary" disabled={!f.link.trim()} onClick={() => void add()}>Link folder</button><span className="muted small">{msg}</span></span>
      {rows.map(r => <div key={r.id} className="arcvid small">
        <b>{r.name}</b>{r.from ? ` · ${r.from}` : ''}
        <div className={r.error ? 'c-red' : 'muted'}>{r.error ? r.error : !r.syncedAt ? 'Reading…' : `${r.count} files${r.pending ? `, ${r.pending} still to read` : ''} · checked ${when(r.syncedAt)}`}</div>
        {!!r.failed?.length && <div className="c-red">{r.failed.length} couldn’t be read{r.failed.some(x => x.tries < 3) ? ' (trying again next run)' : ' (Check now tries again)'}: {r.failed.map(x => `${x.name} (${x.why})`).join('; ')}</div>}
        <span className="bar"><button className="linkish" onClick={() => void call('POST', '/api/arc/folders', { sync: r.id }).then(load)}>Check now</button>
          <button className="linkish" onClick={() => { if (window.confirm(`Unlink "${r.name}" and remove its files from ${BOT}? Nothing in Drive changes.`)) void call('POST', '/api/arc/folders', { remove: r.id }).then(load); }}>Unlink</button></span>
      </div>)}
    </div>}
  </div>;
}

type LinkRow = { id: string; title: string; kind?: string; url?: string; chars: number };
/** Admin: "Add from links": one link per line ("Title | link" or just the link); PDFs, PowerPoints, Word, text, Zoom clips, web pages. */
function Links() {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [from, setFrom] = useState('');
  const [rows, setRows] = useState<LinkRow[]>([]);
  const [msg, setMsg] = useState('');
  const [fails, setFails] = useState<{ title: string; why?: string }[]>([]);
  const load = () => { if (LIVE) void call<{ links?: LinkRow[] }>('GET', '/api/arc/links').then(r => setRows(r.links ?? [])); };
  useEffect(load, []);
  const add = async () => {
    if (!LIVE) { setMsg('Demo: in the live app each link is read into Spotter.'); return; }
    let items = text.split('\n').map(l => l.trim()).filter(Boolean).map(l => { const m = l.match(/^(.*?)\s*\|\s*(https?:\/\/\S+)$/); return m ? { title: m[1], url: m[2], from } : { title: l, url: l, from }; });
    const total = items.length; let ok = 0; const bad: { title: string; why?: string }[] = [];
    while (items.length) {
      setMsg(`Reading ${total - items.length + 1} of ${total}…`);
      const r = await call<{ done?: { ok: boolean; title: string; why?: string }[]; left?: typeof items }>('POST', '/api/arc/links', { items });
      if (r.error) { setMsg(r.error); break; }
      ok += (r.done ?? []).filter(d => d.ok).length; bad.push(...(r.done ?? []).filter(d => !d.ok));
      if ((r.left ?? []).length >= items.length) break;
      items = r.left ?? [];
    }
    setFails(bad); setMsg(`${ok} added to ${BOT}${bad.length ? `, ${bad.length} couldn't be read` : ''}.`); setText(''); load();
  };
  return <div className="arcasks">
    <button className="cchatpick" onClick={() => setOpen(o => !o)}>{open ? '−' : '+'} Add from links{rows.length ? ` (${rows.length})` : ''}</button>
    {open && <div className="arcask">
      <textarea className="input" rows={5} placeholder={'One per line: Title | link (or just the link)\nPDFs, PowerPoints, Word, text files, Zoom clips, web pages'} value={text} onChange={e => setText(e.target.value)} />
      <input className="input" placeholder="Credit, e.g. 50 Mil God's Way" value={from} onChange={e => setFrom(e.target.value)} />
      <span className="bar"><button className="btn primary" disabled={!text.trim()} onClick={() => void add()}>Read links</button><span className="muted small">{msg}</span></span>
      {fails.map((f, i) => <div key={i} className="small c-red">{f.title}: {f.why}</div>)}
      {rows.map(r => <div key={r.id} className="small" style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}><span>{r.title} <span className="muted">· {r.kind}</span></span>
        <button className="linkish" onClick={() => { if (window.confirm(`Remove "${r.title}" from ${BOT}?`)) void call('POST', '/api/arc/links', { remove: r.id }).then(load); }}>Remove</button></div>)}
    </div>}
  </div>;
}

// ---------- voice (George, 2026-12-12, idea 3) ----------
type Rec = { lang: string; interimResults: boolean; continuous: boolean; start(): void; stop(): void;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null; onend: (() => void) | null; onerror: ((e: { error: string }) => void) | null };
const recClass = () => (typeof window === 'undefined' ? null : ((window as unknown as { SpeechRecognition?: new () => Rec; webkitSpeechRecognition?: new () => Rec }).SpeechRecognition
  ?? (window as unknown as { webkitSpeechRecognition?: new () => Rec }).webkitSpeechRecognition ?? null));

/** Hold-free mic: tap, talk, and the question is asked when you stop talking. Chrome, Edge and Safari. */
function Mic({ onText, onDone }: { onText: (t: string) => void; onDone: (t: string) => void }) {
  const [on, setOn] = useState(false);
  const [ok, setOk] = useState(false);
  const rec = useRef<Rec | null>(null);
  useEffect(() => { setOk(!!recClass()); }, []);
  if (!ok) return null;
  const go = () => {
    if (on) { rec.current?.stop(); return; }
    const R = recClass(); if (!R) return;
    const r = new R(); rec.current = r;
    r.lang = 'en-US'; r.interimResults = true; r.continuous = false;
    let said = '';
    r.onresult = e => { said = Array.from(e.results).map(x => x[0].transcript).join(' ').trim(); onText(said); };
    r.onerror = () => setOn(false);
    r.onend = () => { setOn(false); if (said.trim().length >= 3) onDone(said); };
    setOn(true); r.start();
  };
  return <button type="button" className={`btn arcmic${on ? ' on' : ''}`} aria-pressed={on} aria-label={on ? 'Stop listening' : 'Ask by voice'} title={on ? 'Listening… tap to stop' : 'Ask by voice'} onClick={go}>
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3" /></svg>
  </button>;
}


// ---------- conflicting sources (idea 6) ----------
function Conflicts() {
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState<ArcConflict[]>([]);
  const [msg, setMsg] = useState('');
  const [draft, setDraft] = useState<Record<string, string>>({});
  const load = () => { if (LIVE) void call<{ conflicts?: ArcConflict[] }>('GET', '/api/arc/conflicts').then(r => setRows(r.conflicts ?? [])); };
  useEffect(load, []);
  const run = async () => {
    if (!LIVE) { setMsg('Demo: in the live app Spotter compares the guides topic by topic.'); return; }
    let from = 0, found = 0;
    while (from >= 0) {
      setMsg(`Comparing the guides… (${from} topics checked, ${found} disagreements so far)`);
      const r = await call<{ next?: number; found?: number }>('POST', '/api/arc/conflicts', { from });
      if (r.error) { setMsg(r.error); return; }
      found += r.found ?? 0; from = r.next ?? -1; load();
    }
    setMsg(`Done. ${found} new disagreement${found === 1 ? '' : 's'} found.`);
  };
  const open_ = rows.filter(r => !r.settled);
  return <div className="arcasks">
    <button className="cchatpick" onClick={() => setOpen(o => !o)}>{open ? '−' : '+'} Where the guides disagree{open_.length ? ` (${open_.length})` : ''}</button>
    {open && <div className="arcask">
      <p className="muted small">{BOT} compares what each source says on about 30 underwriting topics. Settle each one and {BOT} uses your answer from then on.</p>
      <span className="bar"><button className="btn" onClick={() => void run()}>Check the guides now</button><span className="muted small">{msg}</span></span>
      {rows.map(c => <div key={c.id} className="arcvid small">
        <b>{c.claim}</b> <span className="muted">· {c.topic}</span>
        <ul>{c.sides.map((x, i) => <li key={i}><i>{x.source}</i>: {x.says}</li>)}</ul>
        {c.settled ? <div className="muted">Settled: {c.settled.answer}</div> : <>
          <textarea className="input" rows={2} placeholder="The right answer" value={draft[c.id] ?? ''} onChange={e => setDraft({ ...draft, [c.id]: e.target.value })} />
          <span className="bar"><button className="btn sm primary" disabled={!draft[c.id]?.trim()} onClick={() => void call('POST', '/api/arc/conflicts', { settle: c.id, answer: draft[c.id] }).then(load)}>Settle</button>
            <button className="linkish" onClick={() => void call('POST', '/api/arc/conflicts', { dismiss: c.id }).then(load)}>Not a real conflict</button></span></>}
      </div>)}
    </div>}
  </div>;
}

// ---------- FAQ from recorded presentations (idea 7) ----------
function Faq() {
  const [open, setOpen] = useState(false);
  const [st, setSt] = useState<{ at: number | null; questions: number; text?: string } | null>(null);
  const [msg, setMsg] = useState('');
  const load = () => { if (LIVE) void call<{ at: number | null; questions: number; text?: string }>('GET', '/api/arc/faq').then(r => { if (!r.error) setSt(r); }); };
  useEffect(load, []);
  const rebuild = async () => {
    if (!LIVE) { setMsg('Demo: in the live app this reads the recorded presentations.'); return; }
    setMsg('Reading the last 180 days of presentations… (a minute or two)');
    const r = await call<{ questions?: number; presentations?: number }>('POST', '/api/arc/faq', {});
    setMsg(r.error ?? (r.questions ? `Built: ${r.questions} questions from ${r.presentations} presentations.` : `Not enough yet (${r.presentations ?? 0} presentations).`)); load();
  };
  return <div className="arcasks">
    <button className="cchatpick" onClick={() => setOpen(o => !o)}>{open ? '−' : '+'} FAQ from our presentations{st?.questions ? ` (${st.questions})` : ''}</button>
    {open && <div className="arcask">
      <p className="muted small">What clients ask on recorded presentations and the answers that worked. Rebuilt every Monday; no names.{st?.at ? ` Last built ${new Date(st.at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}.` : ''}</p>
      <span className="bar"><button className="btn" onClick={() => void rebuild()}>Rebuild now</button><span className="muted small">{msg}</span></span>
      {st?.text && <details><summary className="small">Read it</summary><div className="arcfaqtext small">{st.text}</div></details>}
    </div>}
  </div>;
}

// George corrects an answer (2026-12-14): saved as "George's correction", which wins over the guides from then on.
function Correct({ q, onSaved }: { q: string; onSaved: (t: string) => void }) {
  const [open, setOpen] = useState(false), [t, setT] = useState(''), [busy, setBusy] = useState(false), [err, setErr] = useState('');
  if (!open) return <button className="linkish small" onClick={() => setOpen(true)}>Correct {BOT}</button>;
  const save = async () => {
    setBusy(true); setErr('');
    const r = await call<{ answer?: string }>('POST', '/api/arc/ask', { q: `Remember: When asked "${q.slice(0, 200)}": ${t.trim()}` });
    setBusy(false);
    if (r.error) { setErr(r.error); return; }
    setOpen(false); onSaved(t.trim()); setT('');
  };
  return <div className="arccorrect">
    <textarea rows={2} value={t} onChange={e => setT(e.target.value)} placeholder="The right answer, e.g. HIV/AIDS is an auto decline (Auto Decline Sheet)" autoFocus />
    <div className="bar"><button className="btn sm primary" disabled={busy || t.trim().length < 5} onClick={() => void save()}>{busy ? 'Saving…' : 'Save correction'}</button>
      <button className="btn sm" onClick={() => setOpen(false)}>Cancel</button></div>
    {err && <p className="preview err">{err}</p>}
  </div>;
}

// Meaning-based search (George, 2026-12-14): how many sources Voyage has read, and Update to read new ones.
function MeaningSearch() {
  const [st, setSt] = useState<{ on: boolean; have: number; total: number } | null>(null);
  const [busy, setBusy] = useState(false), [msg, setMsg] = useState('');
  const load = () => { if (LIVE) void call<{ on: boolean; have: number; total: number }>('GET', '/api/arc/vectors').then(r => { if (!r.error) setSt(r); }); };
  useEffect(load, []);
  const run = async () => {
    setBusy(true); setMsg('');
    for (let i = 0; i < 40; i++) {
      const r = await call<{ done: number; left: number }>('POST', '/api/arc/vectors');
      if (r.error) { setMsg(r.error); break; }
      load();
      if (!r.left) { setMsg('All sources are read.'); break; }
      setMsg(`${r.left} sources left…`);
    }
    setBusy(false);
  };
  if (!st) return null;
  return <div className="cchatpick static">
    <b>Meaning search</b>{' '}
    {!st.on ? <span className="muted small">Off: add VOYAGE_API_KEY on Vercel to turn it on.</span>
      : <><span className="muted small">{Math.min(st.have, st.total)} of {st.total} sources read</span>{' '}
        <button className="linkish" disabled={busy} onClick={() => void run()}>{busy ? 'Reading…' : 'Update'}</button></>}
    {msg && <div className="muted small">{msg}</div>}
  </div>;
}
