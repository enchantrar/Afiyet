/* Catalogue engine: pure functions over the recipe data, no DOM.
   ctx = { cuisine, meal, filters: string[], medical: string|null, serves }
   Used by the app (js/app.js) and by the checker (tools/check-catalogue.mjs). */
import { FILTERS, MEDICAL, UNITS } from './rules.js';

export const COURSES = ['starter', 'main', 'dessert'];

export function createCatalogue({ ingredients, recipes }, rng = Math.random) {
  const byId = new Map(recipes.map(r => [r.id, r]));

  const rulesFor = ctx => [
    ...(ctx.filters || []).map(f => FILTERS[f]).filter(Boolean),
    ...(ctx.medical && MEDICAL[ctx.medical] ? [MEDICAL[ctx.medical]] : [])
  ];

  /* Every reason a recipe breaks the given rules: [{ ingredient, tag }] or [{ trait }]. */
  function violations(recipe, rules) {
    const out = [];
    for (const rule of rules) {
      for (const [id, , , flag] of recipe.ingredients) {
        const tags = ingredients[id]?.tags || [];
        if (rule.allow?.some(t => tags.includes(t))) continue;
        for (const t of tags) {
          if (rule.forbid?.includes(t) || (flag === 'raw' && rule.forbidRaw?.includes(t))) out.push({ ingredient: id, tag: t });
        }
      }
      for (const trait of recipe.traits || []) if (rule.forbidTraits?.includes(trait)) out.push({ trait });
    }
    return out;
  }

  const fits = (r, ctx, rules = rulesFor(ctx)) =>
    r.cuisine === ctx.cuisine && r.meals.includes(ctx.meal) && violations(r, rules).length === 0;

  function candidates(ctx, course) {
    const rules = rulesFor(ctx);
    return recipes.filter(r => r.course === course && fits(r, ctx, rules));
  }

  /* Courses with no fitting recipe, e.g. ['dessert']; empty array = a menu can be built. */
  const missingCourses = ctx => COURSES.filter(c => candidates(ctx, c).length === 0);

  const shuffle = arr => {
    const a = [...arr];
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  };

  /* One menu; prefers dishes not in `recent` (ids), falls back to repeats when the pool is small. */
  function pickMenu(ctx, recent = []) {
    const menu = {};
    for (const c of COURSES) {
      const pool = candidates(ctx, c);
      if (!pool.length) return null;
      const fresh = pool.filter(r => !recent.includes(r.id));
      menu[c] = shuffle(fresh.length ? fresh : pool)[0].id;
    }
    return menu;
  }

  /* Seven menus. Locked days are kept; other days cycle through shuffled pools so repeats
     only happen once every fitting dish has been used. */
  function pickWeek(ctx, oldDays = []) {
    const pools = {};
    for (const c of COURSES) {
      const pool = candidates(ctx, c);
      if (!pool.length) return null;
      const lockedIds = new Set(oldDays.filter(d => d?.locked).map(d => d.menu[c]));
      const free = pool.filter(r => !lockedIds.has(r.id));
      pools[c] = shuffle(free.length ? free : pool).map(r => r.id);
    }
    let n = 0;
    return Array.from({ length: 7 }, (_, i) => {
      if (oldDays[i]?.locked) return oldDays[i];
      const menu = {};
      for (const c of COURSES) menu[c] = pools[c][n % pools[c].length];
      n++;
      return { menu, locked: false };
    });
  }

  /* One ingredient line as display text, scaled to `serves`:
     EN "1 egg", "4 eggs", "½ bunch fresh dill", "2 cloves garlic", "salt (to taste)"
     TR "1 yumurta", "4 yumurta", "½ demet taze dereotu", "tuz (göz kararı)" */
  const FRACTIONS = { 0.25: '¼', 0.5: '½', 0.75: '¾' };
  function number(v) {
    const whole = Math.floor(v), frac = Math.round((v - whole) * 100) / 100;
    if (FRACTIONS[frac]) return (whole || '') + FRACTIONS[frac];
    return String(Math.round(v * 100) / 100);
  }
  function line(l, recipe, serves, lang) {
    const [id, n, unit] = l;
    const ing = ingredients[id] || { en: id, tr: id };
    const u = UNITS[unit] || { en: unit, tr: unit, step: 1 };
    if (n == null || !u.step) return `${ing[lang]} (${u[lang]})`;
    const v = Math.max(u.step, Math.round(n * serves / recipe.serves / u.step) * u.step);
    if (lang !== 'en') return [number(v), u[lang], ing[lang]].filter(Boolean).join(' ');
    const name = unit === 'pc' && v <= 1 ? ing.one || ing.en : ing.en;
    const unitWord = v > 1 && u.many ? u.many : u.en;
    return [number(v), unitWord, name].filter(Boolean).join(' ');
  }

  /* Combined shopping list for several recipes; same ingredient + unit are summed. Staples skipped. */
  function shoppingList(ids, serves, lang) {
    const acc = new Map();
    for (const id of ids) {
      const r = byId.get(id);
      if (!r) continue;
      for (const [ing, n, unit] of r.ingredients) {
        if (ingredients[ing]?.tags.includes('staple')) continue;
        const key = ing + '|' + unit, prev = acc.get(key);
        const scaled = n == null ? null : n * serves / r.serves;
        acc.set(key, [ing, prev && (prev[1] == null || scaled == null) ? null : (prev?.[1] || 0) + scaled, unit]);
      }
    }
    return [...acc.values()].map(l => line(l, { serves: 1 }, 1, lang));
  }

  return { byId, recipes, ingredients, rulesFor, violations, fits, candidates, missingCourses, pickMenu, pickWeek, line, shoppingList };
}
