// Motorun işleri: hesap (1+2), denetim (3), çekim (4), ses (5), film (1-5), durum ve yeni.
// Her planın girdileri özetle karşılaştırılır; güncel olan atlanır, hata veren plan öbürlerini
// durdurmaz. 5. aşama ancak bütün planların kaydı, denetimi ve çekimi güncelse başlar.
// Süreler cikti/sure.json'a yazılır ve sonda tek tablo basılır.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { varsayilanAsamalar } from './asamalar.mjs';
import {
  oyunOzeti,
  denetimOzeti,
  cekimOzeti,
  sesOzeti,
  yaziOzetleri,
  ozetOku,
  ozetYaz,
  ozetUyuyorMu,
  farkAciklamasi,
  dosyaDoluMu,
  boyutTarihOzeti,
  icerikOzeti,
} from './ozet.mjs';
import { DISK, ciktiKlasoru, diskSina, donukMu, DONUK } from './yer.mjs';
import { python } from './ortam.mjs';
import { sigmayan } from './sigar.mjs';
import { planVideosu } from './yer.mjs';
import { SurecYonetici, CEKIM_KAPANMA_MS, kilitBizdeMi, kilitliCalistir, yasiyorMu, hataMetni } from './surec.mjs';

export const VARSAYILAN_BOY = 1920;
const HESAP_SURECI = Math.max(1, Math.min(4, Math.floor(os.availableParallelism() / 2)));
// Her süreç ~650 MB ister.  Belleği biz bitirirsek o sırada çizen tarayıcı (bizimki ya da başka bir işin) 45 sn'den uzun donuyor.
const hesapSureci = () => Math.max(1, Math.min(HESAP_SURECI, Math.floor((os.freemem() / 2 ** 30 - 0.7) / 0.65)));
const DURUM_ETIKET = { guncel: 'güncel', eski: 'eski', eksik: 'eksik', bekliyor: 'bekliyor' };
const SURE_SIRASI = [
  ['hesap', 'hesap'],
  ['denetim', 'denetim'],
  ['acilis', 'açılış'],
  ['cizim', 'çizim'],
  ['ses', 'ses'],
];

function yaz(ayar, ...satirlar) {
  if (!ayar?.sessiz) console.log(...satirlar);
}

function hataFirlat(mesaj) {
  return new Error(mesaj);
}

// --- Film yükleme ve ad çözme ----------------------------------------------------

export function planKareSayisi(plan, fps) {
  const t0 = plan?.t0;
  const sure = plan?.sure;
  const f = Number(fps);
  if (!Number.isFinite(t0) || t0 < 0) throw hataFirlat(`plan ${plan?.ad ?? '?'}.t0 geçersiz`);
  if (!Number.isFinite(sure) || sure <= 0) throw hataFirlat(`plan ${plan?.ad ?? '?'}.sure geçersiz`);
  if (!Number.isFinite(f) || f <= 0) throw hataFirlat('film.fps geçersiz');
  return Math.round((t0 + sure) * f) - Math.round(t0 * f);
}

export function filmKlasoruCoz(filmArg, asamalar) {
  if (!filmArg || !String(filmArg).trim()) throw hataFirlat('film adı ya da klasör yolu gerekli');
  const metin = String(filmArg).trim();
  const dogrudan = path.resolve(metin);
  const duzAd =
    !path.isAbsolute(metin) && !metin.includes('/') && !metin.includes('\\') && !metin.includes(':') && metin !== '.' && metin !== '..';
  // Düz ad önce filmler/<ad> olarak aranır (ornek -> filmler/ornek).
  if (duzAd) {
    const aday = path.join(asamalar.filmlerDir, metin);
    if (fs.existsSync(aday) && fs.statSync(aday).isDirectory()) return aday;
    if (fs.existsSync(dogrudan) && fs.statSync(dogrudan).isDirectory()) return dogrudan;
    return aday;
  }
  return dogrudan;
}

// filmler/ içindeki filmler; '_' ile başlayan klasör denemedir.
export function filmAdlari(asamalar) {
  try {
    return fs
      .readdirSync(asamalar.filmlerDir, { withFileTypes: true })
      .filter(g => g.isDirectory() && !g.name.startsWith('_') && fs.existsSync(path.join(asamalar.filmlerDir, g.name, 'film.js')))
      .map(g => g.name)
      .sort();
  } catch {
    return [];
  }
}

