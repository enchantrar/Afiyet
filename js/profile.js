/* Nickname, own reviews, taste chart and privacy. On this device only, no network, no page elements.

   THE FLAG
   COMMUNITY            false until there is a backend. While false every function below answers "nothing here" and saves nothing.
   communityOn()        ask this before showing anything. Tests turn it on by setting globalThis.__AFIYET_TEST_COMMUNITY__ = true
                        before the page loads; no link, setting or stored value can do it.

   Functions that change something return { ok: true } or { ok: false, code }. They never throw. Codes everywhere:
   'community-off', 'storage-full', 'storage-unavailable'.

   PROFILE
   getNickname()                    '' when there is no profile
   setNickname(text)                also 'nickname-empty', 'nickname-long' (over NICKNAME_MAX). Returns { ok, nickname } as saved
   await deleteProfile()            removes nickname, reviews, photos, counts and switches

   REVIEWS (one per recipe, saving again edits it)
   REVIEW_TAGS                      ['easy', 'flavour', 'again', 'longer']: Easy to make, Full of flavour, Would cook again, Took longer
   await saveReview(recipeId, { stars, tags, comment, photo })
                                    stars 1 to 5, tags from REVIEW_TAGS, comment up to COMMENT_MAX characters.
                                    photo: a blob from preparePhoto() in js/photo.js; null removes it; leave it out to keep the old one.
                                    Also 'no-nickname', 'no-recipe', 'no-stars', 'comment-long', 'photo-not-prepared'.
                                    When it fails nothing changes, so the UI can offer to save again without the photo
   myReviews()                      [{ recipe, stars, tags, comment, hasPhoto }], newest first
   myReview(recipeId)               one of them, or null
   await reviewPhoto(recipeId)      Blob or null
   await deleteReview(recipeId)     its photo goes too
   Comments and nicknames are plain text typed by people: escape them before they go into HTML.

   PRIVACY (all off at first)
   getPrivacy()                     { keepChart, showCuisines, showDiets }
   setPrivacy(name, on)             turning keepChart off deletes the counts and turns both others off; turning it on again
                                    leaves them off. 'chart-off' when sharing is switched on without keepChart

   TASTE CHART
   countMenu({ cuisine, meal, filters, medical })     true when counted. Pass the ctx of the menu.
                                    ONE MENU MADE = the person asked for a menu and got one. Call it once after a successful
                                    Make my menu, New menu, Surprise me, or a new weekly plan (the plan is one, not seven).
                                    Do not call it for reloads, redraws, language or servings changes, swapping one dish, opening a
                                    saved menu, or opening a day of the week. Asking again with the same choices within 30 minutes
                                    is still the same menu being picked, so it is not counted twice.
                                    A plan with mixed cuisines: leave cuisine out, then only the diet is counted
   tasteChart('cuisines' | 'diets') { on, ready, reason, total, max, rows, axes }
                                    rows = every cuisine or diet of the app: { key, count }, diets also { kind: 'none' | 'filter' | 'medical' }
                                    axes = the rows to draw in the spider chart (all cuisines; only the diets that were used)
                                    ready = false: do not draw it. reason: 'off', 'empty', 'few-menus' (under MIN_MENUS) or
                                    'few-kinds' (under MIN_KINDS different ones, the shape would be a line); a plain list of rows still works
                                    A menu with two diets counts for both, so diet rows can add up to more than total

   WHAT OTHERS SEE
   publicProfile()                  the only thing a backend may ever send: null, or { nickname, reviews, cuisines?, diets? }.
                                    cuisines and diets are missing unless their switch is on. reviews as in myReviews() */
import { FILTERS, MEDICAL } from './rules.js';
import { CUISINES } from './i18n.js';
import { putPhoto, getPhoto, deletePhoto, deleteAllPhotos, sweepPhotos } from './photo.js';

export const COMMUNITY = false;
export const communityOn = () => COMMUNITY || globalThis.__AFIYET_TEST_COMMUNITY__ === true;

export const NICKNAME_MAX = 24, COMMENT_MAX = 500, MIN_MENUS = 5, MIN_KINDS = 3;
export const REVIEW_TAGS = ['easy', 'flavour', 'again', 'longer'];
const SAME_MENU = 30 * 60000;

/* Two keys, so that turning the chart off is one removeItem, which works even when storage is full.
   afiyet_profile  { nickname, reviews: [{ recipe, stars, tags, comment, photo }] }   photo = id in js/photo.js
   afiyet_taste    { showCuisines, showDiets, menus, cuisines: {}, diets: {}, last }  exists only while the chart is kept */
