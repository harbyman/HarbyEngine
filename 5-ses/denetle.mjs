// Bitmiş bir MP4 dosyasını denetler: kare sayısı, görüntü/ses süresi, renk etiketleri,
// çözme hataları, siyah/donuk/tek karelik çakma kareler, LUFS/gerçek tepe ve uzun sessizlik.
// Görüntüyü 96 piksel uzun kenara küçülterek çözer; sonucu insan özetiyle ve
// <dosya>.denetim.json olarak yazar. Hata varsa çıkış kodu 1'dir.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  VARSAYILAN_HEDEF,
  hata,
  sayiMi,
  sayiKontrol,
  dosyaKontrol,
  ffmpegHam,
  ffprobeJson,
  modulYukle,
  filmDogrula,
  filmToplamKare,
  rasyonSayi,
  akisSuresi,
  sesOlc,
  jsonYaz,
} from './ortak.mjs';

const RENK_BEKLE = Object.freeze({
  color_space: 'bt709',
  color_transfer: 'bt709',
  color_primaries: 'bt709',
  color_range: 'tv',
});
const UZUN_KENAR = 96;
const KARA_ORT_ESIK = 6;
const KARA_MAKS_ESIK = 24;
const ESIT_ORT_ESIK = 0.15;
const CAKMA_KOMSU_ESIK = 6;
const CAKMA_MERKEZ_ESIK = 12;
const SESSIZLIK_DB = -50;
const SESSIZLIK_SN = 2;
const SESSIZLIK_ESIK_SN = 2.001;

function argumanOku(argv) {
  let dosya = null;
  let filmKlasoru = null;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--film') {
      const deger = argv[++i];
      if (!deger) throw hata('--film için bir klasör gerekli');
      filmKlasoru = deger;
    } else if (arg.startsWith('--film=')) {
      filmKlasoru = arg.slice(7);
      if (!filmKlasoru) throw hata('--film için bir klasör gerekli');
    } else if (arg.startsWith('-')) {
      throw hata(`Bilinmeyen seçenek: ${arg}`);
    } else if (!dosya) {
      dosya = arg;
    } else {
      throw hata(`Fazla argüman: ${arg}`);
    }
  }
  if (!dosya) throw hata('Kullanım: node denetle.mjs <dosya.mp4> [--film <klasör>]');
  return { dosya: path.resolve(dosya), filmKlasoru: filmKlasoru ? path.resolve(filmKlasoru) : null };
}

function hedefHazirla(ham) {
  if (ham == null) return { ...VARSAYILAN_HEDEF };
  const lufs = ham.lufs ?? VARSAYILAN_HEDEF.lufs;
  const tepe = ham.tepe ?? VARSAYILAN_HEDEF.tepe;
  sayiKontrol(lufs, 'hedef.lufs', { min: -70, max: 0 });
  sayiKontrol(tepe, 'hedef.tepe', { min: -23, max: 0 });
  return { lufs, tepe };
}

function izinHazirla(film) {
  if (film?.izin == null) return [];
  if (!Array.isArray(film.izin)) throw hata('film.izin bir dizi olmalı');
  return film.izin.map((girdi, i) => {
    if (!Array.isArray(girdi) || girdi.length !== 3) throw hata(`film.izin[${i}] [t0, t1, tür] olmalı`);
    const [t0, t1, tur] = girdi;
    sayiKontrol(t0, `film.izin[${i}][0]`, { min: 0 });
    sayiKontrol(t1, `film.izin[${i}][1]`, { min: 0 });
    if (t1 < t0) throw hata(`film.izin[${i}] bitişi başlangıçtan küçük`);
    if (!['siyah', 'donuk', 'sessiz'].includes(tur)) throw hata(`film.izin[${i}] bilinmeyen tür: ${tur}`);
    return { t0, t1, tur };
  });
}

function izinliMi(izinler, tur, zaman) {
  return izinler.some(x => x.tur === tur && zaman >= x.t0 - 1e-6 && zaman < x.t1 - 1e-6);
}

function kucukBoyut(en, boy) {
  if (en >= boy) {
    return [UZUN_KENAR, Math.max(1, Math.round((boy * UZUN_KENAR) / en))];
  }
  return [Math.max(1, Math.round((en * UZUN_KENAR) / boy)), UZUN_KENAR];
}

