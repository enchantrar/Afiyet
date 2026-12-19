#!/usr/bin/env node
/* Catalogue QA. Run before publishing any recipe drop:   node tools/check-catalogue.mjs
   1. integrity   every ingredient id exists, every tag is known, EN+TR text present, units valid;
                  language: no long dashes, English singular for counted items, stock-phrase warnings
   2. text lint   recipe text that mentions dairy/gluten words while the recipe is computed
                  lactose-/gluten-free (catches "serve with bread" style leaks)
   3. engine      self-tests: picked menus never break the active rules
   4. coverage    which cuisine x meal x diet combinations can build a full menu
   Exit code 1 on any error (warnings don't fail). */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { createCatalogue, COURSES } from '../js/catalogue.js';
import { TAGS, FILTERS, MEDICAL, UNITS } from '../js/rules.js';
import { FLAVOURS, i18n } from '../js/i18n.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const load = f => JSON.parse(readFileSync(join(root, 'data', f), 'utf8'));
const errors = [], warnings = [];
const err = m => errors.push(m), warn = m => warnings.push(m);

// AFIYET_MANIFEST=path/to/other.json checks a subset (paths inside it stay relative to data/)
const manifest = process.env.AFIYET_MANIFEST ? JSON.parse(readFileSync(process.env.AFIYET_MANIFEST, 'utf8')) : load('manifest.json');
const ingredients = {};
for (const f of manifest.ingredients) {
  const part = load(f); delete part._doc;
  for (const [id, v] of Object.entries(part)) { if (ingredients[id]) err(`ingredient ${id} defined twice (${f})`); ingredients[id] = v; }
}
const recipes = manifest.recipes.flatMap(f => load(f).recipes);

// 1. integrity
for (const [id, ing] of Object.entries(ingredients)) {
  if (!ing.en || !ing.tr) err(`ingredient ${id}: missing en/tr name`);
  for (const t of ing.tags || []) if (!TAGS.includes(t)) err(`ingredient ${id}: unknown tag "${t}"`);
}
const seen = new Set();
for (const r of recipes) {
  const where = `recipe ${r.id}`;
  if (seen.has(r.id)) err(`${where}: duplicate id`); seen.add(r.id);
  if (!COURSES.includes(r.course)) err(`${where}: bad course "${r.course}"`);
  if (!r.meals?.length) err(`${where}: no meals`);
  for (const k of ['name', 'desc']) for (const l of ['en', 'tr']) if (!r[k]?.[l]) err(`${where}: missing ${k}.${l}`);
  if (!r.steps?.en?.length || r.steps.en.length !== r.steps.tr?.length) err(`${where}: steps en/tr missing or different length`);
  if (!(r.serves > 0)) err(`${where}: serves must be > 0`);
  for (const [id, n, unit, flag] of r.ingredients) {
    if (!ingredients[id]) err(`${where}: unknown ingredient "${id}"`);
    if (!UNITS[unit]) err(`${where}: unknown unit "${unit}" for ${id}`);
    if (n == null && unit !== 'taste') err(`${where}: ${id} has no amount`);
    if (flag && flag !== 'raw') err(`${where}: unknown flag "${flag}"`);
  }
}
// language rules: no long dashes anywhere (house style), English singular for counted items,
// and a warning list of stock "AI copywriting" words
const DASH = /[\u2014\u2013]/;
const AI_WORDS = /(?<!\p{L})(whisper|symphony|elevate[sd]?|delve|tapestry|journey|vibrant|nestled|indulgent|velvety|perfect(ly)?|burst of|exquisite|mouth-?watering|delightful|eşsiz|muhteşem|enfes|şölen\p{L}*|büyüleyici|mükemmel)(?!\p{L})/iu;
const texts = r => [r.nativeName, r.name.en, r.name.tr, r.desc.en, r.desc.tr, r.notes?.en, r.notes?.tr, ...(r.steps?.en || []), ...(r.steps?.tr || [])].filter(Boolean);
for (const [id, ing] of Object.entries(ingredients)) {
  if ([ing.en, ing.tr, ing.one].some(x => x && DASH.test(x))) err(`ingredient ${id}: long dash in name`);
}
for (const r of recipes) {
  const all = texts(r);
  const d = all.find(x => DASH.test(x));
  if (d) err(`recipe ${r.id}: long dash in "${d.slice(0, 50)}" (use a hyphen for ranges, a comma or full stop otherwise)`);
  const w = all.map(x => x.match(AI_WORDS)).find(Boolean);
  if (w) warn(`recipe ${r.id}: stock copywriting word "${w[0]}"; describe the food plainly`);
  for (const tag of r.tags || []) if (!FLAVOURS[tag]) warn(`recipe ${r.id}: flavour tag "${tag}" has no EN/TR label in js/i18n.js FLAVOURS`);
  for (const [id, , unit] of r.ingredients) {
    if (unit === 'pc' && ingredients[id] && !ingredients[id].one) err(`recipe ${r.id}: ${id} is counted in pieces but has no English singular ("one")`);
  }
}
// UI strings: both languages have the same keys, no long dashes
for (const k of new Set([...Object.keys(i18n.en), ...Object.keys(i18n.tr)])) {
  if (!(k in i18n.en) || !(k in i18n.tr)) err(`i18n: "${k}" missing in ${k in i18n.en ? 'tr' : 'en'}`);
  for (const l of ['en', 'tr']) if (DASH.test(String(i18n[l][k] ?? ''))) err(`i18n.${l}.${k}: long dash`);
}
for (const [k, v] of Object.entries(FLAVOURS)) if (DASH.test(v.en + v.tr)) err(`flavour ${k}: long dash`);
if (errors.length) finish();   // the remaining checks assume valid data

