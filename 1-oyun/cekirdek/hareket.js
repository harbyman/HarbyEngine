// hareket.js: yaylar, kanallar, temas izleri.
// motion.js: the animator.  Keys say WHERE and WHEN; the body arrives through springs, so the eyes lead the head, the head leads the chest, the chest leads the hips, and nothing stops dead.
//   Ch    a scalar / vector channel: keys [t, value, d, ease]: from t the target travels (minimum jerk) to value in d seconds; a second-order spring (f Hz, z damping, r response) follows it.
//   Track a contact track (hands, feet): keys { t, d, at(ctx) -> state, ... } blended in space with an arc; `over` = goes past and comes back.
export const HZ = 60;
export const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
export const lerp = (a, b, u) => a + (b - a) * u;
export const mj = u => {
  u = clamp(u);
  return u * u * u * (10 + u * (-15 + 6 * u));
};
export const sm = u => {
  u = clamp(u);
  return u * u * (3 - 2 * u);
};
export const EASE = {
  mj,
  lin: u => clamp(u),
  in: u => {
    u = clamp(u);
    return u * u * (1.6 - 0.6 * u);
  },
  out: u => {
    u = 1 - clamp(u);
    return 1 - u * u * u;
  },
  over: u =>
    u <= 0
      ? 0
      : u < 0.14
        ? -0.05 * mj(u / 0.14)
        : u < 0.62
          ? lerp(-0.05, 1.09, mj((u - 0.14) / 0.48))
          : lerp(1.09, 1, mj((u - 0.62) / 0.38)),
  snap: u => (u <= 0 ? 0 : u < 0.55 ? 1.07 * EASE.out(u / 0.55) : lerp(1.07, 1, mj((u - 0.55) / 0.45))),
};
const h1 = n => {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};
export const noise = (x, seed = 0) => {
  const i = Math.floor(x),
    f = x - i,
    u = f * f * f * (10 + f * (-15 + 6 * f));
  return 2 * lerp(h1(i + seed * 57.3), h1(i + 1 + seed * 57.3), u) - 1;
};
export class Spring {
  // y'' from (x, x'); r = 0 slow start, 1 follows at once, > 1 overshoots, < 0 winds up first
  constructor(f, z = 1, r = 0, n = 1) {
    this.n = n;
    this.set(f, z, r);
    this.y = null;
  }
  set(f, z, r) {
    this.k1 = z / (Math.PI * f);
    this.k2 = 1 / (2 * Math.PI * f) ** 2;
    this.k3 = (r * z) / (2 * Math.PI * f);
  }
  step(x, dt = 1 / HZ) {
    if (!this.y) {
      this.y = [...x];
      this.v = x.map(() => 0);
      this.px = [...x];
      return this.y;
    }
    const k2 = Math.max(this.k2, (dt * dt) / 2 + (dt * this.k1) / 2, dt * this.k1);
    for (let i = 0; i < x.length; i++) {
      const xd = (x[i] - this.px[i]) / dt;
      this.px[i] = x[i];
      this.y[i] += dt * this.v[i];
      this.v[i] += (dt * (x[i] + this.k3 * xd - this.y[i] - this.k1 * this.v[i])) / k2;
    }
    return this.y;
  }
}
export class Ch {
  constructor(keys, { f = 2.4, z = 0.85, r = 0 } = {}) {
    this.vec = Array.isArray(keys[0][1]);
    this.K = [];
    for (const [t, v, d = 0.35, e = 'mj'] of [...keys].sort((a, b) => a[0] - b[0])) {
      const to = this.vec ? v : [v];
      this.K.push({ t, to, d: Math.max(d, 1e-3), e: EASE[e], from: this.K.length ? this.target(t) : to });
    }
    this.sp = f ? new Spring(f, z, r) : null;
  }
  target(t) {
    let k = this.K[0];
    for (const q of this.K) {
      if (q.t > t) break;
      k = q;
    }
    const u = k.e((t - k.t) / k.d);
    return k.to.map((b, i) => k.from[i] + (b - k.from[i]) * u);
  }
  step(t) {
    const x = this.target(t),
      y = this.sp ? this.sp.step(x) : x;
    return this.vec ? [...y] : y[0];
  }
}
// blended contact states: the state is { p:[x,y,z], q:Quaternion, pole:[..], lag } (hands) or { x, z, y, yaw, phi } (feet); mix(a, b, u) is given by the caller
export class Track {
  constructor(keys) {
    this.K = [...keys].sort((a, b) => a.t - b.t).map(k => ({ d: 0.35, e: 'mj', ...k }));
  }
  active(t) {
    let i = 0;
    while (i + 1 < this.K.length && this.K[i + 1].t <= t) i++;
    return i;
  }
  state(t, ctx, mix, i = this.active(t)) {
    const k = this.K[i],
      u = i === 0 ? 1 : (t - k.t) / k.d,
      b = k.at(ctx, t);
    if (u >= 1) return b;
    const a = this.state(t, ctx, mix, i - 1);
    return mix(a, b, EASE[k.e](u), clamp(u), k);
  }
}