function ortalamaFark(raw, a, b, uzunluk) {
  let toplam = 0;
  for (let i = 0; i < uzunluk; i++) {
    const fark = raw[a + i] - raw[b + i];
    toplam += fark < 0 ? -fark : fark;
  }
  return toplam / uzunluk;
}

function kareLuma(raw, ofset, piksel) {
  let toplam = 0;
  let enBuyuk = 0;
  for (let p = 0; p < piksel; p++) {
    const i = ofset + p * 3;
    const y = (raw[i] * 77 + raw[i + 1] * 150 + raw[i + 2] * 29) >> 8;
    toplam += y;
    if (y > enBuyuk) enBuyuk = y;
  }
  return { ortalama: toplam / piksel, enBuyuk };
}

function goruntuyuCoz(dosya, video, hatalar) {
  const en = Number(video.width);
  const boy = Number(video.height);
  if (!Number.isInteger(en) || !Number.isInteger(boy) || en < 1 || boy < 1) {
    hatalar.push({ tur: 'video', mesaj: `Video ölçüsü okunamadı: ${video.width}x${video.height}` });
    return null;
  }
  const [kw, kh] = kucukBoyut(en, boy);
  const vf = `scale=${kw}:${kh}:flags=fast_bilinear,format=rgb24`;
  const r = ffmpegHam(
    [
      '-hide_banner',
      '-loglevel',
      'error',
      '-i',
      dosya,
      '-map',
      '0:v:0',
      '-an',
      '-sn',
      '-dn',
      '-vf',
      vf,
      '-fps_mode',
      'passthrough',
      '-f',
      'rawvideo',
      '-pix_fmt',
      'rgb24',
      'pipe:1',
    ],
    { maxBuffer: 768 * 1024 * 1024 },
  );
  const stderr = (r.stderr || Buffer.alloc(0)).toString('utf8').trim();
  if (r.status !== 0) {
    hatalar.push({ tur: 'cozme', mesaj: `Video çözülemedi (ffmpeg çıkış kodu ${r.status}): ${stderr || 'hata çıktısı yok'}` });
    return null;
  }
  if (stderr) {
    hatalar.push({ tur: 'cozme', mesaj: `Video çözümü hata/uyarı verdi: ${stderr}` });
    return null;
  }
  const kareBayt = kw * kh * 3;
  if (!r.stdout || r.stdout.length === 0 || r.stdout.length % kareBayt !== 0) {
    hatalar.push({
      tur: 'cozme',
      mesaj: `Çözülen ham video kare sınırına oturmuyor (${r.stdout?.length ?? 0} bayt, kare ${kareBayt} bayt)`,
    });
    return null;
  }
  return { raw: r.stdout, en, boy, kw, kh, kareBayt, kareSayisi: r.stdout.length / kareBayt };
}

function planSinirlari(film, fps) {
  const sinirlar = new Set();
  if (!film) return sinirlar;
  for (const plan of film.planlar) {
    const bas = Math.round(plan.t0 * fps);
    const bitis = Math.round((plan.t0 + plan.sure) * fps);
    sinirlar.add(bas);
    sinirlar.add(bitis - 1);
  }
  return sinirlar;
}

