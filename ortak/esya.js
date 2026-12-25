// esya.js: elde tutulan ya da yeri değişen eşya.  Yolunu oyun.js yazar, kayda girer; sahne.js her karede yerine koyar.
//   oyun.js     esya: { bardak: elde(oyuncu.ada) }                                          sağ elin içinde gider, hep dik durur (içinde çay var)
//               esya: { kitap: elde(oyuncu.ada, { el: 'left', dik: 0 }) }                     elle birlikte yatar
//               esya: { bardak: elde(oyuncu.ada, { masa: { yer: [0.4, 0.62, 0.1], al: 1.2, birak: 3.4 } }) }      1,2'ye kadar masada, sonra elde, 3,4'te yine masada
//               esya: { top: t => ({ yer: [0, 1 + 0.2 * t, 0], don: [0, 0, 0, 1] }) }          kendi yolunu kendin yazarsın
//   sahne.js    const bardak = new THREE.Group(); ... oynayan: [bardak] ...      an({ K }) { esyaKoy(bardak, K, 'bardak'); return ISIK; }
// Eşyanın sıfır noktası elin tuttuğu yerdir; +y'si baş parmağın, +z'si avucun baktığı yön.
//   dik  0-1 ya da t => 0-1: 1 hep dik, 0 elle birlikte döner      kay  [x, y, z] m, eşyanın kendi yönlerinde kaydırır
import * as THREE from 'three';

const UST = new THREE.Vector3(0, 1, 0),
  yumusak = u => {
    u = Math.max(0, Math.min(1, u));
    return u * u * (3 - 2 * u);
  };

export function elde(oyuncu, { el = 'right', dik = 1, kay = [0, 0, 0], masa = null } = {}) {
  if (!oyuncu?.bilgi) throw new Error('elde: önce oyuncuyu oynat, sonra eşyasını yaz (esya: { bardak: elde(oyuncu.ada) })');
  const ne = typeof dik === 'function' ? dik : () => dik;
  return t => {
    const u = oyuncu.bilgi(t).uc,
      q = u[el + 'q'],
      y = new THREE.Vector3(0, 0, 1).applyQuaternion(q).lerp(UST, ne(t)).normalize(),
      z = new THREE.Vector3(0, -1, 0).applyQuaternion(q);
    z.addScaledVector(y, -z.dot(y)).normalize();
    const x = new THREE.Vector3().crossVectors(y, z),
      yer = u[el + 'grip'].clone().addScaledVector(x, kay[0]).addScaledVector(y, kay[1]).addScaledVector(z, kay[2]);
    const don = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
    if (masa) {
      const k =
        1 -
        Math.min(
          masa.al === undefined ? 1 : yumusak((t - masa.al) / 0.1),
          masa.birak === undefined ? 1 : 1 - yumusak((t - masa.birak) / 0.1),
        );
      yer.lerp(new THREE.Vector3(...masa.yer), k);
      don.slerp(new THREE.Quaternion(...(masa.don || [0, 0, 0, 1])), k);
    }
    return { yer: yer.toArray(), don: don.toArray() };
  };
}

// kayıttaki eşyayı yerine koyar; o planda yazılmamışsa gizler
export function esyaKoy(nesne, K, ad) {
  const b = K.esy[ad],
    D = K.D;
  nesne.visible = b !== undefined;
  if (b === undefined) return false;
  nesne.position.set(D[b], D[b + 1], D[b + 2]);
  nesne.quaternion.set(D[b + 3], D[b + 4], D[b + 5], D[b + 6]);
  return true;
}
