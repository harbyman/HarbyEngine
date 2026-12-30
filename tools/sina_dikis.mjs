// sina_dikis.mjs: iki planın eriyerek birleşmesinin sınaması (5-ses/birlestir.mjs, film.dikis).  Ekran kartı istemez.   node tools/sina_dikis.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { dikisYap } from '../5-ses/birlestir.mjs';
const K = fs.mkdtempSync(path.join(os.tmpdir(), 'dikis-')),
  ff = a => {
    const r = spawnSync('ffmpeg', ['-v', 'error', '-y', ...a], { maxBuffer: 1 << 28 });
    assert.equal(r.status, 0, String(r.stderr));
    return r.stdout;
  },
  N = 20,
  duz = (ad, y) => {
    const f = path.join(K, ad + '.mp4');
    ff(['-f', 'lavfi', '-i', `color=c=black:s=256x256:r=30,geq=lum=${y}:cb=128:cr=128`, '-frames:v', String(N), '-c:v', 'libx264', '-crf', '10', '-pix_fmt', 'yuv420p', f]);
    return { ad, dosya: f, kare: N };
  },
  isik = f => {
    const b = ff(['-i', f, '-f', 'rawvideo', '-pix_fmt', 'gray', '-vf', 'crop=16:16', '-']);
    return Array.from({ length: b.length / 256 }, (_, i) => b[i * 256 + 136]);
  };
try {
  const A = duz('a', 50),
    B = duz('b', 200),
    ham = [isik(A.dosya)[0], isik(B.dosya)[0]];
  for (const kare of [undefined, 5]) {
    const L = [{ ...A }, { ...B }],
      h = kare ?? 2;
    dikisYap([{ once: 'a', sonra: 'b', tur: 'erit', ...(kare && { kare }) }], L, K, 'k' + h, [], 30);
    const o = [...isik(L[0].dosya), ...isik(L[1].dosya)];
    assert.equal(o.length, 2 * N); // kare sayısı değişmez
    for (let i = 0; i < 2 * N; i++) {
      const j = i - (N - h) + 1, // geçişin kaçıncı karesi
        w = Math.max(0, Math.min(1, j / (2 * h + 1)));
      assert.ok(Math.abs(o[i] - (ham[0] + (ham[1] - ham[0]) * w)) <= 4, `kare ${kare}: ${i}. kare ${o[i]}, beklenen pay ${w.toFixed(2)}`);
    }
  }
  assert.throws(() => dikisYap([{ once: 'a', sonra: 'b', tur: 'erit', kare: 9 }], [A, B], K, 'x', [], 30), /1-8/);
  console.log('dikiş: sınama geçti');
} finally {
  for (const f of fs.readdirSync(K)) fs.unlinkSync(path.join(K, f));
  fs.rmdirSync(K);
}
