/* Afiyet UI. All state lives in `state`; every view is re-rendered from data, so a
   language switch, a serving change or a saved menu is just another render.

   Screens: home (state.view = null), menu, recipe, week, shopping, saved, and a few messages. Phones and
   tablets show one at a time; from 900px home stays on the left and the rest opens on the right.
   The screen on show is also in history.state, so the browser or Android back button goes one screen back. */
import { createCatalogue, COURSES } from './catalogue.js';
import { i18n, CUISINES, FLAVOURS } from './i18n.js';
import { loadCatalogueData } from './data.js';
import { createCook } from './cook.js';
import { duration } from './timers.js';
import { BANS, FILTERS } from './rules.js';
import { cuisineArt, dishArt } from './art.js';
import { communityOn } from './profile.js';
import { createCommunity } from './community.js';

const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = (s, vars) => s.replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? '');
const cap = s => s[0].toUpperCase() + s.slice(1);
const store = {
  get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode / full */ } }
};

/* localStorage keys (stable across app updates; bump the suffix only with a migration):
   afiyet_prefs     {lang, theme}
   afiyet_saved     saved menus; v:2 entries hold recipe ids + ctx, older entries are AI text (shown read-only)
   afiyet_week_v2   weekly plan {ctx, days:[{menu:{starter,main,dessert}, locked}]} */
const prefs = store.get('afiyet_prefs', {});
const state = {
  lang: prefs.lang || (navigator.language?.startsWith('tr') ? 'tr' : 'en'),
  theme: prefs.theme || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'),
  cuisine: null, filters: new Set(), medical: null, goiter: null, flavours: new Set(),
  meal: 'dinner', serves: 1,
  view: null,              // {type:'menu', menu, ctx, saved, back} | {type:'recipe', course, menu, ctx, back} | {type:'week'|'shopping'|'saved'} | {type:'legacy', entry} | {type:'nomenu', ctx}
  menuView: null,          // the current menu: what the Menu tab shows and the Shopping tab lists
  day: 0,                  // the open day of the week, -1 when all are closed
  ticks: new Set(),        // ingredients ticked off, on recipes ("r...") and on the shopping list ("s...")
  recent: []               // recipe ids of the last few menus, avoided by pickMenu
};
let cat = null;
let saved = store.get('afiyet_saved', []);
let week = store.get('afiyet_week_v2', null);

const t = () => i18n[state.lang];
const locale = () => (state.lang === 'tr' ? 'tr-TR' : 'en-GB');
const lower = s => s.toLocaleLowerCase(locale());
const medicalKey = () => (state.medical === 'goiter' ? (state.goiter && 'goiter-' + state.goiter) : state.medical);
const ctxFor = (cuisine = state.cuisine) => ({
  cuisine, meal: state.meal, filters: [...state.filters].sort(),
  medical: medicalKey(), serves: state.serves, flavours: [...state.flavours]
});
const sameCtx = (a, b) => !!a && !!b && a.cuisine === b.cuisine && a.meal === b.meal && a.medical === b.medical && a.filters.join() === b.filters.join();
const courseLabel = (c, meal) => (meal === 'breakfast' ? t()[{ starter: 'bfStarter', main: 'bfMain', dessert: 'bfDessert' }[c]] : t()[c]);
const mealName = meal => t()['meal' + cap(meal)];
const people = n => (n === 1 ? t().person : fmt(t().people, { n }));
const dishName = r => r.name[state.lang];
const nativeName = r => (r.nativeName && r.nativeName.toLowerCase() !== dishName(r).toLowerCase() ? r.nativeName : '');
const menuTitle = ctx => fmt(t().menuTitle, { meal: mealName(ctx.meal), n: ctx.serves });
const named = (key, ctx) => fmt(t()[key], { cuisine: t()['cuisine' + ctx.cuisine], meal: lower(mealName(ctx.meal)), n: ctx.serves });   // "Turkish dinner"
const dietNames = ctx => [ctx.medical && t()['medLabel_' + ctx.medical], ...ctx.filters.map(f => t()['filter' + f] || f)].filter(Boolean).join(', ') || t().noDiet;
const recipesOf = (menu, ctx = {}) => COURSES.map(c => cat?.recipeFor(menu[c], ctx));

/* Does this recipe, as this diet cooks it, still pass every rule? */
const safeFor = (id, ctx) => { const r = cat.recipeFor(id, ctx); return !!r && cat.violations(r, cat.rulesFor(ctx)).length === 0; };
const menuOk = (menu, ctx) => COURSES.every(c => safeFor(menu[c], ctx));
/* A menu's own choices plus the No pork / No alcohol bans that are on now. Everything shown goes through this. */
const banned = ctx => { const on = BANS.filter(b => state.filters.has(b) && !ctx.filters.includes(b)); return on.length ? { ...ctx, filters: [...ctx.filters, ...on].sort() } : ctx; };
const changedText = ok => t()[ok ? 'menuBanned' : 'recipeChanged'];

const icon = d => `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="${d}"/></svg>`;
const ICON = { me: icon('M12 12a4 4 0 1 0-.01 0M4.5 20.5c.8-4 3.7-6 7.5-6s6.7 2 7.5 6'), back: icon('M15 5l-7 7 7 7'), next: icon('M9 5l7 7-7 7'),
  settings: icon('M4 7h9M19 7h1M4 17h1M11 17h9M16 4a3 3 0 1 0 0 6a3 3 0 1 0 0-6zM8 14a3 3 0 1 0 0 6a3 3 0 1 0 0-6z') };

/* Replacing innerHTML drops keyboard focus, so put it back on the same control. */
function setHTML(el, html) {
  const a = document.activeElement, key = el.contains(a) && a.dataset.action ? { ...a.dataset } : null;
  el.innerHTML = html;
  if (key) [...el.querySelectorAll('[data-action]')].find(b => b.dataset.action === key.action && b.dataset.value === key.value && !b.disabled)?.focus({ preventScroll: true });
}
const chip = (action, value, label, on, more = '') => `<button type="button" class="chip${on ? ' active' : ''}${more}" data-action="${action}" data-value="${esc(value)}" aria-pressed="${on}">${esc(label)}</button>`;
const servesHTML = n => [1, 2, 4, 6].map(x => `<button type="button" class="chip serving-btn${x === n ? ' active' : ''}" data-action="serves" data-value="${x}" aria-pressed="${x === n}" aria-label="${esc(people(x))}">${x}</button>`).join('');

/* ---------- settings ---------- */
function savePrefs() { store.set('afiyet_prefs', { lang: state.lang, theme: state.theme }); }

