// kodlayici.mjs: ham kareler -> dosya.  Video: YUV 4:2:0 (BT.709 tv, sayfa kartta çevirir) -> h264 mp4.  Fotoğraf: RGBA -> png.  Kart kodlayıcısı açılmazsa libx264.
import path from 'node:path';
import fs from 'node:fs';
import { spawn, spawnSync } from 'node:child_process';

const AYAR = {
  h264_nvenc: [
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
  ],
  libx264: ['-c:v', 'libx264', '-crf', '15', '-preset', 'medium'],
};
const ETIKET = [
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
const girdi = (en, boy, fps, tur = 'yuv420p') => [
  '-hide_banner',
  '-loglevel',
  'error',
  '-f',
  'rawvideo',
  '-pix_fmt',
  tur,
  ...(tur === 'yuv420p' ? ['-color_range', 'tv', '-colorspace', 'bt709'] : []),
  '-s',
  `${en}x${boy}`,
  '-framerate',
  String(fps),
  '-i',
  'pipe:0',
];

// Kart kodlayıcısı gerçekten açılıyor mu: tek küçük kareyle dener.
export function kodlayiciSec() {
  const r = spawnSync('ffmpeg', [...girdi(256, 256, 30), '-frames:v', '1', ...AYAR.h264_nvenc, '-f', 'null', '-'], {
    input: Buffer.alloc((256 * 256 * 3) / 2, 128),
    timeout: 20000,
  });
  if (r.error && r.error.code === 'ENOENT') throw new Error('ffmpeg bulunamadı');
  return r.status === 0 ? 'h264_nvenc' : 'libx264';
}

export function kareSay(dosya) {
  const r = spawnSync(
    'ffprobe',
    ['-v', 'error', '-count_packets', '-select_streams', 'v:0', '-show_entries', 'stream=nb_read_packets', '-of', 'csv=p=0', dosya],
    { encoding: 'utf8' },
  );
  const n = parseInt(r.stdout, 10);
  if (r.status !== 0 || !Number.isFinite(n))
    throw new Error(`${path.basename(dosya)} içinde görüntü akışı yok ya da okunamadı ${String(r.stderr || '').trim()}`);
  return n;
}

export function pngYaz({ en, boy, kare, dosya }) {
  fs.mkdirSync(path.dirname(dosya), { recursive: true });
  const r = spawnSync('ffmpeg', ['-y', ...girdi(en, boy, 1, 'rgba'), '-frames:v', '1', '-compression_level', '3', dosya], { input: kare });
  if (r.status !== 0) throw new Error(`png yazılamadı: ${dosya} ${String(r.stderr || r.error?.message).trim()}`);
}

// Bir planın videosu.  yaz(): boru boşalınca biter, sayfa böylece kodlayıcıyı geçmez.  dustu: ffmpeg erken kapanırsa reddeder.
export class Video {
  constructor({ en, boy, fps, kodlayici, dosya }) {
    this.dosya = dosya;
    this.yazilan = 0;
    this.metin = '';
    this.kapaniyor = false;
    this.ff = spawn(
      'ffmpeg',
      [
        '-y',
        ...girdi(en, boy, fps),
        '-an',
        '-pix_fmt',
        'yuv420p',
        ...AYAR[kodlayici],
        ...ETIKET,
        '-movflags',
        '+faststart',
        '-f',
        'mp4',
        dosya,
      ],
      { stdio: ['pipe', 'ignore', 'pipe'], windowsHide: true },
    );
    this.ff.stderr.on('data', d => {
      this.metin = (this.metin + d).slice(-4000);
    });
    this.ff.stdin.on('error', () => {}); // kopan boru: nedeni ffmpeg'in çıkışında yazar
    this.kapandi = new Promise(coz => {
      this.ff.on('close', coz);
      this.ff.on('error', e => {
        this.metin += e.message;
        coz(-1);
      });
    });
    this.dustu = this.kapandi.then(kod => {
      if (!this.kapaniyor) throw this.#hata(kod);
      return new Promise(() => {});
    });
    this.dustu.catch(() => {});
  }
  #hata(kod) {
    return Object.assign(
      new Error(`ffmpeg ${this.yazilan}. kareden sonra kapandı (çıkış kodu ${kod}): ${this.metin.trim() || 'açıklama yok'}`),
      { kod: 'KODLAYICI' },
    );
  }
  // boru koparsa asıl nedeni ffmpeg söyler: "write EOF" değil, onun çıkış kodu ve metni döner
  yaz(kare) {
    return new Promise((coz, reddet) =>
      this.ff.stdin.write(kare, e => {
        if (e) this.kapandi.then(kod => reddet(this.#hata(kod)));
        else {
          this.yazilan++;
          coz();
        }
      }),
    );
  }
  // Boru kapanmadan önce sayar: eksik kareyle biten bir dosya hiç oluşmaz.
  async bitir(beklenen) {
    if (this.yazilan !== beklenen) {
      await this.birak();
      throw new Error(`ffmpeg'e ${this.yazilan} kare yazıldı, ${beklenen} bekleniyordu`);
    }
    this.kapaniyor = true;
    this.ff.stdin.end();
    const kod = await this.kapandi;
    if (kod !== 0) throw this.#hata(kod);
    const n = kareSay(this.dosya);
    if (n !== beklenen) throw new Error(`dosyada ${n} kare var, ${beklenen} bekleniyordu: ${this.dosya}`);
  }
  async birak() {
    if (this.kapaniyor && this.ff.exitCode !== null) return;
    this.kapaniyor = true;
    this.ff.stdin.destroy();
    this.ff.kill();
    await Promise.race([this.kapandi, new Promise(r => setTimeout(r, 5000))]);
  }
}
