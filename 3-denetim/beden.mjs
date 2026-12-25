// beden.mjs: kaydın bir adımını modele aynen koyar (çizim sayfasının yaptığı gibi) ve dünyadaki yerlerini verir.  Denetim ve ölçüm oyunun hesabına değil, ekrana gidecek sayılara bakar.
import * as THREE from 'three';
const _v = new THREE.Vector3(),
  _q = new THREE.Quaternion();
export function bedenOkuyucu(govde, kayit, kim) {
  const O = kayit.H.oyuncu[kim],
    ad = new Map(govde.dugumler.map(d => [d.ad, d])),
    bul = n => {
      const d = ad.get(n);
      if (!d) throw new Error(`${kayit.H.plan} / ${kim}: kayıttaki düğüm modelde yok: ${n}`);
      return d.o;
    },
    donL = O.don.dugum.map(bul),
    yerL = O.konum.dugum.map(bul),
    h = govde.vrm.humanoid,
    kemik = {};
  for (const d of govde.dugumler) {
    d.o.position.fromArray(d.yer0);
    d.o.quaternion.fromArray(d.don0);
  }
  const b = {
    adim: kayit.H.adim,
    koy(k) {
      const y = kayit.al(k, O.yer.ofset, 4),
        q = kayit.al(k, O.don.ofset, donL.length * 4),
        p = kayit.al(k, O.konum.ofset, yerL.length * 3);
      govde.yer.position.set(y[0], y[1], y[2]);
      govde.yer.rotation.set(0, y[3], 0);
      donL.forEach((o, i) => o.quaternion.fromArray(q, i * 4));
      yerL.forEach((o, i) => o.position.fromArray(p, i * 3));
      govde.dis.updateMatrixWorld(true);
    },
    kemik: n => (kemik[n] ??= h.getRawBoneNode(n)),
    yer: o => _v.setFromMatrixPosition(o.matrixWorld).clone(),
    don: o => o.getWorldQuaternion(_q).clone(),
    taban: k => (O.taban ? kayit.al(k, O.taban.ofset, 2) : [0, 0]),
    donuk: O.donuk || [], // ayakların bastığı yer; bilerek kıpırtısız bırakılan aralıklar
    yuz(k, n) {
      const i = O.yuz.ad.indexOf(n);
      return i < 0 ? 0 : kayit.al(k, O.yuz.ofset + i, 1)[0];
    },
  };
  return b;
}
