// karakter.mjs: bir karakterin bedenini modelin kendi yüzeyinden ölçer; motor kimsenin ölçüsünü ezberden bilmez.
//   Kol çözücüsü dirseği gövdenin dışında tutmak için, insan süzgeci eli bedene sokmamak için, denetim iki kişinin birbirine girmesini görmek için bu ölçülere bakar.
//   Ölçüm model dosyası değişince kendiliğinden yenilenir (.onbellek/karakter/).      Elle bakmak:  node motor.mjs karakter <AD>
//   Karakterin isteğe bağlı ayar dosyası, modelin yanında:  models/<AD>.json
//     { "topuk": 0.47,                                      topuklu duruş: bileğin açısı (radyan); yazılmazsa ayakkabının topuğundan ölçülür, 0 düz basar
//       "taban": 0.012,                                     ayakkabı tabanının kalınlığı (m); yazılmazsa ölçülür
//       "beden": { "upperArm": 0.05 },                      ölçülen bir yarıçapı ezer (m); alanlar aşağıda, bedenOlc'ta
//       "malzeme": [["Kemer", { "tur": "metal" }]],         malzeme adına göre dokunuş (alanlar: 4-cizim/malzeme_tablo.js)
//       "yay": [["Skirt", { "stiffness": 4, "dragForce": 0.6 }]],      eklem adına göre saç ve etek yayı
//       "boyali": [["Kemer", { "boya": { ... } }]],         yalnız boyalı görünüşte (gorunum 'cizim') eklenen dokunuşlar, biçimi malzeme ile aynı
//       "etek": false,                                      eteğin bacakla kalkması kapanır (2-fizik/etek.mjs)
//       "tara": "hair|tail",                                plan başlarken arkaya taranacak saç eklemleri (yüzün önünde kalan uzun saç)
//       "paca": { ... } }                                   geniş paçanın kumaş ağı (2-fizik/paca.mjs'in başı); modeli diken betik yazar
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import { BODY, HEEL, TABAN } from './cekirdek/rigkit.js';
import { HARITA } from './cekirdek/insan_harita.js';

const ONBELLEK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../.onbellek/karakter'),
  SURUM = 5,
  BOY = 14,
  ACI = 20,
  V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const UC = { hips: 'spine', spine: 'chest', chest: 'upperChest', upperChest: 'neck', neck: 'head', head: null };
for (const y of ['left', 'right'])
  Object.assign(UC, {
    [y + 'UpperArm']: y + 'LowerArm',
    [y + 'LowerArm']: y + 'Hand',
    [y + 'Hand']: null,
    [y + 'UpperLeg']: y + 'LowerLeg',
    [y + 'LowerLeg']: y + 'Foot',
    [y + 'Foot']: y + 'Toes',
  });
const HARITALI = [
    'hips',
    'spine',
    'chest',
    'upperChest',
    'neck',
    'head',
    'leftUpperArm',
    'leftLowerArm',
    'leftHand',
    'rightUpperArm',
    'rightLowerArm',
    'rightHand',
  ],
  AYAR = new Set(['topuk', 'taban', 'beden', 'malzeme', 'boyali', 'yay', 'tara', 'etek', 'paca']);
const ortanca = (L, u = 0.5) => {
    const s = L.filter(Number.isFinite).sort((a, b) => a - b);
    return s.length ? s[Math.min(s.length - 1, Math.floor(s.length * u))] : NaN;
  },
  r4 = v => v.toArray().map(x => +x.toFixed(4)),
  kis = (x, a, b) => Math.max(a, Math.min(b, x));

