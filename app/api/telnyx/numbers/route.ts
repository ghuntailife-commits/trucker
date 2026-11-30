// Settings > Telnyx > Get Telnyx numbers (George, 2026-11-30: "buy the numbers for me like we were doing with Twilio").
// search: one available local voice number per area code. buy: orders them (at most 20 at a time), points them at
// Dispatch's numbers app, and adds them to the setup so calls start using them.
import { NextResponse } from 'next/server';
import { adminDb, whoIsCalling } from '../../../../src/live/server';
import { readSetup, telnyxApi } from '../../../../src/telnyx/server';
import { e164, telnyxEnv } from '../../../../src/telnyx/telnyx';

export const maxDuration = 60;

export async function POST(req: Request) {
  try {
    if (!telnyxEnv()) return NextResponse.json({ error: 'Telnyx is not set up on Vercel yet.' }, { status: 400 });
    const db = adminDb();
    const me = await whoIsCalling(db, req.headers.get('authorization'));
    if ('error' in me) return NextResponse.json({ error: me.error }, { status: 401 });
    if (me.role !== 'admin') return NextResponse.json({ error: 'Only an admin can buy numbers.' }, { status: 403 });
    const setup = await readSetup(db);
    if (!setup) return NextResponse.json({ error: 'Press Set up Telnyx first.' }, { status: 400 });
    const b = await req.json().catch(() => ({})) as { action?: string; areaCodes?: string[]; numbers?: string[] };

    if (b.action === 'search') {
      const codes = [...new Set((b.areaCodes ?? []).filter(c => /^[2-9]\d\d$/.test(c)))].slice(0, 25);
      // One at a time with a short pause: Telnyx refuses quick bursts of searches ("Too many requests").
      const wait = (ms: number) => new Promise(r => setTimeout(r, ms));
      const one = async (code: string) => {
        const q = `filter[country_code]=US&filter[national_destination_code]=${code}&filter[phone_number_type]=local&filter[features][]=voice&filter[limit]=1&filter[exclude_held_numbers]=true`;
        for (let tries = 0; ; tries++) {
          try {
            const { data } = await telnyxApi<{ data: { phone_number: string; cost_information?: { monthly_cost?: string; upfront_cost?: string } }[] }>(`/available_phone_numbers?${q}`);
            const n = data?.[0];
            return n ? { areaCode: code, phone: n.phone_number, monthly: Number(n.cost_information?.monthly_cost ?? 1) || 1, upfront: Number(n.cost_information?.upfront_cost ?? 1) || 1 }
              : { areaCode: code, phone: '', monthly: 0, upfront: 0 };
          } catch (e) {
            const m = (e as Error).message;
            if (/too many requests/i.test(m) && tries < 3) { await wait(1500 * (tries + 1)); continue; }
            if (/no numbers found/i.test(m)) return { areaCode: code, phone: '', monthly: 0, upfront: 0 };
            return { areaCode: code, phone: '', monthly: 0, upfront: 0, error: m };
          }
        }
      };
      const found = [];
      for (const code of codes) { found.push(await one(code)); await wait(400); }
      return NextResponse.json({ found });
    }

    if (b.action === 'buy') {
      const nums = [...new Set((b.numbers ?? []).map(e164).filter(Boolean))];
      if (!nums.length) return NextResponse.json({ error: 'No numbers to buy.' }, { status: 400 });
      if (nums.length > 20) return NextResponse.json({ error: 'At most 20 numbers at a time.' }, { status: 400 });
      const { data } = await telnyxApi<{ data: { id: string; status?: string; phone_numbers?: { phone_number: string }[] } }>('/number_orders',
        { body: { phone_numbers: nums.map(phone_number => ({ phone_number })), connection_id: setup.appId, customer_reference: 'Dispatch' } });
      const got = (data.phone_numbers ?? []).map(p => p.phone_number).filter(Boolean);
      const ordered = got.length ? got : nums;
      const next = { ...setup, numbers: [...new Set([...setup.numbers, ...ordered])] };
      const { error } = await db.from('kv').upsert({ key: 'dispatch-telnyx', part: 'setup', owner: 'george', value: next, updated_at: new Date().toISOString() }, { onConflict: 'key,part' });
      if (error) return NextResponse.json({ error: `Bought, but Dispatch could not save the list: ${error.message}. Press Set up again.` }, { status: 500 });
      return NextResponse.json({ ordered, status: data.status ?? 'pending', numbers: next.numbers });
    }
    return NextResponse.json({ error: 'Unknown action' }, { status: 400 });
  } catch (e) { return NextResponse.json({ error: (e as Error).message }, { status: 500 }); }
}