function guvenliAd(ad) {
  if (typeof ad !== 'string' || !ad.trim() || ad !== ad.trim()) return false;
  if (/[<>:"/\\|?*\x00-\x1f]/.test(ad)) return false;
  if (ad === '.' || ad === '..' || ad.endsWith('.')) return false;
  return true;
}

export function yeniHedefCoz(ad, asamalar) {
  if (!guvenliAd(ad)) throw hataFirlat(`film adı güvenli değil: ${ad}`);
  const hedef = path.resolve(asamalar.filmlerDir, ad);
  const rel = path.relative(path.resolve(asamalar.filmlerDir), hedef);
  if (rel.startsWith('..') || path.isAbsolute(rel)) throw hataFirlat('yeni film klasörü filmler/ içinde olmalı');
  return hedef;
}

export async function filmYukle(filmDir) {
  if (!fs.existsSync(filmDir) || !fs.statSync(filmDir).isDirectory()) {
    throw hataFirlat('Film klasörü bulunamadı: ' + filmDir);
  }
  const filmJs = path.join(filmDir, 'film.js');
  if (!fs.existsSync(filmJs)) throw hataFirlat('film.js bulunamadı: ' + filmJs);
  let mod;
  try {
    mod = await import(`${pathToFileURL(filmJs).href}?t=${Date.now()}_${Math.random().toString(36).slice(2)}`);
  } catch (e) {
    throw hataFirlat(`film.js yüklenemedi (${filmJs}): ${hataMetni(e)}`);
  }
  const FILM = mod.FILM;
  if (!FILM || typeof FILM !== 'object') throw hataFirlat('film.js FILM dışa aktarmıyor');
  if (typeof FILM.ad !== 'string' || !FILM.ad.trim()) FILM.ad = path.basename(filmDir);
  if (!guvenliAd(FILM.ad)) throw hataFirlat(`film.ad dosya adı için güvenli değil: ${FILM.ad}`);
  if (!Number.isInteger(FILM.en) || FILM.en <= 0) throw hataFirlat('film.en pozitif tam sayı olmalı');
  if (!Number.isInteger(FILM.boy) || FILM.boy <= 0) throw hataFirlat('film.boy pozitif tam sayı olmalı');
  if (!Number.isFinite(FILM.fps) || FILM.fps <= 0) throw hataFirlat('film.fps pozitif olmalı');
  if (!Array.isArray(FILM.planlar) || !FILM.planlar.length) throw hataFirlat('film.planlar boş olamaz');
  const adlar = new Set(),
    { planlar, ...genel } = FILM;
  let son = 0,
    onceki = null;
  for (const plan of planlar) {
    if (!plan || typeof plan.ad !== 'string' || !plan.ad.trim()) throw hataFirlat('plan adı boş olamaz');
    if (!guvenliAd(plan.ad)) throw hataFirlat(`plan adı dosya adı için güvenli değil: ${plan.ad}`);
    if (adlar.has(plan.ad)) throw hataFirlat('film.planlar içinde yinelenen plan adı: ' + plan.ad);
    adlar.add(plan.ad);
    if (plan.t0 == null)
      throw hataFirlat(
        `plan ${plan.ad}: t0 yazılmamış (${onceki ? `önceki plan ${onceki} ${+son.toFixed(4)} sn'de bitiyor` : 'ilk plan 0 sn'}); çizim ve ses planın yerini t0'dan okur`,
      );
    if (planKareSayisi(plan, FILM.fps) <= 0) throw hataFirlat(`plan ${plan.ad} en az bir kare olmalı`);
    // Görüntü planları listedeki sırayla ekler, ses ve altyazı t0'a bakar: ikisi ayrılırsa söz yanlış ana düşer.
    if (Math.round(plan.t0 * FILM.fps) !== Math.round(son * FILM.fps)) {
      throw hataFirlat(
        `plan ${plan.ad} ${+plan.t0.toFixed(4)} sn'de başlıyor, ${onceki ? `önceki plan (${onceki}) ${+son.toFixed(4)} sn'de bitiyor` : "ilk plan 0 sn'de başlamalı"}: planlar film.js'te oynadıkları sırayla ve boşluksuz yazılır`,
      );
    }
    son = plan.t0 + plan.sure;
    onceki = plan.ad;
    Object.defineProperty(plan, 'deger', { value: { genel: JSON.stringify(genel), plan: JSON.stringify(plan) }, configurable: true }); // özete giren çözülmüş değerler
  }
  await bolumleriBagla(filmDir, FILM);
  return FILM;
}

// Dizi (ortak/dizi.js): planı başka bir filmin planı olan film.  plan.asil: o filmin klasörü, FILM'i ve kendi planı; FILM.bolumler: parçalar sırasıyla.
async function bolumleriBagla(filmDir, FILM) {
  const parca = new Map();
  for (const plan of FILM.planlar) {
    if (!plan.bolum) continue;
    const { film, plan: ad } = plan.bolum,
      dir = path.resolve(filmDir, '..', String(film));
    if (dir === path.resolve(filmDir)) throw hataFirlat(`plan ${plan.ad}: dizi kendi kendinin parçası olamaz`);
    if (!parca.has(film)) {
      const F = await filmYukle(dir);
      if (F.bolumler) throw hataFirlat(`${film} de bir dizi; dizi içinde dizi olmaz`);
      Object.defineProperty(F, 'yaziOzeti', { value: await yaziOzetleri({ filmDir: dir, FILM: F }) });
      parca.set(film, { film, filmDir: dir, FILM: F });
    }
    const p = parca.get(film),
      asil = p.FILM.planlar.find(x => x.ad === ad);
    if (!asil) throw hataFirlat(`plan ${plan.ad}: ${film} filminde '${ad}' planı yok`);
    if (planKareSayisi(asil, p.FILM.fps) !== planKareSayisi(plan, FILM.fps) || ['en', 'boy', 'fps'].some(k => p.FILM[k] !== FILM[k]))
      throw hataFirlat(`plan ${plan.ad}: ${film}/${ad} ile süresi ya da ölçüsü tutmuyor`);
    Object.defineProperty(plan, 'asil', { value: { filmDir: dir, FILM: p.FILM, plan: asil } });
  }
  if (parca.size) Object.defineProperty(FILM, 'bolumler', { value: [...parca.values()] });
}

const kendiPlanlari = (planlar, is) => {
  const p = planlar.find(x => x.asil);
  if (p)
    throw hataFirlat(`${p.ad} başka bir filmin planı; onu kendi filminde çalıştır: node motor.mjs ${is} ${p.bolum.film} ${p.bolum.plan}`);
};

function planlariSec(FILM, istenen) {
  if (!istenen || !istenen.length) return [...FILM.planlar];
  const kume = new Set();
  for (const ad of istenen) {
    if (!FILM.planlar.some(p => p.ad === ad)) throw hataFirlat('film.js içinde plan yok: ' + ad);
    kume.add(ad);
  }
  return FILM.planlar.filter(p => kume.has(p.ad));
}

function stageKaynaklari(asamalar, asama) {
  if (Array.isArray(asamalar.kaynakKlasorleri?.[asama])) return asamalar.kaynakKlasorleri[asama];
  if (asama === 'hesap') return asamalar.hesap?.kaynaklar ?? [];
  if (asama === 'denetim') return asamalar.denetim?.kaynaklar ?? [];
  if (asama === 'cekim') return asamalar.cekim?.kaynaklar ?? [];
  return [];
}

// Tam çekim yüksekliği film.js'teki boydur (dikey filmde 1920); --taslak onun yarısı, --boy açık değeri ezer.
function boyHesapla(ayar, filmBoy = VARSAYILAN_BOY) {
  const boy = Number(ayar.boy ?? (ayar.taslak ? 2 * Math.round(filmBoy / 4) : filmBoy));
  if (!Number.isInteger(boy) || boy <= 0) throw hataFirlat('--boy pozitif tam sayı olmalı');
  if (boy % 2) throw hataFirlat(`--boy çift olmalı (${boy}): video tek sayılı yükseklik almaz`);
  return boy;
}

// --- Plan durumları (güncel mi, değilse neden) ------------------------------------

function hesapDurumu({ filmDir, plan, asamalar }) {
  const ozetYol = path.join(filmDir, 'kayit', `${plan.ad}.ozet.json`);
  const guncel = oyunOzeti({
    filmDir,
    planAd: plan.ad,
    deger: plan.deger,
    kaynakKlasorleri: stageKaynaklari(asamalar, 'hesap'),
  });
  for (const dosya of [`kayit/${plan.ad}.json`, `kayit/${plan.ad}.bin`]) {
    if (!dosyaDoluMu(path.join(filmDir, dosya))) {
      return { durum: 'eksik', neden: `kayıt yok: ${dosya}`, ozetYol, guncel };
    }
  }
  const okunan = ozetOku(ozetYol);
  if (!okunan.veri) {
    return { durum: 'eksik', neden: okunan.neden === 'bozuk' ? 'kayıt özeti bozuk' : 'kayıt özeti yok', ozetYol, guncel };
  }
  if (!ozetUyuyorMu(okunan.veri, guncel)) {
    return { durum: 'eski', neden: farkAciklamasi(okunan.veri.girdiler, guncel.girdiler), ozetYol, guncel };
  }
  return { durum: 'guncel', neden: null, ozetYol, guncel };
}

function denetimDurumu({ filmDir, plan, asamalar, hesap }) {
  const ozetYol = path.join(filmDir, 'kayit', `${plan.ad}.denetim.ozet.json`);
  const guncel = denetimOzeti({
    filmDir,
    planAd: plan.ad,
    deger: plan.deger,
    kaynakKlasorleri: stageKaynaklari(asamalar, 'denetim'),
  });
  if (hesap && hesap.durum !== 'guncel') {
    return { durum: 'bekliyor', neden: 'kayıt güncel değil', ozetYol, guncel };
  }
  if (!dosyaDoluMu(path.join(filmDir, 'kayit', 'denetim.json'))) {
    return { durum: 'eksik', neden: 'kayit/denetim.json yok', ozetYol, guncel };
  }
  const okunan = ozetOku(ozetYol);
  if (!okunan.veri) {
    return { durum: 'eksik', neden: okunan.neden === 'bozuk' ? 'denetim özeti bozuk' : 'denetim özeti yok', ozetYol, guncel };
  }
  if (!ozetUyuyorMu(okunan.veri, guncel)) {
    return { durum: 'eski', neden: farkAciklamasi(okunan.veri.girdiler, guncel.girdiler), ozetYol, guncel };
  }
  return { durum: 'guncel', neden: null, ozetYol, guncel };
}

function cekimDurumu({ filmDir, FILM, plan, asamalar, boy, taslak }) {
  const ozetYol = path.join(ciktiKlasoru(filmDir), `${plan.ad}.ozet.json`);
  const kayitVar =
    dosyaDoluMu(path.join(filmDir, 'kayit', `${plan.ad}.json`)) && dosyaDoluMu(path.join(filmDir, 'kayit', `${plan.ad}.bin`));
  const guncel = cekimOzeti({
    filmDir,
    planAd: plan.ad,
    deger: plan.deger,
    sahne: plan.sahne,
    yazi: FILM.yaziOzeti?.[plan.ad],
    kaynakKlasorleri: stageKaynaklari(asamalar, 'cekim'),
    boy,
    taslak,
  });
  if (!kayitVar) return { durum: 'bekliyor', neden: 'kayıt yok', ozetYol, guncel };
  if (!dosyaDoluMu(path.join(ciktiKlasoru(filmDir), `${plan.ad}.mp4`))) {
    return { durum: 'eksik', neden: `çekim yok: cikti/${plan.ad}.mp4`, ozetYol, guncel };
  }
  const okunan = ozetOku(ozetYol);
  if (!okunan.veri) {
    return { durum: 'eksik', neden: okunan.neden === 'bozuk' ? 'çekim özeti bozuk' : 'çekim özeti yok', ozetYol, guncel };
  }
  if (!ozetUyuyorMu(okunan.veri, guncel)) {
    return { durum: 'eski', neden: farkAciklamasi(okunan.veri.girdiler, guncel.girdiler), ozetYol, guncel };
  }
  // cek.mjs elle koşulunca (--kare, bulanıksız sayfa) aynı ada yazar: motorun çektiği dosya değilse güncel sayılmaz.  Klasörü kopyalamak yalnız tarihi değiştirir.
  const mp4 = path.join(ciktiKlasoru(filmDir), `${plan.ad}.mp4`),
    damga = okunan.veri.mp4;
  if (damga && damga.tarih !== boyutTarihOzeti(mp4) && damga.icerik !== icerikOzeti(mp4)) {
    return { durum: 'eski', neden: `cikti/${plan.ad}.mp4 motorun dışında değişmiş`, ozetYol, guncel };
  }
  return { durum: 'guncel', neden: null, ozetYol, guncel };
}

function planDurumlari({ filmDir, FILM, planlar, asamalar, boy, taslak }) {
  return planlar.map(plan => {
    if (plan.asil)
      return {
        ...planDurumlari({ filmDir: plan.asil.filmDir, FILM: plan.asil.FILM, planlar: [plan.asil.plan], asamalar, boy, taslak })[0],
        plan,
      };
    if (donukMu(filmDir)) {
      const g = { durum: 'guncel', neden: 'donuk' },
        f = path.join(ciktiKlasoru(filmDir), `${plan.ad}.mp4`);
      return { plan, hesap: g, denetim: g, cekim: dosyaDoluMu(f) ? g : { durum: 'eksik', neden: `donuk filmin görüntüsü yok: ${f}` } };
    }
    const hesap = hesapDurumu({ filmDir, plan, asamalar });
    const denetim = denetimDurumu({ filmDir, plan, asamalar, hesap });
    const cekim = cekimDurumu({ filmDir, FILM, plan, asamalar, boy, taslak });
    return { plan, hesap, denetim, cekim };
  });
}

function finalVideoYolu(filmDir, FILM, ad) {
  const adi = `${FILM.ad}${ad ? `_${ad}` : ''}.mp4`;
  return { adi, yol: path.join(ciktiKlasoru(filmDir), adi) };
}

// Ses özeti her birleşik dosya adı için ayrı tutulur: --ad r1, taban filmin özetini bozmaz.
function sesOzetYolu(filmDir, ad) {
  return path.join(ciktiKlasoru(filmDir), ad ? `ses_${ad}.ozet.json` : 'ses.ozet.json');
}

function sesDurumu({ filmDir, FILM, asamalar, ad = null, durumlar = null }) {
  if (!durumlar) {
    durumlar = planDurumlari({ filmDir, FILM, planlar: FILM.planlar, asamalar, boy: FILM.boy, taslak: false });
  }
  const eksikPlanlar = [];
  for (const d of durumlar) {
    const eksik = [];
    if (d.hesap.durum !== 'guncel') eksik.push('kayıt');
    if (d.denetim.durum !== 'guncel') eksik.push('denetim');
    if (d.cekim.durum !== 'guncel') eksik.push('çekim');
    if (eksik.length) eksikPlanlar.push(`${d.plan.ad} (${eksik.join('/')})`);
  }
  if (eksikPlanlar.length) {
    return { durum: 'bekliyor', neden: `eksik plan: ${eksikPlanlar.join(', ')}` };
  }
  const guncel = sesOzeti({
    filmDir,
    filmAd: FILM.ad,
    ad,
    planlar: FILM.planlar,
    kaynakKlasorleri: stageKaynaklari(asamalar, 'ses'),
  });
  const { adi, yol } = finalVideoYolu(filmDir, FILM, ad);
  if (!dosyaDoluMu(path.join(ciktiKlasoru(filmDir), 'ses.wav'))) {
    return { durum: 'eksik', neden: 'cikti/ses.wav yok', guncel };
  }
  if (!dosyaDoluMu(yol)) return { durum: 'eksik', neden: `birleşik dosya yok: cikti/${adi}`, guncel };
  const denetimYol = `${yol}.denetim.json`;
  if (!dosyaDoluMu(denetimYol)) return { durum: 'eksik', neden: 'son denetim yok', guncel };
  try {
    const d = JSON.parse(fs.readFileSync(denetimYol, 'utf8'));
    if (d?.gecerli !== true) return { durum: 'eksik', neden: 'son denetim geçmedi', guncel };
  } catch {
    return { durum: 'eksik', neden: 'son denetim bozuk', guncel };
  }
  const ozetYol = sesOzetYolu(filmDir, ad);
  const okunan = ozetOku(ozetYol);
  if (!okunan.veri) {
    return { durum: 'eksik', neden: okunan.neden === 'bozuk' ? 'ses özeti bozuk' : 'ses özeti yok', guncel };
  }
  if (!ozetUyuyorMu(okunan.veri, guncel)) {
    return { durum: 'eski', neden: farkAciklamasi(okunan.veri.girdiler, guncel.girdiler), guncel };
  }
  return { durum: 'guncel', neden: null, guncel };
}

// --- Süre, tablo ve rapor ---------------------------------------------------------

function bosSureler() {
  return { hesap: 0, denetim: 0, acilis: 0, cizim: 0, ses: 0, toplam: 0 };
}

function toplamHesapla(sureler) {
  sureler.toplam = SURE_SIRASI.reduce((t, [k]) => t + (Number(sureler[k]) || 0), 0);
  return sureler;
}

function jsonAtomikYaz(yol, veri) {
  fs.mkdirSync(path.dirname(yol), { recursive: true });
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
}

function sureYaz(filmDir, filmAd, sureler, ayrinti = {}) {
  toplamHesapla(sureler);
  const veri = {
    surum: 1,
    film: filmAd,
    birim: 'ms',
    tarih: new Date().toISOString(),
    hesap: Math.round(sureler.hesap),
    denetim: Math.round(sureler.denetim),
    acilis: Math.round(sureler.acilis),
    cizim: Math.round(sureler.cizim),
    ses: Math.round(sureler.ses),
    toplam: Math.round(sureler.toplam),
    ayrinti,
  };
  jsonAtomikYaz(path.join(ciktiKlasoru(filmDir), 'sure.json'), veri);
  return veri;
}

function tabloYaz(sureler) {
  toplamHesapla(sureler);
  const satirlar = [['aşama', 'süre']];
  for (const [anahtar, etiket] of [...SURE_SIRASI, ['toplam', 'toplam']]) {
    const sn = (Number(sureler[anahtar]) || 0) / 1000;
    satirlar.push([etiket, `${sn.toFixed(2).padStart(7)} sn`]);
  }
  const gen = Math.max(...satirlar.map(s => s[0].length));
  console.log('\nSÜRE TABLOSU');
  for (const [ad, deger] of satirlar) console.log(`${ad.padEnd(gen)}  ${deger}`);
}

function kalanYaz(kalanlar) {
  if (!kalanlar.length) return;
  console.log('\nKALAN:');
  for (const k of kalanlar) {
    if (k.plan) console.log(`  ${k.plan}: ${k.eksikler.join(', ')}`);
    else console.log(`  ${k.asama}: ${k.neden}`);
  }
}

function surecHataOzeti(r) {
  if (r?.iptal) return 'iptal edildi';
  if (r?.hata) return hataMetni(r.hata);
  if (r?.sinyal) return `sinyal ${r.sinyal}`;
  if (r?.kod === 134) return 'bellek yetmedi, çıkış kodu 134';
  return `çıkış kodu ${r?.kod ?? 'yok'}`;
}

// --- Aşama koşucuları --------------------------------------------------------------

// Aynı nedenle yenilenen planlar tek satırda yazılır.
function nedenleriYaz(ayar, asama, isler) {
  const gruplar = new Map();
  for (const { plan, durum } of isler) {
    const neden = (durum.neden ?? 'istendi').replaceAll(`kayit/${plan.ad}.`, 'kayit/<plan>.');
    gruplar.set(neden, [...(gruplar.get(neden) ?? []), plan.ad]);
  }
  for (const [neden, adlar] of gruplar) yaz(ayar, `${asama}: ${adlar.join(' ')} (${neden})`);
}

function atlananlariYaz(ayar, asama, adlar, ayrinti) {
  if (!adlar.length) return;
  yaz(ayar, `${asama}: ${adlar.length} plan güncel, atlandı`);
  for (const ad of adlar) ayrinti?.push({ plan: ad, durum: 'atlandi' });
}

function yeniYazildiMi(yol, bas) {
  try {
    const s = fs.statSync(yol);
    return s.size > 0 && s.mtimeMs >= bas - 5;
  } catch {
    return false;
  }
}

// Planlar birbirinden bağımsızdır, birkaç süreçte yan yana hesaplanır.  Uzun plan önce dağıtılır; +1: planın bir saniyelik ön koşusu.
function gruplaraBol(planlar, adet) {
  const gruplar = Array.from({ length: Math.min(adet, planlar.length) }, () => ({ yuk: 0, planlar: [] }));
  for (const plan of [...planlar].sort((a, b) => b.sure - a.sure)) {
    const g = gruplar.reduce((a, b) => (b.yuk < a.yuk ? b : a));
    g.planlar.push(plan);
    g.yuk += plan.sure + 1;
  }
  return gruplar.map(g => g.planlar);
}

// Aynı filmin kaydını iki motor birden yazarsa birinin eski hesabı öbürünün yenisinin üstüne düşer, denetim.json'da da öbürünün sonucu kaybolur.
// İkincisi burada bekler, sırası gelince güncel bulduğunu atlar.  Sahibi ölen ya da 15 saniyedir ses vermeyen sıra devralınır.
async function kayitSirasi({ filmDir, yonetici, ayar }, is) {
  const yol = path.join(filmDir, 'kayit', '.sira'),
    ben = String(process.pid),
    uyu = ms => new Promise(r => setTimeout(r, ms));
  fs.mkdirSync(path.dirname(yol), { recursive: true });
  for (let bekliyor = false, hata = 0; ;) {
    if (yonetici.iptal) return { iptal: true, basarisiz: false };
    try {
      fs.writeFileSync(yol, ben, { flag: 'wx' });
      break;
    } catch (e) {
      if (e.code !== 'EEXIST' && ++hata > 50) throw e;
    } // silinmekte olan dosya bir an EPERM verir
    let sahip = 0,
      sessiz = 0;
    try {
      sahip = Number(fs.readFileSync(yol, 'utf8'));
      sessiz = Date.now() - fs.statSync(yol).mtimeMs;
    } catch {
      await uyu(50);
      continue;
    }
    if ((sahip && !yasiyorMu(sahip)) || sessiz > 15000) {
      fs.rmSync(yol, { force: true });
      continue;
    }
    if (!bekliyor) yaz(ayar, `bu filmin kaydını başka bir motor yazıyor (süreç ${sahip}), bekleniyor...`);
    bekliyor = true;
    await uyu(200);
  }
  const ses = setInterval(() => {
    try {
      fs.utimesSync(yol, new Date(), new Date());
    } catch {}
  }, 2000);
  try {
    return await is();
  } finally {
    clearInterval(ses);
    try {
      if (fs.readFileSync(yol, 'utf8') === ben) fs.rmSync(yol, { force: true });
    } catch {}
  }
}
const hesapCalistir = is => kayitSirasi(is, () => hesaplat(is));
const denetimCalistir = is => kayitSirasi(is, () => denetlet(is));

async function hesaplat({ filmDir, FILM, planlar, asamalar, yonetici, ayar, sureler, ayrinti }) {
  if (yonetici.iptal) return { iptal: true, basarisiz: false };
  const isler = [],
    guncel = [];
  for (const plan of planlar) {
    const durum = hesapDurumu({ filmDir, plan, asamalar });
    if (durum.durum === 'guncel' && !ayar.zorla) guncel.push(plan.ad);
    else isler.push({ plan, durum });
  }
  atlananlariYaz(ayar, 'hesap', guncel, ayrinti.hesap);
  if (!isler.length) return { iptal: false, basarisiz: false };
  nedenleriYaz(ayar, 'hesap', isler);
  const bas = Date.now(),
    gruplar = gruplaraBol(
      isler.map(x => x.plan),
      hesapSureci(),
    );
  const hesapla = g =>
    yonetici
      .calistir({
        komut: asamalar.hesap.komut,
        args: asamalar.hesap.args(
          filmDir,
          g.map(p => p.ad),
        ),
        cwd: asamalar.kok,
        env: { MOTOR_ALT: '1' },
        etiket: 'hesap ' + g.map(p => p.ad).join(' '),
      })
      .catch(e => ({ kod: null, hata: e }));
  const yazildi = plan => ['json', 'bin'].every(u => yeniYazildiMi(path.join(filmDir, 'kayit', `${plan.ad}.${u}`), bas));
  const sonuclar = await Promise.all(gruplar.map(hesapla));
  // oyna.mjs kendi hatasında 1 ile çıkar; başka kod sürecin çökmesidir (134: bellek yetmedi).  Yarım kalan planlar, öbür süreçler belleği bırakınca tek süreçle bir kez daha denenir.
  const coken = sonuclar.findIndex(r => r.hata || ![0, 1].includes(r.kod));
  const yarim = gruplar
    .filter((g, i) => sonuclar[i].hata || ![0, 1].includes(sonuclar[i].kod))
    .flat()
    .filter(p => !yazildi(p));
  if (yarim.length && !yonetici.iptal) {
    yaz(ayar, `hesap: süreç çöktü (${surecHataOzeti(sonuclar[coken])}); ${yarim.map(p => p.ad).join(' ')} tek süreçle yeniden deneniyor`);
    if (sonuclar[coken].kod === 134) await yerAcilsin(ayar, yonetici);
    gruplar.push(yarim);
    sonuclar.push(await hesapla(yarim));
  }
  const ms = Date.now() - bas;
  sureler.hesap += ms;
  if (yonetici.iptal || sonuclar.some(r => r.iptal)) return { iptal: true, basarisiz: true };
  let basarisiz = false;
  for (const { plan, durum } of isler) {
    // Bir planın hatası süreçteki öbür planları durdurmaz: kaydı bu koşuda yazılan plan tamamdır.
    const r = sonuclar[gruplar.findLastIndex(g => g.includes(plan))];
    if (!r.hata && yazildi(plan)) {
      ozetYaz(durum.ozetYol, {
        asama: 'hesap',
        plan: plan.ad,
        ozet: durum.guncel.ozet,
        girdiler: durum.guncel.girdiler,
        ek: { kare: planKareSayisi(plan, FILM.fps) },
      });
      ayrinti.hesap?.push({ plan: plan.ad, durum: 'yapildi' });
    } else {
      basarisiz = true;
      const neden = r.kod === 0 ? 'kayıt çıktısı yok' : surecHataOzeti(r);
      yaz(ayar, `[${plan.ad}] hesap: HATA (${neden})`);
      ayrinti.hesap?.push({ plan: plan.ad, durum: 'hata', neden });
    }
  }
  yaz(ayar, `hesap: ${isler.length} plan, ${(ms / 1000).toFixed(1)} sn (${gruplar.length} süreç)`);
  return { iptal: false, basarisiz };
}

// Belleği yetmeyen aşama: yer açılmadan yeniden denemenin anlamı yok; iki dakikada açılmazsa yine de denenir.
async function yerAcilsin(ayar, yonetici) {
  const { bellekBekle } = await import('../4-cizim/surucu/tarayici.mjs');
  await bellekBekle({
    enAzGb: 1,
    enCokMs: Number(process.env.MOTOR_YER_MS ?? 120000),
    yaz: m => yaz(ayar, m),
    sinyal: {
      get aborted() {
        return yonetici.iptal;
      },
    },
  }).catch(() => {});
}

async function denetlet({ filmDir, FILM, planlar, asamalar, yonetici, ayar, sureler, ayrinti }) {
  if (yonetici.iptal) return { iptal: true, basarisiz: false };
  const isler = [],
    guncel = [];
  for (const plan of planlar) {
    const hesap = hesapDurumu({ filmDir, plan, asamalar });
    if (hesap.durum !== 'guncel') {
      yaz(ayar, `[${plan.ad}] denetim: bekliyor (kayıt güncel değil)`);
      ayrinti.denetim?.push({ plan: plan.ad, durum: 'bekledi' });
      continue;
    }
    const durum = denetimDurumu({ filmDir, plan, asamalar, hesap });
    if (durum.durum === 'guncel' && !ayar.zorla) guncel.push(plan.ad);
    else isler.push({ plan, durum });
  }
  atlananlariYaz(ayar, 'denetim', guncel, ayrinti.denetim);
  if (!isler.length) return { iptal: false, basarisiz: false };
  nedenleriYaz(ayar, 'denetim', isler);
  const bas = Date.now(),
    yol = path.join(filmDir, 'kayit', 'denetim.json');
  const denetle = () =>
    yonetici
      .calistir({
        komut: asamalar.denetim.komut,
        args: asamalar.denetim.args(
          filmDir,
          isler.map(x => x.plan.ad),
        ),
        cwd: asamalar.kok,
        env: { MOTOR_ALT: '1' },
        etiket: 'denetim',
      })
      .catch(e => ({ kod: null, hata: e }));
  let r = await denetle();
  // denetle.mjs kusur bulunca 1 ile çıkar; başka kod sürecin çökmesidir (134: bellek yetmedi).  Hareketin suçu değildir, bir kez daha denenir.
  if (!yonetici.iptal && !r.iptal && (r.hata || ![0, 1].includes(r.kod))) {
    yaz(ayar, `denetim: süreç çöktü (${surecHataOzeti(r)}), yeniden deneniyor`);
    if (r.kod === 134) await yerAcilsin(ayar, yonetici);
    r = await denetle();
  }
  const ms = Date.now() - bas;
  sureler.denetim += ms;
  if (yonetici.iptal || r.iptal) return { iptal: true, basarisiz: true };
  let sonuc = null;
  if (yeniYazildiMi(yol, bas))
    try {
      sonuc = JSON.parse(fs.readFileSync(yol, 'utf8'));
    } catch {}
  let basarisiz = false;
  for (const { plan, durum } of isler) {
    const s = sonuc?.planlar?.[plan.ad];
    if (!r.hata && s?.gecti === true) {
      ozetYaz(durum.ozetYol, {
        asama: 'denetim',
        plan: plan.ad,
        ozet: durum.guncel.ozet,
        girdiler: durum.guncel.girdiler,
      });
      ayrinti.denetim?.push({ plan: plan.ad, durum: 'yapildi' });
    } else {
      basarisiz = true;
      const neden = s ? 'geçmedi, çekim başlamaz' : r.kod === 0 ? 'kayit/denetim.json yazılmadı' : surecHataOzeti(r);
      yaz(ayar, `[${plan.ad}] denetim: HATA (${neden})`);
      ayrinti.denetim?.push({ plan: plan.ad, durum: 'hata', neden });
    }
  }
  // İzni olan kamerayı denetle.mjs susar; izin sarsıntıyı karşılamıyorsa bu, çekimden sonra kapıda değil şimdi duyulur.
  if (sonuc?.planlar && FILM?.kabul?.some(a => a.olcu === 'titreme')) {
    const { kameraHukmu } = await import('./teslim.mjs');
    for (const m of kameraHukmu({ ...FILM, planlar: planlar.filter(p => sonuc.planlar[p.ad]) }, sonuc.planlar).yetmez)
      yaz(ayar, `      · kamera titriyor, teslimde kalır: ${m}`);
  }
  yaz(ayar, `denetim: ${isler.length} plan, ${(ms / 1000).toFixed(1)} sn`);
  return { iptal: false, basarisiz };
}

function cekimRaporuMetni(filmDir) {
  try {
    return fs.readFileSync(path.join(ciktiKlasoru(filmDir), 'cekim.json'), 'utf8');
  } catch {
    return null;
  }
}

function cekimRaporuOku(filmDir) {
  const metin = cekimRaporuMetni(filmDir);
  if (metin == null) return null;
  try {
    return JSON.parse(metin);
  } catch {
    return null;
  }
}

function cekimRaporuAcilisMs(filmDir) {
  const rapor = cekimRaporuOku(filmDir);
  const deger = Number(rapor?.acilis?.toplamMs);
  return Number.isFinite(deger) && deger > 0 ? deger : 0;
}

function cekimRaporuBitenler(filmDir) {
  const rapor = cekimRaporuOku(filmDir);
  if (!rapor || !Array.isArray(rapor.planlar)) return null;
  return new Set(rapor.planlar.filter(p => p && (p.durum === 'cekildi' || p.durum === 'foto') && typeof p.ad === 'string').map(p => p.ad));
}

// durum: planın çekim başlarken alınmış özeti.  Kaynak çekim sürerken değişirse kayıt eskisini taşır, sonraki koşu planı yeniler.
function cekimOzetiYaz(filmDir, plan, durum, boy, taslak) {
  const mp4 = path.join(ciktiKlasoru(filmDir), `${plan.ad}.mp4`);
  if (!dosyaDoluMu(mp4)) return false;
  ozetYaz(durum.ozetYol, {
    asama: 'cekim',
    plan: plan.ad,
    ozet: durum.guncel.ozet,
    girdiler: durum.guncel.girdiler,
    ek: { boy, taslak: Boolean(taslak), mp4: { tarih: boyutTarihOzeti(mp4), icerik: icerikOzeti(mp4) } },
  });
  return true;
}

const mekani = plan => plan.sahne ?? 'sahne.js';

// 4. aşama: hazır planları tek çağrıda (tek tarayıcı açılışı) çeker. Toplu çağrı bir planda
// düşerse kalan planlar yeni bir çağrıyla sürer; böylece bir plan öbürlerini durdurmaz.
async function cekStageCalistir({ filmDir, FILM, planlar, asamalar, yonetici, ayar, boy, taslak, sureler, ayrinti }) {
  const sonuc = { ekranMs: 0, acilisMs: 0, basarili: new Set(), hatalar: new Map(), basarisiz: false };
  if (!planlar.length) return { ...sonuc, iptal: false };
  fs.mkdirSync(ciktiKlasoru(filmDir), { recursive: true });

  const calistirBir = async liste => {
    const args = asamalar.cekim.args(
      filmDir,
      liste.map(p => p.ad),
      { boy, taslak, zorla: true },
    );
    const ekEnv = typeof asamalar.cekim.ekEnv === 'function' ? asamalar.cekim.ekEnv({ boy, taslak }) : {};
    const raporOnce = cekimRaporuMetni(filmDir);
    let r;
    try {
      r = await yonetici.calistir({
        komut: asamalar.cekim.komut,
        args,
        cwd: asamalar.kok,
        env: ekEnv,
        etiket: `çekim ${liste.map(p => p.ad).join(' ')}`,
        kapanmaMs: CEKIM_KAPANMA_MS,
      });
    } catch (e) {
      r = { kod: null, hata: e, ms: 0 };
    }
    sonuc.ekranMs += r.ms || 0;
    // Rapor bu çağrıda gerçekten yenilendiyse açılış süresini ekle; eski raporu ikinci kez sayma.
    const yeniRapor = raporOnce !== cekimRaporuMetni(filmDir);
    if (yeniRapor) sonuc.acilisMs += cekimRaporuAcilisMs(filmDir);
    return { r, yeniRapor };
  };

  const oncekiDurum = new Map();
  for (const p of planlar) {
    try {
      const s = fs.statSync(path.join(ciktiKlasoru(filmDir), `${p.ad}.mp4`));
      oncekiDurum.set(p.ad, `${s.size}:${Math.trunc(s.mtimeMs)}`);
    } catch {
      oncekiDurum.set(p.ad, null);
    }
  }

  const basta = new Map(planlar.map(plan => [plan.ad, cekimDurumu({ filmDir, FILM, plan, asamalar, boy, taslak })]));
  const bitirPlan = plan => {
    if (cekimOzetiYaz(filmDir, plan, basta.get(plan.ad), boy, taslak)) {
      sonuc.basarili.add(plan.ad);
      yaz(ayar, `[${plan.ad}] çekim: bitti`);
      ayrinti.cek?.push({ plan: plan.ad, durum: 'yapildi', ms: 0 });
    } else {
      sonuc.hatalar.set(plan.ad, 'çıktı yok');
      sonuc.basarisiz = true;
      yaz(ayar, `[${plan.ad}] çekim: HATA (çıktı yok)`);
      ayrinti.cek?.push({ plan: plan.ad, durum: 'hata', neden: 'çıktı yok' });
    }
  };

  // 4. aşama planları mekân mekân çeker ve ilk hatada durur; liste aynı sırayla verilir. Bir çağrı düşerse
  // rapor/mtime'dan tamamlananlar işaretlenir, düşen plan bulunur; kalanlar yeni bir toplu çağrıyla
  // sürdürülür. Böylece bir plan öbürlerini durdurmaz, tarayıcı da az açılır.
  let kalan = [...Map.groupBy(planlar, mekani).values()].flat();
  let raporsuz = 0,
    oncekiHata = null;
  const dustu = (liste, neden) => {
    kalan = kalan.filter(p => !liste.includes(p));
    sonuc.basarisiz = true;
    yaz(ayar, `[${liste.map(p => p.ad).join(' ')}] çekim: HATA (${neden})`);
    for (const p of liste) {
      sonuc.hatalar.set(p.ad, neden);
      ayrinti.cek?.push({ plan: p.ad, durum: 'hata', neden });
    }
  };
  for (const [sahne, liste] of Map.groupBy(planlar, mekani))
    if (!dosyaDoluMu(path.join(filmDir, sahne))) dustu(liste, `sahne dosyası yok: ${sahne}`);
  while (kalan.length) {
    if (yonetici.iptal) return { ...sonuc, iptal: true };
    yaz(ayar, `[çekim] ${kalan.map(p => p.ad).join(' ')} çekiliyor...`);
    const { r, yeniRapor } = await calistirBir(kalan);
    if (yonetici.iptal || r.iptal) return { ...sonuc, iptal: true };
    if (r.kod === 0 && !r.hata) {
      for (const p of kalan) bitirPlan(p);
      kalan = [];
      break;
    }
    const rapor = yeniRapor ? cekimRaporuOku(filmDir) : null;
    const bitenler = yeniRapor ? cekimRaporuBitenler(filmDir) : null;
    const once = kalan.length;
    for (const p of [...kalan]) {
      let tamam = false;
      if (bitenler) tamam = bitenler.has(p.ad);
      else {
        try {
          const s = fs.statSync(path.join(ciktiKlasoru(filmDir), `${p.ad}.mp4`));
          tamam = oncekiDurum.get(p.ad) !== `${s.size}:${Math.trunc(s.mtimeMs)}`;
        } catch {
          tamam = false;
        }
      }
      if (!tamam) continue;
      kalan = kalan.filter(x => x !== p);
      bitirPlan(p);
    }
    if (!kalan.length) break;
    // Düşen planı rapor '[ad] ...' diye söyler; söylemiyorsa sıradaki plandır.  Sayfası hiç açılmayan mekânın bütün planları düşer,
    // raporsuz iki düşüşte de hepsi: her plan için tarayıcı yeniden açılmaz, kart boşuna tutulmaz.
    const mesaj = String(rapor?.hata?.mesaj ?? '')
        .split('\n')[0]
        .slice(0, 200),
      sahne = mekani(kalan[0]);
    const adli = kalan.find(p => mesaj.startsWith(`[${p.ad}]`)),
      mekanlar = rapor?.acilis?.mekanlar;
    raporsuz = yeniRapor || kalan.length < once ? 0 : raporsuz + 1;
    // Aynı hata iki planda üst üste geldiyse sebep plan değil sahnedir: kalanlar için kart tutulmaz.
    const yer = mekani(adli ?? kalan[0]),
      ne = mesaj.replace(/^\[[^\]]*\]\s*/, ''),
      hata = ne ? `${yer}: ${ne}` : null,
      tekrar = Boolean(hata) && hata === oncekiHata;
    oncekiHata = hata;
    if (tekrar)
      dustu(
        kalan.filter(p => mekani(p) === yer),
        `aynı hata üst üste, bu mekânın kalanı denenmedi: ${hata}`,
      );
    else if (adli) dustu([adli], mesaj);
    else if (Array.isArray(mekanlar) && !mekanlar.some(m => m.sahne === sahne))
      dustu(
        kalan.filter(p => mekani(p) === sahne),
        `${sahne} açılmadı: ${mesaj}`,
      );
    else if (raporsuz > 1) dustu(kalan, `çekim iki kez başlamadan düştü, ${surecHataOzeti(r)}`);
    else dustu([kalan[0]], mesaj || surecHataOzeti(r));
  }
  if (sonuc.hatalar.size) sonuc.basarisiz = true;
  sureler.acilis = sonuc.acilisMs;
  sureler.cizim = Math.max(0, sonuc.ekranMs - sonuc.acilisMs);
  return { ...sonuc, iptal: false };
}
// 5. aşama: karıştır, birleştir, bitmiş dosyayı denetle.
async function sesStageCalistir({ filmDir, FILM, asamalar, yonetici, ayar, ad }) {
  let ms = 0;
  const kos = async (tanim, args, etiket) => {
    let r;
    try {
      r = await yonetici.calistir({ komut: tanim.komut, args, cwd: asamalar.kok, etiket });
    } catch (e) {
      r = { kod: null, hata: e, ms: 0 };
    }
    ms += r.ms || 0;
    if (yonetici.iptal || r.iptal) return { iptal: true, r };
    if (r.kod !== 0 || r.hata) return { iptal: false, hata: `${etiket}: ${surecHataOzeti(r)}`, r };
    return { iptal: false, hata: null, r };
  };

  yaz(ayar, '[ses] karıştırılıyor...');
  let son = await kos(asamalar.karistir, asamalar.karistir.args(filmDir), 'karıştır');
  if (son.iptal) return { iptal: true, ms };
  if (son.hata) return { iptal: false, ms, hata: son.hata };

  yaz(ayar, '[ses] birleştiriliyor...');
  son = await kos(asamalar.birlestir, asamalar.birlestir.args(filmDir, ad), 'birleştir');
  if (son.iptal) return { iptal: true, ms };
  if (son.hata) return { iptal: false, ms, hata: son.hata };

  const { adi, yol } = finalVideoYolu(filmDir, FILM, ad);
  if (!dosyaDoluMu(yol)) return { iptal: false, ms, hata: `birleşik dosya yok: cikti/${adi}` };

  yaz(ayar, '[ses] bitmiş dosya denetleniyor...');
  son = await kos(asamalar.sesDenetle, asamalar.sesDenetle.args(yol, filmDir), 'ses denetle');
  if (son.iptal) return { iptal: true, ms };
  if (son.hata) return { iptal: false, ms, hata: son.hata };

  const denetimYol = `${yol}.denetim.json`;
  try {
    const d = JSON.parse(fs.readFileSync(denetimYol, 'utf8'));
    if (d?.gecerli !== true) return { iptal: false, ms, hata: 'son denetim geçmedi' };
  } catch {
    return { iptal: false, ms, hata: 'son denetim dosyası okunamadı' };
  }
  return { iptal: false, ms, hata: null };
}

