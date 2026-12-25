// bak.mjs: hareketi ekran kartına dokunmadan gösterir.  Kaydı işlemci çizer (bakciz.mjs): duruş, kadraj, bakış, temas, ağız; ışık, oda ve renk için çekim gerekir.
//   node motor.mjs bak <film> [plan ...]                    her plandan kare sayfası: cikti/bak/<plan>.jpg
//   node motor.mjs bak <film> [plan ...] --video            hepsi art arda, sesi ve altyazısıyla: cikti/bak/<film>.mp4
//     --an 1.2,1.5   yalnız bu anlar (planın saati)     --yakin ada   kamera onun yüzünde     --boy 480   karenin yüksekliği
//     --odasiz       oda yerine 25 santimlik kareli yer: kayan ayak onlardan belli olur
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { ciktiKlasoru } from '../ortak/yer.mjs';
import { ayrilabilirGbSor } from '../ortak/ortam.mjs';

const BURASI = fileURLToPath(import.meta.url),
  YAZILAR = path.resolve(path.dirname(BURASI), '../fonts');

if (!isMainThread) {
  const { cizerKur } = await import('./bakciz.mjs'),
    c = await cizerKur(workerData);
  parentPort.on('message', async i => {
    try {
      const { rgb, notlar } = await c.ciz(i);
      parentPort.postMessage({ no: i.no, rgb, notlar }, [rgb.buffer]);
    } catch (e) {
      parentPort.postMessage({ no: i.no, hata: e.message });
    }
  });
  parentPort.postMessage({ hazir: true });
}

const cift = x => 2 * Math.round(x / 2),
  saat = t => {
    const s = Math.max(0, Math.round(t * 100)),
      i = (n, k = 2) => String(n).padStart(k, '0');
    return `${Math.floor(s / 360000)}:${i(Math.floor(s / 6000) % 60)}:${i(Math.floor(s / 100) % 60)}.${i(s % 100)}`;
  };
// köşedeki plan adı ve saati, video için altyazı: tek .ass dosyası
const yaziDosyasi = (en, boy, etiket, altyazi, D, yer) =>
  `[Script Info]\nPlayResX: ${en}\nPlayResY: ${boy}\nWrapStyle: 0\n\n[V4+ Styles]\nFormat: Name, Fontname, Fontsize, PrimaryColour, OutlineColour, BackColour, Bold, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV\nStyle: Kose,Archivo Black,${Math.round(Math.min(en, boy) * 0.052)},&H00FFFFFF,&H00000000,&H00000000,1,1,1.5,0,7,6,6,4\nStyle: Alt,Archivo Black,${Math.round(((D.alt.boy * en) / D.en) * 1.05)},&H00FFFFFF,&H000B0807,&H00000000,0,1,2,0,5,8,8,0\nStyle: Ust,Archivo Black,${Math.round(((D.ust.boy * en) / D.en) * 1.05)},&H00FFFFFF,&H000B0807,&H00000000,0,1,2,0,5,8,8,0\n\n[Events]\nFormat: Layer, Start, End, Style, Text\n${[...etiket.map(e => ['Kose', ...e]), ...altyazi.map(([ad, a, b, y]) => [ad, a, b, `{\\an5\\pos(${Math.round(en / 2)},${Math.round(((ad === 'Ust' ? yer.ust : yer.alt) * en) / D.en)})}${y}`])].map(([s, a, b, y]) => `Dialogue: 0,${saat(a)},${saat(b)},${s},${y}`).join('\n')}\n`;