const PROFILE = 'afiyet_profile', TASTE = 'afiyet_taste';
const CUISINE_KEYS = CUISINES.map(([key]) => key);
const DIETS = [{ key: 'none', kind: 'none' }, ...Object.keys(MEDICAL).map(key => ({ key, kind: 'medical' })), ...Object.keys(FILTERS).map(key => ({ key, kind: 'filter' }))];

const done = { ok: true };
const fail = code => ({ ok: false, code });
const isObject = x => !!x && typeof x === 'object' && !Array.isArray(x);

/* ---------- storage: read fresh every time (other tabs), and trust nothing that comes back ---------- */
function read(key) {
  try { const x = JSON.parse(localStorage.getItem(key)); return isObject(x) ? x : null; } catch { return null; }
}
function write(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); return done; } catch (e) {
    return fail(/quota/i.test(e?.name) ? 'storage-full' : 'storage-unavailable');
  }
}
function remove(key) {
  try { localStorage.removeItem(key); return done; } catch { return fail('storage-unavailable'); }
}

/* Plain text without control or text-direction characters, which can disguise a name. */
const clean = (s, keepLines) => String(s ?? '').normalize('NFC').replace(/\r\n?/g, '\n')
  .replace(/[\u0000-\u0009\u000B-\u001F\u007F-\u009F\u200B\u200E\u200F\u202A-\u202E\u2060-\u2069\uFEFF]/g, ' ')
  .replace(keepLines ? /[^\S\n]+/g : /\s+/g, ' ').trim();
const length = s => [...s].length;
const cut = (s, n) => [...s].slice(0, n).join('');
const isRecipeId = id => typeof id === 'string' && /^[\w-]{1,100}$/.test(id);

/* The only fields a review can have. Diet, filters, cuisine or date never get in, whatever is passed or stored. */
const toReview = x => ({
  recipe: x.recipe, stars: x.stars, tags: REVIEW_TAGS.filter(t => Array.isArray(x.tags) && x.tags.includes(t)),
  comment: cut(typeof x.comment === 'string' ? clean(x.comment, true) : '', COMMENT_MAX), photo: typeof x.photo === 'string' ? x.photo : null
});
const goodStars = n => Number.isInteger(n) && n >= 1 && n <= 5;

function loadProfile() {
  const p = read(PROFILE), seen = new Set();
  return {
    nickname: typeof p?.nickname === 'string' ? cut(clean(p.nickname), NICKNAME_MAX) : '',
    reviews: (Array.isArray(p?.reviews) ? p.reviews : [])
      .filter(x => isObject(x) && isRecipeId(x.recipe) && goodStars(x.stars) && !seen.has(x.recipe) && seen.add(x.recipe)).map(toReview)
  };
}

const count = n => (Number.isSafeInteger(n) && n > 0 ? n : 0);
const counts = (stored, keys) => Object.fromEntries(keys.map(k => [k, isObject(stored) && Object.hasOwn(stored, k) ? count(stored[k]) : 0]));
function loadTaste() {
  const x = read(TASTE);
  return x && {
    showCuisines: x.showCuisines === true, showDiets: x.showDiets === true, menus: count(x.menus),
    cuisines: counts(x.cuisines, CUISINE_KEYS), diets: counts(x.diets, DIETS.map(d => d.key)),
    last: isObject(x.last) && typeof x.last.what === 'string' && Number.isFinite(x.last.at) ? { what: x.last.what, at: x.last.at } : null
  };
}

/* ---------- profile ---------- */
export const getNickname = () => (communityOn() ? loadProfile().nickname : '');

export function setNickname(text) {
  if (!communityOn()) return fail('community-off');
  const nickname = clean(text);
  if (!nickname) return fail('nickname-empty');
  if (length(nickname) > NICKNAME_MAX) return fail('nickname-long');
  const saved = write(PROFILE, { ...loadProfile(), nickname });
  return saved.ok ? { ok: true, nickname } : saved;
}

export async function deleteProfile() {          // works with the flag off too: deleting is always allowed
  const a = remove(TASTE), b = remove(PROFILE), photos = await deleteAllPhotos();
  return !a.ok ? a : !b.ok ? b : photos || typeof indexedDB === 'undefined' ? done : fail('storage-unavailable');
}

/* ---------- reviews ---------- */
const shown = ({ photo, ...x }) => ({ ...x, hasPhoto: !!photo });
export const myReviews = () => (communityOn() ? loadProfile().reviews.map(shown) : []);
export const myReview = recipeId => myReviews().find(x => x.recipe === recipeId) || null;
export async function reviewPhoto(recipeId) {
  if (!communityOn()) return null;
  return getPhoto(loadProfile().reviews.find(x => x.recipe === recipeId)?.photo);
}

