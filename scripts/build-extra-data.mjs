// Builds the currency, religion and localized-capital datasets from the raw sources in scripts/source/.
//   npm run data:extra      (offline - reads only local files)
// Output (all keyed by ISO3 country id, the same ids as countries.json / boundaries.json):
//   src/data/currency.json  - legal-tender currencies (ISO 4217 codes)       <- Unicode CLDR 48
//   src/data/religion.json  - religious composition + government relationship <- Pew Research Center
//   src/data/capitals.json  - capital names in Uzbek / Russian                 <- Wikidata
// Nothing is guessed: a country with no matching record simply has no entry.
import { readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = (f) => join(root, 'scripts', 'source', f);
const out = (f) => join(root, 'src', 'data', f);
const readJSON = async (p) => JSON.parse(await readFile(p, 'utf8'));

const { countries } = await readJSON(out('countries.json'));
const BUILD_DATE = '2026-10-19'; // date the raw sources were retrieved (see scripts/source/README.md)

const fold = (s) =>
  (s || '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/&/g, 'and')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

// ---------- name -> ISO3 (Pew uses its own spellings) ----------
const byName = new Map();
for (const [id, c] of Object.entries(countries)) {
  for (const n of [c.name, c.short]) if (n) byName.set(fold(n), id);
}
const ALIASES = {
  'bosnia herzegovina': 'BIH', 'burma myanmar': 'MMR', 'republic of macedonia': 'MKD', swaziland: 'SWZ',
  macau: 'MAC', macao: 'MAC', 'ivory coast': 'CIV', 'cape verde': 'CPV', 'palestinian territories': 'PSE',
  'republic of the congo': 'COG', 'democratic republic of the congo': 'COD', 'federated states of micronesia': 'FSM',
  'czech republic': 'CZE', 'sao tome and principe': 'STP', 'st kitts and nevis': 'KNA', 'st lucia': 'LCA',
  'st vincent and the grenadines': 'VCT', 'u s virgin islands': 'VIR', curacao: 'CUW', 'north macedonia': 'MKD',
  eswatini: 'SWZ', 'timor leste': 'TLS', turkey: 'TUR', 'united states': 'USA', 'south korea': 'KOR',
  'north korea': 'PRK', laos: 'LAO', syria: 'SYR', iran: 'IRN', russia: 'RUS', brunei: 'BRN', moldova: 'MDA', tanzania: 'TZA',
  vietnam: 'VNM', bolivia: 'BOL', venezuela: 'VEN', 'the gambia': 'GMB', gambia: 'GMB', bahamas: 'BHS', 'western sahara': 'ESH',
  kosovo: 'XKX', 'hong kong': 'HKG', taiwan: 'TWN', 'puerto rico': 'PRI', guam: 'GUM', aruba: 'ABW', 'french polynesia': 'PYF',
  'new caledonia': 'NCL',
};
const idOf = (name) => ALIASES[fold(name)] ?? byName.get(fold(name)) ?? null;

// ---------- currency (CLDR) ----------
const cldr = await readJSON(src('cldr-currencyData.json'));
const regionData = cldr.supplemental.currencyData.region;
const currency = {};
for (const [id, c] of Object.entries(countries)) {
  if (!c.iso2) continue;
  const list = regionData[c.iso2.toUpperCase()];
  if (!list) continue;
  const now = [];
  for (const entry of list) {
    const [code, v] = Object.entries(entry)[0];
    if (v._tender === 'false') continue; // funds / accounting units, not legal tender
    if (v._to && v._to <= BUILD_DATE) continue; // withdrawn
    if (v._from && v._from > BUILD_DATE) continue; // not yet introduced
    now.push({ code, from: v._from ?? '' });
  }
  if (!now.length) continue;
  // national currency first (ISO 4217 codes start with the country's alpha-2), then newest first
  const rank = (e) => (e.code.startsWith(c.iso2.toUpperCase()) ? 0 : 1);
  now.sort((a, b) => rank(a) - rank(b) || b.from.localeCompare(a.from));
  currency[id] = now.map((e) => e.code);
}
await writeFile(
  out('currency.json'),
  JSON.stringify({
    meta: {
      source: 'Unicode CLDR 48 - supplemental currencyData (cldr-json 48.2.3)',
      url: 'https://github.com/unicode-org/cldr-json',
      asOf: BUILD_DATE,
      note: 'Currencies that are current legal tender in the region. Non-tender units (funds, accounting units) are excluded. When several are listed, the national currency comes first.',
    },
    countries: currency,
  })
);

// ---------- religion (Pew) ----------
const GROUPS = { Christians: 'christian', Muslims: 'muslim', Unaffiliated: 'unaffiliated', Hindus: 'hindu', Buddhists: 'buddhist', Jews: 'jewish', 'Other religions': 'other' };
const comp = await readJSON(src('pew-religious-composition-2010-2020.json'));
const religion = {};
const unmatched = { composition: [], government: [] };
for (const row of comp) {
  if (row.Year !== 2020) continue;
  const id = idOf(row.Country);
  if (!id) { unmatched.composition.push(row.Country); continue; }
  if (!row.Total) continue;
  const shares = {};
  for (const [pewKey, key] of Object.entries(GROUPS)) shares[key] = Math.round((row[pewKey] / row.Total) * 1000) / 10;
  (religion[id] ||= {}).composition = { year: 2020, shares };
}
const REL = { Christianity: 'christianity', Islam: 'islam', Buddhism: 'buddhism', Judaism: 'judaism', 'Multiple religions': 'multiple' };
for (const row of await readJSON(src('pew-government-religion-2015.json'))) {
  const id = idOf(row.name);
  if (!id) { unmatched.government.push(row.name); continue; }
  const gov = { year: 2015, status: row.section }; // official | preferred | none | hostile
  if (row.religion) gov.religion = REL[row.religion];
  (religion[id] ||= {}).government = gov;
}
await writeFile(
  out('religion.json'),
  JSON.stringify({
    meta: {
      composition: {
        source: 'Pew Research Center - Religious Composition by Country, 2010-2020 (Hackett, Stonawski, Tong, Kramer, Shi & Zanetti, 2025)',
        url: 'https://www.pewresearch.org/religion/feature/religious-composition-by-country-2010-2020/',
        doi: '10.58094/5shf-2d69',
        year: 2020,
        kind: 'estimates of religious affiliation (not practice), rounded; "other" includes folk religions',
      },
      government: {
        source: "Pew Research Center - Many Countries Favor Specific Religions, Officially or Unofficially (2017), Appendix A",
        url: 'https://www.pewresearch.org/religion/2017/10/03/many-countries-favor-specific-religions-officially-or-unofficially/',
        year: 2015,
        kind: "classification of each government's relationship with religion as of 2015",
      },
    },
    countries: religion,
  })
);

// ---------- capitals in Uzbek / Russian (Wikidata) ----------
const wd = await readJSON(src('wikidata-capitals.json'));
const wdBy = new Map();
for (const r of wd) (wdBy.get(r.iso3) || wdBy.set(r.iso3, []).get(r.iso3)).push(r);
const CAPITAL_ALIASES = { // dataset (World Bank) spelling -> Wikidata English label
  'washington d c': 'washington d c', 'nay pyi taw': 'naypyidaw', 'n djamena': 'n djamena', 'kyiv': 'kyiv', 'kiev': 'kyiv',
  'yamoussoukro': 'yamoussoukro', 'sri jayawardenepura kotte': 'sri jayawardenepura kotte', 'washington dc': 'washington d c',
  'sana a': 'sanaa', 'saint george s': 'st george s', 'saint john s': 'st john s', tirane: 'tirana', 'noum ea': 'noumea',
  agana: 'hagatna', tarawa: 'south tarawa',
};
const capitals = {};
const capMiss = [];
for (const [id, c] of Object.entries(countries)) {
  if (!c.capital) continue;
  const rows = wdBy.get(id) || [];
  const want = CAPITAL_ALIASES[fold(c.capital)] ?? fold(c.capital);
  const hit = rows.find((r) => fold(r.en) === want) || rows.find((r) => fold(r.en).startsWith(want) || want.startsWith(fold(r.en)));
  if (!hit) { capMiss.push(`${id}:${c.capital}`); continue; }
  const e = {};
  if (hit.uz) e.uz = hit.uz;
  if (hit.ru) e.ru = hit.ru;
  if (Object.keys(e).length) capitals[id] = e;
}
await writeFile(out('capitals.json'), JSON.stringify({ meta: { source: 'Wikidata (CC0)', url: 'https://www.wikidata.org', asOf: BUILD_DATE }, capitals }));

// ---------- Uzbek names (CLDR uz locale) ----------
// Chrome's built-in Intl has no Uzbek data (region/currency names fall back to English, dates print "M10"),
// so Uzbek country and currency names are bundled from CLDR instead of read from Intl.
const fixUz = (s) => s.replace(/[ʻʼ‘’`']/g, (m, i, str) => (/[ogOG]/.test(str[i - 1] ?? '') ? '‘' : '’')); // o‘ / g‘ -> U+2018, tutuq -> U+2019
const uzTerr = (await readJSON(src('cldr-uz-territories.json'))).main.uz.localeDisplayNames.territories;
const uzCur = (await readJSON(src('cldr-uz-currencies.json'))).main.uz.numbers.currencies;
const uzGreg = (await readJSON(src('cldr-uz-gregorian.json'))).main.uz.dates.calendars.gregorian;
const usedCodes = [...new Set(Object.values(currency).flat())];
const uzTerritories = {};
for (const c of Object.values(countries)) if (c.iso2 && uzTerr[c.iso2.toUpperCase()]) uzTerritories[c.iso2.toUpperCase()] = fixUz(uzTerr[c.iso2.toUpperCase()]);
const uzCurrencies = {};
for (const code of usedCodes) if (uzCur[code]?.displayName) uzCurrencies[code] = fixUz(uzCur[code].displayName);
await writeFile(
  out('uz-names.json'),
  JSON.stringify({
    meta: { source: 'Unicode CLDR 48 - uz locale (cldr-json 48.2.3)', url: 'https://github.com/unicode-org/cldr-json', asOf: BUILD_DATE },
    territories: uzTerritories,
    currencies: uzCurrencies,
    months: Object.values(uzGreg.months.format.wide),
    dateLong: uzGreg.dateFormats.long, // "d-MMMM, y"
  })
);

// ---------- report ----------
console.log(`uz names: ${Object.keys(uzTerritories).length} territories, ${Object.keys(uzCurrencies).length}/${usedCodes.length} currencies; missing currency names: ${usedCodes.filter((c) => !uzCurrencies[c]).join(', ') || 'none'}`);
const n = (o) => Object.keys(o).length;
const ids = Object.keys(countries);
console.log(`countries in dataset: ${ids.length}`);
console.log(`currency: ${n(currency)} (multi-currency: ${Object.entries(currency).filter(([, l]) => l.length > 1).map(([i, l]) => `${i}=${l.join('+')}`).join(' ')})`);
console.log(`religion composition: ${ids.filter((i) => religion[i]?.composition).length}; government classification: ${ids.filter((i) => religion[i]?.government).length}`);
console.log(`capital translations: ${n(capitals)} (uz ${Object.values(capitals).filter((c) => c.uz).length}, ru ${Object.values(capitals).filter((c) => c.ru).length}); capitals with no Wikidata match: ${capMiss.join(', ')}`);
console.log('Pew names with no dataset match (composition):', unmatched.composition.join(', ') || 'none');
console.log('Pew names with no dataset match (government):', unmatched.government.join(', ') || 'none');
const noCur = ids.filter((i) => !currency[i]);
console.log(`no currency (${noCur.length}): ${noCur.map((i) => countries[i].name).join(', ')}`);