function kareleriIncele(goruntu, film, fps, izinler, hatalar) {
  const { raw, kareBayt, kareSayisi } = goruntu;
  const piksel = kareBayt / 3;
  const kara = new Uint8Array(kareSayisi);
  const fark = new Float64Array(kareSayisi);
  for (let k = 0; k < kareSayisi; k++) {
    const ofset = k * kareBayt;
    const luma = kareLuma(raw, ofset, piksel);
    kara[k] = luma.ortalama <= KARA_ORT_ESIK && luma.enBuyuk <= KARA_MAKS_ESIK ? 1 : 0;
    if (k > 0) fark[k] = ortalamaFark(raw, ofset - kareBayt, ofset, kareBayt);
  }

  const siyah = [];
  const donuk = [];
  const cakma = [];
  const kareZamani = k => (k + 0.5) / fps;

  for (let k = 0; k < kareSayisi;) {
    if (!kara[k]) {
      k++;
      continue;
    }
    const bas = k;
    while (k + 1 < kareSayisi && kara[k + 1]) k++;
    const bitis = k;
    let izinli = true;
    for (let q = bas; q <= bitis; q++) {
      if (!izinliMi(izinler, 'siyah', kareZamani(q))) {
        izinli = false;
        break;
      }
    }
    const bulgu = { basKare: bas, bitKare: bitis, kareSayisi: bitis - bas + 1, bas: bas / fps, bit: (bitis + 1) / fps, izinli };
    siyah.push(bulgu);
    if (!izinli) {
      hatalar.push({
        tur: 'siyah',
        basKare: bas,
        bitKare: bitis,
        mesaj: `Siyah kare: ${bas}..${bitis} (${(bas / fps).toFixed(3)}–${((bitis + 1) / fps).toFixed(3)} sn, ${bitis - bas + 1} kare)`,
      });
    }
    k++;
  }

  for (let k = 0; k < kareSayisi;) {
    if (k + 2 >= kareSayisi || fark[k + 1] > ESIT_ORT_ESIK) {
      k++;
      continue;
    }
    const bas = k;
    let bitis = k;
    while (bitis + 1 < kareSayisi && fark[bitis + 1] <= ESIT_ORT_ESIK) bitis++;
    const uzunluk = bitis - bas + 1;
    let tamamiKara = true;
    for (let q = bas; q <= bitis; q++)
      if (!kara[q]) {
        tamamiKara = false;
        break;
      }
    if (uzunluk >= 3 && !tamamiKara) {
      let izinli = true;
      for (let q = bas; q <= bitis; q++) {
        if (!izinliMi(izinler, 'donuk', kareZamani(q))) {
          izinli = false;
          break;
        }
      }
      const bulgu = { basKare: bas, bitKare: bitis, kareSayisi: uzunluk, bas: bas / fps, bit: (bitis + 1) / fps, izinli };
      donuk.push(bulgu);
      if (!izinli) {
        hatalar.push({
          tur: 'donuk',
          basKare: bas,
          bitKare: bitis,
          mesaj: `Donuk kare: ${bas}..${bitis} (${(bas / fps).toFixed(3)}–${((bitis + 1) / fps).toFixed(3)} sn, ${uzunluk} aynı kare)`,
        });
      }
    }
    k = bitis + 1;
  }

  const sinirlar = planSinirlari(film, fps);
  for (let k = 1; k + 1 < kareSayisi; k++) {
    if (sinirlar.has(k)) continue;
    const solFark = fark[k];
    const sagFark = fark[k + 1];
    const merkezFark = Math.min(solFark, sagFark);
    if (merkezFark < CAKMA_MERKEZ_ESIK) continue;
    const komsuFark = ortalamaFark(raw, (k - 1) * kareBayt, (k + 1) * kareBayt, kareBayt);
    if (komsuFark <= CAKMA_KOMSU_ESIK && merkezFark >= komsuFark * 3 + 8) {
      const bulgu = { kare: k, t: k / fps, komsuFark, merkezFark, solFark, sagFark };
      cakma.push(bulgu);
      hatalar.push({
        tur: 'cakma',
        kare: k,
        mesaj: `Tek karelik çakma: ${k}. kare (${(k / fps).toFixed(3)} sn) komşularından çok farklı (komşu farkı ${komsuFark.toFixed(2)}, merkez farkı ${merkezFark.toFixed(2)})`,
      });
    }
  }

  return { siyah, donuk, cakma };
}

function sessizlikBul(dosya, sesSuresi) {
  const r = ffmpegHam(
    [
      '-hide_banner',
      '-nostats',
      '-loglevel',
      'info',
      '-i',
      dosya,
      '-map',
      '0:a:0',
      '-af',
      `silencedetect=noise=${SESSIZLIK_DB}dB:d=${SESSIZLIK_SN}`,
      '-f',
      'null',
      '-',
    ],
    { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 },
  );
  if (r.status !== 0) throw hata(`Ses sessizlik ölçümü başarısız (çıkış kodu ${r.status}): ${(r.stderr || '').trim()}`);
  const bulgular = [];
  let acikBas = null;
  for (const satir of (r.stderr || '').split(/\r?\n/)) {
    const bas = satir.match(/silence_start:\s*(-?[\d.]+)/);
    if (bas) {
      acikBas = Number(bas[1]);
      continue;
    }
    const bitis = satir.match(/silence_end:\s*(-?[\d.]+)\s*\|\s*silence_duration:\s*([\d.]+)/);
    if (bitis && acikBas !== null) {
      const sure = Number(bitis[2]);
      if (sure > SESSIZLIK_ESIK_SN) bulgular.push({ bas: acikBas, bit: Number(bitis[1]), sure });
      acikBas = null;
    }
  }
  if (acikBas !== null && sayiMi(sesSuresi)) {
    const sure = sesSuresi - acikBas;
    if (sure > SESSIZLIK_ESIK_SN) bulgular.push({ bas: acikBas, bit: sesSuresi, sure });
  }
  return bulgular;
}

