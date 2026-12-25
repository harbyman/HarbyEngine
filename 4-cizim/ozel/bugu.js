// bugu.js: buğulanan cam.  Arkasını bulandırır; buğu nefesin değdiği yerde büyür, parmağın geçtiği yerde açılır, izin kenarında su toplanır, damla süzülür.
//   const B = buguKur({ en, boy, cam: { x0, x1, y0, y1, z }, nefes, iz, kalinlik, damla, yansima, parlak })
//     nefes     [[an, x, y, kat], ...]       ağzın cam önünde gezdiği yol; her nokta kendi anından sonra buğulanır        yaricap [yatay, düşey] (m); kat: o noktanın yarıçap çarpanı (yoksa 1)
//     iz        [{ n: [[x, y, an], ...], k }]  parmağın çizgileri, her nokta yazıldığı an ile; k: o çizginin kalınlık payı (yoksa 1)      kalinlik  izin yarı eni (m)
//     damla     [{ x, y, an, boy, r }]        izin altından süzülen damlalar: çıktığı yer ve an, ineceği yol, yarıçap
//     izKoyu    parmak izinin içindeki koyuluk (1: olduğu gibi, 0,35: ıslak ve koyu; açık renkli bir şeyin önünde yazı böyle okunur)
//     gecir     buğunun ardındaki bulanık dünyanın payı (0,6: ince buğu; 0,35: süt gibi, yazı daha okunur)
//     yansima   GLSL: "vec3 camYansima( vec3 yer, vec3 yon )"      camda görünen dış dünya (Fresnel payı burada çarpılır)
//   sahneKur'un dönüşünde:  cam: { grup: B.grup, al: B.al }          an() içinde:  B.an(filmin saati, { sut: [r, g, b] })     sut: buğunun kendi ışığı
//     degen: [[x, y, r, pay], ...]   o an cama değen ya da çok yakın duran şeyler (parmak, avuç, alın; en çok 4): çevresi buğunun ardında bile net görünür, geride kalan bulanık kalır
//     koyuluk: 1   buğunun örtüşü bu planda ne kadar (0,6: arkasındaki yüz seçilir)
//     cekil: 0-1   buğu kenarından içeri kurur (0 olduğu gibi, 1 cam temiz); çizgiler onunla gider
//   Bütün hâl zamandan çıkar, birikmez: aynı an hep aynı görüntü.
import * as THREE from 'three';
const NF = 8,
  ND = 10,
  NY = 4;

