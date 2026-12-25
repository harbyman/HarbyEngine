#!/usr/bin/env node
// cek.mjs: 4. aşamanın komutu.  Mekân başına bir kez sayfa açar, o mekânın planlarını art arda çeker:  cikti/<plan>.mp4
//   Mekân: film.js'te planın  sahne: 'cati.js'  alanı (film klasörüne göre; yoksa 'sahne.js').  Kare ölçüsü: FILM.en x FILM.boy; --boy verilirse en aynı oranla (4'ün katı) hesaplanır.
//   node 4-cizim/cek.mjs <film klasörü> [plan ...] [--boy 1920] [--sayfa <html>] [--kare a-b] [--foto t1,t2] [--gorunum yeni] [--zorla]
//   --sayfa   4-cizim içindeki sayfa, sorgusuyla (index.html?bulanik=0)       --kare   planın yalnız bu kareleri, uçlar dahil
//   --foto    video yerine bu anların png'si (film zamanı, saniye) -> cikti/foto/     --zorla  hiçbir şey değişmemiş olsa da çek
//   --gorunum  denemek için: görünüş düzeltmeleriyle (gorunum.js) çeker, asıl planların üstüne yazmaz -> cikti/gorunum/     (kalıcısı: film.js'te FILM.gorunum)
// İşler: surucu/sunucu + soket (dosya verme, kare alma), surucu/tarayici (sayfa), surucu/kodlayici (ffmpeg), surucu/akis (kare sırası, siyah kare, düşen sayfa).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { kardesFilmler, sunucuAc } from './surucu/sunucu.mjs';
import { bellekBekle, tarayiciAc } from './surucu/tarayici.mjs';
import { kodlayiciSec, pngYaz, Video } from './surucu/kodlayici.mjs';
import { KareSiralayici, planCek } from './surucu/akis.mjs';
import { kareBayti } from './aktar.js';
import { ciktiKlasoru } from '../ortak/yer.mjs';

const CIZIM = path.dirname(fileURLToPath(import.meta.url)),
  MOTOR = path.resolve(CIZIM, '..'),
  MODELLER = path.resolve(process.env.MOTOR_MODELLER || path.join(MOTOR, 'models'));
const oku = f => {
  try {
    return JSON.parse(fs.readFileSync(f, 'utf8'));
  } catch {
    return null;
  }
};
const yazJson = (f, v) => fs.writeFileSync(f, JSON.stringify(v, null, 1) + '\n');
const ms = x => Math.round(x * 10) / 10;

// 5-ses/ortak.mjs ile aynı sayım: planların kareleri film boyunca ne üst üste biner ne boşluk bırakır.
export const planKareSayisi = (p, fps) => p.kare ?? Math.round((p.t0 + p.sure) * fps) - Math.round(p.t0 * fps);

export function kareAraligiCoz(metin, kareSayisi) {
  if (metin === undefined || metin === null || metin === '') return { bas: 0, bit: kareSayisi - 1 };
  const m = /^(\d+)(?:-(\d+))?$/.exec(String(metin));
  if (!m) throw new Error('--kare a-b biçiminde olmalı: ' + metin);
  const bas = Number(m[1]),
    bit = Math.min(kareSayisi - 1, Number(m[2] ?? m[1]));
  if (bas > bit) throw new Error(`--kare ${metin} planın dışında (0-${kareSayisi - 1})`);
  return { bas, bit };
}

// Sayfanın gördüğü klasörler: adres -> disk.  Kardeş filmler en sonda.
const koklerKur = filmDir => [
  ['/motor/', MOTOR],
  ['/film/', filmDir],
  ['/models/', MODELLER],
  ...['node_modules', 'fonts'].map(k => [`/${k}/`, path.join(MOTOR, k)]),
  ...kardesFilmler(filmDir),
];
export const SAHNE = 'sahne.js',
  sahnesi = p => p.sahne ?? SAHNE;

