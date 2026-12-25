// olculer.mjs: kayıttaki bir oyuncunun ölçüleri.  Her ölçü adım adım bir sayı ve bir sınır verir; sınırı aşan adımlar aralık olur.
//   dur: çekim başlamaz    uyar: yazılır, çekim sürer
import * as THREE from 'three';
import { suzgec } from '../1-oyun/cekirdek/insan_suzgec.js';
export const SINIR = {
  dirsek: { duzey: 'dur', sinir: 20, birim: 'mm', ne: 'tek adımda ışınlandı' },
  temas: { duzey: 'dur', sinir: 3, birim: 'cm', ne: 'bedenin içine girdi' },
  kisi: { duzey: 'dur', sinir: 1.2, birim: 'cm', ne: 'öbür oyuncunun içine girdi' },
  omuz: { duzey: 'dur', sinir: 12, birim: '°', ne: 'omuzun dönebildiğini aştı' },
  diz: { duzey: 'dur', sinir: 8, birim: '°', ne: 'yana kırıldı' },
  dizTers: { duzey: 'dur', sinir: 5, birim: '°', ne: 'geriye büküldü' },
  ayak: { duzey: 'dur', sinir: 8, birim: 'mm', ne: 'yerdeyken tek adımda kaydı' },
  yer: { duzey: 'dur', sinir: 15, birim: 'mm', ne: 'yerin altına girdi' },
  sicrama: { duzey: 'dur', sinir: 60, birim: 'mm', ne: 'tek adımda yerinden sıçradı' },
  sac: { duzey: 'dur', sinir: 25, birim: 'mm', ne: 'tek adımda sıçradı' },
  // kayıt bir kere hesaplanıp saklandığı için tutam çekimden çekime değişmez; ama yeri tesadüfse gözle bakılmalı (çok uzun saçta görülür)
  iki: { duzey: 'uyar', sinir: 40, birim: 'mm', ne: 'nerede duracağı başlangıca bağlı' },
  bilek: { duzey: 'uyar', sinir: 25, birim: '°', ne: 'bileğin dönebildiğini aştı' },
  donuk: { duzey: 'uyar', sinir: 0, birim: '', ne: 'bir saniyeden uzun hiç kıpırdamadı' },
};
export const AD = {
  left: 'sol',
  right: 'sağ',
  LowerArm: 'dirsek',
  Hand: 'el',
  LowerLeg: 'diz',
  Foot: 'ayak',
  Toes: 'parmak ucu',
  UpperArm: 'omuz',
  head: 'baş',
  hips: 'kalça',
};
const D = 180 / Math.PI,
  V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z),
  Q = () => new THREE.Quaternion(),
  YAN = ['left', 'right'],
  HZ = 60,
  kis = (x, a, b) => Math.max(a, Math.min(b, x)),
  sar = a => a - 360 * Math.round(a / 360);
const GOVDE = [
  'hips',
  'spine',
  'chest',
  'upperChest',
  'neck',
  'head',
  ...YAN.flatMap(y => ['Shoulder', 'UpperArm', 'LowerArm', 'Hand', 'UpperLeg', 'LowerLeg', 'Foot', 'Toes'].map(b => y + b)),
];
const _e = new THREE.Euler(),
  euler = q => {
    _e.setFromQuaternion(q, 'XYZ');
    return [_e.x, _e.y, _e.z];
  };

