#!/usr/bin/env node
// Tek komut: node motor.mjs <iş> <film> [plan ...]
// İşler: yeni, soz (sözleri filme al), bak (kartsız önizleme), hesap (1-3), film (1-5), cek (4), ses (5), yan (referansla yan yana), teslim (bitmiş filmin ölçüleri), karakter (bir modeli tanır), durum.
// Güncel olan plan/aşama atlanır; süreler cikti/sure.json'a yazılır, sonda tek tablo basılır.
// Aynı kartı birden çok iş paylaşıyorsa MOTOR_KILIT ile sıraya girer (--kilitli iç kullanım içindir).

import { asamalariYukle } from './ortak/asamalar.mjs';
import { motorCalistir, filmAdlari, SurecYonetici } from './ortak/isler.mjs';

const ISLER = new Set(['yeni', 'soz', 'bak', 'hesap', 'film', 'cek', 'ses', 'yan', 'teslim', 'karakter', 'durum']);
const AD_DESENI = /^[A-Za-z0-9._-]+$/;

function kullanim(filmler = []) {
  return [
    '',
    '  Motor: kodla film',
    '',
    '  node motor.mjs yeni  <ad>             şablondan yeni film açar',
    '  node motor.mjs soz   <ad>             seslendirilmiş sözleri keser, kelime zamanlarını çıkarır, filme alır',
    '  node motor.mjs bak   <ad> [plan ...]  hareketi hemen gösterir: kart istemez, saniyeler sürer',
    '  node motor.mjs hesap <ad> [plan ...]  oyun, fizik, denetim: kart istemez, saniyeler sürer',
    '  node motor.mjs film  <ad>             baştan sona; değişmeyeni atlar',
    '  node motor.mjs cek   <ad> [plan ...]  çizim: kart sırasına girer',
    '  node motor.mjs ses   <ad>             ses, birleştirme, son denetim',
    '  node motor.mjs yan   <ad> [plan ...]  referans kliple yan yana (orijinal/klip.mp4): video ve plan plan şerit',
    '  node motor.mjs teslim <ad>            filmin ölçülerini bitmiş dosyada arar; geçerse releases/ altına koyar',
    '  node motor.mjs karakter <AD>          models/<AD>.vrm: bedeni, yüzü, malzemeleri; eksik bir şey varsa söyler',
    '  node motor.mjs durum <ad>             hangi plan güncel, değilse neden',
    '',
    '  bak için:  --video (bütün film, sesiyle)   --an 1.2,1.5 (yalnız bu anlar)   --yakin ada (yüzüne yakından)   --odasiz (kareli yer)',
    '  --ad r1    bitmiş dosyanın adı <ad>_r1.mp4 olur',
    '  --disk E:/cikti   yalnız yeni: filmin videoları o diskteki <ad>/ klasörüne yazılır (ortak/yer.mjs)',
    '  --taslak   yarı boyda, bulanıksız ve sessiz hızlı çekim: cikti/<ad>_taslak.mp4',
    "  --boy N    film.js'teki yükseklik yerine N",
    '  --zorla    güncel olanı da yeniden yapar',
    '  --sessiz   özet ve tablo yazmaz',
    '',
    ...(filmler.length ? ['  Filmler: ' + filmler.join(', '), ''] : []),
  ].join('\n');
}