const cat = createCatalogue({ ingredients, recipes });

// 2. text lint (the old regex safety net, now pointed at authors instead of users)
const LINT = {
  'Lactose-free': /(?<!\p{L})(milk|yogh?urt|kefir|cheese|butter|cream|süt|yoğurt|ayran|peynir|tereyağı?|krema|kaymak)(?!\p{L})/iu,
  'Gluten-free':  /(?<!\p{L})(wheat|bread|pasta|couscous|bulgur|semolina|barley|noodles?|pita|buğday|ekmek|ekmekle|makarna|irmik|erişte|yufka|pide)(?!\p{L})/iu
};
for (const r of recipes) {
  const text = [r.name.en, r.name.tr, r.desc.en, r.desc.tr, ...r.steps.en, ...r.steps.tr].join(' ');
  for (const [filter, re] of Object.entries(LINT)) {
    if (cat.violations(r, [FILTERS[filter]]).length || cat.adapt(r, [FILTERS[filter]]) !== r) continue;   // excluded, or ingredients swapped for this diet
    const m = text.match(re);
    if (m) warn(`${r.id}: computed ${filter} but text mentions "${m[0]}" (add the ingredient or reword)`);
  }
}

// 3. engine self-tests
const cuisines = [...new Set(recipes.map(r => r.cuisine))];
const meals = ['breakfast', 'lunch', 'dinner'];
const diets = [null, ...Object.keys(FILTERS).map(f => ({ filters: [f] })), ...Object.keys(MEDICAL).map(m => ({ medical: m }))];
for (const cuisine of cuisines) for (const meal of meals) for (const d of diets) {
  const ctx = { cuisine, meal, filters: d?.filters || [], medical: d?.medical || null };
  const menu = cat.pickMenu(ctx);
  if (!menu) continue;
  for (const c of COURSES) {
    const r = cat.byId.get(menu[c]);
    if (!cat.fits(r, ctx)) err(`engine: ${r.id} picked for ${JSON.stringify(ctx)} but does not fit`);
  }
  const week = cat.pickWeek(ctx);
  if (week.length !== 7) err(`engine: week length ${week.length}`);
}
{ // dairy only as lactose-free (swapped) for lactose-free and GI users, and the right yogurt per diet
  const lactose = id => ingredients[id].tags.includes('dairy') && !ingredients[id].tags.includes('lactose-free');
  for (const ctx of [{ filters: ['Lactose-free'] }, { medical: 'chemo' }, { filters: ['Vegan'], medical: 'chemo' }]) {
    const rules = cat.rulesFor(ctx);
    for (const r of recipes) {
      const a = cat.adapt(r, rules);
      if (cat.violations(a, rules).length === 0 && a.ingredients.some(([id]) => lactose(id))) err(`engine: lactose dairy in ${r.id} for ${JSON.stringify(ctx)}`);
    }
  }
  const want = [[{}, 'yogurt'], [{ medical: 'chemo' }, 'lactose-free-yogurt'], [{ filters: ['Vegan'] }, 'plant-yogurt'],
                [{ filters: ['Vegan'], medical: 'chemo' }, 'nut-yogurt'], [{ filters: ['Vegan'], medical: 'goiter-hashimoto' }, 'nut-yogurt'],
                [{ filters: ['Lactose-free'] }, 'lactose-free-yogurt']];
  want.forEach(([ctx, id], i) => {
    if (!ingredients[id]) return;
    const got = cat.adapt({ id: 'yog-test-' + i, ingredients: [['yogurt', 100, 'g']], traits: [] }, cat.rulesFor(ctx)).ingredients[0][0];
    if (got !== id) err(`engine: yogurt for ${JSON.stringify(ctx)} became ${got}, want ${id}`);
  });
}
{ // ingredient lines: scaling, plurals, fractions, Turkish without plural
  const r = { serves: 2 };
  const cases = [
    [['turkey-mince', 300, 'g'], 4, 'en', '600 g turkey breast mince'],
    [['egg', 1, 'pc'], 2, 'en', '1 egg'],
    [['egg', 4, 'pc'], 2, 'en', '4 eggs'],
    [['egg', 4, 'pc'], 2, 'tr', '4 yumurta'],
    [['garlic', 2, 'clove'], 2, 'en', '2 cloves garlic'],
    [['garlic', 1, 'clove'], 2, 'en', '1 clove garlic'],
    [['dill', 0.5, 'bunch'], 2, 'en', '½ bunch fresh dill'],
    [['lemon', 1, 'pc'], 3, 'en', '1½ lemons'],
    [['salt', null, 'taste'], 2, 'en', 'salt (to taste)'],
    [['salt', null, 'taste'], 2, 'tr', 'tuz (göz kararı)']
  ];
  for (const [l, serves, lang, want] of cases) {
    const got = cat.line(l, r, serves, lang);
    if (got !== want) err(`engine: line ${JSON.stringify(l)} x${serves} ${lang} gave "${got}", want "${want}"`);
  }
}

