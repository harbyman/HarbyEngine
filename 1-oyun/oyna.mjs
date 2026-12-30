// oyna.mjs: 1. ve 2. aşama.   node 1-oyun/oyna.mjs <film klasörü> [plan ...]
//   Her plan için: oyunu kur -> bedeni 60 Hz'de koy (kesmeden 1 sn önce başlayarak) -> saçı ve eteği baştan sona koş -> filmler/<film>/kayit/<plan>.json + .bin
//   Oyun oyun.js'ten gelir (README.md): OYUNCU, plan(ad, M) -> { oyuncu: { kim: { poz, bak, yuz, agiz, kirp, ... } }, kamera, esya, deger, kesme, engel, ruzgar }
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';
import * as THREE from 'three';
import { govdeYukle, MODELLER } from './govde.mjs';
import { oynatici, HAREKET, ON_OYUN, HZ } from './oynat.mjs';
import { KayitYazici } from './kayit.mjs';
import { yuzAni, kirpma } from './cekirdek/yuz.js';
import { fizikKur } from '../2-fizik/fizik.mjs';
import { kumasKur } from '../2-fizik/kumas.mjs';
import { pacaKur } from '../2-fizik/paca.mjs';

const BURASI = path.dirname(fileURLToPath(import.meta.url)),
  SABIT = 1e-12,
  SABIT_YER = 1e-7;
export const DEGERLER = ['gorunur', 'opak', 'gozYasi', 'islak'];

export function filmYolu(ad) {
  const y = fs.existsSync(path.join(ad, 'film.js')) ? ad : path.join(BURASI, '../filmler', ad);
  if (!fs.existsSync(path.join(y, 'film.js'))) throw new Error('film klasörü yok: ' + ad);
  return path.resolve(y);
}
export async function filmYukle(klasor) {
  const { FILM } = await import(pathToFileURL(path.join(klasor, 'film.js')));
  let t = 0;
  for (const p of FILM.planlar) {
    p.t0 ??= t;
    if (!(p.sure > 0)) throw new Error(`${p.ad}: süresi yok`);
    if (Math.abs(p.sure * FILM.fps - Math.round(p.sure * FILM.fps)) > 1e-6)
      throw new Error(`${p.ad}: ${p.sure} sn tam kareye denk gelmiyor`);
    t = p.t0 + p.sure;
  }
  return FILM;
}
// <film> [plan ...] [--kayit <klasör>]   kayıt başka yere yazılsın / başka yerden okunsun (kıyas için)
export function komut(argv, ad) {
  const L = [...argv],
    i = L.indexOf('--kayit'),
    kayit = i < 0 ? null : path.resolve(L.splice(i, 2)[1] || '');
  if (!L.length || L.some(a => a.startsWith('-'))) throw new Error(`kullanım: ${ad} <film> [plan ...] [--kayit <klasör>]`);
  return { film: L[0], adlar: L.slice(1), kayit };
}
export const secilenPlanlar = (FILM, adlar) => {
  for (const a of adlar) if (!FILM.planlar.some(p => p.ad === a)) throw new Error('böyle bir plan yok: ' + a);
  return FILM.planlar.filter(p => !adlar.length || adlar.includes(p.ad));
};

// kaydın parmak izi: filmin oyunu, 1. ve 2. aşamanın kaynağı, modeller
function parmakIzi(klasor, modeller) {
  const h = crypto.createHash('sha1'),
    kat = (y, sec) => {
      for (const f of fs.readdirSync(y).sort()) {
        const d = path.join(y, f);
        if (fs.statSync(d).isFile() && sec.test(f)) h.update(f).update(fs.readFileSync(d));
      }
    };
  kat(klasor, /^(?!sahne|ses).*\.m?js$/);
  kat(BURASI, /\.mjs$/);
  kat(path.join(BURASI, 'cekirdek'), /\.js$/);
  kat(path.join(BURASI, '../2-fizik'), /\.mjs$/);
  for (const m of modeller) {
    const s = fs.statSync(path.join(MODELLER, m + '.vrm'));
    h.update(`${m}:${s.size}:${Math.trunc(s.mtimeMs)}`);
    const a = path.join(MODELLER, m + '.json');
    if (fs.existsSync(a)) h.update(fs.readFileSync(a));
  }
  return h.digest('hex');
}

