// son.js: ışığı görüntüye çevirir.  Parlak yerlerin ışıltısı -> netlik (alan derinliği) -> ACES -> renk -> kenar koyuluğu.  Ya doğrudan birikime ışık olarak eklenir, ya da surme.js için ekran renginde ara dokuya yazılır.  (Gren: bulanik.js, karede bir kez.)
import * as THREE from 'three';
import { gecis, hedef } from './tamekran.js';
import { TAM } from './ayar.js';

const SUZ = /* glsl */ `      // 13 örnekle küçültme, tek parlak nokta patlamaz; yalnız eşiğin üstü geçer
uniform sampler2D tK; uniform vec2 uPx, uEsik; varying vec2 vUv;
vec3 al( float x, float y ) { vec3 c = texture2D( tK, vUv + vec2( x, y ) * uPx ).rgb; return ( any( isnan( c ) ) || any( isinf( c ) ) ) ? vec3( 0.0 ) : min( c, vec3( 64.0 ) ); }
void main() {
  vec3 a = al( -2.0, 2.0 ), b = al( 0.0, 2.0 ), c = al( 2.0, 2.0 ), d = al( -2.0, 0.0 ), e = al( 0.0, 0.0 ), f = al( 2.0, 0.0 ), g = al( -2.0, -2.0 ), h = al( 0.0, -2.0 ), i = al( 2.0, -2.0 );
  vec3 G[ 5 ]; G[ 0 ] = ( a + b + d + e ) * 0.25; G[ 1 ] = ( b + c + e + f ) * 0.25; G[ 2 ] = ( d + e + g + h ) * 0.25; G[ 3 ] = ( e + f + h + i ) * 0.25; G[ 4 ] = ( al( -1.0, 1.0 ) + al( 1.0, 1.0 ) + al( -1.0, -1.0 ) + al( 1.0, -1.0 ) ) * 0.25;
  vec3 col = vec3( 0.0 ); float w = 0.0; for ( int k = 0; k < 5; k ++ ) { float p = ( k == 4 ? 0.5 : 0.125 ) / ( 1.0 + dot( G[ k ], vec3( 0.3333 ) ) ); col += G[ k ] * p; w += p; }
  col /= max( w, 1e-4 ); gl_FragColor = vec4( col * smoothstep( uEsik.x, uEsik.x + uEsik.y, max( col.r, max( col.g, col.b ) ) ), 1.0 );
}`;
const KUCULT = /* glsl */ `
uniform sampler2D tK; uniform vec2 uPx; varying vec2 vUv; vec3 al( float x, float y ) { return texture2D( tK, vUv + vec2( x, y ) * uPx ).rgb; }
void main() { gl_FragColor = vec4( ( al( 0.0, 0.0 ) * 4.0 + al( -1.0, -1.0 ) + al( 1.0, -1.0 ) + al( -1.0, 1.0 ) + al( 1.0, 1.0 ) ) / 8.0, 1.0 ); }`;
const BUYUT = /* glsl */ `
uniform sampler2D tK, tAlt; uniform vec2 uPx; varying vec2 vUv; vec3 al( float x, float y ) { return texture2D( tK, vUv + vec2( x, y ) * uPx ).rgb; }
void main() { gl_FragColor = vec4( texture2D( tAlt, vUv ).rgb + ( al( 0.0, 0.0 ) * 4.0 + ( al( -1.0, 0.0 ) + al( 1.0, 0.0 ) + al( 0.0, -1.0 ) + al( 0.0, 1.0 ) ) * 2.0 + al( -1.0, -1.0 ) + al( 1.0, -1.0 ) + al( -1.0, 1.0 ) + al( 1.0, 1.0 ) ) / 16.0, 1.0 ); }`;

