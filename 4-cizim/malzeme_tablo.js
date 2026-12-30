// malzeme_tablo.js: hangi malzeme nasıl gölgelenir.  Karakter tanımaz: malzemenin adına bakar (ilk uyan satır).  VRoid Studio'nun adları eksiksiz, başka modellerin adları tahminle yerini bulur; hiçbirine uymayan kumaş sayılır.
//   Ne sayıldığını görmek:  node motor.mjs karakter <AD>       Beğenmediğini değiştirmek:  models/<AD>.json içinde  "malzeme": [["Kemer", { "tur": "metal" }]]   ya da yalnız bir filmde, sahne.js:  oyuncular: { kim: { ek: [[/Kemer/, { ton: [1, 0.9, 0.8] }]] } }
// Alanlar (govde.glsl.js okur):
//   tur      'yuz' | 'ten' | 'sac' | 'kumas' | 'sert' (toka, omuzluk, kanat) | 'metal' | 'goz' (boyalı yüz parçaları) | 'isik' (kendi rengiyle parlar) | 'pbr' (three'nin kendi malzemesi)
//   isik     ana ışığın payı          dolgu  yumuşak ön dolgu (deri)     allik  yanak          sacRengi 1: kızıl turuncu  2: pembe, leylak, camgöbeği
//   ton      albedo çarpanı           kenar  arkadan gelen kenar ışığının payı                siyah  koyu kumaşı nötr siyaha çeker
//   golgeTonu gölge tarafının rengi (x albedo); modelin kendi gölge rengi varsa yarı yarıya karışır       kaldir  siyaha yakın kumaşa eklenen taban
//   bant     [geçiş yarı genişliği, geçişin yeri, ikinci basamağın uzaklığı, gölge haritasının payı]
//   golgeBandi [güç, yumuşaklık]      parlama [keskin, yumuşak]      hav  sıyıran açıda kumaş parlaklığı
//   kaba / vernik  pürüz ve koyu yerde vernik (koyu yer: albedosu maske aralığının altında kalan)      yansima  stüdyo ışıklarının yansıması      puruz [güç, sıklık]  ince deri dokusu
//   serit    kol, bacak gibi uzun silindirde parlamanın payı (0: o düzeltme bu malzemede kapalı)
//   notr     1: çizim stilinde gölgesi nötr kalan beyaz parça (logo, toka); yazılmazsa kumaşın sıcak gölgesi
//   duz      sert parçanın yüzey yumuşatması (0-1)      pah  yuvarlatılmış kenarın parlaması      cam  vizör camı
//   normal   modelin normal haritası kullanılsın mı     normalGuc  gücü      sacGucu  saç parlamasının gücü      beyaz  açık kumaşın kısılması (beyaz gömlek patlamasın)      uc [a, b]  göz farının ucu sönsün
//   aydinlik  albedonun en parlak değeri (saç)     tavan  [renk, alt, üst]: yün gibi parlamaması gereken kumaşta en parlak değer     ortu  saydam malzemenin örtme payı      yas  gözün ıslaklığı
//   boya     { doku, karo, egim, izdusum, metal, puruz: [çarpan, ek], isilti, firca }: gorunum 'boya' açıkken (doku/kumas_<doku>.png eğim ve yükseklik, doku/pbr_<doku>.png pürüz, oyuk, renk oynaması)
//   dokuma   { doku, karo, puruz, oyuk, izdusum }: kumaşın dokuma dokusu (doku/kumas_<ad>.png); karo: bir karonun kumaştaki boyu (m); izdusum: uv'si dokuya uymayan parçada true
const V = (...parca) => Object.assign({}, ...parca);

