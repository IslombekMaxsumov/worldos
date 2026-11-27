import en from './en.js';
import uz from './uz.js';
import ru from './ru.js';
import uzNames from '../data/uz-names.json';

export const LANGS = [
  { code: 'uz', short: 'UZ', name: 'O‘zbekcha', locale: 'uz-Latn' },
  { code: 'ru', short: 'RU', name: 'Русский', locale: 'ru' },
  { code: 'en', short: 'ENG', name: 'English', locale: 'en' },
];
const DICTS = { en, uz, ru };
const KEY = 'worldos.lang';
export const DEFAULT_LANG = 'uz';

const listeners = new Set();
let lang = DEFAULT_LANG;

function stored() {
  try {
    const v = localStorage.getItem(KEY);
    return DICTS[v] ? v : null;
  } catch {
    return null;
  }
}
lang = stored() ?? DEFAULT_LANG;

export const getLang = () => lang;
export const getLocale = () => LANGS.find((l) => l.code === lang).locale;

export function setLang(next) {
  if (!DICTS[next] || next === lang) return;
  lang = next;
  try {
    localStorage.setItem(KEY, next);
  } catch {
    /* private mode: the choice just won't persist */
  }
  if (typeof document !== 'undefined') document.documentElement.lang = next;
  listeners.forEach((fn) => fn(next));
}
export const onLangChange = (fn) => listeners.add(fn);

let pluralRules = new Map();
const plural = (n) => {
  const loc = getLocale();
  if (!pluralRules.has(loc)) pluralRules.set(loc, new Intl.PluralRules(loc));
  return pluralRules.get(loc).select(n);
};

/**
 * Look up a message. {params} are substituted; plural entries pick a form from params.n.
 * Falls back to English, and (dev only) warns about a missing key. Never returns undefined.
 */
export function t(key, params = {}) {
  let msg = DICTS[lang][key];
  if (msg === undefined) {
    msg = en[key];
    if (import.meta.env?.DEV) console.warn(`[i18n] missing "${key}" for "${lang}"`);
  }
  if (msg === undefined) return key;
  if (typeof msg === 'object') msg = msg[plural(params.n ?? 0)] ?? msg.other;
  return msg.replace(/\{(\w+)\}/g, (_, k) => (params[k] === undefined ? `{${k}}` : String(params[k])));
}

// ---------- static markup: data-i18n="key", data-i18n-attr="aria-label:key;placeholder:key" ----------
export function applyStatic(root = document) {
  root.querySelectorAll('[data-i18n]').forEach((el) => (el.textContent = t(el.dataset.i18n)));
  root.querySelectorAll('[data-i18n-attr]').forEach((el) => {
    for (const pair of el.dataset.i18nAttr.split(';')) {
      const [attr, key] = pair.split(':').map((s) => s.trim());
      if (attr && key) el.setAttribute(attr, t(key));
    }
  });
  document.documentElement.lang = lang;
  document.title = t('app.title');
  document.querySelector('meta[name="description"]')?.setAttribute('content', t('app.description'));
}

// ---------- locale-aware formatting ----------
// Chrome ships no Uzbek data for Intl (numbers come out English-style, dates as "M10"), so Uzbek is formatted by hand
// from the CLDR `uz` patterns: decimal comma, no-break-space thousands separator, "8-oktabr, 2026" dates.
const cache = new Map();
const nf = (opts, locale = getLocale()) => {
  const k = locale + JSON.stringify(opts);
  if (!cache.has(k)) cache.set(k, new Intl.NumberFormat(locale, opts));
  return cache.get(k);
};
const uzSeparators = (s) => s.replace(/[,.]/g, (ch) => (ch === ',' ? '\u00a0' : ','));

export function fmtDec(n, digits = 1) {
  const opts = { minimumFractionDigits: digits, maximumFractionDigits: digits };
  return lang === 'uz' ? uzSeparators(nf(opts, 'en-US').format(n)) : nf(opts).format(n);
}
export const fmtInt = (n) => fmtDec(n, 0);
/** 51.017 -> "51.0%" (en) / "51,0%" (uz) / "51,0 %" (ru) */
export function fmtPct(n, digits = 1) {
  return lang === 'uz' ? `${fmtDec(n, digits)}%` : nf({ style: 'percent', minimumFractionDigits: digits, maximumFractionDigits: digits }).format(n / 100);
}
export function fmtDate(iso) {
  const d = new Date(iso);
  if (Number.isNaN(+d)) return String(iso);
  if (lang === 'uz') return `${d.getUTCDate()}-${uzNames.months[d.getUTCMonth()]}, ${d.getUTCFullYear()}`; // CLDR uz "d-MMMM, y"
  return new Intl.DateTimeFormat(getLocale(), { dateStyle: 'long', timeZone: 'UTC' }).format(d);
}
export const compare = (a, b) => a.localeCompare(b, getLocale());