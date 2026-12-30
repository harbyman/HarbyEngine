// sayfa.js: çizim sayfası.  KAYIT.md'deki window arayüzünü verir; modeller ve oda bir kez yüklenir, planlar arasında yalnız kayıt değişir.
//   sürücü verir: ?en &boy &fps &bicim &sahne=cati.js (planların mekânı; bir açılış tek mekân yükler) &planlar=a,b (yalnız bu planların oyuncuları yüklenir)      elle: &bulanik=0 (kare başına tek an, hızlı bakış)   &n=8 (örnek sayısını sabitler)   &olc=1 (geçiş dökümü, window.dokum)   &gorunum=yalin|yeni|parlama,kumas (gorunum.js; yazılmazsa film.js'teki)
import * as THREE from 'three';
import { FILM } from '/film/film.js';
import { kayitAc, kadroOku, dokunusOku, Kayit } from './kayit.js';
import { oyuncuKur } from './oyuncu.js';
import { cizimKur } from './cizim.js';
import { perde, hareket, ornekSayisi, halton, yumusak } from './bulanik.js';
import { aktarKur } from './aktar.js';
import { gorunumCoz } from './gorunum.js';
import { pikselOlcegi } from './tamekran.js';
import { SURME, GOZ, ayarla } from './ayar.js';
import { KALABALIK, yakinlik, oyuncuDokulari } from './kalabalik.js';

const Q = new URLSearchParams(location.search),
  sayi = (ad, v) => (Q.has(ad) ? Number(Q.get(ad)) : v),
  en = sayi('en', FILM.en),
  boy = sayi('boy', FILM.boy),
  fps = sayi('fps', FILM.fps),
  BULANIK = Q.get('bulanik') !== '0';
let sabitN = sayi('n', 0);
const kareSayisi = p => Math.round((p.t0 + p.sure) * fps) - Math.round(p.t0 * fps);

const tuval = document.createElement('canvas'),
  renderer = new THREE.WebGLRenderer({
    canvas: tuval,
    alpha: false,
    antialias: false,
    depth: false,
    stencil: false,
    powerPreference: 'high-performance',
  }),
  gl = renderer.getContext();
