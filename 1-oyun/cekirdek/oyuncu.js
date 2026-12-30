// oyuncu.js: bir oyuncunun bir plandaki oyunu.  Nota (nota.js) "nerede, ne zaman" der; beden oraya yaylarla varır: göz başı, baş göğsü, göğüs kalçayı çeker, ayaklar yere kilitlidir.
//   const o = oyunuKur({ govde, nota, t0, t1, tohum, kamera? })      60 Hz'lik ızgarada bir kerede hesaplanır
//   o.POZ[k], o.BILGI[k]     k. adım, an = t0 + k / 60              BILGI: { t, bak, yuz, uc, uzanma, can, taban: [sol, sağ] }
// Dünya: metre, y yukarı.  Dönüş 0 = +z'ye bakar.  Eller: x dışa, y yukarı, z öne; sol ve sağ aynı sayılarla yazılır.
import * as THREE from 'three';
import { buildPose, fk, handQuat, DEFAULT_P, heelOffset } from './rigkit.js';
import { handsAt } from './eller.js';
import { HZ, Ch, Track, Spring, clamp, lerp, mj, noise as gurultu } from './hareket.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z),
  Q = () => new THREE.Quaternion(),
  PI = Math.PI;
const EX = V(1, 0, 0),
  EY = V(0, 1, 0),
  EZ = V(0, 0, 1);
const eq = e => Q().setFromEuler(new THREE.Euler(e[0], e[1], e[2], 'XYZ'));
const sar = a => {
  while (a > PI) a -= 2 * PI;
  while (a < -PI) a += 2 * PI;
  return a;
};

// Dinlenen elin yer işaretleri, bilekten: avuç, işaret parmağının ucu, iki parmak arası, tutulan bardağın yeri.
export function elIsaretleri(vrm) {
  const o = {};
  for (const y of ['left', 'right']) {
    const n = b => vrm.humanoid.getNormalizedBoneNode(y + b).position,
      sg = y === 'left' ? 1 : -1,
      orta = n('MiddleProximal').clone();
    const isaret = n('IndexProximal')
      .clone()
      .add(n('IndexIntermediate'))
      .add(n('IndexDistal'))
      .add(V(sg * 0.021, 0, 0));
    o[y] = {
      wrist: V(),
      palm: V(orta.x * 0.78, orta.y - 0.016, orta.z),
      tip: isaret,
      pinch: n('IndexProximal')
        .clone()
        .add(V(sg * 0.03, -0.042, 0.004)),
      grip: V(orta.x + sg * 0.012, orta.y - 0.04, orta.z + 0.006),
      knuckle: orta,
    };
  }
  return o;
}

// Parmak dizisi yazılmadıysa el anahtarlarından çıkar: bir şekil, sonraki hareket başlayana kadar tutulur.
function parmakDizisi(L) {
  const o = [[L[0].t, L[0].s]];
  for (let i = 1; i < L.length; i++) {
    const k = L[i],
      son = o[o.length - 1];
    o.push([Math.max(k.t, son[0] + 0.01), son[1]]);
    o.push([Math.max(k.t + (k.d ?? 0.35) * (k.sd ?? 0.8), k.t + 0.03, son[0] + 0.03), k.s]);
  }
  return o;
}

// İki el durumunun, iki ayak durumunun arası (u: hareketin eğrisi, lin: geçen süre 0-1).
const elArasi = (a, b, u, lin, k) => {
  const yay = k.arc || [0, 0, 0],
    w = Math.sin(PI * clamp(lin));
  return {
    p: a.p.map((x, i) => lerp(x, b.p[i], u) + yay[i] * w),
    q: a.q.clone().slerp(b.q, clamp(u, -0.08, 1.12)),
    pole: a.pole.map((x, i) => lerp(x, b.pole[i], clamp(u))),
    lag: lerp(a.lag, b.lag, clamp(u)),
  };
};
const ayakArasi = (a, b, u, lin, k) => {
  const w = Math.sin(PI * clamp(lin)),
    h = k.h ?? 0.045;
  return {
    x: lerp(a.x, b.x, u),
    z: lerp(a.z, b.z, u),
    yaw: lerp(a.yaw, b.yaw, u),
    taban: Math.min(a.taban, b.taban),
    yer: lerp(a.yer, b.yer, u),
    y: lerp(a.y || 0, b.y || 0, u) + h * w * w * (k.slide ? 0 : 1),
    phi: lerp(a.phi || 0, b.phi || 0, u) + (k.slide ? 0.1 : 0.42) * Math.sin(PI * clamp(lin * 1.25)) * (lin < 0.8 ? 1 : 0),
  };
};

