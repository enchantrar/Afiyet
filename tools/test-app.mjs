#!/usr/bin/env node
/* Browser test of the whole app:   node tools/test-app.mjs   (npm run check is the data test)
   Starts its own static server and a headless Chrome with a throwaway profile, clicks through
   every flow with real mouse and key events at 360, 820 and 1280px in EN and TR, then stops both.
   No packages needed (Node 22+). CHROME=path picks another browser, SHOTS=folder saves screenshots.
   Exit code 1 when a check fails. */
import { createServer } from 'node:http';
import { readFile, mkdir, writeFile, rm } from 'node:fs/promises';
import { existsSync, mkdtempSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join, dirname, extname, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { i18n } from '../js/i18n.js';
import { createCatalogue } from '../js/catalogue.js';
import { findTimers } from '../js/timers.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const SHOTS = process.env.SHOTS;
const CHROME = process.env.CHROME || ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].find(existsSync);
if (!CHROME) { console.error('Chrome not found, set CHROME=path'); process.exit(1); }

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.ttf': 'font/ttf' };
let waitId = '';                                               // this recipe is served with "wait": 480
const server = createServer(async (req, res) => {
  const p = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^[\\/]+/, '') || 'index.html';
  try {
    let body = await readFile(join(root, p));
    if (waitId && p.includes('recipes')) { const d = JSON.parse(body); d.recipes.forEach(r => { if (r.id === waitId) r.wait = 480; }); body = JSON.stringify(d); }
    res.writeHead(200, { 'Content-Type': MIME[extname(p)] || 'application/octet-stream', 'Cache-Control': 'no-store' }).end(body);
  } catch { res.writeHead(404).end(); }
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const HOME = `http://127.0.0.1:${server.address().port}/`;
const sleep = ms => new Promise(r => setTimeout(r, ms));

const profile = mkdtempSync(join(tmpdir(), 'afiyet-test-'));
const chrome = spawn(CHROME, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check', '--mute-audio', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
const wsUrl = await new Promise((ok, no) => {
  let buf = '';
  chrome.stderr.on('data', d => { buf += d; const m = buf.match(/DevTools listening on (ws:\S+)/); if (m) ok(m[1]); });
  chrome.on('exit', () => no(new Error('Chrome stopped: ' + buf)));
  setTimeout(() => no(new Error('Chrome did not start')), 20000);
});

/* ---------- tiny DevTools client ---------- */
const ws = new WebSocket(wsUrl);
await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no; });
let nextId = 0;
const waiting = new Map(), listeners = new Set();
ws.onmessage = e => {
  const m = JSON.parse(e.data);
  if (m.id) { const w = waiting.get(m.id); waiting.delete(m.id); if (!w) return; m.error ? w.no(new Error(m.error.message)) : w.ok(m.result); } else listeners.forEach(f => f(m));
};
const send = (method, params = {}, sessionId) => new Promise((ok, no) => { const id = ++nextId;
  setTimeout(() => { if (waiting.delete(id)) no(new Error('Chrome did not answer ' + method)); }, 15000).unref();   // never hang on a lost answer
  waiting.set(id, { ok, no }); ws.send(JSON.stringify({ id, method, params, sessionId })); });

// Clock skew (to end timers at once) and spies for sound, vibration and the wake lock.
const SPY = `(() => { const now = Date.now.bind(Date); window.__skew = 0; Date.now = () => now() + window.__skew;
  window.__spy = { beeps: 0, vibrate: 0, locks: 0, releases: 0 };
  const osc = AudioContext.prototype.createOscillator; AudioContext.prototype.createOscillator = function () { __spy.beeps++; return osc.call(this); };
  navigator.vibrate = p => { if (p) __spy.vibrate++; return true; };
  const wl = { request: async () => { if (window.__lockFails) throw new DOMException('no', 'NotAllowedError'); __spy.locks++; const l = new EventTarget(); l.release = async () => { __spy.releases++; l.dispatchEvent(new Event('release')); }; window.__lock = l; return l; } };
  Object.defineProperty(navigator, 'wakeLock', { get: () => wl, configurable: true }); })();`;

const innerWidthOf = w => (w < 900 ? 0 : 1);                    // which of the two back buttons shows: in the header or above the title

async function newPage({ width, height, touch, seed, community }) {
  const { browserContextId } = await send('Target.createBrowserContext');
  const { targetId } = await send('Target.createTarget', { url: 'about:blank', browserContextId });
  const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
  const S = (m, p) => send(m, p, sessionId), problems = [];
  const onEvent = m => {
    if (m.sessionId !== sessionId) return;
    if (m.method === 'Runtime.exceptionThrown') problems.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
    if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') problems.push(m.params.args.map(a => a.value || a.description).join(' '));
  };
  listeners.add(onEvent);
  await S('Page.enable'); await S('Runtime.enable');
  await S('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: !!touch });
  await S('Page.addScriptToEvaluateOnNewDocument', { source: SPY + (seed ? `if (!sessionStorage.__seeded) { sessionStorage.__seeded = 1; ${seed} }` : '') });
  if (community) await S('Page.addScriptToEvaluateOnNewDocument', { source: 'globalThis.__AFIYET_TEST_COMMUNITY__ = true;' });
  if (touch) await S('Emulation.setTouchEmulationEnabled', { enabled: true });
  const ev = async expression => {
    const r = await S('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(expression.slice(0, 120) + ' -> ' + (r.exceptionDetails.exception?.description || r.exceptionDetails.text));
    return r.result.value;
  };
  const until = async (expr, ms = 5000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await ev(expr).catch(() => false)) return true; await sleep(40); } return false; };
  const READY = `document.querySelectorAll('.cuisine-card').length > 0`;
  const travel = async by => { const h = await S('Page.getNavigationHistory'); await S('Page.navigateToHistoryEntry', { entryId: h.entries[h.currentIndex + by].id }); await sleep(150); };
  return {
    S, ev, until, problems,
    text: sel => ev(`document.querySelector(${JSON.stringify(sel)})?.innerText || ''`),
    texts: sel => ev(`[...document.querySelectorAll(${JSON.stringify(sel)})].map(x => x.innerText)`),
    count: sel => ev(`document.querySelectorAll(${JSON.stringify(sel)}).length`),
    async goto() { await S('Page.navigate', { url: HOME }); if (!await until(READY)) throw new Error('page not ready'); },
    async reload(ready = READY) { await ev('window.__old = 1'); await S('Page.reload'); if (!await until(`!window.__old && ${ready}`)) throw new Error('reload not ready'); },
    // a real click: the element must be visible and not covered by something else
    async click(sel, n = 0) {
      const place = () => ev(`(async () => { const el = document.querySelectorAll(${JSON.stringify(sel)})[${n}]; if (!el) return 'missing';
        let hit;
        for (let k = 0; k < 15; k++) {                         // the app may still be scrolling smoothly to the menu
          el.scrollIntoView({ block: 'center', behavior: 'instant' }); await new Promise(r => setTimeout(r, 60));
          const b = el.getBoundingClientRect(), x = b.x + b.width / 2, y = b.y + b.height / 2;
          hit = document.elementFromPoint(x, y);
          if (el.contains(hit)) return [x, y];
        }
        return 'covered by ' + (hit?.outerHTML || 'nothing').slice(0, 90); })()`);
      const at = await place().catch(e => { if (!/did not answer/.test(e.message)) throw e; console.log('retry: ' + e.message); return place(); });
      if (typeof at === 'string') throw new Error(`click ${sel}: ${at}`);
      for (const type of ['mousePressed', 'mouseReleased']) await S('Input.dispatchMouseEvent', { type, x: at[0], y: at[1], button: 'left', clickCount: 1 });
      await sleep(40);
    },
    async key(key) {
      const k = { key, code: key, windowsVirtualKeyCode: { Escape: 27, Enter: 13, ArrowRight: 39, ArrowLeft: 37 }[key] };
      await S('Input.dispatchKeyEvent', { type: 'keyDown', ...k, text: key === 'Enter' ? '\r' : undefined });
      await S('Input.dispatchKeyEvent', { type: 'keyUp', ...k });
      await sleep(60);
    },
    back: () => travel(-1), forward: () => travel(1),
    // the ways around the app
    tab(v) { return this.click(`.tabbar-item[data-value=${v}]`); },
    async lang(L) { await this.click('#meBtn'); await this.click(`#langToggle [data-value=${L}]`); await this.click('#settingsSheet [data-action=closeSheet]'); await sleep(60); },
    async lang2(L) { await this.click('#meBtn'); await this.click(`#result #langToggle [data-value=${L}]`); await this.up(); },
    async diet(...picks) { await this.click('#dietBar'); for (const v of picks) await this.click(`#dietBody [data-value="${v}"]`); await this.click('#dietDone'); await sleep(60); },
    async home() { if (await ev(`document.getElementById('home').hidden`)) { await this.tab('menu'); for (let k = 0; k < 3 && await ev(`document.getElementById('home').hidden`); k++) { await this.click('#backBtn'); await sleep(150); } } },
    up() { return this.click('.back-btn[data-action=back]', innerWidthOf(width)); },
    async shot(name) { if (!SHOTS) return; await mkdir(SHOTS, { recursive: true }); await sleep(350); await writeFile(join(SHOTS, name + '.png'), Buffer.from((await S('Page.captureScreenshot', { format: 'png' })).data, 'base64')); },
    // sideways scroll, controls smaller than 44px, dialog parts past the edge
    layout: () => ev(`(() => { const out = []; if (document.documentElement.scrollWidth > innerWidth) out.push('sideways scroll ' + document.documentElement.scrollWidth);
      const top = document.querySelector('dialog[open]') || document;
      top.querySelectorAll('button, summary, label.tick, a[href]').forEach(b => { const r = b.getBoundingClientRect(); if (r.width && r.height && (r.width < 43.5 || r.height < 43.5)) out.push((b.className || b.tagName) + ' ' + Math.round(r.width) + 'x' + Math.round(r.height)); });
      if (top !== document) top.querySelectorAll('*').forEach(e => { const r = e.getBoundingClientRect(); if (r.width && r.right > innerWidth + 1) out.push('past the edge: ' + (e.className || e.tagName)); });
      return [...new Set(out)].slice(0, 6).join('; '); })()`),
    async close() { listeners.delete(onEvent); await send('Target.disposeBrowserContext', { browserContextId }); }
  };
}

