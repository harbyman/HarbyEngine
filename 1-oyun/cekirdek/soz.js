// soz.js: oyuncuya söz verir.  Sözler filmin satirlar.js'inde bir kez yazılır; ağız buradan, ses (5-ses/soz.mjs) ve altyazı (yazi.js) da aynı yerden okur.
//   oyuncu: { ada: konustur(oynat('ada', nota, { sure }), SATIRLAR, { t0 }) }        t0: planın film saati, plan()'a gelir
//     kim     hangi konuşan (yoksa oyuncunun adı)        sinir  ses biçimlerinin toplamı en çok (0,75; bağırışta 1,05)        kazanc  ağız ne kadar açılır (1)
//     taban   yüksek seste çenenin en az açıklığı (0)     gulus  true: yüzdeki gülüş konuşurken sönmez
// Kurallar: ses biçimleri üst üste yığılmaz; ifadenin kendi ağzı, konuşurken en çok %65 söner.
import { makeLip } from './dudak.js';
import { yuzAni } from './yuz.js';

const kis = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));

export function konustur(o, SATIRLAR, { t0 = 0, kim = o.kim, sinir = 0.75, kazanc = 1, taban = 0, gulus = false } = {}) {
  const L = Object.entries(SATIRLAR)
    .filter(([, s]) => s.kim === kim)
    .map(([ad, s]) => {
      if (!Number.isFinite(s.bas) || !s.zarf?.length)
        throw new Error(`satirlar.js: '${ad}' sözünün başı (bas) ya da zarfı yok; zarfı 5-ses/soz.mjs çıkarır`);
      const kelime = (s.kelime || []).map(([w, a, b]) => ({ w, s: a, e: b })); // sözsüz ses (gülüş) yalnız çeneyi açar
      return {
        bas: s.bas,
        bit: s.kes ?? s.bas + s.sure,
        dudak: makeLip(
          kelime,
          s.zarf.map(v => v / 100),
          s.bas,
          kazanc * (s.yuksek ? 1.25 : 1),
        ),
      };
    })
    .sort((a, b) => a.bas - b.bas);
  // t: planın saati -> { a: ses biçimleri, acik: 0-1 }
  const soyle = t => {
    const f = t0 + t,
      l = L.findLast(l => f >= l.bas - 0.05 && f < l.bit + 0.04); // iki söz üst üste binerse son başlayan
    if (!l) return { a: {}, acik: 0 };
    const a = l.dudak(f),
      yuksek = l.dudak.loud(f),
      topla = () => Object.values(a).reduce((x, y) => x + y, 0);
    if (taban && yuksek > 0.25) a.aa = Math.max(a.aa, taban * kis((yuksek - 0.25) / 0.4));
    const s = topla();
    if (s > sinir) for (const k in a) a[k] *= sinir / s;
    return { a, acik: kis(s * 1.5) };
  };
  const yuz = o.yuz ?? (t => (o.nota ? yuzAni(o.nota, t) : {}));
  return {
    ...o,
    agiz: t => soyle(t).a,
    yuz: t => {
      const y = { ...yuz(t) },
        { acik } = soyle(t);
      if (!gulus) for (const k in y) if (k.startsWith('Fcl_MTH_') || k === 'Fcl_ALL_Fun') y[k] *= 1 - 0.65 * acik;
      return y;
    },
  };
}
