import styles from './queueProgress.module.css';

type Row = {done:boolean; quiet?:unknown};
export function QueueProgress({rows, label, priority, onPriority}:{
  rows:readonly Row[]; label:string; priority:number; onPriority:()=>void;
}) {
  let done=0, quiet=0;
  for(const row of rows) {
    if(row.done) done++;
    else if(row.quiet) quiet++;
  }
  const total=rows.length;
  return <section className={styles.band} aria-label="Queue progress">
    <div>
      <strong>{label} · {total ? (total-done).toLocaleString()+' remaining' : 'No contacts'}</strong>
      <span>{done.toLocaleString()} of {total.toLocaleString()} done</span>
      {!!quiet && <span>{quiet} outside local hours</span>}
      {!!priority && label!=='Priority' && <button className="linkish" onClick={onPriority}>View priority ({priority}) ›</button>}
    </div>
    <progress aria-label={label+' contacts completed'} value={done} max={total||1}/>
  </section>;
}

export function QueueHint({reason, attempt, last, callback, done}:{
  reason:string; attempt:number; last:string; callback:string; done:boolean;
}) {
  return <div className={styles.hint}>
    <strong>{done?'Completed today':callback||reason}</strong>
    <span>{attempt ? attempt+(attempt===1?' dial':' dials') : 'No prior dials'}{last && ' · Last '+last}</span>
  </div>;
}
