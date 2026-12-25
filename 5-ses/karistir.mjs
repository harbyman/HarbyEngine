// Film sesini ses.mjs/SES tarifinden 48 kHz stereo 32 bit float olarak karıştırır.
// Kaynakları ffmpeg ile çözer, örnek hassasiyetinde Node'da yerleştirir; kazanç eğrisi,
// eşit güç pan, fade ve ileri bakışlı kısma uygular. Tek sabit kazançla hedef LUFS'a
// getirir, 4x yukarı örneklemeli alimiter ile gerçek tepeyi sınırlar ve yeniden ölçer.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ciktiKlasoru } from '../ortak/yer.mjs';
import {
  SR,
  hata,
  sayiMi,
  sayiKontrol,
  bilinmeyenAlanKontrol,
  dosyaKontrol,
  ffmpeg,
  ffmpegHam,
  ffprobeJson,
  modulYukle,
  filmToplamSure,
  sesOlc,
} from './ortak.mjs';
import { kapiUygula, odaUygula, odaKuyrugu, genislikUygula, tepeyeGetir, sozFarki } from './mekan.mjs';
const SES_ALANLARI = ['hedef', 'kanallar'];
const HEDEF_ALANLARI = ['lufs', 'tepe'];
const KANAL_ALANLARI = [
  'ad',
  'dosya',
  'bas',
  'al',
  'kazanc',
  'fade',
  'pan',
  'filtre',
  'kis',
  'vur',
  'kapi',
  'oda',
  'genislik',
  'tepe',
  'soz',
];
const ODA_ALANLARI = ['sure', 'koyu', 'islak'];
const VUR_ALANLARI = ['t', 'kazanc', 'pan'];
const KIS_ALANLARI = ['kim', 'dB', 'in', 'cik'];

const LIMIT_GUVENLIK_DB = 0.35;
const ETKIN_ESIK = 1e-4;
const BOSLUK_BIRLESTIR_SN = 0.03;
const ONBELLEK_SINIRI = 256 * 1024 * 1024;
const VARSAYILAN_HIT = Object.freeze({ t: 0, kazanc: { tip: 'sabit', db: 0 }, pan: null });

function filmKoku(film, cikti, ses) {
  if (typeof film === 'string') return path.resolve(film);
  for (const alan of ['dizin', 'klasor', 'kok', '__dizin']) {
    if (typeof film?.[alan] === 'string') return path.resolve(film[alan]);
  }
  for (const alan of ['dizin', 'klasor', 'kok']) {
    if (typeof ses?.[alan] === 'string') return path.resolve(ses[alan]);
  }
  if (typeof cikti === 'string') {
    const klasor = path.dirname(path.resolve(cikti));
    return path.basename(klasor).toLowerCase() === 'cikti' ? path.dirname(klasor) : klasor;
  }
  return process.cwd();
}

function hedefHazirla(ham) {
  const hedef = ham ?? {};
  bilinmeyenAlanKontrol(hedef, HEDEF_ALANLARI, 'SES.hedef');
  const lufs = hedef.lufs ?? -14;
  const tepe = hedef.tepe ?? -1;
  sayiKontrol(lufs, 'hedef.lufs', { min: -70, max: 0 });
  sayiKontrol(tepe, 'hedef.tepe', { min: -23, max: 0 });
  return { lufs, tepe };
}

function kazancHazirla(ham, yer) {
  const deger = ham ?? 0;
  if (sayiMi(deger)) return { tip: 'sabit', db: deger };
  if (!Array.isArray(deger) || deger.length === 0) {
    throw hata(`${yer} ya dB sayısı ya da [[t, dB], ...] eğrisi olmalı`);
  }
  const noktalar = [];
  let onceki = -Infinity;
  for (const [i, nokta] of deger.entries()) {
    if (!Array.isArray(nokta) || nokta.length !== 2) throw hata(`${yer}[${i}] [t, dB] olmalı`);
    const [t, db] = nokta;
    sayiKontrol(t, `${yer}[${i}].t`, { min: 0 });
    sayiKontrol(db, `${yer}[${i}].dB`);
    if (t <= onceki) throw hata(`${yer} noktaları artan zamanda olmalı (${i}. nokta)`);
    onceki = t;
    noktalar.push([t, db]);
  }
  return { tip: 'egri', noktalar };
}

function fadeHazirla(ham, yer) {
  if (ham == null) return [0, 0];
  if (!Array.isArray(ham) || ham.length !== 2) throw hata(`${yer} [giriş, çıkış] olmalı`);
  sayiKontrol(ham[0], `${yer}[0]`, { min: 0 });
  sayiKontrol(ham[1], `${yer}[1]`, { min: 0 });
  return [ham[0], ham[1]];
}

