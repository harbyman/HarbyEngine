// atolye.js: odaların atölyesi.  Döşenebilir dokular, PBR malzemeler, yapı taşları (kutu, torna, boru...), odanın kendi lambaları ve aynı malzemeli parçaları birleştiren bake.
//   const K = await makeKit({ renderer, AOU: ao, malzeme: ['oak', 'plasterW', 'brass'], pencere: false })      ao: sahneKur'a gelen değer; oda malzemesi köşe karartmasını ve gölge desenini ondan okur
//   K.M.oak  hazır malzeme      K.std({ color, roughness, ... }, çevre payı, karo boyu)  yeni malzeme      K.bx(en, boy, derin, malzeme, x, y, z, grup, gölge atar)      K.bake(grup)  tek parça hâli
//   malzeme  yazılmazsa hepsi kurulur (doku çizmek zaman alır)      pencere  true: ana ışık odaya yalnız SETU.uMoonW penceresinden girer      cevre  yansımaların gördüğü oda: [[en, boy, derin, x, y, z, r, g, b], ...]
//   setLight(i, { pos, col, i, range, seg?, dir?, cos? })  odanın küçük lambaları (14 yer; 0. lambanın gölgesi olabilir)
// Bir filmin sahnesinde gölge alan her malzeme buradan çıkmalı: düz three malzemesi çizim aşamasının gölge süzgecinde (uFaz) derlenmez.
// Lambalar three.js ışığı değildir: 14 analitik ışık, yalnız odanın malzemelerinde three'nin kendi GGX'iyle hesaplanır (oyuncular onları görmez).
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { normalDoku } from '../../4-cizim/dokular.js';
import { TAM } from '../../4-cizim/ayar.js';

export const PI = Math.PI,
  NL = 14;
export const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x)),
  lerp = (a, b, u) => a + (b - a) * u,
  sstep = (a, b, x) => {
    x = clamp((x - a) / (b - a));
    return x * x * (3 - 2 * x);
  };
export const hs = n => {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};
const HT = Float32Array.from({ length: 8192 }, (_, i) => hs(i + 0.37));
// tileable value noise: the lattice repeats every px, py cells
export function vn(x, y, px, py, seed = 0) {
  const xi = Math.floor(x),
    yi = Math.floor(y),
    fx = x - xi,
    fy = y - yi,
    u = fx * fx * (3 - 2 * fx),
    v = fy * fy * (3 - 2 * fy);
  const x0 = ((xi % px) + px) % px,
    x1 = (x0 + 1) % px,
    y0 = ((yi % py) + py) % py,
    y1 = (y0 + 1) % py,
    h = (a, b) => HT[(a * 1571 + b * 3119 + seed * 977) & 8191];
  return (h(x0, y0) * (1 - u) + h(x1, y0) * u) * (1 - v) + (h(x0, y1) * (1 - u) + h(x1, y1) * u) * v;
}
export function draw(w, h, fn, srgb = true, clampEdge = false) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  fn(c.getContext('2d', { willReadFrequently: true }), w, h);
  return tex(c, srgb, clampEdge);
}
export function tex(c, srgb = true, clampEdge = false) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.wrapS = t.wrapT = clampEdge ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}
export function pixels(w, h, fn, srgb = true) {
  return draw(
    w,
    h,
    c => {
      const im = c.createImageData(w, h),
        d = im.data;
      for (let y = 0, i = 0; y < h; y++)
        for (let x = 0; x < w; x++, i += 4) {
          const p = fn(x / w, y / h, x, y);
          d[i] = p[0];
          d[i + 1] = p[1];
          d[i + 2] = p[2];
          d[i + 3] = 255;
        }
      c.putImageData(im, 0, 0);
    },
    srgb,
  );
}
const mix3 = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];

