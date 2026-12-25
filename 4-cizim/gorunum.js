// gorunum.js: görünüşün ağır parçaları.  Hepsi açık gelir; film.js'te FILM.gorunum ile seçilir: 'yalin' hiçbiri, 'golge,temas' yalnız onlar.
// Denemek için, asıl planlara dokunmadan:  node 4-cizim/cek.mjs <film klasörü> --gorunum yalin   -> cikti/gorunum/
export const DUZELTMELER = {
  parlama: 'kol ve bacaktaki parlama üçgen üçgen açılıp kapanmaz: ölçü köşe başına bir kez hesaplanır',
  kumas: 'dokuma, fitil ve deri dokusu görünür',
  golge: 'gölge cisme yapışır: pay 2 cm yerine birkaç milimetre',
  temas: 'ayak altındaki koyuluk halının üstünde durur, altında kalmaz',
  netlik: 'bulanık arka planın önündeki saç ve kol kenarı temiz kalır',
};
export function gorunumCoz(x) {
  if (x === 'yalin') return {};
  const L = !x || x === 'yeni' ? Object.keys(DUZELTMELER) : String(x).split(',');
  for (const a of L)
    if (!DUZELTMELER[a]) throw new Error(`gorunum tanınmıyor: ${a} (yalin, yeni ya da ${Object.keys(DUZELTMELER).join(', ')})`);
  return Object.fromEntries(L.map(a => [a, true]));
}
