// hava.js: odanın havası.  Ana ışığın gölge haritasında yürüyerek ışığın tozda bıraktığı izi toplar: huzme pencerenin çıtasından, birinin elinden kendiliğinden bölünür.
//   sahne.js   GORUNUS.hava: { yogun: 0.16, yon: 0.55, uzak: 8, toz: { say: 500, az: [x, y, z], cok: [x, y, z] } }      yazılmazsa hiçbir bedeli yok
//   ışık tarifi (an'ın döndürdüğü)   hava: { guc: 0-1, saat: sn, gun: çarpan, ortam: [r, g, b] }      saat: tozun ve dumanın aktığı saat
//   yogun: metre başına saçılan pay    yon: Henyey-Greenstein g (0 her yöne eşit, 0,8 ışığa bakınca parlar)
import * as THREE from 'three';
import { gecis, hedef } from './tamekran.js';

const GURULTU = /* glsl */ `
float dz3( vec3 p ) { p = fract( p * 0.3183099 + vec3( 0.71, 0.113, 0.419 ) ); p *= 17.0; return fract( p.x * p.y * p.z * ( p.x + p.y + p.z ) ); }
float gr3( vec3 x ) { vec3 i = floor( x ), f = fract( x ); f = f * f * ( 3.0 - 2.0 * f );
  return mix( mix( mix( dz3( i ), dz3( i + vec3( 1, 0, 0 ) ), f.x ), mix( dz3( i + vec3( 0, 1, 0 ) ), dz3( i + vec3( 1, 1, 0 ) ), f.x ), f.y ), mix( mix( dz3( i + vec3( 0, 0, 1 ) ), dz3( i + vec3( 1, 0, 1 ) ), f.x ), mix( dz3( i + vec3( 0, 1, 1 ) ), dz3( i + vec3( 1, 1, 1 ) ), f.x ), f.y ), f.z ); }`;
const GUN = /* glsl */ `
uniform highp sampler2DShadow uGolgeD; uniform mat4 uGolgeM;
float gun( vec3 p ) { vec3 s = ( uGolgeM * vec4( p, 1.0 ) ).xyz; if ( any( lessThan( s, vec3( 0.0 ) ) ) || any( greaterThan( s, vec3( 1.0 ) ) ) ) return 0.0; return textureLod( uGolgeD, vec3( s.xy, s.z - 0.0004 ), 0.0 ); }`;
const YURU = /* glsl */ `
uniform sampler2D tDerinlik; uniform mat4 uTers; uniform vec3 uKam, uYon, uGunR, uOrtam; uniform vec4 uHava; uniform vec2 uFaz; uniform vec4 uSuz; varying vec2 vUv;      // uHava: yoğunluk, g, uzak, saat
${GUN}${GURULTU}
void main() {
  vec4 q = uTers * vec4( vUv * 2.0 - 1.0, texture2D( tDerinlik, vUv ).x * 2.0 - 1.0, 1.0 ); vec3 v = q.xyz / q.w - uKam; float L = length( v ), son = min( L, uHava.z ); v /= L;
  float N = uSuz.x > 8.0 ? 40.0 : 16.0, ad = son / N, j = fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) + uFaz.y ), g = uHava.y, c = dot( v, uYon ), faz = ( 1.0 - g * g ) / pow( max( 1.0 + g * g - 2.0 * g * c, 1e-3 ), 1.5 ), gec = 1.0;
  vec3 top = vec3( 0.0 );
  for ( int i = 0; i < 40; i ++ ) { if ( float( i ) >= N ) break;
    vec3 p = uKam + v * ( ( float( i ) + j ) * ad ), a = p + vec3( 0.05, -0.02, 0.035 ) * uHava.w; float y = uHava.x * ( 0.45 + 0.75 * gr3( a * 2.1 ) + 0.45 * gr3( a * 6.3 + 5.0 ) ), kal = exp( - y * ad );
    top += gec * ( 1.0 - kal ) * ( uGunR * ( faz * gun( p ) ) + uOrtam ); gec *= kal; }
  gl_FragColor = vec4( top, gec );
}`;
const YUMUSAT = /* glsl */ `
uniform sampler2D tK, tDerinlik; uniform vec2 uAdim, uYU; varying vec2 vUv;
float uz( vec2 u ) { float z = texture2D( tDerinlik, u ).x * 2.0 - 1.0; return 2.0 * uYU.x * uYU.y / ( uYU.y + uYU.x - z * ( uYU.y - uYU.x ) ); }
void main() { float d = uz( vUv ), w = 0.0; vec4 s = vec4( 0.0 ); for ( int i = -5; i <= 5; i ++ ) { vec2 u = vUv + uAdim * float( i ); float k = exp( - float( i * i ) * 0.07 ) * exp( - abs( uz( u ) - d ) * 7.0 ) + 1e-5; s += texture2D( tK, u ) * k; w += k; } gl_FragColor = s / w; }`;
const BAS = `uniform sampler2D tK; uniform float uGuc; varying vec2 vUv; void main() { vec4 c = texture2D( tK, vUv ); if ( any( isnan( c ) ) ) c = vec4( 0.0, 0.0, 0.0, 1.0 ); gl_FragColor = vec4( c.rgb * uGuc, mix( 1.0, c.a, uGuc ) ); }`;

