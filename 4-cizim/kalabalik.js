// kalabalik.js: beş ve daha çok oyunculu mekânda modellerin dokuları karta sığacak kadar yüklenir.
//   Kartın belleği dolunca sistem dokuları taşımaya başlar ve kareler çok yavaşlar.
//   Küçülen doku küçüldüğünde bile ekrandan sıktır (o oyuncunun mekândaki en yakın anında): kart zaten o basamağı okur, görüntü değişmez.
//   Karar kayda ve modele bakar, makinenin o anki belleğine değil: film her yerde aynı çizilir.  Daha az oyunculu film bu dosyaya hiç uğramaz.
import * as THREE from 'three';
export const KALABALIK = 5;

// { oyuncu: metre başına piksel }, planların en yakın anında.  Kamerayla bedenin ekseni (yerden 1,7 m'ye) arasındaki yol, öne uzanan kol için 0,5 m eksik sayılır.
export function yakinlik(kayitlar, boy) {
  const E = {};
  for (const K of kayitlar)
    for (let i = 0; i <= Math.ceil(K.h.sure * 5); i++) {
      const D = K.oku(Math.min(i / 5, K.h.sure)),
        p = K.h.kamera.ofset,
        bolu = 2 * Math.tan((D[K.kam.fov] * Math.PI) / 360);
      for (const [ad, o] of Object.entries(K.h.oyuncu)) {
        const g = o.deger.ad.indexOf('gorunur');
        E[ad] ??= 0;
        if (g >= 0 && D[o.deger.ofset + g] <= 0.5) continue;
        const y = o.yer.ofset,
          k =
            o.konum.ofset +
            3 *
              Math.max(
                0,
                o.konum.dugum.findIndex(d => /Hips$/i.test(d)),
              ),
          c = Math.cos(D[y + 3]),
          s = Math.sin(D[y + 3]),
          x = D[y] + c * D[k] + s * D[k + 2],
          z = D[y + 2] - s * D[k] + c * D[k + 2],
          dy = Math.max(D[y + 1] - D[p + 1], 0, D[p + 1] - D[y + 1] - 1.7);
        E[ad] = Math.max(E[ad], boy / (bolu * Math.max(0.1, Math.hypot(D[p] - x, dy, D[p + 2] - z) - 0.5)));
      }
    }
  return E;
}

const dokulari = m =>
  [...Object.values(m), ...Object.values(m.uniforms || {}).map(u => u?.value)].filter(
    v => v?.isTexture && v.source.data instanceof ImageBitmap && v.source.data.width,
  );
// Modelin her resmi için yüzeydeki sıklık (uv birimi / metre; resmin boyuyla çarpılınca metre başına piksel).  Yüzeyin en seyrek onda biri sayılır.
function sikliklar(kok) {
  const E = new Map(),
    kasa = new Map();
  kok.traverse(o => {
    if (!o.isMesh) return;
    const G = o.geometry,
      P = G.attributes.position.array,
      U = G.attributes.uv?.array,
      I = G.index.array,
      M = [].concat(o.material);
    for (const g of G.groups.length ? G.groups : [{ start: 0, count: I.length, materialIndex: 0 }]) {
      const L = dokulari(M[g.materialIndex]);
      if (!L.length || !U) continue;
      const ad = `${G.id}:${g.start}:${g.count}`;
      if (!kasa.has(ad)) {
        const r = [];
        let top = 0,
          s = 0,
          k = 0;
        for (let i = g.start; i < g.start + g.count; i += 3) {
          const a = I[i],
            b = I[i + 1],
            c = I[i + 2],
            x1 = P[b * 3] - P[a * 3],
            y1 = P[b * 3 + 1] - P[a * 3 + 1],
            z1 = P[b * 3 + 2] - P[a * 3 + 2],
            x2 = P[c * 3] - P[a * 3],
            y2 = P[c * 3 + 1] - P[a * 3 + 1],
            z2 = P[c * 3 + 2] - P[a * 3 + 2];
          const m2 = Math.hypot(y1 * z2 - z1 * y2, z1 * x2 - x1 * z2, x1 * y2 - y1 * x2),
            uv = Math.abs((U[b * 2] - U[a * 2]) * (U[c * 2 + 1] - U[a * 2 + 1]) - (U[b * 2 + 1] - U[a * 2 + 1]) * (U[c * 2] - U[a * 2]));
          if (m2 > 1e-10) {
            r.push([Math.sqrt(uv / m2), m2]);
            top += m2;
          }
        }
        r.sort((a, b) => a[0] - b[0]);
        while (k < r.length - 1 && (s += r[k][1]) < top * 0.1) k++;
        kasa.set(ad, r[k]?.[0] ?? 0);
      }
      for (const t of L) E.set(t.source, Math.min(E.get(t.source) ?? Infinity, kasa.get(ad)));
    }
  });
  return E;
}

// Bir oyuncunun dokularını karta çıkarır, çözülmüş resimlerini bellekten düşürür.  yakin: yakinlik() sonucu.  Dönen: { once, sonra } karta giden MB
export async function oyuncuDokulari(renderer, kok, yakin) {
  const mb = b => (b.width * b.height * 16) / 3e6,
    L = new Set();
  kok.traverse(o => {
    if (o.isMesh) for (const m of [].concat(o.material)) for (const t of dokulari(m)) L.add(t);
  });
  let once = 0,
    sonra = 0;
  const model = new Set([...L].filter(t => t.userData.mimeType).map(t => t.source)); // ortak kumaş dokuları (dokular.js) modelin değildir, onlara dokunulmaz
  for (const [S, r] of sikliklar(kok)) {
    if (!model.has(S)) continue;
    const b = S.data,
      tam = r * Math.sqrt(b.width * b.height);
    let k = 1;
    while (tam / (2 * k) >= yakin && Math.max(b.width, b.height) / k > 256) k *= 2;
    once += mb(b);
    if (k > 1) {
      S.data = await createImageBitmap(b, {
        resizeWidth: Math.max(1, (b.width / k) | 0),
        resizeHeight: Math.max(1, (b.height / k) | 0),
        resizeQuality: 'high',
        premultiplyAlpha: 'none',
        colorSpaceConversion: 'none',
      });
      S.needsUpdate = true;
      b.close();
    }
    sonra += mb(S.data);
  }
  for (const t of L) renderer.initTexture(t);
  for (const S of model) S.data.close();
  return { once, sonra };
}
