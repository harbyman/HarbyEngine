// dokular.js: resim dosyalarını doku olarak yükler.  Çözme işi tarayıcının ayrı iş parçacığında yapılır.
import * as THREE from 'three';
const kasa = new Map();
export async function resimDoku(adres, { renkli = true, tekrar = false, ters = true } = {}) {
  const c = await fetch(adres);
  if (!c.ok) throw new Error('doku yok: ' + adres);
  const b = await createImageBitmap(await c.blob(), {
      imageOrientation: ters ? 'flipY' : 'none',
      premultiplyAlpha: 'none',
      colorSpaceConversion: 'none',
    }),
    t = new THREE.Texture(b);
  t.flipY = false;
  t.colorSpace = renkli ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.wrapS = t.wrapT = tekrar ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}
// oyuncu kumaşının dokusu, ters çevrilmeden (RG eğim, B yükseklik)
export const hamDoku = ad => {
  if (!kasa.has(ad))
    kasa.set(ad, resimDoku(new URL(`./doku/${ad}.png`, import.meta.url).href, { renkli: false, tekrar: true, ters: false }));
  return kasa.get(ad);
};
// kumaş, ahşap, sıva pürüzü (4-cizim/doku/*.png)
export const normalDoku = ad => {
  if (!kasa.has(ad)) kasa.set(ad, resimDoku(new URL(`./doku/${ad}.png`, import.meta.url).href, { renkli: false, tekrar: true }));
  return kasa.get(ad);
};
