// sahne.js: tariflerin odası.  Şablonun odası, bir tabure, bir sehpa, bir bardak.  Alanların açıklaması: sablon/sahne.js
import * as THREE from 'three';
import { makeKit, setLight, SETU } from '/motor/ortak/oda/atolye.js';
import { esyaKoy } from '/motor/ortak/esya.js';
import { TABURE, SEHPA } from './olculer.js';

export const KAMERA = { yakin: 0.05, uzak: 40 };
export const GORUNUS = {
  zemin: 0x0a0808, golge: { boy: 3072, yaricap: 1.3, pay: -0.0006, normalPay: 0.012 }, karartma: { dar: 0.12, genis: 0.55, oyuncu: 0.62, oda: 1.0 }, yerGolgesi: 0.8,
  renk: { isilti: 0.45, esik: [1.5, 1.2], doygun: 1.05, karsit: 0.08, kenar: [0.30, 0.50, 0.95, 1.0], gren: 0.016 },
};
const LAMBA = [-0.92, 1.38, -1.05], SICAK = [1.0, 0.62, 0.30], R = (yon, renk, guc) => ({ yon, renk, guc });
const ISIK = {
  ana: R([0.62, 0.55, 0.62], 0xffe4c4, 0.84), on: R([-0.35, 0.15, 1], 0xffe6d4, 0.16), gokyer: { gok: 0xc6d0e6, yer: 0xa07a62, guc: 0.46 }, tenDolgu: [0.40, 0.33, 0.31], golgePay: 0.07, golgeEk: [0.035, 0.025, 0.050],
  kenar: [R([-0.85, 0.42, -0.50], 0xffb070, 0.95), R([0.8, 0.45, -0.55], 0x9fc0ff, 0.60)], kenarUs: 2.3, pozlama: 1.08,
  lambalar: [[LAMBA, SICAK, 0.16, 3.0], [[1.6, 1.4, 0.8], [0.62, 0.76, 1.0], 0.10, 3.4], ...Array.from({ length: 3 }, () => [[0, -99, 0], [0, 0, 0], 0, 1])],
};

export async function sahneKur({ renderer, ao }) {
  const K = await makeKit({ renderer, AOU: ao, malzeme: ['oak', 'walnut', 'plasterW', 'brass', 'ceramicT'], pencere: false }), { M, bx, cyl, lathe, std } = K;
  const oda = new THREE.Group(), duvar = std({ color: 0x6f7f74, roughness: 0.92, normalMap: M.plasterW.normalMap, normalScale: K.v2(0.25) }, 0.4, 1.3), krem = std({ color: 0xe0d2bc, roughness: 0.7 }, 0.5), hali = std({ color: 0xc9a27c, roughness: 0.98, normalMap: K.nrep(K.N.weave, 4), normalScale: K.v2(0.6) }, 0.3, 0.5);
  // duvarlar, yer, süpürgelik, halı.  bx(en, boy, derinlik, malzeme, x, y, z, grup, gölge atar): yer parçanın ortasıdır
  bx(6, 0.10, 6, M.oak, 0, -0.05, 0, oda, false, 0); bx(6, 3.2, 0.10, duvar, 0, 1.6, -1.80, oda, false, 0); bx(0.10, 3.2, 6, duvar, -2.45, 1.6, 0, oda, false, 0); bx(0.10, 3.2, 6, duvar, 2.45, 1.6, 0, oda, false, 0); bx(4.8, 0.12, 0.025, krem, 0, 0.06, -1.737, oda, true); cyl(1.0, 1.0, 0.012, hali, 0, -0.002, -0.05, oda, 64);
  // ayaklı lamba.  Gölge atmaz: gölge yalnız plan()'daki kürenin (golge) içinde hesaplanır, kenarında duran ince direğin gölgesi duvarda yarım kalırdı
  const [x, y, z] = LAMBA; cyl(0.13, 0.14, 0.02, M.brass, x, 0.01, z, oda, 40, false); cyl(0.011, 0.011, y - 0.1, M.brass, x, y / 2 - 0.05, z, oda, 16, false); const abajur = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.19, 0.25, 40, 1, true), std({ color: 0xe8d2b0, roughness: 0.8, emissive: 0xff9a48, emissiveIntensity: 1.5, side: THREE.DoubleSide }, 0.3)); abajur.position.set(x, y, z); oda.add(abajur);
  // tabure ve sehpa: yalnız kullanıldıkları planda görünür, o yüzden ayrı gruplar
  const ayakli = ({ ust, r }, kalin) => { const g = new THREE.Group(); cyl(r, r * 0.97, kalin, M.walnut, 0, ust - kalin / 2, 0, g, 48, true); for (let i = 0; i < 3; i++) { const a = i / 3 * 2 * Math.PI + 0.5, bacak = cyl(0.014, 0.011, ust - kalin, M.walnut, Math.cos(a) * r * 0.72, (ust - kalin) / 2, Math.sin(a) * r * 0.72, g, 12, true); bacak.rotation.set(Math.sin(a) * -0.10, 0, Math.cos(a) * 0.10); } return g; };
  const tabure = ayakli(TABURE, 0.045), sehpa = ayakli(SEHPA, 0.028); tabure.position.set(TABURE.yer[0], 0, TABURE.yer[1]); sehpa.position.set(SEHPA.yer[0], 0, SEHPA.yer[1]);
  // bardak: torna.  Sıfır noktası elin tuttuğu yer, yani ortası; duvarın kalınlığı olsun diye çizgi içeri döner
  const bardak = new THREE.Group(); lathe([[0, -0.045], [0.030, -0.045], [0.034, -0.040], [0.036, 0.045], [0.033, 0.045], [0.031, -0.036], [0, -0.036]], M.ceramicT, 0, 0, 0, bardak, 40, true); cyl(0.0315, 0.0315, 0.002, std({ color: 0x7a3512, roughness: 0.12 }, 1.0), 0, 0.030, 0, bardak, 32);

  const grup = new THREE.Group(), duran = K.bake(oda); grup.add(duran, tabure, sehpa, bardak);
  SETU.uAmbK.value = 0.75; SETU.uLShK.value = 0; setLight(0, { pos: LAMBA, col: SICAK, i: 0.55, range: 4 }); setLight(1, { pos: [1.6, 1.6, 1.4], col: [0.62, 0.76, 1.0], i: 0.18, range: 4 });
  return {
    grup, duran: [duran], oynayan: [tabure, sehpa, bardak], sabit: [[-1.5, 1.6, -1.7], [1.5, 1.2, -1.7]],
    parlama: () => ({ renk: [1, 1, 1], pay: 0 }), plan: () => ({ yon: ISIK.ana.yon, golge: { c: [0, 0.80, 0], r: 1.35 }, perde: 0.5 }),
    async hazirla() {},
    an({ ad, K: kayit }) { tabure.visible = ad === 'otur'; sehpa.visible = ad === 'bardak'; esyaKoy(bardak, kayit, 'bardak'); return ISIK; },
  };
}
