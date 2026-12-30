// cizim.js: bir anın bütün geçişleri, sırasıyla:  derinlik -> köşe karartması -> ana ışığın gölgesi -> lambanın gölgesi -> ana çizim -> ışıltı -> son renk -> (bulanık karede) sürme -> birikim
import * as THREE from 'three';
import { Golgeler, odaParcalari, zeminKur } from './golge.js';
import { netlikKur } from './netlik.js';
import { TamEkran, hedef } from './tamekran.js';
import { karartmaKur } from './karartma.js';
import { sonKur } from './son.js';
import { studyoKur } from './studyo.js';
import { yerGolgesiKur } from './yergolgesi.js';
import { birikimKur } from './bulanik.js';
import { surmeKur } from './surme.js';
import { yansimaKur } from './yansima.js';
import { odaMalzemesi } from './odamalzeme.js';
import { camKopyaKur } from './camkopya.js';
import { havaKur } from './hava.js';
import { duzAnahtar, kafaKur } from './duzkafa.js';
import { yagliKur } from './yagli.js';
import { KENAR, TAM, SEYREK } from './ayar.js';

// gorunum: açık görünüş düzeltmeleri (gorunum.js)
export function cizimKur({ renderer, en, boy, gorunus, kameraAralik, gorunum = {} }) {
  const G = gorunus,
    S = studyoKur({ en, boy, gorunum }),
    ekran = new TamEkran(renderer),
    golgeler = new Golgeler({ renderer, isik: S.ana, isikU: S.U, ...G.golge, yapisik: gorunum.golge }),
    K = karartmaKur({ ekran, en, boy, golgeler, faz: S.U.uFaz.value, suz: S.U.uSuz.value, ...G.karartma });
  const ana = hedef(en, boy, THREE.HalfFloatType, {
      depthBuffer: true,
      samples: KENAR,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      ...(gorunum.netlik && { depthTexture: new THREE.DepthTexture(en, boy, THREE.UnsignedIntType) }),
    }),
    netlik = gorunum.netlik
      ? netlikKur({ ekran, en, boy, kaynak: ana.texture, derinlik: ana.depthTexture, govde: K.derinlik, faz: S.U.uFaz.value })
      : null,
    son = sonKur({ ekran, en, boy, derinlik: K.derinlik, kaynak: ana.texture, renk: G.renk, faz: S.U.uFaz.value, suz: S.U.uSuz.value }),
    birikim = birikimKur({ ekran, en, boy, gren: G.renk.gren }),
    surme = surmeKur({ ekran, en, boy, hiz: K.hiz, kaynak: son.araDoku, derinlik: netlik && ana.depthTexture });
  const dunya = new THREE.Scene(),
    kamera = new THREE.PerspectiveCamera(45, en / boy, kameraAralik.yakin, kameraAralik.uzak);
  dunya.matrixWorldAutoUpdate = false;
  dunya.add(...S.isiklar);
  kamera.matrixAutoUpdate = false;
  S.U.uAoD.value = K.doku;
  S.U.uAoK.value = G.karartma.oyuncu;
  const hava = G.hava ? havaKur({ ekran, en, boy, derinlik: K.derinlik, U: S.U, golge: S.ana.shadow, ayar: G.hava }) : null;
  if (hava?.toz) dunya.add(hava.toz);
  const yagli = gorunum.yagli ? yagliKur({ ekran, en, boy, kaynak: ana.texture, ayar: G.yagli }) : null;
  // odanın malzemeleri aynı karartma dokusunu bu değerlerden okur
  const ao = {
    uAoTex: { value: K.doku },
    uAoVp: { value: new THREE.Vector4(0, 0, en, boy) },
    uAoK: { value: G.karartma.oda },
    uFaz: S.U.uFaz,
    uSuz: S.U.uSuz,
  };
  let oyuncular = {},
    film = null,
    leke = null,
    on = null,
    camlar = null,
    tur = 0;
  const simdi = golgeler.H.uSimdiKam.value,
    _p = new THREE.Matrix4();

  function kameraKur(D, o, kayma) {
    // o: kayıttaki kamera kanallarının yerleri
    kamera.position.set(D[o.px], D[o.py], D[o.pz]);
    kamera.quaternion.set(D[o.qx], D[o.qy], D[o.qz], D[o.qw]).normalize();
    kamera.fov = D[o.fov];
    if (kayma) kamera.setViewOffset(en, boy, kayma[0], kayma[1], en, boy);
    else if (kamera.view) kamera.clearViewOffset();
    kamera.updateProjectionMatrix();
    kamera.matrixWorld.compose(kamera.position, kamera.quaternion, kamera.scale);
    kamera.matrixWorldInverse.copy(kamera.matrixWorld).invert();
    _p.copy(kamera.projectionMatrix);
    _p.elements[8] = _p.elements[9] = 0;
    simdi.multiplyMatrices(_p, kamera.matrixWorldInverse); // yarım piksellik kayma olmadan: hız ölçüsü
  }
  // Saydam kumaşlı oyuncular üst üste gelince uzaktaki önce çizilir.
  function sirala() {
    const L = Object.values(oyuncular).filter(a => a.grup.visible);
    for (const a of L) a.sirala(kamera);
    const v = new THREE.Vector3(),
      tul = L.length > 1 && L.some(a => a.tullu);
    L.map(a => [tul ? a.isk.konum(a.insan.hips, v).distanceTo(kamera.position) : 0, a])
      .sort((p, q) => q[0] - p[0])
      .forEach(([, a], i) => {
        a.grup.renderOrder = tul ? i + 1 : 0;
      });
  }
  // Kancalara verilen ek çizim: aynı sahne başka bir kameradan, köşe karartması olmadan (düzlem yansıması gibi).  gizle: bu çizimde görünmeyecek nesneler
  function gor(I, kamera2, nereye, { gizle = [] } = {}) {
    const goz = [S.U.uAoK.value, ao.uAoK.value],
      acik = gizle.filter(o => o.visible);
    for (const o of acik) o.visible = false;
    if (acik.length) on.esle();
    S.U.uAoK.value = ao.uAoK.value = 0; // ön derinlikteki kopyası da gizlenir, yoksa görünmeyen nesne derinlik yazar
    kamera2.updateMatrixWorld();
    kamera2.matrixWorldInverse.copy(kamera2.matrixWorld).invert();
    S.kur(I, kamera2, oyuncular);
    renderer.setRenderTarget(nereye);
    renderer.setClearColor(G.zemin, 1);
    renderer.clear(true, true, false);
    renderer.render(dunya, kamera2);
    for (const o of acik) o.visible = true;
    if (acik.length) on.esle();
    [S.U.uAoK.value, ao.uAoK.value] = goz;
    S.kur(I, kamera, oyuncular);
  }
  return {
    ao,
    studyo: S,
    kamera,
    kameraKur,
    dunya,
    ana,
    birikim,
    golgeler,
    // film: sahne.js'in verdiği sahne; oyuncular: { ad: oyuncuKur(...) }
    bagla(f, o) {
      film = f;
      oyuncular = o;
      dunya.add(film.grup);
      dunya.fog = film.sis || null; // THREE.Fog: açık havada uzak yumuşar; oyuncuya değmez
      if (film.cam) dunya.add(film.cam.grup);
      for (const g of [film.grup, film.cam?.grup])
        g?.traverse(x => {
          for (const m of [].concat(x.material || [])) odaMalzemesi(m, { ao, faz: ao.uFaz, suz: ao.uSuz, yagli: gorunum.yagli });
        });
      film.grup.updateMatrixWorld(true);
      film.grup.traverse(x => {
        x.matrixAutoUpdate = false;
      });
      for (const g of film.oynayan)
        g.traverse(x => {
          x.matrixAutoUpdate = true;
        });
      const oda = odaParcalari(film);
      for (const p of oda) golgeler.ekle(p);
      if (film.cam) {
        camlar = camKopyaKur({ ekran, en, boy, kaynak: ana.texture });
        film.cam.al(camlar);
        film.cam.grup.traverse(x => x.layers.set(1));
        for (const L of S.isiklar) L.layers.enable(1);
      } // camlar ayrı katmanda: her şeyden sonra
      for (const a of Object.values(o)) {
        if (a.yansir) a.yansi = yansimaKur(ekran, a.oyuncu);
        dunya.add(a.grup);
        for (const p of a.golgeci) golgeler.ekle(p);
      }
      leke = yerGolgesiKur(o, G.yerGolgesi, gorunum.temas ? zeminKur(oda) : undefined);
      dunya.add(leke.m);
      on = golgeler.onDerinlik();
      dunya.add(on.grup);
    },
    planAc(p) {
      golgeler.yerlestir(new THREE.Vector3(...p.yon), p.golge);
      S.U.uTenA.value.set(0.5 / p.golge.r, 1 / 12);
    },
    // N örnekli karenin i. örneği: süzgeçler seyrek, deseni her örnekte döner
    faz(i, N) {
      tur = i;
      S.U.uSuz.value.set(...(N > 1 ? SEYREK : TAM));
      S.U.uFaz.value.set(N > 1 ? ((i * 0.618034) % 1) * 2 * Math.PI : 0, N > 1 ? (i * 0.754878 + 0.5 / N) % 1 : 0.5);
    },
    // kurulan an, sıradaki örneğin "önceki"si olur
    sakla() {
      film.grup.updateMatrixWorld();
      kafaKur(oyuncular, kamera, gorunum, film.elde);
      golgeler.sakla(simdi);
      for (const a of Object.values(oyuncular)) a.isk.sakla();
    },
    // K: o anı okunmuş kayıt;  I: filmin ışık tarifi;  pay: bu örneğin karedeki payı;  oran: sürme için örnek adımı / saklanan andan bu yana geçen süre (0: sürme yok);  bolum(ad, f): ölçüm için geçiş adı
    ciz({ I, pay, net, oran = 0, bolum = (_, f) => f() }) {
      golgeler.H.uAdim.value.set(en / 2, boy / 2, oran);
      if (I.golgeMerkez) golgeler.izle(I.golgeMerkez);
      film.grup.updateMatrixWorld();
      S.kur(I, kamera, oyuncular);
      kafaKur(oyuncular, kamera, gorunum, film.elde);
      const havali = hava?.kur(I);
      leke.kur();
      on.esle();
      sirala();
      bolum('derinlik', () => K.derinlikCiz(kamera, oran > 0));
      bolum('köşe karartması', () => K.ciz(kamera));
      const duz = duzAnahtar.clone();
      duzAnahtar.set(0, 0, 0, 0);
      bolum('ana gölge', () => golgeler.ana());
      duzAnahtar.copy(duz);
      if (film.lamba) bolum('lamba gölgesi', () => golgeler.lamba(film.lamba));
      if (film.once) bolum('film: önce', () => film.once({ renderer, kamera, gor: (k2, nereye, s) => gor(I, k2, nereye, s) }));
      bolum('ana çizim', () => {
        renderer.setRenderTarget(ana);
        renderer.setClearColor(G.zemin, 1);
        renderer.clear(true, true, false);
        renderer.render(dunya, kamera);
      });
      if (camlar)
        bolum('film: cam', () => {
          film.cam.grup.updateMatrixWorld();
          camlar.ciz();
          kamera.layers.set(1);
          renderer.setRenderTarget(ana);
          renderer.render(dunya, kamera);
          kamera.layers.set(0);
        });
      if (yagli) bolum('yağlı boya', () => yagli.ciz(ana));
      if (havali) bolum('hava', () => hava.ciz(kamera, ana));
      bolum('ışıltı', () => son.isilti());
      if (netlik && net) bolum('netlik', () => netlik.ciz({ kamera, net, seyrek: pay < 1 ? Math.max(0.3, pay * 1.5) : 1 }));
      bolum('son', () =>
        son.ciz({
          kamera,
          net: netlik ? null : net,
          resim: netlik && net ? netlik.doku : ana.texture,
          pozlama: I.pozlama,
          pay,
          nereye: oran > 0 ? null : birikim.toplam,
        }),
      );
      if (oran > 0) bolum('sürme', () => surme.ciz({ kamera, pay, tur, nereye: birikim.toplam }));
    },
    // bütün gölgelendiriciler, kartın yanıt vermesini beklemeden, aynı anda derlenir
    async derle() {
      renderer.setRenderTarget(golgeler.isik.shadow.map);
      const g = golgeler.derle(kamera);
      renderer.setRenderTarget(ana);
      const a = renderer.compileAsync(dunya, kamera);
      await Promise.all([g, a]);
      renderer.setRenderTarget(null);
    },
  };
}
