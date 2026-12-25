// oyun.js: örnek filmin oyunu.  Alanların açıklaması: 1-oyun/cekirdek/nota.js'in başı; sade bir başlangıç: sablon/oyun.js
//   Bütün uzaklıklar b ile çarpılır (oyuncunun yüzü 1,42 m yükseklikteyken 1): başka boyda bir karakter koyunca adımlar, kadraj ve bakışlar ona oturur.
import { lerp, sm } from '../../1-oyun/cekirdek/hareket.js';
import { nota, durus, standFoot, foot, hang } from '../../1-oyun/cekirdek/nota.js';
import { konustur } from '../../1-oyun/cekirdek/soz.js';
import { kameraSuz } from '../../1-oyun/cekirdek/kamerasuz.js';
import { SATIRLAR } from './satirlar.js';

export const OYUNCU = { ada: { model: 'ORNEK' } };

const YAN = 0.50;      // yerini göstermek için çekildiği uzaklık (b ile çarpılır); +x: oyuncunun solu, karenin sağı
const olcek = g => g.yuzBoyu / 1.42;
const YUZ = {
  merak:  { Fcl_BRW_Joy: 0.35, Fcl_EYE_Surprised: 0.10, Fcl_MTH_Small: 0.20 },
  gordu:  { Fcl_BRW_Surprised: 0.55, Fcl_EYE_Surprised: 0.35, Fcl_MTH_Fun: 0.35 },
  sicak:  { Fcl_BRW_Joy: 0.35, Fcl_EYE_Joy: 0.25, Fcl_EYE_Fun: 0.25, Fcl_MTH_Fun: 0.80, Fcl_MTH_Joy: 0.10 },
  gurur:  { Fcl_BRW_Joy: 0.45, Fcl_EYE_Fun: 0.45, Fcl_MTH_Fun: 0.90 },
  dusun:  { Fcl_BRW_Sorrow: 0.45, Fcl_BRW_Surprised: 0.15, Fcl_MTH_Down: 0.30, Fcl_MTH_Small: 0.45 },
  yakalandi: { Fcl_BRW_Surprised: 0.75, Fcl_EYE_Surprised: 0.65, Fcl_MTH_Small: 0.60 },
  mahcup: { Fcl_BRW_Sorrow: 0.40, Fcl_BRW_Joy: 0.25, Fcl_EYE_Fun: 0.20, Fcl_MTH_Fun: 1.0 },
  tatli:  { Fcl_BRW_Sorrow: 0.25, Fcl_BRW_Joy: 0.45, Fcl_EYE_Joy: 0.85, Fcl_MTH_Fun: 1.0 },
};
// adım: [ayak kalkar, süre, bedenin yeni yeri] -> iki ayağın izi
const EN = 0.085, DISA = 0.17;
const bas = (b, x, y, ek = 0) => standFoot(x * b, 0, 0, y, EN * b, DISA + ek);
const ayaklar = (b, x0, sol, sag) => ({ left: [foot(0, 0, bas(b, x0, 1)), ...sol.map(([t, d, x]) => foot(t, d, bas(b, x, 1), { h: 0.040 * b }))], right: [foot(0, 0, bas(b, x0, -1)), ...sag.map(([t, d, x]) => foot(t, d, bas(b, x, -1), { h: 0.036 * b }))] });
const GOGUS = c => c.C([0.050, -0.120, 0.120], [-0.62, 0.78, 0.12], [-0.12, -0.10, -1], { a: 'palm', pole: [0.85, -1, -0.10] });
const salla = (t0, son) => c => { const t = c.t - t0, guc = sm(t / 0.2) * (1 - 0.6 * sm((t - son) / 0.7)), w = Math.sin(2 * Math.PI * 2.3 * t) * guc; return c.C([0.205 + 0.050 * w, 0.075, 0.255], [0.10 + 0.42 * w, 1, 0.12], [0, -0.10, 1], { lag: 0.25, pole: [0.75, -1, -0.15] }); };

