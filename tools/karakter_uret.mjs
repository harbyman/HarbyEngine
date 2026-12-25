#!/usr/bin/env node
// karakter_uret.mjs: örnek karakteri sıfırdan üretir; hazır model, çizim ya da indirilen dosya yok, her ölçü aşağıda.   node tools/karakter_uret.mjs models/<AD>.vrm
//   Beden: uzaklık alanları (elips, kapsül, yumuşak birleşim) -> yüzey ağı (surface nets).  Yüz: başın yüzeyine izdüşen küçük yamalar, VRoid'in biçim adlarıyla (Fcl_*).  Çıktı: VRM 1.0
//   Dünya: metre, y yukarı, karakter +z'ye bakar, kollar yana açık; solu +x
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
const { min, max, abs, sin, cos, sqrt, PI, floor, ceil, atan2, hypot: hyp } = Math,
  kis = (x, a = 0, b = 1) => max(a, min(b, x)),
  ss = (a, b, x) => {
    x = kis((x - a) / (b - a));
    return x * x * (3 - 2 * x);
  },
  lerp = (a, b, u) => a + (b - a) * u;

// bacak boyu: parçalar uzun bacakla kurulur, en sonda diz çevresi bu oranla kısalır; üstteki her şey birlikte iner
const BACAK_ORANI = 0.8,
  indir = y => (y < 0.12 ? y : y < 0.72 ? 0.12 + (y - 0.12) * BACAK_ORANI : y - 0.6 * (1 - BACAK_ORANI));

// ---------------------------------------------------------------- renkler (sRGB)
const RENK = {
  ten: '#F0C3A2',
  kazak: '#DFA03A',
  atki: '#C8483C',
  atkiAcik: '#F3E3CB',
  pantolon: '#33506A',
  ayakkabi: '#EFE7DA',
  taban: '#D2604A',
  bagcik: '#C8483C',
  sac: '#4A3038',
  kas: '#38252B',
  kirpik: '#2A1D22',
  iris: '#7A4A24',
  irisKoyu: '#3B2012',
  agiz: '#7A2B33',
  dil: '#E2808A',
  dis: '#FFF7EE',
};
const dogrusal = h =>
    [1, 3, 5].map(i => {
      const c = parseInt(h.slice(i, i + 2), 16) / 255;
      return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    }),
  bayt = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));

// ---------------------------------------------------------------- uzaklık alanları
const elips = (cx, cy, cz, rx, ry, rz) => (x, y, z) => {
  x -= cx;
  y -= cy;
  z -= cz;
  const k0 = hyp(x / rx, y / ry, z / rz),
    k1 = hyp(x / (rx * rx), y / (ry * ry), z / (rz * rz));
  return k1 < 1e-9 ? -min(rx, ry, rz) : (k0 * (k0 - 1)) / k1;
};
const kapsul = ([ax, ay, az], [bx, by, bz], ra, rb = ra) => {
  const ux = bx - ax,
    uy = by - ay,
    uz = bz - az,
    l = ux * ux + uy * uy + uz * uz;
  return (x, y, z) => {
    const px = x - ax,
      py = y - ay,
      pz = z - az,
      t = kis((px * ux + py * uy + pz * uz) / l);
    return hyp(px - ux * t, py - uy * t, pz - uz * t) - (ra + (rb - ra) * t);
  };
};
const smin = (a, b, k) => {
    const h = max(k - abs(a - b), 0) / k;
    return min(a, b) - h * h * k * 0.25;
  },
  smax = (a, b, k) => -smin(-a, -b, k);
const birles =
  (k, ...F) =>
  (x, y, z) => {
    let d = F[0](x, y, z);
    for (let i = 1; i < F.length; i++) d = smin(d, F[i](x, y, z), k);
    return d;
  };
const egri = (P, r, k = 0.012) => birles(k, ...P.slice(1).map((p, i) => kapsul(P[i], p, r[i], r[i + 1]))); // noktalardan geçen, incelen tüp
const hs = n => {
  const s = sin(n * 127.1 + 311.7) * 43758.5453;
  return s - floor(s);
};
const gur = (x, y, z) => {
  const X = floor(x),
    Y = floor(y),
    Z = floor(z),
    f = t => t * t * (3 - 2 * t),
    u = f(x - X),
    v = f(y - Y),
    w = f(z - Z),
    h = (a, b, c) => hs((X + a) * 157 + (Y + b) * 113 + (Z + c) * 271);
  return (
    lerp(
      lerp(lerp(h(0, 0, 0), h(1, 0, 0), u), lerp(h(0, 1, 0), h(1, 1, 0), u), v),
      lerp(lerp(h(0, 0, 1), h(1, 0, 1), u), lerp(h(0, 1, 1), h(1, 1, 1), u), v),
      w,
    ) *
      2 -
    1
  );
};
const kirisik = (x, y, z, g) => g * (0.65 * gur(x * 15, y * 27, z * 15) + 0.35 * gur(x * 33 + 7, y * 52, z * 33));

// ---------------------------------------------------------------- iskelet (VRoid'in kemik adlarıyla)
const K = [],
  no = {},
  kemik = (ad, ata, yer) => {
    no[ad] = K.length;
    K.push({ ad, ata, yer });
  },
  yerAl = ad => K[no[ad]].yer;
kemik('J_Bip_C_Hips', null, [0, 0.79, 0]);
kemik('J_Bip_C_Spine', 'J_Bip_C_Hips', [0, 0.87, 0.002]);
kemik('J_Bip_C_Chest', 'J_Bip_C_Spine', [0, 0.975, 0]);
kemik('J_Bip_C_UpperChest', 'J_Bip_C_Chest', [0, 1.075, -0.004]);
kemik('J_Bip_C_Neck', 'J_Bip_C_UpperChest', [0, 1.185, -0.01]);
kemik('J_Bip_C_Head', 'J_Bip_C_Neck', [0, 1.25, -0.002]);
const PARMAK = {
  Thumb: [
    [0.022, -0.004, 0.022],
    [0.048, -0.006, 0.043],
    [0.072, -0.007, 0.057],
    [0.094, -0.008, 0.069],
  ],
  Index: [
    [0.078, 0.001, 0.0255],
    [0.109, 0.0, 0.0275],
    [0.129, -0.001, 0.0285],
    [0.147, -0.002, 0.029],
  ],
  Middle: [
    [0.081, 0.002, 0.0055],
    [0.115, 0.001, 0.0055],
    [0.137, 0.0, 0.0055],
    [0.157, -0.001, 0.0055],
  ],
  Ring: [
    [0.078, 0.001, -0.014],
    [0.11, 0.0, -0.0155],
    [0.131, -0.001, -0.016],
    [0.15, -0.002, -0.0165],
  ],
  Little: [
    [0.072, -0.001, -0.032],
    [0.096, -0.002, -0.035],
    [0.112, -0.003, -0.0365],
    [0.128, -0.004, -0.0375],
  ],
};
const YANLAR = [
    ['L', 1, 'left'],
    ['R', -1, 'right'],
  ],
  KOL = [
    [0.028, 1.15, -0.005],
    [0.12, 1.14, -0.008],
    [0.322, 1.14, -0.012],
    [0.512, 1.14, -0.006],
  ],
  BACAK = [
    [0.074, 0.755, -0.002],
    [0.08, 0.425, 0.006],
    [0.083, 0.088, -0.014],
    [0.088, 0.028, 0.092],
  ];
for (const [y, s] of YANLAR) {
  const ay = ([a, b, c]) => [a * s, b, c];
  kemik(`J_Adj_${y}_FaceEye`, 'J_Bip_C_Head', ay([0.0165, 1.35, 0.018]));
  ['Shoulder', 'UpperArm', 'LowerArm', 'Hand'].forEach((k, i, A) =>
    kemik(`J_Bip_${y}_${k}`, i ? `J_Bip_${y}_${A[i - 1]}` : 'J_Bip_C_UpperChest', ay(KOL[i])),
  );
  for (const p in PARMAK)
    for (let i = 0; i < 3; i++)
      kemik(`J_Bip_${y}_${p}${i + 1}`, i ? `J_Bip_${y}_${p}${i}` : `J_Bip_${y}_Hand`, ay(PARMAK[p][i].map((v, k) => v + KOL[3][k])));
  ['UpperLeg', 'LowerLeg', 'Foot', 'ToeBase'].forEach((k, i, A) =>
    kemik(`J_Bip_${y}_${k}`, i ? `J_Bip_${y}_${A[i - 1]}` : 'J_Bip_C_Hips', ay(BACAK[i])),
  );
}
// atkının iki ucu, tepe tutamı, yan tutamlar: yaylı zincirler (sonuncusu uç).  Uçlardan biri öbürünün önünde durur (z ve hitRadius), yoksa sallanırken iç içe geçerler
const UC1 = [
    [0.052, 1.142, 0.105],
    [0.062, 1.085, 0.128],
    [0.069, 1.022, 0.135],
    [0.075, 0.958, 0.134],
    [0.079, 0.892, 0.132],
  ],
  UC2 = [
    [0.034, 1.138, 0.102],
    [0.02, 1.082, 0.119],
    [0.012, 1.026, 0.124],
    [0.006, 0.968, 0.122],
  ],
  TEPE = [
    [0.002, 1.512, -0.02],
    [0.01, 1.543, -0.022],
    [0.032, 1.566, -0.012],
  ],
  YAN = [
    [0.114, 1.372, 0.04],
    [0.117, 1.325, 0.048],
    [0.111, 1.276, 0.054],
  ];
const YAYLAR = [];
const zincirKur = (ad, ata, P, ayar) => {
  const J = P.map((p, i) => {
    const n = `J_Sec_${ad}_0${i + 1}${i === P.length - 1 ? '_end' : ''}`;
    kemik(n, i ? YAYLAR.son : ata, p);
    YAYLAR.son = n;
    return n;
  });
  YAYLAR.push({ ad, J, ayar });
  return J;
};
const J1 = zincirKur('Scarf1', 'J_Bip_C_UpperChest', UC1, {
    stiffness: 0.8,
    dragForce: 0.32,
    gravityPower: 0.35,
    hitRadius: 0.032,
    carpan: 1,
  }),
  J2 = zincirKur('Scarf2', 'J_Bip_C_UpperChest', UC2, { stiffness: 0.9, dragForce: 0.32, gravityPower: 0.25, hitRadius: 0.014, carpan: 1 }),
  JT = zincirKur('HairTop', 'J_Bip_C_Head', TEPE, { stiffness: 1.1, dragForce: 0.1, gravityPower: 0.03, hitRadius: 0.0, carpan: 0 });