function panHazirla(ham, yer) {
  if (ham == null) return null;
  return sayiKontrol(ham, yer, { min: -1, max: 1 });
}

function kisHazirla(ham, yer) {
  if (ham == null) return null;
  bilinmeyenAlanKontrol(ham, KIS_ALANLARI, yer);
  if (!Array.isArray(ham.kim) || ham.kim.length === 0) throw hata(`${yer}.kim boş olamaz`);
  for (const [i, ad] of ham.kim.entries()) {
    if (typeof ad !== 'string' || !ad.trim()) throw hata(`${yer}.kim[${i}] kanal adı olmalı`);
  }
  sayiKontrol(ham.dB, `${yer}.dB`, { min: -120, max: 0 });
  const giris = ham.in ?? 0.04;
  const cikis = ham.cik ?? 0.15;
  sayiKontrol(giris, `${yer}.in`, { min: 0 });
  sayiKontrol(cikis, `${yer}.cik`, { min: 0 });
  return { kim: [...ham.kim], dB: ham.dB, in: giris, cik: cikis };
}

// Sayı ya da artan zamanlı [[t, değer], ...] eğrisi (kapi, oda.islak, genislik).
function egriHazirla(ham, yer, sinir, vurVar) {
  if (sayiMi(ham)) return sayiKontrol(ham, yer, sinir);
  if (!Array.isArray(ham) || ham.length < 2) throw hata(`${yer} bir sayı ya da [[t, değer], ...] eğrisi olmalı`);
  if (vurVar) throw hata(`${yer} eğrisi vuruşlu kanalda kullanılamaz (her vuruşun zamanı ayrı); sabit değer ver`);
  for (const [i, nokta] of ham.entries()) {
    if (!Array.isArray(nokta) || nokta.length !== 2) throw hata(`${yer}[${i}] [t, değer] olmalı`);
    sayiKontrol(nokta[0], `${yer}[${i}].t`, { min: 0 });
    sayiKontrol(nokta[1], `${yer}[${i}]`, sinir);
    if (i && nokta[0] <= ham[i - 1][0]) throw hata(`${yer} noktaları artan zamanda olmalı (${i}. nokta)`);
  }
  return ham;
}

function odaHazirla(ham, yer, vurVar) {
  if (ham == null) return null;
  bilinmeyenAlanKontrol(ham, ODA_ALANLARI, yer);
  return {
    sure: sayiKontrol(ham.sure ?? 0.1, `${yer}.sure`, { min: 0.005, max: 0.6 }),
    koyu: sayiKontrol(ham.koyu ?? 3000, `${yer}.koyu`, { min: 100, max: 20000 }),
    islak: egriHazirla(ham.islak ?? 0.1, `${yer}.islak`, { min: 0, max: 1 }, vurVar),
  };
}

function vurHazirla(ham, yer) {
  if (ham == null) return null;
  if (!Array.isArray(ham)) throw hata(`${yer} bir dizi olmalı`);
  return ham.map((esya, i) => {
    const nokta = `${yer}[${i}]`;
    bilinmeyenAlanKontrol(esya, VUR_ALANLARI, nokta);
    sayiKontrol(esya.t, `${nokta}.t`, { min: 0 });
    return {
      t: esya.t,
      kazanc: kazancHazirla(esya.kazanc, `${nokta}.kazanc`),
      pan: panHazirla(esya.pan, `${nokta}.pan`),
    };
  });
}

function alHazirla(ham, yer) {
  if (ham == null) return null;
  if (!Array.isArray(ham) || ham.length !== 2) throw hata(`${yer} [başlangıç, bitiş] olmalı`);
  sayiKontrol(ham[0], `${yer}[0]`, { min: 0 });
  sayiKontrol(ham[1], `${yer}[1]`, { min: 0 });
  if (ham[1] <= ham[0]) throw hata(`${yer} bitişi başlangıçtan büyük olmalı`);
  return [ham[0], ham[1]];
}

