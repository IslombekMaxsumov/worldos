import { countries } from './data.js';
import { getLang, compare } from './i18n/index.js';
import { countryName, capitalName } from './i18n/names.js';

// Strip accents and every apostrophe-like mark so "o'zbekiston", "oʻzbekiston" and "Ozbekiston" all match.
const fold = (s) =>
  (s || '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[ʻʼ‘’'`´]/g, '')
    .toLowerCase();

// One index per language, built the first time that language is searched.
const indexes = {};
function indexFor(lang) {
  if (indexes[lang]) return indexes[lang];
  return (indexes[lang] = Object.entries(countries).map(([id, c]) => {
    const name = countryName(id);
    return {
      id,
      name,
      // earlier entries outrank later ones: shown name, English name, short English name, capital(s), ISO code
      haystack: [name, c.name, c.short, capitalName(id), c.capital, id].map(fold),
    };
  }));
}

export function searchCountries(query, limit = 8) {
  const q = fold(query.trim());
  if (!q) return [];
  const scored = [];
  for (const item of indexFor(getLang())) {
    let best = -1;
    item.haystack.forEach((h, i) => {
      if (!h) return;
      let s = -1;
      if (h === q) s = 100;
      else if (h.startsWith(q)) s = 80;
      else if (h.split(/[\s,.-]+/).some((w) => w.startsWith(q))) s = 60;
      else if (q.length >= 3 && h.includes(q)) s = 40;
      if (s >= 0) best = Math.max(best, s - Math.min(i, 3) * 5); // name matches outrank capital/code matches
    });
    if (best >= 0) scored.push({ id: item.id, score: best, name: item.name });
  }
  scored.sort((a, b) => b.score - a.score || compare(a.name, b.name));
  return scored.slice(0, limit).map((s) => s.id);
}
