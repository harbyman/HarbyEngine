// tarayici.mjs: kalıcı profilli başsız Chromium.  Profil kalıcı olduğu için derlenmiş gölgelendiriciler açılışlar arasında diskte kalır.
import fs from 'node:fs';
import path from 'node:path';
import {
  ayrilabilirGb,
  angle,
  playwrightAl,
  tarayiciYolu,
  kartSina,
  tarayiciZorlaKapat as zorlaKapat,
  YAZILIM,
} from '../../ortak/ortam.mjs';

const BAYRAK = [
  ...(YAZILIM ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : ['--use-gl=angle', '--use-angle=' + angle]),
  '--ignore-gpu-blocklist',
  '--enable-gpu-rasterization',
  '--force_high_performance_gpu',
  '--disable-gpu-watchdog',
  '--disable-gpu-process-crash-limit', // uzun derleme "takıldı" sayılmasın
  '--gpu-program-cache-size-kb=262144',
  '--gpu-disk-cache-size-kb=524288', // varsayılan bellek içi önbellek 6 MB
  '--disable-background-timer-throttling',
  '--disable-renderer-backgrounding',
  '--js-flags=--expose-gc',
];
const uyu = ms => new Promise(r => setTimeout(r, ms));

export async function bellekBekle({ enAzGb, enCokMs, yaz, sinyal }) {
  for (const t0 = Date.now(); ;) {
    const gb = ayrilabilirGb();
    if (gb >= enAzGb) return;
    if (Date.now() - t0 > enCokMs) throw new Error(`ayrılabilir bellek ${gb.toFixed(2)} GB, en az ${enAzGb} GB gerekiyor`);
    if (sinyal?.aborted) throw new Error('iptal edildi');
    yaz(`boş bellek ${gb.toFixed(1)} GB; ${enAzGb} GB olana kadar bekleniyor, açık programları kapatırsan hemen başlar`);
    await uyu(10000);
  }
}

// Sayfayı açar, window.hazir'ı bekler.  dustu: sayfa ya da tarayıcı kapanırsa reddeder.
export async function tarayiciAc({ adres, en, boy, profil, yaz }) {
  const t0 = Date.now();
  fs.mkdirSync(profil, { recursive: true });
  const { chromium } = await playwrightAl();
  const baglam = await chromium.launchPersistentContext(profil, {
      headless: true,
      executablePath: tarayiciYolu(chromium),
      viewport: { width: en, height: boy },
      deviceScaleFactor: 1,
      args: BAYRAK,
    }),
    t1 = Date.now();
  let bitti = null;
  const kapat = () =>
    (bitti ??= (async () => {
      let z;
      const oldu = await Promise.race([
        baglam.close().then(
          () => true,
          () => true,
        ),
        new Promise(r => {
          z = setTimeout(r, 8000, false);
        }),
      ]);
      clearTimeout(z);
      if (!oldu) {
        yaz('tarayıcı donmuş, kapanmıyor; süreci sonlandırılıyor');
        zorlaKapat(profil);
        await uyu(500);
      }
    })()); // sayaç silinmezse komut iş bittikten sonra 8 sn daha açık kalıyor
  try {
    const sayfa = baglam.pages()[0] || (await baglam.newPage());
    let dus;
    const dustu = new Promise((_, reddet) => {
      dus = m => reddet(new Error(m));
    });
    dustu.catch(() => {});
    sayfa.on('crash', () => dus('sayfa çöktü'));
    sayfa.on('close', () => dus('sayfa kapandı'));
    baglam.on('close', () => dus('tarayıcı kapandı'));
    let sayfaHatasi = '';
    sayfa.on('pageerror', e => {
      sayfaHatasi = e.message;
      yaz('sayfa hatası: ' + e.message);
    });
    // "Program Info Log" D3D derleyicisinin uyarıları; gerçek derleme hatası sayfa.js'te çekimi durdurur
    const durum = { derlenmedi: null };
    sayfa.on('console', m => {
      if (durum.derlenmedi) return;
      if (/Error compiling dynamic/.test(m.text())) {
        durum.derlenmedi = `ekran kartı bir gölgelendiriciyi derleyemedi, film bozuk çıkardı.  Çizim tarayıcısını yenile: npm install, sonra npm run tarayici.  Olmazsa ekran kartı sürücüsünü güncelle.  (${m.text().slice(0, 300)})`;
        return dus(durum.derlenmedi);
      }
      if ((m.type() === 'error' || m.type() === 'warning') && !/^THREE\.WebGLProgram: Program Info Log/.test(m.text()))
        yaz(`konsol: ${m.text().slice(0, 600)}`);
    });
    await sayfa.goto(adres, { waitUntil: 'load', timeout: 60000 });
    const t2 = Date.now();
    const saat = new Promise((_, reddet) =>
      setTimeout(() => reddet(new Error('sayfa 180 sn içinde hazır olmadı ' + sayfaHatasi)), 180000).unref(),
    );
    const bilgi = await Promise.race([
      sayfa.evaluate(async () => {
        if (!window.hazir) throw new Error('sayfa window.hazir vermiyor');
        await window.hazir;
        return window.bilgi;
      }),
      dustu,
      saat,
    ]);
    if (bilgi?.en !== en || bilgi?.boy !== boy) throw new Error(`sayfa ${bilgi?.en}x${bilgi?.boy}, istenen ${en}x${boy}`);
    kartSina(bilgi.kart, yaz);
    return {
      sayfa,
      bilgi,
      dustu,
      durum,
      kapat,
      acilisMs: Date.now() - t0,
      acilisDokum: { tarayici: t1 - t0, gezinme: t2 - t1, sayfa: Date.now() - t2 },
    };
  } catch (e) {
    await kapat();
    throw e;
  }
}
