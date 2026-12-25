// eller.js: parmak şekilleri.  handsAt([[t, 'şekil'], ...], t, +1 sol / -1 sağ) -> { kemik: [x, y, z] }
// Hand-pose library driven straight through the VRM finger bones (pose.fingers = { bone: [x, y, z] }).
//   handsAt(track, t) -> { boneName: [x, y, z] } for one side.  track = [[t, 'shape', ease?], ...]  (arrival times; repeat a shape to hold it)
// Shapes are written for the LEFT hand and mirrored for the right.
// finger: F(proximal, intermediate, distal curl, splay)   thumb: [[flex, adduct] x3 (metacarpal, proximal, distal)]
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const sm = x => {
  x = clamp(x);
  return x * x * (3 - 2 * x);
};
const lerp = (a, b, u) => a + (b - a) * u;
const EASE = {
  sm,
  lin: x => clamp(x),
  in: x => {
    x = clamp(x);
    return x * x * x;
  },
  out: x => {
    x = clamp(x);
    return 1 - (1 - x) ** 3;
  },
  snap: x => {
    x = clamp(x);
    return 1 - (1 - x) ** 5;
  },
  mj: x => {
    x = clamp(x);
    return x * x * x * (10 - 15 * x + 6 * x * x);
  },
  hold: x => clamp(x),
  back: x => {
    x = clamp(x);
    return 1 + 2.2 * (x - 1) ** 3 + 1.2 * (x - 1) ** 2;
  },
};

