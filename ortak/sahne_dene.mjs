// sahne_dene.mjs: sahneyi ekran kartı sırasına girmeden, kartsız açar.  Eksik parçayı, eksik dosyayı ve eksik resmi burada söyler.
//   node ortak/sahne_dene.mjs <film klasörü> [plan...]      çıkış 1: kartta da açılmayacak; 0: açıldı (kartsız denenemeyen şey için not düşer)
// Neden var: sahnedeki bir eksik kart sırası beklendikten sonra değil, baştan ve bir kez söylensin.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { odaAc } from '../3-denetim/bakoda.mjs';
import { sigmayan } from './sigar.mjs';
import { kardesFilmler } from '../4-cizim/surucu/sunucu.mjs';

const CAGRILAN = { plan: 'plan(ad)', hazirla: 'hazirla(ad, noktaAl)', an: 'an({ ad, t, ... })', parlama: 'parlama(K)' }; // 4-cizim/sayfa.js bunları her filmde çağırır
const KESIN = new Set(['ERR_MODULE_NOT_FOUND', 'ERR_UNSUPPORTED_DIR_IMPORT', 'ENOENT']);
const bos = (ek = {}) =>
  new Proxy(function () {}, {
    get: (_, k) =>
      k in ek
        ? ek[k]
        : k === Symbol.toPrimitive
          ? () => 0
          : k === 'then'
            ? undefined
            : k === Symbol.iterator
              ? function* () {}
              : (ek[k] = bos()),
    set: (_, k, v) => {
      ek[k] = v;
      return true;
    },
    apply: () => bos(),
    construct: () => bos(),
    has: () => true,
  });

function eksikResimler(S) {
  const L = new Set();
  for (const g of [S.grup, S.cam?.grup])
    g?.traverse(o => {
      for (const m of [].concat(o.material || []))
        for (const v of [...Object.values(m), ...Object.values(m.uniforms || {}).map(u => u?.value)]) {
          const y = v?.isTexture && v.image?.yol;
          if (typeof y === 'string' && !fs.existsSync(y.split('?')[0])) L.add(y.split('?')[0]);
        }
    });
  return [...L];
}

// node'un bulduğu dosyayı tarayıcı bulamayabilir: orada kök /film/, /motor/ ve kardeş filmlerdir.
const MOTOR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export function tarayiciYollari(klasor, giris = ['sahne.js']) {
  const kokler = [
      ['/motor/', MOTOR],
      ['/film/', klasor],
      ...['models', 'node_modules', 'fonts'].map(k => [`/${k}/`, path.join(MOTOR, k)]),
      ...kardesFilmler(klasor),
    ],
    hata = [],
    goren = new Set(),
    sira = giris.map(d => [`/film/${d}`, null]);
  while (sira.length) {
    const [url, kim] = sira.pop();
    if (goren.has(url)) continue;
    goren.add(url);
    const k = kokler.find(([o]) => url.startsWith(o)),
      dosya = k && path.join(k[1], url.slice(k[0].length));
    if (!dosya || !fs.existsSync(dosya)) {
      hata.push(`${kim ?? 'film'}: tarayıcı ${url} yolunu bulamaz`);
      continue;
    }
    if (!/\.m?js$/.test(url)) continue;
    for (const [, y] of fs.readFileSync(dosya, 'utf8').matchAll(/^\s*(?:import|export)\s[^'"();]*?from\s*['"]([./][^'"]*)['"]/gm))
      sira.push([decodeURIComponent(new URL(y, 'http://x' + url).pathname), url]);
  }
  return hata;
}

export async function sahneDene({ klasor, planlar }) {
  const hatalar = tarayiciYollari(klasor, [...new Set(planlar.map(p => p.sahne ?? 'sahne.js'))]),
    notlar = [];
  for (const [dosya, liste] of Map.groupBy(planlar, p => p.sahne ?? 'sahne.js')) {
    let S;
    try {
      await odaAc({ klasor, dosya });
      const { sahneKur } = await import(pathToFileURL(path.join(klasor, dosya)).href); // odaAc tarayıcı taklidini kurar; sahne ikinci kez kendi elimize açılır
      S = await sahneKur({
        renderer: bos({
          capabilities: { getMaxAnisotropy: () => 1, maxTextureSize: 4096, isWebGL2: true, precision: 'highp' },
          xr: { enabled: false },
          getRenderTarget: () => null,
          getActiveCubeFace: () => 0,
          getActiveMipmapLevel: () => 0,
          autoClear: true,
          toneMapping: 0,
          coordinateSystem: 2000,
        }),
        ao: new Proxy({}, { get: (h, k) => (h[k] ??= { value: 0 }) }),
      });
    } catch (e) {
      (KESIN.has(e.code) || e instanceof SyntaxError || /sahneKur is not a function/.test(e.message) ? hatalar : notlar).push(
        `${dosya} açılmadı: ${e.message.split('\n')[0]}`,
      );
      continue;
    }
    if (!S?.grup?.isObject3D) {
      hatalar.push(`${dosya}: sahneKur() grup döndürmüyor`);
      continue;
    }
    for (const [ad, yazilis] of Object.entries(CAGRILAN))
      if (typeof S[ad] !== 'function')
        hatalar.push(`${dosya}: ${yazilis} yok; çizim sayfası onu çağırır (örneği sablon/sahne.js'te, işi yoksa boş yaz)`);
    for (const y of eksikResimler(S)) hatalar.push(`${dosya}: resim yok: ${path.relative(klasor, y).replaceAll('\\', '/')}`);
    if (typeof S.plan === 'function')
      for (const p of liste)
        try {
          const y = S.plan(p.ad)?.yon;
          if (!(Array.isArray(y) && y.length === 3 && y.every(Number.isFinite)))
            hatalar.push(`${dosya}: plan('${p.ad}') ışık yönü vermiyor (yon: [x, y, z])`);
        } catch (e) {
          hatalar.push(`${dosya}: plan('${p.ad}') düştü: ${e.message}`);
        }
  }
  hatalar.push(...(await sigmayan(klasor)));
  return { hatalar, notlar };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [film, ...adlar] = process.argv.slice(2),
    klasor = path.resolve(film),
    { FILM } = await import(pathToFileURL(path.join(klasor, 'film.js')).href);
  const { hatalar, notlar } = await sahneDene({ klasor, planlar: FILM.planlar.filter(p => !adlar.length || adlar.includes(p.ad)) });
  for (const n of notlar) console.log(`  not: kartsız denenemedi, ${n}`);
  for (const h of hatalar) console.error(`HATA: ${h}`);
  process.exit(hatalar.length ? 1 : 0);
}
