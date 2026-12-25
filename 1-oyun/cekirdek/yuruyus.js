// yuruyus.js: yürüyüş.  Adımlar yazılır, beden adımlardan çıkar: basan ayak yerinden oynamaz, kalça iki ayağın arasından akar, kollar karşı ayakla salınır.
//   const Y = yuruyus({ yer: [0, -2], don: 0 }).yuru(0.3, [0.4, 1.2], { don: 0 }).don(4.0, 1.2);
//   nota({ yuru: Y, eyes: [[-1, 'onu'], [1.6, 'cam']] }, Y.durus(), YUZLER)
//     yuruyus({ yer, don, tavir, zemin })      zemin: (x, z) => m, basamaklı yerde ayağın altındaki yükseklik (yazılmazsa düz).  Ayak orta parmak kökü basamağın ortasına gelecek adımı sen seçersin: Y.basis'e bak
//                                       tavir: 'hafif' (varsayılan)   'agir' (iri yarı biri: geniş iz, dışa basan ayak, her basışta çöken kalça, basan ayağa yatan gövde, kol gövdeden uzak)
//     yuru(t, [x, z], { don, adim, tempo, kol, salla })      t: ilk ayak kalkar      don: varınca baktığı yön (rad); yol ona doğru kıvrılır      [[x, z], [x, z], ...] yazılırsa durmadan bu noktalardan geçer, sonuncuda durur
//          adim  adım boyu, m (hafif 0,56  ağır 0,62)      tempo  bir adımın süresi, sn (0,54  0,62)      kol  kol salınımı (1)      salla  kalçanın sağa sola gidişi (1; podyumda 2)
//     don(t, yön)      yerinde döner: yakın ayak parmak kökünde, öbürü dolanır
//   Yazmadığın el salınır.  Yürürken jest: hands: { right: [...Y.kol, { t: 2.2, d: 0.4, s: 'open', at }] }      Kendi over'ın varsa yürüyüşün üstüne eklenir
//   'onu': yürüdüğü yönde, göz hizasında bir nokta (yazılmazsa oraya bakar)      Y.yol(t) -> { x, z, a }  o an nerede, hangi yöne (kamera buna göre)      Y.sekme(t)  gövdenin adımların ortalamasına göre inişi, m (eldeki çay bunun çoğunu bilekte karşılar)
//   Y.basis  [{ t, yan, yer: [x, z], guc }]  ayağın yere değdiği anlar (ses.mjs için)      Y.bitti  son ayağın bastığı an      Y.yer, Y.yonu  o an durduğu yer ve baktığı yön
// Düzen: dar iz, dik diz, son adımda ayaklar yan yana, dururken sallanma yok.
import { clamp, lerp, mj, noise, sm } from './hareket.js';
import { heelOffset } from './rigkit.js';
import { durus, hang } from './nota.js';

const PI = Math.PI,
  HZ = 120,
  YAN = { left: 1, right: -1 },
  DEGDIR = 0.11;