// --- İşler -----------------------------------------------------------------------

function kalanlariHesapla({ filmDir, FILM, planlar, asamalar, boy, taslak, sesKalan = null }) {
  const kalanlar = [];
  for (const plan of planlar) {
    const durum = planDurumlari({ filmDir, FILM, planlar: [plan], asamalar, boy, taslak })[0];
    const eksikler = [];
    if (durum.hesap.durum !== 'guncel') eksikler.push('kayıt');
    if (durum.denetim.durum !== 'guncel') eksikler.push('denetim');
    if (durum.cekim.durum !== 'guncel') eksikler.push('çekim');
    if (eksikler.length) kalanlar.push({ plan: plan.ad, eksikler });
  }
  if (sesKalan) kalanlar.push({ asama: 'ses', neden: sesKalan });
  return kalanlar;
}

// Sahne kart sırasına girmeden kartsız denenir: eksik parça sırayı beklemeden, kartı tutmadan söylenir.
async function sahneDenemesi({ filmDir, planlar, asamalar, yonetici, ayar }) {
  const tanim = asamalar.sahneDene;
  if (!tanim || !planlar.length) return { iptal: false, gecti: true };
  const r = await yonetici.calistir({
    komut: tanim.komut,
    args: tanim.args(
      filmDir,
      planlar.map(p => p.ad),
    ),
    cwd: asamalar.kok,
    etiket: 'sahne denemesi',
  });
  if (yonetici.iptal || r.iptal) return { iptal: true };
  if (r.kod === 1) yaz(ayar, 'çekim: başlamadı, kart sırasına girilmedi (sahne kartta da açılmaz; nedeni üstte)');
  return { iptal: false, gecti: r.kod !== 1 };
}

