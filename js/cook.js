/* Cook mode: one recipe step at a time in large text, with ingredients, step timers and the
   screen kept awake. Markup is the #cookMode and #cookAlarm dialogs in index.html.

   The open recipe, step and started timers live in history.state, so the browser or Android
   back button leaves cook mode, and a reload (or a phone that dropped the page) comes back to
   the same step with the timers still right. js/app.js keeps the screen on show in the same history.state. Timers store their end time, not a countdown,
   and keep running when cook mode is closed or another recipe of the menu is opened. */
import { findTimers, clock } from './timers.js';
import { needNow } from './need.js';

const $ = id => document.getElementById(id);
const RING_FOR = 60000, RING_EVERY = 2000;

/* onFinish(id, ctx): the last step was done; return true when the app says so itself. onStrip(shown): the timer strip came or went. */
export function createCook({ getT, getLang, getCat, esc, fmt, toast, onFinish, onStrip }) {
  const dialog = $('cookMode'), alarm = $('cookAlarm');
  let session = null;               // { id, ctx, step } while cook mode is open
  let leaving = false;              // history.back() called, popstate not here yet
  let opener = null;
  let done = null;                  // { id, ctx } after the last step, until cook mode has closed
  const lastStep = new Map();       // recipe id -> step to continue from
  let timers = [];                  // started only: { key, id, ctx, step, i, seconds, label, status: 'running'|'paused', endsAt, left }
  let ringing = [];
  let ticker = 0, ringer = 0, ringStart = 0, audio = null, wakeLock = null;

  const recipe = () => session && getCat()?.recipeFor(session.id, session.ctx);
  const keyOf = (id, step, i) => `${id}|${step}|${i}`;
  const leftOf = x => (x.status === 'running' ? Math.max(0, (x.endsAt - Date.now()) / 1000) : x.left);
  const nameOf = x => getCat()?.byId.get(x.id)?.name[getLang()] || '';
  const labelOf = x => findTimers(getCat()?.byId.get(x.id)?.steps[getLang()][x.step], getLang())[x.i]?.label || x.label;
  const save = () => { try { history.replaceState({ ...history.state, cook: session, timers }, ''); } catch { /* sandboxed page */ } };

  /* ---------- open and close ---------- */
  function open(id, ctx, from) {
    if (session || !getCat()?.byId.has(id)) return;
    unlockAudio();
    opener = from || null;
    session = { id, ctx, step: lastStep.get(id) || 0 };
    history.pushState({ ...history.state, cook: session, timers }, '');
    show();
  }

  function show() {
    leaving = false;
    session.step = Math.min(Math.max(0, session.step | 0), recipe().steps[getLang()].length - 1);
    document.body.classList.add('cook-open');
    $('cookIngredients').open = innerWidth >= 900;
    render();
    renderStrip();
    dialog.showModal();
    $('cookNext').focus();
    keepAwake();
  }

  /* Every way out goes through the history entry, so Back never has to be pressed twice. */
  function requestClose() {
    if (!session || leaving) return;
    if (!history.state?.cook) return finish();
    leaving = true;
    history.back();
    setTimeout(() => { if (leaving) finish(); }, 800);        // popstate never came
  }

  function finish() {
    if (!session) return;
    leaving = false;
    lastStep.set(session.id, session.step);
    session = null;
    save();
    letSleep();
    document.body.classList.remove('cook-open');
    if (dialog.open) dialog.close();
    if (opener) (opener.isConnected ? opener : document.querySelector(`[data-action="cook"][data-value="${opener.dataset.value}"]`))?.focus({ preventScroll: true });
    renderStrip();
    const n = timers.filter(x => x.status === 'running').length;
    if (done) { const d = done; done = null; if (!onFinish?.(d.id, d.ctx)) toast(getT().cookDone); }
    else if (n) toast(fmt(getT().cookTimersRun, { n }));
  }

  /* After a reload: back to the same step. fits(id, ctx) guards against changed recipes. */
  function restore(fits) {
    const s = history.state;
    if (!s || session) return;
    if (Array.isArray(s.timers)) timers = s.timers.filter(x => getCat().byId.has(x.id) && (!x.ctx || fits(x.id, x.ctx)));
    if (s.cook && getCat().byId.has(s.cook.id) && fits(s.cook.id, s.cook.ctx)) { session = s.cook; show(); }
    else if (s.cook) save();
    tick();
    startTicker();
  }

  addEventListener('popstate', e => {
    const c = e.state?.cook;
    if (!c) { finish(); return save(); }                     // the entry we came back to may hold old timers
    if (!session && getCat()?.byId.has(c.id)) { opener = null; session = { ...c, step: lastStep.get(c.id) ?? c.step }; show(); save(); }   // Forward
  });

  /* ---------- rendering ---------- */
  function go(step) {
    const n = recipe().steps[getLang()].length;
    if (step < 0) return;
    if (step >= n) {
      session.step = 0;                                       // next time starts from the top
      done = { id: session.id, ctx: session.ctx };
      return requestClose();
    }
    session.step = step;
    save();
    render();
    $('cookMain').scrollTop = 0;
    if (document.activeElement === document.body || document.activeElement?.disabled) $('cookNext').focus();
  }

  function render() {
    const T = getT(), L = getLang(), cat = getCat(), r = recipe(), steps = r.steps[L], i = session.step;
    $('cookTitle').textContent = r.name[L];
    $('cookCount').textContent = fmt(T.cookStep, { n: i + 1, total: steps.length });
    $('cookLeft').textContent = i === steps.length - 1 ? T.lastStep : fmt(T.stepsLeft, { n: steps.length - 1 - i });
    $('cookBars').innerHTML = steps.map((_, k) => `<span${k <= i ? ' class="on"' : ''}></span>`).join('');
    $('cookStep').innerHTML = `<p class="cook-text">${esc(steps[i])}</p>`;
    $('cookBack').disabled = i === 0;
    $('cookNext').textContent = i === steps.length - 1 ? T.cookFinish : T.cookNext;

    $('cookServes').textContent = `${T.serves}: ${session.ctx.serves}`;
    $('cookIngredientList').innerHTML = r.ingredients.map(l => `<li>${esc(cat.line(l, r, session.ctx.serves, L))}</li>`).join('');
    $('cookNotes').textContent = r.notes?.[L] || '';
    $('cookNotes').hidden = !r.notes?.[L];
    const need = needNow(cat.byId.get(r.id), i, L, cat.ingredients);
    $('cookNeedList').innerHTML = need.map(k => `<li>${esc(cat.line(r.ingredients[k], r, session.ctx.serves, L))}</li>`).join('');
    $('cookNeed').hidden = !need.length;
    // step text names the original ingredient, so a diet swap is repeated next to every step
    const before = cat.byId.get(r.id).ingredients;
    const swaps = r.ingredients.flatMap(([id], k) => (id === before[k][0] ? [] : [fmt(T.cookSwap, { from: cat.ingredients[before[k][0]][L], to: cat.ingredients[id][L] })]));
    $('cookSwaps').hidden = !swaps.length;
    $('cookSwaps').textContent = swaps.length ? `${T.cookSwaps} ${[...new Set(swaps)].join('; ')}.` : '';
    renderTimers();
  }

  function timerHTML(x, elsewhere) {
    const T = getT(), run = x.status === 'running', label = elsewhere ? labelOf(x) : x.label;
    const where = elsewhere ? `${nameOf(x)}, ${fmt(T.cookStepShort, { n: x.step + 1 })}` : '';
    const word = run ? T.timerPause : x.status === 'paused' ? T.timerResume : T.timerStart;
    const full = esc([label, where].filter(Boolean).join(', '));
    return `<div class="cook-timer${run ? ' is-running' : ''}${x.status === 'paused' ? ' is-paused' : ''}" role="group" aria-label="${esc(T.timer)}: ${full}">
      <p class="cook-timer-label">${esc(label)}<span class="cook-timer-where">${esc(where || (run ? T.timerRuns : x.status === 'paused' ? T.timerPaused : ''))}</span></p>
      <p class="cook-timer-time" role="timer" data-key="${esc(x.key)}">${clock(leftOf(x))}</p>
      <button type="button" class="btn btn-primary" data-cook="toggle" data-key="${esc(x.key)}" aria-label="${esc(word)}: ${full}">${esc(word)}</button>
      <button type="button" class="btn" data-cook="reset" data-key="${esc(x.key)}" aria-label="${esc(T.timerReset)}: ${full}"${x.status ? '' : ' disabled'}>${esc(T.timerReset)}</button>
    </div>`;
  }

  /* Timers of this step, then every other started timer (earlier steps, other dishes). */
  const here = () => findTimers(recipe().steps[getLang()][session.step], getLang()).map((d, i) => {
    const key = keyOf(session.id, session.step, i);
    return { ...(timers.find(x => x.key === key) || { key, id: session.id, ctx: session.ctx, step: session.step, i, seconds: d.seconds, left: d.seconds }), label: d.label };
  });

  function renderTimers() {
    if (!session) return;
    const a = document.activeElement, focused = a?.dataset?.key && { cook: a.dataset.cook, key: a.dataset.key };
    const mine = here(), others = timers.filter(x => !mine.some(m => m.key === x.key));
    $('cookTimers').innerHTML = mine.map(x => timerHTML(x)).join('');
    $('cookTimers').hidden = !mine.length;
    $('cookOthers').innerHTML = others.map(x => timerHTML(x, true)).join('');
    $('cookOthers').hidden = !others.length;
    if (focused) {
      const find = c => [...dialog.querySelectorAll(`[data-cook="${c}"]`)].find(b => b.dataset.key === focused.key && !b.disabled);
      (find(focused.cook) || find('toggle') || $('cookNext')).focus({ preventScroll: true });
    }
  }

  /* ---------- timers ---------- */
  function toggleTimer(key) {
    unlockAudio();
    let x = timers.find(y => y.key === key);
    if (!x) {
      x = here().find(y => y.key === key);
      if (!x) return;
      timers.push(x);
    }
    if (x.status === 'running') { x.left = leftOf(x); x.status = 'paused'; }
    else { x.endsAt = Date.now() + x.left * 1000; x.status = 'running'; }
    save(); renderTimers(); startTicker();
  }

  function resetTimer(key) { timers = timers.filter(x => x.key !== key); save(); renderTimers(); }

  /* Outside cook mode a strip shows the next timer to end, and leads back to its step. */
  const nextTimer = () => timers.filter(x => x.status === 'running').sort((a, b) => a.endsAt - b.endsAt)[0];
  function renderStrip() {
    const x = !session && nextTimer(), strip = $('timerStrip');
    if (x) $('timerStripTime').textContent = fmt(getT().timerFor, { time: clock(leftOf(x)) });
    if (strip.hidden !== !x) { strip.hidden = !x; onStrip?.(!!x); }
  }
  function resume(from) {
    const x = nextTimer();
    if (!x) return;
    lastStep.set(x.id, x.step);
    open(x.id, x.ctx, from);
  }

  function startTicker() {
    if (!ticker && timers.some(x => x.status === 'running')) ticker = setInterval(tick, 250);
  }

  function tick() {
    const done = timers.filter(x => x.status === 'running' && x.endsAt <= Date.now());
    if (done.length) {
      timers = timers.filter(x => !done.includes(x));
      save(); renderTimers(); ring(done);
    } else if (session) {
      dialog.querySelectorAll('.cook-timer-time').forEach(el => {
        const x = timers.find(y => y.key === el.dataset.key), v = x && clock(leftOf(x));
        if (v && el.textContent !== v) el.textContent = v;
      });
    }
    renderStrip();
    if (ticker && !timers.some(x => x.status === 'running')) { clearInterval(ticker); ticker = 0; }
  }

  /* ---------- alarm: sound made in code (works offline), vibration, and a dialog ---------- */
  function unlockAudio() {          // browsers only allow sound after a tap, so this runs on Start
    try { audio ||= new (window.AudioContext || window.webkitAudioContext)(); if (audio.state !== 'running') audio.resume().catch(() => {}); } catch { /* no sound: the dialog still shows */ }
  }

  function beep() {
    navigator.vibrate?.([300, 150, 300]);
    if (!audio) return;
    if (audio.state !== 'running') audio.resume().catch(() => {});
    [0, 0.25, 0.5].forEach(at => {
      const osc = audio.createOscillator(), gain = audio.createGain(), t0 = audio.currentTime + at;
      osc.frequency.value = 880;
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.exponentialRampToValueAtTime(0.5, t0 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.2);
      osc.connect(gain).connect(audio.destination);
      osc.start(t0); osc.stop(t0 + 0.22);
    });
  }

  function ring(done) {
    ringing.push(...done);
    $('cookAlarmList').innerHTML = ringing.map(x => `<li>${esc(labelOf(x))}: ${esc(nameOf(x))}, ${esc(fmt(getT().cookStepShort, { n: x.step + 1 }))}</li>`).join('');
    if (!alarm.open) alarm.showModal();
    $('cookAlarmStop').focus();
    ringStart = Date.now();
    clearInterval(ringer);
    beep();
    ringer = setInterval(() => (Date.now() - ringStart > RING_FOR ? clearInterval(ringer) : beep()), RING_EVERY);
  }

  function stopRinging() { ringing = []; clearInterval(ringer); navigator.vibrate?.(0); }

  /* ---------- screen wake lock (quietly does nothing where unsupported or refused) ---------- */
  async function keepAwake() {
    if (!session || wakeLock || document.visibilityState !== 'visible' || !navigator.wakeLock) return;
    try {
      const lock = await navigator.wakeLock.request('screen');
      if (!session || wakeLock) return void lock.release().catch(() => {});   // closed while waiting
      wakeLock = lock;
      lock.addEventListener('release', () => { if (wakeLock === lock) wakeLock = null; });
    } catch { /* battery saver, old browser: cook mode works, the screen may dim */ }
  }
  function letSleep() { const l = wakeLock; wakeLock = null; l?.release().catch(() => {}); }

  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { keepAwake(); tick(); } });

  /* ---------- events ---------- */
  dialog.addEventListener('click', e => {
    const el = e.target.closest('[data-cook]');
    if (!el || el.disabled || !session) return;
    ({ close: requestClose, back: () => go(session.step - 1), next: () => go(session.step + 1),
      toggle: () => toggleTimer(el.dataset.key), reset: () => resetTimer(el.dataset.key) })[el.dataset.cook]?.();
  });
  dialog.addEventListener('keydown', e => {
    if (!session || e.ctrlKey || e.altKey || e.metaKey) return;
    if (e.key === 'ArrowRight') { e.preventDefault(); if (session.step < recipe().steps[getLang()].length - 1) go(session.step + 1); }   // never finishes by accident
    if (e.key === 'ArrowLeft') { e.preventDefault(); go(session.step - 1); }
    if (e.key === 'Escape') { e.preventDefault(); requestClose(); }
  });
  dialog.addEventListener('cancel', e => { e.preventDefault(); requestClose(); });   // Android back in Chrome closes dialogs this way
  dialog.addEventListener('close', () => requestClose());                            // closed by the browser itself
  alarm.addEventListener('click', e => { if (e.target.closest('[data-cook="stop"]')) alarm.close(); });
  alarm.addEventListener('keydown', e => { if (e.key === 'Escape') { e.preventDefault(); alarm.close(); } });
  alarm.addEventListener('close', () => { stopRinging(); if (session) $('cookNext').focus(); });

  return { open, resume, restore, isOpen: () => !!session, refresh: () => { renderStrip(); if (session) recipe() ? render() : requestClose(); } };
}
