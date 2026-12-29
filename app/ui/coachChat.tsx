'use client';
// Coaching > Coach chat (George, 2026-12-02 overhaul): one chat that knows the team Playbook, George's teachings, the
// agent's numbers and every transcript. Questions about a named contact are answered from their transcripts with
// quotes; anything else goes to the coach. "Practice" has Claude play a client so the agent can rehearse, then debrief.
// 2026-12-24 polish (George, D3): questions about a client open Spotter (the same rule as #68), the chat survives a tab
// switch (sessionStorage, per agent), and there is New chat and Stop practice.
import { useEffect, useRef, useState } from 'react';
import type { Contact } from '../../src/rules/types';
import type { AgentSetting } from '../../src/team/agents';
import { LIVE } from '../../src/live/supabase';
import { askTheCoach, practice } from '../../src/live/coachClient';
import { isClientQuestion, namesClientFact } from '../../src/arc/clientAsk';
import { SCENARIOS, randomName, type Scenario } from '../../src/coach/practice';

type Msg = { from: 'me' | 'coach' | 'client' | 'debrief' | 'note'; text: string; quotes?: { quote: string; who?: string }[] };
const STARTERS = ['How did my week go?', 'Where am I losing presentations?', 'How do I handle “I need to talk to my wife”?', 'What does a great opening sound like?'];

type Prac = { s: Scenario; name: string; start: number };
const KEY = (agent: string) => `dispatch-coach-chat-${agent}`;
function loadChat(agent: string): { msgs: Msg[]; prac: Prac | null } {
  try {
    const v = JSON.parse(sessionStorage.getItem(KEY(agent)) ?? 'null') as { msgs?: Msg[]; prac?: { id: string; name: string; start: number } | null } | null;
    const s = v?.prac ? SCENARIOS.find(x => x.id === v.prac!.id) : undefined;
    return { msgs: Array.isArray(v?.msgs) ? v!.msgs : [], prac: s && v?.prac ? { s, name: v.prac.name, start: v.prac.start } : null };
  } catch { return { msgs: [], prac: null }; }
}

