'use client';
// The AI policy brief for a POS household (src/pos/brief.ts): written on request, then kept per computer until the
// policies change, so a household is only paid for once.
import { useCallback, useEffect, useState } from 'react';
import { db, LIVE } from './supabase';
import type { Contact } from '../rules/types';
import { policyCodes, policyFacts, posBriefKey, type PosBrief } from '../pos/brief';

const LS = 'dispatch-pos-briefs';
const read = (): Record<string, PosBrief> => { try { return JSON.parse(localStorage.getItem(LS) ?? '{}'); } catch { return {}; } };
const keep = (k: string, b: PosBrief) => { try { const all = read(); all[k] = b; const ks = Object.keys(all); for (const x of ks.slice(0, Math.max(0, ks.length - 200))) delete all[x]; localStorage.setItem(LS, JSON.stringify(all)); } catch { /* */ } };

export function usePosBrief(c: Contact) {
  const k = posBriefKey(c);
  const [st, setSt] = useState<{ k: string; b: PosBrief | null; busy: boolean; err: string }>({ k, b: read()[k] ?? null, busy: false, err: '' });
  useEffect(() => { setSt({ k, b: read()[k] ?? null, busy: false, err: '' }); }, [k]);
  const make = useCallback(async () => {
    if (!LIVE) { setSt(s => ({ ...s, err: 'The AI brief works on the live site (this is the demo).' })); return; }
    setSt(s => ({ ...s, busy: true, err: '' }));
    try {
      const { data } = await db().auth.getSession();
      const token = data.session?.access_token;
      const r = await fetch('/api/pos/brief', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ facts: policyFacts(c), codes: policyCodes(c) }) });
      const j = await r.json().catch(() => ({}));
      if (r.ok && j.brief) { keep(k, j.brief); setSt({ k, b: j.brief, busy: false, err: '' }); }
      else setSt(s => ({ ...s, busy: false, err: j.error || 'No brief came back. Try again.' }));
    } catch (e) { setSt(s => ({ ...s, busy: false, err: (e as Error).message })); }
  }, [c, k]);
  return { ...(st.k === k ? st : { k, b: null, busy: false, err: '' }), make };
}