// ---------------------------------------------------------------------------------------------------------------- the analytic practicals
export const SETU = {
  uSP: { value: Array.from({ length: NL }, () => new THREE.Vector3(0, -99, 0)) },
  uSC: { value: Array.from({ length: NL }, () => new THREE.Vector3()) },
  uSS: { value: Array.from({ length: NL }, () => new THREE.Vector3()) },
  uSD: { value: Array.from({ length: NL }, () => new THREE.Vector4(0, -1, 0, -2)) },
  uSR: { value: Array.from({ length: NL }, () => new THREE.Vector2(0, 0)) },
  uKeyK: { value: 1 },
  uAmbK: { value: 1 },
  uKeyFar: { value: 0.3 },
  uLSh: { value: null },
  uLShM: { value: new THREE.Matrix4() },
  uLShK: { value: 1 },
  uMoonD: { value: new THREE.Vector3(-0.35, 0.55, 0.76).normalize() },
  uMoonW: { value: new THREE.Vector4(-1.1, 0.6, 0.7, 2.6) },
  uMoonZ: { value: 3.6 },
  uBoyaK: { value: 0 }, // 0-1: odanın ışığı fırça basamağıyla iner
  uAsin: { value: 0 }, // 0-1: aşınmış köşe, kir, toz, parmak izi
  uIz: { value: Array.from({ length: 4 }, () => new THREE.Vector4(0, -99, 0, 0)) }, // bardak izleri: x, y, z, yarıçap
};
export function setLight(i, o) {
  // o: { pos (floor-local), col, i, range, seg?, dir?, cos? [outer, inner] }
  SETU.uSP.value[i].set(...o.pos);
  SETU.uSC.value[i].set(...o.col).multiplyScalar(o.i * PI);
  SETU.uSS.value[i].set(...(o.seg || [0, 0, 0]));
  if (o.dir) SETU.uSD.value[i].set(...new THREE.Vector3(...o.dir).normalize().toArray(), o.cos[0]);
  else SETU.uSD.value[i].set(0, -1, 0, -2);
  SETU.uSR.value[i].set(o.range, o.cos ? o.cos[1] : 0);
}
const ASIN_DECL = `
varying vec3 vKyer; varying vec3 vKyari; uniform float uAsin, uBoyaK; uniform vec4 uIz[ 4 ];
float dz3( vec3 p ) { p = fract( p * 0.3183099 + vec3( 0.71, 0.113, 0.419 ) ); p *= 17.0; return fract( p.x * p.y * p.z * ( p.x + p.y + p.z ) ); }
float gr3( vec3 x ) { vec3 i = floor( x ), f = fract( x ); f = f * f * ( 3.0 - 2.0 * f );
  return mix( mix( mix( dz3( i ), dz3( i + vec3( 1, 0, 0 ) ), f.x ), mix( dz3( i + vec3( 0, 1, 0 ) ), dz3( i + vec3( 1, 1, 0 ) ), f.x ), f.y ), mix( mix( dz3( i + vec3( 0, 0, 1 ) ), dz3( i + vec3( 1, 0, 1 ) ), f.x ), mix( dz3( i + vec3( 0, 1, 1 ) ), dz3( i + vec3( 1, 1, 1 ) ), f.x ), f.y ), f.z ); }
`;
// Yaşanmışlık.  Kutunun köşesine uzaklık bx'in yazdığı yerden okunur: köşe açılır, duvar dibi ve girinti kirlenir, yukarı bakan yüz toz tutar, cilada parmak izi kalır.
const ASIN_BODY = `
if ( uAsin > 0.0 ) { vec3 p = vSW + 7.0; float g1 = gr3( p * 3.7 ), g2 = gr3( p * 17.0 ), g3 = gr3( p * 71.0 ), ince = 1.0 - smoothstep( 0.002, 0.012, length( fwidth( vSW ) ) );
  float ken = 1.0; if ( vKyari.x > 0.0 ) { vec3 d = max( vKyari - abs( vKyer ), 0.0 ); float mn = min( d.x, min( d.y, d.z ) ), mx = max( d.x, max( d.y, d.z ) ); ken = d.x + d.y + d.z - mn - mx; }
  float ac = ( 1.0 - smoothstep( 0.001, 0.003 + 0.020 * g1 * g2, ken ) ) * smoothstep( 0.30, 0.55, g2 * 0.55 + g3 * 0.45 ) * uAsin;
  float ust = smoothstep( 0.75, 0.97, normalize( ( vec4( normalize( vNormal ), 0.0 ) * viewMatrix ).xyz ).y ), bosluk = 1.0 - texture2D( uAoTex, ( gl_FragCoord.xy - uAoVp.xy ) / uAoVp.zw ).r;
  float sizi = smoothstep( 0.52, 0.80, gr3( vec3( p.x * 15.0, p.y * 0.9, p.z * 15.0 ) ) ) * ( 1.0 - ust ) * step( ken, 2.0 ) * smoothstep( 0.5, 0.65, g1 );
  float kir = clamp( smoothstep( 0.50, 0.82, g1 * 0.65 + g2 * 0.35 ) * 0.55 + ( 1.0 - smoothstep( 0.02, 0.42 + 0.3 * g1, vSW.y ) ) * ( 1.0 - ust ) * 0.65 + bosluk * 0.5 + sizi * 0.35, 0.0, 1.0 ) * uAsin * ( 1.0 - metalnessFactor0 * 0.5 );
  diffuseColor.rgb *= mix( vec3( 1.0 ), vec3( 0.60, 0.51, 0.43 ), kir * 0.75 ); diffuseColor.rgb = mix( diffuseColor.rgb, diffuseColor.rgb * 1.7 + vec3( 0.075, 0.062, 0.045 ), ac * 0.8 );
  float tz = ust * ( 0.35 + 0.65 * smoothstep( 0.35, 0.75, g1 * 0.5 + g3 * 0.5 ) ) * step( 0.2, vSW.y ) * uAsin; diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.40, 0.34, 0.27 ), tz * 0.20 );
  float iz = 0.0; for ( int i = 0; i < 4; i ++ ) { if ( uIz[ i ].w <= 0.0 || abs( vSW.y - uIz[ i ].y ) > 0.012 ) continue; vec2 e = vSW.xz - uIz[ i ].xz; float r = length( e ) - uIz[ i ].w; iz = max( iz, ( 1.0 - smoothstep( 0.0012, 0.0045, abs( r ) ) ) * ( 0.35 + 0.65 * smoothstep( 0.3, 0.6, gr3( vec3( e * 34.0, float( i ) ) ) ) ) + ( 1.0 - smoothstep( -0.004, 0.0, r ) ) * 0.14 ); }
  diffuseColor.rgb *= mix( vec3( 1.0 ), vec3( 0.36, 0.27, 0.20 ), iz * uAsin ); asinPuruz = ( ( g1 - 0.5 ) * 0.30 + ( g2 - 0.5 ) * 0.22 * ince + ac * 0.15 + tz * 0.25 + kir * 0.12 - iz * 0.15 ) * uAsin; }
`;
// Boyalı oda: ışığın parlaklığı logaritmada basamağa iner, basamağın kenarı fırça lekesiyle kırılır; koyuda renk doyar.
const BOYA_BODY = `
if ( uBoyaK > 0.0 ) { vec3 al2 = max( diffuseColor.rgb, vec3( 0.02 ) ); float ll = max( dot( outgoingLight / al2, vec3( 0.3, 0.5, 0.2 ) ), 1e-3 ); vec3 q = vSW + 3.0;
  float f1 = gr3( q * vec3( 9.0, 26.0, 9.0 ) ), f2 = gr3( q * 5.0 + 9.0 ), f3 = gr3( q * vec3( 40.0, 110.0, 40.0 ) ), z = log2( ll ) * 1.15 + ( f1 * 0.45 + f2 * 0.40 + f3 * 0.15 - 0.5 ) * 0.85, fz = fract( z ), bs = floor( z ) + smoothstep( 0.36, 0.64, fz );
  float k = exp2( ( bs - 0.0 ) / 1.15 ) / ll; vec3 y = outgoingLight * k; float ly = dot( y, vec3( 0.3, 0.5, 0.2 ) ); y = max( mix( vec3( ly ), y, 1.0 + 0.22 * ( 1.0 - smoothstep( 0.05, 0.5, ll ) ) ), 0.0 ); y *= mix( vec3( 0.93, 0.96, 1.05 ), vec3( 1.07, 1.02, 0.94 ), f2 ); outgoingLight = mix( outgoingLight, y, uBoyaK ); }
`;
const PL_DECL = `
varying vec3 vSW;
uniform sampler2D uAoTex; uniform vec4 uAoVp; uniform float uAoK; uniform vec2 uFaz; uniform vec4 uSuz;      // uFaz, uSuz: gölge süzgecinin dönüşü ve örnek sayıları (golge.js yaması da bunları okur)
uniform vec3 uSP[ ${NL} ]; uniform vec3 uSC[ ${NL} ]; uniform vec3 uSS[ ${NL} ]; uniform vec4 uSD[ ${NL} ]; uniform vec2 uSR[ ${NL} ]; uniform float uKeyK; uniform float uAmbK; uniform float uKeyFar;
uniform sampler2D uLSh; uniform mat4 uLShM; uniform float uLShK; uniform vec3 uMoonD; uniform vec4 uMoonW; uniform float uMoonZ;
float lampShadow( vec3 p ) {
  vec4 q = uLShM * vec4( p, 1.0 ); if ( q.w <= 0.02 ) return 1.0; vec3 s = q.xyz / q.w * 0.5 + 0.5; if ( s.x < 0.0 || s.x > 1.0 || s.y < 0.0 || s.y > 1.0 || s.z > 1.0 ) return 1.0;
  float r = 0.0, a = uFaz.x + 6.2831 * fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) );
  for ( int k = 0; k < ${TAM[1]}; k ++ ) { if ( float( k ) >= uSuz.y ) break; float f = ( float( k ) + uFaz.y ) / uSuz.y, an = a + float( k ) * 2.39996; vec2 o = vec2( cos( an ), sin( an ) ) * sqrt( f ) * 0.011; r += step( s.z - 0.0012, textureLod( uLSh, s.xy + o, 0.0 ).r ); }
  float e = smoothstep( 0.0, 0.06, min( min( s.x, 1.0 - s.x ), min( s.y, 1.0 - s.y ) ) );
  return mix( 1.0, r / uSuz.y, uLShK * e );
}
// the key light comes only through the window: the ray back toward it has to cross the glass, not a wall or a bar
float moonWin( vec3 p ) {
  float t = ( uMoonZ - p.z ) / uMoonD.z; if ( t <= 0.0 ) return 0.0; vec3 q = p + uMoonD * t; vec2 w = vec2( q.x, q.y ); float s = 0.045 + 0.018 * t;
  float a = smoothstep( uMoonW.x - s, uMoonW.x + s, w.x ) * ( 1.0 - smoothstep( uMoonW.y - s, uMoonW.y + s, w.x ) ) * smoothstep( uMoonW.z - s, uMoonW.z + s, w.y ) * ( 1.0 - smoothstep( uMoonW.w - s, uMoonW.w + s, w.y ) );
  float bx = abs( fract( ( w.x - uMoonW.x ) / ( ( uMoonW.y - uMoonW.x ) / 3.0 ) + 0.5 ) - 0.5 ) * ( uMoonW.y - uMoonW.x ) / 3.0; float by = abs( w.y - mix( uMoonW.z, uMoonW.w, 0.62 ) );
  return a * mix( 0.25, 1.0, smoothstep( 0.0, 0.03 + s * 0.8, bx ) ) * mix( 0.25, 1.0, smoothstep( 0.0, 0.03 + s * 0.8, by ) );
}
`;
const PL_BODY = `
{
  vec3 sP = vSW;      // sF: ISIKLAR'da
  // the actors' key falls off with depth (a plain directional light would flatten the back wall)
  reflectedLight.directDiffuse *= sF; reflectedLight.directSpecular *= sF;
  reflectedLight.indirectDiffuse *= uAmbK; reflectedLight.indirectSpecular *= uAmbK;
  for ( int i = 0; i < ${NL}; i ++ ) {
    int j = i; float rg = uSR[ j ].x; if ( rg <= 0.0 ) continue;
    vec3 sS = uSS[ j ], sC = uSP[ j ]; float s2 = dot( sS, sS );
    if ( s2 > 0.0 ) sC += sS * clamp( dot( sP - sC, sS ) / s2, -1.0, 1.0 );
    vec3 sL = sC - sP; float d2 = dot( sL, sL ), sd = sqrt( d2 ); if ( sd > rg ) continue;
    sL /= max( sd, 1e-4 );
    float w = 1.0 - pow( sd / rg, 4.0 ), at = w * w / ( 0.03 + d2 );
    if ( uSD[ j ].w > -1.5 ) {
      at *= smoothstep( uSD[ j ].w, uSR[ j ].y, dot( -sL, uSD[ j ].xyz ) );
    }
    if ( at < 1e-4 ) continue;
    IncidentLight sI; sI.direction = normalize( ( viewMatrix * vec4( sL, 0.0 ) ).xyz ); sI.visible = true;
    #ifndef USE_CLEARCOAT
      if ( dot( geometryNormal, sI.direction ) <= 0.0 ) continue;      // yüzeyin arkasındaki ışık: sonucu zaten sıfır
    #endif
    if ( i == 0 ) { at *= lampShadow( sP ); if ( at < 1e-4 ) continue; }
    sI.color = uSC[ j ] * at;
    RE_Direct( sI, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
  }
  float ssao = mix( 1.0, texture2D( uAoTex, ( gl_FragCoord.xy - uAoVp.xy ) / uAoVp.zw ).r, uAoK );
  reflectedLight.indirectDiffuse *= ssao; reflectedLight.indirectSpecular *= ssao; reflectedLight.directDiffuse *= mix( 1.0, ssao, 0.7 ); reflectedLight.directSpecular *= mix( 1.0, ssao, 0.5 );
  reflectedLight.indirectDiffuse += vec3( 0.0016, 0.0015, 0.0019 );        // never a dead black block
}
`;

