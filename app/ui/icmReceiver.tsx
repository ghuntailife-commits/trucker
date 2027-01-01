'use client';
import { useLayoutEffect, useRef, useState } from 'react';
import { dayTextY, isDay, isMonth, monthText } from '../../src/productionPilot/basics';
import { PILOT_AGENT } from '../../src/productionPilot/access';
import { pilotSend } from '../../src/productionPilot/client';
import { rememberReview, type IcmSnapshots } from '../../src/productionPilot/icmPreview';
import { decodeReview } from '../../src/productionPilot/receiveReview';
import type { BridgeReview, ReleaseMonth } from '../../src/productionPilot/bridge';
import type { PilotDesk } from './pilotState';


const emptySnapshots: IcmSnapshots = {};
const states: Record<string, string> = {
  matched: 'ICM payee verified. Checking the report…',
  ready: 'Choose Preview in Production in Dispatch Assistant. Weekly reports are temporary. Personal MTD and confirmed archive sync save immediately. Undo in History.',
  previewed: 'Preview received. Saved months stay in History.',
  setup: 'The server still needs your ICM payee ID. Use the ID printed beside your name on the MTD report.',
  saved: 'Personal ICM totals updated. You can undo the change in History.',
  unchanged: 'These personal totals are already in Production.',
  review: 'The report conflicts with your history or needs review. Use Update ICM to check it.',
  invalid: 'Check your personal report, its dates and the amounts in ICM.',
  stale: 'Production changed while checking. Refresh and try again.',
  identity: 'The selected ICM payee does not match this private connection.',
  unavailable: 'Could not verify the connection. Check History before trying again.',
};

/** Only mounted on the private Production page. This page alone holds the
 * authenticated Dispatch session. The assistant receives a status code only. */