const SON = /* glsl */ `
uniform sampler2D tK, tIsilti, tDerinlik; uniform vec2 uBoy, uYakinUzak; uniform vec4 uNet; uniform float uOlu;      // uNet: odak (m), açıklık (px, 1/m başına), en çok (px), açık mı;  uOlu: net kalan aralık (1/m)
uniform float uPozlama, uIsilti, uDoygun, uKarsit, uPay; uniform vec4 uKenar, uSuz; uniform vec2 uFaz; varying vec2 vUv;
const mat3 A1 = mat3( vec3( 0.59719, 0.07600, 0.02840 ), vec3( 0.35458, 0.90834, 0.13383 ), vec3( 0.04823, 0.01566, 0.83777 ) ), A2 = mat3( vec3( 1.60475, -0.10208, -0.00327 ), vec3( -0.53108, 1.10813, -0.07276 ), vec3( -0.07367, -0.00605, 1.07602 ) );
vec3 aces( vec3 c ) { c = A1 * ( c * ( uPozlama / 0.6 ) ); return clamp( A2 * ( ( c * ( c + 0.0245786 ) - 0.000090537 ) / ( c * ( 0.983729 * c + 0.4329510 ) + 0.238081 ) ), 0.0, 1.0 ); }
vec3 ekranRengi( vec3 c ) { return mix( c * 12.92, 1.055 * pow( c, vec3( 1.0 / 2.4 ) ) - 0.055, step( 0.0031308, c ) ); }
float serp( vec2 p ) { return fract( 52.9829189 * fract( dot( p, vec2( 0.06711056, 0.00583715 ) ) ) ); }
float uzaklik( vec2 u ) { float z = textureLod( tDerinlik, u, 0.0 ).x * 2.0 - 1.0; return 2.0 * uYakinUzak.x * uYakinUzak.y / ( uYakinUzak.y + uYakinUzak.x - z * ( uYakinUzak.y - uYakinUzak.x ) ); }
float daire( float z ) { return clamp( uNet.y * max( 0.0, abs( 1.0 / uNet.x - 1.0 / max( z, 0.05 ) ) - uOlu ), 0.0, uNet.z ); }
void main() {
  vec3 col = texture2D( tK, vUv ).rgb, isi = texture2D( tIsilti, vUv ).rgb;
  if ( any( isnan( col ) ) || any( isinf( col ) ) || any( isnan( isi ) ) || any( isinf( isi ) ) ) col = vec3( 0.0 ); col = min( col, vec3( 64.0 ) );
  if ( uNet.w > 0.5 ) { float z0 = uzaklik( vUv ), c0 = daire( z0 );
    if ( c0 > 0.3 ) { float ph = serp( gl_FragCoord.xy ) * 6.2832 + uFaz.x, w0 = 1.0; vec3 t = col;
      for ( int i = 0; i < ${TAM[3]}; i ++ ) { if ( float( i ) >= uSuz.w ) break; float r = sqrt( ( float( i ) + uFaz.y ) / uSuz.w ) * c0, a = float( i ) * 2.399963 + ph; vec2 u = vUv + vec2( cos( a ), sin( a ) ) * r / uBoy; float zs = uzaklik( u ), cs = daire( zs ), w = smoothstep( r * 0.55 - 0.5, r * 0.55 + 1.0, cs ); if ( zs < z0 - 0.05 ) w *= smoothstep( 0.0, 2.0, cs ); t += textureLod( tK, u, 0.0 ).rgb * w; w0 += w; }
      col = mix( col, t / w0, smoothstep( 0.3, 1.6, c0 ) ); } }
  col = ekranRengi( aces( col + isi * uIsilti ) );
  // renk: siyahı hafif kaldır, gölge soğuk, ışık sıcak, karşıtlık, doygunluk
  col += vec3( 0.004, 0.006, 0.010 ) * ( 1.0 - col ); float l = dot( col, vec3( 0.2126, 0.7152, 0.0722 ) );
  col += vec3( -0.006, 0.004, 0.010 ) * ( 1.0 - smoothstep( 0.0, 0.5, l ) ) + vec3( 0.014, 0.006, -0.010 ) * smoothstep( 0.35, 1.0, l );
  col = mix( col, col * col * ( 3.0 - 2.0 * col ), uKarsit ); col = mix( vec3( dot( col, vec3( 0.2126, 0.7152, 0.0722 ) ) ), col, uDoygun );
  vec2 q = ( vUv - 0.5 ) * ( uBoy / max( uBoy.x, uBoy.y ) ) * 2.0; if ( uBoy.x > uBoy.y ) q.y *= uKenar.w; else q.x *= uKenar.w;      // uzun kenarın ucu 1: yatay film, dikeyin yan yatmış hâli
  col = max( col * ( 1.0 - uKenar.x * smoothstep( uKenar.y, uKenar.y + uKenar.z, length( q ) ) ), 0.0 );
  col = clamp( col, 0.0, 1.0 );
  #ifdef ARA
    gl_FragColor = vec4( col, 1.0 );
  #else
    gl_FragColor = vec4( pow( col, vec3( 2.2 ) ) * uPay, uPay );
  #endif
}`;

