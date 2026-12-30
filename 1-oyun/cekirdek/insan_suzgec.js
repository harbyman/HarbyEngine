// insan_suzgec: her pozun son aşamada geçtiği süzgeç.  Karakterin eklemi, gerçek bir insanınkinden öteye gitmez.
//   const f = suzgec({ poz: t => rigkit pozu, sk, who, t0, t1, sabit?, temas? });   f(t) -> düzeltilmiş poz (kusur yoksa AYNI nesne)
//   poz(t)   { root:{ hip:[x,y,z] }, bones:{ kemik:[x,y,z] (XYZ euler) }, ... }   zamanın saf fonksiyonu       t0, t1: planın uçları (sn)
//   sabit    { L:[[a,b],...] | true, R:... }  eşyaya değen el: bilek kıpırdamaz, yalnız dirsek döner           temas: (t) => ({ L:0..1, R:0..1 }) aynı işin sürekli hâli
// Ne yapar: plan boyunca her karede, her kol için dirsek dönüşü (alfa) x bilek itmesi (delta) dener.  Bedel: elin yönü + dirseğin yazılandan uzaklığı + itme + gerçek yüzeye girme (gövde, boyun, baş, öbür kol)
//   + omuz sınırı.  Kareler arası geçiş bedeliyle en ucuz YOL seçilir (Viterbi), ince ayar ve yumuşatma yapılır; ara zamanlarda enterpolasyon.  Köprücük kemiği kolun yüksekliğine katılır.
import * as THREE from 'three';
import { HARITA } from './insan_harita.js';
const D = 180 / Math.PI,
  NS = 14,
  NA = 20,
  GOVDE = ['hips', 'spine', 'chest', 'upperChest', 'neck', 'head'],
  KOL = ['UpperArm', 'LowerArm', 'Hand'];
const UST = {
  spine: 'hips',
  chest: 'spine',
  upperChest: 'chest',
  neck: 'upperChest',
  head: 'neck',
  leftShoulder: 'upperChest',
  leftUpperArm: 'leftShoulder',
  leftLowerArm: 'leftUpperArm',
  leftHand: 'leftLowerArm',
  rightShoulder: 'upperChest',
  rightUpperArm: 'rightShoulder',
  rightLowerArm: 'rightUpperArm',
  rightHand: 'rightLowerArm',
};
const SIRA = ['hips', ...Object.keys(UST)];
export const AYAR = {
  alfa: 15,
  alfaEn: 150,
  delta: [0, 0.02, 0.04, 0.065, 0.095, 0.13], // ızgara (derece, metre)
  bAlfa: 0.3,
  bDelta: 4.5,
  bEl: 0.55,
  bGir: 8,
  bGir2: 1.4,
  bOmuz: 1.0,
  bOmuz2: 0.05,
  bSert: 3,
  bYuz: 2.2,
  gAlfa: 0.55,
  gDelta: 3.5, // bedeller: derece / cm başına;  g: kareler arası
  pay: {
    UpperArm: { hips: 2.0, spine: 2.0, chest: 2.6, upperChest: 2.6, neck: 1.5, head: 1.5 },
    LowerArm: { hips: 1.8, spine: 1.6, chest: 1.6, upperChest: 1.6, neck: 1.0, head: 1.0 },
    Hand: { hips: 1.8, spine: 1.4, chest: 1.4, upperChest: 1.4, neck: 0.8, head: 0.8 },
  }, // cm: yumuşak temas payı
  payKol: {
    UpperArm: { UpperArm: 1.5, LowerArm: 1.5, Hand: 2.5 },
    LowerArm: { UpperArm: 1.5, LowerArm: 1.5, Hand: 2.5 },
    Hand: { UpperArm: 2.5, LowerArm: 2.5, Hand: 99 },
  },
  beta: 5,
  betaEn: 35,
  bBeta: 0.5,
  gBeta: 0.9,
  donEn: 48, // gövde payı: kol tek başına yetişemiyorsa göğüs ve omuzlar da döner, kalça ve baş yerinde kalır
  gYay: 0.22,
  yaySe: [15, 30, 50, 75], // kol yayı: el iki vuruş arasında bedenin içinden ya da sırtın arkasından kestirme gidiyorsa kol omuzdan savrulup dışından dolaşır
  bas: { UpperArm: 0.45, LowerArm: 0.02, Hand: 0.1 },
  kopru: 1,
};
const TOL = 10 / D,
  LIM = { roll: 78 / D, flex: 70 / D, ext: 60 / D, dev: 25 / D };
// ---- küçük cebir (dizi)
const kis = (x, a, b) => (x < a ? a : x > b ? b : x),
  sm = u => {
    u = kis(u, 0, 1);
    return u * u * (3 - 2 * u);
  };
const qm = (a, b) => [
    a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
    a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
    a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
    a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
  ],
  qi = a => [-a[0], -a[1], -a[2], a[3]];
const qv = (q, v) => {
  const x = q[0],
    y = q[1],
    z = q[2],
    w = q[3],
    tx = 2 * (y * v[2] - z * v[1]),
    ty = 2 * (z * v[0] - x * v[2]),
    tz = 2 * (x * v[1] - y * v[0]);
  return [v[0] + w * tx + y * tz - z * ty, v[1] + w * ty + z * tx - x * tz, v[2] + w * tz + x * ty - y * tx];
};
const qa = (ax, a) => {
    const s = Math.sin(a / 2);
    return [ax[0] * s, ax[1] * s, ax[2] * s, Math.cos(a / 2)];
  },
  dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  cr = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  art = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k],
  boy = a => Math.hypot(a[0], a[1], a[2]),
  nor = a => {
    const l = boy(a) || 1;
    return [a[0] / l, a[1] / l, a[2] / l];
  };
const qaci = (a, b) => 2 * Math.acos(Math.min(1, Math.abs(a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3]))) * D,
  sar = a => {
    while (a > Math.PI) a -= 2 * Math.PI;
    while (a < -Math.PI) a += 2 * Math.PI;
    return a;
  },
  burul = (q, ax) => sar(2 * Math.atan2(q[0] * ax[0] + q[1] * ax[1] + q[2] * ax[2], q[3]));
const m9 = q => {
  const [x, y, z, w] = q;
  return [
    1 - 2 * (y * y + z * z),
    2 * (x * y - z * w),
    2 * (x * z + y * w),
    2 * (x * y + z * w),
    1 - 2 * (x * x + z * z),
    2 * (y * z - x * w),
    2 * (x * z - y * w),
    2 * (y * z + x * w),
    1 - 2 * (x * x + y * y),
  ];
};
const mq = m => {
  const t = m[0] + m[4] + m[8];
  let q;
  if (t > 0) {
    const s = 0.5 / Math.sqrt(t + 1);
    q = [(m[7] - m[5]) * s, (m[2] - m[6]) * s, (m[3] - m[1]) * s, 0.25 / s];
  } else if (m[0] > m[4] && m[0] > m[8]) {
    const s = 2 * Math.sqrt(1 + m[0] - m[4] - m[8]);
    q = [0.25 * s, (m[1] + m[3]) / s, (m[2] + m[6]) / s, (m[7] - m[5]) / s];
  } else if (m[4] > m[8]) {
    const s = 2 * Math.sqrt(1 + m[4] - m[0] - m[8]);
    q = [(m[1] + m[3]) / s, 0.25 * s, (m[5] + m[7]) / s, (m[2] - m[6]) / s];
  } else {
    const s = 2 * Math.sqrt(1 + m[8] - m[0] - m[4]);
    q = [(m[2] + m[6]) / s, (m[5] + m[7]) / s, 0.25 * s, (m[3] - m[1]) / s];
  }
  const l = Math.hypot(...q);
  return q.map(x => x / l);
};
// dik çift (a0, b0) -> (a1, b1) dönüşü
const cift = (a0, b0, a1, b1) => {
  const c0 = cr(a0, b0),
    c1 = cr(a1, b1),
    m = new Array(9);
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) m[i * 3 + j] = a1[i] * a0[j] + b1[i] * b0[j] + c1[i] * c0[j];
  return mq(m);
};
const _e = new THREE.Euler(),
  _q = new THREE.Quaternion(),
  e2q = e => {
    _q.setFromEuler(_e.set(e[0], e[1], e[2], 'XYZ'));
    return [_q.x, _q.y, _q.z, _q.w];
  },
  q2e = q => {
    _e.setFromQuaternion(_q.set(q[0], q[1], q[2], q[3]), 'XYZ');
    return [_e.x, _e.y, _e.z];
  };
