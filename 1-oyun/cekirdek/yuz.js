// yuz.js: notadaki yüz (mood) ve göz kırpma, zamanın fonksiyonu olarak.
import { lerp, sm } from './hareket.js';
export function yuzAni(S, t) {
  const T = S.mood;
  let i = 0;
  while (i + 1 < T.length && T[i + 1][0] <= t) i++;
  const at = j => {
    const c = S.YUZLER[T[j][1]];
    if (!c) throw new Error('bilinmeyen yüz: ' + T[j][1]);
    if (j === 0) return c;
    const w = sm((t - T[j][0]) / (T[j][2] ?? 0.25));
    if (w >= 1) return c;
    const p = at(j - 1),
      o = {};
    for (const k of new Set([...Object.keys(p), ...Object.keys(c)])) o[k] = lerp(p[k] || 0, c[k] || 0, w);
    return o;
  };
  return { ...at(i) };
}
export function kirpma(S, t) {
  let b = 0;
  for (const x of S.blinks) {
    const d = t - x;
    if (d > 0 && d < 0.24) b = Math.max(b, d < 0.07 ? sm(d / 0.07) : d < 0.1 ? 1 : 1 - sm((d - 0.1) / 0.14));
  }
  return b;
}