const JY = YANLAR.map(([y, s]) =>
  zincirKur(
    'Hair' + y,
    'J_Bip_C_Head',
    YAN.map(([a, b, c]) => [a * s, b, c]),
    { stiffness: 1.6, dragForce: 0.25, gravityPower: 0.1, hitRadius: 0.008, carpan: 0 },
  ),
);

// ---------------------------------------------------------------- deri ağırlıkları
const zincir = (L, W) => {
  const S = [0];
  for (let i = 1; i < L.length; i++) S[i] = S[i - 1] + hyp(...L[i][1].map((v, k) => v - L[i - 1][1][k]));
  return (x, y, z) => {
    let d = 1e9,
      s = 0;
    for (let i = 0; i < L.length - 1; i++) {
      const a = L[i][1],
        b = L[i + 1][1],
        ux = b[0] - a[0],
        uy = b[1] - a[1],
        uz = b[2] - a[2],
        t = kis(((x - a[0]) * ux + (y - a[1]) * uy + (z - a[2]) * uz) / (ux * ux + uy * uy + uz * uz)),
        e = hyp(x - a[0] - ux * t, y - a[1] - uy * t, z - a[2] - uz * t);
      if (e < d) {
        d = e;
        s = S[i] + t * (S[i + 1] - S[i]);
      }
    }
    const o = [];
    let kalan = 1;
    for (let i = L.length - 2; i >= 1; i--) {
      const w = Array.isArray(W) ? W[i - 1] : W,
        g = ss(S[i] - w, S[i] + w, s);
      if (g > 0) o.push([L[i][0], kalan * g]);
      kalan *= 1 - g;
    }
    if (kalan > 0) o.push([L[0][0], kalan]);
    return { o, s, d };
  };
};
const karis = (a, b, u) => [...a.map(([k, w]) => [k, w * (1 - u)]), ...b.map(([k, w]) => [k, w * u])],
  kemikL = (ad, P, son) => [...ad.map((a, i) => [a, P[i]]), [null, son]];
const GOVDE = zincir(
    kemikL(
      ['J_Bip_C_Hips', 'J_Bip_C_Spine', 'J_Bip_C_Chest', 'J_Bip_C_UpperChest', 'J_Bip_C_Neck', 'J_Bip_C_Head'],
      [
        [0, 0.79, 0],
        [0, 0.87, 0],
        [0, 0.975, 0],
        [0, 1.075, 0],
        [0, 1.185, -0.01],
        [0, 1.25, 0],
      ],
      [0, 1.5, 0],
    ),
    [0.045, 0.05, 0.05, 0.03, 0.022],
  ),
  dikey = (x, y) => GOVDE(0, y, 0).o;
const kolZ = Object.fromEntries(
    YANLAR.map(([y, s]) => [
      s,
      zincir(
        kemikL(
          ['UpperArm', 'LowerArm', 'Hand'].map(k => `J_Bip_${y}_${k}`),
          KOL.slice(1).map(([a, b, c]) => [a * s, b, c]),
          [0.66 * s, 1.14, -0.006],
        ),
        [0.038, 0.02],
      ),
    ]),
  ),
  bacakZ = Object.fromEntries(
    YANLAR.map(([y, s]) => [
      s,
      zincir(
        kemikL(
          ['UpperLeg', 'LowerLeg', 'Foot'].map(k => `J_Bip_${y}_${k}`),
          BACAK.slice(0, 3).map(([a, b, c]) => [a * s, b, c]),
          [0.085 * s, 0.02, 0.0],
        ),
        [0.045, 0.03],
      ),
    ]),
  );
const kazakBag = (x, y, z) => {
  const s = x < 0 ? -1 : 1,
    a = abs(x),
    Y = s > 0 ? 'L' : 'R',
    govde = dikey(x, y),
    omuz = ss(0.03, 0.115, a) * ss(1.055, 1.12, y) * 0.75,
    kol = ss(0.088 - 0.25 * max(0, 1.1 - y), 0.168, a) * ss(0.94, 1.075, y + max(0, a - 0.13));
  return karis(karis(govde, [[`J_Bip_${Y}_Shoulder`, 1]], omuz), kolZ[s](x, y, z).o, kol);
};
const pantolonBag = (x, y, z) => {
  const u = ss(-0.022, 0.022, x),
    bac = ss(0.8, 0.69, y),
    L = karis(bacakZ[-1](min(x, -0.03), y, z).o, bacakZ[1](max(x, 0.03), y, z).o, u);
  return karis(dikey(x, y), L, bac);
};
const ayakBag = (x, y, z) => {
  const Y = x < 0 ? 'R' : 'L',
    u = ss(0.06, 0.108, z) * ss(0.1, 0.06, y);
  return [
    [`J_Bip_${Y}_Foot`, 1 - u],
    [`J_Bip_${Y}_ToeBase`, u],
  ];
};

// ---------------------------------------------------------------- parçalar
const BAS = (() => {
  const kafa = birles(0.055, elips(0, 1.39, -0.006, 0.114, 0.113, 0.116), elips(0, 1.327, 0.018, 0.093, 0.08, 0.09)),
    yanak = birles(0.045, kafa, kapsul([-0.05, 1.318, 0.066], [0.05, 1.318, 0.066], 0.036)),
    burun = elips(0, 1.336, 0.1175, 0.0108, 0.0092, 0.0128);
  return (x, y, z) => smin(yanak(x, y, z), burun(x, y, z), 0.014);
})();
const KULAK = (x, y, z) => {
  const a = abs(x);
  return smax(elips(0.112, 1.35, -0.006, 0.012, 0.027, 0.019)(a, y, z), -elips(0.125, 1.352, 0.0, 0.009, 0.017, 0.011)(a, y, z), 0.006);
};
const basVeKulak = (x, y, z) => smin(BAS(x, y, z), KULAK(x, y, z), 0.012),
  boyun = kapsul([0, 1.1, -0.014], [0, 1.272, -0.004], 0.043, 0.04);
const el = s => {
  const [ex, ey, ez] = KOL[3],
    N = p => p.map((v, k) => v + KOL[3][k]),
    avuc = birles(
      0.022,
      kapsul([ex + 0.03, ey, ez + 0.013], [ex + 0.072, ey, ez + 0.017], 0.015, 0.0135),
      kapsul([ex + 0.028, ey, ez - 0.004], [ex + 0.075, ey + 0.001, ez - 0.003], 0.0155, 0.0135),
      kapsul([ex + 0.03, ey, ez - 0.019], [ex + 0.066, ey, ez - 0.026], 0.014, 0.012),
    ),
    bilek = kapsul([ex - 0.06, ey, ez], [ex + 0.022, ey, ez], 0.0225, 0.019),
    R = {
      Thumb: [0.0125, 0.0108, 0.0098, 0.0086],
      Index: [0.0098, 0.0092, 0.0086, 0.0078],
      Middle: [0.01, 0.0094, 0.0088, 0.008],
      Ring: [0.0097, 0.0091, 0.0085, 0.0077],
      Little: [0.0088, 0.0082, 0.0076, 0.007],
    };
  const P = Object.keys(PARMAK).map(p => egri(PARMAK[p].map(N), R[p], 0.004));
  return (x, y, z) => {
    x *= s;
    let d = smin(avuc(x, y, z), bilek(x, y, z), 0.02);
    let f = 1e9;
    for (const p of P) f = min(f, p(x, y, z));
    return smin(d, f, 0.009);
  };
};
const elBag = s => {
  const Y = s > 0 ? 'L' : 'R',
    Z = Object.entries(PARMAK).map(([p, P]) =>
      zincir(
        [
          [`J_Bip_${Y}_Hand`, KOL[3].map((v, k) => (k ? v : v * s))],
          ...P.slice(0, 3).map((q, i) => [`J_Bip_${Y}_${p}${i + 1}`, q.map((v, k) => (v + KOL[3][k]) * (k ? 1 : s))]),
          [null, P[3].map((v, k) => (v + KOL[3][k]) * (k ? 1 : s))],
        ],
        [0.01, 0.0065, 0.0055],
      ),
    );
  return (x, y, z) => {
    const a = x * s;
    if (a < KOL[3][0] - 0.004) return kolZ[s](x, y, z).o;
    let e = null;
    for (const q of Z) {
      const r = q(x, y, z);
      if (!e || r.d < e.d) e = r;
    }
    return karis(kolZ[s](x, y, z).o, e.o, ss(KOL[3][0] - 0.004, KOL[3][0] + 0.02, a));
  };
};
const kazak = (() => {
  const g = birles(
      0.07,
      elips(0, 1.04, -0.006, 0.134, 0.13, 0.099),
      elips(0, 0.895, 0.0, 0.129, 0.13, 0.103),
      kapsul([-0.092, 1.128, -0.01], [0.092, 1.128, -0.01], 0.047),
    ),
    k1 = kapsul([0.11, 1.134, -0.009], [0.322, 1.138, -0.012], 0.055, 0.047),
    k2 = kapsul([0.322, 1.138, -0.012], [0.476, 1.138, -0.008], 0.047, 0.043),
    mk = kapsul([0.47, 1.139, -0.007], [0.5, 1.139, -0.006], 0.0315, 0.0305);
  return (x, y, z) => {
    const a = abs(x),
      kol = smin(k1(a, y, z), k2(a, y, z), 0.03),
      kb = ss(0.1, 0.16, a),
      th = atan2(y - 1.139, z + 0.007),
      tg = atan2(x, z);
    let d = smin(g(x, y, z), kol, 0.05);
    d +=
      kirisik(x, y, z, 0.0042) *
      (0.5 + 0.8 * max(ss(0.16, 0.2, a) * ss(0.27, 0.22, a), ss(0.38, 0.44, a), kb < 0.5 ? ss(0.96, 0.87, y) : 0));
    d += (1 - kb) * ss(0.838, 0.828, y) * (0.01 + 0.0016 * cos(tg * 44));
    d = smax(d, 0.788 - y, 0.012);
    d = smax(d, a - 0.482, 0.014);
    return smin(d, mk(a, y, z) + 0.0011 * cos(th * 24), 0.006);
  };
})();
const pantolon = (() => {
  const ust = elips(0, 0.78, -0.004, 0.117, 0.09, 0.092),
    b = [
      kapsul([0.064, 0.735, -0.006], [0.08, 0.43, 0.004], 0.077, 0.06),
      kapsul([0.08, 0.43, 0.004], [0.084, 0.118, -0.014], 0.06, 0.051),
    ];
  return (x, y, z) => {
    const a = abs(x),
      bac = smin(b[0](a, y, z), b[1](a, y, z), 0.01);
    let d = smin(ust(x, y, z), bac, 0.045);
    if (a < 0.03) d = smin(d, bac + 2 * 0.03 - 2 * a > 0 ? bac + (0.03 - a) * 0.0 : bac, 0.01);
    d += kirisik(x, y, z, 0.0036) * (0.45 + ss(0.24, 0.13, y) + 0.7 * ss(0.1, 0.03, abs(y - 0.44)));
    const paca = hyp(max(abs(y - 0.112) - 0.014, 0), max(abs(hyp(a - 0.084, z + 0.014) - 0.05) - 0.004, 0)) - 0.0045;
    return smin(smax(d, 0.1 - y, 0.008), paca, 0.004);
  };
})();
const tabanKes = (x, z) => {
  const px = x,
    pz = z + 0.03,
    l = 0.128,
    t = kis(pz / l);
  return hyp(px, pz - l * t) - lerp(0.037, 0.0455, ss(0, 1, t));
};
const ayak = s => {
  const B = 0.086,
    ust = birles(
      0.03,
      elips(0, 0.04, 0.092, 0.0425, 0.034, 0.05),
      elips(0, 0.05, 0.04, 0.0385, 0.046, 0.072),
      kapsul([0, 0.038, -0.028], [-0.001, 0.106, -0.014], 0.0355, 0.0395),
    );
  return {
    taban: (x, y, z) => {
      const a = tabanKes(x * s - B, z),
        b = abs(y - 0.0155) - 0.0095;
      return hyp(max(a, 0), max(b, 0)) + min(max(a, b), 0) - 0.006;
    },
    ust: (x, y, z) => smax(smax(ust(x * s - B, y, z), 0.02 - y, 0.006), y - 0.118, 0.01),
  };
};
const bagcik = s =>
  birles(
    0.002,
    ...[0, 1, 2].map(i => {
      const z = 0.058 - i * 0.017,
        y = 0.0885 + i * 0.0105,
        w = 0.0185;
      return egri(
        [
          [(0.086 - w) * s, y - 0.007, z],
          [0.086 * s, y + 0.001, z + 0.001],
          [(0.086 + w) * s, y - 0.007, z],
        ],
        [0.0028, 0.003, 0.0028],
        0.003,
      );
    }),
  );