// adım: en, disa duruşun ayak açıklığı ve parmakların dışa dönüşü; iz, disaY yürürkenki      hava: adımın havada geçen payı      kalk, h1, h2: topuk kalkışı (rad), ayağın yerden yüksekliği (m)
// beden: cev kalçanın dönüşü, omuz onun kaç katı karşıya döner, hipX yana kayış, roll boştaki kalçanın düşüşü, tilt basan ayağa yatış, gec gövdenin gecikmesi (sn), lean dik duruş
// ağırlık: dalga kalçanın adım içinde inip çıkışı (m; basıştan hemen sonra en alçak, tek ayak üstünde en yüksek), cok basıştaki ek çöküş (m), onCok o an öne devriliş, omuzCok omuzların inişi, salin adım içinde hızlanıp yavaşlama (m), dogal adımların birbirine benzemezliği      k*: boş kolun salınımı
const TAVIR = {
  hafif: {
    en: 0.095,
    disa: 0.14,
    adim: 0.56,
    tempo: 0.54,
    iz: 0.05,
    disaY: 0.06,
    geri: 0,
    rho: 0.998,
    enaz: 0.012,
    yum: 0.055,
    kalk: 1.05,
    hava: 0.81,
    h1: 0.075,
    h2: 0.032,
    cev: 0.115,
    omuz: 1.55,
    hipX: 0.021,
    roll: 0.062,
    tilt: 0.03,
    gec: 0,
    lean: 0.03,
    dalga: 0,
    cok: 0,
    onCok: 0,
    omuzCok: 0,
    salin: 0,
    dogal: 0,
    kYan: 0.08,
    kOn: 0.4,
    kArka: 0.27,
    kAvuc: 0.12,
    kGec: 0.05,
  },
  agir: {
    en: 0.115,
    disa: 0.2,
    adim: 0.62,
    tempo: 0.62,
    iz: 0.1,
    disaY: 0.21,
    geri: 0,
    rho: 0.996,
    enaz: 0.03,
    yum: 0.09,
    kalk: 0.86,
    hava: 0.74,
    h1: 0.058,
    h2: 0.026,
    cev: 0.08,
    omuz: 1.7,
    hipX: 0.027,
    roll: 0.022,
    tilt: 0.062,
    gec: 0.05,
    lean: -0.012,
    dalga: 0.044,
    cok: 0.004,
    onCok: 0.03,
    omuzCok: 0.1,
    salin: 0.011,
    dogal: 1,
    kYan: 0.125,
    kOn: 0.31,
    kArka: 0.24,
    kAvuc: -0.55,
    kGec: 0.09,
  },
};
const sar = a => {
    while (a > PI) a -= 2 * PI;
    while (a < -PI) a += 2 * PI;
    return a;
  },
  yon = a => [Math.sin(a), Math.cos(a)];
// noktalardan yumuşak eğri (monoton kübik); uçların dışında uç değer
function egri(L) {
  const n = L.length,
    x = L.map(p => p[0]),
    y = L.map(p => p[1]),
    m = Array(n).fill(0),
    e = i => (y[i + 1] - y[i]) / (x[i + 1] - x[i]);
  for (let i = 1; i + 1 < n; i++) {
    const a = e(i - 1),
      b = e(i);
    if (a * b > 0) {
      const h = x[i] - x[i - 1],
        k = x[i + 1] - x[i],
        w1 = 2 * k + h,
        w2 = k + 2 * h;
      m[i] = (w1 + w2) / (w1 / a + w2 / b);
    }
  }
  return t => {
    if (t <= x[0]) return y[0];
    if (t >= x[n - 1]) return y[n - 1];
    let i = 0;
    while (x[i + 1] < t) i++;
    const h = x[i + 1] - x[i],
      u = (t - x[i]) / h,
      u2 = u * u,
      u3 = u2 * u;
    return (2 * u3 - 3 * u2 + 1) * y[i] + (u3 - 2 * u2 + u) * h * m[i] + (3 * u2 - 2 * u3) * y[i + 1] + (u3 - u2) * h * m[i + 1];
  };
}
// pencere ortalaması (süresi adım süresi kadar): adım başına dur-kalkı siler, ilerleyişi bırakır
const ort = (A, en) => {
  const n = A.length,
    h = Math.max(1, Math.round((en * HZ) / 2)),
    S = new Float64Array(n + 1),
    o = new Float64Array(n);
  for (let i = 0; i < n; i++) S[i + 1] = S[i] + A[i];
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - h),
      b = Math.min(n, i + h + 1),
      sol = Math.max(0, h - i),
      sag = Math.max(0, i + h + 1 - n);
    o[i] = (S[b] - S[a] + sol * A[0] + sag * A[n - 1]) / (b - a + sol + sag);
  }
  return o;
};