// modelin durağan duruşundaki köşeleri, en çok bağlı oldukları insan kemiğine göre.  Sallanan parçalar (saç, etek) beden sayılmaz
function koseler(vrm) {
  const h = vrm.humanoid,
    kemik = new Map(),
    yer = {},
    yayli = new Set();
  vrm.scene.updateMatrixWorld(true);
  for (const n of Object.keys(h.humanBones)) {
    const o = h.getRawBoneNode(n);
    if (o) {
      kemik.set(o, n);
      yer[n] = o.getWorldPosition(V());
    }
  }
  for (const j of vrm.springBoneManager?.joints ?? [])
    for (const b of [j.bone, j.child]) if (b && !/bust|breast|gogus/i.test(b.name)) yayli.add(b);
  const insan = o => {
    let q = o;
    while (q && !kemik.has(q)) q = q.parent;
    let n = q ? kemik.get(q) : 'hips';
    while (n && !(n in UC)) {
      if (/Shoulder/.test(n)) return 'upperChest';
      const o2 = h.getRawBoneNode(n);
      let p = o2?.parent;
      while (p && !kemik.has(p)) p = p.parent;
      n = p ? kemik.get(p) : null;
    }
    return n;
  };
  const L = {};
  for (const n in UC) L[n] = [];
  let alt = Infinity,
    ust = -Infinity;
  const v = V(),
    w = V(),
    z = V(),
    m = new THREE.Matrix4();
  vrm.scene.traverse(o => {
    if (!o.isMesh || !o.geometry.attributes.position) return;
    const P = o.geometry.attributes.position,
      J = o.geometry.attributes.skinIndex,
      W = o.geometry.attributes.skinWeight,
      ad = `${[].concat(o.material)[0]?.name ?? ''} ${o.name}`,
      sac = /hair|\bsac/i.test(ad),
      deri = o.isSkinnedMesh && J && W;
    const M = deri
        ? o.skeleton.bones.map((b, i) =>
            new THREE.Matrix4().multiplyMatrices(b.matrixWorld, m.copy(o.skeleton.boneInverses[i]).multiply(o.bindMatrix)),
          )
        : null,
      K = deri ? o.skeleton.bones.map(insan) : null,
      S = deri ? o.skeleton.bones.map(b => yayli.has(b)) : null,
      tek = deri ? null : insan(o);
    for (let i = 0; i < P.count; i++) {
      v.fromBufferAttribute(P, i);
      let n = tek,
        pay = 1,
        yay = 0;
      if (deri) {
        w.set(0, 0, 0);
        let s = 0;
        const T = {};
        for (let k = 0; k < 4; k++) {
          const u = W.getComponent(i, k);
          if (!(u > 0)) continue;
          const j = J.getComponent(i, k);
          w.addScaledVector(z.copy(v).applyMatrix4(M[j]), u);
          T[K[j]] = (T[K[j]] || 0) + u;
          if (S[j]) yay += u;
          s += u;
        }
        if (!s) continue;
        w.multiplyScalar(1 / s);
        [n, pay] = Object.entries(T).sort((a, b) => b[1] - a[1])[0];
        pay /= s;
      } else w.copy(v).applyMatrix4(o.matrixWorld);
      if (!sac) {
        alt = Math.min(alt, w.y);
        ust = Math.max(ust, w.y);
      }
      if (n && L[n] && pay > 0.5 && !sac && yay < 0.4) L[n].push(w.x, w.y, w.z);
    }
  });
  return { L, yer, alt, ust };
}

// her parçanın yarıçap haritası: boyunca 14, çevresinde 20 bölme; bölmenin yüzeyi köşelerin %80'inci uzaklığı, boş bölme komşularından dolar
function haritala({ L, yer }, elOrta) {
  const O = {};
  for (const n in UC) {
    const o = yer[n];
    if (!o) continue;
    const son =
      UC[n] && yer[UC[n]]
        ? yer[UC[n]].clone()
        : n === 'head'
          ? o.clone().add(V(0, 0.2, 0))
          : (elOrta[n]?.clone() ?? o.clone().add(/^left/.test(n) ? V(0.08) : /^right/.test(n) ? V(-0.08) : V(0, 0.1, 0)));
    const ax = son.sub(o),
      boy = ax.length() || 0.08;
    ax.normalize();
    const e1 = Math.abs(ax.z) < 0.9 ? V(0, 0, 1) : V(0, 1, 0);
    e1.addScaledVector(ax, -e1.dot(ax)).normalize();
    const e2 = ax.clone().cross(e1);
    const s0 = /Foot/.test(n) ? -0.4 : n === 'hips' ? -0.6 : 0,
      s1 = /Hand/.test(n) ? 2.0 : n === 'head' ? 1.1 : /Foot/.test(n) ? 1.6 : 1,
      kutu = Array.from({ length: BOY * ACI }, () => []),
      p = V(),
      K = L[n];
    for (let k = 0; k < K.length; k += 3) {
      p.set(K[k], K[k + 1], K[k + 2]).sub(o);
      const s = p.dot(ax) / boy,
        x = p.dot(e1),
        y = p.dot(e2);
      if (s < s0 - 0.05 || s > s1 + 0.05) continue;
      kutu[
        kis(Math.floor(((s - s0) / (s1 - s0)) * BOY), 0, BOY - 1) * ACI + Math.floor(((Math.atan2(y, x) / (2 * Math.PI) + 1) % 1) * ACI)
      ].push(Math.hypot(x, y));
    }
    const R = kutu.map(b => ortanca(b, 0.8)),
      dolu = R.filter(Number.isFinite).length;
    for (let g = 0; g < 24 && dolu && R.some(Number.isNaN); g++) {
      const E = R.slice();
      for (let i = 0; i < BOY; i++)
        for (let a = 0; a < ACI; a++)
          if (Number.isNaN(E[i * ACI + a])) {
            const k = [
              E[i * ACI + ((a + 1) % ACI)],
              E[i * ACI + ((a + ACI - 1) % ACI)],
              i ? E[(i - 1) * ACI + a] : NaN,
              i < BOY - 1 ? E[(i + 1) * ACI + a] : NaN,
            ].filter(Number.isFinite);
            if (k.length) R[i * ACI + a] = k.reduce((u, z) => u + z) / k.length;
          }
    }
    O[n] = { o, ax, e1, e2, L: boy, s0, s1, R, dolu: dolu / (BOY * ACI) };
  }
  return O;
}