export async function bak({
  klasor,
  planlar = [],
  video = false,
  anlar = null,
  yakin = null,
  boy = null,
  oda = true,
  iptal = () => false,
  yaz = console.log,
}) {
  const { FILM } = await import(pathToFileURL(path.join(klasor, 'film.js')).href),
    fps = FILM.fps ?? 30,
    P = planlar.length
      ? planlar.map(a => {
          const p = FILM.planlar.find(x => x.ad === a);
          if (!p) throw new Error(`film.js'te plan yok: ${a} (olanlar: ${FILM.planlar.map(x => x.ad).join(' ')})`);
          return p;
        })
      : FILM.planlar;
  const H = cift(boy ?? (video ? FILM.boy / 3 : FILM.boy / 4)),
    W = cift((H * FILM.en) / FILM.boy),
    cikti = path.join(ciktiKlasoru(klasor), 'bak'),
    kare = p => Math.round((p.t0 + p.sure) * fps) - Math.round(p.t0 * fps);
  fs.mkdirSync(cikti, { recursive: true });
  const { malzemeHazirla } = await import('./bakciz.mjs'),
    K = P.map(p => JSON.parse(fs.readFileSync(path.join(klasor, 'kayit', p.ad + '.json'), 'utf8')));
  if (yakin)
    for (const k of K)
      if (!k.oyuncu[yakin]) throw new Error(`${k.plan} planında '${yakin}' yok (olanlar: ${Object.keys(k.oyuncu).join(' ')})`);
  for (const m of new Set(K.flatMap(k => Object.values(k.oyuncu).map(o => o.model)))) malzemeHazirla(m);

  // ---- işler: { plan, t }, çıktı sırasıyla
  const secili = p =>
      anlar?.filter(t => t >= 0 && t <= p.sure) ??
      (n => Array.from({ length: n }, (_, i) => (i * (p.sure - 1 / fps)) / (n - 1)))(Math.max(4, Math.min(16, Math.ceil(p.sure / 0.25)))),
    I = P.flatMap(p => (video ? Array.from({ length: kare(p) }, (_, k) => k / fps) : secili(p)).map(t => ({ plan: p.ad, t, yakin })));
  I.forEach((i, no) => {
    i.no = no;
  });
  if (!I.length) throw new Error('çizilecek an yok');

  // ---- ffmpeg: video tek dosya; kare sayfası plan başına bir resim
  const acik = [],
    ff = (arg, ad) => {
      const g = `_${process.pid}_${acik.length}${path.extname(ad)}`,
        s = spawn('ffmpeg', ['-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${W}x${H}`, ...arg, g], {
          cwd: cikti,
          windowsHide: true,
          stdio: ['pipe', 'inherit', 'pipe'],
        });
      let hata = '';
      s.stderr.on('data', d => {
        hata += d;
      });
      s.stdin.on('error', () => {});
      s.bitti = new Promise((ol, yok) => {
        s.on('error', yok);
        s.on('close', k => (k ? yok(new Error(`ffmpeg (${ad}): ${hata.slice(-400)}`)) : ol()));
      });
      s.bitti.catch(() => {});
      s.ad = ad;
      s.gecici = g;
      gecici.push(path.join(cikti, g));
      acik.push(s);
      return s;
    },
    gecici = [];
  const suzgec = (ad, etiket, altyazi = []) => {
    const d = `_${process.pid}_${gecici.length}.ass`;
    gecici.push(path.join(cikti, d));
    fs.writeFileSync(path.join(cikti, d), yaziDosyasi(W, H, etiket, altyazi, DZ, Y));
    return `ass=${d}:fontsdir='${YAZILAR.replaceAll('\\', '/').replace(/[:']/g, '\\$&').replaceAll("'", "'\\''")}'`;
  };
  // filmin kendi yazıları, kendi yerlerinde: başlık yüze biniyor mu burada görülsün
  const { obekle, DUZEN } = await import('../4-cizim/yazi.js'),
    DZ = DUZEN[FILM.en > FILM.boy ? 'yatay' : 'dikey'],
    Y = { ust: DZ.ust.y, alt: DZ.alt.y, L: [] };
  if (FILM.yazi)
    try {
      const { YAZI } = await import(pathToFileURL(path.join(klasor, FILM.yazi)).href);
      Y.ust = YAZI.yer?.ust ?? Y.ust;
      Y.alt = YAZI.yer?.alt ?? Y.alt;
      Y.L = [
        ...(!YAZI.ust ? [] : typeof YAZI.ust === 'string' ? [{ t0: -1, t1: 1e6, metin: YAZI.ust }] : YAZI.ust).map(u => [
          'Ust',
          u.t0,
          u.t1,
          u.metin,
        ]),
        ...obekle(YAZI.satirlar ?? [], YAZI).map(o => ['Alt', o.t0, o.t1, o.kelime.map(k => k.yazi).join(' ')]),
      ];
    } catch (e) {
      yaz('not: yazılar önizlemeye girmedi: ' + e.message);
    }
  let hedef;
  if (video) {
    const bas = Math.min(...P.map(p => p.t0)),
      ardisik = P.every((p, i) => !i || Math.abs(p.t0 - P[i - 1].t0 - P[i - 1].sure) < 0.5 / fps),
      etiket = I.filter(i => i.no % 3 === 0).map(i => [i.no / fps, (i.no + 3) / fps, `${i.plan}  ${i.t.toFixed(1)}`]);
    const son = bas + I.length / fps,
      altyazi = ardisik
        ? Y.L.filter(y => y[2] > bas && y[1] < son).map(([ad, a, b, m]) => [ad, Math.max(0, a - bas), Math.min(b, son) - bas, m])
        : [];
    let ses = [];
    if (ardisik && fs.existsSync(path.join(klasor, 'ses.mjs')))
      try {
        const { karistir } = await import('../5-ses/karistir.mjs'),
          d = path.join(cikti, `_${process.pid}_ses.wav`);
        await karistir({ film: klasor, cikti: d });
        gecici.push(d);
        ses = ['-ss', String(bas), '-i', path.basename(d), '-map', '0:v', '-map', '1:a', '-c:a', 'aac', '-b:a', '160k', '-shortest'];
      } catch (e) {
        yaz('not: ses önizlemeye girmedi: ' + e.message);
      }
    const ad = `${
        planlar.length
          ? P.map(p => p.ad)
              .slice(0, 4)
              .join('_')
          : FILM.ad
      }${yakin ? '_' + yakin : ''}.mp4`,
      s = ff(
        [
          '-r',
          String(fps),
          '-i',
          '-',
          ...ses.slice(0, 4),
          '-vf',
          suzgec('bak', etiket, altyazi) + ',format=yuv420p',
          '-c:v',
          'libx264',
          '-preset',
          'veryfast',
          '-crf',
          '20',
          ...ses.slice(4),
          '-movflags',
          '+faststart',
        ],
        ad,
      );
    hedef = () => s;
  } else {
    const A = new Map(),
      ac = p => {
        const L = I.filter(i => i.plan === p.ad),
          sutun = Math.min(L.length, Math.max(1, Math.floor(1960 / (W + 4))));
        return ff(
          [
            '-r',
            '1',
            '-i',
            '-',
            '-vf',
            `${suzgec(
              p.ad,
              L.map((i, k) => [k, k + 1, `${p.ad}  ${i.t.toFixed(2)}`]),
              yakin ? [] : L.flatMap((i, k) => Y.L.filter(y => p.t0 + i.t >= y[1] && p.t0 + i.t < y[2]).map(y => [y[0], k, k + 1, y[3]])),
            )},tile=${sutun}x${Math.ceil(L.length / sutun)}:padding=4:color=0x20222a`,
            '-frames:v',
            '1',
            '-q:v',
            '3',
          ],
          `${p.ad}${yakin ? '_' + yakin : ''}.jpg`,
        );
      };
    hedef = i => {
      if (!A.has(i.plan)) A.set(i.plan, ac(P.find(p => p.ad === i.plan)));
      return A.get(i.plan);
    };
  }

  // ---- işçiler.  Videoda sıradaki kareyi alırlar; sayfada her biri bir planı bitirir, böylece yalnız onun oyuncularını yükler (kişi başına ~85 MB)
  // Biri hemen başlar, öbürleri ayrılabilir bellek yetiyorsa eklenir.  Belleği yetmeyen işçi karesini geri bırakıp çekilir
  const kisi = k => Object.keys(k.oyuncu).length,
    yuk = 0.15 + 0.085 * (video ? new Set(K.flatMap(k => Object.keys(k.oyuncu))).size : 2 * Math.max(...K.map(kisi))),
    encok = Math.max(1, Math.min(4, Math.floor(os.availableParallelism() / 2), I.length));
  const bellek = encok < 2 ? null : ayrilabilirGbSor();
  const bekleyen = new Map(),
    notlar = new Set(),
    geri = [],
    dar = e => /memory|allocation failed/i.test(e),
    t0 = performance.now(),
    kuyruk = new Map(P.map(p => [p.ad, I.filter(i => i.plan === p.ad)]));
  let sirada = 0,
    yazilan = 0,
    dur = null;
  const siradaki = w => {
    if (geri.length) return geri.shift();
    if (video) return sirada < I.length && sirada - yazilan < 90 ? I[sirada++] : null;
    if (!kuyruk.get(w.plan)?.length) {
      if (bekleyen.size > 120) return null;
      const yeni = [...kuyruk].find(([, q]) => q.length && !q.alindi) ?? [...kuyruk].sort((a, b) => b[1].length - a[1].length)[0];
      w.plan = yeni[0];
      yeni[1].alindi = true;
    }
    return kuyruk.get(w.plan).shift() ?? null;
  };
  try {
    os.setPriority(os.constants.priority.PRIORITY_BELOW_NORMAL);
  } catch {}
  try {
    await new Promise((ol, yok) => {
      const L = new Set(),
        ver = w => {
          const i = siradaki(w);
          w.is = i;
          if (i) w.postMessage(i);
        },
        dagit = () => {
          for (const w of L) if (w.hazir && !w.is) ver(w);
        };
      const akit = () => {
        while (bekleyen.has(yazilan)) {
          const i = I[yazilan],
            s = hedef(i);
          s.stdin.write(bekleyen.get(yazilan));
          bekleyen.delete(yazilan);
          yazilan++;
          if (yazilan === I.length || (!video && I[yazilan].plan !== i.plan)) s.stdin.end();
        }
        if (yazilan === I.length) ol();
      };
      const cekil = (w, hata) => {
        if (!L.delete(w)) return;
        w.terminate();
        if (!dar(hata)) return yok(new Error(w.is ? `${w.is.plan} ${w.is.t.toFixed(2)} sn: ${hata}` : hata));
        if (w.is) geri.push(w.is);
        if (!L.size) return yok(new Error('bellek yetmedi; başka ağır işler bitince yeniden dene'));
        dagit();
      };
      const isciAc = () => {
        const w = new Worker(BURASI, { workerData: { klasor, en: W, boy: H, oda } });
        L.add(w);
        w.on('error', e => cekil(w, e.message));
        w.on('message', m => {
          if (m.hata) return cekil(w, m.hata);
          if (m.hazir) w.hazir = true;
          else {
            for (const n of m.notlar)
              if (!notlar.has(n)) {
                notlar.add(n);
                yaz('not: ' + n);
              }
            bekleyen.set(m.no, Buffer.from(m.rgb.buffer));
            w.is = null;
            akit();
          }
          dagit();
        });
      };
      const bekci = setInterval(() => {
        if (iptal()) yok(new Error('iptal edildi'));
      }, 200);
      dur = () => {
        clearInterval(bekci);
        L.forEach(w => w.terminate());
        L.clear();
      };
      isciAc();
      bellek?.then(gb => {
        for (let n = Math.min(encok, Math.floor((gb - 1) / yuk)); L.size && L.size < n && yazilan < I.length;) isciAc();
      });
    }).finally(() => dur?.());
    await Promise.all(acik.map(s => s.bitti));
    for (const s of acik) fs.renameSync(path.join(cikti, s.gecici), path.join(cikti, s.ad)); // yarım dosya, bitmişin üstüne yazılmaz
  } catch (e) {
    for (const s of acik) s.kill();
    await Promise.allSettled(acik.map(s => s.bitti));
    throw e;
  } finally {
    for (const g of gecici)
      try {
        fs.rmSync(g, { force: true });
      } catch {}
  } // yarıda kalırsa açık ffmpeg komutu asılı tutmasın
  return { klasor: cikti, dosyalar: acik.map(s => s.ad), kare: I.length, sn: (performance.now() - t0) / 1000 };
}

