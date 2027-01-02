'use client';
// The Dispatch sidebar (George, 2026-11-26): the logo goes Home; each page has an icon, and the bar folds down to
// icons only. On a phone it slides in from the menu button.
import { useEffect, useState } from 'react';
import type { Page } from '../../src/team/agents';
import { BRAND } from './brandAssets';

export const NAV_ICON: Partial<Record<Page, string>> = {
  home: 'M3 10.5 12 3l9 7.5M5 9v11a1 1 0 0 0 1 1h4v-6h4v6h4a1 1 0 0 0 1-1V9',
  today: 'M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4',
  phone: 'M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.4 1.8.7 2.7a2 2 0 0 1-.5 2.1L8 9.8a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.7.7a2 2 0 0 1 1.7 2z',
  appts: 'M8 2v4M16 2v4M3 10h18M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM8 14h2M14 14h2M8 18h2',
  contacts: 'M6 3h12a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zM3 7h2M3 12h2M3 17h2M12.5 12a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM8.5 17.5c.6-2 2.2-3 4-3s3.4 1 4 3',
  pos: 'M7 3h7l5 5v12a1 1 0 0 1-1 1H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM14 3v5h5M9 13h6M9 17h4',
  needs: 'M9 3 7 21M17 3l-2 18M4 8.5h17M3 15.5h17',
  results: 'M4 20V11M10 20V5M16 20v-7M21 20H3',
  // a ledger, so Production reads differently from the Results chart (RESULTS_MASTER_PLAN V6)
  production: 'M6 3h12a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zM9 3v18M12 8h4M12 12h4M12 16h4',
  arc: 'M3.5 15a3.5 3.5 0 1 0 7 0a3.5 3.5 0 1 0-7 0M13.5 15a3.5 3.5 0 1 0 7 0a3.5 3.5 0 1 0-7 0M10.5 15h3M5 11.5 7 5h2.5l1 6M19 11.5 17 5h-2.5l-1 6',
  coach: 'M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2zM8 9h8M8 13h5',
  eapp: 'M4 4h16a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1zM8 21h8M12 17v4M8 10.5l2.5 2.5L16 8',
  library: 'M3 13h5l1.5 2.5h5L16 13h5M3 13l2.5-8h13L21 13v6a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1zM9 8.5h6M8 11h8',
  team: 'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM2 21v-1a6 6 0 0 1 6-6h2a6 6 0 0 1 6 6v1M16 3.1a4 4 0 0 1 0 7.8M22 21v-1a6 6 0 0 0-4.5-5.8',
  admin: 'M12 2 4 5v6c0 5 3.4 9.4 8 11 4.6-1.6 8-6 8-11V5zM9 12l2 2 4-4',
};
const NavIco = ({ d }: { d: string }) => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>
);

/** The mark, in day or night colours to match the theme. */
export function Mark({ size = 30 }: { size?: number }) {
  return <span className="bmark" style={{ width: size, height: size }}>
    <img className="day" src={BRAND.markDay} alt="" width={size} height={size} /><img className="night" src={BRAND.markNight} alt="" width={size} height={size} /></span>;
}
export function Wordmark({ height = 22 }: { height?: number }) {
  return <span className="bword" style={{ height }}>
    <img className="day" src={BRAND.wordDay} alt="Dispatch" height={height} /><img className="night" src={BRAND.wordNight} alt="Dispatch" height={height} /></span>;
}

const KEY = 'dispatch-sidebar';
export function useSidebar() {
  const [wide, setWide] = useState(true);
  const [mobileOpen, setMobileOpen] = useState(false);
  useEffect(() => { try { if (localStorage.getItem(KEY) === 'narrow') setWide(false); } catch { /* */ } }, []);
  const toggle = () => setWide(w => { try { localStorage.setItem(KEY, w ? 'narrow' : 'wide'); } catch { /* */ } return !w; });
  return { wide, toggle, mobileOpen, setMobileOpen };
}

export interface NavItem { page: Page; label: string; badge?: number | string; tone?: 'red' | 'amber' }

export function Sidebar({ items, page, go, sb, who, help, night }: {
  items: NavItem[]; page: Page; go: (p: Page) => void; sb: ReturnType<typeof useSidebar>; who: string;
  /** Help & ideas, at the bottom of the menu (George, 2026-12-20: moved out of the top bar) */
  help?: { open: () => void; unread: number };
  /** Night mode switch, at the foot of the menu with the other display controls (George, 2026-12-21: moved out of the profile menu) */
  night?: { on: boolean; toggle: () => void };
}) {
  const pick = (p: Page) => { go(p); sb.setMobileOpen(false); };
  return <>
    {sb.mobileOpen && <div className="side-bg" onClick={() => sb.setMobileOpen(false)} />}
    {/* clicking the empty part of a folded menu opens it, so the page names show (George, 2026-12-20) */}
    <aside className={`side ${sb.wide ? 'wide' : 'narrow'} ${sb.mobileOpen ? 'mopen' : ''}`} aria-label="Main menu"
      onClick={e => { if (!sb.wide && (e.target === e.currentTarget || (e.target as HTMLElement).classList.contains('snav'))) sb.toggle(); }}
      title={sb.wide ? undefined : 'Click to open the menu'}>
      <button className="sbrand" onClick={() => pick('home')} title="Home" aria-label="Dispatch: go to Home">
        <Mark size={30} />{(sb.wide || sb.mobileOpen) && <Wordmark height={24} />}
      </button>
      {(sb.wide || sb.mobileOpen) && <div className="swho">{who}</div>}
      <nav className="snav">
        {items.map(it => (
          <button key={it.page} className={page === it.page ? 'on' : ''} aria-current={page === it.page ? 'page' : undefined}
            onClick={() => pick(it.page)} title={sb.wide ? undefined : it.label}>
            <NavIco d={NAV_ICON[it.page] ?? NAV_ICON.home!} />
            <span className="slabel">{it.label}</span>
            {it.badge != null && it.badge !== 0 && <em className={`sbadge ${it.tone ?? ''}`}>{it.badge}</em>}
          </button>
        ))}
      </nav>
      {help && <button className="shelp" onClick={() => { help.open(); sb.setMobileOpen(false); }} title={sb.wide ? undefined : 'Help & ideas'} aria-label="Help and ideas: ask how to do something, report a problem or send an idea">
        <span className="shq" aria-hidden>?</span><span className="slabel">Help &amp; ideas</span>
        {help.unread > 0 && <em className="sbadge red">{help.unread}</em>}</button>}
      {night && <button className="stheme" role="switch" aria-checked={night.on} onClick={night.toggle}
        title={sb.wide ? undefined : night.on ? 'Day mode' : 'Night mode'} aria-label={night.on ? 'Switch to day mode' : 'Switch to night mode'}>
        <NavIco d={night.on ? 'M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4' : 'M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z'} />
        <span className="slabel">Night mode</span><i className={`tog ${night.on ? 'on' : ''}`}><i /></i>
      </button>}
      <button className="scollapse" onClick={sb.toggle} aria-label={sb.wide ? 'Fold the menu to icons' : 'Open the menu'} title={sb.wide ? 'Fold to icons' : 'Open the menu'}>
        <NavIco d={sb.wide ? 'M15 6l-6 6 6 6' : 'M9 6l6 6-6 6'} /><span className="slabel">Fold to icons</span>
      </button>
    </aside>
  </>;
}
