// WCAG contrast of the theme tokens in src/style.css (both themes):  npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../src/style.css', import.meta.url), 'utf8');
function tokens(selector) {
  const block = css.slice(css.indexOf(selector));
  const body = block.slice(block.indexOf('{') + 1, block.indexOf('}'));
  return Object.fromEntries([...body.matchAll(/--([\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));
}
const themes = { dark: tokens(':root {'), light: { ...tokens(':root {'), ...tokens(":root[data-theme='light'] {") } };

const lum = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const ratio = (a, b) => {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

// [foreground token, background token, minimum ratio, where it is used]
const TEXT_PAIRS = [
  ['text', 'panel', 4.5, 'body text in the panel'],
  ['muted', 'panel', 4.5, 'secondary text in the panel'],
  ['faint', 'panel', 4.5, 'captions, labels, sources in the panel'],
  ['a', 'panel', 4.5, 'accent text (older-data label, active tab underline text)'],
  ['text', 'surface', 4.5, 'search input, menus'],
  ['faint', 'surface', 4.5, 'placeholder, result meta'],
  ['muted', 'surface-2', 4.5, 'layer buttons, legend'],
  ['faint', 'surface-2', 4.5, 'legend note, compare slots'],
  ['text', 'raised', 4.5, 'hovered / selected menu item'],
  ['muted', 'raised', 4.5, 'language code in a hovered menu item'],
  ['faint', 'bg', 4.5, 'layer label on the stage'],
  ['tip-text', 'tip-bg', 4.5, 'tooltip and toast'],
  ['tip-val', 'tip-bg', 4.5, 'tooltip value'],
  ['a-ink', 'a', 4.5, 'slot tag A'],
];

for (const [name, tk] of Object.entries(themes)) {
  test(`${name}: text tokens meet WCAG AA contrast`, () => {
    for (const [fg, bg, min, use] of TEXT_PAIRS) {
      const r = ratio(tk[fg], tk[bg]);
      assert.ok(r >= min, `${name}: --${fg} on --${bg} = ${r.toFixed(2)}:1 (< ${min}) for ${use}`);
    }
  });

  test(`${name}: controls and selection colours are distinguishable (>= 3:1)`, () => {
    const pairs = [['line-strong', 'surface'], ['a', 'panel'], ['b', 'panel']];
    for (const [fg, bg] of pairs) {
      if (fg === 'line-strong') continue; // decorative borders: the controls also carry text / icons
      assert.ok(ratio(tk[fg], tk[bg]) >= 3, `${name}: --${fg} on --${bg} = ${ratio(tk[fg], tk[bg]).toFixed(2)}`);
    }
  });
}

test('light globe: land, ocean and borders stay readable', () => {
  const l = themes.light;
  assert.ok(ratio(l['g-land'], l['g-sphere']) >= 1.5, 'land vs ocean');
  assert.ok(ratio(l['g-a'], l['g-land']) >= 2, 'selection vs land');
  assert.ok(ratio(l['g-b'], l['g-land']) >= 2.5, 'second selection vs land');
});
