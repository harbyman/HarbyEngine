// yergolgesi.js: ayakların ve bedenin altında zemindeki yumuşak koyuluk.  Ayak yükseldikçe solar.  Oyuncu başına dört leke (iki ayak, beden, geniş), hepsi tek çizimde.
import * as THREE from 'three';
const kis = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));

// zemin(x, z, taban): gorunum 'temas'; leke halının altında kalmasın
export function yerGolgesiKur(oyuncular, guc, zeminde = (x, z, taban) => taban) {
  const BIR = [null],
    bas = [],
    L = Object.values(oyuncular);
  let say = 0;
  for (const o of L) {
    bas.push(say);
    say += (o.kopyalar?.length ?? 1) * 4;
  }
  const n = say,
    yer = new Float32Array(n * 12),
    alfa = new Float32Array(n * 4),
    uv = new Float32Array(n * 8),
    sira = [];
  for (let i = 0; i < n; i++) {
    uv.set([-1, -1, 1, -1, 1, 1, -1, 1], i * 8);
    const k = i * 4;
    sira.push(k, k + 1, k + 2, k, k + 2, k + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(yer, 3).setUsage(THREE.DynamicDrawUsage));
  g.setAttribute('alfa', new THREE.BufferAttribute(alfa, 1).setUsage(THREE.DynamicDrawUsage));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setIndex(sira);
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 50);
  const m = new THREE.Mesh(
    g,
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      vertexShader:
        'attribute float alfa; varying float vA; varying vec2 vUv; void main() { vUv = uv; vA = alfa; gl_Position = projectionMatrix * viewMatrix * vec4( position, 1.0 ); }',
      fragmentShader:
        'varying float vA; varying vec2 vUv; void main() { float d = dot( vUv, vUv ); gl_FragColor = vec4( 0.006, 0.003, 0.012, vA * exp( - d * 3.4 ) * ( 1.0 - smoothstep( 0.55, 1.0, d ) ) ); }',
    }),
  );
  m.name = 'yer gölgesi';
  m.frustumCulled = m.matrixAutoUpdate = m.matrixWorldAutoUpdate = false;
  const f = new THREE.Vector3(),
    t = new THREE.Vector3();
  const leke = (i, x, y, z, a, b, al) => {
    yer.set([x - a / 2, y, z + b / 2, x + a / 2, y, z + b / 2, x + a / 2, y, z - b / 2, x - a / 2, y, z - b / 2], i * 12);
    alfa.fill(al > 0.01 ? al : 0, i * 4, i * 4 + 4);
  };
  return {
    m,
    kur() {
      L.forEach((o, s) => {
        const K = o.kopyalar ?? BIR;
        if (!o.grup.visible) {
          alfa.fill(0, bas[s] * 4, (bas[s] + K.length * 4) * 4);
          return;
        }
        K.forEach((M, kac) => {
          const ilk = bas[s] + kac * 4,
            kalk = M ? M.elements[13] : 0,
            git = v => (M ? v.applyMatrix4(M) : v); // kopyalar (cogalt.js): aynı lekeler, kopyanın yerinde
          const W = o.isk.W,
            taban = W[10] + kalk;
          let enAz = 9; // düğüm 0 modelin kökü: yeri kayıttaki "yer"
          ['left', 'right'].forEach((yan, i) => {
            git(o.isk.konum(o.insan[yan + 'Foot'], f));
            git(o.isk.konum(o.insan[yan + 'Toes'], t));
            const h = Math.max(0, Math.min(f.y, t.y + 0.04) - o.taban[i] - kalk - 0.05),
              r = 0.17 + 0.28 * h;
            enAz = Math.min(enAz, h);
            const x = (f.x + t.x) / 2,
              z = (f.z + t.z) / 2;
            leke(ilk + i, x, zeminde(x, z, o.taban[i] + kalk) + 0.004, z, r * 2, r * 2.3, 0.62 * (1 - kis(h / 0.26)) ** 1.5 * guc);
          });
          const havuz = 1 - kis((enAz - 0.03) / 0.5);
          git(o.isk.konum(o.insan.hips, f));
          const zemin = zeminde(f.x, f.z, taban) + 0.004;
          leke(ilk + 2, f.x, zemin, f.z, 0.95, 0.8, havuz * guc > 0.01 ? 0.42 * havuz * guc : 0);
          leke(ilk + 3, f.x, zemin, f.z, 1.9, 1.5, havuz * guc > 0.01 ? 0.2 * havuz * guc : 0);
        });
      });
      g.attributes.position.needsUpdate = g.attributes.alfa.needsUpdate = true;
      m.visible = alfa.some(a => a > 0);
    },
  };
}
