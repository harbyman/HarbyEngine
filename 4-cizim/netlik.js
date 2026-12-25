// netlik.js: gorunum 'netlik'.  Alan derinliği, çizilen karenin kendi derinliğiyle ve iki adımda.
//   1) yarım boy arka plan katmanı: keskin bir cismin hemen yanındaki pikseller katılmaz, yoksa saçın çevresine nokta nokta ışık saçılıyor
//   2) o katmandan daire; kenar pikselinde öndeki cismin gerçek payı renkten çözülüp bulanık arka planın üstüne geri konur
// Neden iki adım: doğrudan resimden toplanınca (son.js) bulanık arka planın önündeki saç ve kol kenarı yumuşaklığını yitirir, kesilmiş gibi durur.
import * as THREE from 'three';
import { gecis, hedef } from './tamekran.js';

const ORTAK = /* glsl */ `uniform sampler2D tK, tDerinlik, tGovde, tYarim; uniform vec2 uBoy, uYakinUzak, uFaz; uniform vec4 uNet; uniform float uSeyrek; varying vec2 vUv;      // uNet: odak (m), açıklık (px, 1/m başına), en çok (px), net kalan aralık (1/m)
float metre( float d ) { float z = d * 2.0 - 1.0; return 2.0 * uYakinUzak.x * uYakinUzak.y / ( uYakinUzak.y + uYakinUzak.x - z * ( uYakinUzak.y - uYakinUzak.x ) ); }
float uzaklik( vec2 u ) { return metre( textureLod( tDerinlik, u, 0.0 ).x ); }
float daire( float z ) { return clamp( uNet.y * max( 0.0, abs( 1.0 / uNet.x - 1.0 / max( z, 0.05 ) ) - uNet.w ), 0.0, uNet.z ); }
vec3 renk( vec2 u ) { vec3 c = textureLod( tK, u, 0.0 ).rgb; return any( isnan( c ) ) || any( isinf( c ) ) ? vec3( 0.0 ) : min( c, vec3( 64.0 ) ); }
`;
const YARIM =
  ORTAK +
  /* glsl */ `
bool bitisik( vec2 u, float z, float c ) { for ( int k = 0; k < 4; k ++ ) { float q = uzaklik( u + ( k == 0 ? vec2( 1.3, 0.0 ) : k == 1 ? vec2( -1.3, 0.0 ) : k == 2 ? vec2( 0.0, 1.3 ) : vec2( 0.0, -1.3 ) ) / uBoy ); if ( q < z - max( 0.05, 0.02 * z ) && daire( q ) < c * 0.6 ) return true; } return false; }
void main() { vec4 t = vec4( 0.0 );
  for ( int i = 0; i < 4; i ++ ) { vec2 u = vUv + vec2( i == 1 || i == 3 ? 0.5 : -0.5, i > 1 ? 0.5 : -0.5 ) / uBoy; float z = uzaklik( u ), c = daire( z ); if ( c < 0.3 || bitisik( u, z, c ) ) continue; t += vec4( renk( u ), 1.0 ); }
  gl_FragColor = t * 0.25; }`;
const DAIRE =
  ORTAK +
  /* glsl */ `
void main() {
  vec3 col = renk( vUv ); float z0 = uzaklik( vUv ), c0 = daire( z0 ); gl_FragColor = vec4( col, 1.0 );
  if ( z0 < uNet.x ) c0 = min( c0, daire( metre( textureLod( tGovde, vUv, 0.0 ).x ) ) );      // odağın önünde duran bulanık bedenin dış çizgisi keskin kalır (tGovde: dış çizgisiz derinlik)
  if ( c0 < 0.3 ) return;
  float ph = 6.2832 * fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) ) + uFaz.x, n = floor( clamp( c0 * c0 * 0.5, 32.0, 112.0 ) * uSeyrek ), w = 0.0; vec3 t = vec3( 0.0 );
  for ( int i = 0; i < 112; i ++ ) { if ( float( i ) >= n ) break; float r = sqrt( ( float( i ) + uFaz.y ) / n ) * c0, a = float( i ) * 2.399963 + ph; vec2 u = vUv + vec2( cos( a ), sin( a ) ) * r / uBoy; vec4 s = textureLod( tYarim, u, 0.0 ); float k = smoothstep( r * 0.55 - 0.5, r * 0.55 + 1.0, daire( uzaklik( u ) ) ); t += s.rgb * k; w += s.a * k; }
  vec3 son = mix( col, w > 0.05 ? t / w : col, smoothstep( 0.3, 2.0, c0 ) );
  float zy = z0; vec2 yn = vec2( 0.0 ); for ( int k = 0; k < 8; k ++ ) { float a = float( k ) * 0.7853982; vec2 o = vec2( cos( a ), sin( a ) ); float q = uzaklik( vUv + o * 1.15 / uBoy ); if ( q < zy ) { zy = q; yn = o; } }
  if ( zy < z0 - max( 0.05, 0.02 * z0 ) && daire( zy ) < c0 * 0.6 && uzaklik( vUv + yn * 2.0 / uBoy ) < z0 - 0.04 ) {
    // öndeki cismin örtü payı: pikselin rengi, arkadaki renkle öndeki rengin karışımı.  Öndeki renk bir, bir buçuk ya da iki piksel içeriden alınır, hangisi pikseli en iyi açıklıyorsa (ince dış çizgi arkasındaki tenle karışıp silinmesin)
    vec3 ar = renk( vUv - yn * 2.0 / uBoy ), f = ar / ( 1.0 + ar ), g = col / ( 1.0 + col ), en = vec3( 0.0 ); float hata = 1e9, ortu = 0.0;
    for ( int k = 0; k < 3; k ++ ) { vec3 on = renk( vUv + yn * ( 2.0 - 0.5 * float( k ) ) / uBoy ), d = on / ( 1.0 + on ) - f; float dd = dot( d, d ), p = clamp( dot( g - f, d ) / max( dd, 1e-4 ), 0.0, 1.0 ); vec3 h = g - f - d * p; float x = dot( h, h ) + 2e-5 * float( k ); if ( x < hata ) { hata = x; en = on; ortu = p * smoothstep( 0.0004, 0.004, dd ); } }
    son = mix( son, en, ortu ); }
  gl_FragColor = vec4( son, 1.0 );
}`;

// derinlik: çizilen karenin derinliği (dış çizgiyle)      govde: ön geçişin yarım boy derinliği (dış çizgisiz)
export function netlikKur({ ekran, en, boy, kaynak, derinlik, govde, faz }) {
  const o = { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter },
    yarim = hedef(en >> 1, boy >> 1, THREE.HalfFloatType, o),
    cikis = hedef(en, boy, THREE.HalfFloatType, o),
    U = {
      tK: kaynak,
      tDerinlik: derinlik,
      tGovde: govde,
      tYarim: null,
      uBoy: new THREE.Vector2(en, boy),
      uYakinUzak: new THREE.Vector2(),
      uFaz: faz,
      uNet: new THREE.Vector4(),
      uSeyrek: 1,
    },
    a = gecis(YARIM, U),
    b = gecis(DAIRE, { ...U, tYarim: yarim.texture });
  return {
    doku: cikis.texture,
    ciz({ kamera, net, seyrek }) {
      for (const m of [a, b]) {
        m.uniforms.uYakinUzak.value.set(kamera.near, kamera.far);
        m.uniforms.uNet.value.set(net.odak, net.aciklik, net.encok, net.olu);
        m.uniforms.uSeyrek.value = seyrek;
      }
      ekran.ciz(a, yarim);
      ekran.ciz(b, cikis);
    },
  };
}