export async function saveReview(recipeId, { stars, tags, comment, photo } = {}) {
  if (!communityOn()) return fail('community-off');
  if (!isRecipeId(recipeId)) return fail('no-recipe');
  if (!loadProfile().nickname) return fail('no-nickname');
  if (!goodStars(stars)) return fail('no-stars');
  if (length(clean(comment, true)) > COMMENT_MAX) return fail('comment-long');
  let added = null;
  if (photo) {
    const put = await putPhoto(photo);
    if (!put.ok) return put;
    added = put.id;
  }
  const p = loadProfile(), at = p.reviews.findIndex(x => x.recipe === recipeId), old = at >= 0 ? p.reviews[at].photo : null;   // again: time has passed
  const review = toReview({ recipe: recipeId, stars, tags, comment: comment ?? '', photo: added || (photo === null ? null : old) });
  if (at >= 0) p.reviews[at] = review; else p.reviews.unshift(review);
  const saved = p.nickname ? write(PROFILE, p) : fail('no-nickname');
  if (!saved.ok) { if (added) await deletePhoto(added); return saved; }
  if (old && old !== review.photo) await deletePhoto(old);
  return done;
}

export async function deleteReview(recipeId) {
  if (!communityOn()) return fail('community-off');
  const p = loadProfile(), gone = p.reviews.find(x => x.recipe === recipeId);
  if (!gone) return done;
  p.reviews = p.reviews.filter(x => x !== gone);
  const saved = write(PROFILE, p);
  if (!saved.ok) return saved;
  if (gone.photo) await deletePhoto(gone.photo);
  await sweepPhotos(p.reviews.map(x => x.photo).filter(Boolean));
  return done;
}

/* ---------- privacy ---------- */
export function getPrivacy() {
  const x = communityOn() ? loadTaste() : null;
  return { keepChart: !!x, showCuisines: !!x?.showCuisines, showDiets: !!x?.showDiets };
}

export function setPrivacy(name, on) {
  if (!communityOn()) return fail('community-off');
  const x = loadTaste();
  if (name === 'keepChart') {
    if (on !== true) return remove(TASTE);                    // counts and both sharing switches go with it
    return x ? done : write(TASTE, { showCuisines: false, showDiets: false, menus: 0, cuisines: {}, diets: {}, last: null });
  }
  if (name !== 'showCuisines' && name !== 'showDiets') return fail('unknown-switch');
  if (!x) return on === true ? fail('chart-off') : done;
  return write(TASTE, { ...x, [name]: on === true });
}

/* ---------- taste chart ---------- */
export function countMenu({ cuisine, meal, filters, medical } = {}) {
  const x = communityOn() ? loadTaste() : null;
  if (!x) return false;
  const asked = [medical, ...(Array.isArray(filters) ? filters : [])].filter(Boolean);
  const diets = asked.length ? DIETS.filter(d => d.kind !== 'none' && asked.includes(d.key)).map(d => d.key) : ['none'];
  const known = CUISINE_KEYS.includes(cuisine) ? cuisine : null;
  const what = JSON.stringify([known, meal ?? null, diets]), at = Date.now();
  if (x.last?.what === what && Math.abs(at - x.last.at) < SAME_MENU) return false;
  x.menus++;
  if (known) x.cuisines[known]++;
  for (const d of diets) x.diets[d]++;
  return write(TASTE, { ...x, last: { what, at } }).ok;
}

const cuisineRows = x => CUISINE_KEYS.map(key => ({ key, count: x?.cuisines[key] || 0 }));
const dietRows = x => DIETS.map(d => ({ ...d, count: x?.diets[d.key] || 0 }));

export function tasteChart(view) {
  const x = communityOn() ? loadTaste() : null, diets = view === 'diets';
  const rows = diets ? dietRows(x) : cuisineRows(x), used = rows.filter(r => r.count);
  const total = diets ? x?.menus || 0 : rows.reduce((n, r) => n + r.count, 0);
  const reason = !x ? 'off' : !used.length ? 'empty' : total < MIN_MENUS ? 'few-menus' : used.length < MIN_KINDS ? 'few-kinds' : null;
  return { on: !!x, ready: !reason, reason, total, max: Math.max(0, ...rows.map(r => r.count)), rows, axes: diets ? used : rows };
}

/* ---------- the one gate for anything that leaves the device ---------- */
export function publicProfile() {
  const p = communityOn() ? loadProfile() : null;
  if (!p?.nickname) return null;
  const x = loadTaste(), out = { nickname: p.nickname, reviews: p.reviews.map(shown) };
  if (x?.showCuisines) out.cuisines = cuisineRows(x);
  if (x?.showDiets) out.diets = dietRows(x);
  return out;
}