// 1. plan: ampullere bakıyor, kamerayı görüyor, el sallıyor
const selam = g => { const b = olcek(g), h = g.ayakta; return nota({
  points: { ampul: [-1.05 * b, 2.05 * b, 1.25 * b] },
  eyes: [[-1, 'ampul'], [0.52, 'cam', 0.06]], aim: [[-1, 'ampul'], [0.60, 'cam', 0.36]],
  body: {
    hipX: [[-1, 0.030 * b], [0.66, -0.022 * b, 0.6], [2.35, 0.012 * b, 0.7]], yaw: [[-1, -0.24], [0.70, -0.05, 0.55]], twist: [[-1, -0.12], [0.66, 0.05, 0.45]], tilt: [[-1, 0.030], [0.75, -0.035, 0.5], [2.35, 0.02, 0.6]], pelvis: [[-1, [0.02, 0, -0.045]], [0.70, [0.02, 0, 0.035], 0.55], [2.35, [0.02, 0, -0.015], 0.7]],
    lean: [[-1, -0.05], [0.55, -0.075, 0.16], [0.90, 0.02, 0.45]], hipsY: [[-1, h - 0.004], [0.58, h - 0.014, 0.16], [0.80, h + 0.001, 0.4]], shrug: [[-1, 0], [0.95, 0.16, 0.25], [1.8, 0.04, 0.5]],
  },
  nod: [[-1, -0.10], [0.52, -0.06, 0.2], [0.90, 0.0, 0.35], [1.42, 0.06, 0.16], [1.70, 0, 0.35], [2.55, 0.07, 0.18], [2.85, 0.0, 0.4]], tilt: [[-1, 0.08], [0.95, 0.10, 0.5], [2.4, -0.06, 0.6]], breaths: [[0.50, 0.22, 0.7, 1.3]],
  feet: ayaklar(b, 0, [], []),
  hands: { left: [{ t: -1, s: 'soft', at: hang }], right: [{ t: -1, s: 'soft', at: hang }, { t: 0.85, d: 0.50, s: 'open', e: 'over', arc: [0.05, 0, 0.10], at: salla(1.30, 0.7) }, { t: 2.42, d: 0.55, s: 'relaxed', arc: [0.02, 0, 0.05], at: GOGUS }] },
  mood: [[-1, 'merak'], [0.52, 'gordu', 0.12], [0.95, 'sicak', 0.35]], blinks: [-0.5, 0.48, 2.22, 3.3],
}, durus({ yer: [0, 0], don: 0 }), YUZ); };

// 2. plan: iki küçük adımla yana çekilir, eliyle boşalan yeri gösterir
const yer = g => { const b = olcek(g), h = g.ayakta, x = YAN * b; return nota({
  points: { isaret: [-0.05 * b, 0.60 * b, 0.05 * b], oraya: [-0.30 * b, 0.98 * b, 1.10 * b], adim: [0.75 * b, 0.25 * b, 0.9 * b] },
  eyes: [[-1, 'cam'], [0.10, 'adim', 0.07], [0.98, 'isaret', 0.08], [2.12, 'cam', 0.07]], aim: [[-1, 'cam'], [0.16, 'adim', 0.30], [1.06, 'oraya', 0.38], [2.18, 'cam', 0.40]],
  body: {
    root: [[-1, [0, 0]], [0.14, [0.55 * x, 0], 0.46], [0.66, [x, 0], 0.50]], hipX: [[-1, -0.020 * b], [0.02, -0.040 * b, 0.20], [0.30, 0.030 * b, 0.25], [0.62, -0.012 * b, 0.22], [0.92, 0.034 * b, 0.30], [2.7, 0.010 * b, 0.6]],
    yaw: [[-1, 0], [0.12, 0.10, 0.4], [1.00, -0.22, 0.45], [2.22, -0.12, 0.5]], twist: [[-1, 0], [0.10, 0.06, 0.3], [1.02, -0.14, 0.42], [2.26, -0.05, 0.5]],
    tilt: [[-1, 0.02], [0.08, -0.07, 0.25], [0.62, -0.02, 0.3], [1.05, 0.055, 0.45], [2.3, 0.02, 0.5]], pelvis: [[-1, [0.02, 0, 0]], [0.30, [0.02, 0, 0.04], 0.3], [1.0, [0.03, 0, -0.045], 0.45]],
    lean: [[-1, 0.02], [0.10, 0.05, 0.25], [1.05, 0.08, 0.45], [2.18, -0.01, 0.40]], hipsY: [[-1, h - 0.004], [0.04, h - 0.026, 0.18], [0.48, h - 0.010, 0.2], [0.72, h - 0.022, 0.16], [1.15, h - 0.006, 0.4]], shrug: [[-1, 0.02], [1.2, 0.10, 0.3], [2.0, 0.03, 0.5]],
  },
  nod: [[-1, 0], [0.12, 0.10, 0.25], [1.06, 0.06, 0.35], [1.50, 0.13, 0.16], [1.78, 0.05, 0.3], [2.18, 0.0, 0.35], [2.72, 0.10, 0.18], [3.02, 0.0, 0.4]], tilt: [[-1, 0], [1.1, 0.08, 0.4], [2.3, -0.09, 0.45]], breaths: [[0.95, 0.24, 0.8, 1.1]],
  feet: ayaklar(b, 0, [[0.12, 0.34, YAN * 0.55], [0.70, 0.30, YAN]], [[0.44, 0.30, YAN * 0.45], [0.98, 0.30, YAN]]),
  hands: {
    left: [{ t: -1, s: 'soft', at: hang }, { t: 1.15, d: 0.55, s: 'relaxed', arc: [0.05, 0, 0.03], at: c => c.C([0.115, -0.375, 0.070], [-0.60, -0.55, 0.50], [-0.70, 0.20, -0.60], { a: 'palm', pole: [1, -0.35, -0.55] }) }],
    right: [{ t: -1, s: 'relaxed', at: GOGUS }, { t: 0.92, d: 0.52, s: 'open', e: 'over', arc: [0.02, 0.05, 0.10], at: c => c.C([0.320, -0.330 - 0.012 * Math.sin(5.5 * (c.t - 1.4)) * sm((c.t - 1.4) / 0.2) * (1 - sm((c.t - 2.2) / 0.5)), 0.270], [0.90, -0.32, 0.40], [0.16, 0.92, 0.36], { lag: 0.20, pole: [0.55, -1, -0.45] }) }, { t: 3.15, d: 0.60, s: 'soft', at: c => c.C([0.265, -0.400, 0.120], [0.42, -0.86, 0.30], [-0.55, 0.05, 0.80], { pole: [0.6, -0.4, -0.8] }) }],
  },
  mood: [[-1, 'sicak'], [0.98, 'gurur', 0.3]], blinks: [0.12, 1.02, 2.14, 3.5],
}, durus({ yer: [0, 0], don: 0 }), YUZ); };