const YUZ = {
  tur: 'yuz',
  isik: 0.55,
  dolgu: 0.3,
  allik: 0.8,
  golgeTonu: [0.94, 0.73, 0.71],
  bant: [0.15, -0.1, 0.3, 0.3],
  golgeBandi: [0.52, 1],
  parlama: [0, 0.002],
  hav: 0.035,
  kaba: 0.58,
};
const TEN = {
  tur: 'ten',
  isik: 0.55,
  dolgu: 0.14,
  golgeTonu: [0.94, 0.73, 0.71],
  bant: [0.15, -0.1, 0.3, 0.7],
  golgeBandi: [0.52, 1],
  parlama: [0.015, 0.008],
  hav: 0.035,
  kaba: 0.58,
};
const SAC = {
  tur: 'sac',
  isik: 0.62,
  golgeTonu: [0.42, 0.33, 0.36],
  bant: [0.05, 0, 0.3, 0.9],
  golgeBandi: [0.38, 0.5],
  hav: 0.045,
  aydinlik: 0.42,
};
const KUMAS = {
  tur: 'kumas',
  golgeTonu: [0.5, 0.48, 0.6],
  bant: [0.05, 0, 0.32, 1],
  golgeBandi: [0.55, 0],
  parlama: [0, 0.005],
  hav: 0.13,
  kaba: 0.78,
  yansima: 0.012,
  siyah: 0.4,
  beyaz: [0.8, 0.8, 0.84],
};
const DERI = {
  tur: 'kumas',
  golgeTonu: [0.42, 0.4, 0.5],
  bant: [0.035, 0, 0.32, 1],
  golgeBandi: [0.7, 0],
  parlama: [0.09, 0.012],
  hav: 0.12,
  kaba: 0.55,
  vernik: 0.3,
  yansima: 0.05,
  puruz: [0.25, 700],
  beyaz: [0.84, 0.84, 0.87],
};
const SERT = {
  tur: 'sert',
  golgeTonu: [0.46, 0.45, 0.54],
  bant: [0.035, 0, 0.32, 1],
  golgeBandi: [0.8, 0],
  parlama: [0.19, 0.016],
  hav: 0.16,
  kaba: 0.38,
  vernik: 0.24,
  yansima: 0.11,
  duz: 0.7,
};
const METAL = {
  tur: 'metal',
  golgeTonu: [0.45, 0.45, 0.52],
  bant: [0.035, 0, 0.32, 1],
  golgeBandi: [0.3, 0],
  parlama: [0.42, 0.045],
  hav: 0.08,
  kaba: 0.28,
  yansima: 0.56,
  duz: 0.6,
};
const GOZ = { tur: 'goz', kenar: 1 },
  dokuma = (doku, karo, puruz, oyuk) => ({ dokuma: { doku, karo, puruz, oyuk, izdusum: false } });

const kelime = s => new RegExp(`(?:^|[^a-z])(?:${s})(?:$|[^a-z])`, 'i'); // "ring" yüzük, "string" değil
// [sınıf, desen, sayılar]
export const SINIFLAR = [
  ['ağız', /FaceMouth|mouth|teeth|tooth|tongue|agiz/i, { ...GOZ, kenar: 0, ton: [1.0, 0.8, 0.76], renkCarpani: [0.5, 0.5, 0.5] }],
  ['göz akı', /EyeWhite|sclera/i, { ...GOZ, kenar: 0, ton: [1.0, 0.95, 0.93] }],
  ['göz parlaması', /EyeHighlight|eye.?light|catchlight/i, { ...GOZ, kenar: 0.1, yas: 1.9 }],
  ['kaş ve kirpik', /FaceBrow|FaceEyelash|FaceEyeline|brow|lash|eye.?line/i, GOZ],
  ['iris', /EyeIris|iris|pupil|\beye|_eye/i, { ...GOZ, kenar: 0.1, yas: 0.35 }],
  ['yüz', /Face.*SKIN|face|yuz/i, YUZ],
  ['ten', /SKIN|skin|(?:^|[_ .])body(?:$|[_ .\d])|(?:^|[_ .])ten(?:$|[_ .])/i, TEN],
  ['saç', /HAIR|hair|(?:^|[_ .])sac|fur|kemo/i, SAC],
  ['ışıyan', kelime('emissi\\w*|glow|neon|led|light|isik'), { tur: 'isik' }],
  [
    'metal',
    kelime('metal|gold|silver|chrome|steel|brass|bronze|copper|iron|zip(?:per)?|buckle|chain|ring|earring|metalik|altin|gumus|toka'),
    METAL,
  ],
  ['sert', kelime('glass|glasses|lens|gem|crystal|plastic|armor|armour|helmet|button|gozluk|cam|dugme'), SERT],
  ['deri', /shoe|boot|leather|belt|glove|heel|sole|(?:^|[_ .])bag|ayakkabi|kemer|canta/i, V(DERI, dokuma('leather', 0.12, 0.3, 0.08))],
  ['kumaş', /bottom|pants|trouser|skirt|short|jean|jacket|coat|blazer|etek|pantolon|ceket/i, V(KUMAS, dokuma('twill', 0.1, 0.45, 0.16))],
  ['kumaş', /./, V(KUMAS, dokuma('weave', 0.07, 0.28, 0.08))],
];
const VARSAYILAN = {
  isik: 1,
  dis: true, // dış çizgi; yüzeyi ters örülmüş ince parçada kapatılır, yoksa çizgi parçayı örter
  dolgu: 0,
  allik: 0,
  sacRengi: 0,
  ton: [1, 1, 1],
  kenar: 1,
  siyah: 0,
  golgeTonu: [1, 1, 1],
  kaldir: [0, 0, 0],
  bant: [0.05, 0, 0.3, 1],
  golgeBandi: [0, 0],
  parlama: [0, 0],
  hav: 0,
  kaba: 0.5,
  vernik: 0,
  maske: [0.03, 0.14],
  yansima: 0,
  puruz: null,
  duz: 0,
  pah: 0,
  cam: 0,
  aydinlik: 0,
  tavan: null,
  ortu: 1,
  yas: 0,
  sacGucu: 1,
  serit: 1,
  normal: true,
  normalGuc: 1,
  dokuma: null,
  boya: null,
  beyaz: null,
  uc: null,
  notr: 0,
};
const ALANLAR = new Set([...Object.keys(VARSAYILAN), 'tur', 'renk', 'renkCarpani', 'keskin']),
  TEMEL = { yuz: YUZ, ten: TEN, sac: SAC, kumas: KUMAS, sert: SERT, metal: METAL, goz: GOZ, isik: { tur: 'isik' }, pbr: { tur: 'pbr' } };