/* ---------- checks ---------- */
let passed = 0, where = '';
const failed = [];
const check = (name, ok, detail = '') => {
  if (ok) return void passed++;
  failed.push(`${where}: ${name}${detail ? ` (${typeof detail === 'string' ? detail : JSON.stringify(detail)})` : ''}`);
  console.log('FAIL  ' + failed.at(-1));
};
const same = (name, got, want) => check(name, String(got) === String(want), `got ${got}, want ${want}`);
const fill = (s, v) => s.replace(/\{(\w+)\}/g, (_, k) => v[k]);

const load = async f => JSON.parse(await readFile(join(root, 'data', f), 'utf8'));
const manifest = await load('manifest.json');
const ingredients = Object.assign({}, ...await Promise.all(manifest.ingredients.map(load)));
delete ingredients._doc;
const cat = createCatalogue({ ingredients, recipes: (await Promise.all(manifest.recipes.map(load))).flatMap(p => p.recipes) });

/* A seeded saved menu gives a test a known recipe: the first course with a dish that passes need(). */
const savedMenu = (id, ctx, need, order = ['main', 'starter', 'dessert']) => {
  const menu = Object.fromEntries(order.map(c => [c, cat.candidates(ctx, c)[0].id]));
  const course = order.find(c => cat.candidates(ctx, c).some(need));
  menu[course] = cat.candidates(ctx, course).find(need).id;
  return { v: 2, id, course, ctx: { flavours: [], serves: 4, ...ctx }, menu };
};
const seedOf = (lang, saved) => `localStorage.setItem('afiyet_prefs', JSON.stringify({ lang: '${lang}', theme: 'light' })); localStorage.setItem('afiyet_saved', ${JSON.stringify(JSON.stringify(saved))});`;
const hasYogurt = r => r.ingredients.some(([id]) => id === 'yogurt' || id === 'strained-yogurt');
const TURKISH = { cuisine: 'Turkish', meal: 'dinner', filters: [], medical: null };
const SIZES = [{ width: 360, height: 740, touch: true }, { width: 820, height: 1180, touch: true }, { width: 1280, height: 800 }];

