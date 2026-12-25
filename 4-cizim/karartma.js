// karartma.js: kameradan yarım boy derinlik (bulanık karede yanında hız dokusu) ve ondan köşe karartması (iki yarıçap, derinliğe duyarlı yumuşatma).  Oda ve oyuncular aynı dokuyu okur; netlik de bu derinliği kullanır.
import * as THREE from 'three';
import { gecis, hedef } from './tamekran.js';
import { TAM } from './ayar.js';

const KARARTMA = /* glsl */ `
uniform sampler2D tDerinlik; uniform mat4 uTersIzd, uIzd; uniform vec2 uBoy, uR, uFaz; uniform vec4 uSuz; varying vec2 vUv;      // uR: dar ve geniş yarıçap (m)
vec3 yer( vec2 u, float d ) { vec4 v = uTersIzd * vec4( u * 2.0 - 1.0, d * 2.0 - 1.0, 1.0 ); return v.xyz / v.w; }
vec3 yerAl( vec2 u ) { return yer( u, textureLod( tDerinlik, u, 0.0 ).x ); }
void main() {
  float d = texture2D( tDerinlik, vUv ).x; gl_FragColor = vec4( 1.0 ); if ( d >= 0.99999 ) return;
  vec2 px = 1.0 / uBoy; vec3 p = yer( vUv, d ), sol = yerAl( vUv - vec2( px.x, 0.0 ) ), sag = yerAl( vUv + vec2( px.x, 0.0 ) ), alt = yerAl( vUv - vec2( 0.0, px.y ) ), ust = yerAl( vUv + vec2( 0.0, px.y ) );
  vec3 dx = abs( sol.z - p.z ) < abs( sag.z - p.z ) ? p - sol : sag - p, dy = abs( alt.z - p.z ) < abs( ust.z - p.z ) ? p - alt : ust - p, n = cross( dx, dy );
  if ( dot( n, n ) < 1e-14 ) return; n = normalize( n ); if ( dot( n, p ) > 0.0 ) n = - n;
  float ign = fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) ), top = 0.0, pay = 0.0;
  for ( int i = 0; i < ${TAM[2]}; i ++ ) { if ( float( i ) >= uSuz.z ) break;
    float fi = ( float( i ) + uFaz.y ) / uSuz.z, a = fi * 17.0 + ign * 6.2832 + uFaz.x, uzak = step( uSuz.z * 0.5, float( i ) ), R = mix( uR.x, uR.y, uzak ), r = R * mix( fi * 2.0, ( fi - 0.5 ) * 2.0, uzak ) * uIzd[ 1 ][ 1 ] / max( 0.05, - p.z ) * 0.5;
    vec2 u = vUv + vec2( cos( a ), sin( a ) ) * max( r, 1.5 * px.y ) * vec2( uBoy.y / uBoy.x, 1.0 ); if ( u.x < 0.0 || u.x > 1.0 || u.y < 0.0 || u.y > 1.0 ) continue;
    float s = textureLod( tDerinlik, u, 0.0 ).x; if ( s >= 0.99999 ) continue;
    vec3 v = yer( u, s ) - p; float vv = dot( v, v ), w = mix( 1.0, 0.55, uzak );
    top += max( 0.0, dot( v, n ) * inversesqrt( vv + 1e-6 ) - 0.10 ) * clamp( 1.0 - vv / ( R * R * 4.0 ), 0.0, 1.0 ) * w; pay += w;
  }
  float k = clamp( 1.0 - 1.9 * top / max( pay, 1.0 ) * 1.6, 0.0, 1.0 ); gl_FragColor = vec4( vec3( isnan( k ) || isinf( k ) ? 1.0 : k ), 1.0 );
}`;
const YUMUSAT = /* glsl */ `
uniform sampler2D tK, tDerinlik; uniform vec2 uBoy, uYon; varying vec2 vUv;
void main() {
  float d = texture2D( tDerinlik, vUv ).x, s = 0.0, w = 0.0;
  for ( int i = -4; i <= 4; i ++ ) { vec2 u = vUv + uYon * float( i ) / uBoy; float k = exp( - abs( texture2D( tDerinlik, u ).x - d ) * 2500.0 ) * exp( - float( i * i ) * 0.08 ), v = texture2D( tK, u ).r; if ( isnan( v ) || isnan( k ) || isinf( k ) ) continue; s += v * k; w += k; }
  gl_FragColor = vec4( vec3( s / max( w, 1e-4 ) ), 1.0 );
}`;

export function karartmaKur({ ekran, en, boy, golgeler, faz, suz, dar = 0.12, genis = 0.55 }) {
  const W = Math.round(en / 2),
    H = Math.round(boy / 2),
    D = hedef(W, H, THREE.HalfFloatType, {
      depthBuffer: true,
      depthTexture: new THREE.DepthTexture(W, H),
      minFilter: THREE.NearestFilter,
      magFilter: THREE.NearestFilter,
    }),
    a = hedef(W, H),
    b = hedef(W, H),
    c = hedef(W, H),
    B = new THREE.Vector2(W, H);
  const m1 = gecis(KARARTMA, {
      tDerinlik: D.depthTexture,
      uTersIzd: new THREE.Matrix4(),
      uIzd: new THREE.Matrix4(),
      uBoy: B,
      uR: new THREE.Vector2(dar, genis),
      uFaz: faz,
      uSuz: suz,
    }),
    m2 = gecis(YUMUSAT, { tK: a.texture, tDerinlik: D.depthTexture, uBoy: B, uYon: new THREE.Vector2(1, 0) }),
    m3 = gecis(YUMUSAT, { tK: b.texture, tDerinlik: D.depthTexture, uBoy: B, uYon: new THREE.Vector2(0, 1) });
  return {
    derinlik: D.depthTexture,
    hiz: D.texture,
    doku: c.texture,
    derinlikCiz(kamera, hizli) {
      if (hizli) {
        ekran.r.setRenderTarget(D);
        ekran.r.setClearColor(0x000000, 0);
        ekran.r.clear(true, false, false);
      }
      golgeler.kameradan(D, kamera, hizli);
    },
    ciz(kamera) {
      m1.uniforms.uIzd.value = kamera.projectionMatrix;
      m1.uniforms.uTersIzd.value = kamera.projectionMatrixInverse;
      ekran.ciz(m1, a);
      ekran.ciz(m2, b);
      ekran.ciz(m3, c);
    },
  };
}