async function filmIsi({ filmDir, FILM, planlar: istenen, asamalar, yonetici, ayar }) {
  const boy = boyHesapla(ayar, FILM.boy);
  const taslak = Boolean(ayar.taslak);
  const sureler = bosSureler();
  const ayrinti = { hesap: [], denetim: [], cek: [], ses: [] };
  let basarisiz = false;

  // Dizi: önce eksik ya da eskimiş parçalar kendi filmlerinde 1-4. aşamadan geçer; ses burada, hepsi bir arada
  for (const b of FILM.bolumler ?? []) {
    const L = istenen.filter(p => p.asil?.FILM === b.FILM).map(p => p.asil.plan);
    const eksik = planDurumlari({ filmDir: b.filmDir, FILM: b.FILM, planlar: L, asamalar, boy, taslak })
      .filter(d => ayar.zorla || [d.hesap, d.denetim, d.cekim].some(x => x.durum !== 'guncel'))
      .map(d => d.plan);
    if (donukMu(b.filmDir)) {
      if (planDurumlari({ filmDir: b.filmDir, FILM: b.FILM, planlar: L, asamalar, boy, taslak }).some(d => d.cekim.durum !== 'guncel'))
        throw hataFirlat(`${b.film} donuk ama görüntüsü eksik: ${eksik.map(p => p.ad).join(' ')}`);
      yaz(ayar, `${b.film}: donuk, ${L.length} plan olduğu gibi`);
      continue;
    }
    if (!eksik.length) {
      yaz(ayar, `${b.film}: ${L.length} plan güncel`);
      continue;
    }
    yaz(ayar, `\n######## ${b.film}: ${eksik.length}/${L.length} plan çekilecek`);
    const r = await filmIsi({ filmDir: b.filmDir, FILM: b.FILM, planlar: eksik, asamalar, yonetici, ayar: { ...ayar, sesYok: true } });
    if (r.iptal) return { iptal: true };
    for (const k of ['hesap', 'denetim', 'acilis', 'cizim']) sureler[k] += r.sureler[k] || 0;
    basarisiz = basarisiz || r.basarisiz;
  }
  const planlar = istenen.filter(p => !p.asil);

  yaz(ayar, `film: ${FILM.ad} | ${planlar.length} plan | boy ${boy}${taslak ? ' (taslak)' : ''}`);
  yaz(ayar, '\n== 1+2 hesap ==');
  const h = await hesapCalistir({ filmDir, FILM, planlar, asamalar, yonetici, ayar, sureler, ayrinti });
  if (h.iptal) return { iptal: true };
  basarisiz = basarisiz || h.basarisiz;

  yaz(ayar, '\n== 3 denetim ==');
  const d = await denetimCalistir({ filmDir, FILM, planlar, asamalar, yonetici, ayar, sureler, ayrinti });
  if (d.iptal) return { iptal: true };
  basarisiz = basarisiz || d.basarisiz;

  yaz(ayar, '\n== 4 çekim ==');
  const buKosuda = new Set(); // bu koşuda çekilenler
  const durumlar = planDurumlari({ filmDir, FILM, planlar, asamalar, boy, taslak });
  const cekilecek = durumlar
    .filter(x => x.hesap.durum === 'guncel' && x.denetim.durum === 'guncel' && (x.cekim.durum !== 'guncel' || ayar.zorla))
    .map(x => x.plan);

  const deneme = await sahneDenemesi({ filmDir, planlar: cekilecek, asamalar, yonetici, ayar });
  if (deneme.iptal) return { iptal: true };
  if (!deneme.gecti) {
    basarisiz = true;
  } else if (!cekilecek.length) {
    const hepsiGuncel = durumlar.every(x => x.hesap.durum === 'guncel' && x.denetim.durum === 'guncel' && x.cekim.durum === 'guncel');
    yaz(ayar, hepsiGuncel ? 'çekim: atlandı (bütün planlar güncel)' : 'çekim: atlandı (kayıt/denetim güncel olmayan plan var)');
  } else if (asamalar.kilit && !ayar.kilitli && !kilitBizdeMi(asamalar.kilit)) {
    // Tarayıcı açan 4. aşama, kilit verilmişse (MOTOR_KILIT) onun içinden çağrılır.
    yaz(ayar, `kilit bekleniyor (${cekilecek.map(p => p.ad).join(' ')})...`);
    const icArgs = [asamalar.motorYol, 'cek', filmDir, ...cekilecek.map(p => p.ad)];
    if (ayar.taslak) icArgs.push('--taslak');
    if (ayar.boy != null) icArgs.push('--boy', String(ayar.boy));
    if (ayar.zorla) icArgs.push('--zorla');
    icArgs.push('--kilitli', '--sessiz');
    const r = await kilitliCalistir({
      asamalar,
      program: asamalar.cekim.komut,
      args: icArgs,
      cwd: asamalar.kok,
      yonetici,
      etiket: 'çekim (kilitli motor)',
    });
    if (yonetici.iptal || r.iptal) return { iptal: true };
    if (r.hata) {
      basarisiz = true;
      yaz(ayar, `[çekim] HATA (${hataMetni(r.hata)})`);
    } else if (r.kod !== 0) {
      basarisiz = true;
    } else {
      for (const p of cekilecek) buKosuda.add(p.ad);
    }
    // İç motorun yazdığı süreler (açılış + çizim) dışarıya taşınır.
    try {
      const s = JSON.parse(fs.readFileSync(path.join(ciktiKlasoru(filmDir), 'sure.json'), 'utf8'));
      sureler.acilis += Number(s.acilis) || 0;
      sureler.cizim += Number(s.cizim) || 0;
    } catch {}
  } else {
    const c = await cekStageCalistir({
      filmDir,
      FILM,
      planlar: cekilecek,
      asamalar,
      yonetici,
      ayar,
      boy,
      taslak,
      sureler,
      ayrinti,
    });
    if (c.iptal) return { iptal: true };
    basarisiz = basarisiz || c.basarisiz;
    for (const ad of c.basarili) buKosuda.add(ad);
  }

  if (ayar.sesYok) {
    // dizinin parçası: sesi dizi karıştırır
    const kalanlar = kalanlariHesapla({ filmDir, FILM, planlar, asamalar, boy, taslak });
    sureYaz(filmDir, FILM.ad, sureler, ayrinti);
    if (!ayar.sessiz) kalanYaz(kalanlar);
    return { iptal: false, kod: kalanlar.length || basarisiz ? 1 : 0, sureler, kalanlar, basarisiz: basarisiz || kalanlar.length > 0 };
  }

  // Taslak: planlar yarı boyda, sessiz ve ayrı adla birleşir; ses, son denetim ve teslim tam boy ister.
  if (taslak || boy !== FILM.boy) {
    const kalanlar = kalanlariHesapla({ filmDir, FILM, planlar, asamalar, boy, taslak }),
      cikti = ciktiKlasoru(filmDir),
      dosya = path.join(cikti, FILM.ad + '_taslak.mp4');
    if (!kalanlar.length && !basarisiz) {
      const liste = path.join(cikti, '_taslak.txt');
      fs.writeFileSync(
        liste,
        planlar.map(p => "file '" + planVideosu(filmDir, p).replaceAll('\\', '/').replaceAll("'", "'\\''") + "'").join('\n'),
      );
      const r = await yonetici
        .calistir({
          komut: 'ffmpeg',
          args: ['-y', '-v', 'error', '-f', 'concat', '-safe', '0', '-i', liste, '-c', 'copy', dosya],
          cwd: cikti,
          etiket: 'taslağın birleştirilmesi',
        })
        .catch(e => ({ kod: null, hata: e }));
      fs.rmSync(liste, { force: true });
      if (r.iptal) return { iptal: true };
      if (r.hata || r.kod !== 0) throw hataFirlat('taslağın birleştirilmesi: ' + surecHataOzeti(r));
    }
    sureYaz(filmDir, FILM.ad, sureler, ayrinti);
    if (!ayar.sessiz) {
      tabloYaz(sureler);
      kalanYaz(kalanlar);
      if (!kalanlar.length && !basarisiz) console.log('\nTASLAK (sessiz): ' + dosya);
    }
    return { iptal: false, kod: kalanlar.length || basarisiz ? 1 : 0, sureler, kalanlar, basarisiz };
  }

  // 5. aşama bütün film planlarının (tam boy) güncel olmasını ister.
  yaz(ayar, '\n== 5 ses ==');
  const tumDurumlar = planDurumlari({ filmDir, FILM, planlar: FILM.planlar, asamalar, boy: FILM.boy, taslak: false });
  // Çekim sürerken bir kaynak değiştiyse film eldeki çekimle biter; sonraki koşu o planları yeniler.
  const degisen = new Map();
  if (boy === FILM.boy && !taslak) {
    for (const d of tumDurumlar) {
      if (!buKosuda.has(d.plan.ad)) continue;
      for (const a of ['hesap', 'denetim', 'cekim']) {
        // Kaydın kaynağı değişince denetim 'bekliyor' görünür; kaydın kendisi çekilendir.
        if (d[a].durum !== 'eski' && !(a === 'denetim' && d[a].durum === 'bekliyor')) continue;
        if (!degisen.has(d.plan.ad)) degisen.set(d.plan.ad, d[a].neden);
        d[a] = { ...d[a], durum: 'guncel' };
      }
    }
  }
  if (degisen.size)
    yaz(
      ayar,
      `not: çekim sürerken kaynak değişti (${[...new Set(degisen.values())].slice(0, 2).join('; ')}); film eldeki çekimle bitiyor, sonraki koşu ${degisen.size} planı yeniler`,
    );
  const sesDur = sesDurumu({ filmDir, FILM, asamalar, ad: ayar.ad ?? null, durumlar: tumDurumlar });
  let sesKalan = null;
  if (sesDur.durum === 'bekliyor') {
    sesKalan = sesDur.neden;
    basarisiz = true;
    yaz(ayar, `ses: başlamadı (${sesDur.neden})`);
  } else if (sesDur.durum === 'guncel' && !ayar.zorla) {
    yaz(ayar, 'ses: atlandı (güncel)');
  } else {
    const s = await sesStageCalistir({ filmDir, FILM, asamalar, yonetici, ayar, ad: ayar.ad ?? null });
    if (s.iptal) return { iptal: true };
    sureler.ses += s.ms || 0;
    if (s.hata) {
      sesKalan = s.hata;
      basarisiz = true;
      yaz(ayar, `ses: HATA (${s.hata})`);
      ayrinti.ses.push({ durum: 'hata', ms: s.ms, neden: s.hata });
    } else {
      const guncel = sesOzeti({
        filmDir,
        filmAd: FILM.ad,
        ad: ayar.ad ?? null,
        planlar: FILM.planlar,
        kaynakKlasorleri: stageKaynaklari(asamalar, 'ses'),
      });
      ozetYaz(sesOzetYolu(filmDir, ayar.ad ?? null), {
        asama: 'ses',
        plan: null,
        ozet: guncel.ozet,
        girdiler: guncel.girdiler,
        ek: { dosya: finalVideoYolu(filmDir, FILM, ayar.ad ?? null).adi, sureMs: s.ms },
      });
      yaz(ayar, `ses: bitti (${(s.ms / 1000).toFixed(2)} sn)`);
      ayrinti.ses.push({ durum: 'yapildi', ms: s.ms });
    }
  }

  const kalanlar = kalanlariHesapla({ filmDir, FILM, planlar: istenen, asamalar, boy, taslak, sesKalan }).filter(k => !degisen.has(k.plan));
  if (!sesKalan && kalanlar.length === 0 && !basarisiz && !degisen.size) {
    const sonSes = sesDurumu({ filmDir, FILM, asamalar, ad: ayar.ad ?? null });
    if (sonSes.durum !== 'guncel') kalanlar.push({ asama: 'ses', neden: sonSes.neden || 'güncel değil' });
  }
  const cikis = kalanlar.length > 0 || basarisiz ? 1 : 0;
  sureYaz(filmDir, FILM.ad, sureler, ayrinti);
  if (!ayar.sessiz) {
    tabloYaz(sureler);
    kalanYaz(kalanlar);
    if (!cikis && !taslak) console.log(`\nPaylaşmadan önce: node motor.mjs teslim ${FILM.ad}${ayar.ad ? ` --ad ${ayar.ad}` : ''}`);
  }
  return { iptal: false, kod: cikis, sureler, kalanlar, basarisiz };
}

