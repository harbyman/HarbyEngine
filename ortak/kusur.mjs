// kusur.mjs: bitmiş videonun her karesine bakar (540x960'ta çözülür).  Kusurlu sayılan:
//   macenta: gölgelendiricinin "sayı değil" rengi, en az 30 piksel      kara: ışıklı bir yerin ortasında keskin kenarlı, kapkara dikdörtgen (en az 120 piksel kenarlı)
//   Karartılmış kareler (ortalaması 20'nin altında) atlanır.      node ortak/kusur.mjs <video.mp4>
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const HUCRE = 12;

export function kareBak(b, W, H) {
  // b: rgb24
  const cw = Math.floor(W / HUCRE),
    ch = Math.floor(H / HUCRE),
    en = new Uint8Array(cw * ch),
    top = new Float64Array(cw * ch);
  let macenta = 0,
    hepsi = 0;
  for (let y = 0, i = 0; y < H; y++)
    for (let x = 0; x < W; x++, i += 3) {
      const r = b[i],
        g = b[i + 1],
        m = b[i + 2],
        t = r + g + m;
      hepsi += t;
      if (r > 240 && g < 120 && m > 240) macenta++;
      const cx = (x / HUCRE) | 0,
        cy = (y / HUCRE) | 0;
      if (cx < cw && cy < ch) {
        const c = cy * cw + cx,
          z = Math.max(r, g, m);
        if (z > en[c]) en[c] = z;
        top[c] += t / 3;
      }
    }
  if (hepsi / (W * H * 3) < 20) return null;
  const gor = new Uint8Array(cw * ch),
    kutular = [];
  for (let s = 0; s < cw * ch; s++) {
    if (gor[s] || en[s] > 4) continue;
    const Y = [s];
    gor[s] = 1;
    let x0 = cw,
      x1 = 0,
      y0 = ch,
      y1 = 0;
    for (let k = 0; k < Y.length; k++) {
      const c = Y[k],
        x = c % cw,
        y = (c / cw) | 0;
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      y0 = Math.min(y0, y);
      y1 = Math.max(y1, y);
      for (const [a, d, var_] of [
        [c - 1, 0, x > 0],
        [c + 1, 0, x < cw - 1],
        [c - cw, 0, y > 0],
        [c + cw, 0, y < ch - 1],
      ])
        if (var_ && !gor[a] && en[a] <= 4) {
          gor[a] = 1;
          Y.push(a);
        }
    }
    const gen = x1 - x0 + 1,
      yuk = y1 - y0 + 1;
    if (Y.length < 100 || gen < 10 || yuk < 10 || Y.length / (gen * yuk) < 0.85) continue;
    let isik = 0,
      n = 0;
    for (let y = Math.max(0, y0 - 1); y <= Math.min(ch - 1, y1 + 1); y++)
      for (let x = Math.max(0, x0 - 1); x <= Math.min(cw - 1, x1 + 1); x++)
        if (x < x0 || x > x1 || y < y0 || y > y1) {
          isik += top[y * cw + x] / (HUCRE * HUCRE);
          n++;
        }
    if (n && isik / n > 14) kutular.push([x0 * HUCRE, y0 * HUCRE, gen * HUCRE, yuk * HUCRE]);
  }
  return { macenta, kutular };
}

export function kusurTara(dosya, { en, boy, fps = 30 }) {
  // -> { kare, atlanan, kusurlu: [{ kare, sn, ne }] }
  const W = boy >= en ? 540 : 960,
    H = 2 * Math.round((W * boy) / en / 2),
    n = W * H * 3;
  return new Promise((ol, yok) => {
    const p = spawn('ffmpeg', ['-v', 'error', '-i', dosya, '-an', '-vf', `scale=${W}:${H}`, '-pix_fmt', 'rgb24', '-f', 'rawvideo', '-'], {
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe'],
      }),
      b = Buffer.allocUnsafe(n),
      o = { kare: 0, atlanan: 0, kusurlu: [] };
    let dolu = 0,
      hata = '';
    p.stderr.on('data', d => {
      hata += d;
    });
    p.on('error', yok);
    p.stdout.on('data', d => {
      for (let i = 0; i < d.length;) {
        const k = Math.min(n - dolu, d.length - i);
        d.copy(b, dolu, i, i + k);
        dolu += k;
        i += k;
        if (dolu < n) return;
        dolu = 0;
        const r = kareBak(b, W, H),
          no = o.kare++;
        if (!r) o.atlanan++;
        else if (r.macenta >= 30 || r.kutular.length)
          o.kusurlu.push({
            kare: no,
            sn: no / fps,
            ne: r.macenta >= 30 ? `${r.macenta} macenta piksel` : `kara dikdörtgen ${r.kutular[0].join(',')}`,
          });
      }
    });
    p.on('close', k =>
      k ? yok(new Error(hata.trim().split('\n').pop() || `ffmpeg ${k}`)) : o.kare ? ol(o) : yok(new Error('videodan kare okunamadı')),
    );
  });
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  kusurTara(process.argv[2], { en: 1080, boy: 1920 }).then(
    r => {
      for (const k of r.kusurlu) console.log(`kare ${k.kare} (${k.sn.toFixed(2)} sn): ${k.ne}`);
      console.log(`${r.kare} kare, ${r.atlanan} karartma, ${r.kusurlu.length} kusurlu`);
      process.exitCode = r.kusurlu.length ? 1 : 0;
    },
    e => {
      console.error('HATA:', e.message);
      process.exitCode = 1;
    },
  );
