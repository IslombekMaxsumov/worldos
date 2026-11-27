// Builds the local datasets used by WorldOS (run once: `npm run data`).
//   src/data/boundaries.json  - trimmed Natural Earth 50m boundaries (public domain)
//   src/data/countries.json     - World Bank indicators + country metadata, keyed by ISO3
// Values are copied verbatim from the World Bank API. Missing values stay null.
import { mkdir, writeFile, readFile, copyFile, readdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(root, 'src', 'data');
const NE_URL =
  'https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_50m_admin_0_countries.geojson';
const WB = 'https://api.worldbank.org/v2';

const INDICATORS = {
  population: { code: 'SP.POP.TOTL', label: 'Population, total' },
  area: { code: 'AG.LND.TOTL.K2', label: 'Land area (sq. km)' },
  urban: { code: 'SP.URB.TOTL.IN.ZS', label: 'Urban population (% of total population)' },
  electricity: { code: 'EG.ELC.ACCS.ZS', label: 'Access to electricity (% of population)' },
};

async function getJSON(url, tries = 4) {
  for (let i = 1; i <= tries; i++) {
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.json();
    } catch (e) {
      if (i === tries) throw new Error(`${url}: ${e.message}`);
      await new Promise((r) => setTimeout(r, 1000 * i));
    }
  }
}

const round = (n) => Math.round(n * 100) / 100;
const roundCoords = (c) => (typeof c[0] === 'number' ? [round(c[0]), round(c[1])] : c.map(roundCoords));

// ---------- boundaries ----------
console.log('Boundaries: downloading Natural Earth 50m ...');
const ne = await getJSON(NE_URL);
const seen = new Set();
const features = [];
for (const f of ne.features) {
  const p = f.properties;
  let id = p.ISO_A3_EH && p.ISO_A3_EH !== '-99' ? p.ISO_A3_EH : p.ADM0_A3;
  if (p.ADM0_A3 === 'KOS') id = 'XKX'; // World Bank code for Kosovo
  if (seen.has(id)) id = p.ADM0_A3; // dependencies mapped to a sovereign's code
  if (seen.has(id)) continue;
  seen.add(id);
  const iso2 = p.ISO_A2_EH && p.ISO_A2_EH !== '-99' ? p.ISO_A2_EH : p.ADM0_A3 === 'KOS' ? 'XK' : null;
  features.push({
    type: 'Feature',
    properties: { id, name: p.NAME_LONG || p.NAME, short: p.NAME, iso2, continent: p.CONTINENT },
    geometry: { type: f.geometry.type, coordinates: roundCoords(f.geometry.coordinates) },
  });
}

// ---------- World Bank ----------
console.log('World Bank: country metadata ...');
const meta = await getJSON(`${WB}/country?format=json&per_page=400`);
const wbCountries = {};
for (const c of meta[1]) {
  if (c.region.value === 'Aggregates') continue;
  wbCountries[c.id] = {
    iso2: c.iso2Code,
    capital: c.capitalCity || null,
    region: c.region.value,
    income: c.incomeLevel.value,
  };
}

const indicatorData = {};
let lastUpdated = null;
for (const [key, ind] of Object.entries(INDICATORS)) {
  console.log(`World Bank: ${ind.code} ...`);
  // mrnev=1 -> most recent non-empty value for each country
  const res = await getJSON(`${WB}/country/all/indicator/${ind.code}?format=json&mrnev=1&per_page=1000`);
  if (res[0].pages > 1) throw new Error(`${ind.code}: more than one page`);
  lastUpdated = res[0].lastupdated;
  indicatorData[key] = {};
  for (const row of res[1]) {
    if (row.value == null) continue;
    indicatorData[key][row.countryiso3code] = { value: row.value, year: Number(row.date) };
  }
}

// ---------- merge ----------
const countries = {};
const missingFromWB = [];
for (const f of features) {
  const { id, name, short, iso2, continent } = f.properties;
  const wb = wbCountries[id];
  if (!wb) missingFromWB.push(name);
  const entry = {
    name,
    short: short !== name ? short : undefined,
    iso2: (wb?.iso2 || iso2 || '').toLowerCase() || null,
    capital: wb?.capital ?? null,
    region: wb?.region ?? continent ?? null,
  };
  for (const key of Object.keys(INDICATORS)) entry[key] = indicatorData[key][id] ?? null;
  countries[id] = entry;
  // geometry only needs the id
  f.properties = { id };
}

const dataset = {
  meta: {
    generated: new Date().toISOString().slice(0, 10),
    worldBankLastUpdated: lastUpdated,
    sources: {
      indicators: Object.fromEntries(
        Object.entries(INDICATORS).map(([k, v]) => [
          k,
          { code: v.code, label: v.label, url: `https://data.worldbank.org/indicator/${v.code}` },
        ])
      ),
      boundaries: 'Natural Earth 1:50m Admin 0 - Countries (public domain), naturalearthdata.com',
      flags: 'flag-icons (MIT), github.com/lipis/flag-icons',
    },
  },
  countries,
};

await mkdir(outDir, { recursive: true });
await writeFile(join(outDir, 'countries.json'), JSON.stringify(dataset));
await writeFile(join(outDir, 'boundaries.json'), JSON.stringify({ type: 'FeatureCollection', features }));

// ---------- flags (local copy of the 4x3 SVGs) ----------
const flagSrc = join(root, 'node_modules', 'flag-icons', 'flags', '4x3');
const flagDst = join(root, 'public', 'flags');
await mkdir(flagDst, { recursive: true });
let flagCount = 0;
for (const file of await readdir(flagSrc)) {
  await copyFile(join(flagSrc, file), join(flagDst, file));
  flagCount++;
}

const count = (k) => Object.values(countries).filter((c) => c[k]).length;
console.log(`\nFeatures: ${features.length}; flags copied: ${flagCount}`);
console.log(`With data -> population ${count('population')}, area ${count('area')}, urban ${count('urban')}, electricity ${count('electricity')}`);
console.log(`Not in World Bank (${missingFromWB.length}): ${missingFromWB.join(', ')}`);
const noFlag = Object.entries(countries).filter(([, c]) => !c.iso2 || !existsSync(join(flagDst, `${c.iso2}.svg`)));
console.log(`No flag file: ${noFlag.map(([id, c]) => `${c.name}(${id})`).join(', ') || 'none'}`);

