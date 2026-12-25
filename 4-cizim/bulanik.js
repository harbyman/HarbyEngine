// bulanik.js: perde.  Bir film karesi, perdenin açık kaldığı sürede eşit aralıklı N anın ışık ortalamasıdır; her an yarım piksele kadar kayar (kenar yumuşaması da buradan gelir).
import * as THREE from 'three';
import { gecis, hedef, pikselOlcegi } from './tamekran.js';
import { ARALIK } from './ayar.js';

export function halton(i, b) {
  let f = 1,
    r = 0;
  while (i > 0) {
    f /= b;
    r += f * (i % b);
    i = Math.floor(i / b);
  }
  return r;
}
// t anındaki karenin perde aralığı; planın ucunu ve kesmeyi aşmaz
export function perde(K, t, oran, fps) {
  const [bas, bit] = K.parca(t),
    y = oran / fps / 2;
  return [Math.max(bas, t - y), Math.min(bit - 1e-4, t + y)];
}
// en hızlı uç perde boyunca kaç piksel yol alıyor (kısa kenar 1080 iken) -> örnek sayısı.  Çift sayı: kayıt 60 Hz, hız perdenin tam ortasında değişebilir (vuruş); çift olunca hiçbir örneğin dilimi o ana binmez
export const ornekSayisi = (px, { enAz = 4, enCok = 48 } = {}) => Math.max(enAz, Math.min(enCok, 2 * Math.ceil(px / ARALIK / 2)));

// Perde boyunca (anlar: başı, ortası, sonu) ekranda ne kadar yol alınıyor.   px: en hızlı ucun yolu, perdenin hızlı yarısının iki katı (kısa kenar 1080 iken piksel); vuruşta yolun hepsi yarım perdede alınır
// goz: perdenin kısalma payı (gozKurali yoksa 1).  Uzun takip çekiminde göz bulanıklıkta erimesin: baş karenin %22'sini geçince başlar, %32'de tam; gözün izi baş boyunun binde 5'ini aşmaz.
// Varsayılan kapalı (gozKurali 0): kamera yüze çıkarken ya da vuruşla sarsılırken bulanıklığı da siliyordu, 30 karede takılma gibi görünür.  Açıkken de birden başlamaz: yüz perde boyunca bir an bile kadraj dışındaysa 0, kenardan içeri girdikçe artar.
const GOZ_IZI = 0.005,
  BAS = 0.24;
export const yumusak = x => {
  const u = Math.min(1, Math.max(0, x));
  return u * u * (3 - 2 * u);
};
export function hareket({ K, oyuncular, kameraKur, kamera, anlar, sabit, en, boy, gozKurali = 0 }) {
  const o1 = pikselOlcegi(en, boy),
    X = en / 2 / o1,
    Y = boy / 2 / o1,
    v = new THREE.Vector3(),
    h = new THREE.Vector3(),
    g = new THREE.Vector3(),
    once = new Map(),
    gozler = [];
  let px = 0;
  for (const t of anlar) {
    K.oku(t);
    kameraKur(K.D);
    let no = 0;
    const bak = bitti => {
      const w = v.clone().applyMatrix4(kamera.matrixWorldInverse).z;
      v.project(kamera);
      const k = no++,
        e = once.get(k),
        x = v.x * X,
        y = v.y * Y,
        ic = Math.abs(v.x) < 1.3 && Math.abs(v.y) < 1.3 && v.z < 1;
      if (e) {
        const d = Math.hypot(x - e.x, y - e.y);
        e.yol += d;
        e.hizli = Math.max(e.hizli, 2 * d);
        if (e.ic || ic) px = Math.max(px, e.hizli);
        Object.assign(e, { x, y, ic });
      } else once.set(k, { x, y, ic, yol: 0, hizli: 0 });
      bitti?.(once.get(k), w);
    };
    for (const p of sabit) {
      v.set(...p);
      bak();
    }
    for (const o of Object.values(oyuncular)) {
      if (!o.durus(K.D)) continue;
      for (const i of [...o.izler.beden, ...o.izler.uc]) {
        o.isk.konum(i, v);
        bak();
      }
      const { head, leftEye, rightEye } = o.insan;
      if (!gozKurali || leftEye === undefined || rightEye === undefined) continue;
      o.isk.konum(head, h);
      o.isk.konum(leftEye, v);
      o.isk.konum(rightEye, g);
      const donuk = g.add(v).multiplyScalar(0.5).sub(h).dot(h.negate().add(kamera.position)) > 0;
      for (const i of [leftEye, rightEye]) {
        o.isk.konum(i, v);
        bak((e, z) => {
          e.kenar = Math.max(e.kenar || 0, Math.abs(v.x), Math.abs(v.y));
          e.boy = Math.max(e.boy || 0, donuk && e.ic && z < 0 ? ((BAS * kamera.projectionMatrix.elements[5]) / -z) * Y : 0);
          if (!gozler.includes(e)) gozler.push(e);
        });
      }
    }
  }
  let goz = 1;
  for (const e of gozler)
    if (e.boy && e.yol > 0.1)
      goz = Math.min(
        goz,
        Math.min(1, (GOZ_IZI * e.boy) / e.yol) ** (gozKurali * yumusak((e.boy / (2 * Y) - 0.22) / 0.1) * yumusak((1 - e.kenar) / 0.35)),
      );
  return { px, goz };
}

// Örnekler ışık olarak (2,2 kuvvet) yarım duyarlı kayan noktada toplanır; sonra ekran rengine döner, karenin greni ve vuruş parlaması biner, 8 bite iner.
export function birikimKur({ ekran, en, boy, gren }) {
  const toplam = hedef(en, boy, THREE.HalfFloatType, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }),
    cikis = hedef(en, boy, THREE.UnsignedByteType, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
  const m = gecis(
    /* glsl */ `uniform sampler2D tK; uniform vec4 uParlama; uniform float uGren, uTohum; varying vec2 vUv;
float dizi( vec2 p ) { vec3 q = fract( vec3( p.xyx ) * 0.1031 ); q += dot( q, q.yzx + 33.33 ); return fract( ( q.x + q.y ) * q.z ); }
void main() { vec3 c = pow( max( texture2D( tK, vUv ).rgb, 0.0 ), vec3( 1.0 / 2.2 ) ); vec2 g = floor( gl_FragCoord.xy ); float l = dot( c, vec3( 0.3333 ) );
  c += ( dizi( g + uTohum * vec2( 17.13, 31.71 ) ) + dizi( g * 0.5 + uTohum * vec2( 3.7, 9.1 ) ) - 1.0 ) * uGren * ( 0.35 + 2.6 * l * ( 1.0 - l ) ); gl_FragColor = vec4( mix( clamp( c, 0.0, 1.0 ), uParlama.rgb, uParlama.a ), 1.0 ); }`,
    { tK: toplam.texture, uParlama: new THREE.Vector4(), uGren: gren, uTohum: 0 },
  );
  return {
    toplam,
    cikis,
    temizle() {
      ekran.r.setRenderTarget(toplam);
      ekran.r.setClearColor(0x000000, 0);
      ekran.r.clear(true, false, false);
    },
    bitir(parlama, tohum) {
      m.uniforms.uTohum.value = tohum % 997;
      m.uniforms.uParlama.value.set(...parlama.renk, parlama.pay > 0.01 ? parlama.pay : 0);
      ekran.ciz(m, cikis);
    },
  };
}