// 3. plan: kare boş (oyuncu dışarı yaslı başlar).  Yandan başını uzatır, boş yere bakar, yakalanır, iki parmak ucu adımıyla geri döner
const acele = g => { const b = olcek(g), h = g.ayakta, x = YAN * b; return nota({
  points: { bos: [-0.12 * b, 1.05 * b, 0.45 * b], kacis: [0.9 * b, 1.55 * b, 1.2 * b] },
  eyes: [[-1, 'bos'], [1.46, 'cam', 0.05], [3.92, 'kacis', 0.07], [4.32, 'cam', 0.07]], aim: [[-1, 'bos'], [1.52, 'cam', 0.24]],
  body: {
    root: [[-1, [x, 0]], [1.98, [0.48 * x, 0], 0.28], [2.30, [0, 0], 0.32]], hipX: [[-1, 0.180 * b], [0.55, -0.062 * b, 0.46], [1.96, -0.034 * b, 0.14], [2.22, 0.026 * b, 0.16], [2.44, -0.020 * b, 0.16], [2.70, 0.006 * b, 0.25], [3.3, -0.014 * b, 0.6]],
    yaw: [[-1, -0.10], [0.50, -0.20, 0.45], [2.10, 0, 0.4]], twist: [[-1, 0], [0.55, -0.06, 0.4], [2.1, 0, 0.4]], tilt: [[-1, 0.04], [0.50, 0.40, 0.54], [1.44, 0.35, 0.12], [1.92, 0.10, 0.24], [2.20, -0.055, 0.18], [2.42, 0.045, 0.18], [2.66, -0.02, 0.25], [3.3, 0.03, 0.5]], pelvis: [[-1, [0.02, 0, -0.04]], [0.50, [0.02, 0, 0.13], 0.45], [1.98, [0.02, 0, 0], 0.4]],
    lean: [[-1, 0.02], [0.55, 0.07, 0.4], [1.44, 0.0, 0.12], [2.0, 0.04, 0.3], [2.75, -0.01, 0.4]], hipsY: [[-1, h - 0.004], [0.50, h - 0.018, 0.4], [1.90, h - 0.034, 0.14], [2.08, h - 0.004, 0.12], [2.24, h - 0.030, 0.11], [2.42, h - 0.004, 0.12], [2.60, h - 0.022, 0.11], [2.80, h + 0.002, 0.22]], shrug: [[-1, 0], [1.46, 0.22, 0.12], [2.05, 0.10, 0.3], [2.72, 0.24, 0.25], [3.6, 0.10, 0.5]],
  },
  nod: [[-1, 0.06], [0.60, 0.08, 0.4], [1.44, -0.05, 0.12], [2.0, 0.02, 0.3], [2.86, 0.07, 0.2], [3.2, 0.0, 0.4]], tilt: [[-1, 0], [0.55, 0.06, 0.4], [1.98, 0, 0.3], [2.8, 0.13, 0.4], [3.95, 0.05, 0.5]], breaths: [[1.42, 0.14, 0.5, 1.2], [2.58, 0.2, 0.8, 0.8]],
  feet: ayaklar(b, YAN, [[2.24, 0.24, YAN * 0.45], [2.62, 0.22, 0]], [[1.98, 0.24, YAN * 0.42], [2.42, 0.24, 0]]),
  hands: Object.fromEntries(['left', 'right'].map((y, i) => [y, [{ t: -1, s: 'soft', at: hang }, { t: 2.42 + 0.03 * i, d: 0.42, s: 'relaxed', arc: [0.04, 0.02, 0.06], at: c => c.C([0.012 - 0.030 * i, -0.300 - 0.022 * i, 0.185 + 0.018 * i], [-0.80, -0.30, 0.42], [-0.25, 0.10, -0.95], { a: 'palm', pole: [0.9, -0.6, -0.4] }) }]])),
  mood: [[-1, 'dusun'], [1.44, 'yakalandi', 0.07], [1.98, 'mahcup', 0.25], [4.02, 'tatli', 0.22]], blinks: [0.36, 1.39, 2.12, 2.24, 3.35],
}, durus({ yer: [x, 0], don: 0 }), YUZ); };

