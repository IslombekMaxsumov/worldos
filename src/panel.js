import { countries, meta, extraMeta, rankOf, currencyOf, religionOf } from './data.js';
import { compactPop, esc } from './format.js';
import { t, fmtInt, fmtPct, fmtDate } from './i18n/index.js';
import { countryName, capitalName, regionName, currencyName, currencySymbol } from './i18n/names.js';

export const flagSrc = (c) => (c && c.iso2 ? `${import.meta.env.BASE_URL}flags/${c.iso2}.svg` : null);

export function flagImg(c, cls = 'flag', id) {
  const src = flagSrc(c);
  return src
    ? `<img class="${cls}" src="${src}" alt="${esc(t('flag.alt', { name: countryName(id) }))}" width="64" height="48" onerror="this.className='${cls} flag-none';this.removeAttribute('src')">`
    : `<span class="${cls} flag-none" role="img" aria-label="${esc(t('flag.none'))}"></span>`;
}

const STALE_BEFORE = 2020; // flag values older than this

function yearTag(v) {
  const old = v.year < STALE_BEFORE;
  return `<span class="year${old ? ' old' : ''}" ${old ? `title="${esc(t('stat.oldTip'))}"` : ''}>${v.year}${old ? ` · ${esc(t('stat.old'))}` : ''}</span>`;
}

function bar(v) {
  const w = Math.max(0, Math.min(100, v));
  return `<dd class="meter" role="img" aria-label="${esc(t('stat.meterAria', { value: fmtPct(v) }))}"><i style="width:${w}%"></i></dd>`;
}

/** One indicator row. `desc` finishes the sentence after the value, e.g. "of people live in urban areas". */
function stat(id, c, { key, label, big, desc, withBar }) {
  const v = c[key];
  if (!v) {
    return `<div class="stat"><dt>${esc(label)}</dt><dd class="val none">${esc(t('stat.noData'))}</dd><dd class="sub">${esc(t('stat.notReported'))}</dd></div>`;
  }
  const r = rankOf(id, key);
  return `<div class="stat"><dt>${esc(label)}</dt>
    <dd class="val">${big(v.value)}</dd>${withBar ? bar(v.value) : ''}
    <dd class="sub">${desc(v.value)}${yearTag(v)}</dd>
    ${r ? `<dd class="rank">#${r.rank} <span>${esc(t('rank.of', { total: r.total, n: r.total }))}</span></dd>` : ''}</div>`;
}

function statRows(id, c) {
  const sep = ' · ';
  return [
    stat(id, c, {
      key: 'population',
      label: t('stat.population'),
      big: (n) => {
        const { num, unit } = compactPop(n);
        return `${num}${unit ? ` <small>${esc(unit)}</small>` : ''}`;
      },
      desc: (n) => `${esc(n >= 1e6 ? t('stat.people', { n: fmtInt(n) }) : t('stat.peopleShort'))}${sep}`,
    }),
    stat(id, c, { key: 'area', label: t('stat.area'), big: (n) => `${fmtInt(n)} <small>${esc(t('unit.km2'))}</small>`, desc: () => '' }),
    stat(id, c, { key: 'urban', label: t('stat.urban'), big: (n) => fmtPct(n), desc: () => `${esc(t('stat.urbanDesc'))}${sep}`, withBar: true }),
    stat(id, c, { key: 'electricity', label: t('stat.electricity'), big: (n) => fmtPct(n), desc: () => `${esc(t('stat.electricityDesc'))}${sep}`, withBar: true }),
  ].join('');
}

// ---------- currency ----------
function currencyBlock(id, c) {
  const codes = currencyOf(id);
  const title = t('currency.title', { n: codes?.length ?? 1 });
  if (!codes) return `<section class="block"><h3 class="block-title">${esc(title)}</h3><p class="muted">${esc(t('currency.none'))}</p></section>`;
  const iso2 = (c.iso2 || '').toUpperCase();
  const hasNational = codes.length > 1 && codes.some((k) => k.startsWith(iso2));
  const rows = codes
    .map((code) => {
      const sym = currencySymbol(code);
      const also = hasNational && !code.startsWith(iso2);
      return `<li class="cur">
        <span class="cur-main"><span class="cur-name">${esc(currencyName(code))}</span>${also ? `<span class="cur-note">${esc(t('currency.also'))}</span>` : ''}</span>
        ${sym ? `<span class="cur-sym" aria-hidden="true">${esc(sym)}</span>` : ''}<span class="cur-code">${esc(code)}</span></li>`;
    })
    .join('');
  return `<section class="block"><h3 class="block-title">${esc(title)}</h3><ul class="cur-list">${rows}</ul></section>`;
}

// ---------- religion ----------
const HIDE_BELOW = 0.5; // percent; smaller groups are summarised in a note rather than drawn
const GROUP_ORDER = ['christian', 'muslim', 'unaffiliated', 'hindu', 'buddhist', 'jewish', 'other'];

