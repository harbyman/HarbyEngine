// ayar.js: çizimin yoğunluk ayarları.  Değerler ölçülerek seçildi.  Adresten ?ad=değer ve ayarla() yalnız ölçüm içindir.
const Q = new URLSearchParams(globalThis.location?.search || ''),
  s = (ad, v) => (Q.has(ad) ? Number(Q.get(ad)) : v);
export const KENAR = s('ms', 4); // ana çizimde piksel başına kenar örneği
// Süzgeçlerin örnek sayısı: ana ışığın gölgesi, lambanın gölgesi, köşe karartması (yarısı dar, yarısı geniş çevre), netlik.
// Tek anla çizilen kare TAM kullanır.  Bulanık karede her an SEYREK'tir ama desen her anda döner: dört anın toplamı TAM'ı geçer.
export const TAM = [12, 12, 20, 28],
  SEYREK = [s('go', 4), s('lo', 4), s('ko', 8), s('no', 8)];
export let ARALIK = s('px', 14); // en hızlı uç iki örnek arasında en çok bu kadar piksel (kısa kenar 1080 iken) ilerler; arayı surme.js doldurur
export let SURME = s('surme', 1); // 0: arayı doldurma (karşılaştırma için)
export let GOZ = s('goz', 0); // 1: gözü keskin tutan kural bütün planlarda açık (denemek için; filmde plan başına: film.js'te goz: true)
export function ayarla(o) {
  for (const [ad, v] of Object.entries(o)) {
    if (ad === 'px') ARALIK = v;
    else if (ad === 'surme') SURME = v;
    else if (ad === 'goz') GOZ = v;
    else {
      const i = ['go', 'lo', 'ko', 'no'].indexOf(ad);
      if (i < 0) throw new Error('ayar yok: ' + ad);
      SEYREK[i] = v;
    }
  }
}