function sesBulgulari(dosya, sesSuresi, hedef, izinler, hatalar, uyarilar) {
  let lufs = NaN;
  let tepe = NaN;
  let sessizlikler = [];
  try {
    const olcum = sesOlc(dosya);
    lufs = olcum.lufs;
    tepe = olcum.tepe;
  } catch (e) {
    hatalar.push({ tur: 'ses', mesaj: e.message });
  }
  if (Number.isFinite(lufs)) {
    if (Math.abs(lufs - hedef.lufs) > 1.0 + 1e-6) {
      hatalar.push({ tur: 'lufs', mesaj: `LUFS hedefin dışında: ${lufs.toFixed(2)} (hedef ${hedef.lufs}, en çok 1 LU fark)` });
    }
  } else if (!hatalar.some(x => x.tur === 'ses')) {
    hatalar.push({ tur: 'lufs', mesaj: 'LUFS ölçülemedi' });
  }
  if (Number.isFinite(tepe)) {
    if (tepe > hedef.tepe + 1e-6) {
      hatalar.push({ tur: 'tepe', mesaj: `Gerçek tepe hedefi aşıyor: ${tepe.toFixed(2)} dBFS (hedef ${hedef.tepe})` });
    }
  } else if (tepe === Infinity) {
    hatalar.push({ tur: 'tepe', mesaj: 'Gerçek tepe sonsuz ölçüldü' });
  }
  try {
    sessizlikler = sessizlikBul(dosya, sesSuresi);
  } catch (e) {
    hatalar.push({ tur: 'ses', mesaj: e.message });
  }
  for (const sessiz of sessizlikler) {
    if (izinliMi(izinler, 'sessiz', sessiz.bas) && izinliMi(izinler, 'sessiz', Math.max(sessiz.bas, sessiz.bit - 1e-3))) continue;
    uyarilar.push({
      tur: 'sessizlik',
      bas: sessiz.bas,
      bit: sessiz.bit,
      sure: sessiz.sure,
      mesaj: `Beklenmedik sessizlik: ${sessiz.bas.toFixed(2)}–${sessiz.bit.toFixed(2)} sn (${sessiz.sure.toFixed(2)} sn)`,
    });
  }
  return { lufs, tepe, sessizlikler };
}

function ozetSatirlari(sonuc) {
  const k = sonuc.kare;
  const s = sonuc.sure;
  const r = sonuc.renk;
  const ses = sonuc.ses;
  const say = (x, basamak = 2) => (Number.isFinite(x) ? x.toFixed(basamak) : String(x));
  const satirlar = [];
  satirlar.push(`DENETİM: ${sonuc.dosya}`);
  satirlar.push(
    `  Kare: ${k.olculen ?? '?'} / ${k.beklenen ?? '-'} | fps ${say(k.fps, 3)} | ${k.en ?? '?'}x${k.boy ?? '?'} | ${k.pix_fmt ?? '?'}`,
  );
  satirlar.push(
    `  Süre: görüntü ${say(s.goruntu, 3)} sn, ses ${say(s.ses, 3)} sn, fark ${say(s.fark, 4)} sn (kare ${say(s.kareSuresi, 4)} sn)`,
  );
  satirlar.push(`  Renk: ${r.color_space ?? '?'} / ${r.color_transfer ?? '?'} / ${r.color_primaries ?? '?'} / ${r.color_range ?? '?'}`);
  satirlar.push(`  Ses: ${say(ses.lufs)} LUFS (hedef ${ses.lufsHedef}), tepe ${say(ses.tepe)} dBFS (hedef ${ses.tepeHedef})`);
  satirlar.push(
    `  Bulgu: siyah ${sonuc.bulgular.siyah.length}, donuk ${sonuc.bulgular.donuk.length}, çakma ${sonuc.bulgular.cakma.length}, sessizlik uyarısı ${sonuc.bulgular.sessizlik.length}`,
  );
  for (const e of sonuc.hatalar) satirlar.push(`  HATA [${e.tur}]: ${e.mesaj}`);
  for (const u of sonuc.uyarilar) satirlar.push(`  UYARI [${u.tur}]: ${u.mesaj}`);
  satirlar.push(sonuc.gecerli ? 'SONUÇ: GEÇTİ' : `SONUÇ: KALDI (${sonuc.hatalar.length} hata)`);
  return satirlar;
}

