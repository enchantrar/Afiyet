/* Dish photos: checks a chosen file, makes a small clean JPEG, and keeps it on the device.
   No network. The UI needs only the first two; js/profile.js uses the rest.

   preparePhoto(file)  -> Promise of { ok: true, blob, width, height }   show it with URL.createObjectURL(blob)
                          or { ok: false, code }. Never throws. Codes:
                            'no-file'       nothing was chosen (the user cancelled): show no message
                            'not-image'     the file is not a photo (checked by content, not by name)
                            'too-large'     over 30 MB or 80 megapixels
                            'unsupported'   a real photo format this browser cannot open (often iPhone HEIC on Android or desktop)
                            'unreadable'    damaged, or the device ran out of memory
   MAX_SIDE            1600, the longest side of the result

   isPrepared(blob)    true only for blobs made by preparePhoto or read back by getPhoto
   putPhoto(blob)      -> { ok: true, id } or { ok: false, code: 'photo-not-prepared' | 'storage-full' | 'storage-unavailable' }
   getPhoto(id)        -> Blob or null
   deletePhoto(id), deleteAllPhotos()   -> true when gone
   sweepPhotos(ids)    deletes photos no review uses any more

   Why the result is clean: only the pixels go through a canvas, and the new JPEG is written from them. Place, time,
   camera and the hidden preview picture of the original are never copied, and neither is the file name.
   Photos are in IndexedDB, because localStorage holds only about 5 MB in all. */

export const MAX_SIDE = 1600;
const MAX_BYTES = 30 * 1024 * 1024, MAX_PIXELS = 80e6, QUALITY = 0.85;
const prepared = new WeakSet();
const fail = code => ({ ok: false, code });

/* Format from the first bytes; names and types given by the phone can be wrong. SVG is left out on purpose. */
function formatOf(b) {
  const text = (from, to) => String.fromCharCode(...b.slice(from, to));
  if (b[0] === 0xFF && b[1] === 0xD8 && b[2] === 0xFF) return 'jpeg';
  if (b[0] === 0x89 && text(1, 4) === 'PNG') return 'png';
  if (text(0, 4) === 'GIF8') return 'gif';
  if (text(0, 4) === 'RIFF' && text(8, 12) === 'WEBP') return 'webp';
  if (text(4, 8) === 'ftyp' && /^(hei|hev|mif1|msf1|avi)/.test(text(8, 12))) return 'heif';
  return null;
}

export async function preparePhoto(file) {
  if (!file) return fail('no-file');
  if (!(file instanceof Blob)) return fail('not-image');
  let url = '', canvas = null, format = null;
  try {
    format = formatOf(new Uint8Array(await file.slice(0, 16).arrayBuffer()));
    if (!format) return fail('not-image');
    if (file.size > MAX_BYTES) return fail('too-large');
    url = URL.createObjectURL(file);
    const img = new Image();
    await new Promise((ok, no) => { img.onload = ok; img.onerror = no; img.src = url; });
    // browsers turn the picture by its rotation mark, here and in drawImage, so these are the sizes people see
    const w = img.naturalWidth, h = img.naturalHeight;
    if (!w || !h) return fail('unreadable');
    if (w * h > MAX_PIXELS) return fail('too-large');
    await img.decode();
    const scale = Math.min(1, MAX_SIDE / Math.max(w, h));
    canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(w * scale));
    canvas.height = Math.max(1, Math.round(h * scale));
    const { width, height } = canvas, ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff';                                   // JPEG has no see-through parts
    ctx.fillRect(0, 0, width, height);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, width, height);
    const blob = await new Promise(done => canvas.toBlob(done, 'image/jpeg', QUALITY));
    if (blob?.type !== 'image/jpeg') return fail('unreadable');
    prepared.add(blob);
    return { ok: true, blob, width, height };
  } catch {
    return fail(format === 'heif' ? 'unsupported' : 'unreadable');
  } finally {
    if (url) URL.revokeObjectURL(url);
    if (canvas) canvas.width = canvas.height = 0;             // phones are slow to give canvas memory back
  }
}

export const isPrepared = blob => prepared.has(blob);

/* ---------- storage ---------- */
const DB = 'afiyet-photos', STORE = 'photos', WAIT = 8000, SWEEP_AFTER = 3600000;

/* One transaction. Resolves after it is really saved; rejects when storage is missing, full or stuck. */
function run(mode, work) {
  return new Promise((ok, no) => {
    const timer = setTimeout(() => no(new Error('stuck')), WAIT), stop = e => { clearTimeout(timer); no(e || new Error('failed')); };
    const open = indexedDB.open(DB, 1);
    open.onupgradeneeded = () => open.result.createObjectStore(STORE);
    open.onerror = () => stop(open.error);
    open.onsuccess = () => {
      const db = open.result;
      db.onversionchange = () => db.close();
      try {
        const tx = db.transaction(STORE, mode), req = work(tx.objectStore(STORE));
        tx.oncomplete = () => { clearTimeout(timer); db.close(); ok(req?.result); };
        tx.onabort = () => { db.close(); stop(tx.error); };
      } catch (e) { db.close(); stop(e); }
    };
  });
}

export async function putPhoto(blob) {
  if (!isPrepared(blob)) return fail('photo-not-prepared');    // an original file could still hold the place it was taken
  try {
    const id = crypto.getRandomValues(new Uint32Array(3)).join('-');
    const data = await blob.arrayBuffer();
    await run('readwrite', s => s.put({ data, saved: Date.now() }, id));
    return { ok: true, id };
  } catch (e) { return fail(e?.name === 'QuotaExceededError' ? 'storage-full' : 'storage-unavailable'); }
}

export async function getPhoto(id) {
  try {
    const rec = id && await run('readonly', s => s.get(id));
    if (!rec?.data) return null;
    const blob = new Blob([rec.data], { type: 'image/jpeg' });
    prepared.add(blob);
    return blob;
  } catch { return null; }
}

export const deletePhoto = async id => { try { await run('readwrite', s => s.delete(id)); return true; } catch { return false; } };
export const deleteAllPhotos = async () => { try { await run('readwrite', s => s.clear()); return true; } catch { return false; } };

/* Photos left over when the app was closed half way. New ones are kept: another tab may be saving its review. */
export async function sweepPhotos(ids) {
  try {
    await run('readwrite', s => {
      const cur = s.openCursor();
      cur.onsuccess = () => {
        const c = cur.result;
        if (!c) return;
        if (!ids.includes(c.key) && !(Date.now() - c.value?.saved < SWEEP_AFTER)) c.delete();
        c.continue();
      };
    });
  } catch { /* next time */ }
}
