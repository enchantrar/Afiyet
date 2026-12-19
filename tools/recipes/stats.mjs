// node stats.mjs <repoRoot> <cuisine>
import { readFileSync } from 'node:fs'; import { join } from 'node:path'; import { pathToFileURL } from 'node:url';
const [root, cuisine] = process.argv.slice(2);
const { createCatalogue } = await import(pathToFileURL(join(root, 'js/catalogue.js')).href);
const { MEDICAL, FILTERS } = await import(pathToFileURL(join(root, 'js/rules.js')).href);
const man = JSON.parse(readFileSync(join(root, 'data/manifest.json'), 'utf8'));
const ingredients = {}; for (const f of man.ingredients) Object.assign(ingredients, JSON.parse(readFileSync(join(root, 'data', f), 'utf8')));
delete ingredients._doc;
const recipes = man.recipes.flatMap(f => JSON.parse(readFileSync(join(root, 'data', f), 'utf8')).recipes).filter(r => r.cuisine === cuisine);
const cat = createCatalogue({ ingredients, recipes });
const modes = [['general', []], ...Object.keys(MEDICAL).map(m => [m, [MEDICAL[m]]]), ['Vegan', [FILTERS.Vegan]]];
console.log(`${cuisine}: ${recipes.length} recipes`);
console.log('mode'.padEnd(18) + 'total  B:S/M/D        LD:S/M/D');
for (const [m, rules] of modes) {
  const fit = recipes.filter(r => cat.violations(cat.adapt(r, rules), rules).length === 0);
  const c = (meal, course) => fit.filter(r => r.course === course && r.meals.some(x => meal.includes(x))).length;
  console.log(m.padEnd(18) + String(fit.length).padEnd(7) + `${c(['breakfast'],'starter')}/${c(['breakfast'],'main')}/${c(['breakfast'],'dessert')}`.padEnd(15) + `${c(['lunch','dinner'],'starter')}/${c(['lunch','dinner'],'main')}/${c(['lunch','dinner'],'dessert')}`);
}
