import { expect, it } from 'vitest';
import { backupNow, readBackup, listBackups, pack, type Row } from '../src/backup/backup';
import type { SupabaseClient } from '@supabase/supabase-js';
function mock() {
  const files = new Map<string,Buffer>();
  const rows:Row[] = Array.from({length:501},(_,i)=>({key:'dispatch-hcphoto-test',part:String(i),owner:null,
    updated_at:'2026-12-23',value:'x'.repeat(9100)}));
  const storage = {
    upload(path:string,b:Buffer){files.set(path,b);return {};},
    download(path:string){return {data:{arrayBuffer:()=>files.get(path)}};},
    list(){return {data:Array.from(files,([name,b])=>({name,metadata:{size:b.length}}))};},
    remove(paths:string[]){paths.forEach(p=>files.delete(p));return {};}
  };
  const db={storage:{from:()=>storage,getBucket:()=>({data:{}})},from:()=>({
    select(){return this},order(){return this},eq(){return this},
    in(_:string,parts:string[]){expect(parts.length).toBeLessThanOrEqual(12);return {order:()=>({data:rows.filter(r=>parts.includes(r.part))})}},
    range(a:number,b:number){return {data:rows.slice(a,b+1),count:rows.length}}
  })} as unknown as SupabaseClient;
  return {files,db,rows,storage};
}
it('verifies multiple pieces, reads legacy files and preserves seven old backups', async()=>{
  const {db,rows,files}=mock();
  for(let i=3;i<=9;i++) files.set('kv-2026-12-0'+i+'.json.gz',pack(rows.slice(0,1)));
  const result=await backupNow(db,Date.UTC(2026,11,23,8));
  expect(result.removed).toBe(0);
  expect(files.size).toBe(10);
  expect((await listBackups(db)).find(f=>f.name===result.file)?.bytes).toBe(result.bytes);
  expect(await readBackup(db,result.file)).toEqual(rows);
  expect(await readBackup(db,'kv-2026-12-09.json.gz')).toEqual(rows.slice(0,1));
  const path=Array.from(files.keys()).find(k=>k.startsWith('parts/'))!;
  files.set(path,Buffer.from('bad'));
  await expect(readBackup(db,result.file)).rejects.toThrow('Damaged');
});
it('never publishes a partial backup',async()=>{
  const {db,files,storage}=mock();
  storage.download=()=>({data:{arrayBuffer:()=>Buffer.from('broken')}});
  await expect(backupNow(db)).rejects.toThrow('verification');
  expect(Array.from(files.keys()).some(k=>k.startsWith('kv-'))).toBe(false);
});