// ara noktalı yol: her noktadan, komşularının yönünde geçer; ucunda varış yönüne döner (nokta başına 160 parça)
function araYol(Q, a0, varis) {
  const n = Q.length - 1,
    D = i => Math.atan2(Q[i + 1][0] - Q[i][0], Q[i + 1][1] - Q[i][1]),
    B = i => Math.hypot(Q[i + 1][0] - Q[i][0], Q[i + 1][1] - Q[i][1]),
    T = Q.map((_, i) => {
      if (i === 0) return D(0) + clamp(sar(a0 - D(0)), -1.2, 1.2);
      if (i === n) return varis === null ? D(n - 1) : D(n - 1) + clamp(sar(varis - D(n - 1)), -0.95, 0.95);
      return D(i - 1) + (sar(D(i) - D(i - 1)) * B(i - 1)) / (B(i - 1) + B(i));
    }),
    P = [];
  for (let j = 0; j < n; j++) {
    const k = B(j) * 0.95,
      [s0, c0] = yon(T[j]),
      [s1, c1] = yon(T[j + 1]);
    for (let i = j ? 1 : 0; i <= 160; i++) {
      const u = i / 160,
        u2 = u * u,
        u3 = u2 * u,
        h0 = 2 * u3 - 3 * u2 + 1,
        h1 = u3 - 2 * u2 + u,
        h2 = 3 * u2 - 2 * u3,
        h3 = u3 - u2;
      P.push([h0 * Q[j][0] + h1 * k * s0 + h2 * Q[j + 1][0] + h3 * k * s1, h0 * Q[j][1] + h1 * k * c0 + h2 * Q[j + 1][1] + h3 * k * c1]);
    }
  }
  return P;
}