function kanalHazirla(ham, i, kok) {
  const yer = `SES.kanallar[${i}]`;
  bilinmeyenAlanKontrol(ham, KANAL_ALANLARI, yer);
  if (typeof ham.ad !== 'string' || !ham.ad.trim()) throw hata(`${yer}.ad boş olamaz`);
  if (typeof ham.dosya !== 'string' || !ham.dosya.trim()) throw hata(`${yer}.dosya boş olamaz`);
  const bas = ham.bas ?? 0;
  sayiKontrol(bas, `${yer}.bas`, { min: 0 });
  let filtre = null;
  if (ham.filtre != null) {
    if (typeof ham.filtre !== 'string' || !ham.filtre.trim()) throw hata(`${yer}.filtre boş olmayan bir ffmpeg süzgeci olmalı`);
    filtre = ham.filtre;
  }
  const dosya = path.isAbsolute(ham.dosya) ? ham.dosya : path.resolve(kok, ham.dosya);
  return {
    ad: ham.ad,
    dosya,
    bas,
    al: alHazirla(ham.al, `${yer}.al`),
    kazanc: kazancHazirla(ham.kazanc, `${yer}.kazanc`),
    fade: fadeHazirla(ham.fade, `${yer}.fade`),
    pan: panHazirla(ham.pan, `${yer}.pan`),
    filtre,
    kis: kisHazirla(ham.kis, `${yer}.kis`),
    vur: vurHazirla(ham.vur, `${yer}.vur`),
    kapi: ham.kapi == null ? null : egriHazirla(ham.kapi, `${yer}.kapi`, { min: 20, max: 20000 }, !!ham.vur),
    oda: odaHazirla(ham.oda, `${yer}.oda`, !!ham.vur),
    genislik: ham.genislik == null ? null : egriHazirla(ham.genislik, `${yer}.genislik`, { min: 0, max: 2 }, !!ham.vur),
    soz: ham.soz === true,
    tepe: ham.tepe == null ? null : sayiKontrol(ham.tepe, `${yer}.tepe`, { min: -60, max: 0 }),
  };
}

function sesHazirla(ses, kok) {
  birSesMi(ses);
  bilinmeyenAlanKontrol(ses, SES_ALANLARI, 'SES');
  if (!Array.isArray(ses.kanallar) || ses.kanallar.length === 0) throw hata('SES.kanallar boş olamaz');
  const kanallar = ses.kanallar.map((ham, i) => kanalHazirla(ham, i, kok));
  const adlar = new Set();
  for (const kanal of kanallar) {
    if (adlar.has(kanal.ad)) throw hata(`SES.kanallar içinde yinelenen ad: ${kanal.ad}`);
    adlar.add(kanal.ad);
  }
  for (const kanal of kanallar) {
    if (!kanal.kis) continue;
    for (const hedefAd of kanal.kis.kim) {
      if (hedefAd === kanal.ad) throw hata(`kanal '${kanal.ad}' kendisini kısamaz`);
      if (!adlar.has(hedefAd)) throw hata(`kanal '${kanal.ad}'.kis.kim içinde bilinmeyen kanal: ${hedefAd}`);
    }
  }
  return { hedef: hedefHazirla(ses.hedef), kanallar };
}

function birSesMi(ses) {
  if (!ses || typeof ses !== 'object' || Array.isArray(ses)) throw hata('SES bir nesne olmalı');
}

function kazancDegeri(egri, t) {
  if (egri.tip === 'sabit') return egri.db;
  const p = egri.noktalar;
  if (t <= p[0][0]) return p[0][1];
  if (t >= p[p.length - 1][0]) return p[p.length - 1][1];
  let alt = 0;
  let ust = p.length - 1;
  while (alt + 1 < ust) {
    const orta = (alt + ust) >> 1;
    if (p[orta][0] <= t) alt = orta;
    else ust = orta;
  }
  const [t0, d0] = p[alt];
  const [t1, d1] = p[alt + 1];
  return d0 + (d1 - d0) * ((t - t0) / (t1 - t0));
}

function panKatsayilari(pan) {
  if (pan == null) return [1, 1];
  const aci = ((pan + 1) * Math.PI) / 4;
  return [Math.cos(aci), Math.sin(aci)];
}

function kaplamaKazancAmp(kanal, hit, filmKare) {
  const t = filmKare / SR;
  const db = kazancDegeri(kanal.kazanc, t) + kazancDegeri(hit.kazanc, t);
  if (!Number.isFinite(db)) throw hata(`kanal '${kanal.ad}' için kazanç sonlu değil`);
  return 10 ** (db / 20);
}

function fadeKatsayi(j, uzunluk, girisKare, cikisKare) {
  let k = 1;
  if (girisKare > 0 && j < girisKare) k *= j / girisKare;
  const kalan = uzunluk - 1 - j;
  if (cikisKare > 0 && kalan < cikisKare) k *= kalan / cikisKare;
  return k;
}