async function mainFlows(size, L) {
  const T = i18n[L], other = L === 'en' ? 'tr' : 'en', tag = `${size.width}-${L}`;
  const legacy = { id: 1700000000000, cuisine: 'Turkish', menu: { menuTitle: 'Old <b>menu</b>', starter: { name: 'A', description: 'a' }, main: { name: '<img src=x onerror=alert(1)>', description: 'b' }, dessert: { name: 'C', description: 'c' } } };
  const p = await newPage({ ...size, seed: seedOf(L, [legacy]) });
  const focusOn = async (name, action) => same(name, await p.ev(`document.activeElement?.dataset?.action`), action);
  const fits = async name => same(name, await p.layout(), '');
  try {
    await p.goto();
    same('language from settings', await p.ev(`document.documentElement.lang`), L);
    await fits('home layout');
    await p.shot(`home-${tag}`);
    const labels = await p.ev(`[...document.querySelectorAll('[aria-label]')].map(e => e.getAttribute('aria-label')).join(', ')`);
    check('labels for screen readers are translated', L === 'en' || !/\b(Saved menus|Language|Theme|Light|Dark|Close)\b/.test(labels), labels);

    // missing choice, then a menu
    const labelBefore = await p.text('#generateBtn');
    await p.click('#generateBtn');
    same('toast names the missing cuisine', await p.text('.toast'), T.needCuisine);
    await p.click('[data-action=meal][data-value=dinner]');
    same('toast stays while the choice is missing', await p.count('.toast'), 1);
    await p.click('[data-action=cuisine][data-value=Turkish]');
    same('toast goes when the choice is made', await p.count('.toast'), 0);
    await focusOn('focus stays on the cuisine', 'cuisine');
    await p.click('#homeServes [data-value="4"]');
    check('the main button says what it will make', labelBefore !== await p.text('#generateBtn') && (await p.text('#generateBtn')).includes(T.cuisineTurkish) && (await p.text('#generateBtn')).includes('4'), await p.text('#generateBtn'));
    await p.click('#generateBtn');
    same('menu has 3 courses', await p.count('.course-block'), 3);
    await fits('menu layout');
    await p.shot(`menu-${tag}`);
    const dishes = () => p.texts('.course-name'), first = await dishes();

    // swap one dish, another menu, and undo of both
    await p.click('[data-action=swap][data-value=starter]');
    const swapped = await dishes();
    check('one dish changes alone', swapped[0] !== first[0] && swapped.slice(1).join() === first.slice(1).join());
    await p.click('[data-action=undo]');
    same('undo brings the dish back', (await dishes()).join(), first.join());
    await p.click('[data-action=again]');
    check('another menu', (await dishes()).join() !== first.join());
    await p.click('[data-action=undo]');
    same('undo brings the menu back', (await dishes()).join(), first.join());

    // recipe
    await p.click('[data-action=recipe][data-value=main]');
    check('recipe opens', await p.count('.recipe-steps li') > 0);
    same('the dish that was tapped', await p.text('#result h1'), first[1]);
    await fits('recipe layout');
    await p.shot(`recipe-${tag}`);
    const line4 = await p.text('.recipe-ingredients');
    await p.click('#result [data-action=serves][data-value="1"]');
    check('servings rescale', line4 !== await p.text('.recipe-ingredients'));
    await p.click('#result [data-action=serves][data-value="4"]');
    same('servings back to 4', await p.text('.recipe-ingredients'), line4);
    await focusOn('focus stays on the servings button', 'serves');
    await p.click('.recipe-ingredients .tick');
    await p.up();
    same('back to the menu', (await dishes()).join(), first.join());
    await p.click('[data-action=recipe][data-value=main]');
    check('ticked ingredient stays ticked', await p.ev(`document.querySelector('.recipe-ingredients input').checked`));
    await p.back();
    same('the phone back button does the same', (await dishes()).join(), first.join());

    await p.lang(other);
    same('language switch keeps the menu', await p.count('.course-block'), 3);
    same('language switch translates', await p.text('.course-label'), i18n[other].starter);
    await p.lang(L);

    // shopping list
    await p.tab('shopping');
    const lines = await p.count('.shopping-list li');
    check('shopping list', lines > 3);
    await p.click('.shopping-list .tick');
    check('ticking counts', (await p.text('.view-sub')).includes(L === 'en' ? `1 of ${lines}` : `1 / ${lines}`), await p.text('.view-sub'));
    await fits('shopping list layout');
    await p.tab('menu');

    // save, reopen after a reload, old AI menu, delete
    const title = first[1];
    await p.click('[data-action=save]');
    check('saved, and the button says so', await p.ev(`document.querySelector('[data-action=save]').disabled`) && await p.ev(`JSON.parse(localStorage.afiyet_saved).length`) === 2);
    await p.click('[data-action=undo]');
    same('undo of save', await p.ev(`JSON.parse(localStorage.afiyet_saved).length`), 1);
    await p.click('[data-action=save]');
    await p.tab('saved');
    same('saved list', await p.count('.saved-menu-item'), 2);
    await fits('saved layout');
    await p.shot(`saved-${tag}`);
    await p.reload();
    await p.tab('saved');
    await p.click('.saved-menu-open');
    same('saved menu reopens', (await dishes())[1], title);
    await p.tab('saved');
    await p.click('.saved-menu-open', 1);
    check('old AI menu opens as plain text', await p.count('.course-block') === 3 && await p.count('#result img, #result b') === 0);
    await p.tab('saved');
    await p.click('.saved-menu-del', 1);
    check('delete saved menu', await p.count('.saved-menu-item') === 1 && await p.ev(`JSON.parse(localStorage.afiyet_saved).length`) === 1);
    await p.click('[data-action=undo]');
    same('undo of delete', await p.count('.saved-menu-item'), 2);
    await p.click('.saved-menu-del', 1);

    // weekly plan
    const week = () => p.ev(`[...document.querySelectorAll('.week-day-card')].map(d => [...d.querySelectorAll('.week-course-name')].map(x => x.innerText).join('|'))`);
    const openDay = async i => { if (await p.ev(`document.querySelectorAll('.week-day-head')[${i}].getAttribute('aria-expanded')`) !== 'true') await p.click('.week-day-head', i); };
    await p.home();
    await p.click('[data-action=cuisine][data-value=Turkish]');
    await p.click('.cta-area [data-action=week]');
    const w1 = await week();
    check('week has 7 full days', w1.length === 7 && w1.every(x => x.split('|').length === 3));
    same('week does not repeat', new Set(w1.flatMap(x => x.split('|'))).size, 21);
    await openDay(2);
    await fits('week layout');
    await p.shot(`week-${tag}`);
    await p.click('[data-action=weekLock][data-value="2"]');
    await focusOn('focus stays on the lock button', 'weekLock');
    check('a locked day cannot be changed', await p.ev(`document.querySelector('[data-action=weekDay][data-value="2"]').disabled`));
    await openDay(0);
    await p.click('[data-action=weekDay][data-value="0"]');
    const w2 = await week();
    check('one day changes alone', w2[0] !== w1[0] && w2.slice(1).join() === w1.slice(1).join());
    await p.click('[data-action=undo]');
    same('undo of one day', (await week()).join(), w1.join());
    await p.click('[data-action=weekAll]');
    const w3 = await week();
    check('locked day survives a new week', w3[2] === w1[2] && w3[1] !== w1[1]);
    await p.lang(other);
    check('week survives a language switch', (await week()).length === 7 && await p.text('.week-day-name') === i18n[other].weekShort[0], await p.text('.week-day-name'));
    await p.lang(L);
    await openDay(2);
    await p.click('[data-action=weekDish][data-value="2-main"]');
    same('dish of a day opens as a recipe', await p.text('#result h1'), w1[2].split('|')[1]);
    await p.up();
    check('and leads back to the week', await p.count('.week-day-card') === 7);
    await p.click('[data-action=weekOpen][data-value="2"]');
    same('day opens as a menu', (await dishes()).join('|'), w1[2]);
    await p.reload();
    await p.click('[data-action=cuisine][data-value=Turkish]');
    await p.click('.cta-area [data-action=week]');
    same('week is kept after a reload', (await week()).join(), w3.join());

    // a stored plan or saved menu whose dish no longer fits the diet must not be shown
    const unsafe = cat.recipes.find(r => r.cuisine === 'Turkish' && r.course === 'main' && cat.violations(cat.adapt(r, cat.rulesFor({ medical: 'chemo' })), cat.rulesFor({ medical: 'chemo' })).length).id;
    await p.ev(`(() => { const s = JSON.parse(localStorage.afiyet_saved); s[0].ctx.medical = 'chemo'; s[0].menu.main = '${unsafe}'; localStorage.afiyet_saved = JSON.stringify(s);
      const w = JSON.parse(localStorage.afiyet_week_v2); w.days[1].menu.main = 'removed-recipe'; localStorage.afiyet_week_v2 = JSON.stringify(w); })()`);
    await p.reload();
    await p.tab('saved');
    await p.click('.saved-menu-open');
    same('saved menu that no longer fits is not shown', await p.text('.message-card p:last-child'), T.recipeChanged);
    await p.home();
    await p.click('[data-action=cuisine][data-value=Turkish]');
    await p.click('.cta-area [data-action=week]');
    check('plan with a removed recipe is rebuilt', (await week()).length === 7 && !(await p.ev('localStorage.afiyet_week_v2')).includes('removed-recipe'));

    // diets
    await p.home();
    same('the bar says no diet', await p.text('#dietName'), T.noDiet);
    await p.click('#dietBar');
    same('every filter is in the sheet', await p.count('#dietBody [data-action=filter]'), 10);
    same('every medical diet is in the sheet', await p.count('#dietBody [data-action=medical]'), 8);
    await fits('diet sheet layout');
    await p.key('Escape');
    check('Escape closes the sheet', !await p.ev(`document.getElementById('dietSheet').open`));
    await p.diet('Lactose-free');
    if (size.width < 900) same('the bar names the filter', await p.text('#dietName'), T['filterLactose-free']);
    else check('next to an older plan the bar keeps the diet of the plan, with a note', await p.text('#dietName') === T.noDiet && await p.count('.week-other') === 1);
    await dietMenus(p, L, { filters: ['Lactose-free'] }, 6);
    await p.diet('Lactose-free');
    await p.home();
    await p.diet('goiter');
    await p.click('#generateBtn');
    same('toast names the missing thyroid type', await p.text('.toast'), T.needGoiter);
    check('and the choice is on screen', await p.ev(`document.getElementById('dietSheet').open && document.getElementById('goiterChips').offsetHeight > 0`));
    await sleep(500);
    await p.click('#goiterChips [data-value=hashimoto]');
    same('toast goes when the type is chosen', await p.count('.toast'), 0);
    await p.click('#dietDone');
    same('the bar names the type', await p.text('#dietName'), T['medLabel_goiter-hashimoto']);
    await p.click('#dietBar'); await p.back();
    check('the phone back button closes the sheet only', !await p.ev(`document.getElementById('dietSheet').open`) && !await p.ev(`document.getElementById('home').hidden`));
    await p.diet('chemo');
    const shown = (await p.ev(`[...document.querySelectorAll('.cuisine-card')].map(c => c.dataset.value)`)).sort().join();
    const want = [...new Set(cat.recipes.map(r => r.cuisine))].filter(c => !cat.missingCourses({ ...TURKISH, cuisine: c, medical: 'chemo' }).length).sort().join();
    same('GI shows only cuisines with a full menu', shown, want);
    await p.lang('en'); await p.lang(L);
    await p.click('[data-action=cuisine][data-value=Turkish]');
    await dietMenus(p, L, { medical: 'chemo', filters: [] }, 10);
    same('draft note on medical menus', await p.text('.draft-note'), T.draftNote);
    same('the bar names the diet of the menu', await p.text('#dietName'), T.medLabel_chemo);
    await fits('medical layout');

    // the current menu follows a changed diet, a saved one does not
    await p.diet('Vegan', 'none');
    const vegan = cat.rulesFor({ filters: ['Vegan'] }), byName = new Map(cat.recipes.map(r => [r.name[L], r]));
    check('the menu follows the new diet', (await dishes()).every(x => cat.violations(cat.adapt(byName.get(x), vegan), vegan).length === 0), await dishes());
    same('with a message', (await p.texts('.toast span')).join(), T.menuFollows);
    await p.click('[data-action=undo]');
    same('undo brings the diet back', await p.text('#dietName'), T.medLabel_chemo);
    await p.tab('saved');
    await p.click('.saved-menu-open');
    await p.diet('Vegan');
    check('a saved menu is kept', await p.text('.message-card p:last-child') === T.recipeChanged && await p.ev(`JSON.parse(localStorage.afiyet_saved).length`) === 1);

    await p.click('#meBtn');
    await p.click('#themeToggle [data-value=dark]');
    check('dark mode', await p.ev(`document.body.classList.contains('dark')`));
    await p.click('#settingsSheet [data-action=closeSheet]');
    check('Urbanist comes from the app itself', await p.ev(`document.fonts.ready.then(() => document.fonts.check('italic 700 30px Urbanist') && [...document.fonts].some(f => f.status === 'loaded') && !performance.getEntriesByType('resource').some(x => new URL(x.name).origin !== location.origin))`));
    same('no JavaScript errors', p.problems.join('; '), '');
  } finally { await p.close(); }
}

