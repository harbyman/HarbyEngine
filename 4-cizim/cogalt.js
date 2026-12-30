// cogalt.js: aynı oyuncu, çok yerde.
//   sahne.js:   oyuncular: { kopya: { cogalt: { yerler: [[x, y, z, don, basamak, olcek], ...], seyrek: [0, 0.006, 0.012], golge: false } } }
//     yerler    kopyanın dünyadaki yeri ve yönü.  Oyuncu oyun.js'te başlangıç noktasında (0, 0, 0, yön 0) oynar; buradaki yer ona eklenir.  Asıl oyuncu ayrıca çizilmez
//     olcek     kopyanın boyu, aslının kaç katı (yazılmazsa 1): boy boy kopyalar.  Ayağının bastığı yer değişmez
//     seyrek    basamakların ızgarası (m).  0: tam ağ; öbürlerinde o ızgarada birleşen köşeler tek köşe olur: uzaktaki kopya için.  400'den az üçgenli parçaya (göz, kaş) dokunulmaz
//     golge     false: ana ışığın gölgesine girmez (kendi ışığı olan kapalı bir yerdeyse)
//     poz       her kopya kendi anını oynar: { kayit: '/motor/filmler/<film>/kayit/<plan>', an: (k, { ad, t, ft, K }) => o kaydın saniyesi ya da null (o kopya yok) }  (K: planın kaydı; K.deger('ad') okunur)
//               Kayıt, tek oyuncunun uzun bir oyunudur (kalabalığın perdesi: ayrı küçük bir film, yalnız hesaplanır).  Yüzün biçimleri (göz kırpma, ağız) hâlâ ortak
//   Denetim ve hareket bulanıklığı aslını ölçer: kameraya en yakın kopyanın yanında oynaması gerekmez ama hareketi onunkidir.
import * as THREE from 'three';
import { ETEK } from './etek.js';

// Kopyanın kemikleri dokunun neresinde başlıyor: yer matrisinin boş duran köşesinde (0. sütun, 3. sıra) yazar; poz yoksa 0.  Bu yüzden çarpımın yalnız xyz'si alınır
export const DERI =
  `#ifdef USE_INSTANCING
  #define POZ int( instanceMatrix[ 0 ][ 3 ] )
#else
  #define POZ 0
#endif
` +
  (c => {
    const y = c.replace('int j = int( i ) * 4;', 'int j = ( int( i ) + POZ ) * 4;');
    if (y === c) throw new Error("three'nin deri kodu değişmiş; cogalt.js yamasının yeri yok");
    return y;
  })(THREE.ShaderChunk.skinning_pars_vertex) +
  ETEK;
export const YOK = -1000; // görünmeyen kopya yerin bu kadar altında durur

export const yerMatrisi = ([x, y, z, don = 0, , olcek = 1]) =>
  new THREE.Matrix4().makeRotationY(don).scale(new THREE.Vector3(olcek, olcek, olcek)).setPosition(x, y, z);
export function yerler(L) {
  const a = new THREE.InstancedBufferAttribute(new Float32Array(L.length * 16), 16);
  L.forEach((y, i) => yerMatrisi(y).toArray(a.array, i * 16));
  return a;
}
// Derili ağa çoğaltma: three iki yolu (deri ve çoğaltma) aynı nesnede birlikte sürer; gölgelendirici önce deriyi, sonra yeri uygular (govde.glsl.js, golge.js)
export const cok = (m, a) =>
  Object.assign(m, { isInstancedMesh: true, instanceMatrix: a, instanceColor: null, morphTexture: null, count: a.count });

// Aynı köşe dizileri, daha az üçgen: her aralıkta (malzemede) aynı hücreye düşen köşeler tek köşede birleşir.  Hücre: yer, yüzeyin baktığı yan ve baskın kemik (iki parmak birbirine yapışmasın)
export function seyrelt(geo, h, enAz = 400) {
  const A = geo.attributes,
    P = A.position.array,
    N = A.normal.array,
    J = A.skinIndex.array,
    W = A.skinWeight.array,
    I = geo.index.array,
    R = new THREE.BufferGeometry(),
    kasa = new Map(),
    cikti = [];
  for (const k in A) R.setAttribute(k, A[k]);
  R.morphAttributes = geo.morphAttributes;
  R.morphTargetsRelative = geo.morphTargetsRelative;
  R.boundingSphere = geo.boundingSphere;
  for (const g of geo.groups) {
    const ad = g.start + ':' + g.count;
    let r = kasa.get(ad);
    if (!r) {
      const bas = cikti.length;
      if (g.count < enAz * 3) for (let i = g.start; i < g.start + g.count; i++) cikti.push(I[i]);
      else {
        const hucre = new Map(),
          es = new Map(),
          gorulen = new Set();
        for (let i = g.start; i < g.start + g.count; i++) {
          const v = I[i];
          if (es.has(v)) continue;
          let kw = 0,
            kj = 0;
          for (let k = 0; k < 4; k++)
            if (W[v * 4 + k] > kw) {
              kw = W[v * 4 + k];
              kj = J[v * 4 + k];
            }
          const c = [0, 1, 2].map(k => P[v * 3 + k] / h),
            q = c.map(Math.floor),
            a = q.join() + ':' + ((N[v * 3] > 0 ? 1 : 0) + (N[v * 3 + 1] > 0 ? 2 : 0) + (N[v * 3 + 2] > 0 ? 4 : 0)) + ':' + kj,
            u = Math.hypot(...c.map((x, k) => x - q[k] - 0.5));
          let e = hucre.get(a);
          if (!e) hucre.set(a, (e = { v, u }));
          else if (u < e.u) {
            e.v = v;
            e.u = u;
          }
          es.set(v, e);
        }
        for (let i = g.start; i < g.start + g.count; i += 3) {
          const a = es.get(I[i]).v,
            b = es.get(I[i + 1]).v,
            c = es.get(I[i + 2]).v;
          if (a === b || b === c || a === c) continue;
          const k = a < b && a < c ? `${a},${b},${c}` : b < c ? `${b},${c},${a}` : `${c},${a},${b}`;
          if (gorulen.has(k)) continue;
          gorulen.add(k);
          cikti.push(a, b, c);
        }
      }
      kasa.set(ad, (r = [bas, cikti.length - bas]));
    }
    R.addGroup(r[0], r[1], g.materialIndex);
  }
  R.setIndex(new THREE.BufferAttribute(new Uint32Array(cikti), 1));
  return R;
}

// ayar -> [{ a: yerlerin matrisleri, h: ızgara }], kopyası olan her basamak için bir küme
export function basamaklar({ yerler: L, seyrek = [0], golge = true, poz = null, ...bilinmeyen }) {
  if (Object.keys(bilinmeyen).length) throw new Error(`cogalt: tanınmayan ayar: ${Object.keys(bilinmeyen).join(', ')}`);
  if (!L?.length) throw new Error('cogalt: yerler boş');
  if (poz && (typeof poz.an !== 'function' || !poz.kayit)) throw new Error('cogalt: poz { kayit, an } ister');
  for (const y of L) if (seyrek[y[4] ?? 0] === undefined) throw new Error(`cogalt: ${y[4]}. basamak yok (seyrek: ${seyrek.join(', ')})`);
  return seyrek
    .map((h, k) => ({ h, no: L.map((_, i) => i).filter(i => (L[i][4] ?? 0) === k) }))
    .filter(b => b.no.length)
    .map(b => ({ h: b.h, no: b.no, a: yerler(b.no.map(i => L[i])), golge }));
}
