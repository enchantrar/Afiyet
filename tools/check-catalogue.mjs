#!/usr/bin/env node
/* Catalogue QA. Run before publishing any recipe drop:   node tools/check-catalogue.mjs
   1. integrity   every ingredient id exists, every tag is known, EN+TR text present, units valid;
                  language: no long dashes, English singular for counted items, stock-phrase warnings
   2. text lint   recipe text that mentions dairy/gluten words while the recipe is computed
                  lactose-/gluten-free (catches "serve with bread" style leaks)
   3. engine      self-tests: picked menus never break the active rules
   4. timers      cook mode finds the right durations in step text; EN and TR of a step should agree
   5. times       a step cooks clearly longer than the recipe's cook time, or soaks/chills longer than its prep time
   6. coverage    which cuisine x meal x diet combinations can build a full menu
   Exit code 1 on any error (warnings don't fail). */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { createCatalogue, COURSES } from '../js/catalogue.js';
import { TAGS, FILTERS, MEDICAL, UNITS } from '../js/rules.js';
import { FLAVOURS, i18n } from '../js/i18n.js';
import { findTimers, clock, duration } from '../js/timers.js';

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
  if ('wait' in r && !(Number.isInteger(r.wait) && r.wait > 0 && r.wait <= 2880)) err(`${where}: wait must be whole minutes from 1 to 2880, got ${JSON.stringify(r.wait)}`);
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

