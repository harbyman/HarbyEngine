// surme.js: bulanıklığın iki örneği arasındaki boşluğu doldurur.  Her örnek, her pikselin o adımda aldığı yol kadar (hız dokusu, karartma.js) ileri geri sürülerek toplanır.
// Örnekler tek başına üst üste binince hızlı elde tarak izi kalıyordu; onu kapatmak için 5 pikselde bir tam çizim gerekiyordu.  Hız dokusu: xy = bir adımda alınan yol (tam boy piksel), z = kameraya uzaklık (m).
import * as THREE from 'three';
import { gecis, hedef } from './tamekran.js';

export const KARO = 20,
  EN_UZUN = 40; // karo: tam boy piksel; bir adımda sürülecek en uzun yol (komşu karolar bu kadarını görür)
const EN_HIZLI = /* glsl */ `      // karonun en hızlı pikseli
uniform sampler2D tHiz; void main() { ivec2 b = textureSize( tHiz, 0 ), o = ivec2( gl_FragCoord.xy ) * ${KARO / 2}; vec2 e = vec2( 0.0 ); float n = 0.0;
  for ( int y = 0; y < ${KARO / 2}; y ++ ) for ( int x = 0; x < ${KARO / 2}; x ++ ) { vec2 v = texelFetch( tHiz, min( o + ivec2( x, y ), b - 1 ), 0 ).xy; float d = dot( v, v ); if ( d > n ) { n = d; e = v; } }
  gl_FragColor = vec4( e, 0.0, 1.0 ); }`;
const KOMSU = /* glsl */ `      // komşularla birlikte
uniform sampler2D tK; void main() { ivec2 b = textureSize( tK, 0 ), o = ivec2( gl_FragCoord.xy ); vec2 e = vec2( 0.0 ); float n = 0.0;
  for ( int y = -1; y <= 1; y ++ ) for ( int x = -1; x <= 1; x ++ ) { vec2 v = texelFetch( tK, clamp( o + ivec2( x, y ), ivec2( 0 ), b - 1 ), 0 ).xy; float d = dot( v, v ); if ( d > n ) { n = d; e = v; } }
  gl_FragColor = vec4( e, 0.0, 1.0 ); }`;
// Tam boy hız, yalnız gorunum 'netlik' için.  Oyuncunun dış çizgisi ön geçişte yok, orada arkadaki odanın hızı yazıyor; netlik çizgiyi keskin bırakınca çizgi sürülmüyor, örnek sayısı kadar ayrı çizgi kalıyordu (tarak).
// Çizgi ve kenar pikseli, çizilen karenin derinliğinden tanınır (hız dokusundan daha yakın); hızını aynı uzaklıktaki en yakın yüzeyden alır.
const TAM_HIZ = /* glsl */ `
uniform sampler2D tHiz, tDerinlik; uniform vec2 uYakinUzak;
float metre( ivec2 p ) { float z = texelFetch( tDerinlik, clamp( p, ivec2( 0 ), textureSize( tDerinlik, 0 ) - 1 ), 0 ).x * 2.0 - 1.0; return 2.0 * uYakinUzak.x * uYakinUzak.y / ( uYakinUzak.y + uYakinUzak.x - z * ( uYakinUzak.y - uYakinUzak.x ) ); }
void main() {
  ivec2 p = ivec2( gl_FragCoord.xy ), h = p / 2, s = textureSize( tHiz, 0 ) - 1; vec4 e = texelFetch( tHiz, min( h, s ), 0 ); gl_FragColor = e;
  float z = min( metre( p ), min( min( metre( p + ivec2( 1, 0 ) ), metre( p - ivec2( 1, 0 ) ) ), min( metre( p + ivec2( 0, 1 ) ), metre( p - ivec2( 0, 1 ) ) ) ) ); if ( z > ( e.a < 0.5 ? 1e4 : e.z ) * 0.98 - 0.01 ) return;
  float f = 1e9; for ( int y = -3; y <= 3; y ++ ) for ( int x = -3; x <= 3; x ++ ) { vec4 v = texelFetch( tHiz, clamp( h + ivec2( x, y ), ivec2( 0 ), s ), 0 ); float g = abs( v.z - z ) + 0.002 * length( vec2( x, y ) ); if ( v.a > 0.5 && g < f ) { f = g; e = v; } }
  gl_FragColor = vec4( e.xy, z, 1.0 ); }`;
