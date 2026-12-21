// Presentation coaching from Google Meet (George, 2026-11-27). Looks at the agent's calendar for the last 14 days,
// finds events with a Meet transcript (or Gemini notes) attached, matches each to a contact the agent's screen sent,
// has Claude read it, and saves the result with the Quo events (type meet.presentation) so the contact's notes,
// Coaching and the Playbook pick it up. Events that match no contact are left alone (they may be team meetings).
// Needs the Google permission to read Meet files (drive.meet.readonly): agents connected before it reconnect once.
import { NextResponse } from 'next/server';
import Anthropic from '@anthropic-ai/sdk';
import { adminDb, whoIsCalling, mayActFor } from '../../../../src/live/server';
import { accessToken } from '../../../../src/calendar/google';
import { PRES_PROMPT, PRES_TOOL, PRES_TYPE, docPerson, docTitleBase, presNote, type PresTags, guessPerson, matchEvent, meetDocs, nameFromNote, notAPresentation, pairLooseDocs, personByName, personInText, readPresTool, type CalEvent, type DriveDoc, type Person } from '../../../../src/meet/present';
import { aiClient } from '../../../../src/ai/spend';
import { MEET_TEXT_KEY } from '../../../../src/coach/search';

export const maxDuration = 300;
const DAY = 86_400_000, PER_RUN = 2;

const squash = (t: string) => t.toLowerCase().replace(/[^a-z0-9]+/g, '');

