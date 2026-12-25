// dudak.js: kelime zamanlı ağız.  makeLip: Türkçe harflerin ses biçimleri x sözün yumuşatılmış zarfı.
//   makeLip(kelimeler [{ w, s, e }], zarf (100 Hz, 0-1), sözün başı, kazanç) -> t => { aa, ih, ou, ee, oh };  .loud(t) 0-1
const VOW = {
  a: { aa: 1 },
  'â': { aa: 1 },
  e: { ee: 1 },
  'ı': { ih: 0.55, aa: 0.25 },
  i: { ih: 1 },
  o: { oh: 1 },
  'ö': { oh: 0.8, ou: 0.3 },
  u: { ou: 1 },
  'ü': { ou: 0.8, ih: 0.3 },
  y: { ih: 0.5 },
};
const CLOSE = new Set(['b', 'm', 'p']);
// consonants in speech: f v nearly close the lips, ş ç c j round them, s z narrow them to a slit
const NEAR = new Set(['f', 'v']),
  ROUND = new Set(['ş', 'ç', 'c', 'j']),
  SLIT = new Set(['s', 'z']);
const CAPS = { aa: 0.58, ih: 0.5, ou: 0.62, ee: 0.52, oh: 0.62 };
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));

export function makeLip(words, env, pre, gain = 1) {
  const W = words
    .map(x => {
      const ch = [...x.w.toLocaleLowerCase('tr').replace(/[^a-zçğıöşüâ]/g, '')];
      return { s: x.s, e: x.e, ch };
    })
    .filter(w => w.ch.length);
  const E = env.map((_, i) => {
    let a = 0,
      n = 0;
    for (let k = -3; k <= 3; k++) {
      const v = env[i + k];
      if (v !== undefined) {
        const w = 1 - Math.abs(k) / 4;
        a += v * w;
        n += w;
      }
    }
    return a / n;
  });
  const envAt = ta => {
    const x = ta * 100;
    if (x < 0) return 0;
    const i = Math.floor(x),
      f = x - i;
    return (E[i] ?? 0) * (1 - f) + (E[i + 1] ?? 0) * f;
  };
  let last = { aa: 1 };
  const fn = t => {
    const ta = t - pre;
    const o = { aa: 0, ih: 0, ou: 0, ee: 0, oh: 0 };
    if (ta < -0.05 || ta > env.length / 100 + 0.1) return o;
    const w = W.find(x => ta >= x.s - 0.05 && ta <= x.e + 0.06);
    const eAmp = clamp((envAt(ta) - 0.05) / 0.5);
    if (eAmp <= 0.001) return o;
    let mix = last,
      close = 0,
      round = 0,
      slit = 0;
    if (w) {
      const n = w.ch.length,
        pos = clamp((ta - w.s) / Math.max(0.05, w.e - w.s)) * n - 0.5;
      mix = {};
      let tot = 0;
      w.ch.forEach((c, i) => {
        const d = i - pos;
        if (VOW[c]) {
          const g = Math.exp((-d * d) / 0.9);
          tot += g;
          for (const k in VOW[c]) mix[k] = (mix[k] || 0) + g * VOW[c][k];
        }
        const gc = Math.exp((-d * d) / 0.25);
        if (CLOSE.has(c)) close = Math.max(close, gc);
        else if (NEAR.has(c)) close = Math.max(close, 0.6 * gc);
        else if (ROUND.has(c)) round = Math.max(round, gc);
        else if (SLIT.has(c)) slit = Math.max(slit, gc);
      });
      if (tot > 0.02) for (const k in mix) mix[k] /= Math.max(tot, 0.6);
      else mix = last;
      last = mix;
    }
    const open = Math.pow(eAmp, 0.8) * (1 - 0.85 * close) * (1 - 0.35 * slit);
    if (round > 0.01) {
      mix = { ...mix, ou: (mix.ou || 0) + 0.35 * round };
      mix.aa = (mix.aa || 0) * (1 - 0.3 * round);
    }
    for (const k in mix) o[k] = Math.min(CAPS[k] * gain, mix[k] * open * 0.78 * gain);
    return o;
  };
  fn.loud = t => clamp((envAt(t - pre) - 0.05) / 0.5);
  return fn;
}
