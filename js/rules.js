/* Diet rules as data. A recipe fits a diet when none of its ingredients carries a
   forbidden tag. This replaces the old prompt text + AI auditor + regex keyword check:
   the catalogue can guarantee "no yogurt", a model cannot.

   Rule fields
     forbid       ingredient tags that are never allowed
     allow        tags that cancel a forbid on the same ingredient (chemo: yogurt is dairy but allowed)
     forbidRaw    tags forbidden only when the ingredient is used raw (flag 'raw' in the recipe)
     forbidTraits recipe-level traits (e.g. 'fried')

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
  'basmati', 'lamb',
  'vegetable', 'root-veg', 'cruciferous', 'herb', 'fruit', 'high-sugar-fruit',
  'sugar', 'honey', 'spice', 'alcohol', 'caffeine', 'seaweed', 'high-sodium',
  'nut', 'sesame', 'staple'
];

const MEAT = ['red-meat', 'pork', 'poultry', 'turkey', 'processed-meat', 'organ', 'game'];
const SEAFOOD = ['fish-white', 'fish-oily', 'purine-fish', 'shellfish'];

export const FILTERS = {
  'Vegetarian':   { forbid: [...MEAT, ...SEAFOOD] },
  'Vegan':        { forbid: [...MEAT, ...SEAFOOD, 'egg', 'dairy', 'honey'] },
  'Pescetarian':  { forbid: MEAT },
  'Keto':         { forbid: ['grain', 'refined-carb', 'starchy', 'legume', 'sugar', 'honey', 'high-sugar-fruit'] },
  'Coeliac':      { forbid: ['gluten'] },
  'Gluten-free':  { forbid: ['gluten'] },
  'Lactose-free': { forbid: ['dairy'] },
  'Glucose-free': { forbid: ['sugar', 'honey', 'high-sugar-fruit'] }
};

export const MEDICAL = {
  chemo: {
    forbid: ['root-veg', 'cruciferous', 'legume', 'soy', 'poultry', 'red-meat', 'pork', 'processed-meat', 'organ', 'game',
             'high-sugar-fruit', 'spice', 'grain', 'dairy', 'caffeine', 'alcohol'],
    allow: ['yogurt', 'basmati', 'lamb'],   // user decision 2026-12-19: basmati + lamb allowed; oats and other grains stay forbidden
    forbidRaw: ['vegetable'],
    forbidTraits: ['fried']
  },
  hypoglycemia: { forbid: ['sugar', 'honey', 'refined-carb', 'high-sugar-fruit', 'alcohol'] },
  diabetes:     { forbid: ['sugar', 'honey', 'refined-carb', 'high-sugar-fruit', 'fullfat-dairy'] },
  heart:        { forbid: ['sat-fat', 'fullfat-dairy', 'high-sodium', 'processed-meat', 'red-meat', 'pork', 'refined-carb', 'sugar', 'honey'],
                  forbidTraits: ['fried'] },
  gout:         { forbid: ['organ', 'purine-fish', 'shellfish', 'red-meat', 'pork', 'game', 'alcohol', 'sugar', 'refined-carb'] },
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
