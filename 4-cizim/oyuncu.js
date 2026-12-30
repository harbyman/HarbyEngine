// oyuncu.js: bir model, çizime hazır.  Kayıttan duruş ve yüz alır; kemik hesabı an başına bir kez (iskelet.js).
// Bedenin bütün parçaları tek köşe dizisinde, yüz (biçim hedefli) ayrı; her malzeme o dizide bir aralık.
//   const O = await oyuncuKur({ model: 'ORNEK', url, ek, gizli, isik });   O.bagla(kayitBasligi);   O.an(D);
//   O.grup: ana çizimin parçaları       O.golgeci: derinlik ve gölge geçişlerinin parçaları (golge.js)
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { Iskelet } from './iskelet.js';
import { malzemeKur } from './malzeme.js';
import { kafasi } from './duzkafa.js';
import { derinlikMalzemesi, bosluk } from './golge.js';
import { yansimaDegerleri } from './yansima.js';
import { yumusat, uzunluk, uvMetre } from './yuzey.js';
import { etekPayi } from './etek.js';
import { yuzAdlari } from '../1-oyun/cekirdek/yuz_adi.js';
import { basamaklar, seyrelt, cok, yerMatrisi, YOK } from './cogalt.js';

const KURE = new THREE.Sphere(new THREE.Vector3(0, 1, 0), 2); // hazır sınır küresi: three yoksa ilk çizimde bütün köşeleri gezip hesaplar
const duragan = o => {
  o.matrixAutoUpdate = o.matrixWorldAutoUpdate = o.frustumCulled = o.castShadow = o.receiveShadow = false;
  return o;
};
const derili = (geo, mat, isk) => {
  const m = duragan(new THREE.SkinnedMesh(geo, mat));
  m.bindMatrixInverse.identity();
  m.boundingSphere = KURE;
  m.skeleton = isk;
  return m;
};