export function olc(govde, beden) {
  const { sk } = govde,
    N = beden.adim,
    bulgu = [],
    kat = (olcu, eklem, k, deger, ek) => {
      if (deger > SINIR[olcu].sinir) bulgu.push({ olcu, eklem, k, deger, ek });
    };
  // durağan hâlin dünya dönüşleri: ham kemikten T duruşuna göre dönüşe geçmek için
  for (const d of govde.dugumler) {
    d.o.position.fromArray(d.yer0);
    d.o.quaternion.fromArray(d.don0);
  }
  govde.yer.position.set(0, 0, 0);
  govde.yer.rotation.set(0, 0, 0);
  govde.dis.updateMatrixWorld(true);
  const kem = GOVDE.filter(n => beden.kemik(n)),
    dur0 = Object.fromEntries(kem.map(n => [n, beden.don(beden.kemik(n)).invert()])),
    ayak0 = Object.fromEntries(YAN.map(y => [y, beden.yer(beden.kemik(y + 'Toes')).y + (govde.taban || 0)]));
  const saclar = govde.dugumler.filter(d => /J_Sec/.test(d.ad) && /_end$/.test(d.ad) && !/Bust/.test(d.ad)),
    R = [];
  const UST = { hips: null };
  for (const n of kem)
    if (n !== 'hips') {
      let o = beden.kemik(n).parent;
      while (o && !kem.some(m => beden.kemik(m) === o)) o = o.parent;
      UST[n] = kem.find(m => beden.kemik(m) === o);
    }
  let S;
  try {
    S = suzgec({ poz: () => null, sk, who: govde.kim, t0: 0, t1: 1 });
  } catch {
    S = null;
  }
  const sina = S?.sina;

  for (let k = 0; k < N; k++) {
    beden.koy(k);
    const r = { p: {}, q: {}, sac: null, taban: Object.fromEntries(YAN.map((y, i) => [y, ayak0[y] + beden.taban(k)[i]])) },
      geri = Q().setFromAxisAngle(V(0, 1, 0), -govde.yer.rotation.y);
    for (const n of kem) {
      r.p[n] = beden.yer(beden.kemik(n));
      r.q[n] = geri
        .clone()
        .multiply(beden.don(beden.kemik(n)))
        .multiply(dur0[n]);
    } // q: oyuncunun çerçevesinde, T duruşuna göre
    const bas = beden.kemik('head');
    r.sac = saclar.map(d => bas.worldToLocal(beden.yer(d.o)));
    r.sacG = saclar.map(d => beden.kemik('hips').worldToLocal(beden.yer(d.o)));
    // normalleştirilmiş yerel dönüşler: rigkit ve süzgecin dili
    r.y = Object.fromEntries(kem.map(n => [n, UST[n] ? r.q[UST[n]].clone().invert().multiply(r.q[n]) : r.q[n].clone()]));
    const h = r.p.hips.clone().sub(govde.yer.position).applyQuaternion(geri);
    r.poz = { bones: Object.fromEntries(kem.map(n => [n, euler(r.y[n])])), root: { hip: [h.x, h.y - sk.hipsRest.y, h.z] } };
    R.push(r);
  }

  for (let k = 0; k < N; k++) {
    const r = R[k];
    if (sina && k % 2 === 0) {
      const s = sina(k / HZ, r.poz);
      for (const [H, y] of [
        ['L', 'left'],
        ['R', 'right'],
      ]) {
        kat('omuz', y + 'UpperArm', k, s[H].omuz);
        for (const g of s[H].gir) kat('temas', y + g[0], k, g[3], g[1]);
      }
    }
    for (const y of YAN) {
      // diz: menteşe yalnız öne arkaya; baldırın uyluğa göre yana açısı ve geri bükülme
      const b = V(0, -1, 0).applyQuaternion(r.y[y + 'LowerLeg']);
      kat('diz', y + 'LowerLeg', k, Math.abs(Math.asin(kis(b.x, -1, 1))) * D);
      kat('dizTers', y + 'LowerLeg', k, Math.atan2(b.z, -b.y) * D);
      kat('yer', y + 'Toes', k, (r.taban[y] - r.p[y + 'Toes'].y) * 1000);
      kat('bilek', y + 'Hand', k, bilek(sk, r.y, y));
      if (!k) continue;
      const o = R[k - 1];
      if (r.p[y + 'Toes'].y < r.taban[y] + 0.006 && o.p[y + 'Toes'].y < o.taban[y] + 0.006)
        kat('ayak', y + 'Toes', k, Math.hypot(r.p[y + 'Toes'].x - o.p[y + 'Toes'].x, r.p[y + 'Toes'].z - o.p[y + 'Toes'].z) * 1000);
    }
  }
  // ışınlanma: dirseğin, bileğin ve komşu adımların götürdüğünden fazlası (omuza göre)
  for (const y of YAN) {
    const T = [];
    for (let k = 1; k < N; k++) {
      const f = n =>
        R[k].p[y + n]
          .clone()
          .sub(R[k].p[y + 'UpperArm'])
          .distanceTo(R[k - 1].p[y + n].clone().sub(R[k - 1].p[y + 'UpperArm'])) * 1000;
      T.push([f('LowerArm'), f('Hand')]);
    }
    T.forEach(([d, b], i) => kat('dirsek', y + 'LowerArm', i + 1, d - Math.max(b, 0.75 * ((T[i - 1] || T[i])[0] + (T[i + 1] || T[i])[0]))));
  }
  // bir adımlık sıçrama: iki komşu adımın hızından sapma (baş, kalça, eller, ayaklar).  Planın ilk ve son adımının tek komşusu var: kesmenin ilk karesi de ölçülür
  const sapma = (al, k) => {
    const v = i =>
        al(i)
          .clone()
          .sub(al(i - 1)),
      a = v(k),
      L = [k - 1, k + 1].filter(i => i > 0 && i < N);
    return L.length ? Math.min(...L.map(i => a.distanceTo(v(i)))) * 1000 : 0;
  };
  for (const n of ['head', 'hips', 'leftHand', 'rightHand', 'leftFoot', 'rightFoot'])
    for (let k = 1; k < N; k++)
      kat(
        'sicrama',
        n,
        k,
        sapma(i => R[i].p[n], k),
      );
  saclar.forEach((d, j) => {
    const ham = /Hair/.test(d.ad) ? 'sac' : 'sacG';
    for (let k = 1; k < N; k++)
      kat(
        'sac',
        d.ad,
        k,
        sapma(i => R[i][ham][j], k),
      );
  });
  // donuk: bütün gövde bir saniyede 0,5 mm'den az
  {
    let b = 0;
    for (let k = 1; k <= N; k++) {
      const oynadi = k === N || kem.some(n => R[k].p[n].distanceTo(R[b].p[n]) > 0.0005);
      if (!oynadi) continue;
      if (k - b > HZ)
        for (let i = b; i < k; i++)
          if (!beden.donuk.some(d => i / HZ >= d[0] - 0.02 && i / HZ <= d[1] + 0.02))
            bulgu.push({ olcu: 'donuk', eklem: 'beden', k: i, deger: (k - b) / HZ });
      b = k;
    }
  }
  return { bulgu, R, sinandi: !!sina };
}

// bilek ve ön kol insan sınırını kaç derece aşıyor (rigkit ARM_LIM: dönme 78, bükülme 70 / 60, yana 25)
function bilek(sk, yerel, y) {
  const r2 = sk.rest[y + 'Hand'].clone().normalize(),
    bur = q => 2 * Math.atan2(q.x * r2.x + q.y * r2.y + q.z * r2.z, q.w),
    t = bur(yerel[y + 'Hand']),
    top = Math.abs(sar((bur(yerel[y + 'LowerArm']) + t) * D)),
    v = r2.clone().applyQuaternion(yerel[y + 'Hand'].clone().multiply(Q().setFromAxisAngle(r2, -t))),
    bk = Math.atan2(-v.y, v.dot(r2)) * D,
    yn = Math.atan2(v.z, v.dot(r2)) * D;
  return Math.max(0, top - 78, bk - 70, -bk - 60, Math.abs(yn) - 25);
}