// Pencereden gelen ışığın düşmediği yerde (sF = 0) ana ışık ve çok örnekli gölgesi hiç hesaplanmaz; sonuç aynı, çünkü PL_BODY zaten sıfırla çarpıyor.  Cilalı yüzeyin ikinci parlaması çarpılmadığı için onda hesap sürer.
const ISIKLAR = (() => {
  const c = THREE.ShaderChunk.lights_fragment_begin,
    a = '#if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )',
    i = c.indexOf(a),
    j = c.indexOf('#endif', c.indexOf('#pragma unroll_loop_end', i));
  if (i < 0 || j < 0) throw new Error("three'nin ışık döngüsü değişmiş; ışık yamasının yeri yok");
  return (
    'float sF = uKeyK * moonWin( vSW );\n' +
    c.slice(0, i + a.length) +
    '\n#ifndef USE_CLEARCOAT\nif ( sF > 0.0 )\n#endif\n{\n' +
    c.slice(i + a.length, j) +
    '\n}\n' +
    c.slice(j)
  );
})();

// yansımaların gördüğü oda; yazılmazsa akşam lambalı bir çalışma odası
const CEVRE = [
  [12, 0.1, 12, 0, 3.6, 0, 0.1, 0.075, 0.055],
  [12, 0.1, 12, 0, -1.4, 0, 0.13, 0.085, 0.055],
  [0.1, 6, 12, 5, 1, 0, 0.2, 0.14, 0.1],
  [0.1, 6, 12, -5, 1, 0, 0.12, 0.12, 0.15],
  [12, 6, 0.1, 0, 1, -5, 0.17, 0.12, 0.09],
  [12, 6, 0.1, 0, 1, 6, 0.1, 0.085, 0.08],
  ...[-1.4, 0, 1.4].map(x => [0.45, 0.35, 0.45, x, 2.6, -0.4, 9.0, 5.9, 3.2]),
  [1.6, 1.9, 0.1, -1.7, 2.7, 5.2, 4.2, 3.6, 2.9],
  [1.5, 2.4, 0.1, 2.6, 1.4, -4.8, 0.75, 1.0, 1.5],
  [0.1, 1.6, 4.0, -4.9, 1.6, -1.0, 0.35, 0.5, 0.75],
  [0.5, 0.6, 0.5, 4.6, 0.9, 0.6, 5, 3.2, 1.7],
  [2.4, 0.08, 0.1, 0, 2.4, -4.8, 3.0, 0.5, 0.2],
];
const tembel = f => {
  let v;
  return () => (v ??= f());
};