function kaplamaPan(kanal, hit) {
  return hit.pan ?? kanal.pan;
}

function kaynakCoz(dosya, filtre) {
  dosyaKontrol(dosya, 'Ses kaynağı');
  const args = ['-hide_banner', '-loglevel', 'error', '-i', dosya, '-vn', '-sn', '-dn'];
  if (filtre) args.push('-af', filtre);
  args.push('-ac', '2', '-ar', String(SR), '-f', 'f32le', 'pipe:1');
  const r = ffmpegHam(args, { maxBuffer: 768 * 1024 * 1024 });
  if (r.status !== 0) {
    const metin = String(r.stderr ?? '').trim();
    throw hata(`Ses kaynağı çözülemedi (${dosya}, çıkış kodu ${r.status}): ${metin || 'hata çıktısı yok'}`);
  }
  const ham = r.stdout;
  if (!ham || ham.length === 0 || ham.length % 8 !== 0) {
    throw hata(`Ses kaynağı f32le/stereo çözülemedi (${dosya}): ${ham?.length ?? 0} bayt`);
  }
  const kopya = Buffer.alloc(ham.length);
  ham.copy(kopya);
  return new Float32Array(kopya.buffer, kopya.byteOffset, kopya.length / 4);
}

// Sesin geldiği yer (mekan.mjs).  Kesilen uçlar burada yumuşar: yankı, kesik değil yumuşamış sesin arkasından gelsin.
function yerineKoy(kanal, x, toplamKare) {
  if (!kanal.kapi && !kanal.oda && kanal.genislik === null && kanal.tepe === null) return x;
  const n = x.length / 2,
    giris = Math.round(kanal.fade[0] * SR),
    cikis = Math.round(kanal.fade[1] * SR);
  for (let j = 0; j < n; j++) {
    const f = fadeKatsayi(j, n, giris, cikis);
    if (f !== 1) {
      x[2 * j] *= f;
      x[2 * j + 1] *= f;
    }
  }
  if (kanal.tepe !== null) tepeyeGetir(x, kanal.tepe);
  const basKare = Math.round(kanal.bas * SR);
  if (kanal.kapi) kapiUygula(x, kanal.kapi, basKare);
  if (kanal.oda) {
    const sonBas = kanal.vur ? Math.max(...kanal.vur.map(v => basKare + Math.round(v.t * SR))) : basKare;
    const y = new Float32Array((n + Math.max(0, Math.min(odaKuyrugu(kanal.oda), toplamKare - sonBas - n))) * 2);
    y.set(x);
    x = odaUygula(y, kanal.oda, basKare);
  }
  if (kanal.genislik !== null) genislikUygula(x, kanal.genislik, basKare);
  kanal.ucYumusak = true;
  return x;
}

function kaynakDilimle(kanal, kaynak, kaynakKare, toplamKare) {
  let bas = 0;
  let bitis = kaynakKare;
  if (kanal.al) {
    bas = Math.round(kanal.al[0] * SR);
    bitis = Math.round(kanal.al[1] * SR);
    if (bitis > kaynakKare) {
      const tolerans = Math.round(0.002 * SR);
      if (bitis - kaynakKare <= tolerans) bitis = kaynakKare;
      else
        throw hata(
          `kanal '${kanal.ad}' için al aralığı kaynak dosyanın sonunu aşıyor (${kanal.al[1]} sn > ${(kaynakKare / SR).toFixed(6)} sn)`,
        );
    }
  }
  if (bitis <= bas) throw hata(`kanal '${kanal.ad}' için kullanılabilir kaynak aralığı boş`);
  return yerineKoy(kanal, kaynak.slice(bas * 2, bitis * 2), toplamKare);
}

function kaplamaListesi(kanal, uzunluk, toplamKare) {
  const noktalar = kanal.vur ? kanal.vur.map(hit => ({ t: kanal.bas + hit.t, hit })) : [{ t: kanal.bas, hit: VARSAYILAN_HIT }];
  return noktalar.map(({ t, hit }, i) => {
    const basKare = Math.round(t * SR);
    if (basKare < 0) throw hata(`kanal '${kanal.ad}' negatif zamanda başlayamaz`);
    if (basKare + uzunluk > toplamKare) {
      throw hata(
        `kanal '${kanal.ad}' film süresini aşıyor: ${(t + uzunluk / SR).toFixed(6)} sn > ${(toplamKare / SR).toFixed(6)} sn (vuruş ${i})`,
      );
    }
    return { basKare, uzunluk, hit };
  });
}

