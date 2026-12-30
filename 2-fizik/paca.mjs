// paca.mjs: geniş paça.  Modelde Pac_<L|R>_<sütun>_<sıra> düğümleri varsa (her bacakta kapalı bir boru, kalçanın çocukları) yerlerini ve dönüşlerini bu hesap verir.
//   Yöntem XPBD (kumas.mjs ile aynı aile), fark: iki ayrı boru; ilk iki sıra bedene dikili, aşağısı serbest dökülür.  Yanda gerçek bir pili var: iki dudak ve içeri katlı bir sırt sütunu; dönünce dudaklar açılır, içindeki kumaş görünür.
//   models/<AD>.json "paca": { na, nr, pili: [dudak, sırt, dudak], agirlik: [sol, sağ: düğüm başına kalça, uyluk, baldır], ilk: [sol, sağ: durağan kalça -> uyluk, baldır matrisi], ayar: {...} }
//   Bağlar noktalar arası boydan çıkar; bacak dizden kırılan daralan kapsül, zemin y = 0.
import * as THREE from 'three';
export const PACA = { dikili: 2, alt: 10, cekim: 9.8, hava: 1.3, enAc: 4000, enKapa: 260, capraz: 420, bukBoy: 160, bukEn: 60, piliAc: 9, piliKapa: 900, bicim: [700, 16], uyluk: [0.078, 0.056], baldir: [0.066, 0.066], ayak: 0.046, pay: 0.008, surtunme: 0.22, itme: 0.006, hiz: 6, dinlenme: 2.2 };
const HZ = 60, V = () => new THREE.Vector3();

