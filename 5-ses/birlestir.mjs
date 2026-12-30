// Bir filmin cikti/<plan>.mp4 dosyalarını film.js sırasıyla yeniden kodlamadan birleştirir.
// Önce her planın kare sayısı, ölçüsü, fps'i, piksel biçimi ve bt709/tv renk etiketleri
// doğrulanır. cikti/ses.wav AAC 320k olarak eklenir; geçici dosyaya yazılıp doğrulandıktan
// sonra faststart'lı asıl çıktı adına taşınır. ffmpeg çıkış kodu ve hata metni gizlenmez.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ciktiKlasoru, planVideosu } from '../ortak/yer.mjs';
import { kodlayiciSec } from '../4-cizim/surucu/kodlayici.mjs';
import {
  hata,
  sayiMi,
  dosyaKontrol,
  ffmpeg,
  ffprobeJson,
  modulYukle,
  filmDogrula,
  filmToplamKare,
  planKareSayisi,
  rasyonSayi,
  akisSuresi,
} from './ortak.mjs';

const RENK_BEKLE = Object.freeze({
  color_space: 'bt709',
  color_transfer: 'bt709',
  color_primaries: 'bt709',
  color_range: 'tv',
});

function argumanOku(argv) {
  let filmKlasoru = null;
  let ad = null;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--ad') {
      const deger = argv[++i];
      if (!deger) throw hata('--ad için bir ad gerekli');
      ad = deger;
    } else if (arg.startsWith('--ad=')) {
      ad = arg.slice(5);
      if (!ad) throw hata('--ad için bir ad gerekli');
    } else if (arg.startsWith('-')) {
      throw hata(`Bilinmeyen seçenek: ${arg}`);
    } else if (!filmKlasoru) {
      filmKlasoru = arg;
    } else {
      throw hata(`Fazla argüman: ${arg}`);
    }
  }
  if (!filmKlasoru) throw hata('Kullanım: node birlestir.mjs <film klasörü> [--ad r1]');
  if (ad !== null && !guvenliAd(ad)) throw hata(`--ad dosya adı için güvenli değil: ${ad}`);
  return { filmKlasoru: path.resolve(filmKlasoru), ad };
}