// Parçaları tek köşe dizisine toplar: { geo, normal, eklem, kemik, ayna, M } listesi -> { geo, aralik[], hedefNo }.  Ortak köşe kullanan parçalar bir kez yazılır.
// hedef: taşınacak biçim hedeflerinin adları.  Bütün parçalar aynı köşeleri kullanıyorsa (VRoid yüzü) modelin kendi hedef dizileri kopyalanmadan kullanılır.
function birlestir(L, hedef = null) {
  const yer = new Map(),
    blok = [];
  let n = 0,
    ni = 0;
  for (const p of L) {
    const a = p.geo.attributes,
      k = p.kemik === null ? p.o.skeleton : p;
    let m = yer.get(a.position);
    if (!m) yer.set(a.position, (m = []));
    let b = m.find(x => x.k === k && x.normal === p.normal);
    if (!b) {
      m.push((b = { k, normal: p.normal, p, bas: n, say: a.position.count }));
      blok.push(b);
      n += b.say;
    }
    p.blok = b;
    ni += p.geo.index ? p.geo.index.count : b.say;
  }
  const renkli = L.some(p => p.M.koseRengi),
    K = {
      position: new Float32Array(n * 3),
      normal: new Float32Array(n * 3),
      uv: new Float32Array(n * 2),
      skinIndex: new Uint16Array(n * 4),
      skinWeight: new Float32Array(n * 4),
      ...(renkli && { renk: new Float32Array(n * 3).fill(1) }),
    },
    I = new Uint32Array(ni),
    aralik = [];
  let o = 0;
  const yaz = (hedefD, bas, a, w, f = x => x) => {
    for (let i = 0; i < a.count; i++) for (let j = 0; j < w; j++) hedefD[(bas + i) * w + j] = f(a.getComponent(i, j));
  };
  for (const { p, bas, say, normal } of blok) {
    const A = p.geo.attributes;
    yaz(K.position, bas, A.position, 3);
    yaz(K.normal, bas, normal, 3);
    if (A.uv) yaz(K.uv, bas, A.uv, 2);
    if (p.kemik !== null)
      for (let i = bas; i < bas + say; i++) {
        K.skinIndex[i * 4] = p.kemik;
        K.skinWeight[i * 4] = 1;
      }
    else {
      yaz(K.skinIndex, bas, A.skinIndex, 4, x => p.eklem[x]);
      yaz(K.skinWeight, bas, A.skinWeight, 4);
    }
  }
  for (const { p, bas, say } of blok) {
    const w = p.kemik === null ? etekPayi(p.o, p.o.material.name || '') : null;
    if (w) (K.etek ??= new Float32Array(n * 2)).set(w.subarray(0, say * 2), bas * 2);
  }
  for (const p of L) {
    if (p.M.koseRengi) yaz(K.renk, p.blok.bas, p.geo.attributes.color, 3);
    const x = p.geo.index,
      say = x ? x.count : p.blok.say,
      b = p.blok.bas;
    aralik.push([o, say]);
    for (let i = 0; i < say; i++) {
      const k = p.ayna && i % 3 ? i + (i % 3 === 1 ? 1 : -1) : i;
      I[o++] = (x ? x.getX(k) : k) + b;
    }
  }
  const G = new THREE.BufferGeometry();
  for (const k in K) G.setAttribute(k, new THREE.BufferAttribute(K[k], { uv: 2, etek: 2, skinIndex: 4, skinWeight: 4 }[k] || 3));
  const U = aralik.filter((_, i) => L[i].M.uzun);
  if (U.length)
    G.setAttribute('uzun', new THREE.BufferAttribute(uzunluk(K.position, K.normal, I, U, L.find(p => p.M.uzun).M.uzun), 1, true));
  G.setIndex(new THREE.BufferAttribute(I, 1));
  G.boundingSphere = KURE;
  let hedefNo = null;
  if (hedef) {
    G.morphTargetsRelative = true;
    const S = L[0].o.morphTargetDictionary;
    if (blok.length === 1 && hedef.every(h => S[h] !== undefined)) {
      G.morphAttributes = L[0].geo.morphAttributes;
      hedefNo = S;
    } else {
      hedefNo = Object.fromEntries(hedef.map((h, i) => [h, i]));
      for (const k of ['position', 'normal'])
        if (L.every(p => p.geo.morphAttributes[k]))
          G.morphAttributes[k] = hedef.map(h => {
            const D = new Float32Array(n * 3);
            for (const { p, bas } of blok) {
              const i = p.o.morphTargetDictionary[h];
              if (i !== undefined) yaz(D, bas, p.geo.morphAttributes[k][i], 3);
            }
            return new THREE.BufferAttribute(D, 3);
          });
    }
  }
  return { geo: G, aralik, hedefNo };
}

