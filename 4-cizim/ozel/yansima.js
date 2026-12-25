// yansima.js: düzlem yansıması; ıslak taş, su birikintisi, cilalı zemin.  Dünya, düzlemin öbür yanındaki eş kameradan çizilir; zemin o resmi kendi pürüzüyle okur.
//   const Y = yansimaKur({ en, boy, nokta: [0, 0, 0], yon: [0, 1, 0], oran: 0.5, ornek: 8 })
//   sahneKur'un dönüşünde:  once: a => Y.once({ ...a, gizle: [zemin] })              (çizim aşaması her örnekte çağırır; yansımayı okuyan yüzey o çizimde gizlenmeli, yoksa kart kendi okuduğu dokuya yazmaya kalkar)
//   zeminin malzemesinde:   uniforms'a Y.U, parça gölgelendiricisine Y.GLSL, sonra
//       vec3 yansima( vec3 yer, vec3 n, float puruz, float uzak )                       yer, n: dünya konumu ve normali (pürüzlü olabilir)   puruz: 0 ayna, 1 mat
//       uzak: yansıyan şeyin ışın boyunca uzaklığı (m).  Bilinen bir cephe varsa ışınla kesiştir; bilinmiyorsa birkaç metre ver.  Yakın şey keskin, uzak şey dağınık çıkar.
//   Dönen renk doğrusal ışıktır; Fresnel ve ıslaklık payını zemin kendisi çarpar.
import * as THREE from 'three';
const V = () => new THREE.Vector3();

export function yansimaKur({ en, boy, nokta = [0, 0, 0], yon = [0, 1, 0], oran = 0.5, ornek = 8 }) {
  const N = V()
      .set(...yon)
      .normalize(),
    P = V().set(...nokta),
    w = Math.round(en * oran),
    h = Math.round(boy * oran),
    k2 = new THREE.PerspectiveCamera();
  k2.matrixAutoUpdate = k2.matrixWorldAutoUpdate = false;
  const hedef = new THREE.WebGLRenderTarget(w, h, {
    type: THREE.HalfFloatType,
    format: THREE.RGBAFormat,
    depthBuffer: true,
    generateMipmaps: true,
    minFilter: THREE.LinearMipmapLinearFilter,
    magFilter: THREE.LinearFilter,
  });
  const U = { uYansima: { value: hedef.texture }, uYansimaM: { value: new THREE.Matrix4() }, uYansimaPx: { value: h } },
    YARI = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
  const goz = V(),
    on = V(),
    ust = V(),
    bak = V(),
    don = new THREE.Matrix4(),
    duz = new THREE.Plane(),
    d4 = new THREE.Vector4(),
    q = new THREE.Vector4(),
    ayna = v => v.addScaledVector(N, -2 * v.dot(N));

  function esKamera(kamera) {
    goz.setFromMatrixPosition(kamera.matrixWorld);
    const uz = goz.clone().sub(P).dot(N);
    if (uz <= 0) return false; // kamera düzlemin altında: yansıma yok
    on.set(0, 0, -1).transformDirection(kamera.matrixWorld);
    ust.set(0, 1, 0).transformDirection(kamera.matrixWorld);
    goz.addScaledVector(N, -2 * uz);
    ayna(on);
    ayna(ust);
    k2.position.copy(goz);
    k2.quaternion.setFromRotationMatrix(don.lookAt(goz, bak.copy(goz).add(on), ust));
    k2.updateMatrix();
    k2.matrixWorld.copy(k2.matrix);
    k2.matrixWorldInverse.copy(k2.matrixWorld).invert();
    k2.fov = kamera.fov;
    k2.near = kamera.near;
    k2.far = kamera.far;
    const M = k2.projectionMatrix.copy(kamera.projectionMatrix);
    U.uYansimaM.value.copy(YARI).multiply(M).multiply(k2.matrixWorldInverse);
    // yakın kesme yüzeyi zeminin kendisi olsun: altta kalan hiçbir şey resme girmesin (Lengyel, eğik izdüşüm)
    duz.setFromNormalAndCoplanarPoint(N, P).applyMatrix4(k2.matrixWorldInverse);
    d4.set(duz.normal.x, duz.normal.y, duz.normal.z, duz.constant);
    const e = M.elements;
    q.set((Math.sign(d4.x) + e[8]) / e[0], (Math.sign(d4.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14]);
    d4.multiplyScalar(2 / d4.dot(q));
    e[2] = d4.x;
    e[6] = d4.y;
    e[10] = d4.z + 1 - 0.002;
    e[14] = d4.w;
    k2.projectionMatrixInverse.copy(M).invert();
    return true;
  }

  return {
    hedef,
    kamera: k2,
    U,
    once({ renderer, kamera, gor, gizle = [] }) {
      if (esKamera(kamera)) gor(k2, hedef, { gizle });
      else {
        renderer.setRenderTarget(hedef);
        renderer.clear(true, true, false);
      }
    },
    // Pürüz, normalin çevresine GGX dağılımıyla serpilir: eğik bakışta ışık yolu düşeyde uzar, ıslak asfaltın uzun izleri kendiliğinden çıkar
    GLSL: /* glsl */ `
uniform sampler2D uYansima; uniform mat4 uYansimaM; uniform float uYansimaPx;
vec3 yansima( vec3 yer, vec3 n, float puruz, float uzak ) {
  vec3 V = normalize( cameraPosition - yer ), t1 = normalize( cross( n, vec3( 0.0, 0.0, 1.0 ) ) + 1e-4 ), t2 = cross( n, t1 ), top = vec3( 0.0 ); float a = puruz * puruz, pay = 0.0, f = 6.2831853 * fract( sin( dot( gl_FragCoord.xy, vec2( 12.9898, 78.233 ) ) ) * 43758.5453 ) + uFaz.x;      // düzenli desen taşta örgü gibi görünüyordu
 
  for ( int i = 0; i < ${ornek}; i ++ ) {
    float x = ( float( i ) + uFaz.y ) / ${ornek}.0 * 0.86, ac = float( i ) * 2.3999632 + f, c = sqrt( ( 1.0 - x ) / ( 1.0 + ( a * a - 1.0 ) * x ) ), s = sqrt( max( 0.0, 1.0 - c * c ) );
    vec3 m = normalize( t1 * ( cos( ac ) * s ) + t2 * ( sin( ac ) * s ) + n * c ), r = reflect( - V, m ); r.y = abs( r.y ); vec4 q = uYansimaM * vec4( yer + r * uzak, 1.0 ); if ( q.w <= 0.0 ) continue; vec2 u = q.xy / q.w;
    float ic = smoothstep( -0.02, 0.04, min( min( u.x, 1.0 - u.x ), min( u.y, 1.0 - u.y ) ) ), lod = log2( 1.0 + a * uzak / q.w * uYansimaPx * 0.55 ); top += min( textureLod( uYansima, clamp( u, 0.002, 0.998 ), lod ).rgb, vec3( 12.0 ) ) * ic; pay += 1.0;
  }
  return top / max( pay, 1.0 );
}
`,
  };
}
