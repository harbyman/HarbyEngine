// Sesin geldiği yer: kapının arkası, oda, tek nokta.  Üç özellik de film saatinde eğriyle değişebilir ([[t, değer], ...]) ya da sabittir.
//   kapi:     hareketli alçak geçiren süzgeç, Hz.  Kapı kapalıyken 300, açıldıkça 3000; yan odadan gelen müzik budur.
//   oda:      { sure, koyu, islak }: oda yankısı.  sure = sönme (sn): 0,03 dolap, 0,1 oda, 0,3 mermer salon; koyu = yankının üst sınırı (Hz), islak = 0..1.
//   genislik: stereo açıklığı; 0 = tek noktadan (yan odadaki hoparlör), 1 = olduğu gibi.
// Hepsi [sol, sağ, sol, sağ, ...] dizisi üzerinde çalışır; basKare = dizinin ilk örneğinin filmdeki yeri.  Rastgelelik tohumlu, sonuç her seferinde aynı.
import { SR } from './ortak.mjs';

const ADIM = 16; // eğriler 16 örnekte bir (0,33 ms) okunur
const deger = (egri, t) => {
  if (typeof egri === 'number') return egri;
  if (t <= egri[0][0]) return egri[0][1];
  const son = egri[egri.length - 1];
  if (t >= son[0]) return son[1];
  let i = 1;
  while (egri[i][0] < t) i++;
  const [t0, a] = egri[i - 1],
    [t1, b] = egri[i];
  return a + ((b - a) * (t - t0)) / (t1 - t0);
};

// 4. derece Butterworth, iki aşamalı "trapez" süzgeç: kesim noktası yürürken çıtlamaz, taşmaz.
export function kapiUygula(x, egri, basKare, yuksek = false) {
  // yuksek: altını keser (yalnız ölçüm için)
  const log = typeof egri === 'number' ? Math.log(egri) : egri.map(([t, f]) => [t, Math.log(f)]);
  for (const Q of [0.5411961, 1.306563]) {
    const k = 1 / Q;
    let a1 = 0,
      a2 = 0,
      a3 = 0,
      s1 = 0,
      s2 = 0,
      r1 = 0,
      r2 = 0;
    for (let i = 0, n = x.length / 2; i < n; i++) {
      if (i % ADIM === 0) {
        const f = Math.min(SR * 0.45, Math.exp(deger(log, (basKare + i) / SR)));
        const g = Math.tan((Math.PI * f) / SR);
        a1 = 1 / (1 + g * (g + k));
        a2 = g * a1;
        a3 = g * a2;
      }
      let v = x[2 * i] - s2,
        b = a1 * s1 + a2 * v,
        c = s2 + a2 * s1 + a3 * v;
      s1 = 2 * b - s1;
      s2 = 2 * c - s2;
      x[2 * i] = yuksek ? x[2 * i] - k * b - c : c;
      v = x[2 * i + 1] - r2;
      b = a1 * r1 + a2 * v;
      c = r2 + a2 * r1 + a3 * v;
      r1 = 2 * b - r1;
      r2 = 2 * c - r2;
      x[2 * i + 1] = yuksek ? x[2 * i + 1] - k * b - c : c;
    }
  }
  return x;
}

export function genislikUygula(x, egri, basKare) {
  let g = 1;
  for (let i = 0, n = x.length / 2; i < n; i++) {
    if (i % ADIM === 0) g = deger(egri, (basKare + i) / SR);
    const orta = (x[2 * i] + x[2 * i + 1]) / 2;
    x[2 * i] = orta + (x[2 * i] - orta) * g;
    x[2 * i + 1] = orta + (x[2 * i + 1] - orta) * g;
  }
  return x;
}

