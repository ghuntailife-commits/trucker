'use client';
// Contact library > Do Not Call on agents' lists (George, 2027-01-01): everyone agents have on Do Not Call right now, a Clear
// that also works on Hardcards and POS clients, and who took a mark off and why.
import { useEffect, useState } from 'react';
import { diffState } from '../../src/app-store/inbox';
import { LIVE } from '../../src/live/supabase';
import { sendLater } from '../../src/live/changeQueue';
import { dncSince, liftDnc, offEvent } from '../../src/optout/mark';
import { numbersOn, type Lift } from '../../src/optout/optOut';
import type { HeldDnc } from '../../src/optout/server';
import { liftOnServer, reviewDnc } from '../../src/optout/useOptOuts';
import { fmtPhone } from '../../src/contacts/phones';
import { mdTime } from '../../src/rules/time';
import { Dialog, TZ } from './shared';

export function DncReview({ agents, byName, here, onHere, demo, say, onClose }: { agents: { id: string; name: string }[]; byName: string;
  /** whose Dispatch this screen has open: changed right here instead of sent */ here: string; onHere: (id: string, o: { byName: string; reason: string }) => void;
  demo: HeldDnc[]; say: (s: string, k?: 'ok' | 'warn') => void; onClose: () => void }) {
  const [data, setData] = useState<{ held: HeldDnc[]; lifts: Lift[] } | null>(LIVE ? null : { held: demo, lifts: [] });
  const [err, setErr] = useState('');
  const [asking, setAsking] = useState('');
  const [why, setWhy] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (LIVE) reviewDnc().then(setData).catch(e => setErr((e as Error).message)); }, []);
  const nameOf = (id: string) => agents.find(a => a.id === id)?.name ?? id;
  const keyOf = (h: HeldDnc) => `${h.agent}|${h.contact.id}`;
  const clear = async (h: HeldDnc) => {
    const reason = why.trim(); if (!reason || busy) return;
    setBusy(true); setErr('');
    try {
      const { still } = await liftOnServer(h.agent, h.contact.id, reason), c = h.contact, at = Date.now();
      if (h.agent === here) onHere(c.id, { byName, reason });
      else {
        const blank = { sales: [], noSales: [] };
        sendLater(h.agent, diffState({ contacts: [c], log: [], ...blank }, { contacts: [liftDnc(c, { at, tz: TZ, byName, reason })], log: [offEvent(c, at)], ...blank }), [],
          failed => { if (failed) say(`Cleared, but ${nameOf(h.agent)}’s screen hasn’t been told yet. Leave this page open.`, 'warn'); });
      }
      setData(x => x && { held: x.held.filter(o => o !== h), lifts: [{ at, agent: h.agent, contactId: c.id, name: `${c.first} ${c.last}`.trim(), list: c.list, nums: numbersOn(c), markedAt: dncSince(c), by: '', byName, admin: true, reason }, ...x.lifts] });
      setAsking(''); setWhy('');
      say(`${c.first} ${c.last} is off Do Not Call.${still.length ? ` ${still.map(n => fmtPhone(n)).join(', ')} stays blocked: another contact has it on Do Not Call.` : ''}`, still.length ? 'warn' : 'ok');
    } catch (e) { setErr((e as Error).message); }
    setBusy(false);
  };
  return <Dialog wide title="Do Not Call on agents’ lists" onClose={onClose}>
    <p className="hint">A new mark stays with the agent for 3 days, then comes to this library. Hardcards and POS clients stay on the agent’s list until you clear them. A STOP text is separate and keeps texts blocked.</p>
    {err && <p role="alert"><b>{err}</b></p>}
    {!data ? !err && <p className="muted">Loading…</p> : <>
      {!data.held.length && <p className="muted">Nobody is on Do Not Call on an agent’s list.</p>}
      {!!data.held.length && <div className="dncscroll"><table className="dnctbl"><thead><tr><th>Contact</th><th>Agent</th><th>List</th><th>Marked</th><th /></tr></thead><tbody>
        {data.held.map(h => { const at = dncSince(h.contact); return <tr key={keyOf(h)}>
          <td className="strong">{h.contact.first} {h.contact.last}</td><td>{nameOf(h.agent)}</td><td>{h.contact.list}</td>
          <td>{at ? mdTime(at, TZ) : 'Before 1/1'}{h.contact.dncMark && h.contact.dncMark.by !== h.agent ? ` by ${nameOf(h.contact.dncMark.by)}` : ''}</td>
          <td>{asking !== keyOf(h) ? <button className="btn sm" onClick={() => { setAsking(keyOf(h)); setWhy(''); setErr(''); }}>Clear</button>
            : <span className="dncwhy"><input autoFocus maxLength={200} aria-label="Why it is being cleared" placeholder="Short reason" value={why} onChange={e => setWhy(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') void clear(h); }} />
              <button className="btn sm primary" disabled={!why.trim() || busy} onClick={() => void clear(h)}>{busy ? 'Saving…' : 'Clear'}</button><button className="linkish" onClick={() => setAsking('')}>Cancel</button></span>}</td>
        </tr>; })}</tbody></table></div>}
      {!!data.lifts.length && <><h3>Taken off Do Not Call</h3><ul className="dnclog">{data.lifts.map(l => <li key={`${l.agent}|${l.contactId}|${l.at}`}><b>{l.name}</b> ({nameOf(l.agent)}) by {l.byName}, {mdTime(l.at, TZ)}: {l.reason}</li>)}</ul></>}
    </>}
    <div style={{ marginTop: 14 }}><button className="btn" onClick={onClose}>Close</button></div>
  </Dialog>;
}
