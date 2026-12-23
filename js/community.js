/* Screens for the profile, own ratings, dish photos, the taste chart and privacy. Hidden while COMMUNITY in js/profile.js is
   false: js/app.js calls this file only through communityOn(), so nothing here is shown, counted or saved before that.
   What is stored and what others may see is decided in js/profile.js and js/photo.js. This file only draws and asks.
   There is no backend yet, so the only reviews are the person's own. reviewsOf() is the one place where others would come in. */
import { COMMENT_MAX, NICKNAME_MAX, MIN_KINDS, MIN_MENUS, REVIEW_TAGS, communityOn, countMenu, deleteProfile, deleteReview, getNickname, getPrivacy,
  myReview, myReviews, reviewPhoto, saveReview, setNickname, setPrivacy, tasteChart } from './profile.js';
import { preparePhoto } from './photo.js';

const STAR = 'M12 2.5l2.9 6.2 6.8.8-5 4.6 1.4 6.7-6.1-3.4-6.1 3.4 1.4-6.7-5-4.6 6.8-.8z';
const CAMERA = '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M3 7h4l2-3h6l2 3h4v13H3zM12 9.5a3.8 3.8 0 1 0 .01 0"/></svg>';
const MAX_AXES = 9;                                            // more names than this do not fit around the chart

