/* Afiyet UI. All state lives in `state`; every view is re-rendered from data, so a
   language switch, a serving change or a saved menu is just another render. */
import { createCatalogue, COURSES } from './catalogue.js';
import { i18n, CUISINES, FLAVOURS } from './i18n.js';
import { loadCatalogueData } from './data.js';
import { createCook } from './cook.js';
import { duration } from './timers.js';
import { BANS } from './rules.js';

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
  mode: 'general', cuisine: null, filters: new Set(), medical: null, goiter: null, flavours: new Set(),
  meal: 'dinner', serves: 1, shopping: false,
  view: null,              // {type:'menu', menu, ctx, saved} | {type:'week'} | {type:'legacy', entry} | {type:'nomenu', ctx} | {type:'shopping'}
  menuView: null,          // what the Menu tab shows; the Shopping tab lists its menu
  openRecipes: new Set(),
  recent: []               // recipe ids of the last few menus, avoided by pickMenu
};
let cat = null;
let saved = store.get('afiyet_saved', []);
let week = store.get('afiyet_week_v2', null);

const t = () => i18n[state.lang];
const locale = () => (state.lang === 'tr' ? 'tr-TR' : 'en-GB');
const emojiOf = c => CUISINES.find(([k]) => k === c)?.[1] || '🍽️';
const medicalKey = () => (state.medical === 'goiter' ? (state.goiter && 'goiter-' + state.goiter) : state.medical);
const ctxFor = (cuisine = state.cuisine) => ({
  cuisine, meal: state.meal, filters: [...state.filters].sort(),
  medical: state.mode === 'medical' ? medicalKey() : null, serves: state.serves, flavours: [...state.flavours]
});
const sameCtx = (a, b) => !!a && !!b && a.cuisine === b.cuisine && a.meal === b.meal && a.medical === b.medical && a.filters.join() === b.filters.join();
const courseLabel = (c, meal) => (meal === 'breakfast' ? t()[{ starter: 'bfStarter', main: 'bfMain', dessert: 'bfDessert' }[c]] : t()[c]);
const dishName = r => r.name[state.lang];
const nativeSuffix = r => (r.nativeName && r.nativeName.toLowerCase() !== dishName(r).toLowerCase()
  ? ` <span class="dish-native-name">(${esc(r.nativeName)})</span>` : '');
const menuTitle = ctx => fmt(t().menuTitle, { meal: t()['meal' + cap(ctx.meal)], n: ctx.serves });
const recipesOf = (menu, ctx = {}) => COURSES.map(c => cat?.recipeFor(menu[c], ctx));

/* Does this recipe, as this diet cooks it, still pass every rule? */
const safeFor = (id, ctx) => { const r = cat.recipeFor(id, ctx); return !!r && cat.violations(r, cat.rulesFor(ctx)).length === 0; };
const menuOk = (menu, ctx) => COURSES.every(c => safeFor(menu[c], ctx));
/* A menu's own choices plus the No pork / No alcohol bans that are on now. Everything shown goes through this. */
const banned = ctx => { const on = BANS.filter(b => state.filters.has(b) && !ctx.filters.includes(b)); return on.length ? { ...ctx, filters: [...ctx.filters, ...on].sort() } : ctx; };
const changedText = (ok) => t()[ok ? 'menuBanned' : 'recipeChanged'];

/* Replacing innerHTML drops keyboard focus, so put it back on the same control. */
function setHTML(el, html) {
  const a = document.activeElement, key = el.contains(a) && a.dataset.action ? { ...a.dataset } : null;
  el.innerHTML = html;
  if (key) [...el.querySelectorAll('[data-action]')].find(b => b.dataset.action === key.action && b.dataset.value === key.value && !b.disabled)?.focus({ preventScroll: true });
}

/* ---------- settings ---------- */
function savePrefs() { store.set('afiyet_prefs', { lang: state.lang, theme: state.theme }); }

function applyTheme() {
  document.body.classList.toggle('dark', state.theme === 'dark');
  document.querySelectorAll('#themeToggle button').forEach(b => b.classList.toggle('active', b.dataset.value === state.theme));
}

