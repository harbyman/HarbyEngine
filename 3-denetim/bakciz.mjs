// bakciz.mjs: kaydın bir anını ekran kartı olmadan, işlemcide çizer.  Duruş, kadraj, bakış ve temas için; ışık, gölge ve renk için değil.
//   const c = await cizerKur({ klasor, en, boy });  c.ciz({ plan, t, yakin })  -> { rgb: Uint8Array }      plan: kaydın adı, t: planın saati, yakin: 'ada' verilirse kamera onun yüzünde
import fs from 'node:fs';
import crypto from 'node:crypto';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import * as THREE from 'three';
import { govdeYukle, MODELLER } from '../1-oyun/govde.mjs';
import { kayitOku, HZ } from '../1-oyun/kayit.mjs';
import { bedenOkuyucu } from './beden.mjs';
import { odaAc } from './bakoda.mjs';
import { malzemeSayilari } from '../4-cizim/malzeme_tablo.js';

const BURASI = path.dirname(fileURLToPath(import.meta.url)),
  ONBELLEK = path.resolve(BURASI, '../.onbellek'),
  DOKU = 512,
  YAKIN = 0.05,
  kis = (x, a, b) => Math.max(a, Math.min(b, x)),
  sm = (a, b, x) => {
    x = kis((x - a) / (b - a), 0, 1);
    return x * x * (3 - 2 * x);
  };
const TABLO = crypto
  .createHash('sha1')
  .update(fs.readFileSync(path.join(BURASI, '../4-cizim/malzeme_tablo.js')))
  .digest('hex')
  .slice(0, 8);
// saç rengi çizim sayfasındaki formülle (govde.glsl.js SAC_RENGI)
function sacBoya(d, tur) {
  const lin = Float32Array.from({ length: 256 }, (_, i) => Math.pow(i / 255, 2.2)),
    geri = v => Math.round(255 * Math.pow(kis(v, 0, 1), 1 / 2.2)),
    kar = (a, b, u) => a + (b - a) * u,
    K = [0.26, 0.035, 0.008],
    O = [0.9, 0.15, 0.016],
    U = [1.0, 0.3, 0.045];
  for (let i = 0; i < d.length; i += 4) {
    const a = [lin[d[i]], lin[d[i + 1]], lin[d[i + 2]]],
      par = 0.2126 * a[0] + 0.7152 * a[1] + 0.0722 * a[2];
    if (tur === 2) {
      for (let k = 0; k < 3; k++) a[k] = Math.max(0, kar(par, a[k], 1.7));
      const c = Math.min(1, 0.6 / Math.max(...a, 0.001));
      for (let k = 0; k < 3; k++) a[k] *= c;
    } else {
      const h = sm(0.03, 0.26, par),
        u1 = sm(0.55, 1, h),
        u0 = sm(0, 0.55, h);
      for (let k = 0; k < 3; k++) a[k] = kar(a[k], kar(K[k], kar(O[k], U[k], u1), u0), 0.9);
    }
    for (let k = 0; k < 3; k++) d[i + k] = geri(a[k]);
  }
  return d;
}