export function oyunuKur({ govde, nota: S, t0 = 0, t1, tohum = 0, kamera = null, kisi = null }) {
  const { sk, topuk, kaldirma, isaret: MK } = govde,
    g = (S.hazirla?.(govde), (x, s) => can * gurultu(x + tohum * 13.71, s)),
    canC = new Ch(S.can, { f: 0 });
  let can = 1; // bedenin bütün küçük salınımı buradan geçer
  const ilk = Math.round(t0 * HZ),
    N = Math.ceil(t1 * HZ) + 2 - ilk,
    POZ = new Array(N),
    BILGI = new Array(N);
  const topla = ['leftUpperLeg', 'leftLowerLeg', 'leftFoot'].reduce((a, n) => a + sk.rest[n].y, sk.hipsRest.y),
    parmakUcu = Math.abs(sk.rest.leftToes.z),
    bilekY = topla + kaldirma,
    topukYeri = p => heelOffset(sk, p),
    H0 = topukYeri(topuk);

  // kanallar ve yaylar
  const C = {};
  for (const [k, [anahtar, o]] of Object.entries(S.body))
    C[k] = new Ch(
      anahtar.map(a => (a[1] === null ? [a[0], govde.ayakta, ...a.slice(2)] : a)),
      o,
    );
  const basan = L =>
    L.map(k => ({
      ...k,
      at: (c, t) => {
        const f = k.at(c, t),
          y = f.yukari ?? S.taban;
        return { ...f, yer: y, taban: f.taban ?? y };
      },
    })); // yer: ayağın altındaki zemin (yolda iki basamak arası), taban: altına inemeyeceği
  const EL = { left: new Track(S.hands.left), right: new Track(S.hands.right) },
    AYAK = { left: new Track(basan(S.feet.left)), right: new Track(basan(S.feet.right)) };
  const PARMAK = { left: S.fingers?.left || parmakDizisi(S.hands.left), right: S.fingers?.right || parmakDizisi(S.hands.right) };
  const basYay = new Spring(2.5, 0.72, 0.35),
    yatikC = new Ch(S.tilt, { f: 1.9, z: 0.75, r: 0 }),
    egikC = new Ch(S.nod, { f: 3.0, z: 0.7, r: 0.4 });
  const elYay = { left: new Spring(5.2, 0.62, 0.2), right: new Spring(5.0, 0.6, 0.2) },
    omuzYay = { left: new Spring(3.2, 0.9, 0), right: new Spring(3.2, 0.9, 0) };

  // bakılan noktalar: adlı (S.points), başka bir oyuncunun adı (yüzü), 'face' (kendi yüzünün önü), 'cam' (kameranın o anki yeri) ya da [x, y, z]
  let yuz = V(0, 1.1, 0.6),
    yuzYavas = null,
    uc = null;
  const nokta = (ad, t) => {
    if (Array.isArray(ad)) return ad;
    if (ad === 'face') return yuzYavas || yuz.toArray();
    if (ad === 'cam') {
      if (!kamera) throw new Error("oyuncu: 'cam' noktası için kamera verilmedi");
      return kamera(t).yer;
    }
    const p = S.points[ad] ?? kisi?.(ad, t);
    if (!p) throw new Error('oyuncu: bilinmeyen nokta: ' + ad);
    return typeof p === 'function' ? p({ t, face: yuz, tips: uc }) : p;
  };
  const hedef = (liste, t, dflt) => {
    let i = 0;
    while (i + 1 < liste.length && liste[i + 1][0] <= t) i++;
    const [ta, ad, d = dflt] = liste[i],
      b = nokta(ad, t);
    if (i === 0) return b;
    const u = mj((t - ta) / d);
    if (u >= 1) return b;
    const a = hedef(liste.slice(0, i), t, dflt);
    return b.map((x, k) => lerp(a[k], x, u));
  };
  // nota `bakis: 'aci'`: baş iki hedefin arasından nokta olarak değil açı olarak geçer.  Her hedefin göğse göre yönü bulunur, açılar karışır: yakın hedefin yanından geçerken fırlamaz, arkada kalan hedefe
  // sırtından dolanmaz.  Tam arkadaki hedef hep aynı omuzun üstünden izlenir.  Göğse göre dönüş en çok BAS_HIZ (rad/sn): insanın hızlı baş çevirişi
  const BAS_HIZ = 6.4,
    izlenen = new Map();
  let sonDonus = null;
  const hedefYonu = (ad, t, bas, gogus) => {
    const h = nokta(ad, t),
      dx = h[0] - bas.x,
      dz = h[2] - bas.z,
      r = sar(Math.atan2(dx, dz) - gogus),
      o = izlenen.get(ad);
    let a = r;
    if (o !== undefined) {
      const u = o + sar(r - o);
      if (Math.abs(u) <= PI + 0.6) a = u;
    } else if (Math.abs(r) > PI - 0.7 && sonDonus * r < 0 && Math.abs(sonDonus) > 0.1) a = r - Math.sign(r) * 2 * PI;
    izlenen.set(ad, a);
    return [clamp(a, -1.18, 1.18), 0.4 * Math.tanh(Math.atan2(bas.y - h[1], Math.hypot(dx, dz)) / 0.4)];
  };
  const hedefAci = (liste, t, dflt, bas, gogus) => {
    let i = 0;
    while (i + 1 < liste.length && liste[i + 1][0] <= t) i++;
    const [ta, ad, d = dflt] = liste[i],
      b = hedefYonu(ad, t, bas, gogus);
    if (i === 0) return b;
    const u = mj((t - ta) / d);
    if (u >= 1) return b;
    const a = hedefAci(liste.slice(0, i), t, dflt, bas, gogus);
    return [lerp(a[0], b[0], u), lerp(a[1], b[1], u)];
  };

  for (let n = 0; n < N; n++) {
    const t = (ilk + n) / HZ,
      c = {},
      tabanlar = [];
    can = canC.step(t);
    for (const k in C) c[k] = C[k].step(t);
    if (S.over) S.over(t, c); // vuruşa yazılan hareket doğrudan zamandan gelir: yay, hızlı bir ritmi bulandırır
    const basEk = S.headOver ? S.headOver(t) : [0, 0, 0];

    // ---- gövde
    const nefes = S.breath(t, can),
      yk = c.yukari,
      canli = 1 - 0.5 * c.stand,
      kok = [lerp(c.stool[0], c.root[0], c.stand), lerp(c.stool[1], c.root[1], c.stand)],
      yaw = c.yaw,
      cy = Math.cos(yaw),
      sy = Math.sin(yaw);
    const hipsY = c.hipsY + (S.bob ? S.bob(t) : 0) + 0.0025 * nefes + 0.002 * g(t * 0.6, 11);
    const pelvis = [c.pelvis[0] + 0.004 * g(t * 0.5, 12), c.pelvis[1], c.pelvis[2] + 0.01 * g(t * 0.23, 13) * canli];
    const lean = c.lean - 0.016 * nefes + 0.012 * g(t * 0.35, 14),
      twist = c.twist + 0.02 * g(t * 0.27, 15),
      tilt = c.tilt + 0.014 * g(t * 0.21, 16) - pelvis[2] * 0.6;
    const hipX = c.hipX + (S.swing ? S.swing(t) : 0) + 0.006 * g(t * 0.19, 17),
      kalca = V(hipX, hipsY, c.hipZ);
    for (const k in sk.q) sk.q[k].identity();
    sk.q.hips.copy(eq(pelvis));
    sk.q.spine.copy(eq([lean * 0.4, twist * 0.3, tilt * 0.3]));
    sk.q.chest.copy(eq([lean * 0.35, twist * 0.35, tilt * 0.35]));
    sk.q.upperChest.copy(eq([lean * 0.25, twist * 0.35, tilt * 0.35]));
    fk(sk, kalca);
    const iceri = w => {
      const x = w[0] - kok[0],
        z = w[2] - kok[1];
      return V(x * cy - z * sy, w[1] - yk, x * sy + z * cy);
    }; // dünya -> oyuncunun çerçevesi
    const disari = v => V(kok[0] + v.x * cy + v.z * sy, v.y + yk, kok[1] - v.x * sy + v.z * cy),
      yonIceri = d => [d[0] * cy - d[2] * sy, d[1], d[0] * sy + d[2] * cy];

    // ---- baş: dünyadaki noktaya yayla döner, boynun yetmediği yere dönmez
    const gogusQ = sk.wq.upperChest.clone(),
      on = V(0, 0, 1).applyQuaternion(gogusQ),
      gogusYaw = yaw + Math.atan2(on.x, on.z),
      basW = disari(sk.wp.head).add(V(0, 0.06, 0));
    const G = c.headGain;
    let donus, egim;
    if (S.bakis === 'aci') {
      const a = hedefAci(S.aim, t, 0.3, basW, gogusYaw),
        y = a[0] * G;
      donus = sonDonus === null ? y : sonDonus + clamp(y - sonDonus, -BAS_HIZ / HZ, BAS_HIZ / HZ);
      sonDonus = donus;
      egim = a[1] * G + (1 - G) * lean * 0.3;
    } else {
      const h = hedef(S.aim, t, 0.3),
        dx = h[0] - basW.x,
        dy = h[1] - basW.y,
        dz = h[2] - basW.z;
      donus = clamp(sar(Math.atan2(dx, dz) - gogusYaw), -1.18, 1.18) * G;
      egim = 0.4 * Math.tanh(Math.atan2(-dy, Math.hypot(dx, dz)) / 0.4) * G + (1 - G) * lean * 0.3;
    }
    const bs = basYay.step([gogusYaw + donus, egim]),
      basSalla = egikC.step(t) + basEk[0];
    const bYaw =
        clamp(bs[0] - gogusYaw, -1.3, 1.3) + (gogusYaw - yaw) + 0.016 * g(t * 0.45, 21) + c.shake * Math.sin(2 * PI * 2.6 * t) + basEk[2],
      bEgim = bs[1] + basSalla + 0.012 * g(t * 0.5, 22),
      bYat = yatikC.step(t) + 0.018 * g(t * 0.33, 23) + basEk[1];
    const basQ = Q().setFromAxisAngle(EY, bYaw).multiply(Q().setFromAxisAngle(EX, bEgim)).multiply(Q().setFromAxisAngle(EZ, bYat));
    const goreQ = gogusQ.clone().invert().multiply(basQ),
      boyunQ = Q().slerp(goreQ, 0.42),
      kafaQ = boyunQ.clone().invert().multiply(goreQ);
    sk.q.neck.copy(boyunQ);
    sk.q.head.copy(kafaQ);
    fk(sk, kalca);
    const kafaP = sk.wp.head.clone(),
      kafaW = sk.wq.head.clone();
    yuz = disari(V(0, 0.05, 0.05).applyQuaternion(kafaW).add(kafaP));
    yuzYavas = yuzYavas ? yuzYavas.map((x, k) => lerp(x, yuz.getComponent(k), 0.1)) : yuz.toArray();

    // ---- bacaklar: ayaklar dünyaya kilitli, önce parmak kökleri basar
    const P = {
      ...DEFAULT_P,
      lift: kaldirma,
      heel: topuk,
      hipsY,
      hipX,
      hipZ: c.hipZ,
      pelvis,
      lean,
      twist,
      tilt,
      qOverride: { neck: boyunQ, head: kafaQ },
      kneeOut: 0.05,
    };
    for (const [y, sg] of [
      ['left', 1],
      ['right', -1],
    ]) {
      const f = AYAK[y].state(t, { t, yaw, root: kok, toW: disari }, ayakArasi),
        phi = f.phi || 0,
        d = [Math.sin(f.yaw), Math.cos(f.yaw)],
        ho = topukYeri(topuk + phi),
        b = iceri([f.x - d[0] * parmakUcu + d[0] * ho[2], 0, f.z - d[1] * parmakUcu + d[1] * ho[2]]),
        L = y === 'left' ? 'L' : 'R',
        kd = f.yaw - yaw;
      tabanlar.push(f.taban);
      P['foot' + L] = [b.x, bilekY + (f.yer - yk) + (f.y || 0) + ho[1] - H0[1], b.z - H0[2]];
      P['footRot' + L] = [0, kd, 0];
      P['pitch' + L] = -phi;
      if (f.parmak) P['parmak' + L] = f.parmak;
      P['kneeDir' + L] = [Math.sin(kd) * 0.6 + sg * c.knees, 0, 0.4 + 0.6 * Math.cos(kd)];
    }

    // ---- kollar.  Uyluğa konan el, çözülmüş bacağı ister: önce kolsuz bir poz
    const omuzOrta = sk.wp.leftUpperArm.clone().add(sk.wp.rightUpperArm).multiplyScalar(0.5);
    P.shL = [0, 0, 0];
    P.shR = [0, 0, 0];
    buildPose(sk, { ...P, armL: null, armR: null });
    const uyluk = {};
    for (const y of ['left', 'right']) {
      const a = sk.wp[y + 'UpperLeg'].clone(),
        b = sk.wp[y + 'LowerLeg'].clone();
      uyluk[y] = { a, b, d: b.clone().sub(a).normalize() };
    }
    const kol = {},
      uzanma = {};
    for (const yan of ['left', 'right']) {
      const st = EL[yan].state(
          t,
          elCercevesi({ yan, t, n, MK, gogusQ, omuzOrta, kafaP, kafaW, uyluk, iceri, yonIceri, kamera, c }),
          elArasi,
        ),
        sg = yan === 'left' ? 1 : -1;
      const w = disari(V(...st.p)),
        y = elYay[yan].step([w.x, w.y, w.z]),
        L = clamp(st.lag) * 0.85,
        pc = iceri([lerp(w.x, y[0], L), lerp(w.y, y[1], L) + 0.0035 * g(t * 0.7, yan === 'left' ? 31 : 32) * L, lerp(w.z, y[2], L)]);
      kol[yan] = { t: [pc.x, pc.y, pc.z], q: st.q, pole: st.pole };
      // omuz ele yardım eder: yüksek elle kalkar, uzak elle öne gelir
      const S0 = sk.wp[yan + 'UpperArm'],
        dv = pc.clone().sub(S0),
        uzak = dv.length() / (sk.L.upperArm + sk.L.foreArm);
      const yukari = clamp((dv.y + 0.05) / 0.35) * 0.26 + c.shrug * 0.3 + 0.018 * Math.max(0, nefes),
        one = clamp((uzak - 0.72) / 0.4) * clamp(dv.z / 0.3, -0.4, 1) * 0.42,
        sp = omuzYay[yan].step([yukari, one]);
      P[yan === 'left' ? 'shL' : 'shR'] = [0, -sg * sp[1], sg * sp[0]];
      uzanma[yan] = uzak;
    }
    P.armL = kol.left;
    P.armR = kol.right;
    const poz = buildPose(sk, P);
    poz.root = { pos: [kok[0], yk, kok[1]], rotY: yaw, hip: poz.root.hip };
    poz.fingers = { ...handsAt(PARMAK.left, t, 1, can), ...handsAt(PARMAK.right, t, -1, can) };
    POZ[n] = poz;
    uc = elUclari(sk, MK, poz);

    // ---- gözler: baştan önce ve daha çabuk; karşısındakinin iki gözü arasında gezinir
    const e = hedef(S.eyes, t, 0.05),
      fl = S.flick(t);
    BILGI[n] = { t, bak: [e[0] + can * fl[0], e[1] + can * fl[1], e[2]], can, taban: tabanlar, yuz: yuz.toArray(), uc, uzanma };
  }
  return { ilk, N, POZ, BILGI };
}