async function hesapIsi({ filmDir, FILM, planlar, asamalar, yonetici, ayar }) {
  const boy = boyHesapla(ayar, FILM.boy);
  const taslak = Boolean(ayar.taslak);
  const sureler = bosSureler();
  const ayrinti = { hesap: [], denetim: [] };
  let basarisiz = false;

  yaz(ayar, `film: ${FILM.ad} | ${planlar.length} plan`);
  yaz(ayar, '\n== 1+2 hesap ==');
  const h = await hesapCalistir({ filmDir, FILM, planlar, asamalar, yonetici, ayar, sureler, ayrinti });
  if (h.iptal) return { iptal: true };
  basarisiz = basarisiz || h.basarisiz;

  yaz(ayar, '\n== 3 denetim ==');
  const d = await denetimCalistir({ filmDir, FILM, planlar, asamalar, yonetici, ayar, sureler, ayrinti });
  if (d.iptal) return { iptal: true };
  basarisiz = basarisiz || d.basarisiz;

  const kalanlar = kalanlariHesapla({ filmDir, FILM, planlar, asamalar, boy, taslak })
    .map(k => ({ ...k, eksikler: k.eksikler.filter(x => x !== 'çekim') }))
    .filter(k => k.eksikler.length);
  const cikis = kalanlar.length > 0 || basarisiz ? 1 : 0;
  sureYaz(filmDir, FILM.ad, sureler, ayrinti);
  if (!ayar.sessiz) {
    tabloYaz(sureler);
    kalanYaz(kalanlar);
  }
  return { iptal: false, kod: cikis, sureler, kalanlar, basarisiz };
}

