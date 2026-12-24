import test from 'node:test';
import assert from 'node:assert/strict';
import { PNG } from 'pngjs';
import { compare } from './report.mjs';
import { inspectLayout } from './scenarios.mjs';

test('same pixels, a visible change, and incompatible captures', () => {
  const a = new PNG({ width: 3, height: 3 });
  a.data.fill(255);
  assert.equal(compare(a, a).changed, 0);
  const b = PNG.sync.read(PNG.sync.write(a));
  b.data.fill(0, 0, 3);
  assert.equal(compare(a, b).changed, 1);
  assert.throws(() => compare(a, { width: 4, height: 3 }), /Viewport mismatch/);
});

test('warn on clipped controls, skip hidden screen reader labels, detect document overflow', (t) => {
  const button = {
    tagName: 'BUTTON',
    classList: ['action'],
    clientWidth: 80,
    scrollWidth: 110,
    clientHeight: 32,
  };
  const sr = { ...button, clientWidth: 1, clientHeight: 1, clip: 'rect(0 0 0 0)' };
  globalThis.innerWidth = 390;
  globalThis.document = {
    documentElement: { scrollWidth: 420 },
    querySelectorAll: () => [button, sr],
    querySelector: () => null,
  };
  globalThis.getComputedStyle = (el) => ({ overflowX: 'hidden', clip: el.clip || 'auto' });
  t.after(() => {
    for (const k of ['document', 'innerWidth', 'getComputedStyle']) delete globalThis[k];
  });
  assert.deepEqual(inspectLayout(), { overflow: 30, clipped: ['button.action'], aiPanel: false });
});
