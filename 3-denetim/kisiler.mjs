// kisiler.mjs: iki oyuncu birbirinin içine giriyor mu.
//   Beden 19 parçadır: kalça, bel, göğüs, omuzlar, boyun, baş, kollar, eller, bacaklar, ayaklar.  Yarıçaplar rigkit BODY'den, ölçülmüş yüzeyin yarım santim içinde; dokunmak kusur değil, gömülmek kusur.
//   Saç, etek, kanat, hale ve elde tutulan eşya sayılmaz: onlara yan yana şeritte gözle bakılır.
import { BODY, profileOf } from '../1-oyun/cekirdek/rigkit.js';

const YAN = [
    ['left', 1],
    ['right', -1],
  ],
  ADI = {
    hips: 'kalça',
    spine: 'bel',
    chest: 'göğüs',
    omuzlar: 'omuzlar',
    neck: 'boyun',
    head: 'baş',
    UpperArm: 'üst kol',
    LowerArm: 'ön kol',
    Hand: 'el',
    UpperLeg: 'uyluk',
    LowerLeg: 'baldır',
    Foot: 'ayak',
  };
const parcaAdi = n => {
  const m = /^(left|right)(.+)$/.exec(n);
  return m ? `${m[1] === 'left' ? 'sol' : 'sağ'} ${ADI[m[2]]}` : ADI[n];
};
const don = (q, yaw, x, y, z) => {
  const tx = 2 * (q.y * z - q.z * y),
    ty = 2 * (q.z * x - q.x * z),
    tz = 2 * (q.x * y - q.y * x),
    a = x + q.w * tx + q.y * tz - q.z * ty,
    b = y + q.w * ty + q.z * tx - q.x * tz,
    c = z + q.w * tz + q.x * ty - q.y * tx,
    C = Math.cos(yaw),
    S = Math.sin(yaw);
  return [a * C + c * S, b, -a * S + c * C];
};