// atkı: boyunda iki dolam, düğüm, iki sarkan uç.  serit: boyunca (s) ve enince (e) ölçülür; çizgileri bununla boyanır
const dolam = (ycy, rx, rz, kr, ky, egim, faz) => (x, y, z) => {
  const th = atan2(x, z + 0.006),
    q = hyp(x, z + 0.006),
    R = 1 / hyp(sin(th) / rx, cos(th) / rz),
    cy = ycy - egim * cos(th) + 0.004 * sin(2 * th + faz),
    dr = q - R,
    dy = y - cy,
    m = 1 + 0.1 * sin(5 * th + faz) + 0.05 * sin(11 * th),
    a = atan2(dy / ky, dr / kr);
  return (hyp(dr / (kr * m), dy / (ky * m)) - 1) * min(kr, ky) * 0.92 + 0.0013 * sin(a * 7 + 3 * th);
};
const yol = (P, y) => {
  for (let i = 0; i < P.length - 1; i++)
    if (y >= P[i + 1][1] || i === P.length - 2) {
      const t = (P[i][1] - y) / (P[i][1] - P[i + 1][1]),
        a = P[max(0, i - 1)],
        b = P[i],
        c = P[i + 1],
        d = P[min(P.length - 1, i + 2)],
        h = k => {
          const m0 = (c[k] - a[k]) / 2,
            m1 = (d[k] - b[k]) / 2,
            u = kis(t),
            u2 = u * u,
            u3 = u2 * u;
          return (2 * u3 - 3 * u2 + 1) * b[k] + (u3 - 2 * u2 + u) * m0 + (3 * u2 - 2 * u3) * c[k] + (u3 - u2) * m1;
        };
      return [h(0), h(2)];
    }
};
const ucParca = (P, en, kal, faz) => {
  const y0 = P[0][1],
    y1 = P.at(-1)[1];
  return (x, y, z) => {
    const [cx, cz] = yol(P, kis(y, y1, y0)),
      t = (y0 - y) / (y0 - y1),
      w = en * lerp(0.62, 1, ss(0, 0.45, t)),
      dx = x - cx,
      dz = z - cz - 0.004 * sin(dx * 90 + faz + t * 3),
      a = abs(dx) - w,
      b = abs(dz) - kal + 0.001 * cos(dx * 260),
      c = max(y - y0, y1 - y);
    return hyp(max(a, 0), max(b, 0), max(c, 0)) + min(max(a, b, c), 0) - 0.0045;
  };
};
const sacak = (P, en, n) =>
  birles(
    0.003,
    ...Array.from({ length: n }, (_, i) => {
      const u = ((i + 0.5) / n) * 2 - 1,
        p = P.at(-1),
        x = p[0] + u * en * 0.95,
        b = 0.004 * sin(i * 2.3);
      return egri(
        [
          [x, p[1] + 0.004, p[2]],
          [x + b * 0.5, p[1] - 0.014, p[2] + 0.001],
          [x + b, p[1] - 0.03 - 0.004 * hs(i), p[2]],
        ],
        [0.0036, 0.0033, 0.002],
        0.003,
      );
    }),
  );
const atkiB = birles(0.008, dolam(1.166, 0.093, 0.09, 0.023, 0.03, 0.02, 1.3), dolam(1.21, 0.076, 0.074, 0.0225, 0.032, 0.013, 0.2)),
  dugum = elips(0.043, 1.146, 0.098, 0.03, 0.026, 0.02),
  u1 = ucParca(UC1, 0.03, 0.0032, 0.5),
  u2 = ucParca(UC2, 0.029, 0.0032, 2.1);
// saç: kafayı saran kabuk, yüz açıklığı, kakül, ense ve yan tutamlar; oluklar tel hissi verir
const sac = (() => {
  const kabuk = birles(0.03, elips(0, 1.398, -0.014, 0.1265, 0.1215, 0.127), elips(0, 1.345, -0.052, 0.116, 0.11, 0.083)),
    yuzAc = birles(0.03, elips(0, 1.33, 0.125, 0.096, 0.105, 0.095), kapsul([-0.075, 1.29, 0.09], [0.075, 1.29, 0.09], 0.05)),
    alt = (x, y, z) => 1.262 + 0.006 * sin(atan2(x, -z) * 9) - y;
  const kakul = [
    [-0.08, -0.1, 0.046, 1.396],
    [-0.056, -0.078, 0.076, 1.411],
    [-0.03, -0.052, 0.099, 1.417],
    [-0.004, -0.022, 0.112, 1.42],
    [0.02, 0.014, 0.112, 1.424],
    [0.044, 0.052, 0.097, 1.418],
    [0.07, 0.086, 0.068, 1.404],
  ].map(([x0, x1, z1, y1], i) =>
    egri(
      [
        [x0 * 0.45 + 0.01, 1.5, 0.02],
        [x0 * 0.85 + 0.004, 1.478, z1 * 0.72],
        [lerp(x0, x1, 0.6), 1.44, z1 * 0.98 + 0.006],
        [x1, y1 - 0.004, z1 + 0.004],
      ],
      [0.02, 0.0225, 0.017, 0.004],
      0.02,
    ),
  );
  const ense = Array.from({ length: 9 }, (_, i) => {
    const a = PI + (i - 4) * 0.4,
      r = 0.112;
    return egri(
      [
        [sin(a) * r * 0.98, 1.352, cos(a) * r * 0.98 - 0.014],
        [sin(a) * r * 1.06, 1.3, cos(a) * r * 1.04 - 0.016],
        [sin(a) * r * 1.1, 1.256 - 0.008 * (i % 2), cos(a) * r * 1.1 - 0.018],
      ],
      [0.03, 0.026, 0.005],
      0.02,
    );
  });
  return (x, y, z) => {
    const a = atan2(x, z + 0.014),
      ol = 0.0021 * sin(a * 21 + 1.6 * sin(y * 15 + a * 2)) * ss(1.525, 1.485, y);
    let d = smax(smax(kabuk(x, y, z), -yuzAc(x, y, z), 0.014), alt(x, y, z), 0.02);
    let k = 1e9;
    for (const f of kakul) k = smin(k, f(x, y, z), 0.005);
    let e = 1e9;
    for (const f of ense) e = smin(e, f(x, y, z), 0.006);
    return smin(smin(d, k, 0.01), e, 0.012) + ol;
  };
})();
const yanTutam = s => {
  const f = egri([[0.108 * s, 1.42, 0.026], ...YAN.map(([a, b, c]) => [a * s, b, c])], [0.019, 0.02, 0.0165, 0.004], 0.016);
  return (x, y, z) => f(x, y, z) + 0.0012 * sin(atan2(x - 0.114 * s, z - 0.045) * 9 + y * 40);
};
const tepeTutam = birles(
  0.006,
  egri([[-0.004, 1.5, -0.018], ...TEPE], [0.0105, 0.0088, 0.0062, 0.0018], 0.008),
  egri(
    [
      [-0.002, 1.5, -0.024],
      [-0.01, 1.526, -0.027],
      [-0.026, 1.54, -0.024],
    ],
    [0.009, 0.0062, 0.0016],
    0.008,
  ),
);