function applyTheme() {
  const dark = state.theme === 'dark';
  document.body.classList.toggle('dark', dark);
  document.documentElement.style.colorScheme = state.theme;
  document.querySelector('meta[name=theme-color]').content = dark ? '#4A1D13' : '#F5A893';
  // Android app: the strips behind the clock and the gesture bar follow the theme (see AppBars.java)
  const native = window.Capacitor?.isNativePlatform?.() && window.Capacitor.nativePromise;
  native?.('AppBars', 'set', { dark }).then(() => native('SystemBars', 'setStyle', { style: dark ? 'DARK' : 'LIGHT' })).catch(() => {});
}

const settingsHTML = () => `<div class="group"><h3 class="group-title">${esc(t().ariaLanguage)}</h3>
    <div class="pick-row pick-2" id="langToggle">${chip('lang', 'en', 'English', state.lang === 'en')}${chip('lang', 'tr', 'Türkçe', state.lang === 'tr')}</div></div>
  <div class="group"><h3 class="group-title">${esc(t().ariaTheme)}</h3>
    <div class="pick-row pick-2" id="themeToggle">${chip('theme', 'light', t().light, state.theme === 'light')}${chip('theme', 'dark', t().dark, state.theme === 'dark')}</div></div>`;
const renderSettings = () => communityOn() || setHTML($('settingsBody'), settingsHTML() + `<p class="fine">${esc(t().disclaimer)}</p>`);

function applyLang() {
  document.documentElement.lang = state.lang;
  document.querySelectorAll('[data-i18n]').forEach(el => { el.textContent = t()[el.dataset.i18n] ?? ''; });
  document.querySelectorAll('[data-i18n-label]').forEach(el => el.setAttribute('aria-label', t()[el.dataset.i18nLabel]));
  renderSettings();
  renderHome();
  renderFlavours();
  renderDiet();
  renderView();
}

/* ---------- home: cuisine, meal, people, wishes ---------- */
/* Only cuisines that can build a full menu for the current diet are shown. */
function renderHome() {
  const T = t();
  const usable = cat ? CUISINES.map(([c]) => c).filter(c => !cat.missingCourses(ctxFor(c)).length) : [];
  if (cat && state.cuisine && !usable.includes(state.cuisine)) state.cuisine = null;
  setHTML($('cuisineGrid'), usable.map(c => {
    const on = state.cuisine === c;
    return `<button type="button" class="cuisine-card${on ? ' selected' : ''}" data-action="cuisine" data-value="${c}" aria-pressed="${on}">
      ${cuisineArt(c)}<span class="cuisine-name">${esc(T['cuisine' + c])}</span><span class="cuisine-chosen" aria-hidden="true">${on ? esc(T.chosen) : ''}</span></button>`;
  }).join('') || (cat ? `<p class="cuisine-empty">${esc(T.noCuisineFit)}</p>` : ''));
  setHTML($('homeServes'), servesHTML(state.serves));
  $('generateBtn').textContent = named(state.cuisine ? 'makeMenu' : 'makeMenuAny', ctxFor());
  $('backToMenu').hidden = !narrow.matches || state.menuView?.type !== 'menu';
  // a "missing option" message goes away as soon as it no longer applies
  const need = document.querySelector('.toast[data-need]');
  if (need && missingStep()?.key !== need.dataset.need) need.remove();
}

/* Comfort/flavour chips: only tags that some recipe actually has, in FLAVOURS order. */
function renderFlavours() {
  if (!cat) return;
  const used = new Set(cat.recipes.flatMap(r => r.tags || []));
  setHTML($('flavourGrid'), Object.keys(FLAVOURS).filter(k => used.has(k)).map(k => chip('flavour', k, FLAVOURS[k][state.lang], state.flavours.has(k), ' check')).join(''));
  $('flavourBadge').textContent = state.flavours.size || '';
}

function missingStep() {
  if (state.medical === 'goiter' && !state.goiter) return { key: 'needGoiter', el: 'goiterChips' };
  if (!state.cuisine) return { key: 'needCuisine', el: 'cuisineSection' };
  return null;
}

/* Says what is missing, goes there and highlights it. */
function checkReady() {
  if (!cat) { showToast(t().loadFail); return false; }
  const m = missingStep();
  if (!m) { document.querySelector('.toast')?.remove(); return true; }
  if (m.key === 'needGoiter') openSheet('dietSheet');
  else if (narrow.matches && state.view) showView(null);
  showToast(t()[m.key], { need: m.key });
  const el = $(m.el);
  el.scrollIntoView({ behavior: 'smooth', block: 'center' });
  el.classList.remove('attention'); void el.offsetWidth; el.classList.add('attention');
  setTimeout(() => el.classList.remove('attention'), 1600);
  return false;
}

/* ---------- diets: the sheet behind the "checked for" bar ---------- */
const MEDICAL = [['chemo', 'Chemo', 9], ['hypoglycemia', 'Hypo', 5], ['diabetes', 'Diab', 4], ['heart', 'Heart', 4], ['gout', 'Gout', 3], ['tuberculosis', 'Tb', 4], ['goiter', 'Goiter', 0]];

function renderDiet() {
  const T = t();
  const card = (value, title, desc, more = '') => {
    const on = (state.medical || 'none') === value;
    return `<div class="choice${on ? ' active' : ''}"><button type="button" class="med-card" data-action="medical" data-value="${value}" aria-pressed="${on}">
      <span class="med-text"><span class="med-title">${esc(title)}</span><span class="med-desc">${esc(desc)}</span></span><span class="med-mark">${on ? esc(T.chosen) : ''}</span></button>${on ? more : ''}</div>`;
  };
  const list = rules => `<ul class="med-rules">${rules.filter(Boolean).map(x => `<li>${esc(x)}</li>`).join('')}</ul>`;
  const rules = (key, n) => list(Array.from({ length: n }, (_, i) => T[key.toLowerCase() + 'R' + (i + 1)]));
  const goiter = () => `<p class="goiter-pick">${esc(T.goiterPick)}</p><div class="pick-row pick-2" id="goiterChips">${chip('goiter', 'iodine', T.goiterIodine, state.goiter === 'iodine')}${chip('goiter', 'hashimoto', T.goiterHashi, state.goiter === 'hashimoto')}</div>
    ${state.goiter ? list(T[state.goiter === 'hashimoto' ? 'goiterHashiRules' : 'goiterIodineRules'].split(' · ')) : ''}`;
  setHTML($('dietBody'), `<p class="view-sub">${esc(T.dietIntro)}</p>
    <div class="group"><h3 class="group-title">${esc(T.labelDietary)}</h3><div class="chip-grid">${Object.keys(FILTERS).map(f => chip('filter', f, T['filter' + f], state.filters.has(f), ' check')).join('')}</div></div>
    <div class="group"><h3 class="group-title">${esc(T.labelMedical)}</h3><div class="choices">
      ${card('none', T.noMedical, T.noMedicalDesc)}${MEDICAL.map(([v, k, n]) => card(v, T[`med${k}Title`], T[`med${k}Desc`], n ? rules(k, n) : goiter())).join('')}</div></div>`);
  const need = missingStep()?.key === 'needGoiter', rulesNow = cat?.rulesFor(ctxFor());
  $('dietDone').textContent = need || !cat ? T.done : fmt(T.doneFit, { n: cat.recipes.filter(r => !cat.violations(cat.adapt(r, rulesNow), rulesNow).length).length });
  renderDietBar();
}