if (isMainThread && process.argv[1] && path.resolve(process.argv[1]).toLowerCase() === BURASI.toLowerCase()) {
  try {
    const A = process.argv.slice(2),
      al = ad => {
        const i = A.indexOf('--' + ad);
        return i < 0 ? null : A.splice(i, 2)[1];
      },
      var_ = ad => A.includes('--' + ad) && A.splice(A.indexOf('--' + ad), 1).length > 0,
      video = var_('video'),
      oda = !var_('odasiz'),
      anlar = al('an')?.split(',').map(Number) ?? null,
      yakin = al('yakin'),
      boy = al('boy');
    if (!A.length || A.some(x => x.startsWith('--')))
      throw new Error(
        'Kullanım: node 3-denetim/bak.mjs <film klasörü> [plan ...] [--video] [--an 1.2,1.5] [--yakin ada] [--odasiz] [--boy 480]',
      );
    if (anlar?.some(t => !Number.isFinite(t))) throw new Error('--an sayı ister: --an 1.2,1.5');
    let kesildi = false;
    process.on('SIGINT', () => {
      kesildi = true;
    });
    const r = await bak({
      iptal: () => kesildi,
      klasor: path.resolve(A[0]),
      planlar: A.slice(1),
      video,
      anlar,
      yakin,
      oda,
      boy: boy ? Number(boy) : null,
    });
    console.log(
      `önizleme: ${r.kare} kare, ${r.sn.toFixed(1)} sn, ekran kartı yok -> ${r.dosyalar.length > 3 ? `${r.dosyalar.length} sayfa` : r.dosyalar.join(' ')}\n  ${r.klasor}`,
    );
  } catch (e) {
    console.error('HATA:', e.message);
    process.exitCode = 1;
  }
}