// ---- modelin renk dokuları: bir kez küçültülüp diske yazılır, sonra oradan okunur.  -> { malzeme adı: { renk, kip, kesim, cift, sira, doku: { en, boy, d } } }
export function malzemeHazirla(model) {
  const dosya = path.join(MODELLER, model + '.vrm'),
    s = fs.statSync(dosya),
    ad = path.join(ONBELLEK, `${model}-${s.size}-${Math.round(s.mtimeMs)}-${TABLO}`);
  if (!fs.existsSync(ad + '.json')) {
    const b = fs.readFileSync(dosya),
      n = b.readUInt32LE(12),
      j = JSON.parse(b.subarray(20, 20 + n)),
      bin = 28 + n,
      parca = [],
      resim = new Map();
    let yer = 0;
    fs.mkdirSync(ONBELLEK, { recursive: true });
    for (const f of fs.readdirSync(ONBELLEK)) if (f.startsWith(model + '-')) fs.rmSync(path.join(ONBELLEK, f), { force: true });
    const coz = (i, sac) => {
      const no = i + ':' + sac;
      if (!resim.has(no)) {
        const v = j.bufferViews[j.images[i].bufferView],
          bas = bin + (v.byteOffset || 0),
          r = spawnSync(
            'ffmpeg',
            ['-v', 'error', '-i', '-', '-vf', `scale=${DOKU}:${DOKU}:flags=area,format=rgba`, '-f', 'rawvideo', '-'],
            { input: b.subarray(bas, bas + v.byteLength), maxBuffer: 1 << 26 },
          );
        if (r.status !== 0 || r.stdout.length !== DOKU * DOKU * 4)
          throw new Error(`${model}: ${j.images[i].name || i} dokusu çözülemedi: ${r.stderr}`);
        parca.push(sac ? sacBoya(r.stdout, sac) : r.stdout);
        resim.set(no, yer);
        yer += r.stdout.length;
      }
      return resim.get(no);
    };
    const M = {};
    for (const m of j.materials) {
      const p = m.pbrMetallicRoughness || {},
        t = p.baseColorTexture,
        r = p.baseColorFactor || [1, 1, 1, 1];
      let y = { ton: [1, 1, 1], sacRengi: 0 };
      try {
        y = malzemeSayilari(model, m.name);
      } catch {}
      M[m.name] = {
        renk: [...r.slice(0, 3).map((v, i) => v * y.ton[i]), r[3]],
        ton: y.ton,
        kip: m.alphaMode || 'OPAQUE',
        kesim: m.alphaCutoff ?? 0.5,
        cift: !!m.doubleSided,
        sira: m.extensions?.VRMC_materials_mtoon?.renderQueueOffsetNumber ?? 0,
        yer: t ? coz(j.textures[t.index].source, y.sacRengi) : null,
      };
    }
    fs.writeFileSync(ad + '.rgba', Buffer.concat(parca));
    fs.writeFileSync(ad + '.json', JSON.stringify(M));
  }
  const M = JSON.parse(fs.readFileSync(ad + '.json', 'utf8')),
    d = fs.readFileSync(ad + '.rgba');
  for (const m of Object.values(M)) m.doku = m.yer === null ? null : d.subarray(m.yer, m.yer + DOKU * DOKU * 4);
  return M;
}

// ---- modelin çizilecek parçaları; aynı köşeleri paylaşan parçalar (yüz) bir kez bükülür
function parcala(g, M, { gizli = /^Prop_/, ek = [], yuzEki = null } = {}) {
  const kume = new Map(),
    L = [];
  if (yuzEki) {
    // filmin yüz dokunuşu çizim sayfasındaki biçimi bekler: yüz tek geometri, parçaları grup.  Köşeler ortak, dokunuş hepsine geçer
    const yuz = [];
    g.vrm.scene.traverse(o => {
      if (o.isMesh && o.morphTargetDictionary && 'Fcl_MTH_A' in o.morphTargetDictionary) yuz.push(o);
    });
    const ilk = yuz[0];
    if (ilk) {
      const es = yuz.filter(o => o.geometry.attributes.position === ilk.geometry.attributes.position),
        tek = new THREE.BufferGeometry(),
        I = [];
      for (const [ad, a] of Object.entries(ilk.geometry.attributes)) tek.setAttribute(ad, a);
      tek.morphAttributes = ilk.geometry.morphAttributes;
      tek.morphTargetsRelative = true;
      es.forEach((o, i) => {
        const x = o.geometry.index?.array ?? Array.from({ length: o.geometry.attributes.position.count }, (_, k) => k);
        tek.addGroup(I.length, x.length, i);
        for (const v of x) I.push(v);
      });
      tek.setIndex(I);
      yuzEki(tek, ilk.morphTargetDictionary);
    }
  }
  g.vrm.scene.traverse(o => {
    if (!o.isMesh || !o.visible || gizli?.test(o.name) || gizli?.test(o.parent?.name || '')) return;
    const ham = Array.isArray(o.material) ? o.material[0] : o.material,
      m = M[ham.name] ?? M[ham.name.replace(/ \(Outline\)$/, '')];
    if (!m) throw new Error(`${g.model}: malzeme bulunamadı: ${ham.name}`);
    if (m.renk[3] < 0.01) return;
    let ton = [1, 1, 1];
    for (const [re, d] of ek) if (d.ton && re.test(ham.name.replace(' (Instance)', ''))) ton = d.ton.map((v, i) => v / m.ton[i]);
    const geo = o.geometry,
      pa = geo.attributes.position,
      n = pa.count,
      al = (a, k) => {
        const c = new Float32Array(n * k);
        for (let i = 0; i < n; i++) for (let e = 0; e < k; e++) c[i * k + e] = a.getComponent(i, e);
        return c;
      };
    if (!kume.has(pa))
      kume.set(pa, {
        n,
        P0: al(pa, 3),
        U: geo.attributes.uv ? al(geo.attributes.uv, 2) : null,
        J: geo.attributes.skinIndex ? Uint16Array.from(al(geo.attributes.skinIndex, 4)) : null,
        W: geo.attributes.skinWeight ? al(geo.attributes.skinWeight, 4) : null,
        o,
        morf:
          geo.morphAttributes.position && o.morphTargetDictionary
            ? { ad: o.morphTargetDictionary, P: geo.morphAttributes.position, on: new Map() }
            : null,
        X: new Float32Array(n + 2),
        Y: new Float32Array(n + 2),
        D: new Float32Array(n + 2),
      });
    const al2 = v => Math.pow(v, 1 / 2.2);
    L.push({
      k: kume.get(pa),
      I: geo.index ? geo.index.array : Uint32Array.from({ length: n }, (_, i) => i),
      say: geo.index ? geo.index.count : n,
      m,
      r: al2(m.renk[0] * ton[0]),
      g: al2(m.renk[1] * ton[1]),
      b: al2(m.renk[2] * ton[2]),
      a: m.renk[3],
    });
  });
  L.sort((a, b) => (a.m.kip === 'BLEND') - (b.m.kip === 'BLEND') || a.m.sira - b.m.sira);
  return { kume: [...kume.values()], L };
}