// ---- harita: parça başına hazır yapı
const HAZ = {};
function harita(who) {
  if (HAZ[who]) return HAZ[who];
  const H = HARITA[who];
  if (!H) return null;
  const O = {};
  for (const n in H) {
    const m = H[n],
      R = Float64Array.from(m.R, x => x / 1000),
      en = Math.max(...R),
      or = [],
      ek = [];
    const say = /UpperArm/.test(n)
      ? [[0.5, 0.62, 0.74, 0.86, 0.98], 6]
      : /LowerArm/.test(n)
        ? [[0.08, 0.26, 0.44, 0.62, 0.8, 0.96], 6]
        : /Hand/.test(n)
          ? [[0.3, 0.75, 1.2], 6]
          : null;
    if (say)
      for (const s of say[0]) {
        ek.push([m.ax[0] * s * m.L, m.ax[1] * s * m.L, m.ax[2] * s * m.L, s]);
        for (let a = 0; a < say[1]; a++) {
          const f = (a / say[1]) * 2 * Math.PI,
            c = Math.cos(f),
            d = Math.sin(f),
            r = oku(m, R, s, f);
          or.push([0, 1, 2].map(i => m.ax[i] * s * m.L + (m.e1[i] * c + m.e2[i] * d) * r).concat(s));
        }
      }
    const enk = Float64Array.from({ length: NS }, (_, i) => Math.max(...R.subarray(i * NA, (i + 1) * NA))); // dilim dilim en geniş yarıçap: dışında kalan noktanın açısı hiç hesaplanmaz
    O[n] = { ...m, R, enk, en2: en * en, or, ek, ry: Math.hypot((m.L * (m.s1 - m.s0)) / 2, en) };
  }
  return (HAZ[who] = O);
}
function oku(m, R, s, f) {
  const u = kis(((s - m.s0) / (m.s1 - m.s0)) * NS - 0.5, 0, NS - 1),
    i = Math.min(NS - 2, Math.floor(u)),
    p = u - i;
  let a = (f / (2 * Math.PI)) * NA - 0.5;
  a = ((a % NA) + NA) % NA;
  const j = Math.floor(a),
    q = a - j,
    j2 = (j + 1) % NA;
  return (R[i * NA + j] * (1 - q) + R[i * NA + j2] * q) * (1 - p) + (R[(i + 1) * NA + j] * (1 - q) + R[(i + 1) * NA + j2] * q) * p;
}
// parçanın dünyadan kendi (boy, e1, e2) çerçevesine satırları
const cerceve = (B, q, p) => {
  const a = qv(q, B.ax),
    b = qv(q, B.e1),
    c = qv(q, B.e2),
    k = 1 / B.L;
  const o = art(p, a, ((B.s0 + B.s1) / 2) * B.L);
  return { B, m: [a[0] * k, a[1] * k, a[2] * k, b[0], b[1], b[2], c[0], c[1], c[2]], p, o };
};
const derin = (C, x, y, z) => {
  const m = C.m,
    B = C.B;
  x -= C.p[0];
  y -= C.p[1];
  z -= C.p[2];
  const s = m[0] * x + m[1] * y + m[2] * z;
  if (s < B.s0 || s > B.s1) return -1;
  const u = m[3] * x + m[4] * y + m[5] * z,
    v = m[6] * x + m[7] * y + m[8] * z,
    r = u * u + v * v;
  if (r > B.en2) return -1;
  return oku(B, B.R, s, Math.atan2(v, u)) - Math.sqrt(r);
};
// ---- omuz sınırı: d kolun yönü, c dirsek kıvrımının yönü; gövde çerçevesinde, x dışa.   -> aşan derece
const OMUZ = [
    [-180, 38, 155],
    [-150, 38, 158],
    [-120, 45, 162],
    [-90, 60, 162],
    [-60, 80, 155],
    [-45, 105, 145],
    [-32, 130, 130],
    [128, 130, 130],
    [140, 105, 138],
    [150, 78, 148],
    [180, 45, 155],
  ],
  DON = [
    [-60, -88, 92],
    [-45, -86, 96],
    [-20, -83, 101],
    [0, -80, 106],
    [30, -68, 118],
    [60, -52, 135],
    [90, -38, 150],
    [120, -28, 152],
    [140, -20, 150],
    [180, -10, 145],
  ]; // f: kalkış düzlemi -> dirsek kıvrımının omuz hizasındaki aralığı (0 yatay öne/içe, 90 yukarı)
const ara = (T, x, k) => {
  for (let i = 1; i < T.length; i++)
    if (x <= T[i][0]) {
      const u = (x - T[i - 1][0]) / (T[i][0] - T[i - 1][0]);
      return T[i - 1][k] + (T[i][k] - T[i - 1][k]) * u;
    }
  return T[T.length - 1][k];
};
export function omuzAsimi(d, c) {
  const h = Math.acos(kis(-d[1], -1, 1)) * D,
    f = Math.atan2(d[2], d[0]) * D,
    alt = ara(OMUZ, f, 1),
    ust = ara(OMUZ, f, 2);
  let z = 0;
  if (h > alt && h < ust) z = Math.min(h - alt, ust - h) * (h < 150 ? 1 : 0.8);
  // "aşağı"dan d'ye en kısa dönüş "öne"yi c0'a taşır
  const w = 1 - d[1];
  let c0;
  if (w < 1e-6) c0 = [0, 0, 1];
  else {
    const q = nor4([-d[2], 0, d[0], w]);
    c0 = qv(q, [0, 0, 1]);
  }
  const x = cr(c0, c),
    ds = -Math.atan2(dot(x, d), dot(c0, c)) * D,
    yk = f < -100 ? 0 : sm((h - 20) / 60) * (f < -60 ? (f + 100) / 40 : 1),
    ic = 104 + (f - ara(DON, f, 1) - 104) * yk,
    di = 78 + (ara(DON, f, 2) - f - 78) * yk;
  let fd = 1e9;
  if (h < 150) {
    let e = 1e9;
    for (const u of [ds, ds - 360, ds + 360]) e = Math.min(e, u > di ? u - di : u < -ic ? -ic - u : 0);
    fd = e;
  }
  if (h > 92) {
    const ps = Math.atan2(-c[0], c[2]) * D,
      p = ps < -100 ? ps + 360 : ps;
    fd = Math.min(fd, (p < -15 ? -15 - p : p > 195 ? p - 195 : 0) + 1.25 * Math.max(0, 130 - h));
  }
  return [z, fd, h, f];
} // kol başa doğru kalktıkça ön kol içe ve enseye kıvrılabilir
const segDon = q => Math.atan2(2 * (q[0] * q[2] + q[3] * q[1]), 1 - 2 * (q[0] * q[0] + q[1] * q[1])) * D; // dikey eksende dönme
const nor4 = q => {
  const l = Math.hypot(...q) || 1;
  return q.map(x => x / l);
};
// köprücük payı: kolun yönünden istenen kalkış ve öne gelme (derece)
const koprucuk = (h, f) => {
  const s = Math.sin(h / D),
    kal = 30 * sm((h - 62) / 108),
    on = 26 * s * sm((f - 46) / 74) * (f > 0 ? 1 : 0),
    ger = -14 * s * sm((-f - 18) / 62) * (f < 0 && f > -170 ? 1 : 0);
  return [kal, on + ger];
};

