// nota.js: bir oyuncunun bir plandaki notası.  Yazılmayan her şey duruştan (D) gelir.
//   nota({ body, hands, feet, aim, eyes, nod, tilt, mood, blinks, ... }, durus({ yer: [x, z], don }), YUZLER)
//   body   { kanal: [[t, değer, süre?, eğri?], ...] }   kanallar YAY'da         f      { kanal: { f, z, r } } o kanalın yayı başka olsun
//   hands  { left, right }: [{ t, d, s: 'şekil', at: c => c.C(...) }]           feet   { left, right }: [foot(t, süre, yer)]
//   aim / eyes  başın / gözün baktığı yer: [[t, hedef, süre?]]                  points { ad: [x, y, z] ya da ({ t, face, tips }) => [x, y, z] }
//        hedef: points'teki ad, başka oyuncunun adı (yüzü; o daha önce oynatılmış olmalı), 'cam', 'face' (kendi yüzünün önü) ya da [x, y, z]
//        bakis: 'aci'   baş hedefler arasında açıyla geçer (yakın noktanın yanından fırlamaz, sırtından dolanmaz, boynun hızını aşmaz).
//        gozKati: VRoid gözü az döner (30 derecelik hedefe 5-7 derece).  Baş dönmeden yan bakış ya da göz ucuyla kameraya bakış uzaktan okunsun isteniyorsa 2-2,6
//   nod / tilt  baş eğme / yatırma      mood  [[t, 'yüz', geçiş?]]              blinks göz kırpma anları
//   yönler (oyuncu +z'ye bakarken; +x onun solu, karşıdan bakan kameranın sağı; açılar radyan, uzaklıklar metre)
//        yaw, twist +: beden, göğüs +x'e döner      lean, pelvis[0] +: öne eğilir      tilt, pelvis[2] +: üst beden -x'e yatar      hipX +: ağırlık +x'teki ayağa      nod +: baş aşağı      tilt (baş) +: baş -x omzuna
//   eller  at: c => c.C([yer], [parmak yönü], [avuç yönü], { pole: dirsek yönü, lag, a: 'palm' | 'tip' | 'grip' | 'pinch' })     x dışa, y yukarı, z öne: iki el aynı yazılır
//        çerçeve   C göğüs (0: iki omuzun ortası)   H kafa, onunla döner   U kafa, dik durur   W dünya   K uyluğun üstü   Cam kameranın yeri
//        şekiller  relaxed soft open flat fist point peace pinky thumbs three four fan claw cup palm pinch tuck steeple clasp whisper shh cheek glass tea call hook typing
//   over(t, c)  kanalların üstüne doğrudan zamandan yazar (vuruş)               headOver(t) -> [eğ, yatır, çevir]
//   can  0-1 ya da [[t, değer, süre?], ...]: bedenin kendi kendine kıpırdaması (nefes, küçük salınım, göz gezinmesi) birlikte.  0 taş gibi durur, 1 canlı insan
//        yazılan hareketi durdurmaz: gözleri kayan bir manken can 0'dayken yalnız gözünü oynatır.  Donukken 'cam' yerine sabit nokta ver, yoksa göz kamerayı izler
//   durus({ kalca }): kalçanın yerden yüksekliği; yazılmazsa o oyuncunun rahat dik duruşu (govde.<kim>.ayakta).  yukari: basamağın üstü; W elleri, bakış ve gölge dünyada kalır.   Merdiven: body.yukari bedeni, foot(t, süre, { x, z, yaw, yukari }) o ayağın bastığı yeri taşır
//   yuru  yürüyüş (yuruyus.js): ayakları, kalçayı, boş elleri ve 'onu' noktasını verir; geri kalan alanlar onun üstüne yazılır
//   calm  nefesin gücü   breaths [[an, al, ver, güç]]   flick: 0 göz gezinmesin   skirtSoft(t) 0-1 etek yumuşaklığı
import { sm, noise } from './hareket.js';
const PI = Math.PI;
// her kanalın yayı: f hız (Hz), z sönüm, r tepki (0 yavaş başlar, 1 hemen izler)
export const YAY = {
  stool: { f: 2.6, z: 0.85 },
  root: { f: 2.8, z: 0.95 },
  yukari: { f: 2.8, z: 0.95 },
  stand: { f: 0 },
  yaw: { f: 3.4, z: 0.8 },
  hipsY: { f: 3.6, z: 0.75 },
  hipX: { f: 1.5, z: 0.9 },
  hipZ: { f: 2.4, z: 0.85 },
  pelvis: { f: 2.1, z: 0.85 },
  lean: { f: 2.3, z: 0.78, r: 0.2 },
  twist: { f: 2.6, z: 0.75, r: 0.2 },
  tilt: { f: 1.9, z: 0.8 },
  knees: { f: 2 },
  shrug: { f: 3.4, z: 0.75 },
  headGain: { f: 0 },
  shake: { f: 0 },
};
export const durus = ({ yer = [0, 0], yukari = 0, don = 0, kalca = null, ...ek } = {}) => ({
  stool: [0, 1],
  root: yer,
  yukari,
  stand: 1,
  yaw: don,
  hipsY: kalca,
  hipX: 0,
  hipZ: 0,
  pelvis: [0.02, 0, 0],
  lean: 0.02,
  twist: 0,
  tilt: 0,
  knees: 0,
  shrug: 0,
  headGain: 0.92,
  shake: 0,
  ...ek,
});

