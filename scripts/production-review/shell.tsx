// Standalone shell only. The deployed page inherits Dispatch’s existing shell from app/page.tsx.
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { NAV_ICON, Mark, Wordmark } from '../../app/ui/sidebar';
import { Popup } from '../../app/ui/productionParts';
import '../../app/globals.css';

const items = [
  ['home','Home'], ['today','Today'], ['pos','POS'], ['phone','Phone'], ['appts','Appointments'],
  ['contacts','Contacts'], ['needs','Needs Number'], ['results','Results'], ['production','Production'],
  ['coach','Coaching'], ['arc','Ask Spotter'], ['library','Contact library'], ['admin','Admin'],
] as const;
const Icon = ({d}: {d: string}) => <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24"
  fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round"><path d={d}/></svg>;

export function DispatchShell({children}: {children: ReactNode}) {
  const [wide, setWide] = useState(true);
  const [open, setOpen] = useState(false);
  const [help, setHelp] = useState(false);
  const [dark, setDark] = useState(() => matchMedia('(prefers-color-scheme: dark)').matches);
  const trigger = useRef<HTMLButtonElement>(null);
  const dismiss = useRef<HTMLButtonElement>(null);
  const expanded = open || wide;
  useLayoutEffect(() => { document.documentElement.dataset.theme = dark ? 'dark' : 'light'; }, [dark]);
  useEffect(() => {
    if (!open) return;
    const bp = matchMedia('(max-width:760px)');
    const reset = () => { if (!bp.matches) setOpen(false); };
    bp.addEventListener('change',reset);
    const from = trigger.current;
    dismiss.current?.focus();
    return () => {bp.removeEventListener('change',reset); from?.focus();};
  }, [open]);
  return <div className="shell dpreview">
    <div className={'frame ' + (expanded ? 'swide' : 'snarrow')}>
      {open && <div className="side-bg" onClick={() => setOpen(false)} />}
      <aside id="dispatch-nav" aria-label="Dispatch menu" className={'side ' + (expanded ? 'wide' : 'narrow') + (open ? ' mopen' : '')}
        onKeyDown={e => {if (e.key === 'Escape' && open && !help) setOpen(false)}}>
        <div className="sbrand"><Mark size={30}/>{expanded && <Wordmark height={24}/>}
          {open && <button ref={dismiss} className="iconbtn" aria-label="Close menu" onClick={() => setOpen(false)}>
            <Icon d="M6 6l12 12M6 18 18 6"/></button>}
        </div>
        {expanded && <div className="swho">Taylor Adams · Demo team</div>}
        <nav className="snav" aria-label="Production preview only">
          {items.map(([id,label]) => <span key={id} className={'sitem' + (id === 'production' ? ' on' : '')}
            title={label} aria-label={label} aria-current={id === 'production' ? 'page' : undefined}>
            <Icon d={NAV_ICON[id]!}/><span className="slabel">{label}</span>
          </span>)}
        </nav>
        <button className="shelp" aria-label="Help with this preview" title="Help with this preview" onClick={() => setHelp(true)}>
          <span className="shq" aria-hidden="true">?</span><span className="slabel">Help &amp; ideas</span>
        </button>
        <button className="stheme" role="switch" aria-checked={dark} aria-label="Night mode" title="Night mode" onClick={() => setDark(!dark)}>
          <Icon d={dark ? NAV_ICON.today! : 'M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z'}/>
          <span className="slabel">Night mode</span><i className={'tog' + (dark ? ' on' : '')}><i/></i>
        </button>
        <button className="scollapse" onClick={() => setWide(!wide)} title={wide ? 'Fold to icons' : 'Open the menu'} aria-label={wide ? 'Fold the menu to icons' : 'Open the menu'}>
          <Icon d={wide ? 'M15 6l-6 6 6 6' : 'M9 6l6 6-6 6'}/><span className="slabel">Fold to icons</span>
        </button>
      </aside>
      <div className="mainc" inert={open}>
        <header className="top">
          <button ref={trigger} aria-label="Open menu" aria-controls="dispatch-nav" aria-expanded={open}
            className="menubtn" onClick={() => setOpen(true)}><Icon d="M4 6h16M4 12h16M4 18h16"/></button>
          <span className="brand mob"><Mark size={26}/></span>
          <div className="pagetitle">Production</div>
          <div className="tools">
            <span className="dphint"><b>Offline preview</b><i aria-hidden="true"> · </i>Fictional data</span>
            <span className="avatar" title="Taylor Adams">TA</span>
          </div>
        </header>
        {children}
      </div>
    </div>
    {help && <Popup title="Try the Production workflow" onClose={() => setHelp(false)}>
      <div className="dhelp">
        <ol>
          <li>Open a sales note or MOD. Review the next step and the date you need to follow up.</li>
          <li>Find the same sale in the tracker. Check its AWS history, SGA approval and any ICM entries.</li>
          <li>Compare the weekly reports and month-to-date production. Open Statements to review payments.</li>
        </ol>
        <p>Only Production is interactive in this preview. The data is fictional. Changes stay in memory until you reload the page.</p>
        <button className="btn primary" onClick={() => { setHelp(false); setOpen(false); }}>Back to Production</button>
      </div>
    </Popup>}
  </div>;
}