renderer.setPixelRatio(1);
renderer.setSize(4, 4, false);
renderer.autoClear = false;
renderer.toneMapping = THREE.NoToneMapping;
renderer.info.autoReset = false;
// Çizim sırası: önce oda, sonra oyuncuların parçaları modeldeki sırayla.  three malzemenin kuruluş sırasına bakar, o da dokuların yüklenme hızına bağlı: üst üste binen birkaç piksel açılıştan açılışa değişiyordu
renderer.setOpaqueSort(
  (a, b) =>
    a.groupOrder - b.groupOrder ||
    a.renderOrder - b.renderOrder ||
    !!a.group - !!b.group ||
    (a.group ? a.id - b.id || a.group.materialIndex - b.group.materialIndex : a.material.id - b.material.id || a.z - b.z || a.id - b.id),
);
let kopuk = null;
tuval.addEventListener('webglcontextlost', () => {
  kopuk = new Error('WebGL bağlamı kayboldu');
});
renderer.debug.onShaderError = (g, p, v, f) => {
  const m =
    [v, f]
      .map(x => g.getShaderInfoLog(x))
      .filter(Boolean)
      .join(' ')
      .trim() || g.getProgramInfoLog(p);
  const kaynak = g.getShaderSource(f) ?? '',
    durum = `köşe ${g.getShaderParameter(v, g.COMPILE_STATUS)}, piksel ${g.getShaderParameter(f, g.COMPILE_STATUS)}, bağlama ${g.getProgramParameter(p, g.LINK_STATUS)}, bağlam kayıp ${g.isContextLost()}`,
    kim = [/#define SHADER_NAME (\S+)/.exec(kaynak)?.[1], ...(kaynak.match(/^#define (?:TEN|YUZ|SAC|GOZ|GOLGE_ALIR|USE_\w+)\b/gm) ?? []).map(x => x.slice(8)), ...(kaynak.match(/uniform \w+ (?:uHava|uAsin|uTenK|uYU|uGuc)\b/g) ?? []).map(x => x.split(' ')[2])].filter(Boolean).join(' ');
  kopuk ??= new Error(`gölgelendirici derlenmedi [${durum}] [${kim}] ${kaynak.length} harf: ${m}`.slice(0, 900));
  throw kopuk;
};
const kart = (() => {
  const d = gl.getExtension('WEBGL_debug_renderer_info');
  return d ? gl.getParameter(d.UNMASKED_RENDERER_WEBGL) : null;
})();
window.bilgi = { kart, en, boy, fps, planlar: FILM.planlar.map(p => ({ ad: p.ad, kare: kareSayisi(p) })) };

const gorunum = gorunumCoz(Q.get('gorunum') || FILM.gorunum),
  aktar = aktarKur({ gl, en, boy, bicim: Q.get('bicim') || 'yuv420' });
renderer.resetState();
const kayitlar = new Map(),
  kayit = ad => {
    if (!kayitlar.has(ad)) kayitlar.set(ad, kayitAc(FILM.ad, ad));
    return kayitlar.get(ad);
  },
  sure = {},
  olcum = { kare: 0, ornek: 0 };
let C = null,
  S = null,
  O = {},
  Y = null,
  plan = null,
  P = null,
  K = null,
  saat = null;
// kalabalığın perdesi (cogalt.js, poz): başka bir filmin hesaplanmış oyunu, yolu sahne.js'te yazar
const perdeler = new Map(),
  perdeAc = async yol => {
    const [h, b] = await Promise.all(
      ['json', 'bin'].map(async u => {
        const c = await fetch(`${yol}.${u}`, { cache: 'no-store' });
        if (!c.ok) throw new Error(`kalabalığın perdesi yok: ${yol}.${u} (önce o film hesaplanır)`);
        return u === 'json' ? c.json() : c.arrayBuffer();
      }),
    );
    perdeler.set(yol, new Kayit(h, new Float32Array(b)));
  };

// Dokular karta çıkarılır, çözülmüş resimler bellekten düşer (kalabalık filmde ~1 GB tutar).
function dokulariYukle() {
  const L = new Set();
  C.dunya.traverse(o => {
    for (const m of [].concat(o.material || []))
      for (const v of [...Object.values(m), ...Object.values(m.uniforms || {}).map(u => u?.value)])
        if (v?.isTexture && v.source.data instanceof ImageBitmap && v.source.data.width) L.add(v);
  });
  for (const t of L) renderer.initTexture(t);
  for (const b of new Set([...L].map(t => t.source.data))) b.close();
  return L.size;
}
window.hazir = (async () => {
  const t0 = performance.now(),
    sahne = Q.get('sahne') || 'sahne.js',
    { sahneKur, GORUNUS, KAMERA } = await import('/film/' + sahne);
  C = cizimKur({ renderer, en, boy, gorunus: GORUNUS, kameraAralik: KAMERA, gorunum });
  renderer.resetState();
  S = await sahneKur({ renderer, ao: C.ao });
  sure.oda = performance.now() - t0;
  renderer.resetState();
  // kim oynuyor: bu açılışın planlarının kaydından.  sahne.js'in oyuncular'ı yalnız ek ayar (ek, gizli, yuzEki ...)
  const t1 = performance.now(),
    mekandakiler = FILM.planlar.filter(p => (p.sahne ?? 'sahne.js') === sahne).map(p => p.ad),
    acilan = Q.get('planlar')?.split(',') ?? mekandakiler,
    kadro = await kadroOku(FILM.ad, acilan),
    dokunus = await dokunusOku(FILM.ad, acilan, gorunum.boya);
  if (mekandakiler.every(p => acilan.includes(p)))
    for (const a of Object.keys(S.oyuncular ?? {}))
      if (!kadro[a]) console.warn(`${sahne}: oyuncular içinde "${a}" için ayar var, ama bu mekânın hiçbir planında oynamıyor`);
  const kur = async ([ad, model]) => {
    const o = S.oyuncular?.[ad] ?? {};
    if (o.model && o.model !== model) throw new Error(`${ad}: ${sahne} ${o.model} diyor, kayıt ${model}`);
    O[ad] = await oyuncuKur({
      ...o,
      ek: [...(dokunus[ad] ?? []), ...(o.ek ?? [])],
      model,
      gorunum,
      url: `/models/${model}.vrm`,
      isik: C.studyo.oyuncuya(ad),
    });
  };
  if (Object.keys(kadro).length < KALABALIK) await Promise.all(Object.entries(kadro).map(kur));
  else {
    // teker teker: bütün modellerin çözülmüş resimleri aynı anda bellekte durmasın
    const yakin = yakinlik(
      (await Promise.allSettled(mekandakiler.map(kayit))).filter(x => x.value).map(x => x.value),
      boy,
    );
    window.bilgi.kalabalik = { once: 0, sonra: 0 };
    for (const x of Object.entries(kadro)) {
      await kur(x);
      const r = await oyuncuDokulari(renderer, O[x[0]].grup, yakin[x[0]]);
      window.bilgi.kalabalik.once += r.once;
      window.bilgi.kalabalik.sonra += r.sonra;
    }
    renderer.resetState();
  }
  sure.model = performance.now() - t1;
  if (FILM.yazi) Y = await (await import('./yazi.js')).yaziKur({ renderer, en, boy, FILM }); // başlık ve altyazı
  for (const y of new Set(
    Object.values(O)
      .map(o => o.pozKaydi)
      .filter(Boolean),
  ))
    await perdeAc(y);
  C.bagla(S, O);
  const t2 = performance.now();
  await C.derle();
  sure.derleme = performance.now() - t2;
  const t3 = performance.now();
  sure.doku = dokulariYukle();
  sure.dokuMs = performance.now() - t3;
  if (Q.get('olc') === '1') {
    const { kartSaati } = await import('./olcum/kartsaat.js');
    saat = kartSaati(renderer, { sahne: C.dunya });
  }
  window.ic = {
    THREE,
    renderer,
    C,
    S,
    O,
    sure,
    get K() {
      return K;
    },
    ayarla({ n = 0, ...o }) {
      sabitN = n;
      ayarla(o);
    },
  }; // yalnız ölçüm
})();

window.planAc = async ad => {
  plan = FILM.planlar.find(p => p.ad === ad);
  if (!plan) throw new Error('film.js içinde plan yok: ' + ad);
  K = await kayit(ad);
  P = S.plan(ad);
  if (Math.abs(K.h.t0 - plan.t0) > 1e-4 || Math.abs(K.h.sure - plan.sure) > 1e-4)
    throw new Error(`${ad}: kayıt ${K.h.t0}+${K.h.sure} sn, film.js ${plan.t0}+${plan.sure} sn; kaydı yenile`);
  // filmin hazırlığı (örtü gibi) başka bir planın duruşunu isteyebilir
  await S.hazirla(ad, async (p, oyuncu, anlar, secim) => {
    const k = await kayit(p),
      o = O[oyuncu],
      L = [];
    if (!o) throw new Error(`${ad}: hazırlık yüklenmemiş oyuncu istiyor: ${oyuncu}`);
    o.bagla(k.h.oyuncu[oyuncu]);
    for (const t of anlar) {
      o.an(k.oku(t));
      for (const x of o.noktalar(secim)) L.push(x);
    }
    return L;
  });
  for (const [a, o] of Object.entries(O)) {
    const h = K.h.oyuncu[a];
    o.grup.visible = !!h;
    if (h) o.bagla(h);
  }
  for (const a of Object.keys(K.h.oyuncu))
    if (!O[a]) throw new Error(`${ad}: kayıttaki oyuncu sahnede yok ya da bu açılışta yüklenmedi: ${a}`);
  C.planAc(P);
  olcum.kare = olcum.ornek = 0;
};

const sahnedekiler = () => Object.fromEntries(Object.entries(O).filter(([a]) => K.h.oyuncu[a]));
function anKur(t, kayma = null) {
  // planın t. saniyesi: duruş, kamera, eşya; ışık tarifini döndürür
  const D = K.oku(t);
  for (const a of Object.values(sahnedekiler())) {
    a.an(D);
    if (a.pozKaydi) a.kopyalariKur(perdeler.get(a.pozKaydi), { ad: plan.ad, t, ft: plan.t0 + t, K }, D);
  }
  C.kameraKur(D, K.kam, kayma);
  return S.an({ ad: plan.ad, t, ft: plan.t0 + t, t0: plan.t0, K, kamera: C.kamera, oyuncular: O });
}
function anCiz(t, kayma, pay, oran, bolum) {
  // bir örnek
  const I = anKur(t, kayma),
    D = K.D,
    o = K.kam,
    ap = D[o.aciklik],
    net =
      ap > 0
        ? {
            odak: D[o.odak],
            aciklik: (0.0052 * ap * boy) / (2 * Math.tan((D[o.fov] * Math.PI) / 360)),
            encok: 20 * pikselOlcegi(en, boy),
            olu: 0.1,
          }
        : null;
  C.ciz({ I, pay, net, oran, bolum });
}
window.ciz = k => {
  if (kopuk) throw kopuk;
  const t = k / fps,
    tohum = Math.round(plan.t0 * fps) + k;
  let N = 1,
    T0 = t,
    T1 = t,
    px = 0;
  if (BULANIK) {
    [T0, T1] = perde(K, t, P.perde, fps);
    const gozKurali = plan.goz || GOZ ? yumusak((t - 0.3) / 0.3) : 0,
      H = hareket({
        gozKurali,
        K,
        oyuncular: sahnedekiler(),
        kamera: C.kamera,
        kameraKur: D => C.kameraKur(D, K.kam),
        en,
        boy,
        anlar: [T0, (T0 + T1) / 2, T1],
        sabit: S.sabit || [],
      });
    if (gozKurali) {
      T0 = t - (t - T0) * H.goz;
      T1 = t + (T1 - t) * H.goz;
      H.px *= H.goz;
    }
    window.sonGoz = H.goz;
    px = H.px;
    N = sabitN || ornekSayisi(px);
  }
  C.birikim.temizle();
  const bolum = saat?.bolum,
    adim = (T1 - T0) / N,
    sur = SURME && N > 1 && px / N > 0.5;
  for (let i = 0; i < N; i++) {
    const s = N === 1 ? t : T0 + adim * (i + 0.5);
    if (sur) {
      anKur(s - adim / 2);
      C.sakla();
    } // hız örneğin kendi dilimi içinde ölçülür: dilimin başından ortasına
    C.faz(i, N);
    anCiz(s, N === 1 ? null : [halton(i + 1, 2) - 0.5, halton(i + 1, 3) - 0.5], 1 / N, sur ? 2 : 0, bolum);
  }
  K.oku(t);
  C.birikim.bitir(S.parlama(K), tohum);
  Y?.ciz(plan.t0 + t, C.birikim.cikis);
  olcum.kare++;
  olcum.ornek += N;
  window.sonN = N;
};
const cikisDoku = () => renderer.properties.get(C.birikim.cikis.texture).__webglTexture;
window.kareGonder = k => {
  const s = aktar.gonder(k, cikisDoku());
  renderer.resetState();
  return s;
};
window.bosalt = () => aktar.bosalt();
window.olcum = () => ({ aktar: { ...aktar.olcum }, ...olcum, sure });
window.dokum = async kareler => {
  saat.basla();
  const n0 = olcum.ornek;
  for (const k of kareler) window.ciz(k);
  saat.bitir();
  return { ornek: olcum.ornek - n0, ...(await saat.oku()) };
};
