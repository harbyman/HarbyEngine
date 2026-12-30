// kumas.mjs: gerçek kumaş.  Modelde Kum_<sütun>_<sıra> düğümleri varsa (etek ızgarası, kalçanın çocukları) yerlerini ve dönüşlerini bu hesap verir; yay zincirine gerek kalmaz.
//   Yöntem: XPBD.  Noktalar arası dört bağ: boy (uzamaz), en (pile: açılır, kolay toplanır), çapraz (kaymaya direnç), bükülme (kıvrımın iriliği).  İlk iki sıra kemere dikilidir.
//   Bacak: kalçadan dize daralan kapsül; leğen: iki kalça eklemi arası kapsül.  engel: düzlem ve kutu (cekirdek.mjs ile aynı biçim).
//   const k = kumasKur(govde, { engel });  k.topla() her adım;  k.kos({ ruzgar }) -> { dugum: [Object3D], adim: Float64Array(adım × nokta × 7) }  (kalçanın uzayında yer 3 + dönüş 4)
import * as THREE from 'three';
import { KALIN } from './etek.mjs';
export const KUMAS = { dikili: 2, alt: 10, cekim: 9.8, hava: 1.6, enAc: 2500, enKapa: 150, capraz: 260, bukBoy: 110, bukEn: 35, bicim: [600, 60], pay: 0.011, payUst: 0.012, kalkis: 0.4, izle: 6, itme: 0.005, dip: 1, hiz: 5, surtunme: 0.25, hazirlik: 1.6, dinlenme: 1.6 };
const HZ = 60, V = () => new THREE.Vector3();

