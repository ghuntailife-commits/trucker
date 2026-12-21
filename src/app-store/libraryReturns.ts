// Contacts an agent removes from their own list go back to the contact library with their notes and history
// (George, 2026-11-26). The agent can't write the library itself, so they drop them in their own
// "dispatch-libreturn-<agent>" box and the library picks them up the next time George opens it (useLibrary).
import type { Contact } from '../rules/types';
import { LIVE } from '../live/supabase';
import { writeNow } from '../live/kvStore';
import { loadState, saveState } from './store';

export interface Returned { contact: Contact; by: string; byName: string; at: number; reason: string; restUntil?: number }
export const returnKey = (agent: string) => `dispatch-libreturn-${agent}`;

export async function returnToLibrary(agent: string, agentName: string, contacts: Contact[], reason: string | ((c: Contact) => string), now: number, restUntil?: (c: Contact) => number | undefined) {
  const box = (await loadState<{ items: Returned[] }>(returnKey(agent)))?.items ?? [];
  // Await durability before removing contacts. Debounced writes lose back-to-back groups.
  const write = LIVE ? writeNow : saveState;
  await write(returnKey(agent), { items: [...box, ...contacts.map(contact => ({ contact, by: agent, byName: agentName, at: now, reason: typeof reason === "function" ? reason(contact) : reason, ...(restUntil?.(contact) ? { restUntil: restUntil(contact) } : {}) }))] });
}
