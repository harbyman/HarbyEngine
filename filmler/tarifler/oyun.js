// oyun.js: hazır hareketler.  Her tarif kendi başına durur: kopyala, filmine yapıştır, sayılarını değiştir.
//   node motor.mjs bak tarifler otur        bir tarifi görmek için adını yaz
//   Alanların açıklaması: 1-oyun/cekirdek/nota.js'in başı.   Uzaklıklar b ile çarpılır (karakterin yüzü 1,42 m yükseklikteyken 1): başka boyda karakter de oynar.
import { lerp, sm } from '../../1-oyun/cekirdek/hareket.js';
import { nota, durus, standing, standFoot, foot, hang, hold, around } from '../../1-oyun/cekirdek/nota.js';
import { yuruyus } from '../../1-oyun/cekirdek/yuruyus.js';
import { konustur } from '../../1-oyun/cekirdek/soz.js';
import { kameraSuz } from '../../1-oyun/cekirdek/kamerasuz.js';
import { elde } from '../../ortak/esya.js';
import { SATIRLAR } from './satirlar.js';
import { TABURE, SEHPA } from './olculer.js';

export const OYUNCU = { ada: { model: 'ORNEK' }, can: { model: 'ORNEK2' } };

const olcek = g => g.yuzBoyu / 1.42;
const YUZ = {      // Fcl_BRW kaş, Fcl_EYE göz, Fcl_MTH ağız; 0-1.   Yalnız ağzı değil kaşı ve gözü de yaz: yüz ancak öyle okunur
  sakin:    { Fcl_BRW_Fun: 0.15, Fcl_EYE_Close: 0.08, Fcl_MTH_Small: 0.15 },
  sicak:    { Fcl_BRW_Joy: 0.35, Fcl_EYE_Joy: 0.30, Fcl_EYE_Fun: 0.25, Fcl_MTH_Fun: 0.80 },
  hatirla:  { Fcl_BRW_Surprised: 0.70, Fcl_EYE_Surprised: 0.50, Fcl_MTH_Small: 0.55 },
  kararli:  { Fcl_BRW_Angry: 0.30, Fcl_EYE_Fun: 0.10, Fcl_MTH_Close: 0.30 },
  keyif:    { Fcl_BRW_Joy: 0.50, Fcl_EYE_Close: 0.85, Fcl_MTH_Fun: 0.60 },
  yandi:    { Fcl_BRW_Sorrow: 0.80, Fcl_EYE_Surprised: 0.55, Fcl_MTH_O: 0.30, Fcl_MTH_Down: 0.35 },
  supheli:  { Fcl_BRW_Angry: 0.35, Fcl_EYE_Close: 0.28, Fcl_MTH_Small: 0.35, Fcl_MTH_Down: 0.25 },
  masum:    { Fcl_BRW_Surprised: 0.45, Fcl_EYE_Surprised: 0.30, Fcl_MTH_Small: 0.40 },
  suclu:    { Fcl_BRW_Sorrow: 0.55, Fcl_EYE_Surprised: 0.20, Fcl_MTH_Fun: 0.45, Fcl_MTH_Small: 0.40 },
  pes:      { Fcl_BRW_Sorrow: 0.15, Fcl_EYE_Close: 0.45, Fcl_MTH_Down: 0.45 },
  korku:    { Fcl_BRW_Surprised: 0.90, Fcl_BRW_Sorrow: 0.30, Fcl_EYE_Surprised: 0.90, Fcl_MTH_O: 0.45 },
  rahat:    { Fcl_BRW_Sorrow: 0.30, Fcl_BRW_Joy: 0.20, Fcl_EYE_Close: 0.25, Fcl_MTH_Fun: 0.65 },
  sir:      { Fcl_BRW_Joy: 0.30, Fcl_EYE_Fun: 0.45, Fcl_MTH_Fun: 0.45 },
};
const salla = (t0, b) => c => { const t = c.t - t0, guc = sm(t / 0.2) * (1 - 0.6 * sm((t - 0.6) / 0.4)), w = Math.sin(2 * Math.PI * 2.3 * t) * guc; return c.C([(0.205 + 0.050 * w) * b, 0.075 * b, 0.255 * b], [0.10 + 0.42 * w, 1, 0.12], [0, -0.10, 1], { lag: 0.25, pole: [0.75, -1, -0.15] }); };      // el sallama; t0: elin yerine vardığı an
const GOGUS = c => c.C([0.060, -0.150, 0.150], [-0.70, 0.70, 0.10], [-0.10, -0.10, -1], { a: 'palm', pole: [0.85, -1, -0.10] });      // el göğsün üstünde

