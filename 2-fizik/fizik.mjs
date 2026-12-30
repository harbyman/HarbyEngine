// fizik.mjs: saç ve etek.  Oyun aşaması her adımda bedeni koyar ve topla() der; hepsi bitince kos() yayları baştan sona, kesintisiz koşar.
//   const f = fizikKur(govde, { yay, engel });   her adımda: govde.poz(p); f.topla();   sonra: f.kos({ yumusak: k => 0-1, ruzgar: k => [x, y, z] })
//   -> { kemik: [düğüm], don: Float64Array(adım × kemik × 4), ayrilik }
// Baş: yaylar durağan hâlinden bırakılır, ilk pozda durulana kadar dinlenir (en az OTUR, en çok OTUR_ENCOK sn; az sönümlü etek 1 sn'de durulmuyor); ardından gelen ön oyun (plandan önceki 1 sn) ivmeyi kurar.  Çekimde baştan ısıtma yok.
import { yayAyarla } from './yay_ayari.mjs';
import { tabloKur } from './tablo.mjs';
import { cekirdekKur } from './cekirdek.mjs';
import { etekKur } from './etek.mjs';
const OTUR = 1.0,
  OTUR_ENCOK = 12,
  DURGUN = 5e-5,
  HZ = 60,
  DURTME = [4, 0, 2.5],
  TARAMA = 8,
  TARAMA_SN = 0.7; // DURGUN: ucun bir adımdaki yolu (m)

export function fizikKur(govde, { yay = null, engel = [] } = {}) {
  if (!govde.yayAyarli) {
    yayAyarla(govde, yay);
    govde.yayAyarli = true;
    govde.etek = govde.dugumler.some(d => /^(Kum|Pac)_/.test(d.o.name)) ? null : etekKur(govde); // kumaşı olan modelde zincir gerekmez
  }
  const D = (govde.yayTablosu ??= tabloKur(govde, govde.etek));
  if (!D) return { topla() {}, kos: () => ({ kemik: [], don: new Float64Array(0), ayrilik: [] }) };
  const cekirdek = cekirdekKur(D, engel),
    G = [],
    taranan = govde.ayar?.tara ? new RegExp(govde.ayar.tara, 'i') : null,
    tarak = taranan ? Float64Array.from(D.kemik, b => (taranan.test(b.name) ? 1 : 0)) : null,
    arka = [];
  function dinlen(c, o, durt) {
    c.basla(G[0]);
    if (durt) for (let i = 0; i < TARAMA_SN * HZ; i++) c.adim(G[0], { ...o, ruzgar: durt });
    if (tarak) for (let i = 0; i < TARAMA_SN * HZ; i++) c.adim(G[0], { ...o, ruzgar: arka[0], paylar: tarak });
    let u = null,
      i = 0;
    for (; i < OTUR_ENCOK * HZ; i++) {
      c.adim(G[0], o);
      if (i < OTUR * HZ - 2) continue;
      const y = D.yay.map((_, j) => c.uc(j));
      let m = 0;
      if (u)
        y.forEach((p, j) => {
          m = Math.max(m, Math.abs(p[0] - u[j][0]), Math.abs(p[1] - u[j][1]), Math.abs(p[2] - u[j][2]));
        });
      u = y;
      if (i >= OTUR * HZ - 1 && m < DURGUN) break;
    }
    return Math.min(i + 1, OTUR_ENCOK * HZ) / HZ;
  }
  return {
    tablo: D,
    cekirdek,
    govdeler: G,
    topla() {
      govde.etek?.sur();
      const a = new Float64Array(D.govde.length * 7);
      D.govde.forEach((i, k) => {
        const o = D.dugum[i];
        o.position.toArray(a, k * 7);
        o.quaternion.toArray(a, k * 7 + 3);
      });
      G.push(a);
      if (!arka.length) {
        const r = govde.yer.rotation.y;
        arka.push([-TARAMA * Math.sin(r), 0, -TARAMA * Math.cos(r)]);
      }
    },
    kos({ yumusak = () => 0, ruzgar = () => [0, 0, 0] } = {}) {
      const nk = D.kemik.length,
        don = new Float64Array(G.length * nk * 4),
        kos1 = (c, durt, yaz) => {
          const sn = dinlen(c, { yumusak: yumusak(0), ruzgar: ruzgar(0) }, durt);
          yaz(0);
          for (let k = 1; k < G.length; k++) {
            c.adim(G[k], { yumusak: yumusak(k), ruzgar: ruzgar(k) });
            yaz(k);
          }
          return sn;
        };
      const uclar = [],
        dinlenme = kos1(cekirdek, null, k => {
          don.set(cekirdek.don, k * nk * 4);
          uclar.push(D.yay.map((_, i) => cekirdek.uc(i)));
        });
      // aynı oyun, saçı önce yandan itilip bırakılmış başlangıçla: tutam iki yerden hangisinde kalacağını başlangıçtan alıyorsa çekimden çekime değişir; denetim bunu görür
      const c2 = cekirdekKur(D, engel),
        ayrilik = D.yay.map(() => []);
      kos1(c2, DURTME, k =>
        D.yay.forEach((_, i) => {
          const a = uclar[k][i],
            b = c2.uc(i);
          ayrilik[i].push(Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]));
        }),
      );
      return { kemik: D.kemik, don, ayrilik, dinlenme }; // ayrilik[yay][adım]: iki başlangıcın uçları arasındaki uzaklık (m)
    },
  };
}