function applyLang() {
  document.documentElement.lang = state.lang;
  document.querySelectorAll('#langToggle button').forEach(b => b.classList.toggle('active', b.dataset.value === state.lang));
  document.querySelectorAll('[data-i18n]').forEach(el => { const v = t()[el.dataset.i18n]; if (v !== undefined) el.textContent = v; });
  document.querySelectorAll('[data-i18n-label]').forEach(el => { const v = t()[el.dataset.i18nLabel]; el.setAttribute('aria-label', v); if (el.title) el.title = v; });
  updateMedicalCards();
  renderCuisines();
  renderFlavours();
  renderSaved();
  renderView();
}

function setMode(mode) {
  if (mode === state.mode) return;
  state.mode = mode;
  document.querySelectorAll('.mode-btn').forEach(b => { const on = b.dataset.value === mode; b.classList.toggle('active', on); b.setAttribute('aria-pressed', on); });
  $('medicalSections').hidden = mode !== 'medical';
  if (mode === 'general') { state.medical = null; state.goiter = null; updateMedicalCards(); }
  showView(null);
  refresh();
}

function updateMedicalCards() {
  const T = t();
  document.querySelectorAll('.med-card').forEach(card => {
    const on = card.dataset.value === state.medical;
    card.classList.toggle('active', on);
    card.setAttribute('aria-pressed', on);
    card.querySelector('.med-badge').textContent = on ? '● ' + T.badgeActive : T.badgeOff;
  });
  document.querySelectorAll('.goiter-chip').forEach(ch => ch.classList.toggle('active', ch.dataset.value === state.goiter));
  const tag = $('goiterRuleTag');
  tag.hidden = !state.goiter;
  tag.textContent = state.goiter ? T[state.goiter === 'hashimoto' ? 'goiterHashiRules' : 'goiterIodineRules'] : '';
  $('dietaryBadge').textContent = state.filters.size;
  $('dietaryBadge').classList.toggle('visible', state.filters.size > 0);
  $('medicalBadge').classList.toggle('visible', !!state.medical);
}

/* Only cuisines that can build a full menu for the current diet are shown. */
function renderCuisines() {
  const T = t();
  if (!cat) { $('cuisineGrid').innerHTML = ''; return; }
  const usable = CUISINES.filter(([c]) => cat.missingCourses(ctxFor(c)).length === 0);
  if (state.cuisine && !usable.some(([c]) => c === state.cuisine)) state.cuisine = null;
  setHTML($('cuisineGrid'), usable.length ? usable.map(([c, emoji]) => {
    const sel = state.cuisine === c;
    return `<button type="button" class="cuisine-card${sel ? ' selected' : ''}" data-action="cuisine" data-value="${c}" aria-pressed="${sel}">
      <span class="cuisine-emoji">${emoji}</span><span class="cuisine-name">${esc(T['cuisine' + c])}</span></button>`;
  }).join('') : `<p class="cuisine-empty">${esc(T.noCuisineFit)}</p>`);
}

/* Comfort/flavour chips: only tags that some recipe actually has, in FLAVOURS order. */
function renderFlavours() {
  if (!cat) return;
  const used = new Set(cat.recipes.flatMap(r => r.tags || []));
  setHTML($('flavourGrid'), Object.keys(FLAVOURS).filter(k => used.has(k)).map(k => {
    const on = state.flavours.has(k);
    return `<button type="button" class="chip check${on ? ' active' : ''}" data-action="flavour" data-value="${k}" aria-pressed="${on}">${esc(FLAVOURS[k][state.lang])}</button>`;
  }).join(''));
  $('flavourBadge').textContent = state.flavours.size;
  $('flavourBadge').classList.toggle('visible', state.flavours.size > 0);
}

function refresh() {
  renderCuisines();
  $('generateBtn').classList.toggle('needs-input', !!missingStep());
  // a "missing option" message goes away as soon as it no longer applies
  const need = document.querySelector('.toast[data-need]');
  if (need && missingStep()?.key !== need.dataset.need) need.remove();
}

function missingStep() {
  if (state.mode === 'medical') {
    if (!state.medical) return { key: 'needCondition', el: 'medicalSections' };
    if (state.medical === 'goiter' && !state.goiter) return { key: 'needGoiter', el: 'goiterChips' };
  }
  if (!state.cuisine) return { key: 'needCuisine', el: 'cuisineSection' };
  return null;
}

