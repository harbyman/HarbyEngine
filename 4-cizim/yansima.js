// yansima.js: parlak kumaşın, metalin ve vizör camının yansıttığı stüdyo.  Filmin kendi ışıkları beş ışık şeridi olur: ana, iki kenar, ön dolgu, öndeki geniş panel.
// Şeritler oyuncu başına küçük bir sekizyüzlü haritaya (64x64, üç yumuşaklık alt alta) çizilir; ışık değişmedikçe yeniden çizilmez.  Böyle malzemesi olmayan oyuncuda hiç çalışmaz.
import * as THREE from 'three';
import { gecis, hedef } from './tamekran.js';

const N = 64;
export const SERITLER = /* glsl */ `
uniform vec3 uSeritY[ 5 ], uSeritSag[ 5 ], uSeritUst[ 5 ], uSeritR[ 5 ], uKubbe, uTaban;
vec3 seritler( vec3 d, float yumusak ) {
  vec2 boy[ 5 ] = vec2[ 5 ]( vec2( 0.32, 0.55 ), vec2( 0.07, 0.95 ), vec2( 0.07, 0.95 ), vec2( 0.50, 0.30 ), vec2( 0.55, 0.26 ) ); vec3 c = mix( uTaban, uKubbe, smoothstep( -0.35, 0.5, d.y ) );
  for ( int i = 0; i < 5; i ++ ) { float f = dot( d, uSeritY[ i ] ); if ( f < 0.04 ) continue; vec2 b = boy[ i ], q = abs( vec2( dot( d, uSeritSag[ i ] ), dot( d, uSeritUst[ i ] ) ) / f ) - b; float e = length( max( q, 0.0 ) ) + min( max( q.x, q.y ), 0.0 );
    c += uSeritR[ i ] * ( ( 1.0 - smoothstep( -0.5 * yumusak, 0.5 * yumusak, e ) ) * min( 1.0, b.x * b.y / ( ( b.x + 0.5 * yumusak ) * ( b.y + 0.5 * yumusak ) ) ) * smoothstep( 0.04, 0.35, f ) ); }
  return c;
}`;
// haritayı okuma: seritli keskin, kubbe en yumuşak
export const YANSIT = /* glsl */ `
uniform sampler2D uYansiD;
vec2 sekizyuz( vec3 n ) { n /= abs( n.x ) + abs( n.y ) + abs( n.z ); vec2 e = n.xy; if ( n.z < 0.0 ) e = ( 1.0 - abs( e.yx ) ) * vec2( n.x >= 0.0 ? 1.0 : -1.0, n.y >= 0.0 ? 1.0 : -1.0 ); return clamp( e * 0.5 + 0.5, 0.009, 0.991 ); }
vec3 yansiAl( vec2 e, float kat ) { return textureLod( uYansiD, vec2( e.x, ( kat + e.y ) / 3.0 ), 0.0 ).rgb; }`;
const HARITA =
  SERITLER +
  /* glsl */ `
void main() {
  float kat = floor( gl_FragCoord.y / ${N}.0 ); vec2 e = vec2( gl_FragCoord.x, gl_FragCoord.y - kat * ${N}.0 ) / ${N}.0 * 2.0 - 1.0; vec3 d = vec3( e, 1.0 - abs( e.x ) - abs( e.y ) );
  if ( d.z < 0.0 ) d.xy = ( 1.0 - abs( e.yx ) ) * vec2( e.x >= 0.0 ? 1.0 : -1.0, e.y >= 0.0 ? 1.0 : -1.0 ); gl_FragColor = vec4( seritler( normalize( d ), kat < 0.5 ? 0.22 : kat < 1.5 ? 0.42 : 0.9 ), 1.0 );
}`;

const bes = () => ({ value: Array.from({ length: 5 }, () => new THREE.Vector3()) }),
  _u = new THREE.Vector3(),
  _c = new THREE.Color();
export const yansimaDegerleri = () => ({
  uSeritY: bes(),
  uSeritSag: bes(),
  uSeritUst: bes(),
  uSeritR: bes(),
  uKubbe: { value: new THREE.Vector3() },
  uTaban: { value: new THREE.Vector3() },
  uYansiD: { value: null },
});

// U: oyuncunun paylaşılan değerleri (yansimaDegerleri).  I: ışık tarifi; I.panel { yon, renk, guc, gok, yer } öndeki geniş panel ve kubbenin rengi (yoksa ana ışığın renginde)
export function yansimaKur(ekran, U) {
  const h = hedef(N, N * 3, THREE.HalfFloatType, { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter }),
    m = gecis(HARITA, {});
  m.uniforms = U;
  U.uYansiD.value = h.texture;
  let once = '';
  const renk = (v, r, g) => {
    if (Array.isArray(r)) return v.set(...r).multiplyScalar(g);
    _c.set(r);
    return v.set(_c.r, _c.g, _c.b).multiplyScalar(g);
  };
  return {
    kur(I, kenar) {
      const p = I.panel || { yon: [0.15, 0.3, 1], renk: I.ana.renk, guc: 1.4 },
        L = [
          [I.ana.yon, I.ana.renk, I.ana.guc * 3.2],
          ...[0, 1].map(n => [kenar[n].yon, kenar[n].renk, kenar[n].guc * 1.5]),
          I.on.guc > 0.05 ? [I.on.yon, I.on.renk, I.on.guc * 3.2] : [[0.1, 1, 0.3], I.ana.renk, I.ana.guc * 1.3],
          [p.yon, p.renk, p.guc],
        ];
      const k = JSON.stringify([L.map(([y, r, g]) => [y, r, +g.toFixed(3)]), p.gok, p.yer]);
      if (k === once) return;
      once = k;
      L.forEach(([yon, r, g], i) => {
        const y = U.uSeritY.value[i].set(...yon).normalize(),
          s = U.uSeritSag.value[i].crossVectors(Math.abs(y.y) > 0.85 ? _u.set(0, 0, 1) : _u.set(0, 1, 0), y).normalize();
        U.uSeritUst.value[i].crossVectors(y, s);
        renk(U.uSeritR.value[i], r, g);
      });
      renk(U.uKubbe.value, p.gok ?? 0x08070e, 1);
      renk(U.uTaban.value, p.yer ?? 0x08070e, 1);
      ekran.ciz(m, h);
    },
  };
}
