// golgeoyunu.js: duvara düşen gölge oyunu.  İki kaynaktan tek maske çıkar, duvarın malzemesi onu kendi ışığıyla çarpar:
//   1. ışığın önünde gerçekten duranlar: dünya, ışığın gözünden çizilir (duvar hariç), derinliği dolu olan yer gölgedir
//   2. figürler: sahnenin dışında, düz bir ışığın önünde oynayan oyuncular.  Yandan çizilir, duvarda istenen yere ve boyda konur; ekranda yalnız gölgeleri görünür
//   const G = golgeOyunuKur({ isik: [x, y, z], duvarZ, yer: [x0, y0, x1, y1], figur: { x0, x1, y0, y1, z, derin }, en: 1024 })
//     yer: maskenin duvarda kapladığı dikdörtgen      figur: sahne dışındaki kutunun dünya yeri; kamera +z'den -z'ye bakar, z kutunun ortası
//   sahneKur'un dönüşünde:  once: a => G.once({ ...a, gercek: { guc: 1, sol: 1, sag: 0, ayir: 0.7 }, figurler: [{ kaynak: figürün kutudaki orta x'i, x: duvarda orta x, kat, var: 0-1, en: 1.6 }] })
//     gercek.sol / sag: `ayir` x'inin iki yanında gerçek gölgenin gücü (biri kendi gölgesinden ayrılınca onunkini silmek için)      en: figürün kutudaki yarı genişliği (m)
//   duvarın malzemesinde: G.doku (kırmızı kanal 0-1), dikdörtgeni G.yer
import * as THREE from 'three';