export async function cizerKur({ klasor, en, boy, oda: odali = true }) {
  const { FILM } = await import(pathToFileURL(path.join(klasor, 'film.js')).href),
    govde = new Map(),
    kayitlar = new Map(),
    odalar = new Map(),
    Z = new Float32Array(en * boy),
    notlar = new Set();
  async function odaBul(plan) {
    const dosya = FILM.planlar.find(p => p.ad === plan)?.sahne ?? 'sahne.js';
    if (odalar.has(dosya)) return odalar.get(dosya);
    let oda = null;
    if (fs.existsSync(path.join(klasor, dosya)))
      try {
        oda = await odaAc({ klasor, dosya });
      } catch (e) {
        notlar.add(`${dosya} kartsız açılmadı, oda çizilmedi: ${e.message}`);
      }
    if (oda) oda.L = odali ? oda.parcalar.map(odaParca) : [];
    odalar.set(dosya, oda);
    return oda;
  }
  let R = null;
  const K4 = new THREE.Matrix4(),
    _m = new THREE.Matrix4();
  async function hazirla(plan, oda) {
    // kayıt ve oyuncuları
    if (!kayitlar.has(plan)) {
      const K = kayitOku(path.join(klasor, 'kayit'), plan);
      for (const [kim, O] of Object.entries(K.H.oyuncu))
        if (!govde.has(kim)) {
          const g = await govdeYukle({ model: O.model, kim: O.beden || kim });
          govde.set(kim, {
            g,
            P: parcala(g, malzemeHazirla(O.model), oda?.oyuncular[kim]),
            kafa0: g.vrm.humanoid.getRawBoneNode('head').getWorldQuaternion(new THREE.Quaternion()).invert(),
          });
        }
      kayitlar.set(plan, K);
    }
    return kayitlar.get(plan);
  }

  // bedenin köşeleri dünyada (çizim sayfasının noktaAl'ı): film eşyasını bedene oturtur, örneğin battaniyeyi
  async function noktaAl(plan, kim, anlar, secim) {
    const K = await hazirla(plan, await odaBul(plan)),
      G = govde.get(kim);
    if (!G) throw new Error(`hazırlık ${plan} planında olmayan oyuncu istiyor: ${kim}`);
    const B = bedenOkuyucu(G.g, K, kim),
      L = [],
      v = new THREE.Vector3();
    for (const t of anlar) {
      B.koy(Math.min(K.H.adim - 1, Math.max(0, Math.round(t * HZ))));
      G.g.dis.updateMatrixWorld(true);
      for (const k of G.P.kume) {
        if (!k.J || (secim && !secim(k.o.name, k.o.parent?.name || ''))) continue;
        k.o.skeleton.update();
        for (let i = 0; i < k.n; i++) {
          v.set(k.P0[i * 3], k.P0[i * 3 + 1], k.P0[i * 3 + 2]);
          k.o.applyBoneTransform(i, v);
          v.applyMatrix4(k.o.matrixWorld);
          L.push(v.x, v.y, v.z);
        }
      }
    }
    return L;
  }

  // köşeler doğrudan ekran yerine: her kemiğin matrisi önce kamerayla çarpılır.  X, Y piksel; D kameraya uzaklık
  function buk(k, VP, yuz) {
    const { n, P0, J, W, X, Y, D, morf, o } = k;
    let P = P0;
    if (morf) {
      P = morf.kopya ??= new Float32Array(n * 3);
      P.set(P0);
      for (const [ad, w] of yuz) {
        const id = morf.ad[ad];
        if (id === undefined || w < 1e-3) continue;
        let q = morf.on.get(id);
        if (!q) {
          const a = morf.P[id];
          q = new Float32Array(n * 3);
          for (let i = 0; i < n; i++) {
            q[i * 3] = a.getX(i);
            q[i * 3 + 1] = a.getY(i);
            q[i * 3 + 2] = a.getZ(i);
          }
          morf.on.set(id, q);
        }
        for (let i = 0; i < n * 3; i++) P[i] += w * q[i];
      }
    }
    const hx = en / 2,
      hy = boy / 2,
      ekran = (i, x, y, w) => {
        D[i] = w;
        if (w >= YAKIN) {
          X[i] = (x / w) * hx + hx;
          Y[i] = hy - (y / w) * hy;
        } else {
          X[i] = x;
          Y[i] = y;
        }
      };
    if (J) {
      const s = o.skeleton;
      s.update();
      const nb = s.bones.length,
        B = (k.B ??= new Float32Array(nb * 12)),
        bm = s.boneMatrices;
      for (let j = 0; j < nb; j++) {
        _m.fromArray(bm, j * 16)
          .multiply(o.bindMatrix)
          .premultiply(VP);
        const e = _m.elements,
          q = j * 12;
        B[q] = e[0];
        B[q + 1] = e[4];
        B[q + 2] = e[8];
        B[q + 3] = e[12];
        B[q + 4] = e[1];
        B[q + 5] = e[5];
        B[q + 6] = e[9];
        B[q + 7] = e[13];
        B[q + 8] = e[3];
        B[q + 9] = e[7];
        B[q + 10] = e[11];
        B[q + 11] = e[15];
      }
      for (let i = 0; i < n; i++) {
        const a = P[i * 3],
          b = P[i * 3 + 1],
          c = P[i * 3 + 2];
        let x = 0,
          y = 0,
          w = 0;
        for (let r = i * 4; r < i * 4 + 4; r++) {
          const u = W[r];
          if (u === 0) continue;
          const q = J[r] * 12;
          x += u * (B[q] * a + B[q + 1] * b + B[q + 2] * c + B[q + 3]);
          y += u * (B[q + 4] * a + B[q + 5] * b + B[q + 6] * c + B[q + 7]);
          w += u * (B[q + 8] * a + B[q + 9] * b + B[q + 10] * c + B[q + 11]);
        }
        ekran(i, x, y, w);
      }
    } else {
      const e = _m.multiplyMatrices(VP, o.matrixWorld).elements;
      for (let i = 0; i < n; i++) {
        const a = P[i * 3],
          b = P[i * 3 + 1],
          c = P[i * 3 + 2];
        ekran(i, e[0] * a + e[4] * b + e[8] * c + e[12], e[1] * a + e[5] * b + e[9] * c + e[13], e[3] * a + e[7] * b + e[11] * c + e[15]);
      }
    }
  }

  // isik: kameranın gözünden ışık yönü.  Çizgi film gibi iki ton: aydınlık ve gölge
  function boya({ k, I, say, m, r: kr, g: kg, b: kb, a: ka }, px, py, isik) {
    const { X, Y, D, U } = k,
      tul = m.kip === 'BLEND',
      kes = m.kip === 'MASK' ? m.kesim * 255 : tul ? 5 : -1,
      d = U ? m.doku : null,
      hx = en / 2,
      hy = boy / 2;
    // kameranın arkasına taşan büyük yüzey (yer, duvar) yakın düzlemden kesilir; yeni köşeler dizinin sonundaki iki boş yere yazılır
    const ham = i => (D[i] >= YAKIN ? [((X[i] - hx) / hx) * D[i], ((hy - Y[i]) / hy) * D[i]] : [X[i], Y[i]]),
      kirp = (...V) => {
        const S = [];
        let yeni = k.n;
        for (let i = 0; i < 3; i++) {
          const v = V[i],
            w = V[(i + 1) % 3],
            vi = D[v] >= YAKIN;
          if (vi) S.push(v);
          if (vi !== D[w] >= YAKIN) {
            const u = (YAKIN - D[v]) / (D[w] - D[v]),
              A = ham(v),
              B = ham(w);
            X[yeni] = ((A[0] + (B[0] - A[0]) * u) / YAKIN) * hx + hx;
            Y[yeni] = hy - ((A[1] + (B[1] - A[1]) * u) / YAKIN) * hy;
            D[yeni] = YAKIN;
            S.push(yeni++);
          }
        }
        ucgen(S[0], S[1], S[2]);
        if (S.length === 4) ucgen(S[0], S[2], S[3]);
      };
    for (let q = 0; q < say; q += 3) {
      const a = I[q],
        b = I[q + 1],
        c = I[q + 2],
        on = (D[a] >= YAKIN) + (D[b] >= YAKIN) + (D[c] >= YAKIN);
      if (on === 3) ucgen(a, b, c);
      else if (on && !U) kirp(a, b, c);
    }
    function ucgen(a, b, c) {
      const da = D[a],
        db = D[b],
        dc = D[c];
      const ax = X[a],
        ay = Y[a],
        bx = X[b],
        by = Y[b],
        cx = X[c],
        cy = Y[c],
        x0 = Math.max(0, Math.ceil(Math.min(ax, bx, cx) - 0.5)),
        x1 = Math.min(en - 1, Math.floor(Math.max(ax, bx, cx) - 0.5));
      if (x1 < x0) return;
      const y0 = Math.max(0, Math.ceil(Math.min(ay, by, cy) - 0.5)),
        y1 = Math.min(boy - 1, Math.floor(Math.max(ay, by, cy) - 0.5));
      if (y1 < y0) return;
      const alan = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
      if (alan === 0 || (alan > 0 && !m.cift)) return;
      // yüzeyin yönü, kameranın gözünden
      const Ax = (ax - hx) * da * px,
        Ay = (hy - ay) * da * py,
        Bx = (bx - hx) * db * px - Ax,
        By = (hy - by) * db * py - Ay,
        Bz = da - db,
        Cx = (cx - hx) * dc * px - Ax,
        Cy = (hy - cy) * dc * py - Ay,
        Cz = da - dc,
        nx = By * Cz - Bz * Cy,
        ny = Bz * Cx - Bx * Cz,
        nz = Bx * Cy - By * Cx,
        nl = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1,
        li = ((nx * isik.x + ny * isik.y + nz * isik.z) / nl) * (alan > 0 ? -1 : 1),
        ton = 0.7 + 0.3 * kis((li + 0.05) * 5, 0, 1);
      const ia = 1 / da,
        ib = 1 / db,
        ic = 1 / dc,
        ters = 1 / alan;
      for (let y = y0; y <= y1; y++)
        for (let x = x0; x <= x1; x++) {
          const sx = x + 0.5,
            sy = y + 0.5,
            wa = ((bx - sx) * (cy - sy) - (cx - sx) * (by - sy)) * ters,
            wb = ((cx - sx) * (ay - sy) - (ax - sx) * (cy - sy)) * ters,
            wc = 1 - wa - wb;
          if (wa < 0 || wb < 0 || wc < 0) continue;
          const z = 1 / (wa * ia + wb * ib + wc * ic),
            i = y * en + x;
          if (z > (tul ? Z[i] * 1.002 : Z[i])) continue;
          let r = 235,
            g = 235,
            bb = 235,
            al = ka;
          if (d) {
            let u = (U[a * 2] * wa * ia + U[b * 2] * wb * ib + U[c * 2] * wc * ic) * z,
              v = (U[a * 2 + 1] * wa * ia + U[b * 2 + 1] * wb * ib + U[c * 2 + 1] * wc * ic) * z;
            u -= Math.floor(u);
            v -= Math.floor(v);
            const j = (((v * DOKU) | 0) * DOKU + ((u * DOKU) | 0)) * 4;
            if (d[j + 3] < kes) continue;
            r = d[j];
            g = d[j + 1];
            bb = d[j + 2];
            al *= d[j + 3] / 255;
          }
          r = Math.min(255, r * kr) * ton;
          g = Math.min(255, g * kg) * ton;
          bb = Math.min(255, bb * kb) * ton;
          const j = i * 3;
          if (tul) {
            R[j] += (r - R[j]) * al;
            R[j + 1] += (g - R[j + 1]) * al;
            R[j + 2] += (bb - R[j + 2]) * al;
          } else {
            Z[i] = z;
            R[j] = r;
            R[j + 1] = g;
            R[j + 2] = bb;
          }
        }
    }
  }

  function odaParca({ o, geo, renk, m }) {
    const n = geo.attributes.position.count,
      c = renk.convertLinearToSRGB(),
      P0 = new Float32Array(n * 3),
      pa = geo.attributes.position;
    let surum = -1;
    const tazele = () => {
      if (pa.version === surum) return;
      surum = pa.version;
      for (let i = 0; i < n; i++) {
        P0[i * 3] = pa.getX(i);
        P0[i * 3 + 1] = pa.getY(i);
        P0[i * 3 + 2] = pa.getZ(i);
      }
    };
    return {
      tazele,
      gorunur: () => {
        for (let x = o; x; x = x.parent) if (!x.visible) return false;
        return true;
      },
      k: {
        n,
        P0,
        U: null,
        J: null,
        W: null,
        morf: null,
        o,
        X: new Float32Array(n + 2),
        Y: new Float32Array(n + 2),
        D: new Float32Array(n + 2),
      },
      I: geo.index ? geo.index.array : Uint32Array.from({ length: n }, (_, i) => i),
      say: geo.index ? geo.index.count : n,
      m: { kip: m.transparent ? 'BLEND' : 'OPAQUE', kesim: 0, cift: m.side === THREE.DoubleSide, doku: null },
      r: c.r,
      g: c.g,
      b: c.b,
      a: m.transparent ? Math.min(0.5, m.opacity ?? 1) : 1,
    };
  }

  return {
    async ciz({ plan, t, yakin = null }) {
      const oda = await odaBul(plan),
        K = await hazirla(plan, oda),
        k = Math.min(K.H.adim - 1, Math.max(0, Math.round(t * HZ))),
        c = K.al(k, K.H.kamera.ofset, 10),
        kam = new THREE.PerspectiveCamera(c[7], en / boy, 0.02, 100),
        kisiler = [];
      R = new Uint8ClampedArray(en * boy * 3);
      Z.fill(1e9);
      kam.position.set(c[0], c[1], c[2]);
      kam.quaternion.set(c[3], c[4], c[5], c[6]).normalize();
      kam.updateMatrixWorld(true);
      if (oda?.L.length) {
        if (await oda.an({ kayit: K, plan, t, kamera: kam, noktaAl })) oda.L = oda.parcalar.map(odaParca);
        if (oda.not) notlar.add(oda.not);
      } // oyunculardan önce: hazırlık bedeni başka anlara taşır
      for (const [kim, O] of Object.entries(K.H.oyuncu)) {
        const { g, P, kafa0 } = govde.get(kim),
          B = bedenOkuyucu(g, K, kim),
          y = K.al(k, O.yuz.ofset, O.yuz.ad.length),
          gi = O.deger?.ad.indexOf('gorunur') ?? -1;
        if (gi >= 0 && K.al(k, O.deger.ofset + gi, 1)[0] < 0.5) continue;
        B.koy(k);
        if (kim === yakin) {
          const h = g.vrm.humanoid.getRawBoneNode('head'),
            q = h.getWorldQuaternion(new THREE.Quaternion()).multiply(kafa0),
            p = h.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(0, 0.05, 0.02).applyQuaternion(q));
          kam.position.copy(p).add(new THREE.Vector3(0.1, 0.02, 0.95).applyQuaternion(q));
          kam.lookAt(p);
          kam.fov = 22;
        }
        kisiler.push({ g, P, yuz: O.yuz.ad.map((ad, i) => [ad, y[i]]) });
      }
      if (yakin && !K.H.oyuncu[yakin]) throw new Error(`${plan} planında '${yakin}' yok (olanlar: ${Object.keys(K.H.oyuncu).join(' ')})`);
      kam.updateProjectionMatrix();
      kam.updateMatrixWorld(true);
      K4.multiplyMatrices(kam.projectionMatrix, kam.matrixWorldInverse);
      const e = kam.projectionMatrix.elements,
        px = 2 / en / e[0],
        py = 2 / boy / e[5],
        isik = new THREE.Vector3(-0.45, 0.62, 0.64).normalize();
      for (let y = 0; y < boy; y++) {
        const u = y / boy;
        for (let x = 0; x < en; x++) {
          const j = (y * en + x) * 3;
          R[j] = 74 - 26 * u;
          R[j + 1] = 78 - 26 * u;
          R[j + 2] = 92 - 28 * u;
        }
      }
      const saydam = [],
        L = oda?.L ?? [];
      for (const p of L) {
        if (!p.gorunur()) continue;
        p.tazele();
        buk(p.k, K4, []);
        if (p.m.kip === 'BLEND') saydam.push(p);
        else boya(p, px, py, isik);
      }
      for (const { P, yuz } of kisiler) {
        for (const q of P.kume) buk(q, K4, yuz);
        for (const p of P.L) boya(p, px, py, isik);
      }
      // yer: 25 santimlik kareler; ayak yere batarsa altında kaybolur
      if (!L.length) {
        const m = kam.matrixWorld.elements,
          kx = m[12],
          ky = m[13],
          kz = m[14];
        for (let y = 0; y < boy; y++)
          for (let x = 0; x < en; x++) {
            const vx = (x + 0.5 - en / 2) * px,
              vy = (boy / 2 - y - 0.5) * py,
              dy = m[1] * vx + m[5] * vy - m[9];
            if (dy > -1e-4 || ky <= 0) continue;
            const z = -ky / dy,
              i = y * en + x;
            if (z > Z[i] || z > 14) continue;
            const wx = kx + (m[0] * vx + m[4] * vy - m[8]) * z,
              wz = kz + (m[2] * vx + m[6] * vy - m[10]) * z,
              koyu = (Math.floor(wx * 4) + Math.floor(wz * 4)) & 1,
              s = kis((14 - z) / 9, 0, 1),
              j = i * 3,
              v = koyu ? 92 : 112;
            R[j] += (v - R[j]) * s;
            R[j + 1] += (v * 0.96 - R[j + 1]) * s;
            R[j + 2] += (v * 0.92 - R[j + 2]) * s;
            Z[i] = z;
          }
      }
      for (const p of saydam) boya(p, px, py, isik);
      // uzaklık sıçrayan yere ince koyu çizgi: kol gövdenin önünde mi, arkasında mı okunsun
      for (let y = 1; y < boy; y++)
        for (let x = 1; x < en; x++) {
          const i = y * en + x,
            z = Math.min(Z[i], Z[i - 1], Z[i - en]),
            f = Math.max(Z[i], Z[i - 1], Z[i - en]) - z;
          if (z < 1e8 && f > 0.035 + z * 0.012) {
            const j = i * 3;
            R[j] *= 0.45;
            R[j + 1] *= 0.45;
            R[j + 2] *= 0.45;
          }
        }
      for (const ad of K.H.esya || []) {
        const p = K.al(k, ad.ofset, 3),
          v = new THREE.Vector3(p[0], p[1], p[2]).project(kam);
        if (Math.abs(v.z) > 1) continue;
        const X = Math.round(((v.x + 1) / 2) * en),
          Y = Math.round(((1 - v.y) / 2) * boy),
          s = Math.max(2, Math.round(boy / 160));
        for (let y = -s; y <= s; y++)
          for (let x = -s; x <= s; x++)
            if (Math.abs(x) + Math.abs(y) <= s && X + x >= 0 && X + x < en && Y + y >= 0 && Y + y < boy) {
              const j = ((Y + y) * en + X + x) * 3;
              R[j] = 255;
              R[j + 1] = 196;
              R[j + 2] = 64;
            }
      }
      return { rgb: new Uint8Array(R.buffer), notlar: [...notlar] };
    },
  };
}