// gizli: çizilmeyecek parçalar (adı ya da üst düğümünün adı uyanlar)      hedefler: bedendeki biçim hedefleri (ör. 'ceket_ac'); kayıt bunları adıyla sürer      yuzEki(geo, hedefNo): filmin yüz ifadesi
export async function oyuncuKur({
  model,
  url,
  ek = [],
  gizli = /^Prop_/,
  isik,
  konturKalin = 0.0022,
  yuzEki = null,
  hedefler = [],
  gorunum = {},
  cogalt = null,
  duzenle = null,
  ...bilinmeyen
}) {
  if (Object.keys(bilinmeyen).length)
    throw new Error(
      `${model}: oyuncunun tanınmayan ayarı: ${Object.keys(bilinmeyen).join(', ')}   (bilinenler: ek, gizli, konturKalin, yuzEki, hedefler, cogalt, duzenle)`,
    );
  const gltf = await new GLTFLoader().loadAsync(url),
    parser = gltf.parser,
    isk = new Iskelet(gltf.scene),
    COK = cogalt && basamaklar(cogalt);
  duzenle?.(gltf.scene);
  const oyuncu = {
    uKenarY0: { value: new THREE.Vector3(0, 0, -1) },
    uKenarR0: { value: new THREE.Vector3() },
    uKenarY1: { value: new THREE.Vector3(0, 0, -1) },
    uKenarR1: { value: new THREE.Vector3() },
    uKenarUs: { value: 2.3 },
    uYas: { value: 0 },
    ...yansimaDegerleri(),
  };
  const parca = [];
  gltf.scene.traverse(o => {
    if (o.isMesh && !(gizli && (gizli.test(o.name) || gizli.test(o.parent?.name || '')))) parca.push(yuzAdlari(o));
  });
  const mal = new Map(
    await Promise.all(
      [...new Set(parca.map(o => o.material))].map(async ham => [
        ham,
        await malzemeKur({ parser, ham, model, ek, isik, oyuncu, kontur: konturKalin, gorunum }),
      ]),
    ),
  );
  for (const [re] of ek)
    if (![...mal.values()].some(M => re.test(M.ad.replace(' (Instance)', ''))))
      console.warn(`${model}: ek satırı hiçbir malzemeye uymuyor: ${re}`);
  for (const [ham, M] of mal)
    if (M.dokuma) M.dokuma.deger.value.x = uvMetre(parca.filter(o => o.material === ham).map(o => o.geometry)) / M.dokuma.karo;
  const malNo = new Map([...mal.values()].map((M, i) => [M, i])),
    duzler = new Map(),
    duzNormal = (geo, k) => {
      const a = geo.attributes,
        m = duzler.get(a.position) || duzler.set(a.position, new Map()).get(a.position),
        ad = k + ':' + a.normal.uuid;
      if (!m.has(ad)) m.set(ad, yumusat(geo, k));
      return m.get(ad);
    };
  for (const N of new Set(parca.map(o => o.geometry.attributes.normal))) N.uuid ??= THREE.MathUtils.generateUUID();
  const enCok = Math.max(0, ...parca.map(o => Object.keys(o.morphTargetDictionary || {}).length)); // yüz: hedefi en çok olan parçalar
  const P = parca.map((o, i) => {
    const M = mal.get(o.material),
      on = M.yuzey.side,
      h = Object.keys(o.morphTargetDictionary || {}),
      deri = o.isSkinnedMesh;
    if (!deri && isk.ayna(o) && M.tur === 'pbr') throw new Error(`${model}: aynalı pbr parça desteklenmiyor: ${o.name}`);
    return {
      o,
      i,
      M,
      geo: o.geometry,
      normal: M.duz ? duzNormal(o.geometry, M.duz) : o.geometry.attributes.normal,
      eklem: deri ? isk.katil(o.skeleton) : null,
      kemik: deri ? null : isk.dugum(o),
      ayna: !deri && isk.ayna(o),
      kume: enCok > 5 && h.length === enCok ? 'yüz' : h.some(a => hedefler.includes(a)) ? 'hedefli' : 'beden',
      taraf: on,
      anaTaraf: M.saydam
        ? null
        : M.dis || on === THREE.DoubleSide
          ? THREE.DoubleSide
          : on === THREE.FrontSide
            ? THREE.BackSide
            : THREE.FrontSide,
    };
  });
  const POZ = cogalt?.poz ?? null;
  isk.dokuKur(POZ ? cogalt.yerler.length : 1);
  if (POZ)
    for (const b of COK)
      b.no.forEach((k, i) => {
        b.a.array[i * 16 + 3] = k * isk.kemik.length;
      });
  const grup = duragan(new THREE.Group()),
    golgeci = [],
    hedefli = [],
    tuller = [];
  grup.name = model;

  // ---- bir küme parça: görünen ağlar (dolu, saydamlar kendi sırasıyla, three malzemeliler) ve yalnız derinlik ağı; hepsi tek geometriyi paylaşır
  // gölge geçişinde aynı ayarla çizilecek parçalar yan yana dursun: kesimsiz kumaşlar tek emirde gider
  const derinTur = p => (p.M.kesim || p.M.tul ? 'k' + malNo.get(p.M) : 'd') + p.taraf + p.anaTaraf + (p.M.saydam ? 's' : '');
  function agKur(ad, hedef) {
    const L = P.filter(p => p.kume === ad);
    if (!L.length) return null;
    L.sort((a, b) => (derinTur(a) < derinTur(b) ? -1 : derinTur(a) > derinTur(b) ? 1 : malNo.get(a.M) - malNo.get(b.M) || a.i - b.i));
    const { geo, aralik, hedefNo } = birlestir(L, hedef),
      mats = [],
      tur = [],
      ekle = (ar, mat, t) => {
        geo.addGroup(ar[0], ar[1], mats.length);
        mats.push(mat);
        tur.push(t);
        return geo.groups[geo.groups.length - 1];
      };
    let son = null;
    const ag = secim =>
        derili(
          geo,
          mats.map((m, i) => (tur[i] === secim ? m : bosluk())),
          isk.three,
        ),
      derinlikler = [];
    L.forEach((p, k) => {
      const ar = aralik[k],
        t = p.M.tur === 'pbr' ? 'pbr' : p.M.saydam ? 'saydam' + p.M.sira : 'dolu';
      if (son && son.M === p.M && son.bit === ar[0] && !p.M.saydam) {
        for (const g of son.g) g.count += ar[1];
        son.bit += ar[1];
        return;
      }
      son = { M: p.M, bit: ar[0] + ar[1], g: [p.M.yuzey, p.M.dis].filter(Boolean).map(x => ekle(ar, x, t)) };
      if (p.M.saydam) {
        p.geo.boundingSphere ?? p.geo.computeBoundingSphere();
        let s = tuller.find(x => x.t === t && x.geo === geo);
        if (!s) tuller.push((s = { t, geo, L: [] }));
        s.L.push({ g: son.g[0], d: isk.sira.get(p.o), m: p.geo.boundingSphere.center.clone(), z: 0 });
      }
    });
    son = null;
    L.forEach((p, k) => {
      const ar = aralik[k];
      if (son && son.t === derinTur(p)) {
        son.g.count += ar[1];
        return;
      }
      const mat = derinlikMalzemesi(p.M.kesim || p.M.tul ? p.M.harita : null, p.M.kesim || (p.M.tul ? 0.15 : 0), p.taraf, null, kafasi(oyuncu));
      son = { t: derinTur(p), g: ekle(ar, mat, 'derinlik') };
      derinlikler.push([p, mat]);
    });
    const ortak = {}; // yüzün biçim değerleri: bütün basamaklar aynı diziyi okur
    for (const { g: geo2, a, golge } of COK ? COK.map(b => ({ ...b, g: b.h ? seyrelt(geo, b.h) : geo })) : [{ g: geo, golge: true }])
      for (const t of new Set(tur)) {
        const m = ag(t);
        m.geometry = geo2;
        if (a) cok(m, a);
        m.name = `${model} ${ad} ${t}`;
        if (hedef) {
          m.morphTargetDictionary = hedefNo;
          m.morphTargetInfluences = ortak.deger ??=
            hedefli[hedefli.push({ geo, hedefNo, deger: new Array(geo.morphAttributes.position.length).fill(0) }) - 1].deger;
        }
        if (t === 'derinlik') {
          for (const [p, mat] of derinlikler)
            golgeci.push({
              m,
              mat,
              saydam: p.M.saydam,
              tul: !!p.M.tul,
              taraf: p.taraf,
              anaTaraf: golge ? p.anaTaraf : null,
              onceKemik: isk.once,
              get gorunur() {
                return grup.visible;
              },
            });
          continue;
        }
        m.renderOrder = t.startsWith('saydam') ? Number(t.slice(6)) : 0;
        m.receiveShadow = t === 'pbr';
        grup.add(m);
      }
    return { geo, hedefNo };
  }
  agKur('beden', null);
  agKur('hedefli', hedefler);
  const yuz = agKur('yüz', Object.keys(P.find(p => p.kume === 'yüz')?.o.morphTargetDictionary || {}));
  if (yuz && yuzEki) yuzEki(yuz.geo, yuz.hedefNo);

  // insan iskeletinin adları (hips, leftFoot ...) -> düğüm sırası; izler: hareketin ölçüldüğü uçlar (bulanik.js), saç ve etek uçları dahil
  const no = new Map(),
    insan = {},
    uz = parser.json.extensions;
  for (const [o, i] of isk.sira) {
    const n = parser.associations.get(o)?.nodes;
    if (n !== undefined && !no.has(n)) no.set(n, i);
  }
  for (const [ad, b] of Object.entries(uz.VRMC_vrm.humanoid.humanBones)) insan[ad] = no.get(b.node);
  const dal = new Set(isk.ata);
  let uc = [...isk.ad].filter(([ad, i]) => /^J_Sec_/.test(ad) && !dal.has(i)).map(([, i]) => i);
  if (!uc.length) uc = (uz.VRMC_springBone?.springs || []).map(s => no.get(s.joints.at(-1)?.node)).filter(i => i !== undefined);
  const izler = {
    beden: [
      'head',
      'leftHand',
      'rightHand',
      'leftMiddleDistal',
      'rightMiddleDistal',
      'leftThumbDistal',
      'rightThumbDistal',
      'leftLowerArm',
      'rightLowerArm',
      'leftLowerLeg',
      'rightLowerLeg',
      'leftToes',
      'rightToes',
    ]
      .map(a => insan[a])
      .filter(i => i !== undefined),
    uc,
  };

  const kopyalar = cogalt?.yerler.map(yerMatrisi) ?? null;
  let bag = null,
    pozBag = null;
  const taban = [0, 0]; // taban: sol ve sağ ayağın altındaki zemin (basamakta ikisi ayrı olabilir)
  return {
    model,
    grup,
    golgeci,
    isk,
    kopyalar,
    pozKaydi: POZ?.kayit ?? null,
    oyuncu,
    insan,
    izler,
    taban,
    malzemeler: [...mal.values()],
    tullu: P.some(p => p.M.tul),
    yansir: P.some(p => p.M.yansir),
    bagla(o) {
      if (o.model !== model) throw new Error(`kayıt ${o.model} için, sahnedeki model ${model}`);
      isk.bagla(o, model);
      const yuz = o.yuz.ad.map(a => {
        const h = hedefli.find(x => x.hedefNo[a] !== undefined);
        if (!h)
          throw new Error(
            `kayıt modele uymuyor: ${model} modelinde "${a}" biçim hedefi yok (bedendeyse sahne.js'te hedefler: ['${a}'] ile istenir)`,
          );
        return [h.deger, h.hedefNo[a]];
      });
      bag = { yuz, yuzO: o.yuz.ofset, taban: o.taban?.ofset, deger: Object.fromEntries(o.deger.ad.map((a, i) => [a, o.deger.ofset + i])) };
    },
    // aynı sıradaki saydam parçalar (kanat tüyleri) uzaktan yakına çizilir: arkadaki öndekinin içinden görünsün
    sirala(kamera) {
      const v = new THREE.Vector3(),
        w = new THREE.Matrix4();
      for (const { geo, L } of tuller) {
        if (L.length < 2) continue;
        for (const x of L) x.z = -v.copy(x.m).applyMatrix4(isk.matris(x.d, w)).applyMatrix4(kamera.matrixWorldInverse).z;
        const G = geo.groups,
          yer = L.map(x => G.indexOf(x.g)).sort((a, b) => a - b);
        [...L]
          .sort((a, b) => b.z - a.z)
          .forEach((x, i) => {
            G[yer[i]] = x.g;
          });
      }
    },
    // her kopya kendi anında (cogalt.js, poz).  K: kalabalığın perdesi (Kayit), s: { ad, t, ft, K }.  Sonunda iskelet planın kendi duruşunda kalır (D): hareketi ölçen ve yer gölgesini atan onu okur
    kopyalariKur(K, s, D) {
      if (!pozBag) {
        const L = Object.values(K.h.oyuncu);
        if (L.length !== 1 || L[0].model !== model)
          throw new Error(`${model}: kalabalığın perdesinde tek oyuncu olmalı, o da ${model} (${K.h.film ?? ''} ${K.h.plan})`);
        const eski = isk.bag;
        isk.bagla(L[0], model);
        pozBag = isk.bag;
        isk.bag = eski;
      }
      const kendi = isk.bag;
      isk.bag = pozBag;
      isk.P.set(isk.P0);
      isk.Q.set(isk.Q0);
      for (const b of COK) {
        b.no.forEach((k, i) => {
          const an = POZ.an(k, s),
            y = an == null ? YOK : cogalt.yerler[k][1];
          b.a.array[i * 16 + 13] = kopyalar[k].elements[13] = y;
          if (an != null) {
            isk.kur(K.oku(an), false);
            isk.dokuYaz(k);
          }
        });
        b.a.needsUpdate = true;
      }
      isk.bag = kendi;
      isk.P.set(isk.P0);
      isk.Q.set(isk.Q0);
      isk.kur(D, false);
    },
    // yalnız iskelet (perde hareketini ölçmek için); görünmüyorsa false
    durus(D) {
      if (D[bag.deger.gorunur] <= 0.5) return false;
      isk.kur(D, false);
      return true;
    },
    an(D) {
      const v = a => D[bag.deger[a]];
      if (v('opak') < 0.999) throw new Error(`${model}: yarı saydam oyuncu bu motorda yok (opak ${v('opak')})`);
      if (v('islak') > 0) throw new Error(`${model}: ıslak görünüş bu motorda yok`);
      isk.kur(D);
      for (const h of hedefli) h.deger.fill(0);
      bag.yuz.forEach(([e, k], i) => {
        e[k] = D[bag.yuzO + i];
      });
      for (const i of [0, 1]) taban[i] = bag.taban === undefined ? isk.W[10] : D[bag.taban + i];
      oyuncu.uYas.value = v('gozYasi');
      return (grup.visible = v('gorunur') > 0.5);
    },
    // o anki duruşta seçilen parçaların köşeleri, dünya konumunda (örtü bedene bununla oturur).  secim(parça adı) -> true / false
    noktalar(secim) {
      const C = [],
        T = isk.sayi;
      for (const p of P) {
        if (!p.eklem || !secim(p.o.name, p.o.parent?.name || '')) continue;
        const A = p.geo.attributes,
          X = A.position,
          J = A.skinIndex,
          W = A.skinWeight;
        for (let i = 0; i < X.count; i++) {
          const a = X.getX(i),
            b = X.getY(i),
            c = X.getZ(i);
          let x = 0,
            y = 0,
            z = 0;
          for (let k = 0; k < 4; k++) {
            const w = W.getComponent(i, k);
            if (!w) continue;
            const o = p.eklem[J.getComponent(i, k)] * 16;
            x += w * (T[o] * a + T[o + 4] * b + T[o + 8] * c + T[o + 12]);
            y += w * (T[o + 1] * a + T[o + 5] * b + T[o + 9] * c + T[o + 13]);
            z += w * (T[o + 2] * a + T[o + 6] * b + T[o + 10] * c + T[o + 14]);
          }
          C.push(x, y, z);
        }
      }
      return C;
    },
  };
}
