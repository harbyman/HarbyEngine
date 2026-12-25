// yan.mjs: filmi orijinaliyle yan yana koyar (yargı orijinale göre verilir).  Ekran kartı istemez.
//   node motor.mjs yan <ad> [plan ...]
//     cikti/yan/<ad>.mp4     solda biz, sağda orijinal; ses bizden
//     cikti/yan/<plan>.jpg   şerit: saniyede 8 kare; her karede üstte biz (planın saati), altta orijinal (klibin saati), aynı an.  Uzun plan sayfalara bölünür: <plan>_2.jpg
//   Orijinal:   <film>/orijinal/klip.mp4        Sahne bu klasörden resim okumadıkça buraya konan dosya planları eskitmez.
//   Hangi plan orijinalin neresi:   <film>/orijinal/planlar.json   { "A1": [0, 2.1], "A2": [2.1, 4.8] }   (klibin saniyeleri).  Yazılmayan plan klibe boyca yayılır.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { ciktiKlasoru } from './yer.mjs';
import { YAZITIPI } from './ortam.mjs';

const SIK = 8,
  SATIR = 3;
// ffmpeg'ler hafif çalışır: ikişer iş parçacığı, boş belleğe göre en çok üçü birden.  Bellek o an doluysa (kartta çekim varken olur) bekleyip yeniden dener.
const ayniAnda = () => Math.max(1, Math.min(3, Math.floor((os.freemem() / 2 ** 30 - 0.7) / 0.5)));
const bir = args =>
  new Promise((ol, yok) => {
    const s = spawn('ffmpeg', ['-y', '-hide_banner', '-loglevel', 'error', '-filter_complex_threads', '2', ...args], {
      cwd: path.dirname(YAZITIPI),
      windowsHide: true,
      stdio: ['ignore', 'ignore', 'pipe'],
    });
    let h = '';
    s.stderr.on('data', d => {
      h += d;
    });
    s.on('error', yok);
    s.on('close', k => ol(k ? h.trim() || `çıkış kodu ${k}` : ''));
  });
const kos = async args => {
  for (let n = 0; ; n++) {
    const h = await bir(args);
    if (!h) return;
    if (n >= 8 || !/malloc|memory|allocat/i.test(h)) throw new Error('ffmpeg: ' + h.split('\n')[0]);
    await new Promise(z => setTimeout(z, 10000));
  }
};
const olc = f => {
  const r = spawnSync(
    'ffprobe',
    ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height:format=duration', '-of', 'json', f],
    { encoding: 'utf8' },
  );
  try {
    const j = JSON.parse(r.stdout),
      sure = Number(j.format.duration);
    if (sure > 0) return { en: j.streams[0].width, boy: j.streams[0].height, sure };
  } catch {}
  throw new Error('video okunamadı: ' + f);
};
const x = n => n.toFixed(4),
  yaziKoy = (metin, boy, ek = '') =>
    `drawtext=fontfile=${path.basename(YAZITIPI)}:text='${metin}':x=6:y=6:fontsize=${boy}:fontcolor=white:borderw=2:bordercolor=black${ek}`;
const saat = (bas, hiz) => {
  const t = `(${x(bas)}+n*${(hiz / SIK).toFixed(6)}+0.0001)`;
  return `%{eif\\:floor(${t})\\:d}.%{eif\\:floor(mod(${t}*100,100))\\:d\\:2}`;
}; // karenin kendi saati