// ---------------------------------------------------------------- yüzey ağı (surface nets)
function yonBul(f, x, y, z, e) {
  const a = f(x + e, y, z) - f(x - e, y, z),
    b = f(x, y + e, z) - f(x, y - e, z),
    c = f(x, y, z + e) - f(x, y, z - e),
    l = hyp(a, b, c) || 1;
  return [a / l, b / l, c / l];
}
function ag(f, [x0, y0, z0, x1, y1, z1], h) {
  const nx = ceil((x1 - x0) / h) + 1,
    ny = ceil((y1 - y0) / h) + 1,
    nz = ceil((z1 - z0) / h) + 1,
    D = new Float32Array(nx * ny * nz).fill(1),
    n = (i, j, k) => i + nx * (j + ny * k),
    B = 4,
    esik = B * h * 0.8661 * 1.5 + 0.006;
  for (let k = 0; k < nz; k += B)
    for (let j = 0; j < ny; j += B)
      for (let i = 0; i < nx; i += B) {
        const c = f(x0 + (i + B / 2 - 0.5) * h, y0 + (j + B / 2 - 0.5) * h, z0 + (k + B / 2 - 0.5) * h),
          uzak = abs(c) > esik;
        for (let c3 = k; c3 < min(nz, k + B); c3++)
          for (let c2 = j; c2 < min(ny, j + B); c2++)
            for (let c1 = i; c1 < min(nx, i + B); c1++)
              D[n(c1, c2, c3)] = uzak ? (c < 0 ? -1 : 1) : f(x0 + c1 * h, y0 + c2 * h, z0 + c3 * h);
      }
  const no_ = new Int32Array(nx * ny * nz).fill(-1),
    P = [],
    KENAR = [
      [0, 1],
      [2, 3],
      [4, 5],
      [6, 7],
      [0, 2],
      [1, 3],
      [4, 6],
      [5, 7],
      [0, 4],
      [1, 5],
      [2, 6],
      [3, 7],
    ],
    v = new Float64Array(8);
  for (let k = 0; k < nz - 1; k++)
    for (let j = 0; j < ny - 1; j++)
      for (let i = 0; i < nx - 1; i++) {
        let m = 0;
        for (let q = 0; q < 8; q++) {
          v[q] = D[n(i + (q & 1), j + ((q >> 1) & 1), k + (q >> 2))];
          if (v[q] < 0) m++;
        }
        if (!m || m === 8) continue;
        let a = 0,
          b = 0,
          c = 0,
          s = 0;
        for (const [p, q] of KENAR)
          if (v[p] < 0 !== v[q] < 0) {
            const t = kis(v[p] / (v[p] - v[q])),
              px = p & 1,
              py = (p >> 1) & 1,
              pz = p >> 2;
            a += px + ((q & 1) - px) * t;
            b += py + (((q >> 1) & 1) - py) * t;
            c += pz + ((q >> 2) - pz) * t;
            s++;
          }
        let X = x0 + (i + a / s) * h,
          Y = y0 + (j + b / s) * h,
          Z = z0 + (k + c / s) * h;
        for (let r = 0; r < 3; r++) {
          const d = f(X, Y, Z),
            g = yonBul(f, X, Y, Z, h * 0.25),
            u = kis(d, -h * 0.5, h * 0.5) * 0.9;
          X -= g[0] * u;
          Y -= g[1] * u;
          Z -= g[2] * u;
        }
        no_[n(i, j, k)] = P.length;
        P.push([X, Y, Z]);
      }
  const T = [],
    dort = (a, b, c, d, duz) => {
      if (a < 0 || b < 0 || c < 0 || d < 0) return;
      if (!duz) [b, d] = [d, b];
      const m = (p, q) => hyp(P[p][0] - P[q][0], P[p][1] - P[q][1], P[p][2] - P[q][2]);
      if (m(a, c) <= m(b, d)) T.push(a, b, c, a, c, d);
      else T.push(a, b, d, b, c, d);
    };
  for (let k = 1; k < nz - 1; k++)
    for (let j = 1; j < ny - 1; j++)
      for (let i = 1; i < nx - 1; i++) {
        const d = D[n(i, j, k)] < 0;
        if (d !== D[n(i + 1, j, k)] < 0) dort(no_[n(i, j - 1, k - 1)], no_[n(i, j, k - 1)], no_[n(i, j, k)], no_[n(i, j - 1, k)], d);
        if (d !== D[n(i, j + 1, k)] < 0) dort(no_[n(i - 1, j, k - 1)], no_[n(i - 1, j, k)], no_[n(i, j, k)], no_[n(i, j, k - 1)], d);
        if (d !== D[n(i, j, k + 1)] < 0) dort(no_[n(i - 1, j - 1, k)], no_[n(i, j - 1, k)], no_[n(i, j, k)], no_[n(i - 1, j, k)], d);
      }
  return { P, N: P.map(p => yonBul(f, ...p, h * 0.35)), T };
}
// uv'si başa dönen yüzeyde dikişi ikiler; tur: bir dolanımın uv'si
function dikis(M, tur) {
  for (let t = 0; t < M.T.length; t += 3) {
    const u = [0, 1, 2].map(i => M.UV[M.T[t + i]][0]),
      b = max(...u);
    for (let i = 0; i < 3; i++)
      if (b - u[i] > tur / 2) {
        const v = M.T[t + i];
        M.ikiz ??= new Map();
        let y = M.ikiz.get(v);
        if (y === undefined) {
          y = M.P.length;
          M.P.push(M.P[v]);
          M.N.push(M.N[v]);
          M.W.push(M.W[v]);
          M.UV.push([M.UV[v][0] + tur, M.UV[v][1]]);
          M.ikiz.set(v, y);
        }
        M.T[t + i] = y;
      }
  }
  return M;
}
const parca = (f, kutu, h, bag, uv, tur = 0) => {
    const M = ag(f, kutu, h);
    M.W = M.P.map(p => bag(...p));
    M.UV = M.P.map((p, i) => uv(...p, M.N[i]));
    return tur ? dikis(M, tur) : M;
  },
  topla = L => {
    const O = { P: [], N: [], W: [], UV: [], T: [] };
    for (const M of L) {
      const b = O.P.length;
      for (const k of ['P', 'N', 'W', 'UV']) for (const x of M[k]) O[k].push(x);
      for (const t of M.T) O.T.push(t + b);
    }
    return O;
  };

// ---------------------------------------------------------------- yüz: başın önüne izdüşen yamalar.  Bir nokta: [x, y, yüzeyden uzaklık]
const izdus = ([x, y, d]) => {
  let z = 0.24;
  for (let i = 0; i < 60; i++) {
    const e = BAS(x, y, z);
    if (e < 1e-6) break;
    z -= e * 0.95;
  }
  const n = yonBul(BAS, x, y, z, 0.002);
  return { p: [x + n[0] * d, y + n[1] * d, z + n[2] * d], n };
};
const HEDEF = [
  'ALL_Neutral',
  'ALL_Angry',
  'ALL_Fun',
  'ALL_Joy',
  'ALL_Sorrow',
  'ALL_Surprised',
  'BRW_Angry',
  'BRW_Fun',
  'BRW_Joy',
  'BRW_Sorrow',
  'BRW_Surprised',
  'EYE_Natural',
  'EYE_Angry',
  'EYE_Close',
  'EYE_Close_R',
  'EYE_Close_L',
  'EYE_Fun',
  'EYE_Joy',
  'EYE_Joy_R',
  'EYE_Joy_L',
  'EYE_Sorrow',
  'EYE_Surprised',
  'EYE_Spread',
  'EYE_Iris_Hide',
  'EYE_Highlight_Hide',
  'MTH_Close',
  'MTH_Up',
  'MTH_Down',
  'MTH_Angry',
  'MTH_Small',
  'MTH_Large',
  'MTH_Neutral',
  'MTH_Fun',
  'MTH_Joy',
  'MTH_Sorrow',
  'MTH_Surprised',
  'MTH_A',
  'MTH_I',
  'MTH_U',
  'MTH_E',
  'MTH_O',
];
const G = { x: 0.0455, y: 1.361, w: 0.0225, h: 0.027 },
  kok = u => sqrt(max(0, 1 - u * u)); // göz: yeri, yarı eni, yarı boyu
// gözün üst ve alt kapağı, u: -1 iç köşe, 1 dış köşe -> y
const KAPAK = {
  '': u => [G.h * kok(u), -G.h * kok(u)],
  EYE_Close: u => {
    const y = -0.005 - 0.0062 * (1 - u * u);
    return [y, y];
  },
  EYE_Joy: u => {
    const y = -0.0045 + 0.0105 * (1 - u * u);
    return [y, y];
  },
  EYE_Fun: u => [G.h * 0.86 * kok(u), -G.h * 0.52 * kok(u)],
  EYE_Angry: u => [G.h * kok(u) * (0.8 - 0.26 * -min(0, u) - 0.05), -G.h * 0.82 * kok(u)],
  EYE_Sorrow: u => [G.h * kok(u) * (0.84 - 0.3 * max(0, u)), -G.h * 0.94 * kok(u)],
  EYE_Surprised: u => [G.h * 1.13 * kok(u), -G.h * 1.07 * kok(u)],
  EYE_Spread: u => [G.h * 1.1 * kok(u), -G.h * 1.05 * kok(u)],
};
const gozHali = (ad, s) => {
  const y = ad.replace(/^ALL_/, 'EYE_').replace(/^EYE_(Close|Joy)_([LR])$/, (_, k, t) => ((t === 'L') === s > 0 ? 'EYE_' + k : ''));
  return KAPAK[y] ?? KAPAK[''];
};
const KAS = {
    '': [0, 0, 1],
    BRW_Angry: [-0.0065, -0.3, 0.4],
    BRW_Fun: [0.0025, 0.04, 1.3],
    BRW_Joy: [0.0055, 0.06, 1.7],
    BRW_Sorrow: [0.002, 0.32, 0.5],
    BRW_Surprised: [0.0115, 0.05, 1.9],
  },
  kasHali = ad => KAS[ad.replace(/^ALL_/, 'BRW_')] ?? KAS[''];