/* The diet that what is on screen was checked for. On home that is the diet for the next menu. */
function viewCtx() {
  const v = state.view;
  const ctx = v?.ctx || (v?.type === 'week' ? week?.ctx : v?.type === 'shopping' ? state.menuView?.ctx : null);
  return ctx && banned(ctx);
}
function renderDietBar() {
  const ctx = viewCtx();
  $('dietName').textContent = !ctx && state.medical === 'goiter' && !state.goiter ? t().thyroidOpen : dietNames(ctx || ctxFor());
}

const choices = () => ({ medical: state.medical, goiter: state.goiter, filters: [...state.filters].sort() });
let before = null;                                            // the choices when the diet sheet was opened

function dietChanged() {
  renderDiet(); renderHome();
  if (state.view) renderView();                               // No pork and No alcohol also apply to what is on screen now
}

/* The current menu follows a changed diet, with Undo. A saved menu or a day of the week stays what it was. */
function followDiet() {
  const old = before, v = state.menuView;
  before = null;
  if (!old || !cat || JSON.stringify(old) === JSON.stringify(choices())) return;
  if (missingStep()?.key === 'needGoiter') return showToast(t().needGoiter);
  if (v?.type !== 'menu' || v.back || v.kept) return;
  const ctx = { ...v.ctx, medical: medicalKey(), filters: [...state.filters].sort() }, menu = cat.pickMenu(ctx), undo = snapshot();
  const next = menu ? { type: 'menu', menu, ctx, saved: false } : { type: 'nomenu', ctx };
  if (state.view?.type === 'menu' || (state.view?.type === 'recipe' && state.view.back === 'menu')) showView(next);
  else { state.menuView = next; renderHome(); renderView(); }
  if (menu) showToast(t().menuFollows, { undo: () => { Object.assign(state, { medical: old.medical, goiter: old.goiter, filters: new Set(old.filters) }); renderDiet(); undo(); } });
}

/* ---------- sheets (diets, settings) ---------- */
function openSheet(id) {
  if ($(id).open) return;
  if (id === 'dietSheet') { before = choices(); renderDiet(); } else renderSettings();
  queue(() => history.pushState({ ...history.state, sheet: id }, ''));
  $(id).showModal();
  $(id).querySelector('.sheet-body').scrollTop = 0;
}
/* Every way out ends here: the buttons, Escape, a tap outside, and the back button of the phone. */
document.querySelectorAll('.sheet').forEach(d => {
  d.addEventListener('close', () => {
    queue(() => history.state?.sheet && goBack());
    if (d.id === 'dietSheet') followDiet();
  });
  d.addEventListener('click', e => { if (e.target === d) d.close(); });
});

/* ---------- screens and history ---------- */
const narrow = matchMedia('(max-width:899.98px)');
const kind = v => v?.type || 'home';
const LEVEL = { home: 0, menu: 1, nomenu: 1, week: 1, shopping: 1, saved: 1, legacy: 2, recipe: 2, me: 3, reviews: 4, rate: 5, join: 6 };
const scrolls = {};
const scroller = () => (narrow.matches ? document.scrollingElement : $('panelRight'));

/* The screen changes at once; the history entry follows. Changes to history wait for each other, because going back is not instant. */
let queued = Promise.resolve(), popped = null;
const queue = op => { queued = queued.then(op).catch(() => {}); };
const goBack = () => new Promise(ok => { popped = ok; history.back(); setTimeout(() => { if (popped === ok) { popped = null; ok(); } }, 500); });
const keepView = () => queue(() => history.replaceState({ ...history.state, view: state.view }, ''));

function show(v, top = 0) {
  if (kind(v) !== kind(state.view)) document.querySelector('.toast')?.remove();
  scrolls[kind(state.view)] = scroller().scrollTop;
  state.view = v;
  if (v?.type === 'menu' || v?.type === 'nomenu') state.menuView = v;
  renderView();
  renderHome();
  scroller().scrollTop = top;
  if (document.activeElement === document.body) $('result').querySelector('h1')?.focus({ preventScroll: true });
}

function showView(v) {
  show(v);
  queue(async () => {
    const now = history.state || {}, level = LEVEL[kind(v)];
    if (level > (now.level || 0)) return history.pushState({ ...now, view: v, level, from: kind(now.view) }, '');
    if (now.from === kind(v)) await goBack();
    history.replaceState({ ...history.state, view: v, level }, '');
  });
}

addEventListener('popstate', e => {
  if (popped) { const ok = popped; popped = null; return ok(); }
  const s = e.state || {};
  let v = s.view || null;
  if (v?.type === 'menu' && state.menuView) v = state.menuView;                             // it may have changed since this entry was made
  if (v?.type === 'recipe' && v.back === 'menu' && !state.menuView) state.menuView = { type: 'menu', menu: v.menu, ctx: v.ctx };
  if (!s.sheet) document.querySelectorAll('.sheet[open]').forEach(d => d.close());
  if (JSON.stringify(v) !== JSON.stringify(state.view)) show(v, scrolls[kind(v)] || 0);
});