// GEL.  Kadraja yürüyerek girer, dururken kamerayı fark eder, el sallar.
//   Değiştir: nereden (yer), nereye (yuru'nun ikinci alanı), ne zaman (yuru'nun ilk alanı: -0,7 = kesmeden önce yola çıkmış olur)
const gel = g => {
  const b = olcek(g), adim = 0.56 * g.ayakta / 0.90, Y = yuruyus({ yer: [-1.55 * b, -0.75 * b], don: 1.1 }).yuru(-0.7, [0, 0], { don: 0, adim, tempo: 0.46 }), DUR = Y.bitti;      // DUR: son ayağın bastığı an; sonraki her şey ona bağlı
  return nota({ yuru: Y,
    eyes: [[-1, 'onu'], [DUR - 0.42, 'cam', 0.06]], aim: [[-1, 'onu'], [DUR - 0.34, 'cam', 0.38]],      // göz önce, baş 0,08 sn sonra
    hands: { left: Y.kol, right: [...Y.kol, { t: DUR + 0.12, d: 0.46, s: 'open', e: 'over', arc: [0.05, 0, 0.10], at: salla(DUR + 0.52, b) }, { t: DUR + 1.50, d: 0.55, s: 'soft', at: hang }] },      // ...Y.kol: yürürken salınan kol, jest onun üstüne gelir
    nod: [[-1, 0.04], [DUR - 0.30, -0.04, 0.25], [DUR + 0.62, 0.09, 0.18], [DUR + 0.95, 0, 0.35]], tilt: [[-1, 0], [DUR + 0.10, 0.10, 0.45], [DUR + 1.40, -0.02, 0.5]],
    mood: [[-1, 'sakin'], [DUR - 0.30, 'masum', 0.12], [DUR + 0.12, 'sicak', 0.30]], blinks: [-0.4, DUR - 0.44, DUR + 1.30], breaths: [[DUR + 0.05, 0.25, 0.8, 1.0]],
  }, Y.durus(), YUZ);
};

// OTUR.  Taburede oturuyor, aklına bir şey geliyor, kalkıp kapıya dönüyor.
//   stand: 0 oturuyor, 1 ayakta.  Kalkarken önce gövde öne eğilir, sonra kalça yükselir; ayaklar yerinden oynamaz.   Değiştir: AKIL (hatırladığı an), KALK (kalçanın kalktığı an)
const OTURAN = g => durus({ stand: 0, stool: TABURE.yer, yer: [TABURE.yer[0], TABURE.yer[1] + 0.27 * g.ayakta], kalca: TABURE.ust + 0.095, lean: 0.06, pelvis: [-0.04, 0, 0] });
const otur = g => {
  const AKIL = 0.70, KALK = 1.70, AYAK = TABURE.yer[1] + 0.27 * g.ayakta, dizde = c => c.K(0.66, 0.050, 0.35, { lag: 0.1 });      // K: uyluğun üstü, 0 kalça, 1 diz
  return nota({
    points: { yer: [0.35, 0.10, 1.10], bos: [0.9, g.yuzBoyu * 1.05, 1.6], kapi: [2.2, g.yuzBoyu * 0.98, 0.7] },
    eyes: [[-1, 'yer'], [AKIL, 'bos', 0.06], [KALK + 0.42, 'kapi', 0.07]], aim: [[-1, 'yer'], [AKIL + 0.07, 'bos', 0.30], [KALK + 0.48, 'kapi', 0.38]],
    body: {
      stand: [[-1, 0], [KALK, 1, 0.55]], hipsY: [[-1, TABURE.ust + 0.095], [KALK, g.ayakta, 0.58]], yaw: [[-1, 0.10], [AKIL + 0.15, 0.04, 0.4], [KALK + 0.62, 0.95, 0.55]], twist: [[-1, 0], [KALK + 0.52, 0.18, 0.4], [KALK + 1.1, 0, 0.4]],
      lean: [[-1, 0.20], [AKIL + 0.05, 0.02, 0.22], [KALK - 0.36, 0.50, 0.34], [KALK + 0.12, 0.02, 0.50], [KALK + 0.95, 0.09, 0.35]], pelvis: [[-1, [-0.06, 0, 0]], [KALK - 0.36, [0.22, 0, 0], 0.34], [KALK + 0.12, [0.02, 0, 0], 0.50]], shrug: [[-1, 0.04], [AKIL, 0.16, 0.12], [AKIL + 0.5, 0.02, 0.4]],
    },
    nod: [[-1, 0.16], [AKIL + 0.04, -0.08, 0.18], [KALK - 0.36, -0.20, 0.3], [KALK + 0.25, 0, 0.4]], tilt: [[-1, 0.06], [AKIL + 0.1, 0, 0.3]],
    feet: { left: [foot(-1, 0, { x: 0.095, z: AYAK, yaw: 0.14 }), foot(KALK + 0.66, 0.26, { x: 0.13, z: AYAK - 0.03, yaw: 1.00 }, { h: 0.030 })], right: [foot(-1, 0, { x: -0.095, z: AYAK, yaw: -0.14 }), foot(KALK + 0.90, 0.32, { x: 0.06, z: AYAK + 0.16, yaw: 0.86 }, { h: 0.045 })] },
    hands: { left: [{ t: -1, s: 'soft', at: dizde }, { t: KALK + 0.06, d: 0.55, s: 'soft', at: hang }], right: [{ t: -1, s: 'soft', at: dizde }, { t: KALK + 0.03, d: 0.58, s: 'soft', at: hang }] },
    mood: [[-1, 'sakin'], [AKIL + 0.02, 'hatirla', 0.10], [KALK - 0.30, 'kararli', 0.30]], blinks: [-0.3, AKIL - 0.05, AKIL + 0.62, KALK + 0.45],
  }, OTURAN(g), YUZ);
};