function governmentBlock(rel) {
  const g = rel?.government;
  const src = extraMeta.religion.government;
  if (!g) return `<div class="sub-block"><h4>${esc(t('religion.gov.title'))}</h4><p class="muted">${esc(t('religion.gov.unavailable'))}</p></div>`;
  const relName = g.religion ? t(`rel.${g.religion}`) : '';
  const status =
    g.status === 'official' ? t('religion.gov.official', { religion: relName })
    : g.status === 'preferred' ? t('religion.gov.preferred', { religion: relName })
    : t('religion.gov.none'); // 'none' and 'hostile': neither an official nor a preferred religion
  return `<div class="sub-block">
    <h4>${esc(t('religion.gov.title'))}</h4>
    <p class="gov-status gov-${g.status}">${esc(status)}</p>
    <p class="meta">${esc(t('religion.gov.asOf', { year: g.year, source: 'Pew Research Center' }))}</p>
    <p class="meta">${esc(t('religion.gov.explain'))}</p>
  </div>`;
}

function compositionBlock(rel) {
  const comp = rel?.composition;
  if (!comp) return `<div class="sub-block"><h4>${esc(t('religion.comp.title'))}</h4><p class="muted">${esc(t('religion.comp.unavailable'))}</p></div>`;
  const all = GROUP_ORDER.map((k) => [k, comp.shares[k] ?? 0]).sort((a, b) => b[1] - a[1]);
  const shown = all.filter(([, v]) => v >= HIDE_BELOW);
  const hidden = all.length - shown.length;
  const rows = shown
    .map(([k, v]) => {
      const label = t(`group.${k}`);
      return `<li class="comp-row">
        <div class="comp-label"><span>${esc(label)}</span><span class="comp-val">${esc(fmtPct(v))}</span></div>
        <div class="comp-track" role="img" aria-label="${esc(t('religion.comp.barAria', { group: label, value: fmtPct(v) }))}"><i style="width:${Math.max(v, 0.6)}%"></i></div></li>`;
    })
    .join('');
  return `<div class="sub-block">
    <h4>${esc(t('religion.comp.title'))}</h4>
    <ul class="comp">${rows}</ul>
    <p class="meta">${esc(t('religion.comp.caption', { year: comp.year, source: 'Pew Research Center' }))}</p>
    ${hidden > 0 ? `<p class="meta">${esc(t('religion.comp.hidden', { pct: fmtPct(HIDE_BELOW) }))}</p>` : ''}
    ${shown.some(([k]) => k === 'other') ? `<p class="meta">${esc(t('religion.comp.other'))}</p>` : ''}
  </div>`;
}

function religionBlock(id) {
  const rel = religionOf(id);
  return `<section class="block"><h3 class="block-title">${esc(t('religion.title'))}</h3>${governmentBlock(rel)}${compositionBlock(rel)}</section>`;
}

const SUGGESTED = ['UZB', 'JPN', 'NGA', 'BRA', 'NOR', 'IND'];

export function renderExplore(root, id, { onCompare, onPick } = {}) {
  const c = id && countries[id];
  if (!c) {
    root.innerHTML = `
      <div class="empty-state">
        <h2>${esc(t('explore.emptyTitle'))}</h2>
        <p>${esc(t('explore.emptyText'))}</p>
        <p class="eyebrow try">${esc(t('explore.tryLabel'))}</p>
        <div class="chips">${SUGGESTED.map((s) => `<button class="chip" data-id="${s}">${esc(countryName(s))}</button>`).join('')}</div>
      </div>`;
    root.querySelectorAll('.chip').forEach((b) => b.addEventListener('click', () => onPick?.(b.dataset.id)));
    return;
  }
  const anyData = c.population || c.area || c.urban || c.electricity;
  const cap = capitalName(id);
  root.innerHTML = `
    <div class="c-head">
      ${flagImg(c, 'flag', id)}
      <div>
        <p class="eyebrow">${esc(regionName(c))}</p>
        <h2>${esc(countryName(id))}</h2>
        <p class="capital">${esc(cap ? t('explore.capital', { name: cap }) : t('explore.capitalNone'))}</p>
      </div>
    </div>
    ${anyData ? '' : `<p class="notice">${esc(t('explore.noStats'))}</p>`}
    <dl class="stats">${statRows(id, c)}</dl>
    ${currencyBlock(id, c)}
    ${religionBlock(id)}
    <button class="btn" id="btn-compare"><span>${esc(t('explore.compareBtn'))}</span> <span aria-hidden="true">→</span></button>`;
  root.querySelector('#btn-compare').addEventListener('click', () => onCompare?.(id));
}

export function renderSources(root) {
  const s = meta.sources;
  const ind = Object.entries(s.indicators)
    .map(([key, i]) => `<a href="${i.url}" target="_blank" rel="noopener">${esc(t(`ind.${key}`))}<span> · ${i.code}</span></a>`)
    .join('');
  const link = (href, text) => `<a href="${href}" target="_blank" rel="noopener">${esc(text)}</a>`;
  const rel = extraMeta.religion;
  root.innerHTML = `
    <h3>${esc(t('sources.title'))}</h3>
    <p>${esc(t('sources.wb', { date: fmtDate(meta.worldBankLastUpdated || meta.generated) }))}</p>
    <div class="source-list">${ind}</div>
    <p>${t('sources.currency', { source: link(extraMeta.currency.url, 'Unicode CLDR 48') })}</p>
    <p>${t('sources.religion', { composition: link(rel.composition.url, 'Pew Research Center'), government: link(rel.government.url, 'Pew Research Center') })}</p>
    <p>${t('sources.capitals', { source: link('https://www.wikidata.org', 'Wikidata') })}</p>
    <p>${esc(t('sources.boundaries'))}</p>`;
}
