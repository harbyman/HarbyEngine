// studyo.js: ışığı kurar.  sahne.js'in tarifini iki yere yazar: oyuncuların gölgelendirici değerlerine (bakış uzayında) ve odanın okuduğu üç three ışığına.
// Tarif: { ana, on: {yon, renk, guc}, gokyer: {gok, yer, guc}, tenDolgu, golgePay, golgeEk, kenar: [2], kenarlar: { oyuncu: [2] }, oyuncuIsik: { oyuncu: { tarifin değişen alanları, golge: false } }, kenarUs, lambalar: [[yer, renk, guc, erim] x 5], panel (isteğe bağlı, yansima.js) }
import * as THREE from 'three';
import { LAMBA } from './govde.glsl.js';
import { TAM } from './ayar.js';

const V = (x = 0, y = 0, z = 0) => ({ value: new THREE.Vector3(x, y, z) }),
  _c = new THREE.Color(),
  PI = Math.PI;
const renkYaz = (hedef, renk, guc) => {
  if (Array.isArray(renk)) hedef.set(...renk).multiplyScalar(guc);
  else {
    _c.set(renk);
    hedef.set(_c.r, _c.g, _c.b).multiplyScalar(guc);
  }
};

export function studyoKur({ en, boy, gorunum = {} }) {
  const U = {
    uAnaY: V(),
    uAnaR: V(),
    uOnY: V(),
    uOnR: V(),
    uUst: V(),
    uGok: V(),
    uYer: V(),
    uTenDolgu: V(),
    uYan: V(),
    uYukari: V(),
    uGolgePay: { value: 0 },
    uGolgeEk: V(),
    uLambaY: { value: Array.from({ length: LAMBA }, () => new THREE.Vector4(0, -99, 0, 1)) },
    uLambaR: { value: Array.from({ length: LAMBA }, () => new THREE.Vector3()) },
    uGolgeD: { value: null },
    uGolgeM: { value: null },
    uGolgeA: V(),
    uAoD: { value: null },
    uAoBoy: { value: new THREE.Vector2(en, boy) },
    uAoK: { value: 0 },
    uFaz: { value: new THREE.Vector2(0, 0.5) },
    uSuz: { value: new THREE.Vector4(...TAM) },
    uTenK: { value: 0 }, uYuzT: { value: 0.85 }, // ışık tarifinde ten: 0-1, derinin altından geçen ışık (govde.glsl.js)
    uTenA: { value: new THREE.Vector2(0.4, 1 / 12) }, // gölge haritasında bir metre: yatay, derinlik
  };
  const ana = new THREE.DirectionalLight(0xffffff, 0),
    on = new THREE.DirectionalLight(0xffffff, 0),
    gokyer = new THREE.HemisphereLight(0x000000, 0x000000, 0);
  for (const o of [ana, ana.target, on, on.target, gokyer]) o.matrixAutoUpdate = o.matrixWorldAutoUpdate = false;
  gokyer.updateWorldMatrix(false, false);
  gokyer.matrixWorld.copy(gokyer.matrix.compose(gokyer.position, gokyer.quaternion, gokyer.scale));
  on.target.matrixWorld.identity();
  const bak = (hedef, yon, G) =>
    hedef
      .set(...yon)
      .normalize()
      .transformDirection(G);
  // Her oyuncu ışığını kendi değerlerinden okur; tarifte oyuncuIsik yoksa hepsi aynıdır (içerideki tavan lambasından, dışarıdaki pencereden aydınlanabilir).
  // golge: false  o oyuncu ana ışığın gölgesini okumaz: ışığı başka yönden geliyordur
  const KENDI = ['uAnaY', 'uAnaR', 'uOnY', 'uOnR', 'uGok', 'uYer', 'uTenDolgu', 'uGolgePay', 'uGolgeEk', 'uLambaY', 'uLambaR'],
    ozel = new Map(),
    acikta = { value: new THREE.Matrix4().set(0, 0, 0, 0.5, 0, 0, 0, 0.5, 0, 0, 0, 0.001, 0, 0, 0, 1) },
    kopyala = v => (Array.isArray(v) ? v.map(x => x.clone()) : (v.clone?.() ?? v));
  const oyuncuya = ad => {
    const u = { ...U, uGolgeM: { value: U.uGolgeM.value } };
    for (const k of KENDI) u[k] = { value: kopyala(U[k].value) };
    ozel.set(ad, u);
    return u;
  };
  function yaz(U, I, G) {
    bak(U.uAnaY.value, I.ana.yon, G);
    renkYaz(U.uAnaR.value, I.ana.renk, I.ana.guc * PI);
    bak(U.uOnY.value, I.on.yon, G);
    renkYaz(U.uOnR.value, I.on.renk, I.on.guc * PI);
    renkYaz(U.uGok.value, I.gokyer.gok, I.gokyer.guc * PI);
    renkYaz(U.uYer.value, I.gokyer.yer, I.gokyer.guc * PI);
    U.uTenDolgu.value.set(...I.tenDolgu);
    U.uGolgePay.value = I.golgePay;
    U.uGolgeEk.value.set(...I.golgeEk);
    if (I.lambalar.length !== LAMBA) throw new Error(`oyuncular ${LAMBA} küçük ışık görür, sahne ${I.lambalar.length} verdi`);
    I.lambalar.forEach(([yer, renk, guc, erim], i) => {
      const p = U.uLambaR.value[i].set(...yer).applyMatrix4(G);
      U.uLambaY.value[i].set(p.x, p.y, p.z, erim);
      renkYaz(U.uLambaR.value[i], renk, guc);
    });
  }
  // ana ışığın yeri ve yönü plan başına golge.js'te (yerlestir) kurulur; burada her an renkler ve bakış uzayı yönleri
  function kur(I, kamera, oyuncular) {
    U.uTenK.value = I.ten ?? (gorunum.boya ? 0.8 : 0);
    U.uYuzT.value = I.yuzTavan ?? (gorunum.boya ? 0.52 : 0.85); // düz yüzün parlaklık tavanı (duzisik)
    const G = kamera.matrixWorldInverse;
    yaz(U, I, G);
    bak(U.uUst.value, [0, 1, 0], G);
    U.uYukari.value.copy(U.uUst.value);
    bak(U.uYan.value, [2.4, 1.6, 1.0], G);
    for (const ad of Object.keys(I.oyuncuIsik ?? {})) if (!oyuncular[ad]) throw new Error(`oyuncuIsik: "${ad}" bu açılışta yok`);
    for (const [ad, u] of ozel) {
      const e = I.oyuncuIsik?.[ad];
      yaz(u, e ? { ...I, ...e } : I, G);
      u.uGolgeM.value = e?.golge === false ? acikta.value : U.uGolgeM.value;
    }
    for (const [ad, o] of Object.entries(oyuncular)) {
      const k = I.oyuncuIsik?.[ad]?.kenar || I.kenarlar?.[ad] || I.kenar,
        u = o.oyuncu;
      for (const n of [0, 1]) {
        bak(u['uKenarY' + n].value, k[n].yon, G);
        renkYaz(u['uKenarR' + n].value, k[n].renk, k[n].guc);
      }
      u.uKenarUs.value = I.kenarUs;
      if (o.grup.visible) o.yansi?.kur(I, k);
    }
    ana.color.set(I.ana.renk);
    ana.intensity = I.ana.guc * PI;
    on.color.set(I.on.renk);
    on.intensity = I.on.guc * PI;
    on.position
      .set(...I.on.yon)
      .normalize()
      .multiplyScalar(10);
    on.matrixWorld.makeTranslation(on.position);
    gokyer.color.set(I.gokyer.gok);
    gokyer.groundColor.set(I.gokyer.yer);
    gokyer.intensity = I.gokyer.guc * PI;
  }
  return { U, oyuncuya, ana, isiklar: [ana, ana.target, on, on.target, gokyer], kur };
}