const F = (p, i, d, s = 0) => ({ c: [p, i, d], s });
const SH = {
  relaxed: {
    Index: F(0.2, 0.28, 0.16, 0.02),
    Middle: F(0.3, 0.36, 0.2, 0),
    Ring: F(0.4, 0.42, 0.24, -0.03),
    Little: F(0.5, 0.46, 0.26, -0.07),
    thumb: [
      [0.1, 0.1],
      [0.15, 0.1],
      [0.15, 0.0],
    ],
  },
  soft: {
    Index: F(0.1, 0.16, 0.08, 0.05),
    Middle: F(0.19, 0.24, 0.12, 0),
    Ring: F(0.27, 0.3, 0.15, -0.05),
    Little: F(0.35, 0.34, 0.17, -0.1),
    thumb: [
      [0.08, 0.22],
      [0.12, 0.18],
      [0.1, 0.0],
    ],
  },
  fist: {
    Index: F(1.35, 1.65, 1.0),
    Middle: F(1.42, 1.7, 1.0),
    Ring: F(1.48, 1.7, 1.0),
    Little: F(1.52, 1.65, 0.95),
    thumb: [
      [1.2, 0.4],
      [1.1, 0.4],
      [0.6, 0.2],
    ],
  },
  open: {
    Index: F(0.04, 0.04, 0.02, 0.08),
    Middle: F(0.02, 0.04, 0.02, 0),
    Ring: F(0.05, 0.05, 0.02, -0.08),
    Little: F(0.1, 0.06, 0.03, -0.16),
    thumb: [
      [0, -0.1],
      [0, -0.05],
      [0, 0],
    ],
  },
  flat: {
    Index: F(0, 0, 0),
    Middle: F(0, 0, 0),
    Ring: F(0, 0, 0, -0.02),
    Little: F(0.02, 0, 0, -0.04),
    thumb: [
      [-0.2, 0.45],
      [0.05, 0.15],
      [0, 0],
    ],
  },
  point: {
    Index: F(0.0, 0.02, 0.0),
    Middle: F(1.45, 1.7, 1.0),
    Ring: F(1.5, 1.7, 1.0),
    Little: F(1.55, 1.65, 0.95),
    thumb: [
      [0.5, 0.4],
      [0.7, 0.45],
      [0.45, 0.15],
    ],
  },
  // index to the lips: a slightly bent, relaxed pointing finger, the rest loosely curled
  shh: {
    Index: F(0.04, 0.06, 0.03),
    Middle: F(1.35, 1.6, 0.95),
    Ring: F(1.42, 1.62, 0.95),
    Little: F(1.48, 1.6, 0.9),
    thumb: [
      [0.95, 0.45],
      [1.05, 0.4],
      [0.7, 0.2],
    ],
  },
  peace: {
    Index: F(0.02, 0.04, 0.02, 0.2),
    Middle: F(0.02, 0.04, 0.02, -0.14),
    Ring: F(1.5, 1.7, 1.0),
    Little: F(1.55, 1.65, 0.95),
    thumb: [
      [0.5, 0.4],
      [0.7, 0.45],
      [0.45, 0.15],
    ],
  },
  pinky: {
    Index: F(1.4, 1.65, 1.0),
    Middle: F(1.45, 1.7, 1.0),
    Ring: F(1.5, 1.7, 1.0),
    Little: F(0.02, 0.04, 0.02, -0.2),
    thumb: [
      [0.6, 0.4],
      [0.8, 0.45],
      [0.5, 0.15],
    ],
  },
  // thumb and index pinch a lock of hair, the other fingers curled softly
  tuck: {
    Index: F(0.55, 0.6, 0.3, 0.05),
    Middle: F(0.55, 0.65, 0.4),
    Ring: F(0.65, 0.75, 0.45),
    Little: F(0.75, 0.8, 0.5),
    thumb: [
      [0.3, 0.0],
      [0.5, 0.1],
      [0.5, 0.1],
    ],
  },
  // fingertips of the two hands touch (the steeple / fidget): fingers curved, slightly spread
  steeple: {
    Index: F(0.3, 0.42, 0.22, 0.04),
    Middle: F(0.34, 0.46, 0.26, 0),
    Ring: F(0.4, 0.48, 0.28, -0.04),
    Little: F(0.46, 0.5, 0.3, -0.08),
    thumb: [
      [0.15, 0.2],
      [0.2, 0.15],
      [0.15, 0.0],
    ],
  },
  cup: {
    Index: F(0.45, 0.5, 0.28, 0.06),
    Middle: F(0.5, 0.56, 0.3),
    Ring: F(0.56, 0.6, 0.32, -0.05),
    Little: F(0.62, 0.6, 0.32, -0.1),
    thumb: [
      [0.2, 0.1],
      [0.3, 0.12],
      [0.22, 0.0],
    ],
  },
  // palm up, fingers together and gently curled (offering / beckoning)
  palm: {
    Index: F(0.12, 0.16, 0.1, 0.03),
    Middle: F(0.14, 0.18, 0.1),
    Ring: F(0.16, 0.2, 0.12, -0.02),
    Little: F(0.2, 0.22, 0.14, -0.05),
    thumb: [
      [0.0, 0.3],
      [0.1, 0.2],
      [0.05, 0.0],
    ],
  },
  // the side of the hand next to the mouth (a whisper): fingers together, thumb tucked
  whisper: {
    Index: F(0.06, 0.08, 0.04),
    Middle: F(0.08, 0.1, 0.05),
    Ring: F(0.1, 0.12, 0.06),
    Little: F(0.14, 0.14, 0.08),
    thumb: [
      [0.1, 0.35],
      [0.15, 0.3],
      [0.1, 0.1],
    ],
  },
  pinch: {
    Index: F(0.55, 0.55, 0.3, 0.05),
    Middle: F(0.5, 0.5, 0.3),
    Ring: F(0.5, 0.5, 0.3, -0.05),
    Little: F(0.55, 0.5, 0.3, -0.08),
    thumb: [
      [0.3, 0.0],
      [0.45, 0.1],
      [0.45, 0.1],
    ],
  },
  four: {
    Index: F(0, 0, 0, 0.1),
    Middle: F(0, 0, 0, 0.03),
    Ring: F(0, 0, 0, -0.05),
    Little: F(0, 0, 0, -0.15),
    thumb: [
      [0.6, 0.4],
      [0.8, 0.45],
      [0.5, 0.15],
    ],
  },
  three: {
    Index: F(0, 0, 0, 0.1),
    Middle: F(0, 0, 0, 0),
    Ring: F(0, 0, 0, -0.1),
    Little: F(1.55, 1.65, 0.95),
    thumb: [
      [0.6, 0.4],
      [0.8, 0.45],
      [0.5, 0.15],
    ],
  },
  thumbs: {
    Index: F(1.35, 1.65, 1.0),
    Middle: F(1.42, 1.7, 1.0),
    Ring: F(1.48, 1.7, 1.0),
    Little: F(1.52, 1.65, 0.95),
    thumb: [
      [-0.35, -0.25],
      [-0.2, -0.1],
      [-0.1, 0.0],
    ],
  },
  claw: {
    Index: F(0.75, 0.95, 0.55, 0.18),
    Middle: F(0.8, 1.0, 0.55, 0.04),
    Ring: F(0.85, 1.0, 0.55, -0.1),
    Little: F(0.9, 1.0, 0.5, -0.22),
    thumb: [
      [0.1, -0.05],
      [0.35, 0.0],
      [0.35, 0.0],
    ],
  },
  fan: {
    Index: F(0.0, 0.0, 0.0, 0.22),
    Middle: F(0.0, 0.0, 0.0, 0.07),
    Ring: F(0.0, 0.0, 0.0, -0.1),
    Little: F(0.02, 0.0, 0.0, -0.28),
    thumb: [
      [0.0, -0.3],
      [0.0, -0.2],
      [0.0, 0.0],
    ],
  },
};
SH.glass = {
  Index: F(0.62, 0.78, 0.42, 0.03),
  Middle: F(0.7, 0.84, 0.46),
  Ring: F(0.78, 0.88, 0.48, -0.03),
  Little: F(0.86, 0.9, 0.48, -0.06),
  thumb: [
    [0.45, 0.0],
    [0.45, 0.1],
    [0.35, 0.05],
  ],
};
SH.cheek = {
  Index: F(0.16, 0.26, 0.16, 0.05),
  Middle: F(0.2, 0.3, 0.18),
  Ring: F(0.26, 0.34, 0.2, -0.04),
  Little: F(0.34, 0.38, 0.22, -0.09),
  thumb: [
    [0.05, -0.05],
    [0.1, 0.0],
    [0.1, 0.0],
  ],
};
SH.clasp = {
  Index: F(0.55, 0.62, 0.35, 0.02),
  Middle: F(0.6, 0.66, 0.38),
  Ring: F(0.66, 0.7, 0.4, -0.02),
  Little: F(0.72, 0.72, 0.42, -0.04),
  thumb: [
    [0.25, 0.25],
    [0.3, 0.2],
    [0.2, 0.0],
  ],
};
// the beckoning pair: a loose fist whose index stands up, then hooks back toward her
const OUT = [
  [0.3, 0.16],
  [0.55, 0.2],
  [0.55, 0.05],
];
SH.call = { ...SH.fist, Index: F(-0.05, 0.03, 0.02, 0.03), thumb: OUT };
SH.hook = { ...SH.fist, Index: F(0.85, 1.35, 0.8, 0.02), thumb: OUT };
SH.tea = {
  Index: F(0.7, 0.86, 0.5, 0.03),
  Middle: F(0.8, 0.94, 0.54),
  Ring: F(0.92, 1.0, 0.56, -0.03),
  Little: F(0.55, 0.6, 0.34, -0.1),
  thumb: [
    [0.45, 0.0],
    [0.5, 0.1],
    [0.4, 0.05],
  ],
};
// ince belli çay bardağı: başparmakla iki parmak ağzın hemen altında, yüzük ve serçe boşta kıvrık.
//   cay: taşırken, el camın yanından; ağzı, ince beli görünür      cayYudum: içerken, aynı tutuş biraz daha döner ki bilek kırılmasın.
SH.cay = {
  Index: F(0.467, 0.505, 0.362, -0.117),
  Middle: F(0.594, 0.635, 0.338, 0.111),
  Ring: F(0.62, 0.7, 0.38, -0.02),
  Little: F(0.42, 0.52, 0.28, -0.12),
  thumb: [
    [0.46, -0.096],
    [0.572, 0.494],
    [0.219, 0.63],
  ],
};
SH.cayYudum = {
  Index: F(0.368, 0.509, 0.332, -0.13),
  Middle: F(0.49, 0.654, 0.357, 0.123),
  Ring: F(0.62, 0.7, 0.38, -0.02),
  Little: F(0.42, 0.52, 0.28, -0.12),
  thumb: [
    [0.357, 0.271],
    [0.583, 0.211],
    [0.557, 0.103],
  ],
};
SH.cayKiz = {
  Index: F(0.185, 0.667, 0.471, -0.116),
  Middle: F(0.361, 0.869, 0.412, 0.113),
  Ring: F(0.62, 0.7, 0.38, -0.02),
  Little: F(0.42, 0.52, 0.28, -0.12),
  thumb: [
    [0.568, 0.209],
    [0.64, 0.296],
    [0.544, 0.304],
  ],
};
SH.typing = SH.soft; // typing = soft hands whose fingers keep tapping (see handsAt)
export const SHAPE_NAMES = Object.keys(SH);
// Parmaklar kendiliğinden oynamaz.
//   const SAPKA = elSekli('sapkaTutar', { Index: [p, i, d, açıklık], Middle: [...], Ring: [...], Little: [...], thumb: [[bük, kapa] x3] });      sonra  s: SAPKA
export function elSekli(ad, { thumb, ...L }) {
  const y = { thumb, tutus: 1 };
  for (const f of ['Index', 'Middle', 'Ring', 'Little']) {
    if (!L[f] || !thumb) throw new Error(`elSekli '${ad}': ${f} ya da thumb eksik`);
    y[f] = F(...L[f]);
  }
  if (SH[ad] && JSON.stringify(SH[ad]) !== JSON.stringify(y)) throw new Error(`elSekli: '${ad}' adında başka bir el şekli var`);
  if (!SH[ad]) SHAPE_NAMES.push(ad);
  SH[ad] = y;
  return ad;
}
const FINGERS = ['Index', 'Middle', 'Ring', 'Little'],
  JOINTS = ['Proximal', 'Intermediate', 'Distal'];
