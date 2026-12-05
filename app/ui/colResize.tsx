'use client';
// Drag a column's right edge to make it wider or narrower, on every table in Dispatch (George, 2026-12-04).
// One listener for the whole page: when the pointer is near the right edge of a header cell the cursor changes, and
// dragging sets that column's width. The table switches to fixed widths so columns can also shrink (long text gets
// cut with "…"; the full text is still in the row's details). Widths are remembered per table in this browser.
// Double-click the edge to put the table back to its normal widths.
import { useEffect } from 'react';

const EDGE = 6, MIN = 36, KEY = 'dispatch-colw:';
const label = (th: Element) => (th.textContent ?? '').replace(/[↑↓]/g, '').trim();
const heads = (t: HTMLTableElement) => Array.from(t.tHead?.rows[t.tHead.rows.length - 1]?.cells ?? []) as HTMLTableCellElement[];
/** Which table this is: its class and its headers, so each table keeps its own widths. */
const sig = (t: HTMLTableElement) => KEY + t.className.replace(/\b(colfixed|colhot)\b/g, '').trim() + '|' + heads(t).map(label).join('|');

const read = (k: string): number[] | null => { try { const v = JSON.parse(localStorage.getItem(k) ?? 'null'); return Array.isArray(v) ? v : null; } catch { return null; } };
const write = (k: string, w: number[] | null) => { try { if (w) localStorage.setItem(k, JSON.stringify(w)); else localStorage.removeItem(k); } catch { /* private window */ } };

function apply(t: HTMLTableElement, w: number[]) {
  const hs = heads(t);
  if (hs.length !== w.length) return;
  hs.forEach((h, i) => { h.style.width = `${w[i]}px`; });
  t.style.tableLayout = 'fixed';
  t.style.width = `${w.reduce((a, b) => a + b, 0)}px`;
  t.style.minWidth = '0';
  t.classList.add('colfixed');
  t.dataset.colw = sig(t);
}
function clear(t: HTMLTableElement) {
  heads(t).forEach(h => { h.style.width = ''; });
  t.style.tableLayout = ''; t.style.width = ''; t.style.minWidth = '';
  t.classList.remove('colfixed');
  delete t.dataset.colw;
}
const nearEdge = (e: PointerEvent | MouseEvent): HTMLTableCellElement | null => {
  const th = (e.target as Element | null)?.closest?.('thead th') as HTMLTableCellElement | null;
  if (!th) return null;
  const r = th.getBoundingClientRect();
  if (e.clientX >= r.right - EDGE && e.clientX <= r.right + 2) return th;
  // the left edge of a cell is the right edge of the one before it
  if (e.clientX <= r.left + 3 && th.previousElementSibling) return th.previousElementSibling as HTMLTableCellElement;
  return null;
};

export function ColumnResizer() {
  useEffect(() => {
    let drag: { t: HTMLTableElement; i: number; x: number; w: number[] } | null = null;
    let hot: HTMLTableCellElement | null = null;
    let swallowClick = false;
    const setHot = (th: HTMLTableCellElement | null) => {
      if (hot === th) return;
      hot?.classList.remove('colhot');
      hot = th; hot?.classList.add('colhot');
      document.documentElement.classList.toggle('colresizing', !!th || !!drag);
    };
    const move = (e: PointerEvent) => {
      if (drag) {
        const w = [...drag.w];
        w[drag.i] = Math.max(MIN, Math.round(drag.w[drag.i] + e.clientX - drag.x));
        apply(drag.t, w);
        return;
      }
      if (e.pointerType === 'mouse') setHot(nearEdge(e));
    };
    const down = (e: PointerEvent) => {
      if (e.button !== 0) return;
      const th = nearEdge(e);
      if (!th) return;
      const t = th.closest('table') as HTMLTableElement | null;
      if (!t) return;
      e.preventDefault(); e.stopPropagation();
      const hs = heads(t);
      drag = { t, i: hs.indexOf(th), x: e.clientX, w: hs.map(h => Math.round(h.getBoundingClientRect().width)) };
      if (drag.i < 0) { drag = null; return; }
      apply(t, drag.w);
      swallowClick = true;
      setHot(th);
    };
    const up = () => {
      if (!drag) return;
      write(sig(drag.t), heads(drag.t).map(h => Math.round(h.getBoundingClientRect().width)));
      drag = null;
      setHot(null);
      setTimeout(() => { swallowClick = false; }, 0);
    };
    // a drag must not also sort the column
    const click = (e: MouseEvent) => { if (swallowClick || nearEdge(e)) { e.preventDefault(); e.stopPropagation(); swallowClick = false; } };
    const dbl = (e: MouseEvent) => {
      const th = nearEdge(e); const t = th?.closest('table') as HTMLTableElement | null;
      if (!t) return;
      e.preventDefault(); e.stopPropagation();
      write(t.dataset.colw ?? sig(t), null); clear(t);
    };
    // put saved widths back on tables as they appear (and after their headers change)
    let queued = false;
    const restore = () => {
      queued = false;
      document.querySelectorAll<HTMLTableElement>('table').forEach(t => {
        if (!t.tHead) return;
        const k = sig(t);
        if (t.dataset.colw === k) return;
        const w = read(k);
        if (w) apply(t, w); else if (t.dataset.colw) clear(t);
      });
    };
    const obs = new MutationObserver(() => { if (!queued && !drag) { queued = true; requestAnimationFrame(restore); } });
    obs.observe(document.body, { childList: true, subtree: true, characterData: true });
    restore();
    window.addEventListener('pointermove', move, true);
    window.addEventListener('pointerdown', down, true);
    window.addEventListener('pointerup', up, true);
    window.addEventListener('pointercancel', up, true);
    window.addEventListener('click', click, true);
    window.addEventListener('dblclick', dbl, true);
    return () => {
      obs.disconnect();
      window.removeEventListener('pointermove', move, true);
      window.removeEventListener('pointerdown', down, true);
      window.removeEventListener('pointerup', up, true);
      window.removeEventListener('pointercancel', up, true);
      window.removeEventListener('click', click, true);
      window.removeEventListener('dblclick', dbl, true);
    };
  }, []);
  return null;
}
