import { chromium } from 'playwright';
import { parseArgs } from 'node:util';
import { execFileSync } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { bundle, render } from './demo.mjs';
import { navigate, screens, inspectLayout } from './scenarios.mjs';
import { report } from './report.mjs';

const { values } = parseArgs({
  options: {
    root: { type: 'string', default: '.' },
    before: { type: 'string' },
    out: { type: 'string' },
    page: { type: 'string', default: 'coaching' },
    'expect-ai': { type: 'boolean' },
  },
});
const screen = values.page;
if (!Object.hasOwn(screens, screen) || (values['expect-ai'] && screen !== 'patterns'))
  throw Error('Choose --page ' + Object.keys(screens).join('|') + '. --expect-ai requires patterns.');
const target = resolve(values.root);
const out = resolve(values.out ?? resolve(target, 'dist-demo', screen + '-' + Date.now()));
await mkdir(dirname(out), { recursive: true });
await mkdir(out);
const views = [
  ['100', 1500, 950, 1],
  ['67', 2239, 1418, 0.67],
  ['phone', 390, 844, 1],
];
const browser = await chromium.launch({ executablePath: process.env.REVIEW_CHROMIUM || undefined });
const data = { screen, browser: browser.version(), sources: {}, rows: [] };
try {
  for (const [side, root] of [
    ...(values.before ? [['before', resolve(values.before)]] : []),
    ['after', target],
  ]) {
    const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
    data.sources[side] = { head: git('rev-parse', 'HEAD'), dirty: !!git('status', '--porcelain') };
    const assets = await bundle(root);
    for (const [view, width, height, scale] of views)
      for (const theme of ['light', 'dark']) {
        const name = view + '-' + theme;
        const row = { side, name, width, height, scale, errors: [], file: side + '-' + name + '.png' };
        data.rows.push(row);
        const page = await browser.newPage({
          viewport: { width, height },
          deviceScaleFactor: scale,
          hasTouch: view === 'phone',
          isMobile: view === 'phone',
          colorScheme: theme,
          reducedMotion: 'reduce',
          locale: 'en-US',
          timezoneId: 'America/New_York',
          serviceWorkers: 'block',
          offline: true,
        });
        try {
          await render(page, assets, theme, row.errors);
          await navigate(page, screen);
        } catch (err) {
          row.errors.push('Render or interaction failed');
          console.error(name, err.message.split('\n')[0].slice(0, 140));
        }
        if (!page.isClosed()) {
          Object.assign(row, await page.evaluate(inspectLayout));
          if (row.overflow) row.errors.push('Horizontal overflow ' + row.overflow + 'px');
          if (side === 'after' && values['expect-ai'] && !row.aiPanel)
            row.errors.push('Missing AI review panel');
          if (!row.errors.length && row.aiPanel && screen === 'patterns') {
            await page.locator('[aria-label="AI conversation review"]').evaluate((el) => {
              const margin = el.style.scrollMarginTop;
              el.style.scrollMarginTop =
                (document.querySelector('header.top')?.offsetHeight || 0) + 12 + 'px';
              el.scrollIntoView({ block: 'start' });
              el.style.scrollMarginTop = margin;
            });
            row.detail = side + '-' + name + '-panel.png';
            await page.screenshot({ path: resolve(out, row.detail), animations: 'disabled', caret: 'hide' });
            await page.evaluate(() => {
              document.querySelectorAll('*').forEach((el) => {
                if (el.scrollTop) el.scrollTop = 0;
              });
              window.scrollTo(0, 0);
            });
          }
        }
        await page.screenshot({ path: resolve(out, row.file), animations: 'disabled', caret: 'hide' });
        await page.close();
        console.log(
          side,
          name,
          row.errors.length ? row.errors : 'OK',
          row.clipped?.length || 0,
          'clipping candidates',
        );
      }
  }
  if (data.rows.some((r) => r.errors.length)) process.exitCode = 1;
  await report(data, out);
  console.log(resolve(out, 'index.html'));
} finally {
  await browser.close();
}