export function useIcmReceiver(desk: PilotDesk, editing: boolean) {
  const [ticket, setTicket] = useState(''), [message, setMessage] = useState(''), [busy, setBusy] = useState(false);
  const [snapshots, setSnapshots] = useState<IcmSnapshots>({});
  const [review, setReview] = useState<BridgeReview | null>(null);
  const [version, setVersion] = useState(0);
  const saved=desk.data?.doc.releases;
  const savedNotice = useRef<{ month: string; revision: number } | null>(null);
  const clearReview=()=>{ setSnapshots({}); setReview(null); setVersion(n=>n+1); };
  const expires = useRef(0);
  const receipt = useRef<HTMLInputElement>(null), pending = useRef<AbortController | null>(null);
  const enabled = desk.state === 'ready' && desk.data?.agent === PILOT_AGENT;
  const blocked = editing || desk.busy || !!desk.note;
  const revision = desk.data?.revision;
  const latest = useRef({ revision, blocked, ticket });
  useLayoutEffect(() => { latest.current = { revision, blocked, ticket }; });
  // A receipt describes a particular save. Don't leave it visible after Undo or restore.
  useLayoutEffect(() => {
    const notice = savedNotice.current;
    if (!notice || revision == null || revision <= notice.revision) return;
    if (!saved?.[notice.month]) {
      savedNotice.current = null;
      setMessage('');
    }
  }, [revision, saved]);
  const stop = () => {
    savedNotice.current = null;
    pending.current?.abort();
    pending.current = null;
    expires.current = 0; clearReview(); setTicket(''); setBusy(false); setMessage('');
  };
  useLayoutEffect(() => () => { pending.current?.abort(); }, []);
  useLayoutEffect(() => { if (!enabled) stop(); }, [enabled]);
  useLayoutEffect(() => {
    if (!ticket) return;
    const timer = window.setTimeout(stop, Math.max(0, expires.current - Date.now()));
    return () => window.clearTimeout(timer);
  }, [ticket]);

  async function saveMonth(month:ReleaseMonth){
    if(!review || !review.months.includes(month) || month.status!=='matched' || saved?.[month.month] ||
      !enabled || revision==null || blocked || busy || pending.current || !ticket || Date.now()>=expires.current)return;
    const controller = pending.current = new AbortController();
    setBusy(true);
    let result='unavailable';
    try {
      const x=await pilotSend('POST',PILOT_AGENT,{action:'saveRelease',expected:revision,payee:review.payee,month},controller.signal);
      if(controller.signal.aborted)return;
      const state=x.body.state;
      if(typeof state==='string' && ['saved','unchanged','review','stale','identity','invalid','setup'].includes(state) &&
        (x.status===200)===['saved','unchanged'].includes(state))result=state;
    }catch{/* Check History after an interrupted response. */}
    if(controller.signal.aborted)return;
    pending.current=null;
    setBusy(false);
    if(['identity','setup'].includes(result)) stop();
    savedNotice.current = result==='saved' ? {month:month.month, revision} : null;
    setMessage(result==='saved' ? monthText(month.month)+' saved privately. Undo is available in History.' :
      result==='unchanged' ? 'This month is already saved.' :
      result==='review' ? 'Check the saved month in History before making a correction.' : states[result]);
    void desk.refresh();
  }

  async function send(input?: NonNullable<ReturnType<typeof decodeReview>>) {
    if (blocked || pending.current || !enabled) return;
    const controller = pending.current = new AbortController();
    const node = receipt.current;
    setBusy(true);
    savedNotice.current = null;
    const body = input?.body ?? { action: 'icmReady' };
    let state = 'unavailable', receiptText = '';
    const archive = body.action === 'icmArchive' || body.action === 'icmArchiveWeekly';
    try {
      // The request for a weekly or WGB preview contains only the payee ID.
      const x = await pilotSend('POST', PILOT_AGENT, body, controller.signal);
      if (controller.signal.aborted) return;
      const value = x.body.state;
      if (typeof value === 'string' && Object.hasOwn(states, value) && value !== 'previewed') {
        const ok = body.action === 'icmReady' ? ['ready'] : body.action === 'icmIdentity' ? ['matched'] : ['saved', 'unchanged'];
        if ((x.status === 200 && ok.includes(value)) || ['setup', 'review', 'invalid', 'stale', 'identity'].includes(value)) state = value;
      }
      if (archive) {
        if (state === 'saved' || state === 'unchanged') {
          const added=Number(x.body.added)||0, skipped=Number(x.body.skipped)||0, conflicts=Number(x.body.conflicts)||0;
          const kind=body.action==='icmArchiveWeekly'?'weekly reports':'MTD snapshots';
          receiptText='Archive · '+kind+' · '+added+' added · '+skipped+' skipped.'+
            (conflicts?' '+conflicts+' protected entries need review in History.':'')+
            (added?' Undo is available in History.':'');
        } else if (state==='review') {
          const {month,asOf}=x.body;
          const detail=typeof month==='string' && isMonth(month) && typeof asOf==='string' && isDay(asOf)
            ? ' · '+monthText(month)+' report dated '+dayTextY(asOf) : '';
          receiptText='Archive needs review'+detail+'. Nothing saved. Check History and uncheck the conflicting week before retrying. To restore an undone import, undo its reversal in History.';
        }
      }
      if (state === 'ready') {
        expires.current = Date.now() + 60 * 60 * 1000;
        setTicket(crypto.randomUUID());
      }
      if (input?.preview && state === 'matched') {
        const preview = input.preview;
        if (!node?.isConnected || node.dataset.icmReceiver !== ticket || latest.current.ticket !== ticket ||
            latest.current.blocked || latest.current.revision !== revision || Date.now() >= expires.current) state = 'stale';
        else {
          if(preview.kind==='bridgeBatch'){
            setReview(preview.review);
            setSnapshots(preview.snapshots);
            setVersion(n=>n+1);
          }else{
            // A separately read weekly report supersedes the previous cross-source comparison.
            setReview(null);
            setSnapshots(old=>rememberReview(old,preview));
          }
          state = 'previewed';
        }
      }
    } catch { /* A missing answer is never a confirmed save. */ }
    if (controller.signal.aborted) return;
    pending.current = null;
    setBusy(false);
    if (!['ready', 'matched', 'saved', 'unchanged', 'previewed'].includes(state)) stop();
    setMessage(receiptText || states[state]);
    if (node) node.dispatchEvent(new CustomEvent('dispatch-icm-result', { detail: state }));
    if (archive || body.action === 'icmMTD' || state === 'unavailable') void desk.refresh();
  }

  useLayoutEffect(() => {
    const node = receipt.current;
    if (!node || !ticket) return;
    const accept = () => {
      const value = node.value;
      node.value = '';
      if (!node.isConnected || pending.current || busy) return;
      const stale = blocked || revision == null || node.dataset.icmReceiver !== ticket || Date.now() >= expires.current;
      const input = stale ? null : decodeReview(value, revision);
      if (input) return void send(input);
      const state = stale ? 'stale' : 'invalid';
      stop(); setMessage(states[state]);
      node.dispatchEvent(new CustomEvent('dispatch-icm-result', { detail: state }));
    };
    node.addEventListener('dispatch-icm-report', accept);
    return () => node.removeEventListener('dispatch-icm-report', accept);
  });
  // Keep the receiver mounted across all Production views. Never reuse or
  // display a review outside its owner's enabled session.
  const connected = enabled && !!ticket;
  const disabled = blocked || busy;
  return {
    connected, enabled, disabled, busy, version, stop, clearReview, previewed: connected && message === states.previewed, message: enabled ? message : '',
    connect: () => { if (enabled && !ticket) void send(); },
    snapshots: connected ? snapshots : emptySnapshots, review: connected ? review : null,
    save: connected && review ? saveMonth : undefined, saved: enabled ? saved : undefined,
    // This marker is present only during the verified owner's session.
    // It lets the extension check the destination. The API rechecks the caller.
    input: connected ? <input hidden type="hidden" ref={receipt} data-icm-receiver={ticket}
      data-ia-session="1" data-actor={PILOT_AGENT} data-role="admin" data-viewing={PILOT_AGENT}
      data-icm-weekly="1" data-icm-bridge="1" disabled={disabled} /> : null,
  };
}