// BARDAK.  Bardak göğsünde; kaldırır, içer, yanar.  Bardağı elin içinde tutan: esya (aşağıda, planlar'da) ve sahne.js'teki esyaKoy.
//   Değiştir: IC (ağzına vardığı an), ASAGI (çektiği an), sonraki yüz ('yandi' yerine 'keyif' yazıp eli sil: beğendi)
const IC = 1.15, ASAGI = 1.85;
const bardak = g => {
  const b = olcek(g), tut = hold([0.075 * b, -0.150 * b, 0.250 * b], [0, 1, 0], undefined, { lag: 0.15 }), AGIZ = 0.012;      // AGIZ: ağzın, baş kemiğine göre yüksekliği (m); bardak burna ya da çeneye geliyorsa bunu değiştir
  const agizda = c => { const [f, n] = around(c.sg, [0, 0.90, -0.43], [-0.80, 0.05, 0.35]); return c.H([0.006, AGIZ - 0.012, 0.150], f, n, { a: 'grip', lag: 0, pole: [0.85, -0.65, 0] }); };
  return nota({
    points: { bardak: ({ tips }) => (tips ? tips.rightgrip.toArray() : [0, 0.9 * b, 0.4 * b]) },      // tips: ellerin o anki yeri; gözü ona bakar
    eyes: [[-1, 'bardak'], [ASAGI + 0.05, 'cam', 0.06]], aim: [[-1, 'bardak'], [IC - 0.35, 'face', 0.35], [ASAGI + 0.12, 'cam', 0.35]],
    body: {
      hipX: [[-1, -0.022 * b], [ASAGI, 0.018 * b, 0.4]], lean: [[-1, 0.03], [IC - 0.45, -0.03, 0.45], [ASAGI - 0.10, 0.10, 0.16], [ASAGI + 0.35, 0.03, 0.45]], twist: [[-1, 0.05], [ASAGI, -0.06, 0.3]], tilt: [[-1, 0.02], [ASAGI + 0.05, -0.03, 0.35]],
      shrug: [[-1, 0], [IC - 0.4, 0.12, 0.4], [ASAGI - 0.08, 0.30, 0.12], [ASAGI + 0.5, 0.06, 0.5]], hipsY: [[-1, g.ayakta - 0.004], [ASAGI - 0.08, g.ayakta - 0.022, 0.12], [ASAGI + 0.25, g.ayakta - 0.003, 0.35]],
    },
    nod: [[-1, 0.12], [IC - 0.40, -0.10, 0.40], [ASAGI - 0.08, 0.14, 0.12], [ASAGI + 0.30, 0, 0.35]], tilt: [[-1, 0.03], [ASAGI + 0.25, -0.08, 0.4]],
    feet: standing([0, 0], 0, 0.085 * b, 0.16),
    hands: {
      right: [{ t: -1, s: 'cup', at: tut }, { t: IC - 0.62, d: 0.60, e: 'mj', s: 'cup', at: agizda }, { t: ASAGI, d: 0.36, s: 'cup', at: hold([0.110 * b, -0.150 * b, 0.270 * b], [0, 1, 0], undefined, { lag: 0.15 }) }],
      left: [{ t: -1, s: 'relaxed', at: hang }, { t: ASAGI + 0.04, d: 0.28, s: 'open', at: c => { const w = Math.sin(2 * Math.PI * 4.2 * (c.t - ASAGI)); return c.H([0.105 + 0.012 * w, -0.030, 0.185 + 0.018 * w], [-0.62 + 0.10 * w, 0.75, 0.10], [-0.25 + 0.30 * w, 0, -1], { a: 'palm', pole: [0.8, -0.8, 0] }); } }, { t: ASAGI + 1.12, d: 0.50, s: 'soft', at: hang }],      // ağzını yelpazeler
    },
    mood: [[-1, 'sakin'], [IC - 0.30, 'keyif', 0.30], [ASAGI - 0.10, 'yandi', 0.07], [ASAGI + 1.10, 'suclu', 0.4]], blinks: [-0.4, ASAGI + 0.25, ASAGI + 1.0], breaths: [[ASAGI + 0.25, 0.18, 0.7, 1.2]],
  }, durus({ yer: [0, 0], don: 0 }), YUZ);
};