export function suzgec({ poz, sk, who, t0, t1, fps = 30, sabit = null, temas = null, ayar = {} }) {
  sabit = sabit || {};
  const A = { ...AYAR, ...ayar },
    H = harita(who),
    rest = {};
  if (!H) return poz;
  for (const n of SIRA) rest[n] = sk.rest[n].toArray();
  const hY = sk.hipsRest.y,
    f0 = Math.round(t0 * fps),
    f1 = Math.max(f0 + 1, Math.round(t1 * fps) - 1),
    N = f1 - f0 + 1;
  let T = null;
  const kayit = { kusurlu: { L: 0, R: 0 }, kare: N },
    an = f => (Math.round((f / fps) * 1e4) + 1) / 1e4; // kare anı: 0,1 ms'ye yuvarlı (kaynak pozları da öyle saklıyor), kesmenin hep SONRASI
  const YAN = { L: ['left', 1], R: ['right', -1] },
    OL = {};
  for (const S in YAN) {
    const y = YAN[S][0];
    OL[S] = {
      L1: boy(rest[y + 'LowerArm']),
      L2: boy(rest[y + 'Hand']),
      r1: nor(rest[y + 'LowerArm']),
      r2: nor(rest[y + 'Hand']),
      P: KOL.map(n => H[y + n]),
    };
  }
  // değen el: 1 = eşyada (bilek kıpırdamaz), 0 = serbest, arası: yaklaşıyor ya da ayrılıyor
  const kilit = (S, t) => {
      if (sabit[S] === true) return 1;
      for (const [a, b] of sabit[S] || []) if (t >= a && t <= b) return 1;
      return temas ? kis(temas(t)?.[S] || 0, 0, 1) : 0;
    },
    serbest = k => 1 - sm(k / 0.96);
  // ---- kare: pozun ileri kinematiği + kol yayı + köprücük payı        be: gövde payı (derece)   bs: baş payı (eksen x derece)   ya: { L, R } kol yayı (gövde çerçevesinde eksen x derece)   ko: { L, R } köprücük payı [kalkış, öne] (derece); yoksa kolun o anki yönünden
  function kare(p, kp = A.kopru, be = 0, bs = null, ya = null, ko = null) {
    const q = {},
      W = {},
      P = {};
    for (const n of SIRA) q[n] = p.bones[n] ? e2q(p.bones[n]) : [0, 0, 0, 1];
    const h = p.root?.hip || [0, 0, 0];
    W.hips = q.hips;
    P.hips = [h[0], hY + h[1], h[2]];
    for (const n of SIRA) {
      if (n === 'hips') continue;
      const u = UST[n];
      W[n] = qm(W[u], q[n]);
      P[n] = art(P[u], qv(W[u], rest[n]));
    }
    let Wg = W,
      Pg = P;
    if (be) {
      const ek = nor(art(P.neck, P.spine, -1)),
        r = k => qa(ek, (be / D) * k);
      Wg = { ...W, spine: qm(r(0.3), W.spine), chest: qm(r(0.65), W.chest), upperChest: qm(r(1), W.upperChest), neck: qm(r(0.5), W.neck) };
      Pg = { ...P };
      for (const n of ['chest', 'upperChest', 'neck', 'head', 'leftShoulder', 'rightShoulder'])
        Pg[n] = art(Pg[UST[n]], qv(Wg[UST[n]], rest[n]));
    }
    if (bs) {
      const g = boy(bs);
      if (g > 1e-4) {
        const ek = nor(bs);
        if (Wg === W) {
          Wg = { ...W };
          Pg = { ...P };
        }
        Wg.neck = qm(qa(ek, g / D), Wg.neck);
        Pg.head = art(Pg.neck, qv(Wg.neck, rest.head));
        Wg.head = qm(qa(ek, (0.6 * g) / D), W.head);
      }
    }
    const K = {
        q,
        W: Wg,
        P: Pg,
        be,
        bs,
        C: GOVDE.map(n => {
          const C = cerceve(H[n], Wg[n], Pg[n]);
          C.n = n;
          return C;
        }),
        kol: {},
      },
      ci = qi(Wg.upperChest);
    K.gd = segDon(qm(qi(W.hips), W.upperChest)) + be;
    for (const S in YAN) {
      const [y, sg] = YAN[S],
        o = OL[S],
        a = {};
      a.S0 = P[y + 'UpperArm'];
      a.E0 = P[y + 'LowerArm'];
      a.W0 = P[y + 'Hand'];
      a.H0 = W[y + 'Hand'];
      a.U0 = W[y + 'UpperArm'];
      a.F0 = W[y + 'LowerArm'];
      a.ya = 0;
      const v = ya?.[S],
        vg = v ? boy(v) : 0;
      if (vg > 1e-3) {
        a.ya = vg;
        const Q = qm(qm(Wg.upperChest, qa(nor(v), vg / D)), ci),
          d = P => art(a.S0, qv(Q, art(P, a.S0, -1)));
        a.E0 = d(a.E0);
        a.W0 = d(a.W0);
        a.H0 = qm(Q, a.H0);
        a.U0 = qm(Q, a.U0);
        a.F0 = qm(Q, a.F0);
      }
      const d0 = nor(art(a.W0, a.S0, -1)),
        e = art(a.E0, a.S0, -1),
        m = art(e, d0, -dot(e, d0)),
        hl = [0, -sg, 0];
      a.d0 = d0;
      let mm = boy(m) > 0.03 * o.L1 ? nor(m) : null;
      if (!mm) {
        const ne = qv(a.U0, hl);
        const x = cr(d0, ne);
        mm = nor(art(x, d0, -dot(x, d0)));
      }
      a.m0 = mm;
      a.d10 = nor(e);
      a.d20 = nor(art(a.W0, a.E0, -1));
      a.n0 = nor(cr(mm, d0));
      // yazılmış roll, el burulması, bilek açıları (sınır, yazılandan dar olamaz)
      const ql = q[y + 'LowerArm'],
        hr = qi(qa(hl, Math.acos(kis(dot(a.d10, a.d20), -1, 1))));
      a.rl = burul(qm(hr, ql), o.r2);
      const rel = q[y + 'Hand'];
      a.rel0 = rel;
      a.t0 = burul(rel, o.r2);
      const sw = qm(rel, qa(o.r2, -a.t0)),
        w = qv(sw, o.r2);
      a.fl0 = Math.atan2(-w[1], dot(w, o.r2));
      a.dv0 = Math.atan2(w[2], dot(w, o.r2));
      // köprücük: kolun yönü ne istiyorsa, yazılmış olanın eksiği kadar; kolun erişimini zorluyorsa azalır
      const dg = qv(ci, a.d10);
      dg[0] *= sg;
      const hh = Math.acos(kis(-dg[1], -1, 1)) * D,
        ff = Math.atan2(dg[2], dg[0]) * D,
        [kal, on] = koprucuk(hh, ff),
        uk = qv(q[y + 'Shoulder'], nor(rest[y + 'UpperArm'])),
        ek0 = nor(rest[y + 'UpperArm']),
        vk = (Math.asin(kis(uk[1], -1, 1)) - Math.asin(kis(ek0[1], -1, 1))) * D,
        vo = (Math.atan2(uk[2], uk[0] * sg) - Math.atan2(ek0[2], ek0[0] * sg)) * D,
        kv = ko?.[S],
        dk = kv ? kv[0] : kp * Math.max(0, kal - Math.max(0, vk)),
        dn2 = kv ? kv[1] : kp * (on > 0 ? Math.max(0, on - Math.max(0, vo)) : Math.min(0, on - Math.min(0, vo)));
      a.ko = [dk, dn2];
      const omuzYer = k => {
        const ek =
          k > 0 && (dk > 0.02 || Math.abs(dn2) > 0.02) ? qm(qa([0, 1, 0], (-sg * dn2 * k) / D), qa([0, 0, 1], (sg * dk * k) / D)) : null;
        a.qs = ek ? qm(ek, q[y + 'Shoulder']) : q[y + 'Shoulder'];
        a.Ws = qm(Wg.upperChest, a.qs);
        a.kop = !!ek;
        a.S = ek || be ? art(Pg[y + 'Shoulder'], qv(a.Ws, rest[y + 'UpperArm'])) : a.S0;
        return boy(art(a.W0, a.S, -1));
      };
      const en = Math.max((o.L1 + o.L2) * 0.998, omuzYer(0));
      if (omuzYer(1) > en) {
        let k0 = 0,
          k1 = 1;
        for (let j = 0; j < 12; j++) {
          const k = (k0 + k1) / 2;
          if (omuzYer(k) > en) k1 = k;
          else k0 = k;
        }
        omuzYer(k0);
      }
      K.kol[S] = a;
    }
    K.ci = ci;
    return K;
  }
  // ---- bir aday: dirsek dönüşü al (rad), itme pv -> kolun dünyadaki dönüşleri ve elin kaybı
  function aday(K, S, al, pv) {
    const [y, sg] = YAN[S],
      o = OL[S],
      a = K.kol[S],
      hl = [0, -sg, 0];
    let W = pv ? art(a.W0, pv) : a.W0;
    let d = art(W, a.S, -1),
      Dd = boy(d);
    const en = Math.max((o.L1 + o.L2) * 0.9985, pv ? 0 : Math.min(Dd, o.L1 + o.L2)),
      az = Math.min(Math.abs(o.L1 - o.L2) + 0.35 * Math.min(o.L1, o.L2), Dd);
    const D1 = kis(Dd, az, en);
    d = nor(d);
    let kc = 0;
    if (D1 !== Dd) {
      W = art(a.S, d, D1);
      kc = Math.abs(D1 - Dd);
    }
    const ca = kis((o.L1 * o.L1 + D1 * D1 - o.L2 * o.L2) / (2 * o.L1 * D1), -1, 1),
      sa = Math.sqrt(1 - ca * ca);
    let m = art(a.m0, d, -dot(a.m0, d));
    m = nor(m);
    if (al) {
      const x = cr(d, m),
        c = Math.cos(al),
        s = Math.sin(al);
      m = [m[0] * c + x[0] * s, m[1] * c + x[1] * s, m[2] * c + x[2] * s];
    }
    const E = art(art(a.S, d, o.L1 * ca), m, o.L1 * sa),
      d1 = nor(art(E, a.S, -1)),
      d2 = nor(art(W, E, -1)),
      n = nor(cr(m, d)),
      U = qm(cift(a.d10, a.n0, d1, n), a.U0);
    let F = qm(cift(a.d20, a.n0, d2, n), a.F0),
      rel = qm(qi(F), a.H0),
      t = burul(rel, o.r2),
      dt = sar(t - a.t0);
    // ön kol dönmesi: farkın 0,62'si ön kola, kalanı bileğe; toplam ve bilek açıları insan sınırında
    const top0 = a.rl + a.t0,
      tl = Math.max(LIM.roll, Math.abs(top0) + TOL),
      top = kis(sar(top0 + dt), -tl, tl),
      kay = sar(top - top0 - dt),
      dtt = top - top0;
    F = qm(F, qa(o.r2, 0.62 * dtt));
    const sw = qm(rel, qa(o.r2, -t));
    let v = qv(sw, o.r2),
      f = Math.atan2(-v[1], dot(v, o.r2)),
      g = Math.atan2(v[2], dot(v, o.r2));
    const f2 = kis(f, Math.min(-LIM.ext, a.fl0 - TOL), Math.max(LIM.flex, a.fl0 + TOL)),
      g2 = kis(g, Math.min(-LIM.dev, a.dv0 - TOL), Math.max(LIM.dev, a.dv0 + TOL));
    let hq,
      err = Math.abs(kay) * D;
    if (f2 === f && g2 === g) hq = kay ? qm(qi(F), qm(a.H0, qa(o.r2, kay))) : qm(qi(F), a.H0);
    else {
      const v2 = nor([o.r2[0], -Math.tan(f2), Math.tan(g2)]),
        v1 = nor(v),
        ax = cr(v1, v2),
        l = boy(ax),
        an = Math.atan2(l, dot(v1, v2)),
        duz = l > 1e-9 ? qa([ax[0] / l, ax[1] / l, ax[2] / l], an) : [0, 0, 0, 1];
      hq = qm(qa(o.r2, -0.62 * dtt), qm(duz, qm(rel, qa(o.r2, kay))));
      err += an * D;
    }
    return { E, W, U, F, G: qm(F, hq), hq, d1, d, m, err, kc };
  }
  // ---- bedel
  // esik (cm): bundan sığ girme bedele girmez, öyle noktanın yarıçapı okunmaz.  Noktalar iki kez değil, birleşik dönüşümle bir kez taşınır
  const cc = (C, P, R9, liste, bas, esik) => {
    const m = C.m,
      B = C.B,
      m0 = m[0],
      m1 = m[1],
      m2 = m[2],
      px = P[0] - C.p[0],
      py = P[1] - C.p[1],
      pz = P[2] - C.p[2],
      t0 = m0 * px + m1 * py + m2 * pz,
      a0 = m0 * R9[0] + m1 * R9[3] + m2 * R9[6],
      a1 = m0 * R9[1] + m1 * R9[4] + m2 * R9[7],
      a2 = m0 * R9[2] + m1 * R9[5] + m2 * R9[8],
      s0 = B.s0,
      s1 = B.s1,
      pay = Math.max(0, esik) / 100 - 1e-9,
      kat = NS / (s1 - s0),
      enk = B.enk,
      L = liste.duz ?? (liste.duz = Float64Array.from(liste.flat())),
      n = L.length;
    let e = -1,
      hazir = false,
      t1 = 0,
      b0 = 0,
      b1 = 0,
      b2 = 0,
      t2 = 0,
      c0 = 0,
      c1 = 0,
      c2 = 0;
    for (let i = 0; i < n; i += 4) {
      if (L[i + 3] < bas) continue;
      const x = L[i],
        y = L[i + 1],
        z = L[i + 2],
        s = t0 + a0 * x + a1 * y + a2 * z;
      if (s < s0 || s > s1) continue;
      if (!hazir) {
        hazir = true;
        t1 = m[3] * px + m[4] * py + m[5] * pz;
        b0 = m[3] * R9[0] + m[4] * R9[3] + m[5] * R9[6];
        b1 = m[3] * R9[1] + m[4] * R9[4] + m[5] * R9[7];
        b2 = m[3] * R9[2] + m[4] * R9[5] + m[5] * R9[8];
        t2 = m[6] * px + m[7] * py + m[8] * pz;
        c0 = m[6] * R9[0] + m[7] * R9[3] + m[8] * R9[6];
        c1 = m[6] * R9[1] + m[7] * R9[4] + m[8] * R9[7];
        c2 = m[6] * R9[2] + m[7] * R9[5] + m[8] * R9[8];
      }
      const u = t1 + b0 * x + b1 * y + b2 * z,
        v = t2 + c0 * x + c1 * y + c2 * z,
        r = u * u + v * v;
      if (r > B.en2) continue;
      const q = kis((s - s0) * kat - 0.5, 0, NS - 1),
        j = Math.min(NS - 2, Math.floor(q)),
        dar = Math.max(enk[j], enk[j + 1]) - pay;
      if (dar <= 0 || r > dar * dar) continue;
      const d = oku(B, B.R, s, Math.atan2(v, u)) - Math.sqrt(r);
      if (d > e) e = d;
    }
    return e;
  };
  function girme(K, S, X, OB, topla) {
    const o = OL[S],
      a = K.kol[S],
      uc = [
        [a.S, X.E, X.U, 0],
        [X.E, X.W, X.F, 1],
        [X.W, art(X.W, qv(X.G, o.r2), 0.1), X.G, 2],
      ];
    let b = 0,
      enk = 0;
    const L = topla ? [] : null;
    for (const [p, q, Q, i] of uc) {
      const B = o.P[i],
        R9 = m9(Q),
        n = KOL[i],
        ob = OB ? K.C.concat(OB) : K.C;
      for (const C of ob) {
        const kol = C.kol,
          ad = kol ? C.ad : null;
        const mx = art(q, p, -1),
          u = kis(dot(art(C.o, p, -1), mx) / Math.max(1e-9, dot(mx, mx)), 0, 1),
          dx = art(p, mx, u);
        if (Math.hypot(dx[0] - C.o[0], dx[1] - C.o[1], dx[2] - C.o[2]) > C.B.ry + 0.055) continue;
        const bn = C.n,
          pay = kol ? A.payKol[n][ad] : A.pay[n][bn],
          e = cc(C, p, R9, B.or, i === 0 && bn === 'neck' ? 0.3 : A.bas[n], pay) * 100,
          x = e - pay;
        if (x > 0) {
          b += A.bGir * x + A.bGir2 * x * x + A.bSert * 4 * Math.max(0, x - 2);
          if (x > enk) enk = x;
          if (L) L.push({ a: n, b: kol ? 'öbür ' + ad : bn, cm: e, fazla: x, C, orta: art(p, mx, i === 2 ? 0.5 : i ? 0.6 : 0.85) });
        }
      }
    }
    return L ? { b, enk, L } : b;
  }
  const omuz = (K, S, X) => {
    const sg = YAN[S][1],
      d = qv(K.ci, X.d1),
      c = qv(K.ci, qv(X.U, [0, 0, 1]));
    d[0] *= sg;
    c[0] *= sg;
    const [z, fd] = omuzAsimi(d, c);
    return z + fd;
  };
  const ortu0 = (K, S) => ((K.o0 ||= {})[S] ??= K.ham ? ortu(K.ham, S, aday(K.ham, S, 0, null)) : ortu(K, S, aday(K, S, 0, null)));
  const birim = (K, S, al, dl, pv, OB) => {
    const X = aday(K, S, al / D, pv),
      z = Math.max(0, omuz(K, S, X) - 2);
    return (
      A.bAlfa * Math.abs(al) +
      A.bDelta * dl * 100 +
      A.bEl * X.err +
      X.kc * 100 * (K.kil[S] > 0.9 ? 45 : 5) +
      A.bOmuz * z +
      A.bOmuz2 * z * z +
      A.bSert * Math.max(0, z - 7) +
      (al || pv || K.oy ? A.bYuz * Math.max(0, ortu(K, S, X) - ortu0(K, S)) : 0) +
      girme(K, S, X, OB, false)
    );
  };
  // yüzün önü: kol yüzü yazılandan fazla örtmesin (cm)
  const ortu = (K, S, X) => {
    const p = art(K.P.head, qv(K.W.head, [0, 0.055, 0.08])),
      z = qv(K.W.head, [0, 0, 1]),
      a = K.kol[S];
    let e = 0;
    for (const [b, c, r] of [
      [a.S, X.E, 0.055],
      [X.E, X.W, 0.045],
      [X.W, art(X.W, qv(X.G, OL[S].r2), 0.16), 0.045],
    ])
      for (let j = 0; j <= 6; j++) {
        const q = art(b, art(c, b, -1), j / 6),
          w = art(q, p, -1),
          s = dot(w, z);
        if (s < 0 || s > 0.5) continue;
        const d = boy(art(w, z, -s));
        if (0.075 + r - d > e) e = 0.075 + r - d;
      }
    return e * 100;
  };
  const engel = (K, S, X) => {
    const y = YAN[S][0],
      a = K.kol[S];
    return [
      [a.S, X.U],
      [X.E, X.F],
      [X.W, X.G],
    ].map(([p, q], i) => {
      const C = cerceve(OL[S].P[i], q, p);
      C.kol = 1;
      C.ad = KOL[i];
      C.n = y + KOL[i];
      return C;
    });
  };
  const wr = x => {
      x %= 360;
      return x > 180 ? x - 360 : x < -180 ? x + 360 : x;
    },
    tasi = (d0, d1, m) => {
      const w = 1 + dot(d0, d1);
      if (w < 1e-6) return m;
      const c = cr(d0, d1),
        q = nor4([c[0], c[1], c[2], w]);
      return qv(q, m);
    },
    isAci = (a, b, d) => Math.atan2(dot(cr(a, b), d), dot(a, b)) * D;
  // ---- plan çözümü: bütün plan bir kez, soruluş sırasından bağımsız
  function coz() {
    const PZ = [],
      HK = [];
    for (let f = f0; f <= f1; f++) PZ.push(poz(an(f)));
    const TS = PZ.map((_, i) => an(f0 + i)),
      KL = TS.map(t => ({ L: kilit('L', t), R: kilit('R', t) })),
      be = new Float64Array(N),
      ya = { L: null, R: null };
    let bs = null;
    const KO = { L: null, R: null },
      kur = (i, b = be[i], s = bs ? bs[i] : null, y = { L: ya.L?.[i], R: ya.R?.[i] }, k = KO.L ? { L: KO.L[i], R: KO.R[i] } : null) => {
        const K = kare(PZ[i], A.kopru, b, s, y, k);
        K.kil = KL[i];
        if (b || s || y.L || y.R) {
          K.ham = HK[i];
          K.oy = true;
        }
        return K;
      },
      KR = PZ.map((_, i) => kur(i, 0, null, {}));
    KR.forEach((K, i) => {
      HK[i] = K;
    });
    // sahnenin kendi kesmeleri: gövde ve iki el birden ışınlanıyorsa iki yaka ayrı çözülür
    const hiz = KR.map((K, i) =>
        i
          ? [
              qaci(K.W.upperChest, KR[i - 1].W.upperChest),
              qaci(K.W.hips, KR[i - 1].W.hips),
              boy(art(K.kol.L.W0, KR[i - 1].kol.L.W0, -1)) * 100,
              boy(art(K.kol.R.W0, KR[i - 1].kol.R.W0, -1)) * 100,
              boy(art(K.P.hips, KR[i - 1].P.hips, -1)) * 300,
            ]
          : [0, 0, 0, 0, 0],
      ),
      kes = hiz.map((h, i) => {
        if (!i) return true;
        let n = 0;
        h.forEach((v, j) => {
          const m = Math.max(hiz[i - 1][j], hiz[i + 1]?.[j] || 0);
          if (v > 7 && v > 3.2 * m + 3) n++;
        });
        return n >= 3;
      });
    // köprücük payı süreklidir: çözücü dirseği bir anda ışınladığında omuz da onunla ışınlanmasın (yoksa sonraki aşama, akit, bunu sahnenin kesmesi sanıp dirseğe dokunmuyor).  Sıçrama çevresinde ortanca + yumuşatma; bir iki karelik git-gel hiç görünmez
    const koKur = () => {
      KO.L = KO.R = null;
      for (let i = 0; i < N; i++) KR[i] = kur(i);
      const Y = {};
      for (const S of ['L', 'R']) {
        const h = KR.map(K => K.kol[S].ko),
          sic = h.map((v, i) => i > 0 && !kes[i] && Math.max(Math.abs(v[0] - h[i - 1][0]), Math.abs(v[1] - h[i - 1][1])) > 4),
          yak = (i, r) => {
            for (let j = Math.max(1, i - r + 1); j <= Math.min(N - 1, i + r); j++) if (sic[j]) return true;
            return false;
          },
          kom = (i, j) => {
            if (j < 0 || j >= N) return false;
            for (let q = Math.min(i, j) + 1; q <= Math.max(i, j); q++) if (kes[q]) return false;
            return true;
          };
        let v = h.map((x, i) =>
          yak(i, 5)
            ? [0, 1].map(c => {
                const L = [];
                for (let j = i - 3; j <= i + 3; j++) if (kom(i, j)) L.push(h[j][c]);
                L.sort((a, b) => a - b);
                return L[L.length >> 1];
              })
            : x.slice(),
        );
        for (let r = 0; r < 4; r++)
          v = v.map((x, i) =>
            yak(i, 7) ? x.map((q, c) => ((kom(i, i - 1) ? v[i - 1][c] : q) + 2 * q + (kom(i, i + 1) ? v[i + 1][c] : q)) / 4) : x,
          );
        Y[S] = v;
      }
      KO.L = Y.L;
      KO.R = Y.R;
      for (let i = 0; i < N; i++)
        if (['L', 'R'].some(S => Math.max(Math.abs(Y[S][i][0] - KR[i].kol[S].ko[0]), Math.abs(Y[S][i][1] - KR[i].kol[S].ko[1])) > 0.02))
          KR[i] = kur(i);
    };
    koKur();
    KR.forEach((K, i) => {
      HK[i] = K;
    });
    const al = { L: new Float64Array(N), R: new Float64Array(N) },
      pv = { L: Array.from({ length: N }, () => [0, 0, 0]), R: Array.from({ length: N }, () => [0, 0, 0]) };
    const AL = [];
    for (let a = -A.alfaEn; a <= A.alfaEn; a += A.alfa) AL.push(a);
    const DL = A.delta,
      NAa = AL.length,
      ND = DL.length,
      i0 = AL.indexOf(0);
    // tau: yazılan dirsek bir kareden öbürüne omuz-bilek ekseninde ne kadar dönüyor (çözücü dirseği ışınladıysa büyük); düzeltme ya yazılana uyar ya da dirseği gerçekte yerinde tutar
    const tauHes = S =>
        KR.map((K, i) => {
          if (!i || kes[i]) return 0;
          const a = KR[i - 1].kol[S],
            b = K.kol[S];
          return isAci(tasi(a.d0, b.d0, a.m0), b.m0, b.d0);
        }),
      fark = (d, tau) => (Math.abs(tau) > 20 ? Math.min(Math.abs(d), Math.abs(wr(tau + d)) + 5) : Math.abs(d));
    const secili = (K, S, i) => aday(K, S, al[S][i] / D, boy(pv[S][i]) > 1e-6 ? pv[S][i] : null);
    const gec = (S, tur) => {
      const O = S === 'L' ? 'R' : 'L',
        OBL = KR.map((K, i) => {
          if (!tur) return null;
          const L = engel(K, O, secili(K, O, i));
          return elAra[i] > 0.17 ? L : L.filter(c => c.ad !== 'Hand');
        }),
        tau = tauHes(S);
      // kusur ve itme yönü
      const kus = [],
        gy = KR.map((K, i) => {
          const X = aday(K, S, 0, null),
            g = girme(K, S, X, OBL[i], true),
            z = omuz(K, S, X);
          kus.push(g.enk > 0 || z > 6);
          if (!g.L.length && z <= 6) return null;
          const v = [0, 0, 0],
            Rg = K.W.upperChest;
          if (z > 6) {
            const u = qv(Rg, [YAN[S][1] * 0.9, 0, 0.45]);
            for (let j = 0; j < 3; j++) v[j] += u[j] * Math.min(6, z / 8);
          }
          const on = qv(Rg, [0, 0, 1]),
            yk = qv(Rg, [YAN[S][1], 0, 0]);
          for (const c of g.L) {
            const C = c.C,
              w = art(c.orta, C.p, -1),
              ax = nor([C.m[0], C.m[1], C.m[2]]);
            let r = art(w, ax, -dot(w, ax));
            if (c.b === 'head') r = art(w, ax, -0.09);
            const bw = art(K.kol[S].W0, K.P.upperChest, -1),
              arka = dot(bw, on) < -0.03 ? -1 : 1;
            r = art(art(r, on, arka * 0.05), yk, 0.01);
            r = nor(r);
            const f = c.fazla;
            v[0] += r[0] * f;
            v[1] += r[1] * f;
            v[2] += r[2] * f;
          }
          return v;
        });
      if (!tur) kayit.kusurlu[S] = kus.filter(Boolean).length;
      if (!kus.some(Boolean)) {
        al[S].fill(0);
        pv[S].forEach(p => p.fill(0));
        return;
      }
      const yakin = (i, r, f) => {
          for (let j = i; j >= Math.max(0, i - r); j--) {
            if (f(j)) return true;
            if (kes[j]) break;
          }
          for (let j = i + 1; j <= Math.min(N - 1, i + r); j++) {
            if (kes[j]) break;
            if (f(j)) return true;
          }
          return false;
        },
        yak = kus.map((_, i) => yakin(i, 9, j => kus[j])),
        ser = KL.map(k => serbest(k[S]));
      const yon = KR.map((_, i) => {
          if (!yak[i]) return null;
          const v = [0, 0, 0];
          let top = 0;
          yakin(i, 9, j => {
            if (gy[j]) {
              const w = Math.exp(-((j - i) ** 2) / 14);
              v[0] += gy[j][0] * w;
              v[1] += gy[j][1] * w;
              v[2] += gy[j][2] * w;
              top++;
            }
            return false;
          });
          return top ? nor(v) : null;
        }),
        it = (i, d) => (d > 0 && yon[i] ? [yon[i][0] * d * ser[i], yon[i][1] * d * ser[i], yon[i][2] * d * ser[i]] : null);
      const M = KR.map((K, i) => {
        if (!yak[i]) return null;
        const u = new Float64Array(NAa * ND).fill(1e9);
        for (let a = 0; a < NAa; a++)
          for (let d = 0; d < ND; d++) {
            if (d && (ser[i] < 0.02 || !yon[i])) continue;
            u[a * ND + d] = birim(K, S, AL[a], DL[d], it(i, DL[d]), OBL[i]);
          }
        return u;
      });
      const NN = NAa * ND,
        z0 = i0 * ND;
      let onc = null;
      const GR = [];
      for (let i = 0; i < N; i++) {
        const c = new Float64Array(NN).fill(1e9),
          g = new Int16Array(NN).fill(-1),
          Mi = M[i];
        let eb = 0,
          ek = z0;
        if (onc && kes[i]) {
          eb = 1e18;
          for (let x = 0; x < NN; x++)
            if (onc[x] < eb) {
              eb = onc[x];
              ek = x;
            }
        }
        if (!onc || kes[i]) {
          if (!Mi) {
            c[z0] = eb;
            g[z0] = ek;
          } else
            for (let x = 0; x < NN; x++)
              if (Mi[x] < 1e9) {
                c[x] = eb + Mi[x];
                g[x] = ek;
              }
        } else {
          const GA = AL.map(a => AL.map(b => A.gAlfa * fark(a - b, tau[i]))),
            hedef = Mi ? null : z0;
          for (let x = 0; x < NN; x++) {
            if (hedef !== null ? x !== hedef : Mi[x] >= 1e9) continue;
            const a = (x / ND) | 0,
              d = x % ND;
            let b = 1e18,
              k = x;
            for (let y = 0; y < NN; y++) {
              const v = onc[y];
              if (v >= 1e9 || v >= b) continue;
              const w = v + GA[a][(y / ND) | 0] + A.gDelta * Math.abs(DL[d] - DL[y % ND]) * 100;
              if (w < b) {
                b = w;
                k = y;
              }
            }
            if (b < 1e17) {
              c[x] = b + (Mi ? Mi[x] : 0);
              g[x] = k;
            }
          }
        }
        GR.push(g);
        onc = c;
      }
      let x = 0;
      for (let q = 1; q < NN; q++) if (onc[q] < onc[x]) x = q;
      const a_ = new Float64Array(N),
        d_ = new Float64Array(N);
      for (let i = N - 1; i >= 0; i--) {
        a_[i] = AL[(x / ND) | 0];
        d_[i] = DL[x % ND];
        x = GR[i][x];
      }
      // ince ayar: komşularla karesel bağ
      const b2 = (i, a, d) => {
        let c = birim(KR[i], S, a, d, it(i, d), OBL[i]);
        if (i > 0 && !kes[i]) c += 0.035 * fark(a - a_[i - 1], tau[i]) ** 2 + 2.2 * ((d - d_[i - 1]) * 100) ** 2;
        if (i < N - 1 && !kes[i + 1]) c += 0.035 * fark(a_[i + 1] - a, tau[i + 1]) ** 2 + 2.2 * ((d - d_[i + 1]) * 100) ** 2;
        return c;
      };
      for (const [sa, sd] of [
        [7, 0.012],
        [7, 0.012],
        [3.5, 0.006],
        [3.5, 0.006],
        [1.6, 0.003],
        [1.6, 0.003],
      ])
        for (let i = 0; i < N; i++) {
          if (!M[i]) {
            a_[i] = 0;
            d_[i] = 0;
            continue;
          }
          let c = b2(i, a_[i], d_[i]);
          for (const [da, dd] of [
            [sa, 0],
            [-sa, 0],
            [0, sd],
            [0, -sd],
          ]) {
            const d = Math.max(0, d_[i] + dd);
            if (d > 0 && (ser[i] < 0.02 || !yon[i])) continue;
            const y = b2(i, a_[i] + da, d);
            if (y < c - 1e-9) {
              c = y;
              a_[i] += da;
              d_[i] = d;
            }
          }
          if (Math.abs(a_[i]) < 0.8 && !kus[i]) a_[i] = 0;
        }
      // yumuşatma: komşu ya aynı düzeltmede ya da (yazılan dirsek ışınlandıysa) aynı yerde
      const kom = (v, a, tau, yon) => {
          if (Math.abs(tau) <= 20) return a;
          const b = v + wr(a + yon * tau - v);
          return Math.abs(b - v) < Math.abs(a - v) ? b : a;
        },
        P3 = KR.map((_, i) => it(i, d_[i]) || [0, 0, 0]),
        Af = Array.from(a_, (v, i) => {
          const p = i && !kes[i] ? kom(v, a_[i - 1], tau[i], -1) : v,
            n = i < N - 1 && !kes[i + 1] ? kom(v, a_[i + 1], tau[i + 1], 1) : v;
          return (p + 2 * v + n) / 4;
        });
      al[S].set(Af);
      pv[S] = P3.map((v, i) => {
        const p = i && !kes[i] ? P3[i - 1] : v,
          n = i < N - 1 && !kes[i + 1] ? P3[i + 1] : v;
        return v.map((q, j) => ((p[j] + 2 * q + n[j]) / 4) * (ser[i] < 0.02 ? 0 : 1));
      });
      // son dokunuş: yumuşatmanın bozduğu tek kareler geri kazanılır (yalnız dirsek, küçük adımlar)
      const C2 = (i, a) => {
        const v = pv[S][i],
          d = boy(v);
        let c = birim(KR[i], S, a, d, d > 1e-6 ? v : null, OBL[i]);
        if (i > 0 && !kes[i]) c += 0.035 * fark(a - al[S][i - 1], tau[i]) ** 2;
        if (i < N - 1 && !kes[i + 1]) c += 0.035 * fark(al[S][i + 1] - a, tau[i + 1]) ** 2;
        return c;
      };
      for (const sa of [5, 5, 2.5, 2.5, 1.2])
        for (let i = 0; i < N; i++) {
          if (!M[i] || (!kus[i] && Math.abs(al[S][i]) < 1e-6)) continue;
          const a = al[S][i];
          let c = C2(i, a) - 0.4;
          for (const b of [a - sa, a + sa]) {
            const y = C2(i, b);
            if (y < c) {
              c = y;
              al[S][i] = b;
            }
          }
        }
      for (let r = 0; r < 6; r++) {
        let v = false;
        const ad = i => (i < 1 || i >= N || kes[i] ? 0 : fark(al[S][i] - al[S][i - 1], tau[i]));
        for (let i = 1; i < N; i++) {
          const s = ad(i);
          if (s < 9 || s < 2.2 * Math.max(ad(i - 1), ad(i + 1)) + 2 || dot(KR[i].kol[S].d10, KR[i - 1].kol[S].d10) < 0.97) continue;
          v = true;
          const Y = {};
          for (let j = Math.max(0, i - 2); j <= Math.min(N - 1, i + 1); j++) {
            const a = al[S][j],
              p = j && !kes[j] ? kom(a, al[S][j - 1], tau[j], -1) : a,
              n = j < N - 1 && !kes[j + 1] ? kom(a, al[S][j + 1], tau[j + 1], 1) : a;
            Y[j] = (p + 2 * a + n) / 4;
          }
          for (const j in Y) al[S][j] = Y[j];
        }
        if (!v) break;
      } // düzeltmenin kendisi duran kolda basamak yapmasın
      // hâlâ sınırda kalan tek kareler: orada komşuya uyum gevşer, dirsek birkaç derece daha açılır, iki yanındaki kare de ona yaklaşır
      const zor = i => {
          const v = pv[S][i],
            X = aday(KR[i], S, al[S][i] / D, boy(v) > 1e-6 ? v : null);
          return Math.max(girme(KR[i], S, X, OBL[i], true).enk / 2.4, omuz(KR[i], S, X) / 9) > 1;
        },
        B1 = (i, a) => {
          const v = pv[S][i],
            d = boy(v);
          return birim(KR[i], S, a, d, d > 1e-6 ? v : null, OBL[i]);
        };
      for (let r = 0; r < 3; r++)
        for (let i = 0; i < N; i++) {
          if (!M[i] || !zor(i)) continue;
          for (const sa of [8, 4, 2, 1]) {
            const a = al[S][i],
              bag = b =>
                (i > 0 && !kes[i] ? 0.035 * fark(b - al[S][i - 1], tau[i]) ** 2 : 0) +
                (i < N - 1 && !kes[i + 1] ? 0.035 * fark(al[S][i + 1] - b, tau[i + 1]) ** 2 : 0);
            let c = 4 * B1(i, a) + bag(a) - 0.2;
            for (const b of [a - sa, a + sa]) {
              const y = 4 * B1(i, b) + bag(b);
              if (y < c) {
                c = y;
                al[S][i] = b;
              }
            }
          }
          for (const j of [i - 1, i + 1]) {
            if (j < 0 || j >= N || kes[Math.max(i, j)] || !M[j] || Math.abs(tau[Math.max(i, j)]) > 20) continue;
            const f = al[S][i] - al[S][j];
            if (Math.abs(f) < 7) continue;
            const b = al[S][j] + 0.35 * f;
            if (B1(j, b) < B1(j, al[S][j]) + 2.5) al[S][j] = b;
          }
        }
    };
    const elAra = KR.map(K => boy(art(K.kol.L.W0, K.kol.R.W0, -1)));
    // birleşik eller (çanak, dua, alkış): ikisi birlikte itilir
    const birlik = () => {
      for (let i = 0; i < N; i++) {
        const w = 1 - sm((elAra[i] - 0.1) / 0.09);
        if (w <= 0) continue;
        const a = pv.L[i],
          b = pv.R[i],
          u = boy(a) > boy(b) ? a : b;
        if (boy(u) < 1e-6) continue;
        const o = u.slice();
        for (let j = 0; j < 3; j++) {
          a[j] += (o[j] - a[j]) * w * serbest(KL[i].L);
          b[j] += (o[j] - b[j]) * w * serbest(KL[i].R);
        }
      }
    };
    const asama = () => {
      gec('L', 0);
      gec('R', 0);
      birlik();
      gec('L', 1);
      gec('R', 1);
      birlik();
    };
    const bastan = () => {
      for (const S of ['L', 'R']) {
        al[S].fill(0);
        pv[S].forEach(p => p.fill(0));
      }
      asama();
    };
    asama();
    const artan = (S, i) => {
      const K = KR[i],
        X = secili(K, S, i),
        g = girme(K, S, X, null, true),
        o = omuz(K, S, X);
      return Math.max(g.enk / 2.2, o / 9);
    };
    // ---- kol yayı: iki vuruş arasında bedenin içinden geçen kol omuzdan savrulur, dışından dolaşır (bir demet karede tek tepe)
    const yaySur = () => {
      let var_ = false;
      for (const S of ['L', 'R']) {
        const kt = KR.map((_, i) => artan(S, i) > 1),
          yer = i => KR[i].kol[S].W0,
          dur = KR.map(
            (_, i) =>
              1 -
              sm(
                (Math.max(
                  i && !kes[i] ? boy(art(yer(i), yer(i - 1), -1)) : 0,
                  i < N - 1 && !kes[i + 1] ? boy(art(yer(i), yer(i + 1), -1)) : 0,
                ) *
                  100 -
                  3) /
                  6,
              ),
          );
        for (let i = 0; i < N; i++) {
          if (!kt[i]) continue;
          let j = i;
          while (j + 1 < N && !kes[j + 1] && (kt[j + 1] || (kt[j + 2] && !kes[j + 2]))) j++;
          const ia = i,
            ib = j;
          i = j;
          if (ib - ia > 9 || KL.slice(ia, ib + 1).some(k => k[S] > 0.5)) continue;
          const agr = r => {
            const w = new Map();
            for (let q = ia; q >= 0 && q >= ia - r; q--) {
              w.set(q, q === ia ? 1 : 0.5 + 0.5 * Math.cos((Math.PI * (ia - q)) / (r + 1)));
              if (kes[q]) break;
            }
            for (let q = ia + 1; q < N && q <= ib + r; q++) {
              if (kes[q]) break;
              w.set(q, q <= ib ? 1 : 0.5 + 0.5 * Math.cos((Math.PI * (q - ib)) / (r + 1)));
            }
            for (const [q, v] of w) w.set(q, v * serbest(KL[q][S]));
            return w;
          };
          const R0 = 5,
            tum = [...agr(R0).keys()].sort((a, b) => a - b),
            eski = ya[S],
            bas = tum.reduce((c, q) => c + birim(KR[q], S, al[S][q], boy(pv[S][q]), boy(pv[S][q]) > 1e-6 ? pv[S][q] : null, null), 0);
          const dene = (ek, se, r) => {
            const w = agr(r);
            let c = 0,
              W0 = null,
              Y0 = null,
              D0 = null,
              D1 = null;
            for (const q of tum) {
              const v = w.get(q) || 0,
                e = eski?.[q] || [0, 0, 0],
                y = art(e, ek, se * v),
                K = v > 0 ? kur(q, be[q], bs ? bs[q] : null, { L: S === 'L' ? y : ya.L?.[q], R: S === 'R' ? y : ya.R?.[q] }, null) : KR[q];
              let m = 1e9;
              for (let a = -90; a <= 90; a += 22.5) {
                const u = birim(K, S, a, 0, null, null);
                if (u < m) m = u;
              }
              c += m + A.gYay * se * v;
              const Y = K.kol[S].W0,
                Z = KR[q].kol[S].W0;
              const o0 = K.kol[S].S0,
                dn = nor(art(Y, o0, -1)),
                ds = nor(art(Z, KR[q].kol[S].S0, -1));
              if (W0) {
                const s = boy(art(Y, W0, -1)),
                  s0 = boy(art(Z, Y0, -1)),
                  g = Math.acos(kis(dot(dn, D0), -1, 1)) * D,
                  g0 = Math.acos(kis(dot(ds, D1), -1, 1)) * D;
                c += 150 * Math.max(0, s - Math.max(s0, 0.2)) + 1.2 * Math.max(0, g - Math.max(g0, 38));
              }
              if (v && dur[q]) c += (kt[q] ? 1.6 : 2.5) * dur[q] * boy(art(Y, Z, -1)) * 100;
              W0 = Y;
              Y0 = Z;
              D0 = dn;
              D1 = ds;
              if (c > 1.5 * bas) return 1e9;
            }
            return c;
          };
          let en = { c: bas * 0.88 };
          const k3 = Math.sqrt(1 / 3),
            EK = [
              [1, 0, 0],
              [-1, 0, 0],
              [0, 1, 0],
              [0, -1, 0],
              [0, 0, 1],
              [0, 0, -1],
            ];
          for (const x of [k3, -k3]) for (const y of [k3, -k3]) for (const z of [k3, -k3]) EK.push([x, y, z]);
          for (const ek of EK)
            for (const se of A.yaySe) {
              const c = dene(ek, se, 3);
              if (c < en.c) en = { c, ek, se, r: 3 };
            }
          if (!en.ek) continue;
          for (const adim of [0.45, 0.25]) {
            for (const r of [2, 4, 5]) {
              const c = dene(en.ek, en.se, r);
              if (c < en.c) en = { ...en, c, r };
            }
            for (const s of [1 - adim * 0.6, 1 + adim * 0.6]) {
              const c = dene(en.ek, en.se * s, en.r);
              if (c < en.c) en = { ...en, c, se: en.se * s };
            }
            const u = nor(cr(en.ek, Math.abs(en.ek[1]) < 0.8 ? [0, 1, 0] : [1, 0, 0])),
              v = cr(en.ek, u),
              e0 = en.ek;
            for (const [p, q] of [
              [adim, 0],
              [-adim, 0],
              [0, adim],
              [0, -adim],
            ]) {
              const ek = nor(art(art(e0, u, p), v, q)),
                c = dene(ek, en.se, en.r);
              if (c < en.c) en = { ...en, c, ek };
            }
          }
          const w = agr(en.r);
          ya[S] ||= Array.from({ length: N }, () => [0, 0, 0]);
          for (const [q, v] of w) ya[S][q] = art(ya[S][q], en.ek, en.se * v);
          var_ = true;
        }
      }
      if (var_) {
        koKur();
        bastan();
      }
      return var_;
    };
    // ---- baş payı: kol başın yanından geçiyorsa baş koldan kaçar (boyun en çok 15 derece, yüz bunun 0,6'sı kadar döner)
    {
      const g = KR.map((K, i) => {
        const m = [0, 0, 0],
          ek = nor(art(K.P.head, K.P.neck, -1));
        let top = 0,
          en = 0;
        for (const S of ['L', 'R']) {
          const X = secili(K, S, i),
            L = girme(K, S, X, null, true).L.filter(c => c.b === 'head' && c.a !== 'Hand');
          for (const c of L) {
            const h = K.C[5],
              uc = c.a === 'UpperArm' ? [K.kol[S].S, X.E] : [X.E, X.W],
              mx = art(uc[1], uc[0], -1),
              u = kis(dot(art(h.o, uc[0], -1), mx) / dot(mx, mx), 0, 1),
              r = art(art(uc[0], mx, u), h.o, -1),
              y = nor(art(r, ek, -dot(r, ek)));
            for (let j = 0; j < 3; j++) m[j] -= y[j] * c.fazla;
            top += c.fazla;
            en = Math.max(en, c.fazla);
          }
        }
        const l = boy(m);
        if (en < 0.8 || l < 0.35 * top) return [0, 0, 0];
        const ac = Math.min(15, (Math.atan(en / 100 / (boy(rest.head) + 0.09)) * D * 1.15 * l) / top),
          ax = nor(cr(ek, m));
        return ax.map(x => x * ac);
      });
      if (g.some(v => boy(v) > 0.5)) {
        let G = g.map((_, i) => {
          let e = g[i];
          for (let j = Math.max(0, i - 2); j <= Math.min(N - 1, i + 2); j++) if (boy(g[j]) > boy(e)) e = g[j];
          return e.slice();
        });
        for (let r = 0; r < 6; r++)
          G = G.map((v, i) =>
            v.map((x, j) => ((i && !kes[i] ? G[i - 1][j] : x) + 2 * x + (i < N - 1 && !kes[i + 1] ? G[i + 1][j] : x)) / 4),
          );
        bs = G.map(v => (boy(v) < 0.05 ? [0, 0, 0] : v));
        for (let i = 0; i < N; i++) if (boy(bs[i])) KR[i] = kur(i);
        bastan();
      }
    }
    yaySur();
    // ---- gövde payı: kolların tek başına çözemediği karelerde göğüs döner (Viterbi), kollar yeniden çözülür
    const kalan = KR.map((K, i) => Math.max(artan('L', i), artan('R', i)) > 1);
    if (kalan.some(Boolean)) {
      const BL = [];
      for (let b = -A.betaEn; b <= A.betaEn; b += A.beta) BL.push(b);
      const NB = BL.length,
        b0 = BL.indexOf(0),
        yak = kalan.map((_, i) => {
          for (let j = Math.max(0, i - 8); j <= Math.min(N - 1, i + 8); j++) if (kalan[j]) return true;
          return false;
        });
      const M = KR.map((K, i) => {
        if (!yak[i]) return null;
        const u = new Float64Array(NB);
        for (let b = 0; b < NB; b++) {
          const Kb = b === b0 ? K : kur(i, BL[b]);
          let c = A.bBeta * Math.abs(BL[b]) + 3 * Math.max(0, Math.abs(Kb.gd) - Math.max(A.donEn, Math.abs(K.gd)));
          for (const S of ['L', 'R']) {
            let e = 1e9;
            const v = boy(pv[S][i]) > 1e-6 ? pv[S][i] : null,
              d = v ? boy(v) : 0;
            for (let a = -135; a <= 135; a += 15) {
              const w = birim(Kb, S, a, d, v, null);
              if (w < e) e = w;
            }
            c += e;
          }
          u[b] = c;
        }
        return u;
      });
      let onc = new Float64Array(NB);
      const GR = [];
      for (let i = 0; i < N; i++) {
        const c = new Float64Array(NB).fill(1e9),
          g = new Int16Array(NB);
        for (let b = 0; b < NB; b++) {
          if (!M[i] && b !== b0) continue;
          let w = 1e18,
            k = b;
          for (let q = 0; q < NB; q++) {
            const v = onc[q] + (kes[i] ? 0 : A.gBeta * Math.abs(BL[b] - BL[q]));
            if (v < w) {
              w = v;
              k = q;
            }
          }
          c[b] = w + (M[i] ? M[i][b] : 0);
          g[b] = k;
        }
        GR.push(g);
        onc = c;
      }
      let x = 0;
      for (let q = 1; q < NB; q++) if (onc[q] < onc[x]) x = q;
      let B = new Array(N);
      for (let i = N - 1; i >= 0; i--) {
        B[i] = BL[x];
        x = GR[i][x];
      }
      for (let r = 0; r < 4; r++)
        B = B.map((v, i) => ((i && !kes[i] ? B[i - 1] : v) + 2 * v + (i < N - 1 && !kes[i + 1] ? B[i + 1] : v)) / 4);
      B.forEach((v, i) => {
        be[i] = Math.abs(v) < 0.05 ? 0 : v;
        if (be[i]) KR[i] = kur(i);
      });
      if (B.some(v => Math.abs(v) > 0.05)) bastan();
    }
    if (yaySur()) kayit.ikinciYay = true;
    // ara anlar için: dirseğin iki karedeki gerçek yönü (yazılan dirsek arada ışınlanıyorsa düzeltme değil yön ara değer alır)
    const tut = {};
    for (const S of ['L', 'R']) {
      const tau = tauHes(S);
      tut[S] = tau.map(
        (v, i) =>
          i > 0 && !kes[i] && Math.abs(v) > 20 && Math.abs(wr(v + al[S][i] - al[S][i - 1])) < 0.6 * Math.abs(al[S][i] - al[S][i - 1]),
      );
    }
    const yonu = {};
    for (const S of ['L', 'R'])
      yonu[S] = KR.map((K, i) => {
        const a = K.kol[S],
          c = Math.cos(al[S][i] / D),
          s = Math.sin(al[S][i] / D),
          x = cr(a.d0, a.m0);
        return { d: a.d0, m: [0, 1, 2].map(j => a.m0[j] * c + x[j] * s) };
      });
    T = { al, pv, be, bs, ya, ko: KO, kes, tut, yonu, G: KR.map(K => [K.W.upperChest, K.kol.L.W0, K.kol.R.W0]) };
  }
  const l3 = (a, b, u) => [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u];
  function f(t, p = poz(t)) {
    if (!T) coz();
    const x = kis(t * fps - f0, 0, N - 1 - 1e-6),
      i = Math.floor(x);
    let u = x - i,
      K = null,
      yeni = null;
    if (T.kes[i + 1]) {
      const k = kare(p, 0),
        y = j => qaci(k.W.upperChest, T.G[j][0]) + boy(art(k.kol.L.W0, T.G[j][1], -1)) * 100 + boy(art(k.kol.R.W0, T.G[j][2], -1)) * 100;
      u = y(i) <= y(i + 1) ? 0 : 1;
    } // kesmenin hangi yakası
    const be = T.be[i] * (1 - u) + T.be[i + 1] * u,
      bs = T.bs ? l3(T.bs[i], T.bs[i + 1], u) : null,
      bv = bs && boy(bs) > 1e-3,
      ya = {};
    for (const S in YAN)
      if (T.ya[S]) {
        const v = l3(T.ya[S][i], T.ya[S][i + 1], u);
        if (boy(v) > 1e-3) ya[S] = v;
      }
    const ko = {};
    for (const S in YAN) {
      const a = T.ko[S][i],
        b = T.ko[S][i + 1];
      ko[S] = [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u];
    }
    K = kare(p, A.kopru, be, bv ? bs : null, ya, ko);
    if (be || bv) {
      const W = K.W,
        l = (a, n) => q2e(qm(qi(W[a]), W[n]));
      yeni = {
        ...p.bones,
        spine: l('hips', 'spine'),
        chest: l('spine', 'chest'),
        upperChest: l('chest', 'upperChest'),
        neck: l('upperChest', 'neck'),
        head: l('neck', 'head'),
      };
    }
    for (const S in YAN) {
      const k = K.kol[S];
      let a = T.al[S][i] * (1 - u) + T.al[S][i + 1] * u;
      const v = l3(T.pv[S][i], T.pv[S][i + 1], u),
        vs = boy(v) > 1e-6;
      if (T.tut[S][i + 1] && u > 0 && u < 1) {
        const y0 = T.yonu[S][i],
          y1 = T.yonu[S][i + 1],
          P = tasi(y0.d, k.d0, y0.m),
          Q = tasi(y1.d, k.d0, y1.m);
        a = isAci(k.m0, P, k.d0) + u * isAci(P, Q, k.d0);
      }
      if (Math.abs(a) < 1e-3 && !vs && !k.kop && !be && !ya[S]) continue;
      const y = YAN[S][0],
        X = aday(K, S, a / D, vs ? v : null);
      yeni ||= { ...p.bones };
      yeni[y + 'Shoulder'] = q2e(k.qs);
      yeni[y + 'UpperArm'] = q2e(qm(qi(k.Ws), X.U));
      yeni[y + 'LowerArm'] = q2e(qm(qi(X.U), X.F));
      yeni[y + 'Hand'] = q2e(X.hq);
    }
    return yeni ? { ...p, bones: yeni } : p;
  }
  f.bilgi = () => {
    if (!T) coz();
    return { ...kayit, al: T.al, pv: T.pv, be: T.be, bs: T.bs, ya: T.ya, kes: T.kes, tut: T.tut };
  };
  f.kare = kare;
  f.sina = (t, p = poz(t)) => {
    const K = kare(p, 0);
    K.kil = { L: 0, R: 0 };
    const o = {};
    for (const S in YAN) {
      const X = aday(K, S, 0, null),
        O = S === 'L' ? 'R' : 'L',
        g = girme(K, S, X, engel(K, O, aday(K, O, 0, null)), true);
      o[S] = { gir: g.L.map(c => [c.a, c.b, c.cm, c.fazla]), omuz: omuz(K, S, X) };
    }
    return o;
  };
  return f;
}
