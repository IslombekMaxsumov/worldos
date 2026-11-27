import { t, fmtInt, fmtDec, fmtPct } from './i18n/index.js';

export { fmtInt, fmtPct };

/** 1,463,865,525 -> { num: '1.46', unit: 'billion' }; small values stay exact. Number format and unit word follow the language. */
export function compactPop(n) {
  if (n >= 1e9) return { num: fmtDec(n / 1e9, 2), unit: t('unit.billion') };
  if (n >= 1e6) return { num: fmtDec(n / 1e6, n >= 1e8 ? 0 : n >= 1e7 ? 1 : 2), unit: t('unit.million') };
  return { num: fmtInt(n), unit: '' };
}

/** Short label for the legend, e.g. 37.1M / 37,1 млн */
export function shortNum(n) {
  const sp = (num, unit) => `${num}${/^[A-Za-z]$/.test(unit) ? '' : ' '}${unit}`;
  if (n >= 1e9) return sp(fmtDec(n / 1e9, 2), t('unit.b'));
  if (n >= 1e6) return sp(fmtDec(n / 1e6, n >= 1e7 ? 1 : 2), t('unit.m'));
  if (n >= 1e3) return sp(fmtDec(n / 1e3, n >= 1e5 ? 0 : 1), t('unit.k'));
  return fmtInt(n);
}

export const esc = (s) =>
  String(s).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
