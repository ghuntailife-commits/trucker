// The pilot's Supabase side (T-030). Server only. Its two tables are closed to every browser sign-in and to the server key
// too: the server can only go through the checked functions in supabase/proposed/production_pilot.sql.
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Store } from './service';

export type Db = Pick<SupabaseClient, 'rpc' | 'from'>;

export function supabaseStore(db: Db, agent: string): Store {
  const call = async <T>(name: string, args: Record<string, unknown> = {}): Promise<T> => {
    const { data, error } = await db.rpc(`production_pilot_${name}`, { p_agent: agent, ...args });
    if (error) throw new Error(`production pilot ${name}: ${error.code ?? 'failed'}`);   // the code only, never the content
    return data as T;
  };
  return {
    load: () => call('load'),
    save: x => call('save', { p_expected: x.expected, p_op: x.op, p_print: x.print, p_kind: x.kind, p_says: x.says, p_changes: x.changes, p_doc: x.doc, p_undoes: x.undoes }),
    find: op => call('find', { p_op: op }),
    history: limit => call('log', { p_limit: limit }),
    changes: revision => call('changes', { p_revision: revision }),
    backup: () => call('backup'),
    async sales() {   // read only, and only the sales list out of George's saved results
      const { data, error } = await db.from('kv').select('sales:value->sales').eq('key', `dispatch-agent-${agent}`).eq('part', 'rest').maybeSingle();
      const sales = (data as { sales?: unknown } | null)?.sales;
      if (error || !Array.isArray(sales)) throw new Error('production pilot sales: could not be read');   // never shown as "no sales"
      return sales;
    },
  };
}