/* Where the back button of the app leads from here: [label, screen] */
function parentOf(v) {
  const T = t();
  if (v?.type === 'me') return [T.back, v.ret];
  if (v?.type === 'reviews') return [v.ret?.type === 'recipe' ? T.recipeBack : T.back, v.ret];
  if (v?.type === 'rate' || v?.type === 'join') return [T.notNow, v.type === 'join' ? v.ret?.ret : v.ret];
  if (v?.type === 'recipe') return v.back === 'week' ? [T.weekTitle, { type: 'week' }] : [T.yourMenuBack, state.menuView];
  if (v?.type === 'legacy' || v?.back === 'saved') return [T.savedTitle, { type: 'saved' }];
  if (v?.back === 'week') return [T.weekTitle, { type: 'week' }];
  if (v?.type === 'menu' || v?.type === 'nomenu') return [T.changeChoices, null];
  return null;
}
const tabOf = v => (v?.type === 'me' || v?.type === 'join' ? '' : v?.type === 'reviews' || v?.type === 'rate' ? tabOf(v.ret) : v?.type === 'week' || v?.type === 'shopping' ? v.type : v?.type === 'saved' || v?.type === 'legacy' ? 'saved' : v?.type === 'recipe' && v.back === 'week' ? 'week' : 'menu');

