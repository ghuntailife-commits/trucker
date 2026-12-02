'use client';
// Coaching > Coach chat (George, 2026-12-02 overhaul): one chat that knows the team Playbook, George's teachings, the
// agent's numbers and every transcript. Questions about a named contact are answered from their transcripts with
// quotes; anything else goes to the coach. "Practice" has Claude play a client so the agent can rehearse, then debrief.
import { useEffect, useRef, useState } from 'react';
import type { AgentSetting } from '../../src/team/agents';
import { LIVE } from '../../src/live/supabase';
import { askCalls, askTheCoach, practice, type AskResult } from '../../src/live/coachClient';
import { isQuestion } from '../../src/coach/ask';
import { SCENARIOS, randomName, type Scenario } from '../../src/coach/practice';

type Msg = { from: 'me' | 'coach' | 'client' | 'debrief' | 'note'; text: string; quotes?: { quote: string; who?: string }[] };
const STARTERS = ['How did my week go?', 'Where am I losing presentations?', 'How do I handle “I need to talk to my wife”?', 'What does a great opening sound like?'];

export function CoachChat({ me, who }: { me: AgentSetting; who: string }) {
  const agent = who === 'all' ? me.id : who;
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const [prac, setPrac] = useState<{ s: Scenario; name: string; start: number } | null>(null);
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { end.current?.scrollIntoView({ block: 'nearest' }); }, [msgs, busy]);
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
    if (!LIVE) { add({ from: 'coach', text: 'Demo: in the live app your coach answers here from the team Playbook, George’s teachings, your numbers and your transcripts.' }); return; }
    setBusy(true);
    // a question about a named contact: answer from their transcripts
    if (isQuestion(t)) {
      const a: AskResult = await askCalls(agent, t);
      if (a.answer) { setBusy(false); add({ from: 'coach', text: `${a.contact ? `${a.contact.name}: ` : ''}${a.answer.answer}`, quotes: a.answer.quotes }); return; }
      if (a.choices) { setBusy(false); add({ from: 'coach', text: `Which one do you mean: ${a.choices.map(c => `${c.name}${c.where ? ` (${c.where})` : ''}`).join(', ')}? Ask again with their last name.` }); return; }
      if (a.noSources) { setBusy(false); add({ from: 'coach', text: `I don’t have any presentation or call transcripts with ${a.contact?.name} yet.` }); return; }
    }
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
      <div className="cchatlog" aria-live="polite">
        {!msgs.length && <div className="cchatempty"><h3>Your coach</h3><p className="muted">Ask about your calls, a contact (&ldquo;Did Maria say yes to blood pressure?&rdquo;), an objection, or pick a practice on the left. It knows the team Playbook, George&rsquo;s teachings and your transcripts.</p></div>}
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
