// soz.mjs: filmin sözleri (satirlar.js) sese; bir de komut: hazır seslerden satirlar.js'in okuyacağı veri/soz.json'u çıkarır.
//   ses.mjs'te:   kanallar: [...sozKanallari(SATIRLAR), { ad: 'müzik', ..., kis: { kim: sozAdlari(SATIRLAR), dB: -8 } }]
//   komut:        node 5-ses/soz.mjs <kaynak klasör> <film> <satır>[=ad] ...        kaynakta: data/lips.json (kelime zamanları) ve vo/lines/<satır>.wav; tools/ altındaki ses işlerinin bıraktığı düzen
//                 örnek: node 5-ses/soz.mjs ../kayitlar merhaba 29=gunaydin
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const sozAdlari = SATIRLAR => Object.keys(SATIRLAR).map(ad => 'söz ' + ad);
// ortak: bütün sözlere giden kanal alanları (oda, filtre...).  Bir sözün kendi `ses` alanı onu ezer.  kes: kurgu sözü o anda keser
// Sözün yeri ve dosyası burada değişmez: ağız ve altyazı da onu sözün kendisinden okur, ses tek başına kayardı.
export const sozKanallari = (SATIRLAR, ortak = {}) =>
  Object.entries(SATIRLAR).map(
    ([ad, s]) => (
      yerDenetle(ad, { ...ortak, ...s.ses }),
      {
        ad: 'söz ' + ad,
        dosya: s.dosya,
        bas: s.bas,
        soz: true,
        filtre: 'highpass=f=80',
        ...(s.kes != null ? { al: [0, s.kes - s.bas], fade: [0, 0.02] } : {}),
        ...ortak,
        ...s.ses,
      }
    ),
  );

function yerDenetle(ad, alanlar) {
  const k = ['dosya', 'bas', 'al', 'vur'].find(k => k in alanlar);
  if (k)
    throw new Error(
      `satirlar.js: '${ad}' sözünün kanalında '${k}' yazılmaz, ses ağızdan ayrılır; sözün kendi bas, kes ve dosya alanlarını kullan`,
    );
}

// Ses düzeyi, saniyede 100 kez, 0-100: en yüksek yüzde 5'in altı 100 sayılır.  Dudak açıklığı bundan.
export function zarf(dosya) {
  const SR = 24000,
    r = spawnSync('ffmpeg', ['-v', 'error', '-i', dosya, '-ac', '1', '-ar', String(SR), '-f', 'f32le', '-'], { maxBuffer: 1 << 28 });
  if (r.error) throw new Error('ffmpeg bulunamadı: npm run kontrol');
  if (r.status !== 0) throw new Error(`${dosya}: çözülemedi: ${r.stderr}`);
  const x = new Float32Array(r.stdout.buffer, r.stdout.byteOffset, r.stdout.length >> 2),
    n = Math.ceil((x.length / SR) * 100),
    z = Array.from({ length: n }, (_, i) => {
      let s = 0,
        c = 0;
      for (let j = Math.floor((i * SR) / 100); j < Math.min(x.length, Math.floor(((i + 1) * SR) / 100)); j++) {
        s += x[j] * x[j];
        c++;
      }
      return Math.sqrt(s / Math.max(1, c));
    });
  const tepe = [...z].sort((a, b) => a - b)[Math.floor(n * 0.95)] || 1e-3;
  return { sure: +(x.length / SR).toFixed(3), zarf: z.map(v => Math.min(100, Math.round((100 * v) / tepe))) };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const [kaynak, film, ...L] = process.argv.slice(2);
    if (!L.length) throw new Error('Kullanım: node 5-ses/soz.mjs <kaynak klasör> <film> <satır>[=ad] ...');
    const FILMLER = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'filmler'),
      klasor = [path.join(FILMLER, film), path.resolve(film)].find(k => fs.existsSync(path.join(k, 'film.js')));
    if (!klasor) throw new Error('film yok: ' + film);
    const oku = y => {
        if (!fs.existsSync(y)) throw new Error('dosya yok: ' + y);
        return JSON.parse(fs.readFileSync(y, 'utf8'));
      },
      D = oku(path.join(kaynak, 'data', 'lips.json')).lines,
      yol = path.join(klasor, 'veri', 'soz.json'),
      S = fs.existsSync(yol) ? oku(yol) : {};
    let T = {};
    try {
      T = oku(path.join(kaynak, 'data', 'timing.json')).lines;
    } catch {}
    fs.mkdirSync(path.join(klasor, 'veri'), { recursive: true });
    fs.mkdirSync(path.join(klasor, 'ses'), { recursive: true });
    for (const a of L) {
      const [no, ad = 's' + no] = a.split('='),
        d = D[no],
        wav = path.join(kaynak, 'vo', 'lines', no + '.wav');
      if (!d) throw new Error(`lips.json'da satır yok: ${no}`);
      if (!fs.existsSync(wav)) throw new Error(`${no}. satırın sesi yok: ${wav}`);
      const kim = T[no]?.who ?? d.who;
      if (!kim) throw new Error(`${no}. satırı kimin söylediği yazmıyor (lips.json ya da timing.json: who)`);
      const dosya = `ses/${ad}.wav`;
      fs.copyFileSync(wav, path.join(klasor, dosya));
      S[ad] = {
        kim: kim.toLowerCase(),
        metin: d.text,
        dosya,
        ...zarf(wav),
        ...(T[no]?.loud ? { yuksek: 1 } : {}),
        kelime: (d.words || []).map(w => [w.word, w.start, w.end]),
      };
      console.log(`${ad}: ${S[ad].kim}, ${S[ad].sure} sn, "${d.text}"`);
    }
    fs.writeFileSync(
      yol,
      '{\n' +
        Object.entries(S)
          .map(([k, v]) => ` ${JSON.stringify(k)}: ${JSON.stringify(v)}`)
          .join(',\n') +
        '\n}\n',
    );
  } catch (e) {
    console.error('HATA:', e.message);
    process.exitCode = 1;
  }
}
