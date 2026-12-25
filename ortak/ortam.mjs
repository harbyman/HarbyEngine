// ortam.mjs: bilgisayardan bilgisayara değişen şeyler tek yerde: boş bellek, yazı tipi, tarayıcının açılışı, donan tarayıcının kapatılışı.
//   Motor Windows 11'de NVIDIA kartla yazıldı ve sınandı.  Linux ve macOS yolları burada hazır ama sınanmadı.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
export const MOTOR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'),
  WINDOWS = process.platform === 'win32';

// ---- ayrılabilir bellek (GB).  Boş fiziksel bellek değil: tarayıcı ayıramadığında düşüyor.  Windows'ta takas alanı dahil, Linux'ta MemAvailable + SwapFree; macOS'ta ölçülmez, bol sayılır
let kabuk = null;
const SORU = '(Get-CimInstance Win32_OperatingSystem).FreeVirtualMemory',
  gbYap = n => Number(n) / 1048576;
const kabuklar = () => (kabuk ? [kabuk] : ['pwsh', 'powershell']);
export function ayrilabilirGb() {
  if (WINDOWS) {
    for (const k of kabuklar()) {
      const r = spawnSync(k, ['-NoProfile', '-Command', SORU], { encoding: 'utf8', windowsHide: true }),
        n = gbYap(r.stdout);
      if (n > 0) {
        kabuk = k;
        return n;
      }
    }
    return os.freemem() / 2 ** 30;
  }
  if (process.platform === 'linux')
    try {
      const m = fs.readFileSync('/proc/meminfo', 'utf8'),
        al = ad => Number(new RegExp(`^${ad}:\\s+(\\d+)`, 'm').exec(m)?.[1] ?? 0);
      return gbYap(al('MemAvailable') + al('SwapFree'));
    } catch {}
  return process.platform === 'darwin' ? os.totalmem() / 2 ** 30 : os.freemem() / 2 ** 30;
}
export function ayrilabilirGbSor() {
  // aynısı, beklerken iş durmasın diye
  if (!WINDOWS) return Promise.resolve(ayrilabilirGb());
  const sor = k =>
    new Promise(ol => {
      const p = spawn(k, ['-NoProfile', '-Command', SORU], { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] });
      let o = '';
      p.stdout.on('data', d => {
        o += d;
      });
      p.on('error', () => ol(0));
      p.on('close', () => ol(gbYap(o) || 0));
    });
  return (async () => {
    for (const k of kabuklar()) {
      const n = await sor(k);
      if (n > 0) {
        kabuk = k;
        return n;
      }
    }
    return os.freemem() / 2 ** 30;
  })();
}

// ---- yazı tipi: paketteki dosya
export const YAZITIPI = path.join(MOTOR, 'fonts', 'ArchivoBlack.ttf');

// ---- tarayıcı.  MOTOR_ANGLE: ekran kartı katmanı (d3d11, gl, vulkan, metal)      PW_EXE: başka bir Chromium      MOTOR_YAZILIM=1: kart yoksa işlemciyle çiz (çok yavaş, yalnız denemek için)
export const angle = process.env.MOTOR_ANGLE || { win32: 'd3d11', darwin: 'metal' }[process.platform] || 'gl',
  YAZILIM = process.env.MOTOR_YAZILIM === '1';
export const TARAYICILAR = path.join(MOTOR, '.chromium'); // npm run tarayici buraya kurar; yoksa Playwright'in bilgisayardaki genel klasörüne bakılır
export async function playwrightAl() {
  if (fs.existsSync(TARAYICILAR)) process.env.PLAYWRIGHT_BROWSERS_PATH = TARAYICILAR;
  return import('playwright');
}
export function tarayiciYolu(chromium) {
  // undefined: Playwright'in kendi seçtiği
  if (process.env.PW_EXE) return process.env.PW_EXE;
  const yer = chromium.executablePath().match(/^(.*[\\/])chromium(?:_headless_shell)?-(\d+)[\\/]/),
    kabukKlasoru = yer ? `${yer[1]}chromium_headless_shell-${yer[2]}` : ''; // macOS'ta yürütülebilir dosya bir .app'in içindedir, klasör derinliği değişir
  if (!fs.existsSync(kabukKlasoru)) throw new Error('çizim tarayıcısı kurulu değil:  npm run tarayici');
  return undefined;
}
export function kartSina(kart, yaz) {
  if (!kart) throw new Error('ekran kartının adı okunamadı; tarayıcı kartı kullanmıyor olabilir');
  if (/swiftshader|llvmpipe|basic render|\bwarp\b/i.test(kart)) {
    if (!YAZILIM) throw new Error(`ekran kartı kullanılmıyor (${kart}).  Sürücüyü güncelle; kartsız denemek için MOTOR_YAZILIM=1`);
    yaz('ekran kartı yok, kareler işlemciyle çiziliyor: çok yavaş');
  } else if (/\bintel\b/i.test(kart))
    yaz(
      'tümleşik ekran kartı kullanılıyor; bilgisayarda ayrı bir kart varsa sistem ayarlarından node ve chrome-headless-shell için onu seç',
    );
}
// Donan tarayıcı kapan komutunu dinlemez, profili de elinde tutar.  Yalnız bu profille açılmış süreçler (yani bizim açtığımız) sonlandırılır.
export function tarayiciZorlaKapat(profil) {
  const p = `--user-data-dir=${path.resolve(profil)}`;
  if (WINDOWS)
    spawnSync(
      kabuk ?? 'powershell',
      [
        '-NoProfile',
        '-Command',
        "Get-CimInstance Win32_Process | Where-Object { $_.Name -like 'chrom*' -and $_.CommandLine -and $_.CommandLine.Contains($env:MOTOR_PROFIL) } | ForEach-Object { taskkill /F /T /PID $_.ProcessId 2>$null | Out-Null }",
      ],
      { windowsHide: true, env: { ...process.env, MOTOR_PROFIL: p }, timeout: 20000 },
    );
  else
    for (const s of (spawnSync('ps', ['-axo', 'pid=,command='], { encoding: 'utf8' }).stdout ?? '').split('\n'))
      if (s.includes(p))
        try {
          process.kill(parseInt(s, 10), 'SIGKILL');
        } catch {}
}

// ---- Python yalnız `soz` komutuna gerekir
export function python() {
  for (const [k, ...a] of [
    ...(process.env.MOTOR_PY ? [[process.env.MOTOR_PY]] : []),
    ...(WINDOWS ? [['py', '-3']] : []),
    ['python3'],
    ['python'],
  ]) {
    const r = spawnSync(k, [...a, '--version'], { encoding: 'utf8', windowsHide: true });
    if (r.status === 0 && /Python 3/.test(r.stdout + r.stderr)) return [k, ...a];
  }
  throw new Error('Python 3 bulunamadı; yalnız soz komutu ister (README, "Kendi sesin")');
}
