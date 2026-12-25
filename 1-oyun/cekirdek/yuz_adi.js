// yuz_adi.js: yüz biçimlerinin adı.  VRoid sürümüne göre "Fcl_MTH_A", "Face_Blendshape.Fcl_MTH_A" ya da "Face.M_F00_000_00_Fcl_MTH_A" gelir; motor hepsini Fcl_MTH_A diye bilir.
//   Node (1-oyun/govde.mjs) ve çizim sayfası (4-cizim/oyuncu.js) aynı adı kullansın diye tek yerde.
export const sadeAd = ad => ad.replace(/^.*?(?=Fcl_)/, '');
export function yuzAdlari(ag) {
  const D = ag.morphTargetDictionary;
  if (D)
    for (const k of Object.keys(D)) {
      const y = sadeAd(k);
      if (y !== k && !(y in D)) {
        D[y] = D[k];
        delete D[k];
      }
    }
  return ag;
}
// VRoid'den olmayan karakterde Fcl_* yoktur: yüz, VRM'in kendi ifadeleriyle anlatılır.  [Fcl adında geçen, ifade, pay]
const KARSILIK = [
  [/Angry/, 'angry', 0.7],
  [/Sorrow/, 'sad', 0.7],
  [/Joy/, 'happy', 0.6],
  [/Fun/, 'relaxed', 0.6],
  [/Surprised|Spread/, 'surprised', 0.6],
  [/EYE_Close$/, 'blink', 1],
  [/EYE_Close_L/, 'blinkLeft', 1],
  [/EYE_Close_R/, 'blinkRight', 1],
];
export function ifadeyeCevir(yuz) {
  const o = {};
  for (const k in yuz)
    for (const [re, ad, pay] of KARSILIK)
      if (re.test(k)) {
        o[ad] = Math.min(1, Math.max(o[ad] || 0, yuz[k] * pay));
        break;
      }
  return o;
}
