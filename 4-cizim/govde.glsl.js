// govde.glsl.js: oyuncuların gölgelendiricisi.  Işıklar bakış uzayında ve hazır gelir (studyo.js); burada yalnız piksel hesabı var.
// Tanımlar malzemeden çıkar, kullanılmayanın bedeli yoktur (malzeme.js):
//   tür: YUZ TEN SAC KUMAS SERT METAL GOZ ISIK      HARITA, KESIM (saydam yeri at), KONTUR (dış çizgi), KOSE_RENGI, NORMAL_HARITASI, SAYDAM, GOLGE_ALIR
//   PARLAMA YANSIMA PURUZ PAH SIYAH KALDIR TAVAN DOLGU ALLIK, SAC_RENGI (1 kızıl, 2 pembe), ISIMA (ve ISIMA_HARITASI), CAM (vizör)
//   gorunum 'yeni': UZUN (parlama ölçüsü köşeden), DOKUMA (1: kumaş dokusu uv'den, 2: bedenin duruşundan izdüşüm), BEYAZ (açık kumaşı kısar)
import { TAM } from './ayar.js';
import { SERITLER, YANSIT } from './yansima.js';
import { DERI } from './cogalt.js';
import { ITEK } from './etek.js';
import { DUZ } from './duzkafa.js';
export const LAMBA = 5; // oyuncuların gördüğü küçük oda ışıklarının sayısı

export const KOSE = /* glsl */ `
#include <common>
${DUZ}
#ifdef KALEM
  uniform vec3 uAnaY;
#endif
${DERI}
#include <morphtarget_pars_vertex>
varying vec2 vUv; varying vec3 vNormal; varying vec3 vBakis;
#ifdef GOLGE_ALIR
  uniform mat4 uGolgeM; uniform vec3 uGolgeA; varying vec3 vGolge;      // uGolgeA: derinlik payı, süzgeç yarıçapı, normal payı
#endif
#ifdef KONTUR
  uniform float uKontur; uniform sampler2D uKonturHarita;
#endif
#ifdef KOSE_RENGI
  attribute vec3 renk; varying vec3 vRenk;
#endif
#ifdef UZUN
  attribute float uzun; varying float vUzun;
#endif
#if defined( DOKUMA ) && DOKUMA == 2
  varying vec3 vDurus, vDurusN; varying mat3 vDuruN;
#endif
void main() {
  vUv = uv;
  #ifdef UZUN
    vUzun = uzun;
  #endif
  #ifdef KOSE_RENGI
    vRenk = renk;
  #endif
  #include <beginnormal_vertex>
  #include <morphnormal_vertex>
  #include <skinbase_vertex>
  #include <skinnormal_vertex>
  #ifdef USE_INSTANCING      // cogalt.js: önce deri, sonra kopyanın yeri
    objectNormal = mat3( instanceMatrix ) * objectNormal;
  #endif
  objectNormal = normalize( objectNormal );
  vec3 n = normalMatrix * objectNormal;
  #ifdef FLIP_SIDED
    n = - n;
  #endif
  vNormal = normalize( n );
  #if defined( DOKUMA ) && DOKUMA == 2
    vDurus = position; vDurusN = normal;
    #ifdef USE_INSTANCING
      vDuruN = normalMatrix * mat3( instanceMatrix ) * mat3( skinMatrix );
    #else
      vDuruN = normalMatrix * mat3( skinMatrix );
    #endif
  #endif
  #include <begin_vertex>
  #include <morphtarget_vertex>
  #include <skinning_vertex>${ITEK}
  #ifdef USE_INSTANCING
    transformed = ( instanceMatrix * vec4( transformed, 1.0 ) ).xyz;
  #endif
  vec4 yer = modelViewMatrix * vec4( transformed, 1.0 );
  yer.xyz = duzKafa( yer.xyz );
  vBakis = - yer.xyz;
  gl_Position = projectionMatrix * yer;
  #ifdef KONTUR      // dış çizgi: ters yüz, ekranda sabit kalınlık
    vec3 it = uKontur * length( n ) * objectNormal;
    #ifdef KONTUR_HARITASI
      it *= texture2D( uKonturHarita, vUv ).g;
    #endif
    it *= vBakis.z / projectionMatrix[ 1 ].y;
    #ifdef KALEM      // kalem baskısı: ışığa bakan yanda incelir, gölgede ve altta kalınlaşır, yol boyunca hafif oynar
      { float ns = dot( normalize( n ), uAnaY ), dal = 0.5 + 0.5 * sin( position.y * 41.0 + position.x * 63.0 + position.z * 37.0 ); it *= mix( 0.55, 2.3, smoothstep( 0.55, -0.55, ns ) ) * ( 0.72 + 0.56 * dal ); }
    #endif
    gl_Position = projectionMatrix * vec4( duzKafa( ( modelViewMatrix * vec4( it + transformed, 1.0 ) ).xyz ), 1.0 );
    gl_Position.z += 1E-6 * gl_Position.w;
  #endif
  #ifdef GOLGE_ALIR
    vec3 dn = normalize( ( vec4( n, 0.0 ) * viewMatrix ).xyz );
    vGolge = ( uGolgeM * ( modelMatrix * vec4( transformed, 1.0 ) + vec4( dn * uGolgeA.z, 0.0 ) ) ).xyz;
  #endif
}`;

