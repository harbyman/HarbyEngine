#!/usr/bin/env node
// mirilti.mjs: senaryoyu oyuncak bir sesle cıvıldar.  Hesap, mikrofon ve internet istemez; ağız ve altyazı için gereken kelime zamanlarını da kendisi yazar.
//   node tools/mirilti.mjs <film> [--yaz]       vo/lines.json -> ses/<ad>.wav ve veri/soz.json      (--yaz: var olan sesin üstüne yazar)
//   Sesin karakteri lines.json'da, kayda yazılır:  "mirilti": { "perde": 250, "hiz": 1.0, "nese": 1.0 }      perde: 250 küçük bir karakter, 190 daha kalını, 300 minicik    hiz: 1 rahat konuşma    nese: tonun oynaklığı
//   Her hece kısa bir cıvıltı.  Söz anlaşılmaz ama cümlenin ezgisi durur: nokta iner, soru sonda yükselir, ünlem yüksekten başlar, üç nokta (...) uzar.  İnsan sesini taklit etmez: yarım benzeyen ses tatlı değil ürkütücü oluyor.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { zarf } from '../5-ses/soz.mjs';
import { sigmayan } from '../ortak/sigar.mjs';
const SR = 44100,
  PI2 = 2 * Math.PI,
  kis = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x)),
  lerp = (a, b, u) => a + (b - a) * u,
  sm = u => {
    u = kis(u);
    return u * u * (3 - 2 * u);
  };
const F = {
  a: [1080, 1755],
  e: [756, 2630],
  ı: [540, 1960],
  i: [445, 3100],
  o: [675, 1215],
  ö: [608, 2090],
  u: [472, 1080],
  ü: [445, 2500],
}; // ünlülerin tınısı: küçük bir ağızda, o yüzden insandakinden tiz
const kucuk = s =>
  s
    .toLocaleLowerCase('tr')
    .replace(/[âäàá]/g, 'a')
    .replace(/[êéèë]/g, 'e')
    .replace(/[îíìï]/g, 'i')
    .replace(/[ôóò]/g, 'o')
    .replace(/[ûúù]/g, 'u')
    .replace(/y(?=$|[^aeıioöuü])/g, 'i');
const unluler = kelime => {
  const L = [...kucuk(kelime)].map(c => ('0123456789'.includes(c) ? 'ıiieüeauei'[+c] : c)).filter(c => F[c]);
  return L.length ? L : ['ı'];
}; // her ünlü bir hece
// ezgi (yarım ses): cümlenin başı, sonu ve son hecenin kendi gidişi
const EGIM = { '.': [3, -2, -3], '!': [5, 1, 3], '?': [0, 0, 7], uzar: [2, -1, -1], ',': [2, 1, 2] },
  OYNAK = [0, 1.5, -1, 0.5],
  HECE = 0.105;