// yönü verilen taraftaki yarıçapların ortancası.  Kol çözücüsü yarım santim içeriden ölçer: bedene dokunmak kusur değil, gömülmek kusur
const yandan = (M, yon, u = 0.5) => {
  const L = [];
  for (let i = 1; i < BOY - 1; i++)
    for (let a = 0; a < ACI; a++) {
      const f = ((a + 0.5) / ACI) * 2 * Math.PI,
        d = M.e1.clone().multiplyScalar(Math.cos(f)).addScaledVector(M.e2, Math.sin(f));
      if (Math.abs(d[yon]) > 0.85) L.push(M.R[i * ACI + a]);
    }
  return ortanca(L, u);
};
const cevre = (M, u = 0.5) => ortanca(M.R.slice(ACI, (BOY - 1) * ACI), u);
function bedenOlc(M, omuz) {
  const PAY = 0.005,
    B = {},
    yaz = (ad, v, az, cok) => {
      const L = [].concat(v).map(x => x - PAY);
      if (L.every(Number.isFinite)) B[ad] = Array.isArray(v) ? L.map(x => +kis(x, az, cok).toFixed(3)) : +kis(L[0], az, cok).toFixed(3);
    };
  yaz('hips', [yandan(M.hips, 'x'), yandan(M.hips, 'z')], 0.05, 0.4);
  yaz('waist', [yandan(M.spine ?? M.hips, 'x', 0.3), yandan(M.spine ?? M.hips, 'z', 0.4)], 0.04, 0.4);
  {
    const g = M.upperChest ?? M.chest ?? M.spine;
    yaz('chest', [Math.min(yandan(g, 'x', 0.35), omuz * 0.93), yandan(g, 'z', 0.35)], 0.04, 0.4);
  }
  yaz('neck', cevre(M.neck), 0.02, 0.15);
  yaz('head', cevre(M.head), 0.06, 0.4);
  for (const [ad, k, u] of [
    ['upperArm', 'UpperArm', 0.55],
    ['foreArm', 'LowerArm', 0.55],
    ['hand', 'Hand', 0.85],
    ['thigh', 'UpperLeg', 0.7],
    ['shin', 'LowerLeg', 0.75],
    ['foot', 'Foot', 0.7],
  ]) {
    const L = ['left', 'right'].map(y => M[y + k] && cevre(M[y + k], u)).filter(Number.isFinite);
    yaz(ad, L.length ? L.reduce((a, b) => a + b) / L.length : NaN, 0.012, 0.25);
  }
  if (B.thigh && B.hips) B.thigh = Math.min(B.thigh, +(B.hips[0] * 0.6).toFixed(3)); // sallanmayan uzun etek uyluk sayılmasın
  B.shoulder = +kis((B.upperArm ?? 0.045) * 0.9, 0.03, 0.12).toFixed(3);
  const hazir = {
    hips: [0.12, 0.088],
    waist: [0.085, 0.075],
    chest: [0.09, 0.075],
    neck: 0.036,
    head: 0.095,
    upperArm: 0.045,
    foreArm: 0.04,
    hand: 0.03,
    thigh: 0.064,
    shin: 0.042,
    foot: 0.04,
  };
  const eksik = Object.keys(hazir).filter(k => !(k in B));
  for (const k of eksik) B[k] = hazir[k];
  return { B, eksik };
}

