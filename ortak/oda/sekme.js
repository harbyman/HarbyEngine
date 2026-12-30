// sekme.js: sekme ışığı.  Güneşin pencereden girip nereye düştüğünü ışın atarak bulur; düştüğü yer kendi rengiyle küçük bir ışık olur (sanal nokta ışıklar).  Bir kez, açılışta hesaplanır.
//   const L = sekmeKur({ oda, yon, pencere: [köşe, kenar1, kenar2], renk: [r, g, b], say: 5 })      oda: bake'ten ÖNCEKİ grup; yon: güneşin geldiği taraf
//   dönen: [{ yer, renk, pay }]  pay: o öbeğin aldığı ışığın bütün içindeki yeri.  Oyuncuya: lambalar'a [yer, renk, guc * pay, erim];  odaya: setLight(i, { pos: yer, col: renk, i: guc * pay, range })
import * as THREE from 'three';
const ortalama = new Map();
function dokuRengi(t) { // dokunun ortalama rengi (doğrusal)
  if (!t?.image) return [1, 1, 1];
  if (!ortalama.has(t.source.uuid)) { const c = document.createElement('canvas'); c.width = c.height = 16; const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(t.image, 0, 0, 16, 16); const d = x.getImageData(0, 0, 16, 16).data, s = [0, 0, 0]; for (let i = 0; i < d.length; i += 4) for (let k = 0; k < 3; k++) s[k] += (d[i + k] / 255) ** 2.2 / 256; ortalama.set(t.source.uuid, s); }
  return ortalama.get(t.source.uuid);
}
export function sekmeKur({ oda, yon, pencere, renk = [1, 1, 1], say = 5, sik = 22 }) {
  oda.updateMatrixWorld(true);
  const [k0, k1, k2] = pencere.map(p => new THREE.Vector3(...p)), D = new THREE.Vector3(...yon).normalize().negate(), R = new THREE.Raycaster(), hedefler = [], V = [];
  oda.traverse(o => { if (o.isMesh && !o.material.transparent) hedefler.push(o); });
  for (let i = 0; i < sik; i++) for (let j = 0; j < sik; j++) {
    const p = k0.clone().addScaledVector(k1, (i + 0.5) / sik).addScaledVector(k2, (j + 0.5) / sik); R.set(p.addScaledVector(D, 0.06), D);
    const h = R.intersectObjects(hedefler, false)[0]; if (!h) continue;
    const n = h.face.normal.clone().transformDirection(h.object.matrixWorld), m = h.object.material, t = dokuRengi(m.map), c = [m.color.r * t[0], m.color.g * t[1], m.color.b * t[2]].map((x, q) => x * renk[q]); if (n.dot(D) > 0) n.negate();
    V.push({ p: h.point.clone().addScaledVector(n, 0.45), c });
  }
  if (!V.length) return [];
  // yakın düşenler tek ışıkta toplanır (k-ortalama); başlangıç birbirinden en uzak noktalar
  const M = [V[0].p.clone()]; while (M.length < Math.min(say, V.length)) M.push(V.reduce((a, v) => { const u = Math.min(...M.map(m => m.distanceToSquared(v.p))); return u > a[0] ? [u, v.p] : a; }, [-1, null])[1].clone());
  let G; for (let tur = 0; tur < 12; tur++) { G = M.map(() => []); for (const v of V) G[M.reduce((a, m, i) => (m.distanceToSquared(v.p) < M[a].distanceToSquared(v.p) ? i : a), 0)].push(v); G.forEach((g, i) => { if (g.length) M[i].copy(g.reduce((s, v) => s.add(v.p), new THREE.Vector3()).multiplyScalar(1 / g.length)); }); }
  return G.map((g, i) => ({ yer: M[i].toArray(), renk: [0, 1, 2].map(k => g.reduce((s, v) => s + v.c[k], 0) / Math.max(1, g.length)), pay: g.length / (sik * sik) })).filter(l => l.pay > 0).sort((a, b) => b.pay - a.pay);
}