function renderChrome() {
  const v = state.view, up = parentOf(v), one = narrow.matches;
  document.body.dataset.screen = kind(v);
  $('home').hidden = one && !!v;
  $('panelRight').hidden = one && !v;
  document.querySelectorAll('.tabbar-item').forEach(b => { if (b.dataset.value === tabOf(v)) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
  $('backBtn').hidden = !(one && up);
  $('logo').hidden = !!(one && up);
  if (up) $('backBtn').innerHTML = ICON.back + `<span>${esc(up[0])}</span>`;
  const meIs = communityOn() ? 'me' : 'settings';
  $('meBtn').innerHTML = ICON[meIs] + `<span>${esc(t()[meIs])}</span>`;
  $('meBtn').dataset.action = meIs;
  $('meBtn').setAttribute('aria-label', t()[meIs]);
  $('dietBar').hidden = one && ['saved', 'legacy', 'me', 'join', 'rate', 'reviews'].includes(kind(v));
  renderDietBar();
}

function openTab(tab) {
  if (!cat) return showToast(t().loadFail);
  if (tab !== 'menu') return showView({ type: tab });
  const v = state.menuView;
  // a saved menu or a day of the week, reached through this tab, leads back to the choices like any other menu
  if (v?.back) showView({ ...v, back: undefined, kept: true });
  else if (state.view !== v || !v) showView(v);
}

/* Remembers the screen, menu, ticks, plan and saved list; calling the result puts them back. */
function snapshot() {
  const { view, menuView } = state, ticks = new Set(state.ticks), plan = JSON.stringify(week), list = saved;
  return () => {
    state.menuView = menuView; state.ticks = ticks; week = JSON.parse(plan); saved = list;
    if (week) saveWeek();
    store.set('afiyet_saved', saved);
    showView(view);
  };
}

/* ---------- menus ---------- */
function newMenu(ctx) {
  const menu = cat.pickMenu(ctx, state.recent);
  if (!menu) return showView({ type: 'nomenu', ctx });
  state.recent = [...state.recent, ...COURSES.map(c => menu[c])].slice(-9);
  state.ticks.clear();
  showView({ type: 'menu', menu, ctx, saved: false });
  community.count(ctx);
  return true;
}

const generateMenu = () => checkReady() && newMenu(ctxFor());

/* Make another menu: same cuisine, meal and people as the one on screen. The diet is this menu's plus everything chosen now. */
function anotherMenu() {
  if (missingStep()?.key === 'needGoiter') return checkReady();
  const { ctx } = state.view, undo = snapshot();
  if (newMenu({ ...ctx, medical: medicalKey() || ctx.medical, filters: [...new Set([...ctx.filters, ...state.filters])].sort() })) showToast(t().newMenu, { undo });
}

function swapDish(course) {
  const v = state.view, ctx = banned(v.ctx), undo = snapshot();
  const id = [[...state.recent, ...Object.values(v.menu)], [v.menu[course]]].map(avoid => cat.pickMenu(ctx, avoid)?.[course]).find(x => x && x !== v.menu[course]);
  if (!id) return showToast(t().noOther);
  state.recent = [...state.recent, id].slice(-9);
  show({ ...v, ctx, menu: { ...v.menu, [course]: id }, saved: false }, scroller().scrollTop);
  keepView();
  showToast(fmt(t().swapped, { dish: dishName(cat.byId.get(id)) }), { undo });
}

function surprise() {
  if (!cat) return showToast(t().loadFail);
  if (missingStep()?.key === 'needGoiter') return checkReady();
  const ok = CUISINES.map(([c]) => c).filter(c => cat.missingCourses(ctxFor(c)).length === 0);
  if (!ok.length) return checkReady();
  state.cuisine = ok[Math.floor(Math.random() * ok.length)];
  newMenu(ctxFor());
}

const community = createCommunity({ t, esc, fmt, chip, next: ICON.next, toast: showToast, show: showView, redraw: () => renderView(), view: () => state.view,
  title: (text, sub) => titleHTML(text, sub), bar: html => barHTML(html), settings: settingsHTML, known: id => !!cat?.byId.get(id), dish: id => (cat?.byId.get(id) ? dishName(cat.byId.get(id)) : '') });
const RENDER = { menu: menuHTML, recipe: recipeHTML, week: weekHTML, shopping: shoppingHTML, saved: savedHTML, legacy: v => legacyHTML(v.entry), nomenu: v => noMenuHTML(v.ctx), ...community.views };
function renderView() {
  const v = state.view, el = $('result'), up = parentOf(v);
  renderChrome();
  el.classList.toggle('visible', !!v);
  if (!v || !cat) { el.innerHTML = ''; return; }
  // on wide screens the way back sits above the title; Change choices is not needed there
  setHTML(el, (up && (up[1] || LEVEL[v.type] > 2) ? `<button type="button" class="back-btn view-back" data-action="back">${ICON.back}<span>${esc(up[0])}</span></button>` : '') + RENDER[v.type](v));
}

const titleHTML = (title, sub = '') => `<div class="view-head"><h1 class="view-title" tabindex="-1">${esc(title)}</h1>${sub ? `<p class="view-sub">${esc(sub)}</p>` : ''}</div>`;
const messageHTML = (text, action = '', label = '') => `<div class="message-card"><p>${esc(text)}</p></div>${action ? `<button type="button" class="btn btn-main" ${action}>${esc(label)}</button>` : ''}`;
const TO_HOME = 'data-action="tab" data-value="home"', TO_MENU = 'data-action="tab" data-value="menu"';
const barHTML = inner => `<div class="actionbar">${inner}</div>`;

/* Something chosen now that this menu was not checked for (it is a saved menu, or a day of an older plan). */
function notCheckedHTML(ctx) {
  const now = ctxFor(), extra = { medical: now.medical !== ctx.medical && now.medical, filters: now.filters.filter(f => !ctx.filters.includes(f)) };
  return extra.medical || extra.filters.length ? `<p class="draft-note">${esc(fmt(t().madeFor, { diet: dietNames(extra) }))}</p>` : '';
}
const draftHTML = (ctx, rs) => (ctx.medical && rs.some(r => r.status !== 'reviewed') ? `<p class="draft-note">${esc(t().draftNote)}</p>` : '');

function menuHTML(v) {
  const T = t(), { menu } = v, ctx = banned(v.ctx), rs = recipesOf(menu, ctx);
  const again = `<button type="button" class="btn btn-main" data-action="again">${esc(T.another)}</button>`;
  // a recipe drop can remove a dish or change its ingredients after a menu was saved
  if (!menuOk(menu, ctx)) return messageHTML(changedText(menuOk(menu, v.ctx))) + barHTML(again);
  return `${titleHTML(cap(named('yourMenu', ctx)), fmt(T.menuSub, { people: people(ctx.serves) }))}
    ${notCheckedHTML(ctx)}${draftHTML(ctx, rs)}
    <div class="dishes">${COURSES.map((c, i) => `<article class="course-block">
      <button type="button" class="dish" data-action="recipe" data-value="${c}">${dishArt(rs[i], cat.ingredients)}
        <span class="dish-text"><span class="course-label">${esc(courseLabel(c, ctx.meal))}</span><span class="course-name">${esc(dishName(rs[i]))}</span>
        <span class="dish-time">${esc(duration(rs[i].prep + rs[i].cook, T.hour, T.min))}</span></span>${ICON.next}</button>
      <button type="button" class="dish-swap" data-action="swap" data-value="${c}">${esc(T.swapDish)}</button></article>`).join('')}</div>
    <div class="cta-area"><button type="button" class="btn" data-action="share">${esc(T.shareBtn)}</button><button type="button" class="btn" data-action="image">${esc(T.shareImgBtn)}</button></div>
    ${barHTML(`<button type="button" class="btn btn-big" data-action="save"${v.saved ? ' disabled' : ''}>${esc(v.saved ? T.savedLabel : T.saveBtn)}</button>${again}`)}`;
}

const tickHTML = (key, text) => `<li><label class="tick"><input type="checkbox" data-tick="${esc(key)}"${state.ticks.has(key) ? ' checked' : ''}><span>${esc(text)}</span></label></li>`;

function recipeHTML(v) {
  const T = t(), L = state.lang, ctx = banned(v.ctx), id = v.menu[v.course], r = cat.recipeFor(id, ctx);
  if (!safeFor(id, ctx)) return messageHTML(changedText(safeFor(id, v.ctx)));
  const fact = (big, small, more = '') => `<div class="fact${more}"><strong>${esc(big)}</strong> <span>${esc(small)}</span></div>`;
  const time = n => duration(n, T.hour, T.min);
  return `<div class="recipe-head">${dishArt(r, cat.ingredients)}<div><h1 class="view-title" tabindex="-1">${esc(dishName(r))}</h1>${nativeName(r) ? `<p class="view-sub">${esc(nativeName(r))}</p>` : ''}</div></div>
    ${notCheckedHTML(ctx)}${draftHTML(ctx, [r])}${communityOn() ? community.row(id) : ''}
    <p class="recipe-desc">${esc(r.desc[L])}</p>
    <div class="facts">${fact(time(r.prep), T.toPrepare)}${fact(time(r.cook), T.toCook)}${r.wait ? fact(time(r.wait), T.toWait, ' recipe-wait') : ''}${fact(r.steps[L].length, T.steps)}</div>
    <div class="group"><h2 class="group-title big">${esc(fmt(T.getReady, { people: people(ctx.serves) }))}</h2>
      <div class="pick-row pick-4">${servesHTML(ctx.serves)}</div>
      <ul class="tick-list recipe-ingredients">${r.ingredients.map((l, i) => tickHTML(`r${id}|${i}`, cat.line(l, r, ctx.serves, L))).join('')}</ul></div>
    <div class="group"><h2 class="group-title big">${esc(T.method)}</h2>
      <ol class="recipe-steps">${r.steps[L].map(s => `<li>${esc(s)}</li>`).join('')}</ol></div>
    ${r.notes?.[L] ? `<p class="recipe-notes">${esc(r.notes[L])}</p>` : ''}
    ${barHTML(`<button type="button" class="btn btn-main cook-start" data-action="cook" data-value="${v.course}">${esc(T.cookStart)}</button>`)}`;
}

function noMenuHTML(ctx) {
  const T = t();
  const missing = cat.missingCourses(ctx).map(c => courseLabel(c, ctx.meal)).join(', ');
  const alts = CUISINES.map(([c]) => c)
    .filter(c => c !== ctx.cuisine && cat.missingCourses({ ...ctx, cuisine: c }).length === 0)
    .map(c => T['cuisine' + c]);
  return `<div class="message-card"><p>${esc(fmt(T.noMenu, { missing }))}</p>${alts.length ? `<p>${esc(fmt(T.tryCuisines, { list: alts.join(', ') }))}</p>` : ''}</div>
    <button type="button" class="btn btn-main" ${TO_HOME}>${esc(T.changeChoices)}</button>`;
}

/* Menus saved by the old AI version: shown read-only, text escaped. */
function legacyHTML(e) {
  const m = e.menu || {};
  const row = (label, c) => (c ? `<div class="course-block old"><p class="course-label">${esc(label)}</p><h2 class="course-name">${esc(c.name)}</h2><p>${esc(c.description)}</p></div>` : '');
  return `${titleHTML(m.menuTitle || 'Menu', t().oldSave)}<div class="dishes">${row(t().starter, m.starter)}${row(t().main, m.main)}${row(t().dessert, m.dessert)}</div>`;
}

/* ---------- shopping list ---------- */
const AISLES = [['red-meat', 'pork', 'poultry', 'turkey', 'processed-meat', 'organ', 'game', 'lamb', 'fish-white', 'fish-oily', 'purine-fish', 'shellfish', 'animal-product'],
  ['egg', 'dairy', 'yogurt', 'fullfat-dairy', 'lactose-free'], ['vegetable', 'root-veg', 'cruciferous', 'herb', 'fruit', 'high-sugar-fruit']];
function aisleOf(id) {
  const tags = cat.ingredients[id]?.tags || [], has = list => list.some(x => tags.includes(x));
  return has(AISLES[0]) ? 1 : has(AISLES[1]) || /yogurt/.test(id) ? 2 : has(AISLES[2]) ? 0 : 3;
}

/* The list text comes from cat.shoppingList: one line per ingredient and unit, in recipe order, without staples. */
function shoppingLines(rs, ctx) {
  const ids = [...new Set(rs.flatMap(r => r.ingredients.filter(([id]) => !cat.ingredients[id]?.tags.includes('staple')).map(([id, , unit]) => id + '|' + unit)))];
  const list = lang => cat.shoppingList(rs.map(r => r.id), ctx.serves, lang, ctx), keys = list('en');
  return list(state.lang).map((text, i) => ({ text, key: 's' + keys[i], aisle: ids.length === keys.length ? aisleOf(ids[i].split('|')[0]) : 3 }));   // the amount is in the key: more to buy means not bought yet
}

function shoppingHTML() {
  const T = t(), v = state.menuView, ctx = v?.type === 'menu' && banned(v.ctx);
  if (!ctx) return titleHTML(T.shopTitle) + messageHTML(T.tabShoppingEmpty, TO_HOME, T.tabToMenu);
  if (!menuOk(v.menu, ctx)) return titleHTML(T.shopTitle) + messageHTML(changedText(menuOk(v.menu, v.ctx)), TO_MENU, T.yourMenuBack);
  const lines = shoppingLines(recipesOf(v.menu, ctx), ctx);
  const sub = fmt(T.shopSub, { menu: named('mealOf', ctx), people: people(ctx.serves), got: lines.filter(x => state.ticks.has(x.key)).length, all: lines.length });
  return `${titleHTML(T.shopTitle, sub)}<div class="aisles">${T.aisles.map((name, a) => {
    const mine = lines.filter(x => x.aisle === a);
    return mine.length ? `<div class="group"><h2 class="group-title big">${esc(name)}</h2><ul class="tick-list shopping-list">${mine.map(x => tickHTML(x.key, x.text)).join('')}</ul></div>` : '';
  }).join('')}</div>`;
}

/* ---------- saved menus ---------- */
function saveMenu() {
  const v = state.view, undo = snapshot();
  if (v?.type !== 'menu' || v.saved) return;
  saved = [{ v: 2, id: Date.now(), ctx: { ...v.ctx }, menu: v.menu }, ...saved].slice(0, 20);
  store.set('afiyet_saved', saved);
  state.view = state.menuView = { ...v, saved: true };
  renderView();
  keepView();
  showToast(t().menuSaved, { undo });
}

function savedHTML() {
  const T = t();
  if (!saved.length) return titleHTML(T.savedTitle) + messageHTML(T.savedEmpty, TO_MENU, state.menuView ? T.yourMenuBack : T.tabToMenu);
  return `${titleHTML(T.savedTitle)}<div class="saved-menu-list">${saved.map(e => {
    const legacy = e.v !== 2;
    const title = legacy ? e.menu?.menuTitle || 'Menu' : named('mealOf', e.ctx);
    const names = legacy ? T.oldSave : recipesOf(e.menu).filter(Boolean).map(dishName).join(', ');
    const facts = [legacy ? T['cuisine' + e.cuisine] : people(e.ctx.serves), !legacy && (e.ctx.medical || e.ctx.filters.length) && dietNames(e.ctx),
      new Date(e.id).toLocaleDateString(locale(), { day: 'numeric', month: 'short', year: 'numeric' })].filter(Boolean).join(', ');
    return `<article class="saved-menu-item"><h2 class="saved-menu-title">${esc(title)}</h2><p>${esc(names)}</p><p class="saved-menu-date">${esc(facts)}</p>
      <div class="saved-menu-btns"><button type="button" class="btn btn-main saved-menu-open" data-action="savedOpen" data-value="${e.id}">${esc(T.open)}</button>
      <button type="button" class="btn saved-menu-del" data-action="savedDelete" data-value="${e.id}">${esc(T.remove)}</button></div></article>`;
  }).join('')}</div>`;
}

function openSaved(id) {
  const e = saved.find(x => x.id === id);
  if (e) showView(e.v === 2 ? { type: 'menu', menu: e.menu, ctx: { ...e.ctx }, saved: true, back: 'saved' } : { type: 'legacy', entry: e });
}

function deleteSaved(id) {
  const undo = snapshot();
  saved = saved.filter(e => e.id !== id);
  store.set('afiyet_saved', saved);
  renderView();
  showToast(t().removed, { undo });
}

/* ---------- sharing ---------- */
function menuText(v) {
  const rs = recipesOf(v.menu, banned(v.ctx));
  return `${menuTitle(v.ctx)}\n\n` +
    COURSES.map((c, i) => `${courseLabel(c, v.ctx.meal)}: ${dishName(rs[i])}\n${rs[i].desc[state.lang]}`).join('\n\n') + '\n\nAfiyet';
}

function shareMenu() {
  const v = state.view;
  if (v?.type !== 'menu') return;
  const text = menuText(v);
  if (navigator.share) navigator.share({ title: menuTitle(v.ctx), text }).catch(() => {});
  else navigator.clipboard?.writeText(text).then(() => showToast(t().copiedMsg)).catch(() => {});
}

function wrapText(ctx, text, x, y, maxW, lh) {
  let line = '';
  for (const w of String(text || '').split(' ')) {
    const test = line ? line + ' ' + w : w;
    if (ctx.measureText(test).width > maxW && line) { ctx.fillText(line, x, y); line = w; y += lh; } else line = test;
  }
  if (line) ctx.fillText(line, x, y);
  return y + lh;
}

async function shareImage() {
  const v = state.view;
  if (v?.type !== 'menu') return;
  const T = t(), rs = recipesOf(v.menu, banned(v.ctx)), W = 800, pad = 48;
  await Promise.all(['700 20px Urbanist', 'italic 700 40px Urbanist'].map(f => document.fonts.load(f))).catch(() => {});
  const draw = (ctx, measureOnly) => {
    if (!measureOnly) { ctx.fillStyle = '#FFF8F3'; ctx.fillRect(0, 0, W, ctx.canvas.height); ctx.fillStyle = '#F5A893'; ctx.fillRect(0, 0, W, 194); }
    ctx.fillStyle = '#3B130C'; ctx.font = '700 22px Urbanist, sans-serif';
    ctx.fillText(`${T['cuisine' + v.ctx.cuisine]} ${T.cuisineWord}${v.ctx.medical ? ', ' + T['medLabel_' + v.ctx.medical] : ''}`, pad, 70);
    ctx.font = 'italic 700 42px Urbanist, sans-serif';
    let y = Math.max(wrapText(ctx, menuTitle(v.ctx), pad, 125, W - pad * 2, 48), 250);
    rs.forEach((r, i) => {
      ctx.fillStyle = '#9C2E1C'; ctx.font = '700 19px Urbanist, sans-serif';
      ctx.fillText(courseLabel(COURSES[i], v.ctx.meal), pad, y); y += 32;
      ctx.fillStyle = '#2E120C'; ctx.font = 'italic 700 29px Urbanist, sans-serif';
      y = wrapText(ctx, dishName(r) + (nativeName(r) ? ` (${nativeName(r)})` : ''), pad, y, W - pad * 2, 35) + 2;
      ctx.fillStyle = '#6E3A2C'; ctx.font = '500 20px Urbanist, sans-serif';
      y = wrapText(ctx, r.desc[state.lang], pad, y, W - pad * 2, 28) + 14;
      if (i < 2) { ctx.strokeStyle = '#F0D8CD'; ctx.beginPath(); ctx.moveTo(pad, y - 10); ctx.lineTo(W - pad, y - 10); ctx.stroke(); y += 16; }
    });
    y += 8;
    if (!measureOnly) {
      ctx.fillStyle = '#FBDDD2'; ctx.fillRect(0, y, W, 70);
      ctx.fillStyle = '#7C2114'; ctx.font = 'italic 700 27px Urbanist, sans-serif'; ctx.fillText('Afiyet', pad, y + 45);
    }
    return y + 70;
  };
  // measure first, then draw once at the exact height (no oversized canvas + copy)
  const canvas = document.createElement('canvas');
  canvas.width = W; canvas.height = 10;
  canvas.height = draw(canvas.getContext('2d'), true);
  draw(canvas.getContext('2d'), false);
  canvas.toBlob(async blob => {
    if (!blob) return;
    const file = new File([blob], 'afiyet-menu.png', { type: 'image/png' });
    if (navigator.canShare?.({ files: [file] })) {
      try { await navigator.share({ files: [file], title: menuTitle(v.ctx) }); return; } catch (e) { if (e.name === 'AbortError') return; }
    }
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: 'afiyet-menu.png' });
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    showToast(T.imgSavedMsg);
  }, 'image/png');
}