// İKİ.  Biri sorar, öbürü bilmezden gelir, soran kameraya döner.  Dinleyen de oynar: gözü kaçar, omzu kalkar.
//   Sahne hilesi: tam birbirlerinin yüzüne bakarlarsa ikisi de kameraya yan döner ve yüzleri okunmaz.  Yüzün 35 cm önündeki bir noktaya baktır (canYuz, adaYuz): seyirci farkı görmez, yüzler açılır.
//   Tam gözüne baksın istersen nokta yerine oyuncunun adını yaz ('ada'); o oyuncu OYUNCU'da daha önce yazılmış olmalı.
const ARA = 0.31, ON = 0.35, DONUK = 0.48;      // aralarındaki uzaklığın yarısı; birbirlerine ne kadar dönük durdukları (0 ikisi de kameraya, 1,57 burun buruna)      ON: bakılan nokta yüzün ne kadar önünde
const soran = (g, h) => { const b = olcek(g), x = -ARA * b; return nota({
  points: { canYuz: [ARA * olcek(h), h.yuzBoyu, ON] },
  eyes: [[-1, 'canYuz'], [3.05, 'cam', 0.08]], aim: [[-1, 'canYuz'], [3.14, 'cam', 0.45]],
  body: { hipX: [[-1, 0.020 * b], [2.7, -0.015 * b, 0.6]], lean: [[-1, 0.03], [0.30, 0.13, 0.35], [2.75, 0.0, 0.5]], twist: [[-1, 0.05], [0.35, 0.14, 0.35], [3.15, -0.12, 0.45]], tilt: [[-1, 0], [0.35, 0.04, 0.4], [3.2, -0.03, 0.4]], shrug: [[-1, 0], [2.85, 0.14, 0.3], [3.35, 0, 0.45]] },
  nod: [[-1, 0], [0.45, 0.10, 0.18], [0.85, -0.03, 0.3], [2.6, 0.04, 0.4], [3.5, 0.10, 0.5]], tilt: [[-1, 0], [0.4, -0.10, 0.35], [3.2, 0.06, 0.4]],
  feet: standing([x, 0], DONUK, 0.085 * b, 0.16),
  hands: { left: [{ t: -1, s: 'soft', at: hang }], right: [{ t: -1, s: 'soft', at: hang }, { t: 0.25, d: 0.40, s: 'open', arc: [0.03, 0, 0.05], at: c => c.C([0.120 * b, -0.190 * b, 0.330 * b], [0.10, 0.30, 0.95], [-0.45, 0.88, -0.10], { lag: 0.2, pole: [0.7, -1, -0.4] }) }, { t: 2.45, d: 0.55, s: 'soft', at: hang }] },
  mood: [[-1, 'supheli'], [2.75, 'pes', 0.35]], blinks: [-0.3, 1.5, 3.02], breaths: [[2.6, 0.35, 0.9, 1.4]],
}, durus({ yer: [x, 0], don: DONUK }), YUZ); };
const dinleyen = (g, h) => { const b = olcek(g), x = ARA * b; return nota({
  points: { adaYuz: [-ARA * olcek(h), lerp(h.yuzBoyu, g.yuzBoyu, 0.55), ON], kacis: [1.6, 1.75, 2.2] },
  eyes: [[-1, 'adaYuz'], [1.30, 'kacis', 0.06], [1.92, 'adaYuz', 0.07], [3.42, 'cam', 0.07]], aim: [[-1, 'adaYuz'], [1.40, 'kacis', 0.35], [1.97, 'adaYuz', 0.32]], gozKati: 1.6,
  body: { hipX: [[-1, -0.020 * b], [1.35, 0.022 * b, 0.6]], lean: [[-1, 0.01], [0.60, -0.05, 0.3], [2.1, 0.02, 0.4]], twist: [[-1, -0.04], [1.4, 0.06, 0.45], [2.05, -0.06, 0.4]], shrug: [[-1, 0], [2.00, 0.55, 0.18], [2.55, 0.05, 0.4]] },
  nod: [[-1, -0.04], [1.35, -0.08, 0.35], [2.0, -0.04, 0.25]], tilt: [[-1, 0], [2.0, 0.12, 0.28], [2.8, 0.04, 0.4]],
  feet: standing([x, 0], -DONUK, 0.085 * b, 0.16),
  hands: Object.fromEntries([['left', 0], ['right', 0.04]].map(([yan, ek]) => [yan, [{ t: -1, s: 'soft', at: hang }, { t: 1.92 + ek, d: 0.26, s: 'open', at: c => c.C([0.260 * b, -0.300 * b, 0.200 * b], [0.75, 0.10, 0.65], [-0.10, 0.98, 0.15], { lag: 0.2, pole: [0.5, -1, -0.5] }) }, { t: 2.62 + ek, d: 0.50, s: 'soft', at: hang }]])),
  mood: [[-1, 'sakin'], [0.60, 'masum', 0.15], [3.28, 'suclu', 0.2]], blinks: [0.55, 1.34, 1.98, 3.26],
}, durus({ yer: [x, 0], don: -DONUK }), YUZ); };

