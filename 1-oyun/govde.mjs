// govde.mjs: modeli Node'da yükler (dokusuz) ve bir pozu, yüzü, bakışı ham VRM düğümlerine yazar.  Tarayıcıdaki sırayla ve aynı kütüphaneyle.
//   const g = await govdeYukle({ model: 'ORNEK', kim: 'ada' })
//   g.poz(p)            beden ve parmaklar        g.yuzKoy({ yuz, agiz, kirp })  -> { bicim: ağırlık }        g.bak([x, y, z])
//   g.ayakta             rahat dik duruşta kalça yüksekliği (body.hipsY)        g.yuzBoyu  aynı duruşta yüzün yüksekliği
//   g.dugumler          ham düğümler [{ o, ad, yer0, don0 }], scene.traverse sırası; aynı adın ikincisi ad#2
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import { makeSkel, BODY, HEEL, TABAN, profileOf, heelOffset } from './cekirdek/rigkit.js';
import { elIsaretleri } from './cekirdek/oyuncu.js';
import { karakterOlc } from './karakter.mjs';
import { yuzAdlari, ifadeyeCevir } from './cekirdek/yuz_adi.js';
globalThis.self ??= globalThis; // GLTFLoader tarayıcı adını arıyor
const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
const { VRMLoaderPlugin } = await import('@pixiv/three-vrm');
export const MODELLER = path.resolve(process.env.MOTOR_MODELLER || path.join(path.dirname(fileURLToPath(import.meta.url)), '../models'));

const kis = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x)),
  _e = new THREE.Euler();
const dokusuz = () => ({
  name: 'DOKUSUZ',
  loadTexture() {
    const t = new THREE.Texture();
    t.image = { width: 4, height: 4 };
    return Promise.resolve(t);
  },
});