// Adımın bir u anında (-0,5 .. 0,5) bu pikselde kim var?  Ya kendi yüzeyi kendi yolundan geçiyordur, ya da öndeki daha hızlı bir şey üstünü örtmüştür.
const SUR = /* glsl */ `
uniform sampler2D tK, tHiz, tKomsu; uniform vec2 uBoy; uniform float uPay, uTur; varying vec2 vUv;
vec3 isik( vec3 c ) { return pow( c, vec3( 2.2 ) ); }
vec3 hiz( vec2 u ) { vec4 h = textureLod( tHiz, u, 0.0 ); return vec3( h.xy, h.a < 0.5 ? 1e4 : h.z ); }      // hiçbir şey çizilmemiş yer en arkadadır
float serp( vec2 p ) { return fract( 52.9829189 * fract( dot( p, vec2( 0.06711056, 0.00583715 ) ) ) ); }
void main() {
  vec3 c0 = textureLod( tK, vUv, 0.0 ).rgb, t = isik( c0 ); float g = serp( gl_FragCoord.xy + uTur * 5.588238 );
  vec2 vk = textureLod( tKomsu, vUv + ( vec2( g, serp( gl_FragCoord.yx + uTur * 5.588238 ) ) - 0.5 ) * ${KARO / 2}.0 / uBoy, 0.0 ).xy; float en = length( vk );      // okuma yeri biraz oynar: karo kenarı görünmesin
  if ( en > 0.75 ) {
    vec3 h0 = hiz( vUv ); int S = int( clamp( ceil( en / 1.6 ), 3.0, 10.0 ) ); t = vec3( 0.0 );
    for ( int k = 0; k < 10; k ++ ) { if ( k >= S ) break; float u = ( float( k ) + g ) / float( S ) - 0.5;
      vec2 a = vUv - h0.xy * u / uBoy, b = vUv - vk * u / uBoy; vec3 ha = hiz( a ), hb = hiz( b ), c = textureLod( tK, a, 0.0 ).rgb;
      if ( ha.z < h0.z * 0.98 - 0.01 && length( ha.xy - h0.xy ) * abs( u ) > 1.0 ) c = c0;      // yolu önde duran başka bir şeyle kesişti: o buraya gelmiyor
      float ortu = ( 1.0 - smoothstep( 0.5, 1.5, length( hb.xy - vk ) * abs( u ) ) ) * step( hb.z, h0.z * 1.02 + 0.01 );
      t += isik( ortu > 0.0 ? mix( c, textureLod( tK, b, 0.0 ).rgb, ortu ) : c ); }
    t /= float( S ); }
  gl_FragColor = vec4( t * uPay, uPay );
}`;

// derinlik: çizilen karenin derinliği; verilirse dış çizgi de sürülür (gorunum 'netlik')
export function surmeKur({ ekran, en, boy, hiz, kaynak, derinlik = null }) {
  const o = { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter },
    karo = hedef(Math.ceil(en / KARO), Math.ceil(boy / KARO), THREE.HalfFloatType, o),
    komsu = hedef(karo.width, karo.height, THREE.HalfFloatType, o),
    k1 = gecis(EN_HIZLI, { tHiz: hiz }),
    k2 = gecis(KOMSU, { tK: karo.texture }),
    tam = derinlik && hedef(en, boy, THREE.HalfFloatType, o),
    k3 = tam && gecis(TAM_HIZ, { tHiz: hiz, tDerinlik: derinlik, uYakinUzak: new THREE.Vector2() });
  const m = gecis(
    SUR,
    { tK: kaynak, tHiz: tam ? tam.texture : hiz, tKomsu: komsu.texture, uBoy: new THREE.Vector2(en, boy), uPay: 1, uTur: 0 },
    { blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor },
  );
  return {
    ciz({ kamera, pay, tur, nereye }) {
      ekran.ciz(k1, karo);
      ekran.ciz(k2, komsu);
      if (tam) {
        k3.uniforms.uYakinUzak.value.set(kamera.near, kamera.far);
        ekran.ciz(k3, tam);
      }
      m.uniforms.uPay.value = pay;
      m.uniforms.uTur.value = tur;
      ekran.ciz(m, nereye);
    },
  };
}