// İRKİL.  Dalgın duruyor, yandan bir ses; önce beden sıçrar, sonra ne olduğunu anlar.  İrkilmede sıra tersine döner: gövde ve omuz gözden önce.
//   Değiştir: SES (duyduğu an), SESYERI (hangi taraftan)
const irkil = g => {
  const b = olcek(g), SES = 0.90, h = g.ayakta, YER = (x, z, y) => standFoot(x * b, z * b, 0, y, 0.095 * b, 0.17);
  return nota({
    points: { dalgin: [-0.7 * b, 0.95 * b, 1.5 * b], ses: [1.7 * b, 1.35 * b, 0.6 * b] },
    eyes: [[-1, 'dalgin'], [SES + 0.10, 'ses', 0.05], [SES + 1.25, 'cam', 0.07]], aim: [[-1, 'dalgin'], [SES + 0.08, 'ses', 0.17], [SES + 1.33, 'cam', 0.42]],
    body: {
      root: [[-1, [0, 0]], [SES + 0.03, [-0.11 * b, -0.05 * b], 0.20]], hipsY: [[-1, h - 0.006], [SES, h - 0.030, 0.07], [SES + 0.09, h + 0.004, 0.11], [SES + 0.24, h - 0.034, 0.12], [SES + 0.60, h - 0.004, 0.5]],
      lean: [[-1, 0.04], [SES, -0.13, 0.12], [SES + 0.55, 0.02, 0.5]], tilt: [[-1, 0.02], [SES + 0.02, 0.10, 0.14], [SES + 0.60, 0, 0.5]], twist: [[-1, -0.05], [SES + 0.02, 0.16, 0.16], [SES + 1.30, 0, 0.5]], shrug: [[-1, 0], [SES, 0.95, 0.09], [SES + 0.62, 0.15, 0.55], [SES + 1.40, 0, 0.5]], hipX: [[-1, 0.022 * b], [SES + 0.05, -0.030 * b, 0.2], [SES + 1.3, 0.010 * b, 0.6]],
    },
    nod: [[-1, 0.10], [SES, -0.06, 0.10], [SES + 0.9, 0.05, 0.4]], tilt: [[-1, -0.04], [SES + 0.7, 0.05, 0.4]],
    feet: { left: [foot(-1, 0, YER(0, 0, 1)), foot(SES + 0.12, 0.17, YER(-0.10, -0.05, 1), { h: 0.035 * b })], right: [foot(-1, 0, YER(0, 0, -1)), foot(SES + 0.02, 0.17, YER(-0.13, -0.06, -1), { h: 0.040 * b })] },
    hands: {
      left: [{ t: -1, s: 'soft', at: hang }, { t: SES + 0.02, d: 0.17, s: 'claw', at: c => c.C([0.170 * b, -0.130 * b, 0.240 * b], [-0.10, 0.90, 0.35], [-0.20, -0.20, 1], { lag: 0.1, pole: [0.8, -1, -0.2] }) }, { t: SES + 0.85, d: 0.55, s: 'soft', at: hang }],
      right: [{ t: -1, s: 'soft', at: hang }, { t: SES + 0.04, d: 0.20, s: 'open', at: GOGUS }, { t: SES + 1.75, d: 0.60, s: 'soft', at: hang }],
    },
    mood: [[-1, 'sakin'], [SES, 'korku', 0.05], [SES + 0.95, 'pes', 0.25], [SES + 1.35, 'rahat', 0.35]], blinks: [-0.3, SES + 0.72, SES + 1.22, SES + 2.0], breaths: [[SES - 0.02, 0.10, 0.5, 1.5], [SES + 0.85, 0.35, 0.9, 1.5]],
  }, durus({ yer: [0, 0], don: 0 }), YUZ);
};

