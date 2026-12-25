// teslim.mjs: bitmiş filmin kapısı.   node motor.mjs teslim <ad> [--ad r4]
//   Bitmiş dosyaya bakar: üst başlık, altyazı, hareket, kamera, süre, görüntü, ses.  Geçen film releases/<ad>_rN/ altına NOTES.md'siyle kopyalanır; var olan klasöre dokunulmaz.
//   Kuralın dışında bilerek bırakılan şey film.js'e nedeniyle yazılır ve notlara geçer:
//     orijinal: 25.0                                                yeniden çekilen klibin süresi (sn); film onun 0,85-1,15 katı olmalı
//     teslim: { baslik: 'neden', altyazi: 'neden', yatay: 'neden', sure: 'neden', ses: 'neden' }
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { ciktiKlasoru } from './yer.mjs';
import { kusurTara } from './kusur.mjs';

// Planların denetimi.  Dizide (ortak/dizi.js) her plan kendi filminde denetlenmiştir; sonucu oradan okunur
export function denetimOku(klasor, FILM) {
  const oku = k => {
      const f = path.join(k, 'kayit', 'denetim.json');
      return fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')).planlar || {} : {};
    },
    kasa = {},
    D = FILM.planlar.some(p => !p.bolum) ? oku(klasor) : {};
  for (const p of FILM.planlar) if (p.bolum) D[p.ad] = (kasa[p.bolum.film] ??= oku(path.resolve(klasor, '..', p.bolum.film)))[p.bolum.plan];
  return D;
}

const RELEASES = path.resolve(process.env.MOTOR_RELEASES || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'releases'));
const tr = (x, n = 1) => Number(x).toFixed(n).replace('.', ','),
  ff = (a, o = {}) => spawnSync('ffmpeg', ['-hide_banner', '-nostats', ...a], { maxBuffer: 1 << 28, windowsHide: true, ...o }),
  al = async f => (fs.existsSync(f) ? import(pathToFileURL(f).href + '?z=' + fs.statSync(f).mtimeMs) : null);

// Kamera hükmü.  'titreme' izni yalnız yön değişimini bağışlar (vuruşta bir kez itilen kamera).  Sarsıntı da sınırı aşacaksa izin kendi sayısını söyler: { plan, olcu: 'titreme', sarsinti: 8, neden }.
//   Bir izin yanlış plana kopyalanabilir; o yüzden cümleye değil sayıya bakılır.
export function kameraHukmu(FILM, D) {
  const kalan = [],
    izinli = [],
    yetmez = [];
  let en = { sarsinti: 0 };
  for (const { ad } of FILM.planlar) {
    const c = D[ad]?.kamera;
    if (!c) {
      kalan.push(`${ad}: ölçülmemiş`);
      continue;
    }
    if (c.sarsinti > en.sarsinti) en = { ...c, ad };
    if (c.sarsinti <= 6 && c.yon <= 5) continue;
    const a = (FILM.kabul || []).find(x => x.olcu === 'titreme' && (!x.plan || x.plan === ad)),
      olculen = `${ad} ${tr(c.sarsinti)} px/kare, ${tr(c.yon)} dönüş/sn`;
    if (!a) kalan.push(olculen);
    else if (c.sarsinti > 6 && !(c.sarsinti <= a.sarsinti)) {
      const m = `${olculen} (yazılan izin ${a.sarsinti ? `en çok ${tr(a.sarsinti)} piksel diyor` : 'sarsıntıyı kapsamıyor, yalnız yön değişimini'})`;
      kalan.push(m);
      yetmez.push(m);
    } else izinli.push(`${olculen} (bilerek: ${a.neden})`);
  }
  return { kalan, izinli, yetmez, en };
}