export function havaKur({ ekran, en, boy, derinlik, U, golge, ayar }) {
  const W = en >> 1, H = boy >> 1, o = { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter }, a = hedef(W, H, THREE.HalfFloatType, o), b = hedef(W, H, THREE.HalfFloatType, o);
  const isik = { uGolgeD: { value: golge.map.depthTexture }, uGolgeM: { value: golge.matrix } }, YU = new THREE.Vector2(), hv = new THREE.Vector4(ayar.yogun ?? 0.16, ayar.yon ?? 0.55, ayar.uzak ?? 8, 0), yon = new THREE.Vector3(), gunR = new THREE.Vector3(), ortam = new THREE.Vector3(), _c = new THREE.Color();
  const y = gecis(YURU, { tDerinlik: derinlik, uTers: new THREE.Matrix4(), uKam: new THREE.Vector3(), uYon: yon, uGunR: gunR, uOrtam: ortam, uHava: hv }), y1 = gecis(YUMUSAT, { tK: a.texture, tDerinlik: derinlik, uAdim: new THREE.Vector2(1 / W, 0), uYU: YU }), y2 = gecis(YUMUSAT, { tK: b.texture, tDerinlik: derinlik, uAdim: new THREE.Vector2(0, 1 / H), uYU: YU });
  Object.assign(y.uniforms, isik, { uFaz: U.uFaz, uSuz: U.uSuz });
  const bas = gecis(BAS, { tK: a.texture, uGuc: 1 }, { transparent: true, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.SrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor });
  // toz: ışığın içinden geçerken parlayan zerreler.  Yerleri saatten çıkar, birikmez
  let toz = null;
  if (ayar.toz) {
    const n = ayar.toz.say ?? 500, P = new Float32Array(n * 3), T = new Float32Array(n * 3), r = (i, k) => { const s = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return s - Math.floor(s); };
    for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) { P[i * 3 + k] = r(i, k); T[i * 3 + k] = r(i, k + 7); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('tohum', new THREE.BufferAttribute(T, 3)); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 50);
    toz = new THREE.Points(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { ...isik, uAz: { value: new THREE.Vector3(...ayar.toz.az) }, uBoy: { value: new THREE.Vector3(...ayar.toz.cok).sub(new THREE.Vector3(...ayar.toz.az)) }, uSaat: { value: 0 }, uR: { value: new THREE.Vector3() }, uPx: { value: boy / 1920 } },
      vertexShader: `attribute vec3 tohum; uniform vec3 uAz, uBoy, uR; uniform float uSaat, uPx; varying vec3 vR, vP;
void main() { float t = uSaat; vec3 p = fract( position + ( vec3( 0.022, -0.012, 0.016 ) * ( 0.4 + tohum ) ) * t ); p = uAz + p * uBoy + 0.035 * sin( t * ( 0.35 + 0.6 * tohum.yzx ) + tohum * 40.0 );
  vec4 v = viewMatrix * vec4( p, 1.0 ); gl_Position = projectionMatrix * v; float s = ( 0.9 + 2.6 * tohum.x * tohum.x ) * uPx * 7.5 / max( - v.z, 0.4 ); gl_PointSize = max( s, 1.6 ); float ic = smoothstep( 0.0, 0.08, fract( position.y + tohum.y ) );
  vP = p; vR = uR * ( ( 0.35 + 0.65 * abs( sin( t * ( 0.8 + 2.0 * tohum.z ) + tohum.y * 30.0 ) ) ) * min( 1.0, s / 1.6 ) * ic ); }`,
      // gölge haritası köşe gölgelendiricisinden okununca D3D11'de kart düşüyor; ışıkta mı sorusu burada
      fragmentShader: `varying vec3 vR, vP; ${GUN} void main() { float r = length( gl_PointCoord - 0.5 ) * 2.0; gl_FragColor = vec4( vR * ( gun( vP ) * smoothstep( 1.0, 0.25, r ) ), 1.0 ); }` }));
    toz.frustumCulled = false; toz.renderOrder = 500;
  }
  return {
    toz,
    kur(I) { // çizimden önce: tozun ve havanın o anki değerleri
      const h = I.hava, g = h?.guc ?? 0; yon.set(...I.ana.yon).normalize(); _c.set(I.ana.renk); gunR.set(_c.r, _c.g, _c.b).multiplyScalar(I.ana.guc * (h?.gun ?? 1)); ortam.set(...(h?.ortam ?? [0, 0, 0])); hv.w = h?.saat ?? 0; bas.uniforms.uGuc.value = g;
      if (toz) { toz.visible = g > 0; toz.material.uniforms.uSaat.value = hv.w; toz.material.uniforms.uR.value.copy(gunR).multiplyScalar(g * (h?.toz ?? 1)); }
      return g > 0;
    },
    ciz(kamera, nereye) {
      YU.set(kamera.near, kamera.far); y.uniforms.uTers.value.multiplyMatrices(kamera.matrixWorld, kamera.projectionMatrixInverse); y.uniforms.uKam.value.copy(kamera.position); ekran.ciz(y, a); ekran.ciz(y1, b); ekran.ciz(y2, a); ekran.ciz(bas, nereye);
    },
  };
}
