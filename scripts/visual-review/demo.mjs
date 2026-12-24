import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

export async function bundle(root) {
  const { build } = createRequire(join(root, 'package.json'))('esbuild');
  const result = await build({
    absWorkingDir: root,
    bundle: true,
    write: false,
    outdir: 'unused',
    jsx: 'automatic',
    minify: true,
    logLevel: 'error',
    stdin: {
      resolveDir: root,
      loader: 'tsx',
      contents: `
      import { createRoot } from 'react-dom/client';
      import Page from './app/page';
      createRoot(document.getElementById('root')).render(<Page />);
    `,
    },
    define: {
      'process.env.NODE_ENV': '"production"',
      'process.env': '{}',
      'process.env.NEXT_PUBLIC_SUPABASE_URL': '""',
      'process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY': '""',
    },
    plugins: [
      {
        name: 'fictional',
        setup(b) {
          b.onLoad({ filter: /realSeed\.ts$/ }, () => ({ contents: 'export const REAL_SEED = null' }));
        },
      },
    ],
  });
  const assets = new Map();
  let css = await readFile(join(root, 'app/globals.css'), 'utf8');
  for (const file of result.outputFiles) {
    if (file.path.endsWith('.css')) css += '\n' + file.text;
    if (file.path.endsWith('.js')) assets.set('/app.js', ['application/javascript', file.contents]);
  }
  for (const name of ['Inter', 'JetBrains Mono', 'Source Serif 4']) {
    const id = name.toLowerCase().replaceAll(' ', '-');
    const path = new URL(
      './node_modules/@fontsource-variable/' + id + '/files/' + id + '-latin-wght-normal.woff2',
      import.meta.url,
    );
    assets.set('/' + id, ['font/woff2', await readFile(path)]);
    css += '\n@font-face{font-family:"' + name + '";src:url(/' + id + ');font-weight:100 900}';
  }
  assets.set('/style.css', [
    'text/css',
    css +
      '\n*,*::before,*::after{transition:none!important;animation:none!important;scroll-behavior:auto!important}',
  ]);
  assets.set('/', [
    'text/html',
    '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/style.css"><body><div id="root"></div><script src="/app.js"></script></body></html>',
  ]);
  return assets;
}

export async function render(page, assets, theme, errors) {
  const origin = 'https://dispatch.invalid';
  page.setDefaultTimeout(4500);
  page.on('pageerror', () => errors.push('Uncaught page error'));
  await page.context().route('**/*', (route) => {
    const url = new URL(route.request().url());
    const asset = url.origin === origin && route.request().method() === 'GET' && assets.get(url.pathname);
    if (!asset) {
      errors.push('Blocked unexpected resource or API request');
      return route.abort();
    }
    return route.fulfill({ contentType: asset[0], body: Buffer.from(asset[1]) });
  });
  await page.context().routeWebSocket('**/*', (ws) => {
    errors.push('Blocked WebSocket');
    return ws.close();
  });
  await page.clock.setFixedTime(new Date('2026-12-16T17:00:00Z'));
  await page.addInitScript((theme) => {
    localStorage.setItem('trucker-theme', theme);
    let seed = 17;
    Math.random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  }, theme);
  await page.goto(origin);
  await page.waitForFunction((t) => document.documentElement.dataset.theme === t, theme);
  await page.evaluate(async () => {
    await Promise.all([...document.fonts].map((font) => font.load()));
    await document.fonts.ready;
  });
}
