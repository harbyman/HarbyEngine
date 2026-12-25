// yuzey.js: modelin köşelerinden bir kez hesaplanan yüzey bilgisi.
import * as THREE from 'three';

// Sert parçanın kırık yüzeylerini yumuşatır: aynı yerdeki köşelerin yüzey yönü, ortalamalarına k kadar yaklaşır.
export function yumusat(geo, k) {
  const P = geo.attributes.position,
    N = geo.attributes.normal,
    n = P.count,
    top = new Map(),
    yer = new Array(n),
    B = new Float32Array(n * 3),
    v = new THREE.Vector3(),
    o = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    const a = `${Math.round(P.getX(i) * 2e4)},${Math.round(P.getY(i) * 2e4)},${Math.round(P.getZ(i) * 2e4)}`;
    let t = top.get(a);
    if (!t) top.set(a, (t = [0, 0, 0]));
    t[0] += N.getX(i);
    t[1] += N.getY(i);
    t[2] += N.getZ(i);
    yer[i] = t;
  }
  for (let i = 0; i < n; i++) {
    o.set(...yer[i]).normalize();
    v.fromBufferAttribute(N, i)
      .lerp(o, k)
      .normalize()
      .toArray(B, i * 3);
  }
  return new THREE.BufferAttribute(B, 3);
}

// Dokunun bir uv birimi kumaşta kaç metre: üçgenlerin gerçek alanı / uv alanı.   L: aynı malzemeyi taşıyan parçaların geometrileri
export function uvMetre(L) {
  let a3 = 0,
    a2 = 0;
  const a = new THREE.Vector3(),
    b = new THREE.Vector3(),
    c = new THREE.Vector3();
  for (const g of L) {
    const P = g.attributes.position,
      U = g.attributes.uv,
      I = g.index;
    if (!U) continue;
    const n = (I ? I.count : P.count) / 3,
      adim = Math.max(1, Math.floor(n / 6000));
    for (let t = 0; t < n; t += adim) {
      const [i, j, k] = [0, 1, 2].map(q => (I ? I.getX(t * 3 + q) : t * 3 + q));
      a.fromBufferAttribute(P, i);
      b.fromBufferAttribute(P, j).sub(a);
      c.fromBufferAttribute(P, k).sub(a);
      a3 += b.cross(c).length() / 2;
      const u = U.getX(i),
        v = U.getY(i);
      a2 += Math.abs((U.getX(j) - u) * (U.getY(k) - v) - (U.getX(k) - u) * (U.getY(j) - v)) / 2;
    }
  }
  return a2 > 1e-9 ? Math.sqrt(a3 / a2) : 1;
}

