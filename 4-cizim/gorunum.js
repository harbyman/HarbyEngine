// gorunum.js: görünüşün ağır parçaları.  Hepsi açık gelir; film.js'te FILM.gorunum ile seçilir: 'cizim' elle çizilmiş gibi (boyalı kumaş, düz kafa, kalem çizgi, yağlı boya oda), 'yalin' hiçbiri, 'golge,temas' yalnız onlar.
// Denemek için, asıl planlara dokunmadan:  node 4-cizim/cek.mjs <film klasörü> --gorunum yalin   -> cikti/gorunum/
export const DUZELTMELER = {
  parlama: 'kol ve bacaktaki parlama üçgen üçgen açılıp kapanmaz: ölçü köşe başına bir kez hesaplanır',
  kumas: 'dokuma, fitil ve deri dokusu görünür',
  golge: 'gölge cisme yapışır: pay 2 cm yerine birkaç milimetre',
  temas: 'ayak altındaki koyuluk halının üstünde durur, altında kalmaz',
  boya: 'toon ışık, PBR yüzey: gölgenin biçimi çizilmiş, parlaması malzemenin kendi pürüzünden (malzemede boya alanı); istenince açılır',
  duzkafa: 'kafa çizilmiş gibi düz: derinliği ezilir, perspektifi alınır (duzkafa.js)',
  duzisik: 'yüze düşen ışık tek ton: yüz tek düzlem sayılır',
  govdecizik: 'beden üç boyutlu kalır, ışığı çizim gibi: iki net ton, sakin kumaş; düzlük göğse doğru söner',
  govdeduz: 'beden de kafa gibi düz: derinliği ezilir, ışığı tek düzlem',
  yuzgolge: 'yüzün gölgesi elle çizilmiş biçimde, göz boyalı',
  cizgi: 'dış çizgi kalem gibi kalınlaşıp incelir, rengini kumaştan alır',
  yagli: 'oda yağlı boya, oyuncu net (yagli.js)',
  palet: 'sahnenin ikinci paleti (sahne.js okur)',
  netlik: 'bulanık arka planın önündeki saç ve kol kenarı temiz kalır',
};
const ISTENINCE = new Set(['boya', 'duzkafa', 'duzisik', 'govdecizik', 'govdeduz', 'yuzgolge', 'cizgi', 'yagli', 'palet']); // kendiliğinden açılmaz
const CIZIM = ['boya', 'duzkafa', 'duzisik', 'govdecizik', 'yuzgolge', 'cizgi', 'yagli'];
export function gorunumCoz(x) {
  if (x === 'yalin') return {};
  const acik = Object.keys(DUZELTMELER).filter(a => !ISTENINCE.has(a)),
    L = !x || x === 'yeni' ? acik : String(x).split(',').flatMap(a => (a === 'cizim' ? [...acik, ...CIZIM] : [a]));
  for (const a of L)
    if (!DUZELTMELER[a]) throw new Error(`gorunum tanınmıyor: ${a} (cizim, yalin, yeni ya da ${Object.keys(DUZELTMELER).join(', ')})`);
  return Object.fromEntries(L.map(a => [a, true]));
}
