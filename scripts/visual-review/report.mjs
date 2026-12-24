import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { PNG } from 'pngjs';
import pixelmatch from 'pixelmatch';

export function compare(before, after) {
  const { width, height } = before;
  if (width !== after.width || height !== after.height) throw Error('Viewport mismatch');
  const diff = new PNG({ width, height });
  const changed = pixelmatch(before.data, after.data, diff.data, width, height, { threshold: 0.1 });
  return { changed, diff: PNG.sync.write(diff) };
}

const escape = (s) => String(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

export async function report(data, out) {
  const save = (name, body) => writeFile(join(out, name), body);
  const failed = data.rows.filter((r) => r.errors.length);
  const status = failed.length ? 'HOLD' : 'Automated checks passed';
  const lines = [
    '# Dispatch · ' + data.screen,
    '',
    status + ' · Design review pending · Fictional data',
    '',
    'Chromium ' + data.browser + ' · 67% simulated · 390px phone emulation',
    '',
  ];
  for (const [side, source] of Object.entries(data.sources))
    lines.push('- ' + side + ' ' + source.head + (source.dirty ? ' (local changes)' : ''));
  if (
    data.sources.before &&
    data.sources.before.head === data.sources.after.head &&
    !data.sources.before.dirty &&
    !data.sources.after.dirty
  )
    lines.push('', 'Repeatability check on the same revision.');
  const summary = lines.slice(2).join('\n');
  lines.push(
    '',
    'Open index.html for screenshots. Check hierarchy, readability, chart labels, controls and mobile reach. Record PASS or HOLD against the reviewed commit.',
    '',
  );
  let gallery = '';
  for (const row of data.rows.filter((r) => r.side === 'after')) {
    const pair = data.rows.filter((r) => r.name === row.name);
    const images = [];
    const notes = [];
    for (const r of pair) {
      images.push([r.side, await readFile(join(out, r.file))]);
      for (const e of r.errors) notes.push(r.side + ' · ' + e);
      if (r.clipped?.length)
        notes.push(r.side + ' · inspect possible clipping on ' + [...new Set(r.clipped)].join(', '));
    }
    if (pair.length === 2 && !pair.some((r) => r.errors.length)) {
      const { changed, diff } = compare(...images.map(([, bytes]) => PNG.sync.read(bytes)));
      row.changedPixels = changed;
      await save('diff-' + row.name + '.png', diff);
      notes.push(changed.toLocaleString('en-US') + ' changed pixels');
      images.push(['difference', diff]);
    }
    for (const r of pair)
      if (r.detail) images.push([r.side + ' · AI panel', await readFile(join(out, r.detail))]);
    const title = row.name
      .replace('100-', '100% · ')
      .replace('67-', '67% simulated · ')
      .replace('phone-', 'Phone · ');
    lines.push('- ' + title + ' · ' + (notes.join(' · ') || 'OK'));
    gallery +=
      '<section><h2>' +
      title +
      '</h2><p>' +
      escape(notes.join(' · ')) +
      '</p><div>' +
      images
        .map(
          ([label, bytes]) =>
            '<figure><figcaption>' +
            label +
            '</figcaption><img alt="' +
            title +
            ' ' +
            label +
            '" src="data:image/png;base64,' +
            bytes.toString('base64') +
            '"></figure>',
        )
        .join('') +
      '</div></section>';
  }
  await save('review.json', JSON.stringify(data, null, 2) + '\n');
  await save('review.md', lines.join('\n') + '\n');
  await save(
    'index.html',
    `<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>Dispatch · ${data.screen}</title>
<style>body{background:#f3f5fa;color:#172538;font:16px/1.5 system-ui;margin:3vw}header,section{background:white;border-radius:14px;padding:2vw;margin:1rem auto}h1,h2{margin:0}p,pre{color:#475670}pre{white-space:pre-wrap;overflow-wrap:anywhere;font:inherit}div{display:flex;gap:12px;overflow:auto}figure{flex:1;margin:0;min-width:0}figcaption{text-transform:uppercase;font:bold 12px system-ui;letter-spacing:.1em;margin:8px 0}img{max-width:100%;cursor:zoom-in}div:has(.zoom) figure{flex:none}img.zoom{max-width:none;cursor:zoom-out}@media(max-width:800px){div{display:block}figure{overflow:auto}}</style>
<header><h1>Dispatch · ${data.screen}</h1><pre>${escape(summary)}</pre>Click an image for original size. Check labels, hierarchy, contrast and tap targets.</header>
${gallery}<script>document.querySelectorAll('img').forEach(img=>img.onclick=()=>{img.classList.toggle('zoom');img.scrollIntoView({block:'nearest',inline:'start'})})</script></html>`,
  );
}
