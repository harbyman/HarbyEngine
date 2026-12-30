// yazi.js: filmin yazıları.  Bitmiş karenin üstüne çizilir; bulanıklık, gren ve kenar koyuluğu yazıya değmez.
//   film.js'te  yazi: 'yazi.js'  yazıyorsa filmin o dosyası okunur:   export const YAZI = { ust, satirlar, ... }
//     ust       üst başlık: 'metin' (bütün film boyunca) ya da [{ t0, t1, metin }]
//     kart      izleyici yorumu kartları, üst başlığın yerinde: [{ t0, t1, ad, metin, begeni }] (alanları kart.js'in başında); kart varken üst başlık çizilmez
//     satirlar  filmin sözleri (satirlar.js): { ad: { kim, bas, sure, kelime: [[yazı, başı, sonu], ...], kes?, obek?, yer? } }
//               kelimeler sözün kendi saatinde; kes: sözün kesildiği film anı; obek, yer: yalnız bu sözde geçerli (yer: yazının orta yüksekliği)
//     obek      ekranda bir seferde en çok kaç kelime (3)       kuyruk    son kelimeden sonra kaç sn kalır (0,30)       ustuste   iki kişi aynı anda konuşunca iki yazı üst üste (yoksa son konuşan)
//     renk      { ada: '#FF9A3D' }: söylenen kelimenin rengi; yazılmayan sırayla renk alır                               yer       { alt, ust }: yazıların orta yüksekliği, tasarım pikseli
//     ciz(ctx, t, { en, boy })   filmin kendi katmanı (kart, sayaç...), tasarım ölçüsünde, altyazının altında            yazitipi  { ad: '/film/x.ttf' }: onun kullanacağı yazı tipleri
// Tasarım ölçüsü dikey filmde 1080x1920, yatayda 1920x1080.
import * as THREE from 'three';
import { gecis, TamEkran } from './tamekran.js';
import { kartDenetle, kartAni, kartCiz, kartGirisi } from './kart.js';

const YAZITIPI = '"ArchivoBlack", "Archivo Black", "Arial Black", sans-serif';
const RENK = ['#FF9A3D', '#3DF2B0', '#8FD3FF', '#C59BFF', '#FF6B6B', '#FFD84D']; // rengi yazılmayan oyuncular, ilk söze giriş sırasıyla
export const DUZEN = {
  dikey: { en: 1080, alt: { y: 1470, boy: 76, en: 900 }, ust: { y: 330, boy: 58, en: 900 } }, // üst başlık Instagram'ın üst çubuğunun altında
  yatay: { en: 1920, alt: { y: 936, boy: 60, en: 1400 }, ust: { y: 92, boy: 46, en: 1500 } },
};
const ALANLAR = ['ust', 'satirlar', 'obek', 'kuyruk', 'ustuste', 'renk', 'yer', 'ciz', 'yazitipi', 'kart'];
const kis = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x)),
  cikis3 = u => 1 - (1 - kis(u)) ** 3;

