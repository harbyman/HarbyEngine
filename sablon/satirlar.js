// satirlar.js: filmin sözleri, tek yerde.  Ağız (oyun.js), ses (ses.mjs) ve altyazı (yazi.js) buradan okur; bir sözü kaydırmak için yalnız bas'ı değiştir.
//   bas: filmde başladığı an (sn)      kes: kurgu sözü bu anda keser (isteğe bağlı)      ses: yalnız bu sözün kanal alanları, ör. { kazanc: -3, oda: {...} }
//   veri/soz.json: konuşan, metin, ses dosyası, kelime zamanları.  Yazan: node tools/mirilti.mjs <film>  ya da  node motor.mjs soz <film>
import SOZ from './veri/soz.json' with { type: 'json' };

export const SATIRLAR = {
  merhaba: { ...SOZ.merhaba, bas: 1.12 },
};
