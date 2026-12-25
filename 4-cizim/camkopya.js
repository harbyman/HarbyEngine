// camkopya.js: ekranda o ana kadar çizilenin üç bulanık kopyası.  Buğulu ya da buzlu cam (sahne.js'in cam kancası) arkasını buradan okur; kanca yoksa hiç kurulmaz.
import * as THREE from 'three';
import { gecis, hedef } from './tamekran.js';

const KUCULT = /* glsl */ `
uniform sampler2D tK; uniform vec2 uPx; varying vec2 vUv; vec3 al( float x, float y ) { vec3 c = texture2D( tK, vUv + vec2( x, y ) * uPx ).rgb; return ( any( isnan( c ) ) || any( isinf( c ) ) ) ? vec3( 0.0 ) : min( c, vec3( 64.0 ) ); }
void main() { gl_FragColor = vec4( ( al( 0.0, 0.0 ) * 4.0 + al( -1.0, -1.0 ) + al( 1.0, -1.0 ) + al( -1.0, 1.0 ) + al( 1.0, 1.0 ) ) / 8.0, 1.0 ); }`;
const BUYUT = /* glsl */ `
uniform sampler2D tK; uniform vec2 uPx; varying vec2 vUv; vec3 al( float x, float y ) { return texture2D( tK, vUv + vec2( x, y ) * uPx ).rgb; }
void main() { gl_FragColor = vec4( ( al( 0.0, 0.0 ) * 4.0 + ( al( -1.0, 0.0 ) + al( 1.0, 0.0 ) + al( 0.0, -1.0 ) + al( 0.0, 1.0 ) ) * 2.0 + al( -1.0, -1.0 ) + al( 1.0, -1.0 ) + al( -1.0, 1.0 ) + al( 1.0, 1.0 ) ) / 16.0, 1.0 ); }`;

// kaynak: ana çizimin rengi (ışık değerleri, 0-64).  bulanik: [az, orta, çok]; 1920 boyda yaklaşık 6, 20 ve 60 piksel yarıçap
export function camKopyaKur({ ekran, en, boy, kaynak }) {
  const o = { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter },
    yer = n => hedef(en >> n, boy >> n, THREE.HalfFloatType, o),
    px = h => new THREE.Vector2(1 / h.width, 1 / h.height),
    is = [];
  const gec = (kod, k, h) => {
      is.push([gecis(kod, { tK: k.texture ?? k, uPx: k.texture ? px(k) : new THREE.Vector2(1 / en, 1 / boy) }), h]);
      return h;
    },
    asagi = [];
  let k = kaynak;
  for (let n = 1; n <= 5; n++) asagi.push((k = gec(KUCULT, k, yer(n))));
  const cik = (bas, son) => {
      let h = asagi[bas - 1];
      for (let n = bas - 1; n >= son; n--) h = gec(BUYUT, h, yer(n));
      return h.texture;
    },
    bulanik = [cik(3, 2), cik(4, 2), cik(5, 2)];
  return {
    renk: kaynak,
    bulanik,
    ciz() {
      for (const [m, h] of is) ekran.ciz(m, h);
    },
  };
}