function araliklariBirlestir(araliklar, bosluk = 0) {
  if (araliklar.length === 0) return [];
  const sirali = [...araliklar].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const sonuc = [[sirali[0][0], sirali[0][1]]];
  for (let i = 1; i < sirali.length; i++) {
    const [bas, bitis] = sirali[i];
    const son = sonuc[sonuc.length - 1];
    if (bas <= son[1] + bosluk) son[1] = Math.max(son[1], bitis);
    else sonuc.push([bas, bitis]);
  }
  return sonuc;
}

function etkinAraliklariHesapla(kanal, trimmed, kaplamalar) {
  const araliklar = [];
  const girisKare = kanal.ucYumusak ? 0 : Math.round(kanal.fade[0] * SR);
  const cikisKare = kanal.ucYumusak ? 0 : Math.round(kanal.fade[1] * SR);
  for (const kaplama of kaplamalar) {
    const [gl, gr] = panKatsayilari(kaplamaPan(kanal, kaplama.hit));
    let acikBas = -1;
    for (let j = 0; j < kaplama.uzunluk; j++) {
      const kare = kaplama.basKare + j;
      const amp = kaplamaKazancAmp(kanal, kaplama.hit, kare) * fadeKatsayi(j, kaplama.uzunluk, girisKare, cikisKare);
      const solHam = trimmed[j * 2];
      const sagHam = trimmed[j * 2 + 1];
      if (!Number.isFinite(solHam) || !Number.isFinite(sagHam)) throw hata(`kanal '${kanal.ad}' kaynağında NaN/sonsuz örnek var`);
      const etkin = Math.abs(solHam) * gl * amp > ETKIN_ESIK || Math.abs(sagHam) * gr * amp > ETKIN_ESIK;
      if (etkin && acikBas < 0) acikBas = kare;
      else if (!etkin && acikBas >= 0) {
        araliklar.push([acikBas, kare]);
        acikBas = -1;
      }
    }
    if (acikBas >= 0) araliklar.push([acikBas, kaplama.basKare + kaplama.uzunluk]);
  }
  return araliklariBirlestir(araliklar, Math.round(BOSLUK_BIRLESTIR_SN * SR));
}

function kisEnvHazirla(kanal, kanalMap, toplamKare) {
  if (!kanal.kis) return null;
  const hedefAraliklar = araliklariBirlestir(
    kanal.kis.kim.flatMap(ad => kanalMap.get(ad)._etkinAraliklar),
    0,
  );
  if (hedefAraliklar.length === 0) return null;
  const env = new Float32Array(toplamKare);
  env.fill(1);
  const girisKare = Math.round(kanal.kis.in * SR);
  const cikisKare = Math.round(kanal.kis.cik * SR);
  const tamAmp = 10 ** (kanal.kis.dB / 20);
  for (const [bas, bitis] of hedefAraliklar) {
    if (girisKare > 0) {
      const atakBas = bas - girisKare;
      const ilkKare = Math.max(0, atakBas);
      for (let k = ilkKare; k < bas; k++) {
        const ilerleme = (k - atakBas) / girisKare;
        const amp = 10 ** ((kanal.kis.dB * ilerleme) / 20);
        if (amp < env[k]) env[k] = amp;
      }
    }
    const tutSon = Math.min(toplamKare, bitis);
    for (let k = bas; k < tutSon; k++) if (tamAmp < env[k]) env[k] = tamAmp;
    if (cikisKare > 0) {
      const birakSon = Math.min(toplamKare, bitis + cikisKare);
      for (let k = bitis; k < birakSon; k++) {
        const ilerleme = (k - bitis) / cikisKare;
        const amp = 10 ** ((kanal.kis.dB * (1 - ilerleme)) / 20);
        if (amp < env[k]) env[k] = amp;
      }
    }
  }
  return env;
}

const IZ_BOY = SR / 100; // kanalın 10 ms'lik tepeleri: sınırlayıcının ezdiği vuruş hangi kanaldan