// YAKLAŞ.  Sağına soluna bakar, kameraya eğilir, elini ağzına siper edip sır verir.  Değiştir: EGIL (eğildiği an); sözün anı satirlar.js'te
const yaklas = g => {
  const b = olcek(g), EGIL = 0.80, h = g.ayakta;
  return nota({
    points: { sol: [-1.6 * b, 1.35 * b, 0.9 * b], sag: [1.6 * b, 1.35 * b, 0.9 * b] },
    eyes: [[-1, 'sol'], [0.12, 'sag', 0.09], [EGIL - 0.04, 'cam', 0.07], [2.75, 'sol', 0.08], [3.10, 'cam', 0.07]], aim: [[-1, 'sol'], [0.18, 'sag', 0.34], [EGIL + 0.03, 'cam', 0.35]], gozKati: 1.5,
    body: {
      root: [[-1, [0, 0]], [EGIL, [0, 0.10 * b], 0.45]], lean: [[-1, 0.03], [EGIL - 0.16, -0.03, 0.16], [EGIL + 0.02, 0.40, 0.45], [3.05, 0.30, 0.4]], pelvis: [[-1, [0.02, 0, 0]], [EGIL, [0.16, 0, 0], 0.45]], hipsY: [[-1, h - 0.004], [EGIL, h - 0.030, 0.40]],
      hipX: [[-1, -0.020 * b], [EGIL, 0.018 * b, 0.45]], twist: [[-1, -0.10], [0.20, 0.10, 0.35], [EGIL, -0.05, 0.4]], shrug: [[-1, 0.05], [EGIL + 0.05, 0.28, 0.35]],
    },
    nod: [[-1, 0], [EGIL + 0.05, -0.18, 0.40], [2.35, -0.08, 0.18], [2.62, -0.18, 0.25]], tilt: [[-1, 0], [EGIL + 0.1, 0.09, 0.4]],
    feet: { left: [foot(-1, 0, standFoot(0, 0, 0, 1, 0.09 * b, 0.16))], right: [foot(-1, 0, standFoot(0, 0, 0, -1, 0.09 * b, 0.16)), foot(EGIL - 0.02, 0.32, standFoot(0, 0.17 * b, 0, -1, 0.09 * b, 0.16), { h: 0.035 * b })] },
    hands: {
      right: [{ t: -1, s: 'soft', at: hang }, { t: EGIL + 0.08, d: 0.42, s: 'whisper', arc: [0.05, 0, 0.04], at: c => c.H([0.090, -0.042, 0.152], [-0.22, 0.95, 0.10], [-0.85, 0, -0.52], { a: 'palm', pole: [0.9, -0.8, 0] }) }],
      left: [{ t: -1, s: 'soft', at: hang }, { t: EGIL + 0.02, d: 0.50, s: 'relaxed', at: c => c.K(0.55, 0.050, 0.35, { lag: 0.1 }) }],
    },
    mood: [[-1, 'supheli'], [EGIL, 'sir', 0.30], [2.75, 'supheli', 0.10], [3.10, 'sicak', 0.25]], blinks: [0.10, EGIL - 0.05, 2.30, 3.06],
  }, durus({ yer: [0, 0], don: 0 }), YUZ);
};

