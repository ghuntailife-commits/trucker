'use client';
// Changes made with View as that the agent's own screen turned down, because the result had changed there first
// (George, 2026-12-26). They stay here, with what the change was, until whoever made them opens it again or lets it go.
import { useCallback, useEffect, useState } from 'react';
import { queue, type Refused } from '../../src/live/changeQueue';
import { changeText, REFUSED } from '../../src/app-store/changes';

type Name = (agent: string) => string;

export function ChangeNotices({ nameOf, onOpen }: { nameOf: Name; onOpen: (agent: string) => void }) {
  const [list, setList] = useState<Refused[]>([]), [error, setError] = useState('');
  // a failed look keeps what is on screen
  const look = useCallback(() => { if (!document.hidden) queue.refused().then(setList).catch(() => {}); }, []);
  useEffect(() => {
    look();
    const id = setInterval(look, 60_000);
    document.addEventListener('visibilitychange', look);
    return () => { clearInterval(id); document.removeEventListener('visibilitychange', look); };
  }, [look]);
  const clear = async (r: Refused) => {
    try { await queue.drop(r.agent, [r.change.id]); } catch { setError('That note couldn’t be cleared. Try again in a moment.'); return false; }
    setError(''); setList(l => l.filter(x => x.change.id !== r.change.id));
    return true;
  };
  if (!list.length && !error) return null;
  return <ChangeNoticeList list={list} error={error} nameOf={nameOf} onDismiss={r => void clear(r)}
    onOpen={r => { void clear(r).then(done => { if (done) onOpen(r.agent); }); }} />;
}

export function ChangeNoticeList({ list, error, nameOf, onOpen, onDismiss }: { list: Refused[]; error?: string; nameOf: Name; onOpen: (r: Refused) => void; onDismiss: (r: Refused) => void }) {
  return <section className="changenotes" role="status" aria-label="Changes that weren’t added">
    {list.length > 0 && <b>{list.length === 1 ? 'A change made with View as wasn’t added' : `${list.length} changes made with View as weren’t added`}</b>}
    {error && <p className="err">{error}</p>}
    <ul>{list.map(r => <li key={r.change.id}>
      <span><b>{r.change.name || 'A result'}</b>, {nameOf(r.agent)}&rsquo;s results. {changeText(r.change)}. {REFUSED[r.why]} {nameOf(r.agent)}&rsquo;s copy was left as it is.</span>
      <span className="cnacts">
        <button className="btn sm primary" onClick={() => onOpen(r)}>Open {nameOf(r.agent)}&rsquo;s results</button>
        <button className="btn sm" onClick={() => onDismiss(r)}>Dismiss</button>
      </span>
    </li>)}</ul>
  </section>;
}