export function CoachChat({ me, who, contacts = [], everyone = false, onSpotter }: { me: AgentSetting; who: string; contacts?: Contact[]; everyone?: boolean; onSpotter?: (q: string) => void }) {
  const agent = who === 'all' ? me.id : who;
  const [msgs, setMsgs] = useState<Msg[]>(() => loadChat(agent).msgs);
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const [prac, setPrac] = useState<Prac | null>(() => loadChat(agent).prac);
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { end.current?.scrollIntoView({ block: 'nearest' }); }, [msgs, busy]);
  useEffect(() => { const c = loadChat(agent); setMsgs(c.msgs); setPrac(c.prac); }, [agent]);
  useEffect(() => {
    try { sessionStorage.setItem(KEY(agent), JSON.stringify({ msgs: msgs.slice(-80), prac: prac && { id: prac.s.id, name: prac.name, start: prac.start } })); } catch { /* full or blocked */ }
  }, [msgs, prac, agent]);
  const newChat = () => { setMsgs([]); setPrac(null); setQ(''); };
  const stopPractice = () => { setPrac(null); add({ from: 'note', text: 'Practice stopped. Ask the coach anything, or pick another practice.' }); };
  const add = (...m: Msg[]) => setMsgs(x => [...x, ...m]);
  const history = () => { const out: { q: string; a: string }[] = []; for (let i = 0; i < msgs.length - 1; i++) if (msgs[i].from === 'me' && msgs[i + 1].from === 'coach') out.push({ q: msgs[i].text, a: msgs[i + 1].text }); return out.slice(-6); };
  const turns = (list: Msg[]) => prac ? list.slice(prac.start).filter(m => m.from === 'me' || m.from === 'client').map(m => ({ who: m.from === 'me' ? 'agent' as const : 'client' as const, text: m.text })) : [];

  const startPractice = async (s: Scenario) => {
    const name = randomName(Date.now() % 97);
    const start = msgs.length + 1;
    setPrac({ s, name, start });
    add({ from: 'note', text: `Practice: ${s.label}. ${name} is the client. Answer like you would on a real presentation. Press “Debrief me” when you’re done.` });
    if (!LIVE) { add({ from: 'client', text: demoClient(s) }); return; }
    setBusy(true);
    const r = await practice(agent, s.id, name, [{ who: 'agent', text: s.id === 'open' ? 'Hi, can you hear me okay?' : '(Go ahead with your objection.)' }]);
    setBusy(false);
    add(r.error ? { from: 'note', text: r.error } : { from: 'client', text: r.reply ?? '…' });
  };
  const debrief = async () => {
    if (!prac) return;
    const t = turns(msgs);
    setBusy(true);
    const r = LIVE ? await practice(agent, prac.s.id, prac.name, t, true) : { debrief: 'Score: 7/10\nWhat worked: you stayed calm and asked a question back.\nTry next: ask what number they had in mind before showing a smaller plan.\nA line to try: "Totally fair. What number were you hoping to see?"' };
    setBusy(false); setPrac(null);
    add(r.error ? { from: 'note', text: r.error } : { from: 'debrief', text: r.debrief ?? '' });
  };

  const send = async (text = q) => {
    const t = text.trim(); if (!t || busy) return;
    setQ(''); const mine: Msg = { from: 'me', text: t }; add(mine);
    if (prac) {
      if (!LIVE) { add({ from: 'client', text: 'Hm. Okay, keep going.' }); return; }
      setBusy(true);
      const r = await practice(agent, prac.s.id, prac.name, turns([...msgs, mine]));
      setBusy(false);
      add(r.error ? { from: 'note', text: r.error } : { from: 'client', text: r.reply ?? '…' });
      return;
    }
    // a question about one of the agent's clients ("What's Maria's draft date?"): Spotter answers those now
    // (an admin or manager may mean another agent's client, which this screen can't look up: a fact question with a name goes too)
    if (onSpotter && ((agent === me.id && isClientQuestion(t, contacts, agent)) || (everyone && namesClientFact(t)))) {
      add({ from: 'note', text: 'That’s a question about a client, so Spotter is answering it from their presentations and calls.' });
      onSpotter(t); return;
    }
    if (!LIVE) { add({ from: 'coach', text: 'Demo: in the live app your coach answers here from the team Playbook, our trainings, your numbers and your presentations.' }); return; }
    setBusy(true);
    const r = await askTheCoach(agent, t, history());
    setBusy(false);
    add(r.error || !r.text ? { from: 'note', text: r.error ?? 'No answer came back. Try again.' } : { from: 'coach', text: r.text });
  };

  return <div className="cchat">
    <aside className="cchatside">
      <div className="cheye">Try asking</div>
      {STARTERS.map(s => <button key={s} className="cchatpick" disabled={busy || !!prac} onClick={() => void send(s)}>{s}</button>)}
      <div className="cheye">Practice with a client</div>
      {SCENARIOS.map(s => <button key={s.id} className="cchatpick" disabled={busy || !!prac} onClick={() => void startPractice(s)}>{s.label}</button>)}
    </aside>
    <main className="cchatmain">
      {msgs.length > 0 && <div className="cchattop">
        {prac ? <span className="muted">Practicing: {prac.s.label} with {prac.name}</span> : <span className="muted">Your coach</span>}
        <span className="cchatacts">
          {prac && <button type="button" className="btn sm" disabled={busy} onClick={stopPractice}>Stop practice</button>}
          <button type="button" className="btn sm" disabled={busy} onClick={newChat}>New chat</button>
        </span>
      </div>}
      <div className="cchatlog" aria-live="polite">
        {!msgs.length && <div className="cchatempty"><h3>Your coach</h3><p className="muted">Ask how your week went, how to handle an objection, or pick a practice on the left. It knows the team Playbook, our trainings, your numbers and your presentations. Questions about a client (&ldquo;What&rsquo;s Maria&rsquo;s draft date?&rdquo;) open in Spotter.</p></div>}
        {msgs.map((m, i) => <div key={i} className={`cmsg ${m.from}`}>
          {m.from === 'client' && <small className="muted">{prac?.name ?? 'Client'}</small>}
          {m.from === 'debrief' && <small className="cheye c-green">Debrief</small>}
          <p>{m.text}</p>
          {m.quotes?.map((x, j) => <blockquote key={j} className="askquote"><span>&ldquo;{x.quote}&rdquo;</span>{x.who && <cite>{x.who}</cite>}</blockquote>)}
        </div>)}
        {busy && <div className="cmsg coach"><p className="muted">{prac ? `${prac.name} is typing…` : 'Thinking…'}</p></div>}
        <div ref={end} />
      </div>
      <form className="cchatform" onSubmit={e => { e.preventDefault(); void send(); }}>
        <label htmlFor="cchatq" className="sr">Message your coach</label>
        <input id="cchatq" className="input" value={q} onChange={e => setQ(e.target.value)} placeholder={prac ? `Answer ${prac.name}…` : 'Ask your coach anything…'} />
        <button className="btn primary" disabled={busy || !q.trim()}>Send</button>
        {prac && <button type="button" className="btn" disabled={busy} onClick={() => void debrief()}>Debrief me</button>}
      </form>
    </main>
  </div>;
}

function demoClient(s: Scenario) {
  return ({ price: 'Sixty-four a month? Man, that’s more than I figured.', spouse: 'Sounds good, but my wife handles all the money stuff. I gotta talk to her first.',
    work: 'I already got life insurance through work though.', busy: 'Look, I only got a few minutes here, can we do this another time?',
    think: 'Yeah… let me think about it and get back to you.', open: 'Yeah, I hear you. What’s this about again?' } as Record<string, string>)[s.id] ?? 'Okay.';
}