export const sinif = ad => SINIFLAR.find(([, re]) => re.test(ad.replace(' (Instance)', '')));

// ek: karakterin ve filmin dokunuşları, [[desen, { ton: [...] }], ...]; en son yazılır.  tur değişirse o türün bütün sayıları gelir      gorunum: açık düzeltmeler (gorunum.js)      mt, renk: modelin kendi MToon ayarı ve düz rengi
export function malzemeSayilari(model, ad, ek = [], gorunum = {}, mt = null, renk = null) {
  const temiz = ad.replace(' (Instance)', ''),
    m = { ...VARSAYILAN, ...sinif(temiz)[2] },
    G = mt?.shadeColorFactor;
  for (const [re, d] of ek)
    if (re.test(temiz)) {
      if (d.tur && d.tur !== m.tur) {
        if (!TEMEL[d.tur])
          throw new Error(`tanınmayan malzeme türü: ${model} / ${temiz} / ${d.tur}   (bilinenler: ${Object.keys(TEMEL).join(', ')})`);
        Object.assign(m, VARSAYILAN, TEMEL[d.tur]);
      }
      Object.assign(m, d);
    }
  // modelin gölge rengi: tasarımcının seçtiği hava korunur, bizim ışığımıza yarı yarıya karışır.  Beyaz ya da boş gölge rengi bir şey söylemez
  if (G && m.golgeTonu && !ek.some(([re, d]) => d.golgeTonu && re.test(temiz))) {
    const g = G.map((v, i) => Math.min(1, v / Math.max(0.05, renk?.[i] ?? 1)));
    if (Math.min(...g) < 0.98) m.golgeTonu = m.golgeTonu.map((v, i) => (v + g[i]) / 2);
  }
  if (!gorunum.kumas) m.dokuma = null;
  if (!gorunum.boya) m.boya = null;
  if (m.boya) m.dokuma = { doku: m.boya.doku, karo: m.boya.karo, puruz: m.boya.egim, oyuk: 0, izdusum: !!m.boya.izdusum };
  if (m.keskin !== undefined) m.parlama = [m.keskin, m.parlama[1]];
  for (const k of Object.keys(m))
    if (!ALANLAR.has(k)) throw new Error(`tanınmayan malzeme alanı: ${model} / ${temiz} / ${k}   (bilinenler: ${[...ALANLAR].join(', ')})`);
  return m;
}