/* ---------- weekly planner ---------- */
const weekOk = (ctx = week && banned(week.ctx)) => week?.days?.length === 7 && week.days.every(d => menuOk(d.menu, ctx));
const saveWeek = () => store.set('afiyet_week_v2', week);

function openWeek() {
  if (!checkReady()) return;
  const ctx = ctxFor();
  if (!(sameCtx(week?.ctx, ctx) && weekOk())) {
    const days = cat.pickWeek(ctx);
    if (!days) return showView({ type: 'nomenu', ctx });
    week = { ctx, days };
    community.count(ctx);
  } else week.ctx = ctx;                                    // same diet, but servings or flavours may have changed
  saveWeek();
  showView({ type: 'week' });
}

function regenWeek() {
  const undo = snapshot(), ctx = banned(week.ctx);
  week = { ctx, days: cat.pickWeek(ctx, week.days) };
  community.count(ctx);
  saveWeek(); renderView();
  showToast(t().weekMade, { undo });
}

function regenDay(i) {
  if (week.days[i].locked) return;
  const undo = snapshot(), ctx = banned(week.ctx);
  const used = week.days.flatMap(d => COURSES.map(c => d.menu[c]));
  week = { ctx, days: week.days.map((d, k) => (k === i ? { menu: cat.pickMenu(ctx, used), locked: false } : d)) };
  saveWeek(); renderView();
  showToast(fmt(t().dayMade, { day: t().weekDays[i] }), { undo });
}

