// Aşama komutlarının tek yeri: varsayılan komutlar, kaynak klasörleri, film/sablon yolları
// ve tarayıcı kilidi. Sınama ve başka ortamlar için MOTOR_KOK, MOTOR_FILMLER, MOTOR_SABLON,
// MOTOR_ASAMALAR, MOTOR_KILIT, MOTOR_KILITSIZ, MOTOR_MODELLER ortam değişkenleriyle değiştirilebilir.
// Komutlar bağımlılık olmadan doğrudan Node ile çalışır; çıktılar canlı aktarılır.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

// Motor kodunun (motor.mjs + ortak/) bulunduğu gerçek klasör. Sınamada kaynak kökü ayrıca
// değiştirilebilir; motor.mjs yine buradan çağrılır.
export const KOD_KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export function ortamKok() {
  const ortam = process.env.MOTOR_KOK;
  return ortam && ortam.trim() ? path.resolve(ortam) : KOD_KOK;
}

function ortamYolu(ad, varsayilan) {
  const deger = process.env[ad];
  return deger && deger.trim() ? path.resolve(deger) : varsayilan;
}

// Kilit betiğini Git Bash çalıştırır.  PowerShell'de 'bash' WSL'dir (system32): Windows yollarını bilmez, çekim hiç başlamaz.  Git Bash'in içindeyken PATH'teki doğrudur.
export function gitBash(ortam = process.env) {
  if (ortam.MOTOR_BASH) return ortam.MOTOR_BASH;
  if (process.platform !== 'win32' || ortam.MSYSTEM) return 'bash';
  const yollar = (ortam.PATH ?? ortam.Path ?? '').split(path.delimiter).filter(k => k && fs.existsSync(path.join(k, 'git.exe'))); // git.exe: Git/cmd, Git/bin ya da Git/mingw64/bin
  const kokler = [
    ...yollar.flatMap(k => [path.resolve(k, '..'), path.resolve(k, '../..')]),
    ...[ortam.ProgramFiles, ortam.LOCALAPPDATA && path.join(ortam.LOCALAPPDATA, 'Programs')].filter(Boolean).map(k => path.join(k, 'Git')),
  ];
  return kokler.map(k => path.join(k, 'bin', 'bash.exe')).find(f => fs.existsSync(f)) ?? 'bash';
}

// 4-cizim/cek.mjs'in sayfa seçimiyle aynı sıra: index.html, sayfa.html, cekim.html;
// yoksa tek html dosyası. Taslakta ?bulanik=0 sorgusunu ekleriz.
export function taslakSayfasi(kok) {
  const cizim = path.join(kok, '4-cizim');
  for (const aday of ['index.html', 'sayfa.html', 'cekim.html']) {
    if (fs.existsSync(path.join(cizim, aday))) return aday;
  }
  try {
    const html = fs.readdirSync(cizim).filter(f => f.endsWith('.html'));
    if (html.length === 1) return html[0];
  } catch {}
  return null;
}