export function nota(o, D, YUZLER = { neutral: {} }) {
  const Y = o.yuru;
  if (Y) {
    const kendi = o.over,
      eyes = o.eyes || [[-9, 'onu']];
    o = {
      feet: Y.feet,
      ...o,
      eyes,
      aim: o.aim || eyes,
      points: { onu: Y.onu, ...o.points },
      hands: { left: Y.kol, right: Y.kol, ...o.hands },
      over: (t, c) => {
        Y.over(t, c);
        kendi?.(t, c);
      },
    };
  }
  const body = {},
    nefesler = o.breaths || [],
    uzak = [[0, [D.root[0] + 9 * Math.sin(D.yaw), D.yukari + 1.6, D.root[1] + 9 * Math.cos(D.yaw)]]];
  for (const k in o.body || {}) if (!(k in YAY)) throw new Error('nota: bilinmeyen kanal: ' + k);
  for (const k in YAY) body[k] = [o.body?.[k] || [[0, D[k]]], { ...YAY[k], ...o.f?.[k] }];
  return {
    body,
    hazirla: Y ? g => Y.hazirla(g) : null,
    gozKati: o.gozKati ?? 1,
    bakis: o.bakis,
    over: o.over,
    headOver: o.headOver,
    bob: o.bob,
    swing: o.swing,
    fingers: o.fingers,
    hands: o.hands,
    feet: o.feet,
    nod: o.nod || [[0, 0]],
    tilt: o.tilt || [[0, 0]],
    points: o.points || {},
    eyes: o.eyes || uzak,
    aim: o.aim || o.eyes || uzak,
    taban: D.yukari,
    can: typeof o.can === 'number' ? [[0, o.can]] : o.can || [[0, 1]],
    flick:
      o.flick === 0
        ? () => [0, 0, 0]
        : t => [0.012 * Math.sign(noise(t * 0.8, 71)) * sm(Math.abs(noise(t * 0.8, 71)) * 9), 0.006 * noise(t * 1.1, 72), 0],
    breath: (t, can = 1) =>
      can * (o.calm ?? 1) * Math.sin((2 * PI * t) / 3.4 + 0.4) * 0.8 +
      nefesler.reduce((s, [a, u, d, k]) => s + (t < a ? 0 : t < a + u ? k * sm((t - a) / u) : k * (1 - sm((t - a - u) / d))), 0),
    mood: o.mood || [[0, 'neutral']],
    blinks: o.blinks || [],
    skirtSoft: o.skirtSoft || (() => 0),
    YUZLER,
  };
}

// ---- ayaklar ve sık kullanılan eller
export const standFoot = (x, z, yaw, sg, w = 0.095, out = 0.14, fwd = 0) => ({
  x: x + sg * Math.cos(yaw) * w + Math.sin(yaw) * fwd,
  z: z - sg * Math.sin(yaw) * w + Math.cos(yaw) * fwd,
  yaw: yaw + sg * out,
});
export const foot = (t, d, o, x = {}) => ({ t, d, at: () => o, ...x });
export const standing = (p, yaw, w, out) => ({
  left: [foot(0, 0, standFoot(...p, yaw, 1, w, out))],
  right: [foot(0, 0, standFoot(...p, yaw, -1, w, out))],
});
export const hang = c => c.C([0.215, -0.555, 0.03], [0.04, -1, 0.14], [-1, 0, 0.1], { a: 'wrist', pole: [0.35, -0.2, -0.9] }); // yanda sarkan kol
export const nz = v => {
    const l = Math.hypot(...v) || 1;
    return v.map(x => x / l);
  },
  X = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
// bardak tutan el: u ağzının baktığı yön, f0 parmakların yönü (x dışa) -> [parmaklar, avuç]
export const around = (sg, u, f0) => {
  const U = nz([u[0] * sg, u[1], u[2]]),
    G = [f0[0] * sg, f0[1], f0[2]],
    k = dot(G, U),
    F = nz(G.map((x, i) => x - k * U[i])),
    N = sg < 0 ? X(U, F) : X(F, U);
  return [
    [F[0] * sg, F[1], F[2]],
    [N[0] * sg, N[1], N[2]],
  ];
};
export const hold =
  (p, u = [0, 1, 0], f0 = [-0.62, 0, 0.78], o = {}) =>
  c => {
    const [f, n] = around(c.sg, u, f0);
    return c.C(typeof p === 'function' ? p(c.t) : p, f, n, { a: 'grip', pole: [0.3, -1, -0.3], ...o });
  };