/* Generates menus and checks every ingredient the page shows against the diet rules. */
async function dietMenus(p, L, ctx, n) {
  const byName = new Map();
  for (const [id, ing] of Object.entries(ingredients)) for (const name of [ing[L], L === 'en' && ing.one]) if (name) byName.set(name, id);
  const names = [...byName.keys()].sort((a, b) => b.length - a.length), rules = cat.rulesFor(ctx), bad = [];
  let lines = 0;
  for (let k = 0; k < n; k++) {
    await p.home();
    await p.click('#generateBtn');
    const shown = [];
    for (const c of ['starter', 'main', 'dessert']) { await p.click(`[data-action=recipe][data-value=${c}]`); shown.push(...await p.texts('.recipe-ingredients li')); await p.up(); }
    await p.tab('shopping'); shown.push(...await p.texts('.shopping-list li')); await p.tab('menu');
    for (const li of shown) {
      lines++;
      const id = byName.get(names.find(x => li.includes(x)));
      if (!id) bad.push('unknown: ' + li);
      else if (cat.violations({ ingredients: [[id, 1, 'g']] }, rules).length) bad.push(li);
    }
  }
  check(`${ctx.medical || ctx.filters[0]}: nothing forbidden in ${n} menus (${lines} lines)`, lines > 20 && !bad.length, bad.slice(0, 4));
}

