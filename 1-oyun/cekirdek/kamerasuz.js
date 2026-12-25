// kamerasuz.js: kamerayı oturtur.  Gerçek kameranın ağırlığı vardır: birden hızlanmaz, birden durmaz.
//   const kamera = kameraSuz(t => ({ yer, hedef, fov, ... }), { sure });
// Kamera yerini ya da baktığı noktayı oyuncunun başından, kalçasından alıyorsa her adım ve nefes resme geçer.  Plan baştan sona örneklenir (60 Hz) ve bütün olarak süzülür:
//   1 yumuşatma      tau 0,6 sn; ileri ve geri aynı, gecikme yapmaz.  Bakış yön olarak ortalanır, yörüngede baş ortada kalır
//   2 ölü bölge      özne 0,6 derece, yer 3 cm, açı 0,3 derece kıpırdadıkça kamera durur
//   3 hız ve ivme    sınırı aşan yerde yumuşatma orada genişler
//   4 kadraj korunur özne kadrajdan çıkacaksa kamera biraz erken kalkar
//   5 kesme          her parça kendi başına süzülür (kesme: [sn, ...])
// Tasarlanmış hareket (yaklaşma, dönme) kalır, yalnız köşeleri yumuşar.  Bir ayarı değiştirmek için adıyla ver: { sure, tau: 0.4, dead: { aim: 0 } }.
// Bilerek yapılan vuruşu (müzikte kamera itmesi) süzgeçten SONRA ekle, yoksa silinir.
const AYAR = {
  hz: 60,
  tau: 0.6,
  oran: 9 / 16, // oran: filmin eni / boyu
  dead: { pos: 0.03, aim: 0.6, fov: 0.3 }, // m, derece, derece
  vel: { pos: 4.0, aim: 90, fov: 20 }, // m/sn, derece/sn, derece/sn
  acc: { pos: 4.0, aim: 150, fov: 40 },
  keep: 0.6,
  lead: 0.4,
  spread: 0.3,
  iters: 24, // özne kadrajın yarı eninin 0,6'sında kalır; en çok 0,4 sn erken kalkış; en geniş yumuşatma 0,3 sn
};
const D2R = Math.PI / 180;
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const sub = (a, b) => a.map((v, i) => v - b[i]),
  add = (a, b) => a.map((v, i) => v + b[i]),
  mul = (a, k) => a.map(v => v * k);
const len = a => Math.hypot(...a),
  dot = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0);
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  norm = a => mul(a, 1 / (len(a) || 1));
const merge = (a, b) => {
  const o = { ...a };
  for (const [k, v] of Object.entries(b || {})) o[k] = v && typeof v === 'object' && !Array.isArray(v) ? { ...(a[k] || {}), ...v } : v;
  return o;
};

// ---- 1 Gauss smoothing of rows x[i] (arrays of the same length), odd reflection at both ends (ends pinned, a straight trend runs on)
function gauss(x, sigmaN) {
  const n = x.length;
  if (sigmaN < 0.3 || n < 3) return x.map(v => v.slice());
  const R = Math.ceil(3 * sigmaN),
    w = [];
  let ws = 0;
  for (let k = -R; k <= R; k++) {
    const v = Math.exp(-0.5 * (k / sigmaN) ** 2);
    w.push(v);
    ws += v;
  }
  const at = i => {
    if (i < 0) {
      const j = Math.min(n - 1, -i);
      return x[0].map((v, d) => 2 * v - x[j][d]);
    }
    if (i >= n) {
      const j = Math.max(0, 2 * (n - 1) - i);
      return x[n - 1].map((v, d) => 2 * v - x[j][d]);
    }
    return x[i];
  };
  const out = [];
  for (let i = 0; i < n; i++) {
    const s = new Array(x[0].length).fill(0);
    for (let k = -R; k <= R; k++) {
      const v = at(i + k),
        wk = w[k + R];
      for (let d = 0; d < s.length; d++) s[d] += wk * v[d];
    }
    out.push(s.map(v => v / ws));
  }
  return out;
}
// ---- 2 dead zone: backlash (the output moves only when the input leaves a ball of radius r[i] round it), forward and backward, averaged (no lag)
function backlash(x, r) {
  const run = idx => {
    const y = new Array(x.length);
    let c = x[idx[0]].slice();
    for (const i of idx) {
      const dv = sub(x[i], c),
        l = len(dv);
      if (l > r[i]) c = add(c, mul(dv, (l - r[i]) / l));
      y[i] = c.slice();
    }
    return y;
  };
  const idx = [...x.keys()],
    f = run(idx),
    b = run(idx.slice().reverse());
  return f.map((v, i) => v.map((u, d) => 0.5 * (u + b[i][d])));
}
// ---- 3 speed / acceleration of rows x (position: metres; the aim as unit DIRECTIONS: radians, the lens's real turn), as a share of the limits v, a (0 = no limit)
const slew = (x, i, dt) => (len(sub(x[i + 1], x[i - 1])) * 0.5) / dt,
  bend = (x, i, dt) => len(add(sub(x[i + 1], x[i]), sub(x[i - 1], x[i]))) / (dt * dt);