// Elin yazıldığı çerçeveler.  Her biri (yer, parmak yönü, avuç yönü, { a: tutan nokta, pole: dirsek yönü, lag: 0-1 gecikme }) alır.
//   C göğüs (iki omuzun ortası)   H baş kemiği, başla döner   U baş kemiği, dik durur (x aynalanmaz)   W dünya   K uyluğun üstü (u: 0 kalça, 1 diz)   Cam kameranın yeri
function elCercevesi({ yan, t, n, MK, gogusQ, omuzOrta, kafaP, kafaW, uyluk, iceri, yonIceri, kamera, c }) {
  const sg = yan === 'left' ? 1 : -1,
    m = MK[yan];
  const son = (p, f, a, o = {}) => {
    const q = handQuat(yan, f, a),
      k = m[o.a || 'palm'].clone().applyQuaternion(q);
    // tanımsız sayı buradan geçerse kol süzgeci dakikalarca boşuna arar; yanlış yazılmış anahtar hemen söylensin
    if (!Number.isFinite(p.x + p.y + p.z + q.x + q.y + q.z + q.w)) throw new Error(`${yan === 'left' ? 'sol' : 'sağ'} el, ${t.toFixed(2)}. sn: yer ya da yön sayı değil (K: (u, yukarı, içe, { x }), ötekiler: ([x, y, z], parmak, avuç, {}))`);
    return {
      p: [p.x - k.x, p.y - k.y, p.z - k.z],
      q,
      pole: o.pole ? o.pole.map((v, i) => (i ? v : v * sg)) : [sg * 0.55, -0.8, -0.3],
      lag: o.lag ?? 0,
    };
  };
  const don = (q, v) => {
    const r = V(v[0] * sg, v[1], v[2]).applyQuaternion(q);
    return [r.x, r.y, r.z];
  };
  return {
    side: yan,
    sg,
    t,
    i: n,
    S: c,
    toC: iceri,
    C: (p, f, a, o) =>
      son(
        V(p[0] * sg, p[1], p[2])
          .applyQuaternion(gogusQ)
          .add(omuzOrta),
        don(gogusQ, f),
        don(gogusQ, a),
        { lag: 1, ...o },
      ),
    H: (p, f, a, o) =>
      son(
        V(p[0] * sg, p[1], p[2])
          .applyQuaternion(kafaW)
          .add(kafaP),
        don(kafaW, f),
        don(kafaW, a),
        o,
      ),
    U: (p, f, a, o) => son(V(...p).add(kafaP), [f[0] * sg, f[1], f[2]], [a[0] * sg, a[1], a[2]], o),
    W: (p, f, a, o) => son(iceri(p), yonIceri(f), yonIceri(a), o),
    K: (u, up = 0.062, ice = 0.45, o = {}) => {
      const T = uyluk[yan],
        p = T.a.clone().lerp(T.b, u),
        ust = V(0, 1, 0).addScaledVector(T.d, -T.d.y).normalize(),
        y = V().crossVectors(ust, T.d).normalize();
      p.addScaledVector(ust, up).addScaledVector(y, o.x || 0);
      const f = T.d
        .clone()
        .addScaledVector(V(-sg, 0, 0), ice)
        .normalize();
      return son(p, [f.x, f.y, f.z], [-ust.x, -ust.y, -ust.z], { pole: [0.75, -0.35, -0.55], ...o });
    },
    Cam: (p, f, a, o) => {
      const k = kamera(t).yer;
      return son(iceri([k[0] + p[0], k[1] + p[1], k[2] + p[2]]), yonIceri(f), yonIceri(a), o);
    },
  };
}

