import { KALIN } from './etek.mjs';
// cekirdek.mjs: yay hesabının kendisi.  Formül three-vrm 3.x VRMSpringBoneJoint.update ile aynı; yalnız düz sayı dizileri.
//   const c = cekirdekKur(tablo, engel)
//   c.basla(govde)                          yaylar durağan hâlinde, hız sıfır
//   c.adim(govde, { yumusak, ruzgar, dt, paylar })  bir adım (paylar: yay başına rüzgâr payı, tablodakinin yerine); sonuç c.don: yay başına dördey (kemiğin kendi dönüşü)
//   govde: Float64Array, tablo.govde sırasıyla düğüm başına yer (3) + dönüş (4)
//   engel: dünyada duran yüzeyler  { tur: 'duzlem', nokta, yon }   { tur: 'kutu', az: [x,y,z], cok: [x,y,z] } (Infinity olabilir)
// Bilinen tuhaflık (bilerek korunuyor): zincirin boyu çocuk kemiğin O ANKİ dünya yerinden ölçülür.  `gercekBoy` modeldeki boyu kullanır; saçın duruşunu değiştirir, varsayılan kapalı.
const Y = 32; // yay başına sabit sayısı

export function cekirdekKur(D, engel = [], { gercekBoy = false } = {}) {
  const nd = D.dugum.length,
    ny = D.yay.length,
    nc = D.carpan.length;
  const W = new Float64Array(nd * 12); // dünya matrisi: üç eksen (sütunlar) + yer
  const T = new Float64Array(nd * 10);
  D.durus.forEach((t, i) => T.set(t, i * 10));
  const ust = Int32Array.from(D.ust),
    govdeD = Int32Array.from(D.govde),
    don = new Float64Array(ny * 4),
    simdi = new Float64Array(ny * 3),
    once = new Float64Array(ny * 3);
  const P = new Float64Array(ny * Y),
    dugumu = Int32Array.from(D.yay, y => y.dugum),
    cocugu = Int32Array.from(D.yay, y => y.cocuk),
    merkezi = Int32Array.from(D.yay, y => y.merkez);
  D.yay.forEach((y, i) => {
    const o = i * Y,
      m = y.matris0;
    P.set(y.eksen, o);
    P.set(y.uc, o + 3);
    P.set([m[0], m[1], m[2], m[4], m[5], m[6], m[8], m[9], m[10], m[12], m[13], m[14]], o + 6);
    P.set(y.don0, o + 18);
    P.set([...y.sertlik, ...y.sonum], o + 22);
    P.set(y.cekim, o + 26);
    P[o + 29] = y.yaricap;
    P[o + 30] = Math.hypot(...y.uc);
    P[o + 31] = y.ruzgar;
  });
  const ciftler = L => {
    const bas = new Int32Array(L.length + 1),
      hepsi = [];
    L.forEach((x, i) => {
      bas[i] = hepsi.length;
      hepsi.push(...x);
    });
    bas[L.length] = hepsi.length;
    return [bas, Int32Array.from(hepsi)];
  };
  const [cBas, cSira] = ciftler(D.yay.map(y => y.carpan)),
    [tBas, tSira] = ciftler(D.takip);
  const cDugum = Int32Array.from(D.carpan, c => c.dugum),
    cYer = Float64Array.from(D.carpan.flatMap(c => [...c.yer, ...c.boy])),
    cR = Float64Array.from(D.carpan, c => c.yaricap),
    cIc = D.carpan.map(c => c.ic),
    C = new Float64Array(nc * 7); // C: dünyada baş, boy, boy²
  const E = engel.map(e => {
    if (e.tur === 'duzlem') {
      const l = Math.hypot(...e.yon),
        n = e.yon.map(x => x / l);
      return { duzlem: 1, n, d: n[0] * e.nokta[0] + n[1] * e.nokta[1] + n[2] * e.nokta[2] };
    }
    if (e.tur === 'kutu') return { az: e.az, cok: e.cok };
    throw new Error('bilinmeyen engel türü: ' + e.tur);
  });

  // düğümün dünya matrisi = üstününki × (yer, dönüş, ölçek)
  function dunya(i, px, py, pz, x, y, z, w) {
    const t = i * 10,
      sx = T[t + 7],
      sy = T[t + 8],
      sz = T[t + 9],
      x2 = x + x,
      y2 = y + y,
      z2 = z + z,
      xx = x * x2,
      xy = x * y2,
      xz = x * z2,
      yy = y * y2,
      yz = y * z2,
      zz = z * z2,
      wx = w * x2,
      wy = w * y2,
      wz = w * z2;
    const a0 = (1 - yy - zz) * sx,
      a1 = (xy + wz) * sx,
      a2 = (xz - wy) * sx,
      a3 = (xy - wz) * sy,
      a4 = (1 - xx - zz) * sy,
      a5 = (yz + wx) * sy,
      a6 = (xz + wy) * sz,
      a7 = (yz - wx) * sz,
      a8 = (1 - xx - yy) * sz,
      o = i * 12,
      u = ust[i];
    if (u < 0) {
      W[o] = a0;
      W[o + 1] = a1;
      W[o + 2] = a2;
      W[o + 3] = a3;
      W[o + 4] = a4;
      W[o + 5] = a5;
      W[o + 6] = a6;
      W[o + 7] = a7;
      W[o + 8] = a8;
      W[o + 9] = px;
      W[o + 10] = py;
      W[o + 11] = pz;
      return;
    }
    const q = u * 12;
    for (let r = 0; r < 3; r++) {
      const X = W[q + r],
        Yy = W[q + 3 + r],
        Z = W[q + 6 + r];
      W[o + r] = X * a0 + Yy * a1 + Z * a2;
      W[o + 3 + r] = X * a3 + Yy * a4 + Z * a5;
      W[o + 6 + r] = X * a6 + Yy * a7 + Z * a8;
      W[o + 9 + r] = X * px + Yy * py + Z * pz + W[q + 9 + r];
    }
  }
  const duragan = i => {
    const t = i * 10;
    dunya(i, T[t], T[t + 1], T[t + 2], T[t + 3], T[t + 4], T[t + 5], T[t + 6]);
  };

  // gövde düğümlerini oyundaki yerine koyar, çarpıştırıcıları dünyaya taşır
  function govdeyiKoy(G) {
    for (let k = 0, z = 0; k < govdeD.length; k++, z += 7)
      dunya(govdeD[k], G[z], G[z + 1], G[z + 2], G[z + 3], G[z + 4], G[z + 5], G[z + 6]);
    for (let c = 0; c < nc; c++) {
      const o = cDugum[c] * 12,
        p = c * 6,
        q = c * 7;
      for (let r = 0; r < 3; r++) {
        C[q + r] = W[o + r] * cYer[p] + W[o + 3 + r] * cYer[p + 1] + W[o + 6 + r] * cYer[p + 2] + W[o + 9 + r];
        C[q + 3 + r] = W[o + r] * cYer[p + 3] + W[o + 3 + r] * cYer[p + 4] + W[o + 6 + r] * cYer[p + 5];
      }
      C[q + 6] = C[q + 3] ** 2 + C[q + 4] ** 2 + C[q + 5] ** 2;
    }
  }
  // dünya noktası -> merkez düğümün uzayı (merkez yoksa dünya)
  function merkezeAl(m, x, y, z, out, o) {
    if (m < 0) {
      out[o] = x;
      out[o + 1] = y;
      out[o + 2] = z;
      return;
    }
    const w = m * 12,
      a = W[w],
      b = W[w + 1],
      c = W[w + 2],
      d = W[w + 3],
      f = W[w + 4],
      g = W[w + 5],
      h = W[w + 6],
      k = W[w + 7],
      l = W[w + 8];
    x -= W[w + 9];
    y -= W[w + 10];
    z -= W[w + 11];
    const A = f * l - g * k,
      B = c * k - b * l,
      F = b * g - c * f,
      det = 1 / (a * A + d * B + h * F);
    out[o] = (x * A + y * (g * h - d * l) + z * (d * k - f * h)) * det;
    out[o + 1] = (x * B + y * (a * l - c * h) + z * (b * h - a * k)) * det;
    out[o + 2] = (x * F + y * (c * d - a * g) + z * (a * f - b * d)) * det;
  }

  // yayın ucu (n) bir yüzeyin içindeyse dışarı itilir ve zincir boyu yeniden kurulur
  let nx = 0,
    ny_ = 0,
    nz = 0;
  function it(bx, by, bz, boy, X, Yy, Z, kadar) {
    const dx = nx + X * kadar - bx,
      dy = ny_ + Yy * kadar - by,
      dz = nz + Z * kadar - bz,
      s = boy / Math.sqrt(dx * dx + dy * dy + dz * dz);
    nx = bx + dx * s;
    ny_ = by + dy * s;
    nz = bz + dz * s;
  }
  // etek zinciri uyluğa değerse kendi yanına itilir (etek.mjs)
  function uyluktan(i, bx, by, bz, boy, r0) {
    const e = D.yay[i].etek, k = e.kok * 12;
    for (let b = 0; b < 2; b++) {
      const h = D.uyluk[b].u * 12, L = D.uyluk[b].diz, n = e.yon[b], a = [0, 0, 0], v = [0, 0, 0], c = [nx - W[h + 9], ny_ - W[h + 10], nz - W[h + 11]];
      let aa = 0, ca = 0, vv = 0;
      for (let r = 0; r < 3; r++) { a[r] = W[h + r] * L[0] + W[h + 3 + r] * L[1] + W[h + 6 + r] * L[2]; aa += a[r] * a[r]; ca += c[r] * a[r]; v[r] = W[k + r] * n[0] + W[k + 3 + r] * n[1] + W[k + 6 + r] * n[2]; vv += v[r] * v[r]; }
      const s = Math.max(0, Math.min(1, ca / aa)), r = KALIN(s) + r0 * 0.7 + 0.004, l = Math.sqrt(vv);
      let cc = 0, dn = 0;
      for (let j = 0; j < 3; j++) { c[j] -= a[j] * s; v[j] /= l; cc += c[j] * c[j]; dn += c[j] * v[j]; }
      if (cc < r * r) it(bx, by, bz, boy, v[0], v[1], v[2], -dn + Math.sqrt(Math.max(0, dn * dn - cc + r * r)));
    }
  }
  function carpistir(i, bx, by, bz, boy, r) {
    if (D.yay[i].etek) uyluktan(i, bx, by, bz, boy, r);
    for (let k = cBas[i]; k < cBas[i + 1]; k++) {
      const c = cSira[k],
        w = c * 7,
        kare = C[w + 6];
      let tx = nx - C[w],
        ty = ny_ - C[w + 1],
        tz = nz - C[w + 2];
      if (kare > 0) {
        const d = C[w + 3] * tx + C[w + 4] * ty + C[w + 5] * tz;
        if (d > 0) {
          const f = kare <= d ? 1 : d / kare;
          tx -= C[w + 3] * f;
          ty -= C[w + 4] * f;
          tz -= C[w + 5] * f;
        }
      }
      const m = Math.sqrt(tx * tx + ty * ty + tz * tz),
        uzak = cIc[c] ? cR[c] - r - m : m - r - cR[c];
      if (uzak < 0) {
        const f = cIc[c] ? -1 / m : 1 / m;
        it(bx, by, bz, boy, tx * f, ty * f, tz * f, -uzak);
      }
    }
    for (const e of E) {
      if (e.duzlem) {
        const u = nx * e.n[0] + ny_ * e.n[1] + nz * e.n[2] - e.d - r;
        if (u < 0) it(bx, by, bz, boy, e.n[0], e.n[1], e.n[2], -u);
        continue;
      }
      const p = [nx, ny_, nz];
      let en = -Infinity,
        eks = 0,
        sg = 0; // kutu: en yakın yüzden çıkar
      for (let a = 0; a < 3; a++) {
        const alt = e.az[a] - r - p[a],
          usttn = p[a] - e.cok[a] - r;
        if (alt > en) {
          en = alt;
          eks = a;
          sg = -1;
        }
        if (usttn > en) {
          en = usttn;
          eks = a;
          sg = 1;
        }
      }
      if (en < 0) it(bx, by, bz, boy, eks === 0 ? sg : 0, eks === 1 ? sg : 0, eks === 2 ? sg : 0, -en);
    }
  }

  function basla(G) {
    govdeyiKoy(G);
    for (let i = 0; i < ny; i++) {
      const o = i * Y,
        d = dugumu[i],
        t = d * 10,
        m = d * 12,
        x = P[o + 3],
        y = P[o + 4],
        z = P[o + 5];
      for (let r = 0; r < 4; r++) don[i * 4 + r] = P[o + 18 + r];
      dunya(d, T[t], T[t + 1], T[t + 2], P[o + 18], P[o + 19], P[o + 20], P[o + 21]);
      for (let k = tBas[i]; k < tBas[i + 1]; k++) duragan(tSira[k]);
      merkezeAl(
        merkezi[i],
        W[m] * x + W[m + 3] * y + W[m + 6] * z + W[m + 9],
        W[m + 1] * x + W[m + 4] * y + W[m + 7] * z + W[m + 10],
        W[m + 2] * x + W[m + 5] * y + W[m + 8] * z + W[m + 11],
        simdi,
        i * 3,
      );
      for (let r = 0; r < 3; r++) once[i * 3 + r] = simdi[i * 3 + r];
    }
  }

  const SAKIN = [0, 0, 0];
  function adim(G, { yumusak = 0, ruzgar = SAKIN, dt = 1 / 60, paylar = null } = {}) {
    govdeyiKoy(G);
    for (let i = 0; i < ny; i++) {
      const o = i * Y,
        d = dugumu[i],
        t = d * 10,
        q = ust[d] * 12,
        s = i * 3,
        px = T[t],
        py = T[t + 1],
        pz = T[t + 2];
      const bx = W[q] * px + W[q + 3] * py + W[q + 6] * pz + W[q + 9],
        by = W[q + 1] * px + W[q + 4] * py + W[q + 7] * pz + W[q + 10],
        bz = W[q + 2] * px + W[q + 5] * py + W[q + 8] * pz + W[q + 11]; // kemiğin başı
      let boy = P[o + 30];
      if (!gercekBoy && cocugu[i] >= 0) {
        const c = cocugu[i] * 12;
        boy = Math.sqrt((W[c + 9] - bx) ** 2 + (W[c + 10] - by) ** 2 + (W[c + 11] - bz) ** 2);
      }
      // sertlik: durağan yönüne çeker (önce kemiğin durağan matrisi, sonra üstünün dünyası; iki kere birim boya)
      const ax = P[o],
        ay = P[o + 1],
        az = P[o + 2];
      let x = P[o + 6] * ax + P[o + 9] * ay + P[o + 12] * az,
        y = P[o + 7] * ax + P[o + 10] * ay + P[o + 13] * az,
        z = P[o + 8] * ax + P[o + 11] * ay + P[o + 14] * az,
        l = 1 / Math.sqrt(x * x + y * y + z * z);
      x *= l;
      y *= l;
      z *= l;
      const wx = W[q] * x + W[q + 3] * y + W[q + 6] * z,
        wy = W[q + 1] * x + W[q + 4] * y + W[q + 7] * z,
        wz = W[q + 2] * x + W[q + 5] * y + W[q + 8] * z;
      const sert = ((P[o + 22] + (P[o + 23] - P[o + 22]) * yumusak) * dt) / Math.sqrt(wx * wx + wy * wy + wz * wz),
        kalan = 1 - (P[o + 24] + (P[o + 25] - P[o + 24]) * yumusak),
        pay = paylar ? paylar[i] : P[o + 31];
      // eylemsizlik (merkez uzayında), sonra dünyada sertlik + yer çekimi + rüzgâr
      x = simdi[s] + (simdi[s] - once[s]) * kalan;
      y = simdi[s + 1] + (simdi[s + 1] - once[s + 1]) * kalan;
      z = simdi[s + 2] + (simdi[s + 2] - once[s + 2]) * kalan;
      nx = x;
      ny_ = y;
      nz = z;
      if (merkezi[i] >= 0) {
        const m = merkezi[i] * 12;
        nx = W[m] * x + W[m + 3] * y + W[m + 6] * z + W[m + 9];
        ny_ = W[m + 1] * x + W[m + 4] * y + W[m + 7] * z + W[m + 10];
        nz = W[m + 2] * x + W[m + 5] * y + W[m + 8] * z + W[m + 11];
      }
      nx += wx * sert + (P[o + 26] + ruzgar[0] * pay) * dt;
      ny_ += wy * sert + (P[o + 27] + ruzgar[1] * pay) * dt;
      nz += wz * sert + (P[o + 28] + ruzgar[2] * pay) * dt;
      it(bx, by, bz, boy, 0, 0, 0, 0);
      carpistir(i, bx, by, bz, boy, P[o + 29]);
      for (let r = 0; r < 3; r++) once[s + r] = simdi[s + r];
      merkezeAl(merkezi[i], nx, ny_, nz, simdi, s);
      donusuYaz(i, o, d, q, px, py, pz);
      for (let k = tBas[i]; k < tBas[i + 1]; k++) duragan(tSira[k]);
    }
  }

  // ucun, kemiğin durağan çerçevesindeki yönü -> kemiğin dönüşü (durağan dönüş × en kısa dönüş)
  function donusuYaz(i, o, d, q, px, py, pz) {
    const carp = (a, b, c, r) => W[q + r] * a + W[q + 3 + r] * b + W[q + 6 + r] * c;
    const a0 = carp(P[o + 6], P[o + 7], P[o + 8], 0),
      a1 = carp(P[o + 6], P[o + 7], P[o + 8], 1),
      a2 = carp(P[o + 6], P[o + 7], P[o + 8], 2),
      a3 = carp(P[o + 9], P[o + 10], P[o + 11], 0),
      a4 = carp(P[o + 9], P[o + 10], P[o + 11], 1),
      a5 = carp(P[o + 9], P[o + 10], P[o + 11], 2),
      a6 = carp(P[o + 12], P[o + 13], P[o + 14], 0),
      a7 = carp(P[o + 12], P[o + 13], P[o + 14], 1),
      a8 = carp(P[o + 12], P[o + 13], P[o + 14], 2);
    const X = nx - carp(P[o + 15], P[o + 16], P[o + 17], 0) - W[q + 9],
      Yy = ny_ - carp(P[o + 15], P[o + 16], P[o + 17], 1) - W[q + 10],
      Z = nz - carp(P[o + 15], P[o + 16], P[o + 17], 2) - W[q + 11];
    const A = a4 * a8 - a5 * a7,
      B = a2 * a7 - a1 * a8,
      F = a1 * a5 - a2 * a4,
      det = 1 / (a0 * A + a3 * B + a6 * F);
    let vx = (X * A + Yy * (a5 * a6 - a3 * a8) + Z * (a3 * a7 - a4 * a6)) * det,
      vy = (X * B + Yy * (a0 * a8 - a2 * a6) + Z * (a1 * a6 - a0 * a7)) * det,
      vz = (X * F + Yy * (a2 * a3 - a0 * a5) + Z * (a0 * a4 - a1 * a3)) * det,
      l = 1 / Math.sqrt(vx * vx + vy * vy + vz * vz);
    vx *= l;
    vy *= l;
    vz *= l;
    const ax = P[o],
      ay = P[o + 1],
      az = P[o + 2];
    let r = ax * vx + ay * vy + az * vz + 1,
      qx,
      qy,
      qz;
    if (r < 1e-8) {
      r = 0;
      if (Math.abs(ax) > Math.abs(az)) {
        qx = -ay;
        qy = ax;
        qz = 0;
      } else {
        qx = 0;
        qy = -az;
        qz = ay;
      }
    } else {
      qx = ay * vz - az * vy;
      qy = az * vx - ax * vz;
      qz = ax * vy - ay * vx;
    }
    l = 1 / Math.sqrt(qx * qx + qy * qy + qz * qz + r * r);
    qx *= l;
    qy *= l;
    qz *= l;
    r *= l;
    const ix = P[o + 18],
      iy = P[o + 19],
      iz = P[o + 20],
      iw = P[o + 21],
      h = i * 4;
    don[h] = ix * r + iw * qx + iy * qz - iz * qy;
    don[h + 1] = iy * r + iw * qy + iz * qx - ix * qz;
    don[h + 2] = iz * r + iw * qz + ix * qy - iy * qx;
    don[h + 3] = iw * r - ix * qx - iy * qy - iz * qz;
    dunya(d, px, py, pz, don[h], don[h + 1], don[h + 2], don[h + 3]);
  }
  // i. yayın ucu, dünya (denetim ve sınama için)
  const uc = i => {
    const m = dugumu[i] * 12,
      o = i * Y;
    return [0, 1, 2].map(r => W[m + r] * P[o + 3] + W[m + 3 + r] * P[o + 4] + W[m + 6 + r] * P[o + 5] + W[m + 9 + r]);
  };
  return { basla, adim, don, uc, say: ny };
}
