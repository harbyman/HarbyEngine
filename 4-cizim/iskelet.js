// iskelet.js: bir modelin düğümleri düz dizilerde.  Kayıttaki yerel dönüş ve konumlardan dünya matrisleri, onlardan bütün parçaların ortak kemik dokusu.
import * as THREE from 'three';
import { EK, etekSayilari } from './etek.js';

export class Iskelet {
  constructor(kok) {
    const L = [],
      say = new Map(); // aynı adlı ikinci düğüm "ad#2" (KAYIT.md)
    const gez = (o, ata) => {
      const n = (say.get(o.name) || 0) + 1,
        i = L.length;
      say.set(o.name, n);
      L.push({ o, ata, ad: n > 1 ? `${o.name}#${n}` : o.name });
      for (const c of o.children) gez(c, i);
    };
    gez(kok, -1);
    const n = (this.n = L.length);
    this.sira = new Map(L.map((d, i) => [d.o, i]));
    this.ad = new Map(L.map((d, i) => [d.ad, i]));
    this.ata = Int32Array.from(L, d => d.ata);
    this.P0 = new Float64Array(n * 3);
    this.Q0 = new Float64Array(n * 4);
    this.S = new Float64Array(n * 3);
    L.forEach(({ o }, i) => {
      o.position.toArray(this.P0, i * 3);
      o.quaternion.toArray(this.Q0, i * 4);
      o.scale.toArray(this.S, i * 3);
    });
    this.P = this.P0.slice();
    this.Q = this.Q0.slice();
    this.W = new Float64Array(n * 12); // W: sütun sütun 3x4 dünya matrisi (x, y, z ekseni, konum)
    this.kemik = [];
    this.anahtar = new Map();
    this.doku = null;
    this.hesapla();
    const W = this.W;
    this.W = W.slice(); // etek, kurulu duruşu saklar
    this.etek = etekSayilari(this, W);
  }
  // Bir derinin eklemlerini ortak listeye katar; eski eklem sırasından yenisine çeviriyi verir.
  katil(skeleton) {
    return skeleton.bones.map((b, j) => {
      const d = this.sira.get(b);
      if (d === undefined) throw new Error('kemik modelin dışında: ' + b.name);
      const e = skeleton.boneInverses[j].elements,
        a = d + ':' + e.map(x => x.toPrecision(7)).join();
      let k = this.anahtar.get(a);
      if (k === undefined) {
        k = this.kemik.length;
        this.anahtar.set(a, k);
        this.kemik.push({ d, t: [e[0], e[1], e[2], e[4], e[5], e[6], e[8], e[9], e[10], e[12], e[13], e[14]] });
      }
      return k;
    });
  }
  // Derisiz parça: düğümüne tek kemikle bağlı sayılır, bedenle aynı çizim emrine girer.
  dugum(o) {
    const d = this.sira.get(o),
      a = d + ':sert';
    let k = this.anahtar.get(a);
    if (k === undefined) {
      k = this.kemik.length;
      this.anahtar.set(a, k);
      this.kemik.push({ d, t: [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0] });
    }
    return k;
  }
  // Düğümün kurulu duruşta aynalanmış mı (üçgenlerin yönü ters döner)
  ayna(o) {
    const W = this.W,
      m = this.sira.get(o) * 12;
    return (
      W[m] * (W[m + 4] * W[m + 8] - W[m + 5] * W[m + 7]) -
        W[m + 3] * (W[m + 1] * W[m + 8] - W[m + 2] * W[m + 7]) +
        W[m + 6] * (W[m + 1] * W[m + 5] - W[m + 2] * W[m + 4]) <
      0
    );
  }
  // Bütün deriler katıldıktan sonra: ortak doku.  three her çizimde skeleton.update() çağırır; bizimki boş, doku an başına bir kez dolar.
  // kat: aynı dokuda kaç duruş (cogalt.js, poz)
  dokuKur(kat = 1) {
    const boy = Math.max(4, Math.ceil(Math.sqrt((this.kemik.length * kat + EK) * 4) / 4) * 4),
      yeni = () => {
        const t = new THREE.DataTexture(new Float32Array(boy * boy * 4), boy, boy, THREE.RGBAFormat, THREE.FloatType);
        t.needsUpdate = true;
        return t;
      };
    this.doku = yeni();
    this.sayi = this.doku.image.data;
    this.once = { value: yeni() }; // once: hızın ölçüldüğü önceki duruş.  İkisinin sayıları ayrı: doku karta ancak çizimde çıkar
    this.three = { isSkeleton: true, bones: [], boneTexture: this.doku, update() {}, computeBoneTexture() {}, dispose() {} };
  }
  // Kayıt başlığındaki düğüm adlarını bu modele bağlar; tanınmayan ad çekimi durdurur.
  bagla(o, kim) {
    const bul = ad => {
      const i = this.ad.get(ad);
      if (i === undefined) throw new Error(`kayıt modele uymuyor: ${kim} modelinde "${ad}" düğümü yok`);
      return i;
    };
    this.P.set(this.P0);
    this.Q.set(this.Q0);
    this.bag = {
      yer: o.yer.ofset,
      don: Int32Array.from(o.don.dugum, bul),
      donO: o.don.ofset,
      kon: Int32Array.from(o.konum.dugum, bul),
      konO: o.konum.ofset,
    };
  }
  kur(D, dokuya = true) {
    const { yer, don, donO, kon, konO } = this.bag,
      P = this.P,
      Q = this.Q;
    for (let i = 0; i < don.length; i++) {
      const a = don[i] * 4,
        b = donO + i * 4;
      Q[a] = D[b];
      Q[a + 1] = D[b + 1];
      Q[a + 2] = D[b + 2];
      Q[a + 3] = D[b + 3];
    }
    for (let i = 0; i < kon.length; i++) {
      const a = kon[i] * 3,
        b = konO + i * 3;
      P[a] = D[b];
      P[a + 1] = D[b + 1];
      P[a + 2] = D[b + 2];
    }
    P[0] = D[yer];
    P[1] = D[yer + 1];
    P[2] = D[yer + 2];
    const r = D[yer + 3] / 2;
    Q[0] = 0;
    Q[1] = Math.sin(r);
    Q[2] = 0;
    Q[3] = Math.cos(r);
    this.hesapla();
    if (dokuya) this.dokuYaz();
  }
  hesapla() {
    const { n, ata, P, Q, S, W } = this;
    for (let i = 0; i < n; i++) {
      const q = i * 4,
        p = i * 3,
        x = Q[q],
        y = Q[q + 1],
        z = Q[q + 2],
        w = Q[q + 3],
        sx = S[p],
        sy = S[p + 1],
        sz = S[p + 2],
        x2 = x + x,
        y2 = y + y,
        z2 = z + z,
        xx = x * x2,
        xy = x * y2,
        xz = x * z2,
        yy = y * y2,
        yz = y * z2,
        zz = z * z2,
        wx = w * x2,
        wy = w * y2,
        wz = w * z2;
      const a0 = (1 - (yy + zz)) * sx,
        a1 = (xy + wz) * sx,
        a2 = (xz - wy) * sx,
        b0 = (xy - wz) * sy,
        b1 = (1 - (xx + zz)) * sy,
        b2 = (yz + wx) * sy,
        c0 = (xz + wy) * sz,
        c1 = (yz - wx) * sz,
        c2 = (1 - (xx + yy)) * sz,
        d0 = P[p],
        d1 = P[p + 1],
        d2 = P[p + 2],
        o = i * 12;
      if (ata[i] < 0) {
        W[o] = a0;
        W[o + 1] = a1;
        W[o + 2] = a2;
        W[o + 3] = b0;
        W[o + 4] = b1;
        W[o + 5] = b2;
        W[o + 6] = c0;
        W[o + 7] = c1;
        W[o + 8] = c2;
        W[o + 9] = d0;
        W[o + 10] = d1;
        W[o + 11] = d2;
        continue;
      }
      const m = ata[i] * 12,
        m0 = W[m],
        m1 = W[m + 1],
        m2 = W[m + 2],
        m3 = W[m + 3],
        m4 = W[m + 4],
        m5 = W[m + 5],
        m6 = W[m + 6],
        m7 = W[m + 7],
        m8 = W[m + 8];
      W[o] = m0 * a0 + m3 * a1 + m6 * a2;
      W[o + 1] = m1 * a0 + m4 * a1 + m7 * a2;
      W[o + 2] = m2 * a0 + m5 * a1 + m8 * a2;
      W[o + 3] = m0 * b0 + m3 * b1 + m6 * b2;
      W[o + 4] = m1 * b0 + m4 * b1 + m7 * b2;
      W[o + 5] = m2 * b0 + m5 * b1 + m8 * b2;
      W[o + 6] = m0 * c0 + m3 * c1 + m6 * c2;
      W[o + 7] = m1 * c0 + m4 * c1 + m7 * c2;
      W[o + 8] = m2 * c0 + m5 * c1 + m8 * c2;
      W[o + 9] = m0 * d0 + m3 * d1 + m6 * d2 + W[m + 9];
      W[o + 10] = m1 * d0 + m4 * d1 + m7 * d2 + W[m + 10];
      W[o + 11] = m2 * d0 + m5 * d1 + m8 * d2 + W[m + 11];
    }
  }
  dokuYaz(kat = 0) {
    const { W, kemik, sayi: T } = this,
      bas = kat * kemik.length * 16;
    for (let k = 0; k < kemik.length; k++) {
      const { d, t } = kemik[k],
        m = d * 12,
        o = bas + k * 16;
      for (let c = 0; c < 4; c++) {
        const x = t[c * 3],
          y = t[c * 3 + 1],
          z = t[c * 3 + 2];
        for (let r = 0; r < 3; r++) T[o + c * 4 + r] = W[m + r] * x + W[m + 3 + r] * y + W[m + 6 + r] * z + (c === 3 ? W[m + 9 + r] : 0);
        T[o + c * 4 + 3] = c === 3 ? 1 : 0;
      }
    }
    this.etek?.(T);
    this.doku.needsUpdate = true;
  }
  // Kurulu duruş "önceki" olur; sıradaki kur() öbür dokuya yazar.
  sakla() {
    const t = this.once.value;
    this.once.value = this.doku;
    this.doku = this.three.boneTexture = t;
    this.sayi = t.image.data;
  }
  konum(ad, hedef = new THREE.Vector3()) {
    const i = typeof ad === 'number' ? ad : this.ad.get(ad);
    if (i === undefined) throw new Error('düğüm yok: ' + ad);
    return hedef.fromArray(this.W, i * 12 + 9);
  }
  matris(i, m) {
    const W = this.W,
      o = i * 12;
    return m.set(
      W[o],
      W[o + 3],
      W[o + 6],
      W[o + 9],
      W[o + 1],
      W[o + 4],
      W[o + 7],
      W[o + 10],
      W[o + 2],
      W[o + 5],
      W[o + 8],
      W[o + 11],
      0,
      0,
      0,
      1,
    );
  }
}