// 4. coverage matrix
const label = d => d ? (d.filters?.[0] || d.medical) : 'no diet';
console.log('\nCoverage: can a full menu be built?  (✓ yes, · no; letters = missing course)');
for (const meal of meals) {
  console.log(`\n${meal.toUpperCase()}`.padEnd(20) + cuisines.map(c => c.slice(0, 13).padEnd(14)).join(''));
  for (const d of diets) {
    const row = cuisines.map(cuisine => {
      const miss = cat.missingCourses({ cuisine, meal, filters: d?.filters || [], medical: d?.medical || null });
      return (miss.length ? '· ' + miss.map(m => m[0].toUpperCase()).join('') : '✓').padEnd(14);
    });
    console.log(label(d).padEnd(20) + row.join(''));
  }
}
const drafts = recipes.filter(r => r.status !== 'reviewed').length;
if (drafts) warn(`${drafts}/${recipes.length} recipes are status "draft" (not human-reviewed)`);
finish();

function finish() {
  console.log(`\n${recipes.length} recipes, ${Object.keys(ingredients).length} ingredients`);
  warnings.forEach(w => console.log('WARN  ' + w));
  errors.forEach(e => console.log('ERROR ' + e));
  console.log(errors.length ? `\n✗ ${errors.length} error(s)` : '\n✓ no errors');
  process.exit(errors.length ? 1 : 0);
}
