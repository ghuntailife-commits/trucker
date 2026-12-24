// 49-A regression: on a 320 px phone the Needs Number row card must not let the contact's name run over the
// priority column. Renders the real NeedsPage markup with the real globals.css and needs.module.css in Chromium and
// compares the cells' rectangles (page overflow alone missed it, because the overlap stayed inside the row).
// Made-up contacts only. Skipped where Playwright's Chromium isn't installed.
import { it, expect } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { NeedsPage } from '../app/ui/needs';
import ui from '../app/ui/needs.module.css';
import type { NumberSheet } from '../src/app-store/useNumberSheet';
import { contact } from './helpers';

type Pw = { chromium: { launch(): Promise<{ newPage(o: object): Promise<any>; close(): Promise<void> }> } };
let pw: Pw | null = null;
try { pw = createRequire(import.meta.url)('playwright') as Pw; } catch { pw = null; }

const root = new URL('../', import.meta.url);
/** needs.module.css with its local classes renamed the way the test build names them, :global() unwrapped. */
function moduleCss(): string {
  const src = readFileSync(new URL('app/ui/needs.module.css', root), 'utf8');
  const globals: string[] = [];
  const kept = src.replace(/:global\(([^)]*)\)/g, (_, g: string) => `\u0000${globals.push(g) - 1}\u0000`);
  const local = kept.replace(/\.([A-Za-z_][\w-]*)/g, (m, name: string) => {
    const mapped = (ui as Record<string, string>)[name];
    return mapped ? '.' + mapped : m;
  });
  return local.replace(/\u0000(\d+)\u0000/g, (_, i: string) => globals[Number(i)]);
}

function page(): string {
  // 0, 1 and 2 priority reasons: licensed in TX only, so FL adds "Not licensed in FL"; a qualifier adds "Talked before".
  const people = [
    contact({ first: 'Alexandra', last: 'Montgomery', phone: '', city: 'Dallas', state: 'TX' }),
    contact({ first: 'Alexandra', last: 'Montgomery', phone: '', city: 'Austin', state: 'TX', quals: ['Interested'] } as never),
    contact({ first: 'Alexandra', last: 'Montgomery-Fairweather', phone: '', city: 'Miami', state: 'FL', quals: ['Interested'], notes: '' } as never),
    contact({ first: 'Bartholomew', last: 'Vanderschoot', phone: '', city: 'Tampa', state: 'FL', quals: ['Interested'], linkedin: 'https://example.com/in/x' } as never),
  ];
  const d = { contacts: people, byId: new Map(people.map(c => [c.id, c])), log: [], sales: [], noSales: [], now: Date.UTC(2026, 11, 24, 15), say: () => {} };
  const ns = { sheet: null } as unknown as NumberSheet;
  const html = renderToStaticMarkup(createElement(NeedsPage, { d: d as never, ns, states: ['TX'] }));
  const css = readFileSync(new URL('app/globals.css', root), 'utf8') + '\n' + moduleCss();
  return `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>${css}</style></head><body><main class="main">${html}</main></body></html>`;
}

it.skipIf(!pw)('keeps long names clear of the priority column at 320, 390 and 670 px', async () => {
  const browser = await pw!.chromium.launch();
  try {
    const html = page();
    for (const width of [320, 390, 670]) {
      const tab = await browser.newPage({ viewport: { width, height: 900 } });
      await tab.setContent(html);
      const rows: { name: string; reasons: number; overlap: number; nameW: number; nameScroll: number; rankRight: number; rowRight: number; history: string }[] =
        await tab.$$eval(`table.${ui.grid} tbody tr`, (trs: Element[], cls: { rank: string; history: string }) => trs.map(tr => {
          const strong = tr.querySelector('td.strong') as HTMLElement, rank = tr.querySelector('td.' + cls.rank) as HTMLElement;
          const s = strong.getBoundingClientRect(), r = rank.getBoundingClientRect(), row = tr.getBoundingClientRect();
          // the visible text of the name, not just the cell box
          const range = document.createRange(); range.selectNodeContents(strong);
          const textRight = Math.max(...[...range.getClientRects()].map(x => x.right));
          return {
            name: strong.textContent ?? '', reasons: rank.querySelectorAll('.why span').length,
            overlap: Math.max(s.right, textRight) - r.left, nameW: s.width, nameScroll: strong.scrollWidth - strong.clientWidth,
            rankRight: r.right, rowRight: row.right,
            history: getComputedStyle(tr.querySelector('td.' + cls.history + ' small')!).marginLeft,
          };
        }), { rank: ui.rank, history: ui.history });
      await tab.close();
      expect(rows.length, `rows at ${width}`).toBe(4);
      expect(new Set(rows.map(r => r.reasons)), `reason counts at ${width}`).toEqual(new Set([0, 1, 2]));
      for (const r of rows) {
        const at = `${r.name} (${r.reasons} reasons) at ${width}px`;
        expect(r.overlap, `name runs into priority: ${at}`).toBeLessThanOrEqual(0);
        expect(r.nameScroll, `name clipped: ${at}`).toBeLessThanOrEqual(0);
        expect(r.nameW, `name squeezed: ${at}`).toBeGreaterThan(90);
        expect(r.rankRight, `priority off the card: ${at}`).toBeLessThanOrEqual(r.rowRight + 0.5);
        // no latest note: "N dials" starts the line with no gap in front
        expect(r.history, `gap before dials: ${at}`).toBe('0px');
      }
    }
  } finally { await browser.close(); }
}, 60_000);
