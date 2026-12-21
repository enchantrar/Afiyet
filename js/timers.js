/* Step timers: finds durations in recipe step text (EN and TR). Pure functions, no DOM.
   Used by cook mode (js/cook.js) and tested by tools/check-catalogue.mjs.

   findTimers('Simmer for 25-30 minutes.', 'en') -> [{ seconds: 1500, label: '25-30 minutes' }]
   Ranges use the lower number, so the cook checks early. "Overnight", "a few hours" and other
   times without a number give no timer. */

const FRACTIONS = { '½': 0.5, '¼': 0.25, '¾': 0.75 };
const DIGITS = '\\d+(?:[.,]\\d+)?\\s*[½¼¾]|\\d+\\s+\\d\\/\\d|\\d\\/\\d|\\d+(?:[.,]\\d+)?|[½¼¾]';
const DASH = '[-\\u2013\\u2014]';

/* words: number words; range: words that join a range; and: words that join "1 hour and 30 minutes" */
const LANGS = {
  en: {
    words: { 'three quarters of an': 0.75, 'a quarter of an': 0.25, 'quarter of an': 0.25, 'half an': 0.5, 'half a': 0.5, half: 0.5,
      'one and a half': 1.5, '1 and a half': 1.5, 'two and a half': 2.5, '2 and a half': 2.5,
      a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
      twelve: 12, fifteen: 15, twenty: 20, thirty: 30, forty: 40, 'forty-five': 45, fifty: 50, sixty: 60 },
    units: [['hours?|hrs?|h', 3600], ['minutes?|mins?', 60], ['seconds?|secs?', 1]],
    suffix: '', more: '(?:\\s+(?:more|extra|further|full))?', range: 'to|or', and: 'and', half: / and a half(?!\p{L})/iuy
  },
  tr: {
    words: { yarım: 0.5, çeyrek: 0.25, 'bir buçuk': 1.5, '1 buçuk': 1.5, 'iki buçuk': 2.5, '2 buçuk': 2.5,
      bir: 1, iki: 2, üç: 3, dört: 4, beş: 5, altı: 6, yedi: 7, sekiz: 8, dokuz: 9, on: 10, 'on iki': 12, 'on beş': 15,
      yirmi: 20, 'yirmi beş': 25, otuz: 30, kırk: 40, 'kırk beş': 45, elli: 50, altmış: 60 },
    units: [['saat', 3600], ['dakika|dk', 60], ['saniye|sn', 1]],
    suffix: "(?:['\\u2019]?\\p{L}{1,5})?",          // dakikada, saatlik, dakika'da
    range: 'ila|ile|veya|ya da', and: 've', half: null
  }
};

for (const L of Object.values(LANGS)) {
  const words = Object.keys(L.words).sort((a, b) => b.length - a.length).join('|').replace(/i/g, '[iİ]').replace(/ /g, '\\s+');
  const num = `(?:${words}|${DIGITS})`;
  const join = `(?:${DASH}|${L.range})`;
  // "3'er dakika" (3 minutes each) keeps its ending in the label
  L.re = new RegExp(`(?<![\\p{L}\\p{N}.,/])(${num})(?:['\\u2019]\\p{L}+)?(?:\\s*${join}\\s*(${num}))?${L.more || ''}(?:\\s|-)*(${L.units.map(u => u[0]).join('|')})(?=${L.suffix}(?!\\p{L}))`, 'giu');
  L.joinRe = new RegExp(`^\\s*${join}\\s*$`, 'iu');
  L.andRe = new RegExp(`^\\s*(?:${L.and})?\\s*$`, 'iu');
  L.unitRe = L.units.map(([u, s]) => [new RegExp(`^(?:${u})$`, 'iu'), s]);
}

function amount(raw, L, lang) {
  const s = raw.toLocaleLowerCase(lang).replace(/\s+/g, ' ').trim();
  if (s in L.words) return L.words[s];
  const m = s.match(/^(?:(\d+(?:[.,]\d+)?)(?!\/)\s*)?(?:([½¼¾])|(\d)\/(\d))?$/);
  if (!m) return NaN;
  return (m[1] ? Number(m[1].replace(',', '.')) : 0) + (m[2] ? FRACTIONS[m[2]] : m[3] ? m[3] / m[4] : 0);
}

export function findTimers(text, lang = 'en') {
  text = String(text || '');
  const L = LANGS[lang] || LANGS.en, found = [];
  for (const m of text.matchAll(L.re)) {
    const unit = L.unitRe.find(([re]) => re.test(m[3]))[1];
    if (unit === 1 && !/\d/.test(m[1])) continue;            // "a second lemon", "one second"
    const low = amount(m[1], L, lang), high = m[2] ? amount(m[2], L, lang) : low;
    const cur = { seconds: Math.min(low, high) * unit, unit, range: !!m[2], start: m.index, end: m.index + m[0].length };
    if (L.half) {                                            // "an hour and a half"
      L.half.lastIndex = cur.end;
      const h = L.half.exec(text);
      if (h) { cur.seconds += unit / 2; cur.end += h[0].length; }
    }
    const prev = found.at(-1), gap = prev && text.slice(prev.end, cur.start);
    if (prev && L.andRe.test(gap) && prev.unit > cur.unit && !prev.range && !cur.range) {
      prev.seconds += cur.seconds; prev.unit = cur.unit; prev.end = cur.end;                  // 1 hour 30 minutes
    } else if (prev && L.joinRe.test(gap)) {
      prev.seconds = Math.min(prev.seconds, cur.seconds); prev.range = true; prev.end = cur.end;   // 30 minutes to 1 hour
    } else found.push(cur);
  }
  return found
    .filter(f => f.seconds >= 1 && f.seconds <= 86400)
    .map(f => ({ seconds: Math.round(f.seconds), label: text.slice(f.start, f.end).replace(/\s+/g, ' ') }));
}

/* Minutes for people: 45 -> "45 min", 480 -> "8 h", 90 -> "1 h 30 min" (h and min are the unit words) */
export function duration(minutes, h, min) {
  const hours = Math.floor(minutes / 60), rest = minutes % 60;
  return [hours && `${hours} ${h}`, (rest || !hours) && `${rest} ${min}`].filter(Boolean).join(' ');
}

/* 90 -> "1:30", 5400 -> "1:30:00" */
export function clock(seconds) {
  const s = Math.max(0, Math.ceil(seconds)), h = Math.floor(s / 3600), pad = n => String(n).padStart(2, '0');
  return (h ? h + ':' + pad(Math.floor(s / 60) % 60) : Math.floor(s / 60)) + ':' + pad(s % 60);
}
