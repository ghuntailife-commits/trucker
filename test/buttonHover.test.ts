// The plain button's hover must stay weaker than the filled buttons, or their white words vanish on a white background.
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

const css = readFileSync('app/globals.css', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
it('hovering a plain button never outranks a filled one', () => {
  const rules = [...css.matchAll(/(^|\})\s*(\.btn:hover[^{]*)\{[^}]*background/gm)].map(m => m[2].trim());
  expect(rules).toEqual(['.btn:hover:where(:not(:disabled))']);
  expect(css.indexOf('.btn.primary {')).toBeGreaterThan(css.indexOf('.btn:hover:where'));
});
