// node review-data.mjs <repoRoot> <outFile>
import { readFileSync, writeFileSync } from 'node:fs'; import { join } from 'node:path'; import { pathToFileURL } from 'node:url';
const [root, out] = process.argv.slice(2);
const { createCatalogue } = await import(pathToFileURL(join(root, 'js/catalogue.js')).href);
const { MEDICAL, FILTERS } = await import(pathToFileURL(join(root, 'js/rules.js')).href);
const man = JSON.parse(readFileSync(join(root, 'data/manifest.json'), 'utf8'));
const ingredients = {}; for (const f of man.ingredients) Object.assign(ingredients, JSON.parse(readFileSync(join(root, 'data', f), 'utf8')));
delete ingredients._doc;
const recipes = man.recipes.flatMap(f => JSON.parse(readFileSync(join(root, 'data', f), 'utf8')).recipes.map(r => ({ ...r, _file: f })));
const cat = createCatalogue({ ingredients, recipes });
const modes = { chemo: MEDICAL.chemo, hypoglycemia: MEDICAL.hypoglycemia, diabetes: MEDICAL.diabetes, heart: MEDICAL.heart, gout: MEDICAL.gout, tuberculosis: MEDICAL.tuberculosis, hashimoto: MEDICAL['goiter-hashimoto'], iodine: MEDICAL['goiter-iodine'], Vegan: FILTERS.Vegan, Vegetarian: FILTERS.Vegetarian, Pescetarian: FILTERS.Pescetarian, Keto: FILTERS.Keto, 'Glucose-free': FILTERS['Glucose-free'], 'Gluten-free': FILTERS['Gluten-free'], 'Lactose-free': FILTERS['Lactose-free'] };
const line = (l, r, lang) => cat.line(l, r, r.serves, lang) + (l[3] === 'raw' ? (lang === 'en' ? ' (raw)' : ' (çiğ)') : '');
const data = recipes.map(r => ({
  id: r.id, cuisine: r.cuisine, course: r.course, meals: r.meals, serves: r.serves, prep: r.prep, cook: r.cook,
  native: r.nativeName, name: r.name, desc: r.desc, tags: r.tags || [], fried: (r.traits || []).includes('fried'),
  diets: Object.entries(modes).filter(([, rule]) => cat.violations(cat.adapt(r, [rule]), [rule]).length === 0).map(([k]) => k),
  ing: { en: r.ingredients.map(l => line(l, r, 'en')), tr: r.ingredients.map(l => line(l, r, 'tr')) },
  steps: r.steps, notes: r.notes || null, older: ['recipes.json','recipes/from-recipes-js.json'].includes(r._file)
}));
writeFileSync(out, JSON.stringify(data));
console.log(data.length, 'recipes', (JSON.stringify(data).length / 1024 | 0) + ' KB');