// Kartsız önizleme: eskiyen kaydı yeniler, denetimi beklemez (kalan planın kusuru da görülsün), sonra kareleri işlemci çizer.
async function bakIsi({ filmDir, FILM, planlar, asamalar, yonetici, ayar }) {
  const is = { filmDir, FILM, planlar, asamalar, yonetici, ayar: { ...ayar, zorla: false }, sureler: bosSureler(), ayrinti: { hesap: [] } };
  const h = await hesapCalistir(is);
  if (h.iptal) return { iptal: true };
  const { bak } = await import('../3-denetim/bak.mjs');
  const r = await bak({
    klasor: filmDir,
    planlar: ayar.planlar?.length ? planlar.map(p => p.ad) : [],
    video: ayar.video,
    anlar: ayar.anlar,
    yakin: ayar.yakin,
    oda: !ayar.odasiz,
    boy: ayar.boy,
    iptal: () => yonetici.iptal,
  }).catch(e => {
    if (!yonetici.iptal) throw e;
  });
  if (!r) return { iptal: true };
  for (const m of await sigmayan(filmDir)) console.log('! ' + m);
  console.log(
    `önizleme: ${r.kare} kare, ${r.sn.toFixed(1)} sn, ekran kartı kullanılmadı\n  ${path.join(r.klasor, r.dosyalar.length === 1 ? r.dosyalar[0] : '')}${r.dosyalar.length > 1 ? `  (${r.dosyalar.join(' ')})` : ''}`,
  );
  return { iptal: false, kod: h.basarisiz ? 1 : 0 };
}

async function cekIsi({ filmDir, FILM, planlar, asamalar, yonetici, ayar }) {
  const boy = boyHesapla(ayar, FILM.boy);
  const taslak = Boolean(ayar.taslak);

  // Çekimden önce kayıt ve denetim güncel olmalı.  Sıra beklerken bir dosya değişmiş olabilir: eskiyen kayıt burada yenilenir, birkaç saniye sürer.
  const eskiyen = planDurumlari({ filmDir, FILM, planlar, asamalar, boy, taslak }).filter(
    d => d.hesap.durum !== 'guncel' || d.denetim.durum !== 'guncel',
  );
  if (eskiyen.length) {
    const d = eskiyen[0],
      neden = d.hesap.durum !== 'guncel' ? d.hesap.neden : d.denetim.neden;
    console.log(`not: ${eskiyen.map(x => x.plan.ad).join(' ')} kaydı yenileniyor (${neden})`);
    const is = {
      filmDir,
      FILM,
      planlar: eskiyen.map(x => x.plan),
      asamalar,
      yonetici,
      ayar: { ...ayar, zorla: false },
      sureler: bosSureler(),
      ayrinti: { hesap: [], denetim: [] },
    };
    if ((await hesapCalistir(is)).iptal || (await denetimCalistir(is)).iptal) return { iptal: true };
  }
  const hazir = [];
  const engelli = [];
  for (const plan of planlar) {
    const hesap = hesapDurumu({ filmDir, plan, asamalar });
    const denetim = denetimDurumu({ filmDir, plan, asamalar, hesap });
    if (hesap.durum === 'guncel' && denetim.durum === 'guncel') hazir.push(plan);
    else engelli.push(plan.ad);
  }
  const cekilecek = hazir.filter(plan => ayar.zorla || cekimDurumu({ filmDir, FILM, plan, asamalar, boy, taslak }).durum !== 'guncel');

  if (!cekilecek.length) {
    const sureler = bosSureler();
    const kalanlar = engelli.map(ad => ({ plan: ad, eksikler: ['kayıt/denetim'] }));
    sureYaz(filmDir, FILM.ad, sureler, { cek: [] });
    yaz(ayar, 'çekim: yapılacak plan yok (güncel ya da hazır değil)');
    if (!ayar.sessiz) tabloYaz(sureler);
    if (kalanlar.length || !ayar.sessiz) kalanYaz(kalanlar);
    return { iptal: false, kod: engelli.length ? 1 : 0, sureler, kalanlar };
  }

  // Tarayıcı kilidi (MOTOR_KILIT): motor kendisini kilit betiğinin içinden yeniden çağırır.
  if (asamalar.kilit && !ayar.kilitli && !kilitBizdeMi(asamalar.kilit)) {
    const deneme = await sahneDenemesi({ filmDir, planlar: cekilecek, asamalar, yonetici, ayar });
    if (deneme.iptal) return { iptal: true };
    if (!deneme.gecti) return { iptal: false, kod: 1 };
    const icArgs = [asamalar.motorYol, 'cek', filmDir, ...planlar.map(p => p.ad)];
    if (ayar.taslak) icArgs.push('--taslak');
    if (ayar.boy != null) icArgs.push('--boy', String(ayar.boy));
    if (ayar.zorla) icArgs.push('--zorla');
    if (ayar.sessiz) icArgs.push('--sessiz');
    icArgs.push('--kilitli');
    const r = await kilitliCalistir({
      asamalar,
      program: asamalar.cekim.komut,
      args: icArgs,
      cwd: asamalar.kok,
      yonetici,
      etiket: 'çekim (kilitli motor)',
    });
    if (yonetici.iptal || r.iptal) return { iptal: true };
    if (r.hata) throw r.hata;
    return { iptal: false, kod: r.kod ?? 1 };
  }

  const sureler = bosSureler();
  const ayrinti = { cek: [] };
  yaz(ayar, `film: ${FILM.ad} | ${cekilecek.length} plan çekilecek | boy ${boy}${taslak ? ' (taslak)' : ''}`);
  const c = await cekStageCalistir({
    filmDir,
    FILM,
    planlar: cekilecek,
    asamalar,
    yonetici,
    ayar,
    boy,
    taslak,
    sureler,
    ayrinti,
  });
  if (c.iptal) return { iptal: true };
  const kalanlar = cekilecek.filter(p => !c.basarili.has(p.ad)).map(p => ({ plan: p.ad, eksikler: ['çekim'] }));
  for (const ad of engelli) kalanlar.push({ plan: ad, eksikler: ['kayıt/denetim'] });
  const cikis = kalanlar.length > 0 || c.basarisiz ? 1 : 0;
  sureYaz(filmDir, FILM.ad, sureler, ayrinti);
  if (!ayar.sessiz) {
    tabloYaz(sureler);
    kalanYaz(kalanlar);
  }
  return { iptal: false, kod: cikis, sureler, kalanlar, basarisiz: c.basarisiz };
}

