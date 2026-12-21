#!/usr/bin/env node
/* Tests js/profile.js and js/photo.js in headless Chrome:   node tools/test-profile.mjs
   Own static server, own Chrome with a throwaway profile, both stopped at the end. No packages. CHROME=path picks a browser.
   tools/fixtures/gps-rotated.jpg is a 2400x1200 JPEG made for this test, with GPS, date, camera, XMP and a comment, stored
   lying on its side (rotation mark 6), four colours in the corners. */
import { createServer } from 'node:http';
import { readFile, rm } from 'node:fs/promises';
import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join, dirname, extname, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { FILTERS, MEDICAL } from '../js/rules.js';
import { CUISINES } from '../js/i18n.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const CHROME = process.env.CHROME || ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].find(existsSync);
if (!CHROME) { console.error('Chrome not found, set CHROME=path'); process.exit(1); }

const requests = [];
const server = createServer(async (req, res) => {
  requests.push(req.method + ' ' + req.url);
  const p = normalize(new URL(req.url, 'http://x').pathname).replace(/^[\\/]+/, '');
  if (p === 'blank') return res.writeHead(200, { 'Content-Type': 'text/html' }).end('<!DOCTYPE html><title>test</title>');
  try { const body = await readFile(join(root, p)); res.writeHead(200, { 'Content-Type': { '.js': 'text/javascript', '.jpg': 'image/jpeg' }[extname(p)] || 'application/octet-stream' }).end(body); } catch { res.writeHead(404).end(); }
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const PAGE = `http://127.0.0.1:${server.address().port}/blank`;
const sleep = ms => new Promise(r => setTimeout(r, ms));

const profile = mkdtempSync(join(tmpdir(), 'afiyet-profile-test-'));
const chrome = spawn(CHROME, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
const wsUrl = await new Promise((ok, no) => {
  let buf = '';
  chrome.stderr.on('data', d => { buf += d; const m = buf.match(/DevTools listening on (ws:\S+)/); if (m) ok(m[1]); });
  setTimeout(() => no(new Error('Chrome did not start')), 20000).unref();
});
const ws = new WebSocket(wsUrl);
await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no; });
let nextId = 0;
const waiting = new Map();
ws.onmessage = e => { const m = JSON.parse(e.data), w = m.id && waiting.get(m.id); if (w) { waiting.delete(m.id); m.error ? w.no(new Error(m.error.message)) : w.ok(m.result); } };
const send = (method, params = {}, sessionId) => new Promise((ok, no) => {
  const id = ++nextId;
  setTimeout(() => { if (waiting.delete(id)) no(new Error('Chrome did not answer ' + method)); }, 60000).unref();
  waiting.set(id, { ok, no }); ws.send(JSON.stringify({ id, method, params, sessionId }));
});

/* Runs fn inside a fresh page with its own storage. `on` turns the community flag on, `before` runs before the page.
   Inside: P = profile.js, F = photo.js, plus the helpers below. */
const HELPERS = `
  const P = await import('/js/profile.js'), F = await import('/js/photo.js');
  const fixture = async (name = 'photo.jpg') => new File([await (await fetch('/tools/fixtures/gps-rotated.jpg')).arrayBuffer()], name, { type: 'image/jpeg' });
  const bytes = async b => [...new Uint8Array(await b.arrayBuffer())];
  const picture = (w, h, type, draw) => new Promise(r => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw?.(c.getContext('2d')); c.toBlob(r, type); });
  const TASTE = 'afiyet_taste', PROFILE = 'afiyet_profile';
  const photoCount = () => new Promise(r => { const o = indexedDB.open('afiyet-photos', 1); o.onupgradeneeded = () => o.result.createObjectStore('photos'); o.onsuccess = () => { const q = o.result.transaction('photos').objectStore('photos').count(); q.onsuccess = () => { o.result.close(); r(q.result); }; }; });`;
async function openPage({ on = true, before = '', url = PAGE } = {}) {
  const { browserContextId } = await send('Target.createBrowserContext');
  const { targetId } = await send('Target.createTarget', { url: 'about:blank', browserContextId });
  const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
  await send('Page.enable', {}, sessionId);
  await send('Page.addScriptToEvaluateOnNewDocument', { source: (on ? 'globalThis.__AFIYET_TEST_COMMUNITY__ = true;' : '') + before }, sessionId);
  const load = async () => {
    await send('Page.navigate', { url }, sessionId);
    for (let i = 0; i < 100; i++) { const r = await send('Runtime.evaluate', { expression: `document.title === 'test' && document.readyState === 'complete'`, returnByValue: true }, sessionId).catch(() => null); if (r?.result.value) return; await sleep(50); }
    throw new Error('page not ready');
  };
  await load();
  return {
    load,
    async run(fn, arg) {
      const r = await send('Runtime.evaluate', { expression: `(async () => { ${HELPERS}\n return (${fn})(${JSON.stringify(arg) ?? ''}); })()`, awaitPromise: true, returnByValue: true }, sessionId);
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
      return r.result.value;
    },
    close: () => send('Target.disposeBrowserContext', { browserContextId })
  };
}

let passed = 0, failed = 0, group = '';
const check = (name, ok, detail = '') => { if (ok) passed++; else { failed++; console.log(`FAIL  ${group}: ${name} ${typeof detail === 'string' ? detail : JSON.stringify(detail)}`); } };
const same = (name, got, want) => check(name, JSON.stringify(got) === JSON.stringify(want), `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
async function test(name, opts, body) {
  group = name;
  const n = passed, f = failed;
  let page;
  try { page = await openPage(opts); await body(page); } catch (e) { check('ran to the end', false, e.message); }
  await page?.close().catch(() => {});
  console.log(`${failed === f ? 'ok  ' : 'FAIL'}  ${name}: ${passed - n} passed`);
}

/* Every metadata block of a JPEG, read here without help from the app code. */
function jpegBlocks(b) {
  const out = [];
  for (let i = 2; i < b.length && b[i] === 0xFF;) {
    const m = b[i + 1], len = b[i + 2] * 256 + b[i + 3];
    if (m === 0xDA) break;
    if (m === 0xFE) out.push('COM'); else if (m >= 0xE1 && m <= 0xEF) out.push('APP' + (m - 0xE0));
    i += 2 + len;
  }
  return out;
}
const SECRETS = ['Exif', 'GPS', 'AfiyetTestCam', 'Model-GPS-1', '2026:12:21', 'secret-xmp', 'secret-comment', 'adobe:ns'];
const secretsIn = b => { const s = Buffer.from(b).toString('latin1'); return SECRETS.filter(x => s.includes(x)); };

/* Any trace of a diet in what leaves the device. */
const DIET_WORDS = [...Object.keys(FILTERS), ...Object.keys(MEDICAL), 'diet', 'medical', 'filters'];
const dietIn = x => DIET_WORDS.filter(w => JSON.stringify(x).toLowerCase().includes(w.toLowerCase()));

try {
  // ---------- the flag ----------
  const source = readFileSync(join(root, 'js/profile.js'), 'utf8');
  group = 'flag';
  check('shipped as false', /export const COMMUNITY = false;/.test(source));
  const trap = `try { localStorage.COMMUNITY = 'true'; localStorage.__AFIYET_TEST_COMMUNITY__ = 'true'; sessionStorage.__AFIYET_TEST_COMMUNITY__ = 'true';
    localStorage.afiyet_profile = JSON.stringify({ nickname: 'Old', reviews: [{ recipe: 'a', stars: 5 }], COMMUNITY: true });
    localStorage.afiyet_taste = JSON.stringify({ showDiets: true, showCuisines: true, menus: 9, diets: { chemo: 9 } }); } catch {}
    globalThis.__AFIYET_TEST_COMMUNITY__ = 'true'; globalThis.COMMUNITY = true;`;
  await test('flag off hides everything', { on: false, before: trap, url: PAGE + '?community=1&COMMUNITY=true&__AFIYET_TEST_COMMUNITY__=true#community' }, async p => {
    same('nothing is shown or saved', await p.run(async () => [P.communityOn(), P.getNickname(), P.setNickname('Ada'), P.myReviews(), P.myReview('a'), await P.reviewPhoto('a'), await P.saveReview('b', { stars: 5 }),
      P.getPrivacy(), P.setPrivacy('keepChart', true), P.countMenu({ cuisine: 'Turkish' }), P.tasteChart('diets').total, P.publicProfile()]),
    [false, '', { ok: false, code: 'community-off' }, [], null, null, { ok: false, code: 'community-off' },
      { keepChart: false, showCuisines: false, showDiets: false }, { ok: false, code: 'community-off' }, false, 0, null]);
    same('deleting still works', await p.run(async () => [await P.deleteProfile(), localStorage.getItem(PROFILE), localStorage.getItem(TASTE)]), [{ ok: true }, null, null]);
  });

  // ---------- profile and reviews ----------
  await test('nickname', {}, async p => {
    same('rules', await p.run(async () => [P.getNickname(), P.publicProfile(), P.setNickname('   '), P.setNickname('x'.repeat(25)), P.setNickname('  Çiğdem \n  Ş. '), P.getNickname(), P.setNickname('a\u202Eb').nickname, P.setNickname('👩‍🍳'.repeat(4)).ok]),
      ['', null, { ok: false, code: 'nickname-empty' }, { ok: false, code: 'nickname-long' }, { ok: true, nickname: 'Çiğdem Ş.' }, 'Çiğdem Ş.', 'a b', true]);
  });
  await test('reviews', {}, async p => {
    same('needs a nickname', await p.run(async () => P.saveReview('tr-piyaz', { stars: 4 })), { ok: false, code: 'no-nickname' });
    same('bad input', await p.run(async () => { P.setNickname('Ada'); const out = []; for (const a of [['tr-piyaz', { stars: 0 }], ['tr-piyaz', { stars: 6 }], ['tr-piyaz', { stars: '5' }], ['tr-piyaz'], ['', { stars: 5 }], ['a b', { stars: 5 }], ['tr-piyaz', { stars: 5, comment: 'x'.repeat(501) }]]) out.push((await P.saveReview(...a)).code); return [out, P.myReviews()]; }),
      [['no-stars', 'no-stars', 'no-stars', 'no-stars', 'no-recipe', 'no-recipe', 'comment-long'], []]);
    same('add, newest first', await p.run(async () => { await P.saveReview('tr-piyaz', { stars: 4, tags: ['again', 'nonsense', 'easy'], comment: ' Good \n\n <b>beans</b> ' }); await P.saveReview('__proto__', { stars: 1 }); return P.myReviews(); }),
      [{ recipe: '__proto__', stars: 1, tags: [], comment: '', hasPhoto: false }, { recipe: 'tr-piyaz', stars: 4, tags: ['easy', 'again'], comment: 'Good \n\n <b>beans</b>', hasPhoto: false }]);
    await p.load();
    same('edit after a reload', await p.run(async () => { await P.saveReview('tr-piyaz', { stars: 2, comment: 'Less salt' }); return [P.myReviews().length, P.myReview('tr-piyaz')]; }), [2, { recipe: 'tr-piyaz', stars: 2, tags: [], comment: 'Less salt', hasPhoto: false }]);
    same('delete', await p.run(async () => [await P.deleteReview('tr-piyaz'), await P.deleteReview('tr-piyaz'), P.myReview('tr-piyaz'), P.myReviews().length]), [{ ok: true }, { ok: true }, null, 1]);
  });
  await test('a review never holds the diet', {}, async p => {
    const r = await p.run(async () => {
      P.setNickname('Ada'); P.setPrivacy('keepChart', true); P.countMenu({ cuisine: 'Turkish', meal: 'dinner', filters: ['Vegan'], medical: 'chemo' });
      await P.saveReview('tr-piyaz', { stars: 5, tags: ['easy', 'chemo', 'Vegan'], comment: 'Nice', diet: 'chemo', medical: 'chemo', filters: ['Vegan'], ctx: { medical: 'chemo' } });
      const stored = localStorage[PROFILE], x = JSON.parse(stored);
      x.medical = 'chemo'; x.reviews[0].medical = 'chemo'; x.reviews[0].tags.push('chemo'); localStorage[PROFILE] = JSON.stringify(x);   // put there by hand or an older version
      return { stored, shown: P.myReviews(), out: P.publicProfile() };
    });
    same('stored', dietIn(r.stored), []); same('shown', dietIn(r.shown), []); same('public', dietIn(r.out), []);
    same('public review fields', Object.keys(r.out.reviews[0]), ['recipe', 'stars', 'tags', 'comment', 'hasPhoto']);
  });

  // ---------- privacy ----------
  const OFF = { keepChart: false, showCuisines: false, showDiets: false };
  await test('switches', {}, async p => {
    same('all off at first, nothing counted', await p.run(async () => [P.getPrivacy(), P.countMenu({ cuisine: 'Turkish', meal: 'dinner', filters: [], medical: 'chemo' }), localStorage.getItem(TASTE), P.tasteChart('cuisines').reason]), [OFF, false, null, 'off']);
    same('no sharing without the chart', await p.run(async () => [P.setPrivacy('showCuisines', true), P.setPrivacy('showDiets', true), P.setPrivacy('nonsense', true), P.getPrivacy()]), [{ ok: false, code: 'chart-off' }, { ok: false, code: 'chart-off' }, { ok: false, code: 'unknown-switch' }, OFF]);
    same('chart on leaves sharing off', await p.run(async () => { P.setNickname('Ada'); P.setPrivacy('keepChart', true); P.countMenu({ cuisine: 'Turkish', meal: 'dinner', filters: ['Vegan'], medical: 'chemo' }); return [P.getPrivacy(), P.publicProfile()]; }), [{ ...OFF, keepChart: true }, { nickname: 'Ada', reviews: [] }]);
    const c = await p.run(async () => { P.setPrivacy('showCuisines', true); return [P.getPrivacy(), P.publicProfile()]; });
    same('cuisines alone', c[0], { keepChart: true, showCuisines: true, showDiets: false });
    same('cuisines without a trace of diets', [Object.keys(c[1]), dietIn(c[1])], [['nickname', 'reviews', 'cuisines'], []]);
    const d = await p.run(async () => { P.setPrivacy('showCuisines', false); P.setPrivacy('showDiets', true); return P.publicProfile(); });
    same('diets alone', [Object.keys(d), d.diets.filter(x => x.count)], [['nickname', 'reviews', 'diets'], [{ key: 'chemo', kind: 'medical', count: 1 }, { key: 'Vegan', kind: 'filter', count: 1 }]]);
    same('diets off again', await p.run(async () => { P.setPrivacy('showDiets', 'yes'); return Object.keys(P.publicProfile()); }), ['nickname', 'reviews']);
    same('chart on twice keeps the counts', await p.run(async () => { P.setPrivacy('keepChart', true); return P.tasteChart('cuisines').total; }), 1);
    same('off deletes counts and sharing', await p.run(async () => { P.setPrivacy('showCuisines', true); P.setPrivacy('showDiets', true); return [P.setPrivacy('keepChart', false), P.getPrivacy(), localStorage.getItem(TASTE), P.tasteChart('diets').total, Object.keys(P.publicProfile())]; }), [{ ok: true }, OFF, null, 0, ['nickname', 'reviews']]);
    same('on again: empty, sharing still off', await p.run(async () => { P.setPrivacy('keepChart', true); return [P.getPrivacy(), P.tasteChart('cuisines').total, P.tasteChart('diets').total]; }), [{ ...OFF, keepChart: true }, 0, 0]);
    same('no nickname, nothing public', await p.run(async () => { P.setPrivacy('showDiets', true); await P.deleteProfile(); return [P.publicProfile(), P.getPrivacy(), localStorage.length]; }), [null, OFF, 0]);
  });

  // ---------- counting ----------
  await test('what counts as a menu', {}, async p => {
    const TR = { cuisine: 'Turkish', meal: 'dinner', filters: [], medical: null };
    same('once per choice', await p.run(async TR => { P.setPrivacy('keepChart', true); return [P.countMenu(TR), P.countMenu(TR), P.countMenu({ ...TR, serves: 6, flavours: ['soup'] }), P.countMenu({ ...TR, meal: 'lunch' }), P.countMenu({ ...TR, cuisine: 'French' }), P.tasteChart('cuisines').total]; }, TR), [true, false, false, true, true, 3]);
    await p.load();
    same('a reload does not count', await p.run(async TR => [P.countMenu({ ...TR, cuisine: 'French' }), P.tasteChart('cuisines').total], TR), [false, 3]);
    same('the same choice later counts', await p.run(async TR => { const now = Date.now; Date.now = () => now() + 31 * 60000; const r = P.countMenu({ ...TR, cuisine: 'French' }); Date.now = now; return [r, P.tasteChart('cuisines').total]; }, TR), [true, 4]);
    same('filter order does not matter', await p.run(async TR => [P.countMenu({ ...TR, filters: ['Vegan', 'Keto'] }), P.countMenu({ ...TR, filters: ['Keto', 'Vegan'] })], TR), [true, false]);
    same('mixed week counts the diet only', await p.run(async () => { const a = P.tasteChart('cuisines').total, b = P.tasteChart('diets').total; P.countMenu({ meal: 'dinner', filters: [], medical: 'heart' }); return [P.tasteChart('cuisines').total - a, P.tasteChart('diets').total - b]; }), [0, 1]);
    same('unknown names are not counted as "no diet"', await p.run(async () => { const n = () => P.tasteChart('diets').rows[0].count, a = n(); P.countMenu({ cuisine: '__proto__', medical: 'made-up' }); P.countMenu(); return n() - a; }), 1);
  });
  await test('chart rows', {}, async p => {
    const r = await p.run(async () => {
      P.setPrivacy('keepChart', true);
      const out = { empty: P.tasteChart('cuisines') }, ctx = (cuisine, medical, meal = 'dinner') => ({ cuisine, meal, filters: [], medical });
      P.countMenu(ctx('Turkish', 'chemo')); P.countMenu(ctx('French', 'chemo')); P.countMenu(ctx('Indian', 'chemo')); out.few = P.tasteChart('cuisines').reason;
      P.countMenu(ctx('Turkish', 'chemo')); P.countMenu(ctx('French', 'chemo')); out.cuisines = P.tasteChart('cuisines'); out.oneDiet = P.tasteChart('diets');
      P.countMenu(ctx('Turkish', 'heart')); P.countMenu(ctx('Turkish', null)); out.diets = P.tasteChart('diets');
      return out;
    });
    same('all cuisines of the app', r.cuisines.rows.map(x => x.key), CUISINES.map(([k]) => k));
    same('all diets of the app', r.diets.rows.map(x => x.key).sort(), ['none', ...Object.keys(FILTERS), ...Object.keys(MEDICAL)].sort());
    same('empty', [r.empty.on, r.empty.ready, r.empty.reason], [true, false, 'empty']);
    same('too few menus', r.few, 'few-menus');
    same('ready', [r.cuisines.ready, r.cuisines.reason, r.cuisines.total, r.cuisines.max, r.cuisines.axes.length], [true, null, 5, 2, CUISINES.length]);
    same('one diet is no spider chart', [r.oneDiet.ready, r.oneDiet.reason, r.oneDiet.total], [false, 'few-kinds', 5]);
    same('three diets are', [r.diets.ready, r.diets.axes], [true, [{ key: 'none', kind: 'none', count: 1 }, { key: 'chemo', kind: 'medical', count: 5 }, { key: 'heart', kind: 'medical', count: 1 }]]);
  });

  // ---------- photo ----------
  const original = [...readFileSync(join(root, 'tools/fixtures/gps-rotated.jpg'))];
  await test('photo cleaning', {}, async p => {
    same('the test photo really has the data', [secretsIn(original).length, jpegBlocks(original)], [SECRETS.length, ['APP1', 'APP1', 'COM']]);
    const r = await p.run(async () => {
      const x = await F.preparePhoto(await fixture()), bmp = await createImageBitmap(x.blob), c = document.createElement('canvas');
      c.width = bmp.width; c.height = bmp.height; const g = c.getContext('2d'); g.drawImage(bmp, 0, 0);
      const at = (fx, fy) => [...g.getImageData(c.width * fx, c.height * fy, 1, 1).data].slice(0, 3);
      return { ok: x.ok, w: x.width, h: x.height, bw: bmp.width, bh: bmp.height, type: x.blob.type, name: x.blob.name ?? null, bytes: await bytes(x.blob), corners: [at(.25, .25), at(.75, .25), at(.25, .75), at(.75, .75)] };
    });
    same('no place, time, camera or comment left', [secretsIn(r.bytes), jpegBlocks(r.bytes).filter(x => x !== 'APP2')], [[], []]);
    same('turned upright and shrunk', [r.w, r.h, r.bw, r.bh], [800, 1600, 800, 1600]);
    const near = (a, b) => a.every((v, i) => Math.abs(v - b[i]) < 25);
    check('colours in the right corners', near(r.corners[0], [40, 70, 210]) && near(r.corners[1], [220, 30, 30]) && near(r.corners[2], [245, 210, 40]) && near(r.corners[3], [30, 160, 60]), r.corners);
    same('type, no name', [r.type, r.name], ['image/jpeg', null]);
    same('small photo keeps its size, clear parts become white', await p.run(async () => { const x = await F.preparePhoto(await picture(300, 200, 'image/png')), b = await createImageBitmap(x.blob), c = document.createElement('canvas'), g = c.getContext('2d'); g.drawImage(b, 0, 0); return [x.width, x.height, x.blob.type, g.getImageData(9, 9, 1, 1).data[0] > 250]; }), [300, 200, 'image/jpeg', true]);
    same('webp too', await p.run(async () => { const x = await F.preparePhoto(await picture(2000, 500, 'image/webp')); return [x.ok, x.width, x.height]; }), [true, 1600, 400]);
  });
  await test('photo errors', {}, async p => {
    same('codes', await p.run(async () => {
      const code = async (parts, type = 'image/jpeg') => (await F.preparePhoto(parts && new File(parts, 'x.jpg', { type }))).code, jpg = await fixture();
      const heic = new Uint8Array([0, 0, 0, 24, ...'ftypheic'].map(x => (typeof x === 'string' ? x.charCodeAt(0) : x)));
      const wide = await picture(16000, 5200, 'image/jpeg');
      return { none: await code(null), text: await code(['hello, not a picture']), svg: await code(['<svg xmlns="http://www.w3.org/2000/svg"/>'], 'image/svg+xml'), empty: await code([]), string: (await F.preparePhoto('x')).code,
        broken: await code([jpg.slice(0, 300)]), heic: await code([heic, new Uint8Array(500)]), heavy: await code([jpg, new Uint8Array(31 * 1024 * 1024)]), pixels: wide ? await code([wide]) : 'no test picture' };
    }), { none: 'no-file', text: 'not-image', svg: 'not-image', empty: 'not-image', string: 'not-image', broken: 'unreadable', heic: 'unsupported', heavy: 'too-large', pixels: 'too-large' });
  });
  await test('photo on a review', {}, async p => {
    const r = await p.run(async () => {
      P.setNickname('Ada');
      const raw = await P.saveReview('tr-piyaz', { stars: 5, photo: await fixture() }), after = P.myReviews().length;
      const { blob } = await F.preparePhoto(await fixture());
      const saved = await P.saveReview('tr-piyaz', { stars: 5, photo: blob });
      return { raw, after, saved, has: P.myReview('tr-piyaz').hasPhoto, ls: localStorage[PROFILE].length, pub: P.publicProfile() };
    });
    same('an original file is refused', [r.raw, r.after], [{ ok: false, code: 'photo-not-prepared' }, 0]);
    same('saved, outside localStorage', [r.saved, r.has, r.ls < 300], [{ ok: true }, true, true]);
    same('public side says there is one', r.pub.reviews[0].hasPhoto, true);
    await p.load();
    const back = await p.run(async () => { const b = await P.reviewPhoto('tr-piyaz'); return { type: b.type, bytes: await bytes(b) }; });
    same('still there and clean after a reload', [back.type, back.bytes.length > 1000, secretsIn(back.bytes)], ['image/jpeg', true, []]);
    same('editing keeps it, a new one replaces it, null removes it', await p.run(async () => {
      const out = []; await P.saveReview('tr-piyaz', { stars: 3 }); out.push(P.myReview('tr-piyaz').hasPhoto, await photoCount());
      await P.saveReview('tr-piyaz', { stars: 3, photo: (await F.preparePhoto(await picture(50, 50, 'image/png'))).blob }); out.push(await photoCount(), (await createImageBitmap(await P.reviewPhoto('tr-piyaz'))).width);
      await P.saveReview('tr-piyaz', { stars: 3, photo: null }); out.push(P.myReview('tr-piyaz').hasPhoto, await photoCount(), await P.reviewPhoto('tr-piyaz')); return out;
    }), [true, 1, 1, 50, false, 0, null]);
    same('deleting a review or the profile deletes photos', await p.run(async () => {
      const put = async id => P.saveReview(id, { stars: 5, photo: (await F.preparePhoto(await picture(20, 20, 'image/png'))).blob }), out = [];
      await put('a'); await put('b'); out.push(await photoCount()); await P.deleteReview('a'); out.push(await photoCount()); out.push(await P.deleteProfile(), await photoCount(), P.myReviews()); return out;
    }), [2, 1, { ok: true }, 0, []]);
  });

  // ---------- bad storage ----------
  await test('corrupt storage', {}, async p => {
    const bad = ['{', 'null', '[]', '5', '"x"', '{"reviews":5,"nickname":{}}', '{"reviews":[null,5,{},{"recipe":"a"},{"recipe":"a","stars":99},{"recipe":7,"stars":5}],"nickname":["x"],"showDiets":"true","cuisines":[1],"diets":"x","menus":-5,"last":7}'];
    const r = await p.run(async bad => {
      const out = [];
      for (const x of bad) { localStorage[PROFILE] = x; localStorage[TASTE] = x; out.push([P.getNickname(), P.myReviews().length, P.getPrivacy().showDiets, P.getPrivacy().showCuisines, P.tasteChart('diets').total, P.tasteChart('cuisines').total, P.publicProfile()]); }
      out.push([P.setNickname('Ada').ok, (await P.saveReview('a', { stars: 4 })).ok, P.setPrivacy('keepChart', false).ok, P.setPrivacy('keepChart', true).ok, P.countMenu({ cuisine: 'Turkish' }), P.tasteChart('cuisines').total]);
      localStorage[TASTE] = '{"cuisines":{"Turkish":"9","French":-1,"Indian":1.5,"Mexican":3,"Evil":8},"diets":{"chemo":null},"menus":"x"}'; out.push(P.tasteChart('cuisines').rows.filter(x => x.count)); return out;
    }, bad);
    r.slice(0, bad.length).forEach((x, i) => same('reads as empty: ' + bad[i].slice(0, 20), x, ['', 0, false, false, 0, 0, null]));
    same('works again afterwards', r[bad.length], [true, true, true, true, true, 1]);
    same('only sane counts are used', r[bad.length + 1], [{ key: 'Mexican', count: 3 }]);
  });
  await test('full storage', {}, async p => {
    same('clear answer, nothing lost, chart can still be turned off', await p.run(async () => {
      P.setNickname('Ada'); await P.saveReview('a', { stars: 4, comment: 'first' }); P.setPrivacy('keepChart', true); P.countMenu({ cuisine: 'Turkish' }); P.setPrivacy('showDiets', true);
      for (let n = 4e6, i = 0; n >= 1; n = Math.floor(n / 2)) for (;;) { try { localStorage['fill' + i++] = 'x'.repeat(n); } catch { break; } }
      const { blob } = await F.preparePhoto(await picture(20, 20, 'image/png'));
      return [await P.saveReview('b', { stars: 5, comment: 'x'.repeat(400), photo: blob }), await photoCount(), P.myReviews().map(x => x.comment), P.setPrivacy('keepChart', false), P.getPrivacy(), P.publicProfile()];
    }), [{ ok: false, code: 'storage-full' }, 0, ['first'], { ok: true }, OFF, { nickname: 'Ada', reviews: [{ recipe: 'a', stars: 4, tags: [], comment: 'first', hasPhoto: false }] }]);
  });
  await test('no storage at all', { before: `for (const k of ['localStorage', 'indexedDB']) Object.defineProperty(window, k, { get() { throw new DOMException('blocked', 'SecurityError'); } });` }, async p => {
    const no = { ok: false, code: 'storage-unavailable' };
    same('answers without breaking', await p.run(async () => [P.getNickname(), P.setNickname('Ada'), P.myReviews(), P.getPrivacy(), P.setPrivacy('keepChart', true), P.setPrivacy('keepChart', false), P.countMenu({ cuisine: 'Turkish' }), P.tasteChart('diets').reason, P.publicProfile(), await P.reviewPhoto('a'), await P.deleteProfile()]).catch(e => e.message),
      ['', no, [], OFF, no, no, false, 'off', null, null, no]);
  });
  await test('no photo storage', { before: `Object.defineProperty(window, 'indexedDB', { value: { open() { throw new DOMException('blocked', 'SecurityError'); } } });` }, async p => {
    same('a review can still be saved without its photo', await p.run(async () => { P.setNickname('Ada'); const { blob } = await F.preparePhoto(await picture(20, 20, 'image/png')); return [await P.saveReview('a', { stars: 5, photo: blob }), P.myReviews().length, await P.saveReview('a', { stars: 5 }), P.myReviews().length]; }),
      [{ ok: false, code: 'storage-unavailable' }, 0, { ok: true }, 1]);
  });

  group = 'network';
  same('nothing was requested except the page, the scripts and the test photo', requests.filter(x => !/^GET \/(blank|js\/|tools\/fixtures\/|favicon)/.test(x)), []);
  group = 'code';
  for (const f of ['js/profile.js', 'js/photo.js']) {
    const s = readFileSync(join(root, f), 'utf8');
    check(`${f}: no network calls`, !/\b(fetch|XMLHttpRequest|sendBeacon|WebSocket|EventSource)\b/.test(s));
    check(`${f}: no long dashes`, !/[\u2013\u2014]/.test(s));
  }
} finally {
  await send('Browser.close').catch(() => {});
  ws.close(); server.close(); server.closeAllConnections();
  await sleep(800);
  await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }).catch(() => {});
}
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
