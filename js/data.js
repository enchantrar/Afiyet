/* Catalogue data loading. Works the same on the website, in a Capacitor app and in a
   plain file preview:
   - the bundled copy (data/ next to index.html, relative paths) is always the base, so
     the app works offline from first launch and never needs a server;
   - optional remote updates: if REMOTE_BASE is set, a newer data/manifest.json there
     (higher "version") is downloaded in the background, kept in the Cache API, and used
     from the next start (or right away through onUpdate).
   No service worker is required for any of this. */

// Hosted site that publishes recipe drops, with trailing slash, e.g. 'https://afiyet.example/'.
// Empty = bundled data only. The only host-specific value in the app.
export const REMOTE_BASE = '';

const CACHE = 'afiyet-data';
const hasCache = typeof caches !== 'undefined';

async function getJSON(url, init) {
  const r = await fetch(url, init);
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  return r.json();
}

async function loadFiles(base, manifest, fetchFile = u => getJSON(u)) {
  const get = f => fetchFile(base + f);
  const [ing, rec] = await Promise.all([manifest.ingredients, manifest.recipes].map(fs => Promise.all(fs.map(get))));
  const ingredients = Object.assign({}, ...ing);
  delete ingredients._doc;
  return { version: manifest.version || 0, ingredients, recipes: rec.flatMap(p => p.recipes) };
}

/* A previously downloaded remote drop, if it is newer than the bundled data. */
async function loadCachedRemote(minVersion) {
  if (!hasCache || !REMOTE_BASE) return null;
  try {
    const cache = await caches.open(CACHE);
    const m = await cache.match(REMOTE_BASE + 'data/manifest.json');
    if (!m) return null;
    const manifest = await m.json();
    if (!(manifest.version > minVersion)) return null;
    return await loadFiles(REMOTE_BASE + 'data/', manifest, async u => {
      const hit = await cache.match(u);
      if (!hit) throw new Error('incomplete cached drop: ' + u);
      return hit.json();
    });
  } catch { return null; }
}

/* Download a newer remote drop. All files are fetched before anything is stored, so a
   half-finished download never replaces working data. */
async function fetchRemote(currentVersion) {
  if (!REMOTE_BASE) return null;
  const base = REMOTE_BASE + 'data/';
  const manifest = await getJSON(base + 'manifest.json', { cache: 'no-store' });
  if (!(manifest.version > currentVersion)) return null;
  const files = [...manifest.ingredients, ...manifest.recipes];
  const bodies = await Promise.all(files.map(f => fetch(base + f, { cache: 'no-store' }).then(r => { if (!r.ok) throw new Error(f); return r.text(); })));
  const parsed = bodies.map(b => JSON.parse(b));
  if (hasCache) {
    const cache = await caches.open(CACHE);
    await Promise.all(files.map((f, i) => cache.put(base + f, new Response(bodies[i], { headers: { 'Content-Type': 'application/json' } }))));
    await cache.put(base + 'manifest.json', new Response(JSON.stringify(manifest), { headers: { 'Content-Type': 'application/json' } }));
  }
  const n = manifest.ingredients.length;
  const ingredients = Object.assign({}, ...parsed.slice(0, n));
  delete ingredients._doc;
  return { version: manifest.version, ingredients, recipes: parsed.slice(n).flatMap(p => p.recipes) };
}

/* Returns the best data available now; calls onUpdate(data) later if a newer drop arrives. */
export async function loadCatalogueData(onUpdate) {
  const manifest = await getJSON('data/manifest.json');
  const bundledVersion = manifest.version || 0;
  const data = (await loadCachedRemote(bundledVersion)) || (await loadFiles('data/', manifest));
  fetchRemote(data.version).then(d => d && onUpdate?.(d)).catch(() => { /* offline or no drop: keep what we have */ });
  return data;
}