// Ayakkabının topuğu tabanından aşağı iniyorsa model topuklu ama ayağı düz duruyor demektir: ayak, topuk ile parmak kökü aynı yere basana kadar parmak kökünden kalkar.  -> { topuk: açı (rad), taban: tabanın kalınlığı (m) }
function ayakOlc({ L, yer, alt }) {
  const P = L.leftFoot,
    bilek = yer.leftFoot,
    kok = yer.leftToes,
    duz = { topuk: 0, taban: Math.abs(alt) > 0.002 && Math.abs(alt) < 0.15 ? -alt : 0 };
  if (!P?.length || !bilek || !kok) return duz;
  let on = Infinity,
    arka = Infinity,
    az = 0;
  for (let k = 0; k < P.length; k += 3) {
    const y = P[k + 1],
      z = P[k + 2];
    if (z > kok.z - 0.015 && z < kok.z + 0.03) on = Math.min(on, y);
    if (z < bilek.z + 0.01 && y < arka) {
      arka = y;
      az = z;
    }
  }
  if (!(on - arka > 0.012) || on - arka > 0.15) return duz;
  let a = 0;
  const dy = arka - kok.y,
    dz = az - kok.z;
  for (let t = 0; t < 0.9; t += 0.005)
    if (kok.y + dy * Math.cos(t) - dz * Math.sin(t) >= on) {
      a = t;
      break;
    }
  return a ? { topuk: +a.toFixed(3), taban: Math.max(0, +(-on).toFixed(4)) } : duz;
}

export function ayarOku(dosya) {
  const y = dosya.replace(/\.vrm$/i, '.json');
  if (!fs.existsSync(y)) return {};
  let A;
  try {
    A = JSON.parse(fs.readFileSync(y, 'utf8'));
  } catch (e) {
    throw new Error(`${y} okunamadı: ${e.message}`);
  }
  for (const k of Object.keys(A)) if (!AYAR.has(k)) throw new Error(`${y}: bilinmeyen alan '${k}' (${[...AYAR].join(', ')})`);
  for (const k of ['malzeme', 'boyali', 'yay'])
    for (const x of A[k] ?? []) {
      if (!Array.isArray(x) || typeof x[0] !== 'string' || typeof x[1] !== 'object')
        throw new Error(`${y}: ${k} satırı ["ad deseni", { ... }] olmalı`);
      new RegExp(x[0]);
    }
  if (A.tara !== undefined) {
    if (typeof A.tara !== 'string' || !A.tara) throw new Error(`${y}: tara bir ad deseni olmalı ("hair|tail")`);
    new RegExp(A.tara);
  }
  return A;
}

// ölçer (ya da önbellekten okur), kol çözücüsünün ve süzgecin tablolarına yazar.  vrm durağan duruşunda olmalı
export function karakterOlc({ kim, dosya, vrm }) {
  const s = fs.statSync(dosya),
    on = path.join(ONBELLEK, `${path.basename(dosya, '.vrm')}-${s.size}-${Math.round(s.mtimeMs)}-${SURUM}.json`),
    ayar = ayarOku(dosya);
  let D = null;
  try {
    D = JSON.parse(fs.readFileSync(on, 'utf8'));
  } catch {}
  if (!D) {
    const K = koseler(vrm),
      el = Object.fromEntries(['left', 'right'].map(y => [y + 'Hand', K.yer[y + 'MiddleProximal']])),
      omuz = Math.abs(K.yer.leftUpperArm.x),
      M = haritala(K, el),
      harita = {};
    for (const n of HARITALI) {
      const m = M[n];
      if (!m) continue;
      const R = m.R.map((r, i) => {
        if (!(r > 0)) return 0;
        if (/spine|chest/i.test(n)) {
          const f = (((i % ACI) + 0.5) / ACI) * 2 * Math.PI,
            x = Math.abs(m.e1.x * Math.cos(f) + m.e2.x * Math.sin(f));
          if (x > 0.3) r = Math.min(r, (omuz * 0.93) / x);
        }
        return Math.round(r * 1000);
      });
      harita[n] = { ax: r4(m.ax), e1: r4(m.e1), e2: r4(m.e2), L: +m.L.toFixed(4), s0: m.s0, s1: m.s1, R };
    }
    const { B, eksik } = bedenOlc(M, omuz);
    D = { beden: B, eksik, ayak: ayakOlc(K), alt: +K.alt.toFixed(4), boy: +(K.ust - K.alt).toFixed(3), harita };
    fs.mkdirSync(ONBELLEK, { recursive: true });
    const g = `${on}.${process.pid}`;
    fs.writeFileSync(g, JSON.stringify(D));
    try {
      fs.renameSync(g, on);
    } catch {
      fs.rmSync(g, { force: true });
    } // planlar ayrı süreçlerde ölçülür; aynı anda başkası yazdıysa ölçüm aynıdır, onunki kalır
  }
  BODY[kim] = { ...D.beden, ...ayar.beden };
  HARITA[kim] = D.harita;
  HEEL[kim] = ayar.topuk ?? D.ayak.topuk;
  TABAN[kim] = ayar.taban ?? D.ayak.taban;
  return { ...D, ayar };
}
