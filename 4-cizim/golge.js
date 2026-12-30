// golge.js: derinlik geçişleri.  Aynı parçalarla üç iş: 1) kameradan derinlik (köşe karartması ve netlik okur)  2) ana ışığın gölgesi  3) filmin kendi lambasının gölgesi
// Parça = { m, mat, saydam, tul, taraf, anaTaraf, lambaDisi, gorunur, onceKemik }.  mat: yalnız derinlik;  hiz: derinlik + bir adımda alınan yol (bulanık karede kameradan).  Gölgede three'nin kuralı: ön yüzlü parça arka yüzüyle, iki yüzlü ve dış çizgili parça iki yüzüyle gölge atar.
import { DUZ, KAFA, kafaAl } from './duzkafa.js';
import * as THREE from 'three';
import { TAM } from './ayar.js';
import { EN_UZUN } from './surme.js';
import { cok as cokluYap, DERI } from './cogalt.js';
import { ITEK } from './etek.js';

// Odanın three malzemeleri de ana gölgeyi oyuncularla aynı süzgeçle okusun (three'nin kendisi 5 örnek alır).  İlk derlemeden önce, bir kez.  uFaz ve uSuz'u malzeme verir (odamalzeme.js).
{
  const ad = 'shadowmap_pars_fragment',
    p = THREE.ShaderChunk[ad],
    re = /shadow = \(\s*texture\( shadowMap, vec3\( shadowCoord\.xy \+ vogelDiskSample\( 0, 5, phi \)[\s\S]*?\) \* 0\.2;/;
  if (!re.test(p)) throw new Error("three'nin gölge süzgeci değişmiş; golge.js yamasının yeri yok");
  THREE.ShaderChunk[ad] = p.replace(
    re,
    `shadow = 0.0; for ( int i = 0; i < ${TAM[0]}; i ++ ) { if ( float( i ) >= uSuz.x ) break; float a = float( i ) * 2.399963229728653 + phi + uFaz.x; shadow += textureLod( shadowMap, vec3( shadowCoord.xy + vec2( cos( a ), sin( a ) ) * sqrt( ( float( i ) + uFaz.y ) / uSuz.x ) * radius, shadowCoord.z ), 0.0 ); } shadow /= uSuz.x;`,
  );
}

const KOSE = /* glsl */ `
#include <common>
${DUZ}
${DERI}
#include <morphtarget_pars_vertex>
varying vec2 vUv;
#ifdef HIZ      // aynı köşe bir önceki örnekte neredeydi (surme.js)
  uniform mat4 uSimdiKam, uOnceKam, uOnceM; varying vec3 vSimdi, vOnce; varying float vUzak;
  #ifdef USE_SKINNING
    uniform highp sampler2D uOnceKemik;
    mat4 onceKemik( float i ) { int b = textureSize( uOnceKemik, 0 ).x, j = ( int( i ) + POZ ) * 4, y = j / b, x = j - y * b; return mat4( texelFetch( uOnceKemik, ivec2( x, y ), 0 ), texelFetch( uOnceKemik, ivec2( x + 1, y ), 0 ), texelFetch( uOnceKemik, ivec2( x + 2, y ), 0 ), texelFetch( uOnceKemik, ivec2( x + 3, y ), 0 ) ); }
  #endif
#endif
void main() { vUv = uv;
  #include <skinbase_vertex>
  #include <begin_vertex>
  #include <morphtarget_vertex>
  #if defined( USE_INSTANCING ) && ! defined( USE_SKINNING )
    transformed = ( instanceMatrix * vec4( transformed, 1.0 ) ).xyz;
  #endif
  #ifdef HIZ
    vec4 once = vec4( transformed, 1.0 );
    #ifdef USE_SKINNING
      once = bindMatrix * once; once = onceKemik( skinIndex.x ) * once * skinWeight.x + onceKemik( skinIndex.y ) * once * skinWeight.y + onceKemik( skinIndex.z ) * once * skinWeight.z + onceKemik( skinIndex.w ) * once * skinWeight.w; once.w = 1.0;
      #ifndef USE_INSTANCING
        once.xyz = etekIt( uOnceKemik, once.xyz, position );
      #endif
      #ifdef USE_INSTANCING
        once = vec4( ( instanceMatrix * once ).xyz, 1.0 );
      #endif
    #else
      once = uOnceM * once;
    #endif
  #endif
  #include <skinning_vertex>${ITEK}
  #if defined( USE_INSTANCING ) && defined( USE_SKINNING )
    transformed = ( instanceMatrix * vec4( transformed, 1.0 ) ).xyz;
  #endif
  vec4 yer = modelViewMatrix * vec4( transformed, 1.0 ); yer.xyz = duzKafa( yer.xyz ); gl_Position = projectionMatrix * yer; if ( uDuzK.x > 0.0 ) gl_Position.z += 3e-5 * gl_Position.w;
  #ifdef HIZ
    vSimdi = ( uSimdiKam * ( modelMatrix * vec4( transformed, 1.0 ) ) ).xyw; vOnce = ( uOnceKam * once ).xyw; vUzak = - yer.z;
  #endif
}`; // çarpım sırası ana çizimdekiyle aynı: derinlikler biti bitine tutar
const PIKSEL = /* glsl */ `
#ifdef DELIK
  uniform sampler2D uHarita; uniform float uKesim;
#endif
varying vec2 vUv;
#ifdef HIZ
  uniform vec3 uAdim; varying vec3 vSimdi, vOnce; varying float vUzak;      // uAdim: yarım boy (piksel), zaman oranı
#endif
void main() {
  #ifdef DELIK
    if ( texture2D( uHarita, vUv ).a < uKesim ) discard;
  #endif
  #ifdef HIZ
    vec2 v = ( vSimdi.xy / vSimdi.z - vOnce.xy / max( vOnce.z, 0.02 ) ) * uAdim.xy * uAdim.z; gl_FragColor = vec4( v * min( 1.0, ${EN_UZUN}.0 / max( length( v ), 1e-4 ) ), vUzak, 1.0 );
  #else
    gl_FragColor = vec4( 1.0 );
  #endif
}`;
export function derinlikMalzemesi(harita = null, kesim = 0, taraf = THREE.FrontSide, hiz = null, kafa = KAFA) {
  const m = new THREE.ShaderMaterial({
    vertexShader: KOSE,
    fragmentShader: PIKSEL,
    defines: { ...(harita && { DELIK: 1 }), ...(hiz && { HIZ: 1 }) },
    uniforms: { ...kafa, ...(harita && { uHarita: { value: harita }, uKesim: { value: kesim } }), ...hiz },
    side: taraf,
  });
  m.colorWrite = !!hiz;
  return m;
}
let bos = null;
export const bosluk = () => (bos ??= Object.assign(derinlikMalzemesi(), { visible: false })); // çok malzemeli parçada çizilmeyen aralık

// Işık kamerasından derinlik haritası: donanımın karşılaştırmalı süzgeciyle okunur
function golgeHedefi(boy) {
  const d = new THREE.DepthTexture(boy, boy, THREE.UnsignedIntType);
  d.format = THREE.DepthFormat;
  d.compareFunction = THREE.LessEqualCompare;
  d.minFilter = d.magFilter = THREE.LinearFilter;
  return new THREE.WebGLRenderTarget(boy, boy, { depthTexture: d, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
}

const YAKIN = 4,
  UZAK = 16; // ışık kamerasının gördüğü derinlik (m)
export class Golgeler {
  // isik: three'nin ana ışığı (oda onun gölgesini okur); isikU: oyuncuların paylaşılan değerleri
  constructor({ renderer, isik, isikU, boy = 3072, yaricap = 1.3, pay = -0.0006, normalPay = 0.012, yapisik = false }) {
    if (yapisik) {
      pay = -0.0025 / (UZAK - YAKIN);
      normalPay = 0.004;
    } // gorunum 'golge': pay derinlik aralığının binde altısı (7 mm, normalle 2 cm) yerine metreyle: 2,5 ve 4 mm
    this.r = renderer;
    this.isik = isik;
    this.U = isikU;
    this.sahne = new THREE.Scene();
    this.sahne.matrixWorldAutoUpdate = false;
    this.parcalar = [];
    this.H = { uSimdiKam: { value: new THREE.Matrix4() }, uOnceKam: { value: new THREE.Matrix4() }, uAdim: { value: new THREE.Vector3() } };
    const g = isik.shadow;
    g.mapSize.set(boy, boy);
    g.radius = yaricap;
    g.bias = pay;
    g.normalBias = normalPay;
    g.map = golgeHedefi(boy);
    g.autoUpdate = false;
    g.needsUpdate = false;
    isik.castShadow = true;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.shadowMap.autoUpdate = false;
    renderer.shadowMap.needsUpdate = false;
    isikU.uGolgeD.value = g.map.depthTexture;
    isikU.uGolgeM.value = g.matrix;
    isikU.uGolgeA.value.set(pay, yaricap / boy, normalPay);
  }
  ekle(p) {
    this.parcalar.push(p);
    const m = p.m,
      cok = Array.isArray(m.material);
    if (m.parent !== this.sahne) {
      this.sahne.add(m);
      m.userData = { mat: m.material, hiz: cok ? m.material.map(() => bosluk()) : null, onceM: { value: new THREE.Matrix4() } };
    }
    p.hiz = derinlikMalzemesi(p.mat.uniforms.uHarita?.value ?? null, p.mat.uniforms.uKesim?.value ?? 0, p.taraf, {
      ...this.H,
      uOnceM: m.userData.onceM,
      ...(p.onceKemik && { uOnceKemik: p.onceKemik }),
    }, kafaAl(p.mat.uniforms));
    if (cok) m.userData.hiz[m.userData.mat.indexOf(p.mat)] = p.hiz;
    else m.userData.hiz = p.hiz;
    if (p.tul) Object.assign(p.hiz, { transparent: true, blending: THREE.NoBlending, depthWrite: false }); // saydam kumaş derinliğe girmez ama hızını yazar (dolu parçalardan sonra)
  }
  // secim(parça) -> çizilecek yüz (THREE.FrontSide / BackSide / DoubleSide) ya da null
  ciz(hedef, kamera, secim, tur = 'mat') {
    const goren = new Set();
    for (const p of this.parcalar) {
      const t = p.gorunur === false ? null : secim(p),
        mat = p[tur];
      mat.visible = t !== null;
      if (t !== null) {
        mat.side = t;
        goren.add(p.m);
      }
      p.m.visible = false;
    }
    for (const m of goren) {
      m.visible = true;
      m.material = m.userData[tur];
    }
    this.r.setRenderTarget(hedef);
    this.r.clear(false, true, false);
    this.r.render(this.sahne, kamera);
  }
  kameradan(hedef, kamera, hizli) {
    this.ciz(hedef, kamera, p => (p.saydam && !(hizli && p.tul) ? null : p.taraf), hizli ? 'hiz' : 'mat');
  }
  // hız dokusu için: kamera ve oynayan parçalar bu örnekte neredeydi (iskeletleri oyuncular kendisi saklar)
  sakla(kam) {
    this.H.uOnceKam.value.copy(kam);
    for (const p of this.parcalar) p.m.userData.onceM.value.copy(p.m.matrixWorld);
  }
  async derle(kamera) {
    const is = [];
    for (const tur of ['mat', 'hiz']) {
      for (const p of this.parcalar) {
        p[tur].visible = p.m.visible = true;
        p.m.material = p.m.userData[tur];
      }
      is.push(this.r.compileAsync(this.sahne, kamera));
    }
    await Promise.all(is);
  }
  // plan başına bir kez: ana ışığın yönü ve gölgenin kapladığı küre
  yerlestir(yon, { c, r }) {
    this.alan = { yon: yon.clone().normalize(), r };
    const L = this.isik,
      g = L.shadow,
      k = g.camera;
    L.target.position.set(...c);
    L.position.copy(yon).normalize().multiplyScalar(10).add(L.target.position);
    for (const o of [L, L.target]) o.matrixWorld.makeTranslation(o.position);
    k.left = -r;
    k.right = r;
    k.top = r;
    k.bottom = -r;
    k.near = YAKIN;
    k.far = UZAK;
    k.updateProjectionMatrix();
    g.updateMatrices(L);
  }
  // gölge alanı yürüyen oyuncuyla gider (ışık tarifindeki golgeMerkez).  Işık kamerası haritanın noktası kadar adımlarla kayar: duran şeyin gölgesinin kenarı yüzmez
  izle(c) {
    const { yon: z, r } = this.alan,
      x = new THREE.Vector3(0, 1, 0).cross(z).normalize(),
      y = z.clone().cross(x),
      adim = (2 * r) / this.isik.shadow.mapSize.x,
      p = new THREE.Vector3(...c),
      k = e => Math.round(p.dot(e) / adim) * adim;
    this.yerlestir(z, { c: x.clone().multiplyScalar(k(x)).addScaledVector(y, k(y)).addScaledVector(z, p.dot(z)).toArray(), r });
  }
  ana() {
    const g = this.isik.shadow;
    this.ciz(g.map, g.camera, p => p.anaTaraf ?? null);
  }
  // filmin kendi lambası: film.lambaDisi dışında her şey, iki yüzüyle
  lamba({ hedef, kamera }) {
    this.ciz(hedef, kamera, p => (p.lambaDisi || p.tul ? null : THREE.DoubleSide));
  }
  // Ana sahnenin başında çizilen yalnız-derinlik eşleri.  Bir parmak geriye itilir ki asıl yüzey kendi eşine takılmasın; görüntüyü değiştirmez, yalnız örtülen pikseli boyamaktan kurtarır.
  onDerinlik() {
    const grup = new THREE.Group(),
      L = new Map();
    grup.matrixWorldAutoUpdate = false;
    for (const p of this.parcalar) {
      if (p.saydam || p.sallanir) continue;
      if (!L.has(p.m)) {
        const cok = Array.isArray(p.m.userData.mat),
          m = p.m.isSkinnedMesh
            ? new THREE.SkinnedMesh(p.m.geometry, cok ? [] : null)
            : p.m.isInstancedMesh
              ? cogalt(p.m, null)
              : new THREE.Mesh(p.m.geometry, cok ? [] : null);
        m.matrixAutoUpdate = m.matrixWorldAutoUpdate = m.frustumCulled = false;
        m.matrixWorld = p.m.matrixWorld;
        m.renderOrder = -1000;
        if (p.m.isSkinnedMesh) {
          m.skeleton = p.m.skeleton;
          m.boundingSphere = p.m.boundingSphere;
          m.bindMatrixInverse.identity();
          if (p.m.isInstancedMesh) cokluYap(m, p.m.instanceMatrix);
        }
        if (p.m.morphTargetInfluences) {
          m.morphTargetInfluences = p.m.morphTargetInfluences;
          m.morphTargetDictionary = p.m.morphTargetDictionary;
        }
        grup.add(m);
        L.set(p.m, { m, p: [] });
      }
      const e = L.get(p.m),
        mat = derinlikMalzemesi(p.mat.uniforms.uHarita?.value ?? null, p.mat.uniforms.uKesim?.value ?? 0, p.taraf, null, kafaAl(p.mat.uniforms));
      mat.polygonOffset = true;
      mat.polygonOffsetFactor = 1;
      mat.polygonOffsetUnits = 2;
      e.p.push(p);
      if (Array.isArray(e.m.material)) e.m.material[p.m.userData.mat.indexOf(p.mat)] = mat;
      else e.m.material = mat;
    }
    for (const [asil, { m }] of L)
      if (Array.isArray(m.material)) for (let i = 0; i < asil.userData.mat.length; i++) m.material[i] ??= bosluk();
    return {
      grup,
      esle() {
        for (const { m, p } of L.values()) {
          m.visible = p.some(x => x.gorunur !== false);
          m.geometry = p[0].m.geometry;
          if (m.isInstancedMesh) m.count = p[0].m.count;
        }
      },
    };
  }
}

// Zeminin yüksekliği: duran odanın yukarı bakan üçgenlerinden, verilen noktada tabanın en çok 6 cm üstündeki en yüksek yüzey (halı, eşik).
export function zeminKur(parcalar) {
  const L = [],
    a = new THREE.Vector3(),
    b = new THREE.Vector3(),
    c = new THREE.Vector3(),
    n = new THREE.Vector3(),
    t = new THREE.Triangle(a, b, c),
    kasa = new Map();
  for (const m of new Set(parcalar.filter(p => p.m.name === 'duran oda').map(p => p.m))) {
    const P = m.geometry.attributes.position,
      I = m.geometry.index;
    for (let i = 0; i < I.count; i += 3) {
      a.fromBufferAttribute(P, I.getX(i));
      b.fromBufferAttribute(P, I.getX(i + 1));
      c.fromBufferAttribute(P, I.getX(i + 2));
      t.getNormal(n);
      if (Math.abs(n.y) > 0.8) L.push([a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z]);
    }
  }
  return (x, z, taban) => {
    const ad = `${Math.round(x * 100)},${Math.round(z * 100)},${Math.round(taban * 1000)}`;
    if (kasa.has(ad)) return kasa.get(ad);
    let en = taban;
    for (const [ax, ay, az, bx, by, bz, cx, cy, cz] of L) {
      const d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
      if (Math.abs(d) < 1e-9) continue;
      const u = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / d,
        v = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / d,
        w = 1 - u - v;
      if (u < 0 || v < 0 || w < 0) continue;
      const y = u * ay + v * by + w * cy;
      if (y > en && y < taban + 0.06) en = y;
    }
    kasa.set(ad, en);
    return en;
  };
}

// InstancedMesh'in derinlikteki eşi: aynı geometri, aynı yerler
const cogalt = (o, mat) => {
  const m = new THREE.InstancedMesh(o.geometry, mat, 0);
  m.instanceMatrix = o.instanceMatrix;
  m.count = o.count;
  return m;
};

// Odanın parçaları.  Yerinden oynamayan dolu parçalar tek geometride toplanır (yüzüne ve gölge atıp atmadığına göre en çok birkaç aralık); oynayanlar kendi matrisini izler.
//   Çoğaltılmış parça (InstancedMesh) kendi başına kalır, yerlerini ve sayısını aslından okur.
//   Köşeleri malzemesinde oynayan parça (rüzgârda çimen): nesne.userData.sallanir = true; ön derinliğe girmez, yoksa kendi duran hâlinin arkasında kaybolur
//   film.duran: hiç kıpırdamayan gruplar      film.lambaDisi: lamba gölgesine girmeyenler
export function odaParcalari(film) {
  const duran = new Set(),
    sonuc = [],
    sinif = new Map(),
    taraf = m => (m.side === THREE.DoubleSide ? THREE.DoubleSide : m.side === THREE.FrontSide ? THREE.BackSide : THREE.FrontSide),
    dis = new Set();
  for (const g of film.duran) g.traverse(o => duran.add(o));
  for (const g of film.lambaDisi || []) g.traverse(o => dis.add(o));
  film.grup.traverse(o => {
    if (!o.isMesh) return;
    if (Array.isArray(o.material)) throw new Error('odada çok malzemeli parça: ' + o.name);
    const a = o.material,
      saydam = a.transparent || a.blending !== THREE.NormalBlending,
      gt = o.castShadow ? taraf(a) : null;
    if (a.alphaTest > 0) throw new Error('odada delikli malzeme desteklenmiyor: ' + (a.name || o.name));
    if (duran.has(o) && !saydam && !o.isInstancedMesh) {
      const k = `${a.side} ${gt} ${dis.has(o)}`;
      if (!sinif.has(k)) sinif.set(k, { taraf: a.side, anaTaraf: gt, lambaDisi: dis.has(o), L: [] });
      sinif.get(k).L.push(o);
      return;
    }
    if (duran.has(o) && saydam) return;
    const mat = derinlikMalzemesi(),
      m = o.isInstancedMesh ? cogalt(o, mat) : new THREE.Mesh(o.geometry, mat);
    m.matrixAutoUpdate = m.matrixWorldAutoUpdate = m.frustumCulled = false;
    m.matrixWorld = o.matrixWorld;
    sonuc.push({
      m,
      mat,
      saydam,
      taraf: a.side,
      anaTaraf: gt,
      lambaDisi: dis.has(o),
      sallanir: !!o.userData.sallanir,
      get gorunur() {
        m.geometry = o.geometry;
        if (o.isInstancedMesh) m.count = o.count;
        for (let x = o; x; x = x.parent) if (!x.visible) return false;
        return true;
      },
    });
  });
  const S = [...sinif.values()];
  let nv = 0,
    ni = 0;
  for (const s of S)
    for (const o of s.L) {
      nv += o.geometry.attributes.position.count;
      ni += o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count;
    }
  const P = new Float32Array(nv * 3),
    I = new Uint32Array(ni),
    g = new THREE.BufferGeometry(),
    v = new THREE.Vector3(),
    mats = [];
  let a = 0,
    b = 0;
  for (const s of S) {
    const b0 = b;
    for (const o of s.L) {
      const p = o.geometry.attributes.position,
        x = o.geometry.index,
        a0 = a;
      for (let i = 0; i < p.count; i++, a++) {
        v.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld);
        P[a * 3] = v.x;
        P[a * 3 + 1] = v.y;
        P[a * 3 + 2] = v.z;
      }
      const n = x ? x.count : p.count,
        ters = o.matrixWorld.determinant() < 0;
      for (let i = 0; i < n; i++) {
        const k = ters && i % 3 ? i + (i % 3 === 1 ? 1 : -1) : i;
        I[b++] = a0 + (x ? x.getX(k) : k);
      }
    }
    g.addGroup(b0, b - b0, mats.length);
    mats.push(derinlikMalzemesi());
  }
  g.setAttribute('position', new THREE.BufferAttribute(P, 3));
  g.setIndex(new THREE.BufferAttribute(I, 1));
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 50);
  const m = new THREE.Mesh(g, mats);
  m.name = 'duran oda';
  m.userData.duran = true;
  m.matrixAutoUpdate = m.matrixWorldAutoUpdate = m.frustumCulled = false;
  S.forEach((s, i) => sonuc.push({ m, mat: mats[i], saydam: false, taraf: s.taraf, anaTaraf: s.anaTaraf, lambaDisi: s.lambaDisi }));
  return sonuc;
}