// kadraj: başın tepesi karenin üstünden 'pay' kadar aşağıda (0-1) dursun; üst başlık bütün film orada.  uzak: metre x b      g.olcu.boy: başın tepesi
const kare = (g, { uzak, x, y, hx, fov, pay, netlik, aciklik }) => { const b = olcek(g), boy = 2 * uzak * b * Math.tan(fov * Math.PI / 360); return { yer: [x * b, y * g.yuzBoyu, uzak * b], hedef: [hx * b, g.olcu.boy - (0.5 - pay) * boy, 0], fov, netlik: [netlik * b, g.yuzBoyu, 0.06], aciklik }; };
const PLANLAR = {
  selam: ({ ada: g }) => ({ ada: selam(g), kamera: u => kare(g, { uzak: lerp(4.15, 3.92, u), x: lerp(0.20, 0.12, u), y: 0.80, hx: 0, fov: 34, pay: lerp(0.275, 0.265, u), netlik: 0, aciklik: 0.45 }) }),
  yer: ({ ada: g }) => ({ ada: yer(g), kamera: u => { const k = sm(u * 3.2); return kare(g, { uzak: lerp(3.92, 3.80, k), x: lerp(0.12, 0.18, k), y: 0.82, hx: YAN * 0.50 * k, fov: 34, pay: lerp(0.265, 0.250, k), netlik: YAN * k, aciklik: 0.45 }); } }),
  acele: ({ ada: g }) => ({ ada: acele(g), kamera: u => kare(g, { uzak: lerp(2.06, 1.94, sm((u - 0.55) / 0.45)), x: 0.045, y: 0.985, hx: 0.040, fov: 30, pay: 0.270, netlik: 0, aciklik: 0.70 }) }),
};

export function plan(ad, { sure, t0, oynatici, govde }) {
  if (!PLANLAR[ad]) throw new Error(`oyun.js'teki PLANLAR'da '${ad}' yok`); const P = PLANLAR[ad](govde);
  const kamera = kameraSuz(t => P.kamera(t / sure), { sure }), oynat = oynatici(kamera);
  return { kamera, oyuncu: { ada: { ...konustur(oynat('ada', P.ada, { sure, tohum: 1 }), SATIRLAR, { t0 }), gozYasi: () => 0.12 } }, engel: [{ tur: 'duzlem', nokta: [0, 0.004, 0], yon: [0, 1, 0] }] };
}
