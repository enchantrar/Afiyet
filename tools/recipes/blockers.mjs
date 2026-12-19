// Recipes kept out of a medical mode by ONE ingredient used in a small amount.
import { readFileSync } from 'node:fs'; import { join } from 'node:path'; import { pathToFileURL } from 'node:url';
const root = process.argv[2];
const { createCatalogue } = await import(pathToFileURL(join(root, 'js/catalogue.js')).href);
const { MEDICAL } = await import(pathToFileURL(join(root, 'js/rules.js')).href);
const man = JSON.parse(readFileSync(join(root, 'data/manifest.json'), 'utf8'));
const ingredients = {}; for (const f of man.ingredients) Object.assign(ingredients, JSON.parse(readFileSync(join(root, 'data', f), 'utf8'))); delete ingredients._doc;
const recipes = man.recipes.flatMap(f => JSON.parse(readFileSync(join(root, 'data', f), 'utf8')).recipes);
const cat = createCatalogue({ ingredients, recipes });
const small = ([, n, u]) => u === 'tsp' || u === 'pinch' || (u === 'tbsp' && n <= 2) || (u === 'g' && n <= 40);
const out = {};
for (const r of recipes) for (const [m, rule] of Object.entries(MEDICAL)) {
  const v = cat.violations(cat.adapt(r, [rule]), [rule]); if (!v.length || v.some(x => x.trait)) continue;
  const ids = [...new Set(v.map(x => x.ingredient))]; if (ids.length !== 1) continue;
  const line = r.ingredients.find(l => l[0] === ids[0]); if (!small(line)) continue;
  (out[r.id + ' :: ' + line[0] + ' ' + line[1] + ' ' + line[2]] ??= []).push(m);
}
for (const [k, v] of Object.entries(out)) console.log(k, '->', v.join(','));