const kam = new THREE.PerspectiveCamera(),
  _n = new THREE.Vector3(),
  _on = new THREE.Vector3();
export function kameraSayilari(c) {
  kam.position.set(...c.yer);
  kam.up.set(...(c.yukari || [0, 1, 0]));
  if (c.don) kam.quaternion.set(...c.don);
  else kam.lookAt(...c.hedef);
  kam.updateMatrixWorld(true);
  const odak = c.netlik
    ? _n
        .set(...c.netlik)
        .sub(kam.position)
        .dot(_on.set(0, 0, -1).applyQuaternion(kam.quaternion))
    : c.odak || 0;
  return [...kam.position.toArray(), ...kam.quaternion.toArray(), c.fov, odak, c.aciklik || 0];
}

export async function planOyna(FILM, p, { OYUN, govde, ozet, kayit }) {
  const saat = performance.now(),
    hareket = FILM.hareket || 'yeni',
    adim = Math.round(p.sure * HZ) + 1,
    once = ON_OYUN * HZ,
    an = k => Math.min(k / HZ, p.sure);
  if (!HAREKET[hareket]) throw new Error('bilinmeyen hareket: ' + hareket);
  for (const g of Object.values(govde)) g.sk.diz = HAREKET[hareket].diz;
  const O = OYUN.plan(p.ad, { sure: p.sure, t0: p.t0, hareket, govde, oynatici: kamera => oynatici({ govde, kamera, hareket }) });
  const K = new KayitYazici(adim),
    H = {
      film: FILM.ad,
      plan: p.ad,
      t0: p.t0,
      sure: p.sure,
      hareket,
      ozet,
      kesme: (O.kesme || []).filter(t => t > 0 && t < p.sure),
      oyuncu: {},
    },
    kusur = [];

  for (const [kim, o] of Object.entries(O.oyuncu)) {
    const g = govde[kim],
      f = fizikKur(g, { yay: OYUN.OYUNCU[kim].yay, engel: O.engel || [] }),
      kumas = kumasKur(g, { engel: O.engel || [] }) ?? pacaKur(g, { engel: O.engel || [] }), // kumaş ağı olmayan modelde null
      nd = g.dugumler.length,
      q = new Float64Array(adim * nd * 4),
      y = new Float64Array(adim * nd * 3),
      yer = [],
      yuz = [],
      S = o.nota,
      taban = [],
      donuk = [];
    for (let k = -once; k < adim; k++) {
      const t = an(k);
      g.poz(o.poz(t));
      f.topla();
      kumas?.topla();
      if (k < 0) continue;
      const yz = o.yuz ? o.yuz(t) : S ? yuzAni(S, t) : {};
      yuz.push(
        g.yuzKoy({
          yuz: yz,
          agiz: o.agiz?.(t),
          kirp: o.kirp ? o.kirp(t, yz) : S ? kirpma(S, t) * (1 - 0.9 * Math.min(1, (yz.Fcl_EYE_Close || 0) + (yz.Fcl_EYE_Joy || 0))) : 0,
        }),
      );
      const B = o.bilgi?.(t);
      taban.push(B?.taban || [0, 0]);
      if (B && B.can < 1e-3) {
        const s = donuk.at(-1);
        if (s && s[1] === k - 1) s[1] = k;
        else donuk.push([k, k]);
      }
      const bak = o.bak ? o.bak(t) : o.bilgi?.(t).bak;
      if (bak) g.bak(bak, S?.gozKati);
      yer.push([g.yer.position.x, g.yer.position.y, g.yer.position.z, g.yer.rotation.y]);
      g.dugumler.forEach((d, i) => {
        d.o.quaternion.toArray(q, (k * nd + i) * 4);
        d.o.position.toArray(y, (k * nd + i) * 3);
      });
    }
    const soft = o.etek || (S ? S.skirtSoft : () => 0),
      R = f.kos({ yumusak: i => soft(an(i - once)), ruzgar: i => (O.ruzgar ? O.ruzgar(an(i - once), kim) : [0, 0, 0]) });
    {
      const sira = new Map(g.dugumler.map((d, i) => [d.o, i])),
        nk = R.kemik.length;
      R.kemik.forEach((b, j) => {
        const i = sira.get(b);
        for (let k = 0; k < adim; k++) for (let r = 0; r < 4; r++) q[(k * nd + i) * 4 + r] = R.don[((k + once) * nk + j) * 4 + r];
      });
    }
    if (kumas) {
      const { dugum, adim: X } = kumas.kos({ ruzgar: i => (O.ruzgar ? O.ruzgar(an(i - once), kim).map(x => x * 0.35) : [0, 0, 0]) }),
        sira = new Map(g.dugumler.map((d, i) => [d.o, i])),
        nk = dugum.length;
      dugum.forEach((o, j) => {
        const i = sira.get(o);
        for (let k = 0; k < adim; k++) {
          const z = ((k + once) * nk + j) * 7;
          for (let r = 0; r < 3; r++) y[(k * nd + i) * 3 + r] = X[z + r];
          for (let r = 0; r < 4; r++) q[(k * nd + i) * 4 + r] = X[z + 3 + r];
        }
      });
    }
    const kararsiz = R.ayrilik
      .map((L, j) => {
        let m = 0,
          an_ = 0;
        for (let k = once; k < L.length; k++)
          if (L[k] > m) {
            m = L[k];
            an_ = (k - once) / HZ;
          }
        return { dugum: R.kemik[j].name, mm: +(m * 1000).toFixed(1), an: +an_.toFixed(2) };
      })
      .filter(x => x.mm > 5);
    // yalnız durağan hâlinden ayrılan düğüm yazılır
    const don = [],
      konum = [];
    g.dugumler.forEach((d, i) => {
      let a = 0,
        b = 0;
      for (let k = 0; k < adim; k++) {
        const z = (k * nd + i) * 4,
          w = (k * nd + i) * 3;
        a = Math.max(a, 1 - Math.abs(q[z] * d.don0[0] + q[z + 1] * d.don0[1] + q[z + 2] * d.don0[2] + q[z + 3] * d.don0[3]));
        for (let r = 0; r < 3; r++) b = Math.max(b, Math.abs(y[w + r] - d.yer0[r]));
      }
      if (a > SABIT) don.push(i);
      if (b > SABIT_YER) konum.push(i);
    });
    const adlar = [...new Set(yuz.flatMap(Object.keys))],
      al = (A, L, r) => k => {
        const c = [];
        for (const i of L) for (let j = 0; j < r; j++) c.push(A[(k * nd + i) * r + j]);
        return c;
      },
      ad = i => g.dugumler[i].ad;
    H.oyuncu[kim] = {
      model: g.model,
      beden: g.kim,
      ...(g.ayar.malzeme && { malzeme: g.ayar.malzeme }),
      ...(g.ayar.boyali && { boyali: g.ayar.boyali }),
      yer: { ofset: K.ekle(4, k => yer[k]) },
      don: { ofset: K.ekle(don.length * 4, al(q, don, 4)), dugum: don.map(ad) },
      konum: { ofset: K.ekle(konum.length * 3, al(y, konum, 3)), dugum: konum.map(ad) },
      yuz: { ofset: K.ekle(adlar.length, k => adlar.map(n => yuz[k][n] || 0)), ad: adlar },
      deger: {
        ofset: K.ekle(4, k => [o.gorunur?.(an(k)) ?? 1, o.opak?.(an(k)) ?? 1, o.gozYasi?.(an(k)) ?? 0, o.islak?.(an(k)) ?? 0]),
        ad: DEGERLER,
      },
    };
    if (taban.some(x => x[0] || x[1])) H.oyuncu[kim].taban = { ofset: K.ekle(2, k => taban[k]), ad: ['sol', 'sag'] };
    if (donuk.length) H.oyuncu[kim].donuk = donuk.map(d => d.map(k => +(k / HZ).toFixed(4)));
    if (kararsiz.length) H.oyuncu[kim].kararsiz = kararsiz;
    if (o.suzgec) {
      const s = o.suzgec.kusurlu;
      if (s.L + s.R) kusur.push(`${kim}: süzgeç ${s.L + s.R} kol-karesi düzeltti`);
    }
  }
  H.kamera = {
    ofset: K.ekle(10, k => kameraSayilari(O.kamera(an(k)))),
    ad: ['px', 'py', 'pz', 'qx', 'qy', 'qz', 'qw', 'fov', 'odak', 'aciklik'],
  };
  H.esya = Object.entries(O.esya || {}).map(([ad, f]) => ({
    ad,
    ofset: K.ekle(7, k => {
      const e = f(an(k));
      return [...e.yer, ...(e.don || [0, 0, 0, 1])];
    }),
  }));
  const dA = Object.keys(O.deger || {});
  H.deger = { ofset: K.ekle(dA.length, k => dA.map(a => O.deger[a](an(k)))), ad: dA };
  const B = K.yaz(kayit, H);
  return { ad: p.ad, adim, kanal: B.kanal, sn: (performance.now() - saat) / 1000, kusur };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const { film, adlar, kayit: kY } = komut(process.argv.slice(2), 'node 1-oyun/oyna.mjs');
    const T = performance.now(),
      klasor = filmYolu(film),
      FILM = await filmYukle(klasor),
      OYUN = await import(pathToFileURL(path.join(klasor, 'oyun.js'))),
      sec = secilenPlanlar(FILM, adlar),
      govde = {},
      kayit = kY || path.join(klasor, 'kayit');
    for (const [kim, o] of Object.entries(OYUN.OYUNCU)) govde[kim] = await govdeYukle({ model: o.model, kim: o.beden });
    const ozet = parmakIzi(
      klasor,
      Object.values(OYUN.OYUNCU).map(o => o.model),
    );
    const tekBasina = !process.env.MOTOR_ALT;
    if (tekBasina && !kY) for (const p of sec) fs.rmSync(path.join(kayit, p.ad + '.ozet.json'), { force: true }); // motor, kendi yazmadığı kaydı güncel sanmasın
    if (tekBasina)
      console.log(
        `${FILM.ad}: ${sec.length} plan, hareket '${FILM.hareket || 'yeni'}', modeller ${((performance.now() - T) / 1000).toFixed(1)} sn`,
      );
    let kaldi = 0; // motor.mjs başlattıysa özeti o yazar
    const bellek = e => {
      if (/allocat|out of memory/i.test(e?.message || '')) process.exitCode = 134;
    }; // 134: bellek yetmedi, motor yer açılınca yeniden dener
    for (const p of sec) {
      try {
        const r = await planOyna(FILM, p, { OYUN, govde, ozet, kayit });
        console.log(
          `  ${r.ad.padEnd(10)} ${String(r.adim).padStart(4)} adım  ${r.kanal} kanal  ${r.sn.toFixed(2)} sn  ${r.kusur.join('; ')}`,
        );
      } catch (e) {
        kaldi++;
        bellek(e);
        console.error(`  ${p.ad}: HATA: ${e.stack}`);
      }
    }
    if (tekBasina) console.log(`bitti: ${((performance.now() - T) / 1000).toFixed(1)} sn${kaldi ? `, ${kaldi} plan KALDI` : ''}`);
    if (kaldi) process.exitCode ||= 1;
  } catch (e) {
    console.error('HATA:', e.message);
    process.exitCode = /allocat|out of memory/i.test(e.message) ? 134 : 1;
  }
}