function checkReady() {
  if (!cat) { showToast(t().loadFail); return false; }
  const m = missingStep();
  if (!m) { document.querySelector('.toast')?.remove(); return true; }
  showToast(t()[m.key], m.key);
  const el = $(m.el);
  if (m.el === 'medicalSections' && !$('medicalBody').classList.contains('open')) $('medicalHeader').click();
  el.scrollIntoView({ behavior: 'smooth', block: 'center' });
  el.classList.remove('attention'); void el.offsetWidth; el.classList.add('attention');
  setTimeout(() => el.classList.remove('attention'), 1600);
  return false;
}

/* ---------- menus ---------- */
function generateMenu() {
  if (!checkReady()) return;
  const ctx = ctxFor();
  const menu = cat.pickMenu(ctx, state.recent);
  if (!menu) { showToast(fmt(t().noMenu, { missing: cat.missingCourses(ctx).map(c => courseLabel(c, ctx.meal)).join(', ') }), 'menu'); return showView({ type: 'nomenu', ctx }); }
  state.recent = [...state.recent, ...COURSES.map(c => menu[c])].slice(-9);
  state.openRecipes.clear();
  showView({ type: 'menu', menu, ctx, saved: false });
}

function surprise() {
  if (!cat) return showToast(t().loadFail);
  const m = missingStep();
  if (m && m.key !== 'needCuisine') return checkReady();
  const ok = CUISINES.map(([c]) => c).filter(c => cat.missingCourses(ctxFor(c)).length === 0);
  if (ok.length) state.cuisine = ok[Math.floor(Math.random() * ok.length)];
  refresh();
  generateMenu();
}