// Karenin bir bandına oturan 2B tuval.  Yalnız içi değişince karta yeniden yüklenir.
class Bant {
  constructor(ekran, olcek, boy, { x = 0, y, en, yuk }) {
    const px = v => Math.round(v * olcek),
      t = document.createElement('canvas');
    t.width = px(en);
    t.height = px(yuk);
    this.ekran = ekran;
    this.g = t.getContext('2d', { willReadFrequently: true });
    this.kur = () => this.g.setTransform(olcek, 0, 0, olcek, -px(x), -px(y));
    this.hal = null;
    this.taban = boy - px(y) - t.height;
    this.doku = new THREE.CanvasTexture(t);
    Object.assign(this.doku, {
      generateMipmaps: false,
      minFilter: THREE.NearestFilter,
      magFilter: THREE.NearestFilter,
      premultiplyAlpha: true,
      colorSpace: THREE.NoColorSpace,
    });
    this.m = gecis(
      /* glsl */ `uniform sampler2D tK; uniform vec4 uYer;
void main() { ivec2 p = ivec2( gl_FragCoord.xy - uYer.xy ); if ( p.x < 0 || p.y < 0 || p.x >= int( uYer.z ) || p.y >= int( uYer.w ) ) discard; gl_FragColor = texelFetch( tK, p, 0 ); }`,
      { tK: this.doku, uYer: new THREE.Vector4(px(x), this.taban, t.width, t.height) },
      {
        transparent: true,
        blending: THREE.CustomBlending,
        blendEquation: THREE.AddEquation,
        blendSrc: THREE.OneFactor,
        blendDst: THREE.OneMinusSrcAlphaFactor,
        blendSrcAlpha: THREE.ZeroFactor,
        blendDstAlpha: THREE.OneFactor,
      },
    );
  }
  // hal: çizilecek şeyin adı; aynıysa eldeki doku kullanılır.  kaydir: bant kaç piksel aşağıda
  ciz(hal, yap, nereye, kaydir = 0) {
    if (hal !== this.hal) {
      const g = this.g;
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.clearRect(0, 0, g.canvas.width, g.canvas.height);
      this.kur();
      g.save();
      yap(g);
      g.restore();
      this.doku.needsUpdate = true;
      this.hal = hal;
    }
    this.m.uniforms.uYer.value.y = this.taban - kaydir;
    this.ekran.ciz(this.m, nereye);
  }
}

// Sözleri ekrana sığan öbeklere böler: noktalamada ya da `obek` kelimede bir.  Süreler film saatinde.
export function obekle(satirlar, { obek = 3, kuyruk = 0.3, ustuste = false } = {}) {
  const L = [];
  for (const [ad, s] of Object.entries(satirlar || {})) {
    if (!Number.isFinite(s.bas)) throw new Error(`yazi: '${ad}' sözünün başı (bas) yok`);
    if (!s.kelime?.length) continue; // gülüş, nefes: yazısı olmaz
    let d = [];
    s.kelime.forEach(([yazi, a, b], i) => {
      d.push({ yazi, bas: s.bas + a, son: s.bas + b });
      if (/[.?!,—]$/.test(yazi) || d.length >= (s.obek ?? obek) || i === s.kelime.length - 1) {
        L.push({ ad, s, kelime: d, kim: s.kim });
        d = [];
      }
    });
  }
  L.sort((a, b) => a.kelime[0].bas - b.kelime[0].bas);
  L.forEach((o, i) => {
    o.t0 = o.kelime[0].bas - 0.05;
    o.t1 = o.kelime.at(-1).son + kuyruk;
    const sonraki = ustuste ? L.slice(i + 1).find(x => x.s === o.s) : L[i + 1];
    if (sonraki) o.t1 = Math.min(o.t1, sonraki.kelime[0].bas - (ustuste || sonraki.s === o.s ? 0.05 : 0.07));
    if (o.s.sure) o.t1 = Math.min(o.t1, o.s.bas + o.s.sure + 0.3);
    if (o.s.kes != null) o.t1 = Math.min(o.t1, o.s.kes); // sözü kurgu kesiyorsa yazı da görüntüyle birlikte kesilir
  });
  L.forEach((o, i) => {
    const e = L[i - 1];
    o.surer = !!e && e.s === o.s && e.t1 >= o.t0 - 0.1;
  }); // aynı sözün devamı yumuşak girmez, yerinde değişir
  return L;
}