// Köşe başına 0..1: yüzey uzun bir silindir gibi mi (kol, bacak: 1) yoksa yuvarlak mı (omuz, diz: 0)?  Parlama uzun silindirde kısılır, yoksa kol boyu beyaz çizgi olur.
// Ekrandaki türevden bakılmaz: türev üçgen içinde sabittir, parlama üçgen üçgen yanar.  Yüzeyin iki ana eğriliğinin oranı, çevresi ~2,5 cm yumuşatılmış (Rusinkiewicz 2004).
//   P, N: köşe yerleri ve yönleri (Float32Array)      I: üçgenler      araliklar: [[bas, say], ...] yalnız bu üçgenler      pay: parlamanın payı (malzeme.js PARLAMA)
export function uzunluk(P, N, I, araliklar, pay = 1, YARI = 0.025) {
  const n = P.length / 3,
    o = new Uint8Array(n),
    no = new Int32Array(n).fill(-1),
    K = new Map(),
    kose = [];
  let m = 0;
  for (const [, s] of araliklar) m += s;
  const T = new Int32Array(m);
  let q = 0;
  // aynı yerdeki köşeler tek köşe sayılır (uv dikişi parlamayı bölmesin)
  for (const [b, s] of araliklar)
    for (let i = b; i < b + s; i++) {
      const v = I[i];
      if (no[v] < 0) {
        const k =
          Math.round(P[v * 3] * 8e3) +
          32768 +
          (Math.round(P[v * 3 + 1] * 8e3) + 32768) * 65536 +
          (Math.round(P[v * 3 + 2] * 8e3) + 32768) * 4294967296;
        let j = K.get(k);
        if (j === undefined) {
          j = kose.length;
          K.set(k, j);
          kose.push(v);
        }
        no[v] = j;
      }
      T[q++] = no[v];
    }
  const w = kose.length,
    nt = m / 3,
    X = new Float32Array(w * 3),
    D = new Float32Array(w * 3);
  for (let j = 0; j < w; j++) for (let k = 0; k < 3; k++) X[j * 3 + k] = P[kose[j] * 3 + k];
  for (let v = 0; v < n; v++) if (no[v] >= 0) for (let k = 0; k < 3; k++) D[no[v] * 3 + k] += N[v * 3 + k];
  for (let j = 0; j < w; j++) {
    const l = Math.hypot(D[j * 3], D[j * 3 + 1], D[j * 3 + 2]) || 1;
    for (let k = 0; k < 3; k++) D[j * 3 + k] /= l;
  }
  // üçgen başına eğrilik (3B simetrik gerey, 6 sayı) alanla ağırlıklı köşelere dağılır
  let A = new Float32Array(w * 7),
    kenar = 0;
  const e = [0, 0, 0],
    u = [0, 0, 0],
    f = [0, 0, 0];
  for (let t = 0; t < nt; t++) {
    const a = T[t * 3],
      b = T[t * 3 + 1],
      c = T[t * 3 + 2];
    if (a === b || b === c || a === c) continue;
    for (let k = 0; k < 3; k++) {
      u[k] = X[b * 3 + k] - X[a * 3 + k];
      e[k] = X[c * 3 + k] - X[a * 3 + k];
    }
    f[0] = u[1] * e[2] - u[2] * e[1];
    f[1] = u[2] * e[0] - u[0] * e[2];
    f[2] = u[0] * e[1] - u[1] * e[0];
    const al = Math.hypot(...f),
      l = Math.hypot(...u);
    if (al < 1e-10 || l < 1e-7) continue;
    kenar += l;
    for (let k = 0; k < 3; k++) {
      u[k] /= l;
      f[k] /= al;
    }
    const vx = f[1] * u[2] - f[2] * u[1],
      vy = f[2] * u[0] - f[0] * u[2],
      vz = f[0] * u[1] - f[1] * u[0];
    let sA = 0,
      sB = 0,
      sC = 0,
      r0 = 0,
      r1 = 0,
      r2 = 0;
    for (let k = 0; k < 3; k++) {
      const i = T[t * 3 + k] * 3,
        j = T[t * 3 + ((k + 1) % 3)] * 3,
        ex = X[j] - X[i],
        ey = X[j + 1] - X[i + 1],
        ez = X[j + 2] - X[i + 2],
        dx = D[j] - D[i],
        dy = D[j + 1] - D[i + 1],
        dz = D[j + 2] - D[i + 2],
        eu = ex * u[0] + ey * u[1] + ez * u[2],
        ev = ex * vx + ey * vy + ez * vz,
        du = dx * u[0] + dy * u[1] + dz * u[2],
        dv = dx * vx + dy * vy + dz * vz;
      sA += eu * eu;
      sB += eu * ev;
      sC += ev * ev;
      r0 += du * eu;
      r1 += du * ev + dv * eu;
      r2 += dv * ev;
    }
    const O = sA + sC,
      det = sA * (O * sC - sB * sB) - sB * sB * sC;
    if (!(Math.abs(det) > 1e-26)) continue;
    const a0 = (r0 * (O * sC - sB * sB) - sB * (r1 * sC - sB * r2)) / det,
      b0 = (sA * (r1 * sC - sB * r2) - r0 * sB * sC) / det,
      c0 = (sA * (O * r2 - sB * r1) - sB * sB * r2 + r0 * sB * sB) / det,
      U = u,
      Vv = [vx, vy, vz],
      g = (i, j) => a0 * U[i] * U[j] + b0 * (U[i] * Vv[j] + Vv[i] * U[j]) + c0 * Vv[i] * Vv[j],
      S = [g(0, 0), g(1, 1), g(2, 2), g(0, 1), g(0, 2), g(1, 2)];
    for (const i of [a, b, c]) {
      for (let k = 0; k < 6; k++) A[i * 7 + k] += S[k] * al;
      A[i * 7 + 6] += al;
    }
  }
  for (let j = 0; j < w; j++) {
    const g = A[j * 7 + 6] || 1;
    for (let k = 0; k < 6; k++) A[j * 7 + k] /= g;
    A[j * 7 + 6] = 1;
  }
  // komşularla ortalama: her kenar bir kez, iki yöne
  const cift = new Set(),
    E = [];
  for (let t = 0; t < nt; t++)
    for (let k = 0; k < 3; k++) {
      const i = T[t * 3 + k],
        j = T[t * 3 + ((k + 1) % 3)];
      if (i === j) continue;
      const h = i < j ? i * w + j : j * w + i;
      if (!cift.has(h)) {
        cift.add(h);
        E.push(i, j);
      }
    }
  const kn = Int32Array.from(E),
    ke = kn.length;
  const ort = kenar / Math.max(1, nt),
    tur = Math.max(2, Math.min(40, Math.round(1.5 * (YARI / Math.max(ort, 1e-4)) ** 2)));
  let B = new Float32Array(w * 7);
  for (let r = 0; r < tur; r++) {
    B.set(A);
    for (let q = 0; q < ke; q += 2) {
      const i = kn[q] * 7,
        j = kn[q + 1] * 7;
      B[i] += A[j];
      B[j] += A[i];
      B[i + 1] += A[j + 1];
      B[j + 1] += A[i + 1];
      B[i + 2] += A[j + 2];
      B[j + 2] += A[i + 2];
      B[i + 3] += A[j + 3];
      B[j + 3] += A[i + 3];
      B[i + 4] += A[j + 4];
      B[j + 4] += A[i + 4];
      B[i + 5] += A[j + 5];
      B[j + 5] += A[i + 5];
      B[i + 6] += A[j + 6];
      B[j + 6] += A[i + 6];
    }
    for (let z = 0; z < w * 7; z += 7) {
      const g = 1 / (B[z + 6] || 1);
      B[z] *= g;
      B[z + 1] *= g;
      B[z + 2] *= g;
      B[z + 3] *= g;
      B[z + 4] *= g;
      B[z + 5] *= g;
      B[z + 6] = 1;
    }
    [A, B] = [B, A];
  }
  let s = new Float32Array(w * 2),
    s2 = new Float32Array(w * 2);
  const K0 = 0.5; // K0 (1/m): neredeyse düz yüzeyde oran gürültü olmasın
  for (let j = 0; j < w; j++) {
    const z = j * 7,
      x = D[j * 3],
      y = D[j * 3 + 1],
      c = D[j * 3 + 2],
      ax = Math.abs(x) < 0.8 ? 1 : 0,
      ay = 1 - ax,
      d = ax * x + ay * y;
    let tx = ax - d * x,
      ty = ay - d * y,
      tz = -d * c;
    const l = Math.hypot(tx, ty, tz) || 1;
    tx /= l;
    ty /= l;
    tz /= l;
    const bx = y * tz - c * ty,
      by = c * tx - x * tz,
      bz = x * ty - y * tx;
    const M = (a1, a2, a3, b1, b2, b3) =>
        A[z] * a1 * b1 +
        A[z + 1] * a2 * b2 +
        A[z + 2] * a3 * b3 +
        A[z + 3] * (a1 * b2 + a2 * b1) +
        A[z + 4] * (a1 * b3 + a3 * b1) +
        A[z + 5] * (a2 * b3 + a3 * b2),
      m1 = M(tx, ty, tz, tx, ty, tz),
      m2 = M(bx, by, bz, bx, by, bz),
      m3 = M(tx, ty, tz, bx, by, bz),
      tr = (m1 + m2) / 2,
      dq = Math.hypot((m1 - m2) / 2, m3),
      k1 = Math.abs(tr + dq),
      k2 = Math.abs(tr - dq),
      r = Math.max(0, Math.min(1, ((Math.min(k1, k2) + K0) / (Math.max(k1, k2) + K0) - 0.12) / 0.33));
    s[j * 2] = 1 - r * r * (3 - 2 * r);
    s[j * 2 + 1] = 1;
  }
  for (let r = 0; r < Math.min(12, tur); r++) {
    s2.set(s);
    for (let q = 0; q < ke; q += 2) {
      const i = kn[q] * 2,
        j = kn[q + 1] * 2;
      s2[i] += s[j];
      s2[j] += s[i];
      s2[i + 1] += s[j + 1];
      s2[j + 1] += s[i + 1];
    }
    for (let j = 0; j < w * 2; j += 2) {
      s2[j] /= s2[j + 1];
      s2[j + 1] = 1;
    }
    [s, s2] = [s2, s];
  }
  for (let v = 0; v < n; v++) if (no[v] >= 0) o[v] = Math.round(255 * (1 - pay * (1 - Math.max(0, Math.min(1, s[no[v] * 2] || 0)))));
  return o;
}
