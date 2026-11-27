import Globe from 'globe.gl';
import { features, viewFor } from './data.js';
import { hoverTint } from './layers.js';

// Palette comes from the CSS tokens (--g-*) so dark and light share one source of truth. Re-read on theme change.
export const COLORS = {};
export function readPalette() {
  const cs = getComputedStyle(document.documentElement);
  const v = (name) => cs.getPropertyValue(name).trim();
  Object.assign(COLORS, {
    sphere: v('--g-sphere'),
    emissive: v('--g-emissive'),
    land: v('--g-land'),
    landHover: v('--g-land-hover'),
    stroke: v('--g-stroke'),
    atmosphere: v('--g-atmosphere'),
    a: v('--g-a'), // primary selection (amber)
    b: v('--g-b'), // second country in a comparison (steel blue)
  });
}
readPalette();

// ---------- point-in-country lookup (used for touch taps) ----------
const inRing = (ring, x, y) => {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
};
const polyBoxes = features.map((f) => {
  const polys = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates;
  return {
    id: f.properties.id,
    polys: polys.map((rings) => {
      let x0 = 180, x1 = -180, y0 = 90, y1 = -90;
      for (const [x, y] of rings[0]) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
      return { rings, box: [x0, y0, x1, y1] };
    }),
  };
});
function countryAt(lat, lng) {
  for (const { id, polys } of polyBoxes) {
    for (const { rings, box } of polys) {
      if (lng < box[0] || lng > box[2] || lat < box[1] || lat > box[3]) continue;
      if (inRing(rings[0], lng, lat) && !rings.slice(1).some((h) => inRing(h, lng, lat))) return id;
    }
  }
  return null;
}

/**
 * Creates the interactive globe.
 * handlers.onSelect(id)  - user clicked a country
 * handlers.tooltip(id)   - html for hover label
 */
