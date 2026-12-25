// yer.mjs: filmin büyük çıktısı (videolar, önizlemeler, ses.wav) hangi diske yazılır.
//   Film klasöründe _disk.txt yoksa filmin içindeki cikti/.  Varsa ilk satırı başka diskteki üst klasördür:  E:/cikti  ->  E:/cikti/<film klasörünün adı>/
//   node motor.mjs yeni <ad> --disk E:/cikti   dosyayı kendisi yazar; var olan filme elle yazılır (eski cikti/ yerinde kalır, motor artık ona bakmaz).
//   Kayıt (kayit/) küçüktür, hep filmin yanında durur.  Dosyanın adı _ ile başladığı için hiçbir özete girmez: diski değiştirmek hareketi eskitmez.
import fs from 'node:fs';
import path from 'node:path';
export const DISK = '_disk.txt';

export function ciktiKlasoru(filmDir) {
  let ust;
  try {
    ust = fs.readFileSync(path.join(filmDir, DISK), 'utf8').split(/\r?\n/)[0].trim();
  } catch {
    return path.join(filmDir, 'cikti');
  }
  diskSina(ust, path.join(filmDir, DISK));
  return path.join(path.resolve(ust), path.basename(path.resolve(filmDir)));
}

// Yazım hatası ya da takılı olmayan disk, saatler süren çekimin sonunda değil ilk komutta söylenir.
export function diskSina(ust, nerede = '--disk') {
  if (!ust || !path.isAbsolute(ust)) throw new Error(`${nerede}: tam yol ister (E:/cikti gibi), yazan: "${ust ?? ''}"`);
  const kok = path.parse(path.resolve(ust)).root;
  if (!fs.existsSync(kok)) throw new Error(`${nerede}: ${kok} diski yok (yazan: ${ust})`);
  return ust;
}
// Planın videosu.  Dizide (ortak/dizi.js) plan başka bir filmin planıdır: bolum { film, plan }, dosya onun çıktı klasöründe durur
export const planVideosu = (filmDir, plan) =>
  plan.bolum
    ? path.join(ciktiKlasoru(path.resolve(filmDir, '..', plan.bolum.film)), `${plan.bolum.plan}.mp4`)
    : path.join(ciktiKlasoru(filmDir), `${plan.ad}.mp4`);
// Onaylanan film donar.  Film klasöründe _donuk.txt varsa (içinde kim, ne zaman onayladı) o film bir daha hesaplanmaz, çekilmez; uzun filme (ortak/dizi.js) elindeki görüntüyle girer.
//   Kaynağı ya da motor sonradan değişse de görüntü o günküdür.  Bilerek yenilemek: node motor.mjs cek <film> <plan ...> --zorla
export const DONUK = '_donuk.txt';
export const donukMu = filmDir => fs.existsSync(path.join(filmDir, DONUK));