// per-finger life (a few degrees of independent drift, so no hand is ever frozen)
const hs = n => {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};
const nz = x => {
  const i = Math.floor(x),
    f = x - i,
    u = f * f * (3 - 2 * f);
  return (hs(i) * (1 - u) + hs(i + 1) * u) * 2 - 1;
};

// a closed fist: the thumb comes in front of the palm, then lies ACROSS the curled fingers (raw left-hand eulers per joint)
const WRAP = [
  [0.03, 0.44, -0.65],
  [-0.07, 0.84, 0.27],
  [-0.02, 1.03, 0.1],
];
for (const n of ['fist', 'point', 'shh', 'peace', 'pinky']) SH[n].wrap = 1;
function eulers(name, side, t, life) {
  // side: +1 left, -1 right
  const s = SH[name],
    nm = side > 0 ? 'left' : 'right',
    out = {};
  if (!s)
    throw new Error(`${side > 0 ? 'sol' : 'sağ'} el, ${t.toFixed(2)} sn: bilinmeyen el şekli: ${name} (olanlar: ${SHAPE_NAMES.join(' ')})`);
  FINGERS.forEach((f, fi) => {
    const d = s[f],
      drift = 1 + life * 0.35 * nz(t * 0.7 + fi * 3.1 + (side > 0 ? 0 : 9));
    JOINTS.forEach((j, k) => {
      out[nm + f + j] = [0, k === 0 ? -side * d.s : 0, -side * d.c[k] * drift - side * (life * 0.04 * nz(t * 0.9 + fi * 1.7 + k))];
    });
  });
  JOINTS.forEach((j, k) => {
    const [flex, adduct] = s.thumb[k],
      e = s.wrap ? WRAP[k] : [0.7 * flex, adduct, -0.7 * flex];
    out[nm + 'Thumb' + ['Metacarpal', 'Proximal', 'Distal'][k]] = side > 0 ? e : [e[0], -e[1], -e[2]];
  });
  return out;
}

