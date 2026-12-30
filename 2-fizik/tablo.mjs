// tablo.mjs: bir modelin yaylarını (VRMSpringBone) düz tablolara döker.  Çekirdek yalnız bu tabloları görür: kütüphane yok, ağaç gezmek yok.
//   dugum   yaylara ve çarpıştırıcılara giden bütün düğümler, üst alttan önce       ust[i]: üstünün sırası (-1 kök)
//   govde   yayların altında olmayan düğümler (her adım oyundan gelir)              takip[j]: j yayının altında kalan düz düğümler (yay dönünce yenilenir)
//   yay     eklemler, hesap sırasıyla        carpan   modelin kendi çarpıştırıcıları (küre 0, kapsül 1)
import { ruzgarPayi } from './yay_ayari.mjs';
const TUR = { sphere: 0, capsule: 1 };

export function tabloKur(govde, etek = null) {
  const m = govde.vrm.springBoneManager;
  if (!m || !m.joints.size) return null;
  m._sortJoints();
  const sirali = m._sortedJoints,
    gerek = new Set(),
    yukari = o => {
      while (o && !gerek.has(o)) {
        gerek.add(o);
        o = o.parent;
      }
    };
  const carpanlar = [],
    cNo = new Map();
  for (const j of sirali) {
    yukari(j.bone);
    if (j.child) yukari(j.child);
    if (j.center) yukari(j.center);
    for (const g of j.colliderGroups)
      for (const c of g.colliders) {
        yukari(c);
        if (!cNo.has(c)) {
          cNo.set(c, carpanlar.length);
          carpanlar.push(c);
        }
      }
  }

  const dugum = [],
    no = new Map();
  (function gez(o) {
    if (!gerek.has(o)) return;
    no.set(o, dugum.length);
    dugum.push(o);
    o.children.forEach(gez);
  })(govde.dis);
  const yayli = new Set(sirali.map(j => j.bone));
  if (yayli.size !== sirali.length) throw new Error(`${govde.model}: bir kemikte iki yay var, çekirdek bunu bilmiyor`);
  const ust = dugum.map(o => no.get(o.parent) ?? -1),
    altta = [];
  dugum.forEach((o, i) => {
    const u = ust[i];
    altta[i] = u >= 0 && (altta[u] || yayli.has(dugum[u]));
  });
  const govdeD = dugum.map((_, i) => i).filter(i => !altta[i] && !yayli.has(dugum[i]));
  const takip = sirali.map(j => {
    const L = [];
    (function in_(o) {
      for (const c of o.children)
        if (gerek.has(c) && !yayli.has(c)) {
          L.push(no.get(c));
          in_(c);
        }
    })(j.bone);
    return L;
  });

  const yay = sirali.map(j => {
    const s = j.settings,
      y = j.yumusak || s;
    return {
      ad: j.bone.name,
      dugum: no.get(j.bone),
      cocuk: j.child ? no.get(j.child) : -1,
      merkez: j.center ? no.get(j.center) : -1,
      eksen: j._boneAxis.toArray(),
      uc: j._initialLocalChildPosition.toArray(),
      matris0: [...j._initialLocalMatrix.elements],
      don0: j._initialLocalRotation.toArray(),
      sertlik: [s.stiffness, y.stiffness],
      sonum: [s.dragForce, y.dragForce],
      cekim: s.gravityDir.toArray().map(x => x * s.gravityPower),
      yaricap: s.hitRadius,
      ruzgar: ruzgarPayi(j.bone.name),
      carpan: j.colliderGroups.flatMap(g => g.colliders.map(c => cNo.get(c))),
    };
  });
  const carpan = carpanlar.map(c => {
    const s = c.shape,
      tur = TUR[s.type];
    if (tur === undefined)
      throw new Error(`${govde.model}: modelin içinde ${s.type} çarpıştırıcı var; düzlem ve kutu dünyaya aittir (engel)`);
    const o = s.offset.toArray(),
      k = s.tail ? s.tail.toArray() : o;
    return { tur, dugum: no.get(c), yer: o, boy: k.map((x, i) => x - o[i]), yaricap: s.radius || 0, ic: !!s.inside };
  });
  const D = {
    dugum,
    ust,
    govde: govdeD,
    takip,
    yay,
    carpan,
    kemik: sirali.map(j => j.bone),
    durus: dugum.map(o => [...o.position.toArray(), ...o.quaternion.toArray(), ...o.scale.toArray()]),
  };
  etek?.carpma(D);
  return D;
}