function kanaliKaristir(cikis, kanal, trimmed, duckEnv, toplamKare, iz = null) {
  const girisKare = kanal.ucYumusak ? 0 : Math.round(kanal.fade[0] * SR);
  const cikisKare = kanal.ucYumusak ? 0 : Math.round(kanal.fade[1] * SR);
  for (const kaplama of kanal.kaplamalar) {
    const [gl, gr] = panKatsayilari(kaplamaPan(kanal, kaplama.hit));
    const chSabit = kanal.kazanc.tip === 'sabit' ? kanal.kazanc.db : null;
    const hitSabit = kaplama.hit.kazanc.tip === 'sabit' ? kaplama.hit.kazanc.db : null;
    const sabitAmp = chSabit !== null && hitSabit !== null ? 10 ** ((chSabit + hitSabit) / 20) : null;
    for (let j = 0; j < kaplama.uzunluk; j++) {
      const kare = kaplama.basKare + j;
      const amp = sabitAmp ?? kaplamaKazancAmp(kanal, kaplama.hit, kare);
      const fade = fadeKatsayi(j, kaplama.uzunluk, girisKare, cikisKare);
      const duck = duckEnv ? duckEnv[kare] : 1;
      const carpan = amp * fade * duck;
      const sol = trimmed[j * 2] * carpan * gl;
      const sag = trimmed[j * 2 + 1] * carpan * gr;
      if (iz) {
        const v = Math.max(Math.abs(sol), Math.abs(sag)),
          b = Math.floor(kare / IZ_BOY);
        if (v > iz[b]) iz[b] = v;
      }
      const indeks = kare * 2;
      const yeniSol = cikis[indeks] + sol;
      const yeniSag = cikis[indeks + 1] + sag;
      if (!Number.isFinite(yeniSol) || !Number.isFinite(yeniSag)) {
        throw hata(`kanal '${kanal.ad}' karışımında NaN/sonsuz örnek oluştu (kare ${kare})`);
      }
      cikis[indeks] = yeniSol;
      cikis[indeks + 1] = yeniSag;
    }
  }
}

export function karisimiHazirla({ film, sure, ses, cikti, kok }) {
  if (!ses) throw hata('karistir için ses (SES) gerekli');
  const kokDegeri = kok ?? filmKoku(film, cikti, ses);
  const hazirSes = sesHazirla(ses, kokDegeri);
  const sureDegeri = sure ?? filmToplamSure(film);
  sayiKontrol(sureDegeri, 'sure', { min: Number.MIN_VALUE });
  const toplamKare = Math.round(sureDegeri * SR);
  if (toplamKare <= 0) throw hata('film süresi en az bir örnek olmalı');

  let onbellek = 0;
  for (const kanal of hazirSes.kanallar) {
    const kaynak = kaynakCoz(kanal.dosya, kanal.filtre);
    const trimmed = kaynakDilimle(kanal, kaynak, kaynak.length / 2, toplamKare);
    kanal.uzunluk = trimmed.length / 2;
    kanal._kaynakKare = kaynak.length / 2;
    kanal.kaplamalar = kaplamaListesi(kanal, kanal.uzunluk, toplamKare);
    kanal._etkinAraliklar = etkinAraliklariHesapla(kanal, trimmed, kanal.kaplamalar);
    if (onbellek + trimmed.byteLength <= ONBELLEK_SINIRI) {
      kanal._kaynak = trimmed;
      onbellek += trimmed.byteLength;
    } else {
      kanal._kaynak = null;
    }
  }

  const kanalMap = new Map(hazirSes.kanallar.map(k => [k.ad, k]));
  const ornekler = new Float32Array(toplamKare * 2);
  const sozler = hazirSes.kanallar.some(k => k.soz) ? new Float32Array(toplamKare * 2) : null;
  for (const kanal of hazirSes.kanallar) {
    let trimmed = kanal._kaynak;
    if (!trimmed) trimmed = kaynakDilimle(kanal, kaynakCoz(kanal.dosya, kanal.filtre), kanal._kaynakKare, toplamKare);
    const duckEnv = kisEnvHazirla(kanal, kanalMap, toplamKare);
    kanal._iz = new Float32Array(Math.ceil(toplamKare / IZ_BOY));
    kanaliKaristir(ornekler, kanal, trimmed, duckEnv, toplamKare, kanal._iz);
    if (kanal.soz) kanaliKaristir(sozler, kanal, trimmed, duckEnv, toplamKare);
    if (!kanal._kaynak) trimmed = null;
  }
  const soz = sozler
    ? sozFarki(
        sozler,
        ornekler.map((v, i) => v - sozler[i]),
      )
    : null;
  return {
    ornekler,
    kare: toplamKare,
    hedef: hazirSes.hedef,
    kanalSayisi: hazirSes.kanallar.length,
    soz,
    izler: hazirSes.kanallar.map(k => ({ ad: k.ad, iz: k._iz })),
  };
}

