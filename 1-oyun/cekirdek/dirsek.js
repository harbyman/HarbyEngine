// dirsek.js: dirseğin omuz-bilek ekseni çevresindeki dönüşünü zamanda yumuşatır.  Bilek ve el yerinden kıpırdamaz.
// Neden: kol çözücüsü dirseğin yerini her adımda baştan arar; el süzülürken dirsek bir adımda başka yere sıçrayabilir ("ışınlanma").
// Nasıl: dönüş açısı gauss ile ortalanır (σ 2,6 adım = 43 ms), sıçramanın yakınında daha geniş (σ 6,5 adım = 108 ms).
import * as THREE from 'three';
import { clamp, lerp } from './hareket.js';
import { pozuKoy } from './oyuncu.js';
const DAR = 2.6,
  GENIS = 6.5,
  KISA = 0.025; // KISA: dirsek eksene bu kadar yakınsa (düz kol) dönüşü tanımsızdır
const _e = new THREE.Euler(),
  euler = q => {
    _e.setFromQuaternion(q, 'XYZ');
    return [_e.x, _e.y, _e.z];
  };

export function dirsekYumusat(sk, POZ) {
  const N = POZ.length,
    kol = POZ.map(p => {
      pozuKoy(sk, p);
      const o = {};
      for (const y of ['left', 'right']) {
        const omuz = sk.wp[y + 'UpperArm'],
          eksen = sk.wp[y + 'Hand'].clone().sub(omuz).normalize(),
          v = sk.wp[y + 'LowerArm'].clone().sub(omuz);
        v.addScaledVector(eksen, -v.dot(eksen));
        o[y] = { eksen, v };
      }
      return o;
    });
  for (const y of ['left', 'right']) {
    const aci = [0],
      adim = [0]; // birikmiş dönüş ve her adımın büyüklüğü
    for (let i = 1; i < N; i++) {
      const a = kol[i - 1][y],
        b = kol[i][y],
        u = a.v.clone().applyQuaternion(new THREE.Quaternion().setFromUnitVectors(a.eksen, b.eksen));
      const d = a.v.length() > KISA && b.v.length() > KISA ? Math.atan2(u.clone().cross(b.v).dot(b.eksen), u.dot(b.v)) : 0;
      aci.push(aci[i - 1] + d);
      adim.push(Math.abs(d));
    }
    const aciAt = j => (j < 0 ? 2 * aci[0] - aci[Math.min(N - 1, -j)] : j >= N ? 2 * aci[N - 1] - aci[Math.max(0, 2 * N - 2 - j)] : aci[j]); // uçlarda eğimini koruyarak aynalanır
    for (let i = 0; i < N; i++) {
      let sicrama = 0;
      for (let k = -9; k <= 9; k++) sicrama = Math.max(sicrama, adim[clamp(i + k, 1, N - 1)] || 0);
      const sg = lerp(DAR, GENIS, clamp((sicrama - 0.07) / 0.16)),
        R = Math.ceil(sg * 2.6);
      let s = 0,
        m = 0;
      for (let k = -R; k <= R; k++) {
        const w = Math.exp((-0.5 * k * k) / sg / sg);
        s += w * aciAt(i + k);
        m += w;
      }
      const fark = s / m - aci[i];
      if (Math.abs(fark) < 1e-3) continue;
      pozuKoy(sk, POZ[i]);
      const r = new THREE.Quaternion().setFromAxisAngle(kol[i][y].eksen, fark),
        ust = r.clone().multiply(sk.wq[y + 'UpperArm']),
        alt = r.clone().multiply(sk.wq[y + 'LowerArm']);
      POZ[i].bones[y + 'UpperArm'] = euler(sk.wq[y + 'Shoulder'].clone().invert().multiply(ust));
      POZ[i].bones[y + 'Hand'] = euler(alt.invert().multiply(sk.wq[y + 'Hand']));
    }
  }
}
