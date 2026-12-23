# Afiyet 2.0: handoff (read this first)

Start of every session: one Claude session in this folder, the user says "continue Afiyet".
That session is the **orchestrator**. It reads this file, checks `git log` and `git status`,
then starts the project agents in `.claude/agents/` as background agents when work needs doing.
Every agent updates the **Status** section below before it stops.

## Rules everyone follows
- Branch **`v2.0`** only. `main` is the live site; never commit there. Never push: the CLI has
  no GitHub login, so the user pushes with GitHub Desktop.
- One owner per file area, to avoid clashes:
  - **afiyet-engine**: `index.html` script, `js/`, `sw.js`, `tools/`, `data/ingredients*.json`, `data/manifest.json`
  - **afiyet-recipes**: `data/recipes/*.json` (asks engine for new tags or rules)
  - **afiyet-ui**: `css/`, markup and visual parts of `index.html`, icons, splash (after the engine wiring is in)
  - **orchestrator**: `android/`, `capacitor.config.json`, `package.json`, `tools/build-www.mjs`, this file
- `node tools/check-catalogue.mjs` must show 0 errors before any commit.
- Commit in small clear steps, ending with the Co-Authored-By line.
- Text style (the user's rules): no em or en dashes, plain words, EN + TR for everything.
- Medical safety comes from code rules + dietitian review, never from ratings. All recipes stay
  `status: "draft"` until reviewed.

## Decisions (user)
- Warm v1 palette: cream #FAF6EF, amber #D4890A, rust #C04F1B, dark brown header. Flat white
  cards, one accent, no bevels, 12 to 16px radius, 44px touch targets, phone 360px to tablet.
- Missing option = toast saying what is missing + scroll + highlight. Never a silent disabled button.
- Menus come from the recipe catalogue, not Gemini. Gemini/Claude only draft recipes internally.
- GI also bans undercooked egg, meat and fish (2026-12-21). Filters **No pork** (Domuz etsiz, gelatine included) and **No alcohol**
  (Alkolsüz, cooked alcohol included, vinegar allowed) ban matching recipes everywhere while on, older menus too (2026-12-21).
- GI cancer (chemo): only basmati rice among grains, no oats, lamb allowed (not veg/vegan/pesc),
  no beef/pork. Other contradictions: see FIXLOG.md section 3.
- Strict diets: hide cuisines with no fitting recipes, offer comfort/flavour filters.
- Recipe targets: 100 per cuisine + 50 per cuisine per medical mode where honest. Italian goes under Mediterranean.
- App: name **Afiyet**, id **com.afiyet.app**, Android first via Capacitor, iOS later (user has a MacBook).
- Hosting: Vercel for now (branch previews). Move to Cloudflare Pages (or Vercel Pro) before commercial launch.
- Later: ratings/comments (Supabase), monthly recipe drops via REMOTE_BASE in js/data.js.

## Build the Android app
`npm run build:app` (copies the web app to www/ and syncs), then
`cd android && JAVA_HOME="/c/Program Files/Android/Android Studio/jbr" ./gradlew assembleDebug`.
APK: `android/app/build/outputs/apk/debug/app-debug.apk`. The user's Honor phone isn't seen over
USB through the hub/MacBook cable, so they install the APK file by sending it to themselves.

## New computer (2026-12-23)
- Clone https://github.com/enchantrar/Afiyet, branch `v2.0`, run `npm install`. Open the folder in Claude (desktop app, Code) and say "continue Afiyet".
  The agents are in `.claude/agents/`. Claude's private notes stay on the old PC, so this file is the record.
- Tests: `node tools/check-catalogue.mjs`, `node tools/test-profile.mjs`, `node tools/test-app.mjs` (about 8 min). They need Google Chrome.
- APK: needs Android Studio (SDK and its bundled Java). `npm run build:app`, then in `android/` run `gradlew assembleDebug` with ANDROID_HOME and
  JAVA_HOME set. Bump versionCode and versionName in android/app/build.gradle for each test APK given to the user.
- On `main`, GitHub Desktop may offer thousands of generated files: copy the ignore list from `.gitignore` on v2.0 into `.git/info/exclude`.
- Open question for the user: stop offering bread-only dishes (Simit, plain loaves, Pan con Tomate) as a breakfast menu dish? Recipes would stay.

## Status (update before stopping)
- 2026-12-19: v2.0 has the warm design, the catalogue engine and 271 draft recipes (Turkish 138,
  Mediterranean 100, plus older drafts). Capacitor shell committed (62e57ef); first debug APK built.
- Engine, done: the yogurt swap and the GI sugar/honey and gout honey bans (0c47167). The site is wired to the catalogue (f021d34):
  module `js/app.js`, one warm touch-first stylesheet `css/app.css` (44px targets), `recipes.js` removed (also from
  `tools/build-www.mjs`), `sw.js` with relative paths and network-first `data/`, manifest "Afiyet" in warm colours, flavour chips,
  cuisines hidden per diet. Details in FIXLOG.md section 6.
- Engine 2026-12-21, done: cook mode (`js/cook.js`, `js/timers.js`, structural `css/cook.css`), phone tab bar markup and logic,
  gelatine blocked for vegetarian/vegan/pescetarian, saved menus and plans re-checked against the diet, optional recipe field
  `wait`, new checker warnings. Browser test for every flow: `node tools/test-app.mjs` (932 of 932 pass). Details in FIXLOG.md section 7.
- UI 2026-12-21: first UI pass done (d9aee83, 6d53d0a): visible New Menu button, 4.5:1 text contrast, bigger recipe text, toast
  under the header, weekly labels never wrap, warm egg icons. App icon and splash sources are in `icons/source/`; android/ still
  has the old ones. Bottom tab bar (user approved): CSS is ready (`nav.tabbar`, `.tabbar-item`, below 768px), tested only with mock
  markup; engine adds the real markup. Status bar fix and `tools/device-preview.html` (serve the repo with `python -m http.server`)
  are from 2026-12-19. Not yet checked on the user's phone: needs a new APK. Cook mode has had no visual pass yet.
- **Next:** the UI pass (the user has a fix list), then a new APK and phone test, then the other cuisines (French next).
- Open (engine): the Android back button quits the APK until `@capacitor/app` is added; recipes that wait 1 hour or more need the `wait` field
  (`export const waits = { 'recipe-id': 480 }` in the batch source, see `tools/recipes/build.mjs`). The "Rice & Yogurt Breakfast Soup" is tagged for dinner too (recipes). Deleting `api/generate.js` and the Vercel
  key after launch is the user's call. Medical questions D2-D4 in FIXLOG.md wait for the user.

- Orchestrator 2026-12-21: APK 2.0-test2 built with the egg on rust icon. MainActivity handles Android back (leaves cook mode first, then
  sends the app to the background), dark strips sit behind the clock and gesture bar, and VIBRATE is allowed. Checked on an Android 14 emulator
  (menu, recipe, cook mode, back); the user still has to test it on the phone. Build needs `ANDROID_HOME` set to the Android SDK folder.
- User brief for the redesign (2026-12-21): follow "The Design of Everyday Things" (Don Norman) and good UI/UX rules throughout. Accounts,
  ratings and comments get a UI now, the backend comes later. Clickable mock-up, waiting for the user: https://claude.ai/artifact/XQJe5bBTbWJUs5waJRPryC
  Ratings are about taste only, and a cook's diet is shown to others only if that cook turns it on.
  **APPROVED 2026-12-21: build it in the app**, with matching app icon (same egg on the pastel) and a dark mode of its own. Accounts, ratings,
  photos and the taste chart stay hidden behind one flag until a backend exists. Source and pictures: `docs/redesign/`.
- **Review photo (user):** take or choose a photo when rating a dish, preview, remove; shown on the review. Re-encode the picture on the device
  before it is ever sent, so location and time data are gone. The backend will need a way to report and remove photos.
- **Taste chart (user):** spider chart on the profile, two views, Cuisines and Diets, both counting menus made. Three switches, all OFF at first:
  keep my taste chart (counting only starts when on), show cuisines on my profile, show diets on my profile (health information, always its own
  switch). Turning the first off deletes the counts and turns sharing off.
- Typography (user, 2026-12-21): the app needs better typography. Open task for afiyet-ui, to look at together with the user: show options
  on real screens first, do not switch fonts before they choose. Now: Nunito for text, Lora italic for the logo. Needs: full Turkish letters
  (ğ ş ı İ ç ö ü), easy to read at arm's length while cooking, clear numbers for amounts and timers, a licence that allows use in an app,
  and font files bundled in the app (today they load from Google Fonts, so a phone that is offline can fall back to its own font).
  Style reference the user loves: the book "Dessert Person" by Claire Saffitz (slanted, very round geometric sans; blood orange reds). Three free
  options, Urbanist, Jost and Josefin Sans + Figtree, are on the "Fonts" page of the mock-up canvas. **User chose Urbanist** (2026-12-21): slanted 600 to 700 for titles,
  dish names and timers, upright for everything people read while cooking. Lists need air: "You need now" uses 20px text and a line per item.
- **Colour (user, 2026-12-21): pastel blood orange.** It replaces the dark brown header and amber accent once the redesign is built. Values in the
  mock-up: header #F5A893 with #3B130C text, highlights #FBDDD2, page #FFF8F3, main buttons #B83A26 with white text, text #2E120C.
- **Orchestrator 2026-12-23: redesign built and checked.** UI commits 1d153c1, 8325328, a3908ae plus finishing touches; engine f5a9bc2
  (js/profile.js, js/photo.js, tools/test-profile.mjs; UI wiring in js/community.js). Tests on the final code: test-app 1645 of 1645, test-profile 68 of 68,
  check-catalogue 0 errors. APK 2.0-test3 (versionCode 4) checked on the Android 14 emulator: home, menu, recipe, cook mode, back button, icon.
  Not yet on the user's phone. Community screens are hidden (COMMUNITY = false) until a backend exists; the backend must strip photos again
  and offer report and remove. Camera, iPhone HEIC photos and Safari are untested.
- **User decision 2026-12-23:** no bread or pastry section in menus; people decide on bread themselves. The first breakfast dish is labelled "On the side" / "Yanında" (b980f43).
- Next for recipes: fill the new `wait` field (60 recipes, syntax in FIXLOG.md section 7).

### Recipes status (recipes session, 2026-12-21)
- **Done and committed:** Turkish 138 (`data/recipes/turkish.json`), Mediterranean 100 (`data/recipes/mediterranean.json`:
  Italian 43, Greek 26, Spanish 18, Levantine 11), French 115 (`data/recipes/french.json`, sources `tools/recipes/src/fr/`).
- **Counts that fit** (total; breakfast S/M/D; lunch-dinner S/M/D), including older drafts:
  Turkish 158: GI 44 (5/5/8, 11/16/13), hypo 113, diabetes 107, heart 95, gout 98, Hashimoto 113, vegan 77.
  Mediterranean 110: GI 21 (2/3/3, 5/6/7), hypo 75, diabetes 69, heart 62, gout 71, Hashimoto 76, vegan 52.
  French 118: GI 37 (3/3/4, 10/13/10), hypo 95, diabetes 91, heart 82, gout 85, TB 109, Hashimoto 88, iodine goiter 118, vegan 48 (4/4/4, 24/9/10).
- French now builds a full menu for every single diet at every meal, GI included (before: no GI dessert).
- **Gaps:** French GI 37 and vegan 48 are under 50, and GI + vegan has no breakfast main. Mediterranean GI breakfast starters = 2
  (target 3 or more per slot). Honest counts per the user's decision: don't pad with inauthentic dishes.
- GI rule for undercooked egg, meat and fish: done by the engine (95b4d30).
- **User review:** Turkish and Mediterranean samples reviewed, notes applied. **French sample waits for the user** (not published yet):
  fr-boeuf-bourguignon, fr-celeri-remoulade, fr-galette-champignons, fr-blanquette-agneau, fr-blanc-manger, fr-gateau-yaourt-amandes.
- **Next, after the French review:** Mexican, Indian, Asian, African, Americas, Eurasian (~100 each; natural fits first, then Stevia-code adaptations).
- **Safety and data pass (2026-12-21):** soft eggs, unclear egg, fish and beef steps fixed or flagged `raw`; cook times corrected in 22
  recipes; soaking, chilling and rising of 1 hour or more is stated in the recipe notes ("Plan ahead").
  The checker still warns about those waits because there is no separate `wait` field. Unsalted mustard powder is now in the Stevia code.

### Recipe decisions (user, 2026-12-19)
- Italian lives under Mediterranean. Honest counts for strict diets. Each cuisine gets a 6-recipe review sample before the next.
- Yogurt depends on the diet: GI and lactose-free get lactose-free yogurt, then coconut/almond (no soy or pea); vegans get any plant
  yogurt; everyone else gets normal yogurt. Keep plain `yogurt` in recipes; the engine swaps it.
- GI: basmati is the only grain, lamb is allowed, no added sugar or honey, no spices (cinnamon included), **fresh ginger allowed**
  (ingredient `ginger` is tagged herb; `ground-ginger` stays a spice).
- **The Stevia code** (the user's name): researched safe swaps written explicitly into recipes. Data: `data/stevia-code.json`;
  readable version: `docs/substitutions.md`. Pure stevia for non-structural sugar; almond flour (the only flour that also
  fits GI), hazelnut, chickpea, buckwheat, coconut and whole-wheat flours; no-flour thickening. Never erythritol blends,
  never potassium salt substitutes. The recipes role should propose new researched swaps on its own.
- Design out small amounts that block a whole diet (e.g. 1 tbsp of flour) where the cuisine allows.

### Recipe workflow (reuse this)
1. Write a batch as `tools/recipes/src/<cuisine-dir>/NN-name.mjs` with the `R(native, id, course, 'BLD', serves, prep, cook,
   'fried'|'', [en name, desc], [tr name, desc], 'ingId amt unit [raw]; ...', stepsEn[], stepsTr[], notes?)` helper from `lib.mjs`,
   plus `export const tags = {id: 'flavour,tags'}` (only js/i18n.js FLAVOURS).
2. New ingredients: `node tools/recipes/add-ing.mjs new.json` (pc ingredients need "one"; tags only from rules.js TAGS).
3. `node tools/recipes/build.mjs tools/recipes/src/<dir> <Cuisine> data/recipes/<cuisine>.json`, add the file to the manifest,
   run `node tools/check-catalogue.mjs` (0 errors; no long dashes or stock words), then `node tools/recipes/stats.mjs . <Cuisine>`
   (counts per mode per course/meal, after swaps). `blockers.mjs` lists small amounts that block whole diets.
4. Review page: artifact "Afiyet Turkish recipe review", https://claude.ai/artifact/7og2xWNUsRDbRYhKpoq9VA
   (slug 371b19cc-935d-4132-93b1-b9c7ba6c33c1; page source `tools/recipes/review/index.html`). Rebuild the data with
   `node tools/recipes/review-data.mjs . <out>/recipes.json`, add the new cuisine's 6 ids to `SAMPLES` and set `NEWEST`
   in index.html, then republish both files to that slug. The user's OK/Change marks are saved in its db collection
   `reviews`, and the user also pastes them as text.
