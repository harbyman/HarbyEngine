// Motor 5. aşamasının ortak araçları: ffmpeg/ffprobe çağrıları, film/plan sayıları,
// ses ölçümü ve doğrulama yardımcıları. Bağımlılık yoktur; tüm hatalar Türkçe Error'dır.
// Zamanlar saniye, örnekler 48 kHz kabul edilir; yuvarlama yalnız sınırlarda yapılır.

import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

export const SR = 48000;
export const VARSAYILAN_HEDEF = Object.freeze({ lufs: -16, tepe: -2 });

export function hata(mesaj) {
  return new Error(mesaj);
}

export function sayiMi(deger) {
  return typeof deger === 'number' && Number.isFinite(deger);
}

export function sayiKontrol(deger, ad, { min = -Infinity, max = Infinity, tamSayi = false } = {}) {
  if (!sayiMi(deger)) throw hata(`${ad} sonlu bir sayı olmalı (gelen: ${String(deger)})`);
  if (tamSayi && !Number.isInteger(deger)) throw hata(`${ad} tam sayı olmalı (gelen: ${deger})`);
  if (deger < min || deger > max) {
    throw hata(`${ad} ${min}..${max} aralığında olmalı (gelen: ${deger})`);
  }
  return deger;
}

export function bilinmeyenAlanKontrol(nesne, izinli, yer) {
  if (!nesne || typeof nesne !== 'object' || Array.isArray(nesne)) {
    throw hata(`${yer} bir nesne olmalı`);
  }
  for (const alan of Object.keys(nesne)) {
    if (!izinli.includes(alan)) throw hata(`${yer} içinde bilinmeyen alan adı: ${alan}`);
  }
  return nesne;
}

export function dosyaKontrol(dosya, aciklama = 'Dosya') {
  let bilgi;
  try {
    bilgi = fs.statSync(dosya);
  } catch {
    throw hata(`${aciklama} bulunamadı: ${dosya}`);
  }
  if (!bilgi.isFile()) throw hata(`${aciklama} bir dosya değil: ${dosya}`);
  return dosya;
}

export function ffmpegHam(args, secenek = {}) {
  const r = spawnSync('ffmpeg', args, {
    maxBuffer: secenek.maxBuffer ?? 512 * 1024 * 1024,
    ...secenek,
  });
  if (r.error) throw hata(`ffmpeg çalıştırılamadı: ${r.error.message}`);
  return r;
}

function ciktiMetni(deger) {
  if (deger == null) return '';
  if (Buffer.isBuffer(deger)) return deger.toString('utf8');
  if (Array.isArray(deger)) return Buffer.concat(deger.map(x => (Buffer.isBuffer(x) ? x : Buffer.from(String(x))))).toString('utf8');
  return String(deger);
}

export function ffmpeg(args, secenek = {}) {
  const r = ffmpegHam(['-y', '-hide_banner', ...args], secenek);
  if (r.status !== 0) {
    const metin = (ciktiMetni(r.stderr) || ciktiMetni(r.stdout)).trim();
    throw hata(`ffmpeg çıkış kodu ${r.status}: ${metin || 'hata çıktısı yok'}`);
  }
  return r;
}

export function ffprobeJson(dosya, ekArgs = []) {
  const r = spawnSync('ffprobe', ['-v', 'error', '-print_format', 'json', ...ekArgs, dosya], {
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  });
  if (r.error) throw hata(`ffprobe çalıştırılamadı: ${r.error.message}`);
  if (r.status !== 0) throw hata(`ffprobe çıkış kodu ${r.status}: ${(r.stderr || '').trim() || 'hata çıktısı yok'}`);
  try {
    return JSON.parse(r.stdout);
  } catch (e) {
    throw hata(`ffprobe çıktısı JSON değil (${dosya}): ${e.message}`);
  }
}

export async function modulYukle(dosya, disaAktarim) {
  dosyaKontrol(dosya, 'Modül');
  const url = `${pathToFileURL(dosya).href}?zaman=${Date.now()}_${Math.random().toString(36).slice(2)}`;
  let mod;
  try {
    mod = await import(url);
  } catch (e) {
    throw hata(`Modül yüklenemedi (${dosya}): ${e.message}`);
  }
  const veri = mod[disaAktarim] ?? mod.default;
  if (veri === undefined) throw hata(`${dosya} dosyası '${disaAktarim}' dışa aktarmıyor`);
  return veri;
}

export function planKareSayisi(plan, fps) {
  sayiKontrol(plan?.t0, 'plan.t0', { min: 0 });
  sayiKontrol(plan?.sure, 'plan.sure', { min: Number.MIN_VALUE });
  sayiKontrol(fps, 'fps', { min: Number.MIN_VALUE });
  return Math.round((plan.t0 + plan.sure) * fps) - Math.round(plan.t0 * fps);
}