// ağız: [yarı en, üst dudak, alt dudak, köşelerin kalkışı, yukarı kayma]
const AGIZ = {
    '': [0.017, 0.0007, 0.001, 0.0018, 0],
    MTH_Close: [0.016, 0.0006, 0.0008, 0.001, 0],
    MTH_Up: [0.015, 0.0007, 0.001, 0.0016, 0.0035],
    MTH_Down: [0.015, 0.0007, 0.001, 0.0016, -0.0035],
    MTH_Angry: [0.014, 0.0009, 0.0012, -0.004, 0],
    MTH_Small: [0.0085, 0.0008, 0.0011, 0.001, 0],
    MTH_Large: [0.0215, 0.0008, 0.0011, 0.0022, 0],
    MTH_Neutral: [0.0145, 0.0007, 0.001, 0, 0],
    MTH_Fun: [0.022, 0.0007, 0.0012, 0.007, 0.0008],
    MTH_Joy: [0.0235, 0.0012, 0.02, 0.0056, 0.001],
    MTH_Sorrow: [0.013, 0.0008, 0.0014, -0.0042, -0.0008],
    MTH_Surprised: [0.0105, 0.008, 0.0115, 0, 0],
    MTH_A: [0.0205, 0.008, 0.027, 0.001, 0],
    MTH_I: [0.0235, 0.0052, 0.01, 0.002, 0],
    MTH_U: [0.0085, 0.0072, 0.011, 0, 0],
    MTH_E: [0.0215, 0.007, 0.017, 0.0014, 0],
    MTH_O: [0.0125, 0.0115, 0.0205, 0, 0],
  },
  agizHali = ad => AGIZ[ad.replace(/^ALL_/, 'MTH_')] ?? AGIZ[''],
  AY = 1.3005;
const dudak = (H, u) => {
  const [w, a, b, g, d] = H,
    e = kok(u) ** 0.85;
  return { x: w * u, ust: AY + d + a * e + g * (u * u - 0.45), alt: AY + d - b * e + g * (u * u - 0.45) };
};
// izgara: (ad) => [[x, y, d], ...] köşeleri; biçim hedefleri aynı ızgaranın başka hâlleri
function yama(noktalar, n, m, uv, kemikAdi, { kapali = false } = {}) {
  const kur = ad => noktalar(ad).map(izdus),
    T0 = kur(''),
    T = [];
  for (let j = 0; j < m - 1; j++)
    for (let i = 0; i < (kapali ? n : n - 1); i++) {
      const a = j * n + i,
        b = j * n + ((i + 1) % n),
        c = a + n,
        d = b + n;
      T.push(a, b, d, a, d, c);
    }
  const yon = (() => {
    let s = 0;
    for (let t = 0; t < T.length; t += 3) {
      const [a, b, c] = [0, 1, 2].map(i => T0[T[t + i]].p);
      s += (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    }
    return s;
  })();
  if (yon < 0) for (let t = 0; t < T.length; t += 3) [T[t + 1], T[t + 2]] = [T[t + 2], T[t + 1]];
  const H = Object.fromEntries(
    HEDEF.map(h => {
      const y = kur(h);
      let e = 0;
      const D = y.map((q, i) =>
        q.p.map((v, k) => {
          const f = v - T0[i].p[k];
          e = max(e, abs(f));
          return f;
        }),
      );
      return [h, e > 1e-7 ? D : null];
    }),
  );
  return { P: T0.map(q => q.p), N: T0.map(q => q.n), W: T0.map(() => [[kemikAdi, 1]]), UV: uv, T, H };
}
const izgara = (n, m, f) => Array.from({ length: n * m }, (_, k) => f((k % n) / (n - 1), floor(k / n) / (m - 1), k % n, floor(k / n)));
const YUZ = { ten: [], ak: [], iris: [], isilti: [], kirpik: [], kas: [], agiz: [] };
for (const [Y, s] of YANLAR) {
  const X = u => G.x * s + s * u,
    NA = 48,
    HAL = 7,
    goz = `J_Adj_${Y}_FaceEye`,
    kafa = 'J_Bip_C_Head';
  // kapak: gözün kenarından dışa açılan halka; içi göz kapağıdır, kapanınca iki yarısı birleşir
  YUZ.ten.push(
    yama(
      ad =>
        izgara(NA + 1, HAL, (_, r, i) => {
          const a = ((i % NA) / NA) * 2 * PI,
            u = cos(a),
            [U, A] = gozHali(ad, s)(u),
            y = sin(a) >= 0 ? U : A,
            [U0, A0] = KAPAK[''](u),
            dis = 1 + 0.62 * 1,
            g = r ** 1.25,
            xi = G.w * u,
            xo = G.w * dis * u,
            yo = (sin(a) >= 0 ? G.h : -G.h) * (1 + 0.6) * abs(sin(a));
          const px = lerp(xi, xo, g),
            py = lerp(y, yo, g);
          return [X(px), G.y + py, lerp(0.0033, -0.0014, ss(1.0, 1.62, hyp(px / G.w, py / G.h)))];
        }).filter((_, k) => k % (NA + 1) < NA),
      NA,
      HAL,
      izgara(NA, HAL, () => [0.5, 0.2]),
      kafa,
      { kapali: true },
    ),
  );
  YUZ.ak.push(
    yama(
      () =>
        izgara(32, 5, (_, r, i) => {
          const a = (i / 32) * 2 * PI;
          return [X(G.w * 1.12 * r * cos(a)), G.y + G.h * 1.16 * r * sin(a), 0.0004];
        }),
      32,
      5,
      izgara(32, 5, () => [0.5, 0.5]),
      kafa,
      { kapali: true },
    ),
  );
  const RI = 0.0178,
    IY = -0.0006;
  YUZ.iris.push(
    yama(
      ad => {
        const k = /Surprised/.test(ad) ? 0.84 : 1,
          gizle = ad === 'EYE_Iris_Hide' ? -0.012 : 0.0017;
        return izgara(36, 7, (_, r, i) => {
          const a = (i / 36) * 2 * PI;
          return [X(-0.0012 + RI * k * r * cos(a)), G.y + IY + RI * 1.12 * k * r * sin(a), gizle];
        });
      },
      36,
      7,
      izgara(36, 7, (_, r, i) => {
        const a = (i / 36) * 2 * PI;
        return [0.5 + 0.49 * r * cos(a) * s, 0.5 - 0.49 * r * sin(a)];
      }),
      goz,
      { kapali: true },
    ),
  );
  for (const [dx, dy, r0] of [
    [0.0058, 0.0082, 0.005],
    [-0.0056, -0.0078, 0.0023],
  ])
    YUZ.isilti.push(
      yama(
        ad =>
          izgara(18, 3, (_, r, i) => {
            const a = (i / 18) * 2 * PI;
            return [
              G.x * s - 0.0012 * s + dx + r0 * r * cos(a),
              G.y + IY + dy + r0 * 1.1 * r * sin(a),
              ad === 'EYE_Highlight_Hide' || ad === 'EYE_Iris_Hide' ? -0.012 : 0.0022,
            ];
          }),
        18,
        3,
        izgara(18, 3, () => [0.5, 0.5]),
        goz,
        { kapali: true },
      ),
    );
  YUZ.kirpik.push(
    yama(
      ad =>
        izgara(27, 4, (p, q) => {
          const u = lerp(-1.0, 1.0, p),
            [U] = gozHali(ad, s)(u),
            kal = lerp(0.0016, 0.0046, ss(-0.9, 0.75, u)) * (1 - 0.35 * ss(0.85, 1.0, u)),
            kuy = 0.0052 * ss(0.72, 1.0, u);
          return [X(G.w * u * 1.01 + kuy * q * 0.9 + kuy * 0.25), G.y + U + lerp(-0.001, kal, q) + kuy * 0.3 * q, 0.0046 - 0.0008 * q];
        }),
      27,
      4,
      izgara(27, 4, () => [0.5, 0.5]),
      kafa,
    ),
  );
  YUZ.kas.push(
    yama(
      ad => {
        const [dy, ro, kav] = kasHali(ad);
        return izgara(17, 5, (p, q) => {
          const u = p * 2 - 1,
            L = 0.0165,
            b = 0.003 * (1 - 0.45 * max(0, u)) * kok(u * 0.97) ** 0.6;
          return [
            X(-0.0005 + L * u),
            G.y + 0.0392 + dy + ro * -u * L * -1 * -1 + 0.0026 * kav * (1 - u * u) - 0.0012 * u + lerp(-b, b, q),
            0.0012 + 0.0008 * (1 - (q * 2 - 1) ** 2),
          ];
        });
      },
      17,
      5,
      izgara(17, 5, () => [0.5, 0.5]),
      kafa,
    ),
  );
}
{
  const kafa = 'J_Bip_C_Head',
    NU = 31,
    U = p => sin((p - 0.5) * PI); // köşelere sık bölme
  YUZ.agiz.push(
    yama(
      ad =>
        izgara(NU, 7, (p, q) => {
          const L = dudak(agizHali(ad), U(p));
          return [L.x, lerp(L.alt, L.ust, q), 0.0007];
        }),
      NU,
      7,
      izgara(NU, 7, () => [0.17, 0.5]),
      kafa,
    ),
  );
  YUZ.agiz.push(
    yama(
      ad =>
        izgara(NU, 5, (p, q) => {
          const u = U(p) * 0.8,
            L = dudak(agizHali(ad), u),
            ac = max(0, L.ust - L.alt - 0.003);
          return [L.x, L.alt + 0.0004 + q * ac * 0.52 * kok(u / 0.8) ** 0.7, 0.0011];
        }),
      NU,
      5,
      izgara(NU, 5, () => [0.5, 0.5]),
      kafa,
    ),
  );
  YUZ.agiz.push(
    yama(
      ad =>
        izgara(NU, 3, (p, q) => {
          const u = U(p) * 0.86,
            L = dudak(agizHali(ad), u),
            ac = max(0, L.ust - L.alt - 0.0055);
          return [L.x, L.ust - 0.0002 - q * min(0.0034, ac * 0.45), 0.0012];
        }),
      NU,
      3,
      izgara(NU, 3, () => [0.83, 0.5]),
      kafa,
    ),
  );
}

// ---------------------------------------------------------------- dokular
function png(en, boy, f) {
  const H = Buffer.alloc((en * 3 + 1) * boy);
  for (let y = 0, o = 0; y < boy; y++) {
    H[o++] = 0;
    for (let x = 0; x < en; x++) for (const v of f(x / en, y / boy)) H[o++] = kis(Math.round(v), 0, 255);
  }
  const tablo = (png.t ??= Int32Array.from({ length: 256 }, (_, n) => {
      for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
      return n;
    })),
    blok = (ad, d) => {
      const b = Buffer.alloc(12 + d.length);
      b.writeUInt32BE(d.length, 0);
      b.write(ad, 4, 'latin1');
      d.copy(b, 8);
      let c = -1;
      for (let i = 4; i < 8 + d.length; i++) c = tablo[(c ^ b[i]) & 255] ^ (c >>> 8);
      b.writeUInt32BE((c ^ -1) >>> 0, 8 + d.length);
      return b;
    },
    bas = Buffer.alloc(13);
  bas.writeUInt32BE(en, 0);
  bas.writeUInt32BE(boy, 4);
  bas[8] = 8;
  bas[9] = 2;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    blok('IHDR', bas),
    blok('IDAT', zlib.deflateSync(H, { level: 9 })),
    blok('IEND', Buffer.alloc(0)),
  ]);
}
const carp = (h, k) => bayt(h).map(v => v * k),
  karis3 = (a, b, u) => a.map((v, i) => lerp(v, b[i], u)),
  dn = (x, y, n, t = 0) => {
    const X = floor(x * n),
      Y = floor(y * n),
      f = v => v * v * (3 - 2 * v),
      u = f(x * n - X),
      v = f(y * n - Y),
      h = (a, b) => hs(((X + a) % n) * 57 + ((Y + b) % n) * 131 + t * 977);
    return lerp(lerp(h(0, 0), h(1, 0), u), lerp(h(0, 1), h(1, 1), u), v);
  };