// Bandın içinde yazı var mı: parlak (dolgu) pikselin 3 piksel yanında koyu (kontur) piksel.
function yaziPiksel(mp4, t, [y0, y1], en, boy) {
  const W = en >= boy ? 960 : 540,
    H = Math.round((W * boy) / en),
    kareAl = () =>
      ff([
        '-v',
        'error',
        '-ss',
        t.toFixed(3),
        '-i',
        mp4,
        '-frames:v',
        '1',
        '-vf',
        `scale=${W}:${H}`,
        '-f',
        'rawvideo',
        '-pix_fmt',
        'rgb24',
        '-',
      ]);
  let r = kareAl();
  for (let n = 0; n < 9 && (r.error || (r.status && /memory|allocat/i.test(String(r.stderr)))); n++) {
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 10000);
    r = kareAl();
  } // bellek o an doluysa yazı yok sanılmaz, beklenir
  if (r.error) throw new Error(`kare okunamadı (${t.toFixed(2)}. sn): ${r.error.message}`);
  const b = r.stdout;
  if (!b || b.length < W * H * 3) return 0;
  const m = (x, y) => {
    const i = (y * W + x) * 3;
    return Math.max(b[i], b[i + 1], b[i + 2]);
  };
  let n = 0;
  for (let y = Math.max(3, Math.round(y0 * H)); y < Math.min(H - 3, Math.round(y1 * H)); y++)
    for (let x = 3; x < W - 3; x++) {
      if (m(x, y) < 200) continue;
      for (let d = 1; d <= 3; d++)
        if (m(x - d, y) <= 50 || m(x + d, y) <= 50 || m(x, y - d) <= 50 || m(x, y + d) <= 50) {
          n++;
          break;
        }
    }
  return n;
}