const ratios = (x, dt, v, a) =>
  x.map((_, i) => (i < 1 || i > x.length - 2 ? 0 : Math.max(v > 0 ? slew(x, i, dt) / v : 0, a > 0 ? bend(x, i, dt) / a : 0)));
const top = q => q.reduce((m, v) => Math.max(m, v), 0);
// Gauss smoothing with its own width at every row (sigma[i] rows), odd reflection at both ends like gauss()
const wide = (n, i, sg, f) => {
  const R = Math.ceil(3 * sg),
    st = Math.max(1, Math.floor(sg / 6));
  let ws = 0;
  for (let k = -Math.floor(R / st) * st; k <= R; k += st) {
    const w = Math.exp(-0.5 * (k / sg) ** 2);
    ws += w;
    f(i + k, w);
  }
  return ws;
};
const odd = (x, j) => {
  const n = x.length;
  if (j < 0) {
    const q = x[Math.min(n - 1, -j)];
    return x[0].map((v, d) => 2 * v - q[d]);
  }
  if (j >= n) {
    const q = x[Math.max(0, 2 * (n - 1) - j)];
    return x[n - 1].map((v, d) => 2 * v - q[d]);
  }
  return x[j];
};
const gaussW = (x, sg) =>
  x.map((v0, i) => {
    const s = v0.map(() => 0),
      ws = wide(x.length, i, sg[i], (j, w) => {
        const v = odd(x, j);
        for (let d = 0; d < s.length; d++) s[d] += w * v[d];
      });
    return s.map(v => v / ws);
  });
// the aim: the mean BEARING of the raw aim points of the window seen from where the FILTERED lens stands.  On an orbit the head stays centred however much the path is eased;
//   an aim point that goes from a far actor to a near head counts by its direction, not by its metres
const bearing = (a, p, sg) =>
  p.map((q, i) => {
    const s = [0, 0, 0];
    wide(p.length, i, sg[i], (j, w) => {
      const v = norm(sub(odd(a, j), q));
      s[0] += w * v[0];
      s[1] += w * v[1];
      s[2] += w * v[2];
    });
    return norm(s);
  });
// smoothing a curved path cuts its corners (an orbit would come ~15 % closer): the lens-to-aim distance, smoothed with the same weights, is put back
const radius = (p, a, d) =>
  p.map((v, i) => {
    const w = sub(v, a[i]),
      l = len(w);
    return l > 1e-6 ? add(a[i], mul(w, d[i][0] / l)) : v;
  });
// ---- 4 the framing is kept.  A move spread evenly in time leaves early AND arrives late, and late means an empty picture when the subject is close.  delta(t) = how far the
//      filtered camera (position + aim, as one) must run AHEAD so that the raw aim point, what the shot frames, is within keep x half the picture's width of its centre;
//      0 where it already is.  It grows and falls gently (0.2 s per s), so the move simply starts earlier and keeps its curve.  0 at the shot's first and last frame.
function advance(R, raw, dt, o) {
  const n = R.p.length,
    J = Math.round(o.lead / dt),
    need = new Array(n).fill(0),
    ease = 0.2;
  const off = (i, j) => Math.acos(clamp(dot(R.u[j], norm(sub(raw.a[i], R.p[j]))), -1, 1)),
    half = i => Math.atan(o.keep * Math.tan((raw.fov[i] * D2R) / 2) * o.oran);
  if (J > 0)
    for (let i = 0; i < n; i++) {
      const w = half(i) * 0.9;
      let bj = i,
        b = off(i, i);
      for (let j = i + 1; b > w && j <= Math.min(n - 1, i + J); j++) {
        const x = off(i, j);
        if (x < b) {
          b = x;
          bj = j;
        }
      }
      need[i] = bj - i;
    }
  const e = need.slice();
  for (let i = 1; i < n; i++) e[i] = Math.max(e[i], e[i - 1] - ease);
  for (let i = n - 2; i >= 0; i--) e[i] = Math.max(e[i], e[i + 1] - ease);
  const sh = gauss(
      e.map(v => [v]),
      0.2 / dt,
    ).map((v, i) => clamp(v[0], 0, Math.min(i, n - 1 - i))),
    at = (x, k) => {
      const i = clamp(Math.floor(k), 0, n - 2),
        f = k - i;
      return x[i].map((v, d) => v + f * (x[i + 1][d] - v));
    };
  const out = {};
  for (const k of Object.keys(R)) out[k] = R[k].map((_, i) => at(R[k], i + sh[i]));
  out.u = out.u.map(norm);
  let frame = 0;
  for (let i = 0; i < n; i++)
    frame = Math.max(
      frame,
      Math.tan(Math.min(1.5, Math.acos(clamp(dot(out.u[i], norm(sub(raw.a[i], out.p[i]))), -1, 1)))) /
        (Math.tan((raw.fov[i] * D2R) / 2) * o.oran),
    );
  return { ...out, lead: top(sh) * dt, frame };
}

