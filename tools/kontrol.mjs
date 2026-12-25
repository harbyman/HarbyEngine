#!/usr/bin/env node
// kontrol.mjs: bilgisayar hazır mı?  Her şeyi arar, eksik olanın nasıl kurulacağını söyler; hiçbir şey kurmaz, ekran kartını kullanmaz.   npm run kontrol
//   Türkçe bilgisayarda Türkçe, başka dilde İngilizce yazar (MOTOR_DIL=tr ya da en ile seçilir).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { MOTOR, WINDOWS, ayrilabilirGb, playwrightAl, tarayiciYolu, python } from '../ortak/ortam.mjs';
const TR = /^tr/i.test(process.env.MOTOR_DIL || Intl.DateTimeFormat().resolvedOptions().locale),
  d = (tr, en) => (TR ? tr : en),
  gb = n => (TR ? n.toFixed(1).replace('.', ',') : n.toFixed(1)),
  dene = (k, a) => {
    const r = spawnSync(k, a, { encoding: 'utf8', windowsHide: true });
    return r.status === 0 ? r.stdout + r.stderr : null;
  };
let eksik = 0;
const satir = (im, ad, ne) => console.log(`  ${im} ${ad.padEnd(20)} ${ne}`),
  tam = (ad, ne) => satir('✓', ad, ne),
  yok = (ad, ne) => {
    eksik++;
    satir('✗', ad, ne);
  },
  not = (ad, ne) => satir('·', ad, ne);

console.log(d('Gerekenler', 'Required'));
{
  const [a, b] = process.versions.node.split('.').map(Number),
    iyi = a > 22 || (a === 22 && b >= 15);
  (iyi ? tam : yok)(
    'Node.js',
    `${process.versions.node}${iyi ? '' : d('   en az 22.15 gerekir: ', '   22.15 or newer is needed: ') + 'https://nodejs.org'}`,
  );
}
const al = createRequire(import.meta.url);
let kurulu = true;
for (const p of ['three', '@pixiv/three-vrm', 'playwright'])
  try {
    al.resolve(p);
  } catch {
    kurulu = false;
  }
kurulu
  ? tam(d('paketler', 'packages'), d('node_modules yerinde', 'node_modules is in place'))
  : yok(d('paketler', 'packages'), 'npm install');
const KUR_MAC_LINUX =
  process.platform === 'darwin' ? 'brew install ffmpeg-full   (README, "Kurulum" / "Install")' : 'sudo apt install ffmpeg';
for (const k of ['ffmpeg', 'ffprobe']) {
  const s = dene(k, ['-version']);
  s
    ? tam(k, s.match(/version (\S+)/)?.[1] ?? 'ok')
    : yok(
        k,
        WINDOWS
          ? d('winget install Gyan.FFmpeg   (sonra yeni bir terminal aç)', 'winget install Gyan.FFmpeg   (then open a new terminal)')
          : KUR_MAC_LINUX,
      );
}
{
  const s = dene('ffmpeg', ['-hide_banner', '-filters']),
    k = dene('ffmpeg', ['-hide_banner', '-encoders']),
    yokluk =
      s && k
        ? [...['ass', 'drawtext'].filter(f => !new RegExp(`^ \\S+ +${f} `, 'm').test(s)), ...(/\blibx264\b/.test(k) ? [] : ['libx264'])]
        : [];
  if (yokluk.length)
    yok(
      d('ffmpeg parçaları', 'ffmpeg features'),
      `${yokluk.join(', ')} ${d('yok: daha dolu bir ffmpeg gerekiyor', 'missing: a fuller ffmpeg build is needed')}   ${WINDOWS ? 'winget install Gyan.FFmpeg' : KUR_MAC_LINUX}`,
    );
}
if (kurulu)
  try {
    const { chromium } = await playwrightAl();
    tarayiciYolu(chromium);
    tam(d('çizim tarayıcısı', 'render browser'), d('kurulu', 'installed'));
  } catch {
    yok(d('çizim tarayıcısı', 'render browser'), 'npm run tarayici');
  }
{
  const M = path.join(MOTOR, 'models'),
    L = fs.existsSync(M) ? fs.readdirSync(M).filter(f => /\.vrm$/i.test(f)) : [];
  L.length
    ? tam(d('karakter', 'characters'), L.map(f => f.replace(/\.vrm$/i, '')).join(', '))
    : yok(d('karakter', 'characters'), d('models/ klasörüne bir .vrm koy', 'put a .vrm file into models/'));
}
{
  const s = fs.statfsSync(MOTOR),
    g = (s.bavail * s.bsize) / 2 ** 30;
  (g >= 2 ? tam : yok)(
    d('boş disk', 'free disk'),
    `${gb(g)} GB${g >= 2 ? '' : d('   en az 2 GB; çıktıları başka diske yazmak için: --disk <klasör>', '   at least 2 GB; to write output to another drive: --disk <folder>')}`,
  );
}
{
  const g = ayrilabilirGb();
  (g >= 2.6 ? tam : not)(
    d('boş bellek', 'free memory'),
    `${gb(g)} GB${g >= 2.6 ? '' : d('   çizim 2,6 GB ister: çekimden önce açık programları kapat, yoksa bekler', '   rendering wants 2.6 GB: close other programs first, or it will wait')}`,
  );
}

console.log('\n' + d('Ekran kartı', 'Graphics card'));
{
  const s = dene('nvidia-smi', ['--query-gpu=name,memory.total', '--format=csv,noheader']);
  if (s) tam(d('kart', 'card'), s.trim().split('\n').join(', '));
  else
    not(
      d('kart', 'card'),
      d(
        'NVIDIA bulunamadı.  Başka kartlar sınanmadı; ilk çekimde kullanılan kartın adı yazılır',
        'no NVIDIA card found.  Others are untested; the first render prints the card it uses',
      ),
    );
}

console.log('\n' + d('İsteğe bağlı', 'Optional'));
{
  let p = null;
  try {
    p = python();
  } catch {}
  const m = p && dene(p[0], [...p.slice(1), '-c', 'import numpy, faster_whisper']);
  not(
    'Python',
    !p
      ? d('yok: yalnız kendi sesini kesen `soz` komutu ister', 'not found: only the `soz` command (your own voice) needs it')
      : m === null
        ? d(
            `var, iki paketi eksik: ${p.join(' ')} -m pip install numpy faster-whisper   (yalnız soz için)`,
            `found, two packages missing: ${p.join(' ')} -m pip install numpy faster-whisper   (only for soz)`,
          )
        : d('hazır (`soz` komutu)', 'ready (`soz` command)'),
  );
}
not(
  'ElevenLabs',
  process.env.ELEVENLABS_API_KEY
    ? d('anahtar tanımlı (tools/seslendir.mjs)', 'key is set (tools/seslendir.mjs)')
    : d('anahtar yok; yapay ses istemiyorsan gerekmez', 'no key; only needed for a synthetic voice'),
);
console.log(
  eksik
    ? '\n' + d(`${eksik} eksik var.`, `${eksik} missing.`)
    : `\n${d('Hazır.  İlk film:', 'Ready.  First film:')}  node motor.mjs film ornek      (${os.cpus().length} ${d('çekirdek', 'cores')})`,
);
process.exitCode = eksik ? 1 : 0;
