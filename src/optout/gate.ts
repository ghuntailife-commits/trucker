// One call at a time waits here while Do Not Call is checked (George, 2026-12-22). A call that can't be checked is not
// placed, and never places itself later: only the agent's own Try again starts it. Pure, tested in test/optOutGate.test.ts.
export type Answer = 'ok' | 'blocked' | 'unknown';
export interface Ask {
  num: string;
  /** still wanted when the answer comes: no other call going or ringing in, auto-dial still on if it asked */
  wanted: () => boolean;
  place: () => void;
  refused: (why: 'blocked' | 'unknown') => void;
}
export function callGate(check: (num: string) => Promise<Answer>, onChecking: (num: string | null) => void) {
  let turn = 0, busy: string | null = null;
  const set = (n: string | null) => { busy = n; onChecking(n); };
  return {
    /** Drops a call still being checked: the agent moved on. */
    cancel: () => { turn++; if (busy) set(null); },
    async ask(a: Ask) {
      if (busy === a.num) return;   // a second press while it is being checked
      const mine = ++turn;
      set(a.num);
      const answer = await check(a.num).catch((): Answer => 'unknown');
      if (mine !== turn) return;
      set(null);
      if (answer !== 'ok') a.refused(answer);
      else if (a.wanted()) a.place();
    },
  };
}