// ---- oda yankısı: sönen, koyulaştırılmış gürültüyle evrişim (hızlı Fourier, parça parça)
export const odaKuyrugu = oda => Math.ceil(oda.sure * 6 * SR); // yankının bitmesi için gereken ek örnek
const TABLO = new Map();
function tablo(oda) {
  // dönüşümün boyu yankının boyuna göre: küçük oda 65 536 örnek, büyük salon daha uzun
  let boy = 1 << 16;
  while (boy / 2 < odaKuyrugu(oda)) boy <<= 1;
  if (TABLO.has(boy)) return TABLO.get(boy);
  const cos = new Float64Array(boy / 2),
    sin = new Float64Array(boy / 2),
    ters = new Uint32Array(boy);
  for (let i = 0; i < boy / 2; i++) {
    cos[i] = Math.cos((2 * Math.PI * i) / boy);
    sin[i] = -Math.sin((2 * Math.PI * i) / boy);
  }
  for (let i = 0, j = 0; i < boy; i++) {
    ters[i] = j;
    let b = boy >> 1;
    while (j & b) {
      j ^= b;
      b >>= 1;
    }
    j |= b;
  }
  const T = { boy, cos, sin, ters };
  TABLO.set(boy, T);
  return T;
}
function fft(re, im, { boy: FFT_BOY, cos, sin, ters }) {
  for (let i = 0; i < FFT_BOY; i++) {
    const j = ters[i];
    if (j > i) {
      let t = re[i];
      re[i] = re[j];
      re[j] = t;
      t = im[i];
      im[i] = im[j];
      im[j] = t;
    }
  }
  for (let boy = 2; boy <= FFT_BOY; boy <<= 1) {
    const yari = boy >> 1,
      adim = FFT_BOY / boy;
    for (let i = 0; i < FFT_BOY; i += boy)
      for (let j = 0, k = 0; j < yari; j++, k += adim) {
        const p = i + j,
          q = p + yari,
          c = cos[k],
          s = sin[k],
          xr = re[q] * c - im[q] * s,
          xi = re[q] * s + im[q] * c;
        re[q] = re[p] - xr;
        im[q] = im[p] - xi;
        re[p] += xr;
        im[p] += xi;
      }
  }
}
function yankiIzi({ sure, koyu }) {
  // iki kanalın izi ayrı gürültü: yankı geniş, kaynak tek noktada kalır
  const n = odaKuyrugu({ sure }),
    iz = new Float32Array(n * 2);
  let tohum = 5;
  const rast = () => {
    tohum = (tohum + 0x6d2b79f5) | 0;
    let t = Math.imul(tohum ^ (tohum >>> 15), 1 | tohum);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  for (let i = 0; i < n; i++) {
    const s = Math.exp(-i / SR / sure);
    iz[2 * i] = (rast() * 2 - 1) * s;
    iz[2 * i + 1] = (rast() * 2 - 1) * s;
  }
  kapiUygula(iz, koyu, 0);
  for (const k of [0, 1]) {
    let e = 0;
    for (let i = k; i < iz.length; i += 2) e += iz[i] * iz[i];
    e = 1 / Math.sqrt(e);
    for (let i = k; i < iz.length; i += 2) iz[i] *= e;
  }
  return iz;
}
export function odaUygula(x, oda, basKare) {
  const T = tablo(oda),
    FFT_BOY = T.boy,
    iz = yankiIzi(oda),
    n = x.length / 2,
    blok = FFT_BOY - iz.length / 2 + 1,
    islak = new Float32Array(x.length);
  const hr = new Float64Array(FFT_BOY),
    hi = new Float64Array(FFT_BOY),
    re = new Float64Array(FFT_BOY),
    im = new Float64Array(FFT_BOY);
  for (const k of [0, 1]) {
    hr.fill(0);
    hi.fill(0);
    for (let i = 0; i < iz.length / 2; i++) hr[i] = iz[2 * i + k];
    fft(hr, hi, T);
    for (let b = 0; b < n; b += blok) {
      re.fill(0);
      im.fill(0);
      for (let i = 0, m = Math.min(blok, n - b); i < m; i++) re[i] = x[2 * (b + i) + k];
      fft(re, im, T);
      for (let i = 0; i < FFT_BOY; i++) {
        const r = re[i] * hr[i] - im[i] * hi[i];
        im[i] = -(re[i] * hi[i] + im[i] * hr[i]);
        re[i] = r;
      } // eşleniği: aynı fft ters yönde çalışsın
      fft(re, im, T);
      for (let i = 0, m = Math.min(FFT_BOY, n - b); i < m; i++) islak[2 * (b + i) + k] += re[i] / FFT_BOY;
    }
  }
  let p = 0;
  for (let i = 0; i < n; i++) {
    if (i % ADIM === 0) p = deger(oda.islak, (basKare + i) / SR);
    const kuru = 1 - 0.8 * p;
    x[2 * i] = x[2 * i] * kuru + islak[2 * i] * p;
    x[2 * i + 1] = x[2 * i + 1] * kuru + islak[2 * i + 1] * p;
  }
  return x;
}

export function tepeyeGetir(x, db) {
  // kesilen parçanın en yüksek örneği db'ye gelir; efekt kazançları böylece birbiriyle kıyaslanır
  let t = 0;
  for (let i = 0; i < x.length; i++) {
    const a = Math.abs(x[i]);
    if (a > t) t = a;
  }
  if (t > 0) {
    const k = 10 ** (db / 20) / t;
    for (let i = 0; i < x.length; i++) x[i] *= k;
  }
  return x;
}

// Söz duyuluyor mu: konuşma bandında (300-3400 Hz) sözün, altındaki her şeyden kaç dB yüksek olduğu; 0,25 sn'lik pencerelerde, sözün sustuğu yerler atlanır.
export function sozFarki(soz, kalan) {
  const bant = x => kapiUygula(kapiUygula(x.slice(), 3400, 0), 300, 0, true),
    a = bant(soz),
    b = bant(kalan),
    boy = Math.round(0.25 * SR) * 2,
    guc = [];
  for (let i = 0; i + boy <= a.length; i += boy / 2) {
    let p = 0,
      q = 0;
    for (let j = i; j < i + boy; j++) {
      p += a[j] * a[j];
      q += b[j] * b[j];
    }
    guc.push([i / 2 / SR, 10 * Math.log10(p / boy + 1e-12), 10 * Math.log10(q / boy + 1e-12)]);
  }
  const ust = Math.max(...guc.map(g => g[1])),
    sesli = guc.filter(g => g[1] > ust - 12);
  if (ust < -80 || !sesli.length) return null;
  const enAz = sesli.reduce((x, g) => (g[1] - g[2] < x[1] - x[2] ? g : x));
  return { ortalama: sesli.reduce((t, g) => t + g[1] - g[2], 0) / sesli.length, enAz: enAz[1] - enAz[2], enAzAn: enAz[0] };
}