// örgü: V ilmekler, karo 10 cm: enine 12, boyuna 16 ilmek
const orgu = (renk, guc) => (u, v) => {
  const a = (u * 12) % 1,
    s = abs(a - 0.5) * 2,
    b = (v * 16 + s * 0.85) % 1,
    il = 0.5 + 0.5 * cos((b - 0.5) * 2 * PI),
    yiv = ss(0.0, 0.22, s) * ss(0.0, 0.16, 1 - s);
  return carp(renk, 1 - guc * (1 - (0.35 + 0.65 * il) * (0.45 + 0.55 * yiv)) + 0.05 * (dn(u, v, 8) - 0.5));
};
const DOKU = {
  kazak: png(384, 384, orgu(RENK.kazak, 0.2)),
  atki: png(256, 512, (u, v) => {
    const c = (v * 2) % 1,
      serit = ss(0.6, 0.615, c) * ss(0.88, 0.865, c),
      r = karis3(bayt(RENK.atki), bayt(RENK.atkiAcik), serit),
      a = (u * 14) % 1,
      il = 0.5 + 0.5 * cos(((v * 40 + abs(a - 0.5) * 1.7) % 1) * 2 * PI);
    return r.map(x => x * (0.86 + 0.14 * il * (0.5 + 0.5 * ss(0, 0.25, abs(a - 0.5) * 2))));
  }),
  pantolon: png(256, 256, (u, v) => {
    const c = ((u + v) * 64) % 1,
      g = 0.94 + 0.05 * (c < 0.5 ? 1 : 0) + 0.1 * (dn(u, v, 10, 3) - 0.5) + 0.06 * (hs(floor(u * 256) * 3.1 + floor(v * 256) * 7.7) - 0.5);
    return carp(RENK.pantolon, g);
  }),
  iris: png(192, 192, (u, v) => {
    const x = (u - 0.5) * 2,
      y = (v - 0.5) * 2,
      r = hyp(x, y),
      a = atan2(y, x),
      tel = 0.5 + 0.5 * sin(a * 34 + 3 * sin(a * 7)),
      ic = karis3(bayt(RENK.iris), [214, 138, 62], ss(-0.35, 0.85, y) * 0.75),
      c = karis3(
        ic.map(q => q * (0.86 + 0.14 * tel)),
        bayt(RENK.irisKoyu),
        max(ss(0.78, 0.95, r), ss(0.05, -0.75, y) * 0.55),
      );
    return karis3(c, [20, 12, 10], ss(0.47, 0.42, r));
  }),
  agiz: png(96, 8, u => bayt(u < 0.333 ? RENK.agiz : u < 0.667 ? RENK.dil : RENK.dis)),
};

// ---------------------------------------------------------------- ağlar
const m10 = v => v * 10,
  tup = (cy, cz, R) => (x, y, z) => {
    const a = atan2(y - cy, z - cz);
    return [m10((a + PI) * R), m10(abs(x))];
  },
  sur = Date.now();
const KAZAK_R = 0.95 / (2 * PI) / 1,
  kazakUv = (x, y, z) => {
    const a = abs(x);
    if (a > 0.135) {
      const t = atan2(y - 1.139, z + 0.01);
      return [floor(2.9) + ((t + PI) / (2 * PI)) * 3, m10(a)];
    }
    const t = atan2(x, z);
    return [((t + PI) / (2 * PI)) * 7, -m10(y)];
  };
const kazakAg = (() => {
  const M = ag(kazak, [-0.53, 0.77, -0.13, 0.53, 1.21, 0.13], 0.0086);
  M.W = M.P.map(p => kazakBag(...p));
  M.UV = M.P.map(p => kazakUv(...p));
  return M;
})();
{
  // kazakta gövde ve kol ayrı uv adası: sınır üçgenleri çoğunluğun adasına geçer, dönen dikişler ikilenir
  const M = kazakAg,
    ada = M.P.map(p => (abs(p[0]) > 0.135 ? 1 : 0)),
    ek = new Map(),
    al = (v, k, u0) => {
      const p = M.P[v];
      let uv;
      if (k) {
        const t = atan2(p[1] - 1.139, p[2] + 0.01);
        uv = [((t + PI) / (2 * PI)) * 3, m10(abs(p[0]))];
      } else uv = [((atan2(p[0], p[2]) + PI) / (2 * PI)) * 7, -m10(p[1])];
      const tur = k ? 3 : 7;
      if (u0 !== undefined && u0 - uv[0] > tur / 2) uv[0] += tur;
      if (ada[v] === k && abs(uv[0] - M.UV[v][0]) < 1e-6) return v;
      const a = `${v},${k},${uv[0].toFixed(3)}`;
      let y = ek.get(a);
      if (y === undefined) {
        y = M.P.length;
        M.P.push(p);
        M.N.push(M.N[v]);
        M.W.push(M.W[v]);
        M.UV.push(uv);
        ek.set(a, y);
      }
      return y;
    };
  M.P.forEach((p, i) => {
    if (ada[i]) M.UV[i][0] -= 2;
  });
  const T0 = M.T.slice();
  for (let t = 0; t < T0.length; t += 3) {
    const V = [T0[t], T0[t + 1], T0[t + 2]],
      k = V.reduce((a, v) => a + ada[v], 0) >= 2 ? 1 : 0,
      U = V.map(v =>
        k ? ((atan2(M.P[v][1] - 1.139, M.P[v][2] + 0.01) + PI) / (2 * PI)) * 3 : ((atan2(M.P[v][0], M.P[v][2]) + PI) / (2 * PI)) * 7,
      ),
      b = max(...U);
    V.forEach((v, i) => {
      M.T[t + i] = al(v, k, b);
    });
  }
}
const duzUv = (x, y, z) => [m10(x), -m10(y)],
  sabitUv = () => [0.5, 0.5];
// saçın koordinatı: u başın çevresinde, v tepeden uca doğru.  Motor telin yönünü ve parlamasını bundan okur
const sacUv = (x, y, z) => {
    const a = y - 1.398,
      b = z + 0.014;
    return [atan2(x, b) / (2 * PI) + 0.5, (Math.acos(kis(a / hyp(hyp(x, b), a), -1, 1)) / PI) * 1.6];
  },
  tutamUv = (x0, y0, z0, yon) => (x, y, z) => [atan2(x - x0, z - z0) / (2 * PI) + 0.5, (y - y0) * yon * 5];
const atkiUv = (x, y, z) => {
    const t = atan2(x, z + 0.006),
      r = hyp(x, z + 0.006);
    return [m10(y) * 0.8, (t + PI) * 1.05 + (y < 1.186 ? 0.3 : 0)];
  },
  ucBag = (J, P) => {
    const Z = zincir([...J.slice(0, -1).map((j, i) => [j, P[i]]), [null, P.at(-1)]], 0.022);
    return (x, y, z) =>
      karis(
        [['J_Bip_C_UpperChest', 1]],
        Z(x, min(y, P[0][1]), P[0][2]).o.length
          ? Z(yol(P, kis(y, P.at(-1)[1], P[0][1]))[0], kis(y, P.at(-1)[1], P[0][1]), yol(P, kis(y, P.at(-1)[1], P[0][1]))[1]).o
          : [],
        ss(P[0][1] + 0.004, P[0][1] - 0.022, y),
      );
  };
const atkiBag = (x, y, z) => karis([['J_Bip_C_UpperChest', 1]], [['J_Bip_C_Neck', 1]], ss(1.15, 1.225, y) * 0.65),
  atkiAgi = (() => {
    const M = parca(
      (x, y, z) => smin(atkiB(x, y, z), dugum(x, y, z), 0.01),
      [-0.135, 1.095, -0.135, 0.135, 1.27, 0.135],
      0.0056,
      atkiBag,
      atkiUv,
    );
    const tur = 2 * PI * 1.05;
    for (let t = 0; t < M.T.length; t += 3) {
      const u = [0, 1, 2].map(i => M.UV[M.T[t + i]][1]),
        b = max(...u);
      for (let i = 0; i < 3; i++)
        if (b - u[i] > tur / 2) {
          const v = M.T[t + i];
          M.P.push(M.P[v]);
          M.N.push(M.N[v]);
          M.W.push(M.W[v]);
          M.UV.push([M.UV[v][0], M.UV[v][1] + tur]);
          M.T[t + i] = M.P.length - 1;
        }
    }
    return M;
  })();
