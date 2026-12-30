// etek.js: iki zincirin arasında kalan kumaş uyluğun içinden geçecekse köşe köşe dışarı alınır (2-fizik/etek.mjs'in üçüncü parçası).
//   Sayılar kemik dokusunun sonundaki 4 boş kemiğe yazılır: aynı doku gölgeye, derinliğe ve hıza da gittiği için kumaş hepsinde aynı yerdedir.
import * as THREE from 'three';
export const EK = 4; // dokunun sonunda ayrılan kemik
const S = (a, b, x) => { const u = Math.max(0, Math.min(1, (x - a) / (b - a))); return u * u * (3 - 2 * u); };
export const ETEK = /* glsl */ `
#ifdef USE_SKINNING
attribute vec2 etek;      // x: köşenin etek kemiklerine bağlı payı, y: katmanın payı (m)
vec4 etekOku( highp sampler2D t, int k ) { ivec2 b = textureSize( t, 0 ); int j = b.x * b.y - ${EK * 4} + k; return texelFetch( t, ivec2( j % b.x, j / b.x ), 0 ); }
vec3 etekIt( highp sampler2D t, vec3 P, vec3 B ) {
  vec4 son = etekOku( t, 15 ); if ( etek.x < 0.01 || son.w < 0.5 ) return P;
  mat3 C = mat3( etekOku( t, 10 ).xyz, etekOku( t, 11 ).xyz, etekOku( t, 12 ).xyz );
  for ( int i = 0; i < 2; i ++ ) { int o = i * 5; vec4 h = etekOku( t, o ); vec3 H = h.xyz, a = etekOku( t, o + 1 ).xyz - H; mat3 T = mat3( etekOku( t, o + 2 ).xyz, etekOku( t, o + 3 ).xyz, etekOku( t, o + 4 ).xyz );
    float sg = i == 0 ? 1.0 : -1.0, fi = h.w; vec3 n0 = normalize( vec3( B.x - sg * son.x, 0.0, B.z - son.y ) + 1e-5 );
    float iz = fi > 0.0 ? smoothstep( -0.90, 0.50, n0.z ) : smoothstep( -0.55, 0.85, - n0.z ), s = clamp( dot( P - H, a ) / dot( a, a ), 0.0, 1.0 );
    vec3 n = normalize( mix( C * n0, T * n0, iz ) ), c = P - H - a * s; float dn = dot( c, n ), pp = max( dot( c, c ) - dn * dn, 0.0 ), r = 0.0875 - 0.006 * smoothstep( 0.0, 0.45, s ) - 0.031 * smoothstep( 0.3, 1.0, s ) + etek.y;
    float ds = sqrt( max( r * r - pp, 0.0 ) ), x = ( dn - ds ) / 0.005, f = x > 8.0 ? dn : ds + 0.005 * log( 1.0 + exp( x ) ) + 0.18 * max( min( dn - ds, 0.0 ), -0.03 );
    float k = ( 1.0 - smoothstep( 0.72 * r, r, sqrt( pp ) ) ) * ( 1.0 - smoothstep( 0.80, 0.98, s ) ) * ( 1.0 - 0.7 * smoothstep( 0.3, 0.8, - n0.z ) * ( 1.0 - smoothstep( 0.0, 0.5, sg * n0.x ) ) );
    P += n * ( f - dn ) * k * etek.x; }
  return P; }
#endif
`;
export const ITEK = `
  #if defined( USE_SKINNING ) && ! defined( USE_INSTANCING )
    transformed = etekIt( boneTexture, transformed, position );
  #endif`;
// köşe payları.  Etek üstte, kırmızı pile 3,5 mm, astar 7 mm altında: üçü aynı yüzeye itilince alttaki üste çıkar; zincir 2 mm üstte
export function etekPayi(o, ad) {
  const A = o.geometry.attributes, K = o.skeleton?.bones.map(b => /_Skirt/.test(b.name));
  if (!K?.some(Boolean) || !A.skinIndex) return null;
  const n = A.position.count, w = new Float32Array(n * 2), kat = /Lining/.test(ad) ? -0.007 : /Satin/.test(ad) ? -0.0035 : /Gold/.test(ad) ? 0.002 : 0; let var_ = false;
  for (let i = 0; i < n; i++) { let t = 0; for (let q = 0; q < 4; q++) if (K[A.skinIndex.getComponent(i, q)]) t += A.skinWeight.getComponent(i, q); w[i * 2] = S(0.25, 0.75, t); w[i * 2 + 1] = kat; if (w[i * 2] > 0.01) var_ = true; }
  return var_ ? w : null;
}
// iskeletin sayıları -> doku.  I: Iskelet
export function etekSayilari(I, W0) {
  const no = ad => { for (const [k, i] of I.ad) if (k === ad) return i; return -1; }, kal = no('J_Bip_C_Hips'), U = [no('J_Bip_L_UpperLeg'), no('J_Bip_R_UpperLeg')], D = [no('J_Bip_L_LowerLeg'), no('J_Bip_R_LowerLeg')];
  if (kal < 0 || U.concat(D).some(i => i < 0)) return null;
  const don = (W, i) => { const m = new THREE.Matrix3().fromArray(W, i * 12), e = m.elements; for (let c = 0; c < 3; c++) { const l = Math.hypot(e[c * 3], e[c * 3 + 1], e[c * 3 + 2]) || 1; for (let r = 0; r < 3; r++) e[c * 3 + r] /= l; } return m; };
  const geri = i => don(W0, i).transpose(), g = { k: geri(kal), u: U.map(geri) }, O = [Math.abs(W0[U[0] * 12 + 9]), W0[U[0] * 12 + 11]], v = new THREE.Vector3(), q = new THREE.Quaternion();
  const one = i => { v.fromArray(I.P, D[i] * 3).applyQuaternion(q.fromArray(I.Q, U[i] * 4)).normalize(); return Math.atan2(v.z, -v.y) * S(0.12, 0.35, Math.hypot(v.y, v.z)); }, f0 = [one(0), one(1)];
  return T => { const bas = T.length - EK * 16, yaz = (k, x, y, z, w = 0) => { const o = bas + k * 4; T[o] = x; T[o + 1] = y; T[o + 2] = z; T[o + 3] = w; }, mat = (k, m) => { const e = m.elements; for (let c = 0; c < 3; c++) yaz(k + c, e[c * 3], e[c * 3 + 1], e[c * 3 + 2]); }, W = I.W;
    for (let i = 0; i < 2; i++) { const h = U[i] * 12 + 9, d = D[i] * 12 + 9; yaz(i * 5, W[h], W[h + 1], W[h + 2], one(i) - f0[i]); yaz(i * 5 + 1, W[d], W[d + 1], W[d + 2]); mat(i * 5 + 2, don(W, U[i]).multiply(g.u[i])); }
    mat(10, don(W, kal).multiply(g.k)); yaz(15, O[0], O[1], 0, 1); };
}