// Sınırlayıcıya en çok hangi an, hangi kanalın vuruşu taşıyor (dB).  Çok taşan vuruş duyulmaz olur: ses düzeyi tutar ama vuruşun kendisi ezilir.
function enCokBastirilan(ornekler, izler, kazancDb, limitDb) {
  let tepe = 0,
    yer = 0;
  for (let i = 0; i < ornekler.length; i++) {
    const v = Math.abs(ornekler[i]);
    if (v > tepe) {
      tepe = v;
      yer = i;
    }
  }
  const kare = Math.floor(yer / 2),
    b = Math.floor(kare / IZ_BOY),
    dB = 20 * Math.log10(tepe) + kazancDb - limitDb;
  return dB > 0 ? { dB, an: kare / SR, kanal: izler.reduce((a, x) => (x.iz[b] > a.iz[b] ? x : a)).ad } : null;
}

export function hamKaristir({ film, sure, ses, cikti, kok }) {
  return karisimiHazirla({ film, sure, ses, cikti, kok }).ornekler;
}

function atomikTasi(gecici, hedef) {
  try {
    fs.renameSync(gecici, hedef);
  } catch (e) {
    if (!['EEXIST', 'EPERM', 'EACCES'].includes(e.code)) throw e;
    fs.rmSync(hedef, { force: true });
    fs.renameSync(gecici, hedef);
  }
}

function sesWavUret(rawYol, wavYol, kazancDb, limitDb) {
  const limit = 10 ** (limitDb / 20);
  if (limit < 0.0625) throw hata(`hedef.tepe alimiter sınırının çok altında (limit ${limitDb.toFixed(2)} dB)`);
  const filtre = [
    `volume=${kazancDb.toFixed(6)}dB`,
    'aresample=192000',
    `alimiter=limit=${limit.toFixed(8)}:level=disabled:attack=5:release=50:latency=1`,
    'aresample=48000',
  ].join(',');
  ffmpeg([
    '-loglevel',
    'error',
    '-f',
    'f32le',
    '-ar',
    String(SR),
    '-ac',
    '2',
    '-i',
    rawYol,
    '-af',
    filtre,
    '-c:a',
    'pcm_f32le',
    '-ar',
    String(SR),
    '-ac',
    '2',
    '-f',
    'wav',
    wavYol,
  ]);
}

function wavDogrula(wavYol, beklenenKare) {
  const bilgi = ffprobeJson(wavYol, ['-select_streams', 'a:0', '-show_entries', 'stream=codec_name,sample_rate,channels,duration_ts']);
  const akis = bilgi.streams?.[0];
  if (!akis) throw hata('Üretilen ses.wav içinde ses akışı yok');
  if (akis.codec_name !== 'pcm_f32le') throw hata(`ses.wav biçimi pcm_f32le değil: ${akis.codec_name}`);
  if (Number(akis.sample_rate) !== SR) throw hata(`ses.wav örnekleme hızı ${SR} değil: ${akis.sample_rate}`);
  if (Number(akis.channels) !== 2) throw hata(`ses.wav kanal sayısı 2 değil: ${akis.channels}`);
  if (Number(akis.duration_ts) !== beklenenKare) {
    throw hata(`ses.wav örnek sayısı tutmuyor: ${akis.duration_ts} / ${beklenenKare}`);
  }
}

