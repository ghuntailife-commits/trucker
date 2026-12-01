// Likes and comments on the team's sales (George, 2026-11-30). Each agent writes only their own part of
// kv dispatch-feed-social (owner "shared", so every signed-in agent can read it). See src/team/social.ts.
import { NextResponse } from 'next/server';
import { adminDb, teamSettings, whoIsCalling } from '../../../../src/live/server';
import { applySocial, emptySocial, gifUrl, type Social, type SocialAction } from '../../../../src/team/social';

const KEY = 'dispatch-feed-social';

export async function POST(req: Request) {
  try {
    const db = adminDb();
    const me = await whoIsCalling(db, req.headers.get('authorization'));
    if ('error' in me) return NextResponse.json({ error: me.error }, { status: 401 });
    const a = await req.json() as SocialAction;
    const item = 'item' in a ? String(a.item ?? '').slice(0, 200) : '';
    let act: SocialAction;
    if (a.do === 'like' || a.do === 'unlike') act = { do: a.do, item };
    else if (a.do === 'comment') act = { do: 'comment', item, text: String(a.text ?? ''), id: String(a.id ?? '').replace(/[^\w-]/g, '').slice(0, 40), ...(a.gif ? { gif: gifUrl(String(a.gif)) ?? '' } : {}) };
    else if (a.do === 'uncomment') act = { do: 'uncomment', id: String(a.id ?? '').slice(0, 40) };
    else return NextResponse.json({ error: 'Unknown action.' }, { status: 400 });
    if (act.do !== 'uncomment' && !/^sale:/.test(act.item)) return NextResponse.json({ error: 'That is not a sale.' }, { status: 400 });
    if (act.do === 'comment' && !act.id) return NextResponse.json({ error: 'The comment has no id.' }, { status: 400 });
    if (act.do === 'comment' && 'gif' in act && act.gif === '') return NextResponse.json({ error: 'Only GIFs from GIPHY or Tenor can be posted.' }, { status: 400 });
    const name = (await teamSettings(db))?.agents.find(x => x.id === me.agentId)?.name ?? me.agentId;
    const { data } = await db.from('kv').select('value').eq('key', KEY).eq('part', me.agentId).maybeSingle();
    const next = applySocial({ ...((data?.value as Social | null) ?? emptySocial()), name }, act, Date.now());
    const { error } = await db.from('kv').upsert({ key: KEY, part: me.agentId, owner: 'shared', value: next, updated_at: new Date().toISOString() });
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ ok: true });
  } catch (e) { return NextResponse.json({ error: (e as Error).message }, { status: 500 }); }
}
