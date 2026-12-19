// Usage: node build.mjs <batchDir> <cuisine> <outFile>
// Batch files export default [...] using r() from lib.mjs.
import { readdirSync, writeFileSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
const [dir, cuisine, out] = process.argv.slice(2);
const files = readdirSync(dir).filter(f => f.endsWith('.mjs')).sort();
let all = [];
for (const f of files) {
  const mod = await import(pathToFileURL(resolve(dir, f)).href);
  const tg = mod.tags || {};
  for (const x of mod.default) if (!tg[x.id]) console.warn('no tags: ' + x.id);
  all = all.concat(mod.default.map(x => ({ ...x, cuisine, tags: (tg[x.id] || '').split(',').filter(Boolean) })));
}
// reorder keys to the schema order
const order = ['id','cuisine','course','meals','nativeName','name','desc','serves','prep','cook','traits','tags','status','ingredients','steps','notes'];
all = all.map(r => Object.fromEntries(order.filter(k => r[k] !== undefined).map(k => [k, r[k]])));
const ids = new Set(); for (const r of all) { if (ids.has(r.id)) throw new Error('dup ' + r.id); ids.add(r.id); }
writeFileSync(out, JSON.stringify({ recipes: all }, null, 1) + '\n');
console.log(`${all.length} recipes -> ${out}`);
