/* Drawn plates for dishes and cuisines. Decoration only: hidden from screen readers. */
const plate = [['M32 3a29 29 0 1 0 0 58a29 29 0 1 0 0-58z', '#F3CFC2'], ['M32 9a23 23 0 1 0 0 46a23 23 0 1 0 0-46z', '#FFFDF8']];
const leaf = (x, y) => [`M${x} ${y}q6-8 13-5q-2 9-13 5z`, '#5A7A3C'];
const dot = (x, y, r, fill) => [`M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0z`, fill];

const ART = {
  soup: [dot(32, 32, 18, '#D9822B'), ['M20 30q6-7 12 0t12 0q-3 9-12 9t-12-9z', '#EBA850'], leaf(26, 28), dot(42, 40, 2, '#F6E3B8')],
  stew: [dot(32, 32, 18, '#A9482A'), dot(25, 27, 5, '#7A3A1E'), dot(39, 29, 5, '#7A3A1E'), dot(31, 40, 5, '#7A3A1E'), dot(41, 39, 3, '#E9A03A'), dot(23, 37, 3, '#E9A03A'), leaf(28, 34)],
  fish: [['M14 33q13-16 28-3l8-6v18l-8-6q-15 11-28-3z', '#C97B5A'], ['M22 33q8-8 16-2q-7 7-16 2z', '#E2A587'], dot(20, 31, 1.6, '#2E120C'), dot(40, 46, 5, '#EBC23C'), leaf(22, 46)],
  veg: [dot(25, 28, 8, '#7C9A4B'), dot(25, 28, 5, '#C9D79A'), dot(39, 26, 8, '#C8452B'), dot(39, 26, 4.5, '#E9826B'), dot(33, 41, 8.5, '#E0A030'), dot(33, 41, 5, '#F3CE7E'), leaf(18, 42)],
  salad: [['M15 34q3-16 18-16q15 1 17 15q-3 14-18 15q-15-1-17-14z', '#8FB05A'], ['M20 33q8-13 24-5q-4 12-24 5z', '#B7CE80'], dot(38, 38, 5, '#C8452B'), dot(27, 40, 4, '#C8452B'), dot(35, 26, 3, '#FBE9A8')],
  meat: [dot(24, 27, 8, '#8A4A24'), dot(40, 27, 8, '#A05A2C'), dot(32, 41, 8, '#93502A'), leaf(28, 28), leaf(38, 45), dot(18, 40, 3, '#C8452B')],
  egg: [['M18 30q2-13 15-12q15 0 14 13q2 15-14 15q-16 1-15-16z', '#FBE9A8'], dot(32, 31, 6.5, '#E0901A'), leaf(20, 44)],
  fruit: [['M27 18q5-5 7 2q1 7 7 12q4 12-9 15q-14-1-11-14q4-6 6-15z', '#C9B23E'], ['M33 26q5 7 2 15q-8 2-8-6q3-3 6-9z', '#EFE2A0'], leaf(33, 17), dot(46, 42, 3.5, '#8E2F3C')],
  cake: [['M14 38l24-16q10 3 12 12v10h-36z', '#E0AE74'], ['M14 38l24-16q10 3 12 12v4z', '#F5C9A0'], ['M14 38h36v4h-36z', '#B83A26'], dot(38, 27, 3.5, '#B83A26')],
  cream: [['M18 28h28l-4 17h-20z', '#F3CE9A'], ['M18 28q4-10 14-10t14 10z', '#F0B79A'], dot(32, 20, 3, '#B83A26'), dot(26, 25, 1.4, '#9C6A3A'), dot(38, 25, 1.4, '#9C6A3A')],
  bread: [['M14 36q0-14 18-14t18 14q0 6-6 6h-24q-6 0-6-6z', '#B4703A'], ['M20 32q12-8 24 0q-12-3-24 0z', '#E0AE74']],
  grain: [dot(32, 32, 17, '#EBD9A8'), dot(26, 28, 3, '#C8452B'), dot(38, 30, 3, '#7C9A4B'), dot(31, 39, 3, '#D9822B'), dot(40, 39, 2.5, '#C8452B'), leaf(26, 34)],
  taco: [['M17 36q4-18 19-19q12 2 14 17l-6-3l-6 4l-7-4l-7 5z', '#7C9A4B'], ['M13 43q2-19 19-19t19 19z', '#E9B04A'], dot(28, 23, 3, '#C8452B'), dot(39, 22, 3, '#C8452B')],
  dumpling: [['M13 34q2-13 12-12q9 1 9 12q-10 5-21 0z', '#F0DDB6'], ['M31 40q2-13 11-12q9 1 9 12q-9 5-20 0z', '#E8CF9E'], leaf(20, 46)]
};
const CUISINE = { Turkish: 'meat', French: 'soup', Mediterranean: 'fish', Mexican: 'taco', Indian: 'stew', Asian: 'dumpling', African: 'grain', Americas: 'bread', Eurasian: 'dumpling' };

const svg = kind => `<svg class="art" aria-hidden="true" focusable="false" viewBox="0 0 64 64">${[...plate, ...ART[kind]].map(([d, f]) => `<path d="${d}" fill="${f}"/>`).join('')}</svg>`;
export const cuisineArt = c => svg(CUISINE[c] || 'veg');

const FISH = ['fish-white', 'fish-oily', 'purine-fish', 'shellfish'], MEAT = ['red-meat', 'pork', 'poultry', 'turkey', 'processed-meat', 'game', 'lamb'];

export function dishArt(r, ingredients) {
  const has = tags => r.ingredients.some(([id, , unit]) => id !== 'chicken-stock' && unit !== 'tsp' && ingredients[id]?.tags.some(t => tags.includes(t)));
  const tag = t => r.tags?.includes(t), name = r.name.en.toLowerCase();
  if (r.course === 'dessert') return svg(tag('pastry') || /cake|tart|biscuit|cookie|pie|clafoutis/.test(name) ? 'cake' : tag('fruity') || /pear|apple|quince|peach|apricot|fig|fruit|berr/.test(name) ? 'fruit' : 'cream');
  if (tag('soup') || /soup/.test(name)) return svg('soup');
  if (/\beggs?\b|omelette|frittata|menemen|tortilla/.test(name)) return svg('egg');
  if (/bread|toast|simit|galette/.test(name) || tag('pastry')) return svg('bread');
  if (tag('salad')) return svg('salad');
  if (has(FISH)) return svg('fish');
  if (has(MEAT)) return svg(tag('stew') ? 'stew' : 'meat');
  if (/rice|pasta|pilaf|bulgur|risotto|spaghetti|orzo|couscous|farro|gnocchi|polenta|porridge/.test(name)) return svg('grain');
  return svg(tag('stew') ? 'stew' : 'veg');
}
