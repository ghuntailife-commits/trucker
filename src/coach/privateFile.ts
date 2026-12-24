// A small private JSON file that two runs can share without losing each other's lines. Used only by the private
// validation run, never by the live site.
import {closeSync,existsSync,fsyncSync,openSync,readFileSync,renameSync,unlinkSync,writeSync} from 'node:fs';

/** Reads the newest file, lets f change it, and saves, while nobody else can. f runs start to finish with no waiting.
 *  If another run holds the file for five seconds, or died holding it, this throws and nothing is sent. */
export function changeFile<T,R>(path:string,f:(value:T[])=>R,save=true):R{
  const lock=path+'.lock',until=Date.now()+5000;
  let held:number|undefined;
  while(held===undefined){
    try{held=openSync(lock,'wx',0o600)}
    catch(e){
      // Windows says EPERM while the other run is still removing its lock.
      if(!['EEXIST','EPERM','EBUSY'].includes((e as {code?:string}).code??'')||Date.now()>until)throw Error('Another run is using '+path+'. If none is, delete the .lock file next to it.');
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,15);
    }
  }
  try{
    const value:unknown=existsSync(path)?JSON.parse(readFileSync(path,'utf8')):[];
    if(!Array.isArray(value))throw Error('Record unreadable');
    const out=f(value as T[]);
    if(save){const n=openSync(path+'.new','w',0o600);writeSync(n,JSON.stringify(value));fsyncSync(n);closeSync(n);renameSync(path+'.new',path)}
    return out;
  }finally{closeSync(held);unlinkSync(lock)}
}