// cümle -> { ses: Float32Array, kelime: [[yazı, başı, sonu], ...] }
function soyle(metin, { perde = 250, hiz = 1, nese = 1 } = {}) {
  const K = metin.split(/\s+/).filter(k => /[\p{L}\d]/u.test(k)),
    H = [],
    kelime = [];
  let t = 0.03,
    c0 = 0;
  K.forEach((k, ki) => {
    const L = unluler(k),
      bas = t,
      son_ = ki === K.length - 1,
      isaret = k.match(/(\.\.\.|…|[.!?,;:])["')]*$/)?.[1] ?? (son_ ? '.' : ''),
      tur = /^(\.\.\.|…)$/.test(isaret) ? 'uzar' : ';:'.includes(isaret) && isaret ? ',' : isaret;
    L.forEach((unlu, i) => {
      const son = !!tur && i === L.length - 1,
        d = (HECE * (son ? (tur === 'uzar' ? 2.3 : tur === ',' ? 1.3 : 1.7) : 1)) / hiz;
      H.push({ t, d, unlu, son, vurgu: i === L.length - 1 && L.length > 1 ? 1 : 0 });
      t += d;
    });
    kelime.push([k, +bas.toFixed(3), +t.toFixed(3)]);
    if (tur) {
      const c = H.slice(c0),
        [a, b, sonda] = EGIM[tur];
      c.forEach((h, i) => {
        h.st = nese * (lerp(a, b, c.length > 1 ? i / (c.length - 1) : 1) + 2 * h.vurgu + (h.son ? sonda : 0) + OYNAK[i % 4]) * 0.8;
      });
      c0 = H.length;
      if (!son_) t += (tur === ',' ? 0.16 : 0.3) / hiz;
    } else t += 0.045 / hiz;
  });
  const x = new Float32Array(Math.ceil((t + 0.08) * SR)),
    BW = [150, 220];
  let faz = 0,
    tepe = 0;
  for (const h of H) {
    const n0 = Math.round(h.t * SR),
      N = Math.round(h.d * 0.84 * SR),
      Z = [
        [0, 0],
        [0, 0],
      ];
    for (let i = 0; i < N; i++) {
      const s = i / SR,
        u = i / N;
      faz += (perde * 1.72 * 2 ** ((h.st + (h.son ? 1.5 : -1.2) * u) / 12)) / SR;
      let g = 0,
        y = 0;
      for (const [k, a] of [
        [1, 1],
        [2, 0.5],
        [3, 0.33],
        [4, 0.2],
        [5, 0.12],
      ])
        g += a * Math.sin(PI2 * k * faz);
      for (let k = 0; k < 2; k++) {
        const r = Z[k],
          c = -Math.exp((-PI2 * BW[k]) / SR),
          b = 2 * Math.exp((-Math.PI * BW[k]) / SR) * Math.cos((PI2 * F[h.unlu][k]) / SR),
          v = (1 - b - c) * g + b * r[0] + c * r[1];
        r[1] = r[0];
        r[0] = v;
        y += v * (k ? 0.5 : 1);
      }
      x[n0 + i] += (0.35 * g + y) * sm(s / 0.01) * sm((1 - u) / 0.35);
    }
  }
  for (const v of x) tepe = Math.max(tepe, Math.abs(v));
  for (let n = 0; n < x.length; n++) x[n] *= 0.72 / tepe;
  return { ses: x, kelime };
}
export function wavYaz(dosya, x) {
  const b = Buffer.alloc(44 + x.length * 2);
  b.write('RIFF', 0);
  b.writeUInt32LE(36 + x.length * 2, 4);
  b.write('WAVEfmt ', 8);
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20);
  b.writeUInt16LE(1, 22);
  b.writeUInt32LE(SR, 24);
  b.writeUInt32LE(SR * 2, 28);
  b.writeUInt16LE(2, 32);
  b.writeUInt16LE(16, 34);
  b.write('data', 36);
  b.writeUInt32LE(x.length * 2, 40);
  x.forEach((v, i) => b.writeInt16LE(Math.round(kis(v, -1, 1) * 32767), 44 + i * 2));
  fs.mkdirSync(path.dirname(dosya), { recursive: true });
  fs.writeFileSync(dosya, b);
}

export function mirildan(klasor, { yaz = false } = {}) {
  const liste = path.join(klasor, 'vo', 'lines.json'),
    yol = path.join(klasor, 'veri', 'soz.json');
  if (!fs.existsSync(liste)) throw new Error(`senaryo yok: ${liste}`);
  const S = fs.existsSync(yol) ? JSON.parse(fs.readFileSync(yol, 'utf8')) : {},
    o = [];
  for (const K of JSON.parse(fs.readFileSync(liste, 'utf8')))
    for (const P of K.konusma ?? [K])
      for (const l of P.lines ?? []) {
        if (l.atla || !l.script?.trim()) continue;
        const ad = l.ad ?? 's' + l.n,
          dosya = `ses/${ad}.wav`,
          tam = path.join(klasor, dosya);
        if (fs.existsSync(tam) && !yaz) {
          o.push([ad, 'var, dokunulmadı']);
          continue;
        }
        const { ses, kelime } = soyle(l.script, P.mirilti ?? K.mirilti);
        wavYaz(tam, ses);
        S[ad] = { kim: P.who.toLowerCase(), metin: l.script, dosya, ...zarf(tam), ...(l.loud ? { yuksek: 1 } : {}), kelime };
        o.push([ad, `${S[ad].sure} sn`]);
      }
  fs.mkdirSync(path.dirname(yol), { recursive: true });
  fs.writeFileSync(
    yol,
    '{\n' +
      Object.entries(S)
        .map(([k, v]) => ` ${JSON.stringify(k)}: ${JSON.stringify(v)}`)
        .join(',\n') +
      '\n}\n',
  );
  return o;
}
if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url))
  try {
    const [film, ...A] = process.argv.slice(2);
    if (!film) throw new Error('kullanım: node tools/mirilti.mjs <film> [--yaz]');
    const F_ = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'filmler', film),
      k = fs.existsSync(path.join(film, 'film.js')) ? path.resolve(film) : F_;
    if (!fs.existsSync(path.join(k, 'film.js'))) throw new Error('film yok: ' + film);
    for (const [ad, ne] of mirildan(k, { yaz: A.includes('--yaz') })) console.log(`${ad}: ${ne}`);
    const S = JSON.parse(fs.readFileSync(path.join(k, 'veri', 'soz.json'), 'utf8')),
      f = path.join(k, 'satirlar.js'),
      yazili = fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : '',
      yeni = Object.keys(S).filter(ad => !yazili.includes(`SOZ.${ad}`));
    if (yeni.length)
      console.log(
        `\nsatirlar.js'e ekle (bas: filmde başladığı saniye):\n${yeni.map(ad => `  ${ad}: { ...SOZ.${ad}, bas: 1.00 },`).join('\n')}`,
      );
    for (const m of await sigmayan(k)) console.log('! ' + m);
  } catch (e) {
    console.error('HATA:', e.message);
    process.exitCode = 1;
  }