export function yuruyus({ yer = [0, 0], don = 0, tavir = 'hafif', zemin = null, ...ek } = {}) {
  if (!TAVIR[tavir]) throw new Error(`yuruyus: böyle bir tavır yok: ${tavir} (olanlar: ${Object.keys(TAVIR).join(' ')})`);
  const A = { ...TAVIR[tavir], ...ek, ...(globalThis.YURU_AYAR || {}) },
    { en, disa } = A;
  const OLAY = { left: [], right: [] },
    YURU = [],
    basis = [];
  let M = [...yer],
    yonu = don,
    bos = -Infinity,
    hazir = null;
  const duran = (yan, m, a, w = en, d = disa) => {
    const [s, c] = yon(a);
    return { x: m[0] + YAN[yan] * c * w, z: m[1] - YAN[yan] * s * w, yaw: a + YAN[yan] * d };
  };
  const yerde = p => (zemin ? { ...p, g: zemin(p.x, p.z) } : p),
    BAS = { left: yerde(duran('left', yer, don)), right: yerde(duran('right', yer, don)) },
    SON = { left: { ...BAS.left }, right: { ...BAS.right } };
  const adimAt = (yan, l, t, yeni, ek = {}) => {
    const eski = SON[yan];
    yeni = yerde({ ...yeni, yaw: eski.yaw + sar(yeni.yaw - eski.yaw) });
    const boy = Math.hypot(yeni.x - eski.x, yeni.z - eski.z);
    OLAY[yan].push({ l, t, a: eski, b: yeni, boy, ...ek });
    SON[yan] = yeni;
    if (!ek.donus) basis.push({ t, yan: yan === 'left' ? 'sol' : 'sag', yer: [yeni.x, yeni.z], guc: clamp(boy / 1.1, 0.25, 1) });
    hazir = null;
  };

  // ayağın yerdeki yeri ve yönü (yükseklik ve topuk modele bağlı, onlar hazirla'da)
  const ayakYeri = (yan, t) => {
    let e = null;
    for (const q of OLAY[yan]) {
      if (q.l > t) break;
      e = q;
    }
    if (!e) return { e, p: BAS[yan] };
    const w = (t - e.l) / (e.t - e.l),
      u = e.donus ? mj(w) : 0.45 * mj(w) + 0.55 * sm(w),
      p = { x: lerp(e.a.x, e.b.x, u), z: lerp(e.a.z, e.b.z, u), yaw: lerp(e.a.yaw, e.b.yaw, u) };
    if (zemin) p.g = lerp(e.a.g, e.b.g, e.b.g >= e.a.g ? sm(w / 0.42) : sm((w - 0.45) / 0.55));
    return { e, p };
  }; // basamak: çıkarken ayak önce yükselir, inerken en son iner
  let yolu = null;
  const yolKur = () => {
    if (yolu?.n === OLAY.left.length + OLAY.right.length) return yolu;
    const son = Math.max(1, bos, ...YURU.map(y => y.son)) + 2,
      t0 = -1.6,
      N = Math.ceil((son - t0) * HZ),
      yap = f => Float64Array.from({ length: N }, (_, i) => f(t0 + i / HZ)),
      al = L => t => {
        const x = clamp((t - t0) * HZ, 0, N - 1.001),
          i = Math.floor(x);
        return lerp(L[i], L[i + 1], x - i);
      };
    const S = Array.from({ length: N }, (_, i) => ayakYeri('left', t0 + i / HZ).p),
      G = Array.from({ length: N }, (_, i) => ayakYeri('right', t0 + i / HZ).p),
      T = YURU.length ? Math.max(...YURU.map(y => y.tempo)) : 0.5,
      orta = k =>
        ort(
          Float64Array.from({ length: N }, (_, i) => (S[i][k] + G[i][k]) / 2),
          T,
        ),
      X = orta('x'),
      Z = orta('z'),
      YON = orta('yaw');
    const hiz = yap(() => 0);
    for (let i = 1; i + 1 < N; i++) hiz[i] = (Math.hypot(X[i + 1] - X[i - 1], Z[i + 1] - Z[i - 1]) * HZ) / 2; // basamakta bedenin yerden yüksekliği: iki ayağın altındakinin ortası, bir adım süresinde akar
    const YER = zemin ? ort(orta('g'), T * 0.6) : null;
    return (yolu = {
      n: OLAY.left.length + OLAY.right.length,
      t0,
      N,
      yap,
      al,
      X,
      Z,
      YON,
      YER,
      hiz,
      x: al(X),
      z: al(Z),
      a: al(YON),
      y: YER ? al(YER) : () => 0,
    });
  };

  const Y = {
    basis,
    adimlar: OLAY,
    get bitti() {
      return bos;
    },
    get yer() {
      return [...M];
    },
    get yonu() {
      return yonu;
    },
    durus: ek => durus({ yer, don, ...ek }),
    don(t, a) {
      const f = sar(a - yonu);
      t = Math.max(t, bos);
      if (Math.abs(f) < 0.05) return Y;
      const n = Math.ceil(Math.abs(f) / 1.75),
        yakin = f > 0 ? 'left' : 'right',
        uzak = f > 0 ? 'right' : 'left';
      for (let i = 0; i < n; i++) {
        const d = 0.34 + Math.abs(f / n) * 0.16,
          y0 = yonu;
        yonu += f / n;
        const p = SON[yakin];
        adimAt(yakin, t, t + d, { x: p.x, z: p.z, yaw: yonu + YAN[yakin] * disa }, { donus: true });
        const [s, c] = yon(yonu);
        M = [p.x - YAN[yakin] * c * en, p.z + YAN[yakin] * s * en]; // basılı parmak kökü yerinde: yeni orta ondan çıkar
        adimAt(uzak, t + 0.1, t + 0.1 + d, duran(uzak, M, yonu));
        YURU.push({ bas: t, son: t + 0.1 + d, tempo: d, adim: 0, kol: 0.3, salla: 0.5, y0 });
        t += d + 0.16;
      }
      bos = t - 0.06;
      return Y;
    },
    yuru(t, hedef, { don: varis = null, adim = A.adim, tempo = A.tempo, kol = 1, salla = 1, iz = A.iz } = {}) {
      const ara = Array.isArray(hedef[0]) ? hedef : [hedef],
        ilk = ara[0];
      hedef = ara.at(-1);
      t = Math.max(t, bos);
      const dx = ilk[0] - M[0],
        dz = ilk[1] - M[1],
        L = Math.hypot(dx, dz);
      if (L < 0.08) {
        if (ara.length > 1) return Y.yuru(t, ara.slice(1), { don: varis, adim, tempo, kol, salla, iz });
        return varis === null ? Y : Y.don(t, varis);
      }
      const duz = Math.atan2(dx, dz);
      if (Math.abs(sar(duz - yonu)) > 1.6) {
        Y.don(t, duz);
        return Y.yuru(bos, ara, { don: varis, adim, tempo, kol, salla, iz });
      }
      // yol: çıkışta baktığı yöne, varışta varacağı yöne teğet; varış yönü yoldan çok ayrıysa son iki adımda döner
      const a0 = yonu,
        a1 = varis === null ? duz + clamp(sar(duz - a0), -0.5, 0.5) * 0.3 : duz + clamp(sar(varis - duz), -0.95, 0.95),
        k = L * 0.85,
        [s0, c0] = yon(a0),
        [s1, c1] = yon(a1),
        NP = 160 * ara.length,
        P = [];
      if (ara.length > 1) P.push(...araYol([M, ...ara], a0, varis));
      else
        for (let i = 0; i <= NP; i++) {
          const u = i / NP,
            u2 = u * u,
            u3 = u2 * u,
            h0 = 2 * u3 - 3 * u2 + 1,
            h1 = u3 - 2 * u2 + u,
            h2 = 3 * u2 - 2 * u3,
            h3 = u3 - u2;
          P.push([h0 * M[0] + h1 * k * s0 + h2 * hedef[0] + h3 * k * s1, h0 * M[1] + h1 * k * c0 + h2 * hedef[1] + h3 * k * c1]);
        }
      const B = [0];
      for (let i = 1; i <= NP; i++) B.push(B[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]));
      const yolda = s => {
        let i = 1;
        while (i < NP && B[i] < s) i++;
        const u = clamp((s - B[i - 1]) / (B[i] - B[i - 1] || 1)),
          p = [lerp(P[i - 1][0], P[i][0], u), lerp(P[i - 1][1], P[i][1], u)];
        return { p, a: Math.atan2(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]) };
      };
      const boy = B[NP],
        n = Math.max(1, Math.round(boy / adim)),
        ds = boy / n,
        son = varis === null ? yolda(boy).a : varis,
        hava = tempo * A.hava,
        bas = t;
      let yan = sar(yolda(boy * 0.4).a - a0) >= 0 ? 'left' : 'right',
        a = yonu;
      for (let i = 1; i <= n + 1; i++) {
        const bitis = i >= n,
          rast = s => (A.dogal && !bitis ? A.dogal * noise(basis.length * 1.37 + 0.5, s) : 0),
          q = yolda(Math.min(i, n) * ds + 0.022 * rast(81)),
          hed = !bitis ? q.a : i === n ? q.a + sar(son - q.a) * 0.6 : son;
        a += sar(hed - a);
        const yeni = bitis
            ? duran(yan, hedef, a, i === n ? lerp(iz, en, 0.6) : en)
            : duran(yan, q.p, a, iz + 0.008 * rast(82), A.disaY + 0.03 * rast(83)),
          kalk = t,
          sure = (i === 1 ? hava * 0.92 : i === n + 1 ? hava * 0.95 : hava) * (1 + 0.03 * rast(84));
        if (i === n + 1) {
          const o = SON[yan === 'left' ? 'right' : 'left'],
            [s, c] = yon(a),
            g = yan === 'left' ? -1 : 1;
          yeni.x = o.x - g * c * 2 * en;
          yeni.z = o.z + g * s * 2 * en;
          M = [o.x - g * c * en, o.z + g * s * en];
        } // kapanan ayak öbürünün yanına
        adimAt(yan, kalk, kalk + sure, yeni);
        yan = yan === 'left' ? 'right' : 'left';
        t += (i === 1 ? tempo * 0.94 : tempo) * (1 + 0.03 * rast(84));
      }
      const bitti = basis.at(-1).t;
      YURU.push({ bas, son: bitti, tempo, adim: ds, kol, salla });
      yonu = a;
      bos = bitti + 0.05;
      {
        const s = SON[yan],
          f = a + YAN[yan] * disa - s.yaw;
        if (Math.abs(f) > 0.12) {
          adimAt(yan, bitti - 0.05, bitti + 0.27, { ...s, yaw: s.yaw + f }, { donus: true });
          bos = bitti + 0.27;
        }
      }
      return Y;
    },

    // ---- yolun kendisi modele bağlı değil: iki ayağın ortası, bir adım süresinde ortalanmış
    yol(t) {
      const Y = yolKur();
      return zemin ? { x: Y.x(t), z: Y.z(t), a: Y.a(t), y: Y.y(t) } : { x: Y.x(t), z: Y.z(t), a: Y.a(t) };
    },
    sekme: t => hazir.sekme(t),
    // ---- oyuncu.js, hesaba başlamadan modeli verir: ayak kalkışı, kalça ve yükseklik onun bacağından
    hazirla(govde) {
      if (hazir?.govde === govde) return;
      const { sk, topuk } = govde,
        BACAK = sk.L.thigh + sk.L.shin,
        PU = Math.abs(sk.rest.leftToes.z),
        H0 = heelOffset(sk, topuk),
        bilek0 = ['leftUpperLeg', 'leftLowerLeg', 'leftFoot'].reduce((s, n) => s + sk.rest[n].y, sk.hipsRest.y) + govde.kaldirma;
      const kalk = A.kalk - 0.9 * topuk,
        uc = 0.24 - 0.3 * topuk,
        ucPayi = f => (f >= 0 ? 0 : (topuk ? PU + 0.045 : 0.05) * Math.sin(-f)); // kalkışta topuk açısı, inişte parmak ucu açısı; inerken topuk yere değsin diye kök bu kadar yukarıda
      const AYAK = {},
        { t0, N, yap, al, X, Z, YON, YER, hiz } = yolKur();
      for (const yan of ['left', 'right']) {
        const E = OLAY[yan],
          F = [[-9, 0]],
          H = [[-9, 0]],
          koy = (L, t, v) => {
            if (t > L.at(-1)[0] + 0.004) L.push([t, v]);
            else L.at(-1)[1] = v;
          };
        E.forEach((e, i) => {
          const g = clamp(e.boy / 0.55),
            d = e.t - e.l,
            once = i ? E[i - 1].t + DEGDIR + 0.01 : -8;
          if (e.donus) {
            koy(F, e.l, 0);
            koy(F, e.l + d * 0.45, 0.16);
            koy(F, e.t, 0);
            return;
          }
          const u = uc * sm((e.boy - 0.12) / 0.45),
            h = A.h1 * lerp(0.5, 1, g),
            kk = kalk * lerp(0.3, 1, g);
          koy(F, Math.max(once, e.l - d * 0.72), 0);
          koy(F, e.l - d * 0.26, kk * 0.36);
          koy(F, e.l, kk);
          koy(F, e.l + d * 0.12, kk * 1.05);
          koy(F, e.l + d * 0.62, 0.05 * g);
          koy(F, e.l + d * 0.9, -u);
          koy(F, e.t, -u * 0.95);
          koy(F, e.t + DEGDIR, 0);
          koy(H, e.l, 0);
          koy(H, e.l + d * 0.22, h);
          koy(H, e.l + d * 0.55, (h * A.h2) / A.h1);
          koy(H, e.l + d * 0.86, ucPayi(-u) + 0.01);
          koy(H, e.t, ucPayi(-u * 0.95));
          koy(H, e.t + DEGDIR, 0);
        });
        const f = F.length > 1 ? egri(F) : () => 0,
          h = H.length > 1 ? egri(H) : () => 0;
        AYAK[yan] = t => {
          const { e, p } = ayakYeri(yan, t),
            phi = f(t),
            havada = e && !e.donus && t > e.l && t < e.t;
          return {
            x: p.x,
            z: p.z,
            yaw: p.yaw,
            y: h(t),
            phi,
            parmak: phi > 0 ? phi * (havada ? 1 - sm((t - e.l) / (0.35 * (e.t - e.l))) : 1) : 0,
            havada,
            ...(zemin ? { yukari: p.g, taban: havada ? Math.min(e.a.g, e.b.g) : p.g } : null),
          };
        };
      }
      const SOL = Array.from({ length: N }, (_, i) => AYAK.left(t0 + i / HZ)),
        SAG = Array.from({ length: N }, (_, i) => AYAK.right(t0 + i / HZ)),
        anda = t => YURU.find(y => t >= y.bas - 0.6 && t <= y.son + 0.6),
        canli = ort(
          Float64Array.from(hiz, v => clamp(v / 0.75)),
          0.25,
        );
      for (let i = 0; i < N; i++) {
        const [s, c] = yon(YON[i]),
          g = A.geri * canli[i];
        X[i] -= s * g;
        Z[i] -= c * g;
      } // dururken beden parmak köklerinin üstünde, yürürken biraz geride
      // ağırlık: ayak basınca kalça 0,12 sn'de çöker, 0,5 sn'de ağır ağır toparlanır (fırlamaz); adım içinde beden basışta hızlı, tek ayak üstünde yavaştır (ters sarkaç)
      const B = basis.map(b => b.t).sort((a, b) => a - b),
        GUC = new Map(basis.map(b => [b.t, clamp((b.guc - 0.2) / 0.36)])),
        cok = yap(t => {
          let m = 0;
          for (const b of B) {
            const u = (t - b + 0.02) / 0.56;
            if (u > 0 && u < 1) m += GUC.get(b) * (u < 0.24 ? sm(u / 0.24) : 1 - sm((u - 0.24) / 0.76));
          }
          return A.cok * Math.min(1.15, m);
        });
      const salin = yap(t => {
        let i = 0;
        while (i < B.length && B[i] <= t) i++;
        return i < 1 || i >= B.length || B[i] - B[i - 1] > 1.2 ? 0 : A.salin * Math.sin((2 * PI * (t - B[i - 1])) / (B[i] - B[i - 1]));
      });
      const yuk = ort(
        ort(
          Float64Array.from({ length: N }, (_, i) => (SAG[i].havada ? 1 : 0) - (SOL[i].havada ? 1 : 0)),
          0.16,
        ),
        0.16,
      ); // +1 bütün ağırlık sol ayakta
      const ileri = (P, i) => {
          const [s, c] = yon(YON[i]);
          return (P[i].x - X[i]) * s + (P[i].z - Z[i]) * c;
        },
        acik = Float64Array.from({ length: N }, (_, i) => ileri(SAG, i) - ileri(SOL, i)); // + sağ ayak önde
      // kalça yüksekliği: hiçbir bacak boyundan uzağa yetişmek zorunda kalmaz
      const YUK = Float64Array.from({ length: N }, (_, i) => {
        let m = Infinity;
        const [s, c] = yon(YON[i]);
        for (const [P, sg] of [
          [SOL, 1],
          [SAG, -1],
        ]) {
          const f = P[i],
            [fs, fc] = yon(f.yaw),
            ho = heelOffset(sk, topuk + f.phi),
            ax = f.x - fs * PU + fs * ho[2],
            az = f.z - fc * PU + fc * ho[2],
            ay = bilek0 + f.y + ho[1] - H0[1] + (YER ? f.yukari - YER[i] : 0),
            hx = sg * Math.abs(sk.rest.leftUpperLeg.x),
            jx = X[i] + hx * c + sk.rest.leftUpperLeg.z * s,
            jz = Z[i] - hx * s + sk.rest.leftUpperLeg.z * c;
          m = Math.min(m, ay + Math.sqrt(Math.max(0.09, (A.rho * BACAK) ** 2 - (ax - jx) ** 2 - (az - jz) ** 2)) - sk.jointDy);
        }
        return m;
      });
      // ağır bedende kalçayı bacağın yetiştiği yer değil dalga taşır: arka ayak yerden kesilince yukarı fırlamaz
      const tavan = yap(t => {
        if (!A.dalga || !B.length) return Infinity;
        let i = 0;
        while (i < B.length && B[i] <= t) i++;
        const T0 = 0.62,
          f =
            i < 1
              ? Math.max(0.6, 1 - (B[0] - t) / T0)
              : i >= B.length
                ? Math.min(0.6, (t - B[i - 1]) / T0)
                : B[i] - B[i - 1] > 1.2
                  ? 0.6
                  : (t - B[i - 1]) / (B[i] - B[i - 1]);
        return govde.ayakta - 0.006 - A.dalga * (0.5 + 0.5 * Math.cos(2 * PI * (f - 0.1)));
      });
      const w = Math.round(A.enaz * HZ),
        dip = Float64Array.from(YUK, (_, i) => {
          let m = Infinity;
          for (let j = Math.max(0, i - w); j <= Math.min(N - 1, i + w); j++) m = Math.min(m, YUK[j]);
          return Math.min(m, govde.ayakta + 0.03, A.dalga ? lerp(govde.ayakta + 0.03, tavan[i], canli[i]) : Infinity) - cok[i];
        }),
        yuks = ort(ort(dip, A.yum), A.yum),
        duz = ort(ort(yuks, 0.62), 0.62); // duz: adımların ortalaması; sekme onun altına iniş
      const secim = k =>
          ort(
            yap(t => anda(t)?.[k] ?? 0),
            0.4,
          ),
        dik = YER
          ? ort(
              Float64Array.from({ length: N }, (_, i) =>
                i && i + 1 < N ? ((YER[i + 1] - YER[i - 1]) * HZ) / 2 / Math.max(0.35, hiz[i]) : 0,
              ),
              0.5,
            )
          : null; // dik: yolun eğimi; çıkan beden öne verir
      hazir = {
        govde,
        AYAK,
        kolBoyu: sk.L.upperArm + sk.L.foreArm,
        omuz: Math.abs(sk.rest.leftShoulder.x + sk.rest.leftUpperArm.x),
        x: al(X),
        z: al(Z),
        a: al(YON),
        yuk: al(yuk),
        acik: al(acik),
        canli: al(canli),
        yuks: al(yuks),
        kol: al(secim('kol')),
        salla: al(secim('salla')),
        adim: al(secim('adim')),
        cok: al(cok),
        sekme: al(Float64Array.from(yuks, (v, i) => duz[i] - v)),
        salin: al(ort(salin, 0.1)),
        yer: YER ? al(YER) : null,
        dik: dik ? al(dik) : null,
      };
    },
    feet: { left: [{ t: -9, d: 0, at: (c, t) => hazir.AYAK.left(t) }], right: [{ t: -9, d: 0, at: (c, t) => hazir.AYAK.right(t) }] },
    // kanalların üstüne: yer ve yön yürüyüşten, gerisi yazılanın üstüne eklenir
    over(t, c) {
      const h = hazir,
        w = h.yuk(t),
        g = h.canli(t),
        sl = h.salla(t),
        ac = clamp(h.acik(t) / 0.6, -1.2, 1.2),
        cev = A.cev * ac * Math.sqrt(Math.max(sl, 0));
      c.root = [h.x(t), h.z(t)];
      c.yaw = h.a(t) + (c.yaw - don);
      c.hipsY = Math.min(c.hipsY, h.yuks(t), hazir.govde.ayakta - 0.004 * g);
      c.hipX += A.hipX * w * sl;
      c.pelvis = [c.pelvis[0], c.pelvis[1] + cev, c.pelvis[2] + A.roll * w * sl];
      c.twist -= A.omuz * cev;
      c.tilt -= A.tilt * (A.gec ? h.yuk(t - A.gec) : w) * sl;
      c.lean += A.lean * g;
      if (h.yer) {
        c.yukari = h.yer(t);
        c.lean += clamp(0.42 * h.dik(t), -0.05, 0.16);
      }
      if (A.cok) {
        const [s, k] = yon(c.yaw),
          i = h.salin(t) * g,
          u = h.cok(t - 0.045) / A.cok;
        c.root = [c.root[0] + s * i, c.root[1] + k * i];
        c.lean += A.onCok * u;
        c.shrug -= (A.omuzCok * h.cok(t - 0.07)) / A.cok;
      }
    },
    onu: ({ t }) => {
      const h = hazir,
        [s, c] = yon(h.a(t + 0.25));
      return [h.x(t) + 5 * s, h.govde.yuzBoyu - 0.1 + (h.yer ? h.yer(t + 0.25) : 0), h.z(t) + 5 * c];
    },
    kol: [
      {
        t: -9,
        d: 0,
        s: 'relaxed',
        at: c => {
          const h = hazir,
            k = h.kol(c.t - A.kGec),
            v = clamp(h.acik(c.t - A.kGec) / 0.62, -1.1, 1.1) * c.sg * k,
            on = v > 0 ? v : 0,
            a = A.kOn * on - A.kArka * (v < 0 ? -v : 0),
            d = 0.12 + 0.4 * on * on,
            R = h.kolBoyu * (0.986 - 0.04 * on),
            dur = hang(c);
          if (k < 1e-3) return dur;
          const p = [h.omuz + A.kYan + 0.03 * on, -R * Math.cos(a), R * Math.sin(a) + 0.012],
            f = [0.03 - 0.05 * on, -Math.cos(a + d), Math.sin(a + d)],
            y = c.C(p, f, [-1, -0.05, A.kAvuc + 0.2 * on], { a: 'wrist', pole: [0.32, -0.2, -0.95] }),
            u = sm(k / 0.5);
          return u >= 1
            ? y
            : {
                p: dur.p.map((x, i) => lerp(x, y.p[i], u)),
                q: dur.q.clone().slerp(y.q, u),
                pole: dur.pole.map((x, i) => lerp(x, y.pole[i], u)),
                lag: lerp(dur.lag, y.lag, u),
              };
        },
      },
    ],
  };
  return Y;
}