export async function kapi({ klasor, FILM, dosya, guncelDegil = [] }) {
  const L = [],
    ekle = (ad, sorun, bilgi = '', muaf = null) =>
      L.push({
        ad,
        gecti: !sorun.length || !!muaf,
        not: sorun.length ? sorun.join('; ') + (muaf ? `  (bilerek: ${muaf})` : '') : bilgi,
        muaf: sorun.length && muaf ? muaf : null,
      }),
    T = FILM.teslim || {};
  const p = JSON.parse(
      spawnSync(
        'ffprobe',
        ['-v', 'error', '-show_entries', 'format=duration:stream=codec_type,width,height,r_frame_rate', '-of', 'json', dosya],
        { encoding: 'utf8', windowsHide: true },
      ).stdout || '{}',
    ),
    v = p.streams?.find(s => s.codec_type === 'video'),
    ses = p.streams?.some(s => s.codec_type === 'audio'),
    sure = Number(p.format?.duration);
  if (!v || !(sure > 0)) throw new Error('video okunamadı: ' + dosya);
  const en = v.width,
    boy = v.height,
    dikey = boy >= en,
    bant = dikey
      ? { ust: [270 / 1920, 395 / 1920], alt: [1340 / 1920, 1600 / 1920] }
      : { ust: [50 / 1080, 135 / 1080], alt: [870 / 1080, 1000 / 1080] };
  // 1 üst başlık: kodda değil, resimde aranır
  const YAZI = FILM.yazi ? (await al(path.join(klasor, FILM.yazi)))?.YAZI : null;
  {
    const s = [];
    if (!YAZI?.ust?.length) s.push(FILM.yazi ? `${FILM.yazi} içinde ust yok` : "film.js'te yazi yok, üst başlık yazılmamış");
    else if (/buraya$/i.test([].concat(YAZI.ust).join(' '))) s.push('şablonun başlığı duruyor, filmin kendi başlığını yaz');
    else {
      const an = [Math.min(1, sure * 0.08)];
      for (let t = an[0] + 2.5; t < sure - 1; t += 2.5) an.push(t);
      an.push(sure - 0.25); // baştan sona: iki buçuk saniyede bir
      const yok = an.filter(t => yaziPiksel(dosya, t, bant.ust, en, boy) < 120);
      if (yok.length)
        s.push(
          `${yok.length}/${an.length} anda görünmüyor: ${yok
            .slice(0, 6)
            .map(t => tr(t))
            .join(', ')}${yok.length > 6 ? ' ...' : ''}. sn`,
        );
    }
    ekle('üst başlık', s, typeof YAZI?.ust === 'string' ? `"${YAZI.ust}"` : 'bölüm bölüm', T.baslik);
  }
  // 2 altyazı: sesi olan her sözün, tam ortasındaki kelimede
  {
    const SOZ = (await al(path.join(klasor, 'satirlar.js')))?.SATIRLAR || {},
      SES = (await al(path.join(klasor, 'ses.mjs')))?.SES,
      s = [],
      kelimeli = Object.entries(SOZ).filter(([, x]) => x.kelime?.length);
    let n = 0;
    for (const [ad, x] of kelimeli) {
      const k = x.kelime[Math.floor(x.kelime.length / 2)],
        t = x.bas + (k[1] + k[2]) / 2;
      if (t >= Math.min(sure, x.kes ?? Infinity)) continue;
      if (yaziPiksel(dosya, t, x.yer || YAZI?.yer ? [0.05, 0.98] : bant.alt, en, boy) < 90) s.push(`"${ad}" ${tr(t)} sn'de görünmüyor`);
      else n++;
    }
    if (!kelimeli.length && SES?.kanallar?.some(k => k.soz)) s.push("söz var, altyazısı yok (sözler satirlar.js'e yazılmamış)");
    ekle('altyazı', s, kelimeli.length ? `${n}/${kelimeli.length} söz` : 'filmde söz yok', T.altyazi);
  }
  // 3 hareket ve 4 kamera: denetimin kendi sonucu
  const D = denetimOku(klasor, FILM),
    uyarilar = [];
  {
    const s = [...guncelDegil];
    for (const { ad } of FILM.planlar) {
      if (!D[ad]) s.push(`${ad} denetlenmemiş`);
      else {
        if (!D[ad].gecti) s.push(`${ad} denetimden kaldı`);
        uyarilar.push(...D[ad].bulgular.filter(b => b.duzey !== 'dur' && b.olcu !== 'titreme').map(b => ({ plan: ad, ...b })));
      }
    }
    ekle(
      'hareket',
      s,
      uyarilar.length
        ? `${uyarilar.length} uyarı, gözle bak: ${uyarilar
            .slice(0, 3)
            .map(b => `${b.plan}: ${b.mesaj}`)
            .join('; ')}`
        : 'temiz',
    );
  }
  {
    const { kalan: s, izinli: kb, en: k } = kameraHukmu(FILM, D);
    ekle(
      'kamera',
      s.length ? ['titriyor: ' + s.join('; ') + ' (sınır 6 ve 5; çaresi kameraSuz, 1-oyun/cekirdek/kamerasuz.js)'] : [],
      kb.length ? kb.join('; ') : `en çok ${tr(k.sarsinti)} px/kare`,
    );
  }
  // 5 süre ve biçim
  {
    const s = [],
      fps = v.r_frame_rate.split('/').map(Number),
      o = FILM.orijinal ? sure / FILM.orijinal : null;
    if (en !== 1080 || boy !== 1920) {
      if (dikey || !T.yatay) s.push(`${en}x${boy}, dikey film 1080x1920 olmalı`);
    }
    if (Math.abs(fps[0] / (fps[1] || 1) - 30) > 0.01) s.push('30 kare/sn değil');
    if (o && (o < 0.85 || o > 1.15)) s.push(`referansın ${tr(o, 2)} katı (0,85-1,15 olmalı)`);
    if (!o && fs.existsSync(path.join(klasor, 'orijinal', 'klip.mp4')))
      s.push("orijinal/klip.mp4 var ama film.js'te orijinal: <örnek alınan bölümün saniyesi> yazmıyor, süre kıyaslanamadı");
    if (ses) {
      const r = ff(['-i', dosya, '-af', 'silencedetect=n=-45dB:d=3.0', '-f', 'null', '-'], { encoding: 'utf8' }),
        u = [...(r.stderr || '').matchAll(/silence_start: (-?[\d.]+)/g)]
          .map(m => Math.max(0, Number(m[1])))
          .filter(t => !(FILM.izin || []).some(([a, b, tur]) => tur === 'sessiz' && t >= a - 0.1 && t < b));
      if (u.length) s.push(`3 sn'den uzun sessizlik: ${u.map(x => tr(x)).join(', ')}. sn`);
    }
    ekle('süre', s, `${tr(sure)} sn${o ? `, referansın ${tr(o, 2)} katı` : ''}${dikey ? '' : `, yatay (${T.yatay})`}`, T.sure);
  }
  // 6 görüntü: kodlanmış dosyanın kusur taraması
  {
    let r;
    for (let n = 0; ; n++)
      try {
        r = await kusurTara(dosya, { en, boy });
        break;
      } catch (e) {
        if (n < 6 && /memory|allocat/i.test(e.message)) {
          await new Promise(z => setTimeout(z, 15000));
          continue;
        }
        r = { hata: e.message };
        break;
      } // bellek o an doluysa yer açılınca yeniden
    ekle(
      'görüntü',
      r.hata
        ? ['tarama çalışmadı: ' + r.hata]
        : r.kusurlu.length
          ? [`${r.kusurlu.length} kare işaretli: ilki ${tr(r.kusurlu[0].sn, 2)}. sn, ${r.kusurlu[0].ne}`]
          : [],
      'kusurlu kare yok',
    );
  }
  // 7 ses düzeyi
  {
    const s = [];
    let b = '';
    if (!ses) s.push('ses yok');
    else {
      const r = ff(['-i', dosya, '-vn', '-af', 'ebur128=peak=true', '-f', 'null', '-'], { encoding: 'utf8' }),
        z = (r.stderr || '').slice((r.stderr || '').lastIndexOf('Summary:')),
        I = Number((z.match(/I:\s+(-?[\d.]+) LUFS/) || [])[1]),
        P = Number((z.match(/Peak:\s+(-?[\d.]+) dBFS/) || [])[1]);
      b = `${tr(I)} LUFS, tepe ${tr(P)} dB`;
      if (!(Math.abs(I + 16) <= 1)) s.push(`${tr(I)} LUFS (−16 ±1 olmalı; ses.mjs'te hedef: { lufs: -16, tepe: -2 } yazıyor mu)`);
      if (!(P <= -2)) s.push(`tepe ${tr(P)} dB (en çok −2)`);
    }
    ekle('ses', s, b, T.ses);
  }
  return { gecti: L.every(x => x.gecti), maddeler: L, uyarilar, sure, en, boy };
}

