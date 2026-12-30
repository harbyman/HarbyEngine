// malzeme.js: modelin bir malzemesinden gölgelendirici kurar.  Sayılar malzeme_tablo.js'ten, renk ve doku modelin dosyasından (VRMC_materials_mtoon) gelir.
import * as THREE from 'three';
import { KOSE, PIKSEL } from './govde.glsl.js';
import { malzemeSayilari } from './malzeme_tablo.js';
import { kafasi } from './duzkafa.js';
import { odaMalzemesi } from './odamalzeme.js';
import { hamDoku } from './dokular.js';
const V = a => ({ value: a.length === 2 ? new THREE.Vector2(...a) : a.length === 3 ? new THREE.Vector3(...a) : new THREE.Vector4(...a) }),
  S = value => ({ value });

// ham: GLTFLoader'ın düz malzemesi (renk, doku, saydamlık, yüz yönü).  isik / oyuncu: studyo.js'in paylaşılan değerleri
// gorunum: açık düzeltmeler (gorunum.js)
export async function malzemeKur({ parser, ham, model, ek, isik, oyuncu, kontur: konturKalin, gorunum = {} }) {
  const G = parser.json,
    J = G.materials[parser.associations.get(ham)?.materials],
    mt = J?.extensions?.VRMC_materials_mtoon || {},
    ad = J.name,
    m = malzemeSayilari(model, ad, ek, gorunum, mt, ham.color.toArray());
  const doku = async (t, srgb) => {
      const x = await parser.getDependency('texture', t.index);
      if (!x) throw new Error(`doku yüklenmedi: ${model} / ${ad}`);
      if (srgb) x.colorSpace = THREE.SRGBColorSpace;
      return x;
    },
    resimAdi = t => G.images[G.textures[t.index].source]?.name;
  const ortak = {
    ad,
    tur: m.tur,
    duz: m.duz,
    saydam: false,
    sira: 0,
    dis: null,
    kesim: 0,
    harita: ham.map,
    koseRengi: false,
    yansir: false,
    uzun: 0,
    dokuma: null,
  };
  if (m.tur === 'pbr') {
    if (ham.transparent) throw new Error(`saydam pbr malzemesi desteklenmiyor: ${model} / ${ad}`);
    return { ...ortak, yuzey: odaMalzemesi(ham, { faz: isik.uFaz, suz: isik.uSuz }) };
  }
  if (m.tur === 'isik') {
    const D = { ISIK: 1 };
    if (ham.map) D.HARITA = 1;
    if (ham.vertexColors) D.KOSE_RENGI = 1;
    if (m.cam) D.CAM = 1;
    return {
      ...ortak,
      koseRengi: !!ham.vertexColors,
      yansir: !!m.cam,
      yuzey: new THREE.ShaderMaterial({
        name: ad,
        vertexShader: KOSE,
        fragmentShader: PIKSEL,
        defines: D,
        uniforms: { ...kafasi(oyuncu), ...(m.cam && oyuncu), uRenk: V((m.renk || ham.color.toArray()).slice()), uHarita: S(ham.map) },
        side: ham.side,
      }),
    };
  }
  const saydam = ham.transparent,
    goz = m.tur === 'goz',
    kesim = ham.alphaTest > 0,
    D = { [m.tur.toUpperCase()]: 1 },
    yansir = !!m.boya || m.yansima * (0.12 + 1.3 * m.vernik) > 0.01;
  const govde = {
    uRenk: V(ham.color.toArray().map((c, i) => c * (m.renkCarpani?.[i] ?? 1))),
    uOrtu: S(ham.opacity * m.ortu),
    uHarita: S(ham.map),
    uKesim: S(ham.alphaTest),
    uTon: V(m.ton),
    uGolgeTonu: V(m.golgeTonu),
    uKaldir: V(m.kaldir),
  };
  const u = {
    ...kafasi(oyuncu),
    ...govde,
    ...isik,
    ...oyuncu,
    uIsik: S(m.isik),
    uKenarPay: S(m.kenar * (1 + 0.8 * m.siyah)),
    uKayma: S(m.tur === 'yuz' ? 0 : (mt.shadingShiftFactor ?? 0)),
  };
  if (gorunum.boya && m.tur === 'sac') D.BOYASAC = 1;
  if (m.notr) D.NOTR = 1;
  if (gorunum.duzisik) D.DUZISIK = 1;
  if (oyuncu && gorunum.govdecizik) D.GOVDECIZIK = 1;
  if (oyuncu && gorunum.govdeduz) D.GOVDEDUZ = 1;
  if (gorunum.yuzgolge && m.tur === 'yuz') D.YUZGOLGE = 1;
  if (gorunum.yuzgolge && /EyeIris/.test(ad)) D.GOZBOYA = 1;
  if (ham.map) D.HARITA = 1;
  if (kesim) D.KESIM = 1;
  if (saydam) D.SAYDAM = 1;
  // ışıma: çarpan x güç x doku (VRoid'in boş siyah dokusu sayılmaz)
  const guc = J.extensions?.KHR_materials_emissive_strength?.emissiveStrength ?? 1,
    isima = (J.emissiveFactor || [0, 0, 0]).map(v => v * guc);
  if (isima.some(v => v > 0) && !(J.emissiveTexture && resimAdi(J.emissiveTexture) === 'Shader_NoneBlack')) {
    D.ISIMA = 1;
    u.uIsima = V(isima);
    if (J.emissiveTexture) {
      D.ISIMA_HARITASI = 1;
      u.uIsimaHarita = S(await doku(J.emissiveTexture, true));
    }
  }
  if (goz && m.uc) {
    D.UC = 1;
    u.uUc = V(m.uc);
  }
  if (goz) Object.assign(u, { uSertlik: S(mt.shadingToonyFactor ?? 0.9), uYasPay: S(m.yas) });
  else {
    if (!saydam) D.GOLGE_ALIR = 1;
    if (m.parlama[0] > 0 || m.parlama[1] > 0) D.PARLAMA = 1;
    if (yansir) D.YANSIMA = 1;
    if (m.puruz) D.PURUZ = 1;
    if (m.pah) D.PAH = 1;
    if (m.siyah) D.SIYAH = 1;
    if (m.kaldir[2] > 0.001) D.KALDIR = 1;
    if (m.dolgu > 0) D.DOLGU = 1;
    if (m.allik > 0) D.ALLIK = 1;
    if (m.sacRengi) D.SAC_RENGI = m.sacRengi;
    if (m.tavan) D.TAVAN = 1;
    // normal haritası: three teğeti uv'den türetirken yeşil kanalı ters çevirir
    if (m.normal && J.normalTexture) {
      D.NORMAL_HARITASI = 1;
      const g = (J.normalTexture.scale ?? 1) * m.normalGuc;
      u.uNormalH = S(await doku(J.normalTexture, false));
      u.uNormalG = V([g, -g]);
    }
    const uzun = gorunum.parlama && (D.PARLAMA || yansir) ? m.serit : 0;
    if (uzun) D.UZUN = 1;
    if (m.beyaz) {
      D.BEYAZ = 1;
      u.uBeyaz = V(m.beyaz);
    }
    if (m.dokuma) {
      D.DOKUMA = m.dokuma.izdusum ? 2 : 1;
      u.uDokumaH = S(await hamDoku('kumas_' + m.dokuma.doku));
      u.uDokuma = V([1 / m.dokuma.karo, m.dokuma.puruz, m.dokuma.oyuk]);
      if (m.boya) {
        const b = m.boya;
        D.BOYA = 1;
        u.uPbrH = S(await hamDoku('pbr_' + b.doku));
        u.uPbr = V([b.metal ?? 0, b.puruz?.[0] ?? 1, b.puruz?.[1] ?? 0, b.isilti ?? 1]);
        u.uFirca = S(b.firca ?? 0.3);
      }
    }
    Object.assign(ortak, { uzun, dokuma: m.dokuma && !m.dokuma.izdusum ? { karo: m.dokuma.karo, deger: u.uDokuma } : null }); // karo boyu oyuncu.js'te uv ölçüsüyle çarpılır
    Object.assign(u, {
      uBant: V(m.bant),
      uGolgeBandi: V(m.golgeBandi),
      uParlama: V(m.parlama),
      uHav: S(m.hav),
      uKaba: S(m.kaba),
      uVernik: S(m.vernik),
      uMaske: V(m.maske),
      uYansima: V([0.12 * m.yansima, 1.3 * m.vernik * m.yansima]),
      uPuruz: V(m.puruz || [0, 1]),
      uPah: S(m.pah),
      uSiyah: S(m.siyah),
      uDolgu: S(m.dolgu),
      uAllik: S(m.allik),
      uAydinlik: S(m.aydinlik),
      uSacGucu: S(m.sacGucu),
      uTavan: V(m.tavan ? m.tavan[0] : [0, 0, 0]),
      uTavanA: V(m.tavan ? [m.tavan[1], m.tavan[2]] : [0, 1]),
    });
  }
  const yuzey = new THREE.ShaderMaterial({
    name: ad,
    vertexShader: KOSE,
    fragmentShader: PIKSEL,
    defines: D,
    uniforms: u,
    side: ham.side,
    transparent: saydam,
    depthWrite: !saydam || !!mt.transparentWithZWrite,
  });
  // dış çizgi: modelin kendi kararı; saça her zaman verilir (VRoid saçı dış çizgisiz gelir)
  let dis = null;
  const cizgili =
    !goz &&
    !saydam &&
    m.dis &&
    (m.tur === 'sac' || (typeof mt.outlineWidthMode === 'string' && mt.outlineWidthMode !== 'none' && mt.outlineWidthFactor > 0));
  if (cizgili) {
    const C = { KONTUR: 1 };
    if (ham.map) C.HARITA = 1;
    if (kesim) C.KESIM = 1;
    if (gorunum.cizgi) C.KALEM = 1;
    if (m.tur === 'ten' || m.tur === 'yuz') C.TENCIZGI = 1;
    const uc = { ...kafasi(oyuncu), ...govde, uAnaY: isik.uAnaY, uKontur: S(konturKalin), uKonturHarita: S(null) };
    if (mt.outlineWidthMultiplyTexture) {
      C.KONTUR_HARITASI = 1;
      uc.uKonturHarita.value = await doku(mt.outlineWidthMultiplyTexture, false);
    }
    dis = new THREE.ShaderMaterial({
      name: ad + ' (dış çizgi)',
      vertexShader: KOSE,
      fragmentShader: PIKSEL,
      defines: C,
      uniforms: uc,
      side: THREE.BackSide,
    });
  }
  return {
    ...ortak,
    saydam,
    tul: saydam && !goz,
    yansir,
    yuzey,
    dis,
    kesim: kesim ? ham.alphaTest : 0,
    sira: (mt.transparentWithZWrite ? 0 : 19) + (mt.renderQueueOffsetNumber ?? 0),
  };
}
