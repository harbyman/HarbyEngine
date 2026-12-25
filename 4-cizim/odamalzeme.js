// odamalzeme.js: three'nin ışık alan malzemelerini çizimin gölge süzgecine ve köşe karartmasına bağlar.  cizim.js sahnedeki her malzeme için kendisi çağırır; düz MeshStandardMaterial kullanan sahne de çalışır.
// Karartmayı kendi okuyan malzemeye (ortak/oda/atolye.js) dokunmaz, yalnız eksik değerini tamamlar.
import * as THREE from 'three';
const bagli = new WeakSet(),
  var_ = (f, ad) => new RegExp(`uniform [^;]*\\b${ad}\\b`).test(f);
const KARARTMA = /* glsl */ `#include <aomap_fragment>
  { float k = mix( 1.0, texture2D( uAoTex, ( gl_FragCoord.xy - uAoVp.xy ) / uAoVp.zw ).r, uAoK ); reflectedLight.indirectDiffuse *= k; reflectedLight.indirectSpecular *= k; reflectedLight.directDiffuse *= mix( 1.0, k, 0.7 ); reflectedLight.directSpecular *= mix( 1.0, k, 0.5 ); }`;

// ao: { uAoTex, uAoVp, uAoK } ya da yok (oyuncunun üstündeki pbr parça);  faz, suz: gölge süzgecinin paylaşılan değerleri
export function odaMalzemesi(m, { ao = null, faz, suz }) {
  if (bagli.has(m) || m.isMeshBasicMaterial || (m.isShaderMaterial && !m.lights)) return m;
  bagli.add(m);
  const once = m.onBeforeCompile,
    anahtar =
      m.customProgramCacheKey === THREE.Material.prototype.customProgramCacheKey ? () => once.toString() : m.customProgramCacheKey.bind(m),
    karart = ao && !m.isShaderMaterial && !m.transparent;
  m.onBeforeCompile = (sh, r) => {
    once.call(m, sh, r);
    let f = sh.fragmentShader;
    const ekle = (ad, tur, deger) => {
      sh.uniforms[ad] ??= deger;
      if (!var_(f, ad)) f = `uniform ${tur} ${ad};\n` + f;
    };
    if (karart && !var_(f, 'uAoTex') && f.includes('#include <aomap_fragment>')) {
      ekle('uAoTex', 'sampler2D', ao.uAoTex);
      ekle('uAoVp', 'vec4', ao.uAoVp);
      ekle('uAoK', 'float', ao.uAoK);
      f = f.replace('#include <aomap_fragment>', KARARTMA);
    }
    ekle('uFaz', 'vec2', faz);
    ekle('uSuz', 'vec4', suz);
    sh.fragmentShader = f;
  };
  m.customProgramCacheKey = () => anahtar() + (karart ? '|karartmali' : '|suzgec');
  m.needsUpdate = true;
  return m;
}
