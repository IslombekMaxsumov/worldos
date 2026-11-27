// Light / dark theme. The inline script in index.html applies the right theme before first paint;
// this module owns switching afterwards. Order of preference: the user's saved choice, else the system setting.
const KEY = 'worldos.theme';
const root = document.documentElement;
const listeners = new Set();
const media = window.matchMedia('(prefers-color-scheme: light)');
const BAR = { dark: '#141517', light: '#e8e5dc' };

function stored() {
  try {
    const v = localStorage.getItem(KEY);
    return v === 'light' || v === 'dark' ? v : null;
  } catch {
    return null;
  }
}

export const getTheme = () => (root.dataset.theme === 'light' ? 'light' : 'dark');

function apply(theme) {
  root.dataset.theme = theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', BAR[theme]);
  listeners.forEach((fn) => fn(theme));
}

export function setTheme(theme) {
  try {
    localStorage.setItem(KEY, theme);
  } catch {
    /* private mode: the choice just won't persist */
  }
  apply(theme);
}

export const toggleTheme = () => setTheme(getTheme() === 'dark' ? 'light' : 'dark');
export const onThemeChange = (fn) => listeners.add(fn);

// Until the user picks a theme themselves, follow the system setting live.
media.addEventListener?.('change', (e) => {
  if (!stored()) apply(e.matches ? 'light' : 'dark');
});

/** Make sure the attribute is set even if the inline script was blocked. */
export function initTheme() {
  const want = stored() ?? (media.matches ? 'light' : 'dark');
  if (root.dataset.theme !== want) apply(want);
}
