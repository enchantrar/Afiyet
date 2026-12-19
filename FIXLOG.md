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

## 6. Still open
- ⏳ Wire `js/app.js` into `index.html` + single stylesheet + service worker caching `data/`, coordinated with the visual-redesign session, which committed `recipes.js` (10ed5dd) and edits `index.html`.
- ❗ Choose one catalogue: `data/*.json` (tag-checked) vs `recipes.js` (17 recipes). `recipes.js` recipes can be converted into `data/`.
- Real-browser click-through after wiring.
