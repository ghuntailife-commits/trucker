import { afterEach, describe, expect, it, vi } from 'vitest';
import { POST } from '../app/api/production-pilot/route';

const auth = vi.hoisted(() => ({ who: vi.fn(), store: vi.fn() }));
vi.mock('../src/live/server', () => ({ adminDb: () => ({}), whoIsCalling: auth.who }));
vi.mock('../src/productionPilot/server', () => ({ supabaseStore: auth.store }));

const send = (viewing: string, body: unknown) => POST(new Request('https://dispatch.invalid/api/production-pilot', {
  method: 'POST', headers: {'x-dispatch-viewing':viewing}, body:JSON.stringify(body),
}));
afterEach(()=>{ vi.unstubAllEnvs(); vi.clearAllMocks(); });

describe('real Production route and mocked owner authentication',()=>{
  it('switch off and unauthorized clients cannot reach any ICM operation', async()=>{
    vi.stubEnv('PRODUCTION_PILOT','off');
    expect((await send('george',{action:'icmReady'})).status).toBe(404);
    expect(auth.who).not.toHaveBeenCalled();
    vi.stubEnv('PRODUCTION_PILOT','on');
    for (const action of ['icmReady','icmIdentity','icmMTD','icmArchive','icmArchiveWeekly','saveRelease']) {
      auth.who.mockResolvedValue({error:'missing'});
      expect((await send('george',{action})).status).toBe(401);
      auth.who.mockResolvedValue({role:'admin',agentId:'other-admin'});
      expect((await send('george',{action})).status).toBe(403);
      auth.who.mockResolvedValue({role:'admin',agentId:'george'});
      expect((await send('other-agent',{action})).status).toBe(403);
    }
    expect(auth.store).not.toHaveBeenCalled();
  });
  it('requires configured private payee and emits no financial data from setup or matching',async()=>{
    auth.who.mockResolvedValue({role:'admin',agentId:'george'});
    vi.stubEnv('PRODUCTION_PILOT','on');
    vi.stubEnv('PRODUCTION_ICM_PAYEE_ID','');
    expect((await send('george',{action:'icmReady'})).status).toBe(403);
    vi.stubEnv('PRODUCTION_ICM_PAYEE_ID','EXAMPLE-34');
    const a=await send('george',{action:'icmReady'});
    expect(a.status).toBe(200);expect(a.headers.get('Cache-Control')).toContain('no-store');
    expect(await a.json()).toEqual({state:'ready'});
    expect(await (await send('george',{action:'icmIdentity',payee:'EXAMPLE-34'})).json()).toEqual({state:'matched'});
    expect((await send('george',{action:'icmIdentity',payee:'EXAMPLE-43'})).status).toBe(403);
    expect((await send('george',{action:'icmMTD',report:{}})).status).toBe(422);
  });
});
