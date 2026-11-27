// Translation completeness checks:  npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import en from '../src/i18n/en.js';
import uz from '../src/i18n/uz.js';
import ru from '../src/i18n/ru.js';

const LANGS = { uz, ru };
const params = (v) => {
  const strings = typeof v === 'object' ? Object.values(v) : [v];
  return new Set(strings.flatMap((s) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1])));
};
const strings = (v) => (typeof v === 'object' ? Object.values(v) : [v]);

// Strings that are legitimately identical across languages (brand name, unit symbols, ISO-like labels).
const SAME_AS_ENGLISH = new Set(['app.title', 'unit.km2', 'cmp.noDataAria']);

for (const [code, dict] of Object.entries(LANGS)) {
  test(`${code}: has every English key and no extras`, () => {
    const missing = Object.keys(en).filter((k) => !(k in dict));
    const extra = Object.keys(dict).filter((k) => !(k in en));
    assert.deepEqual(missing, [], `missing in ${code}`);
    assert.deepEqual(extra, [], `unknown keys in ${code}`);
  });

  test(`${code}: same {placeholders} as English for every key`, () => {
    for (const k of Object.keys(en)) {
      assert.deepEqual([...params(dict[k])].sort(), [...params(en[k])].sort(), `${code} ${k}`);
    }
  });

  test(`${code}: no empty values, no visible key names, nothing left in English`, () => {
    for (const [k, v] of Object.entries(dict)) {
      for (const s of strings(v)) {
        assert.ok(s.trim().length > 0, `${code} ${k} is empty`);
        assert.notEqual(s, k, `${code} ${k} shows its own key`);
      }
      const hasWords = typeof v === 'string' && /\p{L}/u.test(v.replace(/\{\w+\}/g, ''));
      if (hasWords && !SAME_AS_ENGLISH.has(k) && typeof en[k] === 'string') {
        assert.notEqual(v, en[k], `${code} ${k} is still English`);
      }
    }
  });

  test(`${code}: plural entries define "other"`, () => {
    for (const [k, v] of Object.entries(dict)) if (typeof v === 'object') assert.ok(v.other, `${code} ${k} lacks "other"`);
  });
}

test('ru: plural entries cover all Russian categories', () => {
  for (const [k, v] of Object.entries(ru)) if (typeof v === 'object') for (const f of ['one', 'few', 'many', 'other']) assert.ok(v[f], `ru ${k}.${f}`);
});

test('uz: Latin script only (no Cyrillic) and a single apostrophe convention', () => {
  for (const [k, v] of Object.entries(uz)) {
    for (const s of strings(v)) {
      assert.ok(!/[Ѐ-ӿ]/.test(s), `uz ${k} contains Cyrillic`);
      assert.ok(!/[oOgG]['`ʻʼ]/.test(s), `uz ${k} uses a non-standard apostrophe after o/g: ${s}`);
      assert.ok(!/[ʻʼ]/.test(s), `uz ${k} mixes in U+02BB/U+02BC`);
    }
  }
});

test('ru: Cyrillic text (no accidental English UI words)', () => {
  const banned = /\b(Population|Currency|Religion|Explore|Compare|Sources|Search|countries)\b/;
  for (const [k, v] of Object.entries(ru)) for (const s of strings(v)) assert.ok(!banned.test(s), `ru ${k}: ${s}`);
});

test('uz: no English UI words left', () => {
  const banned = /\b(Population|Currency|Religion|Explore|Compare|Sources|Search|countries|people)\b/;
  for (const [k, v] of Object.entries(uz)) for (const s of strings(v)) assert.ok(!banned.test(s), `uz ${k}: ${s}`);
});
