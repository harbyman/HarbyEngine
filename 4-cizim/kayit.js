// kayit.js: hesaplanmış oyunun okuyucusu (biçim: motor/KAYIT.md).  Oyun, yay ve yüz hesabı burada yapılmaz; sayılar son hâlidir.
//   const K = await kayitAc('ornek', 'selam');   K.oku(t)  ->  K.D: bütün kanalların planın t. saniyesindeki değeri
// Dördeyler kısa yoldan slerp, öbürleri doğrusal.  Kesmenin iki yanı birbirine karışmaz.  Plan dışı an uçtaki adıma sabitlenir.
const al = async (film, plan, uzanti) => {
  const c = await fetch(`/film/kayit/${plan}.${uzanti}`, { cache: 'no-store' });
  if (!c.ok) throw new Error(`kayıt yok: ${film}/${plan}.${uzanti}`);
  return c;
};
export async function kayitAc(film, plan) {
  const [h, ham] = await Promise.all([al(film, plan, 'json').then(c => c.json()), al(film, plan, 'bin').then(c => c.arrayBuffer())]);
  return new Kayit(h, new Float32Array(ham));
}
// bu planlarda kim, hangi modelle oynuyor: { ada: 'ORNEK', ... }
export async function kadroOku(film, planlar) {
  const K = {};
  for (const h of await Promise.all(planlar.map(p => al(film, p, 'json').then(c => c.json()))))
    for (const [ad, o] of Object.entries(h.oyuncu))
      if ((K[ad] ??= o.model) !== o.model) throw new Error(`${h.plan}: ${ad} başka planda ${K[ad]}, burada ${o.model}`);
  return K;
}
// karakterlerin malzeme dokunuşları (models/<AD>.json): { kim: [[desen, { ... }], ...] }
// boyali: açıksa boyalı görünüşün satırları da eklenir
export async function dokunusOku(film, planlar, boyali = false) {
  const T = {};
  for (const h of await Promise.all(planlar.map(p => al(film, p, 'json').then(c => c.json()))))
    for (const [ad, o] of Object.entries(h.oyuncu)) {
      const L = [...(o.malzeme ?? []), ...((boyali && o.boyali) || [])];
      if (L.length) T[ad] = L.map(([desen, d]) => [new RegExp(desen), d]);
    }
  return T;
}

// b[bo..] <- a'nın iki dördeyi arasında kısa yol
function donusAra(b, bo, a, i0, i1, u) {
  const x0 = a[i0],
    y0 = a[i0 + 1],
    z0 = a[i0 + 2],
    w0 = a[i0 + 3];
  let x1 = a[i1],
    y1 = a[i1 + 1],
    z1 = a[i1 + 2],
    w1 = a[i1 + 3],
    c = x0 * x1 + y0 * y1 + z0 * z1 + w0 * w1,
    p,
    q;
  if (c < 0) {
    c = -c;
    x1 = -x1;
    y1 = -y1;
    z1 = -z1;
    w1 = -w1;
  }
  if (c > 0.99995) {
    p = 1 - u;
    q = u;
  } else {
    const t = Math.acos(c),
      s = Math.sin(t);
    p = Math.sin((1 - u) * t) / s;
    q = Math.sin(u * t) / s;
  }
  const x = p * x0 + q * x1,
    y = p * y0 + q * y1,
    z = p * z0 + q * z1,
    w = p * w0 + q * w1,
    n = 1 / Math.hypot(x, y, z, w);
  b[bo] = x * n;
  b[bo + 1] = y * n;
  b[bo + 2] = z * n;
  b[bo + 3] = w * n;
}

export class Kayit {
  constructor(h, ham) {
    if (h.surum !== 1) throw new Error(`kayıt sürümü ${h.surum}, 1 bekleniyordu`);
    if (ham.length !== h.adim * h.kanal)
      throw new Error(`${h.plan}: kayıtta ${ham.length} sayı var, ${h.adim} adım x ${h.kanal} kanal bekleniyordu`);
    for (let i = 0; i < ham.length; i++)
      if (!Number.isFinite(ham[i])) throw new Error(`${h.plan}: ${(i / h.kanal) | 0}. adımın ${i % h.kanal}. kanalı sayı değil`);
    this.h = h;
    this.ham = ham;
    this.D = new Float32Array(h.kanal);
    this.kesme = [...(h.kesme || [])].sort((a, b) => a - b);
    // dördey tutan kanalların başları: düğüm dönüşleri, kamera, eşya
    const don = [];
    for (const o of Object.values(h.oyuncu)) o.don.dugum.forEach((_, i) => don.push(o.don.ofset + i * 4));
    don.push(h.kamera.ofset + 3);
    for (const e of h.esya || []) don.push(e.ofset + 3);
    this.don = Int32Array.from(don);
    this.kam = Object.fromEntries(h.kamera.ad.map((a, i) => [a, h.kamera.ofset + i]));
    this.deg = Object.fromEntries((h.deger?.ad || []).map((a, i) => [a, h.deger.ofset + i]));
    this.esy = Object.fromEntries((h.esya || []).map(e => [e.ad, e.ofset]));
  }
  // t (sn, plan içinde) iki kesme arasındaki [bas, bit) parçasına kırpılır: bulanıklığın perdesi kesmeyi aşmaz
  parca(t) {
    let bas = 0,
      bit = this.h.sure;
    for (const c of this.kesme) {
      if (c <= t) bas = c;
      else {
        bit = c;
        break;
      }
    }
    return [bas, bit];
  }
  oku(t) {
    const { hz, adim, kanal } = this.h,
      a = this.ham,
      D = this.D,
      s = Math.min(adim - 1, Math.max(0, t * hz)),
      i = Math.min(adim - 1, Math.floor(s + 1e-7));
    let u = i === adim - 1 ? 0 : Math.max(0, s - i),
      i0 = i * kanal;
    for (const c of this.kesme)
      if (c > i / hz && c <= (i + 1) / hz) {
        if (t >= c) i0 += kanal;
        u = 0;
      }
    if (u < 1e-6) {
      D.set(a.subarray(i0, i0 + kanal));
      return D;
    }
    const i1 = i0 + kanal;
    for (let k = 0; k < kanal; k++) D[k] = a[i0 + k] + (a[i1 + k] - a[i0 + k]) * u;
    for (const k of this.don) donusAra(D, k, a, i0 + k, i1 + k, u);
    return D;
  }
  deger(ad) {
    const o = this.deg[ad];
    if (o === undefined) throw new Error(`${this.h.plan}: kayıtta "${ad}" değeri yok`);
    return this.D[o];
  }
}
