import '@fontsource/ibm-plex-sans/latin-400.css';
import '@fontsource/ibm-plex-sans/latin-ext-400.css';
import '@fontsource/ibm-plex-sans/latin-ext-500.css';
import '@fontsource/ibm-plex-sans/latin-ext-600.css';
import '@fontsource/ibm-plex-sans/latin-500.css';
import '@fontsource/ibm-plex-sans/latin-600.css';
import '@fontsource/ibm-plex-sans/cyrillic-400.css';
import '@fontsource/ibm-plex-sans/cyrillic-500.css';
import '@fontsource/ibm-plex-sans/cyrillic-600.css';
import '@fontsource/ibm-plex-mono/latin-400.css';
import '@fontsource/ibm-plex-mono/latin-500.css';
import '@fontsource/ibm-plex-mono/latin-ext-400.css';
import '@fontsource/ibm-plex-mono/latin-ext-500.css';
import '@fontsource/ibm-plex-mono/cyrillic-400.css';
import '@fontsource/ibm-plex-mono/cyrillic-500.css';
import './style.css';

import { countries, viewForPair } from './data.js';
import { initTheme, getTheme, toggleTheme, onThemeChange } from './theme.js';
import { LANGS, getLang, setLang, onLangChange, applyStatic, t } from './i18n/index.js';
import { countryName } from './i18n/names.js';
import { createGlobe } from './globe.js';
import { createSearch } from './search.js';
import { renderExplore, renderSources } from './panel.js';
import { renderCompare } from './compare.js';
import { LAYERS, buildLayer, refreshRamp } from './layers.js';
import { esc } from './format.js';

const $ = (sel) => document.querySelector(sel);

const state = {
  tab: 'explore',
  selected: null, // explorer country
  cmp: { a: null, b: null, active: 'a' },
  layer: null,
};

initTheme();

// ---------- globe ----------
const globe = createGlobe($('#globe'), {
  onSelect: pick,
  tooltip(id) {
    const val = state.layer ? `<span class="tip-val">${esc(state.layer.valueText(id))}</span>` : '';
    return `<div class="tip">${esc(countryName(id))}${val}</div>`;
  },
});

// ---------- search ----------
const search = createSearch({ input: $('#search'), list: $('#results'), onPick: pick });
// The idle spin keeps the renderer busy (and moves targets away): end it on the first interaction anywhere,
// so clicking tabs/layers or typing a search never competes with a continuously rendering globe.
for (const ev of ['pointerdown', 'keydown']) document.addEventListener(ev, () => globe.stopAutoRotate(), { once: true, passive: true });

// ---------- selection logic ----------
let toastTimer;
function toast(msg) {
  const el = $('#toast');
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (el.hidden = true), 2600);
}

/** A country was chosen via the globe or the search box. */
function pick(id) {
  if (state.tab === 'explore') {
    state.selected = id;
  } else {
    const { cmp } = state;
    const other = cmp.active === 'a' ? 'b' : 'a';
    if (cmp[other] === id) {
      toast(t('toast.duplicate', { name: countryName(id), slot: other.toUpperCase() }));
      return;
    }
    cmp[cmp.active] = id;
    cmp.active = !cmp[other] ? other : cmp.active; // advance to the empty slot
  }
  sync({ focus: id });
}

/** Re-render everything that depends on selection state (and the language). Never touches the globe's camera. */
function sync({ focus } = {}) {
  const { cmp } = state;
  if (state.tab === 'explore') {
    globe.setSelection(state.selected);
    renderExplore($('#view-explore'), state.selected, { onCompare: startCompare, onPick: pick });
    search.setPlaceholder(t('search.placeholder'));
  } else {
    globe.setSelection(cmp.a, cmp.b);
    renderCompare($('#view-compare'), cmp, {
      onActivate(slot) {
        cmp.active = slot;
        sync();
      },
      onClear(slot) {
        cmp[slot] = null;
        cmp.active = slot;
        sync();
      },
    });
    search.setPlaceholder(t('search.placeholderSlot', { slot: cmp.active.toUpperCase() }));
  }

  if (focus) {
    if (state.tab === 'compare' && cmp.a && cmp.b) globe.focusView(viewForPair(cmp.a, cmp.b));
    else globe.focus(focus);
  }
}

function startCompare(fromId) {
  const { cmp } = state;
  cmp.a = fromId;
  if (cmp.b === fromId) cmp.b = null;
  cmp.active = cmp.b ? 'a' : 'b';
  setTab('compare');
}

// ---------- tabs ----------
function setTab(tab) {
  state.tab = tab;
  for (const btn of document.querySelectorAll('.tabs [role=tab]')) {
    btn.setAttribute('aria-selected', String(btn.dataset.tab === tab));
  }
  $('#view-explore').hidden = tab !== 'explore';
  $('#view-compare').hidden = tab !== 'compare';
  $('.panel-scroll').scrollTop = 0;
  sync();
  if (tab === 'compare') {
    const { a, b } = state.cmp;
    if (a && b) globe.focusView(viewForPair(a, b));
    else if (a || b) globe.focus(a || b);
  } else if (state.selected) globe.focus(state.selected);
  openSheet();
}
document.querySelectorAll('.tabs [role=tab]').forEach((btn) => btn.addEventListener('click', () => setTab(btn.dataset.tab)));

