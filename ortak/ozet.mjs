// Girdilerin sha1 özeti: film dosyaları ve import zinciri, model dosyaları (boyut + tarih),
// aşama kaynak klasörleri, kayıt/çizim/ses girdileri. Her plan ve aşama için ayrı özet
// üretir; .ozet.json dosyaları kayit/ ve cikti/ içinde tutulur. Bağımlılık yoktur.

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { ciktiKlasoru, planVideosu } from './yer.mjs';

export const OZET_SURUM = 1;
const MOTOR_KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MODELLER = path.resolve(process.env.MOTOR_MODELLER || path.join(MOTOR_KOK, 'models')); // oyuncuların ortak modelleri: model: 'ORNEK' -> ORNEK.vrm

const KAYNAK_UZANTILARI = new Set([
  '.js',
  '.mjs',
  '.cjs',
  '.json',
  '.html',
  '.css',
  '.glsl',
  '.vert',
  '.frag',
  '.wgsl',
  '.jsx',
  '.ts',
  '.tsx',
  '.wasm',
  '.sh',
  // Tarayıcı aşamasının doku/yazı tipi gibi varlıkları da "4-cizim/ kaynakları" sayılır.
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
  '.svg',
  '.gif',
  '.ico',
  '.ktx2',
  '.hdr',
  '.exr',
  '.woff',
  '.woff2',
  '.ttf',
  '.otf',
]);
const MODEL_UZANTILARI = new Set([
  '.vrm',
  '.glb',
  '.gltf',
  '.fbx',
  '.obj',
  '.bvh',
  '.pmx',
  '.vmd',
  '.npz',
  '.onnx',
  '.safetensors',
  '.stl',
  '.dae',
  '.usdz',
  '.usdc',
  '.ply',
]);
const VERI_UZANTILARI = new Set([...MODEL_UZANTILARI, '.bin', '.json', '.dat', '.npy', '.bvh']);
const SES_UZANTILARI = new Set(['.wav', '.mp3', '.flac', '.ogg', '.m4a', '.aac', '.opus', '.aiff', '.aif', '.wma', '.wem']);
const KAYNAK_ATLA = new Set([
  'ozel',
  'olcum',
  'kayit',
  'cikti',
  'node_modules',
  '.git',
  '.tarayici',
  '_gecici',
  'arastirma',
  'profil',
  '.cache',
]);
const FILM_ATLA = new Set(['kayit', 'cikti', 'node_modules', '.git', '.tarayici', '_gecici', 'arastirma', 'profil', '.cache']);

export function sha1(veri) {
  return crypto.createHash('sha1').update(veri).digest('hex');
}

export function dosyaVarMi(yol) {
  try {
    return fs.statSync(yol).isFile();
  } catch {
    return false;
  }
}

export function dosyaDoluMu(yol) {
  try {
    const s = fs.statSync(yol);
    return s.isFile() && s.size > 0;
  } catch {
    return false;
  }
}

// Aynı dosya her planın özetine girer: boyutu ve tarihi değişmedikçe bir kez okunur.
const OKUNAN = new Map();
export function icerikOzeti(yol) {
  const s = fs.statSync(yol);
  const damga = `${s.size}:${s.mtimeMs}`;
  const eski = OKUNAN.get(yol);
  if (eski?.damga === damga) return eski.ozet;
  const ozet = 'i:' + sha1(fs.readFileSync(yol));
  OKUNAN.set(yol, { damga, ozet });
  return ozet;
}

export function boyutTarihOzeti(yol) {
  const s = fs.statSync(yol);
  return `b:${s.size}:${Math.trunc(s.mtimeMs)}`;
}

function posix(yol) {
  return yol.split(path.sep).join('/');
}

