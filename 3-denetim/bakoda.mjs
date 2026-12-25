// bakoda.mjs: filmin odasını (sahne.js) ekran kartı olmadan açar; önizleme odayı düz renkleriyle çizsin diye.
//   const oda = await odaAc({ klasor, dosya: 'sahne.js' })  -> { parcalar: [Mesh], oyuncular, an({ K, plan, t, kamera }) }
// Tarayıcının tuvalini, resimlerini ve kartını boş taklitler karşılar; geriye biçimler, yerler ve renkler kalır.  Resimli malzeme resmin ortalama rengini alır.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { registerHooks } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import * as THREE from 'three';
import { Kayit } from '../4-cizim/kayit.js';

const MOTOR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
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

function tarayiciTaklidi(kokler) {
  const yolu = u => {
    const s = String(u?.url ?? u);
    if (s.startsWith('file:')) return fileURLToPath(s);
    const k = Object.entries(kokler).find(([on]) => s.startsWith(on));
    return k ? path.join(k[1], decodeURI(s.slice(k[0].length))) : fs.existsSync(s) ? s : null;
  };
  const resim = () => {
    const d = [],
      r = {
        width: 4,
        height: 4,
        naturalWidth: 4,
        naturalHeight: 4,
        addEventListener: (a, f) => {
          if (a === 'load') d.push(f);
        },
        removeEventListener() {},
        decode: async () => {},
        yol: null,
      };
    Object.defineProperty(r, 'src', {
      get: () => r.yol,
      set: v => {
        r.yol = yolu(v);
        setTimeout(() => {
          r.onload?.();
          d.forEach(f => f.call(r, {}));
        }, 0);
      },
    });
    return r;
  };
  // tuval: en geniş boyanan alanın rengini aklında tutar
  const tuval = (width = 4, height = 4) => {
    const c = { width, height, style: {}, addEventListener() {}, toDataURL: () => '', renk: null };
    let en = 0;
    const veri = (w, h) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }),
      g = bos({
        canvas: c,
        fillStyle: '#000',
        measureText: s => ({ width: 10 * String(s).length }),
        getImageData: (x, y, w, h) => veri(w, h),
        createImageData: veri,
        putImageData: r => {
          const d = r.data,
            a = [0, 0, 0];
          let n = 0;
          for (let i = 0; i < d.length; i += 4 * 37) {
            for (let k = 0; k < 3; k++) a[k] += d[i + k];
            n++;
          }
          if (n) c.renk = `rgb(${a.map(v => Math.round(v / n)).join(',')})`;
        },
        fillRect: (x, y, w, h) => {
          const a = Math.abs(w * h);
          if (a >= en && typeof g.fillStyle === 'string') {
            en = a;
            c.renk = g.fillStyle;
          }
        },
      });
    c.getContext = () => g;
    return c;
  };
  const koy = (ad, v) => Object.defineProperty(globalThis, ad, { value: v, configurable: true, writable: true });
  koy('document', {
    createElement: t => (t === 'canvas' ? tuval() : t === 'img' ? resim() : bos()),
    createElementNS: (_, t) => (t === 'canvas' ? tuval() : resim()),
    fonts: { add() {}, load: async () => [], ready: Promise.resolve() },
  });
  koy(
    'OffscreenCanvas',
    class {
      constructor(w, h) {
        return tuval(w, h);
      }
    },
  );
  koy(
    'Image',
    class {
      constructor() {
        return resim();
      }
    },
  );
  koy(
    'FontFace',
    class {
      async load() {
        return this;
      }
    },
  );
  koy('window', globalThis);
  koy('self', globalThis);
  koy('location', { search: '', href: 'http://127.0.0.1/' });
  koy('createImageBitmap', async b => ({ width: 4, height: 4, close() {}, yol: b?.yol ?? null }));
  koy('fetch', async u => {
    const f = yolu(u),
      b = f && fs.existsSync(f) ? fs.readFileSync(f) : null;
    return {
      ok: !!b,
      status: b ? 200 : 404,
      json: async () => JSON.parse(b),
      text: async () => b.toString(),
      arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.length),
      blob: async () => ({ yol: f }),
    };
  });
}

const ortalama = new Map();
function resminRengi(im) {
  if (im?.renk)
    try {
      return new THREE.Color(im.renk);
    } catch {
      return null;
    }
  if (!im?.yol) return null;
  if (!ortalama.has(im.yol)) {
    const r = spawnSync('ffmpeg', [
      '-v',
      'error',
      '-i',
      im.yol,
      '-vf',
      'scale=1:1:flags=area,format=rgb24',
      '-frames:v',
      '1',
      '-f',
      'rawvideo',
      '-',
    ]);
    ortalama.set(
      im.yol,
      r.status === 0 && r.stdout.length === 3
        ? new THREE.Color().setRGB(r.stdout[0] / 255, r.stdout[1] / 255, r.stdout[2] / 255, THREE.SRGBColorSpace)
        : null,
    );
  }
  return ortalama.get(im.yol);
}
function duzRenk(m) {
  // malzeme -> çizilecek düz renk ya da null (çizilmez)
  if (!m || m.visible === false || (m.transparent && (m.isShaderMaterial || m.map || m.alphaMap || m.opacity < 0.05))) return null; // saydamlığı resimden gelen (buhar, ışık huzmesi) düz renkle kutuya dönerdi
  const c = m.color?.isColor ? m.color.clone() : new THREE.Color(0.35, 0.35, 0.38),
    r = resminRengi(m.map?.image ?? m.map?.source?.data);
  if (r) c.multiply(r);
  if (m.emissive?.isColor) {
    const e = m.emissive.clone().multiplyScalar(Math.min(1, m.emissiveIntensity ?? 1)),
      re = resminRengi(m.emissiveMap?.image);
    if (re) e.multiply(re);
    c.add(e);
  }
  return new THREE.Color(Math.min(1, c.r), Math.min(1, c.g), Math.min(1, c.b));
}

