const M = { B: 'breakfast', L: 'lunch', D: 'dinner' };
// ings: "id amount unit [raw]; ..."  amount "-" or unit "taste" => null
const parse = s => s.split(';').map(x => x.trim()).filter(Boolean).map(x => {
  const [id, n, unit, flag] = x.split(/\s+/);
  const amt = (unit === 'taste' || n === '-') ? null : Number(n);
  if (amt !== null && Number.isNaN(amt)) throw new Error('bad amount in ' + x);
  return flag ? [id, amt, unit, flag] : [id, amt, unit];
});
// r(id, course, meals, serves, prep, cook, traits, [enName, enDesc], [trName, trDesc], ings, stepsEn, stepsTr, notes?)
export function r(id, course, meals, serves, prep, cook, traits, en, tr, ings, se, st, notes, native) {
  if (se.length !== st.length) throw new Error(id + ': steps length differ');
  const o = { id, course, meals: [...meals].map(c => M[c]), nativeName: native || tr[0],
    name: { en: en[0], tr: tr[0] }, desc: { en: en[1], tr: tr[1] },
    serves, prep, cook, traits: traits ? traits.split(',') : [], status: 'draft',
    ingredients: parse(ings), steps: { en: se, tr: st } };
  if (notes) o.notes = { en: notes[0], tr: notes[1] };
  return o;
}
// R(native, id, ...same args as r)  for cuisines whose native name differs from the Turkish name
export function R(native, id, ...a) { const o = r(id, ...a); o.nativeName = native; return o; }