function icerideMi(kok, yol) {
  const rel = path.relative(kok, yol);
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

function uzanti(yol) {
  return path.extname(yol).toLowerCase();
}

// Klasördeki dosyaları sıralı biçimde gezer; atlanan klasörlere girmez, symlink klasörleri atlar.
// '_' ya da '.' ile başlayan klasör ve dosyalar (denemeler, günlükler) ile sınamalar çıktıyı etkilemez, özete girmez.
function dosyaGez(klasor, { atla = KAYNAK_ATLA, uzantilar = null, gunlukAtla = true } = {}) {
  const sonuc = [];
  if (!fs.existsSync(klasor)) return sonuc;
  const yigin = [path.resolve(klasor)];
  while (yigin.length) {
    const dizin = yigin.pop();
    let girisler;
    try {
      girisler = fs.readdirSync(dizin, { withFileTypes: true });
    } catch {
      continue;
    }
    girisler.sort((a, b) => a.name.localeCompare(b.name));
    for (const g of girisler) {
      const tam = path.join(dizin, g.name);
      if (g.isDirectory()) {
        if (!atla.has(g.name) && !/^[_.]/.test(g.name)) yigin.push(tam);
        continue;
      }
      if (!g.isFile()) continue;
      if (gunlukAtla && /^(_|\.|sina[_.])/.test(g.name)) continue;
      if (uzantilar && !uzantilar.has(uzanti(g.name))) continue;
      sonuc.push(tam);
    }
  }
  return sonuc.sort((a, b) => a.localeCompare(b));
}

export function kaynakDosyalari(klasor, { uzantilar = KAYNAK_UZANTILARI, atla = KAYNAK_ATLA } = {}) {
  return dosyaGez(klasor, { atla, uzantilar });
}

export function tumFilmDosyalari(filmDir, { uzantilar = null } = {}) {
  return dosyaGez(filmDir, { atla: FILM_ATLA, uzantilar });
}

function metinSabitleri(metin) {
  const sabitler = [];
  const re = /(?:'((?:\\.|[^'\\\r\n])*)'|"((?:\\.|[^"\\\r\n])*)"|`((?:\\.|[^`\\$])*)`)/g;
  let m;
  while ((m = re.exec(metin))) {
    const ham = m[1] ?? m[2] ?? m[3];
    if (ham != null) sabitler.push(ham.replace(/\\(['"`\\])/g, '$1'));
  }
  return sabitler;
}

function modulIstekleri(metin) {
  const istekler = [];
  const desenler = [
    /(?:^|[^\w$.])(?:from|import)\s*\(?\s*['"]([^'"]+)['"]/g,
    /require\s*\(\s*['"]([^'"]+)['"]\s*\)/g,
    /new\s+URL\s*\(\s*['"]([^'"]+)['"]\s*,\s*import\.meta\.url\s*\)/g,
  ];
  for (const re of desenler) {
    let m;
    while ((m = re.exec(metin))) istekler.push(m[1]);
  }
  return istekler;
}

// Çizim sayfasının adresi -> dosya (4-cizim/cek.mjs, koklerKur): /motor/4-cizim/ozel/bugu.js, /film/doku/afis.png; geri kalanı motorun klasörü ya da kardeş film
function sayfaAdresi(adres, filmDir) {
  const [, kok, ...yol] = adres.split('/');
  const taban =
    kok === 'motor'
      ? MOTOR_KOK
      : kok === 'film'
        ? filmDir
        : path.join(['models', 'node_modules', 'fonts'].includes(kok) ? MOTOR_KOK : path.dirname(filmDir), kok);
  return path.join(taban, ...yol);
}

function modulYoluCoz(kaynakDosya, istek, filmDir) {
  if (!istek || /^(?:node:|https?:|data:|file:)/i.test(istek)) return null;
  if (!istek.startsWith('.') && !path.isAbsolute(istek)) return null;
  const taban = istek.startsWith('/') ? sayfaAdresi(istek, filmDir) : path.resolve(path.dirname(kaynakDosya), istek);
  const adaylar = [taban, `${taban}.js`, `${taban}.mjs`, `${taban}.cjs`, path.join(taban, 'index.js'), path.join(taban, 'index.mjs')];
  for (const aday of adaylar) {
    if (dosyaVarMi(aday)) return path.resolve(aday);
  }
  return null;
}

// Giriş dosyaları (film.js, oyun.js, sahne.js, ses.mjs) ve import zinciri: filmin kendi dosyaları, başka filmden, motordan ve başka yerden aldıkları.
export function filmModulDosyalari(filmDir, girisler) {
  const gorulen = new Set();
  const kuyruk = [];
  for (const g of girisler) {
    const tam = path.resolve(filmDir, g);
    if (dosyaVarMi(tam)) kuyruk.push(tam);
  }
  while (kuyruk.length) {
    const dosya = kuyruk.shift();
    if (gorulen.has(dosya)) continue;
    gorulen.add(dosya);
    let metin;
    try {
      metin = fs.readFileSync(dosya, 'utf8');
    } catch {
      continue;
    }
    for (const istek of modulIstekleri(metin)) {
      const hedef = modulYoluCoz(dosya, istek, filmDir);
      if (hedef && !gorulen.has(hedef)) kuyruk.push(hedef);
    }
  }
  return [...gorulen].sort((a, b) => a.localeCompare(b));
}

function referansAdaylari(sabit, kaynakDosya, filmDir) {
  let s = sabit.trim().replaceAll('\\', '/');
  if (!s || s.length > 300 || /^(?:[a-z]+:|\/\/|#)/i.test(s)) return [];
  if (s.includes('*') || s.includes('${') || s.startsWith('--')) return [];
  if (!/[./]/.test(s)) return [];
  const adaylar = [];
  if (/^[A-Za-z]:\//.test(s) || path.isAbsolute(s)) {
    adaylar.push(path.resolve(s));
  } else {
    adaylar.push(path.resolve(path.dirname(kaynakDosya), s));
    adaylar.push(path.resolve(filmDir, s));
  }
  return [...new Set(adaylar)].filter(p => dosyaVarMi(p));
}

function modelAnahtari(filmDir, dosya) {
  const tam = path.resolve(dosya);
  for (const kok of [filmDir, MODELLER]) if (icerideMi(kok, tam)) return 'model/' + posix(path.relative(kok, tam));
  return 'model/dis/' + posix(tam);
}

let modelAdlari = null;
function ortakModeller() {
  try {
    modelAdlari ??= fs
      .readdirSync(MODELLER)
      .filter(f => f.endsWith('.vrm'))
      .map(f => f.slice(0, -4));
  } catch {
    modelAdlari = [];
  }
  return modelAdlari;
}

function modelDosyalari(filmDir, kodDosyalari) {
  const kume = new Map();
  const ekle = dosya => {
    const tam = path.resolve(dosya);
    if (!dosyaVarMi(tam)) return;
    if (icerideMi(filmDir, tam)) {
      const rel = posix(path.relative(filmDir, tam));
      if (rel.startsWith('kayit/') || rel.startsWith('cikti/')) return;
    }
    kume.set(tam, modelAnahtari(filmDir, tam));
  };
  // Film klasöründeki model dosyaları (değişkenle yüklenen yollar dahil).
  for (const dosya of tumFilmDosyalari(filmDir)) {
    const ext = uzanti(dosya);
    const parcalar = posix(path.relative(filmDir, dosya)).toLowerCase().split('/');
    const modelKlasoru = parcalar.some(p => p === 'model' || p === 'models' || p === 'modeller');
    if (MODEL_UZANTILARI.has(ext) || (modelKlasoru && !['.md', '.txt', '.js', '.mjs', '.cjs'].includes(ext))) ekle(dosya);
  }
  // oyun.js ve import ettiği film dosyalarındaki model/veri yolu sabitleri.
  for (const kod of kodDosyalari) {
    let metin;
    try {
      metin = fs.readFileSync(kod, 'utf8');
    } catch {
      continue;
    }
    // Film kodunda adı geçen ortak model (model: 'ORNEK').  Motorun kendi kodundaki adlar sayılmaz.
    if (!icerideMi(MOTOR_KOK, kod) || icerideMi(path.dirname(filmDir), kod)) {
      for (const ad of ortakModeller())
        if (new RegExp(`['"\`]${ad}['"\`]`, 'i').test(metin)) for (const uz of ['vrm', 'json']) ekle(path.join(MODELLER, `${ad}.${uz}`));
    }
    for (const sabit of metinSabitleri(metin)) {
      for (const aday of referansAdaylari(sabit, kod, filmDir)) {
        const ext = uzanti(aday);
        if (!VERI_UZANTILARI.has(ext)) continue;
        // Kaynak dosyaları import zinciriyle zaten hesaba katılıyor.
        if (KAYNAK_UZANTILARI.has(ext) && ext !== '.json') continue;
        ekle(aday);
      }
    }
  }
  return [...kume.entries()].map(([yol, anahtar]) => ({ yol, anahtar })).sort((a, b) => a.anahtar.localeCompare(b.anahtar));
}

function dosyaGirdisi(girdiler, anahtar, yol, tur = 'icerik') {
  if (!dosyaVarMi(yol)) {
    girdiler[anahtar] = 'yok';
    return;
  }
  girdiler[anahtar] = tur === 'boyutTarih' ? boyutTarihOzeti(yol) : icerikOzeti(yol);
}

// Kaydın başlığı, içindeki 'ozet' satırı sayılmadan: o satır filmin bütün kaynağını özetler, tek planın kamerası oynayınca
// on iki kayıtta birden değişir.  Hareketi aynı kalan plan yeniden denetlenmez, yeniden çekilmez.
function kayitBasligiGirdisi(girdiler, filmDir, planAd) {
  const yol = path.join(filmDir, 'kayit', `${planAd}.json`),
    anahtar = `kayit/${planAd}.json`;
  if (!dosyaVarMi(yol)) {
    girdiler[anahtar] = 'yok';
    return;
  }
  try {
    const { ozet, ...baslik } = JSON.parse(fs.readFileSync(yol, 'utf8'));
    girdiler[anahtar] = 'k:' + sha1(JSON.stringify(baslik));
  } catch {
    girdiler[anahtar] = icerikOzeti(yol);
  }
}

// Kareyi çizen değil taşıyan dosyalar: sürücü, tarayıcı, soket ve sınamalar.  Bunlar değişince hiçbir piksel değişmez, çekilmiş film eskimez.
const TASIYICI = /^4-cizim\/(?:cek\.mjs|surucu\/(?:akis|soket|sunucu|tarayici)\.mjs)$/;

function kaynakKlasorleriniEkle(girdiler, klasorler) {
  for (const klasor of klasorler || []) {
    const ad = path.basename(path.resolve(klasor));
    if (!fs.existsSync(klasor)) {
      girdiler[`kaynak/${ad}`] = 'yok';
      continue;
    }
    const dosyalar = kaynakDosyalari(klasor);
    if (!dosyalar.length) {
      girdiler[`kaynak/${ad}/`] = 'bos';
      continue;
    }
    for (const dosya of dosyalar) {
      const anahtar = `${ad}/${posix(path.relative(klasor, dosya))}`;
      if (!TASIYICI.test(anahtar)) girdiler[anahtar] = icerikOzeti(dosya);
    }
  }
}

// JS metninde i konumunda yorum ya da dizge başlıyorsa sonrasını atlar; değilse -1 döner.
function jsAtla(metin, i) {
  const c = metin[i];
  if (c === '/' && metin[i + 1] === '/') {
    i += 2;
    while (i < metin.length && metin[i] !== '\n') i++;
    return i;
  }
  if (c === '/' && metin[i + 1] === '*') {
    i += 2;
    while (i < metin.length && !(metin[i] === '*' && metin[i + 1] === '/')) i++;
    return Math.min(metin.length, i + 2);
  }
  if (c === "'" || c === '"' || c === '`') {
    const q = c;
    i++;
    while (i < metin.length) {
      if (metin[i] === '\\') {
        i += 2;
        continue;
      }
      if (metin[i] === q) {
        i++;
        break;
      }
      i++;
    }
    return i;
  }
  return -1;
}

// Plan objesinin yalnız üst düzeyindeki ad alanını okur; iç içe nesnelerdeki ad'lara karışmaz.
function planAdiBul(parca) {
  let derinlik = 0;
  for (let i = 0; i < parca.length;) {
    const at = jsAtla(parca, i);
    if (at !== -1) {
      i = at;
      continue;
    }
    const c = parca[i];
    if (c === '{' || c === '[' || c === '(') {
      derinlik++;
      i++;
      continue;
    }
    if (c === '}' || c === ']' || c === ')') {
      derinlik--;
      i++;
      continue;
    }
    if (derinlik === 1 && /[A-Za-z_$]/.test(c)) {
      let j = i + 1;
      while (j < parca.length && /[\w$]/.test(parca[j])) j++;
      if (parca.slice(i, j) === 'ad') {
        let k = j;
        while (k < parca.length && /\s/.test(parca[k])) k++;
        if (parca[k] === ':') {
          k++;
          while (k < parca.length && /\s/.test(parca[k])) k++;
          const q = parca[k];
          if (q === "'" || q === '"' || q === '`') {
            let l = k + 1,
              deger = '';
            while (l < parca.length) {
              if (parca[l] === '\\') {
                deger += parca[l + 1] ?? '';
                l += 2;
                continue;
              }
              if (parca[l] === q) break;
              deger += parca[l];
              l++;
            }
            if (l < parca.length && !deger.includes('${')) return deger;
          }
        }
      }
      i = j;
      continue;
    }
    i++;
  }
  return null;
}

// film.js içindeki planlar dizisini ve her plan objesinin kaynak parçasını bulur.
// Başarılıysa başka bir planın değişmesi bu planın özetini değiştirmez.
export function filmPlanParcalari(metin) {
  if (typeof metin !== 'string' || !metin) return null;
  const ilerle = i => jsAtla(metin, i);
  let diziBas = -1;
  for (let i = 0; i < metin.length;) {
    const at = ilerle(i);
    if (at !== -1) {
      i = at;
      continue;
    }
    if (/[A-Za-z_$]/.test(metin[i])) {
      let j = i + 1;
      while (j < metin.length && /[\w$]/.test(metin[j])) j++;
      if (metin.slice(i, j) === 'planlar') {
        let k = j;
        while (k < metin.length && /\s/.test(metin[k])) k++;
        if (metin[k] === ':' || metin[k] === '=') {
          k++;
          while (k < metin.length && /\s/.test(metin[k])) k++;
          if (metin[k] === '[') {
            diziBas = k;
            break;
          }
        }
      }
      i = j;
      continue;
    }
    i++;
  }
  if (diziBas < 0) return null;

  // Eşleşen ']' bul.
  let derinlik = 0;
  let diziSon = -1;
  for (let i = diziBas; i < metin.length;) {
    const at = ilerle(i);
    if (at !== -1) {
      i = at;
      continue;
    }
    const c = metin[i];
    if (c === '[' || c === '{' || c === '(') derinlik++;
    else if (c === ']' || c === '}' || c === ')') {
      derinlik--;
      if (derinlik === 0) {
        diziSon = i;
        break;
      }
    }
    i++;
  }
  if (diziSon < 0) return null;

  // Dizinin üst düzey elemanlarını virgüle göre ayır.
  const parcalar = [];
  let bas = diziBas + 1;
  derinlik = 0;
  for (let i = diziBas + 1; i <= diziSon;) {
    const at = ilerle(i);
    if (at !== -1) {
      i = at;
      continue;
    }
    const c = metin[i];
    if (c === '[' || c === '{' || c === '(') derinlik++;
    else if (c === ']' || c === '}' || c === ')') derinlik--;
    else if (c === ',' && derinlik === 0) {
      parcalar.push(metin.slice(bas, i));
      bas = i + 1;
    }
    i++;
  }
  if (bas < diziSon) parcalar.push(metin.slice(bas, diziSon));

  const planlar = new Map();
  for (const parca of parcalar) {
    const tam = parca.trim();
    if (!tam.startsWith('{')) continue;
    const ad = planAdiBul(tam);
    if (ad) planlar.set(ad, tam);
  }
  if (!planlar.size) return null;
  const genel = metin.slice(0, diziBas + 1) + metin.slice(diziSon);
  return { genel, planlar, diziBas, diziSon };
}

// deger: film.js'in çalışınca verdiği sayılar { genel, plan } (isler.mjs, filmYukle).  t0 bir hesaptan ya da planlar başka filmden geliyorsa metin değişmeden değer değişir.
function filmPlanGirdileriniEkle(girdiler, filmDir, planAd, filmMetni = null, deger = null) {
  const filmJs = path.join(filmDir, 'film.js');
  let metin = filmMetni;
  if (metin == null) {
    try {
      metin = fs.readFileSync(filmJs, 'utf8');
    } catch {
      metin = null;
    }
  }
  if (metin == null) {
    girdiler['film/film.js'] = 'yok';
    return;
  }
  const parcalar = filmPlanParcalari(metin);
  if (parcalar && parcalar.planlar.has(planAd)) {
    girdiler['film/film.js#genel'] = 'i:' + sha1(parcalar.genel + (deger?.genel ?? ''));
    girdiler[`film/film.js#plan:${planAd}`] = 'i:' + sha1(parcalar.planlar.get(planAd) + (deger?.plan ?? ''));
  } else {
    // Ayrıştırılamayan film.js: güvenli taraf, bütün dosyayı plana dahil et.
    girdiler['film/film.js'] = 'i:' + sha1(metin + (deger?.genel ?? '') + (deger?.plan ?? ''));
  }
}

function modulGirdileriniEkle(girdiler, filmDir, dosyalar) {
  for (const dosya of dosyalar) {
    const rel = posix(path.relative(filmDir, dosya));
    girdiler[`film/${rel}`] = icerikOzeti(dosya);
  }
}

export function ozetHesapla(girdiler) {
  const sirali = {};
  for (const anahtar of Object.keys(girdiler).sort((a, b) => a.localeCompare(b))) sirali[anahtar] = girdiler[anahtar];
  const govde =
    `surum:${OZET_SURUM}\n` +
    Object.entries(sirali)
      .map(([k, v]) => `${k}=${v}\n`)
      .join('');
  return { ozet: sha1(govde), girdiler: sirali };
}

// 1+2 oyun/fizik girdileri: film.js (plan dilimi), oyun.js + film import zinciri,
// model dosyaları (boyut + tarih), 1-oyun/ ve 2-fizik/ kaynakları.
export function oyunOzeti({ filmDir, planAd, deger = null, kaynakKlasorleri = [] }) {
  const girdiler = {};
  const filmMetni = (() => {
    try {
      return fs.readFileSync(path.join(filmDir, 'film.js'), 'utf8');
    } catch {
      return null;
    }
  })();
  filmPlanGirdileriniEkle(girdiler, filmDir, planAd, filmMetni, deger);
  const oyunJs = path.join(filmDir, 'oyun.js');
  const kodlar = filmModulDosyalari(filmDir, ['oyun.js']);
  if (!dosyaVarMi(oyunJs)) girdiler['film/oyun.js'] = 'yok';
  modulGirdileriniEkle(girdiler, filmDir, kodlar);
  for (const m of modelDosyalari(filmDir, kodlar)) {
    girdiler[m.anahtar] = boyutTarihOzeti(m.yol);
  }
  kaynakKlasorleriniEkle(girdiler, kaynakKlasorleri);
  return ozetHesapla(girdiler);
}

// 3 denetim girdileri: planın kaydı, film.js plan dilimi, 3-denetim/ kaynakları ve ölçülerin 1-oyun'dan aldığı eklem sınırları.
export function denetimOzeti({ filmDir, planAd, deger = null, kaynakKlasorleri = [] }) {
  const girdiler = {};
  const filmMetni = (() => {
    try {
      return fs.readFileSync(path.join(filmDir, 'film.js'), 'utf8');
    } catch {
      return null;
    }
  })();
  filmPlanGirdileriniEkle(girdiler, filmDir, planAd, filmMetni, deger);
  kayitBasligiGirdisi(girdiler, filmDir, planAd);
  dosyaGirdisi(girdiler, `kayit/${planAd}.bin`, path.join(filmDir, 'kayit', `${planAd}.bin`));
  kaynakKlasorleriniEkle(girdiler, kaynakKlasorleri);
  for (const k of kaynakKlasorleri)
    for (const d of filmModulDosyalari(k, ['olculer.mjs']))
      if (!icerideMi(k, d)) girdiler[posix(path.relative(path.dirname(k), d))] = icerikOzeti(d);
  return ozetHesapla(girdiler);
}

// Yazı dosyası bütün filmindir ama plan yalnız kendi aralığında görünen yazıya bağlıdır: bir söz kayınca öbür planlar yeniden çekilmez.
// Filmin kendi çizdiği katman (YAZI.ciz) ne yazacağını önceden söylemez; o varsa ya da dosya yalnız tarayıcıda açılıyorsa dosyanın tamamı sayılır.
export async function yaziOzetleri({ filmDir, FILM }) {
  if (!FILM.yazi) return {};
  const yol = path.join(filmDir, FILM.yazi);
  if (!dosyaVarMi(yol)) throw new Error(`film.js yazi: '${FILM.yazi}' diye bir dosya yok`);
  let Y = null,
    obekler = null;
  try {
    ({ YAZI: Y } = await import(pathToFileURL(yol).href));
  } catch {
    /* tarayıcıya özel dosya */
  }
  if (Y && !Y.ciz) obekler = (await import('../4-cizim/yazi.js')).obekle(Y.satirlar, Y);
  const { satirlar, ust, kart, ...ayar } = Y ?? {};
  const butun = 'y:' + sha1(filmModulDosyalari(filmDir, [FILM.yazi]).map(icerikOzeti).join());
  return Object.fromEntries(
    FILM.planlar.map(p => {
      const gorunen = x => x.t1 > p.t0 && x.t0 < p.t0 + p.sure;
      if (!obekler) return [p.ad, butun];
      const ustler = Array.isArray(ust) ? ust.filter(gorunen) : (ust ?? null);
      return [p.ad, 'y:' + sha1(JSON.stringify([ayar, ustler, ...(kart ? [kart.flatMap((k, i) => (gorunen(k) ? kart.slice(i - (k.yigin || 0), i + 1) : []))] : []), obekler.filter(gorunen).map(o => [o.kim, o.t0, o.t1, o.surer, o.kelime])]))];
    }),
  );
}

// Sahnenin çağırdığı resim, veri ve eşya.  Ad kodda parça parça kurulabildiği için (`/film/doku/${ad}`) klasörünün adı geçen dosya da sayılır; adı hiç geçmeyen sayılmaz.
const VARLIK_DEGIL = new Set(['.js', '.mjs', '.cjs', '.jsx', '.ts', '.tsx', '.sh', '.wasm', '.html', '.css']);
function varlikGirdileriniEkle(girdiler, filmDir, kodlar) {
  const metin = kodlar.map(k => fs.readFileSync(k, 'utf8')).join('\n');
  for (const dosya of tumFilmDosyalari(filmDir)) {
    const ext = uzanti(dosya),
      rel = posix(path.relative(filmDir, dosya)),
      [ad, ...ust] = rel.split('/').reverse();
    if (VARLIK_DEGIL.has(ext) || !(KAYNAK_UZANTILARI.has(ext) || MODEL_UZANTILARI.has(ext) || ext === '.mp4')) continue;
    if (metin.includes(ad) || ust.some(k => metin.includes(k + '/')))
      girdiler[`film/${rel}`] = KAYNAK_UZANTILARI.has(ext) ? icerikOzeti(dosya) : boyutTarihOzeti(dosya);
  }
}

// 4 çizim girdileri: plan kaydı ve oynayan modeller, planın sahne dosyası + bağımlılıkları + çağırdığı resimler, planda görünen yazı,
// film.js plan dilimi, 4-cizim/ kaynakları, boy ve bulanıklık kipi.
export function cekimOzeti({
  filmDir,
  planAd,
  deger = null,
  sahne = 'sahne.js',
  yazi = null,
  kaynakKlasorleri = [],
  boy = 1920,
  taslak = false,
}) {
  const girdiler = {};
  const filmMetni = (() => {
    try {
      return fs.readFileSync(path.join(filmDir, 'film.js'), 'utf8');
    } catch {
      return null;
    }
  })();
  filmPlanGirdileriniEkle(girdiler, filmDir, planAd, filmMetni, deger);
  kayitBasligiGirdisi(girdiler, filmDir, planAd);
  dosyaGirdisi(girdiler, `kayit/${planAd}.bin`, path.join(filmDir, 'kayit', `${planAd}.bin`));
  for (const o of Object.values(ozetOku(path.join(filmDir, 'kayit', `${planAd}.json`)).veri?.oyuncu ?? {}))
    dosyaGirdisi(girdiler, `model/${o.model}.vrm`, path.join(MODELLER, `${o.model}.vrm`), 'boyutTarih');
  if (dosyaVarMi(path.join(filmDir, sahne))) {
    const kodlar = filmModulDosyalari(filmDir, [sahne]);
    modulGirdileriniEkle(girdiler, filmDir, kodlar);
    varlikGirdileriniEkle(girdiler, filmDir, kodlar);
    for (const m of modelDosyalari(filmDir, kodlar)) girdiler[m.anahtar] = boyutTarihOzeti(m.yol);
  } else girdiler[`film/${sahne}`] = 'yok';
  if (yazi) girdiler['film/yazi'] = yazi;
  kaynakKlasorleriniEkle(girdiler, kaynakKlasorleri);
  girdiler['parametre/boy'] = String(boy);
  girdiler['parametre/bulanik'] = taslak ? 'yok' : 'var';
  return ozetHesapla(girdiler);
}

// 5 ses girdileri: film.js, ses.mjs + film importları + kullandığı ses/veri dosyaları,
// 5-ses/ kaynakları, plan videoları (boyut + tarih), film/ad parametreleri.
export function sesOzeti({ filmDir, filmAd, ad = null, planlar = [], kaynakKlasorleri = [] }) {
  const girdiler = {};
  const filmJs = path.join(filmDir, 'film.js');
  dosyaGirdisi(girdiler, 'film/film.js', filmJs);
  const sesYol = path.join(filmDir, 'ses.mjs');
  const kodlar = filmModulDosyalari(filmDir, ['ses.mjs']);
  if (!dosyaVarMi(sesYol)) girdiler['film/ses.mjs'] = 'yok';
  modulGirdileriniEkle(girdiler, filmDir, kodlar);

  const referanslar = new Map();
  const ekleReferans = (yol, anahtar) => {
    if (dosyaVarMi(yol)) referanslar.set(path.resolve(yol), anahtar);
  };
  for (const kod of kodlar) {
    let metin;
    try {
      metin = fs.readFileSync(kod, 'utf8');
    } catch {
      continue;
    }
    for (const sabit of metinSabitleri(metin)) {
      for (const aday of referansAdaylari(sabit, kod, filmDir)) {
        if (icerideMi(filmDir, aday)) {
          const rel = posix(path.relative(filmDir, aday));
          if (rel.startsWith('kayit/') || rel.startsWith('cikti/') || rel === 'ses.mjs') continue;
          if (KAYNAK_UZANTILARI.has(uzanti(aday))) continue;
          ekleReferans(aday, `film/${rel}`);
        } else if (!['.js', '.mjs', '.cjs'].includes(uzanti(aday))) {
          ekleReferans(aday, 'ses/dis/' + posix(path.resolve(aday)));
        }
      }
    }
  }
  // Yolu kod içinde parçalanan ses dosyaları için film klasöründeki bütün sesleri de tara.
  for (const dosya of tumFilmDosyalari(filmDir)) {
    if (!SES_UZANTILARI.has(uzanti(dosya))) continue;
    const rel = posix(path.relative(filmDir, dosya));
    if (rel.startsWith('orijinal/')) continue; // karşılaştırma klibi; filmde çalınıyorsa ses.mjs adını yazar, yukarıda sayılmıştır
    ekleReferans(dosya, `film/${rel}`);
  }
  for (const [yol, anahtar] of referanslar) girdiler[anahtar] = icerikOzeti(yol);

  kaynakKlasorleriniEkle(girdiler, kaynakKlasorleri);
  for (const p of planlar) {
    const dosya = planVideosu(filmDir, p);
    girdiler[`cikti/${p.ad}.mp4`] = dosyaVarMi(dosya) ? boyutTarihOzeti(dosya) : 'yok';
  }
  // Dizide parçaların kendi ses.mjs'i ve ses dosyaları da girdidir.
  for (const film of new Set(planlar.map(p => p.bolum?.film).filter(Boolean))) {
    const p = sesOzeti({ filmDir: path.resolve(filmDir, '..', film), filmAd: film });
    for (const [k, v] of Object.entries(p.girdiler)) girdiler[`${film}/${k}`] = v;
  }
  girdiler['parametre/filmAd'] = filmAd;
  girdiler['parametre/ad'] = ad ?? '';
  return ozetHesapla(girdiler);
}

// --- .ozet.json okuma/yazma ve karşılaştırma -------------------------------------

export function ozetOku(yol) {
  if (!fs.existsSync(yol)) return { veri: null, neden: 'yok' };
  try {
    const veri = JSON.parse(fs.readFileSync(yol, 'utf8'));
    if (!veri || typeof veri !== 'object') return { veri: null, neden: 'bozuk' };
    return { veri, neden: null };
  } catch {
    return { veri: null, neden: 'bozuk' };
  }
}

export function ozetYaz(yol, { asama, plan = null, ozet, girdiler, ek = {} }) {
  fs.mkdirSync(path.dirname(yol), { recursive: true });
  const veri = {
    surum: OZET_SURUM,
    asama,
    plan,
    ozet,
    girdiler,
    tarih: new Date().toISOString(),
    ...ek,
  };
  const gecici = `${yol}.gecici-${process.pid}-${Date.now()}`;
  fs.writeFileSync(gecici, JSON.stringify(veri, null, 2) + '\n', 'utf8');
  try {
    fs.renameSync(gecici, yol);
  } catch (e) {
    try {
      fs.rmSync(gecici, { force: true });
    } catch {}
    throw e;
  }
  return veri;
}

export function ozetUyuyorMu(kayitli, guncel) {
  if (!kayitli || typeof kayitli !== 'object') return false;
  if (kayitli.surum !== OZET_SURUM) return false;
  const eski = Object.fromEntries(Object.entries(kayitli.girdiler ?? {}).filter(([k]) => !TASIYICI.test(k)));
  return JSON.stringify(eski) === JSON.stringify(guncel.girdiler ?? {});
}

// İki girdi haritası arasındaki farkı kısa bir Türkçe nedene çevirir.
export function farkAciklamasi(eski, yeni, enFazla = 3) {
  if (!eski || typeof eski !== 'object') return 'özet yok';
  const farklar = [];
  for (const k of Object.keys(yeni)) {
    if (!(k in eski)) farklar.push(`eklendi: ${k}`);
    else if (eski[k] !== yeni[k]) farklar.push(`değişti: ${k}`);
  }
  for (const k of Object.keys(eski)) {
    if (!(k in yeni) && !TASIYICI.test(k)) farklar.push(`kalktı: ${k}`);
  }
  if (!farklar.length) return 'özet değişti';
  const ilk = farklar.slice(0, enFazla).join(', ');
  return farklar.length > enFazla ? `${ilk} (+${farklar.length - enFazla})` : ilk;
}