// Planın görüntüsünü değiştirebilecek her şeyin özeti: planın kaydı, film.js, planın kendi sahne dosyası ve (varsa) yazı dosyası, onların çağırdığı dosyalar (ortak atölye ve ozel/ dahil), filmin resimleri, çizim ve sürücü kodu, kayıttaki modeller.
// Oyunun kendisi sayılmaz: hareketi değişen planın kaydı da değişir, öbürleri atlanır.  Başka mekânın dosyası da sayılmaz.  _ ile başlayan klasörler (geçici işler) sayılmaz.
export function planOzeti({ filmDir, planAd, sahne = SAHNE, yazi, en, boy, fps, aralik, sorgu = '' }) {
  const h = crypto.createHash('sha1').update(JSON.stringify({ surum: 2, en, boy, fps, aralik, sorgu }));
  const ekle = (ad, f) => h.update(`\0${ad}\0`).update(fs.readFileSync(f));
  const gez = (kok, onek, atla, tur) => {
    for (const g of fs.readdirSync(kok, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
      if (atla.has(g.name) || g.name[0] === '.' || g.name[0] === '_') continue;
      const f = path.join(kok, g.name);
      if (g.isDirectory()) gez(f, `${onek}${g.name}/`, atla, tur);
      else if (tur.test(g.name)) ekle(onek + g.name, f);
    }
  };
  for (const u of ['json', 'bin']) ekle('kayit.' + u, path.join(filmDir, 'kayit', `${planAd}.${u}`));
  const kokler = koklerKur(filmDir),
    kod = new Set(),
    izle = f => {
      if (kod.has(f) || !fs.statSync(f, { throwIfNoEntry: false })?.isFile()) return;
      kod.add(f);
      for (const [, u] of fs.readFileSync(f, 'utf8').matchAll(/(?:from|import)\s*\(?\s*['"]([^'"]+)['"]/g)) {
        const k = kokler.find(([on]) => u.startsWith(on));
        if (k) izle(path.join(k[1], u.slice(k[0].length)));
        else if (u[0] === '.') izle(path.resolve(path.dirname(f), u));
      }
    };
  for (const f of ['film.js', sahne, yazi].filter(Boolean)) izle(path.join(filmDir, f));
  if (yazi) izle(path.join(CIZIM, 'yazi.js'));
  for (const f of [...kod].sort()) ekle('film/' + path.relative(filmDir, f), f);
  // sahnenin adıyla çağırdığı başka kayıtlar (kalabalığın perdesi, cogalt poz): o film yeniden hesaplanınca bu plan da yeniden çekilir
  for (const f of [...kod].sort())
    if (!f.startsWith(CIZIM))
      for (const [, u] of fs.readFileSync(f, 'utf8').matchAll(/['"](\/(?:motor|film)\/[^'"]*?kayit\/[^'"]+)['"]/g)) {
        const k = kokler.find(([on]) => u.startsWith(on)),
          d = path.join(k[1], u.slice(k[0].length));
        for (const z of ['json', 'bin']) {
          if (!fs.existsSync(`${d}.${z}`))
            throw new Error(
              `[${planAd}] sahnenin istediği kayıt yok: ${u}   önce: node motor.mjs hesap ${path.relative(MOTOR, path.dirname(path.dirname(d))).replace(/\\/g, '/')}`,
            );
          ekle(`${u}.${z}`, `${d}.${z}`);
        }
      }
  gez(filmDir, 'film/', new Set(['kayit', 'cikti', 'ses']), /\.(png|jpe?g|webp|glsl)$/i);
  gez(CIZIM, 'cizim/', new Set(['olcum', 'ozel', 'yazi.js']), /\.(m?js|html|json|glsl|png|jpe?g)$/i);
  for (const o of Object.values(oku(path.join(filmDir, 'kayit', `${planAd}.json`))?.oyuncu ?? {})) {
    const s = fs.statSync(path.join(MODELLER, `${o.model}.vrm`));
    h.update(`\0${o.model} ${s.size} ${s.mtimeMs}`);
  }
  return h.digest('hex');
}
export function planAtlanabilir({ filmDir, planAd, ozet, cikti = ciktiKlasoru(filmDir) }) {
  return fs.existsSync(path.join(cikti, `${planAd}.mp4`)) && oku(path.join(cikti, `${planAd}.json`))?.ozet === ozet;
}

export async function cek({
  film,
  planlar,
  boy,
  sayfa = 'index.html',
  kare,
  foto,
  gorunum,
  zorla = false,
  profil = path.join(MOTOR, '.tarayici'),
  bosGb = Number(process.env.BOS_GB ?? 2.6),
  ilkKareMs = 180000,
  kareMs = 45000,
  sinyal,
  yaz = console.log,
}) {
  const t0 = Date.now(),
    filmDir = path.resolve(film ?? ''),
    cikti = path.join(ciktiKlasoru(filmDir), gorunum ? 'gorunum' : '');
  if (!film || !fs.existsSync(path.join(filmDir, 'film.js'))) throw new Error('film klasörü bulunamadı ya da film.js yok: ' + filmDir);
  if (foto && kare) throw new Error('--foto ile --kare birlikte olmaz');
  const { FILM } = await import(`${pathToFileURL(path.join(filmDir, 'film.js')).href}?t=${t0}`);
  boy ??= FILM.boy;
  if (!(FILM.en > 0 && FILM.boy > 0)) throw new Error('film.js en ve boy vermeli');
  if (!Number.isInteger(boy) || boy < 16 || boy % 2) throw new Error('--boy çift bir tam sayı olmalı: ' + boy);
  const en = Math.round((boy * FILM.en) / FILM.boy / 4) * 4,
    fps = FILM.fps ?? 30,
    [dosya, ek = ''] = sayfa.split('?'),
    sorgu = [ek, gorunum && 'gorunum=' + gorunum].filter(Boolean).join('&'),
    bicim = foto ? 'rgba' : 'yuv420';
  if (!fs.existsSync(path.join(CIZIM, dosya))) throw new Error('sayfa yok: 4-cizim/' + dosya);
  const L = (planlar?.length ? planlar : FILM.planlar.map(p => p.ad)).map(ad => {
    const p = FILM.planlar.find(x => x.ad === ad);
    if (!p) throw new Error('film.js içinde plan yok: ' + ad);
    if (!fs.existsSync(path.join(filmDir, sahnesi(p)))) throw new Error(`[${ad}] sahne dosyası yok: ${sahnesi(p)}`);
    const n = planKareSayisi(p, fps);
    return { ...p, n, aralik: kareAraligiCoz(kare, n) };
  });
  const anlar = foto ? String(foto).split(',').map(Number) : [];
  for (const t of anlar) {
    const p = L.find(p => t >= p.t0 - 1e-6 && t < p.t0 + p.sure - 1e-6);
    if (!p) throw new Error(`--foto ${t}: bu an seçilen planlarda yok`);
    (p.foto ??= new Map()).set(Math.min(p.n - 1, Math.round((t - p.t0) * fps)), t);
  }

  fs.mkdirSync(cikti, { recursive: true });
  const rapor = {
    surum: 2,
    film: FILM.ad,
    baslangic: new Date(t0).toISOString(),
    en,
    boy,
    fps,
    sayfa,
    acilis: { toplamMs: 0, kart: null, mekanlar: [] },
    planlar: [],
    toplam: {},
  };
  const cekilecek = L.filter(p => {
    if (foto) return p.foto;
    p.ozet = planOzeti({ filmDir, planAd: p.ad, sahne: sahnesi(p), yazi: FILM.yazi, en, boy, fps, aralik: p.aralik, sorgu });
    if (zorla || !planAtlanabilir({ filmDir, planAd: p.ad, ozet: p.ozet, cikti })) return true;
    yaz(`[${p.ad}] değişmemiş, atlandı`);
    rapor.planlar.push({ ad: p.ad, durum: 'atlandi', kare: p.aralik.bit - p.aralik.bas + 1 });
    return false;
  });
  const oturum = { tarayici: null, alici: null, yenidenAc: null };
  let sunucu = null,
    video = null,
    kodlayici = null;
  const kes = () => {
    video?.birak();
    oturum.tarayici?.kapat();
  };
  sinyal?.addEventListener('abort', kes, { once: true });

  // Bir mekânın sayfası: yalnız o sahne dosyası ve bu planların oyuncuları yüklenir.  Önceki mekân tarayıcısıyla birlikte kapanır, karttaki yeri tamamen boşalır.
  async function mekanAc(sahne, kume) {
    const adres = `${sunucu.adres}/motor/4-cizim/${dosya}?en=${en}&boy=${boy}&fps=${fps}&bicim=${bicim}&sahne=${encodeURIComponent(sahne)}${kume.length < FILM.planlar.length ? '&planlar=' + kume.map(p => encodeURIComponent(p.ad)).join(',') : ''}${sorgu ? '&' + sorgu : ''}`;
    // Üçten çok oyuncu daha çok bellek ister: yer bir buçuk dakika beklenir, açılmazsa yine de başlanır (tıkanırsa sayfa yeniden açılır)
    const kisi = new Set(kume.flatMap(p => Object.keys(oku(path.join(filmDir, 'kayit', `${p.ad}.json`))?.oyuncu ?? {}))).size,
      rahatGb = bosGb + 0.25 * Math.max(0, kisi - 3);
    oturum.yenidenAc = async () => {
      await oturum.tarayici?.kapat();
      oturum.tarayici = null;
      if (rahatGb > bosGb)
        await bellekBekle({ enAzGb: rahatGb, enCokMs: 90000, yaz, sinyal }).catch(e => {
          if (sinyal?.aborted) throw e;
          yaz('bellek kalabalık sahneye göre dar, yine de başlanıyor');
        });
      await bellekBekle({ enAzGb: bosGb, enCokMs: 600000, yaz, sinyal });
      oturum.tarayici = await tarayiciAc({ adres, en, boy, profil, yaz });
    };
    await oturum.yenidenAc();
    const { bilgi, acilisMs, acilisDokum } = oturum.tarayici,
      A = rapor.acilis;
    A.kart = bilgi.kart;
    A.toplamMs += acilisMs;
    A.mekanlar.push({ sahne, planlar: kume.map(p => p.ad), toplamMs: acilisMs, ...acilisDokum });
    yaz(
      `${sahne}  açılış ${(acilisMs / 1000).toFixed(1)} sn  ${bilgi.kart}${bilgi.kalabalik ? `  (kalabalık: dokular ${Math.round(bilgi.kalabalik.once)} MB yerine ${Math.round(bilgi.kalabalik.sonra)} MB)` : ''}`,
    );
    for (const p of kume) {
      const s = bilgi.planlar.find(x => x.ad === p.ad);
      if (s?.kare !== p.n) throw new Error(`[${p.ad}] film.js ${p.n} kare diyor, sayfa ${s?.kare}`);
    }
  }
  const planla = (p, hedef) =>
    planCek({ oturum, ad: p.ad, hedef, bicim, siyahIzin: !!FILM.siyahKare, ilkMs: ilkKareMs, kareMs, sinyal, yaz });
  async function fotoCek(p) {
    const t = Date.now(),
      kalan = new Set(p.foto.keys()),
      r = await planla(p, {
        kalan: () => [...kalan],
        ver: async (k, b) => {
          pngYaz({ en, boy, kare: b, dosya: path.join(cikti, 'foto', `${p.ad}_t${p.foto.get(k).toFixed(3)}.png`) });
          kalan.delete(k);
        },
      });
    rapor.planlar.push({ ad: p.ad, durum: 'foto', kare: p.foto.size, acMs: ms(r.ac), toplamMs: Date.now() - t });
    yaz(`[${p.ad}] ${p.foto.size} foto`);
  }
  async function videoCek(p) {
    const t = Date.now(),
      { bas, bit } = p.aralik,
      n = bit - bas + 1,
      gecici = path.join(cikti, `${p.ad}.yeni.mp4`),
      onda = Math.max(1, Math.ceil(n / 5));
    video = new Video({ en, boy, fps, kodlayici, dosya: gecici });
    const sira = new KareSiralayici({
      bas,
      bit,
      yaz: async (k, b) => {
        await video.yaz(b);
        if (video.yazilan % onda === 0) yaz(`[${p.ad}] ${video.yazilan}/${n}`);
      },
    });
    try {
      const r = await planla(p, { ver: (k, b) => sira.ver(k, b), kalan: () => sira.kalan(), dustu: video.dustu }),
        tk = Date.now();
      await video.bitir(n);
      fs.renameSync(gecici, path.join(cikti, `${p.ad}.mp4`));
      const s = {
        ad: p.ad,
        durum: 'cekildi',
        kare: n,
        kareAraligi: [bas, bit],
        toplamMs: Date.now() - t,
        kareMs: ms((Date.now() - t) / n),
        acMs: ms(r.ac),
        cizMs: ms(r.ciz / n),
        bekleMs: ms(r.bekle / n),
        kapanisMs: Date.now() - tk,
        deneme: r.deneme,
        tekrar: r.tekrar,
        olcum: r.olcum,
        kodlayici,
      };
      rapor.planlar.push(s);
      yazJson(path.join(cikti, `${p.ad}.json`), {
        surum: 2,
        film: FILM.ad,
        plan: p.ad,
        en,
        boy,
        fps,
        ozet: p.ozet,
        tarih: new Date().toISOString(),
        ...s,
      });
      yaz(
        `[${p.ad}] ${n} kare, ${(s.toplamMs / 1000).toFixed(1)} sn, ${s.kareMs} ms/kare (plan açma ${Math.round(r.ac)} ms, çizim ${s.cizMs}, bekleme ${s.bekleMs}, ${kodlayici})`,
      );
    } catch (e) {
      await video.birak();
      fs.rmSync(gecici, { force: true });
      throw e;
    } finally {
      video = null;
    }
  }

  try {
    if (cekilecek.length) {
      sunucu = await sunucuAc({
        kokler: koklerKur(filmDir),
        kareBayt: kareBayti(en, boy, bicim),
        kareGeldi: (k, b) => {
          if (!oturum.alici) throw new Error('açık plan yok');
          return oturum.alici(k, b);
        },
      });
      yaz(`${FILM.ad}  ${en}x${boy}  ${cekilecek.map(p => p.ad).join(' ')}`);
    }
    for (const [sahne, kume] of Map.groupBy(cekilecek, sahnesi)) {
      await mekanAc(sahne, kume);
      for (const p of kume) {
        if (foto) {
          await fotoCek(p);
          continue;
        }
        kodlayici ??= kodlayiciSec();
        try {
          await videoCek(p);
        } catch (e) {
          // sayfa açık, yalnız kodlayıcı düştüyse plan bir kez daha çekilir
          if (e.kod !== 'KODLAYICI' || sinyal?.aborted) throw e;
          yaz(`[${p.ad}] ${e.message}; bellek bekleniyor, plan bir kez daha çekilecek`);
          await bellekBekle({ enAzGb: 1, enCokMs: 300000, yaz, sinyal });
          kodlayici = kodlayiciSec();
          await videoCek(p);
        }
      }
    }
    return rapor;
  } catch (e) {
    rapor.hata = { mesaj: e.message, kod: e.kod ?? null };
    throw e;
  } finally {
    sinyal?.removeEventListener('abort', kes);
    await oturum.tarayici?.kapat();
    await sunucu?.kapat();
    const c = rapor.planlar.filter(p => p.durum === 'cekildi'),
      n = c.reduce((a, p) => a + p.kare, 0);
    rapor.toplam = { plan: L.length, cekilenPlan: c.length, kare: n, toplamMs: Date.now() - t0, kareMs: n ? ms((Date.now() - t0) / n) : 0 };
    yazJson(path.join(cikti, 'cekim.json'), rapor);
    if (n) yaz(`toplam ${n} kare, ${(rapor.toplam.toplamMs / 1000).toFixed(1)} sn, ${rapor.toplam.kareMs} ms/kare (açılış dahil)`);
  }
}

function komut(argv) {
  const a = { planlar: [] },
    deger = { '--boy': 'boy', '--sayfa': 'sayfa', '--kare': 'kare', '--foto': 'foto', '--gorunum': 'gorunum' };
  for (let i = 0; i < argv.length; i++) {
    const [ad, es] = argv[i].split(/=(.*)/s);
    if (ad === '--zorla') a.zorla = true;
    else if (deger[ad]) {
      a[deger[ad]] = es ?? argv[++i];
      if (a[deger[ad]] === undefined) throw new Error(ad + ' bir değer istiyor');
    } else if (ad.startsWith('--')) throw new Error('bilinmeyen seçenek: ' + ad);
    else if (!a.film) a.film = argv[i];
    else a.planlar.push(argv[i]);
  }
  if (a.boy !== undefined) a.boy = Number(a.boy);
  return a;
}
if (process.argv[1] && path.resolve(process.argv[1]).toLowerCase() === fileURLToPath(import.meta.url).toLowerCase()) {
  const iptal = new AbortController();
  for (const s of ['SIGINT', 'SIGTERM'])
    process.on(s, () => {
      if (iptal.signal.aborted) process.exit(130);
      console.error('kesiliyor, temizleniyor');
      iptal.abort();
    });
  try {
    await cek({ ...komut(process.argv.slice(2)), sinyal: iptal.signal });
  } catch (e) {
    console.error('HATA:', e.message);
    process.exitCode = 1;
  }
}