export async function govdeYukle({ model, kim = model.toLowerCase() }) {
  const dosya = path.join(MODELLER, model + '.vrm');
  if (!fs.existsSync(dosya)) throw new Error(`model yok: ${dosya}   (VRoid Studio: dışa aktar, VRM 1.0)`);
  const b = fs.readFileSync(dosya),
    yukle = new GLTFLoader();
  yukle.register(dokusuz);
  yukle.register(p => new VRMLoaderPlugin(p));
  const uyar = console.warn;
  console.warn = (...a) => {
    if (!/is not a property of THREE/.test(a[0])) uyar(...a);
  }; // malzeme burada çizilmez
  let gltf;
  try {
    gltf = await new Promise((ol, yok) => yukle.parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.length), '', ol, yok));
  } finally {
    console.warn = uyar;
  }
  const vrm = gltf.userData.vrm;
  if (!vrm) throw new Error(`${model}.vrm bir VRM karakteri değil`);
  if (vrm.meta?.metaVersion === '0') throw new Error(`${model}.vrm eski biçimde (VRM 0.x).  VRoid Studio'dan dışa aktarırken VRM 1.0 seç`);
  const dis = new THREE.Group(),
    yer = new THREE.Group();
  dis.add(yer);
  yer.add(vrm.scene);
  dis.updateMatrixWorld(true);

  vrm.scene.traverse(o => {
    o.matrixAutoUpdate = true;
  }); // kütüphane yaylı kemiklerde bunu kapatıyor: dönüşü yazılan saç, matrisi yenilenmediği için yerinde sayardı
  // ham düğümler ve durağan hâlleri; kütüphanenin insan iskeleti (VRMHumanoidRig) çizilmez, sayılmaz
  const dugumler = [],
    say = new Map();
  (function gez(o) {
    if (o.name === 'VRMHumanoidRig') return;
    const n = (say.get(o.name) || 0) + 1;
    say.set(o.name, n);
    if (o !== vrm.scene)
      dugumler.push({ o, ad: n > 1 ? `${o.name}#${n}` : o.name, yer0: o.position.toArray(), don0: o.quaternion.toArray() });
    o.children.forEach(gez);
  })(vrm.scene);

  const h = vrm.humanoid,
    kemik = {},
    kemikAl = n => (kemik[n] ??= h.getNormalizedBoneNode(n)),
    kalca = kemikAl('hips'),
    kalca0 = kalca.position.clone();
  const yuzler = [],
    bicimli = [];
  vrm.scene.traverse(o => {
    if (o.isMesh && o.morphTargetDictionary) {
      yuzAdlari(o);
      bicimli.push(o);
      if ('Fcl_MTH_A' in o.morphTargetDictionary) yuzler.push(o);
    }
  });
  const fcl = yuzler.length > 0;
  if (!fcl) yuzler.push(...bicimli); // VRoid yüzü değilse VRM'in kendi ifadeleriyle
  const uyg = vrm.lookAt?.applier,
    gozKemigi = !!(kemikAl('leftEye') && kemikAl('rightEye')) && !!uyg?.rangeMapHorizontalInner; // gözü kemikle dönmeyen modelde bakış yalnız başla
  if (gozKemigi)
    for (const k of ['rangeMapHorizontalInner', 'rangeMapHorizontalOuter', 'rangeMapVerticalDown', 'rangeMapVerticalUp'])
      uyg[k].outputScale *= 1.8; // VRoid gözü 8-12° dönüyor; bakış uzaktan da okunsun

  const sk = makeSkel(vrm),
    olcu = karakterOlc({ kim, dosya, vrm });
  sk.prof = BODY[profileOf(kim)];
  const topuk = HEEL[kim] || 0,
    taban = TABAN[kim] || 0,
    kaldirma = (topuk ? heelOffset(sk, topuk)[1] : 0) + taban;
  const g = {
    model,
    kim,
    vrm,
    olcu,
    ayar: olcu.ayar,
    fcl,
    gozKemigi,
    dis,
    yer,
    dugumler,
    sk,
    topuk,
    taban,
    kaldirma,
    ayakta: sk.hipsRest.y + kaldirma - 0.012,
    yuzBoyu: vrm.humanoid.getNormalizedBoneNode('head').getWorldPosition(new THREE.Vector3()).y + 0.05 + kaldirma - 0.012,
    isaret: elIsaretleri(vrm),
  };
  const yazilan = new Set(); // yalnız pozlarda geçen kemikler sıfırlanır

  g.poz = p => {
    for (const n of yazilan) if (!(n in p.bones) && !(n in p.fingers)) kemikAl(n)?.quaternion.identity();
    for (const T of [p.bones, p.fingers])
      for (const n in T) {
        yazilan.add(n);
        const e = T[n];
        kemikAl(n)?.quaternion.setFromEuler(_e.set(e[0], e[1], e[2], 'XYZ'));
      }
    const r = p.root;
    kalca.position.set(kalca0.x + r.hip[0], kalca0.y + r.hip[1], kalca0.z + r.hip[2]);
    yer.position.set(...r.pos);
    yer.rotation.set(0, r.rotY, 0);
    h.update();
    vrm.nodeConstraintManager?.update(); // modelin kendi bağları (VRMC_node_constraint): omuzu, bileği izleyen yardımcı kemikler
  };
  // yuz: VRoid biçimleri (Fcl_*), agiz: ses biçimleri (aa ih ou ee oh), kirp: göz kırpma; biçimler hazır ifadelerin üstüne eklenir
  g.yuzKoy = ({ yuz = {}, agiz = {}, kirp = 0 }) => {
    const em = vrm.expressionManager;
    if (!em) return {};
    em.resetValues();
    if (!fcl) {
      const E = ifadeyeCevir(yuz);
      for (const k in E) em.setValue(k, E[k]);
      yuz = {};
    }
    for (const k in agiz) em.setValue(k, kis(agiz[k]));
    em.setValue('blink', kis(kirp));
    for (const m of yuzler) m.morphTargetInfluences.fill(0);
    em.update();
    const o = {};
    for (const m of yuzler) {
      const d = m.morphTargetDictionary,
        w = m.morphTargetInfluences;
      for (const k in yuz) {
        if (!(k in d)) throw new Error(`${model}: yüzünde böyle bir biçim yok: ${k}`);
        w[d[k]] = kis(w[d[k]] + yuz[k]);
      }
      for (const k in d) {
        if (fcl && m !== yuzler[0] && k in yuzler[0].morphTargetDictionary && Math.abs((o[k] || 0) - w[d[k]]) > 1e-6)
          throw new Error(`${model}: yüz ağları ayrı ağırlık alıyor: ${k}`);
        if (w[d[k]] > 1e-6) o[k] = w[d[k]];
      }
    }
    return o;
  };
  // kat: VRoid gözü 30 derecelik hedefe ancak 5-7 derece döner; yan bakışın okunması gereken yerde büyütülür (notada gozKati)
  g.bak = (hedef, kat = 1) => {
    const la = vrm.lookAt;
    if (!la || !gozKemigi) return;
    dis.updateMatrixWorld(true);
    la.lookAt(new THREE.Vector3(...hedef));
    la.yaw = kis(la.yaw * kat, -60, 60);
    la.pitch = kis(la.pitch * kat, -35, 35);
    la.update(0);
  };
  return g;
}