export async function POST(req: Request) {
  try {
    const db = adminDb();
    const me = await whoIsCalling(db, req.headers.get('authorization'));
    if ('error' in me) return NextResponse.json({ error: me.error }, { status: 401 });
    const { agent, people, days, assign } = await req.json() as { agent: string; people: Person[]; days?: number; assign?: { eventId: string; contact: Person | 'skip' } };
    if (!(await mayActFor(db, me, agent))) return NextResponse.json({ error: 'Not yours.' }, { status: 403 });
    // the agent's own choices of which contact an event is for ("skip" = not a presentation), by Google event id
    const PINS = `dispatch-meet-pins-${agent}`;
    const { data: pinRow } = await db.from('kv').select('value').eq('key', PINS).eq('part', 'all').maybeSingle();
    const pins = (pinRow?.value as Record<string, Person | 'skip'> | undefined) ?? {};
    // Claude's own "not a presentation" calls, with the Meet files it read: a fuller file arriving later is read again
    // (George, 2026-12-02: an 11-second transcript got the 3 PM presentation skipped before Gemini's notes came in)
    const { data: autoRow } = await db.from('kv').select('value').eq('key', PINS).eq('part', 'auto').maybeSingle();
    const auto = (autoRow?.value as Record<string, string[]> | undefined) ?? {};
    const saveAuto = () => db.from('kv').upsert({ key: PINS, part: 'auto', owner: agent, value: auto, updated_at: new Date().toISOString() });
    const autoSkipped = (e: CalEvent) => { const read = auto[e.id]; return !!read && meetDocs(e).every(d => read.includes(d.fileId ?? '')); };
    if (assign) {
      pins[assign.eventId] = assign.contact;
      await db.from('kv').upsert({ key: PINS, part: 'all', owner: agent, value: pins, updated_at: new Date().toISOString() });
      const id = `meet:${assign.eventId}`;
      if (assign.contact === 'skip') await db.from('quo_events').delete().eq('id', id).eq('agent_id', agent);
      else {
        // already read for the wrong contact: move it, and put the notes on the right contact
        const { data: row } = await db.from('quo_events').select('payload').eq('id', id).eq('agent_id', agent).maybeSingle();
        if (row) await db.from('quo_events').update({ phone: assign.contact.p, applied: false, payload: { ...(row.payload as object), contactId: assign.contact.id } }).eq('id', id);
      }
      return NextResponse.json({ ok: true });
    }
    const { data: tok } = await db.from('google_tokens').select('refresh_token').eq('agent_id', agent).maybeSingle();
    if (!tok?.refresh_token) return NextResponse.json({ connected: false });
    let token: string;
    try { token = await accessToken(tok.refresh_token); } catch (e) {
      return NextResponse.json((e as Error).message === 'RECONNECT' ? { connected: false, reconnect: true } : { error: (e as Error).message });
    }
    const now = Date.now();
    // every calendar she can see and edit, not just the main one (George, 2026-11-27: Gracie's are on an "APPOINTMENTS" calendar)
    const cl = await fetch('https://www.googleapis.com/calendar/v3/users/me/calendarList?minAccessRole=writer&fields=items(id,summary)', { headers: { Authorization: `Bearer ${token}` } });
    if (cl.status === 403 && /insufficient|scope/i.test(await cl.clone().text())) return NextResponse.json({ connected: true, reconnect: true, needs: 'calendars' });
    const cals = cl.ok ? ((await cl.json()) as { items?: { id: string }[] }).items?.map(c => c.id) ?? ['primary'] : ['primary'];
    const events: CalEvent[] = [];
    const allLive: CalEvent[] = [];
    const seenCodes = new Set<string>();
    let loose = -1;   // Meet files on no event (for checking: -1 = Drive didn't answer)
    for (const cal of cals.length ? cals : ['primary']) {
    let page: string | undefined;
    do {
      const q = new URLSearchParams({ timeMin: new Date(now - Math.min(365, Math.max(1, days ?? 14)) * DAY).toISOString(), timeMax: new Date(now).toISOString(), singleEvents: 'true', maxResults: '250',
        fields: 'nextPageToken,items(id,status,summary,description,start,end,attachments,extendedProperties,hangoutLink)', ...(page ? { pageToken: page } : {}) });
      const r = await fetch(`https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(cal)}/events?${q}`, { headers: { Authorization: `Bearer ${token}` } });
      if (!r.ok) { if (cal === 'primary' || cals[0] === cal) return NextResponse.json({ error: `Google Calendar said ${r.status}: ${(await r.text()).slice(0, 200)}` }); break; }
      const j = await r.json() as { items?: (CalEvent & { status?: string })[]; nextPageToken?: string };
      const live = (j.items ?? []).filter(e => e.status !== 'cancelled');
      events.push(...live.filter(e => meetDocs(e).length));
      allLive.push(...live);
      // Google doesn't always attach the transcript to the event (George, 2026-11-27: Philip's call). For recent events
      // with a Meet link and nothing attached, look for the transcript by the meeting code ("pnk-nist-fnd (date) - Transcript").
      for (const e of live.filter(x => !meetDocs(x).length && x.hangoutLink && Date.parse(x.start?.dateTime ?? '') > now - 14 * DAY).slice(-30)) {
        const code = /meet\.google\.com\/([a-z]{3}-[a-z]{4}-[a-z]{3})/.exec(e.hangoutLink ?? '')?.[1];
        if (!code || seenCodes.has(code)) continue;
        seenCodes.add(code);
        const fq = new URLSearchParams({ q: `name contains '${code}' and mimeType = 'application/vnd.google-apps.document' and trashed = false`, fields: 'files(id,name,mimeType)', pageSize: '5' });
        const fr = await fetch(`https://www.googleapis.com/drive/v3/files?${fq}`, { headers: { Authorization: `Bearer ${token}` } });
        if (!fr.ok) continue;
        const files = ((await fr.json()) as { files?: { id: string; name: string; mimeType: string }[] }).files ?? [];
        const found = files.map(f => ({ fileId: f.id, title: f.name, mimeType: f.mimeType }));
        if (found.length) { e.attachments = found; if (meetDocs(e).length) events.push(e); }
      }
      page = j.nextPageToken;
    } while (page && events.length < 1000);
    }
    // Meet files on no event (an instant meeting with the link texted, George 2026-11-30): pair them with the appointment
    // that starts closest, else list them so the agent picks the contact. "Check now" looks back a year, so transcripts in a
    // Drive folder someone shared with the agent are found too (George, 2026-12-02: Austin's sit in another Google account)
    {
      const fq = new URLSearchParams({ q: `mimeType = 'application/vnd.google-apps.document' and trashed = false and createdTime > '${new Date(now - Math.min(365, Math.max(14, days ?? 14)) * DAY).toISOString().replace(/\.\d+Z$/, 'Z')}'`,
        fields: 'files(id,name,createdTime)', pageSize: '1000', orderBy: 'createdTime desc' });
      // Drive's "name contains" only matches the start of a name, so the Meet files are picked out here by name
      const fr = await fetch(`https://www.googleapis.com/drive/v3/files?${fq}`, { headers: { Authorization: `Bearer ${token}` } });
      if (fr.ok) {
        const docs = (((await fr.json()) as { files?: DriveDoc[] }).files ?? []).filter(d => /transcript|notes by gemini/i.test(d.name));
        const attached = new Set(events.flatMap(e => (e.attachments ?? []).map(a => a.fileId ?? '')));
        const candidates = [...new Map(allLive.map(e => [e.id, e])).values()];
        // a Meet file already read for one event stays with it: the closest appointment can come out differently from
        // run to run (two Cameron Lewis events at 3 PM, George 2026-12-02), which read the same presentation twice
        const { data: savedDocs } = await db.from('quo_events').select('id,payload').eq('agent_id', agent).eq('type', PRES_TYPE).limit(3000);
        const docOwner = new Map<string, string>();
        for (const r of savedDocs ?? []) { const f = /\/d\/([^/]+)/.exec(String((r.payload as { doc?: string } | null)?.doc ?? ''))?.[1]; if (f) docOwner.set(f, String(r.id).replace(/^meet:/, '')); }
        const paired = pairLooseDocs(docs, candidates, attached, e => !!matchEvent(e, people ?? []), e => matchEvent(e, people ?? [])?.id ?? null)
          .filter(e => !meetDocs(e).some(d => { const o = docOwner.get(d.fileId ?? ''); return o && o !== e.id; }));
        loose = paired.length;
        for (const e of paired) events.push(e);
      }
    }
    // the same meeting can sit on two calendars: keep one
    const uniq = new Map(events.map(e => [e.id, e])); events.length = 0; events.push(...uniq.values());

    // not on this Dispatch but clearly a presentation (phone or a person's name as the title): still read it, for coaching (George, 2026-11-27)
    const found = events.filter(e => pins[e.id] !== 'skip' && !autoSkipped(e)).map(e => ({ e, who: (pins[e.id] as Person | undefined) ?? matchEvent(e, people ?? []) ?? (e.id.startsWith('doc-') ? null : guessPerson(e)) }));
    // no contact from the calendar: look for a contact's name in the transcript itself (George, 2026-12-15), a few per run.
    // Each file set is scanned once (kv part 'scan'); a new file on the event (Gemini's notes arriving later) scans again.
    if (people?.length) {
      const { data: scanRow } = await db.from('kv').select('value').eq('key', PINS).eq('part', 'scan').maybeSingle();
      const scan = (scanRow?.value as Record<string, string[]> | undefined) ?? {};
      const me2 = await db.from('people').select('name').eq('agent_id', agent).maybeSingle().then(r => (r.data?.name as string | undefined) ?? '', () => '');
      let looked = 0, pinned = false;
      for (const f of found) {
        if (f.who || looked >= 6) continue;
        const files = meetDocs(f.e).map(d => d.fileId ?? '').filter(Boolean);
        if (!files.length || files.every(id => (scan[f.e.id] ?? []).includes(id))) continue;
        looked++;
        let text = '';
        for (const id of files.slice(0, 3)) {
          const rr = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(id)}/export?mimeType=text/plain`, { headers: { Authorization: `Bearer ${token}` } });
          if (rr.ok) text += '\n' + (await rr.text());
        }
        scan[f.e.id] = files;
        const hit = text ? personInText(text, people, [me2, agent]) : null;
        if (hit) { f.who = hit; pins[f.e.id] = hit; pinned = true; }
      }
      if (looked) await db.from('kv').upsert({ key: PINS, part: 'scan', owner: agent, value: scan, updated_at: new Date().toISOString() }, { onConflict: 'key,part' });
      if (pinned) await db.from('kv').upsert({ key: PINS, part: 'all', owner: agent, value: pins, updated_at: new Date().toISOString() }, { onConflict: 'key,part' });
    }
    const matched = found.filter(f => f.who);
    const unmatched = found.filter(f => !f.who).map(f => ({ eventId: f.e.id, title: f.e.summary ?? '(no title)', at: Date.parse(f.e.start?.dateTime ?? `${f.e.start?.date}T12:00:00Z`) }))
      .sort((a, b) => b.at - a.at).slice(0, 40);
    const ids = matched.map(f => `meet:${f.e.id}`);
    const { data: have } = ids.length ? await db.from('quo_events').select('id,ai_tags,ai_note,payload').in('id', ids) : { data: [] };
    // ones read before that turned out not to be presentations: dropped, and not read again (George, 2026-11-30)
    const notPres = ((have ?? []) as { id: string; ai_note: string | null; ai_tags: unknown }[]).filter(h => notAPresentation(h.ai_note ?? '', h.ai_tags as never)).map(h => h.id);
    // a dated "phone" guessed from an instant meeting's name (built 2026-11-30 earlier the same day) was never a contact
    const saved0 = new Set(((have ?? []) as { id: string }[]).map(h => h.id));
    for (const f of found) if (f.e.id.startsWith('doc-') && saved0.has(`meet:${f.e.id}`) && !pins[f.e.id] && !matchEvent(f.e, people ?? [])) notPres.push(`meet:${f.e.id}`);
    if (notPres.length) {
      for (const id of notPres) { const eid = id.replace(/^meet:/, ''); auto[eid] = meetDocs(events.find(x => x.id === eid) ?? { id: eid }).map(d => d.fileId ?? ''); }
      await saveAuto();
      await db.from('quo_events').delete().in('id', notPres).eq('agent_id', agent);
      const gone = new Set(notPres);
      for (let i = matched.length - 1; i >= 0; i--) if (gone.has(`meet:${matched[i].e.id}`)) matched.splice(i, 1);
    }
    // read before but Claude's answer didn't save (George, 2026-11-27: Philip): try again, up to 3 times
    const tries = new Map(((have ?? []) as { id: string; ai_tags: unknown; payload: { tries?: number } | null }[]).map(h => [h.id, (h.ai_tags as { v?: number } | null)?.v === 2 ? 99 : h.ai_tags ? ((h.payload as { rescore?: number } | null)?.rescore ? 99 : 0) : h.payload?.tries ?? 1]));   // read before the scorecard (2026-12-02): read again
    const done = new Set([...tries].filter(([, n]) => n >= 3).map(([id]) => id));
    // newest first, so a presentation from today isn't stuck behind a year of older recordings (George, 2026-11-27: Philip)
    const startOf = (e: CalEvent) => Date.parse(e.start?.dateTime ?? `${e.start?.date}T12:00:00Z`) || 0;
    const todo = matched.filter(f => !done.has(`meet:${f.e.id}`)).sort((a, b) => startOf(b.e) - startOf(a.e));
    // presentations read before full transcripts were kept (George, 2026-12-02): fetch their text again, no Claude needed
    {
      const { data: kept } = await db.from('kv').select('part').eq('key', MEET_TEXT_KEY(agent)).limit(5000);
      const have2 = new Set((kept ?? []).map(k => k.part as string));
      const old = matched.filter(f => done.has(`meet:${f.e.id}`) && !have2.has(`meet:${f.e.id}`)).slice(0, 40);
      for (const { e } of old) {
        const doc = meetDocs(e)[0];
        if (!doc?.fileId) continue;
        const r = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(doc.fileId)}/export?mimeType=text/plain`, { headers: { Authorization: `Bearer ${token}` } });
        if (r.ok) await saveText(db, agent, `meet:${e.id}`, (await r.text()).trim());
      }
    }
    // presentations already read: put each on the contact whose name was said on it, when the time slot picked another
    // (George, 2026-12-05: "go from the name said in the transcripts"). The agent's own picks (Wrong contact?) stay.
    const moved: { eventId: string; contact: Person; from: { phone: string; at: number }; note?: string }[] = [];
    if (people?.length) {
      const { data: mine } = await db.from('quo_events').select('id,phone,at,ai_note,ai_tags,payload').eq('agent_id', agent).eq('type', PRES_TYPE)
        .gte('at', new Date(now - 180 * DAY).toISOString()).limit(2000);
      for (const r of (mine ?? []) as { id: string; phone: string | null; at: string; ai_note: string | null; ai_tags: { clientName?: string } | null; payload: Record<string, unknown> | null }[]) {
        const eventId = r.id.replace(/^meet:/, '');
        if (pins[eventId]) continue;
        // the Meet file's own name (the appointment it was held from) wins over the time slot it was paired by
        // (George, 2026-12-21: Tony Mathews's presentation on Erik Morris's 4 PM no-show)
        // only for a file held from ANOTHER appointment: a file on its own event says nothing the slot didn't, and the
        // name said on the call stays in charge there (Mass Ndao on Nelson Shendow's appointment)
        const docTitle = String(r.payload?.docTitle ?? ''), fromOther = !!docTitle && squash(docTitleBase(docTitle)) !== squash(String(r.payload?.title ?? ''));
        const byDoc = fromOther ? docPerson(docTitle, people) : null;
        const hit = byDoc ?? personByName(r.ai_tags?.clientName || nameFromNote(r.ai_note ?? ''), people);
        if (!hit || hit.id === r.payload?.contactId) continue;
        await db.from('quo_events').update({ phone: hit.p, applied: false, payload: { ...(r.payload ?? {}), contactId: hit.id, matchedBy: byDoc ? 'doc title' : 'name', slotContact: r.payload?.contactId ?? null } }).eq('id', r.id);
        // the note line it left on the wrong contact comes off with it
        moved.push({ eventId, contact: hit, from: { phone: r.phone ?? '', at: Date.parse(r.at) }, note: presNote(r.ai_note ?? '', Array.isArray((r.ai_tags as { whyNot?: unknown } | null)?.whyNot) ? r.ai_tags as unknown as PresTags : null) });
      }
    }
    if (!todo.length) return NextResponse.json({ connected: true, saved: 0, waiting: 0, found: events.length, loose, unmatched, done: matched.length, moved });
    if (!process.env.ANTHROPIC_API_KEY) return NextResponse.json({ error: 'ANTHROPIC_API_KEY is not set on Vercel.' });

    const client = aiClient('Meet summaries', agent);
    let saved = 0;
    const skipped: { title: string; why: string }[] = [];   // shown on the Presentations page, so a stuck one says why
    for (const { e, who } of todo.slice(0, PER_RUN)) {
      // read every Meet file on it and use the fullest: a transcript can stop after seconds while Gemini's notes have it all
      let doc = meetDocs(e)[0], r: Response | null = null, text = '';
      for (const d of meetDocs(e).slice(0, 4)) {
        const rr = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(d.fileId!)}/export?mimeType=text/plain`, { headers: { Authorization: `Bearer ${token}` } });
        if (!rr.ok) { r ??= rr; continue; }
        const t = (await rr.text()).trim();
        if (t.length > text.length) { text = t; doc = d; }
      }
      if (!text && r) {
      if (r.status === 403 || r.status === 401) {
        const t = await r.text();
        // Meet's own permission doesn't always cover the transcript file (George, 2026-11-27: Philip): reconnect with Drive read access
        if (/insufficient|scope|permission|not granted/i.test(t)) return NextResponse.json({ connected: true, reconnect: true, needs: 'meet', saved });
        if (/has not been used|disabled/i.test(t)) return NextResponse.json({ error: 'Turn on the Google Drive API in Google Cloud (APIs & Services > Library > Google Drive API > Enable).', saved });
        skipped.push({ title: e.summary ?? '', why: `Google wouldn't open the transcript (${r.status}): ${t.slice(0, 160)}` });
        continue;
      }
      skipped.push({ title: e.summary ?? '', why: `Google said ${r.status} opening the transcript: ${(await r.text()).slice(0, 160)}` }); continue;
      }
      if (text.length < 200) { skipped.push({ title: e.summary ?? '', why: `The transcript is almost empty (${text.length} characters).` }); continue; }
      await saveText(db, agent, `meet:${e.id}`, text);   // kept whole, for searching transcripts (George, 2026-12-02)
      // a long presentation's notes can run past 6,000 tokens, which cut the answer off (George, 2026-11-27: Philip)
      const msg = await client.messages.create({ model: 'claude-sonnet-5-5', max_tokens: 14000, output_config: { effort: 'medium' },
        system: `${PRES_PROMPT}\nAlways answer by calling the save_presentation tool exactly once.`,
        tools: [PRES_TOOL], tool_choice: { type: 'auto' },   // Opus 5.5 does not allow a forced tool choice
        messages: [{ role: 'user', content: `${/transcript/i.test(doc.title ?? '') ? 'Presentation transcript' : "Google Meet's notes on the presentation"} (${doc.title}):\n\n${text.slice(0, 150_000)}\n\nSave it with the save_presentation tool.` }] });
      const read = readPresTool((msg.content.find(b => b.type === 'tool_use') as { input: unknown } | undefined)?.input);
      // a presentation read before the scorecard stays, even if this read calls it something else
      if (tries.get(`meet:${e.id}`) === 0 && (read?.notPresentation || !read)) {
        const { data: old } = await db.from('quo_events').select('payload').eq('id', `meet:${e.id}`).maybeSingle();
        await db.from('quo_events').update({ payload: { ...(old?.payload as object ?? {}), rescore: 1 } }).eq('id', `meet:${e.id}`);   // not tried again
        continue;
      }
      if (read?.notPresentation) {   // not kept, and not read again unless a new Meet file shows up on it
        auto[e.id] = meetDocs(e).map(d => d.fileId ?? '');
        await saveAuto();
        await db.from('quo_events').delete().eq('id', `meet:${e.id}`).eq('agent_id', agent);
        continue;
      }
      const got = read;
      // the name said on the call beats the time slot (unless the agent picked the contact)
      const named = got && !pins[e.id] ? personByName(got.tags.clientName || nameFromNote(got.note), people ?? []) : null;
      const who0 = who; const who2 = named ?? who0;
      if (!got) { console.error('meet sync: Claude gave no presentation for', e.id, msg.stop_reason); skipped.push({ title: e.summary ?? '', why: `Claude's notes didn't come back (${msg.stop_reason}). It tries again next check.` }); }
      const tried = (tries.get(`meet:${e.id}`) ?? 0) + (got ? 0 : 1);
      const at = Date.parse(e.start?.dateTime ?? `${e.start?.date}T12:00:00Z`);
      const { error } = await db.from('quo_events').upsert({ id: `meet:${e.id}`, agent_id: agent, type: PRES_TYPE, call_id: null, phone: who2!.p,
        at: new Date(Number.isFinite(at) ? at : now).toISOString(), applied: !got || !who2!.id, ai_note: got?.note ?? '', ai_tags: got?.tags ?? null,
        payload: { source: 'Google Meet', title: e.summary ?? '', eventId: e.id, contactId: who2!.id, ...(named && named.id !== who0?.id ? { matchedBy: 'name', slotContact: who0?.id ?? null } : {}), doc: doc.fileUrl ?? (doc.fileId ? `https://docs.google.com/document/d/${doc.fileId}/edit` : ''), docTitle: doc.title ?? '', ...(got ? {} : { tries: tried }) } });
      if (error) return NextResponse.json({ error: error.message, saved });
      if (got) saved++;   // a transcript Claude could not read is still marked done, so it isn't paid for again every run
    }
    return NextResponse.json({ connected: true, saved, waiting: todo.length - saved, found: events.length, more: todo.length > PER_RUN, unmatched, skipped, moved });
  } catch (e) { return NextResponse.json({ error: (e as Error).message }, { status: 500 }); }
}

/** A presentation's whole transcript, kept for searching (Coaching > Search transcripts). */
async function saveText(db: ReturnType<typeof adminDb>, agent: string, id: string, text: string) {
  if (!text) return;
  await db.from('kv').upsert({ key: MEET_TEXT_KEY(agent), part: id, owner: agent, value: { t: text.slice(0, 300_000) }, updated_at: new Date().toISOString() }, { onConflict: 'key,part' });
}