async function cookFlows(size, L) {
  const T = i18n[L], tag = `${size.width}-${L}`;
  const timed = r => { const i = r.steps[L].findIndex(s => findTimers(s, L).length); return i >= 0 && i < r.steps[L].length - 1; };
  const plain = savedMenu(1760000000000, TURKISH, timed);
  const gi = savedMenu(1750000000000, { ...TURKISH, medical: 'chemo' }, hasYogurt);
  const lf = savedMenu(1740000000000, { ...TURKISH, filters: ['Lactose-free'] }, hasYogurt);
  const p = await newPage({ ...size, seed: seedOf(L, [plain, gi, lf]) });
  const isOpen = () => p.ev(`document.getElementById('cookMode').open`);
  const closed = () => p.until(`!document.getElementById('cookMode').open`);
  const step = () => p.text('.cook-text');
  const focus = () => p.ev(`document.activeElement.id || document.activeElement.dataset.cook || document.activeElement.dataset.action || document.activeElement.tagName`);
  const fits = async name => same(name, await p.layout(), '');
  const openSaved = async n => { await p.tab('saved'); await p.click('.saved-menu-open', n); };
  const openCook = async c => {
    if (!await p.count(`[data-action=cook][data-value=${c}]`)) { if (!await p.count('.course-block')) await p.up(); await p.click(`[data-action=recipe][data-value=${c}]`); }
    await p.click(`[data-action=cook][data-value=${c}]`);
    await sleep(60);
  };
  try {
    await p.goto();
    waitId = plain.menu.main;
    await p.reload();
    await openSaved(0);
    await p.click('[data-action=recipe][data-value=starter]');
    same('no waiting time where none is set', await p.count('.recipe-wait'), 0);
    await p.up();
    await p.click('[data-action=recipe][data-value=main]');
    same('waiting time', (await p.text('.recipe-wait')).replace(/\s+/g, ' '), `8 ${T.hour} ${T.toWait}`);
    await sleep(80);
    const depth = await p.ev('history.length');
    await fits('recipe with waiting time layout');
    await p.shot(`wait-${tag}`);
    await openCook('main');
    const r = cat.byId.get(plain.menu.main), steps = r.steps[L];
    check('opens', await isOpen());
    same('step 1', await step(), steps[0]);
    same('title', await p.text('#cookTitle'), r.name[L]);
    same('count', await p.text('.cook-count'), fill(T.cookStep, { n: 1, total: steps.length }));
    same('focus on Next', await focus(), 'cookNext');
    same('steps to go', await p.text('.cook-left'), fill(T.stepsLeft, { n: steps.length - 1 }));
    same('one bar per step', await p.count('.cook-bars span'), steps.length);
    const all = r.ingredients.map(l => cat.line(l, r, 4, L)), need = await p.texts('.cook-need-list li');
    check('You need now lists ingredients of this recipe', need.every(x => all.includes(x)) && (await p.ev(`document.getElementById('cookNeed').hidden`)) === !need.length, need);
    if (need.length) check('You need now is 20px with room', await p.ev(`(() => { const li = document.querySelector('.cook-need-list li'); return parseFloat(getComputedStyle(li).fontSize) >= 20 && li.offsetHeight >= 48; })()`));
    check('Back is off on step 1', await p.ev(`document.getElementById('cookBack').disabled`));
    check('large text', await p.ev(`parseFloat(getComputedStyle(document.querySelector('.cook-text')).fontSize)`) >= 22);
    check('fills the screen', await p.ev(`(() => { const b = document.getElementById('cookMode').getBoundingClientRect(); return b.x === 0 && b.y === 0 && b.width === innerWidth && b.height === innerHeight; })()`));
    same('screen kept awake', await p.ev(`__spy.locks`), 1);
    await fits('cook layout');
    await p.shot(`cook-${tag}`);

    if (size.width < 900) {
      check('ingredients closed on small screens', !await p.ev(`document.getElementById('cookIngredients').open`));
      await p.click('#cookIngredients summary');
    }
    same('ingredients scaled to 4', await p.texts('.cook-ingredient-list li'), r.ingredients.map(l => cat.line(l, r, 4, L)));
    await fits('ingredients layout');
    await p.shot(`cook-ingredients-${tag}`);

    // steps by click and key
    await p.click('#cookNext');
    same('Next', await step(), steps[1]);
    check('ingredients stay open', await p.ev(`document.getElementById('cookIngredients').open`));
    await p.click('#cookBack');
    same('Back', await step(), steps[0]);
    same('focus not lost when Back turns off', await focus(), 'cookNext');
    await p.key('Enter');
    same('Enter on Next', await step(), steps[1]);
    await p.key('ArrowLeft');
    same('left arrow', await step(), steps[0]);

    // timer
    const at = steps.findIndex(s => findTimers(s, L).length), want = findTimers(steps[at], L)[0].seconds;
    const time = async () => (await p.ev(`document.querySelector('.cook-timer-time').textContent`)).split(':').reduce((a, b) => a * 60 + +b, 0);
    for (let k = 0; k < at; k++) await p.key('ArrowRight');
    same('timer from the step text', await time(), want);
    check('Reset is off before the start', await p.ev(`document.querySelector('[data-cook=reset]').disabled`));
    await p.click('[data-cook=toggle]');
    same('focus stays on the timer', await focus(), 'toggle');
    await sleep(1300);
    const t1 = await time();
    check('counts down', t1 < want && t1 >= want - 3, String(t1));
    await p.shot(`cook-timer-${tag}`);
    await p.click('[data-cook=toggle]');
    const t2 = await time();
    await sleep(1200);
    same('pause holds the time', await time(), t2);
    await p.click('[data-cook=reset]');
    same('reset', await time(), want);
    same('focus after reset', await focus(), 'toggle');
    await p.click('[data-cook=toggle]');
    await p.key('ArrowRight');
    same('running timer follows to the next step', await p.count('.cook-others .is-running'), 1);
    await fits('other timers layout');

    // the alarm, with the clock moved forward
    await p.ev(`__spy.beeps = 0; __skew += ${want * 1000}`);
    check('alarm shows', await p.until(`document.getElementById('cookAlarm').open`));
    check('alarm names the dish', (await p.text('#cookAlarmList')).includes(r.name[L]));
    check('sound and vibration', await p.ev(`__spy.beeps >= 3 && __spy.vibrate >= 1`));
    same('focus on Stop', await focus(), 'cookAlarmStop');
    await fits('alarm layout');
    await p.shot(`cook-alarm-${tag}`);
    await sleep(2200);
    check('alarm repeats', await p.ev(`__spy.beeps`) >= 6);
    if (L === 'en') await p.key('Escape'); else await p.click('#cookAlarmStop');
    check('alarm stops, cook mode stays', !await p.ev(`document.getElementById('cookAlarm').open`) && await isOpen());
    const beeps = await p.ev('__spy.beeps');
    await sleep(2300);
    same('silent after stop', await p.ev('__spy.beeps'), beeps);
    await p.ev(`__lock.dispatchEvent(new Event('release')); document.dispatchEvent(new Event('visibilitychange'))`);
    await sleep(50);
    same('wake lock taken again when visible', await p.ev('__spy.locks'), 2);

    // ways out
    const here = await step();
    await p.key('Escape');
    check('Escape leaves', await closed());
    same('recipe still there', await p.text('#result h1'), r.name[L]);
    same('focus back on the button', await focus(), 'cook');
    same('wake lock released', await p.ev('__spy.releases'), 1);
    await openCook('main');
    same('continues at the same step', await step(), here);
    await p.back();
    check('browser back leaves, page stays', !await isOpen() && await p.text('#result h1') === r.name[L]);
    await p.forward();
    check('forward opens it again', await isOpen() && await step() === here);
    await p.click('[data-cook=close]');
    check('Close button', await closed());
    check('no history pile-up', await p.ev('history.length') <= depth + 1);
    check('page scrolls again', await p.ev(`getComputedStyle(document.body).overflowY`) !== 'hidden');

    // timers survive closing, another dish, a reload
    await openCook('main');
    for (let k = 0; k < steps.length; k++) await p.key('ArrowLeft');
    for (let k = 0; k < at; k++) await p.key('ArrowRight');
    await p.click('[data-cook=toggle]');
    await p.click('[data-cook=close]');
    await closed();
    same('toast says a timer still runs', await p.text('.toast'), fill(T.cookTimersRun, { n: 1 }));
    check('a strip shows the running timer', await p.ev(`!document.getElementById('timerStrip').hidden && /\\d:\\d\\d/.test(document.getElementById('timerStripTime').textContent)`));
    await fits('timer strip layout');
    await p.click('#timerStrip');
    check('the strip leads back to its step', await isOpen() && await step() === steps[at]);
    await p.click('[data-cook=close]'); await closed();
    await openCook('starter');
    check('timer of another dish is listed', (await p.text('.cook-others')).includes(r.name[L]));
    await p.key('ArrowRight');
    const before = await step();
    await p.reload(`document.getElementById('cookMode').open`);
    same('reload keeps the step', await step(), before);
    same('reload keeps the timer', await p.count('.cook-others .is-running'), 1);
    await p.back();
    check('back after a reload', !await isOpen() && await p.count('.recipe-steps li') > 0);
    await p.ev(`__skew += ${want * 2000}`);                     // the reload put the clock back by "want"
    check('alarm also outside cook mode', await p.until(`document.getElementById('cookAlarm').open`));
    await p.click('#cookAlarmStop');

    // finish
    await openSaved(0); await openCook('main');
    for (let k = 0; k < steps.length + 2; k++) await p.key('ArrowRight');
    check('arrow does not leave on the last step', await isOpen());
    same('last step says Finish', await p.text('#cookNext'), T.cookFinish);
    await p.click('#cookNext');
    check('Finish leaves', await closed());
    await openCook('main');
    same('starts from step 1 after finishing', await step(), steps[0]);
    await p.key('Escape'); await closed();

    for (const [n, m] of [[1, gi], [2, lf]]) {
      await openSaved(n); await openCook(m.course);
      const a = cat.recipeFor(m.menu[m.course], m.ctx), name = m.ctx.medical || m.ctx.filters[0];
      check(`${name}: test recipe has a swap`, a.swapped);
      same(`${name}: swapped ingredients`, await p.ev(`[...document.querySelectorAll('.cook-ingredient-list li')].map(x => x.textContent)`), a.ingredients.map(l => cat.line(l, a, 4, L)));
      check(`${name}: swap note`, /laktozsuz|lactose-free/i.test(await p.text('#cookSwaps')), await p.text('#cookSwaps'));
      await p.shot(`cook-swap-${name}-${tag}`);
      await p.key('Escape'); await closed();
    }
    await p.ev('window.__lockFails = 1');
    await openCook('main');
    check('works when the wake lock is refused', await isOpen());
    await p.key('Escape');
    same('no JavaScript errors in cook mode', p.problems.join('; '), '');
  } finally { await p.close(); }
}

