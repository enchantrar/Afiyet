// Copies the static web app into www/ for Capacitor (npm run build:app).
// Everything the browser needs ships inside the app, so it works offline.
import { cpSync, rmSync, mkdirSync, existsSync } from 'node:fs';

const OUT = 'www';
const INCLUDE = ['index.html', 'manifest.json', 'sw.js', 'css', 'js', 'data', 'icons', 'recipes.js'];

rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT);
for (const p of INCLUDE) {
  if (existsSync(p)) cpSync(p, `${OUT}/${p}`, { recursive: true });
}
console.log(`www/ ready: ${INCLUDE.filter(existsSync).join(', ')}`);