// bir oyuncunun o adımdaki parçaları: { ad, a, b, r } ve yassı olanlarda { rx, rz, ux, uz }
function parcalar(r, yaw, B) {
  const L = [],
    p = n => {
      const v = r.p[n];
      return [v.x, v.y, v.z];
    },
    ekle = (ad, a, b, y, kemik) =>
      L.push(
        Array.isArray(y)
          ? {
              ad,
              a,
              b,
              r: Math.sqrt(y[0] * y[1]),
              rx: y[0],
              rz: y[1],
              ux: don(r.q[kemik], yaw, 1, 0, 0),
              uz: don(r.q[kemik], yaw, 0, 0, 1),
            }
          : { ad, a, b, r: y },
      );
  const gogus = r.p.chest ? 'chest' : 'spine',
    ust = r.p.upperChest ? 'upperChest' : gogus,
    uzat = (n, v, k) => {
      const a = p(n),
        d = don(r.q[n], yaw, ...v);
      return [a, [a[0] + d[0] * k, a[1] + d[1] * k, a[2] + d[2] * k]];
    };
  ekle('hips', p('hips'), p('spine'), B.hips, 'hips');
  if (gogus !== 'spine') ekle('spine', p('spine'), p(gogus), B.waist, 'spine');
  ekle('chest', p(gogus), p('neck'), B.chest, ust);
  ekle('omuzlar', p('leftUpperArm'), p('rightUpperArm'), B.shoulder);
  ekle('neck', p('neck'), p('head'), B.neck);
  {
    const [, m] = uzat('head', [0, 1, 0], 0.085);
    ekle('head', m, m, B.head);
  }
  for (const [y, s] of YAN) {
    ekle(y + 'UpperArm', p(y + 'UpperArm'), p(y + 'LowerArm'), B.upperArm);
    ekle(y + 'LowerArm', p(y + 'LowerArm'), p(y + 'Hand'), B.foreArm);
    ekle(y + 'Hand', ...uzat(y + 'Hand', [s, 0, 0], 0.09), B.hand);
    ekle(y + 'UpperLeg', p(y + 'UpperLeg'), p(y + 'LowerLeg'), B.thigh);
    ekle(y + 'LowerLeg', p(y + 'LowerLeg'), p(y + 'Foot'), B.shin);
    ekle(y + 'Foot', p(y + 'Foot'), p(y + 'Toes'), B.foot);
  }
  for (const c of L) {
    c.m = [0, 1, 2].map(i => (c.a[i] + c.b[i]) / 2);
    c.R = Math.hypot(c.b[0] - c.a[0], c.b[1] - c.a[1], c.b[2] - c.a[2]) / 2 + Math.max(c.r, c.rx || 0, c.rz || 0);
  }
  return L;
}
// yarıçapı r olan top (merkezi p) c parçasının ne kadar içinde (m)
function icinde(p, r, c) {
  const x = c.b[0] - c.a[0],
    y = c.b[1] - c.a[1],
    z = c.b[2] - c.a[2],
    l2 = x * x + y * y + z * z,
    px = p[0] - c.a[0],
    py = p[1] - c.a[1],
    pz = p[2] - c.a[2],
    h = l2 < 1e-12 ? 0 : (px * x + py * y + pz * z) / l2,
    u = Math.max(0, Math.min(1, h)),
    dx = px - x * u,
    dy = py - y * u,
    dz = pz - z * u;
  if (!c.rx) return r + c.r - Math.hypot(dx, dy, dz);
  const X = dx * c.ux[0] + dy * c.ux[1] + dz * c.ux[2],
    Z = dx * c.uz[0] + dy * c.uz[1] + dz * c.uz[2],
    E = (h - u) * Math.sqrt(l2);
  return r + (1 - Math.sqrt((X / c.rx) ** 2 + (Z / c.rz) ** 2 + (E / c.r) ** 2)) * c.r;
}
const derinlik = (A, B) => {
  let d = -1;
  for (const [s, t] of [
    [A, B],
    [B, A],
  ])
    for (let i = 0; i <= 4; i++) {
      const u = i / 4;
      d = Math.max(d, icinde([s.a[0] + (s.b[0] - s.a[0]) * u, s.a[1] + (s.b[1] - s.a[1]) * u, s.a[2] + (s.b[2] - s.a[2]) * u], s.r, t));
    }
  return d;
};

// K: kayıt   izler: { kim: olc().R }   ->  sınırı aşan adımlar (saniyede 30); her adımda çift başına en derin parça
export function kisiler(K, izler, sinir) {
  const O = Object.entries(K.H.oyuncu).map(([kim, o]) => ({
      kim,
      R: izler[kim],
      yaw: k => K.al(k, o.yer.ofset, 4)[3],
      B: BODY[profileOf(o.beden)],
    })),
    bulgu = [];
  for (let k = 0; k < K.H.adim; k += 2) {
    const P = O.map(o => (o.R[k].gizli ? null : { h: o.R[k].p.hips })),
      al = i => (P[i].L ??= parcalar(O[i].R[k], O[i].yaw(k), O[i].B));
    for (let i = 0; i < O.length; i++)
      for (let j = i + 1; j < O.length; j++) {
        if (!P[i] || !P[j] || P[i].h.distanceTo(P[j].h) > 2.1) continue;
        let en = null;
        for (const a of al(i))
          for (const b of al(j)) {
            if (Math.hypot(a.m[0] - b.m[0], a.m[1] - b.m[1], a.m[2] - b.m[2]) > a.R + b.R) continue;
            const d = derinlik(a, b) * 100;
            if (d > sinir && (!en || d > en.deger)) en = { d, a: [i, a], b: [j, b] };
            if (en?.d === d && en.a[1].r > en.b[1].r) [en.a, en.b] = [en.b, en.a];
          }
        if (en)
          bulgu.push({
            olcu: 'kisi',
            kim: O[en.a[0]].kim,
            eklem: parcaAdi(en.a[1].ad),
            ek: `${O[en.b[0]].kim}, ${parcaAdi(en.b[1].ad)}`,
            k,
            deger: en.d,
          }); // küçük parça büyüğün içine girer: adı önce yazılan odur
      }
  }
  return bulgu;
}