// Çözülmüş pozda parmak ucu, avuç, bilek ve tutma noktaları, baş kemiği ve kök (dünya); gözler, elde ve başta taşınan eşya buna bakar.  sk o pozda olmalı.
function elUclari(sk, MK, poz) {
  const o = {},
    r = poz.root,
    D = Q().setFromAxisAngle(EY, r.rotY),
    yer = V(...r.pos);
  for (const y of ['left', 'right']) {
    const w = sk.wp[y + 'Hand'],
      q = sk.wq[y + 'Hand'];
    for (const a of ['tip', 'palm', 'grip', 'pinch']) o[y + a] = MK[y][a].clone().applyQuaternion(q).add(w).applyQuaternion(D).add(yer);
    o[y + 'q'] = q.clone().premultiply(D);
    o[y + 'bilek'] = w.clone().applyQuaternion(D).add(yer);
  }
  o.kafa = sk.wp.head.clone().applyQuaternion(D).add(yer);
  o.kafaq = sk.wq.head.clone().premultiply(D);
  o.kok = yer;
  o.yon = r.rotY; // baştaki şapka, dönen sandalye
  return o;
}

// Bir pozu iskelete yeniden koyar (dirsek yumuşatma ve süzgeç için) ve istenirse el uçlarını yeniler.
const _e = new THREE.Euler();
export function pozuKoy(sk, poz) {
  for (const n in poz.bones) sk.q[n].setFromEuler(_e.set(...poz.bones[n], 'XYZ'));
  const h = poz.root.hip;
  fk(sk, V(h[0], h[1] + sk.hipsRest.y, h[2]));
  return sk;
}
export const uclariYenile = (govde, poz) => elUclari(pozuKoy(govde.sk, poz), govde.isaret, poz);
