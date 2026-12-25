// sahne.js: küçük bir çekim stüdyosu.  Fon kâğıdı, ampul dizisi, yumuşak ışık kutusu, adı henüz yazılmamış bir yönetmen sandalyesi ve yerde oyuncunun bant işareti.
//   Odayı atölye kurar (ortak/oda/atolye.js); hazır model yok, her parça aşağıda.  Alanların açıklaması: sablon/sahne.js
import * as THREE from 'three';
import { makeKit, setLight, SETU } from '/motor/ortak/oda/atolye.js';

export const KAMERA = { yakin: 0.05, uzak: 40 };
export const GORUNUS = {
  zemin: 0x07090a, golge: { boy: 3072, yaricap: 1.4, pay: -0.0006, normalPay: 0.012 }, karartma: { dar: 0.12, genis: 0.55, oyuncu: 0.62, oda: 1.0 }, yerGolgesi: 0.85,
  renk: { isilti: 0.50, esik: [1.35, 1.1], doygun: 1.06, karsit: 0.09, kenar: [0.30, 0.52, 0.95, 1.0], gren: 0.015 },
};
const SICAK = [1.0, 0.64, 0.32], SOGUK = [0.62, 0.80, 1.0], KUTU = [-0.86, 1.62, -0.62];
const AMPUL = Array.from({ length: 9 }, (_, i) => { const u = i / 8 * 2 - 1; return [u * 1.42, 2.30 + 0.20 * u * u, -0.86 + 0.10 * Math.cos(i * 2.1)]; });

const R = (yon, renk, guc) => ({ yon, renk, guc });
const ISIK = {
  ana: R([-0.66, 0.60, 0.60], 0xfff0dc, 0.92), on: R([0.45, 0.10, 1], 0xffe8d8, 0.17), gokyer: { gok: 0xc4dce0, yer: 0x7a8f86, guc: 0.42 }, tenDolgu: [0.40, 0.33, 0.31], golgePay: 0.07, golgeEk: [0.022, 0.032, 0.040],
  kenar: [R([0.80, 0.55, -0.55], 0xffb46c, 1.05), R([-0.85, 0.40, -0.50], 0xcfe6ff, 0.85)], kenarUs: 2.3, pozlama: 1.08,
  lambalar: [[KUTU, [0.92, 0.97, 1.0], 0.22, 3.0], [[0.9, 2.1, 0.2], SICAK, 0.14, 3.4], ...Array.from({ length: 3 }, () => [[0, -99, 0], [0, 0, 0], 0, 1])],
};

