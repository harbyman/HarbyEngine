// ara.js: iki pozun arası.  Kemikler küresel, gerisi doğrusal.
import * as THREE from 'three';
const qa = new THREE.Quaternion(),
  qb = new THREE.Quaternion(),
  _e = new THREE.Euler(),
  l3 = (a, b, u) => a.map((x, k) => x + (b[k] - x) * u);
const donArasi = (x, y, u) => {
  qa.setFromEuler(_e.set(x[0], x[1], x[2], 'XYZ'));
  qb.setFromEuler(_e.set(y[0], y[1], y[2], 'XYZ'));
  _e.setFromQuaternion(qa.slerp(qb, u), 'XYZ');
  return [_e.x, _e.y, _e.z];
};
export function pozArasi(a, b, u) {
  if (u <= 0) return a;
  if (u >= 1) return b;
  const bones = {},
    fingers = {};
  for (const n in a.bones) bones[n] = donArasi(a.bones[n], b.bones[n], u);
  for (const n in a.fingers) fingers[n] = l3(a.fingers[n], b.fingers[n], u);
  return {
    ...a,
    bones,
    fingers,
    root: {
      ...a.root,
      pos: l3(a.root.pos, b.root.pos, u),
      rotY: a.root.rotY + (b.root.rotY - a.root.rotY) * u,
      hip: l3(a.root.hip, b.root.hip, u),
    },
  };
}
// 60 Hz'lik poz dizisini zamanın fonksiyonu yapar (dizi dışında uçtaki poz)
export const pozAni =
  (POZ, ilk, hz = 60) =>
  t => {
    const x = Math.max(0, Math.min(POZ.length - 1, t * hz - ilk)),
      i = Math.min(POZ.length - 2, Math.floor(x + 1e-7));
    return pozArasi(POZ[i], POZ[i + 1], x - i < 1e-6 ? 0 : x - i);
  };
