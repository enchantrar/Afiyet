# Afiyet: QA / code-quality fix log

Branch `db-pivot`, 2026-12-19. Scope: audit of the Gemini version (`index.html` at 9539762, `api/generate.js`)
and the move to a recipe catalogue ("database version").

Status key: ✅ fixed in new code · ⏳ fixed in new code, not wired into `index.html` yet · ❗ needs a decision · ℹ️ note

---

## 1. Root cause: why the old code was "left ear with right hand"

The app asked an AI for a menu, then asked the AI to audit itself, then checked it again with regexes,
then sent it back to the AI up to 2 more times, then called the AI again to translate it on a language
switch, and again for every recipe. That's up to 6 paid calls per menu, plus about 600 lines of prompt
text, all to approximate one thing a database does directly: *"this dish contains no dairy."*

**Fix:** diet safety is now computed from ingredient tags.

- `data/ingredients.json` tags each ingredient once (yogurt = `dairy` + `yogurt`).
- `js/rules.js` lists each diet as forbidden tags (Lactose-free forbids `dairy`).
- A recipe fits only if none of its ingredients carries a forbidden tag. It's deterministic, instant,
  works offline and costs no API calls.
- Bilingual text is stored in the data, so a language switch is a re-render, not a translation call.

| | Gemini version | Catalogue version |
|---|---|---|
| API calls per menu | 1 generate + 1-3 audits + 1 per recipe + 1 per language switch | 0 |
| Diet guarantee | "best effort" + regex net (menus only, not recipes) | every ingredient checked by rule |
| Offline | no | yes (data cached by the service worker, after wiring) |
| Code | one 2,459-line file | `js/` modules: rules 75 lines, engine 110, app ~430, i18n; data in JSON |

## 2. Bugs found in the Gemini version

### Safety / security
| # | Issue | Status |
|---|---|---|
| S1 | `/api/generate` is an open proxy: anyone can send any prompt and any `max_tokens` on your Gemini key. No auth, no rate limit. | ✅ new app never calls it. ❗ delete `api/generate.js` and the Vercel `GEMINI_API_KEY` once the catalogue ships |
| S2 | XSS: AI text (and saved menus from localStorage) went into `innerHTML` unescaped: menu, recipe, shopping list, saved drawer. | ✅ everything goes through `esc()` |
| S3 | Dish names were injected into `onclick="fetchRecipe('…')"` with only `'` escaped. A name containing `"` breaks the page or injects script. | ✅ no inline handlers. One delegated listener with `data-action` |
| S4 | **Recipes were never diet-checked.** The keyword check covered menu names only, so a lactose-free menu's recipe could include butter. The recipe prompt passed the raw key "chemo", not the rules. | ✅ recipes are the data that gets checked |
| S5 | **Weekly plan and "regenerate day" skipped the audit entirely** for medical diets. | ✅ same engine as single menus |
| S6 | "Plan My Week" reopened the saved plan even after you changed cuisine or diet, so a chemo user could see last week's non-chemo plan. | ✅ plan is rebuilt when cuisine/meal/diet differ |
| S7 | "Regenerate day" used today's settings, not the plan's (memory note from Dec 1). | ✅ uses `week.ctx` |
| S8 | Opening a saved menu silently set the global medical mode. The next "Generate" in General mode then used a hidden medical prompt. | ✅ saved menus render from their own stored context, global state untouched |
| S9 | Runny-yolk eggs (çılbır, shakshuka) would pass the TB "no undercooked eggs" rule. | ✅ marked `raw` (= undercooked) in data |
| S10 | Mobile demo data shows the hand-tagging hazard: *menemen* tagged `gluten-free` while serving crusty bread. | ℹ️ reason diets are computed, never typed |