/* No pork and No alcohol: nothing with them in any cuisine, plan, surprise or older menu while they are on. */
async function banFlows(size, L) {
  const T = i18n[L], ctx = { cuisine: 'French', meal: 'dinner', filters: [], medical: null }, both = { filters: ['No-pork', 'No-alcohol'] };
  const isBad = r => cat.violations(cat.adapt(r, cat.rulesFor(both)), cat.rulesFor(both)).length > 0;
  const old = savedMenu(1760000000000, ctx, r => r.id === 'fr-coq-au-vin'), fine = savedMenu(1750000000000, ctx, r => !isBad(r) && r.ingredients.some(([id]) => id === 'vanilla'), ['dessert', 'main', 'starter']);
  for (const c of ['starter', 'main']) fine.menu[c] = cat.candidates(ctx, c).find(r => !isBad(r)).id;
  const days = Array.from({ length: 7 }, () => ({ menu: old.menu, locked: false }));
  const p = await newPage({ ...size, seed: seedOf(L, [old, fine]) + `localStorage.setItem('afiyet_week_v2', ${JSON.stringify(JSON.stringify({ ctx: { ...ctx, flavours: [], serves: 4 }, days }))});` });
  const badNames = new Set(cat.recipes.filter(isBad).map(r => r.name[L]));
  const plain = names => names.map(x => x.replace(/ \(.*\)$/, ''));
  const none = async (name, sel) => { const n = plain(await p.texts(sel)); check(name, n.length > 0 && !n.some(x => badNames.has(x)), n.filter(x => badNames.has(x))); };
  const saved = async n => { await p.tab('saved'); await p.click('.saved-menu-open', n); };
  try {
    await p.goto();
    await saved(0);
    same('older menu shows while the filters are off', (await p.texts('.course-name')).length, 3);
    await p.click('#dietBar');
    same('filter names', (await p.texts('[data-value=No-pork], [data-value=No-alcohol]')).join(), [T['filterNo-pork'], T['filterNo-alcohol']].join());
    await p.click('[data-value=No-alcohol]');
    same('menu on screen is banned at once', await p.text('.message-card p:last-child'), T.menuBanned);
    await p.click('[data-value=No-alcohol]');
    same('and back when off', await p.count('.course-block'), 3);
    await p.click('[data-value=No-alcohol]');
    await p.click('[data-value=No-pork]');
    same('filter layout', await p.layout(), '');
    await p.shot(`bans-${size.width}-${L}`);
    await p.click('#dietDone');
    same('still banned after the sheet closes', await p.text('.message-card p:last-child'), T.menuBanned);
    await saved(0);
    same('older saved menu is banned', await p.text('.message-card p:last-child'), T.menuBanned);
    await saved(1);
    await p.click('[data-action=recipe][data-value=dessert]');
    check('vanilla becomes alcohol-free', (await p.text('.recipe-ingredients')).includes(ingredients['vanilla-alcohol-free'][L]), await p.text('.recipe-ingredients'));
    await p.tab('week');
    same('older plan is banned', await p.text('.message-card p'), T.menuBanned);
    await p.home();
    for (const c of await p.ev(`[...document.querySelectorAll('.cuisine-card')].map(x => x.dataset.value)`)) {
      await p.click(`[data-action=cuisine][data-value=${c}]`);
      for (let k = 0; k < 4; k++) { await p.home(); await p.click('#generateBtn'); await none(`${c} menu`, '.course-name'); }
      await p.click('[data-action=swap][data-value=main]'); await none(`${c} swapped dish`, '.course-name');
      await p.home();
      await p.click('.cta-area [data-action=week]');
      await none(`${c} week`, '.week-course-name');
      await p.click('[data-action=weekAll]');
      await none(`${c} regenerated week`, '.week-course-name');
      if (!await p.ev(`document.querySelector('[data-action=weekDay][data-value="1"]').offsetHeight`)) await p.click('.week-day-head', 1);
      await p.click('[data-action=weekDay]', 1);
      await none(`${c} regenerated day`, '.week-course-name');
      await p.home();
    }
    for (let k = 0; k < 6; k++) { await p.home(); await p.click('[data-action=surprise]'); await none('Surprise Me', '.course-name'); }
    same('no JavaScript errors with bans', p.problems.join('; '), '');
  } finally { await p.close(); }
}

async function tabFlows(size, L) {
  const T = i18n[L], tag = `${size.width}-${L}`, p = await newPage({ ...size, seed: seedOf(L, [savedMenu(1760000000000, TURKISH, () => true)]) });
  const tab = v => p.tab(v), one = size.width < 900;            // one screen at a time, or two columns
  const current = () => p.ev(`[...document.querySelectorAll('.tabbar-item[aria-current]')].map(b => b.dataset.value + ':' + b.getAttribute('aria-current')).join()`);
  const optionsShown = () => p.ev(`document.querySelector('.panel-left').offsetHeight > 0`);
  try {
    await p.goto();
    const bar = await p.ev(`(() => { const b = document.getElementById('tabbar').getBoundingClientRect(); return { top: b.top, bottom: b.bottom }; })()`);
    check('tabs at the bottom, or in the header on wide screens', one ? Math.abs(bar.bottom - size.height) < 1 : bar.bottom < 90, bar);
    same('4 tabs with translated labels', (await p.texts('.tabbar-item')).join(), [T.tabMenu, T.tabWeek, T.tabShopping, T.tabSaved].join());
    same('Menu is current', await current(), 'menu:page');
    same('tab layout', await p.layout(), '');
    await tab('week');
    same('no plan yet', await p.text('.message-card p'), T.tabWeekEmpty);
    check('week tab is current, options as they should be', await current() === 'week:page' && await optionsShown() === !one);
    same('focus stays on the tab', await p.ev(`document.activeElement?.dataset?.value`), 'week');
    await p.shot(`tab-week-empty-${tag}`);
    await tab('shopping');
    same('no list yet', await p.text('.message-card p'), T.tabShoppingEmpty);
    await p.click('.message-card + .btn');
    check('empty state leads to the options', await optionsShown() && (!one || await current() === 'menu:page'));

    await p.click('[data-action=cuisine][data-value=Turkish]');
    await p.click('#homeServes [data-value="4"]');
    await p.click('#generateBtn');
    const dishes = (await p.texts('.course-name')).join('|');
    await tab('shopping');
    check('list of the current menu', await p.count('.shopping-list li') > 3 && await current() === 'shopping:page');
    same('shopping layout', await p.layout(), '');
    await p.shot(`tab-shopping-${tag}`);
    await p.lang(L === 'en' ? 'tr' : 'en');
    check('list survives a language switch', await p.count('.shopping-list li') > 3);
    await p.lang(L);
    await tab('menu');
    same('Menu tab keeps the menu', (await p.texts('.course-name')).join('|'), dishes);
    if (one) {
      await p.click('#backBtn');
      check('Change choices leads home, with a way back to the menu', await optionsShown() && !await p.ev(`document.getElementById('backToMenu').hidden`));
      await p.click('#backToMenu');
      same('and back', (await p.texts('.course-name')).join('|'), dishes);
      await p.home();
    }

    await p.click('.cta-area [data-action=week]');
    check('Plan my week goes to the week tab', await current() === 'week:page' && await p.count('.week-day-card') === 7);
    check('options stay next to the plan on wide screens only', await optionsShown() === !one);
    same('no note for the same choices', await p.count('.draft-note'), 0);
    same('week tab layout', await p.layout(), '');
    await p.shot(`tab-week-${tag}`);
    check('last day is clear of the bars', await p.ev(`(() => { document.scrollingElement.scrollTop = 1e6; document.querySelector('.panel-right').scrollTop = 1e6; const d = [...document.querySelectorAll('.week-day-card')].at(-1).getBoundingClientRect(); return d.bottom <= document.querySelector('#result .actionbar').getBoundingClientRect().top; })()`));
    await tab('menu');
    same('the menu is still there', (await p.texts('.course-name')).join('|'), dishes);
    check('a new view starts at the top', await p.ev(`document.scrollingElement.scrollTop === 0 && document.querySelector('.panel-right').scrollTop === 0`));
    await tab('week');
    await p.click('.week-day-head', 3);
    await p.click('[data-action=weekOpen][data-value="3"]');
    check('a day opens on the Menu tab', await current() === 'menu:page' && await p.count('.course-block') === 3);

    await tab('saved');
    check('Saved is a screen of its own', await current() === 'saved:page' && await p.count('.saved-menu-item') === 1);
    same('saved tab layout', await p.layout(), '');
    await p.click('.saved-menu-open');
    check('saved menu opens on the Menu tab', await current() === 'menu:page' && await p.count('.course-block') === 3);

    await p.click('[data-action=recipe][data-value=main]');
    await p.click('[data-action=cook]');
    check('covered in cook mode', await p.ev(`!document.getElementById('tabbar').contains(document.elementFromPoint(20, innerHeight - 20))`));
    await p.key('Escape');
    check('back after cook mode', await p.until(`!document.getElementById('cookMode').open`));

    // plan made for another diet
    await p.diet('chemo');
    await tab('week');
    same('plan for other choices says so', await p.text('.week-other'), T.weekOther);
    same('the bar names the diet of the plan, not of the choice', await p.text('#dietName'), T.noDiet);
    await p.click('#result [data-action=week]');
    same('a new plan for the new diet', await p.text('#dietName'), T.medLabel_chemo);

    // rotate or unfold to a wide screen, and back
    if (one) {
      await p.S('Emulation.setDeviceMetricsOverride', { width: 1024, height: 700, deviceScaleFactor: 1, mobile: true });
      check('wide screen shows the options again', await p.until(`document.querySelector('.panel-left').offsetHeight > 0 && document.getElementById('tabbar').getBoundingClientRect().top < 90`));
      same('wide layout', await p.layout(), '');
    }
    check('nothing of the hidden community screens', await p.ev(`!/community|review|nickname|profile/i.test(document.body.innerHTML.replace(/<script[^]*?<\\/script>/g, '')) && document.querySelectorAll('[data-community]').length === 0`));
    same('no JavaScript errors in tabs', p.problems.join('; '), '');
  } finally { await p.close(); }
}

