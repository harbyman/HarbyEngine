// Alt süreç yönetimi: çıktı doğrudan konsola (canlı) akar; Ctrl+C yalnız bu sürecin
// başlattığı alt süreçleri kapatır. Tarayıcı kilidi, verilmişse, MOTOR_KILIT betiği üzerinden alınır.

import fs from 'node:fs';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { kilitKomutu } from './asamalar.mjs';

export class SurecYonetici {
  constructor() {
    this.aktif = new Set();
    this.iptalEdildi = false;
  }

  get iptal() {
    return this.iptalEdildi;
  }

  // kapanmaMs: Ctrl+C'den sonra kendi kendine kapanması için tanınan süre (sayı ya da o an sorulan işlev).  Tarayıcı açan iş geçici dosyasını ve ekran kartı kilidini bırakacak kadar bekler.
  calistir({ komut, args = [], cwd = null, env = null, etiket = '', kapanmaMs = 300 }) {
    return new Promise(coz => {
      if (this.iptalEdildi) {
        coz({ kod: null, sinyal: null, hata: new Error('İptal edildi'), iptal: true, ms: 0, etiket });
        return;
      }
      const bas = Math.round(performance.now());
      let cocuk;
      try {
        cocuk = spawn(komut, args, {
          cwd: cwd || process.cwd(),
          env: env ? { ...process.env, ...env } : process.env,
          stdio: 'inherit',
          windowsHide: true,
          detached: process.platform !== 'win32',
        });
      } catch (e) {
        coz({ kod: null, sinyal: null, hata: e, iptal: false, ms: 0, etiket });
        return;
      }

      const kayit = { cocuk, etiket, payi: () => (typeof kapanmaMs === 'function' ? kapanmaMs() : kapanmaMs) };
      this.aktif.add(kayit);
      let bitti = false;
      const tamamla = sonuc => {
        if (bitti) return;
        bitti = true;
        this.aktif.delete(kayit);
        coz({
          ...sonuc,
          etiket,
          ms: Math.max(0, Math.round(performance.now()) - bas),
          iptal: this.iptalEdildi,
        });
      };

      cocuk.once('error', e => tamamla({ kod: null, sinyal: null, hata: e }));
      cocuk.once('close', (kod, sinyal) => tamamla({ kod, sinyal, hata: null }));
      if (this.iptalEdildi) this._oldur(kayit);
    });
  }

  // Yalnız kayıtlı, kendi başlattığımız çocuğu (ve Windows'ta torunlarını) kapatır.
  // Önce kısa bir nefes payı bırakırız: Ctrl+C tüm konsola gittiğinde çocuk (ör. cek.mjs)
  // tarayıcıyı/ffmpeg'i ve kilidi kendisi kapatabilsin; kapanmazsa zorlarız.
  _oldur(kayit, aninda = false) {
    const cocuk = kayit?.cocuk;
    if (!cocuk || !cocuk.pid) return;
    if (process.platform === 'win32') {
      const kapat = () => {
        // Bu arada kendiliğinden kapandıysa ölü PID'e dokunma.
        if (!this.aktif.has(kayit)) return;
        try {
          spawnSync('taskkill', ['/PID', String(cocuk.pid), '/T', '/F'], {
            stdio: 'ignore',
            windowsHide: true,
            timeout: 5000,
          });
        } catch {}
        try {
          cocuk.kill();
        } catch {}
      };
      if (aninda) {
        kapat();
        return;
      }
      const zaman = setTimeout(kapat, kayit.payi());
      zaman.unref?.();
      return;
    }
    try {
      process.kill(-cocuk.pid, 'SIGTERM');
    } catch {}
    try {
      cocuk.kill('SIGTERM');
    } catch {}
    const zaman = setTimeout(() => {
      if (!this.aktif.has(kayit)) return;
      try {
        process.kill(-cocuk.pid, 'SIGKILL');
      } catch {}
    }, 1500);
    zaman.unref?.();
  }

  // İlk Ctrl+C: kendi çocuklarına kapanma payı ver.
  iptalEt() {
    this.iptalEdildi = true;
    for (const kayit of [...this.aktif]) this._oldur(kayit, false);
  }

  // İkinci Ctrl+C: hemen kapat ve çık.  Kilit betiğine yine üç saniye verilir: zorla ölürse kilidi bırakamaz, sıradaki işler boşuna bekler.
  zorlaKapat() {
    this.iptalEdildi = true;
    for (const kayit of [...this.aktif]) {
      for (let i = kayit.payi() > 1000 ? 0 : 30; i < 30 && yasiyorMu(kayit.cocuk.pid); i++)
        Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 100);
      if (yasiyorMu(kayit.cocuk.pid)) this._oldur(kayit, true);
    }
  }
}

export function yasiyorMu(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return e.code === 'EPERM';
  }
}

export const CEKIM_KAPANMA_MS = 12000; // cek.mjs tarayıcının kapanmasını en çok 8 sn bekler

// [işin adı, gün, saat, süreç]; kilit boşsa null.  Yeni alınmış, sahibi daha yazılmamış kilit: ['?']
function kilitSahibi(kilit) {
  const klasor = process.env.MOTOR_KILIT_KLASOR || path.join(path.dirname(kilit.betik), '.kilit');
  try {
    return fs.readFileSync(path.join(klasor, 'owner.txt'), 'utf8').trim().split(/\s+/);
  } catch {
    return fs.existsSync(klasor) ? ['?'] : null;
  }
}

// Kilit betiğini <ad> "<komut>" biçiminde çalıştırır. Kilit betiğinin yolu aşama ayarındadır.
// Motor zaten kilidin içinden çağrıldıysa sırayı ikinci kez beklemez: kendi kendini kilitler, kartı herkese kapatırdı.
// Kilidin sahibi (owner.txt'nin sonundaki süreç) bizim üst süreçlerimizden biri mi, Git Bash'in kendi süreç tablosundan bakılır.
export function kilitBizdeMi(kilit) {
  const sahip = kilitSahibi(kilit)?.at(-1);
  if (!sahip) return false;
  const r = spawnSync(kilit.bash, ['-c', 'ps -a -l'], { encoding: 'utf8', windowsHide: true });
  const tablo = [...(r.stdout ?? '').matchAll(/^\s*[A-Z]?\s*(\d+)\s+(\d+)\s+\d+\s+(\d+)\s/gm)]; // PID, PPID, WINPID
  const ust = new Map(tablo.map(([, pid, ppid]) => [pid, ppid]));
  for (let p = tablo.find(([, , , win]) => win === String(process.pid) || win === String(process.ppid))?.[1]; p; p = ust.get(p))
    if (p === sahip) return true;
  return false;
}

export function kilitliCalistir({ asamalar, program, args, cwd = null, yonetici, ekEnv = {}, etiket = '' }) {
  const kilit = asamalar.kilit;
  if (!kilit) throw new Error('Tarayıcı kilidi ayarlı değil');
  const komut = kilitKomutu(program, args);
  return yonetici.calistir({
    komut: kilit.bash,
    args: [kilit.betik, kilit.ad, komut],
    cwd: cwd || asamalar.kok,
    env: ekEnv,
    etiket,
    kapanmaMs: () => ([kilit.ad, '?'].includes(kilitSahibi(kilit)?.[0]) ? CEKIM_KAPANMA_MS : 300), // sıra beklerken toplanacak bir şey yok
  });
}

export function hataMetni(e) {
  return e instanceof Error ? e.message : String(e);
}
