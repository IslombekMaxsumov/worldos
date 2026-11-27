import { countries } from './data.js';
import { fmtInt, fmtPct, fmtDec, t } from './i18n/index.js';
import { compactPop, esc } from './format.js';
import { countryName } from './i18n/names.js';
import { flagImg } from './panel.js';

const SLOTS = ['a', 'b'];

function slotHTML(slot, id, active) {
  const c = id && countries[id];
  const name = c ? countryName(id) : '';
  const L = slot.toUpperCase();
  const aria = t('cmp.slotAria', { slot: L, name: c ? name : t('cmp.slotEmpty') }) + (active ? ` (${t('cmp.selecting')})` : '');
  return `
    <div class="slot slot-${slot}${active ? ' active' : ''}" data-slot="${slot}">
      <button class="slot-main" data-action="activate" aria-pressed="${active}" aria-label="${esc(aria)}">
        <span class="slot-tag">${L}</span>
        ${c ? `${flagImg(c, 'flag flag-sm', id)}<span class="slot-name">${esc(name)}</span>` : `<span class="slot-empty">${esc(active ? t('cmp.pick') : t('cmp.choose'))}</span>`}
      </button>
      ${c ? `<button class="slot-clear" data-action="clear" aria-label="${esc(t('cmp.remove', { name }))}">×</button>` : ''}
    </div>`;
}

function valueOf(c, key) {
  return c && c[key] ? c[key] : null;
}

/** One metric block: a labelled pair of bars + a one-line takeaway. */
function metricHTML({ title, key, ids, kind, caption, fmt }) {
  const vals = ids.map((id) => valueOf(countries[id], key));
  const max = kind === 'pct' ? 100 : Math.max(...vals.map((v) => v?.value ?? 0)) || 1;
  const rows = ids
    .map((id, i) => {
      const v = vals[i];
      const slot = SLOTS[i];
      const name = countryName(id);
      const w = v ? Math.max(0.6, (v.value / max) * 100) : 0;
      return `
        <div class="m-row">
          <div class="m-label"><i class="dot dot-${slot}"></i><span class="m-name">${esc(name)}</span>
            <span class="m-val">${v ? esc(fmt(v.value)) : `<span class="none">${esc(t('cmp.noData'))}</span>`}</span></div>
          <div class="m-track${kind === 'pct' ? ' pct' : ''}" role="img" aria-label="${esc(`${name}: ${v ? fmt(v.value) : t('cmp.noDataAria')}`)}">
            ${v ? `<i class="m-fill fill-${slot}" style="width:${w}%"></i>` : ''}
          </div>
          ${v ? `<div class="m-year">${v.year}</div>` : ''}
        </div>`;
    })
    .join('');
  return `
    <section class="metric">
      <h3>${esc(title)}<span class="scale">${esc(kind === 'pct' ? t('cmp.scalePct') : t('cmp.relative'))}</span></h3>
      ${rows}
      ${caption ? `<p class="m-caption">${caption}</p>` : ''}
    </section>`;
}

/** Country names are shown in nominative form only (no case endings), so sentences stay correct in every language. */
const strong = (s) => `<strong>${esc(s)}</strong>`;

function captions(a, b) {
  const A = countries[a];
  const B = countries[b];
  const nA = esc(countryName(a));
  const nB = esc(countryName(b));
  const out = {};

  const ratio = (key, kinds) => {
    const x = valueOf(A, key);
    const y = valueOf(B, key);
    if (!x || !y) return esc(t('cmp.notEnough'));
    if (Math.abs(x.value / y.value - 1) < 0.03) return esc(t(kinds.same, { a: '\u0000A', b: '\u0000B' })).replace('\u0000A', nA).replace('\u0000B', nB);
    const [hiId, loId] = x.value > y.value ? [a, b] : [b, a];
    const r = valueOf(countries[hiId], key).value / valueOf(countries[loId], key).value;
    const rounded = r >= 10 ? Math.round(r) : Math.round(r * 10) / 10;
    const mult = t('cmp.times', { x: r >= 10 ? fmtInt(rounded) : fmtDec(rounded, 1), n: rounded });
    return esc(t(kinds.more, { hi: '\u0000H', lo: '\u0000L', mult: '\u0001M' }))
      .replace('\u0000H', esc(countryName(hiId)))
      .replace('\u0000L', esc(countryName(loId)))
      .replace('\u0001M', strong(mult));
  };
  out.population = ratio('population', { same: 'cmp.samePop', more: 'cmp.ratioPop' });
  out.area = ratio('area', { same: 'cmp.sameArea', more: 'cmp.ratioArea' });

  const pts = (key, msg) => {
    const x = valueOf(A, key);
    const y = valueOf(B, key);
    if (!x || !y) return esc(t('cmp.notEnough'));
    const d = Math.abs(x.value - y.value);
    if (d < 0.05) return esc(t('cmp.level', { a: '\u0000A', b: '\u0000B' })).replace('\u0000A', nA).replace('\u0000B', nB);
    const hiId = x.value > y.value ? a : b;
    return esc(t(msg, { hi: '\u0000H', d: '\u0001D' })).replace('\u0000H', esc(countryName(hiId))).replace('\u0001D', strong(fmtDec(d, 1)));
  };
  out.urban = pts('urban', 'cmp.urbanMore');
  const ex = valueOf(A, 'electricity');
  const ey = valueOf(B, 'electricity');
  out.electricity = ex && ey && ex.value >= 99 && ey.value >= 99 ? esc(t('cmp.universal')) : pts('electricity', 'cmp.electricityMore');
  return out;
}

export function renderCompare(root, { a, b, active }, { onActivate, onClear }) {
  const ids = [a, b];
  const ready = a && b;
  const popFmt = (v) => {
    const p = compactPop(v);
    return `${p.num}${p.unit ? ' ' + p.unit : ''}`;
  };

  let body;
  if (ready) {
    const cap = captions(a, b);
    body =
      metricHTML({ title: t('cmp.population'), key: 'population', ids, kind: 'abs', caption: cap.population, fmt: popFmt }) +
      metricHTML({ title: t('cmp.urban'), key: 'urban', ids, kind: 'pct', caption: cap.urban, fmt: (v) => fmtPct(v) }) +
      metricHTML({ title: t('cmp.electricity'), key: 'electricity', ids, kind: 'pct', caption: cap.electricity, fmt: (v) => fmtPct(v) }) +
      metricHTML({ title: t('cmp.area'), key: 'area', ids, kind: 'abs', caption: cap.area, fmt: (v) => `${fmtInt(v)} ${t('unit.km2')}` });
  } else {
    const heading = !a && !b ? t('cmp.emptyTwo') : t('cmp.emptyOne');
    const text = esc(t('cmp.emptyText', { slot: '\u0000S' })).replace('\u0000S', `<strong>${active.toUpperCase()}</strong>`);
    body = `<div class="empty-state"><h2>${esc(heading)}</h2><p>${text}</p></div>`;
  }

  root.innerHTML = `<div class="slots">${slotHTML('a', a, active === 'a')}${slotHTML('b', b, active === 'b')}</div>${body}`;

  root.querySelectorAll('[data-action]').forEach((el) =>
    el.addEventListener('click', () => {
      const slot = el.closest('.slot').dataset.slot;
      (el.dataset.action === 'clear' ? onClear : onActivate)(slot);
    })
  );
}
