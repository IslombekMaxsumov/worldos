import { countries } from './data.js';
import { shortNum } from './format.js';
import { t, fmtPct } from './i18n/index.js';

// The colour ramp is a theme token (--ramp-0 ... --ramp-4 in style.css): lightness-only, so the amber / blue
// selection colours stay free in both themes. Read lazily and re-read when the theme changes.
const RAMP_VARS = [0, 1, 2, 3, 4].map((i) => `--ramp-${i}`);
let RGB = null;

const hex2rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const rgb2hex = (c) => `#${c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`;

export function refreshRamp() {
  const cs = getComputedStyle(document.documentElement);
  RGB = RAMP_VARS.map((v) => hex2rgb(cs.getPropertyValue(v).trim()));
}

export const LAYERS = [
  { key: 'none' },
  { key: 'population', log: true },
  { key: 'urban' },
  // most countries sit at 95-100%, so a cubic curve keeps low-access regions visible
  { key: 'electricity', power: 3 },
];

export function ramp(t01) {
  if (!RGB) refreshRamp();
  const x = Math.max(0, Math.min(1, t01)) * (RGB.length - 1);
  const i = Math.min(RGB.length - 2, Math.floor(x));
  const f = x - i;
  return rgb2hex(RGB[i].map((v, k) => v + (RGB[i + 1][k] - v) * f));
}

/** Hover tint: lighten on the dark theme, darken on the light theme, so the hovered country always stands out. */
export function hoverTint(hex, amount = 0.3) {
  const toward = document.documentElement.dataset.theme === 'light' ? 0 : 255;
  return rgb2hex(hex2rgb(hex).map((v) => v + (toward - v) * (toward ? amount : amount * 0.6)));
}

/** Returns { colorOf(id), valueText(id), legend() } for a layer key, or null for "none". Text is produced per call, in the current language. */
export function buildLayer(key) {
  const def = LAYERS.find((l) => l.key === key);
  if (!def || key === 'none') return null;

  const vals = Object.entries(countries)
    .filter(([, c]) => c[key])
    .map(([id, c]) => [id, c[key].value]);

  let norm;
  let legend;
  if (def.log) {
    const logs = vals.map(([, v]) => Math.log10(v));
    const lo = Math.min(...logs);
    const hi = Math.max(...logs);
    norm = (v) => (Math.log10(v) - lo) / (hi - lo);
    legend = () => ({ min: shortNum(10 ** lo), max: shortNum(10 ** hi), note: t('legend.log') });
  } else {
    const p = def.power ?? 1;
    norm = (v) => (v / 100) ** p;
    legend = () => ({ min: fmtPct(0, 0), max: fmtPct(100, 0), note: p > 1 ? t('legend.curved') : '' });
  }

  const byId = new Map(vals);
  return {
    key,
    colorOf: (id) => (byId.has(id) ? ramp(norm(byId.get(id))) : null),
    valueText: (id) => {
      const c = countries[id]?.[key];
      if (!c) return t('search.noData');
      return key === 'population' ? shortNum(c.value) : fmtPct(c.value);
    },
    legend: () => ({ ...legend(), gradient: `linear-gradient(90deg, ${RAMP_VARS.map((v) => `var(${v})`).join(', ')})` }),
  };
}