export const PIKSEL = /* glsl */ `
#include <common>
varying vec2 vUv; varying vec3 vNormal; varying vec3 vBakis;
uniform vec3 uRenk; uniform float uOrtu; uniform sampler2D uHarita; uniform float uKesim;
uniform vec3 uTon, uGolgeTonu, uKaldir; uniform float uIsik, uKenarPay, uKayma;
// ana ışık, ön dolgu, yarım küre, iki kenar ışığı
uniform vec3 uAnaY, uAnaR, uOnY, uOnR, uUst, uGok, uYer, uKenarY0, uKenarR0, uKenarY1, uKenarR1;
float parlaklik( vec3 c ) { return dot( c, vec3( 0.2126, 0.7152, 0.0722 ) ); }
vec3 saglam( vec3 c, vec3 yedek ) { if ( any( isnan( c ) ) || any( isinf( c ) ) ) return ( any( isnan( yedek ) ) || any( isinf( yedek ) ) ) ? vec3( 0.02 ) : clamp( yedek, 0.0, 1.0 ); return min( c, vec3( 64.0 ) ); }

#ifdef ISIMA
  uniform vec3 uIsima;
  #ifdef ISIMA_HARITASI
    uniform sampler2D uIsimaHarita;
    vec3 isima() { return uIsima * texture2D( uIsimaHarita, vUv ).rgb; }
  #else
    vec3 isima() { return uIsima; }
  #endif
#endif

#if defined( ISIK )
// kendi rengiyle görünen parça: ekran, ışıklı yazı; vizör camında üstüne stüdyo ışıkları
#ifdef KOSE_RENGI
  varying vec3 vRenk;
#endif
#ifdef CAM
${SERITLER}
#endif
void main() {
  vec3 col = uRenk;
  #ifdef HARITA
    col *= texture2D( uHarita, vUv ).rgb;
  #endif
  #ifdef KOSE_RENGI
    col *= vRenk;
  #endif
  #ifdef CAM
    vec3 V = normalize( vBakis ), N = normalize( vNormal ) * ( gl_FrontFacing ? 1.0 : -1.0 );
    col = col * 0.55 + seritler( normalize( ( vec4( reflect( - V, N ), 0.0 ) * viewMatrix ).xyz ), 0.0965 ) * ( ( 0.10 + 0.90 * pow( 1.0 - saturate( dot( N, V ) ), 3.0 ) ) * 1.4 );
  #endif
  gl_FragColor = vec4( col, 1.0 );
}

#elif defined( KONTUR )
void main() {
  vec4 dc = vec4( uRenk, uOrtu );
  #ifdef HARITA
    dc *= texture2D( uHarita, vUv );
  #endif
  #ifdef KESIM
    if ( dc.a < uKesim ) discard;
  #endif
  #ifdef KALEM
    // çizgi parçanın kendi renginin koyusudur: ton korunur, yalnız parlaklık iner (kareye almak sarıyı ve teni kırmızıya çekerdi)
    vec3 kk = max( dc.rgb, uKaldir ), kt = max( mix( vec3( parlaklik( kk ) ), kk, 1.12 ), 0.0 );
    #ifdef TENCIZGI      // tende bir tık sıcak
      kt *= vec3( 1.10, 0.86, 0.80 );
    #endif
    gl_FragColor = vec4( kt * 0.105 / ( 0.45 + max( kt.r, max( kt.g, kt.b ) ) ) + vec3( 0.006, 0.004, 0.005 ), 1.0 );
  #else
  gl_FragColor = vec4( max( dc.rgb, uKaldir ) * uGolgeTonu * 0.165, 1.0 );
  #endif
}

#elif defined( GOZ )
// göz, kaş, ağız: boyanmış yüz parçaları.  Gölge almazlar; ışık yumuşak bir basamakla biner.
#ifdef UC
  uniform vec2 uUc;
#endif
uniform vec3 uKafaX; uniform float uGolgePay, uKenarUs, uYas, uYasPay, uSertlik; uniform vec3 uGolgeEk;
void main() {
  vec4 dc = vec4( uRenk, uOrtu );
  #ifdef HARITA
    dc *= texture2D( uHarita, vUv );
  #endif
  #ifdef UC      // dokunun dış ucundaki soluk far şakaktaki tutamın önüne taşıyor: uca doğru söner, dolu kirpik kalır
    dc.a *= 1.0 - smoothstep( uUc.x, uUc.y, abs( vUv.x - 0.5 ) ) * ( 1.0 - smoothstep( 0.25, 0.6, dc.a ) );
  #endif
  #ifdef KESIM
    if ( dc.a < uKesim ) discard;
  #endif
  vec3 N = normalize( vNormal );
  #ifdef DOUBLE_SIDED
    N *= gl_FrontFacing ? 1.0 : -1.0;
  #endif
  vec3 a = dc.rgb * uTon, g = a * ( vec3( uGolgePay + 0.02, uGolgePay + 0.02, uGolgePay + 0.03 ) + uGolgeEk ), V = normalize( vBakis );
  vec2 s = clamp( ( clamp( vec2( dot( N, uAnaY ), dot( N, uOnY ) ), -1.0, 1.0 ) + uKayma + 1.0 - uSertlik ) / ( 2.0 - 2.0 * uSertlik ), 0.0, 1.0 ); s = s * s * ( 3.0 - 2.0 * s );
  vec3 col = RECIPROCAL_PI * ( uAnaR * mix( g, a, s.x ) + uOnR * mix( g, a, s.y ) + mix( uYer, uGok, 0.5 * dot( N, uUst ) + 0.5 ) * a );
  float fr = 1.0 - saturate( dot( N, V ) );
  col += ( uKenarR0 * smoothstep( -0.25, 0.55, dot( N, uKenarY0 ) ) + uKenarR1 * smoothstep( -0.25, 0.55, dot( N, uKenarY1 ) ) ) * ( pow( fr, uKenarUs ) * 0.75 + smoothstep( 0.60, 0.88, fr ) * 0.55 ) * mix( vec3( 1.0 ), a * 1.8, 0.3 ) * uKenarPay;
  #ifdef GOZBOYA      // boyalı göz: kapağın gölgesi üstte, ışık altta toplanır, pencere gözde yansır
    { vec2 g = vec2( ( fract( vUv.x * 2.0 ) - 0.5 ) / 0.22, ( vUv.y - 0.51 ) / 0.247 ); float r = length( g ), yan = dot( uAnaY, uKafaX ) < 0.0 ? -1.0 : 1.0, dis = 1.0 - smoothstep( 0.92, 1.02, r );
      vec3 ir = max( mix( vec3( parlaklik( a ) ), a, 1.6 ), 0.0 ); col *= mix( 0.34, 1.0, smoothstep( -0.75, 0.05, g.y ) ); vec2 h = g - vec2( -yan * 0.12, 0.52 ); col += ( ir * 1.5 + vec3( 0.20, 0.045, 0.010 ) ) * ( exp( - dot( h, h ) / 0.13 ) * dis * 1.1 );
      col *= mix( 1.0, 0.45, smoothstep( 0.74, 0.95, r ) ); vec2 p = g - vec2( yan * 0.36, -0.30 ); p.x += p.y * 0.18 * yan; vec2 b = abs( p ) - vec2( 0.17, 0.23 ); float kare = ( 1.0 - smoothstep( -0.03, 0.02, max( b.x, b.y ) ) ) * smoothstep( 0.015, 0.045, abs( p.x ) ) * smoothstep( 0.015, 0.045, abs( p.y + 0.02 ) ); col = mix( col, vec3( 2.1, 1.75, 1.35 ), kare * 0.92 ); }
  #endif
  col *= 1.0 + uYas * uYasPay;
  #ifdef ISIMA
    col += isima();
  #endif
  #ifdef SAYDAM
    gl_FragColor = vec4( saglam( col, a * 0.30 ), dc.a );
  #else
    gl_FragColor = vec4( saglam( col, a * 0.30 ), 1.0 );
  #endif
}

#else
// beden, saç, kumaş, metal
uniform vec4 uBant; uniform vec2 uGolgeBandi, uParlama, uMaske, uYansima, uPuruz, uNormalG; uniform float uHav, uKaba, uVernik, uDolgu, uAllik, uAydinlik, uSiyah, uPah, uSacGucu; uniform vec3 uTenDolgu, uYan, uYukari;
uniform vec3 uTavan; uniform vec2 uTavanA; uniform sampler2D uNormalH;
uniform vec3 uKafaX, uKafaF, uGovdeF;
#ifdef UZUN
  varying float vUzun;
#endif
#ifdef DOKUMA
  uniform sampler2D uPbrH; uniform vec4 uPbr; uniform float uFirca;
  uniform sampler2D uDokumaH; uniform vec3 uDokuma;      // karo / birim, pürüz, ilmek arası koyuluk
  #if DOKUMA == 2
    varying vec3 vDurus, vDurusN; varying mat3 vDuruN;
  #endif
#endif
#ifdef BEYAZ
  uniform vec3 uBeyaz;
#endif
uniform sampler2D uAoD; uniform vec2 uAoBoy; uniform float uAoK;
uniform vec4 uLambaY[ ${LAMBA} ]; uniform vec3 uLambaR[ ${LAMBA} ];
#ifdef YANSIMA
${YANSIT}
#endif
#ifdef GOLGE_ALIR
uniform highp sampler2DShadow uGolgeD; uniform vec3 uGolgeA; uniform vec2 uFaz; uniform vec4 uSuz; varying vec3 vGolge;      // uFaz: süzgeç deseninin dönüşü ve halka kayması;  uSuz: örnek sayıları (ayar.js)
float serp( vec2 p ) { return fract( 52.9829189 * fract( dot( p, vec2( 0.06711056, 0.00583715 ) ) ) ); }
float anaGolge() {      // yumuşak gölge
  vec3 s = vGolge; s.z += uGolgeA.x;
  if ( s.x < 0.0 || s.x > 1.0 || s.y < 0.0 || s.y > 1.0 || s.z > 1.0 ) return 1.0;
  float f = serp( gl_FragCoord.xy ) * PI2 + uFaz.x, t = 0.0;
  for ( int i = 0; i < ${TAM[0]}; i ++ ) { if ( float( i ) >= uSuz.x ) break; float a = float( i ) * 2.399963229728653 + f; t += textureLod( uGolgeD, vec3( s.xy + vec2( cos( a ), sin( a ) ) * sqrt( ( float( i ) + uFaz.y ) / uSuz.x ) * uGolgeA.y, s.z ), 0.0 ); }
  return t / uSuz.x;
}
#if defined( TEN ) || defined( YUZ )
uniform float uTenK, uYuzT; uniform vec2 uTenA;
// derinin altı: x gölge kenarının kana karışmış geniş hâli, y arkadan geçen ışık (incelik gölge haritasından: ışığa doğru t kadar yaklaşınca aydınlanıyorsa kalınlık t'den az)
vec2 derinAlti() { vec3 s = vGolge; s.z += uGolgeA.x; if ( any( lessThan( s, vec3( 0.0 ) ) ) || any( greaterThan( s, vec3( 1.0 ) ) ) ) return vec2( 1.0, 0.0 ); float f = serp( gl_FragCoord.xy + 17.0 ) * PI2 + uFaz.x, g = 0.0, k = 0.0, w = 0.0;
  for ( int i = 0; i < 8; i ++ ) { float a = float( i ) * 2.399963 + f, r = sqrt( ( float( i ) + 0.5 ) / 8.0 ); vec2 o = vec2( cos( a ), sin( a ) ) * r * uTenA.x; g += textureLod( uGolgeD, vec3( s.xy + o * 0.011, s.z ), 0.0 ); float t = 0.004 + 0.0032 * float( i ), e = exp( - t * 85.0 ); k += e * textureLod( uGolgeD, vec3( s.xy + o * 0.004, s.z - t * uTenA.y ), 0.0 ); w += e; }
  return vec2( g / 8.0, k / w ); }
#endif
#else
float anaGolge() { return 1.0; }
#endif
vec3 lambalar( vec3 p, vec3 n, float sar ) {      // odanın küçük ışıkları; sar: 0 Lambert, 1 yarım Lambert
  vec3 t = vec3( 0.0 );
  for ( int i = 0; i < ${LAMBA}; i ++ ) { vec3 L = uLambaY[ i ].xyz - p; float d2 = dot( L, L ), d = sqrt( d2 ); L /= max( d, 1e-4 ); float u = clamp( 1.0 - pow( d / uLambaY[ i ].w, 4.0 ), 0.0, 1.0 ), nl = dot( n, L ); t += uLambaR[ i ] * ( u * u / ( 0.5 + d2 ) * mix( max( nl, 0.0 ), nl * 0.5 + 0.5, sar ) ); }
  return t;
}
#ifdef NOTR      // beyaz parça: gölgenin sıcaklığı beyazda kırmızı leke gibi durur
  #define GOLGE_DOY 0.75
  #define GOLGE_SICAK vec3( 1.16, 1.12, 1.04 )
  #define GOLGE_KENAR vec3( 0.42, 0.36, 0.28 )
#else
  #define GOLGE_DOY 1.48
  #define GOLGE_SICAK vec3( 1.42, 1.08, 0.98 )
  #define GOLGE_KENAR vec3( 1.0, 0.26, 0.12 )
#endif
float dizi( vec2 p ) { return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453 ); }
float gurultu( vec2 p ) { vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f ); return mix( mix( dizi( i ), dizi( i + vec2( 1.0, 0.0 ) ), f.x ), mix( dizi( i + vec2( 0.0, 1.0 ) ), dizi( i + vec2( 1.0, 1.0 ) ), f.x ), f.y ); }
vec3 basamak( vec3 a, float nl, float golge ) {      // üç basamaklı geçiş: gölge tonu, orta, aydınlık
  float x = clamp( nl, -1.0, 1.0 ) + uKayma, w = uBant.x, t = uBant.y, s = ( 0.5 * smoothstep( t - w, t + w, x ) + 0.5 * smoothstep( t + uBant.z - w, t + uBant.z + w, x ) ) * mix( 1.0, golge, uBant.w );
  return mix( mix( a * uGolgeTonu, a * mix( uGolgeTonu, vec3( 1.0 ), 0.62 ), saturate( s * 2.0 ) ), a, saturate( s * 2.0 - 1.0 ) );
}
// yüzeyin doku yönleri (uv'den): normal haritası ve saç telleri
mat3 dokuYonu( vec3 n ) { vec3 q0 = dFdx( - vBakis ), q1 = dFdy( - vBakis ); vec2 s0 = dFdx( vUv ), s1 = dFdy( vUv ); vec3 p1 = cross( q1, n ), p0 = cross( n, q0 ), T = p1 * s0.x + p0 * s1.x, B = p1 * s0.y + p0 * s1.y; float dt = max( dot( T, T ), dot( B, B ) ), ol = dt == 0.0 ? 0.0 : inversesqrt( dt ); return mat3( T * ol, B * ol, n ); }
void main() {
  vec4 dc = vec4( uRenk, uOrtu );
  #ifdef HARITA
    dc *= texture2D( uHarita, vUv );
  #endif
  #ifdef KESIM
    if ( dc.a < uKesim ) discard;
  #endif
  vec3 N = normalize( vNormal );
  #ifdef DOUBLE_SIDED
    N *= gl_FrontFacing ? 1.0 : -1.0;
  #endif
  #if defined( DUZISIK ) && defined( YUZ )      // yüz tek düzlem
    N = normalize( mix( N, normalize( uKafaF + vec3( 0.0, 0.25, 0.0 ) ), 0.94 ) );
  #elif defined( DUZISIK ) && defined( SAC )
    N = normalize( mix( N, uKafaF, 0.40 ) );
  #elif defined( GOVDEDUZ )      // beden de tek düzlem: katlar çizgide ve dokuda kalır
    N = normalize( mix( N, normalize( uGovdeF + vec3( 0.0, 0.25, 0.0 ) ), 0.80 ) );
  #elif defined( GOVDECIZIK ) && defined( TEN )
    N = normalize( mix( N, uGovdeF, 0.35 ) );
  #endif
  #ifdef NORMAL_HARITASI
    { vec3 n = texture2D( uNormalH, vUv ).xyz * 2.0 - 1.0; n.xy *= uNormalG;
      #ifdef DOUBLE_SIDED
        n.xy *= gl_FrontFacing ? 1.0 : -1.0;
      #endif
      N = normalize( dokuYonu( N ) * n ); }
  #endif
  // ---- kumaş dokusu: K dokumanın yönü, N düz yüzey.  Uv'si olmayan parçada doku bedenin duruşundan üç yüzden izdüşer, eğim deriyle birlikte döner; kolda (|x| > 17 cm) kol boyunca akar
  vec3 K = N, pb = vec3( 0.6, 1.0, 0.5 ); float yuk = 0.5;
  #if defined( DOKUMA ) && DOKUMA == 2
    { vec3 bn = normalize( vDurusN ), w = pow( abs( bn ), vec3( 6.0 ) ); w /= w.x + w.y + w.z; vec3 q = vDurus * uDokuma.x; bool kol = abs( vDurus.x ) > 0.17;
      vec3 tx = texture2D( uDokumaH, q.zy ).rgb, ty = texture2D( uDokumaH, kol ? q.zx : q.xz ).rgb, tz = texture2D( uDokumaH, kol ? q.yx : q.xy ).rgb; vec2 gx = tx.rg * 2.0 - 1.0, gy = ty.rg * 2.0 - 1.0, gz = tz.rg * 2.0 - 1.0; if ( kol ) { gy = gy.yx; gz = gz.yx; }
      vec3 g = vec3( gz.x * w.z + gy.x * w.y, gz.y * w.z + gx.y * w.x, gx.x * w.x + gy.y * w.y ); g -= bn * dot( g, bn ); K = normalize( N + vDuruN * g * uDokuma.y ); dc.rgb *= 1.0 - uDokuma.z * ( 1.0 - 2.0 * ( tx.b * w.x + ty.b * w.y + tz.b * w.z ) );
      #ifdef BOYA
        yuk = tx.b * w.x + ty.b * w.y + tz.b * w.z; pb = texture2D( uPbrH, q.zy ).rgb * w.x + texture2D( uPbrH, kol ? q.zx : q.xz ).rgb * w.y + texture2D( uPbrH, kol ? q.yx : q.xy ).rgb * w.z;
      #endif
    }
  #elif defined( DOKUMA )
    { vec3 d = texture2D( uDokumaH, vUv * uDokuma.x ).rgb; vec2 e = ( d.rg * 2.0 - 1.0 ) * uDokuma.y; mat3 t = dokuYonu( N ); K = normalize( N + t[ 0 ] * e.x + t[ 1 ] * e.y ); dc.rgb *= 1.0 - uDokuma.z * ( 1.0 - 2.0 * d.b );
      #ifdef BOYA
        yuk = d.b; pb = texture2D( uPbrH, vUv * uDokuma.x ).rgb;
      #endif
    }
  #endif
  #if defined( GOVDECIZIK ) && ! defined( YUZ ) && ! defined( SAC )      // çizilmiş beden: doku fısıldar, gölgenin kenarını ilmek bozmaz
    K = normalize( mix( K, N, 0.65 ) ); pb = mix( pb, vec3( pb.r, 1.0, 0.5 ), 0.65 ); yuk = mix( yuk, 0.5, 0.75 );
  #endif
  // ---- albedo
  vec3 a = dc.rgb * uTon;
  #if defined( SAC_RENGI ) && SAC_RENGI == 2      // doygun pembe, leylak, camgöbeği; beyaza patlamaz
    a = max( mix( vec3( parlaklik( a ) ), a, 1.7 ), 0.0 ); a *= min( 1.0, 0.60 / max( max( a.r, max( a.g, a.b ) ), 0.001 ) );
  #elif defined( SAC_RENGI )      // köklerde koyu kızıl, uçlarda kehribar
    float hk = smoothstep( 0.03, 0.26, parlaklik( a ) );
    a = mix( a, mix( vec3( 0.26, 0.035, 0.008 ), mix( vec3( 0.90, 0.150, 0.016 ), vec3( 1.0, 0.30, 0.045 ), smoothstep( 0.55, 1.0, hk ) ), smoothstep( 0.0, 0.55, hk ) ), 0.9 );
  #endif
  #ifdef ALLIK
    vec2 y1 = ( vUv - vec2( 0.31, 0.63 ) ) * vec2( 1.0, 1.35 ), y2 = ( vUv - vec2( 0.69, 0.63 ) ) * vec2( 1.0, 1.35 );
    a = mix( a, a * vec3( 1.0, 0.70, 0.74 ) + vec3( 0.03, 0.0, 0.0 ), clamp( ( exp( - dot( y1, y1 ) / 0.0040 ) + exp( - dot( y2, y2 ) / 0.0040 ) ) * uAllik * 0.55, 0.0, 0.6 ) );
  #endif
  #ifdef BEYAZ
    a *= mix( vec3( 1.0 ), uBeyaz, smoothstep( 0.35, 0.80, parlaklik( a ) ) );
  #endif
  float l0 = parlaklik( a ), koyu = 1.0 - smoothstep( uMaske.x, uMaske.y, l0 );
  #ifdef KALDIR
    float kk = 1.0 - smoothstep( 0.02, 0.2, l0 ); a = a * ( 1.0 + 1.5 * kk ) + uKaldir * kk;
  #endif
  #ifdef SAC
    a *= min( 1.0, uAydinlik / max( l0, 1e-3 ) );
  #endif
  #ifdef SIYAH
    a = mix( a, vec3( l0 * 0.8 ), uSiyah * ( 1.0 - smoothstep( 0.10, 0.35, l0 ) ) );
  #endif
  // ---- ince deri dokusu: P pürüzlü yüzey, N düz yüzey.  Yakında görünür, titreyecek kadar incelince söner
  vec3 P = K; float puruz = 0.5;
  #ifdef PURUZ
    { vec2 g = vUv * uPuruz.y; float k = uPuruz.x * 0.0008 * ( 1.0 - smoothstep( 0.3, 0.8, length( fwidth( g ) ) ) );
      if ( k > 0.0 ) { puruz = gurultu( g ) * 0.65 + gurultu( g * 2.13 + 7.1 ) * 0.35; float h = puruz * k; vec2 dh = vec2( dFdx( h ), dFdy( h ) ); vec3 sx = dFdx( - vBakis ), sy = dFdy( - vBakis ), r1 = cross( sy, K ), r2 = cross( K, sx ); float dt = dot( sx, r1 );
        P = normalize( abs( dt ) * K - sign( dt ) * ( dh.x * r1 + dh.y * r2 ) + vec3( 1e-12, 0.0, 0.0 ) ); } }
  #endif
  // ---- ışık
  vec3 V = normalize( vBakis ); float NL = dot( N, uAnaY ), golge = anaGolge(), gp = mix( 1.0, golge, uBant.w ), nv = saturate( dot( P, V ) ), fr = 1.0 - nv;
  vec3 col = RECIPROCAL_PI * ( ( uAnaR * basamak( a, NL, golge ) + uOnR * basamak( a, dot( N, uOnY ), 1.0 ) ) * uIsik + mix( uYer, uGok, 0.5 * dot( N, uUst ) + 0.5 ) * a );
  float lit = smoothstep( -0.02, 0.10, NL ) * gp, ao = texture2D( uAoD, gl_FragCoord.xy / uAoBoy ).r;
  #ifdef DOKUMA      // dokuma ışığı kırar: basamak düz yüzeyi okur, ilmekler üstüne biner
    col *= 1.0 + 1.15 * ( dot( P, uAnaY ) - NL ) * mix( 0.25, 1.0, lit );
  #endif
  #if defined( TEN )
    col *= mix( 1.0, ao, uAoK * 0.6 );
  #elif defined( YUZ )
    col *= mix( 1.0, ao, uAoK * 0.9 );
  #else
    col *= mix( 1.0, ao, uAoK );
  #endif
  #if defined( TEN ) || defined( YUZ )
    col = mix( col, col * vec3( 1.0, 0.62, 0.52 ), ( 1.0 - ao ) * 0.55 );
  #endif
  { float sw = mix( 0.035, 0.32, uGolgeBandi.y ), t0 = 0.10 * ( 1.0 - uGolgeBandi.y ), lb = smoothstep( t0 - 0.5 * sw, t0 + sw, NL ) * gp; vec3 tn = uGolgeTonu / max( max( uGolgeTonu.r, uGolgeTonu.g ), max( uGolgeTonu.b, 1e-3 ) );
    col *= mix( vec3( 1.0 ), mix( vec3( 1.0 ), tn * mix( 0.60, 0.9, uGolgeBandi.y ), uGolgeBandi.x ), 1.0 - lb ); }
  #if defined( TEN ) || defined( YUZ )      // derinin altından geçen ışık, gölgede sıcak dönüş, sıyıran açıda ince parlaklık
    col += a * vec3( 0.85, 0.28, 0.16 ) * ( smoothstep( -0.10, 0.22, NL ) * ( 1.0 - smoothstep( 0.22, 0.60, NL ) ) * 0.24 * mix( 0.35, 1.0, golge ) );
    col += a * vec3( 0.34, 0.17, 0.11 ) * ( ( 1.0 - lit ) * 0.50 );
    #ifdef GOLGE_ALIR
      if ( uTenK > 0.0 ) { vec2 da = derinAlti(); float sar = saturate( ( NL + 0.35 ) / 1.35 );
        col += uTenK * RECIPROCAL_PI * uAnaR * a * ( vec3( 1.0, 0.30, 0.14 ) * ( max( da.x * sar - golge * saturate( NL ), 0.0 ) * 0.75 ) + vec3( 1.75, 0.20, 0.05 ) * ( da.y * ( 1.0 - lit ) * ( 0.45 + 1.1 * pow( saturate( - dot( V, normalize( uAnaY + N * 0.25 ) ) * 0.5 + 0.5 ), 2.0 ) ) ) ); }
    #endif
    col += vec3( 1.0, 0.86, 0.74 ) * ( pow( fr, 4.0 ) * lit * 0.07 );
    col += a * lambalar( - vBakis, N, 0.65 ) * mix( 1.0, ao, 0.5 );
    col *= mix( 0.66, 1.0, smoothstep( -0.45, 0.85, NL ) );
  #else
    col += a * lambalar( - vBakis, P, 0.25 ) * ( 0.4 * mix( 1.0, ao, 0.5 ) );
  #endif
  #if defined( KUMAS ) || defined( SERT )
    col *= mix( 0.88, 1.0, smoothstep( -0.20, 0.90, NL ) );
  #endif
  #ifdef KUMAS
    col += vec3( 0.010, 0.014, 0.019 ) * ( pow( max( dot( P, uYan ), 0.0 ), 1.7 ) * ( 0.45 + 0.55 * golge ) );
  #endif
  #ifdef DOLGU
    col += a * uTenDolgu * ( uDolgu * 0.8 * saturate( dot( P, normalize( vec3( -0.2, 0.38, 1.0 ) ) ) * 0.8 + 0.2 ) );
  #endif
  #if defined( UZUN ) && ( defined( PARLAMA ) || defined( YANSIMA ) )      // serit: uzun silindirde (kol, bacak) parlama kısılır
    float serit = 1.0 - vUzun;
  #elif defined( PARLAMA ) || defined( YANSIMA )
    vec3 dx = dFdx( N ), dy = dFdy( N ); float gxx = dot( dx, dx ), gyy = dot( dy, dy ), gxy = dot( dx, dy ), tr = gxx + gyy, dq = sqrt( max( 0.0, tr * tr * 0.25 - ( gxx * gyy - gxy * gxy ) ) );
    float serit = smoothstep( 0.12, 0.45, sqrt( ( max( 0.0, tr * 0.5 - dq ) + 1e-6 ) / ( tr * 0.5 + dq + 1e-6 ) ) );
  #endif
  #ifdef PARLAMA      // keskin kenarlı tek parlama + geniş yumuşak pay
    float kb = mix( uKaba, uKaba * 0.5, koyu * uVernik ), NH = max( saturate( dot( N, normalize( uAnaY + V ) ) ) - ( puruz - 0.5 ) * 0.002, 0.0 ), a2 = max( kb * kb, 0.02 ), ct = 1.0 - 0.022 * kb * kb;
    col += uAnaR * mix( vec3( 1.0 ), normalize( a + 0.03 ) * 1.6, 0.35 ) * ( ( smoothstep( ct - 0.0015, ct + 0.0010, NH ) * uParlama.x * ( 1.0 + koyu * uVernik * 1.5 ) + pow( NH, 0.4 / ( a2 * a2 ) ) * uParlama.y ) * lit * serit );
  #endif
  #ifdef PAH      // sert kabuğun yuvarlatılmış kenarı ışığı tutar
    { float ed = 1.0 - abs( dot( normalize( cross( dFdx( - vBakis ), dFdy( - vBakis ) ) + vec3( 1e-12, 0.0, 0.0 ) ), N ) ); col += ( uAnaR * 0.16 + vec3( 0.025 ) ) * ( smoothstep( 0.05, 0.16, ed ) * smoothstep( -0.15, 0.35, NL + 0.3 * nv ) * uPah * ( 0.4 + 0.6 * golge ) ); }
  #endif
  #ifdef YANSIMA      // stüdyo şeritleri keskin biçimler hâlinde; koyu vernikli yerde en güçlü
    { float y = uYansima.x + koyu * uYansima.y, F = 0.2 + 0.8 * pow( fr, 3.0 );
      if ( y > 0.01 ) { vec2 e = sekizyuz( normalize( ( vec4( reflect( - V, P ), 0.0 ) * viewMatrix ).xyz ) ); vec3 ev = mix( yansiAl( e, 0.0 ), yansiAl( e, 1.0 ), 0.1 ); float el = dot( ev, vec3( 0.3, 0.5, 0.2 ) );
        col += ev / max( el, 1e-3 ) * ( min( el, 1.3 ) * smoothstep( 0.30, 0.38, el ) * F * y * 0.45 * serit ) + yansiAl( e, 2.0 ) * ( 0.05 * y * F ); } }
  #endif
  vec3 kt = uKenarR0 + uKenarR1;
  col += ( uAnaR * 0.10 + kt * 0.015 ) * mix( vec3( 1.0 ), uGolgeTonu * 1.6, 0.4 ) * ( pow( fr, 3.0 ) * ( 0.25 + 0.75 * lit ) * uHav );
  #ifdef SAC      // tel boyunca iki parlama, tepede ince halka, alt katlar koyu
    vec3 tel = dokuYonu( N )[ 1 ]; { vec2 d = vec2( dFdx( vUv.y ), dFdy( vUv.y ) ); if ( dot( d, d ) < 1e-11 ) tel = - uYukari; }      // saçının boyası tek noktadan gelen modelde tel yönü okunamaz (karıncalanır): tel aşağı akar sayılır
    tel = normalize( tel - N * dot( tel, N ) + 1e-5 );
    vec3 H = normalize( uAnaY + V ); float wob = gurultu( vUv * vec2( 90.0, 3.0 ) ) - 0.5, d1 = dot( normalize( tel + N * ( -0.06 + 0.10 * wob ) ), H ), d2 = dot( normalize( tel + N * ( 0.24 + 0.14 * wob ) ), H );
    float k1 = pow( sqrt( max( 0.0, 1.0 - d1 * d1 ) ), 70.0 ), k2 = pow( sqrt( max( 0.0, 1.0 - d2 * d2 ) ), 28.0 ), nu = dot( N, uYukari ), ust = smoothstep( 0.80, 0.95, ao ) * ( gl_FrontFacing ? 1.0 : 0.0 );
    vec3 hh = mix( a * 1.8, vec3( 1.0 ), 0.12 );
    col += uAnaR * hh * ( ( k1 * 0.34 * ust + k2 * 0.12 * mix( 0.5, 1.0, ust ) ) * uSacGucu * smoothstep( 0.0, 0.35, NL ) * mix( 1.0, golge, 0.9 ) * smoothstep( 0.0, 0.25, dot( N, V ) ) );
    float jag = ( gurultu( vUv * vec2( 170.0, 3.0 ) ) - 0.5 ) * 0.04;
    col += hh * ( smoothstep( 0.21 + jag, 0.24 + jag, nu ) * ( 1.0 - smoothstep( 0.30 + jag, 0.33 + jag, nu ) ) * smoothstep( 0.35, 0.60, dot( N, V ) ) * ust * 0.05 * ( 0.55 + 0.45 * lit ) );
    col *= mix( 0.60, 1.0, smoothstep( -0.55, 0.25, nu ) ) * mix( 0.50, 1.0, smoothstep( 0.45, 0.90, ao ) );
    #ifdef BOYASAC      // boyalı saç: tutam tutam ton, tel boyunca kırılan gölge, kesik kenarlı parlama halkası
    { float t1 = gurultu( vUv * vec2( 210.0, 2.6 ) ), t2 = gurultu( vUv * vec2( 58.0, 1.4 ) + 3.7 ), t = t1 * 0.45 + t2 * 0.55; vec3 AR = uAnaR * uIsik, ab = a * mix( vec3( 0.62, 0.42, 0.50 ), vec3( 1.22, 1.18, 1.05 ), smoothstep( 0.15, 0.85, t ) );
      float x = NL + ( t - 0.5 ) * 0.62, s = smoothstep( 0.02, 0.10, x ) * smoothstep( 0.30, 0.70, golge + ( t - 0.5 ) * golge * ( 1.0 - golge ) * 2.4 ), aoB = mix( 0.35, 1.0, smoothstep( 0.35, 0.92, ao ) );
      vec3 cev = mix( uYer, uGok, smoothstep( 0.2, 0.8, 0.5 * nu + 0.5 ) ) + lambalar( - vBakis, N, 0.25 ) * 0.5; cev = mix( cev, parlaklik( cev ) * vec3( 1.0, 0.975, 1.09 ), smoothstep( 0.22, 0.45, parlaklik( ab ) ) ); vec3 koyuA = max( mix( vec3( parlaklik( ab ) ), ab, 1.35 ), 0.0 ) * vec3( 0.92, 0.80, 0.98 );
      col = ab * AR * RECIPROCAL_PI * ( s * ( 0.78 + 0.34 * smoothstep( 0.45, 0.60, x ) ) ) + koyuA * cev * aoB;
      float h1 = pow( sqrt( max( 0.0, 1.0 - d1 * d1 ) ), 42.0 ) * ( 0.62 + 0.76 * t1 ), h2 = pow( sqrt( max( 0.0, 1.0 - d2 * d2 ) ), 16.0 ) * ( 0.5 + 0.9 * t2 ), yon = smoothstep( 0.0, 0.3, dot( N, V ) ) * ust;
      col += AR * mix( ab * 2.2, vec3( 1.0, 0.80, 0.58 ), 0.42 ) * ( smoothstep( 0.52, 0.62, h1 ) * 0.17 * yon * s ) + ( AR * s * 0.5 + cev * 0.6 ) * ab * ( smoothstep( 0.42, 0.60, h2 ) * 0.34 * yon );
      lit = s; }
    #endif
  #endif
  #ifdef BOYA      // toon biçim, PBR yüzey: yukarıdaki ışığın yerine geçer
  { vec3 L = uAnaY, ab = a * mix( vec3( 0.84, 0.83, 0.86 ), vec3( 1.12, 1.07, 0.98 ), pb.b ), AR = uAnaR * uIsik;
    #ifdef NOTR      // dokuya boyanmış pembe gölge de beyazın kendi tonuna gelir
      ab = mix( ab, parlaklik( ab ) * vec3( 1.085, 0.995, 0.83 ), 0.85 );
    #endif
    float metal = uPbr.x, r = clamp( pb.r * uPbr.y + uPbr.z, 0.08, 1.0 ), oyuk2 = pb.g, PL = dot( P, L ), NV = max( dot( P, V ), 0.05 );
    // gölgenin kenarı: düz yüzeyin eğimi, kumaşın ilmeğiyle ve boyanın lekesiyle kırılır
    float leke = ( yuk - 0.5 ) * 0.55 + ( pb.b - 0.5 ) * 0.9, x = NL + 0.40 * ( PL - NL ) + leke * uFirca;
    #if defined( TEN ) || defined( YUZ )
      x = NL + 0.10 * ( PL - NL ) + leke * uFirca;
    #endif
    float g2 = smoothstep( 0.30, 0.70, golge + leke * uFirca * golge * ( 1.0 - golge ) * 4.0 ), w = max( 0.035, fwidth( x ) * 0.75 ), s1 = smoothstep( 0.02 - w, 0.02 + w, x ), s2 = smoothstep( 0.52 - w * 1.4, 0.52 + w * 1.4, x ), s;
    #if defined( TEN ) || defined( YUZ )
      w = 0.085; s1 = smoothstep( 0.04 - w, 0.04 + w, x );
    #endif
    #ifdef YUZ      // yüz: çizilmiş yumuşak gölge; saçın düşürdüğü gölge kalır ama kirletmez
      g2 = mix( 1.0, g2, 0.70 );
      #ifdef YUZGOLGE      // yüzün gölgesi yüzün üstüne çizilir (uv önden açılmış): ışık döndükçe kenar yüzde yürür.  q.x artı: ışık yanı;  0.54 göz, 0.65 burun, 0.76 ağız
        { float lx = dot( L, uKafaX ), t = atan( abs( lx ), dot( L, uKafaF ) ) / PI, y = vUv.y, kx = ( vUv.x - 0.5 ) * ( lx < 0.0 ? -1.0 : 1.0 ); vec3 c = vec3( y - 0.54, y - 0.665, y - 0.80 ) / vec3( 0.050, 0.062, 0.050 ); c *= c;
          float e = mix( -0.56, 0.56, saturate( ( t - 0.15 ) / 0.7 ) ) - 0.115 + 0.030 * exp( - c.x ) - 0.085 * exp( - c.y ) - 0.05 * smoothstep( 0.44, 0.20, y ) + 0.10 * smoothstep( 0.78, 0.95, y ), ow = 0.006 + fwidth( kx );
          float py = saturate( ( y - 0.575 ) / 0.095 ), bur = smoothstep( -0.004, 0.004, - kx ) * smoothstep( 0.0, 0.006, 0.040 * py * smoothstep( 0.16, 0.34, t ) + kx ) * step( 0.575, y ) * ( 1.0 - smoothstep( 0.668, 0.676, y ) );
          s1 = smoothstep( - ow, ow, kx - e ) * ( 1.0 - bur ); g2 = mix( g2, 1.0, smoothstep( 0.42, 0.50, y ) ); x = 0.4; }
      #endif
    #endif
    #if defined( GOVDECIZIK ) && ! defined( YUZ )
      w = max( 0.022, fwidth( x ) ); s1 = smoothstep( 0.10 - w, 0.10 + w, x ); g2 = smoothstep( 0.44, 0.56, golge ); s2 = 0.5;
      #ifdef TEN
        w = 0.06; s1 = smoothstep( 0.06 - w, 0.06 + w, x ); g2 = mix( 1.0, g2, 0.75 );
      #endif
    #endif
    s = s1 * g2;
    // girintinin rengi: siyah değil, kumaşın doygun koyusu
    vec3 derin = ab * ab * 1.1 + ab * vec3( 0.16, 0.08, 0.12 ), yz = mix( derin, ab, mix( 1.0, oyuk2, 0.85 * min( 1.0, uDokuma.y * 1.25 ) ) ), gol = max( mix( vec3( parlaklik( yz ) ), yz, GOLGE_DOY ), 0.0 );
    #if defined( TEN ) || defined( YUZ )
      ab = a * mix( vec3( 0.97, 0.95, 0.94 ), vec3( 1.03, 1.03, 1.03 ), pb.b ); yz = ab; gol = ab * vec3( 1.20, 0.79, 0.64 );      // tende gölge kana yakın: göğün mavisi karışmaz
    #endif
    float hem = 0.5 * dot( P, uUst ) + 0.5, aoB = mix( 1.0, ao, uAoK ); vec3 gokY = mix( uYer, uGok, smoothstep( 0.25, 0.75, hem ) ), cev = gokY + lambalar( - vBakis, P, 0.25 ) * 0.5;
    #if defined( TEN ) || defined( YUZ )
      cev = mix( cev, vec3( parlaklik( cev ) ), 0.85 ) * vec3( 1.12, 0.97, 0.90 ) * 1.12;
    #else
      cev = mix( cev, vec3( parlaklik( cev ) ) * GOLGE_SICAK, 0.80 );      // kumaşın kendi rengi gölgede kaybolmasın
    #endif
    vec3 yay = yz * AR * RECIPROCAL_PI * ( s * ( 0.80 + 0.26 * s2 ) ) + gol * ( cev + uOnR * RECIPROCAL_PI * smoothstep( -0.1, 0.5, dot( P, uOnY ) ) ) * aoB;
    yay += ab * GOLGE_KENAR * AR * RECIPROCAL_PI * ( s1 * ( 1.0 - s1 ) * 4.0 * g2 * 0.30 );      // gölge kenarında ısınan şerit
    // GGX parlama; sonra basamağa çekilir: pürüzlüde yumuşak, cilalıda kesik
    vec3 H = normalize( L + V ), F0 = mix( vec3( 0.045 ), ab, metal ); float al = r * r, NH = saturate( dot( P, H ) ), dd = NH * NH * ( al * al - 1.0 ) + 1.0, D = al * al / ( PI * dd * dd ), PLs = saturate( PL ), Vv = 0.5 / ( mix( 2.0 * PLs * NV, PLs + NV, al ) + 1e-3 );
    vec3 Fr = F0 + ( 1.0 - F0 ) * pow( 1.0 - saturate( dot( H, V ) ), 5.0 ); float sp = min( D * Vv, 14.0 ) * PLs, kes = ( smoothstep( 0.22, 0.34, sp ) * 0.35 + smoothstep( 0.9, 1.25, sp ) * 1.1 + smoothstep( 3.2, 4.2, sp ) * 2.6 );
    vec3 par = Fr * AR * ( mix( sp, kes, 0.70 * ( 1.0 - smoothstep( 0.45, 0.85, r ) ) ) * g2 * oyuk2 );
    // çevrenin yansıması: stüdyo şeritleri, pürüze göre keskinden bulanığa
    vec2 e = sekizyuz( normalize( ( vec4( reflect( - V, P ), 0.0 ) * viewMatrix ).xyz ) ); vec3 ev = r < 0.45 ? mix( yansiAl( e, 0.0 ), yansiAl( e, 1.0 ), saturate( r / 0.45 ) ) : mix( yansiAl( e, 1.0 ), yansiAl( e, 2.0 ), saturate( ( r - 0.45 ) / 0.35 ) );
    float el = parlaklik( ev ); ev *= mix( 1.0, ( smoothstep( 0.10, 0.18, el ) * 0.4 + smoothstep( 0.45, 0.62, el ) * 0.8 ) / max( el, 0.2 ), 0.55 * metal );
    vec3 Fe = F0 + ( max( vec3( 1.0 - r ), F0 ) - F0 ) * pow( 1.0 - NV, 5.0 ); par += Fe * ( ev * mix( 0.35, 0.85, metal ) + cev * mix( 0.5, 1.6, metal ) ) * ( aoB * oyuk2 * mix( 0.55, 1.0, s ) );
    // kumaşın havı: sıyıran açıda ışığı tutan tüy
    vec3 hv = mix( ab, vec3( parlaklik( ab ) ), 0.3 ) * ( uAnaR * RECIPROCAL_PI * s + cev * 0.8 ) * ( pow( 1.0 - NV, 2.6 ) * uHav * 5.0 * smoothstep( 0.45, 0.8, r ) );
    #if defined( TEN ) || defined( YUZ )
      yay += ab * uTenDolgu * ( uDolgu * 0.9 * saturate( dot( N, normalize( vec3( -0.2, 0.38, 1.0 ) ) ) * 0.8 + 0.2 ) ); yay = mix( yay, yay * vec3( 1.0, 0.60, 0.50 ), ( 1.0 - ao ) * 0.6 );
      #ifdef GOLGE_ALIR
        #ifdef YUZGOLGE
          const float icten = 0.0;
        #else
          const float icten = 1.0;
        #endif
        if ( uTenK * icten > 0.0 ) { vec2 da = derinAlti(); yay += uTenK * RECIPROCAL_PI * uAnaR * a * vec3( 1.75, 0.20, 0.05 ) * ( da.y * ( 1.0 - lit ) * ( 0.45 + 1.1 * pow( saturate( - dot( V, normalize( uAnaY + N * 0.25 ) ) * 0.5 + 0.5 ), 2.0 ) ) ); }
      #endif
      #if defined( TEN ) && ( defined( GOVDECIZIK ) || defined( GOVDEDUZ ) )      // bedenin teni yüzün rengine gelir
        yay = mix( yay, ab * parlaklik( yay ) / max( parlaklik( ab ), 0.02 ), 0.60 ) * vec3( 1.04, 0.985, 0.90 );
      #endif
      hv *= 0.0;
      #ifdef YUZGOLGE
        yay = mix( yay * vec3( 1.02, 0.86, 0.82 ), yay * 1.10, s );
      #endif
    #endif
    #if defined( GOVDECIZIK ) && ! defined( YUZ )
      par *= mix( 0.35, 1.0, metal ); hv *= 0.25;
    #endif
    col = yay * ( 1.0 - metal ) + par * uPbr.w + hv; lit = s; }
  #endif
  // ---- kenar ışığı: ince, ana ışığın vurduğu silüette
  vec3 kr = mix( vec3( 1.0 ), a * 2.0 + 0.25, 0.5 ); float ks = smoothstep( 0.76, 0.84, fr ) * smoothstep( 0.0, 0.3, NL ) * mix( 1.0, golge, 0.8 ) * uKenarPay;
  #ifdef SAC
    ks *= 0.35;
  #endif
  col += ( uAnaR * 0.20 + kt * 0.04 ) * kr * ks;
  col += ( uKenarR0 * smoothstep( 0.1, 0.6, dot( P, uKenarY0 ) ) + uKenarR1 * smoothstep( 0.1, 0.6, dot( P, uKenarY1 ) ) ) * kr * ( smoothstep( 0.87, 0.94, fr ) * 0.08 );
  #if defined( DUZISIK ) && ( defined( YUZ ) || ( defined( TEN ) && ( defined( GOVDECIZIK ) || defined( GOVDEDUZ ) ) ) )      // düz yüz güneşe tam dönünce bütün yüzey birden patlar: ışık kendi rengine göre yumuşak tavana yaslanır, sıcaklığı kalır
    { float pa = max( parlaklik( a ), 0.05 ), m = parlaklik( col ) / pa, f = max( m - uYuzT, 0.0 ); if ( f > 0.0 ) col = mix( col / m, a * vec3( 1.04, 0.98, 0.92 ), 0.5 ) * ( uYuzT + f / ( 1.0 + f / ( 0.35 * uYuzT ) ) ); }
  #endif
  #ifdef ISIMA
    col += isima();
  #endif
  col = saglam( col, a * 0.30 );
  #if defined( BOYA ) || defined( BOYASAC )      // çok doygun renk neon gibi bağırmasın: kendi parlaklığına doğru çekilir ve hafif koyulur; ten ve krem dokunulmaz
    { float mk = max( col.r, max( col.g, col.b ) ), nk = min( col.r, min( col.g, col.b ) ), dk = smoothstep( 0.70, 0.98, 1.0 - nk / max( mk, 1e-4 ) ); col = mix( col, vec3( mix( parlaklik( col ), mk * 0.32, 0.6 ) ), 0.13 * dk ) * ( 1.0 - 0.15 * dk ); }
  #endif
  #ifdef TAVAN
    col = mix( col, uTavan, smoothstep( uTavanA.x, uTavanA.y, dot( col, vec3( 0.3, 0.6, 0.1 ) ) ) );
  #endif
  #ifdef SAYDAM
    gl_FragColor = vec4( col, min( dc.a, 1.0 ) );
  #else
    gl_FragColor = vec4( col, 1.0 );
  #endif
}
#endif
`;