// renk: { isilti, esik, doygun, karsit, kenar: [güç, başlangıç, yumuşaklık, yuvarlaklık], gren }
export function sonKur({ ekran, en, boy, derinlik, kaynak, renk, faz, suz }) {
  const KAT = 6,
    asagi = [],
    yukari = [],
    px = (w, h) => new THREE.Vector2(1 / w, 1 / h);
  for (let i = 0; i < KAT; i++) {
    asagi.push(hedef(en >> (i + 1), boy >> (i + 1)));
    if (i < KAT - 1) yukari.push(hedef(en >> (i + 1), boy >> (i + 1)));
  }
  for (const h of [...asagi, ...yukari]) h.texture.minFilter = h.texture.magFilter = THREE.LinearFilter;
  const G = [[gecis(SUZ, { tK: kaynak, uPx: px(en, boy), uEsik: new THREE.Vector2(...renk.esik) }), asagi[0]]];
  for (let i = 1; i < KAT; i++)
    G.push([gecis(KUCULT, { tK: asagi[i - 1].texture, uPx: px(asagi[i - 1].width, asagi[i - 1].height) }), asagi[i]]);
  let once = asagi[KAT - 1];
  for (let i = KAT - 2; i >= 0; i--) {
    G.push([gecis(BUYUT, { tK: once.texture, tAlt: asagi[i].texture, uPx: px(once.width, once.height) }), yukari[i]]);
    once = yukari[i];
  }
  const U = {
    tK: kaynak,
    tIsilti: yukari[0].texture,
    tDerinlik: derinlik,
    uBoy: new THREE.Vector2(en, boy),
    uYakinUzak: new THREE.Vector2(),
    uNet: new THREE.Vector4(),
    uOlu: 0.1,
    uPozlama: 1,
    uIsilti: renk.isilti,
    uDoygun: renk.doygun,
    uKarsit: renk.karsit,
    uPay: 1,
    uFaz: faz,
    uSuz: suz,
    uKenar: new THREE.Vector4(...renk.kenar),
  };
  const son = gecis(SON, U, {
      blending: THREE.CustomBlending,
      blendEquation: THREE.AddEquation,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneFactor,
    }),
    ara = gecis(SON, U, { defines: { ARA: 1 }, blending: THREE.NoBlending }),
    araDoku = hedef(en, boy, THREE.UnsignedInt2101010RevType, { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
  ara.uniforms = son.uniforms;
  return {
    isilti() {
      for (const [m, h] of G) ekran.ciz(m, h);
    },
    araDoku: araDoku.texture,
    // net: { odak, aciklik (px, 1/m başına), encok (px), olu } ya da null;  nereye yoksa ara dokuya
    // resim: netlik.js'ten geçmişse onun çıktısı
    ciz({ kamera, net, pozlama, pay = 1, nereye = null, resim = kaynak }) {
      const u = son.uniforms;
      u.tK.value = resim;
      u.uYakinUzak.value.set(kamera.near, kamera.far);
      if (net) {
        u.uNet.value.set(net.odak, net.aciklik, net.encok, 1);
        u.uOlu.value = net.olu;
      } else u.uNet.value.w = 0;
      u.uPozlama.value = pozlama;
      u.uPay.value = pay;
      ekran.ciz(nereye ? son : ara, nereye || araDoku);
    },
  };
}