export async function makeKit({ renderer, AOU, malzeme = null, pencere = true, cevre = CEVRE } = {}) {
  const acik = t => (pencere ? t : t.replace('moonWin( sP )', '1.0').replace('moonWin( vSW )', '1.0')); // penceresiz oda: ana ışık her yere düşer
  const AO = AOU || {
    uAoTex: { value: null },
    uAoVp: { value: new THREE.Vector4(0, 0, 1, 1) },
    uAoK: { value: 0 },
    uFaz: { value: new THREE.Vector2(0, 0.5) },
    uSuz: { value: new THREE.Vector4(...TAM) },
  };
  const N = Object.fromEntries(
    await Promise.all(
      ['n_wood', 'n_plaster', 'n_weave', 'n_leather', 'n_twill', 'n_velvet', 'n_brushed'].map(async k => [k.slice(2), await normalDoku(k)]),
    ),
  );
  // ---- image-based ambient: the default room
  let ENV = null;
  if (renderer) {
    const es = new THREE.Scene(),
      eb = (w, h, d, x, y, z, r, g, b) => {
        const m = new THREE.Mesh(
          new THREE.BoxGeometry(w, h, d),
          new THREE.MeshBasicMaterial({ color: new THREE.Color(r, g, b), side: THREE.DoubleSide }),
        );
        m.position.set(x, y, z);
        es.add(m);
      };
    for (const c of cevre) eb(...c);
    const pm = new THREE.PMREMGenerator(renderer);
    ENV = pm.fromScene(es, 0.035, 0.1, 40).texture;
    pm.dispose();
  }
  function patch(m, envI = 0.6, extra = null) {
    m.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, AO, SETU, extra ? extra.uniforms : {});
      sh.vertexShader =
        'varying vec3 vSW; attribute vec3 kyer, kyari; varying vec3 vKyer, vKyari;\n' +
        ((extra && extra.vDecl) || '') +
        sh.vertexShader.replace(
          '#include <project_vertex>',
          ((extra && extra.vBody) || '') + '#include <project_vertex>\n vKyer = kyer; vKyari = kyari; vSW = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;',
        );
      sh.fragmentShader =
        PL_DECL +
        ASIN_DECL +
        ((extra && extra.fDecl) || '') +
        sh.fragmentShader
          .replace('#include <roughnessmap_fragment>', 'float asinPuruz = 0.0, metalnessFactor0 = metalness;' + ASIN_BODY + '#include <roughnessmap_fragment>\n roughnessFactor = clamp( roughnessFactor + asinPuruz, 0.04, 1.0 );')
          .replace('#include <lights_fragment_begin>', acik(ISIKLAR))
          .replace('#include <aomap_fragment>', '#include <aomap_fragment>' + acik(PL_BODY) + ((extra && extra.fBody) || ''))
          .replace('#include <opaque_fragment>', BOYA_BODY + '#include <opaque_fragment>')
          .replace('#include <dithering_fragment>', '#include <dithering_fragment>\n if ( uBoyaK > 0.0 ) gl_FragColor.a = 0.0;')
          .replace(
            '#include <dithering_fragment>',
            '#include <dithering_fragment>\n if ( any( isnan( gl_FragColor.rgb ) ) || any( isinf( gl_FragColor.rgb ) ) ) gl_FragColor.rgb = vec3( 0.0 ); gl_FragColor.rgb = min( gl_FragColor.rgb, vec3( 40.0 ) );',
          );
    };
    m.customProgramCacheKey = () => 'oda' + (pencere ? '' : ' penceresiz') + (extra ? extra.key : '');
    if (ENV) {
      m.envMap = ENV;
      m.envMapIntensity = envI;
    }
    return m;
  }
  const v2 = (a, b = a) => new THREE.Vector2(a, b);
  const std = (o = {}, envI = 0.6, tile = 1, extra = null) => {
    const m = patch(new THREE.MeshStandardMaterial({ roughness: 0.85, metalness: 0, ...o }), envI, extra);
    m.userData.tile = tile;
    return m;
  };
  const phys = (o = {}, envI = 0.8, tile = 1, extra = null) => {
    const m = patch(new THREE.MeshPhysicalMaterial({ roughness: 0.5, metalness: 0, ...o }), envI, extra);
    m.userData.tile = tile;
    return m;
  };
  const nrep = (t, r) => {
    const c = t.clone();
    c.repeat.set(r, r);
    c.needsUpdate = true;
    return c;
  };

  // ---------------------------------------------------------------------------------------------------------------- textures
  // walnut: growth arcs warped along the grain (u), dark late wood, streaks, pores.  g(u, v) -> [tone 0..1, pore]
  const walnutF = (u, v) => {
    const w = vn(u * 2, v * 5, 2, 5, 1) * 1.0 + vn(u * 4, v * 17, 4, 17, 2) * 0.28,
      r = v * 17 + w * 1.9,
      f = r - Math.floor(r),
      g = Math.pow(f, 2.6) * (1 - sstep(0.88, 1.0, f)) * (0.35 + 0.85 * vn(u * 3, v * 11, 3, 11, 3));
    const st = vn(u * 5, v * 150, 5, 150, 4),
      fi = vn(u * 24, v * 400, 24, 400, 5),
      big = vn(u * 2, v * 3, 2, 3, 6),
      pore = vn(u * 70, v * 512, 70, 512, 7) > 0.88 ? 1 : 0;
    return [clamp(0.6 + 0.34 * (big - 0.5) - 0.44 * g + 0.3 * (st - 0.5) + 0.16 * (fi - 0.5) - 0.16 * pore), pore];
  };
  const walnutT = tembel(() =>
    pixels(1024, 1024, (u, v) => {
      const [k] = walnutF(u, v),
        c = k < 0.5 ? mix3([44, 28, 19], [96, 65, 43], k * 2) : mix3([96, 65, 43], [152, 110, 75], k * 2 - 1);
      return c;
    }),
  );
  const walnutR = tembel(() =>
    pixels(
      512,
      512,
      (u, v) => {
        const [k, p] = walnutF(u, v),
          g = 255 * clamp(0.92 - 0.25 * k + 0.2 * p);
        return [g, g, g];
      },
      false,
    ),
  );
  // oak herringbone: 78 mm staves, 5:1, one 10 x 10 cell tile = 0.78 m
  const HK = 5,
    herring = (u, v) => {
      const n = HK * 2,
        x = u * n,
        y = v * n,
        cx = Math.floor(x),
        cy = Math.floor(y),
        d = (((cx - cy) % n) + n) % n;
      if (d < HK) return { id: ((cx - d + n) % n) * 31 + cy * 7, al: (x - (cx - d)) / HK, ac: y - cy, h: 1 };
      const e = n - 1 - d;
      return { id: cx * 53 + ((cy - e + n) % n) * 11 + 500, al: (y - (cy - e)) / HK, ac: x - cx, h: 0 };
    };
  const oakT = tembel(() =>
    pixels(1024, 1024, (u, v) => {
      const p = herring(u, v),
        s = hs(p.id),
        s2 = hs(p.id + 91),
        gr = vn(p.al * 5 + s * 40, p.ac * 9 + s2 * 30, 64, 64, 8),
        fi = vn(p.al * 9 + s * 50, p.ac * 46, 128, 64, 9),
        ca = Math.abs(((((p.ac * 3.2 + Math.sin(p.al * 3 + s * 9) * 0.55 + gr * 0.9) % 1) + 1) % 1) - 0.5) * 2;
      let k = 0.46 + 0.34 * (s - 0.5) + 0.22 * (gr - 0.5) + 0.2 * (fi - 0.5) - 0.12 * Math.pow(ca, 6);
      const e = Math.min(p.ac, 1 - p.ac, p.al * HK, (1 - p.al) * HK);
      let c = mix3([72, 47, 29], [164, 119, 77], clamp(k));
      if (e < 0.022) c = mix3([26, 15, 9], c, clamp(e / 0.022) * 0.6);
      return c;
    }),
  );
  const oakR = tembel(() =>
    pixels(
      512,
      512,
      (u, v) => {
        const p = herring(u, v),
          e = Math.min(p.ac, 1 - p.ac, p.al * HK, (1 - p.al) * HK),
          g = e < 0.02 ? 240 : 128 + 60 * vn(u * 24, v * 24, 24, 24, 11) + 34 * hs(p.id + 5);
        return [g, g, g];
      },
      false,
    ),
  );
  // heathered wool felt
  const feltT = tembel(() =>
    pixels(512, 512, (u, v) => {
      const g =
        200 +
        60 * (vn(u * 190, v * 190, 190, 190, 12) - 0.5) +
        44 * (vn(u * 40, v * 90, 40, 90, 13) - 0.5) +
        26 * (vn(u * 6, v * 6, 6, 6, 14) - 0.5);
      return [g, g, g];
    }),
  );
  const plasterT = tembel(() =>
    pixels(512, 512, (u, v) => {
      const g =
        214 +
        44 * (vn(u * 5, v * 5, 5, 5, 15) - 0.5) +
        30 * (vn(u * 17, v * 17, 17, 17, 16) - 0.5) +
        14 * (vn(u * 120, v * 120, 120, 120, 17) - 0.5);
      return [g, g, g];
    }),
  );
  const concreteT = tembel(() =>
    pixels(1024, 1024, (u, v) => {
      const g =
        128 +
        46 * (vn(u * 7, v * 7, 7, 7, 18) - 0.5) +
        44 * (vn(u * 40, v * 40, 40, 40, 19) - 0.5) +
        50 * (vn(u * 300, v * 300, 300, 300, 20) - 0.5);
      return [g * 1.03, g, g * 0.95];
    }),
  );

  // ---------------------------------------------------------------------------------------------------------------- materials (tile = metres per texture tile)
  const TABLO = {
    walnut: () =>
      std({ map: walnutT(), roughnessMap: walnutR(), roughness: 0.55, normalMap: nrep(N.wood, 2), normalScale: v2(0.16) }, 0.75, 0.9),
    walnutTop: () =>
      phys(
        {
          map: walnutT(),
          roughnessMap: walnutR(),
          roughness: 0.5,
          normalMap: nrep(N.wood, 2),
          normalScale: v2(0.1),
          clearcoat: 0.35,
          clearcoatRoughness: 0.28,
        },
        0.85,
        1.05,
      ), // half matt lacquer
    walnutD: () =>
      std(
        { map: walnutT(), color: 0x8a7a70, roughnessMap: walnutR(), roughness: 0.62, normalMap: nrep(N.wood, 2), normalScale: v2(0.22) },
        0.55,
        0.9,
      ),
    slat: () => std({ map: walnutT(), color: 0xe6d6c8, roughness: 0.52, normalMap: nrep(N.wood, 2), normalScale: v2(0.2) }, 0.6, 0.8),
    oak: () => std({ map: oakT(), roughnessMap: oakR(), roughness: 0.72, normalMap: nrep(N.wood, 3), normalScale: v2(0.1) }, 0.7, 0.78),
    oakGloss: () =>
      std(
        { map: oakT(), color: 0xd8cabb, roughnessMap: oakR(), roughness: 0.42, normalMap: nrep(N.wood, 3), normalScale: v2(0.05) },
        1.0,
        0.78,
      ),
    plaster: () =>
      std({ map: plasterT(), color: 0x5a4f48, roughness: 0.94, normalMap: nrep(N.plaster, 1.6), normalScale: v2(0.35) }, 0.35, 1.3),
    plasterW: () =>
      std({ map: plasterT(), color: 0xb9a893, roughness: 0.9, normalMap: nrep(N.plaster, 1.6), normalScale: v2(0.2) }, 0.45, 1.3),
    ceilUp: () => std({ map: concreteT(), color: 0x59524c, roughness: 0.95 }, 0.2, 1.4),
    ceilDown: () => std({ color: 0xb6a894, roughness: 0.9, normalMap: nrep(N.plaster, 1.6), normalScale: v2(0.1) }, 0.4, 1.3),
    felt: () => std({ map: feltT(), color: 0x5c5450, roughness: 0.98, normalMap: nrep(N.weave, 4), normalScale: v2(0.55) }, 0.28, 0.5),
    feltD: () => std({ map: feltT(), color: 0x393432, roughness: 0.98, normalMap: nrep(N.weave, 4), normalScale: v2(0.55) }, 0.28, 0.5),
    feltC: () => std({ map: feltT(), color: 0x86603f, roughness: 0.98, normalMap: nrep(N.weave, 4), normalScale: v2(0.55) }, 0.28, 0.5),
    feltL: () => std({ color: 0xb5aa9d, roughness: 0.95, normalMap: nrep(N.twill, 5), normalScale: v2(0.45) }, 0.4, 0.5),
    void: () => std({ color: 0x14100e, roughness: 1 }, 0.08),
    brass: () => std({ color: 0xc99a52, roughness: 0.3, metalness: 1, normalMap: nrep(N.brushed, 1), normalScale: v2(0.12) }, 1.0, 0.3),
    iron: () => std({ color: 0x26241f, roughness: 0.46, metalness: 0.85 }, 0.8),
    black: () => std({ color: 0x141415, roughness: 0.42, metalness: 0.35 }, 0.75),
    blackM: () => std({ color: 0x1c1b1c, roughness: 0.75, normalMap: nrep(N.plaster, 4), normalScale: v2(0.2) }, 0.5, 0.3),
    foam: () => std({ color: 0x1d1b1b, roughness: 1, normalMap: nrep(N.leather, 3), normalScale: v2(1.1) }, 0.35, 0.12),
    steel: () => std({ color: 0xa4a7ad, roughness: 0.36, metalness: 1 }, 1.0),
    rubber: () => std({ color: 0x19181a, roughness: 0.66 }, 0.5),
    leather: () => std({ color: 0x5f3b26, roughness: 0.44, normalMap: nrep(N.leather, 4), normalScale: v2(0.35) }, 0.75, 0.5),
    leatherD: () => std({ color: 0x2a2320, roughness: 0.55, normalMap: nrep(N.leather, 4), normalScale: v2(0.35) }, 0.7, 0.4),
    pad: () => std({ map: feltT(), color: 0x3b3431, roughness: 0.88, normalMap: nrep(N.twill, 5), normalScale: v2(0.4) }, 0.4, 0.4),
    stitch: () => std({ color: 0xb98c58, roughness: 0.8 }, 0.4),
    paper: () => std({ color: 0xf0eadb, roughness: 0.92, side: THREE.DoubleSide }, 0.35),
    ceramic: () => std({ color: 0xeee6d8, roughness: 0.2 }, 0.9),
    ceramicT: () => std({ color: 0x2f6a68, roughness: 0.28 }, 0.8),
    clay: () => std({ color: 0xa75c36, roughness: 0.85, normalMap: nrep(N.plaster, 2), normalScale: v2(0.3) }, 0.4, 0.4),
    leaf: () => std({ color: 0x3d6a2c, roughness: 0.52, side: THREE.DoubleSide }, 0.55),
    leafD: () => std({ color: 0x24492a, roughness: 0.45, side: THREE.DoubleSide }, 0.6),
    gold: () => std({ color: 0xe0b050, roughness: 0.22, metalness: 1 }, 1.1),
    kurk: () => std({ color: 0x6d4b36, roughness: 0.9, normalMap: nrep(N.velvet, 2), normalScale: v2(0.6) }, 0.4, 0.2),
    kurkKoyu: () => std({ color: 0x3c2417, roughness: 0.7 }, 0.5),
    turuncu: () => std({ color: 0xe8822a, roughness: 0.5 }, 0.6),
    robot: () => std({ color: 0xd9d2c4, roughness: 0.35, metalness: 0.1 }, 0.8),
    red: () => std({ color: 0xa8281c, roughness: 0.5 }, 0.6),
    teal: () => std({ color: 0x1f5a5c, roughness: 0.6 }, 0.5),
    cableR: () => std({ color: 0xb3372a, roughness: 0.55 }, 0.5),
    cableB: () => std({ color: 0x2f5fa8, roughness: 0.55 }, 0.5),
    cableY: () => std({ color: 0xd9a52c, roughness: 0.55 }, 0.5),
    cableG: () => std({ color: 0x3f8a4a, roughness: 0.55 }, 0.5),
    cableW: () => std({ color: 0xd8d4ca, roughness: 0.6 }, 0.5),
    copper: () => std({ color: 0xa8623c, roughness: 0.42, metalness: 1 }, 1.0),
    pvc: () => std({ color: 0x9b9a94, roughness: 0.5 }, 0.6),
    rust: () => std({ color: 0x6f3a22, roughness: 0.85, metalness: 0.3 }, 0.5),
  };
  const M = {};
  for (const ad of malzeme || Object.keys(TABLO)) {
    if (!TABLO[ad]) throw new Error('atölyede böyle bir malzeme yok: ' + ad);
    M[ad] = TABLO[ad]();
  }
  for (const ad of ['oak', 'oakGloss']) if (M[ad]) M[ad].userData.rot = PI / 4;

  // ---------------------------------------------------------------------------------------------------------------- builders
  // box-project the uvs in metres: u runs along the longest side (the grain), every piece at its own place in the tile
  let uvSeed = 1;
  function uvBox(g, tile = 1, dims = null, rot = 0) {
    const P = g.attributes.position,
      Nn = g.attributes.normal,
      uv = new Float32Array(P.count * 2),
      o1 = hs(uvSeed * 3.1),
      o2 = hs(uvSeed++ * 7.7);
    g.computeBoundingBox();
    const s = dims || g.boundingBox.getSize(new THREE.Vector3()).toArray(),
      lo = s.indexOf(Math.max(...s)),
      cr = Math.cos(rot),
      sr = Math.sin(rot);
    for (let i = 0; i < P.count; i++) {
      const p = [P.getX(i), P.getY(i), P.getZ(i)],
        n = [Math.abs(Nn.getX(i)), Math.abs(Nn.getY(i)), Math.abs(Nn.getZ(i))],
        ax = n.indexOf(Math.max(...n)),
        r = [0, 1, 2].filter(a => a !== ax);
      let a = r.includes(lo) ? lo : s[r[0]] >= s[r[1]] ? r[0] : r[1],
        b = r[0] === a ? r[1] : r[0];
      const x = p[a] / tile,
        y = p[b] / tile;
      uv[i * 2] = x * cr - y * sr + (rot ? 0 : o1);
      uv[i * 2 + 1] = x * sr + y * cr + (rot ? 0 : o2);
    }
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    return g;
  }
  // kutunun kendi ölçüsü köşelere yazılır: aşınma köşeye uzaklığı buradan bilir
  const koseYaz = (olcu, g) => {
    const n = g.attributes.position.count,
      Y = new Float32Array(n * 3);
    for (let i = 0; i < n * 3; i++) Y[i] = olcu[i % 3] / 2;
    g.setAttribute('kyer', new THREE.BufferAttribute(new Float32Array(g.attributes.position.array), 3));
    g.setAttribute('kyari', new THREE.BufferAttribute(Y, 3));
    return g;
  };
  const put = (mesh, x, y, z, parent, cast = true, recv = true) => {
    mesh.position.set(x, y, z);
    mesh.castShadow = cast;
    mesh.receiveShadow = recv;
    if (parent) parent.add(mesh);
    return mesh;
  };
  const bx = (w, h, d, mat, x, y, z, parent, cast = false, r = 0.006, seg = 1) =>
    put(
      new THREE.Mesh(
        koseYaz([w, h, d], uvBox(
          r > 0 && Math.min(w, h, d) > 2.2 * r ? new RoundedBoxGeometry(w, h, d, seg, r) : new THREE.BoxGeometry(w, h, d),
          mat.userData.tile || 1,
          [w, h, d],
          mat.userData.rot || 0,
        )),
        mat,
      ),
      x,
      y,
      z,
      parent,
      cast,
    );
  const cyl = (r0, r1, h, mat, x, y, z, parent, seg = 20, cast = false) =>
    put(new THREE.Mesh(new THREE.CylinderGeometry(r0, r1, h, seg), mat), x, y, z, parent, cast);
  const lathe = (pts, mat, x, y, z, parent, seg = 32, cast = false) =>
    put(
      new THREE.Mesh(
        new THREE.LatheGeometry(
          pts.map(p => new THREE.Vector2(p[0], p[1])),
          seg,
        ),
        mat,
      ),
      x,
      y,
      z,
      parent,
      cast,
    );
  const ball = (r, mat, x, y, z, parent, s = [1, 1, 1], seg = 16) => {
    const m = put(new THREE.Mesh(new THREE.SphereGeometry(r, seg, Math.round(seg * 0.7)), mat), x, y, z, parent, false);
    m.scale.set(...s);
    return m;
  };
  const tube = (pts, r, mat, parent, seg = 40, rs = 7, closed = false) =>
    put(
      new THREE.Mesh(
        new THREE.TubeGeometry(
          new THREE.CatmullRomCurve3(
            pts.map(p => new THREE.Vector3(...p)),
            closed,
          ),
          seg,
          r,
          rs,
          closed,
        ),
        mat,
      ),
      0,
      0,
      0,
      parent,
      false,
    );
  const plane = (w, h, mat, x, y, z, ry, parent, rx = 0, seg = [1, 1]) => {
    const m = put(new THREE.Mesh(new THREE.PlaneGeometry(w, h, ...seg), mat), x, y, z, parent, false);
    m.rotation.set(rx, ry, 0, 'YXZ');
    return m;
  };
  const grp = (parent, x = 0, y = 0, z = 0, ry = 0) => {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.rotation.y = ry;
    if (parent) parent.add(g);
    return g;
  };
  // bake: every mesh under src -> one mesh per (material, casts a shadow).  src itself is thrown away.
  function bake(src) {
    src.updateMatrixWorld(true);
    const inv = src.matrixWorld.clone().invert(),
      B = new Map(),
      out = new THREE.Group(),
      m4 = new THREE.Matrix4(),
      n3 = new THREE.Matrix3(),
      v = new THREE.Vector3();
    src.traverse(o => {
      if (!o.isMesh) return;
      const k = o.material.uuid + (o.castShadow ? 'c' : '');
      if (!B.has(k)) B.set(k, { mat: o.material, cast: o.castShadow, l: [] });
      B.get(k).l.push(o);
    });
    for (const { mat, cast, l } of B.values()) {
      let nv = 0,
        ni = 0;
      for (const o of l) {
        nv += o.geometry.attributes.position.count;
        ni += o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count;
      }
      const P = new Float32Array(nv * 3),
        Nn = new Float32Array(nv * 3),
        UV = new Float32Array(nv * 2),
        KY = new Float32Array(nv * 3),
        KR = new Float32Array(nv * 3),
        I = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni);
      let a = 0,
        b = 0;
      for (const o of l) {
        const g = o.geometry,
          p = g.attributes.position,
          n = g.attributes.normal,
          u = g.attributes.uv,
          ky = g.attributes.kyer,
          kr = g.attributes.kyari;
        m4.multiplyMatrices(inv, o.matrixWorld);
        n3.getNormalMatrix(m4);
        const flip = m4.determinant() < 0,
          a0 = a;
        for (let i = 0; i < p.count; i++, a++) {
          v.fromBufferAttribute(p, i).applyMatrix4(m4);
          P[a * 3] = v.x;
          P[a * 3 + 1] = v.y;
          P[a * 3 + 2] = v.z;
          v.fromBufferAttribute(n, i).applyMatrix3(n3).normalize();
          Nn[a * 3] = v.x;
          Nn[a * 3 + 1] = v.y;
          Nn[a * 3 + 2] = v.z;
          if (ky)
            for (let q = 0; q < 3; q++) {
              KY[a * 3 + q] = ky.array[i * 3 + q];
              KR[a * 3 + q] = kr.array[i * 3 + q];
            }
          if (u) {
            UV[a * 2] = u.getX(i);
            UV[a * 2 + 1] = u.getY(i);
          }
        }
        const ic = g.index ? g.index.count : p.count,
          at = i => a0 + (g.index ? g.index.getX(i) : i);
        for (let i = 0; i < ic; i += 3) {
          I[b++] = at(i);
          I[b++] = at(flip ? i + 2 : i + 1);
          I[b++] = at(flip ? i + 1 : i + 2);
        }
      }
      const G = new THREE.BufferGeometry();
      G.setAttribute('position', new THREE.BufferAttribute(P, 3));
      G.setAttribute('normal', new THREE.BufferAttribute(Nn, 3));
      G.setAttribute('uv', new THREE.BufferAttribute(UV, 2));
      G.setAttribute('kyer', new THREE.BufferAttribute(KY, 3));
      G.setAttribute('kyari', new THREE.BufferAttribute(KR, 3));
      G.setIndex(new THREE.BufferAttribute(I, 1));
      const m = new THREE.Mesh(G, mat);
      m.castShadow = cast;
      m.receiveShadow = !mat.transparent;
      out.add(m);
    }
    const seen = new Set();
    src.traverse(o => {
      if (o.isMesh && !seen.has(o.geometry)) {
        seen.add(o.geometry);
        o.geometry.dispose();
      }
    });
    return out;
  }
  return { M, N, ENV, std, phys, patch, nrep, v2, put, bx, cyl, lathe, ball, tube, plane, grp, bake, uvBox };
}
