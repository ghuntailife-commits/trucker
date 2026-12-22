'use client';
import { useEffect, useState } from 'react';
import { listing, probe, type ExtensionRuntime } from '../../src/pos/impactInstall';
import s from './impactInstall.module.css';

export function ImpactInstall() {
  const id = process.env.NEXT_PUBLIC_IMPACT_EXTENSION_ID;
  const url = listing(id);
  const [version, setVersion] = useState<string | null>();
  const [check, setCheck] = useState(0);
  useEffect(() => {
    if (!url || !id) return;
    let seq = 0;
    const refresh = () => {
      const request = ++seq;
      const runtime = (window as Window & { chrome?: { runtime?: ExtensionRuntime } }).chrome?.runtime;
      void probe(id, runtime).then(v => { if (request === seq) setVersion(v); });
    };
    refresh();
    window.addEventListener('focus', refresh);
    return () => { ++seq; window.removeEventListener('focus', refresh); };
  }, [id, url, check]);
  if (!url) return null;
  return <section className={s.install} aria-label="Impact Import Assistant">
    <div>
      <strong>Impact Import Assistant</strong>
      <span role="status">{version === undefined ? 'Checking Chrome…' : version ? 'Installed · v' + version : 'Extension not detected'}</span>
      <p>{version ? 'Leave this window open. In Impact, select Me and All on page one, then open the assistant from Chrome’s Extensions menu.' :
        'To bring in policies from your inbox, choose Add to Chrome in the store. Return here after installation. You can also paste policies below.'}</p>
    </div>
    <div className={s.actions}>
      {version ? <a className="btn primary" href="https://mobile.impact.ailife.com/Lead/Inbox" target="_blank" rel="noopener noreferrer">Open Impact inbox</a> :
        <a className="btn primary" href={url} target="_blank" rel="noopener noreferrer">View in Chrome Web Store</a>}
      {version === null && <button type="button" className="btn" onClick={() => { setVersion(undefined); setCheck(n => n + 1); }}>Check again</button>}
    </div>
  </section>;
}