export function filmDogrula(film) {
  if (!film || typeof film !== 'object') throw hata('film bir nesne olmalı');
  if (typeof film.ad !== 'string' || !film.ad.trim()) throw hata('film.ad boş olamaz');
  sayiKontrol(film.en, 'film.en', { min: 1, tamSayi: true });
  sayiKontrol(film.boy, 'film.boy', { min: 1, tamSayi: true });
  sayiKontrol(film.fps, 'film.fps', { min: Number.MIN_VALUE });
  if (!Array.isArray(film.planlar) || film.planlar.length === 0) throw hata('film.planlar boş olamaz');
  const adlar = new Set();
  for (const [i, plan] of film.planlar.entries()) {
    if (!plan || typeof plan !== 'object') throw hata(`film.planlar[${i}] bir nesne olmalı`);
    if (typeof plan.ad !== 'string' || !plan.ad.trim()) throw hata(`film.planlar[${i}].ad boş olamaz`);
    if (adlar.has(plan.ad)) throw hata(`film.planlar içinde yinelenen plan adı: ${plan.ad}`);
    adlar.add(plan.ad);
    sayiKontrol(plan.t0, `plan ${plan.ad}.t0`, { min: 0 });
    sayiKontrol(plan.sure, `plan ${plan.ad}.sure`, { min: Number.MIN_VALUE });
    if (planKareSayisi(plan, film.fps) <= 0) throw hata(`plan ${plan.ad} en az bir kare olmalı`);
  }
  return film;
}

export function filmToplamKare(film) {
  filmDogrula(film);
  return film.planlar.reduce((toplam, plan) => toplam + planKareSayisi(plan, film.fps), 0);
}

export function filmToplamSure(film) {
  if (!film || typeof film !== 'object') return null;
  if (Array.isArray(film.planlar) && film.planlar.length) {
    let son = 0;
    for (const plan of film.planlar) {
      sayiKontrol(plan?.t0, 'plan.t0', { min: 0 });
      sayiKontrol(plan?.sure, 'plan.sure', { min: Number.MIN_VALUE });
      son = Math.max(son, plan.t0 + plan.sure);
    }
    return son;
  }
  return sayiMi(film.sure) ? film.sure : null;
}

export function rasyonSayi(deger) {
  if (sayiMi(deger)) return deger;
  if (typeof deger !== 'string' || !deger.trim()) return NaN;
  const parca = deger.trim().split('/');
  if (parca.length === 1) return Number(parca[0]);
  if (parca.length !== 2) return NaN;
  const pay = Number(parca[0]);
  const payda = Number(parca[1]);
  if (!Number.isFinite(pay) || !Number.isFinite(payda) || payda === 0) return NaN;
  return pay / payda;
}

function ffSayi(deger) {
  if (typeof deger === 'number') return deger;
  if (typeof deger === 'string' && deger.trim() !== '') return Number(deger);
  return NaN;
}

export function akisSuresi(akis, biçim) {
  const sure = ffSayi(akis?.duration);
  if (Number.isFinite(sure)) return sure;
  const ts = ffSayi(akis?.duration_ts);
  const tb = rasyonSayi(akis?.time_base);
  if (Number.isFinite(ts) && Number.isFinite(tb)) return ts * tb;
  const bicimSure = ffSayi(biçim?.duration);
  if (Number.isFinite(bicimSure)) return bicimSure;
  return NaN;
}

function dbSayi(metin) {
  if (metin == null) return NaN;
  const kucuk = String(metin).trim().toLowerCase();
  if (kucuk.startsWith('-inf')) return -Infinity;
  if (kucuk.startsWith('inf')) return Infinity;
  return Number(kucuk);
}

export function sesOlc(dosya, girdiArgs = []) {
  const r = spawnSync(
    'ffmpeg',
    ['-hide_banner', '-nostats', ...girdiArgs, '-i', dosya, '-map', '0:a:0', '-af', 'ebur128=peak=true:framelog=quiet', '-f', 'null', '-'],
    { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 },
  );
  if (r.error) throw hata(`Ses ölçümü başlatılamadı: ${r.error.message}`);
  if (r.status !== 0) throw hata(`Ses ölçümü başarısız (çıkış kodu ${r.status}): ${(r.stderr || '').trim()}`);
  const metin = r.stderr || '';
  const bas = metin.lastIndexOf('Summary:');
  const ozet = bas >= 0 ? metin.slice(bas) : metin;
  const lufsMetin = (ozet.match(/I:\s+(-?(?:[\d.]+|inf))\s+LUFS/i) || [])[1];
  const tepeMetin = (ozet.match(/Peak:\s+(-?(?:[\d.]+|inf))\s+dBFS/i) || [])[1];
  return { lufs: dbSayi(lufsMetin), tepe: dbSayi(tepeMetin) };
}

export function jsonYaz(dosya, veri) {
  const gecici = `${dosya}.gecici-${process.pid}-${Date.now()}`;
  fs.writeFileSync(gecici, `${JSON.stringify(veri, null, 2)}\n`, 'utf8');
  try {
    fs.renameSync(gecici, dosya);
  } catch (e) {
    try {
      fs.rmSync(gecici, { force: true });
    } catch {}
    throw e;
  }
}
