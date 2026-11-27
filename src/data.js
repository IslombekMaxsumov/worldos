import dataset from './data/countries.json';
import boundaries from './data/boundaries.json';
import currencyData from './data/currency.json';
import religionData from './data/religion.json';

export const meta = dataset.meta;
export const countries = dataset.countries; // keyed by ISO3
export const features = boundaries.features; // GeoJSON features, properties.id = ISO3

// Currency (CLDR) and religion (Pew) live in their own files: different sources, years and update schedules than the World Bank indicators.
export const extraMeta = { currency: currencyData.meta, religion: religionData.meta };
export const currencyOf = (id) => currencyData.countries[id] ?? null; // ['UZS'] | ['PAB','USD'] | null
export const religionOf = (id) => religionData.countries[id] ?? null; // { composition?: {year, shares}, government?: {year, status, religion?} }

export const INDICATORS = [
  { key: 'population', label: 'Population', short: 'Population', unit: '' },
  { key: 'area', label: 'Land area', short: 'Land area', unit: 'km²' },
  { key: 'urban', label: 'Urbanization', short: 'Urbanization', unit: '%' },
  { key: 'electricity', label: 'Electricity access', short: 'Electricity', unit: '%' },
];

// rank of a country among all countries that have a value for the indicator (1 = highest)
const rankCache = {};
export function rankOf(id, key) {
  if (!rankCache[key]) {
    const sorted = Object.entries(countries)
      .filter(([, c]) => c[key])
      .sort((a, b) => b[1][key].value - a[1][key].value);
    rankCache[key] = { total: sorted.length, pos: new Map(sorted.map(([cid], i) => [cid, i + 1])) };
  }
  const { total, pos } = rankCache[key];
  return pos.has(id) ? { rank: pos.get(id), total } : null;
}

export const hasData = (id) => {
  const c = countries[id];
  return !!c && INDICATORS.some((i) => c[i.key]);
};

// ---------- geometry helpers: where to look when focusing a country ----------
function ringStats(ring) {
  let minLat = 90, maxLat = -90, minLng = 180, maxLng = -180, a = 0, cx = 0, cy = 0;
  for (let i = 0; i < ring.length - 1; i++) {
    const [x0, y0] = ring[i];
    const [x1, y1] = ring[i + 1];
    const cross = x0 * y1 - x1 * y0;
    a += cross;
    cx += (x0 + x1) * cross;
    cy += (y0 + y1) * cross;
  }
  for (const [x, y] of ring) {
    if (y < minLat) minLat = y;
    if (y > maxLat) maxLat = y;
    if (x < minLng) minLng = x;
    if (x > maxLng) maxLng = x;
  }
  a /= 2;
  const mid = { lng: (minLng + maxLng) / 2, lat: (minLat + maxLat) / 2 };
  const centroid = Math.abs(a) > 1e-9 ? { lng: cx / (6 * a), lat: cy / (6 * a) } : mid;
  return { area: Math.abs(a), centroid, mid, minLat, maxLat, minLng, maxLng };
}

/** Camera target that frames two countries: great-circle midpoint, altitude from their separation. */
export function viewForPair(idA, idB) {
  const a = viewFor(idA);
  const b = viewFor(idB);
  const rad = Math.PI / 180;
  const vec = ({ lat, lng }) => [Math.cos(lat * rad) * Math.cos(lng * rad), Math.cos(lat * rad) * Math.sin(lng * rad), Math.sin(lat * rad)];
  const va = vec(a);
  const vb = vec(b);
  const sum = va.map((x, i) => x + vb[i]);
  const len = Math.hypot(...sum);
  const theta = Math.acos(Math.max(-1, Math.min(1, va.reduce((s, x, i) => s + x * vb[i], 0)))) / rad;
  if (len < 1e-6) return { lat: a.lat, lng: a.lng, altitude: 3.2 }; // antipodal
  const m = sum.map((x) => x / len);
  const altitude = Math.min(3.2, Math.max(1.4, 1 + theta / 40)); // further apart -> pull back
  return { lat: Math.asin(m[2]) / rad, lng: Math.atan2(m[1], m[0]) / rad, altitude };
}

const viewCache = new Map();
/** Camera target for a country: centroid of its largest landmass + a zoom altitude. */
export function viewFor(id) {
  if (viewCache.has(id)) return viewCache.get(id);
  const f = features.find((x) => x.properties.id === id);
  let view = { lat: 0, lng: 0, altitude: 1.6 };
  if (f) {
    const polys = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates;
    let main = null;
    for (const p of polys) {
      const s = ringStats(p[0]);
      if (!main || s.area > main.area) main = s;
    }
    const spanLat = main.maxLat - main.minLat;
    const spanLng = (main.maxLng - main.minLng) * Math.cos((main.mid.lat * Math.PI) / 180);
    const span = Math.max(spanLat, spanLng, 1);
    view = {
      lat: main.centroid.lat,
      lng: main.centroid.lng,
      altitude: Math.min(2.0, Math.max(0.7, 0.7 + span / 30)),
    };
  }
  viewCache.set(id, view);
  return view;
}