export async function odaAc({ klasor, dosya = 'sahne.js' }) {
  const kokler = { '/motor/': MOTOR, '/film/': klasor, '/models/': path.join(MOTOR, 'models'), '/fonts/': path.join(MOTOR, 'fonts') };
  registerHooks({
    resolve(s, b, sonraki) {
      for (const [on, yer] of Object.entries(kokler))
        if (s.startsWith(on)) return { url: pathToFileURL(path.join(yer, s.slice(on.length))).href, shortCircuit: true };
      const kardes = /^\/([^/]+)\/(.+)$/.exec(s);
      if (kardes && fs.existsSync(path.join(klasor, '..', kardes[1], kardes[2])))
        return { url: pathToFileURL(path.join(klasor, '..', kardes[1], kardes[2])).href, shortCircuit: true };
      return sonraki(s, b);
    },
  });
  tarayiciTaklidi(kokler);
  const deger = new Proxy({}, { get: (h, k) => (h[k] ??= { value: 0 }) }),
    kart = bos({
      capabilities: { getMaxAnisotropy: () => 1, maxTextureSize: 4096, isWebGL2: true, precision: 'highp' },
      coordinateSystem: THREE.WebGLCoordinateSystem,
      xr: { enabled: false },
      getRenderTarget: () => null,
      getActiveCubeFace: () => 0,
      getActiveMipmapLevel: () => 0,
      autoClear: true,
      toneMapping: 0,
    });
  const sinir = (soz, ne) => {
    let z;
    return Promise.race([
      soz,
      new Promise((_, yok) => {
        z = setTimeout(() => yok(new Error(ne + ' 20 sn içinde bitmedi')), 20000);
      }),
    ]).finally(() => clearTimeout(z));
  };
  const S = await sinir(
      (async () => (await import(pathToFileURL(path.join(klasor, dosya)).href)).sahneKur({ renderer: kart, ao: deger }))(),
      dosya,
    ),
    renkler = new Map();
  function topla() {
    // çizilecek parçalar; plan hazırlığı parça ekleyebilir (örtü, eşya), o zaman yeniden toplanır
    const L = [];
    S.grup.updateMatrixWorld(true);
    S.cam?.grup?.updateMatrixWorld(true);
    for (const g of [S.grup, S.cam?.grup])
      g?.traverse(o => {
        if (!o.isMesh || o.isSkinnedMesh || !o.geometry.attributes.position) return;
        const m = [].concat(o.material)[0];
        if (!renkler.has(m)) renkler.set(m, duzRenk(m));
        const c = renkler.get(m);
        if (!c) return;
        let geo = o.geometry;
        if (o.isInstancedMesh) {
          const kaynak = geo.index ? geo.toNonIndexed() : geo,
            P = kaynak.attributes.position,
            n = Math.min(o.count, Math.floor(600000 / P.count)),
            Y = new Float32Array(n * P.count * 3),
            v = new THREE.Vector3(),
            M = new THREE.Matrix4();
          for (let i = 0; i < n; i++) {
            o.getMatrixAt(i, M);
            for (let k = 0; k < P.count; k++)
              v.fromBufferAttribute(P, k)
                .applyMatrix4(M)
                .toArray(Y, (i * P.count + k) * 3);
          }
          geo = new THREE.BufferGeometry();
          geo.setAttribute('position', new THREE.BufferAttribute(Y, 3));
        }
        L.push({ o, geo, renk: c.clone(), m });
      });
    return L;
  }
  const hazir = new Set(),
    okuyucu = new Map();
  return {
    parcalar: topla(),
    oyuncular: S.oyuncular || {},
    // eşyayı o ana koyar: çizim sayfasının çağırdığı sırayla.  Kartsız olmayan bir iş isterse eşya yerinde kalır, oda yine çizilir
    async an({ kayit, plan, t, kamera, noktaAl }) {
      if (!okuyucu.has(plan)) okuyucu.set(plan, new Kayit(kayit.H, kayit.B));
      const K = okuyucu.get(plan);
      let yeni = false;
      try {
        if (!hazir.has(plan)) {
          hazir.add(plan);
          S.plan?.(plan);
          if (S.hazirla) {
            await S.hazirla(plan, noktaAl);
            yeni = true;
          }
        }
        K.oku(t);
        S.an({ ad: plan, t, ft: kayit.H.t0 + t, t0: kayit.H.t0, K, kamera });
      } catch (e) {
        this.not ??= `${plan}: eşya yerine konamadı (${e.message})`;
      }
      if (yeni) this.parcalar = topla();
      else {
        S.grup.updateMatrixWorld(true);
        S.cam?.grup?.updateMatrixWorld(true);
      }
      return yeni;
    },
  };
}
