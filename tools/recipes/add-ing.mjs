// node add-ing.mjs <json file with {id:{en,one?,tr,tags}}>  -> merges into data/ingredients-extra.json (refuses duplicates)
import { readFileSync, writeFileSync } from 'node:fs';
const p = 'data/ingredients-extra.json';
const d = JSON.parse(readFileSync(p, 'utf8'));
const base = JSON.parse(readFileSync('data/ingredients.json', 'utf8'));
const add = JSON.parse(readFileSync(process.argv[2], 'utf8'));
for (const [k, v] of Object.entries(add)) { if (d[k] || base[k]) { console.log('skip existing', k); continue; } d[k] = v; }
const out = '{\n' + Object.entries(d).map(([k, v]) => '  ' + JSON.stringify(k) + ': ' + JSON.stringify(v).replace(/,"/g, ', "').replace(/":/g, '": ')).join(',\n') + '\n}\n';
JSON.parse(out); writeFileSync(p, out); console.log(Object.keys(add).length, 'processed');
