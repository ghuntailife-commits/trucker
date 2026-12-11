// Reading one presentation transcript with Claude and saving it with the others (type meet.presentation), for
// transcripts that don't come from Google Meet: Zoom cloud recordings and transcripts an agent uploads (George,
// 2026-12-07). Same prompt, tool and saved shape as /api/meet/sync, so Coaching, the contact's notes and the emails
// read them the same way. The row id is "meet:<eventId>", so "Wrong contact?" and "Not a presentation" work too.
import { PRES_PROMPT, PRES_TOOL, PRES_TYPE, nameFromNote, personByName, readPresTool, type Person } from './present';
import { aiClient } from '../ai/spend';
import { MEET_TEXT_KEY } from '../coach/search';
import type { adminDb } from '../live/server';

type Db = ReturnType<typeof adminDb>;
export interface PresSource { eventId: string; at: number; title: string; text: string; source: 'Zoom' | 'Upload'; doc?: string; docTitle?: string }
export type ReadResult = { saved: true; contactId: string | null } | { saved: false; why: string; notPresentation?: true };

/** who: the contact picked or matched by time (null = unknown); pinned: the agent picked it, so a name said on the call doesn't move it. */
export async function readAndSave(db: Db, agent: string, src: PresSource, who: Person | null, people: Person[], pinned = false): Promise<ReadResult> {
  const text = src.text.trim();
  if (text.length < 200) return { saved: false, why: `The transcript is almost empty (${text.length} characters).` };
  if (!process.env.ANTHROPIC_API_KEY) return { saved: false, why: 'ANTHROPIC_API_KEY is not set on Vercel.' };
  const id = `meet:${src.eventId}`;
  await db.from('kv').upsert({ key: MEET_TEXT_KEY(agent), part: id, owner: agent, value: { t: text.slice(0, 300_000) }, updated_at: new Date().toISOString() }, { onConflict: 'key,part' });
  const msg = await aiClient('Meet summaries', agent).messages.create({ model: 'claude-sonnet-5-5', max_tokens: 14000, output_config: { effort: 'medium' },
    system: `${PRES_PROMPT}\nAlways answer by calling the save_presentation tool exactly once.`,
    tools: [PRES_TOOL], tool_choice: { type: 'auto' },
    messages: [{ role: 'user', content: `Presentation transcript (${src.source === 'Zoom' ? 'Zoom recording' : 'uploaded by the agent'}: ${src.title}):\n\n${text.slice(0, 150_000)}\n\nSave it with the save_presentation tool.` }] });
  const read = readPresTool((msg.content.find(b => b.type === 'tool_use') as { input: unknown } | undefined)?.input);
  if (!read) return { saved: false, why: `Claude's notes didn't come back (${msg.stop_reason}). Try again.` };
  if (read.notPresentation) { await db.from('quo_events').delete().eq('id', id).eq('agent_id', agent); return { saved: false, why: 'Claude read it as not a presentation.', notPresentation: true }; }
  const named = !pinned ? personByName(read.tags.clientName || nameFromNote(read.note), people) : null;
  const to = named ?? who;
  const { error } = await db.from('quo_events').upsert({ id, agent_id: agent, type: PRES_TYPE, call_id: null, phone: to?.p ?? '',
    at: new Date(src.at).toISOString(), applied: !to?.id, ai_note: read.note, ai_tags: read.tags,
    payload: { source: src.source, title: src.title, eventId: src.eventId, contactId: to?.id ?? null, ...(named && named.id !== who?.id ? { matchedBy: 'name', slotContact: who?.id ?? null } : {}),
      doc: src.doc ?? '', docTitle: src.docTitle ?? '' } });
  if (error) return { saved: false, why: error.message };
  return { saved: true, contactId: to?.id ?? null };
}
