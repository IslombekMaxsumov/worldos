// Localized names for countries, capitals, regions and currencies.
// Country / currency names come from CLDR - never a hand-written translation table: Russian and English via the browser's
// Intl.DisplayNames, Uzbek from the CLDR uz locale bundled in data/uz-names.json (Chrome's Intl has no Uzbek data).
// The English dataset name is the tested fallback.
import { countries } from '../data.js';
import capitalData from '../data/capitals.json';
import uzNames from '../data/uz-names.json';
import { getLang, t } from './index.js';

// Territories CLDR has no region code for, and the few names where CLDR's short form is unusual in running text.
const COUNTRY_OVERRIDES = {
  SOL: { uz: 'Somaliland', ru: 'Сомалиленд' },
  CYN: { uz: 'Shimoliy Kipr', ru: 'Северный Кипр' },
  KAS: { uz: 'Siachen muzligi', ru: 'Ледник Сиачен' },
  USA: { ru: 'США' },
};
const CAPITAL_EN_OVERRIDES = { UKR: 'Kyiv' }; // the dataset (World Bank) still carries the old spelling

// One apostrophe convention for Uzbek: o‘ / g‘ use U+2018, the tutuq sign uses U+2019 (matches the UI strings).
const normUz = (s) => (getLang() === 'uz' ? s.replace(/[ʻʼ‘’`']/g, (m, i, str) => (/[ogOG]/.test(str[i - 1] ?? '') ? '‘' : '’')) : s);

const dnCache = {};
function displayNames(type) {
  const k = `${getLang()}:${type}`;
  if (!dnCache[k]) {
    try {
      dnCache[k] = new Intl.DisplayNames([getLang()], { type, fallback: 'none' });
    } catch {
      dnCache[k] = { of: () => undefined };
    }
  }
  return dnCache[k];
}

const countryCache = {};
export function countryName(id) {
  const c = countries[id];
  if (!c) return id;
  const lang = getLang();
  const k = `${lang}:${id}`;
  if (countryCache[k]) return countryCache[k];
  let name = COUNTRY_OVERRIDES[id]?.[lang];
  if (!name && c.iso2) {
    if (lang === 'uz') name = uzNames.territories[c.iso2.toUpperCase()];
    else if (lang === 'ru') name = displayNames('region').of(c.iso2.toUpperCase());
  }
  if (!name || name === c.iso2?.toUpperCase()) name = c.name;
  return (countryCache[k] = normUz(name));
}

export function capitalName(id) {
  const c = countries[id];
  if (!c?.capital) return null;
  const lang = getLang();
  if (lang === 'en') return CAPITAL_EN_OVERRIDES[id] ?? c.capital;
  return capitalData.capitals[id]?.[lang] ?? CAPITAL_EN_OVERRIDES[id] ?? c.capital;
}

/** World Bank region labels (some carry a trailing space) -> translated label. */
export function regionName(c) {
  const raw = (c?.region ?? '').trim();
  if (!raw) return '';
  const key = `region.${raw}`;
  const out = t(key);
  return out === key ? raw : out;
}

const upperFirst = (s) => s.charAt(0).toLocaleUpperCase(getLang()) + s.slice(1);
const curCache = {};
/** "UZS" -> "Uzbekistani som" / "Oʻzbekiston soʻmi" / "Узбекский сум" */
export function currencyName(code) {
  const k = `${getLang()}:${code}`;
  if (curCache[k]) return curCache[k];
  let name;
  if (getLang() === 'en') {
    // currencyDisplay:'name' gives sentence-case CLDR names ("US dollar", "Japanese yen")
    try {
      name = new Intl.NumberFormat('en', { style: 'currency', currency: code, currencyDisplay: 'name', minimumFractionDigits: 0, maximumFractionDigits: 0 })
        .formatToParts(1)
        .find((p) => p.type === 'currency')?.value;
    } catch {
      /* unknown code */
    }
  } else if (getLang() === 'uz') {
    name = uzNames.currencies[code];
  } else {
    name = displayNames('currency').of(code);
  }
  return (curCache[k] = upperFirst(normUz(name && name !== code ? name : code)));
}

/** Symbol only when it adds something: "¥", "€", "₽" - not when it just repeats the code, and not long forms like "F CFA". */
export function currencySymbol(code) {
  try {
    const s = new Intl.NumberFormat('en', { style: 'currency', currency: code, currencyDisplay: 'narrowSymbol' })
      .formatToParts(1)
      .find((p) => p.type === 'currency')?.value;
    return s && s !== code && s.length <= 3 ? s : null;
  } catch {
    return null;
  }
}
