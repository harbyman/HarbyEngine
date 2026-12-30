// pencere.js: pencereden güneş giren, yaşanmış bir oda.  Hava, tozlar, seken ışık ve aşınma burada bir arada.
//   Kullanmak:  bu dosyayı filminin klasörüne sahne.js adıyla kopyala.
//   Dört ayar birbirinden ayrı; istemediğini sil:   GORUNUS.hava + ışığın hava'sı (huzme, toz)      sekmeKur (yere düşen güneşin odaya geri verdiği ışık)      SETU.uAsin (aşınma, kir, toz: 0-1)      SETU.uIz (bardak izi)
import * as THREE from 'three';
import { makeKit, setLight, SETU } from '/motor/ortak/oda/atolye.js';
import { sekmeKur } from '/motor/ortak/oda/sekme.js';

const GUNES = [-0.80, 0.34, 0.24], GUN_RENGI = 0xffc890;                    // güneşin geldiği taraf, rengi
const PEN = { x: -1.70, y0: 0.80, y1: 2.30, z0: -0.65, z1: 0.85 };          // sol duvardaki pencere (m)
const MASA = { x: 0.78, y: 0.62, z: -0.62 };                                // üstünde iki bardak izi duran sehpa

export const KAMERA = { yakin: 0.05, uzak: 40 };
export const GORUNUS = {
  zemin: 0x0a0808,
  hava: { yogun: 0.07, yon: 0.40, uzak: 8, toz: { say: 700, az: [-1.6, 0.05, -1.5], cok: [1.6, 2.6, 1.6] } },      // yogun: havanın tozu; 0,05 temiz oda, 0,16 duman
  golge: { boy: 3072, yaricap: 1.3, pay: -0.0006, normalPay: 0.012 },
  karartma: { dar: 0.12, genis: 0.55, oyuncu: 0.62, oda: 1.0 },
  yerGolgesi: 0.8,
  renk: { isilti: 0.40, esik: [1.5, 1.2], doygun: 1.05, karsit: 0.08, kenar: [0.30, 0.50, 0.95, 1.0], gren: 0.016 },
};

const R = (yon, renk, guc) => ({ yon, renk, guc }), BOS = [[0, -99, 0], [0, 0, 0], 0, 1];
const ISIK = {
  ana: R(GUNES, GUN_RENGI, 0.95), on: R([0.35, 0.15, 1], 0xffe6d4, 0.20), gokyer: { gok: 0xa9b8dc, yer: 0xa86f50, guc: 0.46 }, tenDolgu: [0.40, 0.33, 0.31], golgePay: 0.07, golgeEk: [0.035, 0.025, 0.050],
  kenar: [R([-0.85, 0.42, -0.50], 0xffb070, 0.90), R([0.8, 0.45, -0.55], 0x9fc0ff, 0.45)], kenarUs: 2.3, pozlama: 1.22,
};

function odaKur(K) {
  const g = new THREE.Group(), { M, bx, std } = K, { x, y0, y1, z0, z1 } = PEN, kal = 0.16, dx = x - kal / 2;
  const duvar = std({ color: 0x9a8f7c, roughness: 0.92, normalMap: M.plasterW.normalMap, normalScale: K.v2(0.25) }, 0.4, 1.3), krem = std({ color: 0xe0d2bc, roughness: 0.7 }, 0.5);
  bx(6, 0.10, 6, M.oak, 0, -0.05, 0, g, true, 0); bx(6, 0.10, 6, krem, 0, 2.85, 0, g, true, 0); bx(6, 2.8, 0.10, duvar, 0, 1.4, -1.60, g, true, 0); bx(0.10, 2.8, 6, duvar, 2.10, 1.4, 0, g, false, 0);      // yer, tavan, arka ve sağ duvar
  // pencereli duvar dört parça: güneş yalnız aralarındaki boşluktan girer, hepsi gölge atar
  bx(kal, y0, 6, duvar, dx, y0 / 2, 0, g, true, 0); bx(kal, 2.8 - y1, 6, duvar, dx, (2.8 + y1) / 2, 0, g, true, 0);
  bx(kal, y1 - y0, 3 + z0, duvar, dx, (y0 + y1) / 2, (z0 - 3) / 2, g, true, 0); bx(kal, y1 - y0, 3 - z1, duvar, dx, (y0 + y1) / 2, (z1 + 3) / 2, g, true, 0);
  bx(0.05, y1 - y0, 0.05, krem, dx, (y0 + y1) / 2, (z0 + z1) / 2, g, true); bx(0.05, 0.05, z1 - z0, krem, dx, (y0 + y1) / 2, 0.10, g, true); bx(0.24, 0.04, z1 - z0 + 0.12, krem, x, y0, 0.10, g, true);      // çıtalar huzmeyi böler; denizlik
  bx(3.8, 0.12, 0.025, krem, 0.2, 0.06, -1.537, g, true);
  bx(0.56, 0.04, 0.42, M.walnut, MASA.x, MASA.y - 0.02, MASA.z, g, true); for (const a of [-1, 1]) for (const b of [-1, 1]) bx(0.045, MASA.y - 0.04, 0.045, M.walnut, MASA.x + a * 0.23, (MASA.y - 0.04) / 2, MASA.z + b * 0.16, g, true);
  bx(0.21, 0.035, 0.15, M.leather, MASA.x + 0.12, MASA.y + 0.0175, MASA.z - 0.06, g, true);
  return g;
}

export async function sahneKur({ renderer, ao }) {
  const K = await makeKit({ renderer, AOU: ao, malzeme: ['oak', 'walnut', 'plasterW', 'leather'], pencere: false }), ham = odaKur(K), { x, y0, y1, z0, z1 } = PEN, c = new THREE.Color(GUN_RENGI);
  const SEKME = sekmeKur({ oda: ham, yon: GUNES, pencere: [[x + 0.02, y0, z0], [0, y1 - y0, 0], [0, 0, z1 - z0]], renk: [c.r, c.g, c.b], say: 5 });      // bake'ten önce: ışın parçaların kendi rengini okur
  const oda = K.bake(ham), grup = new THREE.Group(); grup.add(oda);
  SETU.uAmbK.value = 0.85; SETU.uLShK.value = 0; SETU.uAsin.value = 0.5;
  SETU.uIz.value[0].set(MASA.x - 0.12, MASA.y, MASA.z + 0.08, 0.036); SETU.uIz.value[1].set(MASA.x - 0.055, MASA.y, MASA.z + 0.02, 0.036);
  SEKME.forEach((s, i) => setLight(i, { pos: s.yer, col: s.renk, i: 7 * s.pay, range: 4 })); setLight(6, { pos: [x + 0.25, (y0 + y1) / 2, 0.1], col: [1.0, 0.72, 0.48], i: 0.16, range: 3.2 });
  const lambalar = Array.from({ length: 5 }, (_, i) => (SEKME[i] ? [SEKME[i].yer, SEKME[i].renk, 6 * SEKME[i].pay, 4] : BOS));
  return {
    grup, duran: [oda], oynayan: [], sabit: [[-1.2, 1.6, -1.5], [1.4, 1.2, -1.5]],
    parlama: () => ({ renk: [1, 1, 1], pay: 0 }),
    plan: () => ({ yon: GUNES, golge: { c: [-0.4, 1.0, 0], r: 2.3 }, perde: 0.5 }),      // küre pencereyi de içine alır: huzme gölge haritasından çıkar
    async hazirla() {},
    an: ({ ft }) => ({ ...ISIK, lambalar, hava: { guc: 1, saat: ft, gun: 1.9, ortam: [0.030, 0.026, 0.030] } }),
  };
}
