// yagli.js: odayı yağlı boyaya çevirir, oyuncuya dokunmaz.  Kuwahara: her piksel çevresindeki sekiz dilimden en sakinine yaslanır, ayrıntı fırça lekesine toplanır ama kenar kesik kalır.  Maske ana hedefin alfası (oda 0, oyuncu 1: atolye.js)
import * as THREE from 'three';
import { gecis, hedef } from './tamekran.js';
const FS = /* glsl */ `
uniform sampler2D tK; uniform vec2 uPx; uniform float uR; varying vec2 vUv;
float dz( vec2 p ) { return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453 ); } float gr( vec2 p ) { vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f ); return mix( mix( dz( i ), dz( i + vec2( 1, 0 ) ), f.x ), mix( dz( i + vec2( 0, 1 ) ), dz( i + vec2( 1, 1 ) ), f.x ), f.y ); }
void main() { vec4 o = texture2D( tK, vUv ); if ( o.a > 0.98 ) { gl_FragColor = o; return; }
  vec2 g = gl_FragCoord.xy; float don = gr( g / 70.0 ) * 3.0; vec3 top = vec3( 0.0 ); float wt = 0.0;
  for ( int k = 0; k < 8; k ++ ) { vec3 m = vec3( 0.0 ); float s = 0.0, n = 0.0;
    for ( int i = 0; i < 9; i ++ ) { float r = ( float( i / 3 ) + 0.7 ) / 3.0, a = don + ( float( k ) + ( float( i - ( i / 3 ) * 3 ) + 0.5 ) / 3.0 ) * 0.7854; vec2 yon = vec2( cos( a ), sin( a ) ) * r * uR; yon.x *= 1.35; yon.y *= 0.8; vec4 c = texture2D( tK, vUv + yon * uPx ); float w = 1.0 - c.a; if ( w < 0.02 ) continue; vec3 t = c.rgb / ( 1.0 + max( c.r, max( c.g, c.b ) ) ); float l = dot( t, vec3( 0.3, 0.6, 0.1 ) ); m += t * w; s += l * l * w; n += w; }
    if ( n < 0.5 ) continue; m /= n; float l = dot( m, vec3( 0.3, 0.6, 0.1 ) ), var = max( s / n - l * l, 0.0 ), q = n / ( 1.0 + pow( var * 9000.0, 2.0 ) ) + 1e-4; top += m * q; wt += q; }
  vec3 y = wt > 0.0 ? top / wt : o.rgb / ( 1.0 + max( o.r, max( o.g, o.b ) ) ); y *= 0.97 + 0.06 * gr( g * vec2( 0.05, 0.22 ) ); y /= max( 1.0 - max( y.r, max( y.g, y.b ) ), 0.02 );
  gl_FragColor = vec4( mix( y, o.rgb, max( o.a, smoothstep( 0.9, 2.0, max( o.r, max( o.g, o.b ) ) ) ) ), o.a ); }`;
export function yagliKur({ ekran, en, boy, kaynak, ayar }) {
  const a = hedef(en, boy), m = gecis(FS, { tK: kaynak, uPx: new THREE.Vector2(1 / en, 1 / boy), uR: ((ayar?.boy ?? 7) * Math.min(en, boy)) / 1080 }), b = gecis('uniform sampler2D tK; varying vec2 vUv; void main() { gl_FragColor = texture2D( tK, vUv ); }', { tK: a.texture });
  return { ciz(nereye) { ekran.ciz(m, a); ekran.ciz(b, nereye); } };
}
