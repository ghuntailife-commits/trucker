'use client';
// Shown when the send route finds a promise AIL's guides don't support (src/email/claims.ts). Nothing has been sent yet.
import type { ClaimWarning } from '../../src/email/claims';

export function ClaimReview({ items, busy, onFix, onSend }: { items: ClaimWarning[]; busy: boolean; onFix: () => void; onSend: () => void }) {
  return <div className="warnbox" role="alert">
    <p><b>Not sent yet. Please check {items.length === 1 ? 'this sentence' : `these ${items.length} sentences`}:</b></p>
    <ul style={{ margin: '6px 0 10px', paddingLeft: 18, maxHeight: 180, overflowY: 'auto' }}>
      {items.map(w => <li key={w.quote} style={{ marginBottom: 6 }}>&ldquo;{w.quote}&rdquo;<br /><small>{w.why}</small></li>)}
    </ul>
    <p>Change it in the preview for this email, or in &ldquo;Change my standard wording&rdquo; for every email.</p>
    <button className="btn sm primary" disabled={busy} onClick={onFix}>Go back and fix it</button>{' '}
    <button className="btn sm" disabled={busy} onClick={onSend}>Send it anyway</button>
  </div>;
}
