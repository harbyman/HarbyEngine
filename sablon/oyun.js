// oyun.js: kim ne yapar, kamera nerede durur (1. aşama okur, Node'da çalışır).
//   Dünya: metre, y yukarı; oyuncu +z'ye bakar, kamera +z'dedir.   Planın saati kesmede 0'dır; oyun 1 sn önceden başlar, eksi zamanlara da anahtar yazılabilir.
//   Notadaki her alanın, yönlerin ve el şekillerinin açıklaması: 1-oyun/cekirdek/nota.js'in başı.   Ellerde x dışa, y yukarı, z öne; sol ve sağ aynı yazılır.
import { lerp, sm } from '../../1-oyun/cekirdek/hareket.js';
import { nota, durus, standing, hang } from '../../1-oyun/cekirdek/nota.js';
import { konustur } from '../../1-oyun/cekirdek/soz.js';
import { kameraSuz } from '../../1-oyun/cekirdek/kamerasuz.js';
import { SATIRLAR } from './satirlar.js';

export const OYUNCU = { ada: { model: 'ORNEK' } };      // oyuncunun filmdeki adı -> models/ORNEK.vrm.   Kendi karakterin: dosyasını models/'a koy, adını buraya yaz

const YER = [0, 0];
const YUZ = {      // yüzler: VRoid'in biçim adları (Fcl_*), 0-1
  dalgin: { Fcl_EYE_Close: 0.12, Fcl_BRW_Fun: 0.15, Fcl_MTH_Small: 0.15 },
  gordu:  { Fcl_BRW_Surprised: 0.45, Fcl_EYE_Surprised: 0.25, Fcl_MTH_Fun: 0.35 },
  sicak:  { Fcl_BRW_Joy: 0.35, Fcl_EYE_Joy: 0.35, Fcl_EYE_Fun: 0.20, Fcl_MTH_Fun: 0.75, Fcl_MTH_Joy: 0.15 },
};

// Oyunun iki anı (sn).  Tepkiyi öne ya da geriye almak için yalnız bunları değiştir: baş, beden, yüz ve el birlikte kayar
const GOR = 0.62;      // kamerayı gördüğü an
const EL = 0.95;       // elini kaldırmaya başladığı an

// el sallama: bilekten başlar, ön kol peşinden gelir; güçlü başlar, söner      t0: elin yerine vardığı an
const salla = t0 => c => { const t = c.t - t0, guc = sm(t / 0.2) * (1 - 0.55 * sm((t - 0.5) / 0.9)), w = Math.sin(2 * Math.PI * 2.3 * t) * guc; return c.C([0.205 + 0.050 * w, 0.075, 0.255], [0.10 + 0.42 * w, 1, 0.12], [0, -0.10, 1], { lag: 0.25, pole: [0.75, -1, -0.15] }); };

// g: oyuncunun ölçülmüş bedeni.  g.ayakta: dik dururken kalçasının yüksekliği, g.yuzBoyu: yüzünün yüksekliği; sayılar bunlara göre yazılırsa oyun başka boyda bir karaktere de oturur
const merhaba = g => nota({
  // gözler önce, baş sonra, beden en son
  eyes: [[-1, 'pencere'], [GOR, 'cam', 0.06]], aim: [[-1, 'pencere'], [GOR + 0.08, 'cam', 0.38]], points: { pencere: [-1.9, g.yuzBoyu - 0.18, 1.9] },
  body: {
    hipX: [[-1, 0.030], [GOR + 0.13, -0.022, 0.6], [GOR + 1.48, -0.014, 0.6]], yaw: [[-1, -0.30], [GOR + 0.18, -0.06, 0.55]], twist: [[-1, -0.10], [GOR + 0.16, 0.04, 0.45]], tilt: [[-1, 0.035], [GOR + 0.23, -0.035, 0.5]], pelvis: [[-1, [0.02, 0, -0.045]], [GOR + 0.18, [0.02, 0, 0.035], 0.55]],
    lean: [[-1, 0.03], [GOR + 0.04, -0.02, 0.18], [GOR + 0.43, 0.015, 0.5]], hipsY: [[-1, g.ayakta - 0.005], [GOR + 0.10, g.ayakta - 0.012, 0.16], [GOR + 0.33, g.ayakta + 0.001, 0.4]], shrug: [[-1, 0], [EL + 0.15, 0.16, 0.25], [EL + 0.95, 0.05, 0.5]],
  },
  nod: [[-1, 0.05], [GOR + 0.04, -0.05, 0.16], [GOR + 0.38, 0.0, 0.35], [EL + 0.67, 0.055, 0.18], [EL + 0.97, 0, 0.35]], tilt: [[-1, -0.05], [GOR + 0.38, 0.10, 0.5]], breaths: [[GOR - 0.02, 0.22, 0.7, 1.3]],
  feet: standing(YER, -0.12, 0.085, 0.16),
  hands: { left: [{ t: -1, s: 'soft', at: hang }], right: [{ t: -1, s: 'soft', at: hang }, { t: EL, d: 0.52, s: 'open', e: 'over', arc: [0.05, 0, 0.10], at: salla(EL + 0.50) }] },
  mood: [[-1, 'dalgin'], [GOR + 0.04, 'gordu', 0.12], [GOR + 0.48, 'sicak', 0.35]], blinks: [-0.4, GOR - 0.04, GOR + 1.73],
}, durus({ yer: YER, don: 0 }), YUZ);

// planlar: film.js'teki ad -> kimler oynar (OYUNCU'daki adla), kamera nerede.  Yeni plan ya da oyuncu yalnız buraya, OYUNCU'ya ve film.js'e yazılır
//   kamera(u): u planın başından sonuna 0-1      netlik: net duran nokta      aciklik: 0 her yer net, 0,5 arka plan yumuşak
const PLANLAR = {
  merhaba: ({ ada }) => ({ ada: merhaba(ada), kamera: u => ({ yer: [lerp(0.16, 0.10, u), ada.yuzBoyu * 0.88, lerp(4.02, 3.88, u)], hedef: [0, ada.yuzBoyu * lerp(0.765, 0.78, u), 0], fov: 34, netlik: [0, ada.yuzBoyu, 0.06], aciklik: 0.45 }) }),
};

export function plan(ad, { sure, t0, oynatici, govde }) {
  if (!PLANLAR[ad]) throw new Error(`oyun.js'teki PLANLAR'da '${ad}' yok`); const P = PLANLAR[ad](govde);
  const kamera = kameraSuz(t => P.kamera(sm(t / sure)), { sure }), oynat = oynatici(kamera), oyuncu = {};
  Object.keys(OYUNCU).forEach((kim, i) => { if (P[kim]) oyuncu[kim] = { ...konustur(oynat(kim, P[kim], { sure, tohum: i + 1 }), SATIRLAR, { t0 }), gozYasi: () => 0.10 }; });      // gozYasi: gözün ıslak parlaması 0-1
  return {
    kamera, oyuncu,
    esya: {},      // { bardak: t => ({ yer: [x, y, z], don: [x, y, z, w] }) }       elde tutulan eşya: oyuncu.ada.bilgi(t).uc.rightgrip
    deger: {},     // { vurus: t => 0-1 }  sahne.js'in okuyacağı adlı sayılar
    kesme: [],     // planın içindeki kesmeler (sn)
    engel: [{ tur: 'duzlem', nokta: [0, 0.004, 0], yon: [0, 1, 0] }],      // saç ve eteğin giremeyeceği yüzeyler
    // ruzgar: t => [x, y, z]
  };
}
