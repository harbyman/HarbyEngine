// duzkafa.js: kafayı çizilmiş gibi düzleştirir.  Köşeler bakış uzayında kafanın ortasındaki düzleme bastırılır, perspektifi alınır: burun öne fırlamaz, yakın mercekte yüz şişmez.  Boyundan aşağısı üç boyutlu kalır, arası yumuşar.
// Işık ve gölge haritası gerçek kafayı görür (uDuzK gölge geçişinde 0).
import * as THREE from 'three';
export const KAFA = { uDuzK: { value: new THREE.Vector4() }, uYerU: { value: new THREE.Vector3(0, 1, 0) }, uGovdeF: { value: new THREE.Vector3(0, 0, 1) }, uKafaC: { value: new THREE.Vector3(0, 0, -1) }, uKafaX: { value: new THREE.Vector3(1, 0, 0) }, uKafaU: { value: new THREE.Vector3(0, 1, 0) }, uKafaF: { value: new THREE.Vector3(0, 0, 1) } };
export const DUZ = /* glsl */ `
uniform vec4 uDuzK; uniform vec3 uKafaC, uKafaU, uYerU;      // uDuzK: derinliğin ezilmesi, perspektifin alınması (0-1);  xy kafa, zw beden (ayağa inerken söner: ayak yerinden oynamaz)
vec3 duzKafa( vec3 p ) { if ( uDuzK.x + uDuzK.y <= 0.0 ) return p; vec3 d = p - uKafaC; float w = smoothstep( -0.205, -0.125, dot( d, uKafaU ) ) * ( 1.0 - smoothstep( 0.24, 0.34, length( d ) ) );
  vec2 k = mix( uDuzK.zw * ( 1.0 - smoothstep( 0.55, 1.25, - dot( d, uYerU ) ) ), uDuzK.xy, w ); float z = uKafaC.z + d.z * ( 1.0 - k.x ); vec3 q = vec3( p.xy * mix( 1.0, z / uKafaC.z, k.y ), z ); if ( uDuzK.w > 0.0 ) q *= 1.0 - 0.022 * ( 1.0 - w ) * ( 1.0 - smoothstep( 0.22, 0.32, length( d ) ) ) / q.z; return q; }      // yaka hafif geri çekilir, çenenin önüne geçmez
`;
const W = new THREE.Matrix4(), v = new THREE.Vector3(), hepsi = new WeakMap();
const ACIK = { value: new THREE.Vector4() }; // bütün oyuncuların ortak anahtarı: gölge geçişinde kapanır.  KAFA'nınki hep 0: oda ve eşya düzleşmez
export const duzAnahtar = ACIK.value;
// oyuncunun kendi kafası: malzemeleri ve derinlikteki eşleri aynı değerleri okur
export function kafasi(oyuncu) {
  if (!oyuncu) return KAFA;
  let k = hepsi.get(oyuncu); if (!k) { k = { uDuzK: ACIK }; for (const [ad, u] of Object.entries(KAFA)) if (ad !== 'uDuzK') k[ad] = { value: u.value.clone() }; hepsi.set(oyuncu, k); } return k;
}
export const kafaAl = u => (u?.uKafaC ? Object.fromEntries(Object.keys(KAFA).map(a => [a, u[a]])) : KAFA);
// elde: [{ nesne, kim }] eldeki eşya, oyuncunun bedeniyle birlikte kayar
export function kafaKur(oyuncular, kamera, g, elde = []) {
  const acik = g.duzkafa; ACIK.value.set(acik ? 0.30 : 0, acik ? 1 : 0, g.govdeduz ? 0.30 : 0, g.govdeduz ? 1 : g.govdecizik ? 0.45 : 0); const G = kamera.matrixWorldInverse;
  for (const o of Object.values(oyuncular)) {
    if (!o.grup.visible || o.insan.head === undefined) continue; const k = kafasi(o.oyuncu);
    o.isk.matris(o.insan.head, W); const e = W.elements, y = (i, h) => h.set(e[i], e[i + 1], e[i + 2]).normalize(), X = y(0, k.uKafaX.value), U = y(4, k.uKafaU.value), F = y(8, k.uKafaF.value);
    k.uKafaC.value.copy(v.set(e[12], e[13], e[14]).addScaledVector(U, 0.095).addScaledVector(F, 0.03).applyMatrix4(G)); for (const a of [X, U, F]) a.transformDirection(G);
    k.uYerU.value.set(0, 1, 0).transformDirection(G);
    const gk = o.insan.chest ?? o.insan.spine; if (gk !== undefined) { o.isk.matris(gk, W); y(8, k.uGovdeF.value); k.uGovdeF.value.transformDirection(G); } else k.uGovdeF.value.copy(F);
    { const f = k.uGovdeF.value, s = Math.max(-1, Math.min(1, f.z * 4)); f.multiplyScalar(s); f.z += 1 - Math.abs(s); f.normalize(); }      // arkası dönükse görünen yüz sırttır
    for (const { nesne, kim } of elde) if (oyuncular[kim] === o && ACIK.value.w > 0 && !nesne.userData.duz?.equals(nesne.position)) {
      const p = v.copy(nesne.position).applyMatrix4(G), c = k.uKafaC.value, K = ACIK.value, sm = THREE.MathUtils.smoothstep, d = p.clone().sub(c);      // DUZ ile aynı hesap
      const w = sm(d.dot(U), -0.205, -0.125) * (1 - sm(d.length(), 0.24, 0.34)), b = 1 - sm(-d.dot(k.uYerU.value), 0.55, 1.25), kx = K.z * b * (1 - w) + K.x * w, ky = K.w * b * (1 - w) + K.y * w;
      const z = c.z + d.z * (1 - kx), oran = 1 + ky * (z / c.z - 1), it = 1 - 0.022 * (1 - w) * (1 - sm(d.length(), 0.22, 0.32)) / z; p.set(p.x * oran * it, p.y * oran * it, z * it).applyMatrix4(kamera.matrixWorld); const ud = nesne.userData; if (ud.duzBoy !== nesne.scale.x) ud.asilBoy = nesne.scale.x; nesne.scale.setScalar(ud.asilBoy * oran * it); ud.duzBoy = nesne.scale.x; nesne.position.copy(p); nesne.userData.duz = p.clone(); nesne.updateMatrixWorld();
    }
  }
}
