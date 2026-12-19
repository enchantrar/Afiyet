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

## Status (update before stopping)
- 2026-12-19: v2.0 has the warm design, the catalogue engine and 271 draft recipes (Turkish 138,
  Mediterranean 100, plus older drafts). Capacitor shell committed (62e57ef); first debug APK built.
- **Next:** engine wires the catalogue into index.html (user said go ahead), then the UI pass
  (the user has a fix list), then a new APK and phone test, then the other cuisines (French next).
- Open: 2 "unknown tag lactose-free" check errors wait for the engine's yogurt-swap rule change.