export async function yanYana({ klasor, FILM, planlar, dosya, yaz = console.log }) {
  const orijinal = path.join(klasor, 'orijinal', 'klip.mp4'),
    yerler = path.join(klasor, 'orijinal', 'planlar.json'),
    cikis = path.join(ciktiKlasoru(klasor), 'yan'),
    gecici = path.join(cikis, `_${process.pid}`);
  if (!fs.existsSync(orijinal)) throw new Error(`referans klip yok, buraya koy: ${orijinal}`);
  const yer = fs.existsSync(yerler) ? JSON.parse(fs.readFileSync(yerler, 'utf8')) : {},
    O = olc(orijinal),
    tum = FILM.planlar.at(-1).t0 + FILM.planlar.at(-1).sure,
    oran = O.sure / tum,
    yatay = O.en > O.boy,
    yayilan = [],
    parcalar = [],
    is = [];
  for (const ad of Object.keys(yer))
    if (!FILM.planlar.some(p => p.ad === ad)) throw new Error(`orijinal/planlar.json: film.js'te böyle bir plan yok: ${ad}`);
  fs.mkdirSync(gecici, { recursive: true });
  // şeritte bir hücrenin eni ve sıradaki kare sayısı: yatay klipte yüzler okunsun diye iki kat geniş
  const EN = yatay ? 480 : 240,
    SIRADA = yatay ? 5 : 10,
    biz = yatay ? `scale=-2:${EN},pad=${EN}:${EN}:(ow-iw)/2:0` : `scale=${EN}:-2`,
    onlar = `scale=${EN}:-2`,
    kutu = yatay ? 'scale=960:-2,pad=960:960:0:(oh-ih)/2' : 'scale=-2:960';
  for (const p of planlar) {
    const [o0, o1] = yer[p.ad] ?? (yayilan.push(p.ad), [p.t0 * oran, (p.t0 + p.sure) * oran]);
    if (!(o0 >= 0 && o1 > o0)) throw new Error(`orijinal/planlar.json ${p.ad}: [başı, sonu] saniye olmalı`);
    if (o0 >= O.sure) throw new Error(`orijinal/planlar.json ${p.ad}: ${o0}. saniye klibin dışında (klip ${O.sure.toFixed(1)} sn)`);
    const hiz = (o1 - o0) / p.sure,
      n = Math.max(1, Math.floor(p.sure * SIK + 1e-6)),
      parca = path.join(gecici, `${p.ad}.mp4`),
      esle = `setpts=(PTS-STARTPTS)*${x(1 / hiz)}`,
      son = 'tpad=stop_mode=clone:stop_duration=2';
    const giris = [
      '-threads',
      '2',
      '-ss',
      x(p.t0),
      '-t',
      x(p.sure),
      '-i',
      dosya,
      '-threads',
      '2',
      '-ss',
      x(o0),
      '-t',
      x(o1 - o0),
      '-i',
      orijinal,
    ];
    parcalar.push(parca);
    is.push(() =>
      kos([
        ...giris,
        '-filter_complex',
        `[0:v]fps=30,scale=-2:960,setsar=1,${yaziKoy(p.ad, 34)},${son}[a];[1:v]${esle},fps=30,${kutu},setsar=1,${yaziKoy('referans ' + o0.toFixed(1), 34)},${son}[b];[a][b]hstack[v]`,
        '-map',
        '[v]',
        '-map',
        '0:a?',
        '-t',
        x(p.sure),
        '-c:v',
        'libx264',
        '-threads',
        '2',
        '-crf',
        '20',
        '-preset',
        'veryfast',
        '-pix_fmt',
        'yuv420p',
        '-c:a',
        'aac',
        parca,
      ]),
    );
    is.push(async () => {
      await kos([
        ...giris,
        '-filter_complex',
        `[0:v]setpts=PTS-STARTPTS,fps=${SIK}:round=near,${biz},setsar=1,${yaziKoy(p.ad + ' ' + saat(0, 1), 22)},${son}[a];[1:v]${esle},fps=${SIK}:round=near,${onlar},setsar=1,${yaziKoy(saat(o0, hiz), 18)},${son}[b];[a][b]vstack,trim=end_frame=${n},tile=${SIRADA}x${Math.min(SATIR, Math.ceil(n / SIRADA))}[v]`,
        '-map',
        '[v]',
        '-fps_mode',
        'passthrough',
        '-q:v',
        '3',
        path.join(gecici, `${p.ad}__%d.jpg`),
      ]);
      for (const f of fs.readdirSync(cikis))
        if (
          f.endsWith('.jpg') &&
          (f === `${p.ad}.jpg` ||
            (f.startsWith(p.ad + '_') && /^\d+\.jpg$/.test(f.slice(p.ad.length + 1)) && !FILM.planlar.some(q => q.ad + '.jpg' === f)))
        )
          fs.rmSync(path.join(cikis, f));
      for (let s = 1; fs.existsSync(path.join(gecici, `${p.ad}__${s}.jpg`)); s++)
        fs.renameSync(path.join(gecici, `${p.ad}__${s}.jpg`), path.join(cikis, `${p.ad}${s > 1 ? '_' + s : ''}.jpg`));
    });
  }
  try {
    await Promise.all(
      Array.from({ length: Math.min(ayniAnda(), is.length) }, async () => {
        while (is.length) await is.shift()();
      }),
    );
    const liste = path.join(gecici, 'liste.txt'),
      ad =
        planlar.length === FILM.planlar.length
          ? FILM.ad
          : planlar
              .map(p => p.ad)
              .slice(0, 4)
              .join('_'),
      video = path.join(cikis, `${ad}.mp4`);
    fs.writeFileSync(liste, parcalar.map(f => `file '${f.replaceAll('\\', '/').replaceAll("'", "'\\''")}'`).join('\n'));
    await kos(['-f', 'concat', '-safe', '0', '-i', liste, '-c', 'copy', '-movflags', '+faststart', video]);
    yaz(`yan yana: ${video}  (solda biz)`);
    yaz(`şeritler: ${path.join(cikis, '<plan>.jpg')}  (${planlar.length} plan, üstte biz)`);
    if (yayilan.length)
      yaz(
        `not: ${yayilan.length} planın orijinaldeki yeri yazılmamış, klibe boyca yayıldı; tam oturması için orijinal/planlar.json: { "${yayilan[0]}": [başı, sonu] }`,
      );
    return { video, yayilan };
  } finally {
    fs.rmSync(gecici, { recursive: true, force: true });
  }
}
