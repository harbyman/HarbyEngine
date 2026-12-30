// etek.mjs: etek bacakla birlikte kalkar.  VRoid eteğinin kök kemikleri kalçaya sabittir ve bacaktaki küreler ön zinciri bacak arasına iter; çömelince uyluk kumaşın önünden çıkardı.
//   1) sur()      her zincirin kökü, bacağın kalçaya göre açısının kendine düşen payı kadar döner (ön zincir bacağı tam izler, yan zincir çoğunu, arka zincir azını)
//   2) carpma()   zincir uyluğa değince modeldeki yanına itilir (öndeyse öne, arkadaysa arkaya), bacak arasına değil
//   3) 4-cizim/etek.js: iki zincirin arasında kalan kumaş köşe köşe dışarı alınır
// Kapatmak: models/<AD>.json "etek": false
import * as THREE from 'three';
const S = (a, b, x) => { const u = Math.max(0, Math.min(1, (x - a) / (b - a))); return u * u * (3 - 2 * u); };
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
export const KALIN = s => 0.079 - 0.006 * S(0, 0.45, s) - 0.031 * S(0.3, 1, s); // uyluğun yarıçapı, kalçadan dize
const PAY = { onPay: z => S(-0.8, 0.75, z), geri: z => S(-0.55, 0.85, -z), yana: z => 0.35 + 0.65 * (1 - S(0.25, 0.95, Math.abs(z))), obur: 0.3 }; // z: zincirin baktığı yön (1 ön, -1 arka)
export const aci = d => [Math.atan2(d.z, -d.y) * S(0.12, 0.35, Math.hypot(d.y, d.z)), Math.asin(Math.max(-1, Math.min(1, d.x)))]; // öne açı, yana açı
// derin oturuş: kök 1,4 radyandan öteye dönmez, kumaş uyluğun üstüne çarpışmayla yatar; yan pileler aşağıda kalır
const DERIN = 0.6, DERIN_YAN = 0.7, derin = f => (f < 0.8 ? f : 0.8 + DERIN * (1 - Math.exp(-(f - 0.8) / DERIN)));
const buyuk = (a, b) => (a * b < 0 ? a + b : Math.abs(a) > Math.abs(b) ? a : b);

export function etekKur(govde) {
  if (govde.ayar?.etek === false) return null;
  const h = govde.vrm.humanoid, kalca = h.getRawBoneNode('hips'), ZN = [];
  const BAC = [['left', 1], ['right', -1]].map(([ad, s]) => { const u = h.getRawBoneNode(ad + 'UpperLeg'), d = h.getRawBoneNode(ad + 'LowerLeg'), a0 = d.position.clone().applyQuaternion(u.quaternion).normalize(), [f0, t0] = aci(a0); return { s, u, d, a0, f0, t0, h0: u.position.clone(), fi: 0, te: 0 }; });
  kalca.traverse(o => { if (o.parent !== kalca || !/^J_Sec_([LR])_Skirt(Front|Side|Back)0_\d+$/.test(o.name)) return;
    const ek = []; let u = o; while (u.children.length) { u = u.children[0]; ek.push(u); }
    const r = V(); for (let q = u; q !== kalca; q = q.parent) r.applyQuaternion(q.quaternion).add(q.position);
    const l = Math.hypot(r.x, r.z) || 1, geri = o.quaternion.clone().invert();
    ZN.push({ o, q0: o.quaternion.clone(), cx: r.x / l, cz: r.z / l, s: r.x >= 0 ? 1 : -1, ek, yon: BAC.map(b => { const n = V(r.x - b.h0.x, 0, r.z - b.h0.z); return n.addScaledVector(b.a0, -n.dot(b.a0)).normalize().applyQuaternion(geri).toArray(); }) }); });
  if (!ZN.length) return null;
  const _d = V(), _q = new THREE.Quaternion(), _p = new THREE.Quaternion(), X = V(1, 0, 0), Z = V(0, 0, 1);
  return {
    sur() {
      for (const b of BAC) { const [f, t] = aci(_d.copy(b.d.position).applyQuaternion(b.u.quaternion).normalize()); b.fi = f - b.f0; b.te = (t - b.t0) * b.s; }
      for (const z of ZN) { let F = 0, T = 0;
        for (const b of BAC) { const ken = b.s === z.s, k = ken ? 1 : PAY.obur * (1 - S(0.35, 0.85, Math.abs(z.cx)));
          F = buyuk(F, (b.fi > 0 ? derin(b.fi) * PAY.onPay(z.cz) * (1 - DERIN_YAN * S(0.7, 1.5, b.fi) * (1 - S(0.35, 0.8, z.cz))) : b.fi * PAY.geri(z.cz)) * k); T = buyuk(T, b.te * (b.te > 0 ? 1 : 0.35) * PAY.yana(z.cz) * (ken ? b.s : 0)); }
        z.o.quaternion.copy(_q.setFromAxisAngle(X, -Math.max(-1.6, Math.min(1.9, F)))).multiply(_p.setFromAxisAngle(Z, T)).multiply(z.q0); }
    },
    // yay tablosuna: bu yay hangi zincirin, uyluklar hangi düğüm (tablo.mjs düğüm numarasını verir)
    carpma(D) { const no = new Map(D.dugum.map((o, i) => [o, i])), kim = new Map(); for (const z of ZN) for (const e of z.ek) kim.set(e, z);
      D.kemik.forEach((b, i) => { const z = kim.get(b); if (z) { D.yay[i].carpan = []; D.yay[i].etek = { kok: no.get(z.o), yon: z.yon }; } }); D.uyluk = BAC.map(b => ({ u: no.get(b.u), diz: b.d.position.toArray() })); },
  };
}