export async function karistir({ film, sure, ses, cikti, kok } = {}) {
  let filmObj = film;
  let kokDegeri = kok;
  if (typeof film === 'string') {
    const filmKlasoru = path.resolve(film);
    kokDegeri = kokDegeri ?? filmKlasoru;
    if (sure == null || ses == null) {
      if (fs.existsSync(path.join(filmKlasoru, 'film.js'))) {
        filmObj = await modulYukle(path.join(filmKlasoru, 'film.js'), 'FILM');
      } else if (sure == null) {
        throw hata(`film süresi verilmedi ve film.js bulunamadı: ${filmKlasoru}`);
      }
    }
    if (ses == null) ses = await modulYukle(path.join(filmKlasoru, 'ses.mjs'), 'SES');
  }
  if (typeof ses === 'string') ses = await modulYukle(path.resolve(ses), 'SES');
  if (!ses) throw hata('ses.mjs/SES bulunamadı');
  kokDegeri = kokDegeri ?? filmKoku(filmObj, cikti, ses);
  const hedefSure = sure ?? filmToplamSure(filmObj);
  if (!sayiMi(hedefSure)) throw hata('film süresi belirlenemedi');
  const ciktiYol = cikti ? path.resolve(cikti) : path.join(ciktiKlasoru(kokDegeri), 'ses.wav');
  fs.mkdirSync(path.dirname(ciktiYol), { recursive: true });

  const { ornekler, kare, hedef, soz, izler } = karisimiHazirla({
    film: filmObj,
    sure: hedefSure,
    ses,
    cikti: ciktiYol,
    kok: kokDegeri,
  });

  const ek = `${process.pid}-${Date.now()}`;
  const rawYol = path.join(path.dirname(ciktiYol), `.karistir-${ek}.f32`);
  const tmpWav = path.join(path.dirname(ciktiYol), `.karistir-${ek}.wav`);
  try {
    const hamBuf = Buffer.from(ornekler.buffer, ornekler.byteOffset, ornekler.byteLength);
    fs.writeFileSync(rawYol, hamBuf);
    const ham = sesOlc(rawYol, ['-f', 'f32le', '-ar', String(SR), '-ac', '2']);
    if (!Number.isFinite(ham.lufs) || !Number.isFinite(ham.tepe)) {
      throw hata('Karışımda ölçülebilir ses yok (tamamen sessiz ya da çok kısa)');
    }
    let kazancDb = hedef.lufs - ham.lufs;
    let limitDb = hedef.tepe - LIMIT_GUVENLIK_DB;
    if (!Number.isFinite(kazancDb)) throw hata('Hedef LUFS için kazanç hesaplanamadı');
    let son = null;
    for (let tur = 0; tur < 4; tur++) {
      sesWavUret(rawYol, tmpWav, kazancDb, limitDb);
      son = sesOlc(tmpWav);
      if (!Number.isFinite(son.lufs) || !Number.isFinite(son.tepe)) throw hata('Son ses ölçülemedi');
      const lufsFark = hedef.lufs - son.lufs;
      const tepeFazla = son.tepe - hedef.tepe;
      if ((Math.abs(lufsFark) <= 0.05 && tepeFazla <= 0.001) || tur === 3) break; // son turda da çık: rapor üretilen sesin sayılarını söylesin
      if (tepeFazla > 0.001) limitDb -= tepeFazla + 0.05;
      if (Math.abs(lufsFark) > 0.05) kazancDb += lufsFark;
    }
    wavDogrula(tmpWav, kare);
    atomikTasi(tmpWav, ciktiYol);
    return {
      dosya: ciktiYol,
      sure: kare / SR,
      kare,
      hamLufs: ham.lufs,
      kazancDb,
      lufs: son.lufs,
      tepe: son.tepe,
      hedef,
      soz,
      bastirilan: enCokBastirilan(ornekler, izler, kazancDb, limitDb),
    };
  } finally {
    for (const yol of [rawYol, tmpWav]) {
      try {
        fs.rmSync(yol, { force: true });
      } catch {}
    }
  }
}

function komutSatiriOku(argv) {
  if (argv.length !== 1 || argv[0].startsWith('-')) {
    throw hata('Kullanım: node karistir.mjs <film klasörü>');
  }
  return argv[0];
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url))) {
  try {
    const filmKlasoru = komutSatiriOku(process.argv.slice(2));
    const sonuc = await karistir({ film: filmKlasoru });
    console.log(`SES HAZIR: ${sonuc.dosya}`);
    console.log(
      `  ${sonuc.kare} örnek / ${sonuc.sure.toFixed(3)} sn | ${sonuc.lufs.toFixed(2)} LUFS (hedef ${sonuc.hedef.lufs}) | tepe ${sonuc.tepe.toFixed(2)} dBFS (hedef ${sonuc.hedef.tepe}) | kazanç ${sonuc.kazancDb.toFixed(2)} dB`,
    );
    if (sonuc.bastirilan?.dB > 3) {
      const { dB, an, kanal } = sonuc.bastirilan;
      console.log(
        `  sınırlayıcının en çok bastırdığı an: ${an.toFixed(2)} sn, ${dB.toFixed(1)} dB (${kanal})${dB > 6 ? '  UYARI: vuruşu ezilir; kanalın kazancını indir ya da hedef.lufs değerini düşür' : ''}`,
      );
    }
    if (sonuc.soz) {
      const { ortalama, enAz, enAzAn } = sonuc.soz;
      console.log(
        `  söz, altındaki sesin ortalama ${ortalama.toFixed(1)} dB üstünde; en dar yer ${enAz.toFixed(1)} dB (${enAzAn.toFixed(2)} sn)${enAz < 4 ? '  UYARI: burada söz zor duyulur' : ''}`,
      );
    }
  } catch (e) {
    console.error(`HATA: ${e.message}`);
    process.exitCode = 1;
  }
}
