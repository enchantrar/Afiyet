/* Diet rules as data. A recipe fits a diet when none of its ingredients carries a
   forbidden tag. This replaces the old prompt text + AI auditor + regex keyword check:
   the catalogue can guarantee "no yogurt", a model cannot.

   Rule fields
     forbid       ingredient tags that are never allowed
     allow        tags that cancel a forbid on the same ingredient (chemo: yogurt is dairy but allowed)
     forbidRaw    tags forbidden only when the ingredient is used raw or undercooked (flag 'raw' in the recipe);
                  allow does not cancel it
     forbidTraits recipe-level traits (e.g. 'fried')
     swap         ingredient id -> replacements to try, in order, when that ingredient breaks the
                  active rules (the first one passing every active rule is used)

   Medical lists follow the STRICTLY FORBIDDEN lists of the old Gemini prompts. Where those
   prompts contradicted themselves, the stricter side is used and the conflict is listed in
   FIXLOG.md for a dietitian to decide. Positive rules ("include cherries", "omega-3 once")
   are not enforced yet.
   Chemo decisions by the user 2026-12-19: only basmati rice allowed (other rice, oats, all grains
   forbidden); lamb allowed (beef/pork forbidden). */

export const TAGS = [
  'red-meat', 'pork', 'poultry', 'turkey', 'processed-meat', 'organ', 'game',
  'fish-white', 'fish-oily', 'purine-fish', 'shellfish', 'egg',
  'dairy', 'yogurt', 'fullfat-dairy', 'sat-fat',
  'grain', 'gluten', 'refined-carb', 'starchy', 'legume', 'soy', 'millet',
  'basmati', 'lamb', 'lactose-free',
  'vegetable', 'root-veg', 'cruciferous', 'herb', 'fruit', 'high-sugar-fruit',
  'sugar', 'honey', 'spice', 'alcohol', 'caffeine', 'seaweed', 'high-sodium',
  'nut', 'sesame', 'staple',
  'animal-product',  // made from slaughtered animals but not meat itself, e.g. gelatine (pork or beef)
  'maybe-pork',      // often made from pork and the source is not stated (gelatine)
  'trace-alcohol'    // made with alcohol but not a drink (vanilla extract)
];

const MEAT = ['red-meat', 'pork', 'poultry', 'turkey', 'processed-meat', 'organ', 'game'];
const SEAFOOD = ['fish-white', 'fish-oily', 'purine-fish', 'shellfish'];

// Yogurt swaps, user decision 2026-12-19: GI uses lactose-free dairy yogurt or coconut/almond
// yogurt (never soy or pea); vegan without GI may use any vegan yogurt; everyone else plain yogurt.
const LACTOSE_FREE_SWAP = {
  'yogurt':          ['lactose-free-yogurt', 'nut-yogurt'],
  'strained-yogurt': ['lactose-free-strained-yogurt', 'nut-yogurt']
};
const VEGAN_SWAP = {
  'yogurt':          ['plant-yogurt', 'nut-yogurt'],
  'strained-yogurt': ['plant-yogurt', 'nut-yogurt']
};

export const FILTERS = {
  'Vegetarian':   { forbid: [...MEAT, ...SEAFOOD, 'animal-product'] },
  'Vegan':        { forbid: [...MEAT, ...SEAFOOD, 'animal-product', 'egg', 'dairy', 'honey'], swap: VEGAN_SWAP },
  'Pescetarian':  { forbid: [...MEAT, 'animal-product'] },
  'Keto':         { forbid: ['grain', 'refined-carb', 'starchy', 'legume', 'sugar', 'honey', 'high-sugar-fruit'] },
  'Coeliac':      { forbid: ['gluten'] },
  'Gluten-free':  { forbid: ['gluten'] },
  'Lactose-free': { forbid: ['dairy'], allow: ['lactose-free'], swap: LACTOSE_FREE_SWAP },
  'Glucose-free': { forbid: ['sugar', 'honey', 'high-sugar-fruit'] },
  // user 2026-12-21: pork, bacon, ham, lard, pork sausage, and gelatine unless its source is stated
  'No-pork':      { forbid: ['pork', 'maybe-pork'] },
  // user 2026-12-21: wine, beer, spirits, liqueurs, cooked or not. Vinegar is allowed; vanilla extract becomes alcohol-free vanilla
  'No-alcohol':   { forbid: ['alcohol', 'trace-alcohol'], swap: { vanilla: ['vanilla-alcohol-free'] } }
};