function guvenliAd(ad) {
  return typeof ad === 'string' && ad.length > 0 && ad !== '.' && ad !== '..' && !/[\\/:*?"<>|]/.test(ad);
}

function beklenenPikselBicimi(film) {
  const deger = film.pix_fmt ?? film.pixFmt ?? 'yuv420p';
  if (typeof deger !== 'string' || !deger) throw hata('film piksel biçimi boş olamaz');
  return deger;
}

function planDosyasiniDogrula(plan, film, klasor, beklenenPix) {
  const dosya = planVideosu(klasor, plan);
  dosyaKontrol(dosya, `Plan '${plan.ad}' videosu`);
  let bilgi;
  try {
    bilgi = ffprobeJson(dosya, [
      '-select_streams',
      'v:0',
      '-count_packets',
      '-show_entries',
      'stream=codec_name,width,height,r_frame_rate,avg_frame_rate,pix_fmt,color_space,color_transfer,color_primaries,color_range,nb_read_packets,nb_frames,duration',
    ]);
  } catch (e) {
    throw hata(`plan '${plan.ad}' ffprobe ile okunamadı: ${e.message}`);
  }
  const akis = bilgi.streams?.[0];
  if (!akis) throw hata(`plan '${plan.ad}' içinde video akışı yok: ${dosya}`);
  const beklenenKare = planKareSayisi(plan, film.fps);
  const olculenKare = Number(akis.nb_read_packets ?? akis.nb_frames);
  if (!Number.isInteger(olculenKare) || olculenKare !== beklenenKare) {
    throw hata(
      `plan '${plan.ad}' kare sayısı tutmuyor: beklenen ${beklenenKare}, ölçülen ${Number.isFinite(olculenKare) ? olculenKare : 'yok'}`,
    );
  }
  if (Number(akis.width) !== film.en || Number(akis.height) !== film.boy) {
    throw hata(`plan '${plan.ad}' ölçüsü tutmuyor: beklenen ${film.en}x${film.boy}, ölçülen ${akis.width}x${akis.height}`);
  }
  const rFps = rasyonSayi(akis.r_frame_rate);
  const avgFps = rasyonSayi(akis.avg_frame_rate);
  if (!sayiMi(rFps) || Math.abs(rFps - film.fps) > 1e-4 || (sayiMi(avgFps) && Math.abs(avgFps - film.fps) > 1e-4)) {
    throw hata(`plan '${plan.ad}' fps'i tutmuyor: beklenen ${film.fps}, r=${akis.r_frame_rate}, avg=${akis.avg_frame_rate}`);
  }
  if (akis.pix_fmt !== beklenenPix) {
    throw hata(`plan '${plan.ad}' piksel biçimi tutmuyor: beklenen ${beklenenPix}, ölçülen ${akis.pix_fmt}`);
  }
  for (const [alan, beklenen] of Object.entries(RENK_BEKLE)) {
    if (akis[alan] !== beklenen) {
      throw hata(`plan '${plan.ad}' renk etiketi yanlış: ${alan} beklenen ${beklenen}, ölçülen ${akis[alan] ?? 'yok'}`);
    }
  }
  return { ad: plan.ad, dosya, kare: olculenKare, codec: akis.codec_name, sure: akis.duration };
}

// 4-cizim/surucu/kodlayici.mjs'teki kodlamanın aynısı (o dosyaya dokunmak bütün filmleri eskitir): dikişli plan öbürleriyle kopyalanarak eklenir, ayarlar aynı kalmalı
export const videoAyari = ad => [
  ...(ad === 'h264_nvenc'
    ? [
        '-c:v',
        'h264_nvenc',
        '-preset',
        'p7',
        '-tune',
        'hq',
        '-rc',
        'vbr',
        '-cq',
        '17',
        '-b:v',
        '0',
        '-spatial-aq',
        '1',
        '-temporal-aq',
        '1',
      ]
    : ['-c:v', 'libx264', '-crf', '15', '-preset', 'medium']),
  '-pix_fmt',
  'yuv420p',
  '-color_range',
  'tv',
  '-colorspace',
  'bt709',
  '-color_primaries',
  'bt709',
  '-color_trc',
  'bt709',
  '-bsf:v',
  'h264_metadata=colour_primaries=1:transfer_characteristics=1:matrix_coefficients=1:video_full_range_flag=0',
];
// Dikiş (film.dikis, ortak/dizi.js): iki parçanın birleştiği yerde yalnız iki komşu plan yeniden kodlanır; kare sayısı değişmez.
//   erit: öncekinin son iki karesi sonrakinin ilk karesiyle (%20, %40), sonrakinin ilk iki karesi öncekinin son karesiyle (%60 yeni, %80 yeni) karışır
//     kare: 5   daha uzun erime: kesmenin iki yanında beşer kare (yazılmazsa 2).  Karşı planın donmuş karesi karışır, o yüzden yarım saniyeyi geçmesin
//   karart: önceki son sekiz karede siyaha iner, sonraki ilk sekiz karede siyahtan çıkar
export function dikisYap(dikis, planlar, klasor, ek, gecici, fps) {
  if (!dikis?.length) return;
  const kod = videoAyari(kodlayiciSec()),
    bul = ad =>
      planlar.find(p => p.ad === ad) ??
      (() => {
        throw hata(`dikiş: plan yok: ${ad}`);
      })();
  const yaz = (p, girdiler, filtre) => {
    const cik = path.join(klasor, `.dikis-${ek}-${gecici.length}.mp4`);
    gecici.push(cik);
    ffmpeg([
      '-loglevel',
      'error',
      ...girdiler.flatMap(g => ['-i', g]),
      '-filter_complex',
      filtre,
      '-map',
      '[o]',
      '-frames:v',
      String(p.kare),
      ...kod,
      cik,
    ]);
    return cik;
  };
  const tek = (n, bas) => `[${n}:v]trim=start_frame=${bas}:end_frame=${bas + 1},loop=loop=-1:size=1:start=0,setpts=N/FRAME_RATE/TB`;
  const no = `round(T*${fps})`; // karenin sırası; süzgecin kendi sayacı sürüme göre 0'dan ya da 1'den başlıyor
  for (const { once, sonra, tur, kare: h = 2 } of dikis) {
    if (!Number.isInteger(h) || h < 1 || h > 8) throw hata(`dikiş: kare 1-8 arası tam sayı olmalı: ${once} / ${sonra}`);
    const a = bul(once),
      b = bul(sonra),
      A = a.dosya,
      B = b.dosya,
      n = a.kare;
    if (n < 9 || b.kare < 9 || n < h * 2 || b.kare < h * 2) throw hata(`dikiş: plan çok kısa: ${once} / ${sonra}`);
    if (tur === 'karart') {
      a.dosya = yaz(a, [A], `[0:v]fade=t=out:start_frame=${n - 8}:nb_frames=8[o]`);
      b.dosya = yaz(b, [B], '[0:v]fade=t=in:start_frame=0:nb_frames=8[o]');
      continue;
    }
    a.dosya = yaz(
      a,
      [A, B],
      `${tek(1, 0)}[k];[0:v]setpts=N/FRAME_RATE/TB[v];[v][k]blend=shortest=1:all_expr='if(lt(${no},${n - h}),A,A+(B-A)*(${no}-${n - h - 1})/${2 * h + 1})'[o]`,
    );
    b.dosya = yaz(
      b,
      [B, A],
      `${tek(1, n - 1)}[k];[0:v]setpts=N/FRAME_RATE/TB[v];[v][k]blend=shortest=1:all_expr='if(gte(${no},${h}),A,B+(A-B)*(${h + 1}+${no})/${2 * h + 1})'[o]`,
    );
  }
}

function concatListesiYaz(listeYol, dosyalar) {
  const satirlar = dosyalar.map(dosya => {
    const duz = dosya.replace(/\\/g, '/').replace(/'/g, "'\\''");
    return `file '${duz}'`;
  });
  fs.writeFileSync(listeYol, `${satirlar.join('\n')}\n`, 'utf8');
}

function videoAkisi(bilgi) {
  return bilgi.streams?.find(s => s.codec_type === 'video') ?? bilgi.streams?.[0];
}

function sesAkisi(bilgi) {
  return bilgi.streams?.find(s => s.codec_type === 'audio');
}

function faststartMi(dosya) {
  const fd = fs.openSync(dosya, 'r');
  try {
    const boyut = fs.fstatSync(fd).size;
    let konum = 0;
    const bas = Buffer.alloc(16);
    while (konum + 8 <= boyut) {
      fs.readSync(fd, bas, 0, 16, konum);
      let atomBoyut = bas.readUInt32BE(0);
      const tur = bas.toString('latin1', 4, 8);
      if (atomBoyut === 1) atomBoyut = Number(bas.readBigUInt64BE(8));
      if (tur === 'moov') return true;
      if (tur === 'mdat') return false;
      if (atomBoyut < 8) return false;
      konum += atomBoyut;
    }
    return false;
  } finally {
    fs.closeSync(fd);
  }
}

function birlesikDosyayiDogrula(dosya, film, beklenenKare, beklenenPix) {
  const bilgi = ffprobeJson(dosya, [
    '-count_packets',
    '-show_entries',
    'format=duration:stream=codec_type,codec_name,width,height,r_frame_rate,avg_frame_rate,pix_fmt,color_space,color_transfer,color_primaries,color_range,nb_read_packets,channels,sample_rate,bit_rate,duration',
  ]);
  const video = videoAkisi(bilgi);
  const ses = sesAkisi(bilgi);
  if (!video) throw hata('Birleşik dosyada video akışı yok');
  if (!ses) throw hata('Birleşik dosyada ses akışı yok');
  const olculenKare = Number(video.nb_read_packets);
  if (!Number.isInteger(olculenKare) || olculenKare !== beklenenKare) {
    throw hata(
      `Birleşik dosyanın kare sayısı tutmuyor: beklenen ${beklenenKare}, ölçülen ${Number.isFinite(olculenKare) ? olculenKare : 'yok'}`,
    );
  }
  if (Number(video.width) !== film.en || Number(video.height) !== film.boy) {
    throw hata(`Birleşik dosyanın ölçüsü tutmuyor: ${video.width}x${video.height} / ${film.en}x${film.boy}`);
  }
  const fps = rasyonSayi(video.r_frame_rate);
  if (!sayiMi(fps) || Math.abs(fps - film.fps) > 1e-4) throw hata(`Birleşik dosyanın fps'i tutmuyor: ${video.r_frame_rate} / ${film.fps}`);
  if (video.pix_fmt !== beklenenPix) throw hata(`Birleşik dosyanın piksel biçimi tutmuyor: ${video.pix_fmt} / ${beklenenPix}`);
  for (const [alan, beklenen] of Object.entries(RENK_BEKLE)) {
    if (video[alan] !== beklenen)
      throw hata(`Birleşik dosyanın renk etiketi yanlış: ${alan}=${video[alan] ?? 'yok'} (beklenen ${beklenen})`);
  }
  if (ses.codec_name !== 'aac') throw hata(`Birleşik dosyanın ses kodeği AAC değil: ${ses.codec_name}`);
  if (Number(ses.sample_rate) !== 48000 || Number(ses.channels) !== 2) {
    throw hata(`Birleşik dosyanın sesi 48 kHz stereo değil: ${ses.sample_rate} Hz, ${ses.channels} kanal`);
  }
  const videoSure = akisSuresi(video, bilgi.format);
  const sesSure = akisSuresi(ses, bilgi.format);
  if (!sayiMi(videoSure) || !sayiMi(sesSure)) throw hata('Birleşik dosyanın görüntü/ses süresi okunamadı');
  const kareSuresi = 1 / film.fps;
  const fark = Math.abs(videoSure - sesSure);
  if (fark + 1e-6 >= kareSuresi) {
    throw hata(`Birleşik dosyada görüntü/ses süresi farkı bir kareden fazla: ${fark.toFixed(4)} sn (kare ${kareSuresi.toFixed(4)} sn)`);
  }
  if (!faststartMi(dosya)) throw hata('Birleşik dosya faststart değil (moov, mdat içinde)');
  return { kare: olculenKare, videoSure, sesSure, fark };
}

function atomikTasi(gecici, hedef) {
  try {
    fs.renameSync(gecici, hedef);
  } catch (e) {
    if (!['EEXIST', 'EPERM', 'EACCES'].includes(e.code)) throw e;
    fs.rmSync(hedef, { force: true });
    fs.renameSync(gecici, hedef);
  }
}

export async function birlestir(filmKlasoruGirdi, ad = null) {
  const filmKlasoru = path.resolve(filmKlasoruGirdi);
  if (ad != null && !guvenliAd(ad)) throw hata(`--ad dosya adı için güvenli değil: ${ad}`);
  const film = filmDogrula(await modulYukle(path.join(filmKlasoru, 'film.js'), 'FILM'));
  if (!guvenliAd(film.ad)) throw hata(`film.ad dosya adı için güvenli değil: ${film.ad}`);
  const cikis = ciktiKlasoru(filmKlasoru);
  const beklenenPix = beklenenPikselBicimi(film);
  const planlar = film.planlar.map(plan => planDosyasiniDogrula(plan, film, filmKlasoru, beklenenPix));
  const sesYol = path.join(cikis, 'ses.wav');
  dosyaKontrol(sesYol, 'Ses dosyası');
  const sesBilgi = ffprobeJson(sesYol, ['-select_streams', 'a:0', '-show_entries', 'stream=codec_type,channels,sample_rate']);
  if (!sesAkisi(sesBilgi)) throw hata(`ses.wav içinde ses akışı yok: ${sesYol}`);
  const ilkCodec = planlar[0].codec;
  for (const plan of planlar.slice(1)) {
    if (plan.codec !== ilkCodec) {
      throw hata(`plan '${plan.ad}' video kodeği diğer planlarla aynı değil: ${plan.codec} / ${ilkCodec}`);
    }
  }
  const toplamKare = filmToplamKare(film);
  const toplamSure = toplamKare / film.fps;
  const sonAd = ad ? `${film.ad}_${ad}.mp4` : `${film.ad}.mp4`;
  const hedefYol = path.join(cikis, sonAd);
  const ek = `${process.pid}-${Date.now()}`;
  const listeYol = path.join(cikis, `.birlestir-${ek}.txt`);
  const geciciYol = path.join(cikis, `.birlestir-${ek}.mp4`);
  const dikisler = [];
  try {
    dikisYap(film.dikis, planlar, cikis, ek, dikisler, film.fps);
    concatListesiYaz(
      listeYol,
      planlar.map(p => p.dosya),
    );
    ffmpeg([
      '-loglevel',
      'error',
      '-f',
      'concat',
      '-safe',
      '0',
      '-i',
      listeYol,
      '-i',
      sesYol,
      '-map',
      '0:v:0',
      '-map',
      '1:a:0',
      '-c:v',
      'copy',
      '-c:a',
      'aac',
      '-b:a',
      '320k',
      '-ar',
      '48000',
      '-ac',
      '2',
      '-movflags',
      '+faststart',
      geciciYol,
    ]);
    dosyaKontrol(geciciYol, 'Birleşik geçici dosya');
    const denetim = birlesikDosyayiDogrula(geciciYol, film, toplamKare, beklenenPix);
    atomikTasi(geciciYol, hedefYol);
    return {
      dosya: hedefYol,
      film: film.ad,
      ad,
      kare: toplamKare,
      sure: toplamSure,
      planlar: planlar.map(p => p.ad),
      sesKodek: 'aac',
      sesBitHizi: '320k',
      ...denetim,
    };
  } finally {
    for (const yol of [listeYol, geciciYol, ...dikisler]) {
      try {
        fs.rmSync(yol, { force: true });
      } catch {}
    }
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url))) {
  try {
    const { filmKlasoru, ad } = argumanOku(process.argv.slice(2));
    const sonuc = await birlestir(filmKlasoru, ad);
    console.log(`BİRLEŞTİRİLDİ: ${sonuc.dosya}`);
    console.log(`  ${sonuc.kare} kare / ${sonuc.sure.toFixed(3)} sn | ${sonuc.planlar.length} plan | AAC 320k | faststart`);
  } catch (e) {
    console.error(`HATA: ${e.message}`);
    process.exitCode = 1;
  }
}