// one side's finger bones at time t.  Free shapes (relaxed / soft / steeple...) get `life`; a steeple fidgets (fingers take turns curling).
export function handsAt(track, t, side, can = 1) {
  // can: parmakların kendiliğinden oynaması (nota.js)
  let i = 0;
  if (t <= track[0][0]) i = -1;
  else {
    while (i + 1 < track.length && track[i + 1][0] <= t) i++;
  }
  let A, B, w;
  if (i < 0) {
    A = B = track[0][1];
    w = 0;
  } else if (i >= track.length - 1) {
    A = B = track[track.length - 1][1];
    w = 0;
  } else {
    A = track[i][1];
    B = track[i + 1][1];
    w = EASE[track[i + 1][2] || 'sm']((t - track[i][0]) / (track[i + 1][0] - track[i][0]));
  }
  const calm = n =>
    (SH[n]?.tutus || n === 'cay' || n === 'cayYudum' || n === 'cayKiz' ? 0 : can) *
    (n === 'relaxed' || n === 'soft' || n === 'steeple' || n === 'palm' || n === 'typing' ? 1 : 0.25);
  const ea = eulers(A, side, t, calm(A)),
    eb = w > 0 ? eulers(B, side, t, calm(B)) : null;
  const out = {};
  for (const k in ea) {
    const a = ea[k],
      b = eb ? eb[k] : a;
    out[k] = [a[0] + (b[0] - a[0]) * w, a[1] + (b[1] - a[1]) * w, a[2] + (b[2] - a[2]) * w];
  }
  const isF = n => n === 'steeple' || n === 'typing';
  const fid = (isF(A) ? 1 - w : 0) + (isF(B) && w > 0 ? w : 0);
  if (fid > 0.01) {
    // fidget: the fingers take turns curling a little
    const nm = side > 0 ? 'left' : 'right';
    FINGERS.forEach((f, fi) =>
      JOINTS.forEach((j, k) => {
        const e = out[nm + f + j];
        e[2] +=
          -side *
          can *
          fid *
          0.22 *
          Math.max(0, Math.sin(t * (A === 'typing' || B === 'typing' ? 11 : 6.5) + fi * 1.9)) *
          (k === 0 ? 1 : 1.2);
      }),
    );
  }
  return out;
}