export function golgeOyunuKur({ isik, duvarZ, yer, figur, en = 1024, sis = 0.018 }) {
  const [x0, y0, x1, y1] = yer,
    boy = Math.round((en * (y1 - y0)) / (x1 - x0)),
    F = figur,
    fen = 1280,
    fboy = Math.round((fen * (F.y1 - F.y0)) / (F.x1 - F.x0));
  const hedef = (w, h) => {
      const d = new THREE.DepthTexture(w, h, THREE.UnsignedIntType);
      return new THREE.WebGLRenderTarget(w, h, {
        type: THREE.UnsignedByteType,
        depthBuffer: true,
        depthTexture: d,
        minFilter: THREE.NearestFilter,
        magFilter: THREE.NearestFilter,
        generateMipmaps: false,
      });
    },
    A = hedef(en, boy),
    B = hedef(fen, fboy);
  const son = new THREE.WebGLRenderTarget(en, boy, {
    type: THREE.HalfFloatType,
    format: THREE.RGBAFormat,
    depthBuffer: false,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    generateMipmaps: false,
  });
  // ışığın gözü: duvardaki dikdörtgen resmin tamamı olacak eğik kesik piramit.  Uzak yüzey duvarın iki santim önünde biter, duvarın kendisi girmez
  const L = new THREE.Vector3(...isik),
    uz = L.z - duvarZ,
    yakin = 0.17,
    uzak = uz - 0.02,
    k1 = new THREE.PerspectiveCamera(),
    k2 = new THREE.OrthographicCamera((F.x0 - F.x1) / 2, (F.x1 - F.x0) / 2, (F.y1 - F.y0) / 2, (F.y0 - F.y1) / 2, 0.1, F.derin + 0.2);
  k1.projectionMatrix.makePerspective(
    ((x0 - L.x) * yakin) / uz,
    ((x1 - L.x) * yakin) / uz,
    ((y1 - L.y) * yakin) / uz,
    ((y0 - L.y) * yakin) / uz,
    yakin,
    uzak,
  );
  k1.projectionMatrixInverse.copy(k1.projectionMatrix).invert();
  k1.near = yakin;
  k1.far = uzak;
  k1.position.copy(L);
  k2.position.set((F.x0 + F.x1) / 2, (F.y0 + F.y1) / 2, F.z + F.derin / 2 + 0.1);
  for (const k of [k1, k2]) {
    k.updateMatrix();
    k.updateMatrixWorld(true);
    k.matrixAutoUpdate = false;
  }
  const U = {
    uA: { value: A.depthTexture },
    uB: { value: B.depthTexture },
    uYer: { value: new THREE.Vector4(...yer) },
    uF: { value: new THREE.Vector4(F.x0, F.y0, F.x1, F.y1) },
    uSis: { value: sis },
    uGercek: { value: new THREE.Vector4(1, 1, 1, 0) },
    uFig: { value: [0, 1, 2].map(() => new THREE.Vector4()) },
    uFig2: { value: [0, 1, 2].map(() => new THREE.Vector4()) },
  };
  const m = new THREE.RawShaderMaterial({
    glslVersion: THREE.GLSL3,
    uniforms: U,
    depthTest: false,
    depthWrite: false,
    vertexShader: 'in vec3 position; out vec2 u; void main() { u = position.xy * 0.5 + 0.5; gl_Position = vec4( position.xy, 0.0, 1.0 ); }',
    fragmentShader: /* glsl */ `
precision highp float; precision highp sampler2D; in vec2 u; out vec4 c;
uniform sampler2D uA, uB; uniform vec4 uYer, uF, uGercek, uFig[ 3 ], uFig2[ 3 ]; uniform float uSis;
float dolu( sampler2D s, vec2 p ) { return any( lessThan( p, vec2( 0.0 ) ) ) || any( greaterThan( p, vec2( 1.0 ) ) ) ? 0.0 : step( texture( s, p ).r, 0.99999 ); }
void main() {
  vec2 P = mix( uYer.xy, uYer.zw, u ), en = uYer.zw - uYer.xy; float g = 0.0, f[ 3 ]; f[ 0 ] = f[ 1 ] = f[ 2 ] = 0.0;
  for ( int i = 0; i < 24; i ++ ) {      // yarı gölge: ayçiçeği dizisi; yukarı çıktıkça (ışıktan uzaklaştıkça) açılır
    float r = sqrt( ( float( i ) + 0.5 ) / 24.0 ), a = float( i ) * 2.3999632; vec2 d = vec2( cos( a ), sin( a ) ) * r * uSis * ( 0.8 + 0.35 * max( P.y, 0.0 ) ); g += dolu( uA, u + d / en );
    for ( int k = 0; k < 3; k ++ ) { vec4 q = uFig[ k ]; if ( q.w <= 0.0 ) continue; vec2 e = ( P + d * 1.4 - vec2( q.y, 0.0 ) ) / q.z; e.x /= 1.0 + 0.035 * e.y; if ( abs( e.x ) > uFig2[ k ].x ) continue; f[ k ] += dolu( uB, ( vec2( q.x + e.x, e.y ) - uF.xy ) / ( uF.zw - uF.xy ) ); }
  }
  g = g / 24.0 * uGercek.x * ( P.x < uGercek.w ? uGercek.y : uGercek.z ); float t = g; for ( int k = 0; k < 3; k ++ ) t = max( t, f[ k ] / 24.0 * uFig[ k ].w );
  c = vec4( t, g, f[ 0 ] / 24.0, 1.0 );
}`,
  });
  const ucgen = new THREE.Mesh(
      new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3)),
      m,
    ),
    kamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1),
    sahne = new THREE.Scene();
  ucgen.frustumCulled = false;
  sahne.add(ucgen);
  return {
    doku: son.texture,
    yer,
    hedefler: { A, B },
    once({ renderer, gor, gizle = [], gercek = {}, figurler = [] }) {
      const g = { guc: 1, sol: 1, sag: 1, ayir: 0, ...gercek },
        V = figurler.filter(f => f.var > 0.002).slice(0, 3);
      U.uGercek.value.set(g.guc, g.sol, g.sag, g.ayir);
      U.uFig.value.forEach((v, i) => {
        const f = V[i];
        if (!f) return v.set(0, 0, 1, 0);
        v.set(f.kaynak, f.x, f.kat, f.var);
        U.uFig2.value[i].set(f.en ?? 1.6, 0, 0, 0);
      });
      if (g.guc > 0) gor(k1, A, { gizle });
      if (V.length) gor(k2, B, { gizle });
      const acik = renderer.autoClear;
      renderer.autoClear = false;
      renderer.setRenderTarget(son);
      renderer.render(sahne, kamera);
      renderer.autoClear = acik;
    },
  };
}