### Broken or wrong behaviour
| # | Issue | Status |
|---|---|---|
| B1 | Switching language while the **weekly plan** was open replaced it with the last single menu (`translateMenu` → `renderMenu`). | ✅ |
| B2 | Language switch fired a paid translation call each time. Quick double toggles raced, and failures were silent. | ✅ no call |
| B3 | "Surprise Me" in Medical mode didn't pick a cuisine, so with none selected it just showed "pick a cuisine". | ✅ picks among cuisines that can build a menu |
| B4 | Regenerate / Surprise / Week could be clicked during a request, causing parallel calls where the last response won. | ✅ synchronous now |
| B5 | Saved menus showed shopping list / filter tags / servings from *current* toggles, not the saved menu. | ✅ |
| B6 | Saved goiter menus lost the goiter type. | ✅ stored in ctx (`goiter-hashimoto` / `goiter-iodine`) |
| B7 | Filter tags on results always in English (raw keys) even in TR. | ✅ |
| B8 | Recipe panel, error messages, "prep/cook/Serves/Ingredients/Method/Notes/Close Recipe" were English-only. | ✅ |
| B9 | Gemini errors (quota 429 etc.) returned HTTP 200 with empty text. The client then failed on `JSON.parse('')` with a generic error. | ✅ (no API) |
| B10 | Language and theme reset on every visit. Dark mode ignored the system setting. | ✅ saved, defaults from system |
| B11 | Glucose-free and Keto filters were a single sentence to the AI with no check. | ✅ real rules (Keto is approximate, see D4) |
| B12 | Servings: AI wrote "serves N" freehand, nothing was scaled. | ✅ amounts scale with the Serves buttons, live |

### Clumsy / dead code
| # | Issue | Status |
|---|---|---|
| C1 | ~500 lines of old "Sims 2" periwinkle CSS, then a "warm redesign" block overriding it (two stylesheets fighting). | ⏳ to be merged into one stylesheet, waiting on visual-redesign session |
| C2 | `manifest.json`, `<meta theme-color>` and the share image still use the old periwinkle colours. | ✅ share image warm; ⏳ manifest/meta |
| C3 | Dead/duplicate: `canGenerateNow`, `medicalReady`, `medicalPrompts` + `medicalForbiddenLists` + `FILTER_RULES` (same rules typed 3 times), `starter/main/dessertTypePools`, `defaultDishBans`, `cuisineExpansions`, unused `model` param, two `DOMContentLoaded` listeners, stale comments ("cuisine grid only shown in general mode"). | ✅ replaced by one `rules.js` |
| C4 | Divs used as buttons, not keyboard-accessible. | ✅ `<button>` / `role="button"` + Enter/Space, aria-pressed/expanded |
| C5 | Share image drew on a 1400 px canvas, then copied it to a trimmed one. | ✅ measure, then draw once |
| C6 | `vercel.json` rewrite `/api/(.*) → /api/$1` does nothing. | ❗ delete with S1 |
| C7 | README out of date ("10 cuisines", "no backend"). | ⏳ |
| C8 | `mobile/` (Expo source) is served publicly by Vercel as static files. | ℹ️ harmless; add `.vercelignore` if wanted |

## 3. Medical rule content issues (for you / a dietitian)

| # | Issue | Status |
|---|---|---|
| D1 | Chemo prompt forbade all grains incl. rice, yet "preferred" white rice / GF pasta / oats. It forbade red meat, yet preferred lamb. | ✅ **user decision 2026-12-19:** only basmati allowed, oats forbidden, lamb allowed, beef/pork forbidden. Applied in `rules.js` |
| D2 | TB prompt: vitamin C "at lunch and dinner" vs "at main and dessert". | ❗ positive rules aren't enforced yet anyway |
| D3 | Positive rules (gout: cherries + low-fat dairy; heart: one omega-3; hashimoto: selenium + zinc; protein in every course) are **not enforced**. Only forbidden lists are. | ❗ could become "prefer" rules in the picker |
| D4 | Keto rule is approximate (no carb counting). Pear passes. | ❗ |
| D5 | Cinnamon/cloves are tagged `spice`, so chemo excludes them (prompt only named hot spices). Conservative choice. | ❗ confirm |
| D6 | All 27 seed recipes are `status: "draft"`. Medical menus show a "not yet reviewed by a dietitian" note until a recipe is marked `reviewed`. | ℹ️ |

## 4. New QA tooling

`node tools/check-catalogue.mjs` (or `npm run check`), to run before every recipe drop:
- integrity: unknown ingredient ids/tags/units, missing EN/TR text, duplicate ids, step count mismatch
- **text lint:** the old regex safety net, now aimed at authors (it caught "serve with bread" on a gluten-free recipe and the missing `zucchini` ingredient)
- engine self-tests: every picked menu re-verified against its rules; lactose-free + chemo never gets yogurt; scaling
- coverage matrix: which cuisine × meal × diet can build a full menu

Current result: 27 recipes, 0 errors. Lunch/dinner fully covered for Turkish + Mediterranean across all
17 diets. Breakfast has gaps (Mediterranean has no bread item; vegan/chemo Turkish breakfast).
Other 7 cuisines show "Coming soon".

## 5. Language and data layer (second pass, 2026-12-19)