// İzin haritası: her noktada iki geçiş tutulur.  R, G: parmağın ilk değdiği an ve çizgiye uzaklık (kalınlığın katı);  B, A: sonra daha yakından geçen çizgininki.
// Tek geçiş yetmez: bitişik iki harfin arasında, ikincinin kenarı birincinin saatiyle görünürdü.
function izHaritasi(iz, kalinlik, kutu, genis = 2048) {
  const [x0, y0, x1, y1] = kutu,
    w = genis,
    h = Math.max(4, Math.round((genis * (y1 - y0)) / (x1 - x0))),
    px = (x1 - x0) / w,
    UZAK = 1.8;
  const T1 = new Float32Array(w * h).fill(9e3),
    D1 = new Float32Array(w * h).fill(9),
    T2 = new Float32Array(w * h).fill(9e3),
    D2 = new Float32Array(w * h).fill(9);
  // çizgi keskin köşelerinden bölünür: köşenin iki kolu ayrı geçiştir
  const parca = [];
  for (const { n, k = 1 } of iz) {
    let c = [n[0]];
    const ekle = c => {
      c.k = k;
      parca.push(c);
    };
    for (let i = 1; i < n.length; i++) {
      c.push(n[i]);
      if (i < n.length - 1) {
        const a = Math.atan2(n[i][1] - n[i - 1][1], n[i][0] - n[i - 1][0]),
          b = Math.atan2(n[i + 1][1] - n[i][1], n[i + 1][0] - n[i][0]);
        if (Math.cos(a - b) < 0.6) {
          ekle(c);
          c = [n[i]];
        }
      }
    }
    ekle(c);
  }
  for (const n of parca.sort((a, b) => a[0][2] - b[0][2])) {
    const kal = kalinlik * n.k,
      R = kal * 3.2,
      rk = kal * 1.12,
      X = n.map(p => p[0]),
      Y = n.map(p => p[1]),
      i0 = Math.max(0, Math.floor((Math.min(...X) - R - x0) / px)),
      i1 = Math.min(w - 1, Math.ceil((Math.max(...X) + R - x0) / px)),
      j0 = Math.max(0, Math.floor((Math.min(...Y) - R - y0) / px)),
      j1 = Math.min(h - 1, Math.ceil((Math.max(...Y) + R - y0) / px)),
      en = i1 - i0 + 1,
      d = new Float32Array(en * (j1 - j0 + 1)).fill(1e9),
      t = new Float32Array(d.length).fill(9e3);
    for (let i = 1; i < n.length; i++) {
      const [ax, ay, at] = n[i - 1],
        [bx, by, bt] = n[i],
        dx = bx - ax,
        dy = by - ay,
        L = Math.hypot(dx, dy) || 1e-6,
        k0 = Math.max(i0, Math.floor((Math.min(ax, bx) - R - x0) / px)),
        k1 = Math.min(i1, Math.ceil((Math.max(ax, bx) + R - x0) / px)),
        m0 = Math.max(j0, Math.floor((Math.min(ay, by) - R - y0) / px)),
        m1 = Math.min(j1, Math.ceil((Math.max(ay, by) + R - y0) / px));
      for (let j = m0; j <= m1; j++)
        for (let k = k0; k <= k1; k++) {
          const x = x0 + (k + 0.5) * px - ax,
            y = y0 + (j + 0.5) * px - ay,
            u = Math.max(0, Math.min(L, (x * dx + y * dy) / L)),
            q = Math.hypot(x - (u * dx) / L, y - (u * dy) / L);
          if (q > R) continue;
          const o = (j - j0) * en + k - i0;
          // daire hâlindeki uç bu noktaya ilk ne zaman değer (değmiyorsa: en yakından geçtiği an)
          const dik = Math.abs(x * dy - y * dx) / L,
            geri = dik < rk ? Math.sqrt(rk * rk - dik * dik) : 0,
            z = at + (bt - at) * Math.max(0, Math.min(1, ((x * dx + y * dy) / L - geri) / L));
          if (q <= rk ? d[o] > rk || z < t[o] : q < d[o]) t[o] = z;
          if (q < d[o]) d[o] = q;
        }
    }
    for (let j = j0; j <= j1; j++)
      for (let k = i0; k <= i1; k++) {
        const o = (j - j0) * en + k - i0;
        if (d[o] > 1e8) continue;
        const q = j * w + k,
          u = d[o] / kal;
        if (D1[q] > UZAK) {
          if (u < D1[q]) {
            D1[q] = u;
            T1[q] = t[o];
          }
        } else if (u < D1[q]) {
          if (D2[q] > 8) {
            D2[q] = u;
            T2[q] = t[o];
          } else if (u < D2[q]) {
            if (D1[q] > 1.2) {
              D1[q] = D2[q];
              T1[q] = T2[q];
              T2[q] = t[o];
            }
            D2[q] = u;
          }
        }
      }
  }
  const V = new Uint16Array(w * h * 4),
    hf = THREE.DataUtils.toHalfFloat;
  for (let i = 0; i < w * h; i++) {
    V[i * 4] = hf(T1[i]);
    V[i * 4 + 1] = hf(D1[i]);
    V[i * 4 + 2] = hf(T2[i]);
    V[i * 4 + 3] = hf(D2[i]);
  }
  const t = new THREE.DataTexture(V, w, h, THREE.RGBAFormat, THREE.HalfFloatType);
  t.minFilter = t.magFilter = THREE.NearestFilter;
  t.needsUpdate = true;
  return t;
}