// yazılı kumaş: sandalyenin sırtı
async function yazi(metin, en, boy, zemin, renk) {
  if (globalThis.FontFace && document.fonts) { const f = new FontFace('OrnekYazi', 'url(/fonts/ArchivoBlack.ttf)'); document.fonts.add(await f.load()); }
  const c = document.createElement('canvas'); c.width = en; c.height = boy; const x = c.getContext('2d'); x.fillStyle = zemin; x.fillRect(0, 0, en, boy); x.fillStyle = renk; x.font = `${Math.round(boy * 0.52)}px OrnekYazi, sans-serif`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(metin, en / 2, boy * 0.54); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

async function studyo(K) {
  const g = new THREE.Group(), { M, bx, cyl, tube, std, grp, put, N, nrep, v2 } = K;
  const duvar = std({ color: 0x23302f, roughness: 0.95, normalMap: nrep(N.plaster, 1.6), normalScale: v2(0.35) }, 0.3, 1.3), fonM = std({ color: 0x3f7f7a, roughness: 0.96, side: THREE.DoubleSide, normalMap: nrep(N.plaster, 1), normalScale: v2(0.05) }, 0.42), bez = std({ color: 0xd9cbb3, roughness: 0.95, normalMap: nrep(N.weave, 3), normalScale: v2(0.6) }, 0.4, 0.4), bant = std({ color: 0xf2b43a, roughness: 0.75 }, 0.5), ahsap = std({ color: 0xb98a5c, roughness: 0.6, normalMap: nrep(N.wood, 2), normalScale: v2(0.25) }, 0.6, 0.5);
  bx(7, 0.10, 7, M.oak, 0, -0.056, 0, g, false, 0); bx(7, 3.6, 0.10, duvar, 0, 1.8, -2.2, g, false, 0); bx(0.10, 3.6, 7, duvar, -2.9, 1.8, 0, g, false, 0); bx(0.10, 3.6, 7, duvar, 2.9, 1.8, 0, g, false, 0);
  // fon kâğıdı: rulodan iner, kıvrılıp yere serilir
  { const S = [], r = 0.55, ust = 2.62, arka = -1.38; S.push([ust, arka]); for (let y = ust - 0.2; y > r; y -= 0.2) S.push([y, arka]); for (let i = 0; i <= 14; i++) { const a = i / 14 * Math.PI / 2; S.push([r - r * Math.sin(a), arka + r - r * Math.cos(a)]); } for (let z = arka + r + 0.2; z < 1.05; z += 0.2) S.push([0, z]); S.push([0, 1.05]);
    const G = new THREE.PlaneGeometry(1, 1, 24, S.length - 1), P = G.attributes.position, U = G.attributes.uv; let yol = 0; for (let j = 0; j < S.length; j++) { if (j) yol += Math.hypot(S[j][0] - S[j - 1][0], S[j][1] - S[j - 1][1]); for (let i = 0; i <= 24; i++) { const k = j * 25 + i, x = (i / 24 - 0.5) * 2.7; P.setXYZ(k, x, S[j][0] + 0.001 + 0.004 * Math.sin(x * 3.1 + S[j][0] * 2) * Math.min(1, S[j][0]), S[j][1]); U.setXY(k, x, -yol); } } G.computeVertexNormals(); put(new THREE.Mesh(G, fonM), 0, 0, 0, g, false); const rulo = cyl(0.055, 0.055, 2.95, bez, 0, 2.66, -1.36, g, 24); rulo.rotation.z = Math.PI / 2; for (const s of [-1, 1]) { cyl(0.016, 0.016, 2.75, M.black, s * 1.52, 1.375, -1.38, g, 12, true); for (const a of [0.4, 2.5, 4.6]) tube([[s * 1.52, 0.42, -1.38], [s * 1.52 + 0.30 * Math.cos(a), 0.015, -1.38 + 0.30 * Math.sin(a)]], 0.010, M.black, g, 2); } }
  // yerdeki işaret: iki bant, T
  bx(0.34, 0.0022, 0.045, bant, 0, 0.0025, -0.005, g, false, 0); bx(0.045, 0.0020, 0.22, bant, 0.004, 0.0022, 0.120, g, false, 0);
  // ampul dizisi
  tube(AMPUL.map(([x, y, z]) => [x, y + 0.052, z]), 0.006, M.rubber, g, 60, 6); const cam = std({ color: 0xffe2b8, roughness: 0.3, emissive: 0xffa550, emissiveIntensity: 5.5 }, 0.4);
  for (const [x, y, z] of AMPUL) { cyl(0.014, 0.016, 0.040, M.black, x, y + 0.036, z, g, 12); K.ball(0.030, cam, x, y - 0.010, z, g, [1, 1.18, 1], 18); }
  // ışık kutusu: siyah kasa, yumuşak beyaz yüz.  Kaynağın kendisi olduğu için gölge atmaz
  { const k = grp(g, ...KUTU), y = Math.atan2(-KUTU[0], 1.1 - KUTU[2]); k.rotation.set(-0.16, y, 0, 'YXZ'); k.rotation.order = 'YXZ'; const yuz = std({ color: 0x8f999f, roughness: 1, emissive: 0xeaf4ff, emissiveIntensity: 0.62 }, 0.1); bx(0.60, 0.84, 0.03, M.blackM, 0, 0, 0.115, k, false, 0.004); bx(0.545, 0.785, 0.012, yuz, 0, 0, 0.130, k, false, 0.004); const G = new THREE.CylinderGeometry(0.10, 0.50, 0.24, 4, 1, true); G.rotateY(Math.PI / 4); G.rotateX(Math.PI / 2); G.scale(0.84, 1.18, 1); put(new THREE.Mesh(G, std({ color: 0x141416, roughness: 0.8, side: THREE.DoubleSide }, 0.4)), 0, 0, -0.01, k, false); cyl(0.05, 0.05, 0.16, M.black, 0, 0, -0.19, k, 20).rotation.x = Math.PI / 2; cyl(0.014, 0.016, KUTU[1] - 0.05, M.steel, KUTU[0], (KUTU[1] - 0.05) / 2, KUTU[2] - 0.03, g, 14); for (const a of [0.5, 2.6, 4.7]) tube([[KUTU[0], 0.38, KUTU[2] - 0.03], [KUTU[0] + 0.32 * Math.cos(a), 0.016, KUTU[2] - 0.03 + 0.32 * Math.sin(a)]], 0.011, M.black, g, 2); }
  // yönetmen sandalyesi: çapraz ayak, kumaş oturak, sırtında yazı.  Oyuncunun tam arkasında durur, o çekilince okunur
  { const k = grp(g, 0.0, 0, -0.78, 0.10), yaziM = std({ map: await yazi('SEN?', 512, 170, '#d9cbb3', '#23302f'), roughness: 0.95, normalMap: nrep(N.weave, 3), normalScale: v2(0.5) }, 0.4), cubuk = (a, b, r = 0.013) => tube([a, b], r, ahsap, k, 2, 8); k.scale.setScalar(1.14); for (const z of [-0.20, 0.20]) { cubuk([-0.25, 0.015, z], [0.25, 0.46, z]); cubuk([0.25, 0.015, z], [-0.25, 0.46, z]); } for (const x of [-0.25, 0.25]) { cubuk([x, 0.015, -0.22], [x, 0.015, 0.22]); cubuk([x, 0.46, -0.22], [x, 0.46, 0.22]); cubuk([x, 0.46, 0.18], [x, 0.66, 0.18]); cubuk([x, 0.46, -0.19], [x, 0.92, -0.20]); bx(0.055, 0.022, 0.42, ahsap, x, 0.67, -0.01, k, true); }
    const otur = new THREE.PlaneGeometry(0.50, 0.38, 12, 1); { const P = otur.attributes.position; for (let i = 0; i < P.count; i++) { const x = P.getX(i) / 0.25; P.setXYZ(i, P.getX(i), 0.470 - 0.030 * (1 - x * x), P.getY(i)); } otur.computeVertexNormals(); } put(new THREE.Mesh(otur, std({ color: 0xd9cbb3, roughness: 0.95, side: THREE.DoubleSide }, 0.4)), 0, 0, 0, k, true); const sirt = new THREE.Mesh(new THREE.PlaneGeometry(0.50, 0.166, 12, 1), yaziM); { const P = sirt.geometry.attributes.position; for (let i = 0; i < P.count; i++) { const x = P.getX(i) / 0.25; P.setZ(i, -0.022 * (1 - x * x)); } sirt.geometry.computeVertexNormals(); } put(sirt, 0, 0.83, -0.180, k, true); }
  // tahta kutu ve kablo
  { const k = grp(g, -0.98, 0, -0.12, 0.35); bx(0.44, 0.022, 0.30, ahsap, 0, 0.189, 0, k, true); bx(0.44, 0.022, 0.30, ahsap, 0, 0.011, 0, k, true); for (const z of [-0.139, 0.139]) bx(0.44, 0.156, 0.022, ahsap, 0, 0.10, z, k, true); for (const x of [-0.209, 0.209]) bx(0.022, 0.156, 0.256, ahsap, x, 0.10, 0, k, true); } tube([[KUTU[0], 0.02, KUTU[2] - 0.05], [-1.12, 0.012, -0.9], [-1.30, 0.012, -0.4], [-1.08, 0.012, 0.25], [-1.35, 0.012, 0.7], [-1.9, 0.012, 0.8]], 0.007, M.rubber, g, 60, 6);
  return K.bake(g);
}

export async function sahneKur({ renderer, ao }) {
  const K = await makeKit({ renderer, AOU: ao, malzeme: ['oak', 'black', 'blackM', 'steel', 'rubber'], pencere: false }), oda = await studyo(K), grup = new THREE.Group(); grup.add(oda);
  SETU.uAmbK.value = 0.62; SETU.uLShK.value = 0; setLight(0, { pos: [KUTU[0] + 0.25, KUTU[1], KUTU[2] + 0.35], col: [0.92, 0.97, 1.0], i: 0.55, range: 3.6 }); AMPUL.filter((_, i) => i % 2 === 0).forEach(([x, y, z], i) => setLight(1 + i, { pos: [x, y - 0.05, z + 0.08], col: SICAK, i: 0.17, range: 2.3 })); setLight(6, { pos: [1.7, 1.5, 1.4], col: SOGUK, i: 0.10, range: 4 });
  return {
    grup, duran: [oda], oynayan: [], sabit: [[-0.9, 1.6, -1.3], [0.9, 1.2, -1.3]],
    parlama: () => ({ renk: [1, 1, 1], pay: 0 }), plan: ad => ({ yon: ISIK.ana.yon, golge: { c: [0.2, 0.80, -0.1], r: 1.25 }, perde: 0.5 }),
    async hazirla() {}, an: () => ISIK,
  };
}