function argumanCoz(argv) {
  const ayar = {
    is: null,
    film: null,
    planlar: [],
    taslak: false,
    boy: null,
    ad: null,
    zorla: false,
    kilitli: false,
    sessiz: false,
    yardim: false,
    video: false,
    anlar: null,
    yakin: null,
    odasiz: false,
    disk: null,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const deger = secenek => {
      if (a.startsWith(secenek + '=')) return a.slice(secenek.length + 1);
      if (i + 1 >= argv.length) throw new Error(`${secenek} bir değer istiyor`);
      return argv[++i];
    };
    if (a === '--yardim' || a === '-h' || a === '--help') {
      ayar.yardim = true;
      continue;
    }
    if (a === '--taslak') {
      ayar.taslak = true;
      continue;
    }
    if (a === '--zorla') {
      ayar.zorla = true;
      continue;
    }
    if (a === '--kilitli') {
      ayar.kilitli = true;
      continue;
    }
    if (a === '--sessiz') {
      ayar.sessiz = true;
      continue;
    }
    if (a === '--video') {
      ayar.video = true;
      continue;
    }
    if (a === '--odasiz') {
      ayar.odasiz = true;
      continue;
    }
    if (a === '--yakin' || a.startsWith('--yakin=')) {
      ayar.yakin = deger('--yakin');
      continue;
    }
    if (a === '--an' || a.startsWith('--an=')) {
      ayar.anlar = deger('--an').split(',').map(Number);
      if (ayar.anlar.some(t => !Number.isFinite(t))) throw new Error('--an sayı ister: --an 1.2,1.5');
      continue;
    }
    if (a === '--boy' || a.startsWith('--boy=')) {
      const v = Number(deger('--boy'));
      if (!Number.isInteger(v) || v <= 0) throw new Error('--boy pozitif tam sayı olmalı');
      ayar.boy = v;
      continue;
    }
    if (a === '--ad' || a.startsWith('--ad=')) {
      const v = deger('--ad');
      if (!AD_DESENI.test(v)) throw new Error(`--ad dosya adı için güvenli değil: ${v}`);
      ayar.ad = v;
      continue;
    }
    if (a === '--disk' || a.startsWith('--disk=')) {
      ayar.disk = deger('--disk');
      continue;
    }
    if (a.startsWith('-')) throw new Error('Bilinmeyen seçenek: ' + a);
    if (!ayar.is) ayar.is = a;
    else if (!ayar.film) ayar.film = a;
    else ayar.planlar.push(a);
  }
  if (ayar.yardim) return ayar;
  if (!ayar.is) return { ...ayar, yardim: true };
  if (!ISLER.has(ayar.is)) throw new Error(`Bilinmeyen iş: ${ayar.is} (${[...ISLER].join(', ')})`);
  if (!ayar.film)
    throw new Error(
      ayar.is === 'karakter'
        ? 'Kullanım: node motor.mjs karakter <AD>      (models/<AD>.vrm)'
        : `Kullanım: node motor.mjs ${ayar.is} <film> [plan ...]`,
    );
  if (ayar.is !== 'bak' && (ayar.video || ayar.anlar || ayar.yakin || ayar.odasiz))
    throw new Error('--video, --an, --yakin ve --odasiz yalnız bak işinde');
  if (ayar.is !== 'yeni' && ayar.disk)
    throw new Error('--disk yalnız yeni işinde; var olan filmde klasörüne _disk.txt yaz (ortak/yer.mjs)');
  if (ayar.is === 'yeni' && ayar.planlar.length) throw new Error('yeni işi plan adı almaz');
  if (['soz', 'ses', 'teslim', 'karakter'].includes(ayar.is) && ayar.planlar.length)
    throw new Error(`${ayar.is} işi bütün filme çalışır; plan adı almaz`);
  return ayar;
}

const yonetici = new SurecYonetici();
let kesildi = false;
const sinyalVer = ad => {
  if (kesildi) {
    // İkinci basış: hemen çık; yine yalnız kendi çocuklarımızı kapatırız.
    yonetici.zorlaKapat();
    process.exit(130);
  }
  kesildi = true;
  console.error(`\n${ad}: alt süreçler kapatılıyor... (ikinci kez kesmek için tekrar bas)`);
  yonetici.iptalEt();
};
process.on('SIGINT', () => sinyalVer('SIGINT'));
process.on('SIGTERM', () => sinyalVer('SIGTERM'));

try {
  const ayar = argumanCoz(process.argv.slice(2));
  if (process.env.MOTOR_KILITLI === '1') ayar.kilitli = true;
  if (process.env.MOTOR_SESSIZ === '1') ayar.sessiz = true;
  const asamalar = await asamalariYukle();
  if (ayar.is === 'karakter') {
    const { tanit } = await import('./ortak/tanit.mjs');
    process.exit(await tanit(ayar.film));
  }
  if (ayar.yardim) {
    console.log(kullanim(filmAdlari(asamalar)));
  } else {
    const sonuc = await motorCalistir({ ...ayar, asamalar }, { yonetici });
    if (kesildi || sonuc?.iptal) process.exitCode = 130;
    else if (sonuc?.kod) process.exitCode = sonuc.kod;
  }
} catch (e) {
  console.error('HATA:', e instanceof Error ? e.message : String(e));
  process.exitCode = kesildi ? 130 : 1;
}