function showView(v) {
  state.view = v;
  if (tabOf(v) === 'menu') state.menuView = v;
  renderView();
  applyTabs();
  document.querySelector('.panel-right').scrollTop = 0;      // on wide screens this panel scrolls by itself
  if (phone.matches && tabOf(v) !== 'menu') scrollTo(0, 0);
  else if (v && innerWidth < 900) $('result').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

/* ---------- phone tabs (the bar shows below 768px; wider screens keep the two-column page) ----------
   Week and Shopping replace the options panel, Saved opens the saved drawer. */
const phone = matchMedia('(max-width:767.98px)');
const tabOf = v => (v?.type === 'week' || v?.type === 'shopping' ? v.type : 'menu');

function applyTabs() {
  const tab = tabOf(state.view), drawer = $('savedDrawer').classList.contains('open');
  document.querySelectorAll('.panel-left, .container > header').forEach(el => { el.hidden = phone.matches && tab !== 'menu'; });
  document.querySelectorAll('.tabbar-item').forEach(b => {
    if (b.dataset.value === (drawer ? 'saved' : tab)) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
  });
}

function openTab(tab) {
  if (!cat) return showToast(t().loadFail);
  if (tab === 'saved') return toggleDrawer(true);
  toggleDrawer(false);
  state.view = tab === 'menu' ? state.menuView : { type: tab };
  renderView();
  applyTabs();
  scrollTo(0, 0);
}

const emptyHTML = (emoji, text) => `<div class="message-card"><p class="message-emoji">${emoji}</p><p>${esc(text)}</p>
  <button type="button" class="btn btn-primary" data-action="tab" data-value="menu">${esc(t().tabToMenu)}</button></div>`;

function shoppingHTML() {
  const T = t(), v = state.menuView, ctx = v?.type === 'menu' && banned(v.ctx);
  if (!ctx) return emptyHTML('🛒', T.tabShoppingEmpty);
  if (!menuOk(v.menu, ctx)) return emptyHTML('🧺', changedText(menuOk(v.menu, v.ctx)));
  const rs = recipesOf(v.menu, ctx);
  return `<div class="result-card"><div class="result-body">
    <h2 class="shopping-title">${esc(T.shoppingListTitle)}</h2>
    <p class="course-desc">${esc(menuTitle(v.ctx))}: ${esc(rs.map(dishName).join(', '))}</p>
    ${listHTML(rs, ctx)}</div></div>`;
}
const listHTML = (rs, ctx) => `<ul class="shopping-list">${cat.shoppingList(rs.map(r => r.id), ctx.serves, state.lang, ctx).map(i => `<li>${esc(i)}</li>`).join('')}</ul>`;

phone.addEventListener('change', () => { if (!phone.matches && state.view?.type === 'shopping') state.view = state.menuView; renderView(); applyTabs(); });

function renderView() {
  const v = state.view, el = $('result');
  el.classList.toggle('visible', !!v);
  if (!v || !cat) { el.innerHTML = ''; return; }
  setHTML(el, v.type === 'menu' ? menuHTML(v) : v.type === 'week' ? weekHTML() : v.type === 'shopping' ? shoppingHTML() : v.type === 'legacy' ? legacyHTML(v.entry) : noMenuHTML(v.ctx));
}

function menuHTML(v) {
  const T = t(), { menu } = v, ctx = banned(v.ctx), rs = recipesOf(menu, ctx);
  // a recipe drop can remove a dish or change its ingredients after a menu was saved
  if (!menuOk(menu, ctx)) return `<div class="message-card"><p class="message-emoji">🧺</p><p>${esc(changedText(menuOk(menu, v.ctx)))}</p></div>`;
  const tags = [
    ctx.medical && `<span class="tag tag-med">${esc(T['medLabel_' + ctx.medical])}</span>`,
    ...ctx.filters.map(f => `<span class="tag">${esc(T['filter' + f] || f)}</span>`)
  ].filter(Boolean).join('');
  const draft = ctx.medical && rs.some(r => r.status !== 'reviewed') ? `<p class="draft-note">${esc(T.draftNote)}</p>` : '';
  const courses = COURSES.map((c, i) => {
    const r = rs[i], open = state.openRecipes.has(c);
    return `<div class="course-block">
      <p class="course-label">${esc(courseLabel(c, ctx.meal))}</p>
      <h3 class="course-name">${esc(dishName(r))}${nativeSuffix(r)}</h3>
      <p class="course-desc">${esc(r.desc[state.lang])}</p>
      <button type="button" class="recipe-btn" data-action="recipe" data-value="${c}" aria-expanded="${open}">${esc(open ? T.recipeClose : T.recipeBtn)}</button>
      ${open ? recipeHTML(r, ctx.serves, c) : ''}
    </div>`;
  }).join('');
  const shopping = state.shopping ? `<div class="shopping-block"><p class="shopping-title">${esc(T.shoppingListTitle)}</p>
    ${listHTML(rs, ctx)}</div>` : '';
  return `<div class="result-card">
    <div class="result-header"><div>
      <p class="result-cuisine-tag">${esc(T['cuisine' + ctx.cuisine])} ${esc(T.cuisineWord)}</p>
      <h2 class="result-title">${esc(menuTitle(ctx))}</h2>
      ${tags ? `<div class="tag-row">${tags}</div>` : ''}
    </div><span class="result-emoji">${emojiOf(ctx.cuisine)}</span></div>
    <div class="result-body">${draft}${courses}${shopping}</div>
    <div class="result-footer">
      <button type="button" class="btn btn-primary" data-action="generate">${esc(T.regenBtn)}</button>
      <button type="button" class="btn" data-action="top">${esc(T.changeBtn)}</button>
      <button type="button" class="btn" data-action="save"${v.saved ? ' disabled' : ''}>${esc(v.saved ? T.savedLabel : T.saveBtn)}</button>
      <button type="button" class="btn" data-action="share">${esc(T.shareBtn)}</button>
      <button type="button" class="btn" data-action="image">${esc(T.shareImgBtn)}</button>
    </div></div>`;
}

function recipeHTML(r, serves, course) {
  const T = t(), L = state.lang;
  return `<div class="recipe-panel">
    <div class="recipe-meta"><span>⏱ <strong>${r.prep} ${T.min}</strong> ${T.prep}</span><span>🔥 <strong>${r.cook} ${T.min}</strong> ${T.cook}</span>${r.wait ? `<span class="recipe-wait">⏳ <strong>${esc(duration(r.wait, T.hour, T.min))}</strong> ${T.wait}</span>` : ''}<span>🍽 ${T.serves}: ${serves}</span></div>
    <button type="button" class="btn btn-primary cook-start" data-action="cook" data-value="${course}">${esc(T.cookStart)}</button>
    <p class="recipe-group-title">${T.ingredients}</p>
    <ul class="recipe-ingredients">${r.ingredients.map(l => `<li>${esc(cat.line(l, r, serves, L))}</li>`).join('')}</ul>
    <p class="recipe-group-title">${T.method}</p>
    <ol class="recipe-steps">${r.steps[L].map(s => `<li>${esc(s)}</li>`).join('')}</ol>
    ${r.notes?.[L] ? `<div class="recipe-notes">${esc(r.notes[L])}</div>` : ''}
  </div>`;
}

function noMenuHTML(ctx) {
  const T = t();
  const missing = cat.missingCourses(ctx).map(c => courseLabel(c, ctx.meal)).join(', ');
  const alts = CUISINES.map(([c]) => c)
    .filter(c => c !== ctx.cuisine && cat.missingCourses({ ...ctx, cuisine: c }).length === 0)
    .map(c => T['cuisine' + c]);
  return `<div class="message-card"><p class="message-emoji">🧺</p><p>${esc(fmt(T.noMenu, { missing }))}</p>
    ${alts.length ? `<p>${esc(fmt(T.tryCuisines, { list: alts.join(', ') }))}</p>` : ''}</div>`;
}

/* Menus saved by the old AI version: shown read-only, text escaped. */
function legacyHTML(e) {
  const m = e.menu || {};
  const row = (label, c) => (c ? `<div class="course-block"><p class="course-label">${esc(label)}</p>
    <h3 class="course-name">${esc(c.name)}</h3><p class="course-desc">${esc(c.description)}</p></div>` : '');
  return `<div class="result-card">
    <div class="result-header"><div><p class="result-cuisine-tag">${esc(t().oldSave)}</p><h2 class="result-title">${esc(m.menuTitle || 'Menu')}</h2></div>
    <span class="result-emoji">${emojiOf(e.cuisine)}</span></div>
    <div class="result-body">${row(t().starter, m.starter)}${row(t().main, m.main)}${row(t().dessert, m.dessert)}</div></div>`;
}

/* ---------- saved menus ---------- */
function saveMenu() {
  const v = state.view;
  if (v?.type !== 'menu' || v.saved) return;
  saved = [{ v: 2, id: Date.now(), ctx: { ...v.ctx }, menu: v.menu }, ...saved].slice(0, 20);
  store.set('afiyet_saved', saved);
  v.saved = true;
  renderView();
  renderSaved();
  showToast(t().savedLabel);
  toggleDrawer(true);
}

function renderSaved() {
  const T = t();
  $('savedBadge').textContent = saved.length;
  $('savedBadge').classList.toggle('visible', saved.length > 0);
  $('savedMenuList').innerHTML = saved.length ? saved.map(e => {
    const legacy = e.v !== 2;
    const cuisine = legacy ? e.cuisine : e.ctx.cuisine;
    const main = !legacy && cat?.byId.get(e.menu.main);
    const title = legacy ? e.menu?.menuTitle || 'Menu' : main ? dishName(main) : menuTitle(e.ctx);
    const date = new Date(e.id).toLocaleDateString(locale(), { day: 'numeric', month: 'short', year: 'numeric' });
    return `<div class="saved-menu-item" role="button" tabindex="0" data-action="savedOpen" data-value="${e.id}">
      <div class="saved-menu-info"><div class="saved-menu-title">${esc(title)}</div>
      <div class="saved-menu-date">${emojiOf(cuisine)} ${esc(T['cuisine' + cuisine] || cuisine || '')} · ${esc(date)}${legacy ? ' · ' + esc(T.oldSave) : ''}</div></div>
      <button type="button" class="saved-menu-del" data-action="savedDelete" data-value="${e.id}" aria-label="${esc(T.deleteBtn)}" title="${esc(T.deleteBtn)}">×</button></div>`;
  }).join('') : `<p class="saved-empty">${esc(T.noSavedMenus)}</p>`;
}

function openSaved(id) {
  const e = saved.find(x => x.id === id);
  if (!e) return;
  state.openRecipes.clear();
  showView(e.v === 2 ? { type: 'menu', menu: e.menu, ctx: { ...e.ctx }, saved: true } : { type: 'legacy', entry: e });
  toggleDrawer(false);
}

function toggleDrawer(open = !$('savedDrawer').classList.contains('open')) {
  $('savedDrawer').classList.toggle('open', open);
  $('savedOverlay').classList.toggle('open', open);
  applyTabs();
}

/* ---------- sharing ---------- */
function menuText(v) {
  const rs = recipesOf(v.menu, banned(v.ctx));
  return `🍽️ ${menuTitle(v.ctx)}\n\n` +
    COURSES.map((c, i) => `${courseLabel(c, v.ctx.meal)}: ${dishName(rs[i])}\n${rs[i].desc[state.lang]}`).join('\n\n') + '\n\nAfiyet 🍳';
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

function shareImage() {
  const v = state.view;
  if (v?.type !== 'menu') return;
  const T = t(), rs = recipesOf(v.menu, banned(v.ctx)), W = 800, pad = 48;
  const draw = (ctx, measureOnly) => {
    if (!measureOnly) { ctx.fillStyle = '#FAF6EF'; ctx.fillRect(0, 0, W, ctx.canvas.height); ctx.fillStyle = '#1A1208'; ctx.fillRect(0, 0, W, 190); ctx.fillStyle = '#D4890A'; ctx.fillRect(0, 190, W, 4); }
    ctx.fillStyle = '#E8A020'; ctx.font = '700 22px Nunito, sans-serif';
    ctx.fillText(`${T['cuisine' + v.ctx.cuisine]} ${T.cuisineWord}${v.ctx.medical ? ' · ' + T['medLabel_' + v.ctx.medical] : ''}`, pad, 70);
    ctx.fillStyle = '#F5EFE4'; ctx.font = '900 40px Nunito, sans-serif';
    let y = Math.max(wrapText(ctx, menuTitle(v.ctx), pad, 125, W - pad * 2, 48), 250);
    rs.forEach((r, i) => {
      ctx.fillStyle = '#C04F1B'; ctx.font = '800 16px Nunito, sans-serif';
      ctx.fillText(courseLabel(COURSES[i], v.ctx.meal).toUpperCase(), pad, y); y += 30;
      ctx.fillStyle = '#1A1208'; ctx.font = '900 27px Nunito, sans-serif';
      const nm = dishName(r) + (r.nativeName && r.nativeName.toLowerCase() !== dishName(r).toLowerCase() ? ` (${r.nativeName})` : '');
      y = wrapText(ctx, nm, pad, y, W - pad * 2, 34) + 2;
      ctx.fillStyle = '#5C3D1E'; ctx.font = '400 19px Nunito, sans-serif';
      y = wrapText(ctx, r.desc[state.lang], pad, y, W - pad * 2, 27) + 14;
      if (i < 2) { ctx.strokeStyle = 'rgba(92,61,30,0.2)'; ctx.beginPath(); ctx.moveTo(pad, y - 10); ctx.lineTo(W - pad, y - 10); ctx.stroke(); y += 16; }
    });
    y += 8;
    if (!measureOnly) {
      ctx.fillStyle = '#F0E8D8'; ctx.fillRect(0, y, W, 70);
      ctx.fillStyle = '#C04F1B'; ctx.font = 'italic 700 26px Lora, serif'; ctx.fillText('Afiyet 🍳', pad, y + 45);
      ctx.fillStyle = '#7A6A55'; ctx.font = '600 15px Nunito, sans-serif'; ctx.textAlign = 'right';
      ctx.fillText(location.host || 'afiyet', W - pad, y + 44); ctx.textAlign = 'left';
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
  const valid = sameCtx(week?.ctx, ctx) && weekOk();
  if (!valid) {
    const days = cat.pickWeek(ctx);
    if (!days) return showView({ type: 'nomenu', ctx });
    week = { ctx, days };
  } else week.ctx = ctx;                                    // same diet, but servings or flavours may have changed
  saveWeek();
  showView({ type: 'week' });
}

function regenWeek() { week.ctx = banned(week.ctx); week.days = cat.pickWeek(week.ctx, week.days); saveWeek(); renderView(); }

function regenDay(i) {
  if (week.days[i].locked) return;
  const used = week.days.flatMap(d => COURSES.map(c => d.menu[c]));
  week.ctx = banned(week.ctx);
  week.days[i] = { menu: cat.pickMenu(week.ctx, used), locked: false };
  saveWeek(); renderView();
}

function weekHTML() {
  if (!weekOk()) return week && weekOk(week.ctx) ? emptyHTML('🧺', t().menuBanned) : emptyHTML('📅', t().tabWeekEmpty);
  const wctx = banned(week.ctx);
  const T = t(), meal = week.ctx.meal;
  const diet = [week.ctx.medical && T['medLabel_' + week.ctx.medical], ...wctx.filters.map(f => T['filter' + f] || f)].filter(Boolean);
  const ids = week.days.flatMap(d => COURSES.map(c => d.menu[c]));
  const repeats = new Set(ids).size < ids.length;
  const days = week.days.map((d, i) => {
    const rows = recipesOf(d.menu, wctx).map((r, k) => `<div class="week-course">
      <span class="week-course-label">${esc(courseLabel(COURSES[k], meal))}</span>
      <span class="week-course-name">${esc(dishName(r))}${nativeSuffix(r)}</span></div>`).join('');
    return `<div class="week-day-card${d.locked ? ' locked' : ''}">
      <div class="week-day-head">
        <span class="week-day-name">${d.locked ? '🔒 ' : ''}${esc(T.weekDays[i])}</span>
        <div class="week-day-btns">
          <button type="button" class="week-icon-btn" data-action="weekOpen" data-value="${i}" title="${esc(T.weekOpenDay)}" aria-label="${esc(T.weekOpenDay)}">📋</button>
          <button type="button" class="week-icon-btn${d.locked ? ' locked' : ''}" data-action="weekLock" data-value="${i}" aria-pressed="${d.locked}" title="${esc(d.locked ? T.weekUnlock : T.weekLock)}" aria-label="${esc(d.locked ? T.weekUnlock : T.weekLock)}">${d.locked ? '🔒' : '🔓'}</button>
          <button type="button" class="week-icon-btn" data-action="weekDay" data-value="${i}"${d.locked ? ' disabled' : ''} title="${esc(T.weekRegenDay)}" aria-label="${esc(T.weekRegenDay)}">↺</button>
        </div>
      </div>${rows}</div>`;
  }).join('');
  return `<div class="week-header">
      <span class="week-title">📅 ${esc(T.weekTitle)} · ${esc([T['cuisine' + week.ctx.cuisine], ...diet].join(' · '))}</span>
      <div class="week-actions">
        <button type="button" class="btn btn-primary" data-action="weekAll">${esc(T.weekRegenAll)}</button>
        <button type="button" class="btn" data-action="weekBack">${esc(T.weekBack)}</button>
      </div>
    </div>
    ${(state.cuisine || state.medical || state.filters.size) && !sameCtx(wctx, ctxFor()) ? `<p class="draft-note">${esc(T.weekOther)}</p>` : ''}
    ${repeats ? `<p class="draft-note">${esc(T.weekRepeats)}</p>` : ''}
    <div class="week-grid">${days}</div>`;
}

/* ---------- misc ---------- */
/* need: the missing choice this message is about; see refresh() */
function showToast(msg, need) {
  document.querySelector('.toast')?.remove();
  const el = Object.assign(document.createElement('div'), { className: 'toast', textContent: msg });
  el.setAttribute('role', 'status');
  if (need) el.dataset.need = need;
  document.body.appendChild(el);
  requestAnimationFrame(() => requestAnimationFrame(() => el.classList.add('visible')));
  setTimeout(() => { el.classList.remove('visible'); setTimeout(() => el.remove(), 300); }, 2800);
}

const setActive = (sel, el) => document.querySelectorAll(sel).forEach(b => { b.classList.toggle('active', b === el); b.setAttribute('aria-pressed', b === el); });

const actions = {
  lang:     el => { state.lang = el.dataset.value; savePrefs(); applyLang(); },
  theme:    el => { state.theme = el.dataset.value; savePrefs(); applyTheme(); },
  mode:     el => setMode(el.dataset.value),
  cuisine:  el => { state.cuisine = el.dataset.value; refresh(); },
  filter:   el => {
    const f = el.dataset.value;
    state.filters.has(f) ? state.filters.delete(f) : state.filters.add(f);
    el.classList.toggle('active', state.filters.has(f)); el.setAttribute('aria-pressed', state.filters.has(f));
    updateMedicalCards(); refresh();
    if (BANS.includes(f)) renderView();                       // also applies to what is on screen now
  },
  medical:  el => { const m = el.dataset.value; state.medical = state.medical === m ? null : m; if (state.medical !== 'goiter') state.goiter = null; updateMedicalCards(); refresh(); },
  goiter:   el => { state.medical = 'goiter'; state.goiter = el.dataset.value; updateMedicalCards(); refresh(); },
  collapse: el => {
    const body = $(el.dataset.value + 'Body'), open = !body.classList.contains('open');
    body.classList.toggle('open', open); el.classList.toggle('open', open); el.setAttribute('aria-expanded', open);
  },
  flavour:  el => { const f = el.dataset.value; state.flavours.has(f) ? state.flavours.delete(f) : state.flavours.add(f); renderFlavours(); },
  shopping: el => { state.shopping = !state.shopping; el.classList.toggle('active', state.shopping); el.setAttribute('aria-pressed', state.shopping); if (state.view?.type === 'menu') renderView(); },
  meal:     el => { state.meal = el.dataset.value; setActive('.meal-btn', el); refresh(); },
  serves:   el => { state.serves = +el.dataset.value; setActive('.serving-btn', el); if (state.view?.type === 'menu') { state.view.ctx.serves = state.serves; renderView(); } },
  generate: () => generateMenu(),
  surprise: () => surprise(),
  week:     () => openWeek(),
  recipe:   el => { const c = el.dataset.value; state.openRecipes.has(c) ? state.openRecipes.delete(c) : state.openRecipes.add(c); renderView(); },
  cook:     el => { const v = state.view; if (v?.type === 'menu') cook.open(v.menu[el.dataset.value], { ...banned(v.ctx) }, el); },
  top:      () => scrollTo({ top: 0, behavior: 'smooth' }),
  save:     () => saveMenu(),
  share:    () => shareMenu(),
  image:    () => shareImage(),
  drawer:   () => toggleDrawer(),
  tab:      el => openTab(el.dataset.value),
  savedOpen:   el => openSaved(+el.dataset.value),
  savedDelete: el => { saved = saved.filter(e => e.id !== +el.dataset.value); store.set('afiyet_saved', saved); renderSaved(); },
  weekAll:  () => regenWeek(),
  weekBack: () => (phone.matches ? openTab('menu') : showView(null)),
  weekDay:  el => regenDay(+el.dataset.value),
  weekLock: el => { const d = week.days[+el.dataset.value]; d.locked = !d.locked; saveWeek(); renderView(); },
  weekOpen: el => { state.openRecipes.clear(); showView({ type: 'menu', menu: week.days[+el.dataset.value].menu, ctx: { ...banned(week.ctx), serves: state.serves }, saved: false }); }
};

// One listener for the whole page. closest() returns the innermost action, so a delete
// button inside a saved-menu row, or a goiter chip inside a medical card, wins over its parent.
document.addEventListener('click', e => {
  const el = e.target.closest('[data-action]');
  if (el && !el.disabled) actions[el.dataset.action]?.(el, e);
});
document.addEventListener('keydown', e => {
  if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('[role="button"]')) { e.preventDefault(); e.target.click(); }
  if (e.key === 'Escape') toggleDrawer(false);
});

const cook = createCook({ getT: t, getLang: () => state.lang, getCat: () => cat, esc, fmt, toast: showToast });

async function init() {
  applyTheme();
  applyLang();
  try {
    const data = await loadCatalogueData(update => {   // newer recipe drop downloaded in the background
      cat = createCatalogue(update);
      renderFlavours(); renderSaved(); refresh(); renderView(); cook.refresh();
    });
    cat = createCatalogue(data);
    renderFlavours();
  } catch (err) {
    console.error(err);
    showToast(t().loadFail);
  }
  renderSaved();
  refresh();
  if (cat) cook.restore(safeFor);
}
init();

if ('serviceWorker' in navigator) addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