export function buguKur({
  en,
  boy,
  cam,
  nefes = [],
  yaricap = [0.17, 0.115],
  iz = [],
  kalinlik = 0.0055,
  damla = [],
  yansima = 'vec3 camYansima( vec3 yer, vec3 yon ) { return vec3( 0.0 ); }',
  ortu = 0.9,
  gecir = 0.62,
  izKoyu = 1,
}) {
  if (nefes.length > NF || damla.length > ND) throw new Error(`buğu: en çok ${NF} nefes noktası, ${ND} damla`);
  let a = [1e9, 1e9, -1e9, -1e9];
  for (const { n } of iz) for (const [x, y] of n) a = [Math.min(a[0], x), Math.min(a[1], y), Math.max(a[2], x), Math.max(a[3], y)];
  const p = kalinlik * 4,
    kutu = iz.length ? [a[0] - p, a[1] - p, a[2] + p, a[3] + p] : [0, 0, 1, 1];
  const v4 = (n, L) => Array.from({ length: n }, (_, i) => new THREE.Vector4(...(L[i] || [0, 0, 1e6, 0]))),
    bos = new THREE.DataTexture(new Uint8Array(4), 1, 1);
  bos.needsUpdate = true;
  const U = {
    uKeskin: { value: bos },
    uAz: { value: bos },
    uOrta: { value: bos },
    uCok: { value: bos },
    uBoy: { value: new THREE.Vector2(en, boy) },
    uT: { value: 0 },
    uSut: { value: new THREE.Vector3(0.3, 0.3, 0.32) },
    uIz: { value: iz.length ? izHaritasi(iz, kalinlik, kutu) : bos },
    uIzKutu: { value: new THREE.Vector4(...kutu) },
    uIzVar: { value: iz.length ? 1 : 0 },
    uKalin: { value: kalinlik },
    uOrtu: { value: ortu },
    uGecir: { value: gecir },
    uIzKoyu: { value: izKoyu },
    uCekil: { value: 0 },
    uNefes: {
      value: v4(
        NF,
        nefes.map(([t, x, y, kat = 1], i) => [x, y, t, kat * (0.94 + 0.12 * ((i * 0.618) % 1))]),
      ),
    },
    uYari: { value: new THREE.Vector2(...yaricap) },
    uDamla: {
      value: v4(
        ND,
        damla.map(d => [d.x, d.y, d.an, d.boy]),
      ),
    },
    uDamlaR: { value: Array.from({ length: ND }, (_, i) => damla[i]?.r ?? 0) },
    uDegen: { value: Array.from({ length: NY }, () => new THREE.Vector4(0, 0, 0.05, 0)) },
  };
  const m = new THREE.ShaderMaterial({
    name: 'buğulu cam',
    uniforms: U,
    transparent: true,
    depthWrite: false,
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor, // çıktı: önceden çarpılmış renk
    vertexShader:
      'varying vec3 vYer; void main() { vec4 y = modelMatrix * vec4( position, 1.0 ); vYer = y.xyz; gl_Position = projectionMatrix * viewMatrix * y; }',
    fragmentShader: /* glsl */ `
#include <common>
varying vec3 vYer; uniform sampler2D uKeskin, uAz, uOrta, uCok, uIz; uniform vec2 uBoy, uYari; uniform vec4 uIzKutu, uNefes[ ${NF} ], uDamla[ ${ND} ], uDegen[ ${NY} ]; uniform float uDamlaR[ ${ND} ], uT, uKalin, uIzVar, uOrtu, uGecir, uIzKoyu, uCekil; uniform vec3 uSut;
float dz( vec2 p ) { return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453 ); }
float gr( vec2 p ) { vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f ); return mix( mix( dz( i ), dz( i + vec2( 1.0, 0.0 ) ), f.x ), mix( dz( i + vec2( 0.0, 1.0 ) ), dz( i + vec2( 1.0, 1.0 ) ), f.x ), f.y ); }
// o ana kadar geçen çizgilerin en yakını.  Önce her dokuda karar verilir, sonra ara değer alınır; tersi, iki geçişin sınırında kıl gibi çizgiler bırakıyordu
float tek( ivec2 i ) { vec4 z = texelFetch( uIz, clamp( i, ivec2( 0 ), textureSize( uIz, 0 ) - 1 ), 0 ); return uT < z.r ? 9.0 : uT < z.b ? z.g : min( z.g, z.a ); }
float uzak( vec2 u ) { vec2 q = u * vec2( textureSize( uIz, 0 ) ) - 0.5, f = fract( q ); ivec2 i = ivec2( floor( q ) ); return mix( mix( tek( i ), tek( i + ivec2( 1, 0 ) ), f.x ), mix( tek( i + ivec2( 0, 1 ) ), tek( i + ivec2( 1, 1 ) ), f.x ), f.y ); }
${yansima}
// nefesin bıraktığı buğu: ortası dolu, kenarı yumuşakça seyrelir (bulut gibi kabarmaz); sonra kenarından ağır ağır çekilir
float bugu( vec2 p ) {
  float bos = 1.0, gur = gr( p * 14.0 ) * 0.55 + gr( p * 48.0 ) * 0.27 + gr( p * 260.0 ) * 0.18;
  for ( int i = 0; i < ${NF}; i ++ ) { float yas = uT - uNefes[ i ].z; if ( yas <= 0.0 ) continue; vec2 r = uYari * uNefes[ i ].w * ( 0.42 + 0.58 * ( 1.0 - exp( - yas * 5.0 ) ) ), q = ( p - uNefes[ i ].xy ) / r; float d = length( q ) + ( gur - 0.5 ) * 0.20 + uCekil * 1.15; bos *= 1.0 - ( 1.0 - smoothstep( 0.30, 1.04 - 0.012 * yas, d ) ) * ( 1.0 - exp( - yas * 9.0 ) ) * 0.93; }
  return 1.0 - bos;
}
void main() {
  vec2 uv = gl_FragCoord.xy / uBoy, p = vYer.xy; vec3 B = normalize( cameraPosition - vYer ); float f = bugu( p );
  // parmak izi
  vec2 iu = ( p - uIzKutu.xy ) / ( uIzKutu.zw - uIzKutu.xy ); float iz = 0.0, dudak = 0.0, ic = 0.0, koyu = 0.0; vec2 kay = vec2( 0.0 );
  if ( uIzVar > 0.5 && all( greaterThan( iu, vec2( 0.0 ) ) ) && all( lessThan( iu, vec2( 1.0 ) ) ) ) {
    vec2 ad = 1.0 / vec2( textureSize( uIz, 0 ) ); vec4 z = texture2D( uIz, iu ); float d = uzak( iu ), w = min( fwidth( d ), 0.25 ) + 0.03, anu = z.g < 1.05 || uT < z.b ? z.r : z.b; iz = ( 1.0 - smoothstep( 1.0 - w, 1.0 + w, d + ( gr( p * 240.0 ) - 0.5 ) * 0.14 ) );
    vec2 g = vec2( uzak( iu + vec2( ad.x, 0.0 ) ) - uzak( iu - vec2( ad.x, 0.0 ) ), uzak( iu + vec2( 0.0, ad.y ) ) - uzak( iu - vec2( 0.0, ad.y ) ) ); g /= max( length( g ), 1e-4 );
    dudak = exp( - pow( ( d - 1.14 ) / 0.17, 2.0 ) ) * smoothstep( 0.05, 0.4, f ) * ( 0.55 + 0.45 * smoothstep( -0.6, 0.8, - g.y ) ); ic = smoothstep( 0.55, 1.0, d ) * iz; kay = g * ( ic * 0.0045 + dudak * 0.0090 ); koyu = iz * smoothstep( 0.05, 0.45, f ) * smoothstep( 0.02, 0.22, uT - anu ) * ( 1.0 - uIzKoyu ) * mix( 0.88, 1.0, smoothstep( 0.35, 0.95, d ) );      // iz kenarında toplanan su: ince bir mercek
  }
  // damlalar: önce asılı kalır, sonra iner; ardında temiz bir yol
  float yol = 0.0, bas = 0.0; vec2 dk = vec2( 0.0 );
  for ( int i = 0; i < ${ND}; i ++ ) { float t = uT - uDamla[ i ].z, r = uDamlaR[ i ]; if ( t <= 0.0 || r <= 0.0 ) continue; float u = clamp( t / 2.6, 0.0, 1.0 ), in_ = uDamla[ i ].w * ( u * u * ( 1.6 - 0.6 * u ) + 0.035 * sin( u * 17.0 ) * u * ( 1.0 - u ) ), bu = min( 1.0, t / 0.35 ); vec2 c = vec2( uDamla[ i ].x + 0.0016 * sin( in_ * 95.0 + float( i ) ), uDamla[ i ].y - in_ ), q = p - c; q.y *= q.y > 0.0 ? 0.62 : 1.0; float d = length( q ) / ( r * bu );
    float x = abs( p.x - uDamla[ i ].x - 0.0016 * sin( ( uDamla[ i ].y - p.y ) * 95.0 + float( i ) ) ) / ( r * 0.62 ); yol = max( yol, ( 1.0 - smoothstep( 0.7, 1.1, x ) ) * step( c.y, p.y ) * step( p.y, uDamla[ i ].y ) ); if ( d < 1.0 ) { bas = 1.0 - smoothstep( 0.82, 1.0, d ); dk = q / ( r * bu ); } }
  float acik = max( iz, yol * 0.94 ), sis = f * ( 1.0 - acik ) * uOrtu;
  // buğunun ardı: bulanık dünya + camın üstündeki binlerce damlacığın sütü
  float tane = gr( p * 1500.0 ) * 0.5 + gr( p * 3100.0 ) * 0.5; vec3 arka = mix( texture2D( uOrta, uv ).rgb, texture2D( uCok, uv ).rgb, 0.45 ), sut = uSut * ( 0.93 + 0.14 * tane ) + arka * 0.12;
  float yakin = 0.0; for ( int i = 0; i < ${NY}; i ++ ) { float r = distance( p, uDegen[ i ].xy ) / uDegen[ i ].z; yakin = max( yakin, uDegen[ i ].w * exp( - 1.8 * r * r ) ); }      // cama değen şeyin çevresi
  vec3 renk = mix( arka * uGecir + sut, mix( texture2D( uAz, uv ).rgb, texture2D( uKeskin, uv ).rgb, 0.5 ) * 0.90 + sut * 0.26, yakin ) * sis; float ortu = sis + ( 1.0 - sis ) * koyu;
  // ince pul kenar: seyrek damlacık
  float pul = smoothstep( 0.02, 0.30, f ) * ( 1.0 - smoothstep( 0.30, 0.75, f ) ) * smoothstep( 0.62, 0.86, tane ) * ( 1.0 - acik ); renk += uSut * pul * 0.12;
  // iz ve damla: arkayı hafifçe büker, üstte ince parlama
  float bk = clamp( ic + dudak + bas, 0.0, 1.0 ) * step( 0.001, max( f, bas ) ); if ( bk > 0.002 ) { vec2 k = kay - dk * bas * 0.020; vec3 s = mix( texture2D( uKeskin, uv + k ).rgb, texture2D( uAz, uv + k * 1.6 ).rgb, 0.35 + 0.4 * bas ); float pr = dudak * ( 0.50 + 0.50 * smoothstep( 0.25, 0.85, gr( p * 120.0 ) * 0.65 + gr( p * 390.0 ) * 0.35 ) ) + bas * pow( clamp( 1.0 - length( dk - vec2( -0.32, 0.42 ) ) * 2.1, 0.0, 1.0 ), 2.0 ) * 2.4; vec3 su = s * ( 0.92 - 0.30 * bas * smoothstep( 0.45, 1.0, length( dk ) ) ) * ( 1.0 - 0.8 * koyu ) + uSut * pr * 2.6; float al = bk * mix( 0.85, 1.0, bas ) * ( 1.0 - 0.35 * ic ); renk = mix( renk, su, al ); ortu = ortu + ( 1.0 - ortu ) * al; }
  // camın iki yüzünden dış dünya
  vec3 R = reflect( - B, vec3( 0.0, 0.0, B.z > 0.0 ? 1.0 : -1.0 ) ); float fr = 0.04 + 0.96 * pow( 1.0 - abs( B.z ), 5.0 ); renk += camYansima( vYer, R ) * fr * 1.9 * ( 1.0 - 0.75 * sis );
  gl_FragColor = vec4( min( renk, vec3( 32.0 ) ), ortu );
}`,
  });
  const g = new THREE.PlaneGeometry(cam.x1 - cam.x0, cam.y1 - cam.y0),
    o = new THREE.Mesh(g, m);
  o.position.set((cam.x0 + cam.x1) / 2, (cam.y0 + cam.y1) / 2, cam.z || 0);
  o.name = 'buğulu cam';
  o.renderOrder = 40;
  o.frustumCulled = false;
  const grup = new THREE.Group();
  grup.add(o);
  grup.updateMatrixWorld(true);
  return {
    grup,
    U,
    malzeme: m,
    al({ renk, bulanik }) {
      U.uKeskin.value = renk;
      [U.uAz.value, U.uOrta.value, U.uCok.value] = bulanik;
    },
    an(t, { sut, degen = [], cekil = 0, koyuluk = 1 } = {}) {
      U.uT.value = t;
      U.uCekil.value = cekil;
      U.uOrtu.value = ortu * koyuluk;
      if (sut) U.uSut.value.set(...sut);
      U.uDegen.value.forEach((v, i) => v.set(...(degen[i] || [0, 0, 0.05, 0])));
    },
  };
}
