// Data integrity + known-fact checks for the currency, religion and localized-name datasets:  npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const load = (f) => JSON.parse(readFileSync(new URL(`../src/data/${f}`, import.meta.url), 'utf8'));
const { countries } = load('countries.json');
const currency = load('currency.json');
const religion = load('religion.json');
const capitals = load('capitals.json');
const uzNames = load('uz-names.json');
const ids = new Set(Object.keys(countries));

test('every record is keyed by a known ISO3 id (never by a translated name)', () => {
  for (const [file, obj] of [['currency', currency.countries], ['religion', religion.countries], ['capitals', capitals.capitals]]) {
    for (const id of Object.keys(obj)) assert.ok(ids.has(id), `${file}: unknown id ${id}`);
  }
});

test('datasets carry source and reference-year metadata', () => {
  assert.ok(currency.meta.source && currency.meta.asOf);
  assert.equal(religion.meta.composition.year, 2020);
  assert.equal(religion.meta.government.year, 2015);
  assert.ok(religion.meta.composition.url.startsWith('https://') && religion.meta.government.url.startsWith('https://'));
});

test('existing World Bank indicators are untouched (still keyed, with years)', () => {
  const uzb = countries.UZB;
  for (const k of ['population', 'area', 'urban', 'electricity']) assert.ok(uzb[k].value > 0 && uzb[k].year >= 2000, k);
  assert.equal(uzb.capital, 'Tashkent');
});

// ---------- currency ----------
test('currency codes are valid ISO 4217 shaped codes', () => {
  for (const [id, list] of Object.entries(currency.countries)) {
    assert.ok(list.length >= 1, id);
    for (const code of list) assert.match(code, /^[A-Z]{3}$/, `${id}: ${code}`);
  }
});

test('known currencies', () => {
  const c = currency.countries;
  assert.deepEqual(c.UZB, ['UZS']);
  assert.deepEqual(c.JPN, ['JPY']);
  assert.deepEqual(c.USA, ['USD']); // the non-tender fund code USN must not appear
  assert.deepEqual(c.FRA, ['EUR']);
  assert.deepEqual(c.BGR, ['EUR']); // euro adopted 2026-01-01
  assert.deepEqual(c.CHE, ['CHF']); // CHE/CHW funds excluded
  assert.deepEqual(c.RUS, ['RUB']);
  assert.deepEqual(c.KAZ, ['KZT']);
  assert.deepEqual(c.ECU, ['USD']);
});

test('countries with several legal-tender currencies list all of them, national currency first', () => {
  const c = currency.countries;
  assert.deepEqual([...c.PAN].sort(), ['PAB', 'USD']);
  assert.equal(c.PAN[0], 'PAB');
  assert.deepEqual([...c.ZWE].sort(), ['USD', 'ZWG']);
  assert.equal(c.ZWE[0], 'ZWG');
  assert.deepEqual([...c.LSO].sort(), ['LSL', 'ZAR']);
  assert.equal(c.LSO[0], 'LSL');
  assert.deepEqual([...c.NAM].sort(), ['NAD', 'ZAR']);
  assert.deepEqual([...c.BTN].sort(), ['BTN', 'INR']);
  assert.deepEqual([...c.HTI].sort(), ['HTG', 'USD']);
});

test('territories without a currency source are left out, not guessed', () => {
  for (const id of ['SOL', 'CYN', 'KAS', 'ATA']) assert.equal(currency.countries[id], undefined, id);
});

// ---------- religion ----------
test('government classification matches the published Pew totals (199 = 43 + 40 + 106 + 10)', () => {
  const tally = {};
  for (const r of Object.values(religion.countries)) if (r.government) tally[r.government.status] = (tally[r.government.status] || 0) + 1;
  assert.deepEqual(tally, { official: 43, preferred: 40, none: 106, hostile: 10 });
});

test('official religion is only set for official / preferred statuses', () => {
  for (const [id, r] of Object.entries(religion.countries)) {
    const g = r.government;
    if (!g) continue;
    if (g.status === 'official' || g.status === 'preferred') assert.ok(g.religion, `${id} needs a religion`);
    else assert.equal(g.religion, undefined, `${id} should not carry a religion`);
  }
});