function weekHTML() {
  const T = t();
  if (!weekOk()) {
    const old = week && weekOk(week.ctx), text = old ? T.menuBanned : T.tabWeekEmpty;
    return titleHTML(T.weekTitle) + (missingStep() ? messageHTML(text, TO_HOME, T.tabToMenu) : messageHTML(text, 'data-action="week"', old ? T.newWeek : T.weeklyBtn));
  }
  const ctx = banned(week.ctx);
  const ids = week.days.flatMap(d => COURSES.map(c => d.menu[c]));
  const other = (state.cuisine || state.medical || state.filters.size) && !sameCtx(ctx, ctxFor());
  const days = week.days.map((d, i) => {
    const open = state.day === i, rs = recipesOf(d.menu, ctx);
    return `<article class="week-day-card${open ? ' open' : ''}${d.locked ? ' locked' : ''}">
      <button type="button" class="week-day-head" data-action="weekDayOpen" data-value="${i}" aria-expanded="${open}">
        <span class="week-day-name"><abbr title="${esc(T.weekDays[i])}">${esc(T.weekShort[i])}</abbr></span><span class="week-day-main">${esc(dishName(rs[1]))}</span>
        <span class="week-day-word">${esc(open ? T.close : d.locked ? T.locked : T.open)}</span></button>
      <div class="week-day-body"${open ? '' : ' hidden'}>
        ${rs.map((r, k) => `<button type="button" class="week-course" data-action="weekDish" data-value="${i}-${COURSES[k]}"><span><span class="course-label">${esc(courseLabel(COURSES[k], ctx.meal))}</span><span class="week-course-name">${esc(dishName(r))}</span></span><span class="week-course-see">${esc(T.seeRecipe)}</span></button>`).join('')}
        <div class="week-day-btns">
          <button type="button" class="btn week-lock${d.locked ? ' on' : ''}" data-action="weekLock" data-value="${i}" aria-pressed="${d.locked}">${esc(d.locked ? T.weekUnlock : T.weekLock)}</button>
          <button type="button" class="btn" data-action="weekDay" data-value="${i}"${d.locked ? ' disabled' : ''}>${esc(T.otherDishes)}</button>
          <button type="button" class="btn wide" data-action="weekOpen" data-value="${i}">${esc(T.openDay)}</button>
        </div></div></article>`;
  }).join('');
  return `${titleHTML(T.weekTitle, `${cap(named('mealOf', ctx))}. ${T.weekSub}`)}
    ${other ? `<p class="draft-note week-other">${esc(T.weekOther)}</p><button type="button" class="btn" data-action="week">${esc(T.weekMine)}</button>` : ''}
    ${new Set(ids).size < ids.length ? `<p class="draft-note">${esc(T.weekRepeats)}</p>` : ''}
    <div class="week-grid">${days}</div>
    ${barHTML(`<button type="button" class="btn btn-main" data-action="weekAll">${esc(T.newWeek)}</button>`)}`;
}