const ucAgi = (f, P, J, sf) => {
  const x = P.map(p => p[0]),
    k = [min(...x) - 0.05, P.at(-1)[1] - 0.05, 0.075, max(...x) + 0.05, P[0][1] + 0.02, 0.145];
  return topla([
    parca(f, k, 0.0046, ucBag(J, P), (a, b) => [m10(a - yol(P, kis(b, P.at(-1)[1], P[0][1]))[0]), 0.62 + (P.at(-1)[1] - b) * 8.2]),
    parca(sf, k, 0.0031, ucBag(J, P), () => [0.5, 0.2]),
  ]);
};
const bacakUv = (x, y, z) => {
  const s = x < 0 ? -1 : 1,
    t = atan2((x - 0.08 * s) * s, z + 0.004);
  return [((t + PI) / (2 * PI)) * 4 + (s > 0 ? 0 : 20), -m10(y)];
};
const AGLAR = [
  [
    'Body',
    [
      [
        'Body_00_SKIN',
        topla([
          parca(basVeKulak, [-0.14, 1.23, -0.14, 0.14, 1.52, 0.15], 0.0058, () => [['J_Bip_C_Head', 1]], sabitUv),
          parca(boyun, [-0.06, 1.05, -0.07, 0.06, 1.32, 0.05], 0.006, (x, y) => dikey(x, y), sabitUv),
          ...YANLAR.map(([, s]) =>
            parca(el(s), s > 0 ? [0.44, 1.1, -0.06, 0.7, 1.18, 0.09] : [-0.7, 1.1, -0.06, -0.44, 1.18, 0.09], 0.0036, elBag(s), sabitUv),
          ),
        ]),
      ],
      [
        'Hair_00_HAIR',
        topla([
          parca(sac, [-0.16, 1.21, -0.18, 0.16, 1.55, 0.16], 0.005, () => [['J_Bip_C_Head', 1]], sacUv, 1),
          parca(
            tepeTutam,
            [-0.06, 1.48, -0.06, 0.07, 1.6, 0.02],
            0.0032,
            (() => {
              const Z = zincir(
                [
                  ['J_Bip_C_Head', [0, 1.49, -0.018]],
                  [JT[0], TEPE[0]],
                  [JT[1], TEPE[1]],
                  [null, TEPE[2]],
                ],
                0.01,
              );
              return (x, y, z) => Z(x, y, z).o;
            })(),
            tutamUv(0, 1.49, -0.02, 1),
            1,
          ),
          ...YANLAR.map(([, s], i) =>
            parca(
              yanTutam(s),
              s > 0 ? [0.07, 1.25, -0.01, 0.15, 1.46, 0.09] : [-0.15, 1.25, -0.01, -0.07, 1.46, 0.09],
              0.0034,
              (() => {
                const P = YAN.map(([a, b, c]) => [a * s, b, c]),
                  Z = zincir(
                    [
                      ['J_Bip_C_Head', [0.108 * s, 1.42, 0.026]],
                      [JY[i][0], P[0]],
                      [JY[i][1], P[1]],
                      [null, P[2]],
                    ],
                    0.016,
                  );
                return (x, y, z) => Z(x, y, z).o;
              })(),
              tutamUv(0.114 * s, 1.42, 0.045, -1),
              1,
            ),
          ),
        ]),
      ],
      ['Sweater_01_CLOTH', kazakAg],
      ['Scarf_01_CLOTH', topla([atkiAgi, ucAgi(u1, UC1, J1, sacak(UC1, 0.03, 9)), ucAgi(u2, UC2, J2, sacak(UC2, 0.029, 9))])],
      ['Pants_01_CLOTH', parca(pantolon, [-0.16, 0.085, -0.12, 0.16, 0.875, 0.12], 0.0088, pantolonBag, bacakUv, 4)],
      [
        'Shoes_01_LEATHER',
        topla(
          YANLAR.map(([, s]) =>
            parca(
              ayak(s).ust,
              s > 0 ? [0.02, -0.005, -0.09, 0.15, 0.135, 0.17] : [-0.15, -0.005, -0.09, -0.02, 0.135, 0.17],
              0.0058,
              ayakBag,
              duzUv,
            ),
          ),
        ),
      ],
      [
        'ShoeSole_01',
        topla(
          YANLAR.map(([, s]) =>
            parca(
              ayak(s).taban,
              s > 0 ? [0.02, -0.02, -0.09, 0.15, 0.06, 0.17] : [-0.15, -0.02, -0.09, -0.02, 0.06, 0.17],
              0.006,
              ayakBag,
              duzUv,
            ),
          ),
        ),
      ],
      [
        'ShoeLace_01',
        topla(
          YANLAR.map(([, s]) =>
            parca(bagcik(s), s > 0 ? [0.05, 0.06, 0.0, 0.12, 0.13, 0.08] : [-0.12, 0.06, 0.0, -0.05, 0.13, 0.08], 0.0022, ayakBag, duzUv),
          ),
        ),
      ],
    ],
  ],
  [
    'Face',
    [
      ['Face_00_SKIN', YUZ.ten],
      ['EyeWhite_00_EYE', YUZ.ak],
      ['EyeIris_00_EYE', YUZ.iris],
      ['EyeHighlight_00_EYE', YUZ.isilti],
      ['FaceEyeline_00_FACE', YUZ.kirpik],
      ['FaceBrow_00_FACE', YUZ.kas],
      ['FaceMouth_00_FACE', YUZ.agiz],
    ].map(([ad, L]) => {
      const O = { ...topla(L), H: {} };
      for (const h of HEDEF) O.H[h] = L.some(M => M.H[h]) ? L.flatMap(M => M.H[h] ?? M.P.map(() => [0, 0, 0])) : null;
      return [ad, O];
    }),
  ],
];
// yüzün teni başın teniyle aynı görünsün: başın uv'si yanak yerini tutar (allık orada)
{
  const M = AGLAR[0][1][0][1];
  M.UV = M.P.map(([x, y, z], i) => (y > 1.255 && z > 0 && abs(x) < 0.13 ? [0.5 + x * 3.17, 0.63 + (1.322 - y) * 3.17] : [0.5, 0.05]));
  const F = AGLAR[1][1][0][1];
  F.UV = F.P.map(([x, y]) => [0.5 + x * 3.17, 0.63 + (1.322 - y) * 3.17]);
}

for (const [, L] of AGLAR)
  for (const [, M] of L)
    if (!M.indi) {
      M.indi = 1;
      M.P = M.P.map(([x, y, z]) => [x, indir(y), z]);
    }
for (const k of K) k.yer = [k.yer[0], indir(k.yer[1]), k.yer[2]];

// ---------------------------------------------------------------- VRM 1.0 dosyası
const parcalar = [],
  gorunus = [],
  erisim = [],
  ekle = (b, hedef) => {
    while (parcalar.at(-1) && parcalar.top % 4) {
      parcalar.push(Buffer.from([0]));
      parcalar.top++;
    }
    const o = parcalar.top ?? 0;
    parcalar.push(b);
    parcalar.top = o + b.length;
    gorunus.push({ buffer: 0, byteOffset: o, byteLength: b.length, ...(hedef && { target: hedef }) });
    return gorunus.length - 1;
  };
const eris = (dizi, tur, bilesen, hedef, ek = {}) => {
    const b = Buffer.from(dizi.buffer, dizi.byteOffset, dizi.byteLength);
    erisim.push({
      bufferView: ekle(b, hedef),
      componentType: bilesen,
      count: dizi.length / { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 }[tur],
      type: tur,
      ...ek,
    });
    return erisim.length - 1;
  },
  sinir = P => ({
    min: [0, 1, 2].map(k => P.reduce((a, p) => min(a, p[k]), Infinity)).map(Math.fround),
    max: [0, 1, 2].map(k => P.reduce((a, p) => max(a, p[k]), -Infinity)).map(Math.fround),
  });
const RESIM = Object.keys(DOKU),
  resimNo = Object.fromEntries(RESIM.map((k, i) => [k, i])),
  images = RESIM.map(k => ({ name: k, mimeType: 'image/png', bufferView: ekle(DOKU[k]) }));
const mt = (ad, renk, golge, { doku, dis = 0, toon = 0.9 } = {}) => ({
  name: ad,
  pbrMetallicRoughness: {
    baseColorFactor: [...(doku ? [1, 1, 1] : dogrusal(renk)), 1],
    metallicFactor: 0,
    roughnessFactor: 0.9,
    ...(doku && { baseColorTexture: { index: resimNo[doku] } }),
  },
  alphaMode: 'OPAQUE',
  doubleSided: false,
  extensions: {
    VRMC_materials_mtoon: {
      specVersion: '1.0',
      shadeColorFactor: doku ? golge : dogrusal(renk).map((c, i) => c * golge[i]),
      ...(doku && { shadeMultiplyTexture: { index: resimNo[doku] } }),
      shadingShiftFactor: -0.05,
      shadingToonyFactor: toon,
      giEqualizationFactor: 0.9,
      outlineWidthMode: dis ? 'screenCoordinates' : 'none',
      outlineWidthFactor: dis,
      outlineColorFactor: [0.05, 0.03, 0.03],
      outlineLightingMixFactor: 0,
    },
  },
});
const TEN_G = [0.86, 0.6, 0.56],
  materials = [
    mt('Body_00_SKIN', RENK.ten, TEN_G, { dis: 0.0016 }),
    mt('Hair_00_HAIR', RENK.sac, [0.5, 0.42, 0.55], { dis: 0.0016 }),
    mt('Sweater_01_CLOTH', '', [0.62, 0.45, 0.42], { doku: 'kazak', dis: 0.0016 }),
    mt('Scarf_01_CLOTH', '', [0.58, 0.42, 0.5], { doku: 'atki', dis: 0.0016 }),
    mt('Pants_01_CLOTH', '', [0.52, 0.5, 0.66], { doku: 'pantolon', dis: 0.0016 }),
    mt('Shoes_01_LEATHER', RENK.ayakkabi, [0.7, 0.64, 0.68], { dis: 0.0016 }),
    mt('ShoeSole_01', RENK.taban, [0.62, 0.56, 0.58], { dis: 0.0016 }),
    mt('ShoeLace_01', RENK.bagcik, [0.6, 0.45, 0.5]),
    mt('Face_00_SKIN', RENK.ten, TEN_G),
    mt('EyeWhite_00_EYE', '#F6F1EC', [0.8, 0.76, 0.82]),
    mt('EyeIris_00_EYE', '', [0.8, 0.8, 0.8], { doku: 'iris' }),
    mt('EyeHighlight_00_EYE', '#FFFFFF', [1, 1, 1]),
    mt('FaceEyeline_00_FACE', RENK.kirpik, [1, 1, 1]),
    mt('FaceBrow_00_FACE', RENK.kas, [1, 1, 1]),
    mt('FaceMouth_00_FACE', '', [0.9, 0.9, 0.9], { doku: 'agiz' }),
  ],
  malNo = Object.fromEntries(materials.map((m, i) => [m.name, i]));