// ---------- data layer ----------
const layerButtons = $('#layer-buttons');
layerButtons.innerHTML = LAYERS.map((l, i) => `<button type="button" data-layer="${l.key}" data-i18n="layer.${l.key}" aria-pressed="${i === 0}"></button>`).join('');

function renderLegend() {
  const legend = $('#legend');
  if (!state.layer) {
    legend.hidden = true;
    return;
  }
  const lg = state.layer.legend();
  legend.hidden = false;
  legend.innerHTML = `
    <span class="lg-min">${esc(lg.min)}</span>
    <span class="lg-bar" style="background:${lg.gradient}"></span>
    <span class="lg-max">${esc(lg.max)}</span>
    <span class="lg-none"><i></i>${esc(t('legend.noData'))}</span>
    ${lg.note ? `<span class="lg-note">${esc(lg.note)}</span>` : ''}`;
}

layerButtons.addEventListener('click', (e) => {
  const btn = e.target.closest('button[data-layer]');
  if (!btn) return;
  for (const b of layerButtons.children) b.setAttribute('aria-pressed', String(b === btn));
  state.layer = buildLayer(btn.dataset.layer);
  globe.setLayerColor(state.layer ? state.layer.colorOf : null);
  renderLegend();
  globe.refreshTooltip();
});

// ---------- mobile bottom sheet ----------
const panel = $('#panel');
const handle = $('#sheet-handle');
function openSheet() {
  panel.classList.remove('collapsed');
  handle.setAttribute('aria-expanded', 'true');
}
handle.addEventListener('click', () => {
  const collapsed = panel.classList.toggle('collapsed');
  handle.setAttribute('aria-expanded', String(!collapsed));
});

// ---------- theme switch ----------
const themeBtn = $('#theme-btn');
function renderThemeButton() {
  const dark = getTheme() === 'dark';
  // The icon shows the action the button performs: sun = "switch to light", moon = "switch to dark".
  $('#icon-sun').toggleAttribute('hidden', !dark); // SVG elements have no reflected .hidden property
  $('#icon-moon').toggleAttribute('hidden', dark);
  const label = t(dark ? 'theme.toLight' : 'theme.toDark');
  themeBtn.setAttribute('aria-label', label);
  themeBtn.title = label;
}
themeBtn.addEventListener('click', toggleTheme);
onThemeChange(() => {
  refreshRamp(); // new ramp stops for the data layer
  globe.applyTheme(); // recolour in place - no scene rebuild, camera and selection untouched
  renderThemeButton();
});

// ---------- language menu ----------
const langBtn = $('#lang-btn');
const langMenu = $('#lang-menu');
langMenu.innerHTML = LANGS.map(
  (l) => `<li role="none"><button type="button" role="menuitemradio" data-lang="${l.code}" aria-checked="false"><span class="code">${l.short}</span><span lang="${l.code}">${l.name}</span></button></li>`
).join('');

function renderLangButton() {
  const cur = LANGS.find((l) => l.code === getLang());
  $('#lang-current').textContent = cur.short;
  langBtn.setAttribute('aria-label', `${t('lang.label')}: ${cur.name}`);
  langBtn.title = `${t('lang.label')}: ${cur.name}`;
  langMenu.querySelectorAll('button').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.lang === cur.code)));
}
function setMenu(open, { focus = false } = {}) {
  langMenu.hidden = !open;
  langBtn.setAttribute('aria-expanded', String(open));
  if (open) langMenu.querySelector('[aria-checked="true"]')?.focus();
  else if (focus) langBtn.focus();
}
langBtn.addEventListener('click', () => setMenu(langMenu.hidden));
langMenu.addEventListener('click', (e) => {
  const b = e.target.closest('button[data-lang]');
  if (!b) return;
  setMenu(false, { focus: true });
  setLang(b.dataset.lang);
});
langMenu.addEventListener('keydown', (e) => {
  const items = [...langMenu.querySelectorAll('button')];
  const i = items.indexOf(document.activeElement);
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault();
    items[(i + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length].focus();
  } else if (e.key === 'Escape') {
    setMenu(false, { focus: true });
  } else if (e.key === 'Tab') {
    setMenu(false);
  }
});
document.addEventListener('pointerdown', (e) => {
  if (!langMenu.hidden && !e.target.closest('.lang')) setMenu(false);
});

/** Everything that shows text. Selection, search query, camera, zoom and layer are left exactly as they are. */
function renderLanguage() {
  applyStatic();
  renderLangButton();
  renderThemeButton();
  renderLegend();
  renderSources($('#sources'));
  sync();
  search.refresh();
  globe.refreshTooltip();
}
onLangChange(renderLanguage);

// ---------- init ----------
renderLanguage();

// handy for debugging / automated tests
window.__worldos = { state, globe, pick, setTab };