/* ui: { t, esc, fmt, toast, show(view), redraw(), view(), title(text, sub), bar(html), chip(...), settings(), dish(id), known(id), next } */
export function createCommunity(ui) {
  const { esc, fmt } = ui, T = () => ui.t();
  let draft = null;                                            // the rating being written: { recipe, stars, tags, comment, photo, url, problem }
  let ask = '', kind = 'cuisines', busy = false, nick = '';    // ask: which deletion waits for a yes. nick: the nickname being typed
  const urls = new Map();                                      // own photos on show, recipe -> object URL ('' while loading)

  const forget = id => { if (urls.get(id)) URL.revokeObjectURL(urls.get(id)); urls.delete(id); };
  const problem = code => T().problems[code] || T().problems.other;
  const reviewsOf = id => { const mine = myReview(id); return mine ? [{ ...mine, who: getNickname(), own: true }] : []; };

  function photoOf(id) {
    if (!urls.has(id)) {
      urls.set(id, '');
      reviewPhoto(id).then(blob => { if (blob && urls.has(id)) { urls.set(id, URL.createObjectURL(blob)); ui.redraw(); } });
    }
    return urls.get(id);
  }

  /* ---------- rate ---------- */
  function startDraft(id) {
    if (draft?.recipe === id) return;
    dropDraft();
    const old = myReview(id);
    draft = { recipe: id, stars: old?.stars || 0, tags: new Set(old?.tags), comment: old?.comment || '', photo: undefined, url: '', problem: '' };   // photo undefined = as it was
    if (old?.hasPhoto) reviewPhoto(id).then(blob => { if (blob && draft?.recipe === id && draft.photo === undefined) { draft.url = URL.createObjectURL(blob); ui.redraw(); } });
  }
  function dropDraft() { if (draft?.url) URL.revokeObjectURL(draft.url); draft = null; }

  function rateHTML(v) {
    startDraft(v.recipe);
    const t = T(), d = draft;
    const pick = (label, camera) => `<label class="photo-pick">${CAMERA}<span>${esc(label)}</span><input type="file" accept="image/*"${camera ? ' capture="environment"' : ''} data-photo="1" aria-label="${esc(label)}"></label>`;
    // the Android app opens the camera only for "capture", so phones get one button for each way
    const picks = matchMedia('(pointer:coarse)').matches ? `<div class="pick-row pick-2">${pick(t.photoTake, true)}${pick(t.photoChoose)}</div>` : pick(t.photoChoose);
    return `${ui.title(t.rateTitle, ui.dish(v.recipe))}
      <div class="card stars-card"><div class="stars">${[1, 2, 3, 4, 5].map(n => `<button type="button" class="star${d.stars >= n ? ' on' : ''}" data-action="star" data-value="${n}" aria-pressed="${d.stars === n}" aria-label="${esc(fmt(t.starAria, { n, word: t.starWords[n - 1] }))}"><svg aria-hidden="true" viewBox="0 0 24 24"><path d="${STAR}"/></svg></button>`).join('')}</div>
        <p class="star-word" role="status">${esc(d.stars ? t.starWords[d.stars - 1] : t.tapStar)}</p></div>
      <div class="group"><h2 class="group-title">${esc(t.photoTitle)}</h2>
        ${d.url ? `<img class="dish-photo" src="${esc(d.url)}" alt="${esc(t.photoAlt)}"><button type="button" class="btn" data-action="photoDrop">${esc(t.photoRemove)}</button>` : picks}
        ${d.problem ? `<p class="draft-note photo-problem" role="alert">${esc(problem(d.problem))}</p>` : ''}</div>
      <div class="group"><h2 class="group-title">${esc(t.tagsTitle)}</h2><div class="pick-row pick-2">${REVIEW_TAGS.map(x => ui.chip('reviewTag', x, t.reviewTags[x], d.tags.has(x), ' check')).join('')}</div></div>
      <div class="group"><label class="group-title" for="comment">${esc(t.commentTitle)}</label>
        <p class="fine" id="commentNote">${esc(t.commentPublic)}</p>
        <textarea id="comment" class="field" rows="3" maxlength="${COMMENT_MAX}" aria-describedby="commentNote" placeholder="${esc(t.commentHint)}">${esc(d.comment)}</textarea></div>
      <p class="fine">${esc(t.rateSeen)}</p>
      ${ui.bar(`<button type="button" class="btn btn-main" data-action="reviewSave">${esc(t.rateShare)}</button>`)}`;
  }

  async function share(withoutPhoto) {
    const t = T(), d = draft;
    if (busy || !d) return;
    if (!d.stars) {
      ui.toast(t.needStar);
      document.querySelector('.stars-card')?.scrollIntoView({ block: 'center', behavior: 'smooth' });
      return;
    }
    if (!getNickname()) return ui.show({ type: 'join', ret: ui.view() });
    const id = d.recipe, review = { stars: d.stars, tags: [...d.tags], comment: d.comment };
    if (d.photo !== undefined && !withoutPhoto) review.photo = d.photo;
    busy = true;
    const saved = await saveReview(id, review);
    busy = false;
    if (!saved.ok) {
      if (review.photo && /^(storage|photo)/.test(saved.code)) return ui.toast(t.photoNotSaved, { action: { label: t.withoutPhoto, run: () => share(true) } });
      return ui.toast(problem(saved.code));
    }
    if (draft === d) dropDraft();
    forget(id);
    if (ui.view()?.type === 'join') ui.show(ui.view().ret);    // back to the entry of the rate screen first, so the back button does not lead there again
    if (ui.view()?.type !== 'rate') return;                    // the person went elsewhere while it was being saved
    const from = ui.view().ret;
    dropDraft();
    ui.show({ type: 'reviews', recipe: id, ret: from?.type === 'reviews' ? from.ret : from });
    ui.toast(t.rateThanks);
  }

  /* ---------- what cooks say ---------- */
  function reviewsHTML(v) {
    const t = T(), list = reviewsOf(v.recipe), total = list.reduce((s, x) => s + x.stars, 0);
    const spread = [5, 4, 3, 2, 1].map(n => { const c = list.filter(x => x.stars === n).length; return `<li><span>${esc(fmt(n === 1 ? t.starOne : t.starMany, { n }))}</span><span class="meter"><i style="width:${list.length ? 100 * c / list.length : 0}%"></i></span><span>${c}</span></li>`; }).join('');
    const average = (total / list.length).toLocaleString(document.documentElement.lang, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
    return `${ui.title(t.reviewsTitle, ui.dish(v.recipe))}
      ${list.length ? `<div class="spread"><p class="average"><strong>${esc(average)}</strong><span>${esc(t.outOf5)}</span></p><ul>${spread}</ul></div>` : `<div class="message-card"><p>${esc(t.noReviews)}</p></div>`}
      <p class="taste-note"><strong>${esc(t.tasteOnly)}</strong> ${esc(t.tasteOnlyMore)}</p>
      ${list.map(x => `<article class="card review"><div class="review-head"><h2 class="group-title">${esc(x.own ? fmt(t.you, { name: x.who }) : x.who)}</h2><span class="review-stars">${esc(fmt(t.starAria, { n: x.stars, word: t.starWords[x.stars - 1] }))}</span></div>
        ${x.hasPhoto && photoOf(x.recipe) ? `<img class="dish-photo" src="${esc(photoOf(x.recipe))}" alt="${esc(t.photoAlt)}">` : ''}
        ${x.comment ? `<p class="review-text">${esc(x.comment)}</p>` : ''}${x.tags.length ? `<p class="fine">${esc(x.tags.map(k => t.reviewTags[k]).join(', '))}</p>` : ''}
        ${x.own ? `<button type="button" class="btn" data-action="reviewDelete" data-value="${esc(x.recipe)}">${esc(t.reviewDelete)}</button>` : ''}</article>`).join('')}
      ${ui.bar(`<button type="button" class="btn btn-main" data-action="rate" data-value="${esc(v.recipe)}">${esc(list.some(x => x.own) ? t.rateChange : t.rateThis)}</button>`)}`;
  }

  async function removeReview(id) {
    const old = myReview(id), photo = old?.hasPhoto ? await reviewPhoto(id) : null;
    const gone = await deleteReview(id);
    if (!gone.ok) return ui.toast(problem(gone.code));
    forget(id);
    if (draft?.recipe === id) dropDraft();
    ui.redraw();
    ui.toast(T().reviewDeleted, { undo: async () => {
      const back = await saveReview(id, { ...old, photo });
      if (!back.ok) ui.toast(problem(back.code));
      ui.redraw();
    } });
  }

  /* ---------- account ---------- */
  function joinHTML(v) {
    const t = T(), sharing = v.type === 'join';
    return `${ui.title(t.joinTitle, t.joinSub)}
      <ul class="card benefits">${t.joinWhy.map(x => `<li>${esc(x)}</li>`).join('')}</ul>
      <div class="group"><label class="group-title" for="nickname">${esc(t.nickTitle)}</label>
        <input id="nickname" class="field" type="text" maxlength="${NICKNAME_MAX}" autocomplete="off" autocapitalize="off" spellcheck="false" aria-describedby="nickNote" placeholder="${esc(t.nickHint)}" value="${esc(nick)}">
        <p class="fine" id="nickNote">${esc(t.nickNote)}</p></div>
      ${sharing ? '' : settingsHTML()}
      ${ui.bar(`<button type="button" class="btn btn-main" data-action="join">${esc(sharing ? t.joinAndShare : t.joinBtn)}</button>`)}`;
  }

  function join() {
    const field = document.getElementById('nickname'), made = setNickname(field.value);
    if (!made.ok) { ui.toast(problem(made.code)); field.focus(); return; }
    nick = '';
    if (ui.view().type === 'join') return share();
    ui.redraw();
    ui.toast(fmt(T().welcome, { name: made.nickname }));
  }

  const settingsHTML = () => `${ui.settings()}<p class="fine">${esc(T().disclaimer)}</p>`;
  const askHTML = (what, text, yes) => (ask === what ? `<div class="card ask" role="alert"><p>${esc(text)}</p><div class="pick-row pick-2"><button type="button" class="btn" data-action="askNo">${esc(T().keepIt)}</button><button type="button" class="btn btn-main" data-action="askYes">${esc(yes)}</button></div></div>` : '');

  function meHTML(v) {
    const t = T(), name = getNickname();
    if (!name) return joinHTML(v);
    const mine = myReviews().filter(x => ui.known(x.recipe)), p = getPrivacy();
    const row = (key, title, sub) => `<button type="button" class="switch-row" role="switch" aria-checked="${p[key]}" data-action="privacy" data-value="${key}"><span><strong>${esc(title)}</strong><span class="fine">${esc(sub)}</span></span><span class="switch">${esc(p[key] ? t.on : t.off)}</span></button>`;
    return `<div class="me-head"><span class="avatar" aria-hidden="true">${esc((name.match(/[\p{L}\p{N}]/u)?.[0] || [...name][0]).toLocaleUpperCase(document.documentElement.lang))}</span><div><h1 class="view-title" tabindex="-1">${esc(name)}</h1><p class="view-sub">${esc(fmt(mine.length === 1 ? t.ratedOne : t.ratedMany, { n: mine.length }))}</p></div></div>
      <section class="card taste"><h2 class="group-title big">${esc(t.tasteTitle)}</h2>${tasteHTML()}</section>
      <div class="group"><h2 class="group-title big">${esc(t.privacyTitle)}</h2>
        ${row('keepChart', t.keepChart, t.keepChartSub)}
        ${askHTML('keepChart', t.keepChartAsk, t.keepChartYes)}
        ${p.keepChart ? row('showCuisines', t.showCuisines, t.showCuisinesSub) + row('showDiets', t.showDiets, t.showDietsSub) : ''}</div>
      <div class="group"><h2 class="group-title big">${esc(t.myRatings)}</h2>
        ${mine.map(x => `<button type="button" class="rating-row" data-action="reviews" data-value="${esc(x.recipe)}"><span>${esc(ui.dish(x.recipe))}</span><span class="review-stars">${esc(fmt(t.nOf5, { n: x.stars }))}</span></button>`).join('') || `<p>${esc(t.noRatings)}</p>`}</div>
      ${settingsHTML()}
      <div class="group last"><button type="button" class="btn" data-action="profileDelete">${esc(t.profileDelete)}</button>${askHTML('profile', t.profileAsk, t.profileYes)}</div>`;
  }

  /* ---------- taste chart ---------- */
  const nameOf = row => { const t = T(); return kind === 'cuisines' ? t['cuisine' + row.key] : row.kind === 'none' ? t.noDiet : row.kind === 'medical' ? t['medLabel_' + row.key] : t['filter' + row.key]; };

  /* The chart, or while there is too little for one, the same numbers as a list with bars. */
  function tasteHTML() {
    const t = T(), c = tasteChart(kind), most = (a, b) => b.count - a.count;
    if (!c.on) return `<p>${esc(t.tasteOff)}</p>`;
    const used = c.rows.filter(x => x.count).sort(most), rest = c.rows.filter(x => !x.count);
    const list = `<ul class="counts">${used.map(x => `<li><span>${esc(nameOf(x))}</span><span class="meter"><i style="width:${100 * x.count / c.max}%"></i></span><span>${x.count}</span></li>`).join('')}</ul>
      ${kind === 'cuisines' && rest.length ? `<p class="fine">${esc(fmt(t.notYet, { list: rest.map(nameOf).join(', ') }))}</p>` : ''}`;
    const why = { empty: t.tasteEmpty, 'few-menus': fmt(t.tasteFewMenus, { all: MIN_MENUS, n: MIN_MENUS - c.total }), 'few-kinds': fmt(kind === 'cuisines' ? t.tasteFewCuisines : t.tasteFewDiets, { n: MIN_KINDS }) }[c.reason] || '';
    const biggest = [...c.axes].sort(most).slice(0, MAX_AXES);
    return `<div class="pick-row pick-2">${ui.chip('taste', 'cuisines', t.tasteCuisines, kind === 'cuisines')}${ui.chip('taste', 'diets', t.tasteDiets, kind === 'diets')}</div>
      ${c.ready ? `${spider(c.axes.filter(x => biggest.includes(x)), c.max)}<p class="fine center">${esc(kind === 'cuisines' ? t.chartCuisines : t.chartDiets)}</p>
        <details><summary>${esc(t.chartList)}<svg class="chevron" aria-hidden="true" viewBox="0 0 24 24"><path d="M5 9l7 7 7-7"/></svg></summary>${list}</details>`
    : `${used.length ? `<p class="counts-title">${esc(fmt(c.total === 1 ? t.menusOne : t.menusMany, { n: c.total }))}</p>${list}` : ''}<p class="fine">${esc(why)}</p>`}`;
  }

  /* One shape in one colour, every point named with its number: nothing to look up, so no legend is needed. */
  function spider(axes, max) {
    const W = 340, H = 300, cx = W / 2, cy = 152, R = 80, LINE = 15, n = axes.length;
    const angle = i => 2 * Math.PI * i / n - Math.PI / 2;
    const at = (i, r) => [cx + r * Math.cos(angle(i)), cy + r * Math.sin(angle(i))];
    const xy = p => p.map(x => x.toFixed(1)).join(' ');
    const ring = r => 'M' + axes.map((_, i) => xy(at(i, r))).join('L') + 'Z';
    const grid = [0.25, 0.5, 0.75, 1].map(k => ring(R * k)).join('') + axes.map((_, i) => `M${cx} ${cy}L${xy(at(i, R))}`).join('');
    const points = axes.map((x, i) => at(i, R * x.count / max));
    // long names go over two or three lines
    const lines = s => s.replace(/-/g, '- ').split(' ').reduce((out, w) => {
      const joined = out.length ? out.at(-1) + (out.at(-1).endsWith('-') ? '' : ' ') + w : '';
      if (joined && joined.length <= 13) out[out.length - 1] = joined; else out.push(w);
      return out;
    }, []);
    const labels = axes.map((x, i) => {
      const [lx, ly] = at(i, R + 14), c = Math.cos(angle(i)), s = Math.sin(angle(i)), text = lines(nameOf(x)), last = text.length;
      const top = ly + (s < -0.5 ? -last * LINE : s > 0.5 ? 10 : 4 - last * LINE / 2);
      const line = (w, k, cls = '') => `<tspan${cls} x="${lx.toFixed(1)}" y="${(top + k * LINE).toFixed(1)}">${esc(w)}</tspan>`;
      return `<text text-anchor="${Math.abs(c) < 0.2 ? 'middle' : c > 0 ? 'start' : 'end'}">${text.map((w, k) => line(w, k)).join('')}${line(x.count, last, ' class="n"')}</text>`;
    }).join('');
    return `<svg class="spider" role="img" aria-label="${esc(T().chartAlt + ' ' + axes.map(x => nameOf(x) + ' ' + x.count).join(', '))}" viewBox="0 0 ${W} ${H}">
      <path class="grid" d="${grid}"/><path class="shape" d="M${points.map(xy).join('L')}Z"/>${points.map((p, i) => `<circle cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="4.5"><title>${esc(nameOf(axes[i]))}: ${axes[i].count}</title></circle>`).join('')}${labels}</svg>`;
  }

  /* ---------- what the person does ---------- */
  const setSwitch = (key, on) => { const r = setPrivacy(key, on); if (!r.ok) ui.toast(problem(r.code)); ui.redraw(); };
  const actions = {
    me:       () => { ask = ''; if (!['me', 'join'].includes(ui.view()?.type)) ui.show({ type: 'me', ret: ui.view() }); },
    reviews:  el => ui.show({ type: 'reviews', recipe: el.dataset.value, ret: ui.view() }),
    rate:     el => ui.show({ type: 'rate', recipe: el.dataset.value, ret: ui.view() }),
    star:     el => { draft.stars = +el.dataset.value; ui.redraw(); },
    reviewTag: el => { const x = el.dataset.value; if (!draft.tags.delete(x)) draft.tags.add(x); ui.redraw(); },
    photoDrop: () => {
      const d = draft, { photo, url } = d;
      Object.assign(d, { photo: null, url: '', problem: '' });
      ui.redraw();
      ui.toast(T().photoRemoved, { undo: () => { if (draft === d) { Object.assign(d, { photo, url }); ui.redraw(); } } });
    },
    reviewSave: () => share(),
    reviewDelete: el => removeReview(el.dataset.value),
    join,
    taste:    el => { kind = el.dataset.value; ui.redraw(); },
    privacy:  el => {
      const key = el.dataset.value, on = !getPrivacy()[key];
      ask = '';
      if (key === 'keepChart' && !on && tasteChart('cuisines').total) { ask = 'keepChart'; return ui.redraw(); }   // it deletes the counts, so ask first
      setSwitch(key, on);
    },
    profileDelete: () => { ask = 'profile'; ui.redraw(); document.querySelector('.ask')?.scrollIntoView({ block: 'center' }); },
    askNo:    () => { ask = ''; ui.redraw(); },
    askYes:   async () => {
      const what = ask;
      ask = '';
      if (what === 'keepChart') return setSwitch('keepChart', false);
      const gone = await deleteProfile();
      dropDraft();
      [...urls.keys()].forEach(forget);
      ui.redraw();
      ui.toast(gone.ok ? T().profileGone : problem(gone.code));
    }
  };

  document.addEventListener('input', e => {
    if (e.target.id === 'comment' && draft) draft.comment = e.target.value;
    if (e.target.id === 'nickname') nick = e.target.value;
  });
  document.addEventListener('keydown', e => { if (e.target.id === 'nickname' && e.key === 'Enter') { e.preventDefault(); join(); } });
  document.addEventListener('change', async e => {
    if (!e.target.dataset?.photo || !draft) return;
    const d = draft, made = await preparePhoto(e.target.files?.[0]);
    if (draft !== d) return;
    if (made.ok) { if (d.url) URL.revokeObjectURL(d.url); Object.assign(d, { photo: made.blob, url: URL.createObjectURL(made.blob), problem: '' }); }
    else if (made.code !== 'no-file') d.problem = made.code;
    ui.redraw();
  });

  return {
    actions,
    views: { me: meHTML, join: joinHTML, reviews: reviewsHTML, rate: rateHTML },
    count: ctx => { if (communityOn()) countMenu(ctx); },
    /* the row on a recipe */
    row: id => { const t = T(), mine = myReview(id); return `<button type="button" class="rating-row" data-action="reviews" data-value="${esc(id)}"><span><strong>${esc(t.reviewsTitle)}</strong><span class="fine">${esc(mine ? fmt(t.youGave, { n: mine.stars }) : t.noReviewsShort)}</span></span>${ui.next}</button>`; },
    /* after the last step of cook mode: ask once, not again for a dish that has a rating */
    finished: id => { if (!communityOn() || myReview(id)) return false; setTimeout(() => ui.show({ type: 'rate', recipe: id, ret: ui.view() }), 0); return true; }
  };
}
