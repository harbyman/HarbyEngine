// sahne.js: oda, ışık, eşya (4. aşama okur, tarayıcıda çalışır).  Hareket yok: oyuncu, kamera ve adlı değerler kayıttan gelir.
//   Odayı atölye kurar (ortak/oda/atolye.js): ölçüler metre, y yukarı.  Gölge alan her malzeme K.M ya da K.std'den çıkmalı.
import * as THREE from 'three';
import { makeKit, setLight, SETU } from '/motor/ortak/oda/atolye.js';

export const KAMERA = { yakin: 0.05, uzak: 40 };
export const GORUNUS = {
  zemin: 0x0a0808,      // odanın dışında kalan boşluk
  golge: { boy: 3072, yaricap: 1.3, pay: -0.0006, normalPay: 0.012 },
  karartma: { dar: 0.12, genis: 0.55, oyuncu: 0.62, oda: 1.0 },
  yerGolgesi: 0.8,
  renk: { isilti: 0.45, esik: [1.5, 1.2], doygun: 1.05, karsit: 0.08, kenar: [0.30, 0.50, 0.95, 1.0], gren: 0.016 },
};
const LAMBA = [0.56, 1.50, -1.15], SICAK = [1.0, 0.62, 0.30];

// ışık tarifi.  yon: ışığın geldiği taraf   ana: gölge atan   on: yüze yumuşak dolgu   kenar: arkadan iki çizgi ışık   lambalar: oyuncunun gördüğü beş küçük ışık [yer, renk, güç, erim]
const R = (yon, renk, guc) => ({ yon, renk, guc });
const ISIK = {
  ana: R([-0.62, 0.55, 0.62], 0xffe4c4, 0.84), on: R([0.35, 0.15, 1], 0xffe6d4, 0.16), gokyer: { gok: 0xc6d0e6, yer: 0xa07a62, guc: 0.46 }, tenDolgu: [0.40, 0.33, 0.31], golgePay: 0.07, golgeEk: [0.035, 0.025, 0.050],
  kenar: [R([0.85, 0.42, -0.50], 0xffb070, 0.95), R([-0.8, 0.45, -0.55], 0x9fc0ff, 0.60)], kenarUs: 2.3, pozlama: 1.08,
  lambalar: [[LAMBA, SICAK, 0.16, 3.0], [[-1.6, 1.4, 0.8], [0.62, 0.76, 1.0], 0.10, 3.4], ...Array.from({ length: 3 }, () => [[0, -99, 0], [0, 0, 0], 0, 1])],
};

function odaKur(K) {
  const g = new THREE.Group(), { M, bx, cyl, plane, std } = K, duvar = std({ color: 0x9c6b58, roughness: 0.92, normalMap: M.plasterW.normalMap, normalScale: K.v2(0.25) }, 0.4, 1.3), krem = std({ color: 0xe0d2bc, roughness: 0.7 }, 0.5), hali = std({ color: 0xcbb99c, roughness: 0.98, normalMap: K.nrep(K.N.weave, 4), normalScale: K.v2(0.6) }, 0.3, 0.5);
  bx(6, 0.10, 6, M.oak, 0, -0.05, 0, g, false, 0); bx(6, 3.4, 0.10, duvar, 0, 1.7, -1.80, g, false, 0); bx(0.10, 3.4, 6, duvar, -2.55, 1.7, 0, g, false, 0); bx(0.10, 3.4, 6, duvar, 2.55, 1.7, 0, g, false, 0);
  bx(5, 0.12, 0.025, krem, 0, 0.06, -1.737, g, true); cyl(0.95, 0.95, 0.012, hali, 0, -0.002, -0.05, g, 64);                                                             // süpürgelik, halı
  const [x, y, z] = LAMBA; cyl(0.13, 0.14, 0.02, M.brass, x, 0.01, z, g, 40, true); cyl(0.011, 0.011, 1.40, M.brass, x, 0.71, z, g, 16, true);                                // ayaklı lamba
  const abajur = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.19, 0.25, 40, 1, true), std({ color: 0xe8d2b0, roughness: 0.8, emissive: 0xff9a48, emissiveIntensity: 1.5, side: THREE.DoubleSide }, 0.3)); abajur.position.set(x, y, z); g.add(abajur);
  return K.bake(g);      // aynı malzemeli parçalar tek parça olur
}

// Çizim sayfasının beklediği her şey.  duran: hiç kıpırdamayan gruplar   oynayan: her an yeri değişebilen eşya   sabit: kamera dönüşünün ölçüldüğü iki nokta
//   oyuncular: { ada: { ek } } yalnız malzeme ayarı isteyen oyuncu için; kimin hangi modelle oynadığı kayıttan gelir
export async function sahneKur({ renderer, ao }) {
  const K = await makeKit({ renderer, AOU: ao, malzeme: ['oak', 'plasterW', 'brass'], pencere: false }), oda = odaKur(K), grup = new THREE.Group(); grup.add(oda);
  SETU.uAmbK.value = 0.75; setLight(0, { pos: LAMBA, col: SICAK, i: 0.55, range: 4 }); setLight(1, { pos: [-1.6, 1.6, 1.4], col: [0.62, 0.76, 1.0], i: 0.18, range: 4 });
  SETU.uLShK.value = 0;      // lambanın kendi gölgesi yok
  return {
    grup, duran: [oda], oynayan: [], sabit: [[-1.5, 1.6, -1.7], [1.5, 1.2, -1.7]],
    parlama: () => ({ renk: [1, 1, 1], pay: 0 }),
    plan: ad => ({ yon: ISIK.ana.yon, golge: { c: [0, 0.85, 0], r: 1.15 }, perde: 0.5 }),      // golge: gölgenin kapladığı küre, herkesi içine alsın (iki kişide r 1,5)   perde: karenin ne kadarında açık
    async hazirla() {},
    an: () => ISIK,      // an({ ad, t, ft, K, kamera }): eşyayı yerine koyar, ışığı verir;  K.deger('vurus')
  };
}
