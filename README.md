# WorldOS

Interactive 3D world data explorer: rotate a globe, click or search any country, see its population, land area,
urbanization, electricity access, **currency** and **religion**, and compare two countries side by side.
Light and dark themes; Uzbek, Russian and English.

Vanilla JS + Vite. Dependencies: `globe.gl` (bundles Three.js), `vite`, local font/flag assets. No backend; once built,
the app makes no network requests.

## Run

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # static site in dist/ (relative paths, host anywhere)
npm run preview    # serve dist/ at http://localhost:4173
```

## Theme and language

- **Theme** (sun/moon button, top right): follows the system setting on the first visit; the choice is saved
  (`localStorage: worldos.theme`). It is applied by a tiny inline script in `index.html` before first paint (no flash).
  All colours are CSS tokens in `src/style.css`; the globe reads the same tokens (`--g-*`, `--ramp-*`) and restyles in place.
- **Language** (UZ / RU / ENG menu): Uzbek (Latin) by default; saved (`worldos.lang`). All text lives in
  `src/i18n/{en,uz,ru}.js` — add a key to `en.js` and the unit tests tell you which languages still lack it.
  Switching theme or language re-renders text/colours only: selection, search text, camera, zoom and layer are untouched.
- Country, currency and capital names are **not hand-translated**: Russian/English come from the browser's `Intl.DisplayNames`,
  Uzbek from the CLDR `uz` locale bundled in `src/data/uz-names.json` (Chrome's `Intl` has no Uzbek data), capitals from Wikidata.

## Data

Everything is bundled locally in `src/data/` and `public/flags/` (works offline). Each dataset keeps its own source and year,
keyed by ISO3 country id (never by name).

| Data | File | Source | Reference |
| --- | --- | --- | --- |
| Population, land area, urbanization, electricity access, capital, region | `countries.json` | World Bank (WDI), most recent value per country | year shown per number |
| Country boundaries | `boundaries.json` | Natural Earth 1:50m (public domain) | |
| Flags | `public/flags/` | flag-icons (MIT) | |
| Currencies (ISO 4217 codes; several when several are legal tender) | `currency.json` | Unicode CLDR 48 | built 2026-10-19 |
| Religious composition | `religion.json` | Pew Research Center, *Religious Composition by Country, 2010–2020* (2025) | 2020 estimates |
| Official / preferred religion | `religion.json` | Pew Research Center, *Many Countries Favor Specific Religions, Officially or Unofficially* (2017), Appendix A | as of **2015** |
| Capital names in Uzbek, Russian | `capitals.json` | Wikidata (CC0) | 2026-10-19 |
| Uzbek country / currency names, months | `uz-names.json` | Unicode CLDR 48, `uz` locale | |

Raw sources (with URLs and retrieval dates) are in `scripts/source/`; `npm run data:extra` rebuilds the three extra datasets
from them offline. `npm run data` refreshes the World Bank snapshot (needs internet).

### What the religion section means

- **Religion and the state** is Pew's classification of how each government treats religion in law and policy (official religion /
  preferred religion / neither). It says nothing about what residents believe, and it is a **2015** snapshot — laws may have changed since.
- **Religious affiliation of the population** is a 2020 *estimate of self-identified affiliation* (not practice), rounded. "Other religions"
  includes folk religions, Sikhs, Baha'is, Jains and others. Groups under 0.5% are summarised, not drawn.
- The two are shown separately on purpose: an official religion is not a statement that everyone follows it.

### Coverage and limitations

- World Bank: 215 of 242 map territories. Territories it does not cover show "No data" — nothing is estimated.
- Currency: 238 territories. None for Somaliland, Northern Cyprus, Siachen Glacier, Antarctica (CLDR has no record).
  CLDR lists legal tender but not which currency dominates day to day; the national currency is listed first, others are marked "also legal tender".
- Religion: composition for 195 territories, government classification for 199. Territories Pew does not cover (e.g. Vatican, Somaliland)
  show an "unavailable" note. Pew's French overseas departments and the Channel Islands are not separate map territories here.
- Pew's 2015 category "hostile relationship with religious institutions" (10 countries) is kept in the data but shown as
  "no official or preferred religion", because that judgement is old and contested.
- Uzbek has no CLDR plural distinctions; Russian plurals (раз/раза, страна/стран) are handled with `Intl.PluralRules`.
- Capital names: 192 have an Uzbek label and 204 a Russian label in Wikidata; the rest fall back to the English name.

## Tests

```bash
npm test                         # unit: translation completeness, data integrity + known facts, WCAG contrast of both themes
npm run build && npm run preview # then, in another terminal:
npm run test:e2e                 # browser: theme, language, data, state preservation, search, compare, layout, errors
```

`test:e2e` needs Chrome/Edge (set `CHROME_PATH` if it is not found); `HEADED=1` runs it with real GPU rendering (window off-screen).

## Layout

```
scripts/build-data.mjs         World Bank + boundaries + flags
scripts/build-extra-data.mjs   currency, religion, capitals, Uzbek names (from scripts/source/)
src/main.js                    app state: tabs, selection, compare slots, layers, theme + language menus
src/theme.js                   light / dark (saved, follows system until chosen)
src/i18n/                      index.js (t(), plurals, number/date formats), en/uz/ru.js, names.js (localized names)
src/globe.js                   globe.gl setup, picking, camera, palette, render-on-demand
src/data.js, src/lookup.js     datasets + accessors, localized search
src/panel.js, src/compare.js   Explore (incl. currency, religion) and Compare panels
src/layers.js                  "colour by" ramps + legend
tests/                         unit tests (node --test) and e2e.mjs (Playwright)
```