async function sesIsi({ filmDir, FILM, asamalar, yonetici, ayar }) {
  const sureler = bosSureler();
  const durumlar = planDurumlari({
    filmDir,
    FILM,
    planlar: FILM.planlar,
    asamalar,
    boy: FILM.boy,
    taslak: false,
  });
  const sesDur = sesDurumu({ filmDir, FILM, asamalar, ad: ayar.ad ?? null, durumlar });
  if (sesDur.durum === 'bekliyor') {
    // Görüntüsü eksik filmde de ses yazılır ve dinlenir: yalnız karışım yapılır, film birleştirilmez.
    const r = await yonetici.calistir({
      komut: asamalar.karistir.komut,
      args: asamalar.karistir.args(filmDir),
      cwd: asamalar.kok,
      etiket: 'ses karıştır',
    });
    if (yonetici.iptal || r.iptal) return { iptal: true };
    sureler.ses = r.ms || 0;
    const olmadi = r.kod !== 0 || r.hata;
    yaz(
      ayar,
      olmadi ? 'ses: HATA (karışım yapılamadı)' : `ses: yalnız karışım hazır, cikti/ses.wav; film birleştirilmedi (${sesDur.neden})`,
    );
    sureYaz(filmDir, FILM.ad, sureler, { ses: [{ durum: olmadi ? 'hata' : 'karışım', ms: r.ms }] });
    return { iptal: false, kod: olmadi ? 1 : 0, sureler, kalanlar: olmadi ? [{ asama: 'ses', neden: 'karışım yapılamadı' }] : [] };
  }
  if (sesDur.durum === 'guncel' && !ayar.zorla) {
    yaz(ayar, '[ses] atlandı (güncel)');
    sureYaz(filmDir, FILM.ad, sureler, { ses: [] });
    if (!ayar.sessiz) tabloYaz(sureler);
    return { iptal: false, kod: 0, sureler, kalanlar: [] };
  }

  yaz(ayar, `film: ${FILM.ad} | 5. aşama`);
  const s = await sesStageCalistir({ filmDir, FILM, asamalar, yonetici, ayar, ad: ayar.ad ?? null });
  if (s.iptal) return { iptal: true };
  sureler.ses = s.ms || 0;
  let kalanlar = [];
  if (s.hata) {
    kalanlar = [{ asama: 'ses', neden: s.hata }];
    yaz(ayar, `ses: HATA (${s.hata})`);
  } else {
    const guncel = sesOzeti({
      filmDir,
      filmAd: FILM.ad,
      ad: ayar.ad ?? null,
      planlar: FILM.planlar,
      kaynakKlasorleri: stageKaynaklari(asamalar, 'ses'),
    });
    ozetYaz(sesOzetYolu(filmDir, ayar.ad ?? null), {
      asama: 'ses',
      plan: null,
      ozet: guncel.ozet,
      girdiler: guncel.girdiler,
      ek: { dosya: finalVideoYolu(filmDir, FILM, ayar.ad ?? null).adi, sureMs: s.ms },
    });
    yaz(ayar, `ses: bitti (${(s.ms / 1000).toFixed(2)} sn)`);
  }
  sureYaz(filmDir, FILM.ad, sureler, {
    ses: [{ durum: s.hata ? 'hata' : 'yapildi', ms: s.ms, ...(s.hata ? { neden: s.hata } : {}) }],
  });
  if (!ayar.sessiz) {
    tabloYaz(sureler);
    kalanYaz(kalanlar);
  }
  return { iptal: false, kod: kalanlar.length ? 1 : 0, sureler, kalanlar };
}

// Film yalnız sürüm adıyla birleştirildiyse (--ad r4) durum en yeni sürüme bakar.
function sonSurum(filmDir, FILM) {
  if (dosyaDoluMu(finalVideoYolu(filmDir, FILM, null).yol)) return null;
  const klasor = ciktiKlasoru(filmDir),
    bas = `${FILM.ad}_`;
  const surumler = !fs.existsSync(klasor)
    ? []
    : fs
        .readdirSync(klasor)
        .filter(d => d.startsWith(bas) && d.endsWith('.mp4'))
        .map(d => d.slice(bas.length, -4))
        .filter(ad => fs.existsSync(sesOzetYolu(filmDir, ad)))
        .sort((x, y) => fs.statSync(sesOzetYolu(filmDir, x)).mtimeMs - fs.statSync(sesOzetYolu(filmDir, y)).mtimeMs);
  return surumler.at(-1) ?? null;
}

async function durumIsi({ filmDir, FILM, planlar, asamalar, ayar }) {
  const boy = boyHesapla(ayar, FILM.boy);
  const taslak = Boolean(ayar.taslak);
  const durumlar = planDurumlari({ filmDir, FILM, planlar, asamalar, boy, taslak });
  const ses = sesDurumu({ filmDir, FILM, asamalar, ad: ayar.ad ?? sonSurum(filmDir, FILM) });

  const satirlar = [['PLAN', 'KAYIT', 'DENETİM', 'ÇEKİM', 'NEDEN']];
  for (const d of durumlar) {
    const nedenler = [];
    if (d.hesap.durum !== 'guncel') nedenler.push(`kayıt: ${d.hesap.neden}`);
    if (d.denetim.durum !== 'guncel') nedenler.push(`denetim: ${d.denetim.neden}`);
    if (d.cekim.durum !== 'guncel') nedenler.push(`çekim: ${d.cekim.neden}`);
    satirlar.push([
      d.plan.ad,
      DURUM_ETIKET[d.hesap.durum],
      DURUM_ETIKET[d.denetim.durum],
      DURUM_ETIKET[d.cekim.durum],
      nedenler.length ? nedenler.join('; ') : '-',
    ]);
  }
  const genislikler = satirlar[0].map((_, i) => Math.max(...satirlar.map(s => s[i].length)));
  console.log(`film: ${FILM.ad} | ${planlar.length} plan | boy ${boy}${taslak ? ' (taslak)' : ''}`);
  for (const s of satirlar) {
    console.log(s.map((x, i) => (i === s.length - 1 ? x : x.padEnd(genislikler[i]))).join(' | '));
  }
  console.log(`SES: ${DURUM_ETIKET[ses.durum]}${ses.neden ? ' — ' + ses.neden : ''}`);
  const eksik =
    durumlar.some(d => d.hesap.durum !== 'guncel' || d.denetim.durum !== 'guncel' || d.cekim.durum !== 'guncel') || ses.durum !== 'guncel';
  console.log(eksik ? 'SONUÇ: EKSİK VAR' : 'SONUÇ: TÜMÜ GÜNCEL');
  return { iptal: false, kod: 0 };
}

// Teslim kapısı: geçen film releases/ altına konur.  Kapı bitmiş dosyaya bakar, hiçbir şeyi yeniden yapmaz.
// Sözler: senaryo (vo/lines.json) ile seslendirmesi (vo/takes) -> satır satır ses, kelime zamanı -> veri/soz.json.
// Seslendirme kota yer: motor onu kendiliğinden başlatmaz, eksikse komutunu söyler.
async function sozIsi({ filmDir, asamalar, yonetici, ayar }) {
  const vo = path.join(filmDir, 'vo'),
    liste = path.join(vo, 'lines.json'),
    kisa = y => path.relative(asamalar.kok, y).replaceAll('\\', '/');
  if (!dosyaDoluMu(liste)) throw hataFirlat(`senaryo yok: ${liste}. Biçimi README'de, "Ses"`);
  // Bir kayıt ya tek kişidir { id, who, tts, lines } ya karşılıklı konuşma { id, konusma: [{ who, tts, lines }, ...] }.  "atla" yazılan satır o kayıttan alınmaz: daha iyisi başka kayıttadır.
  let T;
  try {
    T = JSON.parse(fs.readFileSync(liste, 'utf8'))
      .map(t => ({ ...t, parca: (t.konusma ?? [t]).map(p => ({ ...p, lines: (p.lines ?? []).filter(l => l.script?.trim()) })) }))
      .filter(t => t.parca.some(p => p.lines.some(l => !l.atla)));
  } catch (e) {
    throw hataFirlat(`vo/lines.json okunamadı: ${e.message}`);
  }
  const kimsiz = T.find(t => t.parca.some(p => !p.who));
  if (kimsiz) throw hataFirlat(`vo/lines.json: ${kimsiz.id} kaydında konuşanı yazılmamış parça var ("who")`);
  const satirlar = T.flatMap(t =>
    t.parca.flatMap(p => p.lines.filter(l => !l.atla).map(l => ({ kim: p.who, n: String(l.n), ad: l.ad ?? 's' + l.n, metin: l.script }))),
  ).sort((a, b) => parseFloat(a.n) - parseFloat(b.n) || a.n.localeCompare(b.n));
  for (const alan of ['n', 'ad']) {
    const iki = satirlar.find((l, i) => satirlar.findIndex(m => m[alan] === l[alan]) !== i);
    if (iki) throw hataFirlat(`vo/lines.json: iki satırda aynı ${alan}: ${iki[alan]}`);
  }
  const adsiz = satirlar.find(l => !/^[A-Za-z_]\w*$/.test(l.ad));
  if (adsiz) throw hataFirlat(`vo/lines.json: söz adı harf, rakam ve alt çizgiden oluşur, harfle başlar: ${adsiz.ad}`);
  const eksik = T.filter(
    t => !['mp3', 'wav', 'm4a', 'ogg', 'flac'].some(u => dosyaDoluMu(path.join(vo, 'takes', `${t.id}_t${t.take ?? 1}.${u}`))),
  );
  if (eksik.length) {
    console.log(
      `seslendirilmemiş: ${eksik.map(t => `${t.id}_t${t.take ?? 1}`).join(' ')} (${eksik.reduce((n, t) => n + t.parca.reduce((m, p) => m + (p.tts?.length ?? 0), 0), 0)} karakter)\n  kendi sesin:   satırları sırayla, aralarında dur, tek kayıtta oku; ${kisa(path.join(vo, 'takes'))}/<kayıt>_t1.mp3 (wav, m4a da olur)\n  yapay ses:     node tools/seslendir.mjs ${ayar.film ?? kisa(filmDir)}      (isteğe bağlı, kendi ElevenLabs hesabınla)\n  sessiz deneme: node tools/mirilti.mjs ${ayar.film ?? kisa(filmDir)}      (hesap istemez: mırıltı ses, ağız ve altyazı hazır)`,
    );
    return { iptal: false, kod: 1 };
  }
  const kos = async (komut, args, etiket) => {
    const r = await yonetici.calistir({ komut, args, cwd: asamalar.kok, etiket }).catch(e => ({ kod: null, hata: e }));
    if (r.iptal || yonetici.iptal) return false;
    if (r.hata || r.kod !== 0) throw hataFirlat(`${etiket}: ${surecHataOzeti(r)}`);
    return true;
  };
  if (!(await kos(python()[0], [...python().slice(1), path.join(asamalar.kok, '5-ses', 'sozler.py'), filmDir], 'sözlerin kesilmesi')))
    return { iptal: true };
  const rapor = JSON.parse(fs.readFileSync(path.join(vo, 'rapor.json'), 'utf8')),
    yok = new Set(rapor.filter(r => r.sorun === 'seste bulunamadı').map(r => r.n)),
    alinan = satirlar.filter(l => !yok.has(l.n));
  if (
    alinan.length &&
    !(await kos(
      process.execPath,
      [path.join(asamalar.kok, '5-ses', 'soz.mjs'), filmDir, filmDir, ...alinan.map(l => `${l.n}=${l.ad}`)],
      'sözlerin filme alınması',
    ))
  )
    return { iptal: true };
  for (const r of rapor.filter(x => x.sorun))
    console.log(
      `${yok.has(r.n) ? '✗' : '·'} ${r.n}. ${r.kim}, ${r.sorun}\n      senaryo: ${r.metin}${r.duyulan ? `\n      duyulan: ${r.duyulan}` : ''}`,
    );
  if (rapor.some(x => x.sorun))
    console.log(
      'Bu satırları dinle.  Bozuksa yalnız o kaydı yeniden al (<kayıt>_t2.mp3), lines.json\'da ona "take": 2 yaz.  Tek satır için: küçük bir kayıt daha ekle, eskisindeki satıra "atla": 1 yaz.',
    );
  const S = JSON.parse(fs.readFileSync(path.join(filmDir, 'veri', 'soz.json'), 'utf8')),
    js = path.join(filmDir, 'satirlar.js'),
    yazili = fs.existsSync(js) ? fs.readFileSync(js, 'utf8') : '',
    yeni = alinan.filter(l => !new RegExp(`SOZ\\.${l.ad}\\b`).test(yazili));
  let t = 0.5;
  const taslak = yeni.map(l => {
    const y = `  ${l.ad}: { ...SOZ.${l.ad}, bas: ${t.toFixed(2)} },      // ${l.kim}: ${l.metin}`;
    t += S[l.ad].sure + 0.25;
    return y;
  });
  if (taslak.length) console.log(`\nsatirlar.js'e (art arda dizildi, yerlerini kurguya göre değiştir):\n${taslak.join('\n')}`);
  console.log(`\n${alinan.length} söz filmde: veri/soz.json, ses/.  Duyulanların tamamı: ${kisa(path.join(vo, 'rapor.md'))}`);
  return { iptal: false, kod: yok.size ? 1 : 0 };
}

