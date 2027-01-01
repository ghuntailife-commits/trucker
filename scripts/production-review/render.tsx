import {useRef,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {DispatchShell} from './shell';
import {usePracticeDesk} from './usePracticeDesk';
import {PilotPage} from '../../app/ui/pilotDesk';
function Demo(){
  const desk=usePracticeDesk();
  const [toast,set]=useState(''), timer=useRef(0);
  return <DispatchShell>
    <PilotPage desk={desk} say={msg=>{ set(msg); clearTimeout(timer.current); timer.current=window.setTimeout(()=>set(''),3200); }}/>
    {toast && <div role="status" style={{position:'fixed',bottom:14,left:'50%',transform:'translateX(-50%)',background:'var(--accent)',color:'var(--accent-ink)',padding:'12px 18px',boxShadow:'var(--shadow)',borderRadius:9,zIndex:5000,maxWidth:'94vw',pointerEvents:'none'}}>{toast}</div>}
  </DispatchShell>;
}
createRoot(document.getElementById('app')!).render(<Demo/>);

import {practiceSnapshots,practiceReview} from './usePracticeDesk';
const batch={kind:'bridgeBatch',review:practiceReview,comparisons:[...practiceSnapshots.history!,practiceSnapshots.wgb]};

// Offline test only. Simulate a fictional report on each new connection.
let previous: HTMLInputElement | null = null;
new MutationObserver(() => {
  const node = document.querySelector<HTMLInputElement>('input[data-icm-receiver]');
  if (!node || previous === node) return;
  previous = node;
  node.value = JSON.stringify(batch);
  node.dispatchEvent(new Event('dispatch-icm-report'));
}).observe(document.body,{childList:true,subtree:true});
