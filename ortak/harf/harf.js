// harf.js: kabartma harf.  Yazı tipinin dış çizgilerinden (anton.json) üç boyutlu geometri; tarayıcıda da Node'da da çalışır.
//   const K = harfKur(ANTON);      import ANTON from '/motor/ortak/harf/anton.json' with { type: 'json' }
//   K.yazi('MERHABA', { boy: 1.2, kalin: 0.05, aralik: 0.02, pah: 0 }) -> { on, yan, arka, en, harfler: [{ c, x0, x1 }] }
//     boy: büyük harfin yüksekliği (m), taban y = 0, sol kenar x = 0      kalin: derinlik, z -kalin .. 0      on: ön yüz (z = 0), yan: kenarlar, arka: arka yüz; ayrı ayrı ki önü boyalı, arkası ham tahta olabilsin.  yan ve arkanın dokusu metreyle
//   K.duz('SAHNE', { boy })  yalnız ön yüz (levha, ışık kutusu, kazıma)
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

function yolOku(d) {
  // M L H V Q C Z (büyük harf: mutlak)
  const P = new THREE.ShapePath(),
    T = d.match(/[MLHVQCZ]|-?\d*\.?\d+/g) || [];
  let i = 0,
    k = '',
    x = 0,
    y = 0;
  const n = () => +T[i++];
  while (i < T.length) {
    if (/[A-Z]/.test(T[i])) k = T[i++];
    if (k === 'M') {
      x = n();
      y = n();
      P.moveTo(x, y);
      k = 'L';
    } else if (k === 'L') {
      x = n();
      y = n();
      P.lineTo(x, y);
    } else if (k === 'H') {
      x = n();
      P.lineTo(x, y);
    } else if (k === 'V') {
      y = n();
      P.lineTo(x, y);
    } else if (k === 'Q') {
      const a = n(),
        b = n();
      x = n();
      y = n();
      P.quadraticCurveTo(a, b, x, y);
    } else if (k === 'C') {
      const a = n(),
        b = n(),
        c = n(),
        e = n();
      x = n();
      y = n();
      P.bezierCurveTo(a, b, c, e, x, y);
    } else if (k !== 'Z') throw new Error('harf: tanınmayan çizgi ' + k);
  }
  return P.toShapes();
}

export function harfKur(F) {
  const SEKIL = new Map(),
    sekil = c => {
      if (!F.harf[c]) throw new Error(`harf: '${c}' bu yazı tipinde yok (harf_cikar.py listesine ekle)`);
      if (!SEKIL.has(c)) SEKIL.set(c, yolOku(F.harf[c][1]));
      return SEKIL.get(c);
    };
  const diz = (s, boy, aralik) => {
    const o = boy / F.buyuk,
      L = [];
    let x = 0;
    for (const c of s) {
      const w = F.harf[c]?.[0] ?? 0;
      L.push({ c, x0: x, x1: x + w * o, S: sekil(c) });
      x += w * o + aralik;
    }
    return { o, L, en: x - aralik };
  };
  const topla = (L, yap) => {
    const G = L.filter(h => h.S.length).map(h => yap(h).translate(h.x0, 0, 0));
    return G.length > 1 ? mergeGeometries(G) : G[0];
  };
  const duz = (s, { boy, aralik = 0, egri = 6 }) => {
    const { o, L, en } = diz(s, boy, aralik);
    return { on: topla(L, h => new THREE.ShapeGeometry(h.S, egri).scale(o, o, 1)), en, harfler: L.map(({ c, x0, x1 }) => ({ c, x0, x1 })) };
  };
  return {
    duz,
    yazi(s, { boy, kalin, aralik = 0, egri = 6 }) {
      const { o, L } = diz(s, boy, aralik),
        D = duz(s, { boy, aralik, egri });
      const parca = (h, sec) => {
        const g = new THREE.ExtrudeGeometry(h.S, { depth: 1, bevelEnabled: false, curveSegments: egri }),
          p = g.attributes.position,
          n = g.attributes.normal,
          P = [],
          N = [],
          T = [];
        for (let i = 0; i < p.count; i += 3)
          if (sec(n.getZ(i)))
            for (let k = i; k < i + 3; k++) {
              const x = p.getX(k) * o,
                y = p.getY(k) * o,
                z = (p.getZ(k) - 1) * kalin;
              P.push(x, y, z);
              N.push(n.getX(k), n.getY(k), n.getZ(k));
              T.push(...(Math.abs(n.getZ(k)) > 0.9 ? [-x - h.x0, y] : Math.abs(n.getX(k)) > 0.7 ? [y, z] : [x + h.x0, z]));
            } // doku metreyle
        const r = new THREE.BufferGeometry();
        r.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
        r.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
        r.setAttribute('uv', new THREE.Float32BufferAttribute(T, 2));
        g.dispose();
        return r;
      };
      return { ...D, yan: topla(L, h => parca(h, z => Math.abs(z) < 0.9)), arka: topla(L, h => parca(h, z => z < -0.9)) };
    },
  };
}