/* Whole-app bans (user 2026-12-21): while one is on it also applies to menus and weekly plans made before. */
export const BANS = ['No-pork', 'No-alcohol'];

export const MEDICAL = {
  chemo: {
    forbid: ['root-veg', 'cruciferous', 'legume', 'soy', 'poultry', 'red-meat', 'pork', 'processed-meat', 'organ', 'game',
             'high-sugar-fruit', 'spice', 'grain', 'dairy', 'caffeine', 'alcohol', 'sugar', 'honey'],   // sugar/honey: user 2026-12-19 (stevia used instead, written into recipes)
    allow: ['lactose-free', 'basmati', 'lamb'],   // user decisions 2026-12-19: basmati + lamb allowed, oats and other grains forbidden; plain yogurt only via the swap
    swap: LACTOSE_FREE_SWAP,
    forbidRaw: ['vegetable', ...MEAT, ...SEAFOOD, 'egg'],   // user 2026-12-21: nothing undercooked, same groups as TB
    forbidTraits: ['fried']
  },
  hypoglycemia: { forbid: ['sugar', 'honey', 'refined-carb', 'high-sugar-fruit', 'alcohol'] },
  diabetes:     { forbid: ['sugar', 'honey', 'refined-carb', 'high-sugar-fruit', 'fullfat-dairy'] },
  heart:        { forbid: ['sat-fat', 'fullfat-dairy', 'high-sodium', 'processed-meat', 'red-meat', 'pork', 'refined-carb', 'sugar', 'honey'],
                  forbidTraits: ['fried'] },
  gout:         { forbid: ['organ', 'purine-fish', 'shellfish', 'red-meat', 'pork', 'game', 'alcohol', 'sugar', 'honey', 'refined-carb'] },   // honey: fructose raises uric acid
  tuberculosis: { forbid: ['alcohol'],
                  forbidRaw: [...MEAT, ...SEAFOOD, 'egg'] },
  'goiter-hashimoto': { forbid: ['gluten', 'seaweed', 'soy', 'sugar', 'honey'], forbidRaw: ['cruciferous'] },
  'goiter-iodine':    { forbid: ['millet', 'soy'], forbidRaw: ['cruciferous'] }
};

/* Units: amounts are stored per recipe.serves and scaled in the UI.
   many = English plural of the unit word. Turkish never pluralises after a number. */
export const UNITS = {
  g:     { en: 'g',      tr: 'g',            step: 5 },
  ml:    { en: 'ml',     tr: 'ml',           step: 10 },
  tbsp:  { en: 'tbsp',   tr: 'yemek kaşığı', step: 0.5 },
  tsp:   { en: 'tsp',    tr: 'çay kaşığı',   step: 0.25 },
  pc:    { en: '',       tr: '',             step: 0.5 },
  clove: { en: 'clove',  many: 'cloves',  tr: 'diş',   step: 1 },
  bunch: { en: 'bunch',  many: 'bunches', tr: 'demet', step: 0.25 },
  pinch: { en: 'pinch',  many: 'pinches', tr: 'tutam', step: 1 },
  taste: { en: 'to taste', tr: 'göz kararı', step: 0 }
};

// Each rule gets a stable key (used to cache adapted recipes).
for (const [k, r] of Object.entries(FILTERS)) r.key = 'f:' + k;
for (const [k, r] of Object.entries(MEDICAL)) r.key = 'm:' + k;