const esit = (a, b) => fs.statSync(a).size === fs.statSync(b).size && Buffer.compare(fs.readFileSync(a), fs.readFileSync(b)) === 0;
// releases/<ad>_rN: verilen sürüm adı ya da sıradaki boş numara.  Aynı dosya zaten oradaysa yenisi açılmaz.
export function koy({ FILM, dosya, surum, sonuc, klasor, releases = RELEASES }) {
  fs.mkdirSync(releases, { recursive: true });
  const L = fs
    .readdirSync(releases)
    .map(d => [d, new RegExp(`^${FILM.ad.replace(/[^\p{L}\d_]/gu, '\\$&')}_r(\\d+)$`).exec(d)])
    .filter(x => x[1])
    .map(x => [x[0], Number(x[1][1])]);
  for (const [d] of L) {
    const f = path.join(releases, d, `${d}.mp4`);
    if (fs.existsSync(f) && esit(f, dosya)) return { yol: path.join(releases, d), vardi: true };
  }
  const ad = /^r\d+$/.test(surum || '') ? `${FILM.ad}_${surum}` : `${FILM.ad}_r${Math.max(0, ...L.map(x => x[1])) + 1}`,
    yol = path.join(releases, ad);
  if (fs.existsSync(yol)) throw new Error(`${yol} zaten var ve içindeki dosya başka; yeni sürüm adı ver: --ad rN`);
  let S = {};
  try {
    S = JSON.parse(fs.readFileSync(path.join(ciktiKlasoru(klasor), 'sure.json'), 'utf8'));
  } catch {}
  fs.mkdirSync(yol);
  fs.copyFileSync(dosya, path.join(yol, `${ad}.mp4`));
  const zayif = [
    ...sonuc.maddeler.filter(m => m.muaf).map(m => `${m.ad}: ${m.not}`),
    ...sonuc.uyarilar.map(b => `${b.plan}: ${b.mesaj}${b.neden ? ` (bilerek: ${b.neden})` : ''}`),
  ];
  fs.writeFileSync(
    path.join(yol, 'NOTES.md'),
    [
      `# ${ad}`,
      '',
      `${new Date().toLocaleString('tr-TR', { dateStyle: 'long', timeStyle: 'short' })}. Kaynağı \`filmler/${FILM.ad}\`, ${tr(sonuc.sure)} sn, ${sonuc.en}x${sonuc.boy}.`,
      '',
      '## Planlar',
      '',
      '| Plan | Başlar | Sürer |',
      '|---|---|---|',
      ...FILM.planlar.map(p => `| ${p.ad} | ${tr(p.t0, 2)} | ${tr(p.sure, 2)} |`),
      '',
      '## Teslim kapısı',
      '',
      '| Madde | Sonuç | Not |',
      '|---|---|---|',
      ...sonuc.maddeler.map(m => `| ${m.ad} | ${m.gecti ? 'geçti' : 'KALDI'} | ${m.not} |`),
      '',
      '## Zayıf noktalar',
      '',
      ...(zayif.length ? zayif.map(z => `- ${z}`) : ['- Ölçülerin gördüğü kusur yok. Gözle bakılacaklar elle eklenir.']),
      '',
    ].join('\n'),
  );
  return { yol, vardi: false };
}