// Aşama tanımları: args işlevleri her zaman komutun kendi argümanlarını (node betik yolu dahil)
// üretir. Böylece sınama, geçici klasördeki sahte betikleri aynı ayarlarla kullanabilir.
export function varsayilanAsamalar(kok = ortamKok()) {
  const node = process.env.MOTOR_NODE || process.execPath;
  const motorYol = path.join(KOD_KOK, 'motor.mjs');
  const filmlerDir = ortamYolu('MOTOR_FILMLER', path.join(kok, 'filmler'));
  const sablonDir = ortamYolu('MOTOR_SABLON', path.join(kok, 'sablon'));
  // Kartı başka işlerle paylaşan bilgisayarda sıra tutan bir betik verilebilir (MOTOR_KILIT):  bash <betik> motor "<komut>".  Verilmezse sıra yoktur
  const kilitBetik = ortamYolu('MOTOR_KILIT', null);
  const kilitYok = !kilitBetik || process.env.MOTOR_KILITSIZ === '1' || process.env.MOTOR_KILITSIZ === 'true';

  return {
    kok,
    motorYol,
    filmlerDir,
    sablonDir,
    kilit: kilitYok
      ? null
      : {
          bash: gitBash(),
          betik: kilitBetik,
          ad: 'motor',
        },
    hesap: {
      komut: node,
      args: (filmDir, planlar) => [path.join(kok, '1-oyun', 'oyna.mjs'), filmDir, ...planlar],
      kaynaklar: [path.join(kok, '1-oyun'), path.join(kok, '2-fizik')],
      etiket: '1+2 hesap',
    },
    denetim: {
      komut: node,
      args: (filmDir, planlar) => [path.join(kok, '3-denetim', 'denetle.mjs'), filmDir, ...planlar],
      kaynaklar: [path.join(kok, '3-denetim')],
      etiket: '3 denetim',
    },
    // Kart sırasına girmeden: sahne kartsız açılıp denenir (sahne_dene.mjs)
    sahneDene: fs.existsSync(path.join(kok, 'ortak', 'sahne_dene.mjs'))
      ? {
          komut: node,
          args: (filmDir, planlar) => [path.join(kok, 'ortak', 'sahne_dene.mjs'), filmDir, ...planlar],
        }
      : null,
    cekim: {
      komut: node,
      args: (filmDir, planlar, secenek = {}) => {
        const args = [path.join(kok, '4-cizim', 'cek.mjs'), filmDir, ...planlar];
        const boy = Number(secenek.boy ?? (secenek.taslak ? 960 : 1920));
        if (!Number.isInteger(boy) || boy <= 0) throw new Error('--boy pozitif tam sayı olmalı');
        if (boy !== 1920 || secenek.boy != null) args.push('--boy', String(boy));
        if (secenek.zorla) args.push('--zorla');
        if (secenek.taslak) {
          const sayfa = taslakSayfasi(kok);
          if (sayfa) args.push('--sayfa', `${sayfa}?bulanik=0`);
        }
        return args;
      },
      kaynaklar: [path.join(kok, '4-cizim')],
      ekEnv: (secenek = {}) => (secenek.taslak ? { MOTOR_TASLAK: '1', MOTOR_BULANIK: '0', BULANIK: '0' } : {}),
      etiket: '4 çizim',
    },
    karistir: {
      komut: node,
      args: filmDir => [path.join(kok, '5-ses', 'karistir.mjs'), filmDir],
      etiket: '5 ses karıştır',
    },
    birlestir: {
      komut: node,
      args: (filmDir, ad) => {
        const args = [path.join(kok, '5-ses', 'birlestir.mjs'), filmDir];
        if (ad) args.push('--ad', ad);
        return args;
      },
      etiket: '5 ses birleştir',
    },
    sesDenetle: {
      komut: node,
      args: (dosya, filmDir) => [path.join(kok, '5-ses', 'denetle.mjs'), dosya, '--film', filmDir],
      etiket: '5 ses denetle',
    },
    kaynakKlasorleri: {
      hesap: [path.join(kok, '1-oyun'), path.join(kok, '2-fizik')],
      denetim: [path.join(kok, '3-denetim')],
      cekim: [path.join(kok, '4-cizim')],
      ses: [path.join(kok, '5-ses')],
    },
  };
}

// MOTOR_ASAMALAR bir modül yoluysa oradan (asamalar fonksiyonu ya da nesnesi) okunur.
export async function asamalariYukle(kok = ortamKok()) {
  const ozel = process.env.MOTOR_ASAMALAR;
  if (ozel && ozel.trim()) {
    const dosya = path.resolve(ozel);
    if (!fs.existsSync(dosya)) throw new Error('MOTOR_ASAMALAR bulunamadı: ' + dosya);
    const mod = await import(`${pathToFileURL(dosya).href}?t=${Date.now()}`);
    const veri = mod.asamalar ?? mod.default;
    if (typeof veri === 'function') return await veri(kok);
    if (veri && typeof veri === 'object') return veri;
    throw new Error('MOTOR_ASAMALAR bir aşama ayarı ya da fonksiyonu vermeli: ' + dosya);
  }
  return varsayilanAsamalar(kok);
}

// Kilit betiğine verilecek tek argümanı güvenle kabuk sözdizimine çevirir.
export function kabukKacis(deger) {
  const metin = String(deger).replaceAll('\\', '/').replaceAll("'", "'\\''");
  return `'${metin}'`;
}

export function kilitKomutu(program, args) {
  return [program, ...args].map(kabukKacis).join(' ');
}

export default varsayilanAsamalar;
