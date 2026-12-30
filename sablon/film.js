// film.js: filmin adı, ölçüsü ve planları.  Bağımlılığı olmasın; bütün aşamalar bunu okur.
//   ad: klasörün adı (motor.mjs yeni kendisi yazar)            planlar sırayla oynar: [ad, kare sayısı, plana özel alanlar]; başlangıçları (t0) sirala() hesaplar
//   yazi: ekrandaki yazıların dosyası (üst başlık, altyazı); yazısız film için alanı sil      yatay film: en: 1920, boy: 1080 ve  teslim: { yatay: 'neden' }
//   gorunum: 'cizim' elle çizilmiş gibi; alan silinirse gölgeli üç boyutlu görünüş (parçaları: 4-cizim/gorunum.js)      orijinal: örnek alınan klibin süresi (sn); teslim filmin boyunu buna göre ölçer
//   kabul: denetimin bulduğu ama bilerek bırakılan kusurlar, nedeniyle:  [{ plan: 'acilis', kim: 'ada', olcu: 'temas', neden: 'kollarını kavuşturuyor' }]
const FPS = 30, sirala = L => { let kare = 0; return L.map(([ad, n, ek]) => { const p = { ad, t0: kare / FPS, sure: n / FPS, ...ek }; kare += n; return p; }); };

export const FILM = {
  ad: 'sablon', en: 1080, boy: 1920, fps: FPS, yazi: 'yazi.js', gorunum: 'cizim',
  planlar: sirala([
    ['merhaba', 90],
  ]),
};
