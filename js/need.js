/* "You need now": which ingredients a step talks about. Pure functions, no DOM, EN and TR.

   needNow(recipe, step, lang, ingredients) -> [0, 3]   positions in recipe.ingredients

   Pass the recipe as written, before diet swaps, because the steps name those ingredients.
   The last word of a name is the main one (olive OIL, kırmızı BİBER). Where two ingredients share it, the
   one whose other words are in the text too wins. A name whose main word is in no step at all
   (chicken BREAST, when the steps say "chicken") is looked up by its other words. */
const PLAIN = { en: ['fresh', 'dried', 'ground', 'large', 'small', 'lean', 'plain', 'whole', 'canned', 'extra', 'white', 'black', 'red', 'green', 'unsalted', 'free', 'lactose', 'full', 'fat'],
  tr: ['taze', 'kuru', 'büyük', 'küçük', 'yağsız', 'tam', 'konserve', 'beyaz', 'siyah', 'kara', 'kırmızı', 'yeşil', 'tuzsuz', 'laktozsuz', 'toz'] };

/* "Blend the fish", "stir in the herbs": group words, for ingredients that no step names */
const GROUPS = { en: { fish: 'fish', herb: 'herb', meat: 'meat' }, tr: { balık: 'fish', ot: 'herb', yeşillik: 'herb', et: 'meat' } };
const IN_GROUP = { fish: ['fish-white', 'fish-oily', 'purine-fish'], herb: ['herb'], meat: ['red-meat', 'lamb', 'poultry', 'turkey', 'pork'] };

const words = (s, lang) => (s.toLocaleLowerCase(lang).replace(/\(.*?\)/g, ' ').match(/\p{L}+/gu) || []).map(w => (lang === 'tr' ? w.replace(/ğ/g, 'k') : w));

/* tomatoes -> tomato; kabak, kabağı -> kaba (words() writes ğ as k, because k softens to ğ before an ending) */
const stem = (w, lang) => (lang === 'en'
  ? w.length < 4 ? w : w.replace(/ies$/, 'y').replace(/(o|ch|sh|ss)es$/, '$1').replace(/([^s])s$/, '$1')
  : w.length > 4 && /[ae]s[ıiuü]$/.test(w) ? w.slice(0, -2) : w.length > 5 && /[ıiuü]$/.test(w) ? stem(w.slice(0, -1), lang) : w.length > 3 && /[kpçt]$/.test(w) ? w.slice(0, -1) : w);
const TR_END = /^[kpbçctd]?(?:l[ae]r)?(?:s?[ıiuü](?:n[ıiuü]n?|n[ae]|nd[ae]n?|n|yl[ae])?|n[ıiuü]n|[aenm]|y?l[ae]|y[aeıiuü]|[dt][ae]n?)?$/u;
function same(word, name, lang) {
  if (lang === 'en') return stem(word, 'en') === stem(name, 'en');
  const s = stem(name, 'tr');
  if (name.length > 2 && word.startsWith(name) && /^(?:y[ıiuüae]|n[ıiuü]n)$/.test(word.slice(name.length))) return true;   // basmati, basmatiyi
  return word === name || word + 'u' === name || (word.startsWith(s) && TR_END.test(word.slice(s.length)));
}

export function needNow(recipe, step, lang, ingredients) {
  const texts = recipe.steps[lang].map(s => words(s, lang)), text = texts[step];
  const names = recipe.ingredients.map(([id]) => words(ingredients[id]?.[lang] || id, lang));
  const found = new Set();
  text.forEach((w, at) => {                                   // main words: the best match at every place in the text
    let best = 1, who = [];
    names.forEach((n, i) => {
      if (!n.length || !same(w, n.at(-1), lang)) return;
      let score = 1;
      while (score < n.length && score <= at && same(text[at - score], n[n.length - 1 - score], lang)) score++;
      if (score > best) { best = score; who = [i]; } else if (score === best) who.push(i);
    });
    who.forEach(i => found.add(i));
  });
  names.forEach((n, i) => {
    if (found.has(i) || !n.length || texts.some(t => t.some(w => same(w, n.at(-1), lang)))) return;
    if (n.slice(0, -1).some(x => x.length > 2 && !PLAIN[lang].includes(x) && text.some(w => same(w, x, lang)))) return void found.add(i);
    const tags = ingredients[recipe.ingredients[i][0]]?.tags || [];
    if (Object.entries(GROUPS[lang]).some(([g, k]) => IN_GROUP[k].some(t => tags.includes(t)) && text.some(w => same(w, g, lang)))) found.add(i);
  });
  return [...found].sort((a, b) => a - b);
}