// Orijinalle yan yana: bitmiş film ile kartsız önizlemenin videosundan (bak <ad> --video) hangisi yeniyse o; --ad r1 o sürümü seçer.
async function yanIsi({ filmDir, FILM, planlar, ayar }) {
  const bitmis = finalVideoYolu(filmDir, FILM, ayar.ad ?? sonSurum(filmDir, FILM)).yol,
    onizleme = path.join(ciktiKlasoru(filmDir), 'bak', `${FILM.ad}.mp4`);
  const dosya = [bitmis, ...(ayar.ad ? [] : [onizleme])]
    .filter(dosyaDoluMu)
    .sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs)[0];
  if (!dosya)
    throw hataFirlat(
      `yan yana koyacak film yok: ${bitmis}. Önce: node motor.mjs film ${FILM.ad}  (kartsız: node motor.mjs bak ${FILM.ad} --video)`,
    );
  const { yanYana } = await import('./yan.mjs');
  console.log(`bizimki: ${path.relative(filmDir, dosya)}`);
  await yanYana({ klasor: filmDir, FILM, planlar, dosya });
  return { iptal: false, kod: 0 };
}

async function teslimIsi({ filmDir, FILM, asamalar, ayar }) {
  const surum = ayar.ad ?? sonSurum(filmDir, FILM),
    dosya = finalVideoYolu(filmDir, FILM, surum).yol;
  if (!dosyaDoluMu(dosya)) throw hataFirlat(`bitmiş film yok: ${dosya}. Önce: node motor.mjs film ${FILM.ad}`);
  const eski = planDurumlari({ filmDir, FILM, planlar: FILM.planlar, asamalar, boy: FILM.boy, taslak: false })
    .filter(d => [d.hesap, d.denetim, d.cekim].some(x => x.durum !== 'guncel'))
    .map(d => d.plan.ad);
  const { kapi, koy } = await import('./teslim.mjs');
  const r = await kapi({
    klasor: filmDir,
    FILM,
    dosya,
    guncelDegil: eski.length ? [`dosyadan sonra değişen plan: ${eski.join(' ')} (node motor.mjs film ${FILM.ad})`] : [],
  });
  console.log(`teslim kapısı: ${path.basename(dosya)}`);
  for (const m of r.maddeler) console.log(`  ${m.gecti ? 'geçti ' : 'KALDI '} ${m.ad.padEnd(11)} ${m.not}`);
  if (!r.gecti) {
    console.log(
      `TESLİM EDİLMEDİ: ${r.maddeler
        .filter(m => !m.gecti)
        .map(m => m.ad)
        .join(', ')}.  Ölçüler README'de, Komutlar başlığında`,
    );
    return { iptal: false, kod: 1 };
  }
  const k = koy({ FILM, dosya, surum, sonuc: r, klasor: filmDir });
  console.log(k.vardi ? `bu dosya zaten teslim edilmiş: ${k.yol}` : `TESLİM EDİLDİ: ${k.yol}`);
  return { iptal: false, kod: 0 };
}

function dosyaSayisi(klasor) {
  let n = 0;
  const gez = d => {
    for (const g of fs.readdirSync(d, { withFileTypes: true })) {
      if (g.isDirectory()) gez(path.join(d, g.name));
      else if (g.isFile()) n++;
    }
  };
  if (fs.existsSync(klasor)) gez(klasor);
  return n;
}

function yeniIsi({ ad, asamalar, ayar }) {
  const hedef = yeniHedefCoz(ad, asamalar);
  const sablon = path.resolve(asamalar.sablonDir);
  if (!fs.existsSync(sablon) || !fs.statSync(sablon).isDirectory()) {
    throw hataFirlat('şablon klasörü bulunamadı: ' + sablon);
  }
  if (fs.existsSync(hedef)) throw hataFirlat(`film klasörü zaten var, üstüne yazılmadı: ${hedef}`);
  if (ayar.disk) {
    const orada = path.join(path.resolve(diskSina(ayar.disk)), path.basename(hedef));
    if (fs.existsSync(orada) && fs.readdirSync(orada).length)
      throw hataFirlat(`--disk: ${orada} dolu; içindekilerin üstüne yazılmasın diye film açılmadı`);
  }
  fs.mkdirSync(path.dirname(hedef), { recursive: true });
  const gecici = path.join(path.dirname(hedef), `.yeni-${path.basename(hedef)}-${process.pid}-${Date.now()}`);
  try {
    fs.mkdirSync(gecici, { recursive: true });
    fs.cpSync(sablon, gecici, { recursive: true, force: false, errorOnExist: true, preserveTimestamps: true });
    const filmJs = path.join(gecici, 'film.js'); // filmin adı klasörün adıdır
    if (fs.existsSync(filmJs))
      fs.writeFileSync(
        filmJs,
        fs.readFileSync(filmJs, 'utf8').replace(/\bad: 'sablon'/, () => `ad: '${path.basename(hedef).replaceAll("'", "\\'")}'`),
      );
    if (ayar.disk) fs.writeFileSync(path.join(gecici, DISK), ayar.disk + '\n');
    fs.renameSync(gecici, hedef);
  } catch (e) {
    try {
      fs.rmSync(gecici, { recursive: true, force: true });
    } catch {}
    throw hataFirlat(`yeni film açılamadı: ${hataMetni(e)}`);
  }
  const sayi = dosyaSayisi(hedef);
  yaz(ayar, `YENİ FİLM: ${hedef} (${sayi} dosya)${ayar.disk ? `, videoları ${ciktiKlasoru(hedef)}` : ''}`);
  return { iptal: false, kod: 0, hedef, dosyaSayisi: sayi };
}

// --- Ana giriş --------------------------------------------------------------------

export async function motorCalistir(ayar = {}, ortam = {}) {
  const yonetici = ortam.yonetici ?? new SurecYonetici();
  const asamalar = ayar.asamalar ?? varsayilanAsamalar();
  const is = ayar.is;
  if (!is) throw hataFirlat('İş adı gerekli (yeni, soz, bak, hesap, film, cek, ses, yan, teslim, durum)');

  if (is === 'yeni') {
    if (!ayar.film) throw hataFirlat('Kullanım: node motor.mjs yeni <film adı>');
    if (ayar.planlar?.length) throw hataFirlat('yeni işi plan adı almaz');
    return yeniIsi({ ad: ayar.film, asamalar, ayar });
  }

  if (!ayar.film) throw hataFirlat(`Kullanım: node motor.mjs ${is} <film> [plan ...]`);
  const filmDir = filmKlasoruCoz(ayar.film, asamalar);
  if (!fs.existsSync(filmDir))
    throw hataFirlat(
      `'${ayar.film}' diye bir film yok. Olanlar: ${filmAdlari(asamalar).join(', ') || 'henüz yok'}. Yenisi: node motor.mjs yeni ${ayar.film}`,
    );
  const FILM = await filmYukle(filmDir);
  if (FILM.ad !== path.basename(filmDir))
    yaz(ayar, `uyarı: film.js'te ad '${FILM.ad}', klasör '${path.basename(filmDir)}'; bitmiş dosya film.js'teki adı alır`);
  Object.defineProperty(FILM, 'yaziOzeti', { value: await yaziOzetleri({ filmDir, FILM }) }); // plan plan, o aralıkta görünen yazı
  const istenen = ayar.planlar ?? [];

  if (is === 'ses') {
    if (istenen.length) throw hataFirlat('ses işi bütün filme çalışır; plan adı almaz');
    return sesIsi({ filmDir, FILM, asamalar, yonetici, ayar });
  }

  if (is === 'soz') {
    if (istenen.length) throw hataFirlat('soz işi plan adı almaz');
    return sozIsi({ filmDir, asamalar, yonetici, ayar });
  }

  const planlar = planlariSec(FILM, istenen);
  if (['film', 'hesap', 'cek'].includes(is) && donukMu(filmDir) && !ayar.zorla)
    throw hataFirlat(
      `${FILM.ad} donuk (${DONUK}): onaylanan film yeniden çekilmez.  Bilerek yenilemek için: node motor.mjs cek ${FILM.ad} <plan ...> --zorla`,
    );
  if (is === 'film') return filmIsi({ filmDir, FILM, planlar, asamalar, yonetici, ayar });
  if (['hesap', 'bak', 'cek'].includes(is)) kendiPlanlari(planlar, is);
  if (is === 'hesap') return hesapIsi({ filmDir, FILM, planlar, asamalar, yonetici, ayar });
  if (is === 'bak') return bakIsi({ filmDir, FILM, planlar, asamalar, yonetici, ayar });
  if (is === 'cek') return cekIsi({ filmDir, FILM, planlar, asamalar, yonetici, ayar });
  if (is === 'durum') return durumIsi({ filmDir, FILM, planlar, asamalar, yonetici, ayar });
  if (is === 'yan') return yanIsi({ filmDir, FILM, planlar, ayar });
  if (is === 'teslim') return teslimIsi({ filmDir, FILM, asamalar, ayar });
  throw hataFirlat(`Bilinmeyen iş: ${is}`);
}

export { SurecYonetici };