/* Profile, ratings, photo, taste chart and privacy, with the flag switched on for the test only. */
async function communityFlows(size, L) {
  const T = i18n[L], tag = `${size.width}-${L}`, p = await newPage({ ...size, seed: seedOf(L, []), community: true });
  const fits = async name => same(name, await p.layout(), '');
  const taste = () => p.ev(`JSON.parse(localStorage.afiyet_taste || 'null')`), profile = () => p.ev(`JSON.parse(localStorage.afiyet_profile || 'null')`);
  const title = () => p.text('#result h1'), kind = () => p.ev('document.body.dataset.screen');
  const switchOn = v => p.ev(`document.querySelector('[data-action=privacy][data-value=${v}]')?.getAttribute('aria-checked')`);
  const choosePhoto = (body, name, type) => p.ev(`(async () => { const i = document.querySelector('input[data-photo]'), d = new DataTransfer(); d.items.add(new File([${body}], '${name}', { type: '${type}' })); i.files = d.files; i.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  const PICTURE = `await (() => { const c = document.createElement('canvas'); c.width = 1200; c.height = 900; const x = c.getContext('2d'); x.fillStyle = '#c98e5f'; x.fillRect(0, 0, 1200, 900); x.fillStyle = '#fff'; x.beginPath(); x.arc(600, 450, 330, 0, 7); x.fill(); x.fillStyle = '#e07b39'; x.beginPath(); x.arc(600, 450, 210, 0, 7); x.fill(); return new Promise(ok => c.toBlob(ok, 'image/jpeg')); })()`;
  try {
    await p.goto();
    same('the button leads to the profile', await p.text('#meBtn') || await p.ev(`document.getElementById('meBtn').getAttribute('aria-label')`), T.me);

    // cook a dish to the end, then rate it
    await p.click('[data-action=cuisine][data-value=Turkish]');
    await p.click('#generateBtn');
    await p.click('[data-action=recipe][data-value=main]');
    const dish = await title();
    same('no ratings yet', await p.text('.rating-row .fine'), T.noReviewsShort);
    await p.click('[data-action=cook]');
    await p.click('[data-cook=close]');
    check('leaving early does not ask for a rating', await p.until(`!document.getElementById('cookMode').open`) && await kind() === 'recipe');
    await sleep(150);
    await p.click('[data-action=cook]');
    for (let k = 0; k < 20 && await p.ev(`document.getElementById('cookMode').open`); k++) { await p.click('#cookNext'); await sleep(120); }
    check('the last step leads to the rating', await p.until(`document.body.dataset.screen === 'rate'`));
    same('of that dish', await p.text('.view-sub'), dish);
    await fits('rate layout');
    check('comments are said to be public, next to the box', (await p.text('#commentNote')) === T.commentPublic);
    await p.click('[data-action=reviewSave]');
    same('stars are needed', await p.text('.toast'), T.needStar);
    await p.click('[data-action=star]', 3);
    same('the stars have a word', await p.text('.star-word'), T.starWords[3]);
    await p.click('[data-action=reviewTag][data-value=again]');
    await choosePhoto(`'hello'`, 'a.jpg', 'image/jpeg');
    check('a file that is no photo is explained', await p.until(`!!document.querySelector('.photo-problem')`) && await p.text('.photo-problem') === T.problems['not-image']);
    await choosePhoto(PICTURE, 'IMG_1.jpg', 'image/jpeg');
    check('the photo is shown', await p.until(`!!document.querySelector('.dish-photo')?.naturalWidth`));
    same('the problem is gone', await p.count('.photo-problem'), 0);
    await p.click('[data-action=photoDrop]');
    same('photo removed', await p.count('.dish-photo'), 0);
    await p.click('[data-action=undo]');
    same('undo brings it back', await p.count('.dish-photo'), 1);
    await p.click('#comment');
    await p.S('Input.insertText', { text: 'Nice <b>bold</b> dish' });
    await p.click('[data-action=star]', 4);
    same('the comment survives a tap on a star', await p.ev(`document.getElementById('comment').value`), 'Nice <b>bold</b> dish');
    await p.shot(`rate-${tag}`);
    await p.click('[data-action=reviewSave]');
    same('a nickname is needed first', await title(), T.joinTitle);
    await fits('join layout');
    await p.shot(`join-${tag}`);
    await p.click('[data-action=join]');
    same('empty nickname', await p.text('.toast'), T.problems['nickname-empty']);
    await p.click('#nickname');
    await p.S('Input.insertText', { text: '<i>Çiğdem</i>' });
    await p.click('[data-action=join]');
    check('then the rating is saved', await p.until(`document.body.dataset.screen === 'reviews'`) && (await profile()).reviews[0].stars === 5);
    check('and shown as plain text', await p.text('.review-text') === 'Nice <b>bold</b> dish' && await p.count('.review b, .review i') === 0);
    check('with its photo', await p.until(`!!document.querySelector('.review .dish-photo')?.naturalWidth`));
    same('ratings are about taste', (await p.text('.taste-note')).includes(T.tasteOnly), true);
    await fits('reviews layout');
    await p.shot(`reviews-${tag}`);
    await p.click('[data-action=reviewDelete]');
    check('delete my rating', await p.until(`!document.querySelector('.review')`) && (await profile()).reviews.length === 0);
    await p.click('[data-action=undo]');
    check('undo brings it back with the photo', await p.until(`!!document.querySelector('.review .dish-photo')?.naturalWidth`) && (await profile()).reviews.length === 1);

    // a photo that cannot be kept
    await p.click('[data-action=rate]');
    await p.until(`!!document.querySelector('.dish-photo')`);
    await p.click('[data-action=photoDrop]');
    await choosePhoto(PICTURE, 'IMG_2.jpg', 'image/jpeg');
    await p.until(`!!document.querySelector('.dish-photo')?.naturalWidth`);
    await p.click('[data-action=star]', 1);
    await p.ev(`(() => { const put = IDBObjectStore.prototype.put; window.__put = put; IDBObjectStore.prototype.put = () => { throw new DOMException('full', 'QuotaExceededError'); }; })()`);
    await p.click('[data-action=reviewSave]');
    check('a photo that cannot be saved is said', await p.until(`document.querySelector('.toast span')?.innerText === ${JSON.stringify(T.photoNotSaved)}`) && (await profile()).reviews[0].stars === 5);
    await p.click('[data-action=undo]');
    check('and the rating can go without it', await p.until(`document.body.dataset.screen === 'reviews'`) && (await profile()).reviews[0].stars === 2);
    await p.ev('IDBObjectStore.prototype.put = window.__put');
    await p.back();
    same('the phone back button skips the finished form', await title(), dish);
    same('the recipe shows my rating', await p.text('.rating-row .fine'), fill(T.youGave, { n: 2 }));

    // profile, chart and privacy
    await p.click('#meBtn');
    same('profile', await title(), '<i>Çiğdem</i>');
    check('nothing was counted before the switch is on', await taste() === null && await p.count('.spider, .counts') === 0 && await switchOn('keepChart') === 'false' && await p.count('[data-value=showDiets]') === 0);
    await p.click('[data-action=privacy][data-value=keepChart]');
    check('sharing starts off', await switchOn('keepChart') === 'true' && await switchOn('showCuisines') === 'false' && await switchOn('showDiets') === 'false');
    same('empty chart', await p.text('.taste > .fine'), T.tasteEmpty);
    await p.home();
    await p.click('#generateBtn');
    same('one menu counted', (await taste()).menus, 1);
    await p.click('[data-action=swap][data-value=main]');
    if (size.width >= 900) await p.click('#homeServes [data-value="2"]');
    await p.lang2(L === 'en' ? 'tr' : 'en'); await p.lang2(L);
    same('swaps, servings and language are not menus', (await taste()).menus, 1);
    await p.click('#meBtn');
    check('too little for a chart: a list', await p.count('.counts li') === 1 && await p.count('.spider') === 0);
    await fits('list layout');
    await p.shot(`me-list-${tag}`);
    await p.ev(`(() => { const x = JSON.parse(localStorage.afiyet_taste); Object.assign(x.cuisines, { Turkish: 14, Mexican: 3, Indian: 5, French: 9, Mediterranean: 11, Asian: 6, African: 2, Americas: 2, Eurasian: 1 }); Object.assign(x.diets, { none: 8, chemo: 26, diabetes: 9, heart: 7, Vegan: 3, 'goiter-iodine': 2 }); x.menus = 53; localStorage.afiyet_taste = JSON.stringify(x); })()`);
    for (const k of ['diets', 'cuisines']) {
      await p.click(`[data-action=taste][data-value=${k}]`);
      same(`${k} chart: every point has a name and a number`, await p.count('.spider text .n'), k === 'diets' ? 6 : 9);
      check(`${k} chart: names stay inside and apart`, await p.ev(`(() => { const s = document.querySelector('.spider').getBoundingClientRect(), b = [...document.querySelectorAll('.spider text')].map(t => t.getBoundingClientRect());
        return b.every(x => x.left >= s.left - 1 && x.right <= s.right + 1 && x.top >= s.top - 1 && x.bottom <= s.bottom + 1) && !b.some((x, i) => b.some((y, j) => j > i && x.left < y.right - 1 && y.left < x.right - 1 && x.top < y.bottom - 1 && y.top < x.bottom - 1)); })()`));
      await p.ev(`document.scrollingElement.scrollTop = 0`);
      await p.shot(`me-${k}-${tag}`);
    }
    await fits('profile layout');
    await p.click('.taste summary');
    same('the chart as a list', await p.count('.counts li'), 9);
    await p.click('[data-action=privacy][data-value=showDiets]');
    same('diets shown only after the switch', await switchOn('showDiets'), 'true');
    await p.click('[data-action=privacy][data-value=keepChart]');
    check('turning it off asks first', (await taste()).menus === 53 && await p.count('.ask') === 1);
    await p.click('[data-action=askNo]');
    same('and can be left on', await switchOn('keepChart'), 'true');
    await p.click('[data-action=privacy][data-value=keepChart]');
    await p.click('[data-action=askYes]');
    check('off deletes the counts and the sharing', await taste() === null && await switchOn('keepChart') === 'false');
    await p.click('[data-action=reviews]');
    same('own ratings open', await p.text('.view-sub'), dish);
    await p.up();
    await p.click('#themeToggle [data-value=dark]');
    same('the choice shows in the profile', await p.ev(`document.querySelector('#result #themeToggle [data-value=dark]').getAttribute('aria-pressed')`), 'true');
    await p.shot(`me-dark-${tag}`);
    await p.click('[data-action=profileDelete]');
    await p.shot(`me-delete-${tag}`);
    await p.click('[data-action=askYes]');
    check('delete profile', await p.until(`!!document.getElementById('nickname')`) && await profile() === null);
    same('no JavaScript errors in the community screens', p.problems.join('; '), '');
  } finally { await p.close(); }
}

/* Last, because it stops the server for good: the page must come from the service worker cache. */
async function offline() {
  where = 'offline';
  const p = await newPage({ ...SIZES[0], seed: seedOf('en', []) });
  try {
    await p.goto();
    const files = 21 + manifest.ingredients.length + manifest.recipes.length;
    check('service worker cached the app', await p.until(`navigator.serviceWorker.controller && caches.keys().then(async k => (await (await caches.open(k.find(x => x.startsWith('afiyet-v')))).keys()).length >= ${files})`, 10000));
    await new Promise(r => { server.close(r); server.closeAllConnections(); });
    await p.reload();
    await p.click('[data-action=cuisine][data-value=Turkish]');
    await p.click('#generateBtn');
    same('menu without a server', await p.count('.course-block'), 3);
    await p.click('[data-action=recipe][data-value=main]');
    await p.click('[data-action=cook]');
    check('Urbanist without a server', await p.ev(`document.fonts.ready.then(() => [...document.fonts].filter(f => f.status === 'loaded').length === 2)`));
    check('cook mode without a server, styled', await p.ev(`document.getElementById('cookMode').open && getComputedStyle(document.getElementById('cookMode')).display === 'flex'`));
    same('no JavaScript errors offline', p.problems.join('; '), '');
  } finally { await p.close(); }
}

try {
  const only = process.argv[2];                                // e.g. node tools/test-app.mjs "360px tr"
  for (const size of SIZES) for (const L of ['en', 'tr']) for (const [name, flow] of [['flows', mainFlows], ['cook', cookFlows], ['tabs', tabFlows], ['bans', banFlows], ['community', communityFlows]]) {
    where = `${size.width}px ${L} ${name}`;
    if (only && !where.includes(only)) continue;
    const n = passed;
    try { await flow(size, L); } catch (e) { check('ran to the end', false, e.message); }
    console.log(`${where}: ${passed - n} passed`);
  }
  if (!only || only === 'offline') { await offline().catch(e => check('ran to the end', false, e.message)); console.log('offline done'); }
} finally {
  await send('Browser.close').catch(() => {});
  ws.close(); server.close(); server.closeAllConnections();
  await sleep(800);
  await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }).catch(() => {});
}
console.log(`\n${passed} passed, ${failed.length} failed`);
process.exit(failed.length ? 1 : 0);
