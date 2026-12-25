// dizi.js: parça parça çekilen uzun film.  Her parça kendi film klasörüdür (kendi oyunu, sahnesi, sözleri, sesi); dizi onları arka arkaya ekler.
//   Görüntü yeniden kodlanmaz; parçaların ses kanalları tek karışımda buluşur, düzeyi bir kez oturur, müzik hepsinin altından geçer.  Bir parça değişince yalnız o yeniden çekilir.
//   filmler/<dizi>/dizi.js     import * as A from '../bolum_01/film.js'; ...      export const DIZI = dizi([['bolum_01', A.FILM], ['bolum_02', B.FILM]]);
//                  film.js     export const FILM = { ad: 'uzun_film', ...DIZI.film, yazi: 'yazi.js', teslim: { ... } };
//                  satirlar.js export const SATIRLAR = DIZI.sozler([A.SATIRLAR, B.SATIRLAR]);      yazi.js  export const YAZI = DIZI.yazilar([A.YAZI, B.YAZI]);
//                  ses.mjs     export const SES = { hedef: {...}, kanallar: [...DIZI.sesler([A.SES, B.SES]), { ad: 'müzik', ..., kis: { kim: DIZI.sozAdlari, dB: -8 } }] };
//   dizi(L, { dikis: [{ parca: 'bolum_02', tur: 'erit' | 'karart' }] })      o parçanın öncekine eklendiği yer yumuşar, süre değişmez.  erit: iki yanda ikişer kare birbirine karışır.  karart: önceki sekiz karede söner, bu sekiz karede açılır
//   Komut aynı: node motor.mjs film <dizi>.  Eksik ya da eskimiş parçayı önce o çeker.   DIZI.bas[i]: i. parçanın filmde başladığı an      DIZI.sure: toplam
const no = i => String(i + 1).padStart(2, '0'),
  kay = (v, d) => (Array.isArray(v) ? v.map(([t, x]) => [t + d, x]) : v); // eğri: [[an, değer], ...]
export function dizi(L, { dikis = [] } = {}) {
  if (!L?.length) throw new Error('dizi: parça yok');
  const [, ILK] = L[0],
    fps = ILK.fps,
    bas = [],
    gorulen = new Set();
  let t = 0;
  for (const [film, F] of L) {
    if (typeof film !== 'string' || !F?.planlar?.length) throw new Error(`dizi: parça [klasör adı, FILM] biçiminde yazılır: ${film}`);
    if (gorulen.has(film)) throw new Error(`dizi: ${film} iki kez yazılmış`);
    gorulen.add(film);
    for (const k of ['en', 'boy', 'fps'])
      if (F[k] !== ILK[k]) throw new Error(`dizi: ${film} ${k} ${F[k]}, ilk parça ${ILK[k]}: görüntü yeniden kodlanmadan eklenemez`);
    bas.push(t);
    const s = F.planlar.at(-1);
    t = Math.round((t + s.t0 + s.sure) * fps) / fps;
  }
  const cok = (V, ad) => {
      if (V.length !== L.length) throw new Error(`dizi.${ad}: ${L.length} parça var, ${V.length} tane verildi`);
      return V;
    },
    hepsi = f => L.flatMap(([film, F], i) => f(F, i, film) ?? []);
  const sozAdlari = [],
    DIKIS = dikis.map(({ parca, tur }) => {
      const i = L.findIndex(([f]) => f === parca);
      if (i < 1) throw new Error(`dizi: dikiş yeri bulunamadı: ${parca}`);
      if (!['erit', 'karart'].includes(tur)) throw new Error(`dizi: dikiş 'erit' ya da 'karart' olur: ${tur}`);
      return { once: `${no(i - 1)}_${L[i - 1][1].planlar.at(-1).ad}`, sonra: `${no(i)}_${L[i][1].planlar[0].ad}`, tur };
    });
  return {
    bas,
    sure: t,
    sozAdlari,
    film: {
      en: ILK.en,
      boy: ILK.boy,
      fps,
      ...(DIKIS.length && { dikis: DIKIS }),
      planlar: hepsi((F, i, film) =>
        F.planlar.map(p => ({ ad: `${no(i)}_${p.ad}`, t0: bas[i] + p.t0, sure: p.sure, bolum: { film, plan: p.ad } })),
      ),
      kabul: hepsi((F, i) =>
        F.kabul
          ?.map(k => (k.plan ? { ...k, plan: `${no(i)}_${k.plan}` } : F.planlar.map(p => ({ ...k, plan: `${no(i)}_${p.ad}` }))))
          .flat(),
      ),
      izin: hepsi((F, i) => F.izin?.map(([a, b, tur]) => [a + bas[i], b + bas[i], tur])),
    },
    sozler: V =>
      Object.fromEntries(
        cok(V, 'sozler').flatMap((S, i) =>
          Object.entries(S).map(([ad, s]) => [
            `${no(i)}_${ad}`,
            {
              ...s,
              bas: s.bas + bas[i],
              ...(s.kes != null && { kes: s.kes + bas[i] }),
              ...(s.dosya && !/^([a-z]:|\/)/i.test(s.dosya) && { dosya: `../${L[i][0]}/${s.dosya}` }),
            },
          ]),
        ),
      ),
    // yazılar parçaların görüntüsünde durur; burada yalnız teslim kapısı okur: hangi söz ne zaman, nerede aranacak
    yazilar(V) {
      const Y = cok(V, 'yazilar');
      return {
        satirlar: this.sozler(
          Y.map(y => Object.fromEntries(Object.entries(y.satirlar ?? {}).map(([k, s]) => [k, y.yer ? { ...s, yer: y.yer } : s]))),
        ),
        renk: Object.assign({}, ...Y.map(y => y.renk)),
      };
    },
    sesler(V) {
      return cok(V, 'sesler').flatMap((S, i) =>
        S.kanallar.map(k => {
          const ad = `${no(i)} ${k.ad}`,
            o = { ...k, ad, bas: (k.bas ?? 0) + bas[i] };
          if (k.soz) sozAdlari.push(ad);
          if (!/^([a-z]:|\/)/i.test(k.dosya)) o.dosya = `../${L[i][0]}/${k.dosya}`;
          for (const e of ['kazanc', 'pan', 'kapi', 'genislik']) if (Array.isArray(k[e])) o[e] = kay(k[e], bas[i]);
          if (k.vur) o.vur = k.vur.map(v => (Array.isArray(v.kazanc) ? { ...v, kazanc: kay(v.kazanc, bas[i]) } : v));
          if (k.kis) o.kis = { ...k.kis, kim: [].concat(k.kis.kim).map(a => `${no(i)} ${a}`) };
          return o;
        }),
      );
    },
  };
}