export function kumasKur(govde, { engel = [], ayar = {} } = {}) {
  const h = govde.vrm.humanoid, kalca = h.getRawBoneNode('hips'), A = { ...KUMAS, ...govde.ayar?.kumas, ...ayar }, dugum = [];
  let NA = 0, NR = 0;
  for (const o of kalca.children) { const m = /^Kum_(\d+)_(\d+)$/.exec(o.name); if (m) { NA = Math.max(NA, +m[1] + 1); NR = Math.max(NR, +m[2] + 1); } }
  if (!NA) return null;
  for (const o of kalca.children) { const m = /^Kum_(\d+)_(\d+)$/.exec(o.name); if (m) dugum[+m[2] * NA + +m[1]] = o; }
  const n = NA * NR, X0 = new Float64Array(n * 3), Q0 = dugum.map(o => o.quaternion.clone()), no = (a, r) => r * NA + ((a + NA) % NA);
  dugum.forEach((o, i) => o.position.toArray(X0, i * 3));
  const uz = (i, j) => Math.hypot(X0[i * 3] - X0[j * 3], X0[i * 3 + 1] - X0[j * 3 + 1], X0[i * 3 + 2] - X0[j * 3 + 2]), B = [];
  const bag = (i, j, ac, kapa = ac) => { if (i >= A.dikili * NA || j >= A.dikili * NA) B.push([i, j, uz(i, j), ac, kapa]); };
  for (let r = 0; r < NR; r++) for (let a = 0; a < NA; a++) {
    if (r) { bag(no(a, r), no(a, r - 1), Infinity); bag(no(a, r), no(a + 1, r - 1), A.capraz); bag(no(a + 1, r), no(a, r - 1), A.capraz); }
    bag(no(a, r), no(a + 1, r), A.enAc, A.enKapa);
    if (r > 1) bag(no(a, r), no(a, r - 2), A.bukBoy);
    bag(no(a, r), no(a + 2, r), A.bukEn);
  }
  const BAC = ['left', 'right'].map(s => ({ u: h.getRawBoneNode(s + 'UpperLeg'), d: h.getRawBoneNode(s + 'LowerLeg') })), BAG0 = BAC.map(b => { const t = b.d.position.clone().applyQuaternion(b.u.quaternion); return t; });
  const cerceve = (P, a, r, m) => { const L = no(a - 1, r) * 3, R = no(a + 1, r) * 3, U = no(a, Math.max(0, r - 1)) * 3, D = no(a, Math.min(NR - 1, r + 1)) * 3, x = V().set(P[R] - P[L], P[R + 1] - P[L + 1], P[R + 2] - P[L + 2]), y = V().set(P[U] - P[D], P[U + 1] - P[D + 1], P[U + 2] - P[D + 2]).normalize(), z = V().crossVectors(x, y).normalize(); return m.makeBasis(V().crossVectors(y, z), y, z); };
  const F0 = dugum.map((_, i) => cerceve(X0, i % NA, (i / NA) | 0, new THREE.Matrix4()).transpose());
  // izleme payı: ön kumaş kalkan bacakla birlikte döner, yan az, arka yalnız bacak geriye giderken; kemerin hemen altında pay sıfırdan başlar
  const yum = (a, b, x) => { const u = Math.max(0, Math.min(1, (x - a) / (b - a))); return u * u * (3 - 2 * u); }, kq = new THREE.Quaternion().copy(Q0[0]).invert(), PAYI = Array.from({ length: n }, (_, i) => { const v = V().fromArray(X0, i * 3).applyQuaternion(kq), l = Math.hypot(v.x, v.z), z = v.z / l, t = yum(A.dikili - 1.5, A.dikili + 1, (i / NA) | 0), sol = yum(-0.05, 0.05, v.x); return { on: yum(-0.35, 0.65, z) * t, geri: yum(-0.4, 0.8, -z) * t, w: [sol, 1 - sol] }; });
  const G = [], _w = V(), _q = new THREE.Quaternion(), _s = V();
  return {
    dugum,
    topla() { govde.dis.updateMatrixWorld(true); kalca.matrixWorld.decompose(_w, _q, _s); G.push({ m: kalca.matrixWorld.clone(), y: _w.clone(), q: _q.clone(), H: BAC.map(b => V().setFromMatrixPosition(b.u.matrixWorld)), K: BAC.map(b => V().setFromMatrixPosition(b.d.matrixWorld)) }); },
    kos({ ruzgar = () => [0, 0, 0] } = {}) {
      const P = new Float64Array(n * 3), E = new Float64Array(n * 3), S = new Float64Array(n * 3), dt = 1 / HZ / A.alt, son = new Float64Array(G.length * n * 7), alfa = B.map(b => [b[3] === Infinity ? 0 : 1 / b[3] / dt / dt, b[4] === Infinity ? 0 : 1 / b[4] / dt / dt]), sabit = A.dikili * NA;
      const bicim = Array.from({ length: NR }, (_, r) => { const t = Math.max(0, (r - A.dikili) / (NR - 1 - A.dikili)); return A.bicim[0] * Math.pow(A.bicim[1] / A.bicim[0], Math.sqrt(t)) * dt * dt; });
      const hedef = (m, i, o) => { const e = m.elements, x = X0[i * 3], y = X0[i * 3 + 1], z = X0[i * 3 + 2]; for (let r = 0; r < 3; r++) o[i * 3 + r] = e[r] * x + e[4 + r] * y + e[8 + r] * z + e[12 + r]; };
      const kap = [0, 1, 2, 3].map(() => [0, 0, 0, 0, 0, 0]), C = new Float64Array(n * 3), m = new THREE.Matrix4();
      const it = (k, x, y, z, d, sx, sy, sz) => { d = Math.min(d, A.itme); P[k] += x * d; P[k + 1] += y * d; P[k + 2] += z * d; // itme + sürtünme (yüzeyin kendi yolu düşülür)
        const vx = P[k] - E[k] - sx, vy = P[k + 1] - E[k + 1] - sy, vz = P[k + 2] - E[k + 2] - sz, vn = vx * x + vy * y + vz * z, f = A.surtunme * Math.min(1, d / 1e-4); P[k] -= (vx - vn * x) * f; P[k + 1] -= (vy - vn * y) * f; P[k + 2] -= (vz - vn * z) * f; };
      // öndeki kumaş uyluğun önünde kalır: bacak karna kalkınca altından kaçamaz.  onF: uyluğun ön yüzünün yönü
      const onde = Array.from({ length: NA }, (_, a) => { const i = no(a, NR - 1) * 3, y = [0, 0, 0], v = V().set(X0[i], X0[i + 1], X0[i + 2]).applyQuaternion(Q0[0].clone().invert()); return v.z / Math.hypot(v.x, v.z) > 0.3 ? Math.sign(v.x) || 1 : 0; }), onF = [V(), V()];
      function carp(o) {
        const X = V().set(1, 0, 0).transformDirection(m); for (let c = 0; c < 2; c++) onF[c].set(kap[c][3] - kap[c][0], kap[c][4] - kap[c][1], kap[c][5] - kap[c][2]).cross(X).normalize();
        for (let i = sabit; i < n; i++) { const k = i * 3;
          const sr = (i / NA) | 0, yk = sr === A.dikili ? A.dip : 1; // kemerin hemen altı uylukla karın arasında sıkışır: orada engel yumuşak, karın yalnız aşağıdaki sıralar için
          for (let c = 0; c < (sr < A.dikili + 3 ? 3 : 4); c++) { const q = kap[c], v = o[c], ax = q[3] - q[0], ay = q[4] - q[1], az = q[5] - q[2], aa = ax * ax + ay * ay + az * az; let dx = P[k] - q[0], dy = P[k + 1] - q[1], dz = P[k + 2] - q[2]; const s = Math.max(0, Math.min(1, (dx * ax + dy * ay + dz * az) / aa)), R = (c < 2 ? KALIN(s) + A.pay + (A.payUst - A.pay) * Math.max(0, 1 - s * 4) : c === 2 ? 0.08 + A.payUst : 0.085) * (c < 2 ? yk : 1); dx -= ax * s; dy -= ay * s; dz -= az * s; const l = Math.hypot(dx, dy, dz);
            if (c < 2 && l < R * 1.6 && onde[i % NA]) { const F = onF[c], yan = dx * X.x + dy * X.y + dz * X.z, dn = dx * F.x + dy * F.y + dz * F.z; if (dn < 0 && Math.abs(yan) < R * 0.9) { const g = Math.min(0.006, Math.sqrt(R * R - yan * yan) - dn); it(k, F.x, F.y, F.z, g, 0, 0, 0); continue; } }
            if (l < R && l > 1e-6) it(k, dx / l, dy / l, dz / l, R - l, (q[0] - v[0]) * (1 - s) + (q[3] - v[3]) * s, (q[1] - v[1]) * (1 - s) + (q[4] - v[4]) * s, (q[2] - v[2]) * (1 - s) + (q[5] - v[5]) * s); }
          for (const e of engel) { if (e.tur === 'duzlem') { const u = (P[k] - e.nokta[0]) * e.yon[0] + (P[k + 1] - e.nokta[1]) * e.yon[1] + (P[k + 2] - e.nokta[2]) * e.yon[2] - 0.004; if (u < 0) it(k, ...e.yon, -u, 0, 0, 0); continue; }
            let en = -Infinity, eks = 0, sg = 0; for (let a = 0; a < 3; a++) { const x = e.az[a] - 0.006 - P[k + a], y = P[k + a] - e.cok[a] - 0.006; if (x > en) { en = x; eks = a; sg = -1; } if (y > en) { en = y; eks = a; sg = 1; } }
            if (en < 0) it(k, eks === 0 ? sg : 0, eks === 1 ? sg : 0, eks === 2 ? sg : 0, -en, 0, 0, 0); } }
      }
      const kapKoy = (q, H, K) => { q[0].splice(0, 6, ...H[0].toArray(), ...K[0].toArray()); q[1].splice(0, 6, ...H[1].toArray(), ...K[1].toArray()); q[2].splice(0, 6, ...H[0].toArray(), ...H[1].toArray()); { const o = H[0].clone().lerp(H[1], 0.5), u = V().setFromMatrixColumn(m, 1).normalize(); q[3].splice(0, 6, ...o.clone().addScaledVector(u, 0.05).toArray(), ...o.addScaledVector(u, 0.25).toArray()); } };
      const once = kap.map(q => [...q]), D = B.length; let say = 0;
      function adim(a, b, ruz) { // a -> b arası, küçük adımlarla
        const H = [V(), V()], K = [V(), V()], y = V(), q = new THREE.Quaternion(), bir = V().set(1, 1, 1);
        for (let k = 1; k <= A.alt; k++) { const t = k / A.alt; y.lerpVectors(a.y, b.y, t); q.slerpQuaternions(a.q, b.q, t); m.compose(y, q, bir); for (let i = 0; i < 2; i++) { H[i].lerpVectors(a.H[i], b.H[i], t); K[i].lerpVectors(a.K[i], b.K[i], t); }
          kap.forEach((x, i) => { once[i] = [...x]; }); kapKoy(kap, H, K); const son_ = Math.exp(-A.hava * dt);
          E.set(P); const mt = m.clone().invert(), DQ = [0, 1].map(c => { const d1 = K[c].clone().applyMatrix4(mt).sub(H[c].clone().applyMatrix4(mt)).normalize(), d0 = BAG0[c].clone().normalize(), w0 = d0.clone().applyQuaternion(kq), w1 = d1.clone().applyQuaternion(kq); return { p: H[c].clone().applyMatrix4(mt), q: new THREE.Quaternion().setFromUnitVectors(d0, d1), onde: w1.z >= w0.z, aci: Math.acos(Math.max(-1, Math.min(1, d0.dot(d1)))) }; });
          const vv = V(), tt = V(), qq = new THREE.Quaternion(), sert = new Float64Array(n), L = new Float64Array(n * 3);
          for (let i = 0; i < n; i++) { if (i < NA) { vv.fromArray(X0, i * 3).toArray(L, i * 3); } else { const p = PAYI[i], u = (i - NA) * 3; vv.set(0, 0, 0); let L0 = 0; // boy korunur: her parça bir üstekinin ucundan, bacağın yönüne dönerek iner
              for (let c = 0; c < 2; c++) { if (!p.w[c]) continue; const b = DQ[c], g = b.onde ? p.on : p.geri; tt.set(X0[i * 3] - X0[u], X0[i * 3 + 1] - X0[u + 1], X0[i * 3 + 2] - X0[u + 2]); L0 = tt.length(); vv.addScaledVector(tt.applyQuaternion(qq.identity().slerp(b.q, g)), p.w[c]); sert[i] += p.w[c] * g * Math.min(1.5, b.aci) ** 2; }
              vv.setLength(L0); L[i * 3] = L[u] + vv.x; L[i * 3 + 1] = L[u + 1] + vv.y; L[i * 3 + 2] = L[u + 2] + vv.z; }
            tt.fromArray(L, i * 3).applyMatrix4(m).toArray(C, i * 3); }
          for (let i = 0; i < sabit * 3; i++) P[i] = C[i];
          for (let i = sabit; i < n; i++) { const j = i * 3; for (let r = 0; r < 3; r++) { S[j + r] = (S[j + r] + ((r === 1 ? -A.cekim : 0) + ruz[r]) * dt) * son_; P[j + r] += S[j + r] * dt; } const g = bicim[(i / NA) | 0] * (1 + A.izle * sert[i]); for (let r = 0; r < 3; r++) P[j + r] += (C[j + r] - P[j + r]) * g / (1 + g); }
          for (let z = 0; z < D; z++) { const x = (say & 1) ? D - 1 - z : z, [i, j, L] = B[x], I = i * 3, J = j * 3, dx = P[I] - P[J], dy = P[I + 1] - P[J + 1], dz = P[I + 2] - P[J + 2], l = Math.hypot(dx, dy, dz) || 1e-9, c = l - L, wi = i < sabit ? 0 : 1, wj = j < sabit ? 0 : 1, f = -c / (wi + wj + alfa[x][c > 0 ? 0 : 1]) / l; P[I] += dx * f * wi; P[I + 1] += dy * f * wi; P[I + 2] += dz * f * wi; P[J] -= dx * f * wj; P[J + 1] -= dy * f * wj; P[J + 2] -= dz * f * wj; }
          say++; carp(once);
          for (let i = sabit; i < n; i++) { const j = i * 3, x = P[j] - E[j], y = P[j + 1] - E[j + 1], z = P[j + 2] - E[j + 2], g = Math.min(1, A.hiz * dt / (Math.hypot(x, y, z) || 1)) / dt; S[j] = x * g; S[j + 1] = y * g; S[j + 2] = z * g; } }
      }
      // baş: bacaklar dümdüz ayaktayken etek asılır, sonra bacak ilk pozuna yürür, kumaş üstüne iner
      const g0 = G[0], ayakta = t => { const K = BAC.map((b, i) => { const L = BAG0[i].length(), d0 = BAG0[i].clone().applyQuaternion(g0.q).normalize(), d1 = g0.K[i].clone().sub(g0.H[i]).normalize(), don = new THREE.Quaternion().setFromUnitVectors(d0, d1); return g0.H[i].clone().addScaledVector(d0.applyQuaternion(new THREE.Quaternion().slerp(don, t)), L); }); const kal = (1 - t) * A.kalkis; return { ...g0, y: g0.y.clone().setY(g0.y.y + kal), H: g0.H.map(x => x.clone().setY(x.y + kal)), K: K.map(x => x.setY(x.y + kal)) }; }; // yukarıdan iner: otururken etek tabureye takılmaz
      let e = ayakta(0);
      m.compose(e.y, e.q, V().set(1, 1, 1));
      for (let i = 0; i < n; i++) hedef(m, i, P);
      kapKoy(kap, e.H, e.K); for (let k = 1; k <= A.hazirlik * HZ; k++) { const t = k / (A.hazirlik * HZ), y = ayakta(t * t * (3 - 2 * t)); adim(e, y, [0, 0, 0]); e = y; }
      for (let k = 0; k < A.dinlenme * HZ; k++) adim(g0, g0, ruzgar(0));
      const yaz = k => { const T = G[k].m.clone().invert(), Y = new Float64Array(n * 3), v = V(), f = new THREE.Matrix4(); for (let i = 0; i < n; i++) v.fromArray(P, i * 3).applyMatrix4(T).toArray(Y, i * 3);
        for (let i = 0; i < n; i++) { const o = (k * n + i) * 7, r = (i / NA) | 0; for (let c = 0; c < 3; c++) son[o + c] = Y[i * 3 + c]; const q = new THREE.Quaternion(); if (r) q.setFromRotationMatrix(cerceve(Y, i % NA, r, f).multiply(F0[i])); if (r < A.dikili) q.slerp(new THREE.Quaternion(), 0.6); q.multiply(Q0[i]); if (k && q.x * son[o - n * 7 + 3] + q.y * son[o - n * 7 + 4] + q.z * son[o - n * 7 + 5] + q.w * son[o - n * 7 + 6] < 0) q.set(-q.x, -q.y, -q.z, -q.w); q.toArray(son, o + 3); } };
      yaz(0); for (let k = 1; k < G.length; k++) { adim(G[k - 1], G[k], ruzgar(k)); yaz(k); }
      return { dugum, adim: son };
    },
  };
}
