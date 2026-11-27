// End-to-end checks in a real browser.
//   npm run build && npm run preview        (in one terminal)
//   npm run test:e2e                        (in another)   -> exits 1 if anything fails
// Env: WORLDOS_URL (default http://localhost:4173/), CHROME_PATH, HEADED=1 (window opens off-screen).
import { chromium } from 'playwright-core';
import { existsSync } from 'node:fs';

const URL_ = process.env.WORLDOS_URL || 'http://localhost:4173/';
const CANDIDATES = [
  process.env.CHROME_PATH,
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  '/usr/bin/google-chrome',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
].filter(Boolean);
const executablePath = CANDIDATES.find((p) => existsSync(p));
const headed = !!process.env.HEADED;
const browser = await chromium.launch({
  executablePath,
  headless: !headed,
  args: ['--ignore-gpu-blocklist', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', ...(headed ? ['--window-position=3000,0', '--window-size=1500,950'] : [])],
});

let failures = 0;
let passes = 0;
const check = (name, cond, detail = '') => {
  if (cond) passes++;
  else failures++;
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${!cond && detail ? `\n        ${String(detail).slice(0, 400)}` : ''}`);
};
const section = (s) => console.log(`\n== ${s}`);
const problems = []; // console errors, page errors, failed requests

async function open({ width = 1440, height = 860, colorScheme = 'dark', locale = 'en-US', storage = {}, mobile = false } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height }, colorScheme, locale, ...(mobile ? { hasTouch: true, isMobile: true, deviceScaleFactor: 2 } : {}) });
  if (Object.keys(storage).length) {
    await ctx.addInitScript((s) => { for (const [k, v] of Object.entries(s)) localStorage.setItem(k, v); }, storage);
  }
  // what the user would see at first paint: theme + lang attributes on the first animation frame
  await ctx.addInitScript(() => requestAnimationFrame(() => (window.__first = { theme: document.documentElement.dataset.theme, lang: document.documentElement.lang })));
  const page = await ctx.newPage();
  page.on('console', (m) => ['error', 'warning'].includes(m.type()) && problems.push(`[console.${m.type()}] ${m.text()}`));
  page.on('pageerror', (e) => problems.push(`[pageerror] ${e.message}`));
  page.on('requestfailed', (r) => problems.push(`[requestfailed] ${r.url()}`));
  page.on('response', (r) => r.status() >= 400 && problems.push(`[http ${r.status()}] ${r.url()}`));
  await page.goto(URL_, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__worldos && document.querySelector('#globe canvas'));
  await page.waitForTimeout(600);
  return { ctx, page };
}

const setLang = async (page, code) => {
  await page.click('#lang-btn');
  await page.click(`#lang-menu [data-lang=${code}]`);
  await page.waitForTimeout(250);
};
const pick = async (page, id, tab = 'explore') => {
  await page.evaluate(([i, t]) => { if (__worldos.state.tab !== t) __worldos.setTab(t); __worldos.pick(i); }, [id, tab]);
  await page.waitForTimeout(250);
};
const appText = (page) => page.locator('#app').innerText();
const panelText = (page) => page.locator('#view-explore').innerText();
const attrs = (page) =>
  page.evaluate(() => [...document.querySelectorAll('[aria-label],[title],[placeholder],img[alt]')].flatMap((e) => ['aria-label', 'title', 'placeholder', 'alt'].map((a) => e.getAttribute(a)).filter(Boolean)));
const RAW_KEY = /\b(?:tab|stat|explore|cmp|layer|legend|search|religion|currency|group|rel|sources|ind|region|theme|lang|toast|unit|rank|flag|app|globe|sheet|panel|layers)\.[A-Za-z]{2,}\b/;
const norm = (s) => s.replace(/\u00a0/g, ' ').toLowerCase(); // innerText applies CSS text-transform; Russian/Uzbek numbers use no-break spaces
const has = (text, ...needles) => needles.every((n) => norm(text).includes(norm(n)));

// ---------------------------------------------------------------- theme
section('Theme');
{
  for (const scheme of ['dark', 'light']) {
    const { ctx, page } = await open({ colorScheme: scheme });
    check(`first visit follows the system theme (${scheme})`, (await page.evaluate(() => document.documentElement.dataset.theme)) === scheme);
    await ctx.close();
  }

  const { ctx, page } = await open({ colorScheme: 'dark' });
  const label = (l) => page.getAttribute('#theme-btn', 'aria-label');
  check('dark: switch button offers the light theme (label + sun icon)', (await label()) === 'Yorug‘ mavzuga o‘tish' && (await page.isVisible('#icon-sun')) && !(await page.isVisible('#icon-moon')));
  await setLang(page, 'en');
  check('English label says "Switch to light theme"', (await label()) === 'Switch to light theme');
  const t0 = await page.evaluate(() => performance.timeOrigin);
  await page.click('#theme-btn');
  await page.waitForTimeout(300);
  check('click switches to light without reloading', (await page.evaluate(() => document.documentElement.dataset.theme)) === 'light' && (await page.evaluate(() => performance.timeOrigin)) === t0);
  check('light: label says "Switch to dark theme" and shows the moon', (await label()) === 'Switch to dark theme' && (await page.isVisible('#icon-moon')) && !(await page.isVisible('#icon-sun')));
  check('page and panel backgrounds really changed', (await page.evaluate(() => getComputedStyle(document.body).backgroundColor)) === 'rgb(232, 229, 220)' && (await page.evaluate(() => getComputedStyle(document.querySelector('#panel')).backgroundColor)) === 'rgb(246, 244, 238)');
  check('choice saved in localStorage', (await page.evaluate(() => localStorage.getItem('worldos.theme'))) === 'light');
  await page.reload({ waitUntil: 'load' });
  await page.waitForFunction(() => window.__worldos);
  check('light persists after refresh although the system says dark', (await page.evaluate(() => document.documentElement.dataset.theme)) === 'light');
  await ctx.close();
}
{
  const { ctx, page } = await open({ colorScheme: 'dark', storage: { 'worldos.theme': 'light', 'worldos.lang': 'ru' } });
  const first = await page.evaluate(() => window.__first);
  check('saved theme and language are applied before the first frame (no flash)', first?.theme === 'light' && first?.lang === 'ru', JSON.stringify(first));
  await ctx.close();
}

// ---------------------------------------------------------------- globe adapts to theme
section('Globe in both themes');
{
  const { ctx, page } = await open({ colorScheme: 'dark' });
  const sample = () => page.evaluate(() => {
    const g = __worldos.globe.globe;
    const sphere = g.globeMaterial().color.getHexString();
    return { sphere, canvas: document.querySelector('#globe canvas').dataset.keep ?? null };
  });
  await page.evaluate(() => { document.querySelector('#globe canvas').dataset.keep = 'same-canvas'; });
  const dark = await sample();
  await page.click('#theme-btn');
  await page.waitForTimeout(400);
  const light = await sample();
  check('sphere colour follows the theme (ocean changes)', dark.sphere !== light.sphere, `${dark.sphere} vs ${light.sphere}`);
  check('theme switch re-colours the existing canvas (scene is not rebuilt)', light.canvas === 'same-canvas');
  await ctx.close();
}

// ---------------------------------------------------------------- language
section('Language');
const EN_LEAK = /\b(Population|Land area|Urbanization|Electricity access|Currency|Religion|Explore|Compare|Capital|Sources|Official|countries|No data|Search a|Colour by)\b/;
{
  const { ctx, page } = await open({ locale: 'ru-RU' });
  check('new visitor gets Uzbek by default (even with a Russian browser)', (await page.evaluate(() => document.documentElement.lang)) === 'uz' && has(await page.locator('.tabs').innerText(), 'Ma’lumot', 'Taqqoslash'));
  check('language button shows UZ', (await page.innerText('#lang-current')) === 'UZ');
  await page.click('#lang-btn');
  const items = await page.locator('#lang-menu button').allInnerTexts();
  check('menu lists UZ — O‘zbekcha, RU — Русский, ENG — English', items.map((s) => s.replace(/\s+/g, ' ').trim()).join('|') === 'UZ O‘zbekcha|RU Русский|ENG English', items.join('|'));
  await page.keyboard.press('Escape');
  check('menu closes with Escape and is hidden', await page.locator('#lang-menu').isHidden());
  await ctx.close();
}
{
  const { ctx, page } = await open();
  const expect = {
    uz: { tabs: ['Ma’lumot', 'Taqqoslash'], placeholder: 'Davlat yoki poytaxtni qidiring', layers: ['Aholi', 'Urbanizatsiya', 'Elektr ta’minoti'], currency: 'Valyuta', religion: 'Din', sources: 'Manbalar' },
    ru: { tabs: ['Обзор', 'Сравнение'], placeholder: 'Поиск страны или столицы', layers: ['Население', 'Урбанизация', 'Электричество'], currency: 'Валюта', religion: 'Религия', sources: 'Источники' },
    en: { tabs: ['Explore', 'Compare'], placeholder: 'Search a country or capital', layers: ['Population', 'Urbanization', 'Electricity'], currency: 'Currency', religion: 'Religion', sources: 'Sources' },
  };
  await pick(page, 'JPN');
  await page.click('[data-layer=population]');
  for (const lang of ['ru', 'en', 'uz']) {
    await setLang(page, lang);
    const e = expect[lang];
    const text = await appText(page);
    check(`${lang}: tabs, placeholder, layers, currency/religion/sources headings`, has(text, ...e.tabs, ...e.layers, e.sources, e.currency, e.religion) && (await page.getAttribute('#search', 'placeholder')) === e.placeholder, text.slice(0, 200));
    check(`${lang}: <html lang> updated`, (await page.evaluate(() => document.documentElement.lang)) === lang);
    check(`${lang}: no raw translation keys visible (text or attributes)`, !RAW_KEY.test(text) && !(await attrs(page)).some((a) => RAW_KEY.test(a)), (await attrs(page)).filter((a) => RAW_KEY.test(a)).join(' | '));
    if (lang !== 'en') check(`${lang}: no English UI words left in the explorer, legend, layers or sources`, !EN_LEAK.test(text), (EN_LEAK.exec(text) || [])[0]);
    check(`${lang}: legend text is localized`, has(await page.innerText('#legend'), lang === 'uz' ? 'Ma’lumot yo‘q' : lang === 'ru' ? 'Нет данных' : 'No data'));
  }
  await page.reload({ waitUntil: 'load' });
  await page.waitForFunction(() => window.__worldos);
  check('language persists after refresh (uz was last chosen)', (await page.evaluate(() => document.documentElement.lang)) === 'uz');
  await setLang(page, 'ru');
  await page.reload({ waitUntil: 'load' });
  await page.waitForFunction(() => window.__worldos);
  check('Russian persists after refresh', (await page.evaluate(() => document.documentElement.lang)) === 'ru' && has(await page.locator('.tabs').innerText(), 'Обзор'));
  await ctx.close();
}

// ---------------------------------------------------------------- country data
section('Country data: names, capital, currency, religion');
{
  const { ctx, page } = await open();
  const CASES = {
    en: [
      ['UZB', ['Uzbekistan', 'Tashkent', 'Uzbekistani som', 'UZS', 'No official or preferred religion', 'As of 2015 · Pew Research Center', 'Muslims', '2020 estimate of self-identified affiliation, not practice']],
      ['JPN', ['Japan', 'Tokyo', 'Japanese yen', 'JPY', '¥', 'Unaffiliated (no religion)']],
      ['USA', ['US dollar', 'USD', '$', 'No official or preferred religion', 'Christians']],
      ['SAU', ['Saudi riyal', 'SAR', 'Official religion: Islam', 'Muslims', 'Christians']],
      ['DNK', ['Danish krone', 'Official religion: Christianity', 'Unaffiliated (no religion)']],
      ['ISR', ['Official religion: Judaism']],
      ['ARG', ['Preferred religion (not official): Christianity']],
      ['PAN', ['Panamanian balboa', 'PAB', 'US dollar', 'USD', 'also legal tender', 'Currencies']],
      ['ZWE', ['USD', 'ZWG', 'also legal tender']],
      ['BGR', ['Euro', 'EUR']],
      ['CHE', ['Swiss franc', 'CHF']],
    ],
    ru: [
      ['UZB', ['Узбекистан', 'Ташкент', 'Узбекский сум', 'UZS', 'Государственной или предпочитаемой религии нет', 'По состоянию на 2015 г. · Pew Research Center', 'Мусульмане']],
      ['JPN', ['Япония', 'Токио', 'Японская иена', 'JPY', 'Не относят себя к религии']],
      ['USA', ['США', 'Доллар США', 'USD']],
      ['SAU', ['Саудовская Аравия', 'Государственная религия: ислам']],
      ['ARG', ['Предпочитаемая религия (не государственная): христианство']],
      ['PAN', ['Панамский бальбоа', 'Доллар США', 'также законное платёжное средство', 'Валюты']],
    ],
    uz: [
      ['UZB', ['O‘zbekiston', 'Toshkent', 'O‘zbekiston so‘mi', 'UZS', 'Rasmiy yoki ustun maqomdagi din belgilanmagan', '2015-yil holatiga · Pew Research Center', 'Musulmonlar']],
      ['JPN', ['Yaponiya', 'Tokio', 'Yaponiya iyenasi', 'JPY', 'Dinga mansub emaslar']],
      ['USA', ['Amerika Qo‘shma Shtatlari', 'AQSH dollari', 'USD']],
      ['SAU', ['Saudiya Arabistoni', 'Davlat dini: islom']],
      ['ARG', ['Ustun maqomdagi din (rasmiy emas): xristianlik']],
      ['PAN', ['Panama balboasi', 'AQSH dollari', 'qonuniy to‘lov vositasi ham', 'Valyuta']],
    ],
  };
  for (const [lang, cases] of Object.entries(CASES)) {
    await setLang(page, lang);
    for (const [id, needles] of cases) {
      await pick(page, id);
      const text = await panelText(page);
      check(`${lang} ${id}: ${needles.slice(0, 4).join(' / ')}…`, has(text, ...needles), needles.filter((n) => !text.includes(n)).join(' | ') + '\n' + text.slice(0, 300));
    }
  }
  // the right country: names and facts are not mixed up between countries
  await setLang(page, 'en');
  await pick(page, 'SAU');
  const sau = await panelText(page);
  await pick(page, 'USA');
  const usa = await panelText(page);
  check('Saudi Arabia shows riyal + official Islam; USA shows dollar + no official religion (no cross-contamination)', !sau.includes('US dollar') && !usa.includes('riyal') && !usa.includes('Official religion'));
  // official religion vs population: Saudi Arabia has an official religion but also a non-Muslim minority in the estimates
  check('official status and demographics are shown as separate things', sau.includes('Religion and the state') && sau.includes('Religious affiliation of the population') && sau.includes('describes how the state treats religion in law and policy'));
  await ctx.close();
}

section('Unavailable-data states');
{
  const { ctx, page } = await open();
  for (const [lang, cur, relGov, relComp] of [
    ['en', 'No currency information is available for this territory.', 'No classification of the state’s relationship with religion', 'No religious-composition estimate is available'],
    ['ru', 'Данных о валюте для этой территории нет.', 'нет классификации отношений государства и религии', 'нет оценки религиозного состава'],
    ['uz', 'Bu hudud uchun valyuta haqida ma’lumot yo‘q.', 'davlatning din bilan munosabati bo‘yicha tasnif yo‘q', 'diniy tarkib baholari yo‘q'],
  ]) {
    await setLang(page, lang);
    await pick(page, 'SOL'); // Somaliland: no World Bank, CLDR or Pew record
    const text = await panelText(page);
    check(`${lang}: Somaliland shows honest "unavailable" for currency and religion`, has(text, cur, relGov, relComp), text.slice(0, 500));
    check(`${lang}: no invented currency code / percentage for Somaliland`, (await page.locator('#view-explore .cur-code, #view-explore .comp-row').count()) === 0 && !/\d+[.,]\d\s?%/.test(text), text);
  }
  await setLang(page, 'en');
  await pick(page, 'TWN');
  const twn = await panelText(page);
  check('Taiwan: statistics unavailable notice, currency + religion still shown from their own sources', has(twn, 'does not publish statistics', 'New Taiwan dollar', 'TWD', 'Religious affiliation'), twn.slice(0, 400));
  await ctx.close();
}

// ---------------------------------------------------------------- state preserved
section('Switching theme / language keeps selection, search, camera, zoom and layer');
{
  const { ctx, page } = await open({ colorScheme: 'dark' });
  await setLang(page, 'en');
  await pick(page, 'JPN');
  await page.click('[data-layer=urban]');
  await page.evaluate(() => { __worldos.globe.globe.pointOfView({ lat: 12, lng: 101, altitude: 1.35 }, 0); document.querySelector('#globe canvas').dataset.keep = 'same'; });
  await page.waitForTimeout(500);
  await page.fill('#search', 'bra');
  await page.waitForTimeout(300);
  const snap = () => page.evaluate(() => ({
    selected: __worldos.state.selected, tab: __worldos.state.tab, layer: __worldos.state.layer?.key,
    pov: __worldos.globe.globe.pointOfView(), search: document.querySelector('#search').value,
    pressed: document.querySelector('[data-layer][aria-pressed=true]').dataset.layer, keep: document.querySelector('#globe canvas').dataset.keep,
    origin: performance.timeOrigin, canvases: document.querySelectorAll('#globe canvas').length,
  }));
  const a = await snap();
  await page.click('#theme-btn'); await page.waitForTimeout(300);
  const b = await snap();
  await setLang(page, 'ru');
  const c = await snap();
  await setLang(page, 'uz');
  await page.click('#theme-btn'); await page.waitForTimeout(300);
  const d = await snap();
  const same = (x, y) => x.selected === y.selected && x.tab === y.tab && x.layer === y.layer && x.search === y.search && x.pressed === y.pressed && x.keep === y.keep && x.origin === y.origin && x.canvases === 1 && y.canvases === 1
    && Math.abs(x.pov.lat - y.pov.lat) < 1 && Math.abs(x.pov.lng - y.pov.lng) < 2 && Math.abs(x.pov.altitude - y.pov.altitude) < 0.01; // a reset would move the camera tens of degrees; the controls' inertia only drifts it a fraction of a degree
  check('theme switch: selection, layer, search text, camera, zoom, canvas all unchanged', same(a, b), JSON.stringify([a, b]));
  check('language switch: selection, layer, search text, camera, zoom, canvas all unchanged', same(b, c), JSON.stringify([b, c]));
  check('theme + language round trip: everything unchanged, page never reloaded', same(a, d) && a.search === 'bra', JSON.stringify([a, d]));
  await page.focus('#search'); // the language menu blurred the box (closing the list); focusing again re-runs the kept query
  await page.waitForTimeout(200);
  const results = await page.locator('#results li').allInnerTexts();
  check('search results are localized after the switch (query "bra" shows Braziliya in Uzbek)', results.some((r) => r.startsWith('Braziliya')), results.join(' | '));
  await setLang(page, 'ru');
  await page.focus('#search');
  await page.waitForTimeout(200);
  const resultsRu = await page.locator('#results li').allInnerTexts();
  check('…and Бразилия in Russian', resultsRu.some((r) => r.startsWith('Бразилия')), resultsRu.join(' | '));
  const sel = await panelText(page);
  check('the selected country (Japan) is still displayed, now in Russian', has(sel, 'Япония', 'Токио'));
  await ctx.close();
}
{
  const { ctx, page } = await open();
  await setLang(page, 'en');
  await pick(page, 'UZB');
  await page.click('#btn-compare'); await page.waitForTimeout(200);
  await pick(page, 'IND', 'compare');
  const before = await page.evaluate(() => JSON.stringify(__worldos.state.cmp) + __worldos.state.tab);
  await setLang(page, 'ru'); await page.click('#theme-btn'); await setLang(page, 'uz');
  const after = await page.evaluate(() => JSON.stringify(__worldos.state.cmp) + __worldos.state.tab);
  check('compare slots and tab survive theme + language switches', before === after, `${before} vs ${after}`);
  await ctx.close();
}

// ---------------------------------------------------------------- search
section('Search in three languages');
{
  const { ctx, page } = await open();
  const first = async (q) => { await page.fill('#search', q); await page.waitForTimeout(120); return (await page.locator('#results li').first().innerText()).split('\n')[0]; };
  await setLang(page, 'ru');
  check('ru: "Узбек" -> Узбекистан', (await first('Узбек')) === 'Узбекистан');
  check('ru: capital "Ташкент" -> Узбекистан', (await first('Ташкент')) === 'Узбекистан');
  check('ru: English name still works ("japan" -> Япония)', (await first('japan')) === 'Япония');
  check('ru: "токио" (lower case) -> Япония', (await first('токио')) === 'Япония');
  await setLang(page, 'uz');
  await page.fill('#search', '');
  check('uz: "o\'zbek" typed with a plain apostrophe -> O‘zbekiston', (await first("o'zbek")) === 'O‘zbekiston');
  check('uz: capital "toshkent" -> O‘zbekiston', (await first('toshkent')) === 'O‘zbekiston');
  check('uz: "yaponiya" -> Yaponiya', (await first('yaponiya')) === 'Yaponiya');
  check('uz: "AQSH" prefix finds the United States by its Uzbek short form or name', (await first('amerika')) === 'Amerika Qo‘shma Shtatlari');
  await setLang(page, 'en');
  check('en: "tash" -> Uzbekistan (capital Tashkent)', (await first('tash')) === 'Uzbekistan');
  await page.fill('#search', 'zzzzqq');
  await page.waitForTimeout(150);
  check('en: empty state text', (await page.locator('#results').innerText()).includes('No matching country'));
  await setLang(page, 'uz');
  await page.focus('#search');
  await page.waitForTimeout(150);
  check('uz: empty state text localized', (await page.locator('#results').innerText()).includes('Mos davlat topilmadi'));
  await page.fill('#search', 'toshkent');
  await page.waitForTimeout(150);
  await page.keyboard.press('Enter');
  await page.waitForTimeout(300);
  check('Enter selects the top result and the panel updates', (await page.evaluate(() => __worldos.state.selected)) === 'UZB' && (await panelText(page)).includes('Toshkent'));
  await ctx.close();
}

// ---------------------------------------------------------------- compare + charts
section('Compare tab and charts');
{
  const { ctx, page } = await open();
  const expected = { en: ['has', '×'], uz: ['baravar', 'katta'], ru: ['больше, чем', 'раз'] };
  for (const lang of ['en', 'uz', 'ru']) {
    await setLang(page, lang);
    await page.evaluate(() => { __worldos.setTab('compare'); const c = __worldos.state.cmp; c.a = null; c.b = null; c.active = 'a'; });
    await pick(page, 'UZB', 'compare');
    await pick(page, 'IND', 'compare');
    const text = await page.locator('#view-compare').innerText();
    const fills = await page.locator('.m-fill').count();
    check(`${lang}: four metrics with bars for both countries (8 bars)`, fills === 8, String(fills));
    check(`${lang}: captions are localized (${expected[lang].join(' + ')})`, has(text, ...expected[lang]), text.slice(0, 700));
    check(`${lang}: no raw keys, no English leak`, !RAW_KEY.test(text) && (lang === 'en' || !EN_LEAK.test(text)), (EN_LEAK.exec(text) || [])[0]);
  }
  await setLang(page, 'ru');
  await pick(page, 'UZB', 'compare'); // already in slot A -> toast
  check('ru: duplicate pick shows a localized toast', (await page.locator('#toast').innerText()).includes('уже выбрана'));
  // Russian plural of "раз": 1.5 -> раза, 40 -> раз
  const caps = await page.evaluate(async () => {
    const w = __worldos; const c = w.state.cmp; c.a = null; c.b = null; c.active = 'a';
    const out = {};
    for (const [a, b, k] of [['IND', 'UZB', 'big'], ['JPN', 'DEU', 'small']]) { c.a = a; c.b = b; w.setTab('explore'); w.setTab('compare'); out[k] = document.querySelector('#view-compare .m-caption').textContent; }
    return out;
  });
  check('ru: plural "в 40 раз" for a big ratio', /в \d{2,} раз\./.test(caps.big), caps.big);
  check('ru: plural "в 1,5 раза" for a fractional ratio', /в 1,\d раза\./.test(caps.small), caps.small);
  await ctx.close();
}

// ---------------------------------------------------------------- existing features still work
section('Existing globe features');
{
  const { ctx, page } = await open();
  await setLang(page, 'en');
  await page.evaluate(() => { const g = __worldos.globe.globe; g.controls().autoRotate = false; g.pointOfView({ lat: 35, lng: 135, altitude: 1.6 }, 0); });
  await page.waitForTimeout(1200);
  const pt = await page.evaluate(() => __worldos.globe.globe.getScreenCoords(36, 138));
  const box = await page.locator('#globe canvas').boundingBox();
  await page.mouse.move(box.x + pt.x - 4, box.y + pt.y - 4);
  await page.mouse.move(box.x + pt.x, box.y + pt.y, { steps: 3 });
  await page.waitForTimeout(1500);
  const tip = await page.locator('.float-tooltip-kap').innerText().catch(() => '');
  check('hover tooltip shows the country name (English)', tip.includes('Japan'), tip);
  await setLang(page, 'ru');
  await page.mouse.move(box.x + pt.x + 2, box.y + pt.y + 2);
  await page.mouse.move(box.x + pt.x, box.y + pt.y);
  await page.waitForTimeout(1500);
  const tipRu = await page.locator('.float-tooltip-kap').innerText().catch(() => '');
  check('hover tooltip is localized after a language change (Япония)', tipRu.includes('Япония'), tipRu);
  await page.mouse.click(box.x + pt.x, box.y + pt.y);
  await page.waitForTimeout(1200);
  check('mouse click on the globe selects the country', (await page.evaluate(() => __worldos.state.selected)) === 'JPN');
  await page.click('[data-layer=electricity]');
  await page.waitForTimeout(300);
  const lg = await page.innerText('#legend');
  check('colour layer + localized legend (curved scale note)', has(lg, 'Нет данных', 'нелинейная шкала') && /0 %/.test(norm(lg)) && /100 %/.test(norm(lg)), lg);
  await page.click('[data-layer=population]');
  await page.waitForTimeout(200);
  check('population legend uses localized units (тыс./млн/млрд)', /млрд|млн/.test(await page.innerText('#legend')), await page.innerText('#legend'));
  await page.click('#theme-btn'); await page.waitForTimeout(300);
  check('colour layer stays active after a theme switch', (await page.evaluate(() => __worldos.state.layer?.key)) === 'population' && (await page.locator('#legend').isVisible()));
  await ctx.close();
}

// ---------------------------------------------------------------- layout
section('Layout: desktop + mobile, both themes, all languages');
for (const [label, opts] of [['desktop 1440', { width: 1440, height: 860 }], ['tablet 1024', { width: 1024, height: 700 }], ['mobile 390', { width: 390, height: 844, mobile: true }], ['small phone 360', { width: 360, height: 700, mobile: true }]]) {
  const { ctx, page } = await open(opts);
  let bad = [];
  for (const theme of ['dark', 'light']) {
    if ((await page.evaluate(() => document.documentElement.dataset.theme)) !== theme) await page.click('#theme-btn');
    for (const lang of ['uz', 'ru', 'en']) {
      await setLang(page, lang);
      await pick(page, 'PAN');
      await page.evaluate(() => { document.querySelector('.panel-scroll').scrollTop = 0; });
      const m = await page.evaluate(() => {
        const r = (s) => document.querySelector(s).getBoundingClientRect();
        const s = r('.search'), tl = r('.tools'), br = r('.brand');
        const panel = document.querySelector('.panel-scroll');
        const wide = [...document.querySelectorAll('#panel *')].filter((e) => e.getBoundingClientRect().right > innerWidth + 1).length;
        return { sw: document.documentElement.scrollWidth, iw: innerWidth, overlap: s.right > tl.left + 1 && s.left < tl.right, searchW: s.width, toolsRight: tl.right, panelOverflowX: panel.scrollWidth > panel.clientWidth + 1, wide, brandOverlap: br.right > s.left + 1 && br.display !== 'none' && getComputedStyle(document.querySelector('.brand span')).display !== 'none' && false };
      });
      if (m.sw > m.iw || m.overlap || m.toolsRight > m.iw || m.panelOverflowX || m.wide || m.searchW < 120) bad.push(`${theme}/${lang}: ${JSON.stringify(m)}`);
    }
  }
  check(`${label}: no horizontal overflow, controls never overlap the search box (2 themes x 3 languages)`, bad.length === 0, bad.join('\n'));
  // language menu stays inside the viewport
  await page.click('#lang-btn');
  const menu = await page.locator('#lang-menu').boundingBox();
  check(`${label}: language menu fits inside the viewport`, menu && menu.x >= 0 && menu.x + menu.width <= opts.width, JSON.stringify(menu));
  await page.keyboard.press('Escape');
  await ctx.close();
}
{
  const { ctx, page } = await open({ width: 390, height: 844, mobile: true });
  await page.evaluate(() => { __worldos.globe.globe.controls().autoRotate = false; __worldos.globe.globe.pointOfView({ lat: 40, lng: 15, altitude: 1.8 }, 0); });
  await page.waitForTimeout(1000);
  const pt = await page.evaluate(() => __worldos.globe.globe.getScreenCoords(51, 10));
  const box = await page.locator('#globe canvas').boundingBox();
  await page.touchscreen.tap(box.x + pt.x, box.y + pt.y);
  await page.waitForTimeout(1200);
  check('mobile: tapping a country on the globe selects it', (await page.evaluate(() => __worldos.state.selected)) === 'DEU');
  await page.click('#theme-btn'); await setLang(page, 'ru');
  await page.fill('#search', 'бра'); await page.waitForTimeout(200);
  const li = page.locator('#results li').first();
  const b = await li.boundingBox();
  await page.touchscreen.tap(b.x + 20, b.y + 10);
  await page.waitForTimeout(1000);
  check('mobile: tapping a (Russian) search result selects it', (await page.evaluate(() => __worldos.state.selected)) !== 'DEU');
  await ctx.close();
}

// ---------------------------------------------------------------- performance + errors
section('Performance and errors');
{
  const { ctx, page } = await open();
  await pick(page, 'JPN');
  const timeIt = (sel) => page.evaluate((s) => { const t = performance.now(); document.querySelector(s).click(); return performance.now() - t; }, sel);
  const theme = [];
  for (let i = 0; i < 6; i++) theme.push(await timeIt('#theme-btn'));
  const langs = [];
  for (const code of ['ru', 'en', 'uz', 'ru', 'en', 'uz']) {
    await page.click('#lang-btn');
    langs.push(await page.evaluate((c) => { const t = performance.now(); document.querySelector(`#lang-menu [data-lang=${c}]`).click(); return performance.now() - t; }, code));
  }
  const med = (a) => [...a].sort((x, y) => x - y)[a.length >> 1];
  console.log(`        synchronous handler time: theme switch median ${med(theme).toFixed(1)} ms (max ${Math.max(...theme).toFixed(1)}), language switch median ${med(langs).toFixed(1)} ms (max ${Math.max(...langs).toFixed(1)})`);
  // A switch that wakes the sleeping render loop also renders one frame synchronously (~20-40 ms on a real GPU, 100+ ms with
  // software WebGL), so the worst case is only asserted on a real GPU (HEADED=1); the median is asserted everywhere.
  check('theme switch handler: median < 50 ms', med(theme) < 50);
  check('language switch (full re-render of text) handler: median < 50 ms', med(langs) < 50);
  if (headed) {
    check('theme switch handler: worst case < 100 ms on a real GPU', Math.max(...theme) < 100);
    check('language switch handler: worst case < 100 ms on a real GPU', Math.max(...langs) < 100);
  }
  const heap = await page.evaluate(() => document.querySelectorAll('*').length);
  check('DOM stays small (< 600 nodes) after many switches', heap < 600, String(heap));
  await ctx.close();
}
check('no console errors, page errors, failed or 4xx requests during the whole run', problems.length === 0, problems.join('\n'));

await browser.close();
console.log(`\n${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