test('known government classifications (Pew 2015)', () => {
  const g = (id) => religion.countries[id].government;
  assert.deepEqual([g('SAU').status, g('SAU').religion], ['official', 'islam']);
  assert.deepEqual([g('IRN').status, g('IRN').religion], ['official', 'islam']);
  assert.deepEqual([g('DNK').status, g('DNK').religion], ['official', 'christianity']);
  assert.deepEqual([g('ISR').status, g('ISR').religion], ['official', 'judaism']);
  assert.deepEqual([g('BTN').status, g('BTN').religion], ['official', 'buddhism']);
  assert.deepEqual([g('ARG').status, g('ARG').religion], ['preferred', 'christianity']);
  assert.deepEqual([g('RUS').status, g('RUS').religion], ['preferred', 'christianity']);
  assert.equal(g('USA').status, 'none');
  assert.equal(g('FRA').status, 'none');
  assert.equal(g('IND').status, 'none');
  assert.equal(g('JPN').status, 'none');
  assert.equal(g('UZB').status, 'hostile'); // stored as classified; the UI shows it as "no official or preferred religion"
});

test('religious composition: shares are percentages that sum to ~100', () => {
  let n = 0;
  for (const [id, r] of Object.entries(religion.countries)) {
    if (!r.composition) continue;
    n++;
    assert.equal(r.composition.year, 2020);
    const sum = Object.values(r.composition.shares).reduce((a, b) => a + b, 0);
    assert.ok(sum > 99 && sum < 101, `${id} sums to ${sum}`);
    for (const v of Object.values(r.composition.shares)) assert.ok(v >= 0 && v <= 100);
  }
  assert.ok(n >= 190, `only ${n} compositions`);
});

test('known compositions differ from official status (official religion != everyone follows it)', () => {
  const s = (id) => religion.countries[id].composition.shares;
  assert.ok(s('UZB').muslim > 90);
  assert.ok(s('SAU').muslim > 85 && s('SAU').christian > 1); // official Islam, but not the whole population
  assert.ok(s('DNK').christian > 60 && s('DNK').unaffiliated > 10);
  assert.ok(s('FRA').christian < 70 && s('FRA').unaffiliated > 20); // no official religion
  assert.ok(s('JPN').unaffiliated > 40);
  assert.ok(s('IND').hindu > 70 && s('IND').muslim > 10);
});

test('territories Pew does not cover have no invented religion data', () => {
  for (const id of ['ATA', 'VAT', 'SOL', 'CYN']) assert.equal(religion.countries[id]?.composition, undefined, id);
});

// ---------- localized names ----------
test('Uzbek names exist for every country with an ISO code, in Latin script with one apostrophe convention', () => {
  for (const [id, c] of Object.entries(countries)) {
    if (!c.iso2) continue;
    const n = uzNames.territories[c.iso2.toUpperCase()];
    assert.ok(n, `no Uzbek name for ${id}`);
    assert.ok(!/[Ѐ-ӿ]/.test(n) && !/[ʻʼ]/.test(n), `${id}: ${n}`);
  }
  assert.equal(uzNames.territories.UZ, 'O‘zbekiston');
  assert.equal(uzNames.currencies.UZS, 'O‘zbekiston so‘mi');
});

test('every currency in use has an Uzbek name', () => {
  for (const code of new Set(Object.values(currency.countries).flat())) assert.ok(uzNames.currencies[code], code);
});

test('capital translations: Uzbek is Latin, Russian is Cyrillic', () => {
  for (const [id, c] of Object.entries(capitals.capitals)) {
    if (c.uz) assert.ok(!/[Ѐ-ӿ]/.test(c.uz), `${id} uz: ${c.uz}`);
    if (c.ru) assert.ok(/[Ѐ-ӿ]/.test(c.ru), `${id} ru: ${c.ru}`);
  }
  assert.deepEqual(capitals.capitals.UZB, { uz: 'Toshkent', ru: 'Ташкент' });
});