/* ---------- messages ---------- */
/* need: the missing choice this message is about, see renderHome(). undo: puts things back, shown as a button. action: another button, { label, run }. */
let undoNow = null;
function showToast(msg, { need, undo, action } = {}) {
  document.querySelector('.toast')?.remove();
  undoNow = undo || action?.run || null;
  const el = document.createElement('div');
  el.className = 'toast';
  el.innerHTML = `<span role="status">${esc(msg)}</span>${undoNow ? `<button type="button" class="toast-undo" data-action="undo">${esc(action?.label || t().undo)}</button>` : ''}`;
  if (need) el.dataset.need = need;
  ([...document.querySelectorAll('dialog[open]')].at(-1) || document.body).append(el);    // an open sheet would cover it otherwise
  requestAnimationFrame(() => requestAnimationFrame(() => el.classList.add('visible')));
  setTimeout(() => { el.classList.remove('visible'); setTimeout(() => el.remove(), 300); }, undo || action ? 7000 : 3500);
}

const setActive = (sel, el) => document.querySelectorAll(sel).forEach(b => { b.classList.toggle('active', b === el); b.setAttribute('aria-pressed', b === el); });
const toggle = (set, x) => (set.has(x) ? set.delete(x) : set.add(x));
const weekCtx = () => ({ ...banned(week.ctx), serves: state.serves });

const actions = {
  lang:     el => { state.lang = el.dataset.value; savePrefs(); applyLang(); cook.refresh(); },
  theme:    el => { state.theme = el.dataset.value; savePrefs(); applyTheme(); renderSettings(); if (state.view?.type === 'me') renderView(); },
  ...community.actions,
  settings: () => openSheet('settingsSheet'),
  diet:     () => openSheet('dietSheet'),
  closeSheet: el => el.closest('dialog').close(),
  back:     () => { const up = parentOf(state.view); if (up) showView(up[1]); },
  cuisine:  el => { state.cuisine = el.dataset.value; renderHome(); },
  filter:   el => { toggle(state.filters, el.dataset.value); dietChanged(); },
  medical:  el => { const m = el.dataset.value; state.medical = m === 'none' ? null : m; if (m !== 'goiter') state.goiter = null; dietChanged(); },
  goiter:   el => { state.goiter = el.dataset.value; dietChanged(); },
  collapse: el => { const body = $(el.dataset.value + 'Body'); body.hidden = !body.hidden; el.setAttribute('aria-expanded', !body.hidden); },
  flavour:  el => { toggle(state.flavours, el.dataset.value); renderFlavours(); },
  meal:     el => { state.meal = el.dataset.value; setActive('.meal-btn', el); renderHome(); },
  serves:   el => {
    state.serves = +el.dataset.value;
    for (const v of [state.view, state.menuView]) if (v?.ctx) v.ctx = { ...v.ctx, serves: state.serves };
    renderHome();
    if (state.view) { renderView(); keepView(); }
  },
  generate: () => generateMenu(),
  again:    () => anotherMenu(),
  swap:     el => swapDish(el.dataset.value),
  surprise: () => surprise(),
  week:     () => openWeek(),
  recipe:   el => { const { menu, ctx } = state.view; showView({ type: 'recipe', course: el.dataset.value, menu, ctx, back: 'menu' }); },
  cook:     el => { const v = state.view; queue(() => cook.open(v.menu[v.course], { ...banned(v.ctx) }, el)); },
  timer:    el => queue(() => cook.resume(el)),
  save:     () => saveMenu(),
  share:    () => shareMenu(),
  image:    () => shareImage(),
  undo:     () => { const f = undoNow; document.querySelector('.toast')?.remove(); undoNow = null; f?.(); },
  tab:      el => {
    if (el.dataset.value !== 'home') return openTab(el.dataset.value);
    if (narrow.matches) showView(null); else $('cuisineSection').scrollIntoView({ behavior: 'smooth', block: 'center' });
  },
  savedOpen:   el => openSaved(+el.dataset.value),
  savedDelete: el => deleteSaved(+el.dataset.value),
  weekAll:  () => regenWeek(),
  weekDay:  el => regenDay(+el.dataset.value),
  weekDayOpen: el => { const i = +el.dataset.value; state.day = state.day === i ? -1 : i; renderView(); },
  weekLock: el => { const d = week.days[+el.dataset.value]; d.locked = !d.locked; saveWeek(); renderView(); },
  weekDish: el => { const [i, course] = el.dataset.value.split('-'); showView({ type: 'recipe', course, menu: week.days[i].menu, ctx: weekCtx(), back: 'week' }); },
  weekOpen: el => showView({ type: 'menu', menu: week.days[+el.dataset.value].menu, ctx: weekCtx(), saved: false, back: 'week' })
};

// One listener for the whole page. closest() returns the innermost action.
document.addEventListener('click', e => {
  const el = e.target.closest('[data-action]');
  if (el && !el.disabled) actions[el.dataset.action]?.(el, e);
});
document.addEventListener('change', e => {
  const key = e.target.dataset?.tick;
  if (!key) return;
  toggle(state.ticks, key);
  if (state.view?.type === 'shopping') { renderView(); document.querySelector(`[data-tick="${CSS.escape(key)}"]`)?.focus({ preventScroll: true }); }   // the count in the title
});
narrow.addEventListener('change', () => { renderView(); renderHome(); });

const cook = createCook({ getT: t, getLang: () => state.lang, getCat: () => cat, esc, fmt, toast: showToast,
  onFinish: id => community.finished(id),
  onStrip: on => document.body.classList.toggle('has-strip', on) });

async function init() {
  history.scrollRestoration = 'manual';
  if (history.state?.cook) {                                // a reload in cook mode: the recipe behind it comes back too
    state.view = history.state.view || null;
    if (state.view?.back === 'menu') state.menuView = { type: 'menu', menu: state.view.menu, ctx: state.view.ctx };
  } else history.replaceState({ timers: history.state?.timers, view: null, level: 0 }, '');
  applyTheme();
  applyLang();
  try {
    const data = await loadCatalogueData(update => {   // newer recipe drop downloaded in the background
      cat = createCatalogue(update);
      applyLang(); cook.refresh();
    });
    cat = createCatalogue(data);
  } catch (err) {
    console.error(err);
    showToast(t().loadFail);
  }
  applyLang();
  if (cat) cook.restore(safeFor);
}
init();

if ('serviceWorker' in navigator) addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