// KADRAJ.  uzak: kameranın uzaklığı (m x b)   pay: başın tepesi karenin üstünden ne kadar aşağıda (0,24: üst başlığın altında)   bas: en uzun oyuncunun başının tepesi (m)
//   boy planı uzak 4,2 fov 34      bel planı uzak 2,6 fov 32      yüz planı uzak 1,7 fov 30
const kare = (g, { uzak, fov, pay = 0.245, x = 0, hx = 0, y = 0.95, bas = g.olcu.boy, aciklik = 0.45, netlik = 0 }) => { const b = olcek(g), boy = 2 * uzak * b * Math.tan(fov * Math.PI / 360); return { yer: [x * b, y * g.yuzBoyu, uzak * b], hedef: [hx * b, bas - (0.5 - pay) * boy, 0], fov, netlik: [netlik * b, g.yuzBoyu, 0.06], aciklik }; };

const PLANLAR = {
  gel:    ({ ada }) => ({ ada: gel(ada), kamera: u => kare(ada, { uzak: lerp(4.2, 4.0, u), fov: 34, x: lerp(0.35, 0.20, u) }) }),
  otur:   ({ ada }) => ({ ada: otur(ada), kamera: u => kare(ada, { uzak: 3.5, fov: 34, x: lerp(1.95, 1.85, u), y: 0.90, hx: 0.06 }) }),
  bardak: ({ ada }) => ({ ada: bardak(ada), kamera: u => kare(ada, { uzak: lerp(2.7, 2.55, u), fov: 32, x: -0.25 }), esya: o => ({ bardak: elde(o.ada, { dik: t => 1 - 0.85 * sm((t - IC + 0.25) / 0.25) * (1 - sm((t - ASAGI) / 0.2)) }) }) }),
  iki:    ({ ada, can }) => ({ ada: soran(ada, can), can: dinleyen(can, ada), kamera: u => kare(can, { uzak: lerp(3.05, 2.9, u), fov: 33, x: 0, aciklik: 0.35 }) }),
  irkil:  ({ ada }) => ({ ada: irkil(ada), kamera: u => kare(ada, { uzak: 3.3, fov: 33, x: 0.15 }) }),
  yaklas: ({ ada }) => ({ ada: yaklas(ada), kamera: u => kare(ada, { uzak: lerp(2.5, 2.3, sm(u * 2)), fov: 32, pay: lerp(0.245, 0.30, sm(u * 3)), x: 0.06 }) }),
};

export function plan(ad, { sure, t0, oynatici, govde }) {
  if (!PLANLAR[ad]) throw new Error(`oyun.js'teki PLANLAR'da '${ad}' yok`); const P = PLANLAR[ad](govde);
  const kamera = kameraSuz(t => P.kamera(t / sure), { sure }), oynat = oynatici(kamera), oyuncu = {};
  Object.keys(OYUNCU).forEach((kim, i) => { if (P[kim]) oyuncu[kim] = { ...konustur(oynat(kim, P[kim], { sure, tohum: i + 1 }), SATIRLAR, { t0 }), gozYasi: () => 0.10 }; });
  return { kamera, oyuncu, esya: P.esya ? P.esya(oyuncu) : {}, engel: [{ tur: 'duzlem', nokta: [0, 0.004, 0], yon: [0, 1, 0] }] };
}