function filterShot(rawCam, s, o) {
  const t0 = s.t0,
    t1 = s.t1,
    n = Math.max(3, Math.ceil((t1 - t0) * o.hz) + 1),
    dt = (t1 - t0) / (n - 1);
  const T = i => Math.min(t0 + i * dt, t1 - 1e-4),
    smp = [...Array(n).keys()].map(i => rawCam(T(i)));
  const raw = { p: smp.map(c => c.pos.slice()), a: smp.map(c => c.target.slice()), fov: smp.map(c => c.fov ?? 40) };
  raw.d = raw.p.map((p, i) => [Math.max(0.05, len(sub(raw.a[i], p)))]);
  const s0 = o.tau / 2 / dt,
    G2 = x => gauss(x, s0 * 0.7),
    dz = (x, r) => (r > 0 ? backlash(x, new Array(n).fill(r)) : x),
    F = raw.fov.map(f => [f]),
    Ro = smp.map(c => [c.roll ?? 0]);
  const lim = [
    ['p', o.vel.pos, o.acc.pos],
    ['u', o.vel.aim * D2R, o.acc.aim * D2R],
    ['f', o.vel.fov, o.acc.fov],
  ];
  // one kernel width per moment for position, aim, fov, roll (they stay in step); wider only where a limit is broken, up to `spread` s
  const run = sg => {
    const a = gaussW(raw.a, sg),
      d = gaussW(raw.d, sg),
      p = G2(dz(radius(gaussW(raw.p, sg), a, d), o.dead.pos)),
      u = G2(dz(bearing(raw.a, p, sg), o.dead.aim * D2R).map(norm)).map(norm);
    return { p, u, d: G2(d), f: G2(dz(gaussW(F, sg), o.dead.fov)), r: G2(gaussW(Ro, sg)) };
  };
  let sg = new Array(n).fill(s0),
    R = run(sg);
  const smax = Math.max(s0, o.spread / dt);
  for (let it = 0; it < o.iters; it++) {
    const q = lim.map(([k, v, a]) => ratios(R[k], dt, v, a)).reduce((m, r) => m.map((x, i) => Math.max(x, r[i])));
    if (top(q) <= 1.02) break;
    const reach = Math.round(0.15 / dt),
      up = q.map((_, i) => {
        let m = 1;
        for (let j = Math.max(0, i - reach); j <= Math.min(n - 1, i + reach); j++) m = Math.max(m, q[j]);
        return [Math.min(1.4, Math.sqrt(m))];
      });
    const g = gauss(up, 0.1 / dt),
      nx = sg.map((v, i) => Math.min(smax, v * g[i][0]));
    if (nx.every((v, i) => v - sg[i] < 0.02)) break;
    sg = nx;
    R = run(sg);
  }
  const L = advance(R, raw, dt, o),
    worst = ([k, v, ac]) => top(ratios(L[k], dt, v, ac));
  return {
    t0,
    t1,
    n,
    dt,
    pos: L.p,
    target: L.p.map((v, i) => add(v, mul(L.u[i], Math.max(0.05, L.d[i][0])))),
    fov: L.f.map(v => v[0]),
    roll: L.r.map(v => v[0]),
    worst: { pos: worst(lim[0]), aim: worst(lim[1]), fov: worst(lim[2]) },
    lead: L.lead,
    frame: L.frame,
  };
}
// Catmull-Rom on the table (C1: no velocity kink between the 60 Hz samples)
const cr = (tab, key, u) => {
  const n = tab[key].length,
    i = clamp(Math.floor(u), 0, n - 2),
    f = u - i,
    g = j => tab[key][clamp(j, 0, n - 1)];
  const one = (a, b, c, d) => b + 0.5 * f * (c - a + f * (2 * a - 5 * b + 4 * c - d + f * (3 * (b - c) + d - a)));
  const a = g(i - 1),
    b = g(i),
    c = g(i + 1),
    d = g(i + 2);
  return Array.isArray(b) ? b.map((_, k) => one(a[k], b[k], c[k], d[k])) : one(a, b, c, d);
};

export function kameraSuz(kamera, { sure, kesme = [], ...ayar }) {
  if (!(sure > 0)) throw new Error('kameraSuz: sure ver (sn)');
  const o = merge(AYAR, ayar),
    ham = t => {
      const c = kamera(t);
      if (!c.yer || !c.hedef) throw new Error('kameraSuz: kamera yer ve hedef vermeli (don ile dönen kamera süzülmez)');
      return { pos: c.yer, target: c.hedef, fov: c.fov };
    };
  const sinir = [0, ...[...kesme].filter(t => t > 0 && t < sure).sort((a, b) => a - b), sure],
    tablo = new Map(),
    al = i => {
      if (!tablo.has(i)) tablo.set(i, filterShot(ham, { t0: sinir[i], t1: sinir[i + 1] }, o));
      return tablo.get(i);
    };
  return t => {
    let i = 0;
    while (i < sinir.length - 2 && t >= sinir[i + 1] - 1e-6) i++;
    const s = al(i),
      u = (clamp(t, s.t0, s.t1) - s.t0) / s.dt;
    return { ...kamera(t), yer: cr(s, 'pos', u), hedef: cr(s, 'target', u), fov: cr(s, 'fov', u) };
  };
}