let ucgen = 0,
  kose = 0;
const meshes = AGLAR.map(([ad, L]) => {
  const hedefli = L.some(([, M]) => M.H),
    primitives = L.map(([mal, M]) => {
      const n = M.P.length,
        J = new Uint8Array(n * 4),
        W = new Float32Array(n * 4);
      M.W.forEach((w, i) => {
        const t = new Map();
        for (const [k, a] of w) if (a > 1e-4) t.set(k, (t.get(k) || 0) + a);
        const S = [...t].sort((a, b) => b[1] - a[1]).slice(0, 4),
          s = S.reduce((a, b) => a + b[1], 0);
        S.forEach(([k, a], q) => {
          J[i * 4 + q] = no[k];
          W[i * 4 + q] = a / s;
        });
      });
      ucgen += M.T.length / 3;
      kose += n;
      return {
        attributes: {
          POSITION: eris(Float32Array.from(M.P.flat()), 'VEC3', 5126, 34962, sinir(M.P)),
          NORMAL: eris(Float32Array.from(M.N.flat()), 'VEC3', 5126, 34962),
          TEXCOORD_0: eris(Float32Array.from(M.UV.flat()), 'VEC2', 5126, 34962),
          JOINTS_0: eris(J, 'VEC4', 5121, 34962),
          WEIGHTS_0: eris(W, 'VEC4', 5126, 34962),
        },
        indices: eris(n > 65535 ? Uint32Array.from(M.T) : Uint16Array.from(M.T), 'SCALAR', n > 65535 ? 5125 : 5123, 34963),
        material: malNo[mal],
        mode: 4,
        ...(M.H && {
          targets: HEDEF.map(h => {
            const D = M.H[h];
            if (!D) {
              return { POSITION: (M.bos ??= eris(new Float32Array(n * 3), 'VEC3', 5126, 34962, { min: [0, 0, 0], max: [0, 0, 0] })) };
            }
            return { POSITION: eris(Float32Array.from(D.flat()), 'VEC3', 5126, 34962, sinir(D)) };
          }),
        }),
      };
    });
  return { name: ad, primitives, ...(hedefli && { extras: { targetNames: HEDEF.map(h => 'Fcl_' + h) }, weights: HEDEF.map(() => 0) }) };
});
const nodes = K.map(k => ({ name: k.ad, translation: k.yer.map((v, i) => +(v - (k.ata ? yerAl(k.ata)[i] : 0)).toFixed(6)) }));
K.forEach((k, i) => {
  if (k.ata) (nodes[no[k.ata]].children ??= []).push(i);
});
const agNo = nodes.length,
  IBM = new Float32Array(K.length * 16);
K.forEach((k, i) => {
  for (const q of [0, 5, 10, 15]) IBM[i * 16 + q] = 1;
  k.yer.forEach((v, q) => {
    IBM[i * 16 + 12 + q] = -v;
  });
});
AGLAR.forEach(([ad], i) => nodes.push({ name: ad, mesh: i, skin: 0 }));
const skins = [{ inverseBindMatrices: eris(IBM, 'MAT4', 5126), joints: K.map((_, i) => i), skeleton: 0 }];
const B = {};
for (const [ad, k] of Object.entries({
  hips: 'C_Hips',
  spine: 'C_Spine',
  chest: 'C_Chest',
  upperChest: 'C_UpperChest',
  neck: 'C_Neck',
  head: 'C_Head',
}))
  B[ad] = { node: no['J_Bip_' + k] };
for (const [Y, , y] of YANLAR) {
  B[y + 'Eye'] = { node: no[`J_Adj_${Y}_FaceEye`] };
  for (const [a, k] of [
    ['Shoulder', 'Shoulder'],
    ['UpperArm', 'UpperArm'],
    ['LowerArm', 'LowerArm'],
    ['Hand', 'Hand'],
    ['UpperLeg', 'UpperLeg'],
    ['LowerLeg', 'LowerLeg'],
    ['Foot', 'Foot'],
    ['Toes', 'ToeBase'],
  ])
    B[y + a] = { node: no[`J_Bip_${Y}_${k}`] };
  for (const p in PARMAK)
    (p === 'Thumb' ? ['Metacarpal', 'Proximal', 'Distal'] : ['Proximal', 'Intermediate', 'Distal']).forEach((e, i) => {
      B[y + p + e] = { node: no[`J_Bip_${Y}_${p}${i + 1}`] };
    });
}
const ifade = L => ({
    isBinary: false,
    overrideBlink: 'none',
    overrideLookAt: 'none',
    overrideMouth: 'none',
    morphTargetBinds: L.map(([h, w = 1]) => ({ node: agNo + 1, index: HEDEF.indexOf(h), weight: w })),
  }),
  preset = {
    aa: ifade([['MTH_A']]),
    ih: ifade([['MTH_I']]),
    ou: ifade([['MTH_U']]),
    ee: ifade([['MTH_E']]),
    oh: ifade([['MTH_O']]),
    blink: ifade([['EYE_Close']]),
    blinkLeft: ifade([['EYE_Close_L']]),
    blinkRight: ifade([['EYE_Close_R']]),
    happy: ifade([['ALL_Joy']]),
    angry: ifade([['ALL_Angry']]),
    sad: ifade([['ALL_Sorrow']]),
    relaxed: ifade([['ALL_Fun']]),
    surprised: ifade([['ALL_Surprised']]),
    neutral: ifade([]),
  };
const kr = (k, a, b, r) => ({
    node: no[k],
    shape: {
      capsule: {
        offset: a.map((v, i) => +((i === 1 ? indir(v) : v) - yerAl(k)[i]).toFixed(5)),
        tail: b.map((v, i) => +((i === 1 ? indir(v) : v) - yerAl(k)[i]).toFixed(5)),
        radius: r,
      },
    },
  }),
  colliders = [
    kr('J_Bip_C_UpperChest', [-0.05, 1.085, -0.004], [0.05, 1.085, -0.004], 0.092),
    kr('J_Bip_C_Chest', [-0.045, 1.01, -0.003], [0.045, 1.01, -0.003], 0.099),
    kr('J_Bip_C_Spine', [-0.035, 0.92, 0.0], [0.035, 0.92, 0.0], 0.101),
    kr('J_Bip_C_Hips', [-0.035, 0.83, 0.0], [0.035, 0.83, 0.0], 0.099),
  ],
  bakis = (en, ac) => ({ inputMaxValue: en, outputScale: ac });
const json = {
  asset: { version: '2.0', generator: 'karakter_uret.mjs' },
  extensionsUsed: ['VRMC_vrm', 'VRMC_springBone', 'VRMC_materials_mtoon'],
  scene: 0,
  scenes: [{ nodes: [0, ...AGLAR.map((_, i) => agNo + i)] }],
  nodes,
  meshes,
  skins,
  materials,
  images,
  textures: RESIM.map((_, i) => ({ source: i, sampler: 0 })),
  samplers: [{ magFilter: 9729, minFilter: 9987, wrapS: 10497, wrapT: 10497 }],
  accessors: erisim,
  bufferViews: gorunus,
  buffers: [{ byteLength: 0 }],
  extensions: {
    VRMC_vrm: {
      specVersion: '1.0',
      meta: {
        name: 'Örnek',
        version: '1',
        authors: ['harbyman'],
        licenseUrl: 'https://vrm.dev/licenses/1.0/',
        avatarPermission: 'everyone',
        allowExcessivelyViolentUsage: false,
        allowExcessivelySexualUsage: false,
        commercialUsage: 'corporation',
        allowPoliticalOrReligiousUsage: false,
        allowAntisocialOrHateUsage: false,
        creditNotation: 'unnecessary',
        allowRedistribution: true,
        modification: 'allowModificationRedistribution',
      },
      humanoid: { humanBones: B },
      expressions: { preset },
      lookAt: {
        offsetFromHeadBone: [0, 0.111, 0.0],
        type: 'bone',
        rangeMapHorizontalInner: bakis(45, 2.7),
        rangeMapHorizontalOuter: bakis(45, 2.9),
        rangeMapVerticalDown: bakis(30, 2.2),
        rangeMapVerticalUp: bakis(30, 2.2),
      },
    },
    VRMC_springBone: {
      specVersion: '1.0',
      colliders,
      colliderGroups: [{ name: 'govde', colliders: colliders.map((_, i) => i) }],
      springs: YAYLAR.map(({ ad, J, ayar: { carpan, ...a } }) => ({
        name: ad,
        joints: J.map(j => ({ node: no[j], ...a, gravityDir: [0, -1, 0] })),
        ...(carpan && { colliderGroups: [0] }),
      })),
    },
  },
};
const ikili = Buffer.concat(parcalar),
  dolgu = (b, c) => Buffer.concat([b, Buffer.alloc((4 - (b.length % 4)) % 4, c)]),
  bin = dolgu(ikili, 0);
json.buffers[0].byteLength = bin.length;
const js = dolgu(Buffer.from(JSON.stringify(json)), 32),
  bas = Buffer.alloc(12),
  b1 = Buffer.alloc(8),
  b2 = Buffer.alloc(8);
bas.write('glTF', 0, 'latin1');
bas.writeUInt32LE(2, 4);
bas.writeUInt32LE(28 + js.length + bin.length, 8);
b1.writeUInt32LE(js.length, 0);
b1.write('JSON', 4, 'latin1');
b2.writeUInt32LE(bin.length, 0);
b2.write('BIN\0', 4, 'latin1');
const cikti = process.argv[2] || 'ornek.vrm';
fs.mkdirSync(path.dirname(path.resolve(cikti)), { recursive: true });
fs.writeFileSync(cikti, Buffer.concat([bas, b1, js, b2, bin]));
console.log(
  `${path.basename(cikti)}: ${(fs.statSync(cikti).size / 1048576).toFixed(1)} MB, ${kose} köşe, ${ucgen} üçgen, ${K.length} kemik, ${HEDEF.length} yüz biçimi, ${((Date.now() - sur) / 1000).toFixed(1)} sn`,
);