// pork and alcohol words in a recipe that passes No pork / No alcohol ("without bacon", "instead of wine" are fine)
const NEGATED = /(?<!\p{L})(no|not|without|instead of|replaces?|free|usual|olmadan|yerine|kullanılmaz|yok|\p{L}+s[iı]z)(?!\p{L})/iu;
const BAN_WORDS = {
  'No-pork': /(?<!\p{L})(pork|bacon|ham|lard|lardons?|prosciutto|pancetta|chorizo|salami|sausages?|domuz|domuzun|jambon\p{L}*|sosis\p{L}*|salam|salamı|(?<!fish skin.*)gelatine?|jelatin\p{L}*)(?!\p{L})/iu,
  'No-alcohol': /(?<!\p{L})(wine|beer|brandy|rum|cognac|sherry|marsala|vermouth|liqueurs?|cider|whiske?y|vodka|ouzo|raki|kirsch|calvados|champagne|mirin|alcohol|au vin|şara[pb]\p{L}*|bira|birayı|konyak\p{L}*|likör\p{L}*|rakı|vermut|alkol)(?! vinegar| sirke)(?!\p{L})/iu
};
const banHits = (r, filter) => texts(r).flatMap(x => x.split(/(?<=[.;!?])\s+/)).filter(s => BAN_WORDS[filter].test(s) && !NEGATED.test(s) && !/fish skin|balık deri/i.test(s));
for (const [f, text, want] of [['No-pork', 'Fry the bacon.', 1], ['No-pork', 'Made here without bacon.', 0], ['No-pork', 'Biraz jambonu doğrayın.', 1], ['No-alcohol', 'Add the white wine.', 1],
  ['No-alcohol', 'Add the wine vinegar and biraz su.', 0], ['No-alcohol', 'Şarabı ekleyin.', 1], ['No-alcohol', 'Lemon replaces the white wine.', 0]]) {
  const got = banHits({ name: {}, desc: { en: text } }, f).length;
  if (got !== want) err(`lint: "${text}" for ${f} gave ${got}, want ${want}`);
}
var hidden = {};                                   // var: finish() may run before this line
for (const [f] of Object.entries(BAN_WORDS)) {
  const pass = recipes.filter(r => !cat.violations(cat.adapt(r, [FILTERS[f]]), [FILTERS[f]]).length);
  hidden[f] = recipes.filter(r => !pass.includes(r)).map(r => r.id);
  for (const r of pass) for (const s of banHits(r, f)) warn(`${r.id}: passes ${f} but text says "${s.slice(0, 80)}"`);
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
{ // GI and TB: no undercooked egg, meat or fish, lamb included; GI also no raw vegetables
  const one = (id, flag) => ({ ingredients: [flag ? [id, 1, 'pc', flag] : [id, 1, 'pc']] });
  for (const m of ['chemo', 'tuberculosis']) {
    for (const id of ['egg', 'lamb', 'lamb-mince', 'beef-steak', 'salmon', 'sea-bass', 'shrimp', 'turkey-breast', 'chicken-breast']) {
      if (ingredients[id] && !cat.violations(one(id, 'raw'), [MEDICAL[m]]).length) err(`engine: undercooked ${id} passes ${m}`);
    }
    for (const id of ['egg', 'lamb', 'salmon', 'sea-bass', 'turkey-breast']) {
      if (id === 'turkey-breast' && m === 'chemo') continue;           // GI bans poultry; its turkey rule is separate
      if (ingredients[id] && cat.violations(one(id), [MEDICAL[m]]).length) err(`engine: cooked ${id} is blocked for ${m}`);
    }
  }
  if (!cat.violations(one('tomato', 'raw'), [MEDICAL.chemo]).length) err('engine: raw tomato passes chemo');
}
{ // No pork, No alcohol
  const swapped = f => cat.adapt({ id: 'ban-' + f, ingredients: [['vanilla', 1, 'tsp']], traits: [] }, [FILTERS[f]]).ingredients[0][0];
  const blocked = (id, f) => cat.violations({ ingredients: [[id, 1, 'g']] }, [FILTERS[f]]).length > 0;
  for (const id of ['pork', 'ham', 'lardons', 'prosciutto', 'chorizo', 'toulouse-sausage', 'gelatin']) if (ingredients[id] && !blocked(id, 'No-pork')) err(`engine: ${id} passes No pork`);
  for (const id of ['white-wine', 'red-wine', 'vanilla']) if (ingredients[id] && !blocked(id, 'No-alcohol')) err(`engine: ${id} passes No alcohol`);
  for (const id of ['vinegar', 'balsamic', 'mustard', 'beef-mince', 'sucuk', 'chicken-stock']) for (const f of ['No-pork', 'No-alcohol']) if (ingredients[id] && blocked(id, f)) err(`engine: ${id} is blocked by ${f}`);
  if (swapped('No-alcohol') !== 'vanilla-alcohol-free') err('engine: vanilla extract is not swapped for No alcohol');
  if (swapped('No-pork') !== 'vanilla') err('engine: No pork changes vanilla');
  // the English name alone must be enough to tag a new ingredient
  for (const [id, ing] of Object.entries(ingredients)) {
    if (/(?<!\p{L})(pork|bacon|ham|lard|lardons?|prosciutto|pancetta|chorizo|salami)(?!\p{L})/iu.test(ing.en) && !ing.tags.includes('pork')) err(`ingredient ${id}: looks like pork but has no pork tag`);
    if (/(?<!\p{L})(wine|beer|rum|brandy|cognac|sherry|marsala|liqueur|cider|vodka|whisky)(?! vinegar)(?!\p{L})/iu.test(ing.en) && !ing.tags.includes('alcohol')) err(`ingredient ${id}: looks like alcohol but has no alcohol tag`);
  }
}
{ // hidden animal products: gelatine is made from pork or beef; chicken stock counts as meat the same way
  const pannaCotta = recipes.find(r => r.id === 'it-panna-cotta-yogurt');
  for (const f of ['Vegetarian', 'Vegan', 'Pescetarian']) {
    for (const id of ['gelatin', 'chicken-stock']) {
      if (ingredients[id] && !cat.violations({ ingredients: [[id, 1, 'pc']] }, [FILTERS[f]]).length) err(`engine: ${id} passes ${f}`);
    }
    if (pannaCotta) for (const meal of ['breakfast', 'lunch', 'dinner']) {
      if (cat.candidates({ cuisine: pannaCotta.cuisine, meal, filters: [f] }, pannaCotta.course).includes(pannaCotta)) err(`engine: it-panna-cotta-yogurt (gelatine) shows for ${f}`);
    }
  }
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

// 4. cook mode timers: [language, step text, seconds of each timer]
{
  const M = 60, H = 3600;
  const cases = [
    ['en', 'Simmer for 25 minutes, until soft.', [25 * M]],
    ['en', 'Simmer for 25-30 minutes.', [25 * M]],
    ['en', 'Bake 25 to 30 min.', [25 * M]],
    ['en', 'Bake for 25\u201330 minutes.', [25 * M]],
    ['en', 'Soften for 5 minutes, then stir in the paste for 1 minute.', [5 * M, M]],
    ['en', 'Bake at 180°C for 45 minutes. Rest 15 minutes before cutting.', [45 * M, 15 * M]],
    ['en', 'Chill for 1 hour 30 minutes.', [90 * M]],
    ['en', 'Chill for 1 hour and 15 minutes.', [75 * M]],
    ['en', 'Rest 30 minutes to 1 hour.', [30 * M]],
    ['en', 'Rest 1.5 hours or 1½ hours', [90 * M]],
    ['en', 'Rest for 1 1/2 hours.', [90 * M]],
    ['en', 'Rest for 1/2 hour.', [30 * M]],
    ['en', 'Rest half an hour, then an hour and a half.', [30 * M, 90 * M]],
    ['en', 'Rest a quarter of an hour.', [15 * M]],
    ['en', 'Cook for a minute or two.', [M]],
    ['en', 'Cook for two to three minutes.', [2 * M]],
    ['en', 'Dip for 30 seconds first.', [30]],
    ['en', 'Cook 5 more minutes.', [5 * M]],
    ['en', 'A 10-minute rest.', [10 * M]],
    ['en', 'Heat 1 tbsp olive oil for 8 minutes.', [8 * M]],
    ['en', 'Soak overnight. Dry for a few hours. Leave for a day.', []],
    ['en', 'Add a second lemon and 5 mint leaves, 200 g flour at 180°C.', []],
    ['tr', '25 dakika pişirin.', [25 * M]],
    ['tr', '25-30 dakika pişirin.', [25 * M]],
    ['tr', '25 ila 30 dk pişirin.', [25 * M]],
    ['tr', '5 dakika yumuşatın, salçayı ekleyip 1 dakika çevirin.', [5 * M, M]],
    ['tr', "3'er dakika poşe edin.", [3 * M]],
    ['tr', 'Son 10 dakikada ekleyin.', [10 * M]],
    ['tr', '30 dakikalık dinlenme', [30 * M]],
    ['tr', '1 saat 30 dakika bekletin.', [90 * M]],
    ['tr', '1 saat ve 15 dakika bekletin.', [75 * M]],
    ['tr', '30 dakika ile 1 saat bekletin.', [30 * M]],
    ['tr', '1,5 saat bekletin.', [90 * M]],
    ['tr', 'Bir buçuk saat bekletin, yarım saat soğutun.', [90 * M, 30 * M]],
    ['tr', 'İki saat dinlendirin.', [2 * H]],
    ['tr', 'On beş dakika bekleyin.', [15 * M]],
    ['tr', 'Önce 30 saniye kaynar suya batırın.', [30]],
    ['tr', '180°C fırında 3 saat pişirin.', [3 * H]],
    ['tr', 'Bir gece ıslatın, birkaç saat kurutun, bir gün bekletin.', []],
    ['tr', '200 g un, 1 diş sarımsak, 2 domates', []]
  ];
  for (const [lang, text, want] of cases) {
    const got = findTimers(text, lang).map(x => x.seconds);
    if (got.join() !== want.join()) err(`timers: ${lang} "${text}" gave [${got}], want [${want}]`);
  }
  const label = findTimers('Bake 25-30 minutes.', 'en')[0].label;
  if (label !== '25-30 minutes') err(`timers: label "${label}"`);
  for (const [s, want] of [[0, '0:00'], [59.2, '1:00'], [90, '1:30'], [1500, '25:00'], [5400, '1:30:00']]) {
    if (clock(s) !== want) err(`timers: clock(${s}) gave ${clock(s)}, want ${want}`);
  }
  for (const [m, want] of [[45, '45 min'], [60, '1 h'], [90, '1 h 30 min'], [480, '8 h']]) if (duration(m, 'h', 'min') !== want) err(`timers: duration(${m}) gave ${duration(m, 'h', 'min')}`);
  let steps = 0, n = 0;
  for (const r of recipes) r.steps.en.forEach((en, i) => {
    const a = findTimers(en, 'en').map(x => x.seconds), b = findTimers(r.steps.tr[i], 'tr').map(x => x.seconds);
    if (a.length) { steps++; n += a.length; }
    if ([...a].sort().join() !== [...b].sort().join()) warn(`${r.id} step ${i + 1}: EN and TR give different timers (EN ${a.map(clock).join(', ') || 'none'}; TR ${b.map(clock).join(', ') || 'none'})`);
  });
  console.log(`Cook mode: ${cases.length} parser cases; ${n} timers in ${steps} recipe steps`);
}

// 5. times: the page shows prep and cook minutes, so the steps must not take clearly longer.
// Soaking, chilling, marinating and rising go in the optional field "wait" (whole minutes, 480 = overnight).
// Each duration belongs to the last kitchen verb before it: a cooking verb or a waiting verb.
{
  const VERB = /(?<!\p{L})(?:(simmer|cook|bake|boil|roast|fry|saut[eé]|soften|grill|steam|poach|braise|stew|brown|toast|blanch)|(soak|chill|rest|cool|freeze|marinate|refrigerate|leave|set|stand|dry|rise|prove|salt|steep))(?:s|e?d|ing)?(?!\p{L})/giu;
  const timesOf = r => {
    let cook = 0, wait = 0, total = 0;                       // wait = longest single wait, total = all of them
    for (const step of r.steps.en) {
      let from = 0, stepCook = 0;
      for (const d of findTimers(step, 'en')) {
        const at = step.indexOf(d.label, from), verb = [...step.slice(0, at).matchAll(VERB)].at(-1);
        const other = /(?<!\p{L})or (?:bake|cook|roast|grill|fry)/iu.test(step.slice(from, at));   // "(or bake for 20 minutes)"
        from = at + d.label.length;
        if (other) continue;
        if (verb?.[1]) stepCook += d.seconds / 60; else if (verb?.[2]) { wait = Math.max(wait, d.seconds / 60); total += d.seconds / 60; }
      }
      cook = Math.max(cook, stepCook);
      const long = /for a day/i.test(step) ? 1440 : /overnight/i.test(step) ? 480 : 0;
      wait = Math.max(wait, long); total += long;
    }
    return { cook, wait, total };
  };
  const probe = timesOf({ steps: { en: ['Soak the beans overnight and simmer for about 60 minutes, until tender. Drain and cool.', 'Chill for 2 hours.'] } });
  if (probe.cook !== 60 || probe.wait !== 480 || probe.total !== 600) err(`times: self-test gave ${JSON.stringify(probe)}`);
  for (const r of recipes) {
    const { cook, wait, total } = timesOf(r);
    if (cook > r.cook + 5) warn(`${r.id}: one step cooks ${cook} min but cook time says ${r.cook} min`);
    if (r.wait && (r.wait < wait * 0.75 || r.wait > total * 1.25 + 30)) warn(`${r.id}: wait says ${r.wait} min but the steps wait ${wait === total ? wait : `${wait} to ${total}`} min`);
    if (!r.wait && wait >= 60) warn(`${r.id}: steps wait ${wait} min, add "wait": ${wait}`);
  }
}

// 6. coverage matrix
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
  for (const [f, ids] of Object.entries(hidden || {})) console.log(`${f} hides ${ids.length}: ${ids.join(', ')}`);
  console.log(`\n${recipes.length} recipes, ${Object.keys(ingredients).length} ingredients`);
  warnings.forEach(w => console.log('WARN  ' + w));
  errors.forEach(e => console.log('ERROR ' + e));
  console.log(errors.length ? `\n✗ ${errors.length} error(s)` : '\n✓ no errors');
  process.exit(errors.length ? 1 : 0);
}