| # | Change | Status |
|---|---|---|
| L1 | **No long dashes** (em dash and en dash) anywhere in recipe text, ingredient names or UI strings (user's house style: it reads like AI writing). Ranges use a hyphen ("15-20 minutes"). The checker fails on any long dash. | ✅ |
| L2 | Stock copywriting words (velvety, perfect, vibrant, eşsiz, muhteşem, enfes…) give a checker warning. Descriptions say what the food is. | ✅ |
| L3 | Proper plurals instead of tacking on "-s": ingredients carry `en` (weights and counts above 1) and `one` (singular). Units carry `many` (cloves, bunches). Output: "1 egg", "4 eggs", "2 cloves garlic", "½ bunch fresh dill", "salt (to taste)". Turkish never pluralises after a number and drops "adet": "4 yumurta". Fractions show as ½ ¼ ¾. | ✅ unit-tested in the checker |
| L4 | Both languages must have the same UI keys (checker error otherwise). | ✅ |
| L5 | Comfort/flavour tags (`tags`: soup, baked, mild, herby…) have EN/TR labels in `js/i18n.js` FLAVOURS. Unknown tags give a warning. | ✅ (filter UI comes with the wiring step) |
| L6 | `recipes.js` converted: 6 new dishes into `data/recipes/from-recipes-js.json` (first full French menu). The other 11 duplicated existing dishes. Hand-typed diet lists dropped and recomputed from ingredients. Note: 2 of its "chemo-safe" desserts use cinnamon, which D5 treats as a forbidden spice. | ✅ |
| L7 | Data loading for web + Capacitor (`js/data.js`): bundled files with relative paths, so it works offline from first launch with no server and no service worker. Optional remote drops via one constant `REMOTE_BASE`, a whole-number `version` in `data/manifest.json`, and downloads cached only once complete. | ✅ tested with a stubbed fetch: same version, newer drop, next start |
| L8 | localStorage keys documented and stable: `afiyet_prefs`, `afiyet_saved` (v2 entries = recipe ids), `afiyet_week_v2`. | ✅ |

Catalogue now: 158 recipes (27 seed, 125 from the recipe session, 6 converted), 0 errors.

## 6. Diet rules and wiring (third pass, 2026-12-19)

| # | Change | Status |
|---|---|---|
| W1 | **Yogurt swap by diet** (0c47167): recipes keep plain `yogurt`; the engine swaps it per diet. GI and Lactose-free get lactose-free yogurt, then coconut or almond yogurt; Vegan gets any plant yogurt; GI + Vegan gets coconut or almond only. Shopping lists use the swapped item. | ✅ checker self-tests |
| W2 | GI chemo bans added sugar and honey; gout bans honey. GI keeps all spices banned, cinnamon included (user decision); fresh ginger is allowed (tagged herb), ground ginger is not. Basmati is the only grain; lamb is allowed. | ✅ |
| W3 | **Site wired to the catalogue** (f021d34): `index.html` loads `js/app.js` as a module; no inline script, no inline onclick, no Gemini call in the user path. `recipes.js` removed (and from the build list). | ✅ |
| W4 | One stylesheet `css/app.css`: warm palette as the base (no override block), old periwinkle rules deleted, every control at least 44px, hover effects only on devices that hover. | ✅ |
| W5 | Cuisines that cannot build a full menu for the chosen diet are hidden; if none fit, a plain message says so. Missing choices give a toast and a pulse on the control; the Generate button is never disabled. | ✅ |
| W6 | "Comfort & flavour" chips (soup, mild, herby…) built from the tags recipes actually use. They are a preference: chosen tags are used when a course has matches, otherwise the whole pool. | ✅ |
| W7 | `sw.js`: relative paths (works from any host or subfolder), cache `afiyet-v3`, app files and `data/*.json` network-first with offline fallback, recipe files pre-cached on install. Website only; the Android app does not need it. | ✅ |
| W8 | `manifest.json`: name and short name "Afiyet", warm colours, relative start URL and icons, no long dash. | ✅ |
| W9 | Missing UI string `menuTitle` added (it was used but never defined). | ✅ |

**Test run** (headless Chrome over DevTools, local server): 26 of 26 checks pass, no JavaScript errors. Covered: catalogue load,
missing-choice toasts, menu with 3 courses, recipe panel, rescaling to 4 people, shopping list, EN/TR switch keeping the menu and the
weekly plan, saving, weekly plan with a locked day surviving a regenerate, medical mode without a condition, GI hiding French (no GI
dessert yet), 15 GI menus with no regular dairy in any open recipe, goiter type chips, old AI saved menu opening read-only with its
text escaped, dark mode, offline reload from the cache, no sideways scroll and all tap targets at least 44px at 360px and 820px.
One fix came out of it: the top bar toggles were 38-40px, now 44px.

## 7. Cook mode, phone tabs and regression (2026-12-21)

| # | Change | Status |
|---|---|---|
| C1 | **Cook mode** (`js/cook.js`, `css/cook.css`): opens from an open recipe; one step at a time, ingredients scaled and swapped for the diet, and a line next to every step naming the swap, because step text still names the original ingredient. The screen stays awake. Browser back, Escape and Close leave it; a reload returns to the same step. | ✅ |
| C2 | **Step timers** (`js/timers.js`): durations found in EN and TR step text, lower number of a range. Alarm = sound made in code, vibration and a dialog, repeated for 1 minute. Timers keep running when cook mode closes or another dish is opened. | ✅ checker tests |
| C3 | **Phone tabs** below 768px: Menu, Weekly plan, Shopping list, Saved, with empty states. The plan now names its diet and says so when it was made for other choices. | ✅ |
| C4 | **Gelatine passed Vegetarian and Vegan** (it had no tag). New tag `animal-product`, forbidden for Vegetarian, Vegan and Pescetarian (that filter already bans everything meat-derived, chicken stock included). | ✅ checker self-test |
| C5 | **Saved menus and stored weekly plans were not re-checked**: after a recipe or rule change they could show a dish that no longer fits the diet. A saved menu now says so instead; a plan is rebuilt. | ✅ |
| C6 | Turkish screen readers heard English labels (language, theme, saved, close). | ✅ |
| C7 | Keyboard focus was lost after every click that redraws (cuisine, recipe, lock day). | ✅ |
| C8 | "Missing option" toast stayed after the option was chosen; new flavours were ignored by Regenerate Week; the right panel kept its old scroll position. | ✅ |
| C9 | Checker: warns when a step cooks longer than the cook time, or waits 1 hour or more without the new optional field `wait` (whole minutes, 480 = overnight, shown as "8 h waiting"). | ✅ |
| C10 | **GI bans undercooked egg, meat and fish** (user decision 2026-12-21): same groups as TB, on top of raw vegetables. Lamb stays allowed only when cooked through. No recipe left the GI list because of it. | ✅ checker self-tests |
| C11 | **Filters No pork and No alcohol** (user decision 2026-12-21). On: banned in every cuisine, menu, plan, Regenerate, Surprise Me, and in saved menus and plans made before. Off: nothing changes. No pork hides 9 recipes, No alcohol 3, all but one French; no cuisine loses a full menu, also combined with any one filter and any medical mode. | ✅ checker and browser tests |
| C12 | How doubtful items are tagged: gelatine = blocked by No pork (source not stated); vanilla extract = swapped for alcohol-free vanilla under No alcohol; vinegar, balsamic, Dijon mustard and sucuk (beef in Turkey) = allowed. | ❗ confirm mustard and sucuk |
| C13 | Web fonts blocked the whole page while loading, so a slow connection showed nothing. They now load in the background. | ✅ |

**Test:** `node tools/test-app.mjs` clicks through everything in headless Chrome at 360, 820 and 1280px, EN and TR, then
stops the server and tests offline. Result 2026-12-21: 932 of 932 pass.

## 8. Still open
- **Android back button quits the app** in the APK, also from cook mode: Capacitor has no back handling without the `@capacitor/app` plugin (android side).
- Vibration in the APK needs the `VIBRATE` permission; the wake lock and the alarm sound need a test on a real phone.
- Doubtful ingredients for vegetarians, not changed: Parmesan, pecorino and Gruyère (traditionally made with animal rennet).
- GI does not block gelatine, although GI bans pork and beef. No GI recipe uses it today; needs the user's or a dietitian's decision.
- Recipe content: "Rice & Yogurt Breakfast Soup" is also tagged for dinner, so it shows up in dinner menus. Rename it or drop dinner (recipes session).
- Breakfast gaps remain for strict diets (honest counts, user decision).
- Your decision: delete `api/generate.js` and the Vercel `GEMINI_API_KEY` once v2.0 is live (the endpoint is still open, S1).
- Your decision: D2 (TB vitamin C), D3 (positive diet rules not enforced), D4 (Keto is approximate).
- New APK build and a test on a real phone.