export async function denetle(girdi, secenek = {}) {
  let dosya;
  let film = null;
  let filmKlasoru = null;
  let hedefHam = null;
  if (typeof girdi === 'string') {
    dosya = path.resolve(girdi);
    film = secenek.film ?? null;
    filmKlasoru = secenek.filmKlasoru ? path.resolve(secenek.filmKlasoru) : null;
    if (secenek.hedef) hedefHam = secenek.hedef;
  } else if (girdi && typeof girdi === 'object') {
    dosya = path.resolve(girdi.dosya);
    film = girdi.film ?? null;
    filmKlasoru = girdi.filmKlasoru ? path.resolve(girdi.filmKlasoru) : null;
    if (girdi.hedef) hedefHam = girdi.hedef;
  } else {
    throw hata('denetle için dosya yolu gerekli');
  }
  dosyaKontrol(dosya, 'Denetlenecek dosya');
  if (!film && filmKlasoru) {
    film = await modulYukle(path.join(filmKlasoru, 'film.js'), 'FILM');
  }
  if (film) filmDogrula(film);
  if (!hedefHam && filmKlasoru && fs.existsSync(path.join(filmKlasoru, 'ses.mjs'))) {
    const sesModul = await modulYukle(path.join(filmKlasoru, 'ses.mjs'), 'SES');
    hedefHam = sesModul?.hedef ?? null;
  }
  const hedef = hedefHazirla(hedefHam);
  const izinler = izinHazirla(film);

  const hatalar = [];
  const uyarilar = [];
  let beklenenKare = null;
  if (film) {
    try {
      beklenenKare = filmToplamKare(film);
    } catch (e) {
      hatalar.push({ tur: 'film', mesaj: e.message });
    }
  }

  let bilgi = null;
  let video = null;
  let ses = null;
  try {
    bilgi = ffprobeJson(dosya, [
      '-show_entries',
      'format=duration:stream=index,codec_type,codec_name,width,height,r_frame_rate,avg_frame_rate,pix_fmt,color_space,color_transfer,color_primaries,color_range,channels,sample_rate,duration,duration_ts,time_base',
    ]);
    video = bilgi.streams?.find(s => s.codec_type === 'video') ?? null;
    ses = bilgi.streams?.find(s => s.codec_type === 'audio') ?? null;
    if (!video) hatalar.push({ tur: 'video', mesaj: 'Dosyada video akışı yok' });
    if (!ses) hatalar.push({ tur: 'ses', mesaj: 'Dosyada ses akışı yok' });
  } catch (e) {
    hatalar.push({ tur: 'ffprobe', mesaj: `Dosya okunamadı: ${e.message}` });
  }

  let fps = NaN;
  if (video) {
    fps = rasyonSayi(video.r_frame_rate);
    if (!sayiMi(fps) || fps <= 0) fps = rasyonSayi(video.avg_frame_rate);
    if (!sayiMi(fps) || fps <= 0) {
      fps = NaN;
      hatalar.push({ tur: 'fps', mesaj: `Video fps'i okunamadı: ${video.r_frame_rate} / ${video.avg_frame_rate}` });
    }
    if (film && sayiMi(fps) && Math.abs(fps - film.fps) > 1e-3) {
      hatalar.push({ tur: 'fps', mesaj: `Video fps'i filmden farklı: ${fps} / ${film.fps}` });
    }
    if (film && (Number(video.width) !== film.en || Number(video.height) !== film.boy)) {
      hatalar.push({ tur: 'olcu', mesaj: `Video ölçüsü filmden farklı: ${video.width}x${video.height} / ${film.en}x${film.boy}` });
    }
    for (const [alan, beklenen] of Object.entries(RENK_BEKLE)) {
      if (video[alan] !== beklenen) {
        hatalar.push({
          tur: 'renk',
          alan,
          beklenen,
          olculen: video[alan] ?? null,
          mesaj: `Renk etiketi yanlış: ${alan} ${video[alan] ?? 'yok'} (beklenen ${beklenen})`,
        });
      }
    }
  }

  let videoSure = NaN;
  let sesSure = NaN;
  let sureFarki = NaN;
  if (bilgi) {
    if (video) videoSure = akisSuresi(video, bilgi.format);
    if (ses) sesSure = akisSuresi(ses, bilgi.format);
    if (sayiMi(videoSure) && sayiMi(sesSure) && sayiMi(fps)) {
      sureFarki = Math.abs(videoSure - sesSure);
      const kareSuresi = 1 / fps;
      if (sureFarki + 1e-6 >= kareSuresi) {
        hatalar.push({
          tur: 'sure',
          mesaj: `Görüntü/ses süresi farkı bir kareden fazla: ${sureFarki.toFixed(4)} sn (kare ${kareSuresi.toFixed(4)} sn)`,
        });
      }
    } else if (video && ses) {
      hatalar.push({ tur: 'sure', mesaj: 'Görüntü veya ses süresi okunamadı' });
    }
  }

  let kareSayisi = null;
  let bulgular = { siyah: [], donuk: [], cakma: [] };
  if (video && sayiMi(fps)) {
    const goruntu = goruntuyuCoz(dosya, video, hatalar);
    if (goruntu) {
      kareSayisi = goruntu.kareSayisi;
      if (beklenenKare !== null && kareSayisi !== beklenenKare) {
        hatalar.push({ tur: 'kare', mesaj: `Toplam kare film toplamına eşit değil: ölçülen ${kareSayisi}, beklenen ${beklenenKare}` });
      }
      Object.assign(bulgular, kareleriIncele(goruntu, film, fps, izinler, hatalar));
    }
  }

  let sesSonuc = { lufs: NaN, tepe: NaN, sessizlikler: [] };
  if (ses) {
    const sesSuresi = sayiMi(sesSure) ? sesSure : sayiMi(bilgi?.format?.duration) ? bilgi.format.duration : NaN;
    sesSonuc = sesBulgulari(dosya, sesSuresi, hedef, izinler, hatalar, uyarilar);
  }

  const sonuc = {
    dosya,
    film: film?.ad ?? null,
    gecerli: hatalar.length === 0,
    hataSayisi: hatalar.length,
    uyariSayisi: uyarilar.length,
    hatalar,
    uyarilar,
    kare: {
      olculen: kareSayisi,
      beklenen: beklenenKare,
      fps: sayiMi(fps) ? fps : null,
      en: video ? Number(video.width) : null,
      boy: video ? Number(video.height) : null,
      pix_fmt: video?.pix_fmt ?? null,
    },
    renk: {
      color_space: video?.color_space ?? null,
      color_transfer: video?.color_transfer ?? null,
      color_primaries: video?.color_primaries ?? null,
      color_range: video?.color_range ?? null,
    },
    sure: {
      goruntu: sayiMi(videoSure) ? videoSure : null,
      ses: sayiMi(sesSure) ? sesSure : null,
      fark: sayiMi(sureFarki) ? sureFarki : null,
      kareSuresi: sayiMi(fps) ? 1 / fps : null,
    },
    ses: {
      lufs: Number.isFinite(sesSonuc.lufs) ? sesSonuc.lufs : null,
      lufsHedef: hedef.lufs,
      tepe: Number.isFinite(sesSonuc.tepe) ? sesSonuc.tepe : null,
      tepeHedef: hedef.tepe,
    },
    bulgular: { ...bulgular, sessizlik: sesSonuc.sessizlikler },
  };
  sonuc.ozet = ozetSatirlari(sonuc);
  jsonYaz(`${dosya}.denetim.json`, sonuc);
  return sonuc;
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url))) {
  let dosya = null;
  try {
    const arg = argumanOku(process.argv.slice(2));
    dosya = arg.dosya;
    const sonuc = await denetle({ dosya: arg.dosya, filmKlasoru: arg.filmKlasoru });
    console.log(sonuc.ozet.join('\n'));
    if (!sonuc.gecerli) process.exitCode = 1;
  } catch (e) {
    console.error(`HATA: ${e.message}`);
    process.exitCode = 1;
  }
}
