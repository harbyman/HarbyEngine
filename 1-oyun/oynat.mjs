// oynat.mjs: notadan bitmiş harekete.  Sıra: oyun (yaylar, kol ve bacak çözümü) -> dirsek yumuşatma -> insan süzgeci -> el uçları yeniden.
import { oyunuKur, uclariYenile } from './cekirdek/oyuncu.js';
import { dirsekYumusat } from './cekirdek/dirsek.js';
import { suzgec } from './cekirdek/insan_suzgec.js';
import { pozAni, pozArasi } from './cekirdek/ara.js';
import { sm } from './cekirdek/hareket.js';
export const ON_OYUN = 1,
  HZ = 60; // her plan kesmeden 1 sn önce başlar
const KUYRUK = 0.5; // uzun oyunda planın sonrası da hesaplanır: yumuşatma kesmenin ötesini görür
// film.js `hareket`:  'yeni' varsayılan.  'r2' süzgeçsiz hareket, yalnız kıyas için.
export const HAREKET = { yeni: { diz: 'mentese', suzgec: true, onOyun: true }, r2: { diz: 'eski', suzgec: false, onOyun: false } };

export function oynatici({ govde, kamera = null, hareket }) {
  const A = HAREKET[hareket];
  if (!A) throw new Error('bilinmeyen hareket: ' + hareket);
  // kisi: notada başka oyuncunun adı geçince (eyes: [[0.4, 'ece']]) onun o anki yüzü.  Karşılıklı bakışta ilk hesaplanan ötekini bilemez: points'e yerini ver
  const sahnede = {},
    kisi = (ad, t) => {
      if (sahnede[ad]) return sahnede[ad].bilgi(t).yuz;
      if (govde[ad])
        throw new Error(
          `'${ad}' daha hesaplanmadı: önce onu oynat ya da points'e yüzünün yerini ver, ör. ${ad}: [x, ${govde[ad].yuzBoyu.toFixed(2)}, z]`,
        );
    };
  // nota -> { poz(t), bilgi(t), nota }      t: planın saati, -1'den sona     temas: t => ({ L, R }) eşyaya değen el (1: bilek kıpırdamaz)
  // bas: uzun oyun.  Nota bir sahneyi baştan sona anlatır, planlar onun yalnız kameralarıdır: plan notanın bas. saniyesinde açılır (ilk planda da yaz, bas: 0).  Kesmede adım, el ve bakış kopmaz
  return (kim, S, { sure, tohum = 0, temas = null, suzgecli = A.suzgec, bas = null } = {}) => {
    const g = govde[kim];
    if (!g) throw new Error(`oyun.js: OYUNCU'da '${kim}' yok (olanlar: ${Object.keys(govde).join(' ')})`);
    g.sk.diz = A.diz;
    const kam = bas && kamera ? t => kamera(t - bas) : kamera,
      ogr = bas ? (ad, t) => kisi(ad, t - bas) : kisi,
      kur = (t0, t1) => {
        const o = oyunuKur({ govde: g, nota: S, t0, t1, tohum, kamera: kam, kisi: ogr });
        dirsekYumusat(g.sk, o.POZ);
        return o;
      };
    const son = bas + sure + (bas === null ? 0 : KUYRUK);
    if (bas !== null && !A.onOyun) throw new Error("bas yalnız hareket: 'yeni' ile");
    let o = kur(bas - (A.onOyun ? ON_OYUN : 0), son);
    if (!A.onOyun) o = onOyunEkle(o, kur(-ON_OYUN, 0));
    if (suzgecli) {
      const f = suzgec({
        poz: pozAni(o.POZ, o.ilk),
        sk: g.sk,
        who: g.kim,
        t0: o.ilk / HZ,
        t1: son,
        temas: bas && temas ? t => temas(t - bas) : temas,
      });
      if (!f.sina) throw new Error(`${kim}: insan süzgecinin haritası yok (${g.kim})`);
      o.POZ = o.POZ.map((p, i) => {
        const y = f((o.ilk + i) / HZ, p);
        return y === p ? p : { ...p, bones: y.bones, root: { ...p.root, ...y.root } };
      });
      o.suzgec = f.bilgi();
    }
    o.BILGI.forEach((b, i) => {
      b.uc = uclariYenile(g, o.POZ[i]);
    });
    const bilgi = t => {
        const i = Math.max(0, Math.min(o.N - 1, Math.round((t + bas) * HZ) - o.ilk));
        return o.BILGI[i];
      },
      an = pozAni(o.POZ, o.ilk);
    return (sahnede[kim] = { nota: bas ? kaydir(S, bas) : S, kim, poz: bas ? t => an(t + bas) : an, bilgi, suzgec: o.suzgec, N: o.N });
  };
}

// Yüz ve göz kırpma notadan planın saatiyle okunur (oyna.mjs, soz.js): uzun oyunda anahtarları plana kaydırılır.
const kaydir = (S, bas) => ({
  ...S,
  mood: S.mood.map(([t, ...r]) => [t - bas, ...r]),
  blinks: S.blinks.map(t => t - bas),
  skirtSoft: t => S.skirtSoft(t + bas),
});

// 'r2' kesmede başlar.  Sürekli saç için önüne 1 sn eklenir; son çeyrek saniyede kesmedeki poza kaynar.
const KAYNAK = 0.25;
function onOyunEkle(o, on) {
  const bas = -on.ilk,
    P0 = o.POZ[0],
    dizi = on.POZ.slice(0, bas).map((p, i) => pozArasi(p, P0, sm((i - (bas - KAYNAK * HZ)) / (KAYNAK * HZ))));
  return { ilk: on.ilk, N: bas + o.N, POZ: [...dizi, ...o.POZ], BILGI: [...on.BILGI.slice(0, bas), ...o.BILGI] };
}