export async function yaziKur({ renderer, en, boy, FILM }) {
  const { YAZI } = await import('/film/' + FILM.yazi);
  if (!YAZI) throw new Error(`${FILM.yazi} YAZI dışa aktarmıyor`);
  for (const k of Object.keys(YAZI))
    if (!ALANLAR.includes(k)) throw new Error(`${FILM.yazi}: bilinmeyen alan '${k}' (${ALANLAR.join(', ')})`);
  for (const [ad, yol] of Object.entries({ ArchivoBlack: '/fonts/ArchivoBlack.ttf', ...YAZI.yazitipi })) {
    const f = new FontFace(ad, `url(${yol})`);
    await f.load();
    document.fonts.add(f);
  }
  const D = DUZEN[en > boy ? 'yatay' : 'dikey'],
    olcek = en / D.en,
    orta = D.en / 2,
    renk = {
      ...Object.fromEntries([...new Set(Object.values(YAZI.satirlar || {}).map(s => s.kim))].map((k, i) => [k, RENK[i % RENK.length]])),
      ...YAZI.renk,
    },
    altY = YAZI.yer?.alt ?? D.alt.y,
    ustY = YAZI.yer?.ust ?? D.ust.y,
    ekran = new TamEkran(renderer),
    L = obekle(YAZI.satirlar, YAZI);
  if (YAZI.kart) kartDenetle(YAZI.kart);
  const ustler = !YAZI.ust ? [] : typeof YAZI.ust === 'string' ? [{ t0: -1, t1: 1e9, metin: YAZI.ust }] : YAZI.ust.map(u => ({ ...u }));
  const bant = {
    alt: L.length && new Bant(ekran, olcek, boy, { y: altY - D.alt.boy * 6, en: D.en, yuk: D.alt.boy * 9 }),
    ust: ustler.length && new Bant(ekran, olcek, boy, { y: ustY - D.ust.boy * 2.4, en: D.en, yuk: D.ust.boy * 4.8 }),
    kart: YAZI.kart?.length && new Bant(ekran, olcek, boy, { y: 120, en: D.en, yuk: 800 }),
    film: YAZI.ciz && new Bant(ekran, olcek, boy, { y: 0, en: D.en, yuk: (D.en * boy) / en }),
  };

  const satirla = (P, ara, en) => {
    const S = [[]];
    let w = 0;
    for (const p of P) {
      if (S.at(-1).length && w + ara + p.en > en) {
        S.push([]);
        w = 0;
      }
      S.at(-1).push(p);
      w += (w ? ara : 0) + p.en;
    }
    return S;
  };
  // bir öbek, ortası y'de; yalniz: yalnız yüksekliğini söyler
  function obekCiz(g, t, o, y, yalniz = false) {
    const b = D.alt.boy,
      ara = b * 0.42,
      olc = m => g.measureText(m).width;
    g.font = `${b}px ${YAZITIPI}`;
    // sütundan geniş kelime tirelerinden bölünür, yine sığmazsa küçülür
    let P = o.kelime.flatMap(k => (olc(k.yazi) <= D.alt.en ? [{ ...k }] : k.yazi.split(/(?<=-)/).map(yazi => ({ ...k, yazi }))));
    const genis = Math.max(...P.map(p => olc(p.yazi)));
    let punto = b;
    if (genis > D.alt.en) {
      punto = Math.floor((b * D.alt.en) / genis);
      g.font = `${punto}px ${YAZITIPI}`;
    }
    P = P.map(p => ({ ...p, en: olc(p.yazi) }));
    const S = satirla(P, ara, D.alt.en),
      aralik = b * 1.1;
    if (yalniz) return S.length * aralik;
    const giris = o.surer ? 1 : cikis3((t - o.t0) / 0.12),
      y0 = y - ((S.length - 1) * aralik) / 2 + (1 - giris) * 16;
    g.save();
    g.globalAlpha = giris;
    g.lineJoin = 'round';
    g.textBaseline = 'alphabetic';
    g.textAlign = 'left';
    S.forEach((satir, i) => {
      let x = orta - (satir.reduce((a, p) => a + p.en, 0) + ara * (satir.length - 1)) / 2;
      for (const p of satir) {
        const simdi = t >= p.bas - 0.03 && t < Math.max(p.son, p.bas + 0.2) + 0.04,
          buyu = simdi ? 1 + Math.min(0.07, (0.45 * ara) / p.en) * cikis3((t - p.bas) / 0.2) : 1;
        g.save();
        g.translate(x + p.en / 2, y0 + i * aralik - b * 0.35);
        g.scale(buyu, buyu);
        g.shadowColor = 'rgba(0,0,0,0.6)';
        g.shadowBlur = 16 * olcek;
        g.shadowOffsetY = 4 * olcek;
        g.lineWidth = Math.round(b * 0.15);
        g.strokeStyle = '#07080b';
        g.strokeText(p.yazi, -p.en / 2, b * 0.35);
        g.shadowColor = 'transparent';
        g.fillStyle = simdi ? renk[p.kim ?? o.kim] || '#fff' : 'rgba(255,255,255,0.96)';
        g.fillText(p.yazi, -p.en / 2, b * 0.35);
        g.restore();
        x += p.en + ara;
      }
    });
    g.restore();
  }
  const adim = (o, t) =>
    o.kelime
      .map(k => (t < k.bas - 0.03 ? 'a' : t < k.bas + 0.2 ? t.toFixed(3) : t < Math.max(k.son, k.bas + 0.2) + 0.04 ? 'b' : 'c'))
      .join() + (o.surer || t > o.t0 + 0.12 ? '' : t.toFixed(3)); // resmi belirleyen her şey
  function altCiz(g, t, A) {
    if (A.length === 1) return obekCiz(g, t, A[0], altY);
    const yeni = obekCiz(g, t, A[1], altY, true),
      eski = obekCiz(g, t, A[0], 0, true);
    obekCiz(g, t, A[1], altY);
    obekCiz(g, t, A[0], altY - yeni / 2 - eski / 2 - 18);
  }
  // başlıklar kurulurken bölünür: uzun başlık çekimin ortasında değil başında söylenir
  const ustFont = `${D.ust.boy}px ${YAZITIPI}`;
  for (const u of ustler) {
    const g = bant.ust.g;
    g.font = ustFont;
    u.satir = satirla(
      u.metin.split(' ').map(yazi => ({ yazi, en: g.measureText(yazi + ' ').width })),
      0,
      D.ust.en,
    ).map(s => s.map(p => p.yazi).join(' '));
    if (u.satir.length > 2) throw new Error(`${FILM.yazi}: üst başlık iki satıra sığmıyor, kısalt: ${u.satir.join(' / ')}`);
  }
  function ustCiz(g, S) {
    const b = D.ust.boy,
      aralik = b * 1.2,
      y0 = ustY - ((S.length - 1) * aralik) / 2;
    g.font = ustFont;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.lineJoin = 'round';
    g.shadowColor = 'rgba(0,0,0,0.55)';
    g.shadowBlur = 14 * olcek;
    g.shadowOffsetY = 3 * olcek;
    g.lineWidth = (11 * b) / 58;
    g.strokeStyle = '#000';
    S.forEach((s, i) => g.strokeText(s, orta, y0 + i * aralik));
    g.shadowColor = 'transparent';
    g.fillStyle = '#fff';
    S.forEach((s, i) => g.fillText(s, orta, y0 + i * aralik));
  }
  return {
    ciz(t, nereye) {
      if (bant.film) bant.film.ciz(t.toFixed(4), g => YAZI.ciz(g, t, { en: D.en, boy: (D.en * boy) / en }), nereye);
      const kn = YAZI.kart ? kartAni(YAZI.kart, t) : -1;
      if (kn >= 0) bant.kart.ciz(`${kn}:${kartGirisi(YAZI.kart[kn], t).toFixed(4)}`, g => kartCiz(g, YAZI.kart, kn, t), nereye);
      const u = kn < 0 && ustler.find(x => t >= x.t0 && t < x.t1);
      if (u) bant.ust.ciz(u.metin, g => ustCiz(g, u.satir), nereye);
      const A = L.filter(o => t >= o.t0 && t < o.t1).slice(YAZI.ustuste ? -2 : -1);
      if (A.length)
        bant.alt.ciz(
          A.map(o => L.indexOf(o) + ':' + adim(o, t)).join('|'),
          g => altCiz(g, t, A),
          nereye,
          Math.round(((A.at(-1).s.yer ?? altY) - altY) * olcek),
        );
    },
  };
}