export function pacaKur(govde, { engel = [], ayar = {} } = {}) {
  const T = govde.ayar?.paca;
  if (!T) return null;
  const h = govde.vrm.humanoid, kalca = h.getRawBoneNode('hips'), A = { ...PACA, ...T.ayar, ...ayar }, NA = T.na, NR = T.nr, n = NA * NR, [E1, M, E2] = T.pili;
  const YAN = ['left', 'right'].map((s, c) => {
    const kemik = ['UpperLeg', 'LowerLeg', 'Foot', 'Toes'].map(k => h.getRawBoneNode(s + k)), dugum = [], bas = 'LR'[c];
    for (let r = 0; r < NR; r++) for (let a = 0; a < NA; a++) { const o = kalca.getObjectByName(`Pac_${bas}_${a}_${r}`); if (!o) throw new Error(`paça düğümü yok: Pac_${bas}_${a}_${r}`); dugum.push(o); }
    const X0 = new Float64Array(n * 3); dugum.forEach((o, i) => o.position.toArray(X0, i * 3));
    const W = T.agirlik[c], [u, d] = T.ilk[c].map(e => new THREE.Matrix4().fromArray(e)); // durağan duruşta kalçanın uzayından uyluğun ve baldırın uzayına
    return { kemik, dugum, X0, W, u, d, Q0: dugum.map(o => o.quaternion.clone()) };
  });
  const no = (a, r) => r * NA + ((a + NA) % NA), G = [], sabit = A.dikili * NA, sol = a => (a === E2 ? E1 : (a + NA - 1) % NA), sag = a => (a === E1 ? E2 : (a + 1) % NA);
  const cerceve = (P, a, r, m) => { // pilinin dudakları komşu olarak birbirini görür: katlı sırt çerçeveyi döndürmesin
    const L = no(a === M ? E1 : sol(a), r) * 3, R = no(a === M ? E2 : sag(a), r) * 3, U = no(a, Math.max(0, r - 1)) * 3, D = no(a, Math.min(NR - 1, r + 1)) * 3;
    const x = V().set(P[R] - P[L], P[R + 1] - P[L + 1], P[R + 2] - P[L + 2]), y = V().set(P[U] - P[D], P[U + 1] - P[D + 1], P[U + 2] - P[D + 2]).normalize(), z = V().crossVectors(x, y).normalize();
    return m.makeBasis(x.crossVectors(y, z), y, z);
  };
  for (const y of YAN) {
    const uz = (i, j) => Math.hypot(y.X0[i * 3] - y.X0[j * 3], y.X0[i * 3 + 1] - y.X0[j * 3 + 1], y.X0[i * 3 + 2] - y.X0[j * 3 + 2]), B = [];
    const bag = (i, j, ac, kapa = ac) => { if (i >= sabit || j >= sabit) B.push([i, j, uz(i, j), ac, kapa]); };
    for (let r = 0; r < NR; r++) {
      for (let a = 0; a < NA; a++) {
        const p = a === M || (a + 1) % NA === M; // pili kumaşı
        if (r) { bag(no(a, r), no(a, r - 1), Infinity); if (!p) { bag(no(a, r), no(a + 1, r - 1), A.capraz); bag(no(a + 1, r), no(a, r - 1), A.capraz); } }
        bag(no(a, r), no(a + 1, r), p ? Infinity : A.enAc, p ? 40 : A.enKapa);
        if (r > 1) bag(no(a, r), no(a, r - 2), A.bukBoy);
        if (a !== M && (a + 1) % NA !== M && (a + 2) % NA !== M) bag(no(a, r), no(a + 2, r), A.bukEn);
      }
      bag(no(E1, r), no(E2, r), uz(no(E1, r), no(M, r)) < 0.008 ? 20000 : A.piliAc, A.piliKapa); // pilinin başladığı yere kadar dudaklar dikişli
    }
    y.B = B; y.F0 = y.dugum.map((_, i) => cerceve(y.X0, i % NA, (i / NA) | 0, new THREE.Matrix4()).transpose());
  }
  return {
    dugum: YAN.flatMap(y => y.dugum),
    topla() { govde.dis.updateMatrixWorld(true); G.push({ m: kalca.matrixWorld.clone(), bac: YAN.map(y => ({ u: y.kemik[0].matrixWorld.clone(), d: y.kemik[1].matrixWorld.clone(), N: y.kemik.map(k => V().setFromMatrixPosition(k.matrixWorld)) })) }); },
    kos({ ruzgar = () => [0, 0, 0] } = {}) {
      const son = new Float64Array(G.length * n * 2 * 7), dt = 1 / HZ / A.alt, h2 = dt * dt;
      const bicim = Array.from({ length: NR }, (_, r) => { const t = Math.max(0, (r - A.dikili) / (NR - 1 - A.dikili)); return A.bicim[0] * Math.pow(A.bicim[1] / A.bicim[0], Math.sqrt(t)) * h2; });
      YAN.forEach((y, c) => {
        const { B, X0, W } = y, D = B.length, P = new Float64Array(n * 3), E = new Float64Array(n * 3), S = new Float64Array(n * 3), v = V();
        const alfa = B.map(b => [b[3] === Infinity ? 0 : 1 / b[3] / h2, b[4] === Infinity ? 0 : 1 / b[4] / h2]);
        const hedef = g => { const C = new Float64Array(n * 3), b = g.bac[c]; for (let i = 0; i < n; i++) { const k = i * 3; [[W[k], g.m, 0], [W[k + 1], b.u, y.u], [W[k + 2], b.d, y.d]].forEach(([w, m, o]) => { if (!w) return; v.set(X0[k], X0[k + 1], X0[k + 2]); if (o) v.applyMatrix4(o); v.applyMatrix4(m); C[k] += w * v.x; C[k + 1] += w * v.y; C[k + 2] += w * v.z; }); } return C; };
        const C_ = G.map(hedef), kapsul = g => { const o = [c, 1 - c].flatMap(b => { const N = g.bac[b].N; return [[N[0], N[1], ...A.uyluk], [N[1], N[2], ...A.baldir], [N[2], N[3], A.ayak, A.ayak]]; }); return o.map(([p, q, a, b]) => [p.x, p.y, p.z, q.x, q.y, q.z, a, b]); }, K_ = G.map(kapsul);
        let say = 0; const C = new Float64Array(n * 3);
        const it = (k, x, yy, z, d, sx, sy, sz) => { d = Math.min(d, A.itme); P[k] += x * d; P[k + 1] += yy * d; P[k + 2] += z * d;
          const vx = P[k] - E[k] - sx, vy = P[k + 1] - E[k + 1] - sy, vz = P[k + 2] - E[k + 2] - sz, vn = vx * x + vy * yy + vz * z, f = A.surtunme * Math.min(1, d / 1e-4); P[k] -= (vx - vn * x) * f; P[k + 1] -= (vy - vn * yy) * f; P[k + 2] -= (vz - vn * z) * f; };
        const adim = (a, b, ruz) => {
          const Ca = C_[a], Cb = C_[b], Ka = K_[a], Kb = K_[b], sn = Math.exp(-A.hava * dt), hx = Ka.map((q, i) => q.map((x, j) => (Kb[i][j] - x) / A.alt));
          for (let s = 1; s <= A.alt; s++) {
            const t = s / A.alt; for (let i = 0; i < n * 3; i++) C[i] = Ca[i] + (Cb[i] - Ca[i]) * t;
            E.set(P); for (let i = 0; i < sabit * 3; i++) P[i] = C[i];
            for (let i = sabit; i < n; i++) { const j = i * 3, g = bicim[(i / NA) | 0]; for (let r = 0; r < 3; r++) { S[j + r] = (S[j + r] + ((r === 1 ? -A.cekim : 0) + ruz[r]) * dt) * sn; P[j + r] += S[j + r] * dt; P[j + r] += (C[j + r] - P[j + r]) * g / (1 + g); } }
            for (let z = 0; z < D; z++) { const x = say & 1 ? D - 1 - z : z, [i, j, L] = B[x], I = i * 3, J = j * 3, dx = P[I] - P[J], dy = P[I + 1] - P[J + 1], dz = P[I + 2] - P[J + 2], l = Math.hypot(dx, dy, dz) || 1e-9, q = l - L, wi = i < sabit ? 0 : 1, wj = j < sabit ? 0 : 1, f = -q / (wi + wj + alfa[x][q > 0 ? 0 : 1]) / l;
              P[I] += dx * f * wi; P[I + 1] += dy * f * wi; P[I + 2] += dz * f * wi; P[J] -= dx * f * wj; P[J + 1] -= dy * f * wj; P[J + 2] -= dz * f * wj; }
            say++;
            for (let r = A.dikili; r < NR; r++) { // pilinin sırtı hep içeride kalır
              let ox = 0, oy = 0, oz = 0; for (let q = 0; q < NA; q++) { const k = (r * NA + q) * 3; ox += P[k]; oy += P[k + 1]; oz += P[k + 2]; }
              const p = (r * NA + E1) * 3, q = (r * NA + E2) * 3, k = (r * NA + M) * 3, mx = (P[p] + P[q]) / 2, my = (P[p + 1] + P[q + 1]) / 2, mz = (P[p + 2] + P[q + 2]) / 2; let nx = mx - ox / NA, ny = my - oy / NA, nz = mz - oz / NA; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
              const e = (P[k] - mx) * nx + (P[k + 1] - my) * ny + (P[k + 2] - mz) * nz + 0.003; if (e > 0) { P[k] -= nx * e; P[k + 1] -= ny * e; P[k + 2] -= nz * e; }
            }
            for (let i = sabit; i < n; i++) { const k = i * 3, sirt = i % NA === M ? 0.5 : 1;
              for (let z = 0; z < 6; z++) { const q = Ka[z], w = hx[z], x0 = q[0] + w[0] * s, y0 = q[1] + w[1] * s, z0 = q[2] + w[2] * s, ax = q[3] + w[3] * s - x0, ay = q[4] + w[4] * s - y0, az = q[5] + w[5] * s - z0, dx = P[k] - x0, dy = P[k + 1] - y0, dz = P[k + 2] - z0, u = Math.max(0, Math.min(1, (dx * ax + dy * ay + dz * az) / (ax * ax + ay * ay + az * az || 1)));
                if (z > 2 && (z === 3 || i < 6 * NA)) continue; /* öbür bacak: yalnız dizden aşağısı ve ayak iter, uyluklar birbirine değer */ const R = (q[6] + (q[7] - q[6]) * u + A.pay) * sirt, x = dx - ax * u, yy = dy - ay * u, zz = dz - az * u, l = Math.hypot(x, yy, zz); if (l < R && l > 1e-6) it(k, x / l, yy / l, zz / l, R - l, w[0] * (1 - u) + w[3] * u, w[1] * (1 - u) + w[4] * u, w[2] * (1 - u) + w[5] * u); }
              if (P[k + 1] < 0.006) it(k, 0, 1, 0, 0.006 - P[k + 1], 0, 0, 0);
              for (const e of engel) if (e.tur === 'duzlem') { const u = (P[k] - e.nokta[0]) * e.yon[0] + (P[k + 1] - e.nokta[1]) * e.yon[1] + (P[k + 2] - e.nokta[2]) * e.yon[2] - 0.004; if (u < 0) it(k, ...e.yon, -u, 0, 0, 0); }
            }
            for (let i = sabit; i < n; i++) { const j = i * 3, x = P[j] - E[j], yy = P[j + 1] - E[j + 1], z = P[j + 2] - E[j + 2], g = Math.min(1, A.hiz * dt / (Math.hypot(x, yy, z) || 1)) / dt; S[j] = x * g; S[j + 1] = yy * g; S[j + 2] = z * g; }
          }
        };
        const yaz = k => { const Ti = G[k].m.clone().invert(), Y = new Float64Array(n * 3), f = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Quaternion();
          for (let i = 0; i < n; i++) v.fromArray(P, i * 3).applyMatrix4(Ti).toArray(Y, i * 3);
          for (let i = 0; i < n; i++) { const o = (k * n * 2 + c * n + i) * 7; for (let r = 0; r < 3; r++) son[o + r] = Y[i * 3 + r]; q.setFromRotationMatrix(cerceve(Y, i % NA, (i / NA) | 0, f).multiply(y.F0[i])).multiply(y.Q0[i]); if (k) { e.fromArray(son, o - n * 2 * 7 + 3); if (e.dot(q) < 0) q.set(-q.x, -q.y, -q.z, -q.w); } q.toArray(son, o + 3); } };
        P.set(C_[0]); for (let k = 0; k < A.dinlenme * HZ; k++) adim(0, 0, ruzgar(0)); // kumaş bedenin ilk pozunda üstüne iner
        yaz(0); for (let k = 1; k < G.length; k++) { adim(k - 1, k, ruzgar(k)); yaz(k); }
      });
      return { dugum: this.dugum, adim: son };
    },
  };
}
