// kadraj.mjs: kamera bir oyuncunun içinde mi, ekranda kimse kalmamış mı, resim titriyor mu?
import * as THREE from 'three';
const YAKIN = 0.09,
  BOS = 30,
  _k = new THREE.PerspectiveCamera(),
  _v = new THREE.Vector3(),
  HZ = 60;
export function kadraj(FILM, K, izler) {
  const L = [],
    C = K.H.kamera.ofset;
  let bos = null;
  if (!Object.keys(izler).length) return L;
  for (let k = 0; k < K.H.adim; k++) {
    const c = K.al(k, C, 10);
    _k.position.set(c[0], c[1], c[2]);
    _k.quaternion.set(c[3], c[4], c[5], c[6]).normalize();
    _k.fov = c[7];
    _k.aspect = FILM.en / FILM.boy;
    _k.near = 0.02;
    _k.far = 200;
    _k.updateProjectionMatrix();
    _k.updateMatrixWorld(true);
    let gorunen = false;
    for (const [kim, R] of Object.entries(izler))
      for (const [n, p] of Object.entries(R[k].gizli ? {} : R[k].p)) {
        const u = p.distanceTo(_k.position);
        if (u < YAKIN) {
          const s = L.find(x => x.olcu === 'kamera' && x.kim === kim && k - x.k1 < 7);
          if (s) {
            s.k1 = k;
            if (u * 100 < s.deger) {
              s.deger = u * 100;
              s.tepe = k;
            }
          } else
            L.push({
              duzey: 'uyar',
              olcu: 'kamera',
              kim,
              eklem: n,
              k0: k,
              k1: k,
              tepe: k,
              deger: u * 100,
              sinir: YAKIN * 100,
              birim: 'cm',
              ne: 'kamera bu kadar yakında, bedenin içinde olabilir',
            });
        }
        _v.copy(p).project(_k);
        if (Math.abs(_v.x) < 1 && Math.abs(_v.y) < 1 && _v.z < 1) gorunen = true;
      }
    if (gorunen) bos = null;
    else {
      bos ??= k;
      if (k - bos === BOS)
        L.push({
          duzey: 'uyar',
          olcu: 'bos',
          kim: '',
          eklem: 'kadraj',
          k0: bos,
          k1: k,
          tepe: k,
          deger: BOS / HZ,
          sinir: 0,
          birim: '',
          ne: 'ekranda kimse yok',
        });
      else if (k - bos > BOS) L.at(-1).k1 = k;
    }
  }
  return L;
}

// Kameranın titremesi: duran bir dünyanın resmi kareden kareye kaç piksel oynuyor (tasarım pikseli).
//   sarsinti  kaymanın 9 karelik ortalamasından sapması (px/kare)      yon  saniyede kaç kez yön değiştirdiği      kayma  ortalama hız
export const TITREME = { sarsinti: 6, yon: 5 };
export function titreme(FILM, K) {
  const C = K.H.kamera.ofset,
    fps = FILM.fps || 30,
    dikey = FILM.boy >= FILM.en,
    W = dikey ? 1080 : 1920,
    H = dikey ? 1920 : 1080,
    n = Math.round(K.H.sure * fps),
    D = [];
  const al = f => {
    const c = K.al(Math.min(K.H.adim - 1, Math.round((f * HZ) / fps)), C, 10),
      q = new THREE.Quaternion(c[3], c[4], c[5], c[6]).normalize();
    return {
      p: new THREE.Vector3(c[0], c[1], c[2]),
      r: new THREE.Vector3(1, 0, 0).applyQuaternion(q),
      u: new THREE.Vector3(0, 1, 0).applyQuaternion(q),
      f: new THREE.Vector3(0, 0, -1).applyQuaternion(q),
      fy: H / 2 / Math.tan((c[7] * Math.PI) / 360),
      uzak: c[8] > 0.3 ? c[8] : 3,
    };
  };
  for (let f = 1, a = al(0); f < n; f++) {
    const b = al(f);
    let sx = 0,
      sy = 0,
      say = 0;
    for (const uzak of [a.uzak, a.uzak * 2.5])
      for (let i = 0; i < 5; i++)
        for (let j = 0; j < 7; j++) {
          const px = W * (0.1 + 0.2 * i),
            py = H * (0.2135 + (0.4761 * j) / 6);
          _v.copy(a.f)
            .addScaledVector(a.r, (px - W / 2) / a.fy)
            .addScaledVector(a.u, (H / 2 - py) / a.fy)
            .multiplyScalar(uzak)
            .add(a.p)
            .sub(b.p);
          const z = _v.dot(b.f);
          if (z < 0.05) continue;
          sx += W / 2 + (b.fy * _v.dot(b.r)) / z - px;
          sy += H / 2 - (b.fy * _v.dot(b.u)) / z - py;
          say++;
        }
    D.push(say ? [sx / say, sy / say] : [0, 0]);
    a = b;
  }
  if (D.length < 8) return { sarsinti: 0, yon: 0, kayma: 0 };
  const ort = k =>
      D.map((_, i) => {
        let s = 0;
        for (let j = -4; j <= 4; j++) s += D[Math.max(0, Math.min(D.length - 1, i + j))][k];
        return s / 9;
      }),
    mx = ort(0),
    my = ort(1);
  let sar = 0,
    kay = 0;
  D.forEach((v, i) => {
    sar += Math.hypot(v[0] - mx[i], v[1] - my[i]);
    kay += Math.hypot(...v);
  });
  const donus = k => {
    let s = 0,
      c = 0;
    for (const v of D)
      if (v[k] > 0.6) {
        if (s < 0) c++;
        s = 1;
      } else if (v[k] < -0.6) {
        if (s > 0) c++;
        s = -1;
      }
    return c;
  };
  return {
    sarsinti: +(sar / D.length).toFixed(2),
    yon: +((donus(0) + donus(1)) / (D.length / fps)).toFixed(2),
    kayma: +(kay / D.length).toFixed(2),
  };
}