export function createGlobe(container, handlers) {
  const state = { a: null, b: null, hover: null, layerColor: null };

  // A click can arrive from globe.gl's hover raycast and from our touch-tap fallback: report it once.
  let last = { id: null, t: 0 };
  const select = (id) => {
    const now = performance.now();
    if (id === last.id && now - last.t < 600) return;
    last = { id, t: now };
    handlers.onSelect(id);
  };

  const globe = Globe({ animateIn: true })(container)
    .backgroundColor('rgba(0,0,0,0)')
    .globeImageUrl(null)
    .showGraticules(true)
    .showAtmosphere(true)
    .atmosphereColor(COLORS.atmosphere)
    .atmosphereAltitude(0.14)
    .polygonsData(features)
    .polygonCapCurvatureResolution(4)
    .polygonsTransitionDuration(180)
    // no side walls: they were fully transparent, but cost ~1,600 extra draw calls and a shader lookup per frame
    .polygonSideColor(() => null)
    .polygonStrokeColor(() => COLORS.stroke)
    .polygonLabel((d) => handlers.tooltip(d.properties.id))
    .onPolygonHover((d) => {
      state.hover = d ? d.properties.id : null;
      container.style.cursor = d ? 'pointer' : 'grab';
      refresh();
    })
    .onPolygonClick((d) => select(d.properties.id));

  // Touch has no hover, and globe.gl throttles its raycast, so a very quick tap can miss.
  // Resolve taps directly from the touch point instead.
  let tap = null;
  container.addEventListener('pointerdown', (e) => {
    tap = e.pointerType === 'touch' && e.isPrimary ? { x: e.clientX, y: e.clientY, t: performance.now() } : null;
  }, { passive: true });
  container.addEventListener('pointerup', (e) => {
    if (!tap || e.pointerType !== 'touch') return;
    const isTap = Math.hypot(e.clientX - tap.x, e.clientY - tap.y) < 10 && performance.now() - tap.t < 500;
    tap = null;
    if (!isTap) return;
    const r = container.getBoundingClientRect();
    const c = globe.toGlobeCoords(e.clientX - r.left, e.clientY - r.top);
    const id = c && countryAt(c.lat, c.lng);
    if (id) select(id);
  }, { passive: true });

  // Plain dark sphere, lit evenly so the continents read as the main visual.
  const mat = globe.globeMaterial();
  mat.color.set(COLORS.sphere);
  mat.emissive.set(COLORS.emissive);
  mat.shininess = 0;

  const controls = globe.controls();
  controls.autoRotate = true;
  controls.autoRotateSpeed = 0.45;
  controls.minDistance = 125;
  controls.maxDistance = 480;
  controls.addEventListener('start', () => (controls.autoRotate = false));

  // keep the whole globe in frame on small stages (phones), fill the stage on large ones
  const small = Math.min(container.clientWidth, container.clientHeight) < 560;
  globe.pointOfView({ lat: 22, lng: 40, altitude: small ? 2.7 : 1.8 });

  // ---------- render on demand ----------
  // globe.gl re-renders the whole scene every animation frame, forever (~10 ms of main-thread time each),
  // which left the page busy even when nothing changed. Run the loop only while something is moving
  // (auto-rotate, camera tween, drag, hover, state change) and pause it after a short idle period.
  const IDLE_MS = 1000;
  let asleep = false;
  let pressed = false;
  let idleTimer = null;
  function wake(ms = IDLE_MS) {
    if (asleep) {
      asleep = false;
      globe.resumeAnimation();
    }
    clearTimeout(idleTimer);
    idleTimer = setTimeout(trySleep, ms);
  }
  function trySleep() {
    if (controls.autoRotate || pressed) {
      idleTimer = setTimeout(trySleep, IDLE_MS);
      return;
    }
    asleep = true;
    globe.pauseAnimation();
  }
  controls.addEventListener('change', () => wake());
  const onPointer = (down) => () => {
    pressed = down;
    wake();
  };
  container.addEventListener('pointerdown', onPointer(true), { passive: true });
  window.addEventListener('pointerup', onPointer(false), { passive: true });
  window.addEventListener('pointercancel', onPointer(false), { passive: true });
  // hover picking happens inside the render loop, so the pointer moving over the globe needs frames
  container.addEventListener('pointermove', () => wake(600), { passive: true });
  container.addEventListener('wheel', () => wake(), { passive: true });
  wake(4000); // intro animation + first paint

  const capColor = (d) => {
    const id = d.properties.id;
    if (id === state.a) return COLORS.a;
    if (id === state.b) return COLORS.b;
    const layer = state.layerColor && state.layerColor(id);
    if (id === state.hover) return layer ? hoverTint(layer) : COLORS.landHover;
    return layer || COLORS.land;
  };
  const altitude = (d) => {
    const id = d.properties.id;
    if (id === state.a || id === state.b) return 0.035;
    if (id === state.hover) return 0.018;
    return 0.006;
  };
  function refresh() {
    globe.polygonCapColor(capColor).polygonAltitude(altitude);
    wake(600); // the digest + 180 ms altitude tween need a few frames
  }
  refresh();

  const resize = () => {
    const { clientWidth: w, clientHeight: h } = container;
    if (w && h) globe.width(w).height(h);
    wake(600);
  };
  new ResizeObserver(resize).observe(container);
  resize();

  return {
    globe,
    /** Id of the country under the pointer, or null. */
    get hovered() {
      return state.hover;
    },
    /** Highlight up to two countries (ids or null). */
    setSelection(a, b = null) {
      state.a = a;
      state.b = b;
      refresh();
    },
    /** Optional fn(id) -> css colour or null for the data layer. */
    setLayerColor(fn) {
      state.layerColor = fn;
      refresh();
    },
    focus(id, ms = 1000) {
      this.focusView(viewFor(id), ms);
    },
    focusView(view, ms = 1000) {
      controls.autoRotate = false;
      // the camera is about to move under a stationary pointer: drop stale hover state
      state.hover = null;
      refresh();
      container.querySelector('.float-tooltip-kap')?.style.setProperty('display', 'none');
      globe.pointOfView(view, ms);
      wake(ms + 800); // keep rendering for the camera tween
    },
    /**
     * Theme changed (CSS tokens already updated): re-read the palette and restyle in place.
     * Only colours change - the scene, camera, selection and data layer are untouched.
     */
    applyTheme() {
      readPalette();
      mat.color.set(COLORS.sphere);
      mat.emissive.set(COLORS.emissive);
      globe.atmosphereColor(COLORS.atmosphere);
      globe.polygonStrokeColor(() => COLORS.stroke);
      refresh();
    },
    /** Re-render the visible hover tooltip in place (language or data layer changed while the pointer rests on a country). */
    refreshTooltip() {
      if (!state.hover) return;
      // The tooltip library rebuilds its content only when the hovered object changes (and overwrites manual edits).
      // Toggling pointer interaction is its supported way to reset hover: the next frame re-hovers the country
      // under the pointer and asks handlers.tooltip() again, now in the new language / with the new layer value.
      globe.enablePointerInteraction(false).enablePointerInteraction(true);
      wake(600);
    },
    /** Stop the idle spin (e.g. while the user is typing a search). */
    stopAutoRotate() {
      controls.autoRotate = false;
    },
  };
}
